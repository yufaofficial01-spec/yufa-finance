import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";
import { resolveSupabaseSecretKey } from "./environment.ts";
import webpush from "web-push";
import { localDateTimeToUtc } from "./time.ts";
import {
  localizeActivityNotification,
  localizeAgendaReminder,
  localizeFinancialReminder,
} from "./localization.ts";

type Agenda = {
  id?: string;
  title?: string;
  date?: string;
  time?: string;
  timeZone?: string;
  isCancelled?: boolean;
  cancelled?: boolean;
  status?: string;
};

type AgendaCandidate = {
  user_id: string;
  agenda: Agenda | null;
  notifications_enabled: boolean;
};

type StoredSubscription = {
  id: string;
  user_id: string;
  endpoint: string;
  endpoint_hash: string;
  p256dh: string;
  auth_secret: string;
  device_id: string;
};

type DeliveryKey = {
  user_id: string;
  agenda_id: string;
  reminder_kind: "30_MINUTES" | "AT_START";
  scheduled_for: string;
  endpoint_hash: string;
};

type FinancialReminderCandidate = {
  user_id: string;
  reminder_id: string;
  reminder_kind: "ONE_DAY_BEFORE" | "DUE_TODAY" | "OVERDUE_DAILY";
  scheduled_for: string;
  title: string;
  body: string;
};

type ActivityCandidate = {
  event_id: string;
  user_id: string;
  revision: number;
  activity_label: string;
  subscription_id: string;
  device_id: string;
  endpoint: string;
  endpoint_hash: string;
  p256dh: string;
  auth_secret: string;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

function safeErrorCode(error: unknown): string {
  const code = String((error as { code?: unknown } | null)?.code || "");
  return /^[A-Z0-9_]{1,48}$/.test(code) ? code : "UNCLASSIFIED";
}

function logPushFailure(stage: string, error: unknown): string {
  const code = safeErrorCode(error);
  // Never log exception messages, request headers, user IDs, payloads, or secrets.
  console.error(JSON.stringify({ event: "agenda_push_dispatch_failure", stage, code }));
  return code;
}

function constantTimeEqual(left: string, right: string): boolean {
  if (!left || !right || left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function fetchAllApprovedUserIds(db: any): Promise<Set<string>> {
  const ids = new Set<string>();
  const pageSize = 1000;
  const maximumRows = 20000;
  for (let offset = 0; offset < maximumRows; offset += pageSize) {
    const { data, error } = await db.from("yufa_account_approvals")
      .select("user_id")
      .eq("status", "approved")
      .order("user_id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    const page = (data || []) as Array<{ user_id: string }>;
    for (const row of page) {
      const userId = String(row.user_id || "");
      if (userId) ids.add(userId);
    }
    if (page.length < pageSize) return ids;
  }
  throw new Error("APPROVED_ACCOUNT_SCAN_CAP_REACHED");
}

async function fetchAllAgendaCandidates(db: any): Promise<AgendaCandidate[]> {
  const rows: AgendaCandidate[] = [];
  const pageSize = 1000;
  const maximumRows = 20000;
  for (let offset = 0; offset < maximumRows; offset += pageSize) {
    const { data, error } = await db.rpc("yufa_get_agenda_push_candidates")
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    const page = (data || []) as unknown as AgendaCandidate[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
  throw new Error("PUSH_SCAN_CAP_REACHED");
}

async function fetchNotificationLanguages(
  db: any,
  userIds: string[],
): Promise<Map<string, "id" | "en" | "ar">> {
  const languages = new Map<string, "id" | "en" | "ar">();
  const uniqueIds = Array.from(new Set(userIds.map((id) => String(id || "")).filter(Boolean)));
  const pageSize = 500;
  for (let offset = 0; offset < uniqueIds.length; offset += pageSize) {
    const { data, error } = await db.rpc("yufa_get_push_notification_languages", {
      p_user_ids: uniqueIds.slice(offset, offset + pageSize),
    });
    if (error) throw error;
    for (const row of (data || []) as Array<{ user_id: string; language: string }>) {
      const language = String(row.language || "id").toLowerCase();
      languages.set(String(row.user_id), language === "en" || language === "ar" ? language : "id");
    }
  }
  return languages;
}

async function fetchNotificationLanguagesOrDefault(
  db: any,
  userIds: string[],
): Promise<Map<string, "id" | "en" | "ar">> {
  try {
    return await fetchNotificationLanguages(db, userIds);
  } catch (_) {
    // Keep reminders deliverable with the documented Indonesian default if
    // a preference lookup is temporarily unavailable.
    return new Map();
  }
}

async function fetchAllSubscriptions(db: any): Promise<StoredSubscription[]> {
  const rows: StoredSubscription[] = [];
  const pageSize = 1000;
  const maximumRows = 20000;
  for (let offset = 0; offset < maximumRows; offset += pageSize) {
    // Only subscriptions backed by a currently active device and valid Auth
    // session may receive agenda reminders. Logout, revocation, and expired
    // Auth sessions are enforced at the database authorization boundary.
    const { data, error } = await db.rpc("yufa_get_active_push_subscriptions")
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    const page = (data || []) as unknown as StoredSubscription[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
  throw new Error("PUSH_SCAN_CAP_REACHED");
}

async function fetchAllActivityCandidates(db: any): Promise<ActivityCandidate[]> {
  const rows: ActivityCandidate[] = [];
  const pageSize = 1000;
  const maximumRows = 20000;
  for (let offset = 0; offset < maximumRows; offset += pageSize) {
    const { data, error } = await db.rpc("yufa_get_activity_push_candidates_v2")
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    const page = (data || []) as unknown as ActivityCandidate[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
  throw new Error("ACTIVITY_PUSH_SCAN_CAP_REACHED");
}

async function fetchAllFinancialCandidates(db: any): Promise<FinancialReminderCandidate[]> {
  const rows: FinancialReminderCandidate[] = [];
  const pageSize = 1000;
  const maximumRows = 20000;
  for (let offset = 0; offset < maximumRows; offset += pageSize) {
    const { data, error } = await db.rpc("yufa_get_financial_reminder_candidates")
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    const page = (data || []) as unknown as FinancialReminderCandidate[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
  throw new Error("FINANCIAL_REMINDER_SCAN_CAP_REACHED");
}

async function claimFinancialDelivery(
  db: any,
  key: Omit<FinancialReminderCandidate, "title" | "body"> & { endpoint_hash: string },
  now: number,
): Promise<string | null> {
  const lookup = await db.from("yufa_financial_push_delivery_ledger")
    .select("id,status,attempt_count")
    .eq("user_id", key.user_id)
    .eq("reminder_id", key.reminder_id)
    .eq("reminder_kind", key.reminder_kind)
    .eq("scheduled_for", key.scheduled_for)
    .eq("endpoint_hash", key.endpoint_hash)
    .maybeSingle();
  if (lookup.error) throw lookup.error;
  const updatedAt = new Date(now).toISOString();
  if (!lookup.data) {
    const inserted = await db.from("yufa_financial_push_delivery_ledger")
      .insert({ user_id: key.user_id, reminder_id: key.reminder_id, reminder_kind: key.reminder_kind,
        scheduled_for: key.scheduled_for, endpoint_hash: key.endpoint_hash,
        status: "pending", attempt_count: 1, updated_at: updatedAt })
      .select("id").maybeSingle();
    if (inserted.error) {
      if (inserted.error.code === "23505") return null;
      throw inserted.error;
    }
    return inserted.data?.id ? String(inserted.data.id) : null;
  }
  const existing = lookup.data as { id: string; status: string; attempt_count: number };
  const attempts = Number(existing.attempt_count || 0);
  if (existing.status === "sent" || existing.status === "expired" || attempts >= 5) return null;
  let update = db.from("yufa_financial_push_delivery_ledger")
    .update({ status: "pending", attempt_count: attempts + 1, last_error_code: null, updated_at: updatedAt })
    .eq("id", existing.id);
  if (existing.status === "failed") update = update.eq("status", "failed");
  else if (existing.status === "pending") update = update.eq("status", "pending").lt("updated_at", new Date(now - 90000).toISOString());
  else return null;
  const claimed = await update.select("id").maybeSingle();
  if (claimed.error) throw claimed.error;
  return claimed.data?.id ? String(claimed.data.id) : null;
}

async function claimDelivery(
  db: any,
  key: DeliveryKey,
  now: number,
): Promise<string | null> {
  const lookup = await db.from("yufa_push_delivery_ledger")
    .select("id,status,attempt_count,updated_at")
    .eq("user_id", key.user_id)
    .eq("agenda_id", key.agenda_id)
    .eq("reminder_kind", key.reminder_kind)
    .eq("scheduled_for", key.scheduled_for)
    .eq("endpoint_hash", key.endpoint_hash)
    .maybeSingle();
  if (lookup.error) throw lookup.error;

  const updatedAt = new Date(now).toISOString();
  if (!lookup.data) {
    const inserted = await db.from("yufa_push_delivery_ledger")
      .insert({ ...key, status: "pending", attempt_count: 1, updated_at: updatedAt })
      .select("id")
      .maybeSingle();
    if (inserted.error) {
      if (inserted.error.code === "23505") return null;
      throw inserted.error;
    }
    return inserted.data?.id ? String(inserted.data.id) : null;
  }

  const existing = lookup.data as { id: string; status: string; attempt_count: number; updated_at: string };
  const attempts = Number(existing.attempt_count || 0);
  if (existing.status === "sent" || existing.status === "expired" || attempts >= 5) return null;

  const patch = {
    status: "pending",
    attempt_count: attempts + 1,
    last_error_code: null,
    updated_at: updatedAt,
  };
  let update = db.from("yufa_push_delivery_ledger").update(patch).eq("id", existing.id);
  if (existing.status === "failed") {
    update = update.eq("status", "failed");
  } else if (existing.status === "pending") {
    update = update.eq("status", "pending").lt("updated_at", new Date(now - 90000).toISOString());
  } else {
    return null;
  }
  const claimed = await update.select("id").maybeSingle();
  if (claimed.error) throw claimed.error;
  return claimed.data?.id ? String(claimed.data.id) : null;
}

async function claimActivityDelivery(
  db: any,
  eventId: string,
  endpointHash: string,
  now: number,
): Promise<string | null> {
  const lookup = await db.from("yufa_activity_push_delivery_ledger")
    .select("id,status,attempt_count,updated_at")
    .eq("event_id", eventId)
    .eq("endpoint_hash", endpointHash)
    .maybeSingle();
  if (lookup.error) throw lookup.error;

  const updatedAt = new Date(now).toISOString();
  if (!lookup.data) {
    const inserted = await db.from("yufa_activity_push_delivery_ledger")
      .insert({ event_id: eventId, endpoint_hash: endpointHash, status: "pending", attempt_count: 1, updated_at: updatedAt })
      .select("id")
      .maybeSingle();
    if (inserted.error) {
      if (inserted.error.code === "23505") return null;
      throw inserted.error;
    }
    return inserted.data?.id ? String(inserted.data.id) : null;
  }

  const existing = lookup.data as { id: string; status: string; attempt_count: number; updated_at: string };
  const attempts = Number(existing.attempt_count || 0);
  if (existing.status === "sent" || existing.status === "expired" || attempts >= 5) return null;

  let update = db.from("yufa_activity_push_delivery_ledger")
    .update({ status: "pending", attempt_count: attempts + 1, last_error_code: null, updated_at: updatedAt })
    .eq("id", existing.id);
  if (existing.status === "failed") update = update.eq("status", "failed");
  else if (existing.status === "pending") update = update.eq("status", "pending").lt("updated_at", new Date(now - 90000).toISOString());
  else return null;
  const claimed = await update.select("id").maybeSingle();
  if (claimed.error) throw claimed.error;
  return claimed.data?.id ? String(claimed.data.id) : null;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);
  const cronSecret = Deno.env.get("YUFA_AGENDA_CRON_SECRET") || "";
  if (!constantTimeEqual(cronSecret, req.headers.get("x-yufa-cron-secret") || "")) return json({ error: "UNAUTHORIZED" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceRoleKey = resolveSupabaseSecretKey(
    Deno.env.get("SUPABASE_SECRET_KEYS"),
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
  );
  const vapidPublicKey = Deno.env.get("YUFA_VAPID_PUBLIC_KEY") || "";
  const vapidPrivateKey = Deno.env.get("YUFA_VAPID_PRIVATE_KEY") || "";
  const vapidSubject = Deno.env.get("YUFA_VAPID_SUBJECT") || "";
  const missingConfiguration = [
    !supabaseUrl && "SUPABASE_URL",
    !serviceRoleKey && "SUPABASE_SERVICE_ROLE_KEY",
    !vapidPublicKey && "YUFA_VAPID_PUBLIC_KEY",
    !vapidPrivateKey && "YUFA_VAPID_PRIVATE_KEY",
    !vapidSubject && "YUFA_VAPID_SUBJECT",
  ].filter(Boolean);
  if (missingConfiguration.length) {
    console.error(JSON.stringify({
      event: "agenda_push_dispatch_failure",
      stage: "server_configuration",
      code: "PUSH_SERVER_CONFIGURATION_INCOMPLETE",
      missing: missingConfiguration,
    }));
    return json({
      error: "PUSH_SERVER_CONFIGURATION_INCOMPLETE",
      stage: "server_configuration",
      missing: missingConfiguration,
    }, 503);
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  const db = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  let approvedUserIds: Set<string>;
  try {
    approvedUserIds = await fetchAllApprovedUserIds(db);
  } catch (error) {
    // Approval metadata is a mandatory authorization dependency. Fail closed.
    const code = logPushFailure("account_approval_scan", error);
    return json({ error: "ACCOUNT_APPROVAL_SCAN_FAILED", stage: "account_approval_scan", code }, 503);
  }
  const now = Date.now();
  // Cron runs once per minute. The extra minute permits recovery of a stale
  // pending claim after a transient function interruption.
  const lookbackMs = 3 * 60 * 1000;
  let scanned = 0, sent = 0, skipped = 0, failed = 0;
  let activityScanned = 0, activitySent = 0, activitySkipped = 0, activityFailed = 0;
  let activityScanFailed = false;

  let agendaRows: AgendaCandidate[];
  try {
    agendaRows = (await fetchAllAgendaCandidates(db))
      .filter((row) => approvedUserIds.has(String(row.user_id || "")));
  } catch (error) {
    const code = logPushFailure("agenda_scan", error);
    return json({ error: "AGENDA_SCAN_FAILED", stage: "agenda_scan", code }, 503);
  }
  let subscriptions: StoredSubscription[];
  try {
    subscriptions = (await fetchAllSubscriptions(db))
      .filter((row) => approvedUserIds.has(String(row.user_id || "")));
  } catch (error) {
    const code = logPushFailure("push_subscription_scan", error);
    return json({ error: "PUSH_SUBSCRIPTION_SCAN_FAILED", stage: "push_subscription_scan", code }, 503);
  }

  const subscriptionsByUser = new Map<string, StoredSubscription[]>();
  for (const subscription of subscriptions) {
    const userId = String(subscription.user_id || "");
    if (!userId || !/^[a-f0-9]{64}$/.test(String(subscription.endpoint_hash || ""))) continue;
    const list = subscriptionsByUser.get(userId) || [];
    list.push(subscription);
    subscriptionsByUser.set(userId, list);
  }

  const agendasByUser = new Map<string, Agenda[]>();
  for (const row of agendaRows) {
    if (row.notifications_enabled === false || !row.user_id || !row.agenda) continue;
    const list = agendasByUser.get(String(row.user_id)) || [];
    list.push(row.agenda);
    agendasByUser.set(String(row.user_id), list);
  }
  const agendaLanguages = await fetchNotificationLanguagesOrDefault(db, Array.from(agendasByUser.keys()));

  for (const [userId, agendas] of agendasByUser.entries()) {
    const userSubscriptions = subscriptionsByUser.get(userId) || [];
    if (!userSubscriptions.length) continue;

    for (const agenda of agendas) {
      scanned += 1;
      if (!agenda || !agenda.id || !agenda.title || !agenda.date || !agenda.time) continue;
      if (agenda.isCancelled === true || agenda.cancelled === true ||
          ["cancelled", "canceled"].includes(String(agenda.status || "").toLowerCase())) continue;
      const eventStart = localDateTimeToUtc(String(agenda.date), String(agenda.time),
        String(agenda.timeZone || "Asia/Jakarta"));
      if (!eventStart) continue;

      const reminders = [
        { kind: "30_MINUTES" as const, at: eventStart.getTime() - 30 * 60 * 1000 },
        { kind: "AT_START" as const, at: eventStart.getTime() },
      ];

      for (const reminder of reminders) {
        if (reminder.at > now || reminder.at <= now - lookbackMs) continue;
        for (const subscription of userSubscriptions) {
          const deliveryKey: DeliveryKey = {
            user_id: userId,
            agenda_id: String(agenda.id),
            reminder_kind: reminder.kind,
            scheduled_for: eventStart.toISOString(),
            endpoint_hash: String(subscription.endpoint_hash),
          };
          let deliveryId: string | null;
          try {
            deliveryId = await claimDelivery(db, deliveryKey, now);
          } catch (_) {
            failed += 1;
            continue;
          }
          if (!deliveryId) { skipped += 1; continue; }

          const localized = localizeAgendaReminder(
            String(agenda.title),
            String(agenda.time),
            reminder.kind,
            agendaLanguages.get(userId) || "id",
          );
          const payload = {
            title: localized.title,
            body: localized.body,
            // Lock-screen previews stay minimal; free-form notes are never sent.
            tag: "yufa-agenda-" + String(agenda.id) + "-" + reminder.kind,
            url: "./",
          };
          try {
            const pushSubscription = {
              endpoint: subscription.endpoint,
              keys: { p256dh: subscription.p256dh, auth: subscription.auth_secret },
            };
            await webpush.sendNotification(pushSubscription, JSON.stringify(payload), {
              TTL: 3600,
              urgency: "high",
            });
            const marked = await db.from("yufa_push_delivery_ledger")
              .update({ status: "sent", sent_at: new Date().toISOString(), last_error_code: null, updated_at: new Date().toISOString() })
              .eq("id", deliveryId);
            if (marked.error) { failed += 1; continue; }
            sent += 1;
          } catch (error) {
            const statusCode = Number((error as { statusCode?: number }).statusCode || 0);
            await db.from("yufa_push_delivery_ledger")
              .update({
                status: "failed",
                last_error_code: statusCode ? "HTTP_" + statusCode : "PUSH_SEND_FAILED",
                updated_at: new Date().toISOString(),
              })
              .eq("id", deliveryId);
            if (statusCode === 404 || statusCode === 410) {
              await db.from("yufa_push_subscriptions")
                .update({ is_active: false, revoked_at: new Date().toISOString(), updated_at: new Date().toISOString() })
                .eq("id", subscription.id);
            }
            failed += 1;
          }
        }
      }
    }
  }

  let financialCandidates: FinancialReminderCandidate[] = [];
  let financialScanFailed = false;
  let financialScanned = 0, financialSent = 0, financialSkipped = 0, financialFailed = 0;
  try {
    financialCandidates = (await fetchAllFinancialCandidates(db))
      .filter((candidate) => approvedUserIds.has(String(candidate.user_id || "")));
  } catch (error) {
    financialScanFailed = true;
    financialFailed += 1;
    logPushFailure("financial_reminder_scan", error);
  }

  const financialLanguages = await fetchNotificationLanguagesOrDefault(
    db,
    Array.from(new Set(financialCandidates.map((candidate) => String(candidate.user_id || "")).filter(Boolean))),
  );
  // Due dates are scheduled by each account's IANA time zone in the database.
  // The 24-hour catch-up window recovers delayed dispatches without duplicates.
  const financialLookbackMs = 24 * 60 * 60 * 1000;
  for (const candidate of financialCandidates) {
    financialScanned += 1;
    const scheduledAt = Date.parse(String(candidate.scheduled_for || ""));
    const userId = String(candidate.user_id || "");
    const reminderId = String(candidate.reminder_id || "");
    if (!userId || !reminderId || !Number.isFinite(scheduledAt) ||
        scheduledAt > now || scheduledAt <= now - financialLookbackMs ||
        !candidate.title || !candidate.body) continue;
    const userSubscriptions = subscriptionsByUser.get(userId) || [];
    for (const subscription of userSubscriptions) {
      const endpointHash = String(subscription.endpoint_hash || "");
      if (!/^[a-f0-9]{64}$/.test(endpointHash)) continue;
      const key = {
        user_id: userId, reminder_id: reminderId, reminder_kind: candidate.reminder_kind,
        scheduled_for: new Date(scheduledAt).toISOString(), endpoint_hash: endpointHash,
      };
      let deliveryId: string | null;
      try { deliveryId = await claimFinancialDelivery(db, key, now); }
      catch (_) { financialFailed += 1; continue; }
      if (!deliveryId) { financialSkipped += 1; continue; }
      const localized = localizeFinancialReminder(candidate, financialLanguages.get(userId) || "id");
      const payload = {
        title: localized.title.slice(0, 100),
        body: localized.body.slice(0, 180),
        tag: "yufa-financial-" + reminderId + "-" + candidate.reminder_kind + "-" + new Date(scheduledAt).toISOString().slice(0, 10),
        url: "./",
      };
      try {
        await webpush.sendNotification({
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth_secret },
        }, JSON.stringify(payload), { TTL: 86400, urgency: "high" });
        const marked = await db.from("yufa_financial_push_delivery_ledger")
          .update({ status: "sent", sent_at: new Date().toISOString(), last_error_code: null, updated_at: new Date().toISOString() })
          .eq("id", deliveryId);
        if (marked.error) { financialFailed += 1; continue; }
        financialSent += 1;
      } catch (error) {
        const statusCode = Number((error as { statusCode?: number }).statusCode || 0);
        const expired = statusCode === 404 || statusCode === 410;
        await db.from("yufa_financial_push_delivery_ledger")
          .update({ status: expired ? "expired" : "failed",
            last_error_code: statusCode ? "HTTP_" + statusCode : "PUSH_SEND_FAILED",
            updated_at: new Date().toISOString() })
          .eq("id", deliveryId);
        if (expired) {
          await db.from("yufa_push_subscriptions")
            .update({ is_active: false, revoked_at: new Date().toISOString(), updated_at: new Date().toISOString() })
            .eq("id", subscription.id);
        }
        financialFailed += 1;
      }
    }
  }

  let activityCandidates: ActivityCandidate[] = [];
  try {
    activityCandidates = (await fetchAllActivityCandidates(db))
      .filter((candidate) => approvedUserIds.has(String(candidate.user_id || "")));
  } catch (error) {
    activityScanFailed = true;
    activityFailed += 1;
    logPushFailure("activity_push_scan", error);
  }

  const activityLanguages = await fetchNotificationLanguagesOrDefault(
    db,
    Array.from(new Set(activityCandidates.map((candidate) => String(candidate.user_id || "")).filter(Boolean))),
  );

  for (const candidate of activityCandidates) {
    activityScanned += 1;
    if (!candidate.event_id || !candidate.user_id || !candidate.subscription_id ||
        !candidate.endpoint || !candidate.device_id ||
        !/^[a-f0-9]{64}$/.test(String(candidate.endpoint_hash || ""))) {
      activityFailed += 1;
      continue;
    }

    let deliveryId: string | null;
    try {
      deliveryId = await claimActivityDelivery(db, String(candidate.event_id), String(candidate.endpoint_hash), now);
    } catch (_) {
      activityFailed += 1;
      continue;
    }
    if (!deliveryId) {
      activitySkipped += 1;
      continue;
    }

    // The database writes only a fixed, privacy-safe action label. Never send
    // transaction amounts, merchant/wallet names, balances, or free-form notes.
    const localized = localizeActivityNotification(
      String(candidate.activity_label || "Aktivitas akun diperbarui"),
      activityLanguages.get(String(candidate.user_id)) || "id",
    );
    const payload = {
      title: localized.title,
      body: localized.body,
      tag: "yufa-account-activity-" + String(candidate.event_id),
      url: "./",
    };
    try {
      await webpush.sendNotification({
        endpoint: candidate.endpoint,
        keys: { p256dh: candidate.p256dh, auth: candidate.auth_secret },
      }, JSON.stringify(payload), { TTL: 600, urgency: "normal" });
      const marked = await db.from("yufa_activity_push_delivery_ledger")
        .update({ status: "sent", sent_at: new Date().toISOString(), last_error_code: null, updated_at: new Date().toISOString() })
        .eq("id", deliveryId);
      if (marked.error) { activityFailed += 1; continue; }
      activitySent += 1;
    } catch (error) {
      const statusCode = Number((error as { statusCode?: number }).statusCode || 0);
      const expired = statusCode === 404 || statusCode === 410;
      await db.from("yufa_activity_push_delivery_ledger")
        .update({
          status: expired ? "expired" : "failed",
          last_error_code: statusCode ? "HTTP_" + statusCode : "PUSH_SEND_FAILED",
          updated_at: new Date().toISOString(),
        })
        .eq("id", deliveryId);
      if (expired) {
        await db.from("yufa_push_subscriptions")
          .update({ is_active: false, revoked_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq("id", candidate.subscription_id);
      }
      activityFailed += 1;
    }
  }

  // Bound retention for the metadata-only event queue; cascading deletes remove
  // its delivery ledger after seven days.
  await db.from("yufa_activity_push_events")
    .delete()
    .lt("created_at", new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString());

  const ok = !activityScanFailed && !financialScanFailed;
  return json({
    ok, scanned, sent, skipped, failed,
    financialScanned, financialSent, financialSkipped, financialFailed, financialScanFailed,
    activityScanned, activitySent, activitySkipped, activityFailed,
    activityScanFailed,
    checkedAt: new Date(now).toISOString()
  }, ok ? 200 : 503);
});

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";
import webpush from "web-push";

type Agenda = {
  id?: string;
  title?: string;
  date?: string;
  time?: string;
  note?: string;
  timeZone?: string;
  isCancelled?: boolean;
  cancelled?: boolean;
  status?: string;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

function constantTimeEqual(left: string, right: string): boolean {
  if (!left || !right || left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

function localDateTimeToUtc(date: string, time: string, timeZone: string): Date | null {
  const dateMatch = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const timeMatch = time.match(/^(\d{2}):(\d{2})$/);
  if (!dateMatch || !timeMatch) return null;
  const [, year, month, day] = dateMatch.map(Number);
  const [, hour, minute] = timeMatch.map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  const desired = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let candidate = desired;
  try {
    const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    });
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const parts = Object.fromEntries(formatter.formatToParts(new Date(candidate)).map((part) => [part.type, part.value]));
      const observed = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day),
        Number(parts.hour), Number(parts.minute), Number(parts.second));
      const delta = observed - candidate;
      if (delta === 0) break;
      candidate -= delta;
    }
    const verify = Object.fromEntries(formatter.formatToParts(new Date(candidate)).map((part) => [part.type, part.value]));
    if (Number(verify.year) !== year || Number(verify.month) !== month || Number(verify.day) !== day ||
        Number(verify.hour) !== hour || Number(verify.minute) !== minute) return null;
    return new Date(candidate);
  } catch {
    return null;
  }
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);
  const cronSecret = Deno.env.get("YUFA_AGENDA_CRON_SECRET") || "";
  if (!constantTimeEqual(cronSecret, req.headers.get("x-yufa-cron-secret") || "")) return json({ error: "UNAUTHORIZED" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const vapidPublicKey = Deno.env.get("YUFA_VAPID_PUBLIC_KEY") || "";
  const vapidPrivateKey = Deno.env.get("YUFA_VAPID_PRIVATE_KEY") || "";
  const vapidSubject = Deno.env.get("YUFA_VAPID_SUBJECT") || "";
  if (!supabaseUrl || !serviceRoleKey || !vapidPublicKey || !vapidPrivateKey || !vapidSubject) {
    return json({ error: "PUSH_SERVER_CONFIGURATION_INCOMPLETE" }, 503);
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  const db = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const now = Date.now();
  const lookbackMs = 2 * 60 * 1000;
  let scanned = 0, sent = 0, skipped = 0, failed = 0;

  const fetchAllRows = async (table: string, columns: string, activeOnly = false) => {
    const rows: Array<Record<string, unknown>> = [];
    const pageSize = 1000;
    const maximumRows = 20000;
    for (let offset = 0; offset < maximumRows; offset += pageSize) {
      let query = db.from(table).select(columns).range(offset, offset + pageSize - 1);
      if (activeOnly) query = query.eq("is_active", true);
      const { data, error } = await query;
      if (error) throw error;
      const page = (data || []) as unknown as Array<Record<string, unknown>>;
      rows.push(...page);
      if (page.length < pageSize) return rows;
    }
    // Fail closed instead of silently skipping users or subscriptions beyond the cap.
    throw new Error("PUSH_SCAN_CAP_REACHED");
  };

  let userRows: Array<Record<string, unknown>>;
  let subscriptions: Array<Record<string, unknown>>;
  try {
    userRows = await fetchAllRows("yufa_user_data", "user_id,state");
  } catch (_) {
    return json({ error: "AGENDA_SCAN_FAILED" }, 503);
  }
  try {
    subscriptions = await fetchAllRows("yufa_push_subscriptions", "id,user_id,endpoint,subscription", true);
  } catch (_) {
    return json({ error: "PUSH_SUBSCRIPTION_SCAN_FAILED" }, 503);
  }

  const subscriptionsByUser = new Map<string, Array<{ id: string; endpoint: string; subscription: Record<string, unknown> }>>();
  for (const row of subscriptions || []) {
    const userId = String(row.user_id || "");
    if (!userId) continue;
    const list = subscriptionsByUser.get(userId) || [];
    list.push({ id: String(row.id), endpoint: String(row.endpoint), subscription: row.subscription as Record<string, unknown> });
    subscriptionsByUser.set(userId, list);
  }

  for (const row of userRows || []) {
    const userId = String(row.user_id || "");
    if (!userId) continue;
    const state = row.state && typeof row.state === "object" ? row.state as Record<string, unknown> : {};
    if ((state.settings as Record<string, unknown> | undefined)?.notificationsEnabled === false) continue;
    const agendas = Array.isArray(state.calendarAgendas) ? state.calendarAgendas as Agenda[] : [];
    const userSubscriptions = subscriptionsByUser.get(userId) || [];
    if (!userSubscriptions.length) continue;

    for (const agenda of agendas) {
      scanned += 1;
      if (!agenda || !agenda.id || !agenda.title || !agenda.date || !agenda.time) continue;
      if (agenda.isCancelled === true || agenda.cancelled === true ||
          ["cancelled", "canceled"].includes(String((agenda as Record<string, unknown>).status || "").toLowerCase())) continue;
      const eventStart = localDateTimeToUtc(String(agenda.date), String(agenda.time),
        String(agenda.timeZone || "Asia/Jakarta"));
      if (!eventStart) continue;

      const reminders = [
        { type: "30_minutes", at: eventStart.getTime() - 30 * 60 * 1000,
          title: "Agenda dimulai 30 menit lagi", body: String(agenda.title) + " · Mulai pukul " + String(agenda.time) },
        { type: "start", at: eventStart.getTime(),
          title: "Agenda dimulai sekarang", body: String(agenda.title) + " · Waktu mulai " + String(agenda.time) },
      ];

      for (const reminder of reminders) {
        if (reminder.at > now || reminder.at <= now - lookbackMs) continue;
        for (const subscription of userSubscriptions) {
          const endpointHash = await sha256(subscription.endpoint);
          const claim = await db.from("yufa_agenda_reminder_deliveries").insert({
            user_id: userId,
            agenda_id: String(agenda.id),
            reminder_type: reminder.type,
            scheduled_for: eventStart.toISOString(),
            endpoint_hash: endpointHash,
          }).select("id").maybeSingle();
          if (claim.error) {
            if (claim.error.code === "23505") { skipped += 1; continue; }
            failed += 1;
            continue;
          }
          if (!claim.data?.id) { skipped += 1; continue; }

          const payload = {
            title: reminder.title,
            body: reminder.body,
            // Lock-screen previews stay minimal; do not expose free-form agenda notes.
            tag: "yufa-agenda-" + String(agenda.id) + "-" + reminder.type,
            url: "./",
          };
          try {
            await webpush.sendNotification(subscription.subscription, JSON.stringify(payload), {
              TTL: 3600,
              urgency: "high",
            });
            sent += 1;
          } catch (error) {
            await db.from("yufa_agenda_reminder_deliveries").delete().eq("id", claim.data.id);
            const statusCode = Number((error as { statusCode?: number }).statusCode || 0);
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

  return json({ ok: true, scanned, sent, skipped, failed, checkedAt: new Date(now).toISOString() });
});

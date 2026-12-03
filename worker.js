import { buildPushPayload } from "@block65/webcrypto-web-push";
import { getDueAgendaReminders } from "./agenda-reminders.mjs";

const SUPABASE_ORIGIN = "https://hepnfyfyxjytwvwmwbqo.supabase.co";
const SUPABASE_PROXY_PATH = /^\/supabase\/(?:auth|rest|realtime|storage|functions|graphql)\/v1(?:\/|$)/;
const METAL_TROY_OUNCE_GRAMS = 31.1034768;
const GOLD_API_ORIGIN = "https://api.gold-api.com";
const USD_FX_ORIGIN = "https://open.er-api.com";

const GALERI24_PRICE_URL = "https://galeri24.co.id/harga-emas/";

function _decodeHtmlEntities(value) {
  return String(value || "")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)));
}

function _htmlToPriceLines(html) {
  return _decodeHtmlEntities(String(html || "")
    .replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\s*(?:br\b|\/p\b|\/div\b|\/h[1-6]\b|\/tr\b|\/td\b|\/th\b|\/li\b|\/section\b|\/article\b)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/\r/g, "\n"))
    .split(/\n+/)
    .map(line => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function _priceNumber(value) {
  const digits = String(value || "").replace(/[^\d]/g, "");
  const number = Number(digits);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function _weightNumber(value) {
  const match = String(value || "").match(/^(\d+(?:[.,]\d+)?)\s*(?:gr|gram|g)?$/i);
  if (!match) return null;
  const number = Number(match[1].replace(",", "."));
  return Number.isFinite(number) && number > 0 && number <= 10000 ? number : null;
}

function _galeri24ProductId(label) {
  const key = String(label || "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();
  const map = {
    "GALERI 24": "galeri24",
    "DINAR G24": "dinar-g24",
    "BABY GALERI 24": "baby-galeri24",
    "ANTAM": "antam-pegadaian",
    "UBS": "ubs-pegadaian",
    "ANTAM MULIA RETRO": "antam-retro",
    "ANTAM NON PEGADAIAN": "antam",
    "LOTUS ARCHI": "lotus-archi",
    "UBS DISNEY": "ubs-disney",
    "UBS ELSA": "ubs-elsa",
    "UBS ANNA": "ubs-anna",
    "UBS MICKEY FULLBODY": "ubs-mickey",
    "LOTUS ARCHI GIFT": "lotus-archi-gift",
    "UBS HELLO KITTY": "ubs-hello-kitty",
    "BABY SERIES TUMBUHAN": "baby-series-tumbuhan",
    "BABY SERIES INVESTASI": "baby-series-investasi",
    "BATIK SERIES": "batik-series",
    "SENTRA BUYBACK SENTRA BUYBACK": "sentra-buyback"
  };
  return map[key] || null;
}

function _indonesianDateIso(value) {
  const match = String(value || "").match(/(\d{1,2})\s+(Januari|Jan|January|Februari|Feb|February|Maret|Mar|March|April|Apr|Mei|May|Juni|Jun|June|Juli|Jul|July|Agustus|Agu|Aug|August|September|Sep|Oktober|Okt|Oct|October|November|Nov|Desember|Des|Dec|December)\s+(\d{4})/i);
  if (!match) return null;
  const months = { januari:"01",jan:"01",january:"01",februari:"02",feb:"02",february:"02",maret:"03",mar:"03",march:"03",april:"04",apr:"04",mei:"05",may:"05",juni:"06",jun:"06",june:"06",juli:"07",jul:"07",july:"07",agustus:"08",agu:"08",aug:"08",august:"08",september:"09",sep:"09",oktober:"10",okt:"10",oct:"10",october:"10",november:"11",nov:"11",desember:"12",des:"12",dec:"12",december:"12" };
  return match[3] + "-" + months[match[2].toLowerCase()] + "-" + String(Number(match[1])).padStart(2, "0");
}

function parseGaleri24PriceCatalog(html, fetchedAt = new Date().toISOString()) {
  const lines = _htmlToPriceLines(html);
  const sections = [];
  let active = null;
  let sourceDate = null;
  for (const line of lines) {
    const dateMatch = line.match(/Diperbarui\s+(.+)/i);
    if (dateMatch && !sourceDate) sourceDate = dateMatch[1].trim();
    const heading = line.match(/^Harga\s+(.+)$/i);
    if (heading && !['jual','buyback'].includes(heading[1].trim().toLowerCase())) {
      if (active) sections.push(active);
      active = { label: heading[1].trim(), lines: [] };
      continue;
    }
    if (active) active.lines.push(line);
  }
  if (active) sections.push(active);

  const products = [];
  for (const section of sections) {
    const id = _galeri24ProductId(section.label);
    if (!id) continue;
    const rows = [];
    const tokens = section.lines.filter(line => !/^(Berat|Harga Jual|Harga Buyback)$/i.test(line));
    for (let i = 0; i < tokens.length - 2; i += 1) {
      const grams = _weightNumber(tokens[i]);
      if (!grams) continue;
      const sell = _priceNumber(tokens[i + 1]);
      const buyback = _priceNumber(tokens[i + 2]);
      if (sell === null && buyback === null) continue;
      rows.push({ grams, sellTotal: sell, buybackTotal: buyback });
      i += 2;
    }
    if (!rows.length) continue;
    const sellRows = rows.filter(row => row.sellTotal !== null);
    const buyRows = rows.filter(row => row.buybackTotal !== null);
    // Only publish a product-side quote when the source explicitly publishes a 1 g row.
    // Do not derive a per-gram quote from larger bars or hide a different reference weight.
    const chooseReference = list => list.find(row => Math.abs(row.grams - 1) < 0.000001) || null;
    const sellRef = chooseReference(sellRows);
    const buyRef = chooseReference(buyRows);
    if (!sellRef && !buyRef) continue;
    products.push({
      id, label: section.label, metal: "gold", source: "Galeri24 official price list",
      sourceUrl: GALERI24_PRICE_URL, sourceDate, sourceDateIso: _indonesianDateIso(sourceDate),
      updatedAt: fetchedAt,
      referenceWeightGrams: sellRef?.grams || buyRef?.grams || null,
      sellPricePerGram: sellRef ? sellRef.sellTotal / sellRef.grams : null,
      buybackPricePerGram: buyRef ? buyRef.buybackTotal / buyRef.grams : null,
      sellReferenceTotal: sellRef?.sellTotal ?? null,
      buybackReferenceTotal: buyRef?.buybackTotal ?? null,
      sellReferenceWeightGrams: sellRef?.grams ?? null,
      buybackReferenceWeightGrams: buyRef?.grams ?? null,
      rows
    });
  }
  return { products, sourceDate };
}


const MARKET_SOURCE_URLS = {
  indogoldDigital: "https://www.indogold.id/",
  indogoldPhysical: "https://www.indogold.id/harga-emas-hari-ini",
  antamPrices: "https://www.logammulia.com/id/harga-emas-hari-ini",
  antamBuyback: "https://www.logammulia.com/id/sell/gold",
  shariaGold: "https://www.shariacoin.co.id/harga-emas",
  shariaSilver: "https://www.shariacoin.co.id/harga-perak",
  shariaPhysical: "https://www.shariacoin.co.id/harga-emas-fisik",
  ibank: "https://portal.ibank.co.id/ibank-v3/home.do",
  treasury: "https://www.treasury.id/",
  silverReference: "https://harga-emas.org/perak"
};

function _extractPriceAfterLabel(lines, patterns) {
  for (let i = 0; i < lines.length; i += 1) {
    if (!patterns.some(pattern => pattern.test(lines[i]))) continue;
    for (let j = i; j <= Math.min(lines.length - 1, i + 4); j += 1) {
      const price = _priceNumber(lines[j]);
      if (price && price >= 100) return price;
    }
  }
  return null;
}

function _sourceDateFromLines(lines) {
  for (const line of lines) {
    const match = line.match(/(?:Last\s+Update|Last\s+updated|Terakhir\s+diperbarui|Diperbarui)\s*:?\s*(.+)/i);
    if (match) return match[1].trim().slice(0, 80);
  }
  return null;
}

function parseLabeledMarketProduct(html, config, fetchedAt = new Date().toISOString()) {
  const lines = _htmlToPriceLines(html);
  const pageText = lines.join(' ');
  // Never assume an arbitrary currency value is a gram quote.
  if (!/(?:\/\s*gram|per\s+gram|\/\s*gr\b|per\s+gr\b)/i.test(pageText)) return null;
  const buy = _extractPriceAfterLabel(lines, config.buyLabels);
  const sell = _extractPriceAfterLabel(lines, config.sellLabels);
  if (!buy && !sell) return null;
  const sourceDate = _sourceDateFromLines(lines);
  return {
    id: config.id, provider: config.provider, metal: config.metal, kind: config.kind,
    label: config.label, source: config.source, sourceUrl: config.url,
    sourceDate, sourceDateIso: _indonesianDateIso(sourceDate),
    updatedAt: fetchedAt,
    userBuyPricePerGram: buy, userSellPricePerGram: sell,
    // Legacy aliases retained for existing wallet valuation records.
    sellPricePerGram: buy, buybackPricePerGram: sell,
    referencePricePerGram: null, unit: "IDR/gram"
  };
}

function parseIndoGoldSilverProducts(html, fetchedAt = new Date().toISOString()) {
  const lines = _htmlToPriceLines(html);
  const products = [];
  let section = "";
  let sectionDate = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^Perak\s+/i.test(line)) {
      section = line.trim();
      sectionDate = null;
    }
    const dateMatch = line.match(/Last\s+Update\s*:?\s*(.+)/i);
    if (dateMatch && section) { sectionDate = dateMatch[1].trim(); const sectionId = section.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); for (const item of products) if (item.id === sectionId) { item.sourceDate = sectionDate; item.sourceDateIso = _indonesianDateIso(sectionDate); } }
    if (!section || !/^Perak\s+/i.test(section)) continue;
    const weight = _weightNumber(line);
    if (!weight || i + 2 >= lines.length) continue;
    const buyTotal = _priceNumber(lines[i + 1]);
    const sellTotal = _priceNumber(lines[i + 2]);
    if (!buyTotal && !sellTotal) continue;
    const id = section.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const existing = products.find(item => item.id === id);
    const product = existing || {
      id, provider:"indogold", metal:"silver", kind:"physical",
      label:section.replace(/^Perak\s+/i, "Perak IndoGold "),
      source:"IndoGold", sourceUrl:MARKET_SOURCE_URLS.indogoldPhysical,
      sourceDate:sectionDate, sourceDateIso:_indonesianDateIso(sectionDate),
      updatedAt:fetchedAt, userBuyPricePerGram:null, userSellPricePerGram:null,
      sellPricePerGram:null, buybackPricePerGram:null, referencePricePerGram:null,
      unit:"IDR/gram", referenceWeightGrams:weight
    };
    // A physical bar is normalized by its actual published weight; this is an
    // effective per-gram quote, not a claim that the provider sells 1 g bars.
    if (!existing || weight <= Number(existing.referenceWeightGrams || Infinity)) {
      product.userBuyPricePerGram = buyTotal ? buyTotal / weight : product.userBuyPricePerGram;
      product.userSellPricePerGram = sellTotal ? sellTotal / weight : product.userSellPricePerGram;
      product.sellPricePerGram = product.userBuyPricePerGram;
      product.buybackPricePerGram = product.userSellPricePerGram;
      product.referenceWeightGrams = weight;
      product.sourceDate = sectionDate || product.sourceDate;
      product.sourceDateIso = _indonesianDateIso(product.sourceDate);
    }
    if (!existing) products.push(product);
    i += 2;
  }
  return products;
}

function parseSilverSpotReference(html, fetchedAt = new Date().toISOString()) {
  const lines = _htmlToPriceLines(html);
  const price = _extractPriceAfterLabel(lines, [/Perak\s+1\s+Gram/i, /Perak\s+1\s+Gram\s*\(IDR\)/i]);
  if (!price) return null;
  return {
    id:"silver-market-reference", provider:"harga-emas.org", metal:"silver", kind:"reference",
    label:"Perak · Referensi agregator", source:"Harga-Emas.org (agregator)",
    sourceUrl:MARKET_SOURCE_URLS.silverReference, sourceDate:_sourceDateFromLines(lines),
    sourceDateIso:null, updatedAt:fetchedAt, userBuyPricePerGram:null,
    userSellPricePerGram:null, sellPricePerGram:null, buybackPricePerGram:null,
    referencePricePerGram:price, unit:"IDR/gram"
  };
}

async function _fetchMarketSource(url) {
  const response = await fetch(url, {
    headers: { Accept:"text/html,application/xhtml+xml", "User-Agent":"YUFA-Finance-MarketData/1.1" },
    signal: AbortSignal.timeout(7000),
    cf: { cacheTtl:300, cacheEverything:true }
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.text();
}


function jsonResponse(payload, status = 200) {
  return Response.json(payload, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(String(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function verifyPushUser(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  if (!/^Bearer\s+\S+$/i.test(authorization)) return null;
  if (!env.SUPABASE_PUBLISHABLE_KEY) throw new Error("PUSH_AUTH_CONFIG_MISSING");
  const response = await fetch(SUPABASE_ORIGIN + "/auth/v1/user", {
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: authorization },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) return null;
  const user = await response.json();
  return user && typeof user.id === "string" ? user : null;
}

async function pushSubscriptionRoute(request, env, url) {
  if (url.pathname === "/push/vapid-public-key" && request.method === "GET") {
    return env.VAPID_PUBLIC_KEY
      ? jsonResponse({ publicKey: env.VAPID_PUBLIC_KEY })
      : jsonResponse({ code: "PUSH_NOT_CONFIGURED" }, 503);
  }
  if (url.pathname !== "/push/subscriptions") return jsonResponse({ code: "NOT_FOUND" }, 404);
  if (!["POST", "DELETE"].includes(request.method)) return jsonResponse({ code: "METHOD_NOT_ALLOWED" }, 405);
  if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.SUPABASE_PUBLISHABLE_KEY) {
    return jsonResponse({ code: "PUSH_BACKEND_NOT_CONFIGURED" }, 503);
  }
  let user;
  try { user = await verifyPushUser(request, env); }
  catch (_) { return jsonResponse({ code: "PUSH_AUTH_UNAVAILABLE" }, 503); }
  if (!user) return jsonResponse({ code: "AUTH_REQUIRED" }, 401);

  let body;
  try { body = await request.json(); }
  catch (_) { return jsonResponse({ code: "INVALID_JSON" }, 400); }

  const endpoint = typeof body.endpoint === "string" ? body.endpoint.trim() : "";
  if (!endpoint || endpoint.length > 4096) return jsonResponse({ code: "INVALID_ENDPOINT" }, 400);
  let parsed;
  try { parsed = new URL(endpoint); }
  catch (_) { return jsonResponse({ code: "INVALID_ENDPOINT" }, 400); }
  const host = parsed.hostname.toLowerCase();
  const allowedPushHost = host === "fcm.googleapis.com" ||
    host === "web.push.apple.com" ||
    host.endsWith(".push.services.mozilla.com") ||
    host.endsWith(".notify.windows.com");
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port || !allowedPushHost) {
    return jsonResponse({ code: "INVALID_ENDPOINT" }, 400);
  }
  const endpointHash = await sha256Hex(endpoint);
  const headers = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY,
    "Content-Type": "application/json",
    Accept: "application/json"
  };
  const restUrl = SUPABASE_ORIGIN + "/rest/v1/yufa_push_subscriptions";
  try {
    if (request.method === "DELETE") {
      const query = "?user_id=eq." + encodeURIComponent(user.id) + "&endpoint_hash=eq." + endpointHash;
      const response = await fetch(restUrl + query, { method: "DELETE", headers: { ...headers, Prefer: "return=minimal" } });
      if (!response.ok) return jsonResponse({ code: "SUBSCRIPTION_DELETE_FAILED" }, 502);
      return jsonResponse({ ok: true });
    }
    const subscription = body.subscription && typeof body.subscription === "object" ? body.subscription : body;
    const keys = subscription.keys || {};
    if (subscription.endpoint !== endpoint || typeof keys.p256dh !== "string" || typeof keys.auth !== "string" ||
        !keys.p256dh || !keys.auth || keys.p256dh.length > 256 || keys.auth.length > 256) {
      return jsonResponse({ code: "INVALID_SUBSCRIPTION" }, 400);
    }
    const row = {
      user_id: user.id,
      endpoint,
      endpoint_hash: endpointHash,
      p256dh: keys.p256dh,
      auth_secret: keys.auth,
      expiration_time: Number.isFinite(subscription.expirationTime) ? new Date(subscription.expirationTime).toISOString() : null,
      device_label: String(body.deviceLabel || "").slice(0, 100) || null,
      updated_at: new Date().toISOString(),
      last_seen_at: new Date().toISOString()
    };
    const response = await fetch(restUrl + "?on_conflict=endpoint_hash", {
      method: "POST",
      headers: { ...headers, Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(row),
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return jsonResponse({ code: "SUBSCRIPTION_SAVE_FAILED" }, 502);
    return jsonResponse({ ok: true });
  } catch (_) {
    return jsonResponse({ code: "PUSH_STORAGE_UNAVAILABLE" }, 503);
  }
}

function closeSocket(socket, event) {
  if (!socket || socket.readyState > 1) return;
  const code = Number(event && event.code);
  const reason = String(event && event.reason || "").slice(0, 123);
  if (code === 1000 || (code >= 3000 && code <= 4999)) socket.close(code, reason);
  else socket.close();
}

function bridgeWebSockets(serverSocket, upstreamSocket) {
  serverSocket.accept({ allowHalfOpen: true });
  upstreamSocket.accept({ allowHalfOpen: true });

  const bridge = (source, destination) => {
    source.addEventListener("message", (event) => {
      if (destination.readyState === 1) destination.send(event.data);
    });
    source.addEventListener("close", (event) => closeSocket(destination, event));
    source.addEventListener("error", () => {
      if (destination.readyState === 1) destination.close(1011, "Realtime relay error");
    });
  };

  bridge(serverSocket, upstreamSocket);
  bridge(upstreamSocket, serverSocket);
}


async function adminRest(env, path, init = {}) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("PUSH_SERVICE_ROLE_MISSING");
  const headers = new Headers(init.headers || {});
  headers.set("apikey", env.SUPABASE_SERVICE_ROLE_KEY);
  headers.set("Authorization", "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY);
  headers.set("Accept", "application/json");
  return fetch(SUPABASE_ORIGIN + path, { ...init, headers, signal: init.signal || AbortSignal.timeout(12000) });
}

async function claimAgendaDelivery(env, userId, reminder) {
  const identity = "&user_id=eq." + encodeURIComponent(userId) +
    "&agenda_id=eq." + encodeURIComponent(reminder.agendaId) +
    "&reminder_kind=eq." + encodeURIComponent(reminder.kind) +
    "&scheduled_for=eq." + encodeURIComponent(reminder.startsAt);
  const base = "/rest/v1/yufa_push_delivery_ledger";
  const inserted = await adminRest(env, base + "?on_conflict=user_id,agenda_id,reminder_kind,scheduled_for", {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates,return=representation" },
    body: JSON.stringify({
      user_id: userId,
      agenda_id: reminder.agendaId,
      reminder_kind: reminder.kind,
      scheduled_for: reminder.startsAt,
      status: "pending",
      attempt_count: 1
    })
  });
  if (!inserted.ok) throw new Error("PUSH_LEDGER_CLAIM_FAILED");
  const insertedRows = await inserted.json();
  if (Array.isArray(insertedRows) && insertedRows.length) return insertedRows[0];

  const existingResponse = await adminRest(env, base + "?select=id,status,attempt_count,updated_at" + identity);
  if (!existingResponse.ok) throw new Error("PUSH_LEDGER_READ_FAILED");
  const existingRows = await existingResponse.json();
  const existing = Array.isArray(existingRows) ? existingRows[0] : null;
  if (!existing || ["sent", "expired"].includes(existing.status) || Number(existing.attempt_count) >= 3) return null;

  const nowIso = new Date().toISOString();
  let retryFilter = "&status=eq.failed";
  if (existing.status === "pending") {
    const staleBefore = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    retryFilter = "&status=eq.pending&updated_at=lt." + encodeURIComponent(staleBefore);
  } else if (existing.status !== "failed") {
    return null;
  }
  const retry = await adminRest(env, base + "?id=eq." + encodeURIComponent(existing.id) + retryFilter, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify({
      status: "pending",
      attempt_count: Number(existing.attempt_count || 0) + 1,
      updated_at: nowIso,
      last_error_code: null
    })
  });
  if (!retry.ok) throw new Error("PUSH_LEDGER_RETRY_CLAIM_FAILED");
  const retryRows = await retry.json();
  return Array.isArray(retryRows) && retryRows.length ? retryRows[0] : null;
}

async function sendAgendaReminder(env, userId, reminder) {
  const claimedRow = await claimAgendaDelivery(env, userId, reminder);
  if (!claimedRow) return { skipped: true };
  const subsResponse = await adminRest(env, "/rest/v1/yufa_push_subscriptions?select=id,endpoint,p256dh,auth_secret&user_id=eq." + encodeURIComponent(userId));
  if (!subsResponse.ok) throw new Error("PUSH_SUBSCRIPTION_READ_FAILED");
  const subscriptions = await subsResponse.json();
  if (!Array.isArray(subscriptions) || subscriptions.length === 0) {
    await adminRest(env, "/rest/v1/yufa_push_delivery_ledger?id=eq." + encodeURIComponent(claimedRow.id), {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ status: "expired", last_error_code: "NO_ACTIVE_SUBSCRIPTIONS", updated_at: new Date().toISOString() })
    });
    return { sent: 0, expired: true };
  }

  const vapid = {
    subject: env.VAPID_SUBJECT,
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY
  };
  const payloadData = JSON.stringify({
    title: "Pengingat Agenda",
    body: reminder.kind === "30_MINUTES"
      ? reminder.title + " dimulai dalam 30 menit."
      : reminder.title + " dimulai sekarang.",
    url: "/",
    tag: "yufa-agenda-" + reminder.idempotencyKey.replace(/[^a-zA-Z0-9:_-]/g, "-"),
    kind: reminder.kind
  });
  let sent = 0;
  let failed = 0;
  for (const subscription of subscriptions) {
    try {
      const pushSubscription = {
        endpoint: subscription.endpoint,
        expirationTime: null,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth_secret }
      };
      const request = await buildPushPayload({
        data: payloadData,
        options: { ttl: 3600, urgency: "high" }
      }, pushSubscription, vapid);
      const response = await fetch(subscription.endpoint, request);
      if (response.status === 404 || response.status === 410) {
        await adminRest(env, "/rest/v1/yufa_push_subscriptions?id=eq." + encodeURIComponent(subscription.id), {
          method: "DELETE",
          headers: { Prefer: "return=minimal" }
        });
      } else if (response.ok) {
        sent += 1;
      } else {
        failed += 1;
      }
    } catch (_) {
      failed += 1;
    }
  }

  const status = sent > 0 && failed === 0 ? "sent" : "failed";
  await adminRest(env, "/rest/v1/yufa_push_delivery_ledger?id=eq." + encodeURIComponent(claimedRow.id), {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({
      status,
      sent_at: status === "sent" ? new Date().toISOString() : null,
      last_error_code: failed ? "ONE_OR_MORE_PUSH_DELIVERIES_FAILED" : null,
      updated_at: new Date().toISOString()
    })
  });
  return { sent, failed };
}

async function runAgendaReminderCron(env, now = Date.now()) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY || !env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) {
    throw new Error("PUSH_CRON_SECRETS_MISSING");
  }
  const outcomes = { usersScanned: 0, remindersDue: 0, sent: 0, failed: 0, skipped: 0 };
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const response = await adminRest(env, "/rest/v1/yufa_user_data?select=user_id,state&order=user_id.asc", {
      headers: { Range: offset + "-" + (offset + pageSize - 1) }
    });
    if (!response.ok) throw new Error("PUSH_AGENDA_SCAN_FAILED");
    const users = await response.json();
    if (!Array.isArray(users)) throw new Error("PUSH_AGENDA_SCAN_INVALID");
    outcomes.usersScanned += users.length;
    for (const row of users) {
      const agendas = row && row.state && Array.isArray(row.state.calendarAgendas)
        ? row.state.calendarAgendas
        : [];
      const due = getDueAgendaReminders(agendas, now, { timeZone: "Asia/Jakarta" });
      outcomes.remindersDue += due.length;
      for (const reminder of due) {
        try {
          const result = await sendAgendaReminder(env, row.user_id, reminder);
          if (result.skipped) outcomes.skipped += 1;
          outcomes.sent += result.sent || 0;
          outcomes.failed += result.failed || 0;
        } catch (_) {
          outcomes.failed += 1;
        }
      }
    }
    if (users.length < pageSize) break;
  }
  return outcomes;
}

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runAgendaReminderCron(env, controller.scheduledTime || Date.now()).catch((error) => {
      console.error("YUFA agenda push cron failed:", String(error && error.message || error));
    }));
  },

  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/push/")) {
      return pushSubscriptionRoute(request, env, url);
    }

    if (url.pathname === "/healthz") {
      return Response.json({
        ok: true,
        service: "yufa-finance",
        runtime: "cloudflare-workers"
      }, {
        headers: { "Cache-Control": "no-store" }
      });
    }

    // Read-only precious-metal spot quotes. Fixed upstreams only; this is not an open proxy.
    if (url.pathname === "/market-data/spot") {
      if (request.method !== "GET") {
        return Response.json({ code: "METHOD_NOT_ALLOWED" }, { status: 405, headers: { Allow: "GET" } });
      }
      try {
        const options = { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000), cf: { cacheTtl: 60, cacheEverything: true } };
        const sourceRequests = Object.entries(MARKET_SOURCE_URLS).map(async ([key, url]) => {
          try { return [key, await _fetchMarketSource(url), null]; }
          catch (error) { return [key, null, String(error?.message || error)]; }
        });
        const [goldResponse, silverResponse, fxResponse, catalogResponse, ...sourceResults] = await Promise.all([
          fetch(GOLD_API_ORIGIN + "/price/XAU", options),
          fetch(GOLD_API_ORIGIN + "/price/XAG", options),
          fetch(USD_FX_ORIGIN + "/v6/latest/USD", options),
          fetch(GALERI24_PRICE_URL, { headers: { Accept: "text/html", "User-Agent": "YUFA-Finance-MarketData/1.1" }, cf: { cacheTtl: 300, cacheEverything: true } }).catch(() => null),
          ...sourceRequests
        ]);
        if (!goldResponse.ok || !silverResponse.ok || !fxResponse.ok) throw new Error("Market upstream unavailable");
        const [goldRaw, silverRaw, fxRaw] = await Promise.all([goldResponse.json(), silverResponse.json(), fxResponse.json()]);
        let productCatalog = { products: [], sourceDate: null };
        if (catalogResponse?.ok) {
          try {
            productCatalog = parseGaleri24PriceCatalog(await catalogResponse.text(), new Date().toISOString());
          } catch (_) {
            productCatalog = { products: [], sourceDate: null };
          }
        }
        const usdIdr = Number(fxRaw?.rates?.IDR);
        const goldUsdOz = Number(goldRaw?.price);
        const silverUsdOz = Number(silverRaw?.price);
        if (!(usdIdr > 0 && goldUsdOz > 0 && silverUsdOz > 0 && [usdIdr, goldUsdOz, silverUsdOz].every(Number.isFinite))) {
          throw new Error("Market upstream returned invalid values");
        }
        const now = new Date().toISOString();
        const quote = (raw, usdOz) => ({
          priceUsdPerTroyOunce: usdOz,
          priceIdrPerGram: usdOz * usdIdr / METAL_TROY_OUNCE_GRAMS,
          currency: "IDR", unit: "gram", purity: 999.9,
          source: "Gold-API spot", updatedAt: raw?.updatedAt || now
        });
        const goldQuote = quote(goldRaw, goldUsdOz);
        const silverQuote = quote(silverRaw, silverUsdOz);
        const products = (productCatalog.products || []).map(item => ({
          ...item, provider:"galeri24", kind:"physical",
          userBuyPricePerGram:item.sellPricePerGram,
          userSellPricePerGram:item.buybackPricePerGram
        }));
        const sourceStatus = [];
        const addSourceProduct = (key, html, config) => {
          if (!html) { sourceStatus.push({ id:key, name:config.name, status:"unavailable", products:0 }); return; }
          const product = parseLabeledMarketProduct(html, {
            ...config, url:MARKET_SOURCE_URLS[key], buyLabels:config.buyLabels,
            sellLabels:config.sellLabels
          }, now);
          if (product) {
            products.push(product);
            sourceStatus.push({ id:key, name:config.name, status:product.userBuyPricePerGram && product.userSellPricePerGram ? "updated" : "partial", products:1, sourceDate:product.sourceDate });
          } else {
            sourceStatus.push({ id:key, name:config.name, status:"unavailable", products:0, message:"Harga publik tidak ditemukan atau tidak valid." });
          }
        };
        const sourceMap = new Map(sourceResults.map(([key, html, error]) => [key, { html, error }]));
        const configs = [
          ["indogoldDigital",{id:"indogold-gold-digital",provider:"indogold",metal:"gold",kind:"digital",label:"IndoGold · Emas Digital",source:"IndoGold",name:"IndoGold",buyLabels:[/Harga\s+Beli/i],sellLabels:[/Harga\s+Jual/i]}],
          ["treasury",{id:"treasury-gold-digital",provider:"treasury",metal:"gold",kind:"digital",label:"Treasury · Emas Digital",source:"Treasury",name:"Treasury",buyLabels:[/Buy\s+Price/i],sellLabels:[/Sell\s+Price/i]}],
          ["shariaGold",{id:"shariacoin-gold-digital",provider:"shariacoin",metal:"gold",kind:"digital",label:"ShariaCoin · Emas Digital",source:"ShariaCoin",name:"ShariaCoin",buyLabels:[/Harga\s+Beli/i,/Beli\s+Emas/i],sellLabels:[/Harga\s+Jual/i,/Jual\s+Emas/i]}],
          ["shariaSilver",{id:"shariacoin-silver-digital",provider:"shariacoin",metal:"silver",kind:"digital",label:"ShariaCoin · Perak Digital",source:"ShariaCoin",name:"ShariaCoin Perak",buyLabels:[/Harga\s+Beli/i,/Beli\s+Perak/i],sellLabels:[/Harga\s+Jual/i,/Jual\s+Perak/i]}],
          ["ibank",{id:"ibank-goldsaving",provider:"ibank",metal:"gold",kind:"digital",label:"iBank · GoldSaving",source:"iBank BPRS Attaqwa",name:"iBank GoldSaving",buyLabels:[/Harga\s+Beli\s+Emas/i,/Harga\s+Beli/i],sellLabels:[/Harga\s+Jual\s+Emas/i,/Harga\s+Jual/i]}],
          ["ibank",{id:"ibank-silversaving",provider:"ibank",metal:"silver",kind:"digital",label:"iBank · SilverSaving",source:"iBank BPRS Attaqwa",name:"iBank SilverSaving",buyLabels:[/Harga\s+Beli\s+Perak/i,/Harga\s+Beli/i],sellLabels:[/Harga\s+Jual\s+Perak/i,/Harga\s+Jual/i]}],
          ["antamPrices",{id:"antam-gold-physical",provider:"antam",metal:"gold",kind:"physical",label:"ANTAM · Emas Fisik",source:"ANTAM Logam Mulia",name:"ANTAM Emas Fisik",buyLabels:[/Harga\s+Beli\s+Emas/i],sellLabels:[/Harga\s+Jual\s+Emas/i]}],
          ["antamBuyback",{id:"antam-gold-buyback",provider:"antam",metal:"gold",kind:"physical",label:"ANTAM · Buyback Emas",source:"ANTAM Logam Mulia",name:"ANTAM Buyback",buyLabels:[/Harga\s+Beli\s+Emas/i],sellLabels:[/Harga\s+Buyback/i]}],
          ["shariaPhysical",{id:"shariacoin-gold-physical",provider:"shariacoin",metal:"gold",kind:"physical",label:"ShariaCoin · Emas Fisik",source:"ShariaCoin",name:"ShariaCoin Emas Fisik",buyLabels:[/Harga\s+Beli/i],sellLabels:[/Harga\s+Jual/i]}],
          ["antamPrices",{id:"antam-silver-physical",provider:"antam",metal:"silver",kind:"physical",label:"ANTAM · Perak Fisik",source:"ANTAM Logam Mulia",name:"ANTAM Perak Fisik",buyLabels:[/Harga\s+Beli\s+Perak/i],sellLabels:[/Harga\s+Jual\s+Perak/i]}]
        ];
        for (const [key, config] of configs) {
          const result = sourceMap.get(key);
          addSourceProduct(key, result?.html, config);
        }
        const indoPhysical = sourceMap.get("indogoldPhysical");
        const indoSilver = indoPhysical?.html ? parseIndoGoldSilverProducts(indoPhysical.html, now) : [];
        products.push(...indoSilver);
        sourceStatus.push({ id:"indogoldPhysical", name:"IndoGold · Perak Fisik", status:indoSilver.length ? "updated" : "unavailable", products:indoSilver.length });
        const silverRef = sourceMap.get("silverReference");
        const aggregatorProduct = silverRef?.html ? parseSilverSpotReference(silverRef.html, now) : null;
        if (aggregatorProduct) products.push(aggregatorProduct);
        sourceStatus.push({ id:"silverReference", name:"Harga-Emas.org (agregator)", status:aggregatorProduct ? "reference" : "unavailable", products:aggregatorProduct ? 1 : 0 });
        products.push(
          { id:"gold-spot",provider:"spot",metal:"gold",kind:"reference",label:"Emas Dunia · Spot 999,9",source:"Gold-API + kurs USD/IDR",sourceUrl:GOLD_API_ORIGIN+"/price/XAU",sourceDate:null,sourceDateIso:null,updatedAt:goldQuote.updatedAt,userBuyPricePerGram:null,userSellPricePerGram:null,referencePricePerGram:goldQuote.priceIdrPerGram,unit:"IDR/gram" },
          { id:"silver-spot",provider:"spot",metal:"silver",kind:"reference",label:"Perak Dunia · Spot 999,9",source:"Gold-API + kurs USD/IDR",sourceUrl:GOLD_API_ORIGIN+"/price/XAG",sourceDate:null,sourceDateIso:null,updatedAt:silverQuote.updatedAt,userBuyPricePerGram:null,userSellPricePerGram:null,referencePricePerGram:silverQuote.priceIdrPerGram,unit:"IDR/gram" }
        );
        sourceStatus.unshift({ id:"galeri24",name:"Galeri24 · produk fisik",status:products.some(p=>p.provider==="galeri24")?"updated":"unavailable",products:products.filter(p=>p.provider==="galeri24").length,sourceDate:productCatalog.sourceDate });
        return Response.json({
          gold: goldQuote, silver: silverQuote,
          products, sources:sourceStatus,
          productSource: "Multi-sumber; setiap produk menyimpan penerbit dan waktu sumber",
          productSourceDate: productCatalog.sourceDate,
          productCatalogUpdatedAt: products.length ? now : null,
          usdIdr, fxUpdatedAt: fxRaw?.time_last_update_utc || now, fetchedAt: now
        }, {
          headers: { "Cache-Control": "public, max-age=60, s-maxage=60", "X-Content-Type-Options": "nosniff" }
        });
      } catch (_) {
        return Response.json({
          code: "METAL_MARKET_UNAVAILABLE",
          message: "Harga spot emas/perak sementara tidak dapat diperbarui."
        }, { status: 502, headers: { "Cache-Control": "no-store" } });
      }
    }

    // Fixed-origin Supabase proxy. The route allow-list prevents this Worker
    // from becoming an arbitrary open proxy; RLS remains enforced by Supabase.
    if (url.pathname.startsWith("/supabase/")) {
      if (!SUPABASE_PROXY_PATH.test(url.pathname)) {
        return Response.json({ code: "NOT_FOUND" }, {
          status: 404,
          headers: { "Cache-Control": "no-store" }
        });
      }

      const upstreamUrl = new URL(
        url.pathname.slice("/supabase".length) + url.search,
        SUPABASE_ORIGIN
      );
      const isWebSocket = request.headers.get("Upgrade")?.toLowerCase() === "websocket";

      try {
        if (isWebSocket) {
          // The Workers runtime generates the upstream handshake fields. Only
          // forward the Upgrade, Origin and optional protocol, not the browser's
          // Sec-WebSocket-Key/Extensions handshake values.
          const wsHeaders = new Headers({ Upgrade: "websocket" });
          const origin = request.headers.get("Origin");
          const protocol = request.headers.get("Sec-WebSocket-Protocol");
          if (origin) wsHeaders.set("Origin", origin);
          if (protocol) wsHeaders.set("Sec-WebSocket-Protocol", protocol);

          const upstreamResponse = await fetch(upstreamUrl.toString(), { headers: wsHeaders });
          const upstreamSocket = upstreamResponse.webSocket;
          if (!upstreamSocket) return upstreamResponse;

          const pair = new WebSocketPair();
          const [clientSocket, serverSocket] = Object.values(pair);
          bridgeWebSockets(serverSocket, upstreamSocket);
          return new Response(null, { status: 101, webSocket: clientSocket });
        }

        const upstreamRequest = new Request(upstreamUrl.toString(), request);
        const upstreamResponse = await fetch(upstreamRequest);
        const headers = new Headers(upstreamResponse.headers);
        headers.set("Cache-Control", "no-store, max-age=0");
        headers.set("X-Content-Type-Options", "nosniff");
        return new Response(upstreamResponse.body, {
          status: upstreamResponse.status,
          statusText: upstreamResponse.statusText,
          headers
        });
      } catch (_) {
        return Response.json({
          code: "SUPABASE_UPSTREAM_UNAVAILABLE",
          message: "Layanan akun sementara tidak dapat dijangkau melalui server YUFA Finance."
        }, {
          status: 502,
          headers: { "Cache-Control": "no-store" }
        });
      }
    }

    return env.ASSETS.fetch(request);
  }
};

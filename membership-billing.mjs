const SUPABASE_ORIGIN = "https://hepnfyfyxjytwvwmwbqo.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_70sFCnnBJsi71E7Dr9F-DA_mg9sSJQX";
const DEFAULT_APP_ORIGIN = "https://yufa-finance-access.pages.dev";
const ORDER_CODE_RE = /^YF-[A-F0-9]{20}$/;

function json(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      ...headers
    }
  });
}

function getBearerToken(request) {
  const match = String(request.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : "";
}

function getMidtransConfig(env) {
  const mode = String(env.MIDTRANS_ENV || "sandbox").trim().toLowerCase();
  if (!["sandbox", "production"].includes(mode)) {
    throw Object.assign(new Error("MIDTRANS_ENV must be sandbox or production"), { status: 503, code: "BILLING_CONFIG_INVALID" });
  }
  if (mode === "production" && String(env.MIDTRANS_PRODUCTION_ENABLED || "").toLowerCase() !== "true") {
    throw Object.assign(new Error("Production payments are not enabled"), { status: 503, code: "BILLING_PRODUCTION_DISABLED" });
  }
  const serverKey = String(env.MIDTRANS_SERVER_KEY || "").trim();
  const signatureSecret = String(env.MIDTRANS_SIGNATURE_SECRET_KEY || "").trim();
  const serviceRoleKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!serverKey || !signatureSecret || !serviceRoleKey) {
    throw Object.assign(new Error("Server-side billing credentials are not configured"), { status: 503, code: "BILLING_NOT_CONFIGURED" });
  }
  const sandbox = mode === "sandbox";
  return {
    mode,
    serverKey,
    signatureSecret,
    serviceRoleKey,
    snapOrigin: sandbox ? "https://app.sandbox.midtrans.com" : "https://app.midtrans.com",
    apiOrigin: sandbox ? "https://api.sandbox.midtrans.com" : "https://api.midtrans.com"
  };
}

async function supabaseFetch(path, init = {}, token = "", serviceRoleKey = "") {
  const headers = new Headers(init.headers || {});
  headers.set("apikey", serviceRoleKey || SUPABASE_PUBLISHABLE_KEY);
  if (token) headers.set("Authorization", "Bearer " + token);
  else if (serviceRoleKey) headers.set("Authorization", "Bearer " + serviceRoleKey);
  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(SUPABASE_ORIGIN + path, { ...init, headers });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = null; }
  return { response, data };
}

async function getAuthenticatedUser(request) {
  const token = getBearerToken(request);
  if (!token) throw Object.assign(new Error("Authentication required"), { status: 401, code: "AUTH_REQUIRED" });
  const { response, data } = await supabaseFetch("/auth/v1/user", { method: "GET" }, token);
  if (!response.ok || !data?.id) {
    throw Object.assign(new Error("Session is not valid"), { status: 401, code: "AUTH_REQUIRED" });
  }
  return { token, user: data };
}

async function callUserRpc(name, payload, token) {
  const { response, data } = await supabaseFetch("/rest/v1/rpc/" + encodeURIComponent(name), {
    method: "POST",
    body: JSON.stringify(payload)
  }, token);
  if (!response.ok) {
    const error = new Error(data?.message || "Account service rejected the request");
    error.status = response.status >= 500 ? 503 : 400;
    error.code = "ACCOUNT_SERVICE_ERROR";
    throw error;
  }
  return data;
}

async function callServiceRpc(name, payload, serviceRoleKey) {
  const { response, data } = await supabaseFetch("/rest/v1/rpc/" + encodeURIComponent(name), {
    method: "POST",
    body: JSON.stringify(payload)
  }, "", serviceRoleKey);
  if (!response.ok) {
    const error = new Error("Secure billing database operation failed");
    error.status = response.status >= 500 ? 503 : 409;
    error.code = "BILLING_DATABASE_ERROR";
    throw error;
  }
  return data;
}

async function readOwnRows(path, token) {
  const { response, data } = await supabaseFetch(path, { method: "GET" }, token);
  if (!response.ok) {
    throw Object.assign(new Error("Unable to read the signed-in account billing state"), { status: 503, code: "BILLING_READ_FAILED" });
  }
  return Array.isArray(data) ? data : [];
}

export function amountToIdr(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

function constantTimeHexEqual(left, right) {
  const a = String(left || "").toLowerCase();
  const b = String(right || "").toLowerCase();
  if (!/^[a-f0-9]{128}$/.test(a) || !/^[a-f0-9]{128}$/.test(b)) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

async function sha512Hex(value) {
  const bytes = new TextEncoder().encode(String(value));
  const digest = await crypto.subtle.digest("SHA-512", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(String(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function verifyMidtransSignature(payload, signatureSecret) {
  if (!payload || typeof payload !== "object") return false;
  const orderId = String(payload.order_id || "");
  const statusCode = String(payload.status_code || "");
  const grossAmount = String(payload.gross_amount || "");
  const suppliedSignature = String(payload.signature_key || "");
  if (!orderId || !statusCode || !grossAmount || !signatureSecret || !suppliedSignature) return false;
  const expected = await sha512Hex(orderId + statusCode + grossAmount + signatureSecret);
  return constantTimeHexEqual(expected, suppliedSignature);
}

export function isMidtransPaymentSuccessful(status) {
  if (!status || String(status.status_code || "") !== "200") return false;
  const transactionStatus = String(status.transaction_status || "").toLowerCase();
  const fraudStatus = String(status.fraud_status || "").toLowerCase();
  return fraudStatus === "accept" && ["settlement", "capture"].includes(transactionStatus);
}

export function toIsoOrNull(value) {
  if (!value) return null;
  const raw = String(value).trim();
  // Midtrans transaction_time is documented in GMT+7. Worker runtimes are UTC,
  // so explicitly attach the merchant timezone when the provider omits an offset.
  const hasExplicitOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  const hasMidtransWallClock = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(raw);
  const jakartaTime = hasMidtransWallClock && !hasExplicitOffset
    ? raw.replace(" ", "T") + "+07:00"
    : raw;
  const date = new Date(jakartaTime);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function getSnapExpiryStart() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date());
  const part = key => parts.find(item => item.type === key)?.value || "00";
  return part("year") + "-" + part("month") + "-" + part("day") + " " +
    part("hour") + ":" + part("minute") + ":" + part("second") + " +0700";
}

export async function requestMidtransStatus(config, orderCode, transactionId = "", preferTransactionId = false) {
  if (preferTransactionId && !transactionId) {
    throw Object.assign(new Error("Midtrans requires a transaction ID for this payment method"), {
      status: 409,
      code: "MIDTRANS_TRANSACTION_ID_REQUIRED"
    });
  }
  // Midtrans explicitly requires transaction_id for DANA status lookups.
  // Do not fall back to order_id: that endpoint is not supported for DANA.
  const candidates = preferTransactionId
    ? [transactionId]
    : [orderCode, ...(transactionId && transactionId !== orderCode ? [transactionId] : [])];
  const authorization = "Basic " + btoa(config.serverKey + ":");
  let lastResponse = null;
  for (const identifier of candidates) {
    const response = await fetch(config.apiOrigin + "/v2/" + encodeURIComponent(identifier) + "/status", {
      method: "GET",
      headers: { Authorization: authorization, Accept: "application/json" },
      signal: AbortSignal.timeout(12000)
    });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) { data = null; }
    lastResponse = { response, data };
    if (response.ok) return data;
    if (response.status !== 404 && response.status !== 400) break;
  }
  const error = new Error("Midtrans status service is temporarily unavailable");
  error.status = 503;
  error.code = "MIDTRANS_STATUS_UNAVAILABLE";
  error.providerStatus = lastResponse?.response?.status || null;
  throw error;
}

async function verifyStatusApiResponse(status, config, expectedOrderCode) {
  if (!status || String(status.order_id || "") !== expectedOrderCode) return false;
  return verifyMidtransSignature(status, config.signatureSecret);
}

function eventKeyFor(status) {
  return [
    String(status.transaction_id || ""),
    String(status.transaction_status || ""),
    String(status.status_code || ""),
    String(status.gross_amount || "")
  ].join(":").slice(0, 240);
}

async function processVerifiedMidtransStatus(status, config, payloadDigest) {
  const amountIdr = amountToIdr(status.gross_amount);
  if (!amountIdr || !status.order_id || !status.transaction_id) {
    throw Object.assign(new Error("Verified Midtrans status has incomplete transaction data"), { status: 502, code: "MIDTRANS_STATUS_INVALID" });
  }
  return callServiceRpc("yufa_membership_process_midtrans_event", {
    p_event_key: eventKeyFor(status),
    p_order_code: String(status.order_id),
    p_transaction_id: String(status.transaction_id),
    p_amount_idr: amountIdr,
    p_currency: String(status.currency || ""),
    p_transaction_status: String(status.transaction_status || ""),
    p_fraud_status: String(status.fraud_status || ""),
    p_status_code: String(status.status_code || ""),
    p_payment_type: String(status.payment_type || ""),
    p_transaction_time: toIsoOrNull(status.transaction_time),
    p_signature_verified: true,
    p_status_api_verified: true,
    p_payload_digest: payloadDigest || null
  }, config.serviceRoleKey);
}

async function requestSnapCheckout(order, user, request, config, env) {
  const origin = String(env.YUFA_APP_ORIGIN || DEFAULT_APP_ORIGIN).trim();
  let appOrigin;
  try { appOrigin = new URL(origin).origin; } catch (_) {
    throw Object.assign(new Error("YUFA_APP_ORIGIN is invalid"), { status: 503, code: "BILLING_CONFIG_INVALID" });
  }
  if (!/^https:\/\//.test(appOrigin)) {
    throw Object.assign(new Error("YUFA_APP_ORIGIN must use HTTPS"), { status: 503, code: "BILLING_CONFIG_INVALID" });
  }

  const requestBody = {
    transaction_details: {
      order_id: order.order_code,
      gross_amount: amountToIdr(order.amount_idr)
    },
    item_details: [{
      id: String(order.package_code),
      price: amountToIdr(order.amount_idr),
      quantity: 1,
      name: String(order.package_name || order.package_code).slice(0, 50)
    }],
    customer_details: user.email ? { email: String(user.email).slice(0, 100) } : undefined,
    expiry: { start_time: getSnapExpiryStart(), unit: "minutes", duration: 30 },
    callbacks: {
      finish: appOrigin + "/?membership=return&order_id=" + encodeURIComponent(order.order_code)
    }
  };
  if (!requestBody.transaction_details.gross_amount) {
    throw Object.assign(new Error("Order amount snapshot is invalid"), { status: 409, code: "ORDER_AMOUNT_INVALID" });
  }
  const response = await fetch(config.snapOrigin + "/snap/v1/transactions", {
    method: "POST",
    headers: {
      Authorization: "Basic " + btoa(config.serverKey + ":"),
      "Content-Type": "application/json",
      Accept: "application/json"
    },
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.redirect_url) {
    await callServiceRpc("yufa_membership_fail_midtrans_checkout", {
      p_order_code: order.order_code,
      p_reason: "midtrans_snap_create_failed_" + String(response.status)
    }, config.serviceRoleKey).catch(() => null);
    throw Object.assign(new Error("Midtrans was unable to create the checkout session"), { status: 502, code: "MIDTRANS_SNAP_CREATE_FAILED" });
  }
  await callServiceRpc("yufa_membership_attach_midtrans_checkout", {
    p_order_code: order.order_code,
    p_redirect_url: data.redirect_url
  }, config.serviceRoleKey);
  return data.redirect_url;
}

async function getOrderForUser(orderCode, token) {
  if (!ORDER_CODE_RE.test(orderCode)) {
    throw Object.assign(new Error("Order code is invalid"), { status: 400, code: "ORDER_CODE_INVALID" });
  }
  const query = "/rest/v1/yufa_membership_orders?select=id,order_code,user_id,package_code,package_name_snapshot,amount_idr_snapshot,currency,duration_months_snapshot,status,provider,provider_order_id,checkout_url,expires_at,paid_at,created_at,updated_at&order_code=eq." + encodeURIComponent(orderCode) + "&limit=1";
  const rows = await readOwnRows(query, token);
  if (!rows.length) throw Object.assign(new Error("Order was not found for this account"), { status: 404, code: "ORDER_NOT_FOUND" });
  return rows[0];
}

async function refreshOrderStatus(order, config) {
  const status = await requestMidtransStatus(config, order.provider_order_id || order.order_code);
  const valid = await verifyStatusApiResponse(status, config, order.order_code);
  if (!valid) {
    throw Object.assign(new Error("Midtrans status response could not be verified"), { status: 502, code: "MIDTRANS_STATUS_SIGNATURE_INVALID" });
  }
  const digest = await sha256Hex(JSON.stringify(status));
  const processed = await processVerifiedMidtransStatus(status, config, digest);
  return { order: processed, verifiedStatus: status };
}

async function handleOverview(request) {
  const { token, user } = await getAuthenticatedUser(request);
  const [catalog, entitlements, orders] = await Promise.all([
    callUserRpc("yufa_membership_catalog", {}, token),
    readOwnRows("/rest/v1/yufa_membership_entitlements?select=package_code,status,starts_at,expires_at,source_order_id,updated_at&limit=1", token),
    readOwnRows("/rest/v1/yufa_membership_orders?select=order_code,package_code,package_name_snapshot,amount_idr_snapshot,currency,status,provider,checkout_url,expires_at,paid_at,created_at&order=created_at.desc&limit=20", token)
  ]);
  return json({
    ok: true,
    user: { id: user.id, email: user.email || null },
    catalog,
    entitlement: entitlements[0] || null,
    orders
  });
}

async function handleCreateOrder(request, env) {
  const { token, user } = await getAuthenticatedUser(request);
  const config = getMidtransConfig(env);
  const payload = await request.json().catch(() => null);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return json({ ok: false, code: "INVALID_REQUEST" }, 400);
  }
  const packageCode = String(payload.package_code || "");
  const requestKey = String(payload.request_key || "");
  if (!["monthly", "annual", "lifetime"].includes(packageCode) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestKey)) {
    return json({ ok: false, code: "INVALID_ORDER_REQUEST" }, 400);
  }

  const order = await callServiceRpc("yufa_membership_create_order_v2", {
    p_user_id: user.id,
    p_package_code: packageCode,
    p_request_key: requestKey
  }, config.serviceRoleKey);
  if (!order?.order_code || !amountToIdr(order.amount_idr)) {
    throw Object.assign(new Error("Billing service returned an invalid order snapshot"), { status: 502, code: "ORDER_SNAPSHOT_INVALID" });
  }
  if (order.status === "active" || order.status === "lifetime") {
    return json({ ok: false, code: "ORDER_ALREADY_PAID", order }, 409);
  }
  if (order.checkout_url) {
    return json({ ok: true, order, checkout_url: order.checkout_url, reused: true });
  }
  if (order.status !== "pending_payment") {
    return json({ ok: false, code: "ORDER_NOT_PAYABLE", order }, 409);
  }
  const checkoutUrl = await requestSnapCheckout(order, user, request, config, env);
  return json({ ok: true, order, checkout_url: checkoutUrl, reused: false });
}

async function handleRefreshOrder(request, orderCode, env) {
  const { token } = await getAuthenticatedUser(request);
  const config = getMidtransConfig(env);
  const order = await getOrderForUser(orderCode, token);
  if (order.status === "active" || order.status === "lifetime" || order.status === "refunded") {
    return json({ ok: true, order, unchanged: true });
  }
  if (order.provider !== "midtrans" || !order.provider_order_id) {
    return json({ ok: false, code: "CHECKOUT_NOT_CREATED", order }, 409);
  }
  const paymentRows = await readOwnRows(
    "/rest/v1/yufa_membership_payments?select=provider_transaction_id,payment_type&order_id=eq." +
      encodeURIComponent(order.id) + "&order=created_at.desc&limit=1",
    token
  );
  const latestPayment = paymentRows[0] || null;
  const status = await requestMidtransStatus(
    config,
    order.provider_order_id || order.order_code,
    latestPayment?.provider_transaction_id || "",
    String(latestPayment?.payment_type || "").toLowerCase() === "dana"
  );
  const valid = await verifyStatusApiResponse(status, config, order.order_code);
  if (!valid) {
    throw Object.assign(new Error("Midtrans status response could not be verified"), { status: 502, code: "MIDTRANS_STATUS_SIGNATURE_INVALID" });
  }
  const digest = await sha256Hex(JSON.stringify(status));
  const processed = await processVerifiedMidtransStatus(status, config, digest);
  const result = { order: processed, verifiedStatus: status };
  const refreshedOrder = await getOrderForUser(orderCode, token);
  return json({ ok: true, order: refreshedOrder, verification: result.order });
}

async function handleGetOrder(request, orderCode) {
  const { token } = await getAuthenticatedUser(request);
  const order = await getOrderForUser(orderCode, token);
  return json({ ok: true, order });
}

async function handleNotification(request, env) {
  const config = getMidtransConfig(env);
  const rawBody = await request.text();
  if (!rawBody || rawBody.length > 65536) return json({ ok: false, code: "INVALID_NOTIFICATION" }, 400);
  let notification;
  try { notification = JSON.parse(rawBody); } catch (_) {
    return json({ ok: false, code: "INVALID_NOTIFICATION" }, 400);
  }
  if (!await verifyMidtransSignature(notification, config.signatureSecret)) {
    return json({ ok: false, code: "INVALID_SIGNATURE" }, 401);
  }
  const orderCode = String(notification.order_id || "");
  if (!ORDER_CODE_RE.test(orderCode)) return json({ ok: false, code: "INVALID_ORDER_ID" }, 400);

  // Query the authenticated Midtrans status API. A signed notification alone is not
  // sufficient to grant membership; the API response must independently verify.
  const status = await requestMidtransStatus(
    config,
    orderCode,
    String(notification.transaction_id || ""),
    String(notification.payment_type || "").toLowerCase() === "dana"
  );
  if (!await verifyStatusApiResponse(status, config, orderCode)) {
    throw Object.assign(new Error("Midtrans status response could not be verified"), { status: 502, code: "MIDTRANS_STATUS_SIGNATURE_INVALID" });
  }
  if (notification.transaction_id && status.transaction_id &&
      String(notification.transaction_id) !== String(status.transaction_id)) {
    return json({ ok: false, code: "TRANSACTION_ID_MISMATCH", manual_review: true }, 202);
  }
  const digest = await sha256Hex(rawBody);
  const result = await processVerifiedMidtransStatus(status, config, digest);
  return json({ ok: true, result });
}

export async function handleMembershipBillingRequest(request, env) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/billing/")) return null;

  try {
    if (url.pathname === "/billing/membership/overview" && request.method === "GET") {
      return await handleOverview(request);
    }
    if (url.pathname === "/billing/admin/reviews" && request.method === "GET") {
      const { token } = await getAuthenticatedUser(request);
      const reviews = await callUserRpc("yufa_membership_admin_review_queue", {}, token);
      return json({ ok: true, reviews: Array.isArray(reviews) ? reviews : [] });
    }
    if (url.pathname === "/billing/midtrans/orders" && request.method === "POST") {
      return await handleCreateOrder(request, env);
    }
    if (url.pathname === "/billing/midtrans/notifications" && request.method === "POST") {
      return await handleNotification(request, env);
    }

    const orderMatch = url.pathname.match(/^\/billing\/midtrans\/orders\/([^/]+)(\/refresh)?$/);
    if (orderMatch) {
      const orderCode = decodeURIComponent(orderMatch[1]);
      if (!orderMatch[2] && request.method === "GET") return await handleGetOrder(request, orderCode);
      if (orderMatch[2] && request.method === "POST") return await handleRefreshOrder(request, orderCode, env);
    }

    return json({ ok: false, code: "NOT_FOUND" }, 404);
  } catch (error) {
    const status = Number(error?.status) || 500;
    const code = String(error?.code || "BILLING_UNAVAILABLE");
    if (status >= 500) {
      // Do not log provider payloads, bearer tokens, or credential material.
      console.error(JSON.stringify({ event: "yufa_membership_billing", code }));
    }
    return json({ ok: false, code }, status);
  }
}

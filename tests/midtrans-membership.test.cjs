'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const {
  amountToIdr,
  isMidtransPaymentSuccessful,
  verifyMidtransSignature,
  toIsoOrNull,
  requestMidtransStatus,
  handleMembershipBillingRequest
} = require('../membership-billing.mjs');

const ORDER_CODE = 'YF-0123456789ABCDEF0123';
const REQUEST_KEY = '123e4567-e89b-42d3-a456-426614174000';
const ENV = {
  MIDTRANS_ENV: 'sandbox',
  MIDTRANS_SERVER_KEY: 'sandbox-server-secret',
  MIDTRANS_SIGNATURE_SECRET_KEY: 'sandbox-signature-secret',
  SUPABASE_SERVICE_ROLE_KEY: 'server-only-service-role-secret'
};

async function signatureFor(payload, secret) {
  const text = String(payload.order_id) + String(payload.status_code) +
    String(payload.gross_amount) + secret;
  const digest = await crypto.subtle.digest('SHA-512', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

test('Midtrans amount parsing rejects modified, fractional, zero, and unsafe values', () => {
  assert.equal(amountToIdr('19900.00'), 19900);
  assert.equal(amountToIdr(119000), 119000);
  assert.equal(amountToIdr('19900.50'), null);
  assert.equal(amountToIdr('0'), null);
  assert.equal(amountToIdr('-19900'), null);
  assert.equal(amountToIdr('not-money'), null);
  assert.equal(amountToIdr(Number.MAX_SAFE_INTEGER + 1), null);
});

test('only status 200 with fraud_status accept and settlement or capture qualifies as successful', () => {
  assert.equal(isMidtransPaymentSuccessful({ status_code: '200', transaction_status: 'settlement', fraud_status: 'accept' }), true);
  assert.equal(isMidtransPaymentSuccessful({ status_code: '200', transaction_status: 'capture', fraud_status: 'accept' }), true);
  assert.equal(isMidtransPaymentSuccessful({ status_code: '200', transaction_status: 'settlement', fraud_status: 'challenge' }), false);
  assert.equal(isMidtransPaymentSuccessful({ status_code: '200', transaction_status: 'settlement', fraud_status: 'deny' }), false);
  assert.equal(isMidtransPaymentSuccessful({ status_code: '200', transaction_status: 'capture', fraud_status: 'challenge' }), false);
  assert.equal(isMidtransPaymentSuccessful({ status_code: '200', transaction_status: 'capture', fraud_status: 'deny' }), false);
  assert.equal(isMidtransPaymentSuccessful({ status_code: '201', transaction_status: 'settlement', fraud_status: 'accept' }), false);
  assert.equal(isMidtransPaymentSuccessful({ status_code: '200', transaction_status: 'pending', fraud_status: 'accept' }), false);
  assert.equal(isMidtransPaymentSuccessful({ status_code: '200', transaction_status: 'expire', fraud_status: 'accept' }), false);
});

test('Midtrans notification signature uses the dedicated Signature Secret Key', async () => {
  const payload = {
    order_id: ORDER_CODE,
    status_code: '200',
    gross_amount: '19900.00'
  };
  payload.signature_key = await signatureFor(payload, ENV.MIDTRANS_SIGNATURE_SECRET_KEY);
  assert.equal(await verifyMidtransSignature(payload, ENV.MIDTRANS_SIGNATURE_SECRET_KEY), true);
  assert.equal(await verifyMidtransSignature(payload, ENV.MIDTRANS_SERVER_KEY), false);
  assert.equal(await verifyMidtransSignature({ ...payload, gross_amount: '1.00' }, ENV.MIDTRANS_SIGNATURE_SECRET_KEY), false);
  assert.equal(await verifyMidtransSignature({ ...payload, signature_key: 'bad' }, ENV.MIDTRANS_SIGNATURE_SECRET_KEY), false);
});

test('membership checkout requires a valid signed-in user before any order creation', async () => {
  const oldFetch = global.fetch;
  let fetchCalls = 0;
  global.fetch = async () => { fetchCalls += 1; return new Response('{}', { status: 401 }); };
  try {
    const response = await handleMembershipBillingRequest(
      new Request('https://yufa-finance.test/billing/midtrans/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ package_code: 'monthly', request_key: REQUEST_KEY, amount_idr: 1 })
      }),
      ENV
    );
    assert.equal(response.status, 401);
    assert.equal((await response.json()).code, 'AUTH_REQUIRED');
    assert.equal(fetchCalls, 0);
  } finally {
    global.fetch = oldFetch;
  }
});

test('checkout amount is taken from the database order snapshot, never the frontend amount', async () => {
  const oldFetch = global.fetch;
  const calls = [];
  let snapRequest = null;
  global.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith('/auth/v1/user')) {
      return new Response(JSON.stringify({ id: 'user-123', email: 'member@example.test' }), { status: 200 });
    }
    if (url.endsWith('/rpc/yufa_membership_create_order_v2')) {
      const body = JSON.parse(init.body);
      assert.equal(body.p_user_id, 'user-123');
      assert.equal(body.p_package_code, 'annual');
      assert.equal(body.p_request_key, REQUEST_KEY);
      assert.equal(Object.prototype.hasOwnProperty.call(body, 'p_amount_idr'), false);
      assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer ' + ENV.SUPABASE_SERVICE_ROLE_KEY);
      return new Response(JSON.stringify({
        id: 'order-uuid',
        order_code: ORDER_CODE,
        package_code: 'annual',
        package_name: 'Annual',
        amount_idr: 119000,
        currency: 'IDR',
        duration_months: 12,
        status: 'pending_payment',
        expires_at: '2026-12-11T07:00:00.000Z',
        checkout_url: null
      }), { status: 200 });
    }
    if (url === 'https://app.sandbox.midtrans.com/snap/v1/transactions') {
      snapRequest = JSON.parse(init.body);
      assert.match(init.headers.Authorization, /^Basic /);
      assert.equal(init.headers.Authorization.includes(ENV.MIDTRANS_SERVER_KEY), false);
      return new Response(JSON.stringify({
        token: 'sandbox-snap-token',
        redirect_url: 'https://app.sandbox.midtrans.com/snap/v2/vtweb/sandbox-token'
      }), { status: 201 });
    }
    if (url.endsWith('/rpc/yufa_membership_attach_midtrans_checkout')) {
      const body = JSON.parse(init.body);
      assert.equal(body.p_order_code, ORDER_CODE);
      assert.equal(body.p_redirect_url, 'https://app.sandbox.midtrans.com/snap/v2/vtweb/sandbox-token');
      assert.equal(new Headers(init.headers).get("apikey"), ENV.SUPABASE_SERVICE_ROLE_KEY);
      assert.equal(new Headers(init.headers).get("Authorization"), "Bearer " + ENV.SUPABASE_SERVICE_ROLE_KEY);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }
    throw new Error('Unexpected fetch: ' + url);
  };

  try {
    const response = await handleMembershipBillingRequest(
      new Request('https://yufa-finance.test/billing/midtrans/orders', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer authenticated-user-access-token',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          package_code: 'annual',
          request_key: REQUEST_KEY,
          amount_idr: 1,
          gross_amount: 1,
          currency: 'USD'
        })
      }),
      ENV
    );
    const data = await response.json();
    assert.equal(response.status, 200);
    assert.equal(data.ok, true);
    assert.equal(data.order.amount_idr, 119000);
    assert.equal(snapRequest.transaction_details.gross_amount, 119000);
    assert.equal(snapRequest.transaction_details.order_id, ORDER_CODE);
    assert.equal(snapRequest.expiry.unit, 'minutes');
    assert.equal(snapRequest.expiry.duration, 30);
    // Omitting enabled_payments makes Snap show every method active for this merchant.
    assert.equal(Object.prototype.hasOwnProperty.call(snapRequest, 'enabled_payments'), false);
    assert.equal(calls.some(url => url.includes('xendit')), false);
  } finally {
    global.fetch = oldFetch;
  }
});

test('missing gateway or service credentials fail closed before creating a payment order', async () => {
  const oldFetch = global.fetch;
  let rpcCalled = false;
  global.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith('/auth/v1/user')) return new Response(JSON.stringify({ id: 'user-123' }), { status: 200 });
    if (url.includes('/rpc/')) rpcCalled = true;
    return new Response('{}', { status: 200 });
  };
  try {
    const response = await handleMembershipBillingRequest(
      new Request('https://yufa-finance.test/billing/midtrans/orders', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer user-access-token',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ package_code: 'monthly', request_key: REQUEST_KEY })
      }),
      { MIDTRANS_ENV: 'sandbox' }
    );
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'BILLING_NOT_CONFIGURED');
    assert.equal(rpcCalled, false);
  } finally {
    global.fetch = oldFetch;
  }
});

test('invalid notification signature is rejected before calling Midtrans status or activation RPC', async () => {
  const oldFetch = global.fetch;
  let statusLookup = false;
  global.fetch = async input => {
    if (String(input).includes('/status')) statusLookup = true;
    throw new Error('Unexpected network call');
  };
  try {
    const response = await handleMembershipBillingRequest(
      new Request('https://yufa-finance.test/billing/midtrans/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_id: ORDER_CODE,
          status_code: '200',
          gross_amount: '19900.00',
          signature_key: 'invalid'
        })
      }),
      ENV
    );
    assert.equal(response.status, 401);
    assert.equal((await response.json()).code, 'INVALID_SIGNATURE');
    assert.equal(statusLookup, false);
  } finally {
    global.fetch = oldFetch;
  }
});

test('a signed notification does not activate when the subsequent Midtrans status signature is invalid', async () => {
  const oldFetch = global.fetch;
  let activationRpcCalled = false;
  const notification = {
    order_id: ORDER_CODE,
    status_code: '200',
    gross_amount: '19900.00',
    transaction_id: 'txn-123',
    transaction_status: 'settlement',
    currency: 'IDR'
  };
  notification.signature_key = await signatureFor(notification, ENV.MIDTRANS_SIGNATURE_SECRET_KEY);
  global.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url.includes('/status')) {
      return new Response(JSON.stringify({
        ...notification,
        signature_key: 'invalid-status-signature'
      }), { status: 200 });
    }
    if (url.includes('/rpc/yufa_membership_process_midtrans_event')) activationRpcCalled = true;
    throw new Error('Unexpected network call: ' + url);
  };
  try {
    const response = await handleMembershipBillingRequest(
      new Request('https://yufa-finance.test/billing/midtrans/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(notification)
      }),
      ENV
    );
    assert.equal(response.status, 502);
    assert.equal((await response.json()).code, 'MIDTRANS_STATUS_SIGNATURE_INVALID');
    assert.equal(activationRpcCalled, false);
  } finally {
    global.fetch = oldFetch;
  }
});

test('billing routes reject unexpected HTTP methods and paths', async () => {
  const response = await handleMembershipBillingRequest(
    new Request('https://yufa-finance.test/billing/unknown', { method: 'DELETE' }),
    ENV
  );
  assert.equal(response.status, 404);
  assert.equal((await response.json()).code, 'NOT_FOUND');
});

test('Pages and PWA build include the new membership UI and Worker billing module', () => {
  const build = fs.readFileSync(path.join(root, 'scripts/build-pages.sh'), 'utf8');
  const shell = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
  const workerConfig = fs.readFileSync(path.join(root, 'wrangler.worker.jsonc'), 'utf8');
  const pagesConfig = fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8');
  assert.match(build, /membership-billing-ui\.js/);
  assert.match(build, /membership-billing\.mjs/);
  assert.match(shell, /yufa-finance-shell-v62/);
  assert.match(shell, /\.\/membership-billing-ui\.js/);
  assert.match(workerConfig, /"\/billing\/\*"/);
  assert.match(pagesConfig, /"\/billing\/\*"/);
});

test('Midtrans transaction_time without an offset is interpreted as Jakarta GMT+7', () => {
  assert.equal(toIsoOrNull('2026-12-11 12:34:56'), '2026-12-11T05:34:56.000Z');
  assert.equal(toIsoOrNull('2026-12-11T12:34:56'), '2026-12-11T05:34:56.000Z');
  assert.equal(toIsoOrNull('2026-12-11T12:34:56+07:00'), '2026-12-11T05:34:56.000Z');
  assert.equal(toIsoOrNull('not-a-time'), null);
});

test('DANA status lookup uses transaction ID only, as required by Midtrans', async () => {
  const oldFetch = global.fetch;
  const requested = [];
  const config = { apiOrigin: 'https://api.sandbox.midtrans.com', serverKey: 'server-secret' };
  global.fetch = async input => {
    requested.push(String(input));
    return new Response(JSON.stringify({ order_id: ORDER_CODE, transaction_id: 'txn-dana-123' }), { status: 200 });
  };
  try {
    await requestMidtransStatus(config, ORDER_CODE, 'txn-dana-123', true);
    assert.equal(requested.length, 1);
    assert.match(requested[0], /\/v2\/txn-dana-123\/status$/);
    assert.equal(requested.some(url => url.endsWith('/v2/' + ORDER_CODE + '/status')), false);
  } finally {
    global.fetch = oldFetch;
  }
});

test('DANA status lookup fails closed when no transaction ID is known', async () => {
  const oldFetch = global.fetch;
  let fetchCalls = 0;
  global.fetch = async () => { fetchCalls += 1; throw new Error('Network must not be called'); };
  try {
    await assert.rejects(
      requestMidtransStatus({ apiOrigin: 'https://api.sandbox.midtrans.com', serverKey: 'server-secret' }, ORDER_CODE, '', true),
      error => error.code === 'MIDTRANS_TRANSACTION_ID_REQUIRED'
    );
    assert.equal(fetchCalls, 0);
  } finally {
    global.fetch = oldFetch;
  }
});

test('Midtrans webhook reaches the activation RPC only after notification and Get Status signatures verify', async () => {
  const oldFetch = global.fetch;
  const calls = [];
  const status = {
    order_id: ORDER_CODE,
    transaction_id: 'txn-settlement-1',
    status_code: '200',
    gross_amount: '19900.00',
    currency: 'IDR',
    transaction_status: 'settlement',
    payment_type: 'bank_transfer',
    transaction_time: '2026-12-11 12:34:56'
  };
  status.signature_key = await signatureFor(status, ENV.MIDTRANS_SIGNATURE_SECRET_KEY);
  const notification = {
    order_id: ORDER_CODE,
    transaction_id: status.transaction_id,
    status_code: status.status_code,
    gross_amount: status.gross_amount,
    currency: status.currency,
    transaction_status: status.transaction_status,
    payment_type: status.payment_type
  };
  notification.signature_key = await signatureFor(notification, ENV.MIDTRANS_SIGNATURE_SECRET_KEY);

  global.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith('/status')) return new Response(JSON.stringify(status), { status: 200 });
    if (url.endsWith('/rpc/yufa_membership_process_midtrans_event')) {
      const body = JSON.parse(init.body);
      assert.equal(body.p_order_code, ORDER_CODE);
      assert.equal(body.p_transaction_id, status.transaction_id);
      assert.equal(body.p_amount_idr, 19900);
      assert.equal(body.p_currency, 'IDR');
      assert.equal(body.p_transaction_status, 'settlement');
      assert.equal(body.p_signature_verified, true);
      assert.equal(body.p_status_api_verified, true);
      assert.equal(body.p_transaction_time, '2026-12-11T05:34:56.000Z');
      assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer ' + ENV.SUPABASE_SERVICE_ROLE_KEY);
      return new Response(JSON.stringify({ ok: true, result: 'activated', package_code: 'monthly' }), { status: 200 });
    }
    throw new Error('Unexpected network call: ' + url);
  };

  try {
    const response = await handleMembershipBillingRequest(
      new Request('https://yufa-finance.test/billing/midtrans/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(notification)
      }),
      ENV
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      ok: true,
      result: { ok: true, result: 'activated', package_code: 'monthly' }
    });
    assert.equal(calls.filter(call => call.url.endsWith('/status')).length, 1);
    assert.equal(calls.filter(call => call.url.endsWith('/rpc/yufa_membership_process_midtrans_event')).length, 1);
  } finally {
    global.fetch = oldFetch;
  }
});

test('billing migrations enforce server-only mutations, idempotency, amount checks, and lifetime without expiry', () => {
  const foundation = fs.readFileSync(path.join(root, 'supabase/migrations/20261211091000_yufa_membership_billing_foundation.sql'), 'utf8');
  const activation = fs.readFileSync(path.join(root, 'supabase/migrations/20261211133000_yufa_midtrans_snap_activation.sql'), 'utf8');
  assert.match(foundation, /values\s*\('monthly','Monthly',19900,1,true,1\),\('annual','Annual',119000,12,true,2\),\('lifetime','Lifetime',199000,null,true,3\)/i);
  assert.match(foundation, /create table if not exists public\.yufa_membership_entitlements[\s\S]*?expires_at timestamptz[\s\S]*?source_order_id/i);
  assert.match(activation, /unique index if not exists yufa_membership_orders_user_request_uidx/i);
  assert.match(activation, /revoke all on function public\.yufa_membership_create_order_v2\(uuid,text,uuid\) from public,anon,authenticated/i);
  assert.match(activation, /grant execute on function public\.yufa_membership_create_order_v2\(uuid,text,uuid\) to service_role/i);
  assert.match(activation, /p_signature_verified is distinct from true or p_status_api_verified is distinct from true/i);
  assert.match(activation, /p_status_code='200' and v_fraud='accept' and v_status in \('settlement','capture'\)/i);
  assert.match(activation, /v_status in \('settlement','capture'\) and v_fraud<>'accept'/i);
  assert.match(activation, /p_amount_idr is distinct from v_order\.amount_idr_snapshot/i);
  assert.match(activation, /upper\(coalesce\(p_currency,''\)\) <> v_order\.currency/i);
  assert.match(activation, /unique index if not exists yufa_membership_payments_provider_event_uidx/i);
  assert.match(activation, /values\(v_order\.user_id,'lifetime','lifetime',[\s\S]*?null,v_order\.id,now\(\)\)/i);
  assert.match(activation, /v_start \+ make_interval\(months => v_order\.duration_months_snapshot\)/i);
});

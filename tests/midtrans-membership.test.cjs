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

test('only verified settlement or accepted capture can qualify as successful', () => {
  assert.equal(isMidtransPaymentSuccessful({ status_code: '200', transaction_status: 'settlement' }), true);
  assert.equal(isMidtransPaymentSuccessful({ status_code: '200', transaction_status: 'capture', fraud_status: 'accept' }), true);
  assert.equal(isMidtransPaymentSuccessful({ status_code: '200', transaction_status: 'capture', fraud_status: 'challenge' }), false);
  assert.equal(isMidtransPaymentSuccessful({ status_code: '200', transaction_status: 'capture', fraud_status: 'deny' }), false);
  assert.equal(isMidtransPaymentSuccessful({ status_code: '201', transaction_status: 'settlement' }), false);
  assert.equal(isMidtransPaymentSuccessful({ status_code: '200', transaction_status: 'pending' }), false);
  assert.equal(isMidtransPaymentSuccessful({ status_code: '200', transaction_status: 'expire' }), false);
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
    assert.equal(fetchCalls, 1);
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

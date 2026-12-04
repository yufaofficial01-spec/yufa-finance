'use strict';
const assert = require('node:assert/strict');
const Adapter = require('../cloud/supabase-cloud-adapter.js');

let nextResponse = { data: { is_active: false }, error: null };
const calls = [];
const client = {
  auth: {
    getSession: async () => ({
      data: { session: { user: { id: 'user-test-1' } } },
      error: null
    })
  },
  from(table) {
    calls.push(['from', table]);
    const query = {
      select(columns) { calls.push(['select', columns]); return this; },
      eq(column, value) { calls.push(['eq', column, value]); return this; },
      maybeSingle: async () => nextResponse
    };
    return query;
  },
  rpc: async () => ({ data: null, error: null })
};

async function main() {
  const adapter = Adapter.create(client);
  const endpoint = 'https://push.example.test/subscription/one';

  const inactive = await adapter.getPushSubscriptionStatus(endpoint);
  assert.deepEqual(inactive, { exists: true, active: false });
  assert.deepEqual(calls[0], ['from', 'yufa_push_subscriptions']);
  assert.deepEqual(calls[1], ['select', 'is_active']);
  assert.ok(calls.some((call) => call[0] === 'eq' && call[1] === 'user_id' && call[2] === 'user-test-1'));
  assert.ok(calls.some((call) => call[0] === 'eq' && call[1] === 'device_id' && /^[a-f0-9-]{32,36}$/i.test(call[2])));
  assert.ok(calls.some((call) => call[0] === 'eq' && call[1] === 'endpoint_hash' && /^[a-f0-9]{64}$/.test(call[2])));

  calls.length = 0;
  nextResponse = { data: { is_active: true }, error: null };
  assert.deepEqual(await adapter.getPushSubscriptionStatus(endpoint), { exists: true, active: true });

  nextResponse = { data: null, error: null };
  assert.deepEqual(await adapter.getPushSubscriptionStatus(endpoint), { exists: false, active: false });

  nextResponse = { data: null, error: { message: 'RLS denied', code: '42501' } };
  await assert.rejects(
    adapter.getPushSubscriptionStatus(endpoint),
    (error) => error && error.code === 'PUSH_SUBSCRIPTION_STATUS_FAILED'
  );

  await assert.rejects(
    adapter.getPushSubscriptionStatus(''),
    (error) => error && error.code === 'INVALID_PUSH_SUBSCRIPTION'
  );

  console.log('push-subscription-recovery: inactive, active, missing, RLS error, and invalid endpoint cases passed');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });

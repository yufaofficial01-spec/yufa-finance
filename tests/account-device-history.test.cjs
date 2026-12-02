'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const adapter = fs.readFileSync(path.join(root, 'cloud/supabase-cloud-adapter.js'), 'utf8');
const panel = fs.readFileSync(path.join(root, 'cloud/auth-panel.js'), 'utf8');
const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20261130090000_yufa_account_devices.sql'), 'utf8');

assert.match(adapter, /const DEVICE_TABLE = 'yufa_account_devices'/);
assert.match(adapter, /async function registerCurrentDevice\(\)/);
assert.match(adapter, /async function listMyDevices\(\)/);
assert.match(adapter, /isVerifiedUser\(session\.user\)/);
assert.match(adapter, /onConflict: 'user_id,device_id'/);
assert.match(adapter, /eq\('user_id', session\.user\.id\)/);
assert.match(adapter, /registerCurrentDevice, listMyDevices/);
assert.match(panel, /Perangkat yang login/);
assert.match(panel, /PERANGKAT INI/);
assert.match(panel, /cloud\.registerCurrentDevice\(\)/);
assert.match(panel, /cloud\.listMyDevices\(\)/);
assert.match(migration, /enable row level security/i);
assert.match(migration, /auth\.uid\(\)[\s\S]*?user_id/i);
assert.match(migration, /revoke all on public\.yufa_account_devices from anon/i);
assert.doesNotMatch(migration, /service_role|security definer/i);
assert.match(adapter, /async function signOutOtherSessions\(\)/);
assert.match(adapter, /client\.auth\.signOut\(\{ scope: 'others' \}\)/);
assert.match(adapter, /signOutOtherSessions/);
assert.match(panel, /Riwayat perangkat/);
assert.match(panel, /cloud\.signOutOtherSessions\(\)/);
assert.match(panel, /Token akses yang sudah diterbitkan/);

(async () => {
  const scopes = [];
  const client = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      signOut: async (options) => { scopes.push(options.scope); return { error: null }; }
    },
    from: () => ({}),
    rpc: async () => ({ data: null, error: null })
  };
  const cloud = require('../cloud/supabase-cloud-adapter.js').create(client);
  const result = await cloud.signOutOtherSessions();
  assert.equal(result.ok, true);
  assert.deepEqual(scopes, ['others'], 'other-session revocation must preserve the current device session');

  const failingClient = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      signOut: async () => ({ error: { message: 'network unavailable' } })
    },
    from: () => ({}),
    rpc: async () => ({ data: null, error: null })
  };
  const failingCloud = require('../cloud/supabase-cloud-adapter.js').create(failingClient);
  await assert.rejects(() => failingCloud.signOutOtherSessions(), error => error.code === 'SIGN_OUT_OTHERS_FAILED');
  console.log('account-device-history: 23 assertions passed');
})().catch(error => { console.error(error); process.exitCode = 1; });

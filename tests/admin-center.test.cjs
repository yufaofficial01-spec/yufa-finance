'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('YUFA Admin Center is gated by the server-side owner-only RPC', () => {
  const migration = read('supabase/migrations/20261129165912_add_secure_yufa_admin_overview.sql');
  assert.match(migration, /auth\.uid\(\)/);
  assert.match(migration, /051f713f-feed-4ec7-904c-b0d76bc5fcaf/);
  assert.match(migration, /yusrulfalahh@gmail\.com/);
  assert.match(migration, /email_confirmed_at is not null/);
  assert.match(migration, /security definer/i);
  assert.match(migration, /revoke all on function public\.yufa_admin_overview\(\) from public, anon/i);
  assert.match(migration, /grant execute on function public\.yufa_admin_overview\(\) to authenticated/i);
});

test('Admin client calls only the protected overview RPC and never requests passwords', () => {
  const adapter = read('cloud/supabase-cloud-adapter.js');
  const panel = read('cloud/auth-panel.js');
  const integration = read('cloud/cloud-auth-integration.js');
  assert.match(adapter, /client\.rpc\('yufa_admin_overview'\)/);
  assert.match(adapter, /ADMIN_ACCESS_DENIED/);
  assert.match(panel, /async mountAdminTools\(target\)/);
  assert.match(panel, /cloud\.getAdminOverview\(\)/);
  assert.match(panel, /ownerCanMinimize/);
  assert.match(panel, /yusrulfalahh@gmail\.com/);
  assert.match(panel, /let adminMinimized = false/);
  assert.match(panel, /const collapseKey = 'yufa-admin-center-minimized:yusrulfalahh@gmail\.com'/);
  assert.match(panel, /aria-expanded/);
  assert.match(panel, /target\.hidden = false/);
  assert.match(panel, /dashboard tidak menampilkan kata sandi/);
  assert.match(integration, /mountAdminTools/);
  assert.doesNotMatch(panel, /password_hash|encrypted_password/);
});

test('Admin section is mounted from Settings without changing ordinary account navigation', () => {
  const html = read('index.html');
  assert.match(html, /id="yufa-admin-section"/);
  assert.match(html, /mountAdminTools\?\./);
  assert.match(html, /renderSettingsPage\(\)/);
});

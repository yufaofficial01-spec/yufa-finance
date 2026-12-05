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
  assert.match(panel, /const ADMIN_OVERVIEW_TIMEOUT_MS = 12000/);
  assert.match(panel, /let adminMountSequence = 0/);
  assert.match(panel, /const requestId = \+\+adminMountSequence/);
  assert.match(panel, /const adminEmail = String\(adminSession\?\.user\?\.email/);
  assert.match(panel, /String\(verifiedSession\?\.user\?\.email/);
  assert.match(panel, /Promise\.race\(/);
  assert.match(panel, /isCurrentRequest\(\)/);
  assert.doesNotMatch(panel, /if \(!sessionActive \|\| recoveryPending \|\| typeof cloud\.getAdminOverview/);
  assert.match(panel, /cloud\.getAdminOverview\(\)/);
  assert.match(panel, /ownerCanMinimize/);
  assert.match(panel, /yusrulfalahh@gmail\.com/);
  assert.ok(panel.includes("className: 'yufa-admin-accordion'"));
  assert.ok(panel.includes("accordion.setAttribute('data-yufa-admin-accordion', '')"));
  assert.ok(panel.includes('accordion.open = restoreExpanded'));
  assert.ok(panel.includes("className: 'yufa-chevron'"));
  assert.doesNotMatch(panel, /adminMinimized|collapseKey|yufa-admin-collapse/);
  assert.match(panel, /const collapseKey = 'yufa-admin-center-minimized:yusrulfalahh@gmail\.com'/);
  assert.match(panel, /aria-expanded/);
  assert.match(panel, /target\.hidden = false/);
  assert.match(panel, /Memuat YUFA Admin Center/);
  assert.match(panel, /Sesi admin belum lolos verifikasi server/);
  assert.match(panel, /if \(!ownerCanMinimize\) return hideAdminTarget\(\)/);
  assert.match(panel, /ADMIN_OVERVIEW_TIMEOUT/);
  assert.match(panel, /const latestSession = await withAdminTimeout\(\(\) => cloud\.currentSession\(\)/);
  assert.match(panel, /ADMIN_SESSION_TIMEOUT/);
  assert.match(panel, /dashboard tidak menampilkan kata sandi/);
  assert.match(integration, /mountAdminTools/);
  assert.doesNotMatch(panel, /password_hash|encrypted_password/);
});

test('Admin presence is visible only through the owner-gated Admin Center response', () => {
  const migration = read('supabase/migrations/20261205000100_yufa_admin_presence_device_list_removal.sql');
  const panel = read('cloud/auth-panel.js');
  assert.match(migration, /yusrulfalahh@gmail\.com/);
  assert.match(migration, /'last_seen_at'/);
  assert.match(migration, /'is_online'/);
  assert.match(migration, /interval '2 minutes'/);
  assert.match(migration, /private\.yufa_current_device_session_active\(\)/);
  assert.match(panel, /'Status', 'Terakhir dilihat'/);
  assert.match(panel, /user\.is_online \? 'Online' : 'Offline'/);
  assert.match(panel, /user\.last_seen_at \|\| user\.last_sign_in_at/);
});

test('Admin section is mounted from Settings without changing ordinary account navigation', () => {
  const html = read('index.html');
  assert.match(html, /id="yufa-admin-section"/);
  assert.doesNotMatch(html, /yufa-admin-menu-section/);
  assert.ok(html.includes("mountAdminTools?.(document.getElementById('yufa-admin-section'))"));
  assert.match(html, /mountAdminTools\?\.\(document\.getElementById\('yufa-admin-menu-section'\)\)/);
  assert.match(html, /mountAdminTools\?\./);
  assert.match(html, /renderSettingsPage\(\)/);
  assert.match(html, /function recoverStaleModalLayer\(\)/);
  assert.match(html, /function setupYufaModalLayerGuard\(\)/);
  assert.match(html, /function recoverStaleModalLayer\(\)/);
  assert.match(html, /visible empty modal layer is an invisible full-screen click shield/);
  assert.match(html, /recoverStaleModalLayer\(\);/);
  assert.match(html, /function setupYufaModalLayerGuard\(\)/);
  assert.match(html, /new MutationObserver\(\(\) =>/);
  assert.match(html, /setupYufaModalLayerGuard\(\);/);
});

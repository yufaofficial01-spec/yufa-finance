'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const panel = read('cloud/auth-panel.js');
const adapter = read('cloud/supabase-cloud-adapter.js');
const migration = read('supabase/migrations/20261211085655_yufa_open_signup_account_approval.sql');
const html = read('index.html');
const authCss = read('cloud/auth-panel.css');

assert.match(panel, /input\('Nama lengkap', 'name', 'text', 'name'\)/);
assert.match(panel, /Pendaftaran terbuka untuk siapa pun/);
assert.match(panel, /signInWithGoogle/);
assert.doesNotMatch(panel, /invitationToken|invitation_code|invite_code/i);
assert.match(panel, /DEVELOPER_WHATSAPP_NUMBER = '6285168168331'/);
assert.match(panel, /https:\/\/wa\.me\//);
assert.match(panel, /encodeURIComponent\(message\)/);


assert.ok(panel.includes("className: 'yufa-auth-whatsapp-button mt-4 inline-flex w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-bold'"),
  'WhatsApp action uses its dedicated scoped style without changing its layout classes');
assert.ok(!panel.includes('bg-yufa-primary') && !panel.includes('text-white'));
assert.ok(authCss.includes('.yufa-auth-panel .yufa-auth-whatsapp-button,'));
assert.ok(authCss.includes('background-color: var(--yufa-emerald'));
assert.ok(authCss.includes('color: var(--yufa-primary-foreground'));
assert.ok(authCss.includes('.yufa-auth-panel .yufa-auth-whatsapp-button:hover'));
assert.ok(authCss.includes('.yufa-auth-panel .yufa-auth-whatsapp-button:active'));
assert.ok(authCss.includes('.yufa-auth-panel .yufa-auth-whatsapp-button:focus-visible'));
assert.ok(authCss.includes('outline: 3px solid var(--yufa-ring'));
assert.ok(authCss.includes('@media (prefers-reduced-motion: reduce)'));

function channel(hex) {
  const value = parseInt(hex, 16) / 255;
  return value <= 0.04045 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
}
function luminance(hex) {
  const value = hex.replace('#', '');
  return 0.2126 * channel(value.slice(0, 2)) +
    0.7152 * channel(value.slice(2, 4)) +
    0.0722 * channel(value.slice(4, 6));
}
function contrastRatio(foreground, background) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}
function themeBlock(theme) {
  const marker = '[data-theme="' + theme + '"] {';
  const begin = html.indexOf(marker);
  assert.ok(begin >= 0, 'explicit ' + theme + ' theme tokens exist');
  const finish = html.indexOf('\n    }', begin);
  assert.ok(finish > begin, theme + ' theme block is closed');
  return html.slice(begin, finish);
}
function themeToken(block, name) {
  const match = block.match(new RegExp(name + ':\\s*(#[0-9a-f]{6})', 'i'));
  assert.ok(match, 'theme token ' + name + ' exists');
  return match[1];
}
for (const [name, block, surface] of [
  ['dark', themeBlock('dark'), '#0d1d33'],
  ['light', themeBlock('light'), '#ffffff']
]) {
  const background = themeToken(block, '--yufa-emerald');
  const foreground = themeToken(block, '--yufa-primary-foreground');
  assert.ok(contrastRatio(foreground, background) >= 4.5,
    name + ' WhatsApp button text meets WCAG AA 4.5:1');
  assert.ok(contrastRatio(background, surface) >= 3,
    name + ' WhatsApp button boundary meets WCAG 3:1');
}
assert.match(panel, /Status Email: Sudah Terverifikasi/);
assert.match(panel, /Status Akun: Menunggu Persetujuan Pengembang/);
assert.match(panel, /renderApprovalGate\(approval, session, null\)/);
assert.match(panel, /hydrationStage = 'account-approval'/);
assert.ok(panel.indexOf("hydrationStage = 'account-approval'") < panel.indexOf("hydrationStage = 'device-registration'"),
  'approval status must be checked before device registration and finance hydration');
assert.match(panel, /const approval = await cloud\.getAccountApprovalStatus\(activeSession\)/);
assert.match(panel, /cloud\.adminManageAccount\(user\.id, action, reason, confirmation\)/);
assert.match(panel, /Audit log tindakan admin/);
assert.match(panel, /yusrulfalahh@gmail\.com/);

assert.match(adapter, /options\.data = \{ full_name: displayName \}/);
assert.match(adapter, /client\.rpc\('yufa_get_my_account_approval'\)/);
assert.match(adapter, /getAccountApprovalStatus/);
assert.match(adapter, /client\.rpc\('yufa_admin_manage_account'/);
assert.match(adapter, /async function signInWithGoogle/);

assert.match(migration, /create table if not exists public\.yufa_account_approvals/i);
assert.match(migration, /pending_email_verification/);
assert.match(migration, /pending_developer_approval/);
assert.match(migration, /after insert or update of email, email_confirmed_at on auth\.users/i);
assert.match(migration, /if new\.email is distinct from old\.email then[\s\S]*?status = 'pending_email_verification'[\s\S]*?email_verified_at = null/i);
assert.match(migration, /when pg_catalog\.lower\(new\.email\) = 'yusrulfalahh@gmail\.com' then 'approved'/i);
assert.match(migration, /excluded\.email_verified_at is null[\s\S]*?then 'pending_email_verification'/i);
assert.match(migration, /status = 'approved'[\s\S]*?then 'pending_email_verification'/i);
assert.match(migration, /then 'pending_developer_approval'/i);
assert.match(migration, /'approved'/);
assert.match(migration, /on conflict \(user_id\) do nothing/i);
assert.match(migration, /alter table public\.yufa_user_data enable row level security/i);
assert.match(migration, /as restrictive/i);
assert.match(migration, /using \(private\.yufa_current_account_approved\(\)\)/i);
assert.match(migration, /with check \(private\.yufa_current_account_approved\(\)\)/i);

for (const table of ['yufa_family_spaces','yufa_family_members','yufa_family_data','yufa_family_invitations']) {
  assert.match(migration, new RegExp('alter table public\\.' + table + ' enable row level security', 'i'));
  assert.match(migration, new RegExp(table + '_requires_approved_account', 'i'));
}
assert.ok(migration.includes('create or replace function private.yufa_family_accept_invitation'));
assert.ok(migration.includes('or not private.yufa_current_account_approved()'));
assert.match(migration, /APPROVED_ACCOUNT_AND_ACTIVE_DEVICE_REQUIRED/);
assert.match(migration, /lower\(u\.email\) = 'yusrulfalahh@gmail\.com'/i);
assert.doesNotMatch(migration, /v_admin_id <> '[0-9a-f-]{36}'::uuid/i);
assert.match(migration, /pg_catalog\.lower\(new\.email\) = 'yusrulfalahh@gmail\.com'[\s\S]*?then 'approved'/i);
assert.match(migration, /pg_catalog\.lower\(u\.email\) = 'yusrulfalahh@gmail\.com'/i);
assert.match(migration, /private\.yufa_current_device_session_active\(\)/i);
assert.match(migration, /public\.yufa_admin_manage_account/i);
assert.match(migration, /account\.approval_revoked/);
assert.match(migration, /account\.deleted/);
assert.match(migration, /delete from auth\.users where id = p_target_user_id/i);
assert.match(migration, /ACCOUNT_OWNS_FAMILY_WORKSPACE/);
assert.match(migration, /returning id into v_audit_id/i);
assert.match(migration, /public\.yufa_account_approval_audit/);
assert.match(migration, /revoke all on function public\.yufa_admin_manage_account\(uuid, text, text, text\)\s+from public, anon/i);
assert.match(migration, /grant execute on function public\.yufa_admin_manage_account\(uuid, text, text, text\)\s+to authenticated/i);

assert.doesNotMatch(html, /membership-billing-ui\.js|Paket & Membership|renderMembershipPage/);
console.log('account-approval-workflow: static security and flow assertions passed');

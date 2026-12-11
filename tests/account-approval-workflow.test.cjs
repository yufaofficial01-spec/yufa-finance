'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const panel = read('cloud/auth-panel.js');
const adapter = read('cloud/supabase-cloud-adapter.js');
const migration = read('supabase/migrations/20261211145600_yufa_open_signup_account_approval.sql');
const html = read('index.html');

assert.match(panel, /input\('Nama lengkap', 'name', 'text', 'name'\)/);
assert.match(panel, /Pendaftaran terbuka untuk siapa pun/);
assert.doesNotMatch(panel, /signInWithGoogle|invitationToken|invitation_code|invite_code/i);
assert.match(panel, /DEVELOPER_WHATSAPP_NUMBER = '6285168168331'/);
assert.match(panel, /https:\/\/wa\.me\//);
assert.match(panel, /encodeURIComponent\(message\)/);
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
assert.doesNotMatch(adapter, /signInWithGoogle/);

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

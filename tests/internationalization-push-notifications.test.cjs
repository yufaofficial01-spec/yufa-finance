'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const edge = fs.readFileSync(path.join(root, 'supabase/functions/agenda-push-dispatch/index.ts'), 'utf8');
const migration = fs.readFileSync(
  path.join(root, 'supabase/migrations/20261212083000_yufa_international_push_preferences.sql'),
  'utf8'
);
const budgetTimezoneMigration = fs.readFileSync(
  path.join(root, 'supabase/migrations/20261212140000_yufa_budget_alert_account_timezone.sql'),
  'utf8'
);
const workflow = fs.readFileSync(path.join(root, '.github/workflows/test.yml'), 'utf8');
const approvalReadMigration = fs.readFileSync(
  path.join(root, 'supabase/migrations/20261212190000_yufa_grant_push_approval_service_role_select.sql'),
  'utf8'
);
const pushRlsPerformanceMigration = fs.readFileSync(
  path.join(root, 'supabase/migrations/20261212200000_yufa_optimize_push_subscription_rls_and_fk_indexes.sql'),
  'utf8'
);

test('financial due reminders resolve each account timezone from a validated IANA identifier', () => {
  assert.match(migration, /pg_catalog\.pg_timezone_names/);
  assert.match(migration, /settings,internationalization,timezone/);
  assert.ok(migration.includes("), 'Asia/Jakarta') as local_time_zone"));
  assert.match(migration, /\(pg_catalog\.now\(\) at time zone zone\.local_time_zone\)::date as local_today/);
  assert.ok((migration.match(/at time zone local_time_zone/g) || []).length >= 6);
  assert.doesNotMatch(migration, /\(due_date(?: - 1)?\)::timestamp at time zone 'Asia\/Jakarta'/);
});

test('push locale RPC returns only a user identifier and an approved language code', () => {
  assert.match(migration, /function public\.yufa_get_push_notification_languages\(p_user_ids uuid\[\]\)/);
  assert.match(migration, /returns table \(\s*user_id uuid,\s*language text/s);
  assert.match(migration, /when 'en' then 'en'\s*when 'ar' then 'ar'/s);
  assert.match(migration, /d\.user_id = any\(coalesce\(p_user_ids, array\[\]::uuid\[\]\)\)/);
  assert.match(migration, /revoke all on function public\.yufa_get_push_notification_languages\(uuid\[\]\) from public, anon, authenticated/);
  assert.match(migration, /grant execute on function public\.yufa_get_push_notification_languages\(uuid\[\]\) to service_role/);
  assert.doesNotMatch(migration.slice(migration.indexOf('create or replace function public.yufa_get_push_notification_languages'), migration.length), /select\s+d\.user_id,\s*d\.state/s);
});

test('push subscription RLS remains owner-scoped and uses initplan-safe auth checks', () => {
  for (const policy of [
    'Users can read own push subscriptions',
    'Users can register own push subscriptions',
    'Users can update own push subscriptions',
    'Users can delete own push subscriptions'
  ]) assert.ok(pushRlsPerformanceMigration.includes(`drop policy if exists "${policy}"`));
  assert.equal(pushRlsPerformanceMigration.split('(select auth.uid()) = user_id').length - 1, 5);
  assert.match(pushRlsPerformanceMigration, /create index if not exists yufa_account_approval_audit_actor_user_id_idx/);
  assert.match(pushRlsPerformanceMigration, /create index if not exists yufa_account_approvals_decided_by_idx/);
  assert.match(pushRlsPerformanceMigration, /create index if not exists yufa_account_devices_revoked_by_idx/);
  assert.match(pushRlsPerformanceMigration, /create index if not exists yufa_device_sessions_revoked_by_idx/);
});

test('push dispatcher can read approved recipients using only the server role', () => {
  assert.match(edge, /from\("yufa_account_approvals"\)[\s\S]*select\("user_id"\)[\s\S]*eq\("status", "approved"\)/);
  assert.match(approvalReadMigration, /grant select on table public\.yufa_account_approvals to service_role/i);
  assert.doesNotMatch(approvalReadMigration, /grant select on table public\.yufa_account_approvals to (anon|authenticated)/i);
  assert.doesNotMatch(approvalReadMigration, /disable row level security/i);
});

test('Edge Function batches language lookups and falls back without blocking reminder delivery', () => {
  assert.match(edge, /function fetchNotificationLanguages\(/);
  assert.match(edge, /const pageSize = 500/);
  assert.match(edge, /yufa_get_push_notification_languages/);
  assert.match(edge, /function fetchNotificationLanguagesOrDefault\(/);
  assert.match(edge, /catch \(_\) \{\s*\/\/ Keep reminders deliverable/s);
});

test('agenda, financial and activity push payloads use the account language', () => {
  assert.match(edge, /localizeAgendaReminder\(/);
  assert.match(edge, /localizeFinancialReminder\(/);
  assert.match(edge, /localizeActivityNotification\(/);
  assert.match(edge, /agendaLanguages\.get\(userId\) \|\| "id"/);
  assert.match(edge, /financialLanguages\.get\(userId\) \|\| "id"/);
  assert.match(edge, /activityLanguages\.get\(String\(candidate\.user_id\)\) \|\| "id"/);
});

test('CI executes timezone and push localization tests and type-checks the Edge Function', () => {
  assert.match(workflow, /deno test supabase\/functions\/agenda-push-dispatch\/time\.test\.ts supabase\/functions\/agenda-push-dispatch\/localization\.test\.ts/);
  assert.match(workflow, /deno check --config supabase\/functions\/agenda-push-dispatch\/deno\.json supabase\/functions\/agenda-push-dispatch\/index\.ts/);
});

test('daily and category budget threshold alerts use the account IANA time zone', () => {
  assert.match(budgetTimezoneMigration, /pg_catalog\.pg_timezone_names/);
  assert.match(budgetTimezoneMigration, /settings,internationalization,timezone/);
  assert.match(budgetTimezoneMigration, /v_today := \(pg_catalog\.now\(\) at time zone v_time_zone\)::date/);
  assert.ok(budgetTimezoneMigration.includes("v_time_zone := coalesce(v_time_zone, 'Asia/Jakarta')"));
  assert.doesNotMatch(budgetTimezoneMigration, /at time zone 'Asia\/Jakarta'/);
  assert.match(budgetTimezoneMigration, /create or replace function private\.yufa_budget_transition_label/);
});


test('bill reminder payment history ignores cancelled, voided, deleted, pending, and orphaned transactions', () => {
  assert.match(migration, /coalesce\(pg_catalog\.lower\(tx\.value ->> 'status'\), 'completed'\)[\s\S]*not in \('pending','cancelled','canceled','void','voided','deleted','rejected'\)/);
  for (const flag of ['deleted', 'isDeleted', 'voided', 'isCancelled', 'cancelled']) {
    assert.ok(migration.includes(`tx.value ->> '${flag}' is distinct from 'true'`), flag);
  }
  assert.match(migration, /tx\.value ->> 'id' = h\.value ->> 'transactionId'/);
  assert.match(migration, /tx\.value ->> 'billId' = b\.bill ->> 'id'/);
});

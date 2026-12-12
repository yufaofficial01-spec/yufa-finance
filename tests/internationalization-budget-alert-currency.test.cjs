'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const migration = fs.readFileSync(
  path.join(__dirname, '..', 'supabase', 'migrations', '20261212140000_yufa_budget_alert_account_timezone.sql'),
  'utf8'
);
const start = migration.indexOf('create or replace function private.yufa_budget_transition_label');
const end = migration.indexOf('revoke all on function private.yufa_budget_transition_label', start);
assert.ok(start >= 0 && end > start, 'budget alert function must exist in the additive migration');
const sql = migration.slice(start, end);

test('category budget alerts compare expenses only in the budget currency', () => {
  assert.match(sql, /v_budget ->> 'currencyCode'/);
  assert.match(sql, /tx\.currency_code = v_currency/);
  assert.match(sql, /wallet\.currency_code/);
  assert.match(sql, /v_new_default_currency/);
  assert.match(sql, /v_old_default_currency/);
});

test('daily budget alerts aggregate limits and spending independently per currency', () => {
  assert.match(sql, /group by currency_code/);
  assert.match(sql, /v_daily_currency\.currency_code/);
  assert.match(sql, /v_new_daily_spent/);
  assert.match(sql, /v_old_daily_spent/);
  assert.match(sql, /-- Daily limits and spending are evaluated independently per currency/);
});

test('legacy records retain a deterministic account-base fallback without rewriting stored data', () => {
  assert.match(sql, /accountBaseCurrency/);
  assert.match(sql, /settings,currency/);
  assert.match(sql, /'IDR'/);
  assert.doesNotMatch(sql, /update\s+public\.yufa_user_data/i);
  assert.doesNotMatch(sql, /delete\s+from\s+public\.yufa_user_data/i);
});

test('legacy accounts without a saved IANA zone keep the historical Jakarta reminder and budget-alert schedule', () => {
  const internationalReminderMigration = read('supabase/migrations/20261212083000_yufa_international_push_preferences.sql');
  const budgetAlertMigration = read('supabase/migrations/20261212140000_yufa_budget_alert_account_timezone.sql');
  assert.match(internationalReminderMigration, /\), 'Asia\\/Jakarta'\) as local_time_zone/);
  assert.match(budgetAlertMigration, /v_time_zone := coalesce\(v_time_zone, 'Asia\\/Jakarta'\)/);
  assert.doesNotMatch(internationalReminderMigration, /\), 'UTC'\) as local_time_zone/);
  assert.doesNotMatch(budgetAlertMigration, /v_time_zone := coalesce\(v_time_zone, 'UTC'\)/);
});
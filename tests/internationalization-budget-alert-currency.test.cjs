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
  assert.ok(sql.includes("v_budget ->> 'currencyCode'"));
  assert.ok(sql.includes('tx.currency_code = v_currency'));
  assert.ok(sql.includes('wallet.currency_code'));
  assert.ok(sql.includes('v_new_default_currency'));
  assert.ok(sql.includes('v_old_default_currency'));
});

test('monthly budget alerts exclude orphaned wallets and reject malformed transaction dates', () => {
  assert.equal(sql.split('join lateral (').length - 1, 4);
  assert.ok(!sql.toLowerCase().includes('left join lateral'));
  assert.equal(
    sql.split("private.yufa_try_date(tx.value ->> 'date') is not null").length - 1,
    2
  );
  assert.equal(
    sql.split("pg_catalog.to_char(private.yufa_try_date(tx.value ->> 'date'), 'YYYY-MM') = v_month").length - 1,
    2
  );
  assert.ok(sql.includes("v_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'"));
});

test('daily transfer-fee budget alerts require both source and destination wallets to exist', () => {
  assert.ok(sql.includes("jsonb_typeof(p_new -> 'wallets')"));
  assert.ok(sql.includes("jsonb_typeof(p_old -> 'wallets')"));
  assert.equal(
    sql.split("to_wallet.value ->> 'id' = tx.value ->> 'toWalletId'").length - 1,
    2
  );
  assert.ok(sql.includes("tx.value ->> 'toWalletId' <> tx.value ->> 'walletId'"));
});

test('daily budget alerts aggregate limits and spending independently per currency', () => {
  assert.ok(sql.includes('group by currency_code'));
  assert.ok(sql.includes('v_daily_currency.currency_code'));
  assert.ok(sql.includes('v_new_daily_spent'));
  assert.ok(sql.includes('v_old_daily_spent'));
  assert.ok(sql.includes('-- Daily limits and spending are evaluated independently per currency'));
});

test('legacy records retain a deterministic account-base fallback without rewriting stored data', () => {
  assert.ok(sql.includes('accountBaseCurrency'));
  assert.ok(sql.includes('settings,currency'));
  assert.ok(sql.includes("'IDR'"));
  assert.ok(!/update\s+public\.yufa_user_data/i.test(sql));
  assert.ok(!/delete\s+from\s+public\.yufa_user_data/i.test(sql));
});

test('legacy accounts without a saved IANA zone keep the historical Jakarta reminder and budget-alert schedule', () => {
  const internationalReminderMigration = fs.readFileSync(
    path.join(__dirname, '..', 'supabase', 'migrations', '20261212083000_yufa_international_push_preferences.sql'),
    'utf8'
  );
  const budgetAlertMigration = migration;
  assert.ok(internationalReminderMigration.includes("), 'Asia/Jakarta') as local_time_zone"));
  assert.ok(budgetAlertMigration.includes("v_time_zone := coalesce(v_time_zone, 'Asia/Jakarta')"));
  assert.ok(!internationalReminderMigration.includes("), 'UTC') as local_time_zone"));
  assert.ok(!budgetAlertMigration.includes("v_time_zone := coalesce(v_time_zone, 'UTC')"));
});


test('budget alerts exclude voided and explicitly cancelled transactions in every old/new comparison', () => {
  assert.equal(sql.split("not in ('void','voided'").length - 1, 4);
  assert.equal(sql.split("tx.value ->> 'voided' is distinct from 'true'").length - 1, 4);
  for (const flag of ['isCancelled', 'cancelled']) {
    assert.equal(sql.split(`tx.value ->> '${flag}' is distinct from 'true'`).length - 1, 4);
  }
});

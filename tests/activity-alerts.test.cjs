'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const migration = read('supabase/migrations/20261205000400_yufa_specific_activity_and_budget_alerts.sql');
const dispatcher = read('supabase/functions/agenda-push-dispatch/index.ts');
const baseActivityMigration = read('supabase/migrations/20261204120000_yufa_cross_device_activity_push.sql');
const html = read('index.html');
const activitySummaryMigration = read('supabase/migrations/20261205000200_yufa_activity_push_summaries.sql');

test('activity migration contains complete, balanced SQL function bodies', () => {
  assert.equal((migration.match(/create or replace function /g) || []).length, 3);
  assert.equal((migration.match(/as \$function\$/g) || []).length, 3);
  assert.equal((migration.match(/\$function\$;/g) || []).length, 3);
});

test('cross-device notifications identify transaction type and category', () => {
  assert.match(migration, /Pemasukan baru berhasil dicatat/);
  assert.match(migration, /Pengeluaran baru berhasil dicatat/);
  assert.match(migration, /Transfer antar-dompet berhasil dicatat/);
  assert.match(migration, /v_new_transaction ->> 'category'/);
  assert.match(migration, /Pemasukan diperbarui/);
  assert.match(migration, /Pengeluaran diperbarui/);
});

test('cross-device notifications identify bills and debt/receivable records', () => {
  assert.match(migration, /new\.state -> 'debts' is distinct from old\.state -> 'debts'/);
  assert.match(migration, /Data piutang diperbarui/);
  assert.match(migration, /Data utang diperbarui/);
  assert.match(migration, /counterparty/);
  assert.match(migration, /Tagihan rutin diperbarui/);
  assert.match(migration, /v_changed_record ->> 'title'/);
  assert.match(migration, /calendarAgendas/);
  assert.match(migration, /Dompet diperbarui/);
  assert.match(migration, /Target impian diperbarui/);
  assert.match(migration, /Kategori transaksi diperbarui/);
});

test('budget warnings are emitted only when a threshold is crossed', () => {
  assert.match(migration, /v_new_spent >= v_limit and v_old_spent < v_limit/);
  assert.match(migration, /v_new_spent >= v_limit \* 0\.8 and v_old_spent < v_limit \* 0\.8/);
  assert.match(migration, /\|\| ' terlampaui'/);
  assert.match(migration, /\|\| ' mendekati batas'/);
  assert.match(migration, /v_budget_alert_label := private\.yufa_budget_transition_label/);
  assert.match(migration, /Anggaran harian terlampaui/);
  assert.match(migration, /Pengeluaran hari ini mendekati batas anggaran harian/);
  assert.match(migration, /v_daily_limit := v_monthly_limit \/ v_days_in_month/);
  assert.match(migration, /not in \('void', 'cancelled', 'canceled', 'deleted', 'rejected', 'pending'\)/);
  assert.match(migration, /isDeleted' is distinct from 'true'/);
});

test('local budget transitions notify the current device without duplicating cloud snapshots', () => {
  assert.match(html, /function _yufaBudgetTransitionMessage\(previousState, nextState\)/);
  assert.match(html, /calculateDailySpendingStatus\(\{\}, \{ state: previousState, date: today \}\)/);
  assert.match(html, /getBudgetOverview\(nextState, month\)/);
  assert.match(html, /if \(budgetMessage\) showToast\(budgetMessage, 'success'\)/);
  assert.match(html, /!\/\^\(cloud-\|remote-\|sync-\)\/i\.test/);
});

test('activity delivery remains cross-device, idempotent and privacy-minimal', () => {
  assert.match(activitySummaryMigration, /s\.device_id <> e\.source_device_id/);
  assert.match(baseActivityMigration, /unique \(event_id, endpoint_hash\)/);
  assert.match(dispatcher, /candidate\.activity_label/);
  assert.match(dispatcher, /tag: "yufa-account-activity-/);
  assert.match(migration, /interval '7 days'/);
  assert.match(migration, /delivered\.status in \('sent', 'expired'\)/);
  assert.doesNotMatch(migration, /v_new_transaction ->> 'amount'/);
  assert.doesNotMatch(migration, /v_new_transaction ->> 'note'/);
});

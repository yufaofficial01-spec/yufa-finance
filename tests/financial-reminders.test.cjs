'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const migration = read('supabase/migrations/20261205000300_yufa_financial_due_date_push_reminders.sql');
const edge = read('supabase/functions/agenda-push-dispatch/index.ts');

test('financial reminders cover recurring bills, payables and receivables', () => {
  assert.match(migration, /jsonb_array_elements\([\s\S]*?state -> 'bills'/);
  assert.match(migration, /jsonb_array_elements\([\s\S]*?state -> 'debts'/);
  assert.match(migration, /r\.value ->> 'kind' in \('payable', 'receivable'\)/);
  assert.match(migration, /amount > paid/);
});

test('financial reminders schedule the day before and due date at Asia/Jakarta midnight', () => {
  assert.match(migration, /'ONE_DAY_BEFORE'/);
  assert.match(migration, /'DUE_TODAY'/);
  assert.match(migration, /'OVERDUE_DAILY'/);
  assert.match(migration, /\(\(due_date - 1\)::timestamp at time zone 'Asia\/Jakarta'\)/);
  assert.match(migration, /\(due_date::timestamp at time zone 'Asia\/Jakarta'\)/);
  assert.match(migration, /local_today::timestamp at time zone 'Asia\/Jakarta'/);
});

test('paid bills and fully paid debts are excluded', () => {
  assert.match(migration, /not exists \([\s\S]*?paymentHistory[\s\S]*?billId[\s\S]*?billDueDate[\s\S]*?type' = 'expense'/);
  assert.match(migration, /amount > paid/);
});

test('financial push delivery is idempotent and server-only', () => {
  assert.match(migration, /unique \(user_id, reminder_id, reminder_kind, scheduled_for, endpoint_hash\)/);
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /revoke all on public\.yufa_financial_push_delivery_ledger from public, anon, authenticated/i);
  assert.match(migration, /grant all on public\.yufa_financial_push_delivery_ledger to service_role/i);
  assert.match(migration, /grant execute on function public\.yufa_get_financial_reminder_candidates\(\) to service_role/i);
});

test('dispatcher uses active subscriptions, delivery ledger and bounded retry', () => {
  assert.match(edge, /yufa_get_financial_reminder_candidates/);
  assert.match(edge, /yufa_financial_push_delivery_ledger/);
  assert.match(edge, /financialLookbackMs = 24 \* 60 \* 60 \* 1000/);
  assert.match(edge, /attempts >= 5/);
  assert.match(edge, /status === "sent" \|\| existing\.status === "expired"/);
  assert.match(edge, /financialScanned, financialSent, financialSkipped, financialFailed/);
  assert.match(edge, /candidate\.body/);
  assert.match(edge, /fetchAllApprovedUserIds/);
  assert.match(edge, /approvedUserIds\.has\(String\(candidate\.user_id \|\| ""\)\)/);
  assert.match(edge, /TTL: 86400/);
});

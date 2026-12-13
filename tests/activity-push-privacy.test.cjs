'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const migration = fs.readFileSync(
  path.join(__dirname, '..', 'supabase/migrations/20261212230000_yufa_privacy_safe_activity_push_labels.sql'),
  'utf8'
);

const financialMigration = fs.readFileSync(
  path.join(__dirname, '..', 'supabase/migrations/20261212083000_yufa_international_push_preferences.sql'),
  'utf8'
);

test('cross-device activity push uses fixed privacy-safe labels only', () => {
  assert.match(migration, /create or replace function private\.yufa_enqueue_activity_push_event/);
  assert.match(migration, /security definer[\s\S]*set search_path = ''/);
  assert.match(migration, /on conflict \(user_id, revision\) do nothing/);

  // User-controlled names, notes, amounts, merchants and category text must never
  // be concatenated into a lock-screen activity label.
  assert.doesNotMatch(migration, /v_activity_label\s*\|\|/i);
  assert.doesNotMatch(migration, /v_activity_label\s*:=\s*[^;\n]*\|\|/i);
  assert.doesNotMatch(migration, /->>\s*'(?:title|name|category|merchant|note|amount|walletName|counterparty)'/i);

  assert.match(migration, /'Pemasukan baru berhasil dicatat'/);
  assert.match(migration, /'Pengeluaran baru berhasil dicatat'/);
  assert.match(migration, /'Transfer antar-dompet berhasil dicatat'/);
  assert.match(migration, /'Agenda berhasil ditambahkan'/);
  assert.match(migration, /'Data dompet berhasil diperbarui'/);
  assert.match(migration, /'Aktivitas umum YUFA Finance diperbarui'/);

  // Only exact generic daily-budget labels may survive from the budget helper.
  assert.match(migration, /v_budget_alert_label in \([\s\S]*'Anggaran harian terlampaui'[\s\S]*'Pengeluaran hari ini mendekati batas anggaran harian'[\s\S]*\)/);
  assert.match(migration, /revoke all on function private\.yufa_enqueue_activity_push_event\(\)[\s\S]*from public, anon, authenticated/);
});

test('financial push reminders use generic copy and never read user-entered names', () => {
  assert.ok(financialMigration.includes('create or replace function public.yufa_get_financial_reminder_candidates'));
  assert.ok(financialMigration.includes("'Pengingat tagihan'::text as title"));
  assert.ok(financialMigration.includes("'Pengingat kewajiban'::text as title"));
  assert.doesNotMatch(financialMigration, /counterparty|b\.value ->> 'title'/i);
  assert.doesNotMatch(financialMigration, /title \|\|/i);
  assert.ok(financialMigration.includes('Ada tagihan atau kewajiban yang jatuh tempo besok'));
  assert.ok(financialMigration.includes('Ada tagihan atau kewajiban yang jatuh tempo hari ini'));
  assert.ok(financialMigration.includes('Ada tagihan atau kewajiban yang melewati tanggal jatuh tempo'));
});

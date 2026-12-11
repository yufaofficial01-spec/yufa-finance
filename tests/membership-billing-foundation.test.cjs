'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const migrationPath = 'supabase/migrations/20261211091000_yufa_membership_billing_foundation.sql';

test('membership catalog seeds the owner-approved initial prices without overwriting admin changes', () => {
  const sql = read(migrationPath);
  assert.match(sql, /'monthly','Monthly',19900,1,true,1/);
  assert.match(sql, /'annual','Annual',119000,12,true,2/);
  assert.match(sql, /'lifetime','Lifetime',199000,null,true,3/);
  assert.match(sql, /on conflict \(code\) do nothing/i);
});

test('membership billing tables are RLS-enabled and browser writes are revoked', () => {
  const sql = read(migrationPath);
  for (const table of ['packages','orders','payments','entitlements','webhook_events','manual_reviews','audit_log']) {
    assert.match(sql, new RegExp('alter table public\\.yufa_membership_' + table + ' enable row level security', 'i'));
  }
  assert.match(sql, /revoke all on public\.yufa_membership_packages[\s\S]*from anon,authenticated/i);
  assert.match(sql, /grant select on public\.yufa_membership_packages[\s\S]*to authenticated/i);
  assert.match(sql, /user_id=\(select auth\.uid\(\)\)/i);
});

test('checkout order creation snapshots the active package price and duration server-side', () => {
  const sql = read(migrationPath);
  assert.match(sql, /function public\.yufa_membership_create_order\(p_package_code text\)/i);
  assert.match(sql, /where code=p_package_code and is_active for share/i);
  assert.match(sql, /package_name_snapshot,amount_idr_snapshot,currency,duration_months_snapshot/i);
  assert.match(sql, /v_package\.display_name,v_package\.price_idr,'IDR',v_package\.duration_months/i);
  assert.match(sql, /grant execute on function public\.yufa_membership_create_order\(text\) to authenticated/i);
});

test('Lifetime is non-expiring while Monthly and Annual retain their duration snapshots', () => {
  const sql = read(migrationPath);
  assert.match(sql, /code = 'monthly' and duration_months = 1/i);
  assert.match(sql, /code = 'annual' and duration_months = 12/i);
  assert.match(sql, /code = 'lifetime' and duration_months is null/i);
  assert.match(sql, /status='lifetime' and package_code='lifetime' and expires_at is null/i);
});

test('active recurring members may place renewal orders but Lifetime members cannot repurchase', () => {
  const sql = read(migrationPath);
  assert.match(sql, /e\.status='lifetime'\) then raise exception 'Lifetime entitlement already exists'/i);
  assert.doesNotMatch(sql, /Active entitlement already exists/i);
});

test('dynamic marketing comparisons use only active packages and return null when a comparison is incomplete', () => {
  const sql = read(migrationPath);
  assert.match(sql, /where is_active/i);
  assert.match(sql, /annual_saving_idr/i);
  assert.match(sql, /lifetime_extra_vs_annual_idr/i);
  assert.match(sql, /two_annual_saving_vs_lifetime_idr/i);
  assert.match(sql, /else null end/i);
});

test('billing foundation does not rewrite finance state or assign legacy users a default entitlement', () => {
  const sql = read(migrationPath);
  assert.doesNotMatch(sql, /truncate\s|delete\s+from\s+public\.yufa_user_data|update\s+public\.yufa_user_data/i);
  assert.doesNotMatch(sql, /insert\s+into\s+public\.yufa_membership_entitlements/i);
  assert.match(sql, /on delete restrict/i);
});

test('membership admin price changes are guarded by the confirmed owner identity and audited', () => {
  const sql = read(migrationPath);
  assert.match(sql, /051f713f-feed-4ec7-904c-b0d76bc5fcaf/);
  assert.match(sql, /yusrulfalahh@gmail\.com/);
  assert.match(sql, /email_confirmed_at is not null/i);
  assert.match(sql, /function public\.yufa_membership_admin_set_package/i);
  assert.match(sql, /'package\.updated'/i);
});

test('gateway event and transaction identifiers have uniqueness constraints for idempotency', () => {
  const sql = read(migrationPath);
  assert.match(sql, /unique\(provider,provider_transaction_id\)/i);
  assert.match(sql, /unique\(provider,event_key\)/i);
});
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const currency = require('../currency-core.js');

const PROVIDER = 'Rates By Exchange Rate API';
const UPDATED_AT = '2026-12-12T02:00:00.000Z';
const BASE = 'USD';
const SECRET = 'test-only-fx-proof-secret';

function canonicalRate(value) {
  return Number(value).toFixed(12).replace(/(?:\\.0+|(\\.\\d*?[1-9])0+)$/, '$1');
}

function signRate(base, quote, rate, updatedAt = UPDATED_AT, provider = PROVIDER) {
  const message = `yufa-fx-proof-v1|${base}|${quote}|${canonicalRate(rate)}|${updatedAt}|${provider}`;
  return crypto.createHmac('sha256', SECRET).update(message, 'utf8').digest('hex');
}

function signedRates(overrides = {}) {
  const rates = { USD: '1', EUR: '0.9', IDR: '16000', MAD: '10', ...overrides };
  const rateProofs = Object.fromEntries(
    Object.entries(rates).map(([quote, rate]) => [quote, signRate(BASE, quote, rate)])
  );
  return {
    base: BASE,
    rates,
    rateProofs,
    proofVersion: 1,
    proofsAvailable: true,
    updatedAt: UPDATED_AT,
    provider: PROVIDER,
    status: 'fresh'
  };
}

test('cross-currency financial snapshots fail closed without server-issued rate proofs', () => {
  const result = currency.createConversionSnapshot('100', 'USD', 'EUR', {
    base: BASE,
    rates: { USD: '1', EUR: '0.9' },
    updatedAt: UPDATED_AT,
    provider: PROVIDER,
    status: 'fresh'
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'FX_RATE_PROOF_REQUIRED');
});

test('cross-currency snapshots carry both signed provider rates and immutable source metadata', () => {
  const rates = signedRates();
  const result = currency.createConversionSnapshot('100', 'USD', 'EUR', rates);
  assert.equal(result.ok, true);
  assert.equal(result.conversionAmount, 90);
  assert.deepEqual(result.rateProof, {
    version: 1,
    baseCurrency: BASE,
    sourceCurrency: 'USD',
    sourceRate: '1',
    sourceSignature: rates.rateProofs.USD,
    targetCurrency: 'EUR',
    targetRate: '0.9',
    targetSignature: rates.rateProofs.EUR,
    updatedAt: UPDATED_AT,
    provider: PROVIDER
  });
});

test('cross-currency snapshots reject stale, future, or malformed proof metadata', () => {
  const stale = signedRates();
  stale.status = 'stale-cache';
  assert.equal(currency.createConversionSnapshot('100', 'USD', 'EUR', stale).ok, false);

  const missing = signedRates();
  delete missing.rateProofs.EUR;
  assert.equal(currency.createConversionSnapshot('100', 'USD', 'EUR', missing).ok, false);

  const malformed = signedRates();
  malformed.rateProofs.EUR = 'not-a-signature';
  assert.equal(currency.createConversionSnapshot('100', 'USD', 'EUR', malformed).ok, false);

  const future = signedRates();
  future.updatedAt = '2030-01-01T00:00:00.000Z';
  assert.equal(currency.createConversionSnapshot('100', 'USD', 'EUR', future).ok, false);
});

test('same-currency identity snapshots do not require external FX proofs', () => {
  const result = currency.createConversionSnapshot('100', 'IDR', 'IDR', {
    base: 'IDR', rates: { IDR: '1' }, updatedAt: UPDATED_AT, provider: 'Identity', status: 'identity'
  });
  assert.equal(result.ok, true);
  assert.equal(result.rateStatus, 'identity');
  assert.equal(result.rateProof, undefined);
});

test('server-side FX proof migration validates signed rates inside the cloud-save boundary', () => {
  const migrationPath = path.join(__dirname, '..', 'supabase', 'migrations', '20261212170000_yufa_verify_cross_currency_fx_proofs.sql');
  assert.ok(fs.existsSync(migrationPath), 'database FX proof validation migration exists');
  const migration = fs.readFileSync(migrationPath, 'utf8');
  assert.match(migration, /private\\.yufa_fx_snapshot_valid/);
  assert.match(migration, /private\\.yufa_state_fx_snapshots_valid/);
  assert.match(migration, /vault\\.decrypted_secrets/);
  assert.match(migration, /extensions\\.hmac/);
  assert.match(migration, /FX_RATE_PROOF_INVALID/);
  assert.match(migration, /revoke all on function public\\.yufa_save_my_data/);
  assert.match(migration, /p_expected_revision/);
});

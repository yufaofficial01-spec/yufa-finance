'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const currency = require('../currency-core.js');

const PROVIDER = 'Rates By Exchange Rate API';
const UPDATED_AT = new Date(Date.now() - 60 * 60 * 1000).toISOString();
const BASE = 'USD';
const SECRET = 'test-only-fx-proof-secret-for-ci';

function canonicalRate(value) {
  const fixed = Number(value).toFixed(12);
  return fixed.replace(/0+$/, '').replace(/\.$/, '');
}

function signRate(base, quote, rate, updatedAt = UPDATED_AT, provider = PROVIDER) {
  const payload = `yufa-fx-proof-v1|${base}|${quote}|${canonicalRate(rate)}|${updatedAt}|${provider}`;
  return crypto.createHmac('sha256', SECRET).update(payload, 'utf8').digest('hex');
}

function signedRates(overrides = {}) {
  const rates = { USD: '1', EUR: '0.9', IDR: '16000', MAD: '10', ...overrides };
  return {
    base: BASE,
    rates,
    rateProofs: Object.fromEntries(Object.entries(rates).map(([quote, rate]) => [quote, signRate(BASE, quote, rate)])),
    proofVersion: 1,
    proofsAvailable: true,
    updatedAt: UPDATED_AT,
    provider: PROVIDER,
    status: 'fresh'
  };
}

const workerSource = fs.readFileSync(path.join(__dirname, '..', 'worker.js'), 'utf8');
const workerModuleSource = workerSource
  .replace('import { buildPushPayload } from "@block65/webcrypto-web-push";',
    'const buildPushPayload = async () => ({ method: "POST" });')
  .replace('import { getDueAgendaReminders } from "./agenda-reminders.mjs";',
    'const getDueAgendaReminders = () => [];')
  .replace('import { DurableObject } from "cloudflare:workers";',
    'class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }')
  .replace('import { nextMinuteBoundary } from "./agenda-clock.mjs";',
    'const nextMinuteBoundary = nowMs => (Math.floor(nowMs / 60000) + 1) * 60000;')
  .replace('import "./investment-transaction-ledger.js";', '');
const workerModuleUrl = 'data:text/javascript;base64,' + Buffer.from(workerModuleSource).toString('base64');

test('cross-currency financial snapshots fail closed without server-issued rate proofs', () => {
  const result = currency.createConversionSnapshot('100', 'USD', 'EUR', {
    base: BASE, rates: { USD: '1', EUR: '0.9' }, updatedAt: UPDATED_AT,
    provider: PROVIDER, status: 'fresh'
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'FX_RATE_PROOF_REQUIRED');
});

test('cross-currency snapshots carry signatures for both source and target rates', () => {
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

test('cross-currency snapshots reject stale and incomplete proof metadata', () => {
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

test('same-currency identity conversion does not need an external rate signature', () => {
  const result = currency.createConversionSnapshot('100', 'IDR', 'IDR', {
    base: 'IDR', rates: { IDR: '1' }, updatedAt: UPDATED_AT, provider: 'Identity', status: 'identity'
  });
  assert.equal(result.ok, true);
  assert.equal(result.rateStatus, 'identity');
  assert.equal(result.rateProof, undefined);
});

test('FX Worker signs each normalized provider rate with its secret binding', async () => {
  const worker = (await import(workerModuleUrl)).default;
  const originalFetch = global.fetch;
  const now = Math.floor(Date.now() / 1000);
  global.fetch = async () => new Response(JSON.stringify({
    result: 'success', base_code: 'USD', rates: { USD: 1, EUR: 0.9, IDR: 16000 },
    time_last_update_unix: now, time_next_update_unix: now + 86400
  }), { status: 200, headers: { 'content-type': 'application/json' } });
  try {
    const response = await worker.fetch(
      new Request('https://app.example/market-data/fx?base=USD'),
      { YUFA_FX_HMAC_SECRET: SECRET, ASSETS: { fetch: () => new Response('asset') } }
    );
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.proofsAvailable, true);
    assert.equal(data.proofVersion, 1);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.match(data.rateProofs.USD, /^[a-f0-9]{64}$/);
    assert.match(data.rateProofs.EUR, /^[a-f0-9]{64}$/);
    const basePayload = `yufa-fx-proof-v1|USD|USD|${canonicalRate(data.rates.USD)}|${data.updatedAt}|${data.provider}`;
    const baseExpected = crypto.createHmac('sha256', SECRET).update(basePayload, 'utf8').digest('hex');
    assert.equal(data.rateProofs.USD, baseExpected);
    const payload = `yufa-fx-proof-v1|USD|EUR|${canonicalRate(data.rates.EUR)}|${data.updatedAt}|${data.provider}`;
    const expected = crypto.createHmac('sha256', SECRET).update(payload, 'utf8').digest('hex');
    assert.equal(data.rateProofs.EUR, expected);
    assert.equal(JSON.stringify(data).includes(SECRET), false);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Pages FX requests delegate to the secret-bearing production Worker binding', async () => {
  const worker = (await import(workerModuleUrl)).default;
  const seen = [];
  const response = await worker.fetch(
    new Request('https://app.example/market-data/fx?base=EUR'),
    {
      YUFA_AI_BACKEND: {
        fetch: async incoming => {
          seen.push(new URL(incoming.url));
          return Response.json({
            base: 'EUR',
            proofVersion: 1,
            proofsAvailable: true,
            rateProofs: { USD: 'a'.repeat(64) }
          });
        }
      },
      ASSETS: { fetch: () => new Response('asset') }
    }
  );
  assert.equal(response.status, 200);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].pathname, '/market-data/fx');
  assert.equal(seen[0].searchParams.get('base'), 'EUR');
  const payload = await response.json();
  assert.equal(payload.proofsAvailable, true);
  assert.equal(payload.proofVersion, 1);
});

test('FX Worker does not fabricate proofs when its secret binding is absent', async () => {
  const worker = (await import(workerModuleUrl)).default;
  const originalFetch = global.fetch;
  const now = Math.floor(Date.now() / 1000);
  global.fetch = async () => new Response(JSON.stringify({
    result: 'success', base_code: 'USD', rates: { USD: 1, EUR: 0.9 },
    time_last_update_unix: now, time_next_update_unix: now + 86400
  }), { status: 200 });
  try {
    const response = await worker.fetch(
      new Request('https://app.example/market-data/fx?base=USD'),
      { ASSETS: { fetch: () => new Response('asset') } }
    );
    const data = await response.json();
    assert.equal(data.proofsAvailable, false);
    assert.equal(data.proofVersion, 0);
    assert.deepEqual(data.rateProofs, {});
  } finally {
    global.fetch = originalFetch;
  }
});

test('database and client use identical currency fraction digits', () => {
  const migration = fs.readFileSync(
    path.join(__dirname, '..', 'supabase', 'migrations', '20261212170000_yufa_verify_cross_currency_fx_proofs.sql'),
    'utf8'
  );
  const sourceZero = migration.match(/when v_from in \(([^)]*)\) then 0/);
  const targetZero = migration.match(/when v_to in \(([^)]*)\) then 0/);
  const sourceThree = migration.match(/when v_from in \(([^)]*)\) then 3/);
  const targetThree = migration.match(/when v_to in \(([^)]*)\) then 3/);
  const codes = value => Array.from(value.matchAll(/'([A-Z]{3})'/g), match => match[1]).sort();
  assert.ok(sourceZero && targetZero && sourceThree && targetThree);
  assert.deepEqual(codes(sourceZero[1]), codes(targetZero[1]));
  assert.deepEqual(codes(sourceThree[1]), codes(targetThree[1]));

  const sqlZero = new Set(codes(sourceZero[1]));
  const sqlThree = new Set(codes(sourceThree[1]));
  const appZero = currency.getCurrencyCodes().filter(code => currency.getCurrency(code, 'en').fractionDigits === 0).sort();
  const appThree = currency.getCurrencyCodes().filter(code => currency.getCurrency(code, 'en').fractionDigits === 3).sort();
  assert.deepEqual(Array.from(sqlZero).sort(), appZero);
  assert.deepEqual(Array.from(sqlThree).sort(), appThree);
  for (const code of currency.getCurrencyCodes()) {
    const expected = sqlZero.has(code) ? 0 : sqlThree.has(code) ? 3 : 2;
    assert.equal(currency.getCurrency(code, 'en').fractionDigits, expected, `fraction digits mismatch for ${code}`);
  }
});

test('server-side migration validates FX signatures inside the cloud-save boundary', () => {
  const migrationPath = path.join(__dirname, '..', 'supabase', 'migrations', '20261212170000_yufa_verify_cross_currency_fx_proofs.sql');
  assert.ok(fs.existsSync(migrationPath), 'database FX proof validation migration exists');
  const migration = fs.readFileSync(migrationPath, 'utf8');
  assert.match(migration, /private\.yufa_fx_rate_proof_valid/);
  assert.match(migration, /private\.yufa_fx_snapshot_valid/);
  assert.match(migration, /private\.yufa_state_fx_snapshots_valid/);
  assert.match(migration, /vault\.decrypted_secrets/);
  assert.match(migration, /extensions\.hmac/);
  assert.match(migration, /FX_RATE_PROOF_INVALID/);
  assert.match(migration, /p_previous_state/);
  assert.match(migration, /private\.yufa_state_fx_snapshots_valid\([\s\S]*?p_state/);
  assert.match(migration, /exchangeSnapshot/);
  assert.match(migration, /destinationAmount/);
  assert.match(migration, /before insert or update of state, reports/i);
  assert.match(migration, /yufa_reports_fx_snapshots_valid/);
  assert.ok(migration.includes('old.reports'));
  assert.ok(migration.includes('new.reports'));
  assert.match(migration, /INITIAL_BASELINE_MUST_BE_EMPTY/);
  assert.match(migration, /yufa_consume_initial_baseline_authorization/);
  assert.match(migration, /yufa_fx_snapshot_nodes/);
  assert.match(migration, /reportingConversion/);
  assert.match(migration, /feeReportingConversion/);
  assert.match(migration, /investmentManualPriceConversionSnapshot/);
  assert.match(migration, /investmentManualPricePerGram/);
  assert.match(migration, /INITIAL_BASELINE_NOT_AUTHORIZED/);
  assert.match(migration, /INITIAL_BASELINE_MUST_BE_EMPTY/);
  assert.match(migration, /yufa_initial_baseline_authorized/);
  assert.match(migration, /yufa_consume_initial_baseline_authorization/);

  const nullGuardPath = path.join(__dirname, '..', 'supabase', 'migrations', '20261212180000_yufa_fix_fx_snapshot_null_guards.sql');
  assert.ok(fs.existsSync(nullGuardPath), 'SQL NULL-safe optional snapshot guard migration exists');
  const nullGuardMigration = fs.readFileSync(nullGuardPath, 'utf8');
  const nullGuard = "v_snapshot is null or pg_catalog.jsonb_typeof(v_snapshot) <> 'object'";
  assert.ok(nullGuardMigration.includes("p_state is null or pg_catalog.jsonb_typeof(p_state) is distinct from 'object'"));
  assert.equal(
    nullGuardMigration.split(nullGuard).length - 1,
    3,
    'transfer, reporting/fee, and investment branches must all handle absent snapshots explicitly'
  );
});


test('Supabase Worker routing requires an explicit environment origin and fails closed', async () => {
  const worker = (await import(workerModuleUrl)).default;
  const missing = await worker.fetch(
    new Request('https://app.example/supabase/auth/v1/user'),
    { ASSETS: { fetch: () => new Response('asset') } }
  );
  assert.equal(missing.status, 503);
  assert.equal((await missing.json()).code, 'SUPABASE_ENVIRONMENT_NOT_CONFIGURED');
  const invalid = await worker.fetch(
    new Request('https://app.example/supabase/auth/v1/user'),
    { YUFA_SUPABASE_URL: 'https://attacker.example', ASSETS: { fetch: () => new Response('asset') } }
  );
  assert.equal(invalid.status, 503);
  assert.equal((await invalid.json()).code, 'SUPABASE_ENVIRONMENT_NOT_CONFIGURED');
});

test('Supabase Worker proxy uses the configured project origin', async () => {
  const worker = (await import(workerModuleUrl)).default;
  const originalFetch = global.fetch;
  let requestedUrl = '';
  global.fetch = async input => {
    requestedUrl = typeof input === 'string' ? input : input.url;
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const response = await worker.fetch(
      new Request('https://app.example/supabase/auth/v1/health'),
      { YUFA_SUPABASE_URL: 'https://vdqestrnmqsxfzluophh.supabase.co', ASSETS: { fetch: () => new Response('asset') } }
    );
    assert.equal(response.status, 200);
    assert.equal(requestedUrl, 'https://vdqestrnmqsxfzluophh.supabase.co/auth/v1/health');
  } finally { global.fetch = originalFetch; }
});

test('Worker source contains no hard-coded Supabase project URL or publishable key', () => {
  assert.doesNotMatch(workerSource, /hepnfyfyxjytwvwmwbqo/);
  assert.doesNotMatch(workerSource, /sb_publishable_70sFCnnBJsi71E7Dr9F-DA_mg9sSJQX/);
  assert.match(workerSource, /getSupabaseOrigin\(env\)/);
});


test('AI financial context keeps signed historical FX snapshots usable after the provider freshness window', () => {
  const start = workerSource.indexOf('function utcDateString(');
  const end = workerSource.indexOf('function aiFormatMoney(', start);
  assert.ok(start >= 0 && end > start, 'AI financial-context helpers exist');
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(workerSource.slice(start, end) + String.fromCharCode(10) + 'this.validateFxSnapshot = aiValidFxSnapshot;', sandbox);
  const updatedAt = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const snapshot = {
    originalAmount: 100,
    originalCurrency: 'USD',
    conversionAmount: 90,
    conversionCurrency: 'EUR',
    exchangeRate: 0.9,
    rateTimestamp: updatedAt,
    rateSource: PROVIDER,
    rateBaseCurrency: 'USD',
    rateStatus: 'fresh',
    rateProof: {
      version: 1, baseCurrency: 'USD',
      sourceCurrency: 'USD', sourceRate: '1', sourceSignature: 'a'.repeat(64),
      targetCurrency: 'EUR', targetRate: '0.9', targetSignature: 'b'.repeat(64),
      updatedAt, provider: PROVIDER
    }
  };
  assert.equal(sandbox.validateFxSnapshot(snapshot, 100, 'USD', 'EUR'), 90);
});

test('AI financial context still rejects future-dated signed FX snapshots', () => {
  const start = workerSource.indexOf('function utcDateString(');
  const end = workerSource.indexOf('function aiFormatMoney(', start);
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(workerSource.slice(start, end) + String.fromCharCode(10) + 'this.validateFxSnapshot = aiValidFxSnapshot;', sandbox);
  const updatedAt = new Date(Date.now() + 6 * 60 * 1000).toISOString();
  const snapshot = {
    originalAmount: 100, originalCurrency: 'USD', conversionAmount: 90,
    conversionCurrency: 'EUR', exchangeRate: 0.9, rateTimestamp: updatedAt,
    rateSource: PROVIDER, rateBaseCurrency: 'USD', rateStatus: 'fresh',
    rateProof: {
      version: 1, baseCurrency: 'USD',
      sourceCurrency: 'USD', sourceRate: '1', sourceSignature: 'a'.repeat(64),
      targetCurrency: 'EUR', targetRate: '0.9', targetSignature: 'b'.repeat(64),
      updatedAt, provider: PROVIDER
    }
  };
  assert.equal(sandbox.validateFxSnapshot(snapshot, 100, 'USD', 'EUR'), null);
});

test('Smart Finance AI values an investment wallet in its own non-IDR currency', () => {
  const start = workerSource.indexOf('function utcDateString(');
  const end = workerSource.indexOf('function aiFormatMoney(', start);
  assert.ok(start >= 0 && end > start, 'AI financial-context helpers exist');
  const sandbox = {
    YufaInvestmentLedger: {
      calculate(wallet) {
        const grams = Number(wallet.investmentGrams || 0);
        const price = Number(wallet.investmentBuyPricePerGram || 0);
        return {
          grams,
          averageBuyPricePerGram: price,
          remainingCostBasis: grams * price,
          realizedProfitLoss: 0,
          costBasisKnown: price > 0
        };
      }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(workerSource.slice(start, end) + String.fromCharCode(10) + 'this.buildContext = buildAiFinancialContext;', sandbox);
  const state = {
    settings: {
      accountBaseCurrency: 'USD',
      reportingCurrency: 'EUR',
      wealthDisplayCurrency: 'MAD',
      internationalization: { language: 'en', timezoneMode: 'manual', timezone: 'UTC' }
    },
    wallets: [{
      id: 'gold-usd', name: 'Gold USD', type: 'investment', investmentMetal: 'gold',
      currency: 'USD', investmentGrams: 2, investmentPurity: 999.9,
      investmentBuyPricePerGram: 2000, investmentManualPricePerGram: 2200,
      investmentManualPriceOriginalPerGram: 2200, investmentManualPriceCurrency: 'USD'
    }],
    transactions: []
  };
  const result = sandbox.buildContext(state, 'show net worth emas wallet', 'Asia/Jakarta');
  assert.equal(result.netWorthCurrency, 'USD');
  assert.equal(result.netWorth, 4400);
  assert.equal(result.netWorthComplete, true);
  assert.equal(result.wallets[0].currency, 'USD');
  assert.equal(result.wallets[0].balance, 4400);
  assert.equal(result.investments[0].currentValue, 4400);
});


test('FX snapshot validation honors the independent reporting currency before account-base fallback', () => {
  for (const filename of [
    '20261212170000_yufa_verify_cross_currency_fx_proofs.sql',
    '20261212180000_yufa_fix_fx_snapshot_null_guards.sql'
  ]) {
    const sql = fs.readFileSync(
      path.join(__dirname, '..', 'supabase', 'migrations', filename),
      'utf8'
    );
    const reportingIndex = sql.indexOf("p_state #>> '{settings,reportingCurrency}'");
    const baseIndex = sql.indexOf("p_state #>> '{settings,accountBaseCurrency}'");
    assert.ok(reportingIndex >= 0 && baseIndex > reportingIndex, 'reporting currency takes precedence over account base currency');
    assert.match(sql, /nullif\(pg_catalog\.btrim\(p_state #>> '\{settings,reportingCurrency\}'\), ''\)/);
  }
});

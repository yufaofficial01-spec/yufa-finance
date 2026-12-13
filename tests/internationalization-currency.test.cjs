'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const currency = require('../currency-core.js');

const FX_TEST_SECRET = 'test-only-fx-proof-secret-for-ci';
function canonicalRate(value) {
  return Number(value).toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
}
function signRate(base, quote, rate, updatedAt, provider) {
  const payload = `yufa-fx-proof-v1|${base}|${quote}|${canonicalRate(rate)}|${updatedAt}|${provider}`;
  return crypto.createHmac('sha256', FX_TEST_SECRET).update(payload, 'utf8').digest('hex');
}

test('currency catalogue includes ISO currencies and per-currency fractional precision', () => {
  assert.ok(currency.getCurrencyCodes().includes('IDR'));
  assert.ok(currency.getCurrencyCodes().includes('MAD'));
  assert.ok(currency.getCurrencyCodes().includes('EGP'));
  assert.ok(currency.getCurrencyCodes().includes('USD'));
  assert.equal(currency.getCurrency('JPY', 'en').fractionDigits, 0);
  assert.equal(currency.getCurrency('KWD', 'en').fractionDigits, 3);
  assert.equal(currency.getCurrency('EUR', 'en').fractionDigits, 2);
});

test('current ISO 4217 currencies use their published minor-unit exponents independent of ICU', () => {
  const expectedFractionDigits = {
    AFN:2, ALL:2, BIF:0, CLP:0, COP:2, HUF:2,
    IDR:2, IQD:3, IRR:2, ISK:0, JPY:0, LBP:2,
    KWD:3, MAD:2, SLL:undefined, SLE:2, VED:2, VES:2,
    VND:0, XCG:2, ZWG:2
  };
  const codes = currency.getCurrencyCodes();
  for (const [code, digits] of Object.entries(expectedFractionDigits)) {
    if (digits === undefined) {
      assert.equal(codes.includes(code), false, code + ' is no longer a current List One currency');
      continue;
    }
    assert.ok(codes.includes(code), code + ' must be present in the current ISO 4217 List One catalogue');
    assert.equal(currency.getCurrency(code, 'en').fractionDigits, digits, 'wrong minor-unit exponent for ' + code);
  }
  for (const withdrawnOrFundCode of ['ANG','BGN','CUC','HRK','XDR','XSU','ZWL']) {
    assert.equal(codes.includes(withdrawnOrFundCode), false, withdrawnOrFundCode + ' must not be treated as a current circulating currency');
  }
});
  
test('minor-unit parser handles decimal and localized group separators without floating-point arithmetic', () => {
  assert.equal(currency.toMinorUnits('100.25', 'USD').minorUnits, '10025');
  assert.equal(currency.toMinorUnits('1.234,50', 'EUR').minorUnits, '123450');
  assert.equal(currency.toMinorUnits('123.5', 'JPY').minorUnits, '124');
  assert.equal(currency.toMinorUnits('100.1258', 'KWD').minorUnits, '100126');
  assert.equal(currency.toMinorUnits('not-money', 'USD').ok, false);
  assert.equal(currency.toMinorUnits('1', 'ZZZ').code, 'UNSUPPORTED_CURRENCY');
});

test('FX conversion is cross-rate based, currency-scale aware, and half-up rounded', () => {
  const rates = {
    base: 'USD',
    rates: { USD: '1', EUR: '0.9', MAD: '10', JPY: '150', IDR: '16000' }
  };
  const usdToEur = currency.convertMinorUnits('10000', 'USD', 'EUR', rates);
  assert.equal(usdToEur.ok, true);
  assert.equal(usdToEur.targetMinorUnits, '9000');
  const eurToUsd = currency.convertMinorUnits('9000', 'EUR', 'USD', rates);
  assert.equal(eurToUsd.targetMinorUnits, '10000');
  const usdToJpy = currency.convertMinorUnits('100', 'USD', 'JPY', rates);
  assert.equal(usdToJpy.targetMinorUnits, '150');
  const madToIdr = currency.convertMinorUnits('10000', 'MAD', 'IDR', rates);
  assert.equal(madToIdr.targetMinorUnits, '16000000');
});

test('currency conversion fails closed when a required rate is missing or malformed', () => {
  assert.equal(currency.convertMinorUnits('100', 'USD', 'EUR', { rates: { USD: '1' } }).code, 'RATE_NOT_AVAILABLE');
  assert.equal(currency.convertMinorUnits('100', 'USD', 'EUR', null).code, 'RATES_UNAVAILABLE');
  assert.equal(currency.convertMinorUnits('bad', 'USD', 'EUR', { rates: { USD: '1', EUR: '0.9' } }).code, 'INVALID_AMOUNT');
});

test('immutable transaction conversion snapshot preserves original amount and rate timestamp', () => {
  const updatedAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const provider = 'Rates By Exchange Rate API';
  const rates = { USD: '1', MAD: '10' };
  const snapshot = currency.createConversionSnapshot('100.00', 'MAD', 'USD', {
    base: 'USD',
    rates,
    rateProofs: {
      USD: signRate('USD', 'USD', rates.USD, updatedAt, provider),
      MAD: signRate('USD', 'MAD', rates.MAD, updatedAt, provider)
    },
    proofVersion: 1,
    proofsAvailable: true,
    updatedAt,
    provider,
    status: 'fresh'
  });
  assert.equal(snapshot.ok, true);
  assert.equal(snapshot.originalAmount, 100);
  assert.equal(snapshot.originalCurrency, 'MAD');
  assert.equal(snapshot.conversionAmount, 10);
  assert.equal(snapshot.conversionCurrency, 'USD');
  assert.equal(snapshot.rateTimestamp, updatedAt);
  assert.equal(snapshot.rateProof.version, 1);
  assert.equal(snapshot.rateProof.sourceSignature.length, 64);
  assert.equal(snapshot.rateProof.targetSignature.length, 64);
  assert.equal(snapshot.rateSource, 'Rates By Exchange Rate API');
  assert.equal(snapshot.roundingMode, 'HALF_UP');
});

test('currency formatting uses the requested locale and code rather than forcing IDR', () => {
  const idr = currency.formatMoney(1250, 'IDR', 'id-ID');
  const usd = currency.formatMoney(1250, 'USD', 'en-US');
  const arabic = currency.formatMoney(1250, 'AED', 'ar');
  assert.match(idr, /Rp|IDR/);
  assert.match(usd, /\$|USD/);
  assert.ok(arabic.length > 0);
});

test('provider timestamps outside the freshness window are never reported as fresh', async () => {
  const originalFetch = global.fetch;
  let updatedAt = '2026-12-01T00:00:00.000Z';
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      base: 'USD',
      rates: { USD: '1', EUR: '0.9' },
      updatedAt,
      provider: 'Rates By Exchange Rate API',
      attribution: 'Indicative test data'
    })
  });
  try {
    const stale = await currency.fetchLatestRates('USD', { force: true });
    assert.equal(stale.ok, true);
    assert.equal(stale.status, 'stale-source');
    assert.equal(stale.stale, true);
    const snapshot = currency.createConversionSnapshot('10', 'USD', 'EUR', stale);
    assert.equal(snapshot.ok, false);
    assert.equal(snapshot.code, 'FX_RATE_PROOF_REQUIRED');

    updatedAt = '2030-01-01T00:00:00.000Z';
    const future = await currency.fetchLatestRates('USD', { force: true });
    assert.equal(future.ok, false);
    assert.equal(future.status, 'unavailable');
  } finally {
    global.fetch = originalFetch;
  }
});

test('stale provider data is visibly distinguished and cannot price new investment quotes', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const app = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const i18n = fs.readFileSync(path.join(__dirname, '..', 'internationalization.js'), 'utf8');
  assert.match(app, /loaded\.status === 'stale-source'/);
  assert.match(app, /\['stale-cache','stale-source'\]\.includes\(rates\.status\)/);
  assert.ok(app.includes('!_hasFxRateProofShape(snapshot, manualPriceCurrency, currency)'));
  assert.ok(app.includes('!_hasFxRateProofShape(snapshot, sourceCurrency, reportingCurrency)'));
  assert.match(i18n, /sourceStale: 'Sumber kurs mengembalikan data yang lebih lama/);
  assert.match(i18n, /sourceStale: 'The provider returned rates older/);
  assert.match(i18n, /sourceStale: 'أعاد مزود الأسعار بيانات أقدم/);
});

test('Arabic currency formatting always uses Latin digits without changing currency values', () => {
  const arabic = currency.formatMoney(1250000, 'IDR', 'ar');
  const english = currency.formatMoney(1250000, 'IDR', 'en-US');
  const forbiddenDigits = /[\\u0660-\\u0669\\u06F0-\\u06F9]/;
  assert.ok(arabic.length > 0);
  assert.equal(forbiddenDigits.test(arabic), false, 'Arabic currency output must use Latin digits');
  assert.equal(forbiddenDigits.test(english), false, 'English currency output must use Latin digits');
  assert.match(arabic, /1/);
  assert.equal(currency.formatMoney(1250000, 'IDR', 'ar').replace(/[^0-9]/g, ''), '125000000');
});

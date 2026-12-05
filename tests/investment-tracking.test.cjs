'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'worker.js'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');

test('investment page is registered, reachable from Menu, and has wallet add/edit actions', () => {
  assert.match(html, /'investments'/);
  assert.match(html, /data-yufa-menu="investments"/);
  assert.match(html, /navigateToPage\('investments'\)/);
  assert.match(html, /else if \(page === 'investments'\) renderInvestmentsPage\(\)/);
  assert.match(html, /data-investment-add="gold"/);
  assert.match(html, /data-investment-add="silver"/);
});

test('wallet investment form captures metal, product identity, grams, purity, and purchase basis', () => {
  for (const field of [
    'wallet-investment-metal', 'wallet-investment-product', 'wallet-investment-grams',
    'wallet-investment-purity', 'wallet-investment-buy-price', 'wallet-investment-manual-price'
  ]) assert.ok(html.includes(field), field + ' is present');
  assert.match(html, /investmentGrams/);
  assert.match(html, /investmentPurity/);
  assert.match(html, /investmentBuyPricePerGram/);
  assert.match(html, /Pilih logam investasi: emas atau perak/);
  assert.match(html, /investmentManualPricePerGram/);
  assert.match(html, /investmentUnrealizedGainLossPercent/);
  assert.match(html, /kosongkan kolom lalu simpan/i);
  assert.match(html, /Merek \/ sumber harga perak/);
  assert.match(html, /shariacoin-silver-digital/);
  assert.match(html, /ibank-silversaving/);
  assert.doesNotMatch(html, /wallet-investment-silver-brand/);
  assert.doesNotMatch(html, /investment-manual-form/);
});

test('metal wallet market value is grams multiplied by spot price adjusted for purity', () => {
  const start = html.indexOf('    function _getInvestmentQuoteForWallet(');
  const end = html.indexOf('    function calculateMonthlySummary(', start);
  assert.ok(start >= 0 && end > start, 'investment quote and net worth functions exist');
  const source = html.slice(start, end);
  const context = {
    _isPlainObject: value => value !== null && typeof value === 'object' && !Array.isArray(value),
    _engineAmount: (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback,
    _engineOptions: input => ({ state: input.state || input, asOf: input.asOf || null }),
    _engineState: state => state,
    _engineDateString: value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null,
    _engineTransactions: (state, predicate) => (Array.isArray(state.transactions) ? state.transactions : []).filter(predicate),
    getTodayDateString: () => '2026-12-01',
    Date: class extends Date {
      static now() { return Date.parse('2026-12-01T10:00:00.000Z'); }
    }
  };
  vm.runInNewContext(source + '\nthis.calculateNetWorth = calculateNetWorth;', context);
  const state = {
    wallets: [
      { id: 'gold', name: 'Emas Spot', type: 'investment', investmentMetal: 'gold', investmentSource:'spot', investmentBrand:'gold-spot', investmentProduct:'reference', investmentGrams: 2, investmentPurity: 999.9, investmentBuyPricePerGram: 2000000 },
      { id: 'silver', name: 'Perak Spot 925', type: 'investment', investmentMetal: 'silver', investmentSource:'spot', investmentBrand:'silver-spot', investmentProduct:'reference', investmentGrams: 10, investmentPurity: 925, investmentBuyPricePerGram: 40000 },
      { id: 'cash', name: 'Tunai', type: 'cash', balance: 100000 }
    ],
    investmentQuotes: {
      gold: { priceIdrPerGram: 2500000, updatedAt: '2026-12-01T10:00:00.000Z' },
      silver: { priceIdrPerGram: 50000, updatedAt: '2026-12-01T10:00:00.000Z' }
    },
    transactions: [
      { id: 'income', type: 'income', amount: 5000, walletId: 'cash', date: '2026-12-01' },
      { id: 'expense', type: 'expense', amount: 2000, walletId: 'cash', date: '2026-12-01' }
    ]
  };
  const result = context.calculateNetWorth({ state, asOf: '2026-12-01' });
  const gold = result.wallets.find(wallet => wallet.id === 'gold');
  const silver = result.wallets.find(wallet => wallet.id === 'silver');
  const expectedSilver = 10 * 50000 * 925 / 999.9;
  assert.equal(gold.balance, 5000000);
  assert.ok(Math.abs(silver.balance - expectedSilver) < 0.001);
  assert.equal(result.wallets.find(wallet => wallet.id === 'cash').balance, 103000);
  assert.ok(Math.abs(result.netWorth - (5000000 + expectedSilver + 103000)) < 0.001);
  assert.equal(gold.isMetalInvestment, true);
  assert.equal(gold.unrealizedGainLoss, 1000000);
  assert.ok(Math.abs(gold.unrealizedGainLossPercent - 25) < 0.0001);
});

test('per-wallet manual current price overrides live quote and calculates gain percentage', () => {
  const start = html.indexOf('    function _getInvestmentQuoteForWallet(');
  const end = html.indexOf('    function calculateMonthlySummary(', start);
  const source = html.slice(start, end);
  const context = {
    _isPlainObject: value => value !== null && typeof value === 'object' && !Array.isArray(value),
    _engineAmount: (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback,
    _engineOptions: input => ({ state: input.state || input, asOf: input.asOf || null }),
    _engineState: state => state,
    _engineDateString: value => typeof value === 'string' && /^\\d{4}-\\d{2}-\\d{2}$/.test(value) ? value : null,
    _engineTransactions: (state, predicate) => (Array.isArray(state.transactions) ? state.transactions : []).filter(predicate),
    getTodayDateString: () => '2026-12-01',
    Date
  };
  vm.runInNewContext(source + '\nthis.calculateNetWorth = calculateNetWorth;', context);
  const state = {
    wallets: [{
      id:'manual-gold', name:'Emas Manual', type:'investment', investmentMetal:'gold',
      investmentGrams:2, investmentPurity:999.9, investmentBuyPricePerGram:2000000,
      investmentManualPricePerGram:2200000, investmentManualPriceUpdatedAt:new Date().toISOString()
    }],
    investmentQuotes:{gold:{priceIdrPerGram:1800000,updatedAt:new Date().toISOString()},silver:null,products:[]},
    transactions:[]
  };
  const wallet = context.calculateNetWorth({state,asOf:'2026-12-01'}).wallets[0];
  assert.equal(wallet.balance,4400000);
  assert.equal(wallet.valuationBasis,'manual');
  assert.equal(wallet.unrealizedGainLoss,400000);
  assert.equal(wallet.unrealizedGainLossPercent,10);
  assert.equal(wallet.quoteStale,false);
});

test('market quote proxy uses fixed sources, validates values, and converts troy ounces to grams', () => {
  assert.match(worker, /https:\/\/api\.gold-api\.com/);
  assert.match(worker, /https:\/\/open\.er-api\.com/);
  assert.match(worker, /31\.1034768/);
  assert.match(worker, /url\.pathname === "\/market-data\/spot"/);
  assert.match(worker, /priceIdrPerGram: usdOz \* usdIdr \/ METAL_TROY_OUNCE_GRAMS/);
  assert.ok(!worker.includes('url.searchParams'), 'the proxy does not accept caller-supplied upstream URLs');
  for (const provider of ['indogold.id','logammulia.com','shariacoin.co.id','pegadaian.co.id/harga-emas','portal.ibank.co.id','treasury.id','harga-emas.org']) assert.ok(worker.includes(provider), provider + ' adapter is registered');
  assert.match(worker, /Never assume an arbitrary currency value is a gram quote/);
});

test('live market requests bypass the service worker cache', () => {
  assert.match(serviceWorker, /url\.pathname\.startsWith\('\/market-data\/'\)/);
  assert.match(serviceWorker, /new Request\(request, \{ cache: 'no-store' \}\)/);
});

test('health score has a numeric initial value without presenting it as measured health', () => {
  const start = html.indexOf('    function calculateHealthScore(');
  const end = html.indexOf('    function getFinancialHealthGuidance(', start);
  const block = html.slice(start, end);
  assert.match(block, /: 50;/);
  assert.match(block, /isProvisional: !hasMeasuredIndicators/);
  assert.match(block, /coverage/);
  assert.match(html, /\$\{vm\.health\.score\}%/);
});


test('gold wallets use the selected brand current buyback quote while silver remains spot-valued', () => {
  const start = html.indexOf('    function _getInvestmentQuoteForWallet(');
  const end = html.indexOf('    function calculateMonthlySummary(', start);
  const source = html.slice(start, end);
  const context = {
    _isPlainObject: value => value !== null && typeof value === 'object' && !Array.isArray(value),
    _engineAmount: (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback,
    _engineOptions: input => ({ state: input.state || input, asOf: input.asOf || null }),
    _engineState: state => state,
    _engineDateString: value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null,
    _engineTransactions: (state, predicate) => (Array.isArray(state.transactions) ? state.transactions : []).filter(predicate),
    getTodayDateString: () => '2026-12-01',
    Date: class extends Date {
      static now() { return Date.parse('2026-12-01T10:00:00.000Z'); }
    }
  };
  vm.runInNewContext(source + '\nthis.calculateNetWorth = calculateNetWorth;', context);
  const state = {
    wallets: [
      { id:'gold', name:'Antam Pegadaian', type:'investment', investmentMetal:'gold', investmentBrand:'antam-pegadaian', investmentGrams:2, investmentPurity:999.9 },
      { id:'silver', name:'Silver 925', type:'investment', investmentMetal:'silver', investmentBrand:'silver-925', investmentGrams:10, investmentPurity:925 }
    ],
    investmentQuotes: {
      gold:{ priceIdrPerGram:2500000, updatedAt:'2026-12-01T00:00:00.000Z' },
      silver:{ priceIdrPerGram:50000, updatedAt:'2026-12-01T10:00:00.000Z' },
      products:[{ id:'antam-pegadaian', buybackPricePerGram:2200000, sellPricePerGram:2300000, source:'Galeri24 official price list', sourceDateIso:'2026-12-01', updatedAt:'2026-12-01T10:00:00.000Z' }]
    },
    transactions:[]
  };
  const result = context.calculateNetWorth({ state, asOf:'2026-12-01' });
  assert.equal(result.wallets.find(wallet => wallet.id === 'gold').balance, 4400000);
  assert.ok(Math.abs(result.wallets.find(wallet => wallet.id === 'silver').balance - (10 * 50000 * 925 / 999.9)) < 0.001);
  state.investmentQuotes.products[0].sourceDateIso = '2026-08-10';
  state.investmentQuotes.products[0].updatedAt = '2026-08-10T10:00:00.000Z';
  const staleResult = context.calculateNetWorth({ state, asOf:'2026-12-01' });
  const staleGold = staleResult.wallets.find(wallet => wallet.id === 'gold');
  assert.equal(staleGold.balance, 0, 'stale brand quote must not silently substitute a different spot source');
  assert.equal(staleGold.valuationBasis, null);
  assert.equal(staleGold.quoteStale, true);
});

test('investment market catalogue is unified across physical and digital providers without apply-price action', () => {
  assert.match(html, /Pusat Update & Sync Harga/);
  assert.match(html, /Auto-Sync Harga Terkini/);
  assert.match(html, /Harga terkini manual per gram/);
  assert.match(html, /investment-manual-price/);
  assert.match(html, /Harga Pasar Emas/);
  assert.match(html, /Harga Pasar Perak/);
  assert.match(html, /Harga beli \/ gram/);
  assert.match(html, /Harga jual \/ gram/);
  assert.match(html, /IndoGold · Emas Digital/);
  assert.match(html, /Treasury · Emas Digital/);
  assert.match(html, /ShariaCoin · Perak Digital/);
  assert.match(html, /iBank · SilverSaving/);
  assert.match(html, /marketCards\('gold'\)/);
  assert.match(html, /marketCards\('silver'\)/);
  assert.doesNotMatch(html, /Terapkan Harga Ini/);
  assert.ok(!html.includes('const goldPrice = Number(quotes.gold?.priceIdrPerGram'), 'spot prices are no longer rendered as separate cards');
  assert.match(html, /Harga referensi \/ gram/);
  assert.match(html, /Pegadaian · Tabungan Emas Tring!/);
  assert.doesNotMatch(html, /Status sumber data/);
  assert.match(html, /verifiedAvailable && buy > 0/);
  assert.match(html, /verifiedAvailable && sell > 0/);
  assert.match(html, /Date.now\(\) - fetchedAtValue > 10 \* 60 \* 1000/);
});



test('calendar is an eighth menu item with agenda CRUD and annual observances', () => {
  const calendar = fs.readFileSync(path.join(root, 'calendar.js'), 'utf8');
  assert.match(html, /data-yufa-menu="calendar"/);
  assert.match(html, /page === 'calendar'/);
  assert.match(html, /'calendar',/);
  assert.match(calendar, /data-agenda-edit/);
  assert.match(calendar, /data-agenda-delete/);
  assert.match(calendar, /Hari Ayah Nasional/);
  assert.match(calendar, /Hari Ibu/);
  assert.match(calendar, /Hari Santri Nasional/);
  assert.match(calendar, /Hari Besar/);
  assert.doesNotMatch(calendar, /Tab Puasa|data-calendar-tab="fasting"/);
});

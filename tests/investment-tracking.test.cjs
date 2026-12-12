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
  assert.match(html, /data-investment-add/);
  assert.match(html, /investmentMetal:button\.getAttribute\('data-investment-add'\)/);
});

test('wallet investment form captures metal, product identity, grams, purity, and purchase basis', () => {
  for (const field of [
    'wallet-investment-metal', 'wallet-investment-identity', 'wallet-investment-grams',
    'wallet-investment-purity', 'wallet-investment-buy-price'
  ]) assert.ok(html.includes(field), field + ' is present');
  assert.match(html, /investmentGrams/);
  assert.match(html, /investmentPurity/);
  assert.match(html, /investmentBuyPricePerGram/);
  assert.match(html, /Pilih logam investasi: emas atau perak/);
  assert.match(html, /investmentManualPricePerGram/);
  assert.match(html, /investmentUnrealizedGainLossPercent/);
  assert.ok(html.includes('Identitas aset (isi manual)'));
  assert.match(html, /wallet-investment-manual-price/);
  assert.match(html, /investmentIdentity/);
  assert.match(html, /investmentManualPricePerGram/);
  assert.doesNotMatch(html, /_getInvestmentProductCatalog/);
  assert.doesNotMatch(html, /wallet-investment-silver-brand/);
  assert.doesNotMatch(html, /investment-manual-form/);
});

test('investment valuation never falls back to external quotes and uses purchase cost until manual price is entered', () => {
  const start = html.indexOf('    function _getInvestmentQuoteForWallet(');
  const end = html.indexOf('    function calculateMonthlySummary(', start);
  const source = html.slice(start, end);
  const context = {
    _isPlainObject: value => value !== null && typeof value === 'object' && !Array.isArray(value),
    _engineAmount: (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback,
    getWalletCurrency: wallet => String(wallet && wallet.currency || 'IDR').toUpperCase(),
    _engineOptions: input => ({ state: input.state || input, asOf: input.asOf || null }),
    _engineState: state => state,
    _engineDateString: value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null,
    _engineTransactions: (state, predicate) => (Array.isArray(state.transactions) ? state.transactions : []).filter(predicate),
    getTodayDateString: () => '2026-12-01',
    Date
  };
  vm.runInNewContext(source + '\nthis.calculateNetWorth = calculateNetWorth;', context);
  const state = {
    wallets: [{id:'gold',name:'Emas',type:'investment',investmentMetal:'gold',investmentGrams:2,investmentPurity:999.9,investmentBuyPricePerGram:2000000}],
    investmentQuotes:{gold:{priceIdrPerGram:9999999,updatedAt:new Date().toISOString()},silver:{priceIdrPerGram:9999999,updatedAt:new Date().toISOString()}},
    transactions:[]
  };
  const wallet = context.calculateNetWorth({state,asOf:'2026-12-01'}).wallets[0];
  assert.equal(wallet.balance,4000000);
  assert.equal(wallet.valuationBasis,'purchase-cost-fallback');
  assert.equal(wallet.marketPricePerGram,null);
  assert.equal(wallet.unrealizedGainLoss,null);
});

test('per-wallet manual current price overrides live quote and calculates gain percentage', () => {
  const start = html.indexOf('    function _getInvestmentQuoteForWallet(');
  const end = html.indexOf('    function calculateMonthlySummary(', start);
  const source = html.slice(start, end);
  const context = {
    _isPlainObject: value => value !== null && typeof value === 'object' && !Array.isArray(value),
    _engineAmount: (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback,
    getWalletCurrency: wallet => String(wallet && wallet.currency || 'IDR').toUpperCase(),
    _engineOptions: input => ({ state: input.state || input, asOf: input.asOf || null }),
    _engineState: state => state,
    _engineDateString: value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null,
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
  assert.ok(worker.includes('url.searchParams.get("base")'));
  assert.ok(!worker.includes('url.searchParams.get("url"') && !worker.includes('url.searchParams.get("upstream"'), 'the proxy does not accept caller-supplied upstream URLs');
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


test('manual current price calculates valuation and profit or loss with purity adjustment', () => {
  const start = html.indexOf('    function _getInvestmentQuoteForWallet(');
  const end = html.indexOf('    function calculateMonthlySummary(', start);
  const source = html.slice(start, end);
  const context = {
    _isPlainObject: value => value !== null && typeof value === 'object' && !Array.isArray(value),
    _engineAmount: (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback,
    getWalletCurrency: wallet => String(wallet && wallet.currency || 'IDR').toUpperCase(),
    _engineOptions: input => ({ state: input.state || input, asOf: input.asOf || null }),
    _engineState: state => state,
    _engineDateString: value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null,
    _engineTransactions: (state, predicate) => (Array.isArray(state.transactions) ? state.transactions : []).filter(predicate),
    getTodayDateString: () => '2026-12-01',
    Date
  };
  vm.runInNewContext(source + '\nthis.calculateNetWorth = calculateNetWorth;', context);
  const state = {
    wallets:[{id:'silver',name:'Perak 925',type:'investment',investmentMetal:'silver',investmentGrams:10,investmentPurity:925,investmentBuyPricePerGram:40000,investmentManualPricePerGram:50000,investmentManualPriceUpdatedAt:new Date().toISOString()}],
    investmentQuotes:{gold:{priceIdrPerGram:1,sources:['external']},silver:{priceIdrPerGram:1,sources:['external']},products:[]},
    transactions:[]
  };
  const wallet = context.calculateNetWorth({state,asOf:'2026-12-01'}).wallets[0];
  const expectedValue = 10 * 50000 * 925 / 999.9;
  const expectedCost = 10 * 40000 * 925 / 999.9;
  assert.ok(Math.abs(wallet.balance - expectedValue) < 0.001);
  assert.equal(wallet.valuationBasis,'manual');
  assert.ok(Math.abs(wallet.unrealizedGainLoss - (expectedValue - expectedCost)) < 0.001);
  assert.ok(Math.abs(wallet.unrealizedGainLossPercent - 25) < 0.001);
  assert.equal(wallet.quoteStale,false);
});

test('investment page is an account asset inventory without live market prices or sync controls', () => {
  const start = html.indexOf('    function renderInvestmentsPage()');
  const end = html.indexOf('    async function confirmDeleteWallet(', start);
  assert.ok(start >= 0 && end > start, 'inventory-only investment renderer exists');
  const page = html.slice(start, end);
  assert.match(page, /Catat aset dan perbarui harga beli maupun harga sekarang secara manual/);
  assert.match(page, /renderGroup\('Emas', gold, 'gold'\)/);
  assert.match(page, /renderGroup\('Perak', silver, 'silver'\)/);
  assert.match(page, /data-investment-add/);
  assert.match(page, /data-wallet-edit/);
  for (const removed of ['Harga Pasar Emas', 'Harga Pasar Perak', 'Pusat Update & Sync Harga', 'Auto-Sync Harga Terkini', 'investment-auto-sync', 'investment-refresh', 'Harga jual \\/ gram']) {
    assert.ok(!page.includes(removed), removed + ' is removed from the investment page');
  }
  assert.ok(html.includes('id="wallet-investment-identity"'), 'asset identity is free text');
  assert.ok(html.includes('id="wallet-investment-manual-price"'), 'manual current price input is available');
  assert.ok(!html.includes('id="wallet-investment-product"'), 'legacy catalog selector is removed');
  assert.ok(!html.includes('_ensureInvestmentRefreshHooks'), 'automatic market refresh hooks are removed');
  assert.ok(html.includes('Identitas aset (isi manual)'));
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

test('net worth uses ledger grams while cash settlement remains in the cash wallet', () => {
  const ledger = require('../investment-transaction-ledger.js');
  const start = html.indexOf('    function _getInvestmentQuoteForWallet(');
  const end = html.indexOf('    function calculateMonthlySummary(', start);
  const source = html.slice(start, end);
  const context = {
    window:{YufaInvestmentLedger:ledger},
    _isPlainObject:value=>value!==null&&typeof value==='object'&&!Array.isArray(value),
    _engineAmount:(value,fallback)=>Number.isFinite(Number(value))?Number(value):fallback,
    getWalletCurrency: wallet => String(wallet && wallet.currency || 'IDR').toUpperCase(),
    _engineOptions:input=>({state:input.state||input,asOf:input.asOf||null}),
    _engineState:state=>state,
    _engineDateString:value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:null,
    _engineTransactions:(state,predicate=()=>true)=>(Array.isArray(state.transactions)?state.transactions:[]).filter(predicate),
    getTodayDateString:()=> '2026-12-06',
    Date
  };
  vm.runInNewContext(source + '\nthis.calculateNetWorth = calculateNetWorth;', context);
  const state = {
    wallets:[
      {id:'cash',name:'Tunai',type:'cash',balance:10000000},
      {id:'gold',name:'Emas Aa',type:'investment',investmentMetal:'gold',investmentGrams:2,
        investmentPurity:999.9,investmentBuyPricePerGram:2000000,
        investmentManualPricePerGram:3000000,investmentManualPriceUpdatedAt:new Date().toISOString()}
    ],
    transactions:[
      {id:'buy',date:'2026-12-01',createdAt:'2026-12-01T09:00:00Z',type:'expense',amount:2500000,walletId:'cash',
        investmentWalletId:'gold',investmentAsset:{metal:'gold',action:'buy',grams:1,pricePerGram:2500000,totalPrice:2500000}},
      {id:'sell',date:'2026-12-02',createdAt:'2026-12-02T09:00:00Z',type:'income',amount:1350000,walletId:'cash',
        investmentWalletId:'gold',investmentAsset:{metal:'gold',action:'sell',grams:0.5,pricePerGram:2700000,totalPrice:1350000}}
    ]
  };
  const result = context.calculateNetWorth({state,asOf:'2026-12-06'});
  const cash = result.wallets.find(wallet=>wallet.id==='cash');
  const gold = result.wallets.find(wallet=>wallet.id==='gold');
  assert.equal(cash.balance,8850000);
  assert.equal(gold.investmentGrams,2.5);
  assert.equal(gold.balance,7500000);
  assert.ok(Math.abs(gold.investmentAverageBuyPricePerGram-2166666.66666667)<0.000001);
  assert.ok(Math.abs(gold.investmentRealizedProfitLoss-266666.66666667)<0.000001);
  assert.equal(result.netWorth,16350000);
});

test('investment purchase and sale use the existing transaction CRUD pipeline', () => {
  assert.match(html, /function openInvestmentTransactionEditor\(/);
  assert.match(html, /data-investment-trade/);
  assert.match(html, /data-action="buy"/);
  assert.match(html, /data-action="sell"/);
  assert.match(html, /investmentWalletId/);
  assert.match(html, /investmentAsset:\s*\{/);
  assert.match(html, /createTransaction\(payload\)/);
  assert.match(html, /updateTransaction\(transactionId, payload\)/);
  assert.match(html, /if \(tx\?\.investmentAsset\) return openInvestmentTransactionEditor/);
  assert.match(html, /_validateInvestmentLedgerMutation/);
  assert.match(html, /investmentAverageBuyPricePerGram/);
  assert.match(html, /investmentRealizedProfitLoss/);
  assert.match(html, /investment-transaction-ledger\.js/);
});


test('legacy metal holdings without purchase basis stay unvalued and outside numeric net worth', () => {
  const start = html.indexOf('    function _getInvestmentQuoteForWallet(');
  const end = html.indexOf('    function calculateMonthlySummary(', start);
  const source = html.slice(start, end);
  const context = {
    window:{YufaInvestmentLedger:require('../investment-transaction-ledger.js')},
    _isPlainObject:value=>value!==null&&typeof value==='object'&&!Array.isArray(value),
    _engineAmount:(value,fallback)=>Number.isFinite(Number(value))?Number(value):fallback,
    getWalletCurrency: wallet => String(wallet && wallet.currency || 'IDR').toUpperCase(),
    _engineOptions:input=>({state:input.state||input,asOf:input.asOf||null}),
    _engineState:state=>state,
    _engineDateString:value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:null,
    _engineTransactions:(state,predicate=()=>true)=>(Array.isArray(state.transactions)?state.transactions:[]).filter(predicate),
    getTodayDateString:()=> '2026-12-06',
    Date
  };
  vm.runInNewContext(source + '\nthis.calculateNetWorth = calculateNetWorth;', context);
  const state = {wallets:[
    {id:'cash',name:'Tunai',type:'cash',balance:1000},
    {id:'legacy-gold',name:'Emas lama',type:'investment',investmentMetal:'gold',investmentGrams:2,investmentPurity:999.9,investmentBuyPricePerGram:0}
  ],transactions:[]};
  const unknown = context.calculateNetWorth({state,asOf:'2026-12-06'});
  const gold = unknown.wallets.find(wallet=>wallet.id==='legacy-gold');
  assert.equal(gold.investmentGrams,2);
  assert.equal(gold.investmentRemainingCostBasis,null);
  assert.equal(gold.balance,null);
  assert.equal(gold.valuationKnown,false);
  assert.equal(unknown.valuationComplete,false);
  assert.equal(unknown.unvaluedWalletCount,1);
  assert.equal(unknown.totalAssets,null);
  assert.equal(unknown.netWorth,null);
  assert.equal(unknown.knownAssetTotal,1000);
  const pricedState = {...state,wallets:state.wallets.map(wallet=>wallet.id==='legacy-gold'
    ? {...wallet,investmentManualPricePerGram:3000000,investmentManualPriceUpdatedAt:'2026-12-06T00:00:00.000Z'} : wallet)};
  const priced = context.calculateNetWorth({state:pricedState,asOf:'2026-12-06'});
  const pricedGold = priced.wallets.find(wallet=>wallet.id==='legacy-gold');
  assert.equal(pricedGold.balance,6000000);
  assert.equal(pricedGold.valuationKnown,true);
  assert.equal(pricedGold.investmentRemainingCostBasis,null);
  assert.equal(pricedGold.unrealizedGainLoss,null);
  assert.equal(priced.valuationComplete,true);
  assert.equal(priced.netWorth,6001000);
});


test('financial health composition excludes unvalued wallets and labels its known-value subtotal', () => {
  const start = html.indexOf('    function calculateHealthScore(');
  const end = html.indexOf('    function getFinancialHealthGuidance(', start);
  assert.ok(start >= 0 && end > start);
  const health = html.slice(start, end);
  assert.match(health, /if \(!Number\.isFinite\(wallet\.balance\)\)/);
  assert.match(health, /unvaluedWalletCount \+= 1/);
  assert.match(health, /valuationComplete:assetValuationComplete/);
  assert.match(html, /dompet dengan valuasi tersedia/);
  assert.match(html, /tidak dimasukkan ke subtotal komposisi/);
});


test('saving an investment trade refreshes the inventory only when the inventory page is active', () => {
  const start = html.indexOf('    function openInvestmentTransactionEditor(');
  const end = html.indexOf('    function renderInvestmentsPage(', start);
  assert.ok(start >= 0 && end > start);
  const editor = html.slice(start, end);
  assert.match(editor, /if \(getState\(\)\?\.ui\?\.activePage === 'investments'\) renderInvestmentsPage\(\);/);
  assert.doesNotMatch(editor, /\n\s*renderInvestmentsPage\(\);/);
});

test('investment assets retain their own currency and never aggregate mixed currencies directly',()=>{
  assert.match(html,/wallet-editor-currency/);
  assert.match(html,/data-investment-purchase-currency-label/);
  assert.match(html,/data-investment-valuation-currency-label/);
  assert.match(html,/wallet-investment-valuation-currency/);
  assert.doesNotMatch(html,/if \(currencyInput && active\) currencyInput\.value = 'IDR'/);
  assert.match(html,/const investmentCurrency = getWalletCurrency\(assetWallet\)/);
  assert.match(html,/getWalletCurrency\(wallet\) === investmentCurrency/);
  assert.match(html,/const investmentTotalsByCurrency = new Map\(\)/);
  assert.match(html,/investmentTotalsByCurrency\.entries\(\)/);
  assert.match(html,/_investmentMoney\(currentValue,walletCurrency\)/);
  assert.match(html,/_investmentMoney\(buyPrice,walletCurrency\)/);
});

test('investment price timestamps follow the selected application timezone and locale',()=>{
  assert.match(html,/window\.YufaInternationalization\?\.getTimeZone\?\.\(\)/);
  assert.match(html,/window\.YufaInternationalization\?\.getLocale\?\.\(\)/);
  assert.doesNotMatch(html,/timeZone:'Asia\/Jakarta'/);
});


test('investment trade inputs, preview, settlement and history snapshot use the investment wallet currency precision', () => {
  const start = html.indexOf('    function openInvestmentTransactionEditor(');
  const end = html.indexOf('    function renderInvestmentsPage(', start);
  assert.ok(start >= 0 && end > start);
  const editor = html.slice(start, end);
  assert.match(editor, /investmentCurrencyMeta = window\.YufaCurrency\?\.getCurrency/);
  assert.match(editor, /investmentFractionDigits/);
  assert.match(editor, /Harga per gram <span class="yufa-ltr" dir="ltr">/);
  assert.match(editor, /Subtotal nilai logam <span class="yufa-ltr" dir="ltr">/);
  assert.match(editor, /Biaya pembelian \/ penjualan <span class="yufa-ltr" dir="ltr">/);
  assert.match(editor, /_investmentMoney\(cashOut, investmentCurrency\)/);
  assert.match(editor, /_investmentMoney\(preview\.realizedProfitLoss, investmentCurrency\)/);
  assert.match(editor, /Math\.pow\(10, investmentFractionDigits\)/);
  assert.match(editor, /currencyCode:investmentCurrency/);
  assert.doesNotMatch(editor, /\(Rp\)/);
  assert.doesNotMatch(editor, /formatRupiah\(cashOut\)/);
});


test('investment acquisition and ledger currency are selected per asset instead of hard-coded to IDR', () => {
  const walletStart = html.indexOf('    function _validateWalletInput(');
  const walletEnd = html.indexOf('    function _walletDeleteBlockers(', walletStart);
  assert.ok(walletStart >= 0 && walletEnd > walletStart);
  const validator = html.slice(walletStart, walletEnd);
  assert.doesNotMatch(validator, /currency !== 'IDR'/);
  assert.match(validator, /const currency = typeof window !== 'undefined' && window\.YufaCurrency\?\.normalizeCode/);
  assert.match(html, /const investmentCurrency = getWalletCurrency\(investmentWallet\)/);
  assert.match(html, /sourceCurrency !== investmentCurrency/);
  assert.match(html, /currencyCode:investmentCurrency/);
});

test('investment valuation currency is independent and converted into the asset wallet currency with an immutable FX snapshot', () => {
  assert.match(html, /id="wallet-investment-valuation-currency"/);
  assert.match(html, /investmentManualPriceOriginalPerGram/);
  assert.match(html, /investmentManualPriceCurrency/);
  assert.match(html, /investmentManualPriceConversionSnapshot/);
  assert.match(html, /currencyApi\.createConversionSnapshot\(parsedPrice\.amount, valuationCurrency, assetCurrency, rates, locale\)/);
  assert.match(html, /snapshot\.originalCurrency !== manualPriceCurrency/);
  assert.match(html, /snapshot\.conversionCurrency !== currency/);
  assert.match(html, /snapshot\.rateSource/);
  assert.match(html, /snapshot\.rateTimestamp/);
  assert.match(html, /snapshot\.rateStatus === 'stale-cache'/);
});

test('investment quote is consolidated only after valuation is normalized to the asset wallet currency', () => {
  const start = html.indexOf('    function _getInvestmentQuoteForWallet(');
  const end = html.indexOf('    function calculateNetWorth(', start);
  assert.ok(start >= 0 && end > start);
  const quote = html.slice(start, end);
  assert.match(quote, /const assetCurrency = getWalletCurrency\(wallet\)/);
  assert.match(quote, /const quoteCurrency = String\(wallet\?\.investmentManualPriceCurrency \|\| assetCurrency\)/);
  assert.match(quote, /originalPricePerGram/);
  assert.match(quote, /conversionSnapshot/);
  assert.match(quote, /value:grams \* manualPrice \* purity \/ 999\.9/);
});


test('investment valuation snapshot preserves the original quote while net-worth value stays in the acquisition currency', () => {
  const start = html.indexOf('    function _getInvestmentQuoteForWallet(');
  const end = html.indexOf('    function calculateNetWorth(', start);
  assert.ok(start >= 0 && end > start);
  const source = html.slice(start, end);
  const timestampStart = html.indexOf('    function _isValidIsoTimestamp(');
  const timestampEnd = html.indexOf('\n    function ', timestampStart + 10);
  const proofStart = html.indexOf('    function _hasFxRateProofShape(');
  const proofEnd = html.indexOf('    function _toReportingAmount(', proofStart);
  assert.ok(timestampStart >= 0 && timestampEnd > timestampStart, 'production ISO timestamp validator is available');
  assert.ok(proofStart >= 0 && proofEnd > proofStart, 'production FX proof-shape validator is available');
  const productionProofHelpers = html.slice(timestampStart, timestampEnd) + '\n' + html.slice(proofStart, proofEnd);
  const context = {
    Date,
    String,
    Number,
    Math,
    _engineAmount:(value,fallback)=>Number.isFinite(Number(value))?Number(value):fallback,
    _isPlainObject:value=>value!==null&&typeof value==='object'&&!Array.isArray(value),
    getWalletCurrency:wallet=>String(wallet?.currency || 'IDR').toUpperCase()
  };
  vm.runInNewContext(productionProofHelpers + '\n' + source + '\nthis.quote = _getInvestmentQuoteForWallet;', context);
  const rateTimestamp = '2026-12-11T20:00:00.000Z';
  const snapshot = {
    originalAmount:12.5, originalCurrency:'USD',
    conversionAmount:125, conversionCurrency:'MAD',
    exchangeRate:10, rateTimestamp, rateBaseCurrency:'USD',
    rateSource:'Verified FX provider', rateStatus:'fresh',
    rateProof:{
      version:1, baseCurrency:'USD', sourceCurrency:'USD', sourceRate:'1', sourceSignature:'a'.repeat(64),
      targetCurrency:'MAD', targetRate:'10', targetSignature:'b'.repeat(64),
      updatedAt:rateTimestamp, provider:'Verified FX provider'
    }
  };
  const result = context.quote({
    id:'gold-mad', type:'investment', currency:'MAD', investmentMetal:'gold',
    investmentGrams:2, investmentPurity:999.9,
    investmentManualPricePerGram:125,
    investmentManualPriceOriginalPerGram:12.5,
    investmentManualPriceCurrency:'USD',
    investmentManualPriceConversionSnapshot:snapshot,
    investmentManualPriceUpdatedAt:'2026-12-11T20:05:00.000Z'
  }, {});
  assert.equal(result.currencyCode,'MAD');
  assert.equal(result.quoteCurrency,'USD');
  assert.equal(result.originalPricePerGram,12.5);
  assert.equal(result.pricePerGram,125);
  assert.equal(result.value,250);
  assert.equal(result.conversionSnapshot.exchangeRate,10);
});

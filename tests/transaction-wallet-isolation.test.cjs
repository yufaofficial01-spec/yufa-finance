'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const start = html.indexOf('    function _validateTransactionInput(');
const end = html.indexOf('    function _validateInvestmentLedgerMutation(', start);
assert.ok(start >= 0 && end > start, 'transaction validator exists');

function loadValidator() {
  const metadataStart = html.indexOf('    function _normalizeSmartReceiptMetadata(');
  const metadataEnd = html.indexOf('    async function _fingerprintSmartReceiptFile(', metadataStart);
  assert.ok(metadataStart >= 0 && metadataEnd > metadataStart, 'receipt metadata normalizer exists');
  const metadataSource = html.slice(metadataStart, metadataEnd);
  const context = {
    _isPlainObject: value => Boolean(value) && typeof value === 'object' && !Array.isArray(value),
    getWalletCurrency: wallet => String(wallet?.currency || 'IDR').toUpperCase(),
    _engineAmount: (value,fallback=0) => Number.isFinite(Number(value)) ? Number(value) : fallback,
    _isValidIsoTimestamp: value => typeof value === 'string' && Number.isFinite(Date.parse(value)),
    validateFinancialAmount: (value, options = {}) => {
      const amount = Number(value);
      const valid = Number.isFinite(amount) && amount <= 999999999999999 &&
        (options.allowNegative || amount >= 0) && (options.allowZero || amount > 0);
      return {isValid:valid,value:amount,error:'Nominal tidak valid.'};
    },
    parseLocalDate: value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')),
    getAvailableCategories: type => [{name:type === 'transfer' ? 'Transfer Antar Dompet' : 'Makanan'}],
    TRANSACTION_MANAGEMENT_CONFIG: {maxNoteLength:180},
    MAX_SAFE_FINANCIAL_AMOUNT: Number.MAX_SAFE_INTEGER,
    window: {YufaInvestmentLedger:{normalizeMetal:value => value === 'gold' || value === 'silver' ? value : null}},
    _engineTransactions: state => state.transactions || [],
    _engineDateString: value => String(value || ''),
    getTodayDateString: () => '2026-12-06',
    calculateNetWorth: () => ({wallets:[]}),
    formatRupiah: value => String(value)
  };
  vm.runInNewContext(metadataSource + '\n' + html.slice(start,end) + '\nthis.validate = _validateTransactionInput;', context);
  return context.validate;
}

const wallets = [
  {id:'cash',name:'Tunai',type:'cash',balance:1000000},
  {id:'bank',name:'Bank',type:'bank',balance:1000000},
  {id:'gold',name:'Emas',type:'investment',investmentMetal:'gold',investmentGrams:1,investmentBuyPricePerGram:2000000}
];
const futureDate = '2026-12-07';
const state = {wallets,transactions:[]};

test('ordinary expense cannot be created directly against an investment metal wallet', () => {
  const validate = loadValidator();
  const result = validate({type:'expense',amount:10000,category:'Makanan',walletId:'gold',date:futureDate,note:'Expense'},state);
  assert.equal(result.ok,false);
  assert.match(result.error,/hanya dapat berubah melalui transaksi beli atau jual/i);
});

test('ordinary transfer cannot use an investment wallet as source or destination', () => {
  const validate = loadValidator();
  const sourceResult = validate({type:'transfer',amount:10000,category:'Transfer Antar Dompet',walletId:'gold',toWalletId:'cash',date:futureDate},state);
  const targetResult = validate({type:'transfer',amount:10000,category:'Transfer Antar Dompet',walletId:'cash',toWalletId:'gold',date:futureDate},state);
  assert.equal(sourceResult.ok,false);
  assert.equal(targetResult.ok,false);
  assert.match(targetResult.error,/transaksi beli atau jual/i);
});

test('ordinary transfer between cash wallets remains valid', () => {
  const validate = loadValidator();
  const result = validate({type:'transfer',amount:10000,category:'Transfer Antar Dompet',walletId:'cash',toWalletId:'bank',adminFee:500,date:futureDate},state);
  assert.equal(result.ok,true);
  assert.equal(result.value.adminFee,500);
});

test('legacy transaction with an existing investment-wallet reference can be preserved but not retargeted', () => {
  const validate = loadValidator();
  const existing = {id:'legacy',type:'expense',amount:10000,category:'Makanan',walletId:'gold',date:'2026-12-01',note:'Legacy'};
  const legacyState = {...state,transactions:[existing]};
  const preserved = validate({type:'expense',amount:10000,category:'Makanan',walletId:'gold',date:futureDate,note:'Legacy updated'},legacyState,'legacy');
  const retargeted = validate({type:'expense',amount:10000,category:'Makanan',walletId:'cash',date:futureDate,note:'Legacy updated'},legacyState,'legacy');
  assert.equal(preserved.ok,true);
  assert.equal(retargeted.ok,false);
  assert.match(retargeted.error,/hanya dapat berubah melalui transaksi beli atau jual/i);
});

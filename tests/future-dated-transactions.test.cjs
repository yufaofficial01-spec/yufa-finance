'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function functionSource(name) {
  const start = html.indexOf('    function ' + name + '(');
  assert.ok(start >= 0, 'financial function exists: ' + name);
  const end = html.indexOf('\n    function ', start + 1);
  assert.ok(end > start, 'financial function boundary exists: ' + name);
  return html.slice(start, end);
}

function loadFunction(name) {
  const sandbox = {
    _engineOptions: (input = {}, options = {}) => ({...(input || {}), ...(options || {})}),
    _engineState: input => input && input.state ? input.state : (input || {}),
    _engineMonthString: value => {
      const date = String(value || '');
      return date.length >= 7 && date[4] === '-' ? date.slice(0, 7) : null;
    },
    _engineDateString: value => {
      const date = String(value || '');
      return date.length === 10 && date[4] === '-' && date[7] === '-' ? date : null;
    },
    _engineTransactions: (state, predicate = () => true) =>
      (Array.isArray(state && state.transactions) ? state.transactions : []).filter(predicate),
    _engineAmount: (value, fallback = 0) =>
      typeof value === 'number' && Number.isFinite(value) ? value : fallback,
    getWalletCurrency: wallet => String(wallet && wallet.currency || 'IDR').toUpperCase(),
    _recordCurrencyCode: (record, fallback = 'IDR') => String(record && (record.currencyCode || record.currency) || fallback).toUpperCase(),
    _reportingCurrency: state => String((state.settings && (state.settings.reportingCurrency || state.settings.accountBaseCurrency || state.settings.currency)) || 'IDR').toUpperCase(),
    _chartsReportingCurrency: state => String((state.settings && (state.settings.reportingCurrency || state.settings.accountBaseCurrency || state.settings.currency)) || 'IDR').toUpperCase(),
    _accountBaseCurrency: state => String((state.settings && (state.settings.accountBaseCurrency || state.settings.currency)) || 'IDR').toUpperCase(),
    _transactionCurrencyCode: (tx,state) => {
      const wallet = (state.wallets || []).find(item => String(item.id) === String(tx.walletId));
      return String(tx.currencyCode || (wallet && wallet.currency) || 'IDR').toUpperCase();
    },
    _toReportingAmount: (amount,sourceCurrency,reportingCurrency,snapshot) => {
      if (sourceCurrency === reportingCurrency) return amount;
      return snapshot && snapshot.originalCurrency === sourceCurrency &&
        snapshot.conversionCurrency === reportingCurrency &&
        Number.isFinite(Number(snapshot.conversionAmount))
        ? Number(snapshot.conversionAmount) : null;
    },
    _isValidFinancialNumber: value =>
      typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 999999999999999,
    _stage9NormalizeMonth: value => {
      const month = String(value || '');
      return month.length === 7 && month[4] === '-' ? month : null;
    },
    _isPlainObject: value => !!value && typeof value === 'object' && !Array.isArray(value),
    FINANCIAL_ENGINE_CONFIG: {warningUtilization:0.8,excludedTransactionStatuses:['void','voided','cancelled','canceled','deleted','rejected','pending']},
    getCurrentMonthString: () => '2026-12',
    getTodayDateString: () => '2026-12-06',
    getState: () => ({wallets:[],transactions:[],budgets:[]}),
    createDefaultState: () => ({wallets:[],transactions:[],budgets:[]})
  };
  vm.createContext(sandbox);
  return vm.runInContext(functionSource(name) + '\n' + name, sandbox);
}

const rows = [
  {id:'past-income',date:'2026-12-05',type:'income',amount:100,category:'Gaji',walletId:'cash'},
  {id:'today-income',date:'2026-12-06',type:'income',amount:200,category:'Gaji',walletId:'cash'},
  {id:'today-expense',date:'2026-12-06',type:'expense',amount:50,category:'Makanan',walletId:'cash'},
  {id:'future-expense',date:'2026-12-07',type:'expense',amount:500,category:'Makanan',walletId:'cash'},
  {id:'future-transfer',date:'2026-12-20',type:'transfer',amount:40,adminFee:5,category:'Transfer',walletId:'cash',toWalletId:'bank'}
];

test('monthly summary stops at the as-of date and still includes past and current-day activity', () => {
  const calculateMonthlySummary = loadFunction('calculateMonthlySummary');
  const state = {wallets:[{id:'cash'},{id:'bank'}],transactions:rows};
  const result = calculateMonthlySummary({state,month:'2026-12'},{asOf:'2026-12-06'});
  assert.equal(result.income,300);
  assert.equal(result.expense,50);
  assert.equal(result.transactionCount,3);
  assert.equal(result.expenseByCategory.Makanan,50);
  assert.equal(result.transferCount,0);
});

test('budget utilization ignores future-dated expenses in the selected month', () => {
  const getBudgetOverview = loadFunction('getBudgetOverview');
  const state = {
    wallets:[{id:'cash'},{id:'bank'}],
    transactions:rows,
    budgets:[{id:'food-budget',category:'Makanan',month:'2026-12',limit:200,active:true}]
  };
  const result = getBudgetOverview(state,'2026-12');
  assert.equal(result.length,1);
  assert.equal(result[0].spent,50);
  assert.equal(result[0].remaining,150);
  assert.equal(result[0].transactionCount,1);
});

test('reports cap an open-ended period at today instead of counting scheduled transactions', () => {
  const periodMetrics = loadFunction('_stage13PeriodMetrics');
  const state = {wallets:[{id:'cash'},{id:'bank'}],transactions:rows};
  const result = periodMetrics(state,'2026-12-01','2026-12-31');
  assert.equal(result.income,300);
  assert.equal(result.expense,50);
  assert.equal(result.transactionCount,3);
  assert.equal(result.transactions.some(row=>row.id==='future-expense'),false);
});

test('monthly charts exclude future-dated rows even when their month is in the selected range', () => {
  const chartsValidRows = loadFunction('_chartsValidRows');
  const state = {wallets:[{id:'cash'},{id:'bank'}],transactions:rows};
  const result = chartsValidRows(state,{months:['2026-12']},'expense');
  assert.deepEqual(Array.from(result,row=>row.id),['today-expense']);
});


test('financial engine excludes voided status consistently with the investment ledger', () => {
  const included = loadFunction('_engineTransactionIncluded');
  const base = {id:'status-row',type:'expense',amount:100,date:'2026-12-06',walletId:'cash'};
  assert.equal(included({...base,status:'voided'},new Set(['cash'])),false);
  assert.equal(included({...base,status:'completed'},new Set(['cash'])),true);
});

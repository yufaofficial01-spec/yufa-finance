'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const worker = fs.readFileSync(path.join(root, 'worker.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function loadValidator() {
  const start = worker.indexOf('function validateSmartFinanceActionProposal(');
  const end = worker.indexOf('\nfunction extractGeminiInteractionText(', start);
  assert.ok(start >= 0 && end > start, 'action validator exists');
  const context = {
    Intl,
    String,
    Number,
    Math,
    Set,
    aiCurrencyCode: value => {
      const code = String(value || 'IDR').trim().toUpperCase();
      return /^[A-Z]{3}$/.test(code) ? code : 'IDR';
    },
    aiValidDateString: value => {
      const date = String(value || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
      const parsed = new Date(date + 'T12:00:00Z');
      return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === date;
    }
  };
  vm.runInNewContext(worker.slice(start,end) + '\nthis.validate = validateSmartFinanceActionProposal;', context);
  return context.validate;
}

const context = {
  accountBaseCurrency:'USD',
  reportingCurrency:'EUR',
  month:'2026-12',
  categories:[{name:'Food',type:'expense'}],
  wallets:[
    {name:'Cash MAD',currency:'MAD'},
    {name:'Bank USD',currency:'USD'}
  ]
};

test('AI budget action accepts an explicitly requested supported native currency', () => {
  const validate = loadValidator();
  const result = validate({
    action:'upsert_budget',category:'Food',amount:100.25,month:'2026-12',currency:'MAD'
  },context);
  assert.equal(result.ok,true);
  assert.equal(result.action.kind,'upsert_budget');
  assert.equal(result.action.payload.currency,'MAD');
  assert.equal(result.action.payload.amount,100.25);
});

test('AI goal and debt actions default to account base currency independently of reporting currency', () => {
  const validate = loadValidator();
  const goal = validate({action:'create_dream',title:'Emergency fund',targetAmount:1000},context);
  const debt = validate({action:'create_debt',kind:'payable',counterparty:'Alex',amount:100.5},context);
  assert.equal(goal.action.payload.currency,'USD');
  assert.equal(debt.action.payload.currency,'USD');
  assert.equal(debt.action.payload.amount,100.5);
});

test('AI actions apply the selected currency fraction digits', () => {
  const validate = loadValidator();
  const jpy = validate({action:'create_debt',kind:'payable',counterparty:'Alex',amount:100.6,currency:'JPY'},context);
  const kwd = validate({action:'create_debt',kind:'payable',counterparty:'Alex',amount:100.1234,currency:'KWD'},context);
  assert.equal(jpy.action.payload.amount,101);
  assert.equal(kwd.action.payload.amount,100.123);
});

test('AI rejects unsupported currency codes instead of silently replacing them', () => {
  const validate = loadValidator();
  const result = validate({action:'create_dream',title:'Trip',targetAmount:100,currency:'ZZZ'},context);
  assert.equal(result.ok,true);
  assert.equal(result.action,null);
  assert.match(result.clarification,/ISO 4217/);
});

test('AI bill action inherits wallet currency and rejects an explicitly mismatched currency', () => {
  const validate = loadValidator();
  const base = {
    action:'create_bill',title:'Rent',amount:1200,category:'Food',walletName:'Cash MAD',
    frequency:'monthly',nextDueDate:'2026-12-20',startDate:'2026-12-20'
  };
  const inherited = validate(base,context);
  assert.equal(inherited.action.payload.currency,'MAD');
  assert.equal(inherited.action.payload.amount,1200);
  const mismatch = validate({...base,currency:'USD'},context);
  assert.equal(mismatch.action,null);
  assert.match(mismatch.clarification,/MAD/);
});

test('confirmed AI actions persist and verify the currency of budgets, bills, goals and debts', () => {
  assert.match(html,/const currencyCode=_normalizeFinanceCurrency\(p\.currency\|\|_accountBaseCurrency\(state\)/);
  assert.match(html,/createBudget\(\{category:p\.category,limit:p\.amount,currencyCode/);
  assert.match(html,/const requestedCurrency=_normalizeFinanceCurrency\(p\.currency\|\|currencyCode,currencyCode\)/);
  assert.match(html,/currencyCode,frequency:p\.frequency/);
  assert.match(html,/createDream\(\{title:p\.title,targetAmount:p\.targetAmount,currentAmount:0,monthlyPlan:Number\(p\.monthlyPlan\|\|0\),currencyCode/);
  assert.match(html,/amount,currencyCode,dueDate:p\.dueDate/);
  assert.match(html,/\"currencyCode\"/);
  assert.match(html,/\[\"category\",\"limit\",\"currencyCode\",\"month\",\"period\",\"active\",\"isArchived\"\]/);
});

test('AI action currency is visible in confirmation summary and protected by the cloud snapshot check', () => {
  assert.match(html,/const money=value=>formatMoneyLocalized\(value,currency\)/);
  assert.match(html,/\"currencyCode\",\"category\",\"walletId\"/);
  assert.match(html,/\"currencyCode\",\"deadline\"/);
  assert.match(worker,/Untuk anggaran, impian, utang, dan piutang, gunakan mata uang yang secara eksplisit diminta pengguna/);
});

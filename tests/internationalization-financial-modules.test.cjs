'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const translations = fs.readFileSync(path.join(root, 'internationalization.js'), 'utf8');

test('currency aggregation never combines unlike amounts', () => {
  const start = source.indexOf('    function _groupAmountsByCurrency(');
  const end = source.indexOf('    function _renderCurrencyAmountGroups(', start);
  assert.ok(start >= 0 && end > start);
  const code = source.slice(start, end);
  const context = {
    Map,
    Array,
    _recordCurrencyCode: (record, fallback = 'IDR') => record?.currencyCode || record?.currency || fallback
  };
  vm.runInNewContext(code + '\nthis.group = _groupAmountsByCurrency;', context);
  const groups = context.group([
    { currencyCode:'MAD', amount:100 },
    { currencyCode:'USD', amount:20 },
    { currencyCode:'MAD', amount:50 },
    { amount:12 }
  ], 'amount');
  assert.deepEqual(
    groups.map(group => [group.currencyCode, group.amount]),
    [['IDR', 12], ['MAD', 150], ['USD', 20]]
  );
});

test('budgets store a native currency and only convert through a validated transaction snapshot', () => {
  assert.ok(source.includes('function _validateBudgetInput('));
  assert.match(source, /function _validateBudgetInput\([\s\S]*?currencyCode/);
  assert.match(source, /function getBudgetOverview\([\s\S]*?_toReportingAmount\(amount, transactionCurrency, currencyCode, tx\.reportingConversion\)/);
  assert.match(source, /status = 'currency-data-incomplete'/);
  assert.match(source, /conversionIncompleteCount/);
  assert.match(source, /const limitGroups = _groupAmountsByCurrency/);
  assert.match(source, /const spentGroups = _groupAmountsByCurrency/);
  assert.match(source, /const budgetCurrencyComplete = budgetRows\.every/);
});

test('goals preserve their currency across edits and group summaries by currency', () => {
  assert.match(source, /function _validateDreamInput\([\s\S]*?existingDream[\s\S]*?currencyCode/);
  assert.match(source, /function _buildDreamMutation\([\s\S]*?currencyCode/);
  assert.match(source, /function getDreamOverview\([\s\S]*?currencyCode: _recordCurrencyCode\(dream, 'IDR'\)/);
  assert.match(source, /const targetGroups = _groupAmountsByCurrency/);
  assert.match(source, /const allocatedGroups = _groupAmountsByCurrency/);
});

test('debt and receivable records, partial payments and summaries retain their currency', () => {
  assert.match(source, /function _debtCurrencyCode\(record\)/);
  assert.match(source, /currencyCode:currency/);
  assert.match(source, /const receivableGroups = _groupAmountsByCurrency/);
  assert.match(source, /const payableGroups = _groupAmountsByCurrency/);
  assert.match(source, /_parseLocalizedMoneyInput\(form\.querySelector/);
  assert.ok(source.includes('paymentCurrency'));
});

test('recurring bills inherit their original wallet currency and reject cross-currency payments', () => {
  assert.match(source, /const originalBillWallet = existingBill/);
  assert.match(source, /_recordCurrencyCode\(existingBill, getWalletCurrency\(originalBillWallet \|\| wallet\)\)/);
  assert.match(source, /const amountCheck = _parseLocalizedMoneyInput\(amountInput, currencyCode\)/);
  assert.match(source, /getWalletCurrency\(paymentWallet\) !== billCurrency/);
  assert.match(source, /const activeGroups = _groupAmountsByCurrency/);
  assert.match(source, /const paidGroups = _groupAmountsByCurrency/);
  assert.match(source, /formatMoneyLocalized\(row\.amount, row\.currencyCode\)/);
  assert.match(source, /hasLinkedBills/);
});

test('bill and debt payment flows remain separate from wallet balance and use normal transactions only where intended', () => {
  assert.match(source, /function payBill\([\s\S]*?reason: 'bill-payment'/);
  assert.match(source, /Data tersimpan dalam akun dan tersinkron melalui cloud\. Pencatatan tidak mengubah saldo dompet/);
  assert.match(source, /Pembayaran akan membuat satu transaksi pengeluaran nyata/);
});


test('new debt and currency safety messages are translated in Indonesian, English and Arabic', () => {
  for (const [key, english, arabic] of [
    ['Catatan Utang Piutang', 'Debt and Receivables', 'الديون والمستحقات'],
    ['Piutang tersisa', 'Outstanding receivables', 'المستحقات المتبقية'],
    ['Utang tersisa', 'Outstanding debts', 'الديون المتبقية'],
    ['Data kurs belum lengkap', 'Exchange-rate data incomplete', 'بيانات أسعار الصرف غير مكتملة'],
    ['Konversi historis belum lengkap', 'Historical conversion is incomplete', 'التحويل التاريخي غير مكتمل']
  ]) {
    assert.ok(translations.includes("'" + key + "': ['" + english + "','" + arabic + "']"), 'missing translation: ' + key);
  }
});

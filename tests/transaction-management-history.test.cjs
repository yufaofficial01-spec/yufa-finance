'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const start = html.indexOf('    function renderTransactionManagementPanel()');
const end = html.indexOf('    function openTransactionEditor(', start);
assert.ok(start >= 0 && end > start, 'transaction history renderer exists');
const panel = html.slice(start, end);

test('transaction history defaults to today and expand/collapse only changes presentation', () => {
  assert.match(html, /let _transactionFilters = \{ query: '', type: 'all', walletId: 'all', dateFrom: '', dateTo: '', showAll: false \}/);
  assert.match(panel, /_transactionFilters\.showAll \|\| tx\.date === getTodayDateString\(\)/);
  assert.match(panel, /id="wb7-history-toggle"/);
  assert.match(panel, /Tampilkan semua riwayat/);
  assert.match(panel, /Tampilkan hari ini/);
  assert.match(panel, /_transactionFilters\.showAll = !_transactionFilters\.showAll/);
  assert.match(panel, /Filters intentionally bypass the date collapse/);
});

test('wallet, type, and text filters are combined without losing old matching transactions', () => {
  assert.match(panel, /filterTransactions\(allRows, \{/);
  assert.match(panel, /walletId: selectedWalletId, type: _transactionFilters\.type, query: q, wallets/);
  assert.match(panel, /String\(tx\.toWalletId \|\| ''\)/);
  assert.match(panel, /String\(tx\.investmentWalletId \|\| ''\)/);
  assert.match(panel, /hasActiveFilters \|\| _transactionFilters\.showAll/);
  assert.match(panel, /id="wb7-filter-wallet"/);
  assert.match(panel, /id="wb7-filter-type"/);
  assert.match(panel, /id="wb7-search"/);
});

test('reset clears combined filters but preserves the active history display mode', () => {
  assert.match(panel, /id="wb7-reset-filters"/);
  assert.match(panel, /_transactionFilters\.query = ''/);
  assert.match(panel, /_transactionFilters\.type = 'all'/);
  assert.match(panel, /_transactionFilters\.walletId = 'all'/);
  assert.doesNotMatch(panel, /_transactionFilters\.showAll = false/);
});

test('history summary totals are calculated from the visible filtered rows', () => {
  assert.match(panel, /const incomeByCurrency = new Map\(\)/);
  assert.match(panel, /const expenseByCurrency = new Map\(\)/);
  assert.match(panel, /renderCurrencyTotals\(incomeByCurrency\)/);
  assert.match(panel, /renderCurrencyTotals\(expenseByCurrency\)/);
  assert.match(panel, /\$\{rows\.length\}/);
});

test('expanded history renders every matching transaction instead of silently stopping at 100', () => {
  assert.match(panel, /rows\.map\(tx =>/);
  assert.doesNotMatch(panel, /rows\.slice\(0,\s*TRANSACTION_MANAGEMENT_CONFIG\.pageSize\)/);
});


test('inclusive date-from and date-to filters intersect with wallet, type and search filters', () => {
  assert.match(panel, /id="wb7-filter-date-from"/);
  assert.match(panel, /id="wb7-filter-date-to"/);
  assert.match(panel, /String\(tx\.date \|\| ''\) >= dateFrom/);
  assert.match(panel, /String\(tx\.date \|\| ''\) <= dateTo/);
  assert.match(panel, /dateRangeValid/);
  assert.match(panel, /_transactionFilters\.dateFrom = e\.target\.value/);
  assert.match(panel, /_transactionFilters\.dateTo = e\.target\.value/);
  assert.match(panel, /_transactionFilters\.dateFrom = ''/);
  assert.match(panel, /_transactionFilters\.dateTo = ''/);
  assert.match(panel, /dateFrom \|\| dateTo/);
});

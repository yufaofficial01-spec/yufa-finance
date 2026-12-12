'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('device notifications carry the actual successful activity message', () => {
  assert.match(html, /YUFA_NOTIFY_DEVICE\('YUFA Finance', message, 'yufa-activity-' \+ toastId\)/);
  assert.doesNotMatch(html, /YUFA_NOTIFY_DEVICE\('YUFA Finance', 'Aktivitas keuangan berhasil disimpan\.'/);
});

test('transaction notifications identify amount, category, description, date, and wallet source', () => {
  assert.match(html, /formatMoneyLocalized\(amountValue,sourceCurrency\)/);
  assert.match(html, /payload\.category \|\| null/);
  assert.match(html, /payload\.note \? t\('noteLabel'\) \+ ': ' \+ payload\.note/);
  assert.match(html, /t\('sourceLabel'\) \+ ': ' \+ sourceWallet\.name/);
  assert.match(html, /payload\.date \? t\('dateLabel'\) \+ ': ' \+ displayDate\(payload\.date\)/);
});

test('deletion notifications and batch-import summaries retain currency and activity details', () => {
  assert.match(html, /t\('transactionDeleted'\) \+ ' · ' \+ deletedDetails \+ ' · ' \+ t\('balanceUpdated'\)/);
  assert.match(html, /formatMoneyLocalized\(Number\(tx\.amount\) \|\| 0,tx\.currencyCode \|\| getWalletCurrency\(deletedWallet \|\| \{\}\)\)/);
  assert.match(html, /Pemasukan: ' \+ incomeLabel/);
  assert.match(html, /Pengeluaran: ' \+ expenseLabel/);
  assert.match(html, /formatMoneyLocalized\(d\.amount,getWalletCurrency\(wallet\|\|\{\}\)\)/);
  assert.match(html, /createCurrencySnapshot\(d\.amount,sourceCurrency,destinationCurrency\)/);
});

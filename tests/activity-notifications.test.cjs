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
  assert.match(html, /'Keterangan: ' \+ payload\.note/);
  assert.match(html, /'Sumber: ' \+ sourceWallet\.name/);
  assert.match(html, /'Tanggal: ' \+ formatDateID\(payload\.date\)/);
});

test('deletion and batch-import notifications summarize the affected financial activity', () => {
  assert.match(html, /Transaksi ' \+ deletedType \+ ' dihapus/);
  assert.match(html, /formatMoneyLocalized\(Number\(tx\.amount\) \|\| 0,tx\.currencyCode \|\| getWalletCurrency\(deletedWallet \|\| \{\}\)\)/);
  assert.match(html, /pemasukan \$\{formatRupiah\(summary\.income\)\}/);
  assert.match(html, /pengeluaran \$\{formatRupiah\(summary\.expense\)\}/);
});

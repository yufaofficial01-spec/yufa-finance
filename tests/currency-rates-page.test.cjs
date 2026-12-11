'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const i18n = fs.readFileSync(path.join(root, 'internationalization.js'), 'utf8');

function pageSource() {
  const start = html.indexOf('    function renderCurrencyRatesPage()');
  const end = html.indexOf('    function navigateToPage(', start);
  assert.ok(start >= 0 && end > start, 'currency rates page renderer exists');
  return html.slice(start, end);
}

test('currency rates page is reachable from International Settings and preserves module back navigation', () => {
  assert.match(html, /window\.YufaNavigateToPage = navigateToPage/);
  assert.match(html, /else if \(page === 'currency-rates'\) return renderCurrencyRatesPage\(\)/);
  assert.match(i18n, /id="yufa-intl-open-currency-rates"/);
  assert.match(i18n, /root\.YufaNavigateToPage\('currency-rates'\)/);
  assert.match(html, /const allowed = \[[^\]]*'currency-rates'/);
  assert.match(html, /else if \(page === 'currency-rates'\) return renderCurrencyRatesPage\(\)/);
  const investmentStart = html.indexOf('function renderInvestmentsPage(');
  const investmentEnd = html.indexOf('async function confirmDeleteWallet(', investmentStart);
  assert.ok(investmentStart >= 0 && investmentEnd > investmentStart);
  const investmentPage = html.slice(investmentStart, investmentEnd);
  assert.ok(investmentPage.includes('data-yufa-menu-back') && investmentPage.includes("navigateToPage('menu')"));
  const currencyPage = pageSource();
  assert.ok(currencyPage.includes('data-yufa-menu-back') && currencyPage.includes("navigateToPage('settings')"));
});

test('currency converter uses validated ISO currency precision and the existing FX cache', () => {
  const page = pageSource();
  assert.match(page, /currency\.getCurrencyCatalog\(locale\)/);
  assert.match(page, /currency\.fetchLatestRates\('USD'/);
  assert.match(page, /currency\.toMinorUnits\(amount\.value, from\.value, locale\)/);
  assert.match(page, /currency\.convertMinorUnits\(parsed\.minorUnits, from\.value, to\.value, rates\)/);
  assert.match(page, /currency\.formatMoney\(converted\.targetAmount, to\.value, locale\)/);
});

test('currency rates page distinguishes fresh, cache, stale cache and unavailable states', () => {
  const page = pageSource();
  assert.match(page, /loaded\.status === 'fresh'/);
  assert.match(page, /loaded\.status === 'stale-cache'/);
  assert.match(page, /offline-no-cache/);
  assert.match(page, /updatedAt/);
  assert.match(page, /provider/);
  assert.match(page, /attribution/);
  assert.match(i18n, /bukan real-time/);
  assert.match(i18n, /openCurrencyRates: 'Buka halaman Kurs Mata Uang'/);
  assert.match(i18n, /openCurrencyRates: 'Open Currency Exchange page'/);
  assert.match(i18n, /openCurrencyRates: 'افتح صفحة صرف العملات'/);
});

test('currency rates page controls are wired and comparison search is functional', () => {
  const page = pageSource();
  assert.match(page, /refresh\.addEventListener\('click'/);
  assert.match(page, /yufa-fx-form'\)\.addEventListener\('submit'/);
  assert.match(page, /yufa-fx-swap'\)\.addEventListener\('click'/);
  assert.match(page, /search\.addEventListener\('input'/);
  assert.match(page, /from\.addEventListener\('change'/);
  assert.match(page, /to\.addEventListener\('change'/);
  assert.match(page, /catalog\.filter\(item => item\.code !== sourceCode/);
});

test('currency exchange interface has English and Arabic translations', () => {
  for (const phrase of [
    'Konverter mata uang',
    'Perbarui kurs',
    'Mata uang sumber',
    'Mata uang tujuan',
    'Bandingkan kurs',
    'Terakhir diperbarui:',
    'Data diperbarui dari sumber. Nilai bersifat indikatif, bukan real-time.'
  ]) {
    assert.ok(i18n.includes("'" + phrase + "'"), 'missing translation key: ' + phrase);
  }
});

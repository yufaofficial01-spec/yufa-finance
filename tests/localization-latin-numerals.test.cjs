'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const currency = require('../currency-core.js');
const timezone = require('../timezone-core.js');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const NON_LATIN_DIGITS = /[٠-٩۰-۹]/;

test('currency formatter always displays Latin digits in id, en and ar', () => {
  for (const locale of ['id-ID', 'en-US', 'ar']) {
    const value = currency.formatMoney(1250000, 'IDR', locale);
    assert.doesNotMatch(value, NON_LATIN_DIGITS, locale + ' currency digits must be Latin');
    assert.match(value, /1/, locale + ' output must contain Latin digits');
    assert.match(value, /250/, locale + ' output must preserve the numeric amount');
  }
});

test('timezone date and time formatters use Latin digits without changing IANA zone results', () => {
  const instant = Date.UTC(2026, 11, 13, 7, 35, 0);
  for (const locale of ['id-ID', 'en-US', 'ar']) {
    const date = timezone.formatDateTime(instant, 'Asia/Jakarta', locale, {
      dateStyle: 'full', timeStyle: 'short'
    });
    const time = timezone.formatTime(instant, 'Asia/Jakarta', locale);
    assert.doesNotMatch(date, NON_LATIN_DIGITS, locale + ' date digits must be Latin');
    assert.doesNotMatch(time, NON_LATIN_DIGITS, locale + ' time digits must be Latin');
    assert.match(date, /2026/, locale + ' date year must use Latin digits');
    assert.match(time, /35/, locale + ' Jakarta time must retain the 35-minute component');
  }
  const parts = timezone.getZonedParts(instant, 'Asia/Jakarta');
  assert.equal(parts.hour, 14);
  assert.equal(parts.minute, 35);
});

test('Arabic locale formatters never emit Arabic-Indic or Eastern Arabic/Persian digits', () => {
  const instant = Date.UTC(2026, 11, 13, 7, 35, 0);
  const outputs = [
    currency.formatMoney(1250000, 'IDR', 'ar'),
    timezone.formatDateTime(instant, 'Africa/Cairo', 'ar', { dateStyle: 'full', timeStyle: 'short' }),
    timezone.formatTime(instant, 'Europe/London', 'ar'),
    new Intl.NumberFormat('ar', { style: 'percent', numberingSystem: 'latn' }).format(0.375),
    new Intl.DateTimeFormat('ar', { dateStyle: 'full', numberingSystem: 'latn' }).format(new Date(instant))
  ];
  for (const output of outputs) assert.doesNotMatch(output, NON_LATIN_DIGITS);
});

test('SFA prompts and localized local-analysis responses enforce Latin digits', () => {
  const worker = read('worker.js');
  assert.match(worker, /Use Latin digits only for system-generated amounts, percentages, dates, times, counts, and quantities: 0123456789/);
  assert.match(worker, /Use Latin digits 0123456789 for assistant-generated numbers only/);
  assert.match(worker, /Financial overview as of/);
  assert.match(worker, /ملخص الوضع المالي بتاريخ/);
  assert.match(worker, /numberingSystem:"latn"/);
  assert.doesNotMatch(worker, /YUFA_AI_LOCALIZED_MESSAGES\.id\[key\]/);
});

test('application date helpers use locale presentation and Latin digits', () => {
  const html = read('index.html');
  assert.match(html, /function formatDateID\(dateInput, format = 'short'\)/);
  assert.match(html, /numberingSystem: 'latn'/);
  assert.match(html, /const monthLabel = formatMonthID\(vm\.monthly\.month\)/);
  assert.match(html, /formatSystemTime\(created\)/);
  assert.doesNotMatch(html, /\.toLocale(?:String|DateString|TimeString)\(/);
});

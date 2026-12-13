'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const currency = require('../currency-core.js');
const timezone = require('../timezone-core.js');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const i18nSource = read('internationalization.js');
const workerSource = read('worker.js');
const forbiddenDigits = /[\u0660-\u0669\u06F0-\u06F9]/;
const latinDigits = /[0-9]/;

function loadI18n(language) {
  const window = {
    navigator: { language },
    Intl, Date, Map, WeakMap, Set, Object, String, Array, Math, RegExp, Number
  };
  vm.runInNewContext(i18nSource, {
    window, Intl, Date, Map, WeakMap, Set, Object, String, Array, Math, RegExp, Number
  });
  return window.YufaInternationalization;
}

test('central number formatter uses Latin digits for Indonesian, English, and Arabic', () => {
  const expectations = [['id-ID','id-ID'],['en-US','en-US'],['ar','ar']];
  for (const [language, expectedLocale] of expectations) {
    const i18n = loadI18n(language);
    assert.equal(i18n.getLocale(), expectedLocale, 'locale semantics must remain unchanged');
    const formatted = i18n.formatNumber(1234567.89, { maximumFractionDigits:2 });
    assert.match(formatted, latinDigits);
    assert.doesNotMatch(formatted, forbiddenDigits);
  }
  const arabic = loadI18n('ar');
  assert.equal(arabic.formatNumber(0), '0');
  assert.equal(arabic.formatNumber(null), '—');
});

test('central date, datetime, and time formatters use Latin digits with the selected language', () => {
  const i18n = loadI18n('ar');
  const instant = '2026-12-13T07:35:00.000Z';
  const values = [
    i18n.formatDate(instant, { timeZone:'UTC' }),
    i18n.formatDateTime(instant, { timeZone:'UTC' }),
    i18n.formatTime(instant, { timeZone:'UTC' })
  ];
  for (const value of values) {
    assert.match(value, latinDigits);
    assert.doesNotMatch(value, forbiddenDigits);
  }
});

test('currency formatting uses Latin digits for Arabic without changing ISO currency data', () => {
  const value = currency.formatMoney(1250000, 'IDR', 'ar');
  assert.match(value, latinDigits);
  assert.doesNotMatch(value, forbiddenDigits);
  assert.equal(currency.normalizeCode('USD'), 'USD');
  assert.equal(currency.normalizeCode('MAD'), 'MAD');
});

test('timezone display helpers use Latin digits and preserve IANA zone selection', () => {
  const instant = '2026-12-13T07:35:00.000Z';
  const dateTime = timezone.formatDateTime(instant, 'Asia/Jakarta', 'ar');
  const time = timezone.formatTime(instant, 'Asia/Jakarta', 'ar');
  assert.match(dateTime, latinDigits);
  assert.match(time, latinDigits);
  assert.doesNotMatch(dateTime, forbiddenDigits);
  assert.doesNotMatch(time, forbiddenDigits);
  assert.equal(timezone.resolveTimeZone({ timezoneMode:'manual', timezone:'Africa/Cairo' }), 'Africa/Cairo');
});

test('Hijri calendar keeps Arabic month names but formats day and year using Latin digits', () => {
  const calendarSource = read('calendar.js');
  const window = {
    Intl, Date, Map, Math, Object, Array, String, Number,
    YufaInternationalization: {
      getTimeZone: () => 'Asia/Jakarta',
      getLanguage: () => 'ar',
      getLocale: () => 'ar'
    },
    YufaTimezone: {
      isValidTimeZone: zone => {
        try { new Intl.DateTimeFormat('en-US', { timeZone:zone }).format(0); return true; }
        catch (_) { return false; }
      },
      getZonedDateKey: (value, zone) => {
        const parts = new Intl.DateTimeFormat('en-CA', {
          timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit', numberingSystem:'latn'
        }).formatToParts(value);
        const get = type => parts.find(part => part.type === type)?.value || '00';
        return get('year') + '-' + get('month') + '-' + get('day');
      },
      getZonedNoon: (year, monthIndex, day) => new Date(Date.UTC(year, monthIndex, day, 5))
    }
  };
  vm.runInNewContext(calendarSource, {
    window, Intl, Date, Map, Math, Object, Array, String, Number
  });
  const parts = window.YufaCalendar.hijriParts(new Date(2026, 11, 13));
  assert.ok(parts && parts.day > 0 && parts.year);
  assert.match(parts.label, /[\u0600-\u06FF]/);
  assert.match(parts.label, latinDigits);
  assert.doesNotMatch(parts.label, forbiddenDigits);
});

test('user-entered labels and source identifiers are not translated or digit-normalized', () => {
  const arabic = loadI18n('ar');
  const preserved = [
    'BANK BSI', 'Seabank', 'Emas Nikah', 'Perak Nikah',
    'Asia/Jakarta', 'USD', 'merchant 12345', 'Catatan pengguna ١٢٣',
    'Belanja di toko ۱۲۳'
  ];
  for (const value of preserved) {
    assert.equal(arabic.translateUiText(value), value);
  }
});

test('AI and receipt prompts request Latin digits but explicitly preserve receipt/source values', () => {
  assert.match(workerSource, /Use Latin digits 0-9 for all numbers and dates you generate/);
  assert.match(workerSource, /استخدم الأرقام اللاتينية 0-9/);
  assert.match(workerSource, /Gunakan angka Latin 0-9/);
  assert.match(workerSource, /Preserve merchant names, source descriptions, and literal receipt values exactly as shown/);
  assert.match(workerSource, /احتفظ بأسماء التجار والأوصاف والقيم الحرفية كما تظهر في الإيصال/);
  assert.match(workerSource, /jangan menerjemahkan atau menormalkan data sumber/);
  assert.doesNotMatch(workerSource, /ar-u-nu-arab/);
});

test('Arabic remains a semantic Arabic locale with RTL direction', () => {
  assert.match(i18nSource, /LANGUAGE_LOCALES = Object\.freeze\(\{ id: 'id-ID', en: 'en-US', ar: 'ar' \}\)/);
  assert.match(i18nSource, /html\.lang = language;/);
  assert.match(i18nSource, /html\.dir = direction;/);
  assert.match(i18nSource, /language === 'ar' \? 'rtl' : 'ltr'/);
  assert.doesNotMatch(i18nSource, /ar-u-nu-arab/);
  assert.doesNotMatch(i18nSource, forbiddenDigits, 'static system copy must not contain Arabic-Indic or Persian digits');
});

test('all three message catalogs contain the same unique translation keys', () => {
  const start = i18nSource.indexOf('  const MESSAGES = Object.freeze({');
  const end = i18nSource.indexOf('\n  });', start);
  assert.ok(start >= 0 && end > start);
  const block = i18nSource.slice(start, end);
  const languages = ['id','en','ar'];
  const keySets = {};
  for (let index = 0; index < languages.length; index += 1) {
    const language = languages[index];
    const sectionStart = block.indexOf('    ' + language + ': {');
    const nextLanguage = languages[index + 1];
    const sectionEnd = nextLanguage ? block.indexOf('    ' + nextLanguage + ': {', sectionStart + 1) : block.length;
    const section = block.slice(sectionStart, sectionEnd);
    keySets[language] = [...section.matchAll(/^      ([A-Za-z][A-Za-z0-9]*):/gm)].map(match => match[1]);
    assert.ok(keySets[language].length > 0);
    assert.equal(new Set(keySets[language]).size, keySets[language].length, language + ' catalog contains duplicate keys');
  }
  assert.deepEqual(keySets.en, keySets.id);
  assert.deepEqual(keySets.ar, keySets.id);
  for (const language of ['id-ID','en-US','ar']) {
    const i18n = loadI18n(language);
    for (const key of keySets.id) {
      const value = i18n.t(key);
      assert.equal(typeof value, 'string');
      assert.ok(value.length > 0, language + ' has an empty translation ' + key);
      if (!['recorded'].includes(key)) assert.notEqual(value, key, language + ' is missing translation ' + key);
    }
  }
});

test('financial recommendation text is presentation-localized while the financial engine remains the source of values', () => {
  const app = read('index.html');
  for (const key of [
    'adviceTrackingHabit','adviceLoggedCount','advicePositiveCashflow','adviceExpenseOnly',
    'adviceSavingsNegative','adviceBudgetExceeded','adviceOverdueBills','adviceTopExpense',
    'adviceHeadlineGood','adviceAnalysisScope'
  ]) {
    assert.ok(app.includes("YufaInternationalization?.t?.('" + key + "'"), 'recommendation key wired: ' + key);
  }
  assert.match(app, /calculateHealthScore\(/);
  assert.match(app, /calculateLifetimeFinancialSummary\(/);
});

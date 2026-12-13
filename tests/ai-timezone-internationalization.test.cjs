'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const worker = fs.readFileSync(path.join(root, 'worker.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const pushMigration = fs.readFileSync(path.join(root, 'supabase/migrations/20261212083000_yufa_international_push_preferences.sql'), 'utf8');

function resolveTimeZone(state, deviceTimeZone) {
  const start = worker.indexOf('function aiAccountTimeZone(');
  const end = worker.indexOf('\nfunction aiDateStringInZone(', start);
  assert.ok(start >= 0 && end > start, 'AI timezone resolver exists');
  const context = { Intl, Date };
  vm.runInNewContext(
    worker.slice(start, end) + '\nthis.resolveTimeZone = aiAccountTimeZone;',
    context
  );
  return context.resolveTimeZone(state, deviceTimeZone);
}

test('AI automatic timezone follows the current device instead of a prior device profile value', () => {
  const state = { settings:{ internationalization:{ timezoneMode:'auto', timezone:'Asia/Jakarta' } } };
  assert.equal(resolveTimeZone(state, 'Africa/Casablanca'), 'Africa/Casablanca');
  assert.equal(resolveTimeZone(state, 'Africa/Cairo'), 'Africa/Cairo');
});

test('AI manual timezone takes priority over the current device timezone', () => {
  const state = { settings:{ internationalization:{ timezoneMode:'manual', timezone:'Africa/Cairo' } } };
  assert.equal(resolveTimeZone(state, 'Asia/Tokyo'), 'Africa/Cairo');
});

test('AI timezone resolver validates identifiers and uses legacy fallback only when necessary', () => {
  const invalidDevice = { settings:{ internationalization:{ timezoneMode:'auto', timezone:'Asia/Jakarta' } } };
  assert.equal(resolveTimeZone(invalidDevice, 'not/a-zone'), 'UTC');
  const invalidManual = { settings:{ internationalization:{ timezoneMode:'manual', timezone:'invalid/zone' } } };
  assert.equal(resolveTimeZone(invalidManual, 'Asia/Tokyo'), 'UTC');
});

test('financial reminder SQL uses the saved IANA timezone and preserves the legacy Jakarta fallback', () => {
  assert.ok(pushMigration.includes("), 'Asia/Jakarta') as local_time_zone"));
  assert.ok(pushMigration.includes("), 'Asia/Jakarta') as local_time_zone"));
});

test('frontend sends validated device timezone and AI-created agenda stores active timezone', () => {
  assert.match(html, /deviceTimeZone = window\.YufaTimezone\?\.getDeviceTimeZone/);
  assert.match(html, /JSON\.stringify\(\{ \.\.\.payload, deviceTimeZone \}\)/);
  assert.match(html, /const agendaTimeZone = \[preferredZone,deviceZone\]\.find/);
  assert.match(html, /timeZone:agendaTimeZone/);
});

test('Worker passes the device timezone to AI context and derives action local datetime from context timezone', () => {
  assert.match(worker, /const clientTimeZone = typeof body\.deviceTimeZone === "string"/);
  assert.match(worker, /buildAiFinancialContext\(authenticated\.state,contextIntent,clientTimeZone\)/);
  assert.match(worker, /input\.context\?\.timeZone \|\| "UTC"/);
  assert.match(worker, /using the verified asOf date and IANA timeZone/);
  assert.match(worker, /function utcDateString\(date = new Date\(\)\)/);
  assert.doesNotMatch(worker, /function jakartaDateString\(/);
  assert.ok(worker.includes('const parsed = new Date(date + "T12:00:00Z");'));
});


test('Smart Finance Assistant derives chat and receipt language from authenticated account preferences', () => {
  assert.match(worker, /function aiApplicationLanguage\(state\)/);
  assert.match(worker, /state\?\.settings\?\.internationalization\?\.language/);
  assert.match(worker, /const applicationLanguage = aiApplicationLanguage\(authenticated\.state\)/);
  assert.match(worker, /const languageInstruction = context\.language === "en"/);
  assert.match(worker, /context\.language === "ar"/);
  assert.match(worker, /const receiptLanguageInstruction = context\.language === "en"/);
  assert.match(worker, /aiLocalizedMessage\(context\.language,"receiptScanFailed"\)/);
  assert.match(worker, /fallback,language = "id"/);
  assert.match(worker, /aiLocalizedMessage\(language,"aiProviderFailed"\)/);
});

function loadLocalAiAnswer() {
  const messagesStart = worker.indexOf('const YUFA_AI_LOCALIZED_MESSAGES = Object.freeze({');
  const messagesEnd = worker.indexOf('\\n});\\n\\nfunction aiApplicationLanguage', messagesStart);
  const moneyStart = worker.indexOf('function aiFormatMoney(value, currency, locale) {');
  const dateStart = worker.indexOf('function aiDisplayDate(value, locale) {', moneyStart);
  const localStart = worker.indexOf('function localAiAssistantAnswer(question, context) {', dateStart);
  const localEnd = worker.indexOf('\\nfunction parseLocalTransaction', localStart);
  const localizedStart = worker.indexOf('function aiLocalizedMessage(language, key, values) {');
  const localizedEnd = worker.indexOf('\\n\\nasync function handleYufaAiRequest', localizedStart);
  assert.ok(messagesStart >= 0 && messagesEnd > messagesStart, 'AI translation catalog exists');
  assert.ok(moneyStart >= 0 && dateStart > moneyStart && localEnd > localStart, 'localized local-answer helpers exist');
  assert.ok(localizedStart >= 0 && localizedEnd > localizedStart, 'AI translation helper exists');
  const source = [
    worker.slice(messagesStart, messagesEnd + 4),
    worker.slice(moneyStart, dateStart),
    worker.slice(localizedStart, localizedEnd),
    worker.slice(dateStart, localEnd),
    'this.localAiAssistantAnswer = localAiAssistantAnswer;'
  ].join('\\n');
  const context = { Intl, Date, Number, String, Object, Array, Math };
  vm.runInNewContext(source, context);
  return context.localAiAssistantAnswer;
}

test('local Smart Finance Assistant summaries follow Indonesian, English and Arabic language preferences', () => {
  const answer = loadLocalAiAnswer();
  const base = {
    asOf:'2026-12-13',
    timeZone:'Asia/Jakarta',
    currentMonth:{month:'2026-12',income:1250000,expense:250000,netCashflow:1000000,currency:'IDR'},
    netWorth:5000000,
    netWorthCurrency:'IDR',
    mixedCurrency:false,
    netWorthComplete:true,
    currencyBreakdown:[],
    wallets:[],
    investments:[],
    budgets:[],
    expenseByCategory:{}
  };
  const cases = [
    ['id','id-ID','ringkasan kondisi keuangan','Total aset'],
    ['en','en-US','financial overview','Total assets'],
    ['ar','ar','ملخص الوضع المالي','إجمالي الأصول']
  ];
  for (const [language,locale,question,expected] of cases) {
    const result = answer(question,{...base,language,locale});
    assert.ok(result.includes(expected), language + ' output should be localized');
    assert.equal(/[\\u0660-\\u0669\\u06F0-\\u06F9]/.test(result), false, language + ' system output must use Latin digits');
    assert.match(result, /1/);
  }
});

test('local Arabic assistant output preserves original user-entered numerals in transaction notes', () => {
  const answer = loadLocalAiAnswer();
  const note = 'ملاحظة المستخدم ١٢٣';
  const result = answer('سجل المعاملات',{
    language:'ar',
    locale:'ar',
    asOf:'2026-12-13',
    timeZone:'Asia/Jakarta',
    reportingCurrency:'IDR',
    wallets:[],
    recentTransactions:[{
      date:'2026-12-13',
      type:'expense',
      amount:25000,
      currency:'IDR',
      note
    }]
  });
  assert.ok(result.includes(note), 'user-entered note must remain byte-for-byte unchanged');
});

test('display-only locale helpers request Latin digits and keep semantic application language values', () => {
  assert.match(worker, /numberingSystem:\\s*["']latn["']/);
  assert.match(worker, /Use Latin digits 0-9/);
  assert.match(worker, /استخدم الأرقام اللاتينية 0-9/);
  assert.match(worker, /use Latin digits 0-9/);
  assert.doesNotMatch(worker, /ar-u-nu-arab/);
  const app = fs.readFileSync(path.join(root,'cloud/auth-panel.js'),'utf8');
  assert.doesNotMatch(app, /toLocaleString\\(['"]id-ID['"]/);
});

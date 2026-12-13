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

test('Smart Finance Assistant explicitly follows the selected language and Arabic-Indic number convention',()=>{
  assert.match(worker,/الأرقام العربية الهندية \(٠١٢٣٤٥٦٧٨٩\)/);
  assert.match(worker,/Use 0-9 digits for numbers and dates/);
  assert.match(worker,/Gunakan angka 0-9 untuk semua angka dan tanggal/);
});

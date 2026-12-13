'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('internationalization modules are loaded by the canonical entry point, app shell and Pages bundle', () => {
  const html = read('index.html');
  const sw = read('service-worker.js');
  const build = read('scripts/build-pages.sh');
  for (const file of ['currency-core.js','timezone-core.js','internationalization.js']) {
    assert.ok(html.includes('<script src="./' + file + '"></script>'), file + ' is loaded by index.html');
    assert.ok(sw.includes("'./" + file + "'"), file + ' is in the offline shell');
    assert.ok(build.includes(file), file + ' is packaged by the Pages build');
  }
  assert.ok(sw.includes("yufa-finance-shell-v69"));
  assert.ok(html.includes("YUFA_INTL_BRIDGE"));
  assert.ok(html.includes("const APP_VERSION = '1.4.25';"));
  assert.match(html,/const SUPPORTED_PAGES = Object\.freeze\([\s\S]*?'currency-rates'/);
});

test('the approved application languages and Arabic right-to-left mode are defined centrally', () => {
  const intl = read('internationalization.js');
  assert.ok(intl.includes("LANGUAGE_LOCALES = Object.freeze({ id: 'id-ID', en: 'en-US', ar: 'ar' })"));
  assert.ok(intl.includes("html.dir = direction;"));
  assert.ok(intl.includes("language === 'ar' ? 'rtl' : 'ltr'"));
  assert.ok(intl.includes("html.lang = language;"));
  assert.ok(intl.includes("verifyCloudPreferences"));
  assert.ok(intl.includes("reason: 'international-preferences-updated'"));
});

test('FX endpoint uses a fixed upstream, validates base currency and exposes provider timestamps', () => {
  const worker = read('worker.js');
  assert.ok(worker.includes('if (url.pathname === "/market-data/fx")'));
  assert.ok(worker.includes('USD_FX_ORIGIN + "/v6/latest/USD"'));
  assert.ok(worker.includes('url.searchParams.get("base")'));
  assert.ok(worker.includes('const normalized = value / baseRate'));
  assert.ok(worker.includes('providerUpdatedAt'));
  assert.ok(!worker.includes('fetch(url.searchParams.get'));
});

test('PWA does not serve stale cached market data responses', () => {
  const sw = read('service-worker.js');
  assert.ok(sw.includes("url.pathname.startsWith('/market-data/')"));
  assert.ok(sw.includes("fetch(new Request(request, { cache: 'no-store' }))"));
});

test('calendar preserves agenda time zones and resolves dates using the active IANA zone', () => {
  const calendar = read('calendar.js');
  const edge = read('supabase/functions/agenda-push-dispatch/index.ts');
  assert.ok(calendar.includes('const timeZone=previous && previous.timeZone'));
  assert.ok(calendar.includes('activeZone'));
  assert.ok(calendar.includes('getActiveTimeZone'));
  assert.ok(calendar.includes('YUFA_INTL_BRIDGE'));
  assert.ok(edge.includes('String(agenda.timeZone || "Asia/Jakarta")'));
});

test('international preferences use existing account state and cloud revision sync rather than a second profile store', () => {
  const intl = read('internationalization.js');
  const html = read('index.html');
  assert.ok(intl.includes('api.updateState({'));
  assert.ok(intl.includes('root.YufaCloudAccount.syncNow()'));
  assert.ok(intl.includes('adapter.fetchMyData(session)'));
  assert.ok(html.includes('subscribe: (listener, options = {}) => subscribe(listener, options)'));
  assert.ok(!intl.includes("localStorage.setItem('user-profile'"));
});

test('international preferences retain working controls without duplicating the dedicated FX converter', () => {
  const intl = read('internationalization.js');
  for (const id of [
    'yufa-intl-language','yufa-intl-country','yufa-intl-timezone-mode',
    'yufa-intl-timezone-search','yufa-intl-timezone','yufa-intl-settings-save'
  ]) assert.ok(intl.includes('id="' + id + '"'), id);
  assert.ok(intl.includes("languageSelect.addEventListener('change'"));
  assert.ok(intl.includes("saveButton.addEventListener('click'"));
  assert.ok(intl.includes('timezoneNotFound'));
  assert.ok(intl.includes('manualTimeZoneRequired'));
  assert.ok(intl.includes('matchCountryRecommendation'));
  assert.ok(!intl.includes('id="yufa-intl-fx-convert"'));
  assert.ok(!intl.includes('mountExchangePanel('));
});


test('manual timezone searches do not inject stale selections or silently fall back to the device zone', () => {
  const intl = read('internationalization.js');
  assert.ok(intl.includes('if (!zones.length)'));
  assert.ok(intl.includes("makeOption('', translate('timezoneNotFound'))"));
  assert.ok(intl.includes("zones.some(function (item) { return item.id === selected; }) ? selected : ''"));
  assert.ok(intl.includes("modeSelect.value === 'manual' && !root.YufaTimezone.isValidTimeZone(zoneSelect.value)"));
  assert.ok(intl.includes("timezone: modeSelect.value === 'manual' ? zoneSelect.value : root.YufaTimezone.getDeviceTimeZone()"));
  assert.doesNotMatch(intl, /zones\.unshift\(/);
});

test('country recommendations are opt-in and cannot bypass the existing base currency lock', () => {
  const intl = read('internationalization.js');
  assert.ok(intl.includes("timeZone: 'Africa/Cairo', currency: 'EGP'"));
  assert.ok(intl.includes("timeZone: 'Africa/Casablanca', currency: 'MAD'"));
  assert.ok(intl.includes("timeZone: 'Asia/Beirut', currency: 'LBP'"));
  assert.ok(intl.includes("countryRecommendationUse?.addEventListener('click'"));
  assert.ok(intl.includes("if (!baseCurrencySelect.disabled) baseCurrencySelect.value = activeCountryRecommendation.currency"));
  assert.ok(intl.includes('baseCurrencyLocked'));
  assert.ok(intl.includes('baseCurrencySelect.disabled = current.baseCurrencyLocked'));
});

test('account base currency remains guarded and the migration plan explicitly prohibits historical rewriting', () => {
  const intl = read('internationalization.js');
  const migration = read('docs/STAGE2_DATA_ARCHITECTURE_VERIFICATION_2026-11-29.md');
  assert.ok(intl.includes('baseCurrencyLocked: hasFinancialData'));
  assert.ok(intl.includes('if (current.baseCurrencyLocked && next.baseCurrency !== current.baseCurrency)'));
  assert.ok(migration.includes('Do not rewrite any transaction amount'));
  assert.ok(migration.includes('No database migration or production account update was run.'));
});

test('application locale formatters explicitly use Latin numbering for dates, times and dynamic currency output', () => {
  const intl = read('internationalization.js');
  const currency = read('currency-core.js');
  const timezone = read('timezone-core.js');
  const calendar = read('calendar.js');
  const html = read('index.html');
  for (const file of [intl,currency,timezone,calendar,html]) {
    assert.match(file,/numberingSystem\s*:\s*['"]latn['"]/);
  }
  assert.match(html,/function formatSystemNumber/);
  assert.match(html,/function formatSystemDateTime/);
  assert.match(html,/function formatDateID\(dateInput/);
  assert.doesNotMatch(html,/\.toLocale(?:String|DateString|TimeString)\(/);
});

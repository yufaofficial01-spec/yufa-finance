'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('internationalization modules are part of the canonical app entry point and offline shell', () => {
  const html = read('index.html');
  const sw = read('service-worker.js');
  const build = read('scripts/build-pages.sh');
  for (const file of ['currency-core.js','timezone-core.js','internationalization.js']) {
    assert.ok(html.includes('<script src="./' + file + '"></script>'), file + ' is loaded by index.html');
    assert.ok(sw.includes("'./" + file + "'"), file + ' is in the offline shell');
    assert.ok(build.includes(file), file + ' is packaged by the Pages build');
  }
  assert.match(sw, /yufa-finance-shell-v66/);
  assert.match(html, /YUFA_INTL_BRIDGE/);
  assert.match(html, /const APP_VERSION = '1\\.4\\.22'/);
});

test('language options are limited to the three approved application languages with Arabic RTL', () => {
  const intl = read('internationalization.js');
  assert.match(intl, /LANGUAGE_LOCALES = Object\\.freeze\\(\\{ id: 'id-ID', en: 'en-US', ar: 'ar' \\}\\)/);
  assert.match(intl, /html\\.dir = direction/);
  assert.match(intl, /language === 'ar' \\? 'rtl' : 'ltr'/);
  assert.match(intl, /html\\.lang = language/);
  assert.match(intl, /verifyCloudPreferences/);
  assert.match(intl, /reason: 'international-preferences-updated'/);
});

test('FX endpoint uses a fixed upstream, normalizes cross rates, and never accepts a URL from callers', () => {
  const worker = read('worker.js');
  assert.match(worker, /url\\.pathname === "\\/market-data\\/fx"/);
  assert.match(worker, /USD_FX_ORIGIN \\+ "\\/v6\\/latest\\/USD"/);
  assert.match(worker, /const base = String\\(url\\.searchParams\\.get\\("base"\\)/);
  assert.match(worker, /const normalized = value \\/ baseRate/);
  assert.match(worker, /providerUpdatedAt/);
  assert.doesNotMatch(worker, /fetch\\(url\\.searchParams\\.get/);
});

test('PWA revalidates market data instead of serving stale cached endpoint responses', () => {
  const sw = read('service-worker.js');
  assert.match(sw, /url\\.pathname\\.startsWith\\('\\/market-data\\/'\\)/);
  assert.match(sw, /fetch\\(new Request\\(request, \\{ cache: 'no-store' \\}\\)\\)/);
});

test('agenda time zone is saved with new entries and preserved when an existing agenda is edited', () => {
  const calendar = read('calendar.js');
  const edge = read('supabase/functions/agenda-push-dispatch/index.ts');
  assert.match(calendar, /const timeZone=previous && previous\\.timeZone[\\s\\S]*?activeZone/);
  assert.match(edge, /String\\(agenda\\.timeZone \\|\\| "Asia\\/Jakarta"\\)/);
  assert.match(calendar, /getActiveTimeZone/);
  assert.match(calendar, /YUFA_INTL_BRIDGE/);
});

test('preference UI saves through the existing account state and cloud revision flow, not a second profile store', () => {
  const intl = read('internationalization.js');
  const html = read('index.html');
  assert.match(intl, /api\\.updateState\\(patch/);
  assert.match(intl, /root\\.YufaCloudAccount\\.syncNow\\(\\)/);
  assert.match(intl, /adapter\\.fetchMyData\\(session\\)/);
  assert.match(html, /subscribe: \\(listener, options = \\{\\}\\) => subscribe\\(listener, options\\)/);
  assert.doesNotMatch(intl, /localStorage\\.setItem\\(['"](?:profile|user-profile)/);
});

test('internationalization settings and FX converter controls are actual interactive controls', () => {
  const intl = read('internationalization.js');
  assert.match(intl, /id="yufa-intl-language"/);
  assert.match(intl, /id="yufa-intl-timezone-mode"/);
  assert.match(intl, /id="yufa-intl-timezone-search"/);
  assert.match(intl, /id="yufa-intl-timezone"/);
  assert.match(intl, /id="yufa-intl-settings-save"/);
  assert.match(intl, /id="yufa-intl-fx-convert"/);
  assert.match(intl, /convertButton\\.addEventListener\\('click'/);
});

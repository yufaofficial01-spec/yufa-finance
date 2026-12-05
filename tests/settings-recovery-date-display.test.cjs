'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('Settings keeps its five native accordions and contains no removed preference/test controls', () => {
  const html = read('index.html');
  const start = html.indexOf('function renderSettingsPage()');
  assert.ok(start >= 0, 'Settings renderer exists');
  const next = html.indexOf('\n    function ', start + 10);
  const settings = html.slice(start, next > start ? next : undefined);
  assert.equal((settings.match(/<details\b/g) || []).length, 5, 'all five Settings accordions remain');
  assert.doesNotMatch(html, /Preferensi Aplikasi|Kirim notifikasi uji/);
  assert.doesNotMatch(html, /getElementById\(['"](?:stage13-date-format|stage13-week-start|stage13-notifications|stage13-sound|stage13-haptic|yufa-os-notification-test)['"]\)/);
  assert.match(settings, /Akun & keamanan/);
  assert.match(settings, /Notifikasi perangkat/);
  assert.match(settings, /Backup, Export & Restore/);
  assert.match(settings, /Informasi aplikasi/);
});

test('Smart Paste date is formatted only at render time; ISO remains the stored draft value', () => {
  const html = read('index.html');
  const start = html.indexOf('function renderSmartPastePanel()');
  const end = html.indexOf('function openSmartPasteEditor', start);
  assert.ok(start >= 0 && end > start, 'Smart Paste renderer found');
  const renderer = html.slice(start, end);
  assert.match(renderer, /formatDateID\(d\.date\)/);
  assert.doesNotMatch(renderer, /escapeHTML\(d\.date\s*\|\|/);
  assert.match(html, /parseLocalDate\(String\(draft\.date\|\|''\)\)/);
  assert.match(html, /date:\s*dateInfo\.date/);
});

test('modal layer is explicitly inert while closed and actively visible only with a panel', () => {
  const html = read('index.html');
  const markup = html.match(/<div\s+id="modal-layer"[\s\S]*?>/)?.[0] || '';
  assert.match(markup, /\bhidden\b/);
  assert.match(markup, /display:\s*none/);
  assert.match(markup, /pointer-events:\s*none/);
  assert.match(html, /layer\.style\.display = 'flex'/);
  assert.match(html, /layer\.style\.pointerEvents = 'auto'/);
  assert.match(html, /layer\.style\.display = 'none'/);
  assert.match(html, /attributeFilter: \['class', 'style', 'hidden', 'aria-hidden'\]/);
});

test('Admin Center failure cannot remain in an endless loading state', () => {
  const auth = read('cloud/auth-panel.js');
  assert.match(auth, /ADMIN_OVERVIEW_TIMEOUT_MS = 12000/);
  assert.match(auth, /Promise\.race\(/);
  assert.match(auth, /ADMIN_OVERVIEW_TIMEOUT/);
  assert.match(auth, /const latestSession = await cloud\.currentSession\(\)/);
});

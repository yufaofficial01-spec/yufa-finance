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
  assert.equal((settings.match(/<details\b/g) || []).length, 5, 'one consolidated Profile & Account Security accordion plus four other Settings accordions remain');
  const combinedStart = settings.indexOf('id="yufa-profile-security-account"');
  const adminStart = settings.indexOf('<section id="yufa-admin-section"', combinedStart);
  assert.ok(combinedStart >= 0 && adminStart > combinedStart, 'combined account section precedes the separate Admin Center section');
  const combined = settings.slice(combinedStart, adminStart);
  assert.equal((combined.match(/<details\b/g) || []).length, 1, 'all three account groups share one native details accordion');
  assert.equal((combined.match(/class="yufa-chevron"/g) || []).length, 1, 'combined accordion has one standard chevron');
  assert.match(combined, /<details id="yufa-settings-account-details">[\s\S]*?Profil dan Keamanan Akun/);
  const combinedBodyStart = combined.indexOf('</summary>');
  const combinedBodyEnd = combined.indexOf('</details>', combinedBodyStart);
  assert.ok(combinedBodyStart >= 0 && combinedBodyEnd > combinedBodyStart, 'combined accordion has a body');
  const combinedBody = combined.slice(combinedBodyStart, combinedBodyEnd);
  for (const id of [
    'yufa-profile-section', 'yufa-profile-security', 'yufa-cloud-account-section',
    'yufa-profile-edit', 'yufa-profile-status', 'yufa-profile-edit-form',
    'yufa-profile-password-open', 'yufa-profile-password-form',
    'yufa-settings-account-status', 'yufa-settings-signout', 'yufa-settings-cloud-tools'
  ]) assert.ok(combinedBody.includes('id="' + id + '"'), 'preserved Settings control: ' + id);
  assert.match(combinedBody, /Akun dan Keamanan/);
  assert.match(combined, /class="flex items-center justify-between gap-3"[\s\S]*?class="yufa-chevron"/);
  assert.doesNotMatch(combined, /Akun\s*&\s*keamanan/);
  assert.match(html, /\.yufa-settings-section details > summary \{ list-style:none; cursor:pointer; \}/);
  assert.match(html, /details\[open\] > summary \.yufa-chevron \{ transform:rotate\(180deg\); \}/);
  assert.match(html, /\.yufa-chevron \{ transition:transform \.18s ease; \}/);
  assert.doesNotMatch(html, /Preferensi Aplikasi|Kirim notifikasi uji/);
  assert.doesNotMatch(html, /getElementById\(['"](?:stage13-date-format|stage13-week-start|stage13-notifications|stage13-sound|stage13-haptic|yufa-os-notification-test)['"]\)/);
  assert.match(settings, /Profil dan Keamanan Akun/);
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
  const recapStart = html.indexOf('const recap = chosen.map');
  const recapEnd = html.indexOf('if (!window.confirm', recapStart);
  const recap = html.slice(recapStart, recapEnd);
  assert.match(recap, /formatDateID\(d\.date\)/);
  assert.doesNotMatch(recap, /\$\{d\.date\}/);
  const reportStart = html.indexOf('function _stage13ReportHtml(report)');
  const reportEnd = html.indexOf('\n    function ', reportStart + 10);
  const report = html.slice(reportStart, reportEnd);
  assert.match(report, /formatDateID\(tx\.date\)/);
  assert.match(report, /formatDateID\(report\.start\)/);
  assert.match(report, /formatDateID\(report\.end\)/);
  assert.match(report, /reportCreatedLabel/);
  assert.doesNotMatch(report, /escapeHTML\(tx\.date\|\|/);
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
  assert.match(auth, /const latestSession = await withAdminTimeout\(\(\) => cloud\.currentSession\(\)/);
  assert.match(auth, /ADMIN_SESSION_TIMEOUT/);
});

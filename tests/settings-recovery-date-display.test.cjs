'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('Settings keeps five native accordions and separates Profile from Account Security', () => {
  const html = read('index.html');
  const start = html.indexOf('function renderSettingsPage()');
  assert.ok(start >= 0, 'Settings renderer exists');
  const next = html.indexOf('\n    function ', start + 10);
  const settings = html.slice(start, next > start ? next : undefined);
  assert.equal((settings.match(/<details\b/g) || []).length, 5, 'five Settings accordions remain');
  const profileStart = settings.indexOf('id="yufa-profile-security-account"');
  const securityStart = settings.indexOf('id="yufa-account-security-panel"');
  const adminStart = settings.indexOf('<section id="yufa-admin-section"');
  assert.ok(profileStart >= 0 && securityStart > profileStart && adminStart > securityStart, 'Profile and Security are separate panels before Admin Center');
  const profilePanel = settings.slice(profileStart, securityStart);
  const securityPanel = settings.slice(securityStart, adminStart);
  assert.ok(profilePanel.includes('id="yufa-profile-section"'), 'Profile panel contains profile editor');
  assert.ok(profilePanel.includes('id="yufa-profile-edit"'), 'Profile edit action is retained');
  assert.doesNotMatch(profilePanel, /id="yufa-profile-security"|id="yufa-settings-signout"/);
  assert.match(securityPanel, /<details id="yufa-settings-account-details">[\s\S]*?Keamanan Akun/);
  for (const id of [
    'yufa-profile-security', 'yufa-cloud-account-section',
    'yufa-profile-password-open', 'yufa-profile-password-form',
    'yufa-settings-account-status', 'yufa-settings-signout', 'yufa-settings-cloud-tools'
  ]) assert.ok(securityPanel.includes('id="' + id + '"'), 'preserved Security control: ' + id);
  assert.equal((securityPanel.match(/class="yufa-chevron"/g) || []).length, 1, 'Security accordion retains one standard chevron');
  assert.match(securityPanel, /Akun dan Keamanan/);
  assert.doesNotMatch(settings, /Profil dan Keamanan Akun/);
  assert.doesNotMatch(html, /Preferensi Aplikasi|Kirim notifikasi uji/);
  assert.doesNotMatch(html, /getElementById\(['"](?:stage13-date-format|stage13-week-start|stage13-notifications|stage13-sound|stage13-haptic|yufa-os-notification-test)['"]\)/);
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

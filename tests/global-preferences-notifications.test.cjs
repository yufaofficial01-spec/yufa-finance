'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const calendar = fs.readFileSync(path.join(root, 'calendar.js'), 'utf8');
const authPanel = fs.readFileSync(path.join(root, 'cloud/auth-panel.js'), 'utf8');

test('date format and week start are fixed globally for every account', () => {
  assert.match(html, /normSettings\.dateFormat = 'DD MMM YYYY'/);
  assert.match(html, /normSettings\.firstDayOfWeek = 1/);
  assert.match(html, /const configuredFormat='DD MMM YYYY'/);
  assert.match(calendar, /const WEEKDAYS = \['Sen','Sel','Rab','Kam','Jum','Sab','Min'\]/);
  assert.match(calendar, /const startOffset=\(first\.getDay\(\)\+6\)%7/);
  assert.match(calendar, /function formatShort\(d\).*MONTHS_SHORT/);
  assert.doesNotMatch(html, /formatDateID\(todayStr, 'full'\)/);
});

test('device permission automatically controls notification, sound, and vibration', () => {
  assert.match(html, /window\.Notification\.permission === 'granted'/);
  assert.match(html, /normSettings\.notificationsEnabled = deviceNotificationsAllowed/);
  assert.match(html, /normSettings\.soundEnabled = deviceNotificationsAllowed/);
  assert.match(html, /normSettings\.hapticEnabled = deviceNotificationsAllowed/);
  assert.match(html, /syncDeviceNotificationPreferences/);
  assert.match(html, /new Event\('yufa:notification-permission-granted'\)/);
  assert.match(html, /window\.YUFA_SYNC_DEVICE_NOTIFICATION_PREFERENCES = syncDeviceNotificationPreferences/);
  assert.match(authPanel, /view\.YUFA_SYNC_DEVICE_NOTIFICATION_PREFERENCES\(permission\)/);
});

test('obsolete preference form and test notification control are removed', () => {
  assert.doesNotMatch(html, /Preferensi aplikasi/);
  assert.doesNotMatch(html, /stage13-date-format|stage13-week-start|stage13-notifications|stage13-sound|stage13-haptic/);
  assert.doesNotMatch(html, /yufa-os-notification-test|Kirim notifikasi uji/);
  assert.doesNotMatch(html, /yufa-sound-preview/);
  assert.match(html, /Izinkan notifikasi/);
});

test('agenda Push registration starts automatically once device permission is granted', () => {
  assert.match(authPanel, /const autoActivatePush = \(\) =>/);
  assert.match(authPanel, /view\.Notification\.permission === 'granted'/);
  assert.match(authPanel, /autoActivatePush\(\);/);
  assert.match(authPanel, /yufa:notification-permission-granted/);
});

test('calendar, agenda, and Smart Paste use the shared compact format without changing ISO drafts', () => {
  assert.match(calendar, /function formatShort\(d\)/);
  assert.match(calendar, /esc\(formatShort\(d\)\)/);
  assert.match(calendar, /agendaDateLabel=formatShort\(fromKey\(date\)\)/);
  assert.match(calendar, /formatShort\(fromKey\(removed\.date\)\)/);
  const smartPaste = html.match(/function renderSmartPastePanel\(\)[\s\S]*?function openSmartPasteEditor/)?.[0] || '';
  assert.match(smartPaste, /formatDateID\(d\.date\)/);
  assert.doesNotMatch(smartPaste, /escapeHTML\(d\.date\s*\|\|/);
  assert.match(html, /formatDateID\(tx\.date\)/);
  assert.match(html, /draft\.date\s*\|\|\s*''/);
});

test('device notification preference follows runtime permission changes', () => {
  assert.match(html, /YUFA_DEVICE_NOTIFICATION_PERMISSION_WATCHER/);
  assert.match(html, /addEventListener\('focus', resyncDevicePermission/);
  assert.match(html, /visibilitychange/);
  assert.match(html, /permissions\.query\(\{ name: 'notifications' \}\)/);
  assert.match(html, /addEventListener\('change', onPermissionChange\)/);
});

test('Smart Paste confirmation and report export display localized dates', () => {
  assert.match(html, /formatDateID\(d\.date\) — \\$\{d\.note\}/);
  assert.match(html, /formatDateID\(tx\.date\)/);
  assert.match(html, /reportStartLabel=report\.start\?formatDateID\(report\.start\)/);
  assert.match(html, /reportEndLabel=report\.end\?formatDateID\(report\.end\)/);
});

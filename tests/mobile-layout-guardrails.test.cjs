'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('global mobile layout guardrails constrain controls and flex/grid children', () => {
  const html = read('index.html');
  assert.match(html, /#app-main :where\(\.grid, \.flex\) > \*[,\s\S]*?min-width: 0/);
  assert.match(html, /width: 100%;[\s\S]*?max-width: 100%;[\s\S]*?min-width: 0;[\s\S]*?-webkit-appearance: none;[\s\S]*?appearance: none;/);
  assert.match(html, /input\[type="date"\], input\[type="time"\], input\[type="datetime-local"\]/);
  assert.match(html, /overflow-wrap: anywhere/);
});

test('all Menu back controls share one arrow icon, border, size and spacing', () => {
  const html = read('index.html');
  assert.match(html, /\[data-yufa-menu-back\] svg\s*\{\s*display: none !important;/);
  assert.match(html, /\[data-yufa-menu-back\]::before\s*\{\s*content: "←";/);
  assert.match(html, /\[data-yufa-menu-back\][\s\S]*?min-height: 44px;/);\n  assert.match(html, /border: 1px solid var\(--yufa-border\);/);\n  assert.match(html, /margin: 0 0 \.75rem;/);
});

test('known date/time overflow forms remain covered by the global guardrails', () => {
  const html = read('index.html');
  const calendar = read('calendar.js');
  assert.match(html, /id="sp-date" type="date"/);
  assert.match(html, /id="debt-date" type="date"/);
  assert.match(html, /id="debt-form"/);
  assert.match(calendar, /name="date" type="date"/);
  assert.match(calendar, /name="time" type="time"/);
});

test('Admin Center uses a separated responsive header, action group and metrics grid', () => {
  const panel = read('cloud/auth-panel.js');
  assert.match(panel, /className: 'yufa-admin-layout'/);
  assert.match(panel, /className: 'yufa-admin-header'/);
  assert.match(panel, /className: 'yufa-admin-heading'/);
  assert.match(panel, /className: 'yufa-admin-actions'/);
  assert.match(panel, /className: 'grid grid-cols-2 sm:grid-cols-3 gap-2 yufa-admin-stats'/);
  assert.match(panel, /className: 'yufa-dashboard-action yufa-admin-refresh'/);
});

test('PWA shell cache is incremented so installed iOS clients receive layout fixes', () => {
  const sw = read('service-worker.js');
  assert.match(sw, /yufa-finance-shell-v55/);
});

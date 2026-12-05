'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('global mobile layout guardrails cover the complete app shell and flex/grid children', () => {
  const html = read('index.html');
  assert.match(html, /#app-root,\s*#app-root \*,\s*#app-root \*::before,\s*#app-root \*::after/);
  assert.match(html, /#app-root :where\(\.grid, \.inline-grid, \.flex, \.inline-flex\) > \*\s*\{\s*min-width: 0;/);
  assert.match(html, /#app-root :where\([\s\S]*?select,\s*textarea\s*\)\s*\{[\s\S]*?width: 100%;[\s\S]*?max-width: 100%;[\s\S]*?min-width: 0;[\s\S]*?-webkit-appearance: none;[\s\S]*?appearance: none;/);
  assert.match(html, /input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\):not\(\[type="hidden"\]\):not\(\[type="file"\]\)/);
  const compactRule = html.match(/#app-root :where\(input\[type="checkbox"\], input\[type="radio"\]\)\s*\{([^}]*)\}/);
  assert.ok(compactRule, 'checkbox/radio native-control override must exist');
  assert.doesNotMatch(compactRule[1], /(?:^|\\n)\\s*width:\\s*100%/);
  assert.match(compactRule[1], /appearance:\s*auto/);
  const fileRule = html.match(/#app-root :where\(input\[type="file"\], input\[type="range"\]\)\s*\{([^}]*)\}/);
  assert.ok(fileRule, 'file/range width guard must exist');
  assert.doesNotMatch(fileRule[1], /display\s*:/, 'hidden file inputs must retain their display utility');
  assert.match(html, /input\[type="date"\], input\[type="time"\], input\[type="datetime-local"\], input\[type="month"\]/);
  assert.match(html, /#app-root input::-webkit-date-and-time-value[\s\S]*?max-width: 100%;/);
  const iosDateRule = html.match(/@supports \(-webkit-touch-callout: none\)\s*\{[\s\S]*?\n    \}/)?.[0] || '';
  assert.match(iosDateRule, /font-family: inherit !important/);
  assert.match(iosDateRule, /font-size: inherit !important/);
  assert.match(iosDateRule, /font-weight: 400 !important/);
  assert.match(iosDateRule, /display: inline-flex;[\s\S]*?align-items: center;/);
  assert.doesNotMatch(iosDateRule, /font-size: 16px/);
  const dateAlignmentRule = html.match(/#app-root input\\[type="date"\\]\\s*\\{([^}]*)\\}/)?.[1] || '';
  assert.match(dateAlignmentRule, /display:\\s*flex/);
  assert.match(dateAlignmentRule, /align-items:\\s*center/);
  assert.match(dateAlignmentRule, /height:\\s*44px/);
  assert.match(dateAlignmentRule, /padding-top:\\s*0 !important/);
  assert.match(html, /#app-root input\\[type="date"\\]::-webkit-date-and-time-value[\\s\\S]*?line-height: 1;/);
});

test('all Menu back controls share one arrow icon, border, size and Tagihan spacing', () => {
  const html = read('index.html');
  assert.match(html, /#app-root \[data-yufa-menu-back\] svg\s*\{\s*display: none !important;/);
  assert.match(html, /#app-root \[data-yufa-menu-back\]::before\s*\{\s*content: "←";/);
  assert.match(html, /#app-root \[data-yufa-menu-back\][\s\S]*?min-height: 44px;/);
  assert.match(html, /border: 1px solid var\(--yufa-border\);/);
  assert.match(html, /margin: 0 0 1rem;/);
  assert.match(html, /data-yufa-menu-back="true" class="rounded-xl border px-3 py-2 text-xs">Kembali ke Menu<\/button>/);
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

test('Admin Center uses separated responsive header, action group and metrics spacing', () => {
  const panel = read('cloud/auth-panel.js');
  assert.match(panel, /className: 'yufa-admin-layout'/);
  assert.match(panel, /className: 'yufa-admin-header'/);
  assert.match(panel, /className: 'yufa-admin-heading'/);
  assert.match(panel, /className: 'yufa-admin-actions'/);
  assert.match(panel, /className: 'grid grid-cols-2 sm:grid-cols-3 gap-2 yufa-admin-stats'/);
  assert.match(panel, /className: 'yufa-dashboard-action yufa-admin-refresh'/);
  assert.doesNotMatch(panel, /head\.appendChild\(titleWrap\);[\s\S]{0,160}head\.appendChild\(titleWrap\);/);
});

test('theme and balance visibility icons use fixed 1:1 rounded-square hit areas', () => {
  const html = read('index.html');
  const squareRule = html.match(/\\.yufa-square-icon-button\\s*\\{([^}]*)\\}/)?.[1] || '';
  assert.ok(squareRule.includes('width: 44px;'));
  assert.ok(squareRule.includes('height: 44px;'));
  assert.ok(squareRule.includes('aspect-ratio: 1 / 1;'));
  assert.ok(squareRule.includes('flex: 0 0 44px;'));
  assert.ok(squareRule.includes('display: inline-flex;'));
  assert.match(html, /id="shell-theme-toggle"[\\s\\S]{0,320}yufa-square-icon-button/);
  assert.match(html, /id="dashboard-balance-toggle"[\\s\\S]{0,420}yufa-square-icon-button/);
});

test('PWA shell cache is incremented so installed iOS clients receive layout fixes', () => {
  const sw = read('service-worker.js');
  assert.match(sw, /yufa-finance-shell-v56/);
});

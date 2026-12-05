'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'cloud/auth-panel.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const authCss = html.includes('cloud/auth-panel.css');
assert.ok(authCss, 'responsive guardrails stylesheet is already part of the app shell');
for (const [name, pattern] of [
  ['app content and nested layout containers can shrink safely', /#app-main[\s\S]*?min-width:\s*0/],
  ['form controls remain within their parent width', /#app-main :where\(input, select, textarea\)\.yufa-field[\s\S]*?width:\s*100%/],
  ['settings accordion summaries wrap without colliding with chevrons', /details > summary > :first-child[\s\S]*?overflow-wrap:\s*anywhere/],
  ['menu tiles cannot force horizontal overflow', /\.yufa-menu-tile[\s\S]*?max-width:\s*100%/],
  ['debt payment controls can wrap on narrow screens', /form\[data-debt-pay\][\s\S]*?flex:\s*1 1 8\.5rem/],
  ['admin table is contained in a horizontal scroll region', /#yufa-admin-tools \.overflow-x-auto[\s\S]*?overflow-x:\s*auto/],
  ['small-screen spacing is explicitly handled', /@media \(max-width:\s*380px\)/]
]) {
  assert.match(css, pattern, name);
  console.log('PASS', name);
}
console.log('layout-responsive: 7/7 assertions passed');

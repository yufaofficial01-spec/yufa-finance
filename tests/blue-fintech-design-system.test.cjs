const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('blue fintech design system is loaded after the existing presentation layer', () => {
  const html = read('index.html');
  assert.ok(html.indexOf('cloud/blue-fintech-design-system.css') > html.indexOf('cloud/liquid-glass.css'));
  assert.match(html, /id="app-root"/);
  assert.match(html, /id="app-main"/);
  assert.match(html, /id="app-bottom-nav"/);
});

test('brand palette and semantic light/dark tokens are defined centrally', () => {
  const css = read('cloud/blue-fintech-design-system.css');
  for (const token of ['#08265C', '#0866E9', '#2F83F7', '#EAF2FF', '#F5F8FF', '#FFFFFF', '#19B978', '#F05D70']) {
    assert.ok(css.includes(token), 'missing brand token ' + token);
  }
  assert.match(css, /html\[data-theme="light"\]/);
  assert.match(css, /html\[data-theme="dark"\]/);
});

test('shared financial surfaces and responsive navigation are styled without app logic', () => {
  const css = read('cloud/blue-fintech-design-system.css');
  assert.match(css, /\.yufa-dashboard-hero/);
  assert.match(css, /\.yufa-dashboard-card/);
  assert.match(css, /\.yufa-stage9-card/);
  assert.match(css, /\.yufa-settings-section/);
  assert.match(css, /@media \(min-width: 1024px\)/);
  assert.match(css, /#app-bottom-nav/);
  assert.match(css, /@media \(max-width: 639px\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});

test('PWA offline shell caches the new design system with a new cache namespace', () => {
  const sw = read('service-worker.js');
  assert.match(sw, /yufa-finance-shell-v73/);
  assert.match(sw, /\.\/cloud\/blue-fintech-design-system\.css/);
});

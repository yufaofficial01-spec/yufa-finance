const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('Smart Paste draft category native options use readable theme-aware colors', () => {
  assert.match(html, /select\.yufa-field\s*\{[^}]*color:\s*var\(--yufa-text-primary\)/s);
  assert.match(html, /select\.yufa-field\s*option\s*\{[^}]*color:\s*var\(--yufa-text-primary\)[^}]*background-color:\s*var\(--yufa-surface\)/s);
  assert.match(html, /#sp-category\s*,\s*#sp-category option\s*\{[^}]*color:\s*var\(--yufa-text-primary\)[^}]*background-color:\s*var\(--yufa-surface\)/s);
});

test('Smart Paste draft category selector still renders category names as option labels', () => {
  assert.match(html, /id="sp-category"[^>]*>\$\{options\(getAvailableCategories\(d\.type\)\.map\(c=>c\.name\),d\.category\)\}<\/select>/);
});

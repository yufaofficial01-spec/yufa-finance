'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const mirror = fs.readFileSync(path.join(root, 'YUFA_Finance.html'), 'utf8');
assert.equal(html, mirror, 'production HTML entrypoints must remain identical');
let cursor = 0;
let checked = 0;
while (true) {
  const open = html.indexOf('<script', cursor);
  if (open < 0) break;
  const tagEnd = html.indexOf('>', open);
  const close = html.indexOf('</script>', tagEnd + 1);
  assert.ok(tagEnd > open && close > tagEnd, 'script tag must be closed');
  const attrs = html.slice(open + 7, tagEnd);
  const source = html.slice(tagEnd + 1, close);
  if (source.trim() && !attrs.includes('application/json') && !attrs.includes('application/ld+json')) {
    new vm.Script(source, { filename: 'index.html:inline-script-' + (checked + 1) });
    checked++;
  }
  cursor = close + 9;
}
assert.ok(checked > 0, 'at least one inline application script must be syntax-checked');
console.log('cloud-only-inline-syntax: parsed ' + checked + ' inline script blocks');

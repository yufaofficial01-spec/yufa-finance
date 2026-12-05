'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const mirror = fs.readFileSync(path.join(root, 'YUFA_Finance.html'), 'utf8');
assert.equal(html, mirror, 'production HTML entrypoints must remain identical');
const scripts = [...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script\\s*>/gi)];
let checked = 0;
for (let i = 0; i < scripts.length; i++) {
  const attrs = scripts[i][1] || '';
  const source = scripts[i][2] || '';
  if (!source.trim() || /type\\s*=\\s*["']application\\/(?:json|ld\\+json)["']/i.test(attrs)) continue;
  new vm.Script(source, { filename: 'index.html:inline-script-' + (i + 1) });
  checked++;
}
assert.ok(checked > 0, 'at least one inline application script must be syntax-checked');
console.log('cloud-only-inline-syntax: parsed ' + checked + ' inline script blocks');

'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)]
  .filter(([, attrs, body]) => !/\\bsrc\\s*=/.test(attrs) && body.trim() && !/\\btype\\s*=\\s*["'](?:application\\/json|text\\/template)/i.test(attrs));
assert.ok(scripts.length > 0, 'Expected inline application scripts to parse');
for (let i = 0; i < scripts.length; i += 1) {
  const [, attrs, body] = scripts[i];
  assert.doesNotThrow(() => new vm.Script(body, { filename: 'index.html:inline-script-' + (i + 1) }), 'Inline script ' + (i + 1) + ' must parse');
}
assert.match(html, /document\\.addEventListener\\(['"]DOMContentLoaded['"],\\s*initApp\\)/);
assert.match(html, /function mountYufaAuthPanel\\(\\)/);
console.log('bootstrap-inline-parse: ' + scripts.length + '/' + scripts.length + ' inline scripts parsed');

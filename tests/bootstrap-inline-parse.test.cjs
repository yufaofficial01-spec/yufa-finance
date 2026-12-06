'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function extractInlineScriptBodies(source) {
  const lower = source.toLowerCase();
  const bodies = [];
  let cursor = 0;

  while (cursor < source.length) {
    const opening = lower.indexOf('<script', cursor);
    if (opening === -1) break;

    const afterName = opening + 7;
    const openingTerminator = lower[afterName];
    if (openingTerminator && openingTerminator !== '>' && !/\s/.test(openingTerminator)) {
      cursor = afterName;
      continue;
    }

    const openingEnd = source.indexOf('>', afterName);
    if (openingEnd === -1) break;
    const attributes = source.slice(afterName, openingEnd);

    let closing = lower.indexOf('</script', openingEnd + 1);
    while (closing !== -1) {
      const afterClosingName = closing + 8;
      const closingTerminator = lower[afterClosingName];
      if (!closingTerminator || closingTerminator === '>' || /\s/.test(closingTerminator)) break;
      closing = lower.indexOf('</script', afterClosingName);
    }
    if (closing === -1) break;

    const closingEnd = source.indexOf('>', closing + 8);
    if (closingEnd === -1) break;

    const body = source.slice(openingEnd + 1, closing);
    const hasSource = /(?:^|\s)src\s*=/i.test(attributes);
    const typeMatch = /(?:^|\s)type\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attributes);
    const type = String(typeMatch?.[1] ?? typeMatch?.[2] ?? typeMatch?.[3] ?? '').toLowerCase();

    if (!hasSource && body.trim() && type !== 'application/json' && type !== 'text/template') {
      bodies.push(body);
    }
    cursor = closingEnd + 1;
  }
  return bodies;
}

test('inline script scanner handles parser-tolerated closing-tag whitespace and ignores non-executable tags', () => {
  const fixture = [
    '<script>window.first = true;</script >',
    '<script src="./vendor.js"></script>',
    '<script type="application/json">{"data":true}</script >',
    '<script>window.last = true;</script data-ignored="yes">'
  ].join('');
  assert.deepEqual(extractInlineScriptBodies(fixture), [
    'window.first = true;',
    'window.last = true;'
  ]);
});

const scripts = extractInlineScriptBodies(html);
assert.ok(scripts.length > 0, 'Expected inline application scripts to parse');
for (let i = 0; i < scripts.length; i += 1) {
  assert.doesNotThrow(
    () => new vm.Script(scripts[i], { filename: 'index.html:inline-script-' + (i + 1) }),
    'Inline script ' + (i + 1) + ' must parse'
  );
}
assert.match(html, /document\.addEventListener\(['"]DOMContentLoaded['"],\s*initApp\)/);
assert.match(html, /function mountYufaAuthPanel\(\)/);
console.log('bootstrap-inline-parse: ' + scripts.length + '/' + scripts.length + ' inline scripts parsed');

'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const mirror = fs.readFileSync(path.join(root, 'YUFA_Finance.html'), 'utf8');

assert.equal(index, mirror, 'published HTML entrypoints must remain byte-identical');

const config = index.match(/const CHARTS_CONFIG = Object\.freeze\(\{\s*defaultPeriod:\s*'([^']+)'/);
assert.ok(config, 'analysis chart configuration must declare its default period');
assert.equal(config[1], 'current', 'analysis must default to the current month');

assert.match(index, /let _chartsPeriod = CHARTS_CONFIG\.defaultPeriod;/,
  'analysis state must initialize from the configured default');

for (const [key, label] of [
  ['6m', '6 Bulan Terakhir'],
  ['12m', '12 Bulan Terakhir'],
  ['current', 'Bulan Ini'],
  ['previous', 'Bulan Sebelumnya'],
  ['month', 'Pilih Bulan']
]) {
  assert.match(index, new RegExp("['\"]" + key + "['\"]\\s*:\\s*['\"]" + label + "['\"]"),
    'existing period option must remain available: ' + label);
}

assert.match(index, /periodLabels = \{[^}]*'current':'Bulan Ini'/,
  'the current-month option must remain visibly labelled');
assert.match(index, /period === '6m' \|\| period === '12m'/,
  'six- and twelve-month range calculations must remain available');
assert.match(index, /period === 'previous'/,
  'previous-month range calculation must remain available');
assert.match(index, /period === 'month'/,
  'manual month selection must remain available');

console.log('analysis-default-period: current month is default; all existing period choices are preserved');

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeVisibleText } = require('../scripts/browser-smoke-helpers.cjs');

test('browser smoke text normalization removes whitespace without deleting amount digits', () => {
  assert.equal(normalizeVisibleText('− Rp 25.000'), '−Rp25.000');
  assert.equal(normalizeVisibleText('−\u00a0Rp 30.000'), '−Rp30.000');
  assert.equal(normalizeVisibleText('Rp 1.234.567'), 'Rp1.234.567');
});

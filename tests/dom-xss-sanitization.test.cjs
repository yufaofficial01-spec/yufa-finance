'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const purifier = fs.readFileSync(path.join(root, 'vendor', 'purify.min.js'), 'utf8');

test('vendored DOMPurify is loaded locally before application rendering', () => {
  assert.match(html, /<script src="\.\/vendor\/purify\.min\.js"><\/script>/);
  assert.match(purifier, /DOMPurify 3\.5\.1/);
  assert.doesNotMatch(html, /https?:\/\/[^"']*purify/i);
});

test('all identified user-data rendering paths sanitize HTML before assigning innerHTML', () => {
  const requiredSinks = [
    /layer\.innerHTML\s*=\s*DOMPurify\.sanitize\(/,
    /container\.innerHTML\s*=\s*DOMPurify\.sanitize\(/,
    /main\.innerHTML\s*=\s*DOMPurify\.sanitize\(buildDashboardHTML\(/,
    /host\.innerHTML\s*=\s*DOMPurify\.sanitize\(/,
    /main\.innerHTML\s*=\s*DOMPurify\.sanitize\(_stage9RenderBudgetTab\(/
  ];
  for (const sink of requiredSinks) assert.match(html, sink);
  assert.equal((html.match(/DOMPurify\.sanitize\(/g) || []).length, 6);
});

test('the sanitizer configuration preserves app HTML, SVG icons, data attributes and ARIA attributes', () => {
  assert.match(html, /USE_PROFILES:\s*\{\s*html:\s*true,\s*svg:\s*true,\s*svgFilters:\s*true\s*\}/);
  assert.match(html, /ALLOW_DATA_ATTR:\s*true/);
  assert.match(html, /ALLOW_ARIA_ATTR:\s*true/);
});

test('modal sanitizer preserves safe external form association attributes', () => {
  const modal = html.slice(html.indexOf('function openModal('), html.indexOf('function closeModal('));
  const walletEditor = html.slice(html.indexOf('function openWalletEditor('), html.indexOf('function _investmentMoney('));
  assert.match(modal, /ADD_ATTR:\s*\['form'\]/);
  assert.match(walletEditor, /form="wallet-editor-form"/);
});

'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const purifier = fs.readFileSync(path.join(root, 'vendor', 'purify.min.js'), 'utf8');
const serviceWorker = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
const pagesBuild = fs.readFileSync(path.join(root, 'scripts', 'build-pages.sh'), 'utf8');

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
  assert.equal((html.match(/DOMPurify\.sanitize\(/g) || []).length, 7);
});

test('user-controlled page renderers pass markup through the shared DOMPurify boundary', () => {
  const sourceFor = (name, nextName) => {
    const start = html.indexOf('function ' + name + '(');
    assert.ok(start >= 0, 'renderer exists: ' + name);
    const end = html.indexOf('function ' + nextName + '(', start + 1);
    assert.ok(end > start, 'renderer boundary exists: ' + name);
    return html.slice(start, end);
  };

  const sanitizer = sourceFor('setSanitizedHTML', 'generateId');
  assert.match(sanitizer, /DOMPurify\.sanitize\(String\(markup/);
  assert.match(sanitizer, /element\.innerHTML\s*=\s*DOMPurify\.sanitize/);
  assert.match(sanitizer, /element\.textContent\s*=\s*String\(markup/);

  const renderers = [
    ['renderInvestmentsPage', 'confirmDeleteWallet'],
    ['renderSmartPastePanel', 'openSmartPasteEditor'],
    ['renderDebtPage', 'renderReportsPage'],
    ['renderDreamsPage', 'renderBudgetPage'],
    ['renderBillsPage', 'openBillsPage']
  ];
  for (const [name, nextName] of renderers) {
    assert.match(sourceFor(name, nextName), /setSanitizedHTML\(/, name + ' sanitizes its rendered markup');
  }

  assert.match(html, /setSanitizedHTML\(content, parsed\.body\.innerHTML\)/);
  assert.match(html, /setSanitizedHTML\(container, `<div class=/);
  assert.match(html, /setSanitizedHTML\(categoryEl, categoryOptions/);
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


test('DOMPurify is included in the production Pages bundle and offline app shell', () => {
  assert.match(html, /<script src="\\.\\/vendor\\/purify\\.min\\.js"><\\/script>/);
  assert.match(serviceWorker, /yufa-finance-shell-v58/);
  assert.match(serviceWorker, /'\\.\\/vendor\\/purify\\.min\\.js'/);
  assert.match(pagesBuild, /cp vendor\\/purify\\.min\\.js dist\\/vendor\\/purify\\.min\\.js/);
  assert.match(pagesBuild, /test -s dist\\/vendor\\/purify\\.min\\.js/);
});

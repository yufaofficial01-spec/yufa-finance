const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('all routed application pages survive state normalization', () => {
  const match = source.match(/const SUPPORTED_PAGES = Object\.freeze\(\[([\s\S]*?)\]\);/);
  assert.ok(match, 'SUPPORTED_PAGES must be declared');
  const supported = [...match[1].matchAll(/'([a-z-]+)'/g)].map((item) => item[1]);
  for (const page of ['dashboard', 'transactions', 'menu', 'dreams', 'budget', 'wallets', 'investments', 'debts', 'bills', 'reports', 'categories', 'analysis', 'settings', 'currency-rates']) {
    assert.ok(supported.includes(page), page + ' must be accepted by state normalization');
  }
});

test('Menu navigation routes each feature without redirecting to Beranda', () => {
  const start = source.indexOf('function renderMenuPage()');
  const end = source.indexOf('function ', start + 20);
  assert.ok(start >= 0 && end > start, 'renderMenuPage must exist');
  const menu = source.slice(start, end);
  for (const route of [
    "navigateToPage('wallets')",
    "navigateToPage('dreams')",
    "navigateToPage('budget')",
    "navigateToPage('bills')",
    "navigateToPage('reports')",
    "navigateToPage('categories')",
    "navigateToPage('currency-rates')",
    "navigateToPage('investments')",
    "navigateToPage('debts')"
  ]) assert.ok(menu.includes(route), route + ' must remain wired');
  assert.ok(menu.includes("navigateToPage('budget')"), 'Anggaran must open its own page');
  assert.ok(!menu.includes("navigateToPage('dashboard')"), 'Menu actions must not route to Beranda');
});

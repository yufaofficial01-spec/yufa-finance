'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

function blockBetween(startNeedle, endNeedle) {
  const start = source.indexOf(startNeedle);
  const end = source.indexOf(endNeedle, start + startNeedle.length);
  assert.ok(start >= 0 && end > start, 'Expected source block: ' + startNeedle);
  return source.slice(start, end);
}

test('Beranda lists every registered wallet and shows its calculated balance', () => {
  const vm = blockBetween('function getDashboardViewModel(', 'function _dashboardStatusMeta(');
  assert.ok(vm.includes('const wallets = getWalletOverview(source)'));
  assert.ok(vm.includes('wallets,'));
  const dashboard = blockBetween('function buildDashboardHTML(', 'function renderDashboardPage(');
  assert.ok(dashboard.includes('vm.wallets.map(wallet =>'));
  assert.ok(dashboard.includes('_dashboardMoney(wallet.currentBalance,wallet.currency || \'IDR\')'));
  assert.ok(dashboard.includes('Semua ${vm.wallets.length} dompet terdaftar'));
});

test('Tombol Kelola Dompet di Beranda membuka halaman Dompet yang sama dengan navigasi utama', () => {
  const renderer = blockBetween('function renderDashboardPage(', '/* =======================================================================\n       TAHAP 12');
  assert.ok(renderer.includes("if (target === 'wallets') {"));
  assert.ok(renderer.includes("navigateToPage('wallets');"));
  assert.ok(!renderer.includes("navigateToPage('settings')"));
});

test('Skor awal tetap numerik ketika belum ada indikator dan ditandai provisional', () => {
  const engine = blockBetween('function calculateHealthScore(', 'function getFinancialHealthGuidance(');
  assert.ok(engine.includes('const score = hasMeasuredIndicators'));
  assert.ok(engine.includes(': 50;'));
  assert.ok(engine.includes('isProvisional: !hasMeasuredIndicators'));
  assert.ok(engine.includes('coverage'));
  assert.ok(engine.includes("const label = !hasMeasuredIndicators ? 'Skor Awal'"));
});

test('Financial health score hanya memakai indikator finansial yang tersedia', () => {
  const engine = blockBetween('function calculateHealthScore(', 'function getFinancialHealthGuidance(');
  for (const field of ['savingsRate', 'expenseRatio', 'overdueBills', 'coverage']) assert.ok(engine.includes(field));
  assert.ok(engine.includes(': null;'));
  assert.ok(!engine.includes('walletCount'));
  assert.ok(!engine.includes('dreamProgress'));
});

test('Beranda menampilkan skor numerik, rincian indikator, saran, dan tips finansial', () => {
  const dashboard = blockBetween('function buildDashboardHTML(', 'function renderDashboardPage(');
  assert.ok(dashboard.includes('${vm.health.score}%'));
  assert.ok(!dashboard.includes("vm.health.score === null ? '—'"));
  for (const label of ['Arus kas sepanjang riwayat', 'Kepatuhan anggaran', 'Ketepatan tagihan', 'Tips & trik finansial', 'Ringkasan sejak awal pencatatan', 'Komposisi aset saat ini', 'Komposisi pengeluaran sepanjang riwayat', 'Tagihan aktif']) assert.ok(dashboard.includes(label));
  assert.ok(dashboard.includes('getFinancialHealthGuidance(vm.health, state).advice'));
  assert.ok(dashboard.includes('getFinancialHealthGuidance(vm.health, state).tips'));
});

test('Saran dan tips kesehatan keuangan bersifat kontekstual dan menangani data kosong', () => {
  const guidance = blockBetween('function getFinancialHealthGuidance(', '/** Pengujian unit murni Financial Engine');
  for (const phrase of ['healthSavingsNegative', 'healthBudgetMissing', 'healthBillsOverdue', 'healthInitialMessage', 'healthDreamsCount', 'tips.push(praise)', 'getTransactionOverview(source)', 'healthTopCategory']) {
    assert.ok(guidance.includes(phrase), phrase);
  }
  assert.match(guidance, /numberingSystem:\s*'latn'/);
  assert.doesNotMatch(guidance, /Bagus|Pengeluaran|Belum ada indikator|tagihan aktif yang terlambat/);
});


test('financial health score uses the complete valid transaction history up to the as-of date', () => {
  const lifetime = blockBetween('function calculateLifetimeFinancialSummary(', 'function calculateHealthScore(');
  assert.ok(lifetime.includes('_engineTransactions(state, tx => _engineDateString(tx.date) <= asOf)'));
  for (const field of ['firstTransactionDate', 'transactionCount', 'income', 'expense', 'transferCount', 'adminFee', 'activeMonths', 'expenseByCategory']) {
    assert.ok(lifetime.includes(field), field + ' is part of the lifetime summary');
  }
  const engine = blockBetween('function calculateHealthScore(', 'function getFinancialHealthGuidance(');
  assert.ok(engine.includes('const savingsRate = lifetime.savingsRate'));
  assert.ok(engine.includes('financialComposition'));
  assert.ok(engine.includes('assetByType'));
  assert.ok(engine.includes('activeBillTotal'));
});

test('dashboard shows percentages for assets and lifetime expense categories', () => {
  const dashboard = blockBetween('function buildDashboardHTML(', 'function renderDashboardPage(');
  assert.ok(dashboard.includes('vm.health.financialComposition.assets.byType'));
  assert.ok(dashboard.includes('vm.health.financialComposition.expenses.byCategory'));
  assert.ok(dashboard.includes('_dashboardPercent(item.percent)'));
  assert.ok(dashboard.includes('vm.health.lifetimeSummary.transactionCount'));
});

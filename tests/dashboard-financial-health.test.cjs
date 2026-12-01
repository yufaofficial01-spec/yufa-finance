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
  assert.ok(dashboard.includes('_dashboardMoney(wallet.currentBalance)'));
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
  for (const label of ['Tabungan & arus kas', 'Kepatuhan anggaran', 'Ketepatan tagihan', 'Tips & trik finansial']) assert.ok(dashboard.includes(label));
  assert.ok(dashboard.includes('getFinancialHealthGuidance(vm.health, state).advice'));
  assert.ok(dashboard.includes('getFinancialHealthGuidance(vm.health, state).tips'));
});

test('Saran dan tips kesehatan keuangan bersifat kontekstual dan menangani data kosong', () => {
  const guidance = blockBetween('function getFinancialHealthGuidance(', '/** Pengujian unit murni Financial Engine');
  for (const phrase of ['Pengeluaran bulan ini lebih besar daripada pemasukan', 'anggaran', 'tagihan aktif yang terlambat', 'Belum ada indikator', 'impian aktif', 'tips.push(praise)', 'getTransactionOverview(source)', 'pengeluaran terbesar bulan ini']) {
    assert.ok(guidance.includes(phrase), phrase);
  }
});

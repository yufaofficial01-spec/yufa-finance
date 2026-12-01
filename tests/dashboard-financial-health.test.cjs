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
  assert.match(vm, /const wallets = getWalletOverview\(source\)/);
  assert.match(vm, /wallets,/);
  const dashboard = blockBetween('function buildDashboardHTML(', 'function renderDashboardPage(');
  assert.match(dashboard, /vm\.wallets\.map\(wallet =>/);
  assert.match(dashboard, /_dashboardMoney\(wallet\.currentBalance\)/);
  assert.match(dashboard, /Semua \$\{vm\.wallets\.length\} dompet terdaftar/);
});

test('Tombol Kelola Dompet di Beranda membuka halaman Dompet yang sama dengan navigasi utama', () => {
  const renderer = blockBetween('function renderDashboardPage(', '/* =======================================================================\n       TAHAP 12');
  assert.match(renderer, /if \(target === 'wallets'\)\s*\{\s*navigateToPage\('wallets'\);/);
  assert.doesNotMatch(renderer, /navigateToPage\('settings'\)[\s\S]{0,180}stage8-wallets-anchor/);
});

test('Skor awal tetap numerik ketika belum ada indikator dan ditandai provisional', () => {
  const engine = blockBetween('function calculateHealthScore(', 'function getFinancialHealthGuidance(');
  assert.match(engine, /const score = hasMeasuredIndicators[\\s\\S]*: 50;/);
  assert.match(engine, /isProvisional: !hasMeasuredIndicators/);
  assert.match(engine, /coverage/);
});

test('Financial health score hanya memakai indikator finansial yang tersedia', () => {
  const engine = blockBetween('function calculateHealthScore(', 'function getFinancialHealthGuidance(');
  assert.match(engine, /savingsRate/);
  assert.match(engine, /expenseRatio/);
  assert.match(engine, /overdueBills/);
  assert.match(engine, /: null;/);
  assert.match(engine, /coverage/);
  assert.doesNotMatch(engine, /walletCount|dreamProgress|score: 20/);
});

test('Beranda menampilkan persentase, rincian indikator, saran, dan tips finansial', () => {
  const dashboard = blockBetween('function buildDashboardHTML(', 'function renderDashboardPage(');
  assert.match(dashboard, /vm\.health\.score \+ '%'|vm\.health\.score === null/);
  assert.match(dashboard, /Tabungan & arus kas/);
  assert.match(dashboard, /Kepatuhan anggaran/);
  assert.match(dashboard, /Ketepatan tagihan/);
  assert.match(dashboard, /getFinancialHealthGuidance\(vm\.health, state\)\.advice/);
  assert.match(dashboard, /Tips & trik finansial/);
  assert.match(dashboard, /getFinancialHealthGuidance\(vm\.health, state\)\.tips/);
});

test('Saran dan tips kesehatan keuangan bersifat kontekstual dan menangani data kosong', () => {
  const guidance = blockBetween('function getFinancialHealthGuidance(', '/** Pengujian unit murni Financial Engine');
  assert.match(guidance, /Pengeluaran bulan ini lebih besar daripada pemasukan/);
  assert.match(guidance, /anggaran/);
  assert.match(guidance, /tagihan aktif yang terlambat/);
  assert.match(guidance, /Belum ada indikator/);
  assert.match(guidance, /impian aktif/);
  assert.match(guidance, /tips.push\(praise\)/);
  assert.match(guidance, /getTransactionOverview\(source\)/);
  assert.match(guidance, /pengeluaran terbesar bulan ini/);
});

test('Financial health score empty state returns a stable numeric fallback', () => {
  const engine = blockBetween('function calculateHealthScore(', 'function getFinancialHealthGuidance(');
  assert.match(engine, /const score = hasMeasuredIndicators[\\s\\S]*: 50;/);
  assert.match(engine, /const label = !hasMeasuredIndicators \\? 'Skor Awal'/);
});

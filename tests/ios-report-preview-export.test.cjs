'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

function extractFunction(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(start >= 0 && end > start, 'expected source function boundaries to exist');
  return source.slice(start, end);
}

test('saved and custom-range reports open an in-app preview rather than a popup', () => {
  assert.match(html, /function _stage13OpenReportPreview\(report,trigger\)/);
  assert.match(html, /function _stage13CloseReportPreview\(\)/);
  assert.match(html, /data-stage13-preview-close/);
  assert.match(html, /aria-label="Kembali ke halaman Laporan"/);
  assert.match(html, /_stage13OpenReportPreview\(_stage13CustomRangeReport,pdfButton\)/);
  assert.match(html, /_stage13OpenReportPreview\(report,btn\)/);

  const reportStart = html.indexOf('function renderStage13Reports()');
  const reportEnd = html.indexOf('function renderReportsPage()', reportStart);
  const reportHandlers = html.slice(reportStart, reportEnd);
  assert.doesNotMatch(reportHandlers, /window\.open\s*\(/);
});

test('PDF preview uses a single aligned container and fixed-layout tables', () => {
  const reportHtml = extractFunction(
    html,
    'function _stage13ReportHtml(report){',
    'function _stage13BuildPdfBlob(report){'
  );
  assert.match(reportHtml, /<main class="report-page">/);
  assert.match(reportHtml, /\.report-page\{\s*font:/);
  assert.match(reportHtml, /\.report-page>\*\{width:100%;max-width:100%;box-sizing:border-box\}/);
  assert.match(reportHtml, /\.report-page table\{width:100%;max-width:100%;table-layout:fixed/);
  assert.match(reportHtml, /overflow-wrap:anywhere;word-break:break-word/);
  assert.match(reportHtml, /class="activity-table"/);
  assert.match(reportHtml, /@media print\{/);
  assert.match(reportHtml, /\.no-print\{display:none !important\}/);
});

test('report export creates a valid multi-page PDF without changing report values', async () => {
  const source = extractFunction(
    html,
    'function _stage13BuildPdfBlob(report){',
    'async function _stage13ExportReportPdf(report){'
  );
  const context = {
    Blob,
    Date,
    window:{YufaCurrency:{formatMoney:(amount,code)=>String(code)+' '+Number(amount||0).toLocaleString('en-US')}},
    _normalizeFinanceCurrency:(code,fallback='IDR')=>/^[A-Z]{3}$/.test(String(code||'').toUpperCase())?String(code).toUpperCase():fallback,
    formatRupiah: (amount) => 'Rp ' + Number(amount || 0).toLocaleString('en-US'),
    formatMoneyLocalized: (amount,code) => String(code)+' '+Number(amount||0).toLocaleString('en-US'),
    formatDateID: (date) => String(date || '')
  };
  vm.runInNewContext(source + '\nglobalThis.buildPdf = _stage13BuildPdfBlob;', context);

  const transactions = Array.from({ length: 75 }, (_, index) => ({
    id: 'pdf-row-' + index,
    date: '2026-12-' + String((index % 28) + 1).padStart(2, '0'),
    type: index % 3 === 0 ? 'income' : 'expense',
    category: index % 2 ? 'Kebutuhan Rumah Tangga' : 'Pendidikan',
    description: 'Contoh deskripsi transaksi panjang untuk memastikan teks membungkus dan tabel tidak melebar keluar halaman ' + index,
    walletName: 'Dompet Utama',
    toWalletName: '',
    amount: 125000 + index,
    adminFee: 0
  }));
  const report = {
    type: 'monthly',
    label: 'Bulanan',
    start: '2026-12-01',
    end: '2026-12-31',
    createdAt: '2026-12-06T00:00:00.000Z',
    assessment: 'Ringkasan laporan untuk pengujian generator PDF.',
    metrics: {
      income: 2500000,
      expense: 1250000,
      net: 1250000,
      savingsRate: 0.5,
      transactionCount: transactions.length,
      incomeCount: 25,
      expenseCount: 50,
      topCategories: [
        { category: 'Pendidikan', amount: 800000 },
        { category: 'Kebutuhan Rumah Tangga', amount: 450000 }
      ]
    },
    comparison: { income: 2200000, expense: 1400000, net: 800000 },
    suggestions: ['Pertahankan pencatatan rutin.', 'Tinjau kategori pengeluaran terbesar.'],
    transactionSnapshot: transactions
  };
  const before = JSON.stringify(report);
  const blob = context.buildPdf(report);
  assert.equal(blob.type, 'application/pdf');
  const pdf = await blob.text();
  assert.match(pdf, /^%PDF-1\.4/);
  assert.match(pdf, /\/Type \/Catalog/);
  assert.match(pdf, /\/Type \/Pages/);
  assert.match(pdf, /Rincian Seluruh Aktivitas Keuangan/);
  assert.match(pdf, /Perbandingan Periode Sebelumnya/);
  assert.match(pdf, /Rekomendasi/);
  const pageCount = Number(pdf.match(/\/Count (\d+)/)?.[1] || 0);
  assert.ok(pageCount >= 2, 'long reports must paginate instead of overflowing a single page');
  assert.match(pdf, /startxref\n\d+\n%%EOF$/);
  assert.equal(JSON.stringify(report), before, 'PDF generation must not mutate report data');
});

test('PDF delivery supports iOS file sharing and a local download fallback', () => {
  const delivery = extractFunction(
    html,
    'async function _stage13ExportReportPdf(report){',
    'function _stage13CloseReportPreview(){'
  );
  assert.match(delivery, /_stage13BuildPdfBlob\(report\)/);
  assert.match(delivery, /new File\(\[blob\],filename,\{type:'application\/pdf'/);
  assert.match(delivery, /shareNavigator\.canShare\(\{files:\[file\]\}\)/);
  assert.match(delivery, /shareNavigator\.share\(\{files:\[file\]/);
  assert.match(delivery, /URL\.createObjectURL\(blob\)/);
  assert.match(delivery, /link\.download=filename/);
  assert.match(delivery, /Ekspor dibatalkan/);
});

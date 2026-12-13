'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ledger = require('../investment-transaction-ledger.js');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const worker = fs.readFileSync(path.join(root, 'worker.js'), 'utf8');
const wrangler = JSON.parse(fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8'));

test('Smart Finance Assistant uses one unified input for chat, transaction drafts and receipt scan', () => {
  assert.match(html, /Smart Finance Assistant/);
  assert.doesNotMatch(html, /Smart Transaction Input|Tanya YUFA AI/);
  assert.match(html, /sfa-unified-input/);
  assert.match(html, /sfa-unified-send/);
  assert.match(html, /sfa-camera-file/);
  assert.match(html, /sfa-gallery-file/);
  assert.match(html, /capture="environment"/);
  assert.match(html, /compressSmartReceiptImage/);
  assert.match(html, /async function compressSmartReceiptImage\(file, onProgress\)/);
  assert.match(html, /role="status" aria-live="polite"/);
  assert.match(html, /_smartFinanceReceiptProgress/);
  assert.match(html, /requestTimeoutMs = payload\?\.mode === 'receipt-scan' \? 40000 : 22000/);
  assert.match(html, /Promise\.race\(\[response\.text\(\),timeoutPromise\]\)/);
  assert.match(html, /result\.provider !== 'gemini'/);
  assert.match(html, /allowAutomaticRetry = payload\?\.mode !== 'receipt-scan'/);
  assert.match(html, /receiptTiming\('image_preparation'/);
  assert.match(html, /400\s*\*\s*1024/);
  assert.match(html, /mode:"receipt-scan"/);
  assert.match(html, /receiptDetailsNote/);
  assert.match(html, /date:typeof draft\.date==="string"\?draft\.date:""/);
  assert.match(html, /sfa-chat-log/);
  assert.doesNotMatch(html, /sfa-chat-send|sfa-chat-input|stage12-smart-input/);
  assert.match(html, /sfa-chat-clear/);
  assert.doesNotMatch(html, /data-sfa-quick/);
  assert.match(html, /sfa-info-toggle/);
  assert.match(html, /sfa-collapse-toggle/);
  assert.match(html, /sfa-attach-menu/);
  assert.match(html, /Pilih Foto \(Galeri\)/);
  assert.match(html, /Ambil Foto \(Kamera\)/);
  assert.match(html, /submitSmartFinanceChat/);
  assert.match(html, /_smartFinanceChatUserId/);
  assert.match(html, /onAuthStateChange/);
  assert.match(html, /chatChanged/);
  assert.match(html, /_smartPasteDraftUserId !== currentUserId/);
  assert.match(html, /_smartFinanceSessionCheckFailed/);
  assert.match(html, /function saveSmartPasteTransactions/);
  assert.match(html, /analyzeSmartFinanceTransaction/);
  assert.match(html, /parseSmartPasteBatch\(_smartPasteInput\)/);
  assert.match(html, /data-smart-dismiss/);
  assert.match(html, /aria-label=\"Batalkan draft\"/);
  assert.match(html, /function dismissSmartPasteDraft\(draftId\)/);
  assert.match(html, /Array.isArray\(result\.drafts\)/);
  assert.match(html, /data-smart-dismiss/);
  assert.match(html, /aria-label=\"Batalkan draft\"/);
  assert.match(html, /function dismissSmartPasteDraft\(draftId\)/);
  assert.match(html, /Array.isArray\(result\.drafts\)/);
  assert.match(html, /createTransaction\(payload\)/);
  assert.match(html, /currencyCode:sourceCurrency/);
  assert.match(html, /createCurrencySnapshot\(d\.amount,sourceCurrency,destinationCurrency\)/);
});


test('Chat batch parser splits numbered transactions independently and leaves wallet unselected', () => {
  const start = html.indexOf('function normalizeSmartPasteInput(');
  const end = html.indexOf('function getSmartPasteSummary(', start);
  assert.ok(start >= 0 && end > start, 'Smart Paste parser functions must exist');
  const parserSource = html.slice(start, end);
  const state = {
    wallets: [{ id: 'cash', name: 'Tunai' }, { id: 'bank', name: 'Bank' }],
    customCategories: [],
    transactions: []
  };
  let generatedId = 0;
  const context = {
    SMART_PASTE_LIMIT: 3000,
    INDONESIAN_MONTHS: ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'],
    TRANSACTION_CATEGORIES: {
      income: ['Gaji & Upah','Bonus & Tunjangan','Usaha & Freelance','Investasi & Dividen','Hadiah & Pemberian','Lainnya'],
      expense: ['Pendidikan','Makanan & Minuman','Transportasi','Belanja & Kebutuhan','Tagihan & Langganan','Hiburan & Nongkrong','Kesehatan & Lainnya','Lainnya']
    },
    CATEGORY_META: {},
    MAX_SAFE_FINANCIAL_AMOUNT: 1000000000000,
    getState: () => state,
    generateId: prefix => prefix + '-' + (++generatedId),
    parseLocalDate: value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? new Date(String(value) + 'T00:00:00Z') : null,
    _engineDateString: value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? String(value) : '',
    _engineTransactions: input => input.transactions || []
  };
  vm.runInNewContext(parserSource + '\nthis.parseBatch = parseSmartPasteBatch;', context);
  const drafts = context.parseBatch(
    'Catat transaksi tanggal 2026-12-09: 1. Makan siang Rp25.000 pakai Tunai; 2. Beli bensin Rp40.000; 3. Beli buku Rp65.000; 4. Dapat pemasukan freelance Rp250.000; 5. Transfer Rp100.000 dari Tunai ke Bank',
    state
  );
  assert.equal(drafts.length, 5);
  assert.deepEqual(Array.from(drafts, draft => draft.type), ['expense','expense','expense','income','transfer']);
  assert.deepEqual(Array.from(drafts, draft => draft.amount), [25000,40000,65000,250000,100000]);
  assert.deepEqual(Array.from(drafts, draft => draft.category), ['Makanan & Minuman','Transportasi','Pendidikan','Usaha & Freelance','Transfer Antar Dompet']);
  assert.ok(drafts.every(draft => draft.walletId === '' && draft.toWalletId === ''));
  assert.ok(drafts.every(draft => draft.date === '2026-12-09'));
  assert.equal(new Set(Array.from(drafts, draft => draft.id)).size, 5);
  const missingDate = context.parseBatch('Makan siang Rp25.000', state)[0];
  assert.equal(missingDate.date, '');
  const mixedDateBatch = context.parseBatch('Makan siang 2026-12-08 Rp25.000\nBeli bensin Rp40.000', state);
  assert.equal(mixedDateBatch[0].date, '2026-12-08');
  assert.equal(mixedDateBatch[1].date, '', 'the previous transaction date is not silently reused');
  assert.match(missingDate.warnings.join(' '), /Tanggal tidak tercantum/);
  assert.equal(missingDate.walletId, '');
  const semicolonList = context.parseBatch('Makan siang Rp25.000; Beli bensin Rp40.000', state);
  assert.equal(semicolonList.length, 2, 'clearly separated semicolon entries become separate drafts');
});

test('Gemini receipt extraction asks for one draft per independent receipt and one transaction per single-payment receipt', () => {
  const start = worker.indexOf('const receiptBasePrompt = ');
  const end = worker.indexOf('const payload = ', start);
  assert.ok(start >= 0 && end > start);
  const prompt = worker.slice(start, end);
  assert.match(prompt, /transactions/);
  assert.match(prompt, /SATU transaksi independen/);
  assert.match(prompt, /beberapa struk\/nota\/bukti pembayaran yang terpisah/);
  assert.match(prompt, /beberapa produk\/baris barang pada SATU struk/);
  assert.match(prompt, /grand total\/total akhir/);
  assert.match(prompt, /jangan gunakan tanggal hari ini/);
  assert.match(worker, /Array\.isArray\(parsed\?\.transactions\)/);
  assert.match(worker, /rawTransactions\.slice\(0,20\)/);
  assert.match(worker, /drafts,draft:drafts\[0\]/);
  assert.match(html, /receiptDrafts=extractedDrafts\.slice\(0,20\)\.map/);
  assert.match(html, /receiptFingerprint:extractedDrafts\.length===1/);
  assert.match(html, /walletId:""/);
});

test('every Chat and receipt draft exposes an ID-addressed cancel action beside Edit', () => {
  const rowStart = html.indexOf('const rows=_smartPasteDrafts.map');
  const rowEnd = html.indexOf('const chatRows', rowStart);
  assert.ok(rowStart >= 0 && rowEnd > rowStart);
  const row = html.slice(rowStart, rowEnd);
  const editIdAttribute = 'data-smart-edit="' + '$' + '{escapeHTML(d.id)}"';
  const dismissIdAttribute = 'data-smart-dismiss="' + '$' + '{escapeHTML(d.id)}"';
  assert.ok(row.includes(editIdAttribute));
  assert.ok(row.includes(dismissIdAttribute));
  assert.ok(row.indexOf(editIdAttribute) < row.indexOf(dismissIdAttribute));
  assert.match(row, /aria-label="Batalkan draft"/);
  assert.match(row, /touch-target h-10 w-10 rounded-lg border border-yufa-border text-lg font-semibold text-yufa-danger/);
  assert.match(html, /function openSmartPasteEditor\(draftId\)/);
  assert.match(html, /function dismissSmartPasteDraft\(draftId\)/);
});

test('AI Worker authenticates the Supabase user and reads only that user data under RLS', () => {
  assert.match(worker, /url\.pathname === "\/ai\/assistant"/);
  assert.match(worker, /\/auth\/v1\/user/);
  assert.match(worker, /\/rest\/v1\/yufa_user_data/);
  assert.match(worker, /dataUrl\.searchParams\.set\("user_id","eq\." \+ user\.id\)/);
  assert.match(worker, /Authorization:"Bearer " \+ tokenMatch\[1\]/);
  assert.match(worker, /env\.YUFA_AI_API_KEY/);
  assert.match(worker, /env\.GEMINI_API_KEY/);
  assert.match(worker, /AI_PROVIDER/);
  assert.match(worker, /GEMINI_MODEL/);
  assert.ok(worker.includes('const candidates = [preferred,"gemini-3.7-flash","gemini-3.6-flash","gemini-3.5-flash-lite","gemini-3.1-flash-lite"]'));
  assert.ok(worker.includes("gemini-3.8-flash"));
  assert.match(worker, /callYufaAiActionProvider/);
  assert.match(worker, /propose_finance_action/);
  assert.match(worker, /validateSmartFinanceActionProposal/);
  assert.match(worker, /mode === "receipt-scan"/);
  assert.match(worker, /const visionDeadline = visionPayload \? visionStartedAt \+ 24000 : Infinity/);
  assert.match(worker, /Math\.min\(7000,remainingVisionMs\)/);
  assert.match(worker, /Promise\.race\(\[upstreamResponse\.text\(\),timeoutPromise\]\)/);
  assert.match(worker, /mode === "assistant" && !env\.GEMINI_API_KEY/);
  assert.match(worker, /AI_PROVIDER:"gemini"/);
  assert.match(worker, /event:"yufa_ai_provider_attempt"/);
  assert.match(worker, /itemsSummary/);
  assert.match(worker, /paymentMethod/);
  assert.match(worker, /dueDate:\{type:"string"\}/);
  assert.match(worker, /inlineData/);
  assert.match(worker, /mimeType:visionPayload.image.mimeType/);
  assert.match(worker, /callGeminiActionGenerateContent/);
  assert.match(worker, /tools:\[\{functionDeclarations:/);
  assert.match(worker, /timeoutMs:14000,maxAttempts:1/);
  assert.match(worker, /GEMINI_NOT_CONFIGURED/);
  assert.doesNotMatch(html, /YUFA_AI_API_KEY|OPENAI_API_KEY/);
  assert.match(worker, /api\.openai\.com\/v1\/chat\/completions/);
  assert.match(worker, /AI_PROVIDER_TIMEOUT_MS = 9000/);
  assert.match(worker, /new AbortController\(\)/);
  assert.match(worker, /Retry-After/);
  assert.match(worker, /AI_MAX_BODY_CHARS/);
  assert.match(worker, /YUFA_AI_RATE_LIMITER/);
  assert.doesNotMatch(worker, /service_role|sb_secret_/i);
  assert.match(worker, /provider:"local"/);
  assert.match(worker, /provider:"openai"/);
});

test('AI Worker route is intercepted and rate limited by a per-user Durable Object', () => {
  assert.ok(wrangler.assets.run_worker_first.includes('/ai/*'));
  assert.ok(wrangler.durable_objects.bindings.some(binding => binding.name === 'YUFA_AI_RATE_LIMITER'));
  assert.ok(wrangler.migrations.some(migration => migration.tag === 'v2' && migration.new_sqlite_classes.includes('YufaAIRateLimiter')));
  assert.match(worker, /export class YufaAIRateLimiter extends DurableObject/);
  assert.match(worker, /AI_RATE_LIMIT_MAX_REQUESTS = 8/);
});

test('Smart Finance Assistant keeps account base, reporting, and wealth display currencies independent', () => {
  const start = worker.indexOf('function utcDateString');
  const end = worker.indexOf('async function readAuthenticatedFinancialState', start);
  assert.ok(start >= 0 && end > start);
  const context = {YufaInvestmentLedger:ledger};
  vm.runInNewContext(worker.slice(start,end),context);
  const state = {
    settings:{accountBaseCurrency:'USD',reportingCurrency:'EUR',wealthDisplayCurrency:'MAD'},
    wallets:[],transactions:[]
  };
  const financial = context.buildAiFinancialContext(state,'ringkasan pemasukan pengeluaran');
  assert.equal(financial.accountBaseCurrency,'USD');
  assert.equal(financial.reportingCurrency,'EUR');
  assert.equal(financial.wealthDisplayCurrency,'MAD');
  const actionStart = worker.indexOf('function buildSmartFinanceActionContext(');
  const actionEnd = worker.indexOf('\nconst YUFA_FINANCE_ACTION_TOOL', actionStart);
  assert.ok(actionStart >= 0 && actionEnd > actionStart);
  Object.assign(context, {
    aiCurrencyCode: value => String(value || 'IDR').trim().toUpperCase(),
    aiAccountTimeZone: () => 'Africa/Casablanca',
    aiDateStringInZone: () => '2026-12-12'
  });
  vm.runInNewContext(worker.slice(actionStart,actionEnd),context);
  const action = context.buildSmartFinanceActionContext(state,financial);
  assert.equal(action.accountBaseCurrency,'USD');
  assert.equal(action.reportingCurrency,'EUR');
  assert.equal(action.wealthDisplayCurrency,'MAD');
});

test('server-side financial context reuses the investment ledger and excludes internal transfers from income/expense', () => {
  const start = worker.indexOf('function utcDateString');
  const end = worker.indexOf('async function readAuthenticatedFinancialState', start);
  assert.ok(start >= 0 && end > start);
  const context = {YufaInvestmentLedger:ledger};
  vm.runInNewContext(worker.slice(start,end),context);
  const today = context.utcDateString();
  const state = {
    wallets:[
      {id:'cash',name:'Tunai',type:'cash',balance:10000000},
      {id:'bank',name:'Bank',type:'bank',balance:2000000},
      {id:'gold',name:'Emas Aa',type:'investment',investmentMetal:'gold',investmentGrams:2,investmentPurity:999.9,investmentBuyPricePerGram:2000000}
    ],
    transactions:[
      {id:'buy',date:today,createdAt:'2026-12-06T08:00:00Z',type:'expense',amount:2500000,walletId:'cash',investmentWalletId:'gold',
        investmentAsset:{metal:'gold',action:'buy',grams:1,pricePerGram:2500000,totalPrice:2500000}},
      {id:'sell',date:today,createdAt:'2026-12-06T09:00:00Z',type:'income',amount:1350000,walletId:'cash',investmentWalletId:'gold',
        investmentAsset:{metal:'gold',action:'sell',grams:0.5,pricePerGram:2700000,totalPrice:1350000}},
      {id:'transfer',date:today,createdAt:'2026-12-06T10:00:00Z',type:'transfer',amount:1000000,adminFee:10000,walletId:'cash',toWalletId:'bank'}
    ]
  };
  const result = context.buildAiFinancialContext(state,'ringkasan saldo pemasukan pengeluaran investasi dan transaksi');
  assert.equal(result.currentMonth.income,1350000);
  assert.equal(result.currentMonth.expense,2510000);
  assert.equal(result.currentMonth.transferCount,1);
  assert.equal(result.wallets.find(wallet=>wallet.name==='Tunai').balance,7840000);
  assert.equal(result.wallets.find(wallet=>wallet.name==='Bank').balance,3000000);
  assert.equal(result.investments[0].grams,2.5);
  assert.equal(result.recentTransactions.length,3);
});

test('local transaction parsing returns a reviewable draft without persisting anything', () => {
  const start = worker.indexOf('function utcDateString');
  const end = worker.indexOf('async function readAuthenticatedFinancialState', start);
  const context = {YufaInvestmentLedger:ledger};
  vm.runInNewContext(worker.slice(start,end),context);
  const today = context.utcDateString();
  const draft = context.parseLocalTransaction('Beli bensin Rp30.000 hari ini',today,[{name:'Tunai'}]);
  assert.equal(draft.type,'expense');
  assert.equal(draft.amount,30000);
  assert.equal(draft.date,today);
  assert.equal(draft.requiresReview,true);
  assert.equal(draft.walletName,null);
  const numericDate = today.slice(8,10) + '/' + today.slice(5,7) + '/' + today.slice(0,4);
  const datedDraft = context.parseLocalTransaction('Beli bensin ' + numericDate + ' Rp30.000',today,[]);
  assert.equal(datedDraft.date,today);
  const transferDraft = context.parseLocalTransaction('Transfer Rp100.000 dari Tunai ke Bank',today,[{name:'Tunai'},{name:'Bank'}]);
  assert.equal(transferDraft.type,'transfer');
  assert.equal(transferDraft.walletName,null);
  assert.equal(transferDraft.toWalletName,null);
  const undatedDraft = context.parseLocalTransaction('Beli bensin Rp30.000',today,[]);
  assert.equal(undatedDraft.date,null);
});


test('local assistant transaction history excludes future-dated records', () => {
  const start = html.indexOf('function buildLocalSmartFinanceAnswer(');
  const end = html.indexOf('async function submitSmartFinanceChat(', start);
  assert.ok(start >= 0 && end > start);
  const localAssistant = html.slice(start, end);
  assert.match(localAssistant, /getTransactionOverview\(state\)\.filter\(tx =>/);
  assert.match(localAssistant, /txDate <= getTodayDateString\(\)/);
});


test('Smart Finance Assistant keeps unvalued legacy metal assets null and flags incomplete net worth', () => {
  const start = worker.indexOf('function utcDateString');
  const end = worker.indexOf('async function readAuthenticatedFinancialState', start);
  const context = {YufaInvestmentLedger:ledger};
  vm.runInNewContext(worker.slice(start, end), context);
  const result = context.buildAiFinancialContext({
    wallets:[
      {id:'cash',name:'Tunai',type:'cash',balance:1000},
      {id:'legacy-gold',name:'Emas lama',type:'investment',investmentMetal:'gold',investmentGrams:2,investmentPurity:999.9,investmentBuyPricePerGram:0}
    ],transactions:[]
  },'saldo dan investasi');
  assert.equal(result.netWorthComplete,false);
  assert.equal(result.netWorth,1000);
  assert.equal(result.wallets.find(wallet=>wallet.name==='Emas lama').balance,null);
  assert.equal(result.investments[0].currentValue,null);
  assert.equal(result.investments[0].costBasisKnown,false);
});

test('in-flight AI chat and parsing responses are discarded if the authenticated account changes', () => {
  const helperStart = html.indexOf('async function _assertSmartFinanceSessionUnchanged(');
  const chatStart = html.indexOf('async function submitSmartFinanceChat(');
  const parserStart = html.indexOf('async function analyzeSmartFinanceTransaction(');
  const panelStart = html.indexOf('function renderSmartPastePanel(');
  assert.ok(helperStart >= 0 && chatStart > helperStart && parserStart > chatStart && panelStart > parserStart);
  const helper = html.slice(helperStart, chatStart);
  const chat = html.slice(chatStart, parserStart);
  const parser = html.slice(parserStart, panelStart);
  assert.match(helper, /await _smartFinanceGetAuthenticatedSession\(expectedUserId\)/);
  assert.match(html, /const adapter = window\.YufaSupabaseCloudSessionAdapter/);
  assert.match(html, /latestSession\.user\?\.id/);
  assert.match(helper, /ACCOUNT_CHANGED_DURING_REQUEST/);
  assert.match(chat, /await _assertSmartFinanceSessionUnchanged\(currentUserId\)/);
  assert.match(chat, /_smartFinanceChat = \[\]/);
  assert.match(chat, /_smartPasteDrafts = \[\]/);
  assert.match(parser, /await _assertSmartFinanceSessionUnchanged\(authenticatedDraftUserId\)/);
  assert.match(parser, /_smartPasteDrafts = \[\]/);
  assert.match(parser, /Draft lama dibuang demi menjaga privasi/);
});


test('Smart Finance Assistant revalidates account identity before surfacing chat or parser errors', () => {
  const chatStart = html.indexOf('async function submitSmartFinanceChat(');
  const parserStart = html.indexOf('async function analyzeSmartFinanceTransaction(');
  const panelStart = html.indexOf('function renderSmartPastePanel(', parserStart);
  const chat = html.slice(chatStart, parserStart);
  const parser = html.slice(parserStart, panelStart);
  const chatCatch = chat.slice(chat.indexOf('} catch (error) {'));
  const parserCatch = parser.slice(parser.indexOf('} catch (error) {'));
  assert.ok(chatCatch.indexOf('_assertSmartFinanceSessionUnchanged(authenticatedUserId)') >= 0);
  assert.equal(chatCatch.includes('buildLocalSmartFinanceAnswer(message)'), false);
  assert.ok(chatCatch.includes('_smartFinanceFriendlyError'));
  assert.ok(parserCatch.indexOf('_assertSmartFinanceSessionUnchanged(authenticatedDraftUserId)') >= 0);
  assert.ok(parserCatch.indexOf('_assertSmartFinanceSessionUnchanged(authenticatedDraftUserId)') < parserCatch.indexOf('parseSmartPasteBatch(_smartPasteInput)'));
});


test('Smart Finance Assistant does not convert an ambiguous server parse error into a local expense draft', () => {
  const parserStart = html.indexOf('async function analyzeSmartFinanceTransaction(');
  const panelStart = html.indexOf('function renderSmartPastePanel(', parserStart);
  const parser = html.slice(parserStart, panelStart);
  assert.match(parser, /error\.code = result\.code \|\| 'PARSE_FAILED'/);
  assert.match(parser, /error\?\.code === 'AMBIGUOUS_TRANSACTION'/);
  const catchStart = parser.indexOf('} catch (error) {');
  const ambiguousGuard = parser.indexOf("error?.code === 'AMBIGUOUS_TRANSACTION'", catchStart);
  const localFallback = parser.indexOf('parseSmartPasteBatch(_smartPasteInput)', catchStart);
  assert.ok(catchStart >= 0 && ambiguousGuard > catchStart && localFallback > ambiguousGuard);
});


test('Smart Finance Assistant marks confirmed actions and Undo only after cloud revision confirmation', () => {
  const actionStart = html.indexOf('async function executeSmartFinanceProposedAction');
  const undoStart = html.indexOf('async function undoSmartFinanceAction', actionStart);
  const undoEnd = html.indexOf('function viewSmartFinanceAction', undoStart);
  assert.ok(actionStart >= 0 && undoStart > actionStart && undoEnd > undoStart);
  const actionSource = html.slice(actionStart, undoStart);
  const undoSource = html.slice(undoStart, undoEnd);
  assert.match(actionSource, /await cloudSyncBarrier\.promise/);
  assert.match(actionSource, /message\.actionCloudRevision=cloudCommit\.revision/);
  assert.match(actionSource, /_smartFinanceActionRecordUnchanged\(action\.kind,persistedRecord,record\)/);
  assert.match(undoSource, /await cloudSyncBarrier\.promise/);
  assert.match(undoSource, /message\.actionUndoCloudRevision=cloudCommit\.revision/);
  assert.match(undoSource, /const undoVerified=/);
});

test('Smart Finance Assistant waits for a verified cloud revision before confirming an action', async () => {
  const start = html.indexOf('function _smartFinanceCreateCloudSyncBarrier(');
  const end = html.indexOf('async function executeSmartFinanceProposedAction', start);
  assert.ok(start >= 0 && end > start, 'cloud confirmation barrier is defined before the action executor');
  const helperSource = html.slice(start, end);
  const listeners = new Map();
  const view = {
    YUFA_AUTH_SIGNED_IN: true,
    YUFA_AUTH_USER_ID: 'user-staging-a',
    YUFA_CLOUD_REVISION: 4,
    addEventListener: (name, callback) => listeners.set(name, callback),
    removeEventListener: name => listeners.delete(name),
    setTimeout,
    clearTimeout
  };
  const sandbox = { window: view, setTimeout, clearTimeout };
  vm.runInNewContext(helperSource + '\nthis.createBarrier = _smartFinanceCreateCloudSyncBarrier;', sandbox);

  const success = sandbox.createBarrier('user-staging-a', 4);
  listeners.get('yufa:cloud-sync-complete')({ detail: { ok: true, revision: 5 } });
  const saved = await success.promise;
  assert.equal(saved.ok, true);
  assert.equal(saved.revision, 5);

  const conflict = sandbox.createBarrier('user-staging-a', 5);
  listeners.get('yufa:cloud-sync-complete')({ detail: { ok: true, conflict: true, revision: 6 } });
  const conflicted = await conflict.promise;
  assert.equal(conflicted.ok, false);
  assert.equal(conflicted.code, 'REVISION_CONFLICT');

  const changedAccount = sandbox.createBarrier('user-staging-a', 5);
  view.YUFA_AUTH_USER_ID = 'user-staging-b';
  listeners.get('yufa:cloud-sync-complete')({ detail: { ok: true, revision: 7 } });
  const rejected = await changedAccount.promise;
  assert.equal(rejected.ok, false);
  assert.equal(rejected.code, 'ACCOUNT_CHANGED_DURING_REQUEST');
});

test('Smart Finance Assistant action cards require explicit confirmation and use the existing state mutation APIs', () => {
  for (const pattern of [
    /function renderSmartFinanceActionCard/,
    /data-sfa-action-confirm/,
    /data-sfa-action-cancel/,
    /data-sfa-action-view/,
    /data-sfa-action-undo/,
    /async function executeSmartFinanceProposedAction/,
    /createBudget\(/,
    /updateBudget\(/,
    /_smartFinanceCreateAgenda\(/,
    /createBill\(/,
    /createDream\(/,
    /smart-ai-debt-create/,
    /async function undoSmartFinanceAction/
  ]) assert.match(html, pattern);
});

test('Smart Finance Assistant intent classifier separates conversation, budget, ambiguity, transaction commands and draft confirmation', () => {
  const start = html.indexOf('function classifySmartFinanceInputIntent(');
  const end = html.indexOf('function submitUnifiedSmartFinanceInput(', start);
  assert.ok(start >= 0 && end > start);
  const context = {};
  vm.runInNewContext(html.slice(start, end) + '\nthis.classify = classifySmartFinanceInputIntent;', context);
  const cases = [
    ['Oalah, dari semua pengeluaran ya.', false, 'conversation'],
    ['Buatkan saya ringkasan pengeluaran bulan ini.', false, 'conversation'],
    ['Oh begitu.', false, 'conversation'],
    ['Berarti itu total semuanya?', false, 'conversation'],
    ['Kalau bulan depan bagaimana?', false, 'conversation'],
    ['Berapa total pengeluaran saya bulan ini?', false, 'conversation'],
    ['Bagaimana cara mengurangi pengeluaran?', false, 'conversation'],
    ['Apakah anggaran makan saya masih cukup?', false, 'budget_inquiry'],
    ['Kalau anggaran transportasi dinaikkan bagaimana?', false, 'budget_inquiry'],
    ['Catat pengeluaran makan Rp25.000.', false, 'transaction_command'],
    ['Catat pemasukan gaji Rp5.000.000.', false, 'transaction_command'],
    ['Catat transfer Rp100.000 dari BCA ke GoPay.', false, 'transaction_command'],
    ['Masukkan transaksi pembelian buku sebesar Rp75.000.', false, 'transaction_command'],
    ['Tadi saya beli sarapan Rp15.000.', false, 'transaction_command'],
    ['Rp50.000 untuk makan.', false, 'ambiguous'],
    ['Kenapa saya membeli buku Rp45.000?', false, 'conversation'],
    ['Bagaimana kalau saya membeli buku Rp45.000?', false, 'conversation'],
    ['Ya, simpan.', false, 'conversation'],
    ['Ya, simpan.', true, 'transaction_confirmation'],
    ['Konfirmasi transaksi.', true, 'transaction_confirmation'],
    ['Oke, paham.', true, 'conversation']
  ];
  for (const [message, hasDrafts, expected] of cases) {
    assert.equal(context.classify(message, hasDrafts), expected, message);
  }
});

test('budget and other domain management requests never enter transaction parsing', () => {
  const start = html.indexOf('function classifySmartFinanceInputIntent(');
  const end = html.indexOf('function submitUnifiedSmartFinanceInput(', start);
  assert.ok(start >= 0 && end > start);
  const context = {};
  vm.runInNewContext(html.slice(start, end) + '\nthis.classify = classifySmartFinanceInputIntent;', context);
  for (const message of [
    'Tambah anggaran makan Rp500.000.',
    'Buat jadwal kalender.',
    'Tambah tagihan listrik.',
    'Buat impian liburan.',
    'Catat utang kepada teman.'
  ]) assert.equal(context.classify(message, false), 'domain_action', message);
});

test('unified Smart Finance routing only parses clear transaction intent and confirms active drafts through the existing save handler', () => {
  const start = html.indexOf('function submitUnifiedSmartFinanceInput');
  const end = html.indexOf('function renderSmartPastePanel', start);
  assert.ok(start >= 0 && end > start);
  const handler = html.slice(start, end);
  assert.match(handler, /classifySmartFinanceInputIntent\(message,_smartPasteDrafts\.length>0\)/);
  assert.match(handler, /intent==="transaction_confirmation"/);
  assert.match(handler, /saveSmartPasteTransactions\(\)/);
  assert.match(handler, /intent==="transaction_command"/);
  assert.match(handler, /analyzeSmartFinanceTransaction\(\)/);
  assert.match(handler, /submitSmartFinanceChat\(message\)/);
  assert.doesNotMatch(handler, /looksLikeTransaction|lines\.length>1/);
});

test('Gemini assistant prompts preserve conversational context and reject implicit transaction intent in chat mode', () => {
  assert.match(worker, /Pertanyaan keuangan, diskusi, contextual follow-up, konfirmasi pemahaman/);
  assert.match(worker, /Nominal, nama dompet, kategori, atau kata seperti pengeluaran/);
  assert.match(worker, /pencatatan transaksi hanya ditangani jalur parser terpisah/);
  assert.match(worker, /Preserve conversational context/);
  assert.match(worker, /never generate transaction drafts or save transactions/);
});


test('Smart Finance Assistant uses the active Supabase session adapter and refreshes tokens before AI requests', () => {
  const start = html.indexOf('async function _fetchSmartFinanceAssistant(');
  const end = html.indexOf('function _smartFinanceActionLabel(', start);
  assert.ok(start >= 0 && end > start);
  const helper = html.slice(start, end);
  assert.ok(helper.includes('adapter.refreshCurrentSession(userId)'));
  assert.ok(helper.includes('await _smartFinanceGetAuthenticatedSession(userId)'));
  assert.match(helper,/credentials:\s*'same-origin'/);
  assert.ok(helper.includes('response.status === 401'));
  assert.ok(helper.includes("Authorization"));
  assert.match(html, /async function _smartFinanceGetAuthenticatedSession/);
  assert.match(html, /expiresAtMs <= Date\.now\(\) \+ 60000/);
  assert.match(html, /window\.YufaSupabaseCloudSessionAdapter/);
  assert.doesNotMatch(html, /window\.YufaSupabaseCloudAdapter\.(?:currentSession|refreshCurrentSession)/);
  assert.ok(html.includes("Sesi login Anda telah berakhir."));
  assert.ok(html.includes("_fetchSmartFinanceAssistant({mode:'assistant'"));
  assert.ok(html.includes("_fetchSmartFinanceAssistant({mode:'parse-transaction'"));
  assert.ok(html.includes('_fetchSmartFinanceAssistant({mode:"receipt-scan"'));
});

test('Smart Finance Assistant does not disguise Gemini chat errors as local AI answers', () => {
  const start = html.indexOf('async function submitSmartFinanceChat(');
  const end = html.indexOf('async function analyzeSmartFinanceTransaction(', start);
  const chat = html.slice(start, end);
  assert.ok(chat.includes('_smartFinanceFriendlyError'));
  assert.equal(chat.includes('buildLocalSmartFinanceAnswer(message)'), false);
  assert.equal(chat.includes("provider:'local'"), false);
});

test('Smart Finance Assistant camera and gallery are available from one plus menu', () => {
  assert.match(html, /id="sfa-attach-menu"/);
  assert.match(html, /id="sfa-attach-camera"/);
  assert.match(html, /id="sfa-attach-gallery"/);
  assert.match(html, /id="sfa-camera-file"[^>]*capture="environment"/);
  assert.match(html, /id="sfa-gallery-file"[^>]*accept="image\/\*"/);
  assert.doesNotMatch(html, /id="sfa-camera"/);
  assert.doesNotMatch(html, /id="sfa-gallery"/);
  assert.doesNotMatch(html, /id="sfa-scan-chip"/);
});

test('Smart Finance Assistant input has iOS-safe placeholder sizing and chat scrolling preserves reading position', () => {
  assert.ok(html.includes('#stage12-smart-paste #sfa-unified-input'));
  assert.ok(html.includes('min-height: 2.75rem'));
  assert.ok(html.includes('max-height: 7rem'));
  assert.ok(html.includes('line-height: 1.4'));
  assert.ok(html.includes('previousChatWasAtBottom'));
  assert.ok(html.includes('forceChatScroll || previousChatWasAtBottom'));
  assert.ok(html.includes('overscroll-behavior: contain'));
  assert.equal(html.includes('if (log) log.scrollTop = log.scrollHeight'), false);
});

test('Smart Finance Assistant displays receipt errors inline once and does not emit duplicate warning toasts', () => {
  const start = html.indexOf('async function scanSmartFinanceReceipt(');
  const end = html.indexOf('function submitUnifiedSmartFinanceInput(', start);
  const scan = html.slice(start, end);
  assert.ok(scan.includes('_smartFinanceFriendlyError'));
  assert.equal(scan.includes('showToast(_smartFinanceError'), false);
  assert.equal(scan.includes('AUTH_REQUIRED|UNAUTHORIZED|INTERNAL_ERROR'), false);
});

test('Smart Finance Assistant UI keeps information and privacy in the info panel and removes legacy clutter', () => {
  const panelStart = html.indexOf('const infoPanel = _smartFinanceInfoOpen');
  const panelEnd = html.indexOf('setSanitizedHTML(host', panelStart);
  assert.ok(panelStart >= 0 && panelEnd > panelStart);
  const infoPanel = html.slice(panelStart, panelEnd);
  assert.match(html, /id="sfa-info-toggle"/);
  assert.match(html, /id="sfa-collapse-toggle"/);
  assert.doesNotMatch(html, /Buka \/ tutup/);
  assert.doesNotMatch(html, /data-sfa-quick/);
  assert.doesNotMatch(html, /id="sfa-scan-chip"/);
  assert.match(infoPanel, /Tentang Smart Finance Assistant/);
  assert.match(infoPanel, /Google Gemini/);
  assert.match(html, /document\.body\.appendChild\(infoBackdrop\)/);
  assert.match(html, /new MutationObserver/);
  assert.match(html, /safe-area-inset-top/);
  assert.match(infoPanel, /PIN, kata sandi, CVV/);
  for (const capability of ['Tambah atau perbarui anggaran','Buat jadwal kalender','Tambah tagihan','Buat impian keuangan','Catat utang atau piutang']) {
    assert.ok(infoPanel.includes(capability), capability + ' must be documented in the info panel');
  }
  assert.match(html, /_smartFinanceReceiptScanActive\s*=\s*true/);
  assert.match(html, /_smartFinanceReceiptScanActive\s*=\s*false/);
  assert.match(html, /_smartFinanceReceiptProgress\|\|'Membaca struk…'/);
  assert.match(html, /Tulis pesan…/);
});


test('Smart Finance Assistant refreshes an expired Supabase session before returning an AI request token', async () => {
  const start = html.indexOf('async function _smartFinanceGetAuthenticatedSession(');
  const end = html.indexOf('async function _assertSmartFinanceSessionUnchanged(', start);
  assert.ok(start >= 0 && end > start);
  const source = html.slice(start, end);
  const context = {
    window: {
      YUFA_AUTH_USER_ID: '11111111-2222-4333-8444-555555555555',
      YUFA_AUTH_SIGNED_IN: true,
      YufaSupabaseCloudSessionAdapter: null
    },
    Date,
    _smartFinanceAuthRefreshFailure: error => error,
    _smartFinanceSessionExpiredError: () => Object.assign(new Error('expired'), {code:'SESSION_EXPIRED'})
  };
  vm.runInNewContext(source + '\nthis.getSession = _smartFinanceGetAuthenticatedSession;', context);
  const userId = '11111111-2222-4333-8444-555555555555';
  let refreshCalls = 0;
  context.window.YufaSupabaseCloudSessionAdapter = {
    currentSession: async () => ({user:{id:userId},access_token:'old-token',expires_at:1}),
    refreshCurrentSession: async expected => {
      refreshCalls += 1;
      assert.equal(expected,userId);
      return {user:{id:userId},access_token:'fresh-token',expires_at:Math.floor(Date.now()/1000)+3600};
    }
  };
  const session = await context.getSession(userId);
  assert.equal(session.access_token,'fresh-token');
  assert.equal(refreshCalls,1);
});

test('Smart Finance Assistant sends the active Bearer token and retries one expired-token 401 safely', async () => {
  const start = html.indexOf('function _smartFinanceRetryAfterMs(');
  const end = html.indexOf('function _smartFinanceActionLabel(', start);
  assert.ok(start >= 0 && end > start);
  const source = html.slice(start, end);
  const userId = '11111111-2222-4333-8444-555555555555';
  const calls = [];
  const context = {
    window: {YufaSupabaseCloudSessionAdapter: {
      refreshCurrentSession: async expected => {
        assert.equal(expected,userId);
        return {user:{id:userId},access_token:'rotated-session-token'};
      }
    }},
    _smartFinanceGetAuthenticatedSession: async expected => {
      assert.equal(expected,userId);
      return {user:{id:userId},access_token:'current-session-token'};
    },
    _smartFinanceAuthRefreshFailure: error => error,
    _smartFinanceSessionExpiredError: () => Object.assign(new Error('expired'),{code:'SESSION_EXPIRED'}),
    _smartFinanceRequestInFlight: false,
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: async (url,init) => {
      calls.push({url,method:init.method,credentials:init.credentials,cache:init.cache,authorization:init.headers.Authorization,body:init.body});
      return calls.length===1 ? new Response('',{status:401}) : Response.json({ok:true,provider:'gemini',answer:'Siap'});
    },
    Response,
    JSON,
    String
  };
  vm.runInNewContext(source + '\nthis.fetchAssistant = _fetchSmartFinanceAssistant;',context);
  const payload={mode:'assistant',question:'Cek'};
  const response=await context.fetchAssistant(payload,{user:{id:userId},access_token:'stale-token'});
  assert.equal(response.status,200);
  assert.equal(calls.length,2);
  assert.equal(calls[0].url,'/ai/assistant');
  assert.equal(calls[0].credentials,'same-origin');
  assert.equal(calls[0].cache,'no-store');
  assert.equal(calls[0].authorization,'Bearer current-session-token');
  assert.equal(calls[1].authorization,'Bearer rotated-session-token');
  assert.equal(calls[0].body,calls[1].body);
});


test('receipt duplicate detection compares normalized drafts with existing active transactions without blocking nonduplicates', () => {
  const start = html.indexOf('function detectSmartPasteDuplicates(');
  const end = html.indexOf('function parseSmartPasteBatch(', start);
  assert.ok(start >= 0 && end > start, 'duplicate detector source must exist');
  const detectorSource = html.slice(start, end);
  const state = {
    wallets: [{ id: 'cash', name: 'Cash' }, { id: 'bank', name: 'Bank' }],
    transactions: [{
      id: 'saved-receipt', date: '2026-12-08', type: 'expense', amount: 25000,
      walletId: 'cash', note: 'Warung Berkah · Makan siang · QRIS', status: 'completed'
    }]
  };
  const context = {
    _engineDateString(value) {
      const date = String(value || '').trim();
      return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '';
    },
    _engineTransactions(input) {
      const excluded = new Set(['void', 'voided', 'cancelled', 'canceled', 'deleted', 'rejected', 'pending']);
      const walletIds = new Set((input.wallets || []).map(wallet => String(wallet.id)));
      return (input.transactions || []).filter(tx =>
        !excluded.has(String(tx.status || '').toLowerCase()) &&
        tx.deleted !== true && tx.voided !== true && tx.isDeleted !== true &&
        walletIds.has(String(tx.walletId))
      );
    },
    getState: () => state
  };
  vm.runInNewContext(detectorSource + '\nglobalThis.detector = detectSmartPasteDuplicates;', context);
  const detect = context.detector;
  const sameReceipt = {
    date: '2026-12-08', type: 'expense', amount: 25000, walletId: 'cash',
    merchant: 'WARUNG BÉRKAH', note: 'Warung Berkah · Makan siang · QRIS'
  };
  const repeated = detect([sameReceipt], state)[0];
  assert.equal(repeated.duplicate, true);
  assert.equal(repeated.duplicateSource, 'saved-transaction');
  assert.equal(detect([{ ...sameReceipt, note: 'Warung Berkah · Item berbeda · QRIS' }], state)[0].duplicate, true);
  assert.equal(detect([{ ...sameReceipt, merchant: 'Kedai Berbeda', note: 'Kedai Berbeda · Makan siang · QRIS' }], state)[0].duplicate, false);
  assert.equal(detect([{ ...sameReceipt, amount: 26000 }], state)[0].duplicate, false);
  assert.equal(detect([{ ...sameReceipt, walletId: 'bank' }], state)[0].duplicate, false);
  assert.equal(detect([{ ...sameReceipt }, { ...sameReceipt }], { wallets: state.wallets, transactions: [] })[1].duplicate, true);
  const inactiveState = {
    wallets: state.wallets,
    transactions: ['pending', 'cancelled', 'void', 'deleted'].map((status, index) => ({
      ...state.transactions[0], id: 'inactive-' + index, status
    }))
  };
  assert.equal(detect([sameReceipt], inactiveState)[0].duplicate, false);
  const fingerprintState = {
    wallets: state.wallets,
    transactions: [{ ...state.transactions[0], receiptFingerprint: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }]
  };
  assert.equal(detect([{ ...sameReceipt, receiptFingerprint: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }], fingerprintState)[0].duplicate, true);
});


test('receipt metadata is bounded, validated, and retained across transaction edits', () => {
  const start = html.indexOf('function _normalizeSmartReceiptMetadata(');
  const end = html.indexOf('async function _fingerprintSmartReceiptFile(', start);
  assert.ok(start >= 0 && end > start);
  const source = html.slice(start, end);
  const context = {};
  vm.runInNewContext(source + '\nglobalThis.normalizeMetadata = _normalizeSmartReceiptMetadata;', context);
  const fingerprint = 'a'.repeat(64);
  const created = context.normalizeMetadata({
    merchant: '  Warung   Berkah  ',
    receiptFingerprint: fingerprint.toUpperCase()
  });
  assert.equal(created.merchant, 'Warung Berkah');
  assert.equal(created.receiptFingerprint, fingerprint);
  const edited = context.normalizeMetadata({ merchant: '', receiptFingerprint: '' }, created);
  assert.equal(edited.merchant, 'Warung Berkah');
  assert.equal(edited.receiptFingerprint, fingerprint);
  const invalid = context.normalizeMetadata({
    merchant: 'x'.repeat(160),
    receiptFingerprint: 'not-a-sha256'
  });
  assert.equal(invalid.merchant.length, 120);
  assert.equal(Object.hasOwn(invalid, 'receiptFingerprint'), false);
});

test('receipt file fingerprint is computed locally with SHA-256 and fails open when unavailable', async () => {
  const start = html.indexOf('async function _fingerprintSmartReceiptFile(');
  const end = html.indexOf('function detectSmartPasteDuplicates(', start);
  assert.ok(start >= 0 && end > start);
  const source = html.slice(start, end);
  const { webcrypto } = require('node:crypto');
  const context = { window: { crypto: webcrypto }, Uint8Array, Array, String };
  vm.runInNewContext(source + '\nglobalThis.fingerprintFile = _fingerprintSmartReceiptFile;', context);
  const bytes = Buffer.from('same original receipt bytes');
  const file = { arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
  const fingerprint = await context.fingerprintFile(file);
  assert.match(fingerprint, /^[a-f0-9]{64}$/);
  assert.equal(await context.fingerprintFile({ arrayBuffer: async () => { throw new Error('unavailable'); } }), '');
  const unavailable = { window: {}, Uint8Array, Array, String };
  vm.runInNewContext(source + '\nglobalThis.fingerprintFile = _fingerprintSmartReceiptFile;', unavailable);
  assert.equal(await unavailable.fingerprintFile(file), '');
});

test('receipt fingerprint and merchant are forwarded into the normal transaction mutation path', () => {
  assert.ok(html.includes('..._normalizeSmartReceiptMetadata(input,existing)'));
  assert.ok(html.includes('merchant:d.merchant, receiptFingerprint:d.receiptFingerprint'));
  assert.ok(html.includes('receiptFingerprint=await _fingerprintSmartReceiptFile(file)'));
});


test('Smart Finance Assistant retries a transient HTTP failure once with the same payload', async () => {
  const start = html.indexOf('function _smartFinanceRetryAfterMs(');
  const end = html.indexOf('function _smartFinanceActionLabel(',start);
  const source = html.slice(start,end);
  const userId = '11111111-2222-4333-8444-555555555555';
  const calls = [];
  const context = {
    window:{YufaSupabaseCloudSessionAdapter:{}},
    _smartFinanceRequestInFlight:false,
    _smartFinanceGetAuthenticatedSession:async expected=>({user:{id:expected||userId},access_token:'current-token'}),
    _smartFinanceSessionExpiredError:()=>Object.assign(new Error('expired'),{code:'SESSION_EXPIRED'}),
    _smartFinanceAuthRefreshFailure:error=>error,
    AbortController,setTimeout,clearTimeout,Response,JSON,String,
    fetch:async(url,init)=>{
      calls.push({url,body:init.body,signal:init.signal});
      return calls.length===1
        ? new Response(JSON.stringify({ok:false,code:'AI_UNAVAILABLE'}),{status:503})
        : Response.json({ok:true,provider:'gemini',answer:'Berhasil setelah retry'});
    }
  };
  vm.runInNewContext(source + '\nthis.fetchAssistant = _fetchSmartFinanceAssistant;',context);
  const response = await context.fetchAssistant({mode:'assistant',question:'Cek saldo'},{user:{id:userId},access_token:'old'});
  assert.equal(response.status,200);
  assert.equal(calls.length,2);
  assert.equal(calls[0].body,calls[1].body);
  assert.ok(calls[0].signal && typeof calls[0].signal.aborted==='boolean');
  assert.equal(context._smartFinanceRequestInFlight,false);
});

test('Smart Finance Assistant respects a long Retry-After and does not retry 429 early', async () => {
  const start = html.indexOf('function _smartFinanceRetryAfterMs(');
  const end = html.indexOf('function _smartFinanceActionLabel(',start);
  const source = html.slice(start,end);
  const userId = '11111111-2222-4333-8444-555555555555';
  let calls = 0;
  const context = {
    window:{YufaSupabaseCloudSessionAdapter:{}},
    _smartFinanceRequestInFlight:false,
    _smartFinanceGetAuthenticatedSession:async expected=>({user:{id:expected||userId},access_token:'current-token'}),
    _smartFinanceSessionExpiredError:()=>Object.assign(new Error('expired'),{code:'SESSION_EXPIRED'}),
    _smartFinanceAuthRefreshFailure:error=>error,
    AbortController,setTimeout,clearTimeout,Response,JSON,String,
    fetch:async()=>{calls+=1;return new Response(JSON.stringify({ok:false,code:'RATE_LIMITED'}),{status:429,headers:{'Retry-After':'30'}});}
  };
  vm.runInNewContext(source + '\nthis.fetchAssistant = _fetchSmartFinanceAssistant;',context);
  const response = await context.fetchAssistant({mode:'assistant',question:'Cek saldo'},{user:{id:userId},access_token:'old'});
  assert.equal(response.status,429);
  assert.equal(response.headers.get('Retry-After'),'30');
  assert.equal(calls,1);
});

test('Smart Finance Assistant blocks duplicate in-flight submissions at the request boundary', async () => {
  const start = html.indexOf('function _smartFinanceRetryAfterMs(');
  const end = html.indexOf('function _smartFinanceActionLabel(',start);
  const source = html.slice(start,end);
  const userId = '11111111-2222-4333-8444-555555555555';
  let resolveFetch;
  let started = false;
  const context = {
    window:{YufaSupabaseCloudSessionAdapter:{}},
    _smartFinanceRequestInFlight:false,
    _smartFinanceGetAuthenticatedSession:async expected=>({user:{id:expected||userId},access_token:'current-token'}),
    _smartFinanceSessionExpiredError:()=>Object.assign(new Error('expired'),{code:'SESSION_EXPIRED'}),
    _smartFinanceAuthRefreshFailure:error=>error,
    AbortController,setTimeout,clearTimeout,Response,JSON,String,
    fetch:async()=>{started=true;return new Promise(resolve=>{resolveFetch=resolve;});}
  };
  vm.runInNewContext(source + '\nthis.fetchAssistant = _fetchSmartFinanceAssistant;',context);
  const first = context.fetchAssistant({mode:'assistant',question:'Cek saldo'},{user:{id:userId},access_token:'old'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(started,true);
  await assert.rejects(context.fetchAssistant({mode:'assistant',question:'Cek saldo'},{user:{id:userId},access_token:'old'}),
    error=>error && error.code==='AI_REQUEST_IN_PROGRESS');
  resolveFetch(Response.json({ok:true,provider:'gemini',answer:'Selesai'}));
  await first;
  assert.equal(context._smartFinanceRequestInFlight,false);
});

test('receipt preprocessing preserves aspect ratio and alpha while adapting quality and dimensions', async () => {
  const start = html.indexOf('async function compressSmartReceiptImage(file, onProgress)');
  const end = html.indexOf('async function scanSmartFinanceReceipt(',start);
  assert.ok(start >= 0 && end > start);
  const source = html.slice(start,end);
  const file = {name:'receipt.png',type:'image/png',size:8*1024*1024};
  let bitmapOptions = null;
  let closed = false;
  let alpha = false;
  const canvas = {
    width:0,height:0,
    getContext(type,options){alpha=options.alpha;return {clearRect(){},drawImage(){}};},
    toBlob(callback,type,quality){
      const ratio=(this.width*this.height)/(2000*1500);
      const size=Math.round(600000*quality*ratio);
      callback(new Blob([new Uint8Array(size)],{type:'image/webp'}));
    }
  };
  class FakeReader {
    readAsDataURL(blob){this.result='data:'+blob.type+';base64,'+'a'.repeat(Math.ceil(blob.size*4/3));this.onload();}
  }
  const context = {
    createImageBitmap:async(input,options)=>{bitmapOptions=options;return {width:4000,height:3000,close(){closed=true;}};},
    document:{createElement:()=>canvas},
    FileReader:FakeReader,Blob,Uint8Array,
    _fingerprintSmartReceiptFile:async()=> 'sha256-local-fingerprint'
  };
  vm.runInNewContext(source + '\nthis.compress = compressSmartReceiptImage;',context);
  const result = await context.compress(file);
  assert.equal(result.mimeType,'image/webp');
  assert.equal(result.width,1700);
  assert.equal(result.height,1275);
  assert.equal(result.width/result.height,4/3);
  assert.equal(alpha,true);
  assert.equal(bitmapOptions.imageOrientation,'from-image');
  assert.equal(closed,true);
  assert.ok(result.size<=400*1024);
  assert.ok(result.data.length<=560000);
  assert.equal(result.receiptFingerprint,'sha256-local-fingerprint');
  assert.equal(file.size,8*1024*1024);
});

test('unsupported HEIC decoding gives a safe format fallback and releases the object URL', async () => {
  const start = html.indexOf('async function compressSmartReceiptImage(file, onProgress)');
  const end = html.indexOf('async function scanSmartFinanceReceipt(',start);
  const source = html.slice(start,end);
  let revoked = false;
  class FakeImage {
    set src(value){if(this.onerror)this.onerror(new Error('unsupported'));}
  }
  const context = {
    createImageBitmap:async()=>{throw new Error('decoder unavailable');},
    URL:{createObjectURL:()=> 'blob:heic',revokeObjectURL:()=>{revoked=true;}},
    Image:FakeImage
  };
  vm.runInNewContext(source + '\nthis.compress = compressSmartReceiptImage;',context);
  await assert.rejects(context.compress({name:'receipt.heic',type:'image/heic',size:1024}),/HEIC\/HEIF/);
  assert.equal(revoked,true);
});

test('failed Smart Finance inputs remain available through explicit manual retry controls', () => {
  assert.match(html,/id="sfa-chat-retry"/);
  assert.match(html,/id="sfa-receipt-retry"/);
  assert.match(html,/submitSmartFinanceChat\(message,\{retry:true\}\)/);
  assert.match(html,/scanSmartFinanceReceipt\(file,\{retry:true\}\)/);
  assert.match(html,/_smartFinanceLastReceiptPayload = compressed/);
  assert.match(html,/_smartFinanceLastFailedChatMessage = message/);
});

test('Smart Finance Assistant request wait is bounded and timed-out requests are not retried automatically', () => {
  const start = html.indexOf('async function _fetchSmartFinanceAssistant(');
  const end = html.indexOf('function _smartFinanceActionLabel(', start);
  assert.ok(start >= 0 && end > start);
  const helper = html.slice(start, end);
  assert.ok(helper.includes("requestTimeoutMs = payload?.mode === 'receipt-scan' ? 40000 : 22000"));
  assert.ok(helper.includes("},requestTimeoutMs);"));
  assert.ok(helper.includes("Promise.race([response.text(),timeoutPromise])"));
  assert.match(helper,/const retryable = allowAutomaticRetry && !timedOut/);
  assert.doesNotMatch(helper,/const retryable = \(!timedOut \|\| !!controller\)/);
});

test('Smart Finance Assistant information sheet respects iOS top and bottom safe areas', () => {
  const start = html.indexOf('const infoPanel = _smartFinanceInfoOpen');
  const end = html.indexOf('setSanitizedHTML(host',start);
  assert.ok(start >= 0 && end > start);
  const panel = html.slice(start,end);
  assert.match(panel,/pt-\[env\(safe-area-inset-top\)\]/);
  assert.match(panel,/pb-\[max\(0\.75rem,env\(safe-area-inset-bottom\)\)\]/);
  assert.match(panel,/max-h-\[calc\(100dvh-env\(safe-area-inset-top\)-env\(safe-area-inset-bottom\)-1\.5rem\)\]/);
  assert.match(panel,/id="sfa-info-close"/);
});
test('Smart Finance Assistant header controls align with the top of the title block', () => {
  const start = html.indexOf('<header class="flex items-start justify-between gap-3">');
  const end = html.indexOf('</header>', start);
  assert.ok(start >= 0 && end > start);
  const header = html.slice(start, end);
  assert.match(header, /id="sfa-info-toggle"/);
  assert.match(header, /id="sfa-collapse-toggle"/);
});


test('failed receipt attachment can be explicitly removed so another photo can be selected', () => {
  assert.match(html, /id="sfa-receipt-remove"/);
  assert.match(html, /aria-label="Hapus foto terlampir"/);
  assert.match(html, /_smartFinanceLastReceiptFile=null;\s*_smartFinanceLastReceiptPayload=null;\s*_smartFinanceReceiptPreview='';\s*_smartFinanceError='';/);
  assert.match(html, /sfa-receipt-remove[\s\S]*?renderSmartPastePanel\(\);/);
  assert.match(html, /_smartFinanceLastReceiptFile \? '<div class="flex items-center gap-2 rounded-xl border/);
  assert.match(html, /Foto tetap bisa dihapus atau diganti/);
});


test('a draft can be cancelled by ID without changing sibling drafts or their linked receipt history', () => {
  assert.match(html, /source:"receipt-scan"/);
  assert.match(html, /receiptDraftIds/);
  assert.match(html, /data-smart-dismiss/);
  const start = html.indexOf('function dismissSmartPasteDraft(draftId)');
  const end = html.indexOf('function submitUnifiedSmartFinanceInput(', start);
  assert.ok(start >= 0 && end > start);
  const source = html.slice(start, end);
  const drafts = [
    { id: 'receipt-a', source: 'receipt-scan' },
    { id: 'receipt-b', source: 'receipt-scan' },
    { id: 'chat-c', source: 'smart-paste' }
  ];
  const chat = [
    { role: 'assistant', receiptDraftIds: ['receipt-a','receipt-b'], receiptDraftId: null, content: 'Dua struk berhasil diproses' },
    { role: 'assistant', content: 'Catatan AI biasa' }
  ];
  let renders = 0;
  const context = {
    _smartPasteDrafts: drafts,
    _smartFinanceChat: chat,
    _smartFinanceError: 'old error',
    renderSmartPastePanel: () => { renders += 1; }
  };
  vm.runInNewContext(source + '\nthis.dismiss = dismissSmartPasteDraft;', context);
  context.dismiss('receipt-a');
  assert.deepEqual(Array.from(context._smartPasteDrafts, item => item.id), ['receipt-b','chat-c']);
  assert.deepEqual(Array.from(context._smartFinanceChat[0].receiptDraftIds), ['receipt-b']);
  assert.equal(context._smartFinanceChat[0].receiptDraftId, 'receipt-b');
  context.dismiss('chat-c');
  assert.deepEqual(Array.from(context._smartPasteDrafts, item => item.id), ['receipt-b']);
  assert.equal(context._smartFinanceChat.length, 2, 'manual Chat cancellation does not delete receipt history');
  assert.equal(context._smartFinanceError, '');
  assert.equal(renders, 2);
});


test('Smart Paste splits natural Indonesian narrative transactions and preserves dates within each sentence chain', () => {
  const start = html.indexOf('function normalizeSmartPasteInput(');
  const end = html.indexOf('function getSmartPasteSummary(', start);
  assert.ok(start >= 0 && end > start);
  const parserSource = html.slice(start, end);
  const state = { wallets: [{ id: 'cash', name: 'Tunai' }, { id: 'bank', name: 'Bank' }], customCategories: [], transactions: [] };
  let generatedId = 0;
  const context = {
    SMART_PASTE_LIMIT: 50000,
    INDONESIAN_MONTHS: ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'],
    TRANSACTION_CATEGORIES: {
      income: ['Gaji & Upah','Bonus & Tunjangan','Usaha & Freelance','Investasi & Dividen','Hadiah & Pemberian','Lainnya'],
      expense: ['Pendidikan','Makanan & Minuman','Transportasi','Belanja & Kebutuhan','Tagihan & Langganan','Hiburan & Nongkrong','Kesehatan & Lainnya','Lainnya']
    },
    CATEGORY_META: {}, MAX_SAFE_FINANCIAL_AMOUNT: 1000000000000,
    getState: () => state, generateId: prefix => prefix + '-' + (++generatedId),
    parseLocalDate: value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? new Date(String(value) + 'T00:00:00Z') : null,
    _engineDateString: value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? String(value) : '',
    _engineTransactions: input => input.transactions || []
  };
  vm.runInNewContext(parserSource + '\nthis.parseBatch = parseSmartPasteBatch;', context);
  const today = new Date();
  const dateString = value => `${value.getFullYear()}-${String(value.getMonth()+1).padStart(2,'0')}-${String(value.getDate()).padStart(2,'0')}`;
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate()-1);
  const conversational = context.parseBatch(
    'Tadi pagi saya beli sarapan Rp15.000, kemudian naik ojek Rp12.000. Siangnya saya membeli buku seharga Rp45.000. Sore tadi saya menerima uang Rp100.000 dari hasil pekerjaan freelance.',
    state
  );
  assert.equal(conversational.length, 4);
  assert.deepEqual(Array.from(conversational, draft => draft.amount), [15000,12000,45000,100000]);
  assert.deepEqual(Array.from(conversational, draft => draft.type), ['expense','expense','expense','income']);
  assert.deepEqual(Array.from(conversational, draft => draft.category), ['Makanan & Minuman','Transportasi','Pendidikan','Usaha & Freelance']);
  assert.ok(conversational.every(draft => draft.walletId === '' && draft.toWalletId === ''));

  const dated = context.parseBatch(
    'Kemarin saya membeli pulsa Rp20.000 dan makan siang Rp17.000. Hari ini saya membeli alat tulis Rp13.000 dan mendapatkan pemasukan Rp75.000 dari pekerjaan desain.',
    state
  );
  assert.equal(dated.length, 4);
  assert.deepEqual(Array.from(dated, draft => draft.amount), [20000,17000,13000,75000]);
  assert.deepEqual(Array.from(dated, draft => draft.date), [dateString(yesterday),dateString(yesterday),dateString(today),dateString(today)]);
  assert.deepEqual(Array.from(dated, draft => draft.category), ['Tagihan & Langganan','Makanan & Minuman','Pendidikan','Usaha & Freelance']);
  assert.ok(dated.every(draft => draft.walletId === '' && draft.toWalletId === ''));
});

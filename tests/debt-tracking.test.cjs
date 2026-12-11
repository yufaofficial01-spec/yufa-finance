'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
test('debt page is routed from Menu and its collection is cloud-state normalized',()=>{
 assert.match(source,/'debts'/);assert.match(source,/debts: Object\.freeze\(\[\]\)/);assert.match(source,/collectionKeys = \[[^\]]*'debts'/);assert.match(source,/data-yufa-menu="debts"/);assert.match(source,/navigateToPage\('debts'\)/);assert.match(source,/page === 'debts'\) renderDebtPage/);
});
test('debt and receivable records support editing, deletion, partial payments and history',()=>{
 for(const s of ['receivable','payable','counterparty','dueDate','payments','data-debt-edit','data-debt-delete','data-debt-pay','Riwayat pembayaran'])assert.ok(source.includes(s),s);
 assert.match(source,/amount\s*>\s*_debtRemaining\(record\)/);assert.match(source,/amount\s*<\s*paid/);assert.match(source,/tidak mengubah saldo dompet/);\n assert.match(source,/function _debtCurrencyCode\(record\)/);assert.match(source,/currencyCode:currency/);assert.match(source,/_groupAmountsByCurrency\(/);assert.match(source,/_parseLocalizedMoneyInput\(/);
});
test('debt calculations correctly handle partial payment and remaining amount',()=>{
 const a=source.indexOf('    function _debtPaid('),b=source.indexOf('    function _debtState(',a);assert.ok(a>=0&&b>a);
 const code=source.slice(a,b);const ctx={Math,Number,Array};
 vm.runInNewContext(code+'\nthis.p=_debtPaid;this.r=_debtRemaining;',ctx);
 const record={amount:100000,payments:[{amount:25000},{amount:15000}]};
 assert.equal(ctx.p(record),40000);assert.equal(ctx.r(record),60000);
});

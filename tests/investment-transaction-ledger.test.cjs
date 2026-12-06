'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ledger = require('../investment-transaction-ledger.js');

test('preserves legacy investment inventory as opening grams and weighted basis', () => {
  const result = ledger.calculate({id:'gold',type:'investment',investmentMetal:'gold',
    investmentGrams:2,investmentBuyPricePerGram:2000000}, []);
  assert.equal(result.grams,2);
  assert.equal(result.averageBuyPricePerGram,2000000);
  assert.equal(result.remainingCostBasis,4000000);
});

test('recalculates weighted average for buys and realized P/L for partial sale', () => {
  const wallet = {id:'gold',type:'investment',investmentMetal:'gold',investmentGrams:2,
    investmentBuyPricePerGram:2000000};
  const tx = [
    {id:'buy',date:'2026-12-02',walletId:'gold',type:'income',
      investmentAsset:{metal:'gold',action:'buy',grams:1,pricePerGram:2500000,totalPrice:2500000}},
    {id:'sell',date:'2026-12-03',walletId:'gold',type:'expense',
      investmentAsset:{metal:'gold',action:'sell',grams:1,pricePerGram:2700000,totalPrice:2700000}}
  ];
  const result = ledger.calculate(wallet,tx);
  assert.equal(result.grams,2);
  assert.equal(result.averageBuyPricePerGram,2166666.66666667);
  assert.equal(result.realizedProfitLoss,533333.33333333);
  assert.ok(Math.abs(result.audits[1].realizedProfitLossPercent - 24.615384615384617) < 1e-9);
});

test('rejects sales exceeding available grams without NaN or Infinity', () => {
  const result = ledger.calculate({id:'silver',type:'investment',investmentMetal:'silver',
    investmentGrams:0.5,investmentBuyPricePerGram:0}, [
    {id:'sell',walletId:'silver',type:'expense',
      investmentAsset:{metal:'silver',action:'sell',grams:1,pricePerGram:10000,totalPrice:10000}}
  ]);
  assert.equal(result.grams,0.5);
  assert.equal(result.audits[0].valid,false);
  assert.equal(result.audits[0].reason,'insufficient-grams');
  assert.equal(Number.isFinite(result.realizedProfitLoss),true);
});

test('sale preview safely handles legacy zero purchase basis', () => {
  const result = ledger.previewSale({investmentGrams:1,investmentBuyPricePerGram:0},0.25,3000000);
  assert.equal(result.valid,true);
  assert.equal(result.realizedProfitLoss,null);
  assert.equal(result.realizedProfitLossPercent,null);
  assert.match(result.note,/Modal awal/);
});

test('combines wallet, transfer direction, type and search filters', () => {
  const tx = [
    {id:'a',type:'income',walletId:'bank',note:'gaji'},
    {id:'b',type:'transfer',fromWalletId:'bank',toWalletId:'cash',note:'pindah'},
    {id:'c',type:'expense',walletId:'cash',note:'kopi'}
  ];
  assert.deepEqual(ledger.filterTransactions(tx,{walletId:'bank',type:'all'}).map(x=>x.id),['a','b']);
  assert.deepEqual(ledger.filterTransactions(tx,{walletId:'bank',type:'transfer'}).map(x=>x.id),['b']);
  assert.deepEqual(ledger.filterTransactions(tx,{walletId:'bank',query:'gaji'}).map(x=>x.id),['a']);
});

test('tracks investment ownership separately from the cash settlement wallet', () => {
  const transactions = [
    {id:'buy-gold',date:'2026-12-01',type:'expense',walletId:'bank',
      investmentWalletId:'gold',investmentAsset:{metal:'gold',action:'buy',grams:1,pricePerGram:2000000,totalPrice:2000000}},
    {id:'sell-gold',date:'2026-12-02',type:'income',walletId:'cash',
      investmentWalletId:'gold',investmentAsset:{metal:'gold',action:'sell',grams:0.25,pricePerGram:2200000,totalPrice:550000}}
  ];
  const wallets = [{id:'bank',name:'Bank'},{id:'cash',name:'Tunai'},{id:'gold',name:'Emas Aa'}];
  assert.equal(ledger.calculate({id:'gold',type:'investment',investmentMetal:'gold',investmentGrams:0,investmentBuyPricePerGram:0},transactions).grams,0.75);
  assert.deepEqual(ledger.filterTransactions(transactions,{walletId:'gold'}).map(x=>x.id),['buy-gold','sell-gold']);
  assert.deepEqual(ledger.filterTransactions(transactions,{walletId:'bank',type:'expense'}).map(x=>x.id),['buy-gold']);
  assert.deepEqual(ledger.filterTransactions(transactions,{walletId:'cash',type:'income'}).map(x=>x.id),['sell-gold']);
  assert.deepEqual(ledger.filterTransactions(transactions,{walletId:'gold',type:'expense',query:'emas aa',wallets}).map(x=>x.id),['buy-gold']);
});

test('never invents a cost basis for legacy grams when the old basis is missing', () => {
  const wallet = {id:'legacy-gold',type:'investment',investmentMetal:'gold',investmentGrams:2,investmentBuyPricePerGram:0};
  const transactions = [
    {id:'new-buy',date:'2026-12-01',walletId:'cash',investmentWalletId:'legacy-gold',type:'expense',
      investmentAsset:{metal:'gold',action:'buy',grams:1,pricePerGram:2500000,totalPrice:2500000}},
    {id:'partial-sale',date:'2026-12-02',walletId:'cash',investmentWalletId:'legacy-gold',type:'income',
      investmentAsset:{metal:'gold',action:'sell',grams:0.5,pricePerGram:2700000,totalPrice:1350000}}
  ];
  const result = ledger.calculate(wallet,transactions);
  assert.equal(result.grams,2.5);
  assert.equal(result.costBasisKnown,false);
  assert.equal(result.averageBuyPricePerGram,null);
  assert.equal(result.remainingCostBasis,null);
  assert.equal(result.realizedProfitLoss,null);
  assert.equal(result.audits[1].realizedProfitLoss,null);
});

test('weighted-average replay handles full liquidation, repurchase, and out-of-order input', () => {
  const wallet = {id:'gold-replay',type:'investment',investmentMetal:'gold',
    investmentGrams:1,investmentBuyPricePerGram:100};
  const transactions = [
    {id:'rebuy',date:'2026-12-05',walletId:'cash',investmentWalletId:'gold-replay',
      type:'expense',investmentAsset:{metal:'gold',action:'buy',grams:0.25,pricePerGram:180,totalPrice:45}},
    {id:'liquidate-rest',date:'2026-12-04',walletId:'cash',investmentWalletId:'gold-replay',
      type:'income',investmentAsset:{metal:'gold',action:'sell',grams:0.5,pricePerGram:160,totalPrice:80}},
    {id:'partial-sale',date:'2026-12-03',walletId:'cash',investmentWalletId:'gold-replay',
      type:'income',investmentAsset:{metal:'gold',action:'sell',grams:1.5,pricePerGram:300,totalPrice:450}},
    {id:'second-buy',date:'2026-12-02',walletId:'cash',investmentWalletId:'gold-replay',
      type:'expense',investmentAsset:{metal:'gold',action:'buy',grams:1,pricePerGram:200,totalPrice:200}}
  ];
  const result = ledger.calculate(wallet,transactions);
  assert.deepEqual(result.audits.map(row=>row.transactionId),[
    'second-buy','partial-sale','liquidate-rest','rebuy'
  ]);
  assert.equal(result.grams,0.25);
  assert.equal(result.averageBuyPricePerGram,180);
  assert.equal(result.remainingCostBasis,45);
  assert.equal(result.realizedProfitLoss,230);

  // Removing an earlier purchase replays the ledger and makes the later sale invalid.
  const afterDelete = ledger.calculate(wallet,transactions.filter(row=>row.id!=='second-buy'));
  const sale = afterDelete.audits.find(row=>row.transactionId==='partial-sale');
  assert.equal(sale.valid,false);
  assert.equal(sale.reason,'insufficient-grams');
});

test('ledger and wallet filters exclude every non-financial transaction status consistently', () => {
  const wallet = {id:'silver-status',type:'investment',investmentMetal:'silver',
    investmentGrams:0,investmentBuyPricePerGram:0};
  const excluded = [
    ['pending',{status:'pending'}],
    ['cancelled',{status:'Cancelled'}],
    ['canceled',{status:'CANCELED'}],
    ['void',{status:'VOID'}],
    ['voided',{status:'voided'}],
    ['deleted-status',{status:'deleted'}],
    ['rejected',{status:'rejected'}],
    ['deleted-flag',{deleted:true}],
    ['is-deleted-flag',{isDeleted:true}],
    ['voided-flag',{voided:true}]
  ];
  const rows = [
    {id:'active',date:'2026-12-01',walletId:'cash',investmentWalletId:wallet.id,
      type:'expense',investmentAsset:{metal:'silver',action:'buy',grams:1,pricePerGram:100,totalPrice:100}},
    ...excluded.map(([id,extra])=>({
      id,date:'2026-12-02',walletId:'cash',investmentWalletId:wallet.id,
      type:'expense',investmentAsset:{metal:'silver',action:'buy',grams:1,pricePerGram:100,totalPrice:100},
      ...extra
    }))
  ];
  const result = ledger.calculate(wallet,rows);
  assert.equal(result.grams,1);
  assert.deepEqual(result.audits.map(row=>row.transactionId),['active']);
  assert.deepEqual(ledger.filterTransactions(rows,{walletId:wallet.id}).map(row=>row.id),['active']);
});

test('transfer destination wallet filter returns one transfer record and supports source/destination names', () => {
  const transfer = {
    id:'transfer-one',type:'transfer',amount:250000,
    from_wallet_id:'source-wallet',destinationWalletId:'destination-wallet',
    note:'Pindah tabungan'
  };
  const wallets = [
    {id:'source-wallet',name:'Dompet Sumber'},
    {id:'destination-wallet',name:'Dompet Tujuan'}
  ];
  assert.deepEqual(ledger.filterTransactions([transfer],{
    walletId:'destination-wallet',type:'transfer'
  }).map(row=>row.id),['transfer-one']);
  assert.deepEqual(ledger.filterTransactions([transfer],{
    walletId:'source-wallet',query:'dompet sumber',wallets
  }).map(row=>row.id),['transfer-one']);
});


test('cost basis and realized proceeds reconcile to settled Rupiah totals after unit-price rounding', () => {
  const wallet = {id:'silver-rounding',type:'investment',investmentMetal:'silver',
    investmentGrams:0,investmentBuyPricePerGram:0};
  const result = ledger.calculate(wallet,[
    {id:'buy-rounded',date:'2026-12-01',walletId:'cash',investmentWalletId:wallet.id,
      type:'expense',amount:37037,
      investmentAsset:{metal:'silver',action:'buy',grams:0.3,pricePerGram:123456.78,totalPrice:37037}},
    {id:'sell-rounded',date:'2026-12-02',walletId:'cash',investmentWalletId:wallet.id,
      type:'income',amount:14000,
      investmentAsset:{metal:'silver',action:'sell',grams:0.1,pricePerGram:140000,totalPrice:14000}}
  ]);
  assert.equal(result.grams,0.2);
  assert.equal(result.remainingCostBasis,24691.33333333);
  assert.equal(result.realizedProfitLoss,1654.33333333);
  assert.equal(result.audits[0].transactionValue,37037);
  assert.equal(result.audits[1].transactionValue,14000);
});

test('ledger marks materially inconsistent unit price and transaction total as invalid', () => {
  const result = ledger.calculate({id:'gold-mismatch',type:'investment',investmentMetal:'gold',
    investmentGrams:0,investmentBuyPricePerGram:0},[
    {id:'mismatch',date:'2026-12-01',walletId:'cash',investmentWalletId:'gold-mismatch',
      type:'expense',investmentAsset:{metal:'gold',action:'buy',grams:1,pricePerGram:1000,totalPrice:10000}}
  ]);
  assert.equal(result.grams,0);
  assert.equal(result.audits[0].valid,false);
  assert.equal(result.audits[0].reason,'invalid-asset-values');
});

test('capitalizes purchase fees and deducts sale fees from net proceeds and realized P/L', () => {
  const wallet = {id:'gold-fees',type:'investment',investmentMetal:'gold',
    investmentGrams:0,investmentBuyPricePerGram:0};
  const result = ledger.calculate(wallet,[
    {id:'buy-fee',date:'2026-12-01',walletId:'cash',investmentWalletId:wallet.id,
      type:'expense',amount:1100,
      investmentAsset:{metal:'gold',action:'buy',grams:1,pricePerGram:1000,totalPrice:1000,feeAmount:100}},
    {id:'sell-fee',date:'2026-12-02',walletId:'cash',investmentWalletId:wallet.id,
      type:'income',amount:650,
      investmentAsset:{metal:'gold',action:'sell',grams:0.5,pricePerGram:1400,totalPrice:700,feeAmount:50}}
  ]);
  assert.equal(result.grams,0.5);
  assert.equal(result.remainingCostBasis,550);
  assert.equal(result.averageBuyPricePerGram,1100);
  assert.equal(result.realizedProfitLoss,100);
  assert.equal(result.audits[0].transactionValue,1100);
  assert.equal(result.audits[0].grossTransactionValue,1000);
  assert.equal(result.audits[0].feeAmount,100);
  assert.equal(result.audits[1].transactionValue,650);
  assert.equal(result.audits[1].grossTransactionValue,700);
  assert.equal(result.audits[1].feeAmount,50);
});

test('sale preview deducts transaction fee before estimating realized profit or loss', () => {
  const result = ledger.previewSale({investmentGrams:2,investmentBuyPricePerGram:100},1,150,10);
  assert.equal(result.valid,true);
  assert.equal(result.grossProceeds,150);
  assert.equal(result.feeAmount,10);
  assert.equal(result.netProceeds,140);
  assert.equal(result.realizedProfitLoss,40);
  assert.equal(ledger.previewSale({investmentGrams:2,investmentBuyPricePerGram:100},1,150,150).valid,false);
});


test('rejects investment ledger rows whose cash settlement does not reconcile with gross value and fee', () => {
  const wallet = {id:'gold-cash-mismatch',type:'investment',investmentMetal:'gold',
    investmentGrams:0,investmentBuyPricePerGram:0};
  const result = ledger.calculate(wallet,[{
    id:'bad-buy',date:'2026-12-01',walletId:'cash',investmentWalletId:wallet.id,
    type:'expense',amount:1050,
    investmentAsset:{metal:'gold',action:'buy',grams:1,pricePerGram:1000,totalPrice:1000,feeAmount:100}
  }]);
  assert.equal(result.grams,0);
  assert.equal(result.audits[0].valid,false);
  assert.equal(result.audits[0].reason,'invalid-asset-values');
});

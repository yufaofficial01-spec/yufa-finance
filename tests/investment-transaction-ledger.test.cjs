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

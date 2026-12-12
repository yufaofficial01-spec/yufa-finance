'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const source=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');

function extract(name,nextName){
  const start=source.indexOf('    function '+name+'(');
  const end=source.indexOf('    function '+nextName+'(',start+10);
  assert.ok(start>=0&&end>start,'source functions exist: '+name+' -> '+nextName);
  return source.slice(start,end);
}
function harness(){
  const sandbox={
    Date,Map,Set,Array,Object,String,Number,Math,
    _isPlainObject:value=>!!value&&typeof value==='object'&&!Array.isArray(value),
    _engineOptions:(input={},options={})=>({...input,...options}),
    _engineState:input=>input&&input.state?input.state:(input||{}),
    _engineDateString:value=>{const date=String(value||'');return /^\d{4}-\d{2}-\d{2}$/.test(date)?date:null;},
    _engineMonthString:value=>String(value||'').slice(0,7),
    _engineTransactions:(state,predicate=()=>true)=>(Array.isArray(state?.transactions)?state.transactions:[]).filter(predicate),
    _engineAmount:(value,fallback=0)=>Number.isFinite(Number(value))?Number(value):fallback,
    _engineDaysInMonth:month=>new Date(Number(month.slice(0,4)),Number(month.slice(5,7)),0).getDate(),
    _reportingCurrency:state=>String(state?.settings?.reportingCurrency||state?.settings?.accountBaseCurrency||state?.settings?.currency||'IDR').toUpperCase(),
    _chartsReportingCurrency:state=>String(state?.settings?.reportingCurrency||state?.settings?.accountBaseCurrency||state?.settings?.currency||'IDR').toUpperCase(),
    _recordCurrencyCode:(record,fallback='IDR')=>String(record?.currencyCode||record?.currency||fallback).toUpperCase(),
    _transactionCurrencyCode:(tx,state)=>{
      const wallet=(state.wallets||[]).find(item=>String(item.id)===String(tx.walletId));
      return String(tx.currencyCode||wallet?.currency||'IDR').toUpperCase();
    },
    _toReportingAmount:(amount,from,to,snapshot)=>{
      if(from===to)return amount;
      if(!snapshot||snapshot.originalCurrency!==from||snapshot.conversionCurrency!==to||
        !Number.isFinite(Number(snapshot.conversionAmount))||
        !Number.isFinite(Number(snapshot.exchangeRate))||Number(snapshot.exchangeRate)<=0||
        !snapshot.rateTimestamp||!snapshot.rateSource)return null;
      return Number(snapshot.conversionAmount);
    },
    getTodayDateString:()=> '2026-12-06',
    getCurrentMonthString:()=> '2026-12',
    FINANCIAL_ENGINE_CONFIG:{warningUtilization:0.8}
  };
  vm.createContext(sandbox);
  return sandbox;
}
function runFunction(name,nextName){
  const context=harness();
  vm.runInContext(extract(name,nextName)+'\nthis.fn='+name,context);
  return context.fn;
}
function snapshot(amount,from,to,converted){
  return {originalAmount:amount,originalCurrency:from,conversionAmount:converted,conversionCurrency:to,
    exchangeRate:converted/amount,rateTimestamp:'2026-12-01T00:00:00.000Z',rateSource:'test-fx'};
}

test('period reports convert foreign transactions and transfer fees into the account reporting currency',()=>{
  const fn=runFunction('_stage13PeriodMetrics','_stage13GenerateReport');
  const state={
    settings:{accountBaseCurrency:'IDR'},
    wallets:[{id:'usd',currency:'USD'},{id:'eur',currency:'EUR'}],
    transactions:[
      {id:'income-usd',date:'2026-12-02',type:'income',amount:100,walletId:'usd',reportingConversion:snapshot(100,'USD','IDR',1500000)},
      {id:'expense-eur',date:'2026-12-03',type:'expense',amount:20,walletId:'eur',category:'Food',reportingConversion:snapshot(20,'EUR','IDR',350000)},
      {id:'transfer-usd',date:'2026-12-04',type:'transfer',amount:10,adminFee:2,walletId:'usd',toWalletId:'eur',feeReportingConversion:snapshot(2,'USD','IDR',30000)}
    ]
  };
  const result=fn(state,'2026-12-01','2026-12-31');
  assert.equal(result.currency,'IDR');
  assert.equal(result.income,1500000);
  assert.equal(result.expense,380000);
  assert.equal(result.net,1120000);
  assert.equal(result.conversionComplete,true);
  assert.equal(result.categoryTotals.Food,350000);
  assert.equal(result.categoryTotals['Biaya Admin Transfer'],30000);
});

test('period reports withhold every consolidated total when any required historical snapshot is missing',()=>{
  const fn=runFunction('_stage13PeriodMetrics','_stage13GenerateReport');
  const state={
    settings:{accountBaseCurrency:'IDR'},
    wallets:[{id:'usd',currency:'USD'}],
    transactions:[
      {id:'income',date:'2026-12-02',type:'income',amount:100,walletId:'usd'},
      {id:'expense',date:'2026-12-03',type:'expense',amount:20,walletId:'usd',category:'Food',reportingConversion:snapshot(20,'USD','IDR',300000)}
    ]
  };
  const result=fn(state,'2026-12-01','2026-12-31');
  assert.equal(result.conversionComplete,false);
  assert.equal(result.conversionIncompleteCount,1);
  assert.equal(result.income,null);
  assert.equal(result.expense,null);
  assert.equal(result.net,null);
  assert.deepEqual(Object.keys(result.categoryTotals),[]);
  assert.equal(result.currencyBreakdown[0].currency,'USD');
});

test('daily budget status does not combine budgets denominated in unrelated currencies',()=>{
  const fn=runFunction('calculateDailySpendingStatus','calculateDreamETA');
  const state={
    settings:{accountBaseCurrency:'IDR'},
    wallets:[{id:'idr',currency:'IDR'}],
    transactions:[{id:'expense',date:'2026-12-06',type:'expense',amount:50000,walletId:'idr',category:'Food'}],
    budgets:[
      {id:'idr-budget',category:'Food',currencyCode:'IDR',month:'2026-12',limit:3000000,active:true},
      {id:'usd-budget',category:'Travel',currencyCode:'USD',month:'2026-12',limit:100,active:true}
    ]
  };
  const result=fn({state,date:'2026-12-06'});
  assert.equal(result.status,'currency-data-incomplete');
  assert.equal(result.budgetCurrencyComplete,false);
  assert.equal(result.incompatibleBudgetCount,1);
  assert.equal(result.dailyBudget,null);
  assert.equal(result.remaining,null);
  assert.equal(result.utilization,null);
});

test('daily budget can use an explicitly supplied reporting-currency override',()=>{
  const fn=runFunction('calculateDailySpendingStatus','calculateDreamETA');
  const state={
    settings:{accountBaseCurrency:'IDR'},
    wallets:[{id:'idr',currency:'IDR'}],
    transactions:[{id:'expense',date:'2026-12-06',type:'expense',amount:50000,walletId:'idr'}],
    budgets:[{id:'usd-budget',category:'Travel',currencyCode:'USD',month:'2026-12',limit:100,active:true}]
  };
  const result=fn({state,date:'2026-12-06',dailyBudget:100000});
  assert.equal(result.status,'healthy');
  assert.equal(result.budgetCurrencyComplete,true);
  assert.equal(result.dailyBudget,100000);
  assert.equal(result.remaining,50000);
});

test('custom date-range report state is initialized before UI event handlers use it', () => {
  assert.match(source, /let _stage13CustomRangeReport = null;/);
  assert.ok(source.includes('_stage13CustomRangeReport=_stage13GenerateRangeReport(getState(),start,end)'));
  assert.ok(source.includes('if(!_stage13CustomRangeReport)return'));
});


test('monthly reports use reportingCurrency independently of accountBaseCurrency',()=>{
  const fn=runFunction('calculateMonthlySummary','calculateDailySpendingStatus');
  const state={
    settings:{accountBaseCurrency:'USD',reportingCurrency:'EUR',wealthDisplayCurrency:'MAD'},
    wallets:[{id:'usd-wallet',currency:'USD'}],
    transactions:[
      {id:'income-usd',date:'2026-12-02',type:'income',amount:100,walletId:'usd-wallet',category:'Salary',
        reportingConversion:snapshot(100,'USD','EUR',92)}
    ]
  };
  const result=fn(state,'2026-12');
  assert.equal(result.currency,'EUR');
  assert.equal(result.income,92);
  assert.equal(result.expense,0);
  assert.equal(result.netCashflow,92);
  assert.equal(result.conversionComplete,true);
});

test('changing reportingCurrency never reinterprets an old snapshot; incompatible historical proof makes consolidated totals incomplete',()=>{
  const fn=runFunction('calculateMonthlySummary','calculateDailySpendingStatus');
  const state={
    settings:{accountBaseCurrency:'USD',reportingCurrency:'EUR'},
    wallets:[{id:'usd-wallet',currency:'USD'}],
    transactions:[
      {id:'legacy-usd',date:'2026-12-02',type:'income',amount:100,walletId:'usd-wallet',category:'Salary',
        reportingConversion:snapshot(100,'USD','USD',100)}
    ]
  };
  const result=fn(state,'2026-12');
  assert.equal(result.currency,'EUR');
  assert.equal(result.conversionComplete,false);
  assert.equal(result.income,null);
  assert.equal(result.expense,null);
  assert.equal(result.netCashflow,null);
  assert.equal(result.conversionIncompleteCount,1);
  assert.equal(result.currencyBreakdown[0].currency,'USD');
});

test('settings UI persists and verifies an independent reporting currency',()=>{
  const intl=fs.readFileSync(path.join(__dirname,'..','internationalization.js'),'utf8');
  assert.match(intl,/id="yufa-intl-reporting-currency"/);
  assert.match(intl,/reportingCurrency: root\.YufaCurrency\.normalizeCode\(reportingCurrencySelect\.value\) \|\| current\.reportingCurrency/);
  assert.match(intl,/reportingCurrency: next\.reportingCurrency/);
  assert.match(intl,/remoteSettings\.reportingCurrency === expected\.reportingCurrency/);
  assert.match(intl,/reportingCurrency: 'Reporting currency'/);
  assert.match(intl,/reportingCurrency: 'عملة التقارير'/);
});


test('editing an existing transaction preserves its original reporting FX snapshot after reporting currency changes',()=>{
  assert.match(source,/preserveHistoricalReportingConversion/);
  assert.match(source,/preserveHistoricalFeeReportingConversion/);
  assert.match(source,/historicalTarget === sourceCurrency \|\|/);
  assert.match(source,/hasReusableHistoricalReportingSnapshot\(tx\.reportingConversion, amountValue\)/);
  assert.match(source,/hasReusableHistoricalReportingSnapshot\(tx\.feeReportingConversion, feeValue\)/);
  assert.match(source,/payload\.reportingConversion = tx\.reportingConversion \|\| null/);
  assert.match(source,/payload\.feeReportingConversion = tx\.feeReportingConversion \|\| null/);
});


test('Smart Paste creates historical reporting snapshots in the independent reporting currency',()=>{
  const start=source.indexOf('async function saveSmartPasteTransactions()');
  const end=source.indexOf('function ',start+30);
  assert.ok(start>=0&&end>start);
  assert.match(source.slice(start,end),/const reportingCurrency = _reportingCurrency\(state\)/);
});

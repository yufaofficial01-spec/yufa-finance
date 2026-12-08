'use strict';
const assert=require('node:assert/strict');
const Adapter=require('../cloud/supabase-cloud-adapter.js');
const client={auth:{getSession:async()=>({data:{session:null},error:null})},from(){return{};},rpc:async()=>({data:null,error:null})};
const merge=Adapter.create(client).mergeDocuments;
const base={
 state:{
  wallets:[{id:'w1',name:'Tunai',balance:100,color:'blue'}],
  transactions:[],
  budgets:[],
  customCategories:['Makanan']
 },
 reports:[],
 onboardingComplete:true,
 revision:4,
 updatedAt:'2026-12-04T10:00:00.000Z'
};
const local=JSON.parse(JSON.stringify(base));
local.state.transactions.push({id:'offline-tx',amount:250,type:'expense'});
local.state.wallets[0].name='Dompet Tunai';
local.state.customCategories.push('Transportasi');
const remote=JSON.parse(JSON.stringify(base));
remote.state.transactions.push({id:'online-tx',amount:500,type:'income'});
remote.state.wallets[0].color='green';
remote.revision=5;
remote.updatedAt='2026-12-04T10:01:00.000Z';
const merged=merge(base,local,remote,{localTimestamp:'2026-12-04T10:02:00.000Z',remoteTimestamp:remote.updatedAt});
assert.deepEqual(merged.document.state.transactions.map(x=>x.id).sort(),['offline-tx','online-tx']);
assert.equal(merged.document.state.wallets[0].name,'Dompet Tunai');
assert.equal(merged.document.state.wallets[0].color,'green');
assert.deepEqual(merged.document.state.customCategories,['Makanan','Transportasi']);
assert.equal(merged.document.revision,5);
assert.equal(merged.conflicts.length,0);

const sameFieldLocal=JSON.parse(JSON.stringify(base));
const sameFieldRemote=JSON.parse(JSON.stringify(base));
sameFieldLocal.state.wallets[0].balance=125;
sameFieldRemote.state.wallets[0].balance=140;
const localWins=merge(base,sameFieldLocal,sameFieldRemote,{localTimestamp:'2026-12-04T10:05:00Z',remoteTimestamp:'2026-12-04T10:04:00Z'});
assert.equal(localWins.document.state.wallets[0].balance,125);
assert.equal(localWins.conflicts[0].kind,'same-field');
// A newer cloud timestamp cannot overrule the device-local source of truth.
const localWinsDespiteNewerCloud=merge(base,sameFieldLocal,sameFieldRemote,{localTimestamp:'2026-12-04T10:03:00Z',remoteTimestamp:'2026-12-04T10:04:00Z'});
assert.equal(localWinsDespiteNewerCloud.document.state.wallets[0].balance,125);
assert.equal(localWinsDespiteNewerCloud.conflicts[0].winner,'offline');

const deleteLocal=JSON.parse(JSON.stringify(base));
deleteLocal.state.wallets=[];
const editRemote=JSON.parse(JSON.stringify(base));
editRemote.state.wallets[0].color='purple';
const deleteVsEdit=merge(base,deleteLocal,editRemote,{localTimestamp:'2026-12-04T10:05:00Z',remoteTimestamp:'2026-12-04T10:04:00Z'});
assert.deepEqual(deleteVsEdit.document.state.wallets,[]);
assert.equal(deleteVsEdit.conflicts[0].kind,'delete-vs-update');
assert.equal(deleteVsEdit.conflicts[0].winner,'offline');

assert.throws(()=>merge(null,local,remote),e=>e.code==='MERGE_BASE_REQUIRED');
console.log('cloud-three-way-merge: independent edits, conflict winner, deletion safety, and baseline guard passed');

'use strict';
const assert=require('node:assert/strict');
const Adapter=require('../cloud/supabase-cloud-adapter.js');
let remote={state:{wallets:[{id:'w1',balance:100}],transactions:[{id:'online-tx',amount:50}]},reports:[],onboarding_complete:false,revision:2,updated_at:'2026-12-04T10:03:00.000Z'};
const base={state:{wallets:[{id:'w1',balance:100}],transactions:[]},reports:[],onboardingComplete:false,revision:1,updatedAt:'2026-12-04T10:00:00.000Z'};
const offline={state:{wallets:[{id:'w1',balance:100}],transactions:[{id:'offline-tx',amount:75}]},reports:[],onboardingComplete:false,expectedRevision:1};
let pending={userId:'user-1',document:offline,baseDocument:base,queuedAt:'2026-12-04T10:04:00.000Z',status:'pending'};
const archives=[];
const outbox={async get(){return pending;},async remove(){pending=null;},async mark(_id,status,detail){pending.status=status;pending.detail=detail;return pending;},async archive(_id,payload){archives.push(payload);return{ok:true,archiveId:'archive-1'};}};
const oldOutbox=global.YufaCloudOutbox,oldNavigator=Object.getOwnPropertyDescriptor(global,'navigator');
global.YufaCloudOutbox=outbox;
Object.defineProperty(global,'navigator',{configurable:true,value:{onLine:true}});
const client={
 auth:{async getSession(){return{data:{session:{user:{id:'user-1'}}},error:null};}},
 from(){return{select(){return{maybeSingle:async()=>({data:remote,error:null})};}}},
 async rpc(name,args){
  assert.equal(name,'yufa_save_my_data');
  assert.equal(args.p_expected_revision,2);
  remote={state:args.p_state,reports:args.p_reports,onboarding_complete:args.p_onboarding_complete,revision:3,updated_at:'2026-12-04T10:05:00.000Z'};
  return{data:{ok:true,revision:3,updated_at:remote.updated_at},error:null};
 }
};
(async()=>{
 const cloud=Adapter.create(client);
 const result=await cloud.replayQueuedWrites();
 assert.equal(result.ok,true);
 assert.equal(result.replayed,true);
 assert.equal(result.merged,true);
 assert.deepEqual(remote.state.transactions.map(x=>x.id).sort(),['offline-tx','online-tx']);
 assert.equal(archives.length,1);
 assert.equal(pending,null);
 console.log('cloud-offline-replay: queued offline and concurrent cloud transactions merged and verified');
})().finally(()=>{
 if(oldOutbox===undefined)delete global.YufaCloudOutbox;else global.YufaCloudOutbox=oldOutbox;
 if(oldNavigator)Object.defineProperty(global,'navigator',oldNavigator);else delete global.navigator;
}).catch(error=>{console.error(error);process.exitCode=1;});

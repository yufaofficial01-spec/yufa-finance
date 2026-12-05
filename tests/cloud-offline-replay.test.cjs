'use strict';
const assert=require('node:assert/strict');
const Adapter=require('../cloud/supabase-cloud-adapter.js');
let rpcCalls=0,reads=0;
const remote={state:{wallets:[{id:'w1',balance:100}],transactions:[{id:'online-tx',amount:50}]},reports:[],onboarding_complete:false,revision:2,updated_at:'2026-12-04T10:03:00.000Z'};
const pending={userId:'user-1',document:{state:{wallets:[],transactions:[{id:'legacy-offline'}]},reports:[],onboardingComplete:false,expectedRevision:1},status:'pending'};
const oldOutbox=global.YufaCloudOutbox,oldNavigator=Object.getOwnPropertyDescriptor(global,'navigator');
global.YufaCloudOutbox={async get(){reads++;return pending;},async remove(){throw new Error('legacy outbox must not be mutated');}};
Object.defineProperty(global,'navigator',{configurable:true,value:{onLine:true}});
const client={
 auth:{async getSession(){return{data:{session:{user:{id:'user-1'}}},error:null};}},
 from(){return{select(){return{maybeSingle:async()=>({data:remote,error:null})};}};},
 async rpc(){rpcCalls++;return{data:{ok:true,revision:3,updated_at:'2026-12-04T10:05:00.000Z'},error:null};}
};
(async()=>{
 const cloud=Adapter.create(client);
 await assert.rejects(()=>cloud.replayQueuedWrites(),error=>error.code==='CLOUD_ONLY_MODE');
 assert.equal(await cloud.pendingWriteStatus(),null);
 assert.equal(reads,0,'legacy offline snapshots are not read by the active sync pipeline');
 assert.equal(rpcCalls,0,'legacy offline snapshots are never replayed to cloud');
 assert.equal(pending.status,'pending','legacy data is preserved for manual recovery, not silently discarded');
 const remoteSnapshot=await cloud.fetchMyData();
 assert.equal(remoteSnapshot.exists,true);
 assert.equal(remoteSnapshot.document.revision,2);
 console.log('cloud-offline-replay: legacy outbox is isolated; cloud remains the only active source');
})().finally(()=>{
 if(oldOutbox===undefined)delete global.YufaCloudOutbox;else global.YufaCloudOutbox=oldOutbox;
 if(oldNavigator)Object.defineProperty(global,'navigator',oldNavigator);else delete global.navigator;
}).catch(error=>{console.error(error);process.exitCode=1;});

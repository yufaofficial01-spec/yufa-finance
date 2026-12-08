'use strict';
const assert=require('node:assert/strict');
const Adapter=require('../cloud/supabase-cloud-adapter.js');
let queued=null,revision=0,rpcCalls=0,remoteState={a:1},realtimeCallback=null,realtimeFilter=null,realtimeChannelName='',removedChannels=0;
const oldOutbox=global.YufaCloudOutbox,oldNavigator=Object.getOwnPropertyDescriptor(global,'navigator');
global.YufaCloudOutbox={async put(userId,document){queued={userId,document,status:'pending'};return{queuedAt:'now'};},async get(userId){return queued&&queued.userId===userId?queued:null;},async remove(){queued=null;},async mark(userId,status,detail){queued.status=status;queued.detail=detail;return queued;}};
Object.defineProperty(global,'navigator',{configurable:true,value:{onLine:false}});
const client={auth:{async getSession(){return{data:{session:{user:{id:'user-1'}}}};}},from(){return{select(){return{maybeSingle:async()=>({data:revision?{state:remoteState,reports:[],onboarding_complete:false,revision,updated_at:'now'}:null,error:null})};}};},async rpc(name,args){rpcCalls++;revision=args.p_expected_revision+1;return{data:{ok:true,revision,updated_at:'now'},error:null};},channel(name){realtimeChannelName=name;return{on(type,filter,callback){assert.equal(type,'postgres_changes');realtimeFilter=filter;realtimeCallback=callback;return this;},subscribe(callback){callback('SUBSCRIBED');return this;}};},async removeChannel(){removedChannels++;return'ok';}};
(async()=>{
 const cloud=Adapter.create(client),doc={state:{a:1},reports:[],onboardingComplete:false,expectedRevision:0};
 const staleOfflineHintSave=await cloud.saveMyData(doc);
 assert.equal(staleOfflineHintSave.ok,true,'a reachable authenticated cloud RPC must succeed even when navigator.onLine is stale');
 assert.equal(staleOfflineHintSave.revision,1);
 assert.equal(rpcCalls,1,'connectivity is determined by the actual cloud request, not navigator.onLine');
 assert.equal(await cloud.pendingWriteStatus(),null,'legacy local outbox is not an active sync source');
 const realtimeEvents=[];
 const stopRealtime=await cloud.subscribeMyDataChanges((event)=>realtimeEvents.push(event));
 assert.equal(realtimeChannelName,'yufa-user-data:user-1');
 assert.deepEqual(realtimeFilter,{event:'*',schema:'public',table:'yufa_user_data',filter:'user_id=eq.user-1'});
 assert.equal(realtimeEvents[0].status,'SUBSCRIBED');
 realtimeCallback({new:{revision:2}});
 assert.equal(realtimeEvents[1].type,'CHANGE');
 await stopRealtime();assert.equal(removedChannels,1);
 Object.defineProperty(global,'navigator',{configurable:true,value:{onLine:true}});
 doc.expectedRevision=revision;
 const saved=await cloud.saveMyData(doc);
 assert.equal(saved.ok,true);
 assert.equal(saved.revision,2);
 assert.equal(rpcCalls,2,'subsequent cloud writes still use the Supabase RPC after connectivity was verified');

 // A database rejection of an unentitled first baseline is surfaced, never retried as an ordinary write.
 const noBootstrapGrantClient = {
  auth: client.auth,
  from(){ return { select(){ return { maybeSingle: async()=>({data:null,error:null}) }; } }; },
  async rpc(){ return { data: [{ ok:false, code:'INITIAL_BASELINE_NOT_AUTHORIZED', revision:null, updated_at:null }], error:null }; }
 };
 const noBootstrapGrantCloud = Adapter.create(noBootstrapGrantClient);
 await assert.rejects(
  () => noBootstrapGrantCloud.saveMyData({...doc, expectedRevision:0}),
  error => error.code === 'INITIAL_BASELINE_NOT_AUTHORIZED'
 );
 const unreachableClient={
  auth:client.auth,
  from(){return{select(){return{maybeSingle:async()=>({data:null,error:{message:'Failed to fetch'}})};}};},
  async rpc(){throw new TypeError('Failed to fetch');}
 };
 const unreachableCloud=Adapter.create(unreachableClient);
 await assert.rejects(
  ()=>unreachableCloud.saveMyData({...doc,expectedRevision:0}),
  error=>error.code==='CLOUD_SAVE_NETWORK_FAILED'
 );
 queued={userId:'user-1',document:doc,status:'pending'};
 await assert.rejects(()=>cloud.replayQueuedWrites(),error=>error.code==='CLOUD_ONLY_MODE');
 assert.equal(await cloud.pendingWriteStatus(),null);
 assert.equal((await cloud.clearPendingWrite()).preserved,true);
 assert.equal(queued.status,'pending','legacy outbox data is preserved and never replayed or silently deleted');
 assert.equal(typeof cloud.createFamilySpace,'undefined');assert.equal(typeof cloud.createFamilyInvitation,'undefined');assert.equal(typeof cloud.acceptFamilyInvitation,'undefined');
 // Fresh sessions must not be treated as logged in when device enrollment fails.
 let registrationCalls=0,cleanupCalls=0,localSignOutCalls=0;
 const verifiedSession={user:{id:'user-2',email_confirmed_at:'2026-12-04T00:00:00Z'}};
 const failedRegistrationClient={
  auth:{
   async getSession(){return{data:{session:verifiedSession},error:null};},
   async signInWithPassword(){return{data:{session:verifiedSession},error:null};},
   async signOut(options){assert.equal(options.scope,'local');localSignOutCalls++;return{error:null};}
  },
  from(){return{};},
  async rpc(name){if(name==='yufa_register_device_session'){registrationCalls++;return{data:null,error:{message:'temporary registration failure'}};}if(name==='yufa_unregister_current_device_session'){cleanupCalls++;return{data:{ok:true},error:null};}return{data:null,error:null};}
 };
 const guardedCloud=Adapter.create(failedRegistrationClient);
 await assert.rejects(()=>guardedCloud.signIn({email:'user@example.test',password:'not-a-real-password'}),error=>error.code==='DEVICE_REGISTER_FAILED');
 assert.equal(registrationCalls,1);
 assert.equal(cleanupCalls,1);
 assert.equal(localSignOutCalls,1);

 // Signup flows that return an immediate session must enroll the device too.
 let signupRegistrationCalls=0;
 const signupClient={
  auth:{
   async getSession(){return{data:{session:verifiedSession},error:null};},
   async signUp(){return{data:{user:verifiedSession.user,session:verifiedSession},error:null};}
  },
  from(){return{};},
  async rpc(name){if(name==='yufa_register_device_session'){signupRegistrationCalls++;return{data:{ok:true},error:null};}return{data:{ok:true},error:null};}
 };
 const signupCloud=Adapter.create(signupClient);
 const signupResult=await signupCloud.signUp({email:'user@example.test',password:'not-a-real-password'});
 assert.equal(signupResult.session,verifiedSession);
 assert.equal(signupRegistrationCalls,1);
 // A stale access token may fail the session_id guard once. Refresh the same
 // user's Auth session and retry exactly once without bypassing the database RPC.
 let refreshCalls = 0, registrationAttempts = 0;
 const recoveredSession = { user: verifiedSession.user, access_token: 'refreshed-test-token' };
 const recoverableRegistrationClient = {
  auth: {
   async getSession(){ return { data: { session: verifiedSession }, error: null }; },
   async refreshSession(){ refreshCalls++; return { data: { session: recoveredSession }, error: null }; }
  },
  from(){ return {}; },
  async rpc(name){
   if(name === 'yufa_register_device_session'){
    registrationAttempts++;
    if(registrationAttempts === 1) return { data: null, error: { code: '42501', message: 'AUTH_SESSION_REQUIRED' } };
    return { data: { ok: true, status: 'active' }, error: null };
   }
   return { data: { ok: true }, error: null };
  }
 };
 const recoveryCloud = Adapter.create(recoverableRegistrationClient);
 const recovered = await recoveryCloud.registerCurrentDevice();
 assert.equal(recovered.ok, true);
 assert.equal(refreshCalls, 1);
 assert.equal(registrationAttempts, 2);

 // The heartbeat and the Push activation button share one enrollment request.
 let concurrentRegistrationCalls = 0;
 const concurrentRegistrationClient = {
  auth: { async getSession(){ return { data: { session: verifiedSession }, error: null }; } },
  from(){ return {}; },
  async rpc(name){
   if(name === 'yufa_register_device_session'){
    concurrentRegistrationCalls++;
    await new Promise(resolve => setTimeout(resolve, 15));
    return { data: { ok: true, status: 'active' }, error: null };
   }
   return { data: { ok: true }, error: null };
  }
 };
 const concurrentCloud = Adapter.create(concurrentRegistrationClient);
 const concurrentResults = await Promise.all([
  concurrentCloud.registerCurrentDevice(),
  concurrentCloud.registerCurrentDevice()
 ]);
 assert.equal(concurrentResults.every(result => result.ok), true);
 assert.equal(concurrentRegistrationCalls, 1);

 // Device metadata failures are actionable and are never mislabeled as an
 // expired/revoked Auth session.
 const invalidMetadataClient = {
  auth: { async getSession(){ return { data: { session: verifiedSession }, error: null }; } },
  from(){ return {}; },
  async rpc(name){
   if(name === 'yufa_register_device_session') return { data: null, error: { code: '22023', message: 'INVALID_DEVICE_METADATA' } };
   return { data: { ok: true }, error: null };
  }
 };
 const invalidMetadataCloud = Adapter.create(invalidMetadataClient);
 await assert.rejects(
  () => invalidMetadataCloud.registerCurrentDevice(),
  error => error.code === 'DEVICE_METADATA_INVALID' && /Informasi browser atau perangkat/.test(error.message)
 );


 // Device-local financial data is the source of truth. A newer cloud timestamp
 // must never win a same-field conflict against a local device edit.
 const mergeBase = {
  state: { wallets: [{ id: 'wallet-merge', name: 'Dompet awal', balance: 1000 }], transactions: [] },
  reports: [],
  onboardingComplete: false,
  updatedAt: '2026-12-08T00:00:00.000Z'
 };
 const mergeLocal = {
  state: { wallets: [{ id: 'wallet-merge', name: 'Nama perangkat', balance: 900 }], transactions: [] },
  reports: [],
  onboardingComplete: false,
  updatedAt: '2026-12-08T00:00:00.000Z'
 };
 const mergeCloud = {
  state: { wallets: [{ id: 'wallet-merge', name: 'Nama cloud', balance: 800 }], transactions: [] },
  reports: [],
  onboardingComplete: false,
  updatedAt: '2026-12-08T01:00:00.000Z'
 };
 const localAuthorityMerge = cloud.mergeDocuments(mergeBase, mergeLocal, mergeCloud);
 assert.equal(localAuthorityMerge.document.state.wallets[0].name, 'Nama perangkat');
 assert.equal(localAuthorityMerge.document.state.wallets[0].balance, 900);
 assert.equal(localAuthorityMerge.winner, 'offline');
 assert.ok(localAuthorityMerge.conflicts.every(conflict => conflict.winner === 'offline'));

 // Device-side delete beats a concurrent cloud-side edit of the same entity.
 const localDeleteWins = cloud.mergeDocuments(
  { state: { transactions: [{ id: 'tx-delete', amount: 100, note: 'awal' }] }, reports: [], onboardingComplete: false },
  { state: { transactions: [] }, reports: [], onboardingComplete: false },
  { state: { transactions: [{ id: 'tx-delete', amount: 110, note: 'cloud edit' }] }, reports: [], onboardingComplete: false }
 );
 assert.deepEqual(localDeleteWins.document.state.transactions, []);
 assert.equal(localDeleteWins.conflicts[0].winner, 'offline');

 // Device-side edit beats a concurrent cloud-side deletion of the same entity.
 const localEditWins = cloud.mergeDocuments(
  { state: { transactions: [{ id: 'tx-edit', amount: 100, note: 'awal' }] }, reports: [], onboardingComplete: false },
  { state: { transactions: [{ id: 'tx-edit', amount: 120, note: 'edit perangkat' }] }, reports: [], onboardingComplete: false },
  { state: { transactions: [] }, reports: [], onboardingComplete: false }
 );
 assert.deepEqual(localEditWins.document.state.transactions, [{ id: 'tx-edit', amount: 120, note: 'edit perangkat' }]);
 assert.equal(localEditWins.conflicts[0].winner, 'offline');

 // Non-conflicting edits from the cloud remain mergeable alongside local edits.
 const independentMerge = cloud.mergeDocuments(
  { state: { wallets: [{ id: 'wallet-merge', name: 'Awal', balance: 1000 }] }, reports: [], onboardingComplete: false },
  { state: { wallets: [{ id: 'wallet-merge', name: 'Nama lokal', balance: 1000 }] }, reports: [], onboardingComplete: false },
  { state: { wallets: [{ id: 'wallet-merge', name: 'Awal', balance: 1200 }] }, reports: [], onboardingComplete: false }
 );
 assert.equal(independentMerge.document.state.wallets[0].name, 'Nama lokal');
 assert.equal(independentMerge.document.state.wallets[0].balance, 1200);
 console.log('cloud-adapter: session refresh, single-flight device enrollment, and fail-closed tests passed');
})().finally(()=>{if(oldOutbox===undefined)delete global.YufaCloudOutbox;else global.YufaCloudOutbox=oldOutbox;if(oldNavigator)Object.defineProperty(global,'navigator',oldNavigator);else delete global.navigator;}).catch(e=>{console.error(e);process.exitCode=1;});

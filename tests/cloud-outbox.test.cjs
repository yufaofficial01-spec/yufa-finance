'use strict';
const assert=require('node:assert/strict');
const rows=new Map();
const store={put(v){rows.set(v.userId,structuredClone(v));return{result:undefined};},delete(k){rows.delete(k);return{result:undefined};},get(k){const req={result:undefined};setImmediate(()=>{req.result=rows.has(k)?structuredClone(rows.get(k)):undefined;if(req.onsuccess)req.onsuccess();});return req;}};
global.indexedDB={open(){const req={result:{objectStoreNames:{contains:()=>true},transaction(){const t={objectStore:()=>store};setImmediate(()=>t.oncomplete&&t.oncomplete());return t;},close(){}}};setImmediate(()=>req.onsuccess&&req.onsuccess());return req;}};
const Outbox=require('../storage/cloud-outbox.js');
(async()=>{
 const doc={state:{wallets:[]},reports:[],onboardingComplete:false,expectedRevision:2};
 const a=await Outbox.put('user-a',doc);assert.equal(a.queued,true);
 const b=await Outbox.get('user-a');assert.deepEqual(b.document,doc);assert.equal(b.status,'pending');
 await Outbox.put('user-b',{...doc,expectedRevision:7});assert.equal((await Outbox.get('user-b')).document.expectedRevision,7);
 assert.equal((await Outbox.get('user-c')),null);
 const marked=await Outbox.mark('user-a','conflict','revision mismatch');assert.equal(marked.status,'conflict');
 await Outbox.remove('user-a');assert.equal(await Outbox.get('user-a'),null);
 assert.equal((await Outbox.get('user-b')).document.expectedRevision,7);
 await assert.rejects(()=>Outbox.put('user-a',{...doc,reports:{}}),e=>e.code==='OUTBOX_INVALID');
 console.log('cloud-outbox: 8/8 assertions passed');
})().catch(e=>{console.error(e);process.exitCode=1;});

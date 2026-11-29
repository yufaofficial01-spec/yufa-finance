/* YUFA durable cloud outbox. Stores one latest full-state snapshot per signed-in
 * user. Never merges accounts. A revision conflict is surfaced, never overwritten. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.YufaCloudOutbox=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const DB='yufa-cloud-outbox',STORE='pending';
function open(){return new Promise((resolve,reject)=>{if(typeof indexedDB==='undefined')return reject(Object.assign(Error('IndexedDB unavailable'),{code:'OUTBOX_UNAVAILABLE'}));const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:'userId'});};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error||Error('IndexedDB open failed'));});}
async function tx(mode,fn){const db=await open();try{return await new Promise((resolve,reject)=>{const t=db.transaction(STORE,mode),s=t.objectStore(STORE);let value;try{value=fn(s);}catch(e){reject(e);return;}t.oncomplete=()=>resolve(value&&value.result!==undefined?value.result:value);t.onerror=()=>reject(t.error||Error('Outbox transaction failed'));t.onabort=()=>reject(t.error||Error('Outbox transaction aborted'));});}finally{db.close();}}
function valid(userId,doc){if(typeof userId!=='string'||!userId||!doc||typeof doc!=='object'||!Number.isInteger(doc.expectedRevision)||doc.expectedRevision<0||!doc.state||typeof doc.state!=='object'||!Array.isArray(doc.reports)||typeof doc.onboardingComplete!=='boolean')throw Object.assign(Error('Invalid outbox payload'),{code:'OUTBOX_INVALID'});}
async function put(userId,doc){valid(userId,doc);const record={userId,document:JSON.parse(JSON.stringify(doc)),queuedAt:new Date().toISOString(),status:'pending'};await tx('readwrite',s=>s.put(record));return {ok:true,queued:true,queuedAt:record.queuedAt};}
async function get(userId){const db=await open();try{return await new Promise((resolve,reject)=>{const r=db.transaction(STORE,'readonly').objectStore(STORE).get(userId);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error);});}finally{db.close();}}
async function remove(userId){await tx('readwrite',s=>s.delete(userId));return {ok:true};}
async function mark(userId,status,detail){const item=await get(userId);if(!item)return null;item.status=String(status);item.detail=detail?String(detail).slice(0,240):null;await tx('readwrite',s=>s.put(item));return item;}
return Object.freeze({put,get,remove,mark,DB,STORE});
});

'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),src=fs.readFileSync(path.join(root,'storage/cloud-outbox.js'),'utf8'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),sw=fs.readFileSync(path.join(root,'service-worker.js'),'utf8');
for(const x of ['indexedDB.open','keyPath:\'userId\'','expectedRevision','status:\'pending\'','OUTBOX_INVALID'])assert.ok(src.includes(x),x);
assert.match(src,/function valid\(userId,doc\)/);assert.match(src,/async function remove\(userId\)/);assert.match(src,/async function mark\(userId,status,detail\)/);
assert.doesNotMatch(html,/storage\/cloud-outbox\.js/,'legacy outbox script is not loaded by the application');
assert.doesNotMatch(sw,/storage\/cloud-outbox\.js/,'legacy outbox is not part of the PWA shell');
console.log('cloud-outbox-package: legacy outbox is isolated from the active app');

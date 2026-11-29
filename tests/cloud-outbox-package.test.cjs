'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),src=fs.readFileSync(path.join(root,'storage/cloud-outbox.js'),'utf8'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
for(const x of ['indexedDB.open','keyPath:\'userId\'','expectedRevision','status:\'pending\'','OUTBOX_INVALID'])assert.ok(src.includes(x),x);
assert.match(src,/function valid\(userId,doc\)/);assert.match(src,/async function remove\(userId\)/);assert.match(src,/async function mark\(userId,status,detail\)/);
assert.match(html,/storage\/cloud-outbox\.js/);console.log('cloud-outbox-package: 8/8 assertions passed');

'use strict';
const assert=require('node:assert/strict');const {webcrypto}=require('node:crypto');const P=require('../storage/migration-preflight.js');const B=require('../storage/verified-backup.js');let passed=0;async function check(name,fn){await fn();passed++;}
function fake(values){return {getItem(k){return Object.prototype.hasOwnProperty.call(values,k)?values[k]:null;},setItem(){throw Error('write forbidden');},removeItem(){throw Error('delete forbidden');},clear(){throw Error('clear forbidden');}};}
(async()=>{
const rawState=JSON.stringify({meta:{schemaVersion:1},wallets:[{id:'w1',balance:100}],transactions:[{id:'t1',amount:25}],budgets:[],bills:[],dreams:[],customCategories:[]});const rawReports=JSON.stringify([{id:'r1',type:'monthly'}]);const api=P.create({storage:fake({[P.DEFAULT_KEYS.state]:rawState,[P.DEFAULT_KEYS.reports]:rawReports,[P.DEFAULT_KEYS.onboarding]:'1'})});const pre=api.inspect();
await check('builds SHA-256 verified backup envelope',async()=>{const s=await B.build(pre,webcrypto);const p=JSON.parse(s);assert.equal(p.format,B.FORMAT);assert.equal(p.version,2);assert.match(p.integrity.digests.state,/^sha256-[a-f0-9]{64}$/);});
await check('verifies an unchanged backup and all three keys',async()=>{const s=await B.build(pre,webcrypto);const v=await B.verify(s,webcrypto);assert.equal(v.ok,true);assert.deepEqual(v.verifiedKeys,['state','reports','onboarding']);assert.equal(v.raw.state,rawState);});
await check('detects modified state bytes',async()=>{const p=JSON.parse(await B.build(pre,webcrypto));p.raw.state+=' ';await assert.rejects(()=>B.verify(JSON.stringify(p),webcrypto),e=>e.code==='BACKUP_DIGEST_MISMATCH');});
await check('detects modified report bytes',async()=>{const p=JSON.parse(await B.build(pre,webcrypto));p.raw.reports='[]';await assert.rejects(()=>B.verify(JSON.stringify(p),webcrypto),e=>e.code==='BACKUP_DIGEST_MISMATCH');});
await check('detects modified onboarding marker',async()=>{const p=JSON.parse(await B.build(pre,webcrypto));p.raw.onboarding='0';await assert.rejects(()=>B.verify(JSON.stringify(p),webcrypto),e=>e.code==='BACKUP_DIGEST_MISMATCH');});
await check('rejects malformed JSON',async()=>{await assert.rejects(()=>B.verify('{',webcrypto),e=>e.code==='BACKUP_JSON_INVALID');});
await check('rejects unsupported format/version',async()=>{await assert.rejects(()=>B.verify(JSON.stringify({format:'wrong',version:1}),webcrypto),e=>e.code==='BACKUP_FORMAT_UNSUPPORTED');});
await check('rejects missing raw keys',async()=>{await assert.rejects(()=>B.build({ok:true,manifest:{},raw:{state:'{}'}},webcrypto),e=>e.code==='RAW_KEY_MISSING');});
await check('rejects non-string raw values',async()=>{await assert.rejects(()=>B.build({ok:true,manifest:{},raw:{state:{},reports:null,onboarding:null}},webcrypto),e=>e.code==='RAW_VALUE_INVALID');});
await check('rejects missing digest metadata',async()=>{const p=JSON.parse(await B.build(pre,webcrypto));delete p.integrity;await assert.rejects(()=>B.verify(JSON.stringify(p),webcrypto),e=>e.code==='BACKUP_DIGEST_MISSING');});
await check('rejects changed manifest lengths',async()=>{const p=JSON.parse(await B.build(pre,webcrypto));p.manifest.lengths.state++;await assert.rejects(()=>B.verify(JSON.stringify(p),webcrypto),e=>e.code==='BACKUP_LENGTH_MISMATCH');});
await check('preserves null/missing values as explicit nulls',async()=>{const a=P.create({storage:fake({[P.DEFAULT_KEYS.state]:rawState})});const s=await B.build(a.inspect(),webcrypto);const v=await B.verify(s,webcrypto);assert.equal(v.raw.reports,null);assert.equal(v.raw.onboarding,null);});
await check('fails closed when Web Crypto is unavailable',async()=>{await assert.rejects(()=>B.build(pre,{}),e=>e.code==='CRYPTO_UNAVAILABLE');});
await check('source storage remains read-only',async()=>{const s=fake({[P.DEFAULT_KEYS.state]:rawState,[P.DEFAULT_KEYS.reports]:rawReports});const a=P.create({storage:s});const r=a.inspect();await B.build(r,webcrypto);assert.equal(typeof s.setItem,'function');});
console.log(`stage1-verified-backup: ${passed}/${passed} assertions passed`);
})().catch(e=>{console.error(e);process.exitCode=1;});

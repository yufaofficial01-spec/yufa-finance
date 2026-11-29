/* YUFA Finance Stage 1F-C6: guarded LocalStorage -> IndexedDB migration.
 * Verified backup precedes migration; state and reports are read-back checked.
 * Production activation is gated until the synchronous app persistence API is replaced.
 */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.YufaIndexedDBLegacyMigration=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const BACKUP_META_KEY='legacyBackupV1',STATUS_META_KEY='legacyMigrationV1';
function fail(code,message,cause){const e=new Error(message);e.code=code;if(cause)e.cause=cause;return e;}
function stable(v){if(Array.isArray(v))return '['+v.map(stable).join(',')+']';if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';return JSON.stringify(v);}
function create(o){o=o||{};for(const k of ['preflight','backup','repository','storage','validateState','normalizeState'])if(!o[k])throw new TypeError(k+' is required');const {preflight,backup,repository,validateState,normalizeState}=o;
async function run(){const r={ok:false,phase:'starting',source:'localStorage',backupVerified:false,migrated:false,alreadyMigrated:false,warnings:[]};try{
const scan=preflight.inspect();r.manifest=scan.manifest;r.warnings.push(...scan.warnings);if(!scan.ok)throw fail('LEGACY_PREFLIGHT_FAILED',scan.issues.join(' '));
const normalized=normalizeState(JSON.parse(scan.raw.state));if(!validateState(normalized))throw fail('LEGACY_STATE_INVALID','Normalized legacy state failed validation.');
const reports=JSON.parse(scan.raw.reports===null?'[]':scan.raw.reports);if(!Array.isArray(reports))throw fail('LEGACY_REPORTS_INVALID','Legacy reports are invalid.');
await repository.open();const text=await backup.build(scan);await backup.verify(text);await repository.setMeta(BACKUP_META_KEY,{format:backup.FORMAT,version:backup.VERSION,text,verifiedAt:new Date().toISOString(),sourceFingerprint:scan.manifest.fingerprints});const saved=await repository.getMeta(BACKUP_META_KEY);if(!saved||saved.text!==text)throw fail('BACKUP_PERSIST_FAILED','Backup read-back mismatch.');r.backupVerified=(await backup.verify(saved.text)).ok;
const marker=await repository.getMeta(STATUS_META_KEY);if(marker&&marker.status==='complete'){const [s,a]=await Promise.all([repository.readSnapshot(),repository.readReports()]);if(!s||!validateState(s.payload)||!Array.isArray(a))throw fail('INDEXEDDB_EXISTING_INVALID','Completed target failed validation.');r.ok=true;r.phase='complete';r.source='indexeddb';r.alreadyMigrated=true;r.counts={reports:a.length};return Object.freeze(r);}
const [old,oldReports]=await Promise.all([repository.readSnapshot(),repository.readReports()]);if(old||oldReports.length)throw fail('INDEXEDDB_TARGET_NOT_EMPTY','Target contains unmarked data; overwrite refused.');
const snapshot={schemaVersion:Number.isInteger(normalized.meta&&normalized.meta.schemaVersion)?normalized.meta.schemaVersion:1,revision:1,updatedAt:new Date().toISOString(),payload:normalized};
await repository.migrateLegacy({snapshot,reports,sourceFingerprint:scan.manifest.fingerprints.state,sourceBytes:scan.manifest.lengths.state});
const [s,a,m]=await Promise.all([repository.readSnapshot(),repository.readReports(),repository.getMeta(STATUS_META_KEY)]);
if(!s||!validateState(s.payload)||stable(s.payload)!==stable(normalized))throw fail('MIGRATION_STATE_VERIFY_FAILED','State read-back mismatch.');
if(!Array.isArray(a)||stable(a)!==stable(reports))throw fail('MIGRATION_REPORT_VERIFY_FAILED','Reports read-back mismatch.');
if(!m||m.status!=='complete')throw fail('MIGRATION_MARKER_MISSING','Completion marker missing.');
r.ok=true;r.phase='complete';r.source='indexeddb';r.migrated=true;r.counts={reports:a.length};return Object.freeze(r);
}catch(e){r.phase='failed';r.code=e.code||'MIGRATION_FAILED';r.error=String(e.message||e);r.fallbackSafe=true;return Object.freeze(r);}}
return Object.freeze({run});}
return Object.freeze({create,BACKUP_META_KEY,STATUS_META_KEY});});
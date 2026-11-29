/* Stage 1F-C4.8: compose the isolated IndexedDB stack behind one explicit runtime.
 * Deliberately not auto-installed into the legacy production HTML: host must wire UI handlers.
 */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.YufaIndexedDBRuntime=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
function create(options){options=options||{};const required=['repository','readLegacy','validateState','normalizeState','modules'];for(const k of required)if(!options[k])throw new TypeError(k+' is required');const m=options.modules;for(const k of ['boot','hydration','persistence','bridge','mutation'])if(!m[k])throw new TypeError('Module factory '+k+' is required');
let state=null,reports=[],hydrated=false,revision=0;const repository=options.repository;
const persistence=m.persistence.create({repository,initialRevision:0});
const bridge=m.bridge.create({readState(){if(!hydrated)throw Object.assign(Error('Runtime not hydrated'),{code:'NOT_HYDRATED'});return state;},validate:options.validateState,normalize:options.normalizeState,readReports(){if(!hydrated)throw Object.assign(Error('Runtime not hydrated'),{code:'NOT_HYDRATED'});return reports;},persist:(snapshot,archive)=>persistence.enqueue(snapshot,archive),publish(next,previous,meta){if(!hydrated)throw Object.assign(Error('Runtime not hydrated'),{code:'NOT_HYDRATED'});state=next;revision=meta.revision;}});
const mutation=m.mutation.create({bridge});
const boot=m.boot.create({repository,readLegacy:options.readLegacy,validate:options.validateSnapshot||((s)=>!!s&&typeof s==='object'&&s.payload&&options.validateState(s.payload))});
const hydration=m.hydration.create({bootCoordinator:boot,applySnapshot(snapshot,result){if(hydrated)throw Object.assign(Error('Runtime already hydrated'),{code:'ALREADY_HYDRATED'});const candidate=options.normalizeState(snapshot.payload);if(!options.validateState(candidate))throw Object.assign(Error('Hydrated state invalid'),{code:'VALIDATION_ERROR'});if(!Array.isArray(result.reports))throw Object.assign(Error('Report archive invalid'),{code:'INVALID_REPORTS'});state=candidate;reports=JSON.parse(JSON.stringify(result.reports));revision=Number.isInteger(snapshot.revision)?snapshot.revision:0;hydrated=true;}});
function assertReady(){if(!hydrated)throw Object.assign(Error('Await runtime.start() before accessing data'),{code:'NOT_HYDRATED'});}
async function start(){return hydration.start();}
function getState(){assertReady();return JSON.parse(JSON.stringify(state));}
function getReports(){assertReady();return JSON.parse(JSON.stringify(reports));}
async function execute(name,input){assertReady();return mutation.execute(name,input);}
async function flush(){assertReady();const [mut,persist]=await Promise.all([mutation.flush(),persistence.flush()]);return Object.freeze({ok:mut.ok&&persist.pending===0,mutation:mut,persistence,revision});}
function status(){return Object.freeze({hydrated,revision,source:hydration.status().source,mutation:bridge.status(),persistence:persistence.status()});}
return Object.freeze({start,getState,getReports,execute,flush,status,register:mutation.register,subscribe:mutation.subscribe,operationNames:mutation.operationNames,close(){if(typeof repository.close==='function')repository.close();}});
}
return Object.freeze({create});
});

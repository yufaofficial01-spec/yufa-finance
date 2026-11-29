/* Stage 1F-C4.6: one registry for domain candidate-state mutations.
 * This module does not persist. The injected async mutation API owns durable commit.
 */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.YufaDomainMutationRegistry=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const REQUIRED='required';
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
function register(api,deps){
 if(!api||typeof api.register!=='function')throw new TypeError('Async mutation API with register() is required.');
 deps=deps||{};const registered=[];
 function add(name,validate,build){if(typeof build!=='function')throw new TypeError('Missing builder for '+name);api.register(name,{policy:REQUIRED,reason:name,validateInput:validate,reduce(state,input){const result=build(state,input);if(!result||result.ok!==true||!plain(result.state)){const e=new Error(result?.error||('Mutation '+name+' ditolak.'));e.code=result?.code||'DOMAIN_VALIDATION_FAILED';e.details=result?.blockers||result?.errors||null;throw e;}return result.state;}});registered.push(name);}
 const has=(key,fn)=>{if(typeof deps[key]==='function')fn(deps[key]);};
 const id=x=>(typeof x==='string'||typeof x==='number')&&String(x).trim()!=='';
 const input=x=>plain(x);
 has('buildWallet',(b)=>{for(const [action,key] of [['create','wallet.create'],['update','wallet.update'],['delete','wallet.delete']])add(key,x=>action==='create'?input(x):action==='update'?plain(x)&&id(x.walletId)&&input(x.input):plain(x)&&id(x.walletId),(s,x)=>b(s,action,x.walletId||null,action==='create'?x:(x.input||null)));});
 has('buildTransaction',(b)=>{for(const [action,key] of [['create','transaction.create'],['update','transaction.update'],['delete','transaction.delete']])add(key,x=>action==='create'?input(x):action==='update'?plain(x)&&id(x.transactionId)&&input(x.input):plain(x)&&id(x.transactionId),(s,x)=>b(s,action,x.transactionId||null,action==='create'?x:(x.input||null)));});
 has('buildDream',(b)=>{for(const [action,key] of [['create','dream.create'],['update','dream.update'],['delete','dream.delete']])add(key,x=>action==='create'?input(x):action==='update'?plain(x)&&id(x.dreamId)&&input(x.input):plain(x)&&id(x.dreamId),(s,x)=>b(s,action,x.dreamId||null,action==='create'?x:(x.input||null)));});
 has('buildBudget',(b)=>{for(const [action,key] of [['create','budget.create'],['update','budget.update'],['delete','budget.delete'],['archive','budget.archive'],['activate','budget.activate']])add(key,x=>action==='create'?input(x):action==='update'?plain(x)&&id(x.budgetId)&&input(x.input):plain(x)&&id(x.budgetId),(s,x)=>b(s,action,x.budgetId||null,action==='create'?x:(x.input||null)));});
 has('buildBill',(b)=>{for(const [action,key] of [['create','bill.create'],['update','bill.update'],['delete','bill.delete'],['activate','bill.activate'],['deactivate','bill.deactivate']])add(key,x=>action==='create'?input(x):action==='update'?plain(x)&&id(x.billId)&&input(x.input):plain(x)&&id(x.billId),(s,x)=>b(s,action,x.billId||null,action==='create'?x:(x.input||null)));});
 has('buildBillPayment',(b)=>add('bill.pay',x=>plain(x)&&id(x.billId)&& (x.input===undefined||plain(x.input)),(s,x)=>b(s,x.billId,x.input||{})));
 // Extra operations are supplied by already-tested category, backup, and preference adapters.
 for(const [name,descriptor] of Object.entries(deps.extraOperations||{})){if(!name||!plain(descriptor)||descriptor.policy!==REQUIRED||typeof descriptor.reduce!=='function')throw new TypeError('Invalid required extra operation: '+name);api.register(name,descriptor);registered.push(name);}
 return Object.freeze({operationNames:Object.freeze(registered.slice()),policy:REQUIRED});
}
return Object.freeze({register,policy:REQUIRED});
});

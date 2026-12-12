'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const ledger = require('../investment-transaction-ledger.js');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'worker.js'), 'utf8');
const testSource = source
  .replace('import { buildPushPayload } from "@block65/webcrypto-web-push";','const buildPushPayload = async () => ({ method:"POST" });')
  .replace('import { getDueAgendaReminders } from "./agenda-reminders.mjs";','const getDueAgendaReminders = () => [];')
  .replace('import { DurableObject } from "cloudflare:workers";','class DurableObject { constructor(ctx,env){ this.ctx=ctx; this.env=env; } }')
  .replace('import { nextMinuteBoundary } from "./agenda-clock.mjs";','const nextMinuteBoundary = nowMs => (Math.floor(nowMs/60000)+1)*60000;')
  .replace('import "./investment-transaction-ledger.js";','');
const moduleUrl = 'data:text/javascript;base64,' + Buffer.from(testSource).toString('base64');
globalThis.YufaInvestmentLedger = ledger;

async function loadWorker() {
  const module = await import(moduleUrl);
  return module.default;
}
function limiter(allowed = true) {
  return {
    idFromName:name=>name,
    get:id=>({fetch:async()=>new Response(JSON.stringify({allowed,retryAfter:60}),{status:200,headers:{'content-type':'application/json'}})})
  };
}
function request(body, authorization = 'Bearer abcdefghijklmnopqrstuvwxyz1234567890') {
  return new Request('https://app.example/ai/assistant',{
    method:'POST',
    headers:{'content-type':'application/json','origin':'https://app.example',...(authorization?{authorization}:{})},
    body:JSON.stringify(body)
  });
}

const TEST_SUPABASE_ENV = Object.freeze({
  YUFA_SUPABASE_URL: 'https://hepnfyfyxjytwvwmwbqo.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_key_for_ci_1234567890'
});
function fetchWorker(worker, request, env = {}) {
  return fetchWorker(worker, request, { ...TEST_SUPABASE_ENV, ...env });
}

test('AI endpoint derives account identity from verified Supabase session, not frontend userId', async () => {
  const worker = await loadWorker();
  const originalFetch = global.fetch;
  const verifiedUserId = '11111111-2222-4333-8444-555555555555';
  const seen = [];
  global.fetch = async (url,init={}) => {
    const parsed = new URL(typeof url === 'string' ? url : url.url);
    seen.push({url:parsed.toString(),headers:init.headers || {}});
    if (parsed.pathname === '/auth/v1/user') {
      return Response.json({id:verifiedUserId});
    }
    if (parsed.pathname === '/rest/v1/yufa_user_data') {
      return Response.json([{state:{wallets:[{id:'cash-a',name:'Tunai A',type:'cash',balance:1000000}],transactions:[]},revision:7}]);
    }
    if (parsed.hostname === 'generativelanguage.googleapis.com') {
      return Response.json({candidates:[{content:{parts:[{text:'Saldo dompet Tunai A tercatat Rp1.000.000.'}]}}]});
    }
    throw new Error('Unexpected outbound request: ' + parsed.pathname);
  };
  try {
    const response = await fetchWorker(worker, request({mode:'assistant',question:'Berapa saldo saya?',userId:'99999999-9999-4999-8999-999999999999'}),{
      GEMINI_API_KEY:'server-only-test-key',
      YUFA_AI_RATE_LIMITER:limiter()
    });
    const payload = await response.json();
    assert.equal(response.status,200);
    assert.equal(payload.provider,'gemini');
    assert.match(payload.answer,/Tunai A/);
    const dataRequest = seen.find(item=>new URL(item.url).pathname === '/rest/v1/yufa_user_data');
    assert.ok(dataRequest);
    assert.equal(new URL(dataRequest.url).searchParams.get('user_id'),'eq.' + verifiedUserId);
    assert.notEqual(new URL(dataRequest.url).searchParams.get('user_id'),'eq.99999999-9999-4999-8999-999999999999');
    assert.ok(seen.filter(item=>new URL(item.url).hostname==='hepnfyfyxjytwvwmwbqo.supabase.co').every(item=>item.headers.Authorization === 'Bearer abcdefghijklmnopqrstuvwxyz1234567890'));
  } finally {
    global.fetch = originalFetch;
  }
});

test('AI endpoint rejects missing authentication before reading account data', async () => {
  const worker = await loadWorker();
  const originalFetch = global.fetch;
  let calls = 0;
  global.fetch = async () => { calls += 1; throw new Error('Must not fetch'); };
  try {
    const response = await fetchWorker(worker, request({mode:'assistant',question:'Saldo?'},''),{YUFA_AI_RATE_LIMITER:limiter()});
    assert.equal(response.status,401);
    assert.equal(calls,0);
  } finally {
    global.fetch = originalFetch;
  }
});

test('AI endpoint fails closed when the per-user Durable Object rate limit is exceeded', async () => {
  const worker = await loadWorker();
  const originalFetch = global.fetch;
  let calls = 0;
  global.fetch = async url => {
    calls += 1;
    const parsed = new URL(typeof url === 'string' ? url : url.url);
    if (parsed.pathname === '/auth/v1/user') return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if (parsed.pathname === '/rest/v1/yufa_user_data') return Response.json([{state:{wallets:[],transactions:[]}}]);
    throw new Error('Unexpected outbound request');
  };
  try {
    const response = await fetchWorker(worker, request({mode:'assistant',question:'Saldo?'}),{YUFA_AI_RATE_LIMITER:limiter(false)});
    const payload = await response.json();
    assert.equal(response.status,429);
    assert.equal(payload.code,'RATE_LIMITED');
    assert.equal(calls,1);
  } finally {
    global.fetch = originalFetch;
  }
});


test('AI endpoint rejects an invalid Supabase access token before reading account data', async () => {
  const worker = await loadWorker();
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async url => {
    const parsed = new URL(typeof url === 'string' ? url : url.url);
    calls.push(parsed.pathname);
    if (parsed.pathname === '/auth/v1/user') {
      return Response.json({message:'invalid token'},{status:401});
    }
    throw new Error('Account data must not be read for an invalid token');
  };
  try {
    const response = await fetchWorker(worker, request({mode:'assistant',question:'Berapa saldo saya?'}),{
      YUFA_AI_RATE_LIMITER:limiter()
    });
    assert.equal(response.status,401);
    assert.deepEqual(calls,['/auth/v1/user']);
  } finally {
    global.fetch = originalFetch;
  }
});

test('AI endpoint distinguishes invalid sessions from Supabase Auth provider failures', async () => {
  const worker = await loadWorker();
  const originalFetch = global.fetch;
  const scenarios = [
    { status: 401, body: JSON.stringify({ message: 'invalid token' }), expectedStatus: 401, code: 'AUTH_REQUIRED' },
    { status: 403, body: JSON.stringify({ message: 'forbidden' }), expectedStatus: 403, code: 'AUTH_FORBIDDEN' },
    { status: 429, body: JSON.stringify({ message: 'rate limited' }), retryAfter: '17', expectedStatus: 429, code: 'AUTH_PROVIDER_RATE_LIMITED' },
    { status: 500, body: JSON.stringify({ message: 'upstream error' }), expectedStatus: 503, code: 'AUTH_SERVICE_UNAVAILABLE' },
    { status: 502, body: JSON.stringify({ message: 'upstream error' }), expectedStatus: 503, code: 'AUTH_SERVICE_UNAVAILABLE' },
    { status: 404, body: JSON.stringify({ message: 'unexpected endpoint response' }), expectedStatus: 502, code: 'AUTH_PROVIDER_ERROR' },
    { status: 200, body: 'not-json', expectedStatus: 502, code: 'AUTH_PROVIDER_ERROR' }
  ];
  try {
    for (const scenario of scenarios) {
      const calls = [];
      global.fetch = async url => {
        calls.push(new URL(typeof url === 'string' ? url : url.url).pathname);
        return new Response(scenario.body, {
          status: scenario.status,
          headers: {
            'content-type': 'application/json',
            ...(scenario.retryAfter ? { 'retry-after': scenario.retryAfter } : {})
          }
        });
      };
      const response = await fetchWorker(worker, 
        request({ mode: 'assistant', question: 'Berapa saldo saya?' }),
        { YUFA_AI_RATE_LIMITER: limiter() }
      );
      const payload = await response.json();
      assert.equal(response.status, scenario.expectedStatus, 'unexpected HTTP mapping for upstream ' + scenario.status);
      assert.equal(payload.code, scenario.code, 'unexpected error code for upstream ' + scenario.status);
      assert.deepEqual(calls, ['/auth/v1/user'], 'account data must not be read when Auth verification fails');
      if (scenario.retryAfter) assert.equal(response.headers.get('Retry-After'), '17');
    }

    global.fetch = async () => { throw new TypeError('Failed to fetch'); };
    const networkResponse = await fetchWorker(worker, 
      request({ mode: 'assistant', question: 'Berapa saldo saya?' }),
      { YUFA_AI_RATE_LIMITER: limiter() }
    );
    assert.equal(networkResponse.status, 503);
    assert.equal((await networkResponse.json()).code, 'AUTH_SERVICE_UNAVAILABLE');
  } finally {
    global.fetch = originalFetch;
  }
});

test('AI transaction parsing returns a local reviewable draft and never persists a transaction', async () => {
  const worker = await loadWorker();
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async url => {
    const parsed = new URL(typeof url === 'string' ? url : url.url);
    calls.push(parsed.pathname);
    if (parsed.pathname === '/auth/v1/user') {
      return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    }
    if (parsed.pathname === '/rest/v1/yufa_user_data') {
      return Response.json([{
        state:{
          wallets:[{id:'cash',name:'Tunai',type:'cash',balance:1000000}],
          transactions:[]
        },
        revision:3
      }]);
    }
    throw new Error('Unexpected outbound request: ' + parsed.pathname);
  };
  try {
    const response = await fetchWorker(worker, request({
      mode:'parse-transaction',
      text:'Beli bensin Rp30.000 hari ini'
    }),{YUFA_AI_RATE_LIMITER:limiter()});
    const payload = await response.json();
    assert.equal(response.status,200);
    assert.equal(payload.provider,'local');
    assert.equal(payload.requiresConfirmation,true);
    assert.equal(payload.draft.type,'expense');
    assert.equal(payload.draft.amount,30000);
    assert.equal(payload.draft.requiresReview,true);
    assert.deepEqual(calls,['/auth/v1/user','/rest/v1/yufa_user_data']);
  } finally {
    global.fetch = originalFetch;
  }
});


test('AI date validation rejects impossible calendar dates instead of accepting ISO-shaped strings', () => {
  const context = {};
  const start = source.indexOf('function utcDateString');
  const end = source.indexOf('async function readAuthenticatedFinancialState', start);
  vm.runInNewContext(source.slice(start, end), context);
  assert.equal(context.aiValidDateString('2026-02-28'), true);
  assert.equal(context.aiValidDateString('2024-02-29'), true);
  assert.equal(context.aiValidDateString('2026-02-29'), false);
  assert.equal(context.aiValidDateString('2026-02-31'), false);
  assert.equal(context.aiValidDateString('28-02-2026'), false);
});

test('AI provider falls back to a reviewable local draft when its response contains an impossible date', async () => {
  const worker = await loadWorker();
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async url => {
    const parsed = new URL(typeof url === 'string' ? url : url.url);
    calls.push(parsed.pathname);
    if (parsed.pathname === '/auth/v1/user') return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if (parsed.pathname === '/rest/v1/yufa_user_data') {
      return Response.json([{state:{wallets:[{id:'cash',name:'Tunai',type:'cash',balance:1000000}],transactions:[]}}]);
    }
    if (parsed.hostname === 'api.openai.com') {
      return Response.json({choices:[{message:{content:JSON.stringify({
        type:'expense',amount:30000,date:'2026-02-31',category:'Transportasi',note:'Beli bensin',walletName:'Tunai'
      })}}]});
    }
    throw new Error('Unexpected outbound request: ' + parsed.pathname);
  };
  try {
    const response = await fetchWorker(worker, request({mode:'parse-transaction',text:'Beli bensin Rp30.000 hari ini'}),{
      YUFA_AI_RATE_LIMITER:limiter(),YUFA_AI_API_KEY:'test-only-provider-key'
    });
    const payload = await response.json();
    assert.equal(response.status,200);
    assert.equal(payload.provider,'local');
    assert.equal(payload.requiresConfirmation,true);
    assert.equal(payload.draft.requiresReview,true);
    assert.match(payload.notice,/validasi|gagal/i);
    assert.deepEqual(calls,['/auth/v1/user','/rest/v1/yufa_user_data','/v1/chat/completions']);
  } finally {
    global.fetch = originalFetch;
  }
});


test('AI transaction parser rejects ambiguous type and incomplete transfers instead of defaulting to expense', async () => {
  const worker = await loadWorker();
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async url => {
    const parsed = new URL(typeof url === 'string' ? url : url.url);
    calls.push(parsed.pathname);
    if (parsed.pathname === '/auth/v1/user') return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if (parsed.pathname === '/rest/v1/yufa_user_data') {
      return Response.json([{state:{wallets:[
        {id:'cash',name:'Tunai',type:'cash',balance:1000000},
        {id:'bank',name:'Bank',type:'bank',balance:1000000}
      ],transactions:[]}}]);
    }
    throw new Error('Unexpected request: ' + parsed.pathname);
  };
  try {
    const ambiguous = await fetchWorker(worker, request({mode:'parse-transaction',text:'Rp30.000 hari ini'}),{YUFA_AI_RATE_LIMITER:limiter()});
    const ambiguousPayload = await ambiguous.json();
    assert.equal(ambiguous.status,422);
    assert.equal(ambiguousPayload.code,'AMBIGUOUS_TRANSACTION');

    const incompleteTransfer = await fetchWorker(worker, request({mode:'parse-transaction',text:'Transfer Rp30.000 dari Tunai hari ini'}),{YUFA_AI_RATE_LIMITER:limiter()});
    const transferPayload = await incompleteTransfer.json();
    assert.equal(incompleteTransfer.status,422);
    assert.equal(transferPayload.code,'AMBIGUOUS_TRANSACTION');

    const clearExpense = await fetchWorker(worker, request({mode:'parse-transaction',text:'Beli bensin Rp30.000 dari Tunai hari ini'}),{YUFA_AI_RATE_LIMITER:limiter()});
    const expensePayload = await clearExpense.json();
    assert.equal(clearExpense.status,200);
    assert.equal(expensePayload.draft.type,'expense');
    assert.equal(expensePayload.draft.walletName,null);
    assert.deepEqual(calls,['/auth/v1/user','/rest/v1/yufa_user_data','/auth/v1/user','/rest/v1/yufa_user_data','/auth/v1/user','/rest/v1/yufa_user_data']);
  } finally {
    global.fetch = originalFetch;
  }
});


test('Gemini text assistant uses server secret and authenticated account context', async () => {
  const worker = await loadWorker();
  const originalFetch = global.fetch;
  const calls = [];
  global.fetch = async (url, init = {}) => {
    const parsed = new URL(typeof url === 'string' ? url : url.url);
    calls.push({url:parsed.toString(),init});
    if (parsed.pathname === '/auth/v1/user') return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if (parsed.pathname === '/rest/v1/yufa_user_data') {
      return Response.json([{state:{wallets:[{id:'cash',name:'Tunai',type:'cash',balance:500000}],transactions:[]}}]);
    }
    if (parsed.hostname === 'generativelanguage.googleapis.com') {
      const payload = JSON.parse(init.body);
      assert.match(payload.contents.at(-1).parts[0].text,/Berapa saldo/);
      assert.ok(payload.systemInstruction.parts[0].text.includes('konteks akun terverifikasi'));
      return Response.json({candidates:[{content:{parts:[{text:'Saldo dompet Tunai tercatat Rp500.000.'}]}}]});
    }
    throw new Error('Unexpected outbound request: ' + parsed.pathname);
  };
  try {
    const response = await fetchWorker(worker, request({mode:'assistant',question:'Berapa saldo dompet saya?'}),{
      GEMINI_API_KEY:'server-only-test-key',
      GEMINI_MODEL:'gemini-3.6-flash',
      YUFA_AI_RATE_LIMITER:limiter()
    });
    const payload = await response.json();
    assert.equal(response.status,200);
    assert.equal(payload.provider,'gemini');
    assert.match(payload.answer,/Rp500\.000/);
    const geminiBody = JSON.parse(calls.find(call=>new URL(call.url).hostname==='generativelanguage.googleapis.com').init.body);
    assert.equal(geminiBody.generationConfig.thinkingConfig.thinkingLevel,'LOW');
    assert.equal(geminiBody.generationConfig.temperature,undefined);
    assert.equal(geminiBody.tools[0].functionDeclarations[0].parameters.type,'OBJECT');
    assert.equal(geminiBody.tools[0].functionDeclarations[0].parameters.properties.amount.type,'NUMBER');
    const geminiCall = calls.find(call=>new URL(call.url).hostname==='generativelanguage.googleapis.com');
    assert.ok(geminiCall);
    assert.equal(new Headers(geminiCall.init.headers).get('x-goog-api-key'),'server-only-test-key');
  } finally { global.fetch = originalFetch; }
});

test('Smart Finance Assistant chat does not silently use OpenAI when Gemini is not configured', async () => {
  const worker=await loadWorker();
  const originalFetch=global.fetch;
  let providerCalls=0;
  global.fetch=async url=>{
    const parsed=new URL(typeof url==='string'?url:url.url);
    if(parsed.pathname==='/auth/v1/user')return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if(parsed.pathname==='/rest/v1/yufa_user_data')return Response.json([{state:{wallets:[],transactions:[]}}]);
    if(parsed.hostname==='api.openai.com'||parsed.hostname==='generativelanguage.googleapis.com'){providerCalls+=1;throw new Error('No model provider request should occur');}
    throw new Error('Unexpected outbound request: '+parsed.pathname);
  };
  try{
    const response=await fetchWorker(worker, request({mode:'assistant',question:'Halo'}),{
      OPENAI_API_KEY:'legacy-test-key',AI_PROVIDER:'openai',YUFA_AI_RATE_LIMITER:limiter()
    });
    const payload=await response.json();
    assert.equal(response.status,503);
    assert.equal(payload.code,'GEMINI_NOT_CONFIGURED');
    assert.equal(providerCalls,0);
  }finally{global.fetch=originalFetch;}
});

test('Gemini receipt scan fails over to a distinct Gemini model after a model-specific 429', async () => {
  const worker=await loadWorker();
  const originalFetch=global.fetch;
  const attemptedModels=[];
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  global.fetch=async (url,init={})=>{
    const parsed=new URL(typeof url==='string'?url:url.url);
    if(parsed.pathname==='/auth/v1/user')return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if(parsed.pathname==='/rest/v1/yufa_user_data')return Response.json([{state:{wallets:[{id:'cash',name:'Tunai',type:'cash',balance:500000}],transactions:[]}}]);
    if(parsed.hostname==='generativelanguage.googleapis.com'){
      const model=decodeURIComponent(parsed.pathname.split('/models/')[1].split(':')[0]);
      attemptedModels.push(model);
      if(model==='gemini-3.8-flash')return Response.json({error:{code:429,status:'RESOURCE_EXHAUSTED',message:'Model quota reached.'}},{status:429,headers:{'Retry-After':'60'}});
      assert.equal(model,'gemini-3.7-flash');
      const requestBody=JSON.parse(init.body);
      assert.ok(requestBody.contents[0].parts.some(part=>part.inlineData));
      return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({
        type:'expense',amount:42000,date:today,merchant:'Toko Contoh',itemsSummary:'Barang',note:'Belanja',
        paymentMethod:'Tunai',category:'Belanja & Kebutuhan',walletName:'Tunai',toWalletName:null,
        adminFee:0,confidence:'high',clarification:null
      })}]}}]});
    }
    throw new Error('Unexpected outbound request: '+parsed.pathname);
  };
  try{
    const response=await fetchWorker(worker, request({mode:'receipt-scan',image:{mimeType:'image/jpeg',data:'aGVsbG8='}}),{
      GEMINI_API_KEY:'server-only-test-key',YUFA_AI_RATE_LIMITER:limiter()
    });
    const payload=await response.json();
    assert.equal(response.status,200);
    assert.equal(payload.ok,true);
    assert.equal(payload.provider,'gemini');
    assert.equal(payload.draft.amount,42000);
    assert.deepEqual(attemptedModels,['gemini-3.8-flash','gemini-3.7-flash']);
  }finally{global.fetch=originalFetch;}
});

test('Gemini receipt scan does not conceal non-retryable credential errors behind another model', async () => {
  const worker=await loadWorker();
  const originalFetch=global.fetch;
  const attemptedModels=[];
  global.fetch=async url=>{
    const parsed=new URL(typeof url==='string'?url:url.url);
    if(parsed.pathname==='/auth/v1/user')return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if(parsed.pathname==='/rest/v1/yufa_user_data')return Response.json([{state:{wallets:[],transactions:[]}}]);
    if(parsed.hostname==='generativelanguage.googleapis.com'){
      attemptedModels.push(decodeURIComponent(parsed.pathname.split('/models/')[1].split(':')[0]));
      return Response.json({error:{code:403,status:'PERMISSION_DENIED',message:'API key denied.'}},{status:403});
    }
    throw new Error('Unexpected outbound request: '+parsed.pathname);
  };
  try{
    const response=await fetchWorker(worker, request({mode:'receipt-scan',image:{mimeType:'image/jpeg',data:'aGVsbG8='}}),{
      GEMINI_API_KEY:'server-only-test-key',YUFA_AI_RATE_LIMITER:limiter()
    });
    const payload=await response.json();
    assert.equal(response.status,502);
    assert.equal(payload.code,'GEMINI_AUTH_REJECTED');
    assert.deepEqual(attemptedModels,['gemini-3.8-flash']);
  }finally{global.fetch=originalFetch;}
});

test('Gemini depleted prepaid credits use a billing error rather than a false model-rate-limit message', async () => {
  const worker=await loadWorker();
  const originalFetch=global.fetch;
  global.fetch=async url=>{
    const parsed=new URL(typeof url==='string'?url:url.url);
    if(parsed.pathname==='/auth/v1/user')return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if(parsed.pathname==='/rest/v1/yufa_user_data')return Response.json([{state:{wallets:[],transactions:[]}}]);
    if(parsed.hostname==='generativelanguage.googleapis.com')return Response.json({error:{code:402,status:'PAYMENT_REQUIRED',message:'Prepaid credits exhausted.'}},{status:402});
    throw new Error('Unexpected outbound request: '+parsed.pathname);
  };
  try{
    const response=await fetchWorker(worker, request({mode:'receipt-scan',image:{mimeType:'image/jpeg',data:'aGVsbG8='}}),{
      GEMINI_API_KEY:'server-only-test-key',YUFA_AI_RATE_LIMITER:limiter()
    });
    const payload=await response.json();
    assert.equal(response.status,503);
    assert.equal(payload.code,'GEMINI_BILLING_REQUIRED');
  }finally{global.fetch=originalFetch;}
});
test('Gemini receipt scan reports an accurate Retry-After after every eligible model is quota-limited', async () => {
  const worker=await loadWorker();
  const originalFetch=global.fetch;
  const attemptedModels=[];
  global.fetch=async url=>{
    const parsed=new URL(typeof url==='string'?url:url.url);
    if(parsed.pathname==='/auth/v1/user')return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if(parsed.pathname==='/rest/v1/yufa_user_data')return Response.json([{state:{wallets:[],transactions:[]}}]);
    if(parsed.hostname==='generativelanguage.googleapis.com'){
      attemptedModels.push(decodeURIComponent(parsed.pathname.split('/models/')[1].split(':')[0]));
      return Response.json({error:{code:429,status:'RESOURCE_EXHAUSTED',message:'Model quota reached.'}},{status:429,headers:{'Retry-After':'60'}});
    }
    throw new Error('Unexpected outbound request: '+parsed.pathname);
  };
  try{
    const response=await fetchWorker(worker, request({mode:'receipt-scan',image:{mimeType:'image/jpeg',data:'aGVsbG8='}}),{
      GEMINI_API_KEY:'server-only-test-key',YUFA_AI_RATE_LIMITER:limiter()
    });
    const payload=await response.json();
    assert.equal(response.status,429);
    assert.equal(payload.code,'RATE_LIMITED');
    assert.match(payload.message,/60 detik/);
    assert.equal(payload.retryAfter,60);
    assert.equal(response.headers.get('Retry-After'),'60');
    assert.deepEqual(attemptedModels,['gemini-3.8-flash','gemini-3.7-flash','gemini-3.6-flash','gemini-3.5-flash-lite','gemini-3.1-flash-lite']);
  }finally{global.fetch=originalFetch;}
});

test('Gemini receipt vision receives transient image data and returns a draft without persistence', async () => {
  const worker = await loadWorker();
  const originalFetch = global.fetch;
  const calls = [];
  const today = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  global.fetch = async (url, init = {}) => {
    const parsed = new URL(typeof url === 'string' ? url : url.url);
    calls.push(parsed.pathname);
    if (parsed.pathname === '/auth/v1/user') return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if (parsed.pathname === '/rest/v1/yufa_user_data') {
      return Response.json([{state:{wallets:[{id:'cash',name:'Tunai',type:'cash',balance:500000}],transactions:[]}}]);
    }
    if (parsed.hostname === 'generativelanguage.googleapis.com') {
      const payload = JSON.parse(init.body);
      const imagePart = payload.contents[0].parts.find(part=>part.inlineData);
      assert.ok(imagePart);
      assert.equal(imagePart.inlineData.mimeType,'image/jpeg');
      assert.equal(imagePart.inlineData.data,'aGVsbG8=');
      return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({
        type:'expense',amount:25000,date:today,merchant:'Warung Contoh',
        note:'Makan siang',itemsSummary:'Nasi goreng dan teh',paymentMethod:'QRIS',category:'Makanan & Minuman',
        walletName:'Tunai',toWalletName:null,adminFee:0,confidence:'high',clarification:null
      })}]}}]});
    }
    throw new Error('Unexpected outbound request: ' + parsed.pathname);
  };
  try {
    const response = await fetchWorker(worker, request({mode:'receipt-scan',image:{mimeType:'image/jpeg',data:'aGVsbG8='}}),{
      GEMINI_API_KEY:'server-only-test-key',
      YUFA_AI_RATE_LIMITER:limiter()
    });
    const payload = await response.json();
    assert.equal(response.status,200);
    assert.equal(payload.provider,'gemini');
    assert.equal(payload.requiresConfirmation,true);
    assert.equal(payload.draft.amount,25000);
    assert.equal(payload.draft.walletName,undefined);
    assert.equal(payload.draft.toWalletName,undefined);
    assert.equal(payload.draft.merchant,'Warung Contoh');
    assert.equal(payload.draft.itemsSummary,'Nasi goreng dan teh');
    assert.equal(payload.draft.paymentMethod,'QRIS');
    assert.equal(payload.draft.date,today);
    assert.deepEqual(calls,['/auth/v1/user','/rest/v1/yufa_user_data','/v1beta/models/gemini-3.8-flash:generateContent']);
  } finally { global.fetch = originalFetch; }
});



test('Gemini receipt scan keeps an unreadable date empty for explicit user review', async () => {
  const worker = await loadWorker();
  const originalFetch = global.fetch;
  global.fetch = async (url, init = {}) => {
    const parsed = new URL(typeof url === 'string' ? url : url.url);
    if (parsed.pathname === '/auth/v1/user') return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if (parsed.pathname === '/rest/v1/yufa_user_data') {
      return Response.json([{state:{wallets:[{id:'cash',name:'Tunai',type:'cash',balance:500000}],transactions:[]}}]);
    }
    if (parsed.hostname === 'generativelanguage.googleapis.com') {
      const payload = JSON.parse(init.body);
      assert.ok(payload.contents[0].parts.some(part=>part.inlineData));
      return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({
        type:'expense',amount:25000,date:null,merchant:'Warung Contoh',
        itemsSummary:'Air mineral',note:'Pembelian',paymentMethod:null,
        category:'Makanan & Minuman',walletName:'Tunai',toWalletName:null,
        adminFee:0,confidence:'medium',clarification:'Tanggal tidak tercetak.'
      })}]}}]});
    }
    throw new Error('Unexpected outbound request: ' + parsed.pathname);
  };
  try {
    const response = await fetchWorker(worker, request({mode:'receipt-scan',image:{mimeType:'image/jpeg',data:'aGVsbG8='}}),{
      GEMINI_API_KEY:'server-only-test-key',
      YUFA_AI_RATE_LIMITER:limiter()
    });
    const payload = await response.json();
    assert.equal(response.status,200);
    assert.equal(payload.draft.date,null);
    assert.equal(payload.draft.clarification,'Tanggal tidak tercetak.');
    assert.equal(payload.draft.itemsSummary,'Air mineral');
  } finally { global.fetch = originalFetch; }
});

test('Gemini general conversation answers greetings, arithmetic, and preserves multi-turn history', async () => {
  const worker = await loadWorker();
  const originalFetch = global.fetch;
  const questions = [
    {question:'Apa kabar?',answer:'Saya baik, terima kasih sudah bertanya!'},
    {question:'Sepuluh tambah sembilan berapa?',answer:'10 + 9 = 19.'},
    {
      question:'Kenapa hasil perhitungan tadi adalah 19?',
      answer:'Karena sepuluh ditambah sembilan sama dengan sembilan belas.',
      messages:[
        {role:'user',content:'Halo Queenie.'},
        {role:'assistant',content:'Halo! Ada yang bisa saya bantu?'},
        {role:'user',content:'Aku ingin tahu hasil sepuluh tambah sembilan.'},
        {role:'assistant',content:'Hasilnya 19.'}
      ]
    }
  ];
  try {
    for (const item of questions) {
      const calls = [];
      global.fetch = async (url, init = {}) => {
        const parsed = new URL(typeof url === 'string' ? url : url.url);
        calls.push(parsed.pathname);
        if (parsed.pathname === '/auth/v1/user') return Response.json({id:'11111111-2222-4333-8444-555555555555'});
        if (parsed.pathname === '/rest/v1/yufa_user_data') {
          return Response.json([{state:{wallets:[{id:'cash',name:'Tunai',type:'cash',balance:500000}],transactions:[]} }]);
        }
        if (parsed.hostname === 'generativelanguage.googleapis.com') {
          const body=JSON.parse(init.body);
          assert.ok(body.systemInstruction.parts[0].text.includes('percakapan umum'));
          assert.ok(body.tools[0].functionDeclarations.some(tool=>tool.name==='propose_finance_action'));
          assert.equal(body.contents.at(-1).role,'user');
          assert.ok(body.contents.at(-1).parts[0].text.includes(item.question));
          if(item.messages){
            const history=body.contents.slice(0,item.messages.length);
            assert.deepEqual(history.map(message=>message.role),['user','model','user','model']);
            assert.deepEqual(history.map(message=>message.parts[0].text),item.messages.map(message=>message.content));
          }
          return Response.json({candidates:[{content:{parts:[{text:item.answer}]}}]});
        }
        throw new Error('Unexpected outbound request: '+parsed.pathname);
      };
      const response=await fetchWorker(worker, request({mode:'assistant',question:item.question,messages:item.messages||[]}),{
        GEMINI_API_KEY:'server-only-test-key',AI_PROVIDER:'openai',
        YUFA_AI_RATE_LIMITER:limiter()
      });
      const payload=await response.json();
      assert.equal(response.status,200);
      assert.equal(payload.ok,true);
      assert.equal(payload.provider,'gemini');
      assert.equal(payload.answer,item.answer);
      assert.deepEqual(calls,['/auth/v1/user','/rest/v1/yufa_user_data','/v1beta/models/gemini-3.8-flash:generateContent']);
    }
  } finally { global.fetch=originalFetch; }
});

test('Gemini function calling returns a validated agenda proposal and does not write account data', async () => {
  const worker=await loadWorker();
  const originalFetch=global.fetch;
  const calls=[];
  global.fetch=async (url,init={})=>{
    const parsed=new URL(typeof url==='string'?url:url.url);
    calls.push(parsed.pathname);
    if(parsed.pathname==='/auth/v1/user')return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if(parsed.pathname==='/rest/v1/yufa_user_data')return Response.json([{state:{wallets:[{id:'cash',name:'Tunai',type:'cash',balance:500000}],transactions:[],customCategories:[]}}]);
    if(parsed.pathname==='/v1beta/models/gemini-3.8-flash:generateContent'){
      const body=JSON.parse(init.body);
      assert.ok(body.tools[0].functionDeclarations.some(tool=>tool.parameters.properties.dueDate.type==='STRING'));
      return Response.json({candidates:[{content:{parts:[{functionCall:{name:'propose_finance_action',args:{
        action:'create_agenda',title:'Rapat proyek',date:'2026-12-09',time:'14:00',note:'Diskusi progres'
      }}}]}}]});
    }
    throw new Error('Unexpected outbound request: '+parsed.pathname);
  };
  try{
    const response=await fetchWorker(worker, request({mode:'assistant',question:'Tambahkan jadwal besok jam 14.00 untuk rapat proyek'}),{GEMINI_API_KEY:'server-only-test-key',YUFA_AI_RATE_LIMITER:limiter()});
    const payload=await response.json();
    assert.equal(response.status,200);
    assert.equal(payload.provider,'gemini');
    assert.equal(payload.action.kind,'create_agenda');
    assert.equal(payload.action.payload.date,'2026-12-09');
    assert.equal(payload.action.payload.time,'14:00');
    assert.deepEqual(calls,['/auth/v1/user','/rest/v1/yufa_user_data','/v1beta/models/gemini-3.8-flash:generateContent']);
  }finally{global.fetch=originalFetch;}
});

test('Gemini function calling asks for clarification when an action wallet is not in the authenticated account', async () => {
  const worker=await loadWorker();
  const originalFetch=global.fetch;
  global.fetch=async (url,init={})=>{
    const parsed=new URL(typeof url==='string'?url:url.url);
    if(parsed.pathname==='/auth/v1/user')return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if(parsed.pathname==='/rest/v1/yufa_user_data')return Response.json([{state:{wallets:[{id:'cash',name:'Tunai',type:'cash',balance:500000}],transactions:[],customCategories:[]}}]);
    if(parsed.pathname==='/v1beta/models/gemini-3.8-flash:generateContent')return Response.json({candidates:[{content:{parts:[{functionCall:{name:'propose_finance_action',args:{
      action:'create_bill',title:'WiFi',amount:250000,category:'Tagihan & Langganan',walletName:'BCA Utama',
      frequency:'monthly',startDate:'2026-12-20',nextDueDate:'2026-12-20'
    }}}]}}]});
    throw new Error('Unexpected outbound request: '+parsed.pathname);
  };
  try{
    const response=await fetchWorker(worker, request({mode:'assistant',question:'Tambahkan tagihan WiFi 250 ribu'}),{GEMINI_API_KEY:'server-only-test-key',YUFA_AI_RATE_LIMITER:limiter()});
    const payload=await response.json();
    assert.equal(response.status,200);
    assert.equal(payload.provider,'gemini');
    assert.equal(payload.action,undefined);
    assert.match(payload.answer,/dompet yang tersedia/i);
  }finally{global.fetch=originalFetch;}
});

test('Gemini assistant fails over to an independent Gemini model after a transient 503', async () => {
  const worker=await loadWorker();
  const originalFetch=global.fetch;
  const originalLog=console.log;
  const attemptedModels=[];
  const capturedLogs=[];
  global.fetch=async (url,init={})=>{
    const parsed=new URL(typeof url==='string'?url:url.url);
    if(parsed.pathname==='/auth/v1/user')return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if(parsed.pathname==='/rest/v1/yufa_user_data')return Response.json([{state:{wallets:[],transactions:[]} }]);
    if(parsed.hostname==='generativelanguage.googleapis.com'){
      const model=decodeURIComponent(parsed.pathname.split('/models/')[1].split(':')[0]);
      attemptedModels.push(model);
      if(model==='gemini-3.8-flash'){
        return Response.json({error:{code:503,status:'UNAVAILABLE',message:'The model is temporarily overloaded.'}},{status:503,headers:{'Retry-After':'0.1'}});
      }
      if(model==='gemini-3.6-flash'){
        return Response.json({
          responseId:'gemini-response-test-123',
          modelVersion:'gemini-3.6-flash',
          usageMetadata:{promptTokenCount:12,candidatesTokenCount:6,totalTokenCount:18,thoughtsTokenCount:0},
          candidates:[{content:{parts:[{text:'Halo! Ada yang bisa saya bantu?'}]}}]
        });
      }
    }
    throw new Error('Unexpected outbound request: '+parsed.pathname);
  };
  console.log=(...args)=>capturedLogs.push(args.join(' '));
  try{
    const response=await fetchWorker(worker, request({mode:'assistant',question:'Kalimat uji yang tidak boleh masuk log.'}),{
      GEMINI_API_KEY:'server-only-test-key',
      YUFA_AI_RATE_LIMITER:limiter()
    });
    const payload=await response.json();
    assert.equal(response.status,200);
    assert.equal(payload.ok,true);
    assert.equal(payload.provider,'gemini');
    assert.match(payload.answer,/Halo/);
    assert.deepEqual(attemptedModels,['gemini-3.8-flash','gemini-3.6-flash']);
    const events=capturedLogs.map(line=>JSON.parse(line)).filter(item=>item.event==='yufa_ai_provider_attempt');
    assert.equal(events.length,2);
    assert.equal(events[0].status,503);
    assert.equal(events[0].providerErrorCode,'UNAVAILABLE');
    assert.equal(events[1].modelVersion,'gemini-3.6-flash');
    assert.equal(events[1].responseId,'gemini-response-test-123');
    assert.equal(events[1].usageMetadata.totalTokenCount,18);
    assert.ok(events.every(item=>typeof item.timestampUtc==='string'&&Date.parse(item.timestampUtc)>0));
    assert.doesNotMatch(capturedLogs.join(' '),/Kalimat uji yang tidak boleh masuk log|server-only-test-key/);
  }finally{
    global.fetch=originalFetch;
    console.log=originalLog;
  }
});

test('Gemini provider outage exhausts only bounded distinct Gemini models and reports its true status', async () => {
  const worker=await loadWorker();
  const originalFetch=global.fetch;
  const attemptedModels=[];
  global.fetch=async url=>{
    const parsed=new URL(typeof url==='string'?url:url.url);
    if(parsed.pathname==='/auth/v1/user')return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if(parsed.pathname==='/rest/v1/yufa_user_data')return Response.json([{state:{wallets:[],transactions:[]} }]);
    if(parsed.hostname==='generativelanguage.googleapis.com'){
      const model=decodeURIComponent(parsed.pathname.split('/models/')[1].split(':')[0]);
      attemptedModels.push(model);
      return Response.json({error:{code:503,status:'UNAVAILABLE',message:'The model is temporarily overloaded.'}},{status:503});
    }
    throw new Error('Unexpected request: '+parsed.pathname);
  };
  try{
    const response=await fetchWorker(worker, request({mode:'assistant',question:'Apa kabar?'}),{
      GEMINI_API_KEY:'server-only-test-key',
      YUFA_AI_RATE_LIMITER:limiter()
    });
    const payload=await response.json();
    assert.equal(response.status,503);
    assert.equal(payload.ok,false);
    assert.equal(payload.code,'GEMINI_OVERLOADED');
    assert.equal(payload.providerStatus,503);
    assert.equal(payload.providerCode,'UNAVAILABLE');
    assert.equal(response.headers.get('X-YUFA-AI-RETRY-HANDLED'),'1');
    assert.deepEqual(attemptedModels,['gemini-3.8-flash','gemini-3.6-flash','gemini-3.5-flash-lite']);
    assert.notEqual(payload.provider,'local');
  }finally{global.fetch=originalFetch;}
});

test('Gemini authentication failures are surfaced distinctly and are not retried against other models', async () => {
  const worker=await loadWorker();
  const originalFetch=global.fetch;
  const attemptedModels=[];
  global.fetch=async url=>{
    const parsed=new URL(typeof url==='string'?url:url.url);
    if(parsed.pathname==='/auth/v1/user')return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if(parsed.pathname==='/rest/v1/yufa_user_data')return Response.json([{state:{wallets:[],transactions:[]} }]);
    if(parsed.hostname==='generativelanguage.googleapis.com'){
      const model=decodeURIComponent(parsed.pathname.split('/models/')[1].split(':')[0]);
      attemptedModels.push(model);
      return Response.json({error:{code:403,status:'PERMISSION_DENIED',message:'The API key has insufficient permissions.'}},{status:403});
    }
    throw new Error('Unexpected request: '+parsed.pathname);
  };
  try{
    const response=await fetchWorker(worker, request({mode:'assistant',question:'Apa kabar?'}),{
      GEMINI_API_KEY:'server-only-test-key',
      YUFA_AI_RATE_LIMITER:limiter()
    });
    const payload=await response.json();
    assert.equal(response.status,502);
    assert.equal(payload.code,'GEMINI_AUTH_REJECTED');
    assert.equal(payload.providerStatus,403);
    assert.equal(payload.providerCode,'PERMISSION_DENIED');
    assert.deepEqual(attemptedModels,['gemini-3.8-flash']);
    assert.doesNotMatch(JSON.stringify(payload),/insufficient permissions|server-only-test-key/);
  }finally{global.fetch=originalFetch;}
});


test('Gemini 429 honors Retry-After before trying a distinct Gemini model', async () => {
  const worker=await loadWorker();
  const originalFetch=global.fetch;
  const attemptedModels=[];
  const startedAt=Date.now();
  global.fetch=async url=>{
    const parsed=new URL(typeof url==='string'?url:url.url);
    if(parsed.pathname==='/auth/v1/user')return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if(parsed.pathname==='/rest/v1/yufa_user_data')return Response.json([{state:{wallets:[],transactions:[]} }]);
    if(parsed.hostname==='generativelanguage.googleapis.com'){
      const model=decodeURIComponent(parsed.pathname.split('/models/')[1].split(':')[0]);
      attemptedModels.push(model);
      if(model==='gemini-3.8-flash'){
        return Response.json({error:{code:429,status:'RESOURCE_EXHAUSTED',message:'Rate limit reached.'}},{status:429,headers:{'Retry-After':'0.1'}});
      }
      return Response.json({candidates:[{content:{parts:[{text:'Gemini kembali tersedia.'}]}}]});
    }
    throw new Error('Unexpected request: '+parsed.pathname);
  };
  try{
    const response=await fetchWorker(worker, request({mode:'assistant',question:'Halo'}),{
      GEMINI_API_KEY:'server-only-test-key',
      YUFA_AI_RATE_LIMITER:limiter()
    });
    const payload=await response.json();
    assert.equal(response.status,200);
    assert.equal(payload.provider,'gemini');
    assert.match(payload.answer,/kembali tersedia/);
    assert.deepEqual(attemptedModels,['gemini-3.8-flash','gemini-3.6-flash']);
    assert.ok(Date.now()-startedAt>=100);
  }finally{global.fetch=originalFetch;}
});

test('Gemini invalid request errors do not trigger retries or alternate model calls', async () => {
  const worker=await loadWorker();
  const originalFetch=global.fetch;
  const attemptedModels=[];
  global.fetch=async url=>{
    const parsed=new URL(typeof url==='string'?url:url.url);
    if(parsed.pathname==='/auth/v1/user')return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if(parsed.pathname==='/rest/v1/yufa_user_data')return Response.json([{state:{wallets:[],transactions:[]} }]);
    if(parsed.hostname==='generativelanguage.googleapis.com'){
      attemptedModels.push(decodeURIComponent(parsed.pathname.split('/models/')[1].split(':')[0]));
      return Response.json({error:{code:400,status:'INVALID_ARGUMENT',message:'Invalid generateContent request.'}},{status:400});
    }
    throw new Error('Unexpected request: '+parsed.pathname);
  };
  try{
    const response=await fetchWorker(worker, request({mode:'assistant',question:'Halo'}),{
      GEMINI_API_KEY:'server-only-test-key',
      YUFA_AI_RATE_LIMITER:limiter()
    });
    const payload=await response.json();
    assert.equal(response.status,502);
    assert.equal(payload.code,'GEMINI_REQUEST_REJECTED');
    assert.equal(payload.providerStatus,400);
    assert.equal(payload.providerCode,'INVALID_ARGUMENT');
    assert.deepEqual(attemptedModels,['gemini-3.8-flash']);
  }finally{global.fetch=originalFetch;}
});

test('Gemini network failure is bounded and can recover through a distinct Gemini model', async () => {
  const worker=await loadWorker();
  const originalFetch=global.fetch;
  const attemptedModels=[];
  global.fetch=async url=>{
    const parsed=new URL(typeof url==='string'?url:url.url);
    if(parsed.pathname==='/auth/v1/user')return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if(parsed.pathname==='/rest/v1/yufa_user_data')return Response.json([{state:{wallets:[],transactions:[]} }]);
    if(parsed.hostname==='generativelanguage.googleapis.com'){
      const model=decodeURIComponent(parsed.pathname.split('/models/')[1].split(':')[0]);
      attemptedModels.push(model);
      if(model==='gemini-3.8-flash')throw new TypeError('fetch failed');
      return Response.json({candidates:[{content:{parts:[{text:'Koneksi model cadangan berhasil.'}]}}]});
    }
    throw new Error('Unexpected request: '+parsed.pathname);
  };
  try{
    const response=await fetchWorker(worker, request({mode:'assistant',question:'Halo'}),{
      GEMINI_API_KEY:'server-only-test-key',
      YUFA_AI_RATE_LIMITER:limiter()
    });
    const payload=await response.json();
    assert.equal(response.status,200);
    assert.equal(payload.provider,'gemini');
    assert.match(payload.answer,/model cadangan/);
    assert.deepEqual(attemptedModels,['gemini-3.8-flash','gemini-3.6-flash']);
  }finally{global.fetch=originalFetch;}
});

test('Gemini server retry completion is not retried again by the browser',()=>{
  assert.ok(source.includes('"X-YUFA-AI-RETRY-HANDLED":"1"'));
  const frontend=fs.readFileSync(path.join(root,'index.html'),'utf8');
  assert.ok(frontend.includes("response.headers.get('X-YUFA-AI-RETRY-HANDLED') === '1'"));
  assert.ok(frontend.includes('!retryHandled'));
});

test('Gemini assistant uses a bounded multi-model provider budget and records sanitized diagnostics',()=>{
  assert.ok(source.includes('const models=[preferred,"gemini-3.6-flash","gemini-3.5-flash-lite"]'));
  assert.ok(source.includes('const providerDeadline=providerStartedAt+16000'));
  assert.ok(source.includes('{timeoutMs:Math.min(9000,remainingProviderMs),maxAttempts:1}'));
  assert.ok(source.includes('event:"yufa_ai_provider_attempt"'));
  assert.ok(source.includes('timestampUtc:new Date().toISOString()'));
  assert.ok(source.includes('providerErrorCode'));
  assert.ok(source.includes('providerMessage'));
  assert.ok(source.includes('responseId'));
  assert.ok(source.includes('usageMetadata'));
});

test('Pages AI requests are forwarded through the secret-bearing production Worker service binding', async () => {
  const worker = await loadWorker();
  let forwarded = null;
  const upstreamResponse = Response.json({ok:true,provider:'gemini'});
  const response = await fetchWorker(worker, request({mode:'assistant',question:'Ringkas keuangan saya'}),{
    YUFA_AI_BACKEND:{
      fetch:async incoming=>{
        forwarded={url:incoming.url,method:incoming.method,authorization:incoming.headers.get('authorization'),body:await incoming.json()};
        return upstreamResponse;
      }
    }
  });
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{ok:true,provider:'gemini'});
  assert.equal(forwarded.url,'https://app.example/ai/assistant');
  assert.equal(forwarded.method,'POST');
  assert.equal(forwarded.authorization,'Bearer abcdefghijklmnopqrstuvwxyz1234567890');
  assert.deepEqual(forwarded.body,{mode:'assistant',question:'Ringkas keuangan saya'});
});


test('Gemini outage returns a sanitized unavailable response instead of a successful local chat answer', async () => {
  const worker = await loadWorker();
  const originalFetch = global.fetch;
  global.fetch = async (url) => {
    const parsed = new URL(typeof url === 'string' ? url : url.url);
    if (parsed.pathname === '/auth/v1/user') return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if (parsed.pathname === '/rest/v1/yufa_user_data') return Response.json([{state:{wallets:[],transactions:[]} }]);
    if (parsed.pathname.startsWith('/v1beta/')) return new Response('upstream unavailable',{status:503});
    throw new Error('Unexpected outbound request: ' + parsed.pathname);
  };
  try {
    const response = await fetchWorker(worker, request({mode:'assistant',question:'Tolong evaluasi kondisi keuangan saya'}),{
      GEMINI_API_KEY:'server-only-test-key',
      YUFA_AI_RATE_LIMITER:limiter()
    });
    const payload = await response.json();
    assert.equal(response.status,503);
    assert.equal(payload.ok,false);
    assert.equal(payload.code,'GEMINI_OVERLOADED');
    assert.equal(payload.providerStatus,503);
    assert.equal(response.headers.get('X-YUFA-AI-RETRY-HANDLED'),'1');
    assert.match(payload.message,/beban tinggi/i);
    assert.notEqual(payload.provider,'local');
    assert.doesNotMatch(JSON.stringify(payload),/INTERNAL_ERROR|AUTH_REQUIRED|server-only-test-key/);
  } finally { global.fetch = originalFetch; }
});

test('Pages AI service binding transparently forwards multipart bodies, auth headers and upstream responses', async () => {
  const worker = await loadWorker();
  const boundary = '----YUFAReceiptBoundary';
  const multipartBody = [
    '--' + boundary,
    'Content-Disposition: form-data; name="mode"',
    '',
    'receipt-scan',
    '--' + boundary,
    'Content-Disposition: form-data; name="image"; filename="receipt.jpg"',
    'Content-Type: image/jpeg',
    '',
    'image-bytes-for-forwarding-test',
    '--' + boundary + '--',
    ''
  ].join('\\r\\n');
  let forwarded = null;
  const upstreamResponse = new Response('forwarded response',{status:202,headers:{
    'Content-Type':'text/plain',
    'X-YUFA-AI-Backend':'verified-test'
  }});
  const response = await fetchWorker(worker, new Request('https://app.example/ai/assistant?source=ios-camera',{
    method:'POST',
    headers:{
      'origin':'https://app.example',
      'content-type':'multipart/form-data; boundary=' + boundary,
      'authorization':'Bearer test-session-token-that-is-not-real',
      'cookie':'sb-yufa-auth-session=opaque-test-cookie'
    },
    body:multipartBody
  }),{
    YUFA_AI_BACKEND:{
      fetch:async incoming=>{
        forwarded={
          url:incoming.url,
          method:incoming.method,
          authorization:incoming.headers.get('authorization'),
          cookie:incoming.headers.get('cookie'),
          contentType:incoming.headers.get('content-type'),
          body:await incoming.text()
        };
        return upstreamResponse;
      }
    }
  });
  assert.equal(response.status,202);
  assert.equal(response.headers.get('X-YUFA-AI-Backend'),'verified-test');
  assert.equal(await response.text(),'forwarded response');
  assert.equal(forwarded.url,'https://app.example/ai/assistant?source=ios-camera');
  assert.equal(forwarded.method,'POST');
  assert.equal(forwarded.authorization,'Bearer test-session-token-that-is-not-real');
  assert.equal(forwarded.cookie,'sb-yufa-auth-session=opaque-test-cookie');
  assert.equal(forwarded.contentType,'multipart/form-data; boundary=' + boundary);
  assert.equal(forwarded.body,multipartBody);
});

test('simple greetings are answered by Gemini instead of a local canned response', async () => {
  const worker=await loadWorker();
  const originalFetch=global.fetch;
  global.fetch=async (url,init={})=>{
    const path=new URL(typeof url==='string'?url:url.url).pathname;
    if(path==='/auth/v1/user')return Response.json({id:'11111111-2222-4333-8444-555555555555'});
    if(path==='/rest/v1/yufa_user_data')return Response.json([{state:{wallets:[],transactions:[]}}]);
    if(path==='/v1beta/models/gemini-3.8-flash:generateContent')return Response.json({candidates:[{content:{parts:[{text:'Halo! Senang bertemu denganmu. Ada yang ingin kamu ceritakan?'}]}}]});
    throw new Error('Unexpected outbound request: '+path);
  };
  try{
    const response=await fetchWorker(worker, request({mode:'assistant',question:'Halo'}),{GEMINI_API_KEY:'server-only-test-key',YUFA_AI_RATE_LIMITER:limiter()});
    const payload=await response.json();
    assert.equal(response.status,200);
    assert.equal(payload.provider,'gemini');
    assert.match(payload.answer,/Senang bertemu/);
  }finally{global.fetch=originalFetch;}
});

test('Gemini interactive retry budget remains bounded', () => {
  assert.match(source,/const AI_PROVIDER_MAX_ATTEMPTS = 2;/);
  assert.match(source,/const AI_PROVIDER_TIMEOUT_MS = 9000;/);
  assert.match(source,/const AI_PROVIDER_MAX_RETRY_AFTER_MS = 1500;/);
  assert.match(source,/visionPayload \? \{timeoutMs:Math.min\(7000,remainingVisionMs\),maxAttempts:1\} : \{timeoutMs:14000,maxAttempts:1\}/);
});


test('Smart Finance Assistant uses only the authenticated account profile name and isolates names between users', async () => {
  const worker = await loadWorker();
  const originalFetch = global.fetch;
  const scenarios = [
    { userId: '11111111-2222-4333-8444-555555555555', name: 'Yusrul', spoof: 'Nama Palsu Dua' },
    { userId: '22222222-3333-4444-8555-666666666666', name: 'Ahmad', spoof: 'Nama Palsu Satu' }
  ];
  try {
    for (const scenario of scenarios) {
      let geminiPayload = null;
      global.fetch = async (url, init = {}) => {
        const parsed = new URL(typeof url === 'string' ? url : url.url);
        if (parsed.pathname === '/auth/v1/user') return Response.json({ id: scenario.userId });
        if (parsed.pathname === '/rest/v1/yufa_user_data') {
          assert.equal(parsed.searchParams.get('user_id'), 'eq.' + scenario.userId);
          return Response.json([{ state: { profile: { name: scenario.name }, wallets: [], transactions: [] }, revision: 4 }]);
        }
        if (parsed.hostname === 'generativelanguage.googleapis.com') {
          geminiPayload = JSON.parse(init.body);
          return Response.json({ candidates: [{ content: { parts: [{ text: 'Baik, saya bantu.' }] } }] });
        }
        throw new Error('Unexpected outbound request: ' + parsed.pathname);
      };
      const response = await fetchWorker(worker, request({
        mode: 'assistant',
        question: 'Halo, bisa bantu?',
        userId: '99999999-9999-4999-8999-999999999999',
        displayName: scenario.spoof,
        profile: { name: scenario.spoof }
      }), { GEMINI_API_KEY: 'server-only-test-key', YUFA_AI_RATE_LIMITER: limiter() });
      const payload = await response.json();
      assert.equal(response.status, 200);
      assert.equal(payload.provider, 'gemini');
      assert.ok(geminiPayload, 'the authenticated request must reach the configured Gemini provider');
      const latest = JSON.parse(geminiPayload.contents.at(-1).parts[0].text);
      assert.equal(latest.authenticatedProfile.displayName, scenario.name);
      assert.doesNotMatch(JSON.stringify(latest), new RegExp(scenario.spoof));
      assert.doesNotMatch(JSON.stringify(latest.verifiedFinancialContext), new RegExp(scenario.name));
      assert.match(geminiPayload.systemInstruction.parts[0].text, /Nama tampilan akun yang terverifikasi/);
      assert.match(geminiPayload.systemInstruction.parts[0].text, /sapaan/);
    }
  } finally {
    global.fetch = originalFetch;
  }
});


test('Smart Finance Assistant responds using the authenticated account language preference', async () => {
  const worker = await loadWorker();
  const originalFetch = global.fetch;
  const cases = [
    { language:'id', expected:/Jawab secara natural, ramah, relevan, dan ringkas dalam Bahasa Indonesia/ },
    { language:'en', expected:/Answer naturally, warmly, clearly, and concisely in English/ },
    { language:'ar', expected:/أجب بشكل طبيعي وودود وواضح وموجز باللغة العربية/ }
  ];
  try {
    for (const scenario of cases) {
      let geminiRequest = null;
      global.fetch = async (url, init = {}) => {
        const parsed = new URL(typeof url === 'string' ? url : url.url);
        if (parsed.pathname === '/auth/v1/user') {
          return Response.json({id:'11111111-2222-4333-8444-555555555555'});
        }
        if (parsed.pathname === '/rest/v1/yufa_user_data') {
          return Response.json([{
            state:{
              settings:{internationalization:{language:scenario.language,timezoneMode:'manual',timezone:'Africa/Casablanca'}},
              wallets:[],transactions:[]
            },
            revision:9
          }]);
        }
        if (parsed.hostname === 'generativelanguage.googleapis.com') {
          geminiRequest = JSON.parse(init.body);
          return Response.json({candidates:[{content:{parts:[{text:'Response language fixture.'}]}}]});
        }
        throw new Error('Unexpected request: ' + parsed.pathname);
      };
      const response = await fetchWorker(worker, request({mode:'assistant',question:'Explain this briefly.'}),{
        GEMINI_API_KEY:'server-only-test-key',
        YUFA_AI_RATE_LIMITER:limiter()
      });
      const payload = await response.json();
      assert.equal(response.status,200);
      assert.equal(payload.provider,'gemini');
      assert.ok(geminiRequest);
      const system = geminiRequest.systemInstruction.parts[0].text;
      assert.match(system,scenario.expected);
      assert.match(system,/If the user explicitly requests a different language|Jika pengguna secara eksplisit meminta bahasa lain/);
      const latest = JSON.parse(geminiRequest.contents.at(-1).parts[0].text);
      assert.equal(latest.verifiedFinancialContext.language,scenario.language);
      assert.equal(latest.verifiedFinancialContext.timeZone,'Africa/Casablanca');
    }
  } finally {
    global.fetch = originalFetch;
  }
});

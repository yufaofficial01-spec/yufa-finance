'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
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
    throw new Error('Unexpected outbound request: ' + parsed.pathname);
  };
  try {
    const response = await worker.fetch(request({mode:'assistant',question:'Berapa saldo saya?',userId:'99999999-9999-4999-8999-999999999999'}),{
      YUFA_AI_RATE_LIMITER:limiter()
    });
    const payload = await response.json();
    assert.equal(response.status,200);
    assert.equal(payload.provider,'local');
    assert.match(payload.answer,/Tunai A/);
    const dataRequest = seen.find(item=>new URL(item.url).pathname === '/rest/v1/yufa_user_data');
    assert.ok(dataRequest);
    assert.equal(new URL(dataRequest.url).searchParams.get('user_id'),'eq.' + verifiedUserId);
    assert.notEqual(new URL(dataRequest.url).searchParams.get('user_id'),'eq.99999999-9999-4999-8999-999999999999');
    assert.ok(seen.every(item=>item.headers.Authorization === 'Bearer abcdefghijklmnopqrstuvwxyz1234567890'));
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
    const response = await worker.fetch(request({mode:'assistant',question:'Saldo?'},''),{YUFA_AI_RATE_LIMITER:limiter()});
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
    const response = await worker.fetch(request({mode:'assistant',question:'Saldo?'}),{YUFA_AI_RATE_LIMITER:limiter(false)});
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
    const response = await worker.fetch(request({mode:'assistant',question:'Berapa saldo saya?'}),{
      YUFA_AI_RATE_LIMITER:limiter()
    });
    assert.equal(response.status,401);
    assert.deepEqual(calls,['/auth/v1/user']);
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
    const response = await worker.fetch(request({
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

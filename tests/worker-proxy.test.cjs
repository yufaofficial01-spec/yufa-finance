'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '..', 'worker.js'), 'utf8');
const moduleUrl = 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');

test('same-origin Supabase proxy forwards allowed API paths to the fixed project origin', async () => {
  const { default: worker } = await import(moduleUrl);
  const originalFetch = global.fetch;
  let received;
  global.fetch = async (request) => {
    received = request;
    return new Response('healthy', { status: 200, headers: { 'content-type': 'text/plain' } });
  };
  try {
    const request = new Request('https://app.example/supabase/auth/v1/health');
    const response = await worker.fetch(request, { ASSETS: { fetch: () => new Response('asset') } });
    assert.equal(new URL(received.url).origin, 'https://hepnfyfyxjytwvwmwbqo.supabase.co');
    assert.equal(new URL(received.url).pathname, '/auth/v1/health');
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'healthy');
    assert.match(response.headers.get('cache-control'), /no-store/);
  } finally {
    global.fetch = originalFetch;
  }
});

test('same-origin Supabase proxy preserves authenticated POST body and headers', async () => {
  const { default: worker } = await import(moduleUrl);
  const originalFetch = global.fetch;
  let receivedBody = '';
  let receivedKey = '';
  global.fetch = async (request) => {
    receivedBody = await request.text();
    receivedKey = request.headers.get('apikey');
    return new Response(JSON.stringify({ ok: true }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  try {
    const request = new Request('https://app.example/supabase/rest/v1/rpc/yufa_save_my_data', {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: 'public-test-key' },
      body: JSON.stringify({ p_expected_revision: 3 })
    });
    const response = await worker.fetch(request, { ASSETS: { fetch: () => new Response('asset') } });
    assert.equal(response.status, 200);
    assert.equal(receivedKey, 'public-test-key');
    assert.deepEqual(JSON.parse(receivedBody), { p_expected_revision: 3 });
  } finally {
    global.fetch = originalFetch;
  }
});

test('proxy rejects unsupported paths and does not become an arbitrary URL proxy', async () => {
  const { default: worker } = await import(moduleUrl);
  const originalFetch = global.fetch;
  let called = false;
  global.fetch = async () => { called = true; return new Response('unexpected'); };
  try {
    const response = await worker.fetch(
      new Request('https://app.example/supabase/admin/v1/secrets'),
      { ASSETS: { fetch: () => new Response('asset') } }
    );
    assert.equal(response.status, 404);
    assert.equal(called, false);
  } finally {
    global.fetch = originalFetch;
  }
});

test('Realtime WebSocket proxy bridges both directions and preserves half-open semantics', () => {
  assert.match(source, /new Headers\(\{ Upgrade: "websocket" \}\)/);
  assert.match(source, /if \(origin\) wsHeaders\.set\("Origin", origin\)/);
  assert.match(source, /if \(protocol\) wsHeaders\.set\("Sec-WebSocket-Protocol", protocol\)/);
  assert.match(source, /new WebSocketPair\(\)/);
  assert.match(source, /upstreamSocket\.accept\(\{ allowHalfOpen: true \}\)/);
  assert.match(source, /bridge\(serverSocket, upstreamSocket\)/);
  assert.match(source, /bridge\(upstreamSocket, serverSocket\)/);
  assert.match(source, /status: 101, webSocket: clientSocket/);
  assert.doesNotMatch(source, /wsHeaders\.set\("Sec-WebSocket-Key"/);
});

test('ordinary static assets continue through the Cloudflare Assets binding', async () => {
  const { default: worker } = await import(moduleUrl);
  const response = await worker.fetch(
    new Request('https://app.example/manifest.webmanifest'),
    { ASSETS: { fetch: () => new Response('manifest', { status: 200 }) } }
  );
  assert.equal(await response.text(), 'manifest');
});

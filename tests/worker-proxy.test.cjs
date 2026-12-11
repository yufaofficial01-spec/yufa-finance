'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'worker.js'), 'utf8');
const testSource = source
  .replace('import { buildPushPayload } from "@block65/webcrypto-web-push";',
    'const buildPushPayload = async () => ({ method: "POST" });')
  .replace('import { getDueAgendaReminders } from "./agenda-reminders.mjs";',
    'const getDueAgendaReminders = () => [];')
  .replace('import { DurableObject } from "cloudflare:workers";',
    'class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }')
  .replace('import { nextMinuteBoundary } from "./agenda-clock.mjs";',
    'const nextMinuteBoundary = nowMs => (Math.floor(nowMs / 60000) + 1) * 60000;')
  .replace('import "./investment-transaction-ledger.js";', '');
const moduleUrl = 'data:text/javascript;base64,' + Buffer.from(testSource).toString('base64');

function isTrustedFxOrigin(value) {
  try {
    return new URL(value).origin === 'https://open.er-api.com';
  } catch (_) {
    return false;
  }
}

test('FX fixture recognizes only the exact HTTPS provider origin', () => {
  assert.equal(isTrustedFxOrigin('https://open.er-api.com/v6/latest/USD'), true);
  assert.equal(isTrustedFxOrigin('https://open.er-api.com.evil.example/v6/latest/USD'), false);
  assert.equal(isTrustedFxOrigin('https://evil.example/open.er-api.com/v6/latest/USD'), false);
  assert.equal(isTrustedFxOrigin('http://open.er-api.com/v6/latest/USD'), false);
});

test('Worker HTML entity decoding is single-pass and rejects invalid numeric code points', () => {
  const start = source.indexOf('function _decodeHtmlEntities(value) {');
  const end = source.indexOf('\n}', start);
  assert.ok(start >= 0 && end > start, 'HTML entity decoder exists');
  const decoderSource = source.slice(start, end + 2);
  const decodeHtmlEntities = vm.runInNewContext(decoderSource + '\n_decodeHtmlEntities', {});
  assert.equal(decodeHtmlEntities('&amp;quot;'), '&quot;');
  assert.equal(decodeHtmlEntities('&#38;amp;'), '&amp;');
  assert.equal(decodeHtmlEntities('&amp;#46;'), '&#46;');
  assert.equal(decodeHtmlEntities('&nbsp;&#160;'), '  ');
  assert.equal(decodeHtmlEntities('&quot;ok&#39;s&amp;'), '"ok\'s&');
  assert.equal(decodeHtmlEntities('&#46;'), '.');
  assert.equal(decodeHtmlEntities('&#1114112;'), '&#1114112;');
  assert.equal(decodeHtmlEntities('&#55296;'), '&#55296;');
});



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
  let receivedCookie = null;
  global.fetch = async (request) => {
    receivedBody = await request.text();
    receivedKey = request.headers.get('apikey');
    receivedCookie = request.headers.get('cookie');
    return new Response(JSON.stringify({ ok: true }), {
      status: 200, headers: { 'content-type': 'application/json' }
    });
  };
  try {
    const request = new Request('https://app.example/supabase/rest/v1/rpc/yufa_save_my_data', {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: 'public-test-key', cookie: 'app-session=must-not-leak' },
      body: JSON.stringify({ p_expected_revision: 3 })
    });
    const response = await worker.fetch(request, { ASSETS: { fetch: () => new Response('asset') } });
    assert.equal(response.status, 200);
    assert.equal(receivedKey, 'public-test-key');
    assert.equal(receivedCookie, null, 'application cookies must not cross the Supabase proxy boundary');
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

test('proxy rejects unsupported HTTP methods before contacting Supabase', async () => {
  const { default: worker } = await import(moduleUrl);
  const originalFetch = global.fetch;
  let called = false;
  global.fetch = async () => { called = true; return new Response('unexpected'); };
  try {
    const response = await worker.fetch(
      new Request('https://app.example/supabase/rest/v1/rpc/yufa_save_my_data', { method: 'PROPFIND' }),
      { ASSETS: { fetch: () => new Response('asset') } }
    );
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
    assert.equal(called, false);
  } finally { global.fetch = originalFetch; }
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

test('metal market proxy returns validated per-gram IDR quotes from fixed providers', async () => {
  const { default: worker } = await import(moduleUrl);
  const originalFetch = global.fetch;
  const requested = [];
  global.fetch = async (url) => {
    requested.push(String(url));
    if (String(url).endsWith('/price/XAU')) return new Response(JSON.stringify({ price: 4000, updatedAt: '2026-12-01T10:00:00Z' }), { status: 200 });
    if (String(url).endsWith('/price/XAG')) return new Response(JSON.stringify({ price: 50, updatedAt: '2026-12-01T10:00:00Z' }), { status: 200 });
    return new Response(JSON.stringify({ rates: { IDR: 16000 }, time_last_update_utc: 'Tue, 01 Dec 2026 00:00:01 +0000' }), { status: 200 });
  };
  try {
    const response = await worker.fetch(new Request('https://app.example/market-data/spot'), { ASSETS: { fetch: () => new Response('asset') } });
    assert.equal(response.status, 200);
    const data = await response.json();
    const perGram = 16000 / 31.1034768;
    assert.ok(Math.abs(data.gold.priceIdrPerGram - 4000 * perGram) < 0.0001);
    assert.ok(Math.abs(data.silver.priceIdrPerGram - 50 * perGram) < 0.0001);
    assert.equal(data.gold.currency, 'IDR');
    assert.equal(data.silver.unit, 'gram');
    for (const url of [
      'https://api.gold-api.com/price/XAG',
      'https://api.gold-api.com/price/XAU',
      'https://galeri24.co.id/harga-emas/',
      'https://open.er-api.com/v6/latest/USD',
      'https://www.indogold.id/',
      'https://www.indogold.id/harga-emas-hari-ini',
      'https://www.logammulia.com/id/harga-emas-hari-ini',
      'https://www.shariacoin.co.id/harga-emas',
      'https://www.shariacoin.co.id/harga-perak',
      'https://portal.ibank.co.id/ibank-v3/home.do',
      'https://www.treasury.id/',
      'https://harga-emas.org/perak'
    ]) assert.ok(requested.includes(url), 'market feed requests ' + url);
  } finally { global.fetch = originalFetch; }
});

test('metal market proxy is read-only and fails closed for bad upstream data', async () => {
  const { default: worker } = await import(moduleUrl);
  const methodResponse = await worker.fetch(new Request('https://app.example/market-data/spot', { method: 'POST' }), { ASSETS: { fetch: () => new Response('asset') } });
  assert.equal(methodResponse.status, 405);
  const originalFetch = global.fetch;
  global.fetch = async () => new Response(JSON.stringify({ price: 0, rates: {} }), { status: 200 });
  try {
    const response = await worker.fetch(new Request('https://app.example/market-data/spot'), { ASSETS: { fetch: () => new Response('asset') } });
    assert.equal(response.status, 502);
  } finally { global.fetch = originalFetch; }
});


test('Galeri24 official product tables are parsed into daily brand-specific per-gram sell and buyback prices', async () => {
  const { default: worker } = await import(moduleUrl);
  const originalFetch = global.fetch;
  const html = `
    <html><body>
      <h2>Harga GALERI 24</h2><p>Diperbarui Senin, 30 November 2026</p>
      <table><tr><th>Berat</th><th>Harga Jual</th><th>Harga Buyback</th></tr>
        <tr><td>1</td><td>Rp2.388.000</td><td>Rp2.249.000</td></tr>
        <tr><td>10</td><td>Rp23.355.000</td><td>Rp22.453.000</td></tr>
      </table>
      <h2>Harga ANTAM</h2><p>Diperbarui Senin, 30 November 2026</p>
      <table><tr><th>Berat</th><th>Harga Jual</th><th>Harga Buyback</th></tr>
        <tr><td>1</td><td>Rp2.500.000</td><td>Rp2.400.000</td></tr>
        <tr><td>5</td><td>Rp12.000.000</td><td>Rp11.500.000</td></tr>
        <tr><td>10</td><td>Rp23.000.000</td><td>Rp22.000.000</td></tr>
      </table>
      <h2>Harga UBS</h2><p>Diperbarui Senin, 30 November 2026</p>
      <table><tr><th>Berat</th><th>Harga Jual</th><th>Harga Buyback</th></tr>
        <tr><td>5</td><td>Rp11.900.000</td><td>Rp11.300.000</td></tr>
        <tr><td>10</td><td>Rp22.900.000</td><td>Rp21.900.000</td></tr>
      </table>
    </body></html>`;
  global.fetch = async url => {
    const value = String(url);
    if (value.endsWith('/price/XAU')) return new Response(JSON.stringify({ price: 4000, updatedAt: '2026-12-01T10:00:00Z' }), { status: 200 });
    if (value.endsWith('/price/XAG')) return new Response(JSON.stringify({ price: 50, updatedAt: '2026-12-01T10:00:00Z' }), { status: 200 });
    if (isTrustedFxOrigin(value)) return new Response(JSON.stringify({ rates: { IDR: 16000 }, time_last_update_utc: 'Tue, 01 Dec 2026 00:00:01 +0000' }), { status: 200 });
    if (value === 'https://galeri24.co.id/harga-emas/') return new Response(html, { status: 200, headers: { 'content-type': 'text/html' } });
    throw new Error('Unexpected upstream: ' + value);
  };
  try {
    const response = await worker.fetch(new Request('https://app.example/market-data/spot'), { ASSETS: { fetch: () => new Response('asset') } });
    assert.equal(response.status, 200);
    const data = await response.json();
    const galeri = data.products.find(item => item.id === 'galeri24');
    const antamPegadaian = data.products.find(item => item.id === 'antam-pegadaian');
    assert.ok(galeri);
    assert.equal(galeri.sellPricePerGram, 2388000);
    assert.equal(galeri.buybackPricePerGram, 2249000);
    assert.equal(galeri.sourceDateIso, '2026-11-30');
    assert.ok(antamPegadaian);
    assert.equal(antamPegadaian.sellPricePerGram, 2500000);
    assert.equal(antamPegadaian.buybackPricePerGram, 2400000);
    assert.equal(antamPegadaian.sellReferenceWeightGrams, 1);
    assert.equal(antamPegadaian.buybackReferenceWeightGrams, 1);
    assert.equal(data.products.some(item => item.id === 'ubs-pegadaian'), false, 'products without an explicit 1 g source row are omitted');
  } finally { global.fetch = originalFetch; }
});


test('multi-provider feed normalizes digital and physical products to IDR per gram and rejects zero quotes', async () => {
  const { default: worker } = await import(moduleUrl);
  const originalFetch = global.fetch;
  const indogoldDigital = '<div>Harga Beli Rp 2.300.000/gram</div><div>Harga Jual Rp 2.250.000/gram</div><div>Last Update : 01 December 2026</div>';
  const treasury = '<div>Buy Price Rp 2.410.000 / gram</div><div>Sell Price Rp 2.360.000 / gram</div>';
  const shariaSilver = '<div>Harga Beli Perak Rp 48.000/gram</div><div>Harga Jual Perak Rp 45.000/gram</div>';
  const indogoldPhysical = '<h2>Perak IndoGold</h2><table><tr><td>10.0 Gram</td><td>Rp. 775.000</td><td>Rp. 390.000</td></tr></table><p>Last Update : 05 August 2026 14:01</p>';
  global.fetch = async url => {
    const value = String(url);
    if (value.endsWith('/price/XAU')) return new Response(JSON.stringify({ price:4000, updatedAt:'2026-12-01T10:00:00Z' }), {status:200});
    if (value.endsWith('/price/XAG')) return new Response(JSON.stringify({ price:50, updatedAt:'2026-12-01T10:00:00Z' }), {status:200});
    if (isTrustedFxOrigin(value)) return new Response(JSON.stringify({ rates:{IDR:16000}, time_last_update_utc:'Tue, 01 Dec 2026 00:00:01 +0000' }), {status:200});
    if (value === 'https://www.indogold.id/') return new Response(indogoldDigital, {status:200});
    if (value === 'https://www.treasury.id/') return new Response(treasury, {status:200});
    if (value === 'https://www.shariacoin.co.id/harga-perak') return new Response(shariaSilver, {status:200});
    if (value === 'https://www.indogold.id/harga-emas-hari-ini') return new Response(indogoldPhysical, {status:200});
    if (value === 'https://www.logammulia.com/id/harga-emas-hari-ini') return new Response('<div>Harga Beli Emas Rp 0/gr</div>', {status:200});
    return new Response('<html><body>Informasi produk</body></html>', {status:200});
  };
  try {
    const response = await worker.fetch(new Request('https://app.example/market-data/spot'), {ASSETS:{fetch:()=>new Response('asset')}});
    assert.equal(response.status,200);
    const data = await response.json();
    const indoDigital = data.products.find(item => item.id === 'indogold-gold-digital');
    const treasuryDigital = data.products.find(item => item.id === 'treasury-gold-digital');
    const shariaSilverQuote = data.products.find(item => item.id === 'shariacoin-silver-physical');
    const indoSilverPhysical = data.products.find(item => item.id === 'perak-indogold');
    assert.equal(indoDigital.userBuyPricePerGram,2300000);
    assert.equal(indoDigital.userSellPricePerGram,2250000);
    assert.equal(treasuryDigital.userBuyPricePerGram,2410000);
    assert.equal(shariaSilverQuote.userSellPricePerGram,45000);
    assert.equal(shariaSilverQuote.kind,'physical','ShariaCoin public source identifies this as physical silver, not digital silver');
    assert.equal(indoSilverPhysical.userBuyPricePerGram,77500);
    assert.equal(indoSilverPhysical.userSellPricePerGram,39000);
    assert.equal(indoSilverPhysical.sourceDateIso,'2026-08-05');
    assert.equal(data.products.some(item => item.id === 'antam-gold-physical'),false,'zero-valued source data must not be published');
    assert.ok(data.sources.some(item => item.id === 'indogoldDigital' && item.status === 'updated'));
    assert.ok(data.sources.some(item => item.id === 'indogoldPhysical' && item.status === 'updated'));
  } finally { global.fetch = originalFetch; }
});


test('Pages billing requests are forwarded to the secret-bearing backend service binding', async () => {
  const { default: worker } = await import(moduleUrl);
  let forwardedRequest = null;
  const request = new Request('https://app.example/billing/membership/overview', {
    headers: { Authorization: 'Bearer user-session' }
  });
  const response = await worker.fetch(request, {
    YUFA_AI_BACKEND: {
      fetch: async forwarded => {
        forwardedRequest = forwarded;
        return Response.json({ ok: true, source: 'backend-worker' });
      }
    }
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, source: 'backend-worker' });
  assert.equal(forwardedRequest, request);
});

test('Worker API and static asset responses include baseline security headers', async () => {
  const { default: worker } = await import(moduleUrl);
  const assertSecurityHeaders = response => {
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    assert.equal(response.headers.get('permissions-policy'), 'camera=(self), microphone=(), geolocation=()');
    assert.equal(response.headers.get('strict-transport-security'), 'max-age=31536000');
  };
  const health = await worker.fetch(new Request('https://app.example/healthz'), { ASSETS: { fetch: () => new Response('asset') } });
  assert.equal(health.status, 200);
  assertSecurityHeaders(health);
  const notFound = await worker.fetch(new Request('https://app.example/supabase/admin/v1/secrets'), { ASSETS: { fetch: () => new Response('asset') } });
  assert.equal(notFound.status, 404);
  assertSecurityHeaders(notFound);
  const asset = await worker.fetch(new Request('https://app.example/manifest.webmanifest'), { ASSETS: { fetch: () => new Response('manifest') } });
  assert.equal(await asset.text(), 'manifest');
  assertSecurityHeaders(asset);
});

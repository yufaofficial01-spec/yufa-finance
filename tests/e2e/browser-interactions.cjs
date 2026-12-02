'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '../../dist');
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json'
};

const mockSupabase = [
  '(() => {',
  '  const user = { id: "e2e-yufa-user", email: "browser-test@yufa.invalid", email_confirmed_at: new Date().toISOString(), confirmed_at: new Date().toISOString() };',
  '  let session = { access_token: "e2e-access-token", refresh_token: "e2e-refresh-token", token_type: "bearer", expires_in: 3600, user };',
  '  const listeners = new Set();',
  '  const auth = {',
  '    getSession: async () => ({ data: { session: null }, error: null }),',
  '    onAuthStateChange(callback) { listeners.add(callback); Promise.resolve().then(() => callback("INITIAL_SESSION", null)); return { data: { subscription: { unsubscribe() { listeners.delete(callback); } } } }; },',
  '    signInWithPassword: async () => ({ data: { user, session }, error: null }),',
  '    signUp: async () => ({ data: { user, session: null }, error: null }),',
  '    resetPasswordForEmail: async () => ({ data: {}, error: null }),',
  '    updateUser: async () => ({ data: { user }, error: null }),',
  '    resend: async () => ({ data: {}, error: null }),',
  '    signOut: async () => { session = null; listeners.forEach((callback) => callback("SIGNED_OUT", null)); return { error: null }; }',
  '  };',
  '  function queryBuilder() {',
  '    let payload = null;',
  '    const builder = {',
  '      select() { return builder; },',
  '      eq() { return builder; },',
  '      order() { return builder; },',
  '      limit() { return builder; },',
  '      upsert(value) { payload = value; return builder; },',
  '      maybeSingle: async () => ({ data: null, error: null }),',
  '      single: async () => ({ data: payload || {}, error: null })',
  '    };',
  '    return builder;',
  '  }',
  '  const client = {',
  '    auth,',
  '    from: () => queryBuilder(),',
  '    rpc: async (name, args) => ({ data: { ok: true, revision: Number(args && args.p_expected_revision || 0) + 1, updated_at: new Date().toISOString() }, error: null }),',
  '    channel: () => ({ on() { return this; }, subscribe(callback) { if (callback) callback("SUBSCRIBED"); return this; }, unsubscribe: async () => "ok" }),',
  '    removeChannel: async () => "ok"',
  '  };',
  '  window.supabase = { createClient: () => client };',
  '})();'
].join('\n');

function makeServer() {
  return http.createServer((req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
    catch (_) { res.writeHead(400); return res.end('Bad URL'); }
    const file = path.resolve(root, '.' + pathname);
    if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403); return res.end('Forbidden'); }
    const target = pathname === '/' ? path.join(root, 'index.html') : file;
    fs.readFile(target, (error, body) => {
      if (error) { res.writeHead(error.code === 'ENOENT' ? 404 : 500); return res.end('Not found'); }
      res.writeHead(200, { 'content-type': mime[path.extname(target)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    });
  });
}

function makeState() {
  const now = new Date().toISOString();
  return {
    meta: { schemaVersion: 1, appVersion: '1.4.21', createdAt: now, updatedAt: now, lastSavedAt: now, lastOpenedAt: now },
    ui: { theme: 'dark', currency: 'IDR', locale: 'id-ID', onboardingCompleted: true, sidebarCollapsed: false, activePage: 'dashboard' },
    profile: { name: 'Browser QA', email: 'browser-test@yufa.invalid', avatar: '', monthlyIncome: 1000000 },
    license: { activated: false, maskedKey: '', activatedAt: null, verificationMethod: 'local-allowlist-v1' },
    wallets: [],
    investmentQuotes: { gold: null, silver: null, products: [], updatedAt: null, productSourceDate: null },
    customCategories: [],
    transactions: [],
    budgets: [],
    bills: [],
    dreams: [],
    settings: { currency: 'IDR', locale: 'id-ID', dateFormat: 'DD MMM YYYY', firstDayOfWeek: 1, notificationsEnabled: true, soundEnabled: false, hapticEnabled: false }
  };
}

async function main() {
  assert.ok(fs.existsSync(path.join(root, 'index.html')), 'Pages bundle must be built before browser tests');
  const server = makeServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const pageErrors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    page.on('pageerror', (error) => pageErrors.push(String(error && error.message || error)));
    await page.route('**/vendor/supabase.js', (route) => route.fulfill({ status: 200, contentType: 'application/javascript', body: mockSupabase }));
    await page.route('**/market-data/spot', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        gold: { priceIdrPerGram: 2500000, source: 'E2E fixture' },
        silver: { priceIdrPerGram: 50000, source: 'E2E fixture' },
        usdIdr: 16000,
        fetchedAt: new Date().toISOString(),
        productSourceDate: '2026-12-02'
      })
    }));
    await page.addInitScript((state) => {
      localStorage.setItem('yufa_finance_state_v1', JSON.stringify(state));
      localStorage.setItem('yufa_finance_onboarding_complete_v1', '1');
    }, makeState());

    await page.goto('http://127.0.0.1:' + address.port + '/', { waitUntil: 'domcontentloaded' });
    await page.locator('#yufa-login-panel input[type="email"]').waitFor({ state: 'visible', timeout: 20000 });
    await page.locator('#yufa-login-panel input[type="email"]').fill('browser-test@yufa.invalid');
    await page.locator('#yufa-login-panel input[type="password"]').fill('E2E-only-password-2026!');
    await page.locator('#yufa-login-panel form button[type="submit"]').click();
    await page.waitForFunction(() => {
      const shell = document.getElementById('app-shell');
      return !!shell && shell.getAttribute('aria-hidden') === 'false' && !shell.classList.contains('hidden');
    }, null, { timeout: 20000 });
    await page.waitForSelector('#app-main', { state: 'visible' });

    const mainText = async () => (await page.locator('#app-main').innerText()).trim();
    const navPages = ['dashboard', 'transactions', 'menu', 'analysis', 'settings'];
    for (const routeName of navPages) {
      await page.locator('[data-nav-page="' + routeName + '"]').click();
      await page.waitForFunction((expected) => {
        const main = document.getElementById('app-main');
        if (!main) return false;
        if (expected === 'dashboard') return main.innerText.trim().length > 0;
        const labels = { transactions: 'Transaksi', menu: 'Semua Menu', analysis: 'Analisis', settings: 'Pengaturan' };
        return main.innerText.includes(labels[expected]);
      }, routeName);
    }

    const menuTargets = [
      ['wallets', 'Dompet'],
      ['dreams', 'Impian'],
      ['budget', 'Anggaran'],
      ['bills', 'Tagihan'],
      ['reports', 'Laporan'],
      ['categories', 'Kategori'],
      ['investments', 'Investasi'],
      ['calendar', 'Kalender']
    ];
    await page.locator('[data-nav-page="menu"]').click();
    for (const [target, label] of menuTargets) {
      await page.locator('[data-yufa-menu="' + target + '"]').click();
      await page.waitForFunction((expected) => document.getElementById('app-main')?.innerText.includes(expected), label);
      assert.ok((await mainText()).includes(label), 'Menu shortcut should open ' + label);
      await page.locator('[data-yufa-menu-back]').click();
      await page.waitForFunction(() => document.getElementById('app-main')?.innerText.includes('Semua Menu'));
    }

    await page.locator('[data-yufa-menu="wallets"]').click();
    await page.locator('#stage8-add-wallet').click();
    await page.locator('#wallet-editor-form').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#wallet-editor-form').evaluate((form) => form.checkValidity()), false, 'empty wallet form must be invalid');
    await page.locator('#wallet-editor-save').click();
    assert.equal(await page.locator('#wallet-editor-name').evaluate((input) => input.validity.valid), false, 'required wallet name must be enforced');
    await page.keyboard.press('Escape');
    await page.locator('#wallet-editor-form').waitFor({ state: 'detached' });

    await page.locator('#stage8-add-wallet').click();
    await page.locator('#wallet-editor-name').fill('Dompet E2E');
    await page.locator('#wallet-editor-balance').fill('100000');
    await page.locator('#wallet-editor-save').click();
    await page.locator('#wallet-editor-form').waitFor({ state: 'detached' });
    assert.ok((await mainText()).includes('Dompet E2E'), 'created wallet must appear in wallet page');

    await page.locator('#stage8-add-wallet').click();
    await page.locator('#wallet-editor-name').fill('Bank E2E');
    await page.locator('#wallet-editor-balance').fill('200000');
    await page.locator('#wallet-editor-save').click();
    await page.locator('#wallet-editor-form').waitFor({ state: 'detached' });

    await page.locator('[data-nav-page="transactions"]').click();
    await page.locator('#stage8-add-transaction').click();
    await page.locator('#wb7-transaction-form').waitFor({ state: 'visible' });
    await page.locator('#wb7-type').selectOption('transfer');
    assert.equal(await page.locator('#wb7-target-wrap').evaluate((el) => el.classList.contains('hidden')), false, 'transfer must reveal destination wallet');
    assert.equal(await page.locator('#wb7-admin-fee-wrap').evaluate((el) => el.classList.contains('hidden')), false, 'transfer must reveal admin fee');
    await page.locator('#wb7-type').selectOption('expense');
    assert.equal(await page.locator('#wb7-target-wrap').evaluate((el) => el.classList.contains('hidden')), true, 'non-transfer must hide destination wallet');
    await page.locator('#wb7-amount').fill('0');
    await page.locator('button[form="wb7-transaction-form"]').click();
    await page.locator('#wb7-error:not(.hidden)').waitFor({ state: 'visible' });
    await page.locator('#wb7-amount').fill('25000');
    await page.locator('button[form="wb7-transaction-form"]').click();
    await page.locator('#wb7-transaction-form').waitFor({ state: 'detached' });
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('yufa_finance_state_v1') || '{}'));
    assert.equal(saved.transactions.length, 1, 'valid transaction must persist to the isolated browser store');
    assert.equal(saved.transactions[0].amount, 25000, 'persisted transaction amount must match the form');

    await page.locator('[data-nav-page="settings"]').click();
    const themeButton = page.locator('#stage8-theme-toggle');
    await themeButton.evaluate((button) => { const details = button.closest('details'); if (details) details.open = true; });
    const themeBefore = await themeButton.innerText();
    await themeButton.click();
    const themeAfter = await themeButton.innerText();
    assert.notEqual(themeAfter, themeBefore, 'theme toggle must update its visible state');

    assert.deepEqual(pageErrors, [], 'browser must not emit uncaught JavaScript errors: ' + pageErrors.join(' | '));
    console.log('browser-interactions: 5/5 main routes, 8/8 menu routes, wallet create/validation, transaction validation/transfer/commit, modal Escape, and theme toggle passed');
    await context.close();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((error) => {
  console.error('browser-interactions failed:', error && error.stack || error);
  process.exitCode = 1;
});

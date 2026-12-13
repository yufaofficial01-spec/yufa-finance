'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { chromium } = require('playwright');
const { normalizeVisibleText } = require('./browser-smoke-helpers.cjs');

const root = path.resolve(__dirname, '..');

async function selectWalletOption(page, selector, walletName) {
  const optionValue = await page.locator(selector + ' option').evaluateAll((options, name) => {
    const option = options.find(item => {
      const label = String(item.textContent || '').trim();
      return label === name || label.startsWith(name + ' · ');
    });
    return option ? option.value : null;
  }, walletName);
  if (!optionValue) throw new Error('Wallet option not found: ' + walletName + ' in ' + selector);
  await page.locator(selector).selectOption(optionValue);
}

const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.woff2': 'font/woff2'
};

async function runAuthPasswordToggleResponsiveSmoke(page) {
  const widths = [320, 390, 768, 1440];
  for (const formMode of ['login', 'signup']) {
    if (formMode === 'signup') {
      await page.locator('.yufa-auth-nav button').filter({ hasText: 'Buat akun' }).click();
      await page.waitForSelector('.yufa-auth-password-control input[name="password"]');
    }
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 1000 });
      const field = page.locator('.yufa-auth-password-control input[name="password"]');
      const toggle = page.locator('.yufa-auth-password-toggle');
      await field.fill('YUFA-test-password-123');
      const before = await page.evaluate(() => {
        const input = document.querySelector('.yufa-auth-password-control input[name="password"]');
        const button = document.querySelector('.yufa-auth-password-toggle');
        const ir = input.getBoundingClientRect();
        const br = button.getBoundingClientRect();
        return {
          type: input.type,
          value: input.value,
          label: button.textContent.trim(),
          width: br.width,
          height: br.height,
          left: br.left,
          top: br.top,
          within: br.left >= ir.left + 1 && br.right <= ir.right - 1 &&
            br.top >= ir.top + 1 && br.bottom <= ir.bottom - 1,
          centerDelta: Math.abs((br.top + br.bottom) / 2 - (ir.top + ir.bottom) / 2),
          textFits: button.scrollWidth <= button.clientWidth + 1
        };
      });
      if (before.type !== 'password' || before.label !== 'Lihat' ||
          Math.abs(before.width - 112) > 0.5 || Math.abs(before.height - 42) > 0.5 ||
          !before.within || before.centerDelta > 0.5 || !before.textFits) {
        throw new Error('Initial password toggle geometry failed (' + formMode + ', ' + width + 'px): ' + JSON.stringify(before));
      }
      for (let cycle = 0; cycle < 6; cycle++) {
        await toggle.click();
        const after = await page.evaluate(() => {
          const input = document.querySelector('.yufa-auth-password-control input[name="password"]');
          const button = document.querySelector('.yufa-auth-password-toggle');
          const ir = input.getBoundingClientRect();
          const br = button.getBoundingClientRect();
          return {
            type: input.type,
            value: input.value,
            label: button.textContent.trim(),
            width: br.width,
            height: br.height,
            left: br.left,
            top: br.top,
            within: br.left >= ir.left + 1 && br.right <= ir.right - 1 &&
              br.top >= ir.top + 1 && br.bottom <= ir.bottom - 1,
            centerDelta: Math.abs((br.top + br.bottom) / 2 - (ir.top + ir.bottom) / 2),
            textFits: button.scrollWidth <= button.clientWidth + 1
          };
        });
        const revealed = cycle % 2 === 0;
        if (after.type !== (revealed ? 'text' : 'password') ||
            after.label !== (revealed ? 'Sembunyikan' : 'Lihat') ||
            after.value !== 'YUFA-test-password-123' ||
            Math.abs(after.width - before.width) > 0.5 ||
            Math.abs(after.height - before.height) > 0.5 ||
            Math.abs(after.left - before.left) > 0.5 ||
            Math.abs(after.top - before.top) > 0.5 ||
            !after.within || after.centerDelta > 0.5 || !after.textFits) {
          throw new Error('Password toggle changed size/position or lost functionality (' +
            formMode + ', ' + width + 'px, cycle ' + (cycle + 1) + '): ' + JSON.stringify(after));
        }
      }
    }
  }
  console.log('PASS password visibility toggle: login and signup remain centered, inside the field, and dimensionally identical at 320/390/768/1440px');
}

async function runAuthGateRecoverySmoke(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'id-ID' });
  const runtimeErrors = [];
  const consoleErrors = [];
  page.on('pageerror', error => runtimeErrors.push(error.stack || error.message));
  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });

  try {
    await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="auth-gate-fixture"></div></body></html>');
    await page.addStyleTag({ path: path.join(root, 'cloud', 'auth-panel.css') });
    await page.addScriptTag({ path: path.join(root, 'cloud', 'auth-panel.js') });

    await page.evaluate(async () => {
      const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
      window.__mountAuthGateFixture = async kind => {
        const container = document.getElementById('auth-gate-fixture');
        container.replaceChildren();
        let online = kind !== 'offline';
        try {
          Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => online });
        } catch (_) {}
        let session = {
          access_token: 'fixture-access-token',
          refresh_token: 'fixture-refresh-token',
          user: {
            id: 'auth-gate-fixture-user',
            email: 'fixture@example.test',
            email_confirmed_at: '2026-01-01T00:00:00.000Z'
          }
        };
        let authListener = null;
        let localDocument = {
          state: { wallets: [], transactions: [], budgets: [], bills: [], debts: [], dreams: [], customCategories: [] },
          reports: [],
          onboardingComplete: true
        };
        const remoteDocument = {
          state: localDocument.state,
          reports: [],
          onboardingComplete: true,
          revision: 7,
          updatedAt: '2026-12-07T00:00:00.000Z'
        };
        const state = { entered: false, deviceCalls: 0, refreshCalls: 0, cloudReads: 0, signOutCalls: 0 };
        const cloud = {
          signUp: async () => ({}),
          signIn: async () => ({ session }),
          requestPasswordReset: async () => ({}),
          updatePassword: async () => ({}),
          signOut: async () => {
            state.signOutCalls += 1;
            session = null;
            if (authListener) authListener({ event: 'SIGNED_OUT', session: null });
            return { ok: true };
          },
          currentSession: async () => session,
          getAccountApprovalStatus: async sessionOverride => ({
            user_id: (sessionOverride || session).user.id,
            name: 'Fixture User',
            email: (sessionOverride || session).user.email,
            email_verified: true,
            status: 'approved'
          }),
          onAuthStateChange: callback => {
            authListener = callback;
            return () => { authListener = null; };
          },
          refreshCurrentSession: async expectedUserId => {
            state.refreshCalls += 1;
            await delay(60);
            if (kind === 'invalid') {
              throw Object.assign(new Error('Invalid Refresh Token: Refresh Token Not Found'), {
                code: 'AUTH_SESSION_REFRESH_FAILED'
              });
            }
            if (kind === 'offline' && !online) {
              throw Object.assign(new TypeError('Failed to fetch'), { code: 'NETWORK_ERROR' });
            }
            return session && session.user.id === expectedUserId ? session : null;
          },
          registerCurrentDevice: async () => {
            state.deviceCalls += 1;
            if (kind === 'offline' && !online) throw new TypeError('Failed to fetch');
            return { ok: state.deviceCalls > 1 };
          },
          fetchMyData: async () => {
            state.cloudReads += 1;
            return { exists: true, document: remoteDocument };
          },
          subscribeMyDataChanges: async () => () => {}
        };
        const options = {
          document,
          getLocalDocument: () => localDocument,
          replaceLocalDocument: next => { localDocument = next; return true; },
          subscribeLocalChanges: () => () => {},
          getEmptyDocument: () => localDocument,
          onSessionChange: signedIn => { state.entered = !!signedIn; },
          onError: () => {}
        };
        const api = window.YufaAuthPanel.mount(container, cloud, options);
        if (authListener) authListener({ event: 'INITIAL_SESSION', session });
        await delay(35);
        window.__authGateFixture = {
          api,
          state,
          cloud,
          setOnline: value => { online = !!value; }
        };
        return {
          connectedMessage: container.textContent.includes('Akun YUFA Finance terhubung'),
          resumeVisible: !container.querySelector('.yufa-auth-session-primary').hidden,
          logoutVisible: !container.querySelector('.yufa-auth-session-secondary').hidden,
          loginFormHidden: container.querySelector('.yufa-auth-form').hidden
        };
      };
    });

    const validInitial = await page.evaluate(() => window.__mountAuthGateFixture('valid'));
    if (!validInitial.connectedMessage || !validInitial.resumeVisible ||
        !validInitial.logoutVisible || !validInitial.loginFormHidden) {
      throw new Error('Connected auth gate did not expose both Masuk and Keluar: ' + JSON.stringify(validInitial));
    }

    const responsiveLayouts = [];
    for (const width of [390, 1024, 1440]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      responsiveLayouts.push(await page.evaluate(() => {
        const actions = document.querySelector('.yufa-auth-session-actions');
        const primary = document.querySelector('.yufa-auth-session-primary').getBoundingClientRect();
        const secondary = document.querySelector('.yufa-auth-session-secondary').getBoundingClientRect();
        const style = getComputedStyle(actions);
        return {
          viewport: window.innerWidth,
          display: style.display,
          gap: parseFloat(style.rowGap || style.gap),
          primaryWidth: primary.width,
          secondaryWidth: secondary.width,
          primaryAboveLogout: primary.bottom <= secondary.top + 1,
          buttonsVisible: primary.width > 0 && secondary.width > 0
        };
      }));
    }
    if (responsiveLayouts.some(layout => layout.display !== 'grid' ||
        layout.gap < 8 || layout.primaryWidth < 200 ||
        Math.abs(layout.primaryWidth - layout.secondaryWidth) > 1 ||
        !layout.primaryAboveLogout || !layout.buttonsVisible)) {
      throw new Error('Auth gate actions failed responsive layout checks: ' + JSON.stringify(responsiveLayouts));
    }
    console.log('PASS auth gate layout: primary Masuk above secondary Keluar at 390px, 1024px and 1440px');

    await page.locator('.yufa-auth-session-primary').click();
    await page.waitForFunction(() =>
      document.querySelector('.yufa-auth-session-primary')?.textContent === 'Memuat…',
      { timeout: 3000 }
    );
    await page.waitForFunction(() => window.__authGateFixture?.state.entered === true, { timeout: 10000 });
    const resumed = await page.evaluate(() => ({
      entered: window.__authGateFixture.state.entered,
      cloudReads: window.__authGateFixture.state.cloudReads,
      signOutCalls: window.__authGateFixture.state.signOutCalls,
      resumeHidden: document.querySelector('.yufa-auth-session-primary').hidden
    }));
    if (!resumed.entered || resumed.cloudReads < 1 || resumed.signOutCalls !== 0 || !resumed.resumeHidden) {
      throw new Error('Valid session did not resume through Cloud-First hydration: ' + JSON.stringify(resumed));
    }
    console.log('PASS auth gate recovery: valid session refreshes, verifies cloud data and releases the app without sign-out');

    await page.evaluate(() => window.__authGateFixture.api.destroy());
    const offlineInitial = await page.evaluate(() => window.__mountAuthGateFixture('offline'));
    if (!offlineInitial.resumeVisible || !offlineInitial.logoutVisible) {
      throw new Error('Offline connected session lost its resume action: ' + JSON.stringify(offlineInitial));
    }
    await page.locator('.yufa-auth-session-primary').click();
    await page.waitForFunction(() =>
      document.querySelector('.yufa-auth-session-primary')?.textContent === 'Masuk' &&
      !document.querySelector('.yufa-auth-session-primary')?.disabled,
      { timeout: 5000 }
    );
    const afterOfflineAttempt = await page.evaluate(() => ({
      resumeVisible: !document.querySelector('.yufa-auth-session-primary').hidden,
      signOutCalls: window.__authGateFixture.state.signOutCalls,
      entered: window.__authGateFixture.state.entered
    }));
    if (!afterOfflineAttempt.resumeVisible || afterOfflineAttempt.signOutCalls !== 0 || afterOfflineAttempt.entered) {
      throw new Error('Offline retry must preserve the linked session and keep Masuk available: ' + JSON.stringify(afterOfflineAttempt));
    }
    await page.evaluate(() => window.__authGateFixture.setOnline(true));
    await page.locator('.yufa-auth-session-primary').click();
    await page.waitForFunction(() => window.__authGateFixture?.state.entered === true, { timeout: 10000 });
    console.log('PASS auth gate network recovery: offline attempt preserves the account; online retry opens the app without logout');

    await page.evaluate(() => window.__authGateFixture.api.destroy());
    await page.evaluate(() => window.__mountAuthGateFixture('invalid'));
    await page.locator('.yufa-auth-session-primary').click();
    await page.waitForFunction(() => {
      const form = document.querySelector('.yufa-auth-form');
      return form && !form.hidden &&
        !!form.querySelector('input[name="email"]') &&
        !!form.querySelector('input[name="password"]');
    }, { timeout: 5000 });
    const invalidFallback = await page.evaluate(() => ({
      loginFormVisible: !document.querySelector('.yufa-auth-form').hidden,
      resumeHidden: document.querySelector('.yufa-auth-session-primary').hidden,
      logoutHidden: document.querySelector('.yufa-auth-session-secondary').hidden,
      emailPresent: !!document.querySelector('input[name="email"]'),
      passwordPresent: !!document.querySelector('input[name="password"]')
    }));
    if (!invalidFallback.loginFormVisible || !invalidFallback.resumeHidden ||
        !invalidFallback.logoutHidden || !invalidFallback.emailPresent || !invalidFallback.passwordPresent) {
      throw new Error('Expired session did not fall back to email/password login: ' + JSON.stringify(invalidFallback));
    }
    console.log('PASS auth gate fallback: expired refresh token shows email/password login without leaving a logout-only state');
    await runAuthPasswordToggleResponsiveSmoke(page);

    await page.evaluate(() => window.__authGateFixture.api.destroy());
    await page.evaluate(() => window.__mountAuthGateFixture('logout'));
    await page.locator('.yufa-auth-session-secondary').click();
    await page.waitForFunction(() =>
      window.__authGateFixture?.state.signOutCalls === 1 &&
      !document.querySelector('.yufa-auth-form')?.hidden,
      { timeout: 5000 }
    );
    console.log('PASS auth gate sign-out: secondary Keluar still signs out and returns to login');

    if (runtimeErrors.length) throw new Error('Auth gate JavaScript runtime errors:\n' + runtimeErrors.join('\n\n'));
    if (consoleErrors.length) throw new Error('Auth gate console errors:\n' + consoleErrors.join('\n'));
    console.log('PASS auth gate runtime: zero JavaScript page errors and console errors');
  } finally {
    await page.close();
  }
}

async function runAuthGateInitialBaselineBootstrapSmoke(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'id-ID' });
  const runtimeErrors = [];
  const consoleErrors = [];
  page.on('pageerror', error => runtimeErrors.push(error.stack || error.message));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });

  try {
    await page.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="baseline-gate-fixture"></div></body></html>');
    await page.addStyleTag({ path: path.join(root, 'cloud', 'auth-panel.css') });
    await page.addScriptTag({ path: path.join(root, 'cloud', 'auth-panel.js') });

    await page.evaluate(() => {
      const clone = value => JSON.parse(JSON.stringify(value));
      const emptyDocument = () => ({
        state: {
          wallets: [], transactions: [], budgets: [], bills: [], debts: [],
          dreams: [], customCategories: [],
          profile: { monthlyIncome: 0 },
          license: { activated: false }
        },
        reports: [],
        onboardingComplete: false
      });
      const session = {
        access_token: 'verified-session-fixture-token',
        refresh_token: 'verified-session-fixture-refresh',
        user: {
          id: 'verified-signup-baseline-fixture',
          email: 'verified-baseline@example.test',
          email_confirmed_at: '2026-12-08T00:00:00.000Z'
        }
      };
      const localDocument = emptyDocument();
      let authListener = null;
      let savedSnapshot = null;
      const state = {
        entered: false,
        deviceRegistrations: 0,
        cloudReads: 0,
        saveCalls: 0,
        signOutCalls: 0,
        errors: []
      };
      const cloud = {
        signUp: async () => ({ user: session.user, session: null }),
        signIn: async () => ({ user: session.user, session }),
        requestPasswordReset: async () => ({ ok: true }),
        updatePassword: async () => ({ ok: true }),
        signOut: async () => { state.signOutCalls += 1; return { ok: true }; },
        currentSession: async () => session,
        getAccountApprovalStatus: async sessionOverride => ({
          user_id: (sessionOverride || session).user.id,
          name: 'Fixture User',
          email: (sessionOverride || session).user.email,
          email_verified: true,
          status: 'approved'
        }),
        onAuthStateChange: callback => {
          authListener = callback;
          return () => { authListener = null; };
        },
        registerCurrentDevice: async () => {
          state.deviceRegistrations += 1;
          return { ok: true, device: { status: 'active' } };
        },
        fetchMyData: async () => {
          state.cloudReads += 1;
          return savedSnapshot
            ? { exists: true, document: clone(savedSnapshot) }
            : { exists: false, document: null };
        },
        saveMyData: async document => {
          state.saveCalls += 1;
          if (document.expectedRevision !== 0) {
            throw Object.assign(new Error('Initial baseline must use revision zero.'), { code: 'TEST_EXPECTED_REVISION_ZERO' });
          }
          const emptyState = document.state || {};
          const requiredEmpty = ['wallets','transactions','budgets','bills','debts','dreams','customCategories'];
          if (requiredEmpty.some(key => !Array.isArray(emptyState[key]) || emptyState[key].length !== 0) ||
              !Array.isArray(document.reports) || document.reports.length !== 0 ||
              document.onboardingComplete !== false ||
              Number(emptyState.profile?.monthlyIncome || 0) !== 0 ||
              emptyState.license?.activated === true) {
            throw Object.assign(new Error('The application attempted to save a non-empty initial baseline.'), { code: 'TEST_NONEMPTY_INITIAL_BASELINE' });
          }
          savedSnapshot = {
            state: clone(document.state),
            reports: clone(document.reports),
            onboardingComplete: document.onboardingComplete,
            revision: 1,
            updatedAt: '2026-12-08T00:00:01.000Z'
          };
          return { ok: true, revision: 1, updatedAt: savedSnapshot.updatedAt };
        },
        subscribeMyDataChanges: async () => () => {}
      };
      const options = {
        document,
        getLocalDocument: () => clone(localDocument),
        getEmptyDocument: () => emptyDocument(),
        replaceLocalDocument: next => {
          if (!next || !next.state || !Array.isArray(next.reports)) return false;
          Object.keys(localDocument).forEach(key => delete localDocument[key]);
          Object.assign(localDocument, clone(next));
          return true;
        },
        subscribeLocalChanges: () => () => {},
        onSessionChange: signedIn => { state.entered = signedIn === true; },
        onError: error => state.errors.push(String(error && error.code || 'UNKNOWN'))
      };
      const container = document.getElementById('baseline-gate-fixture');
      const api = window.YufaAuthPanel.mount(container, cloud, options);
      window.__baselineGateFixture = {
        api, state, localDocument, cloud,
        emitInitialSession: () => {
          if (authListener) authListener({ event: 'INITIAL_SESSION', session });
        }
      };
      if (authListener) authListener({ event: 'INITIAL_SESSION', session });
    });

    await page.waitForFunction(() => {
      const fixture = window.__baselineGateFixture;
      return fixture && fixture.state.entered === true && fixture.state.saveCalls === 1;
    }, { timeout: 15000 });

    const outcome = await page.evaluate(() => {
      const fixture = window.__baselineGateFixture;
      const status = document.querySelector('.yufa-auth-status[role="status"]');
      return {
        entered: fixture.state.entered,
        saveCalls: fixture.state.saveCalls,
        cloudReads: fixture.state.cloudReads,
        deviceRegistrations: fixture.state.deviceRegistrations,
        signOutCalls: fixture.state.signOutCalls,
        revision: fixture.state.saveCalls ? 1 : 0,
        savedWallets: fixture.state.saveCalls ? fixture.localDocument.state.wallets.length : -1,
        localReports: fixture.localDocument.reports.length,
        statusText: status ? status.textContent : '',
        errors: fixture.state.errors
      };
    });
    if (!outcome.entered || outcome.saveCalls !== 1 || outcome.cloudReads < 2 ||
        outcome.deviceRegistrations < 1 || outcome.signOutCalls !== 0 ||
        outcome.revision !== 1 || outcome.savedWallets !== 0 ||
        outcome.localReports !== 0 || outcome.errors.length) {
      throw new Error('Verified email-confirmation baseline bootstrap failed: ' + JSON.stringify(outcome));
    }
    console.log('PASS verified signup recovery: a verified post-confirmation session creates one empty Cloud baseline at revision 1 and releases the app');

    await page.evaluate(() => window.__baselineGateFixture.api.destroy());

    const nonPristine = await page.evaluate(async () => {
      const fixture = window.__baselineGateFixture;
      const local = fixture.localDocument;
      local.state.wallets = [{ id: 'fixture-wallet', balance: 2500 }];
      fixture.state.entered = false;
      fixture.state.saveCalls = 0;
      fixture.cloud.fetchMyData = async () => ({ exists: false, document: null });
      fixture.cloud.saveMyData = async () => {
        fixture.state.saveCalls += 1;
        throw new Error('A non-pristine local document must never be uploaded as a baseline.');
      };
      fixture.api = window.YufaAuthPanel.mount(document.getElementById('baseline-gate-fixture'), fixture.cloud, {
        document,
        getLocalDocument: () => JSON.parse(JSON.stringify(local)),
        getEmptyDocument: () => ({
          state: { wallets: [], transactions: [], budgets: [], bills: [], debts: [], dreams: [], customCategories: [], profile: { monthlyIncome: 0 }, license: { activated: false } },
          reports: [], onboardingComplete: false
        }),
        replaceLocalDocument: next => { Object.assign(local, JSON.parse(JSON.stringify(next))); return true; },
        subscribeLocalChanges: () => () => {},
        onSessionChange: signedIn => { fixture.state.entered = signedIn === true; },
        onError: error => fixture.state.errors.push(String(error && error.code || 'UNKNOWN'))
      });
      fixture.emitInitialSession();
      return true;
    });
    void nonPristine;

    await page.waitForFunction(() =>
      window.__baselineGateFixture.state.errors.includes('CLOUD_BASELINE_MISSING_LOCAL_DATA'),
      { timeout: 5000 }
    );
    const protectedOutcome = await page.evaluate(() => ({
      entered: window.__baselineGateFixture.state.entered,
      saveCalls: window.__baselineGateFixture.state.saveCalls,
      localWalletCount: window.__baselineGateFixture.localDocument.state.wallets.length
    }));
    if (protectedOutcome.entered || protectedOutcome.saveCalls !== 0 || protectedOutcome.localWalletCount !== 1) {
      throw new Error('Non-pristine local finance data was not kept fail-closed: ' + JSON.stringify(protectedOutcome));
    }
    console.log('PASS non-pristine protection: local finance data is preserved and never uploaded when the cloud baseline is missing');

    if (runtimeErrors.length) throw new Error('Baseline bootstrap browser runtime errors:\n' + runtimeErrors.join('\n\n'));
    if (consoleErrors.length) throw new Error('Baseline bootstrap browser console errors:\n' + consoleErrors.join('\n'));
  } finally {
    await page.close();
  }
}

async function main() {
  const server = http.createServer((req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
    catch (_) { res.writeHead(400).end('Bad request'); return; }
    const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const file = path.resolve(root, relative);
    if (!file.startsWith(root + path.sep) && file !== path.join(root, 'index.html')) {
      res.writeHead(403).end('Forbidden'); return;
    }
    fs.readFile(file, (error, data) => {
      if (error) { res.writeHead(404).end('Not found'); return; }
      res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    await runAuthGateRecoverySmoke(browser);
    await runAuthGateInitialBaselineBootstrapSmoke(browser);
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'id-ID' });
    const runtimeErrors = [];
    const consoleErrors = [];
    page.on('pageerror', error => runtimeErrors.push(error.stack || error.message));
    page.on('console', message => {
      if (message.type() === 'error' && !/Failed to load resource|net::ERR_/i.test(message.text())) {
        consoleErrors.push(message.text());
      }
    });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'canShare', {
        configurable: true,
        value: ({ files }) => Array.isArray(files) && files.length === 1 && files[0].type === 'application/pdf'
      });
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async ({ files }) => {
          const file = files && files[0];
          window.__yufaReportShare = file ? {
            name: file.name,
            type: file.type,
            size: file.size,
            header: (await file.text()).slice(0, 8)
          } : null;
        }
      });
    });
    await page.goto('http://127.0.0.1:' + address.port + '/', { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('#app-bottom-nav [data-nav-page="dashboard"]', { timeout: 20000 });
    const sanitizerResult = await page.evaluate(() => {
      if (!window.DOMPurify || typeof window.DOMPurify.sanitize !== 'function') {
        return { available: false };
      }
      const dirty = '<p>safe text</p><img src=x onerror="window.__yufaXssProbe=1"><svg onload="window.__yufaXssProbe=2"></svg><script>window.__yufaXssProbe=3</script>';
      const clean = window.DOMPurify.sanitize(dirty, {
        USE_PROFILES: { html: true, svg: true, svgFilters: true },
        ALLOW_DATA_ATTR: true,
        ALLOW_ARIA_ATTR: true
      });
      const probe = document.createElement('div');
      probe.innerHTML = clean;
      return {
        available: true,
        safeText: probe.textContent.includes('safe text'),
        scriptRemoved: !probe.querySelector('script'),
        eventHandlersRemoved: !probe.querySelector('[onerror], [onload]'),
        probeNotExecuted: !window.__yufaXssProbe
      };
    });
    if (!sanitizerResult.available || !sanitizerResult.safeText ||
        !sanitizerResult.scriptRemoved || !sanitizerResult.eventHandlersRemoved ||
        !sanitizerResult.probeNotExecuted) {
      throw new Error('DOMPurify security smoke failed: ' + JSON.stringify(sanitizerResult));
    }
    console.log('PASS DOMPurify: malicious HTML is sanitized before DOM insertion');


    const pages = [
      ['dashboard', 'Ringkasan Keuangan'],
      ['transactions', 'Transaksi'],
      ['menu', 'Semua Menu'],
      ['calendar', 'Kalender'],
      ['reports', 'Laporan Keuangan'],
      ['settings', 'Profil']
    ];
    for (const [route, expected] of pages) {
      const result = await page.evaluate(({ route, expected }) => {
        if (route === 'calendar' || route === 'reports') {
          document.querySelector('#app-bottom-nav [data-nav-page="menu"]')?.click();
          document.querySelector('#app-main [data-yufa-menu="' + route + '"]')?.click();
        } else {
          document.querySelector('#app-bottom-nav [data-nav-page="' + route + '"]')?.click();
        }
        const main = document.getElementById('app-main');
        const text = main?.innerText || '';
        const accountSettings = route === 'settings' ? {
          profilePanel: !!main?.querySelector('#yufa-profile-security-account #yufa-profile-section'),
          securityPanel: !!main?.querySelector('#yufa-account-security-panel #yufa-settings-account-details'),
          profileTitle: text.includes('Profil'),
          securityTitle: text.includes('Keamanan Akun')
        } : null;
        const assistantHost = document.getElementById('stage12-smart-paste');
        const assistant = route === 'transactions' ? (() => {
          const initial = {
            card: !!assistantHost?.querySelector('.yufa-dashboard-card'),
            unifiedInput: !!assistantHost?.querySelector('#sfa-unified-input'),
            sendButton: !!assistantHost?.querySelector('#sfa-unified-send'),
            cameraInput: !!assistantHost?.querySelector('#sfa-camera-file'),
            galleryInput: !!assistantHost?.querySelector('#sfa-gallery-file'),
            infoButton: !!assistantHost?.querySelector('#sfa-info-toggle'),
            collapseButton: !!assistantHost?.querySelector('#sfa-collapse-toggle'),
            plusButton: !!assistantHost?.querySelector('#sfa-attach-menu'),
            retiredPanelsAbsent: !text.includes('Smart Transaction Input') && !text.includes('Tanya YUFA AI'),
            legacyControlsAbsent: !assistantHost?.querySelector('[data-sfa-quick], #sfa-camera, #sfa-gallery, #sfa-scan-chip') &&
              !assistantHost?.innerText.includes('Buka / tutup'),
            privacyInMainCardAbsent: !assistantHost?.innerText.includes('Foto dan konteks keuangan yang relevan dikirim')
          };

          assistantHost?.querySelector('#sfa-info-toggle')?.click();
          const infoBackdrop = document.querySelector('#sfa-info-backdrop');
          const infoDialog = infoBackdrop?.querySelector('[role="dialog"]');
          const infoText = infoDialog?.innerText || '';
          const infoRect = infoDialog?.getBoundingClientRect();
          const backdropStyle = infoBackdrop ? getComputedStyle(infoBackdrop) : null;
          const dialogStyle = infoDialog ? getComputedStyle(infoDialog) : null;
          const safeTop = backdropStyle ? (parseFloat(backdropStyle.paddingTop) || 0) : 0;
          const infoPanel = {
            opens: !!infoDialog,
            portaledToBody: infoBackdrop?.parentElement === document.body,
            dialogTop: infoRect?.top ?? null,
            safeTop,
            backdropTop: infoBackdrop?.getBoundingClientRect().top ?? null,
            backdropPaddingTop: backdropStyle?.paddingTop ?? null,
            alignItems: backdropStyle?.alignItems ?? null,
            dialogMarginTop: dialogStyle?.marginTop ?? null,
            topAlignedToSafeArea: !!infoRect && Math.abs(infoRect.top - safeTop) < 1,
            privacy: infoText.includes('Privasi dan data') && infoText.includes('Google Gemini'),
            capabilities: ['anggaran', 'jadwal kalender', 'tagihan', 'impian keuangan', 'utang atau piutang']
              .every(term => infoText.toLowerCase().includes(term))
          };
          document.querySelector('#sfa-info-close')?.click();

          assistantHost?.querySelector('#sfa-attach-menu')?.click();
          const attachMenu = {
            camera: !!assistantHost?.querySelector('#sfa-attach-camera'),
            gallery: !!assistantHost?.querySelector('#sfa-attach-gallery')
          };
          assistantHost?.querySelector('#sfa-attach-menu')?.click();

          assistantHost?.querySelector('#sfa-collapse-toggle')?.click();
          const collapsed = !assistantHost?.querySelector('#sfa-unified-input');
          assistantHost?.querySelector('#sfa-collapse-toggle')?.click();
          const expanded = !!assistantHost?.querySelector('#sfa-unified-input');
          const placeholder = assistantHost?.querySelector('#sfa-unified-input')?.getAttribute('placeholder') || '';

          return {
            ...initial,
            infoPanel,
            attachMenu,
            accordion: collapsed && expanded,
            placeholder
          };
        })() : null;
        return { text, found: text.includes(expected), length: text.length, assistant, accountSettings };
      }, { route, expected });
      if (!result.found || result.length < 20) {
        throw new Error('Browser smoke failed on ' + route + ': expected "' + expected + '", rendered ' + result.length + ' characters.');
      }
      if (route === 'settings' && (!result.accountSettings?.profilePanel ||
          !result.accountSettings?.securityPanel || !result.accountSettings?.profileTitle ||
          !result.accountSettings?.securityTitle)) {
        throw new Error('Browser smoke failed: Profile and Account Security are not rendered as separate panels: ' +
          JSON.stringify(result.accountSettings));
      }
      if (route === 'settings') console.log('PASS browser settings: Profile and Account Security render as separate panels');
      if (route === 'transactions' && (!result.assistant?.card || !result.assistant?.unifiedInput ||
          !result.assistant?.sendButton || !result.assistant?.cameraInput || !result.assistant?.galleryInput ||
          !result.assistant?.infoButton || !result.assistant?.collapseButton || !result.assistant?.plusButton ||
          !result.assistant?.retiredPanelsAbsent || !result.assistant?.legacyControlsAbsent ||
          !result.assistant?.privacyInMainCardAbsent || !result.assistant?.infoPanel?.opens ||
          !result.assistant?.infoPanel?.privacy || !result.assistant?.infoPanel?.capabilities ||
          !result.assistant?.infoPanel?.portaledToBody || !result.assistant?.infoPanel?.topAlignedToSafeArea ||
          !result.assistant?.attachMenu?.camera || !result.assistant?.attachMenu?.gallery ||
          !result.assistant?.accordion || result.assistant?.placeholder !== 'Tulis pesan…')) {
        throw new Error('Smart Finance Assistant minimal UI or interactive controls failed: ' + JSON.stringify(result.assistant));
      }
      if (route === 'transactions') console.log('PASS Smart Finance Assistant: minimal header, info/privacy dialog, plus camera/gallery menu, auto-grow composer and accordion');
      console.log('PASS browser route:', route);
    }

    await page.evaluate(() => {
      document.querySelector('#app-bottom-nav [data-nav-page="menu"]')?.click();
      document.querySelector('#app-main [data-yufa-menu="calendar"]')?.click();
    });
    await page.waitForSelector('#calendar-agenda-form input[name="time"]', { timeout: 10000 });
    // This smoke server serves the source tree, not the generated dist bundle,
    // so the generated Tailwind CDN utility stylesheet is intentionally absent.
    // Reproduce only the already-declared two-column grid utility in this test
    // harness; production markup/layout remains unchanged.
    await page.addStyleTag({
      content: '#calendar-agenda-form .grid.grid-cols-2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.5rem}'
    });
    await page.waitForFunction(() => {
      const date = document.querySelector('#calendar-agenda-form input[name="date"]');
      const time = document.querySelector('#calendar-agenda-form input[name="time"]');
      const row = date?.parentElement?.parentElement;
      if (!date || !time || !row) return false;
      const style = getComputedStyle(row);
      const columns = style.gridTemplateColumns.split(/\s+/).filter(Boolean);
      return style.display === 'grid' && columns.length === 2 &&
        Math.abs(date.getBoundingClientRect().top - time.getBoundingClientRect().top) <= 1;
    }, undefined, { timeout: 10000 });
    const agendaInput = await page.evaluate(() => {
      const date = document.querySelector('#calendar-agenda-form input[name="date"]');
      const time = document.querySelector('#calendar-agenda-form input[name="time"]');
      const dateStyle = getComputedStyle(date);
      const timeStyle = getComputedStyle(time);
      const dateRect = date.getBoundingClientRect();
      const timeRect = time.getBoundingClientRect();
      const fieldRow = date.parentElement.parentElement;
      const rowStyle = getComputedStyle(fieldRow);
      const dateLabelRect = date.parentElement.getBoundingClientRect();
      const timeLabelRect = time.parentElement.getBoundingClientRect();
      const now = new Date();
      const minuteOfDay = now.getHours() * 60 + now.getMinutes();
      const displayed = time.value.split(':').map(Number);
      const displayedMinute = displayed.length === 2 ? displayed[0] * 60 + displayed[1] : -1000;
      const delta = Math.min(
        Math.abs(displayedMinute - minuteOfDay),
        Math.abs(displayedMinute - minuteOfDay + 1440),
        Math.abs(displayedMinute - minuteOfDay - 1440)
      );
      return {
        defaultIsCurrent: /^\d{2}:\d{2}$/.test(time.value) && delta <= 1,
        timeHeight: timeRect.height,
        dateHeight: dateRect.height,
        timeTop: timeRect.top,
        dateTop: dateRect.top,
        rowDisplay: rowStyle.display,
        gridTemplateColumns: rowStyle.gridTemplateColumns,
        dateLabelTop: dateLabelRect.top,
        timeLabelTop: timeLabelRect.top,
        dateLabelWidth: dateLabelRect.width,
        timeLabelWidth: timeLabelRect.width,
        display: timeStyle.display,
        alignItems: timeStyle.alignItems,
        fontFamilyMatchesDate: timeStyle.fontFamily === dateStyle.fontFamily,
        fontSizeMatchesDate: timeStyle.fontSize === dateStyle.fontSize,
        fontWeight: timeStyle.fontWeight
      };
    });
    if (!agendaInput.defaultIsCurrent || agendaInput.timeHeight !== 44 || agendaInput.dateHeight !== 44 ||
        Math.abs(agendaInput.timeTop - agendaInput.dateTop) > 1 ||
        agendaInput.display !== 'flex' || agendaInput.alignItems !== 'center' ||
        !agendaInput.fontFamilyMatchesDate || !agendaInput.fontSizeMatchesDate || agendaInput.fontWeight !== '400') {
      throw new Error('Calendar date/time field alignment or live default failed: ' + JSON.stringify(agendaInput));
    }
    const selectedAgendaTime = await page.evaluate(() => {
      const now = new Date();
      const total = (now.getHours() * 60 + now.getMinutes() + 7 * 60 + 13) % 1440;
      return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
    });
    const selectedAgendaDate = await page.evaluate(() => {
      const now = new Date();
      return String(now.getFullYear()).padStart(4, '0') + '-' +
        String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    });
    // Production state mutations intentionally require a verified signed-in cloud
    // session. The isolated smoke browser has no real account, so provide the
    // same connected-session flags used by the existing report smoke fixture.
    await page.evaluate(() => {
      for (const key of ['YUFA_CLOUD_CONNECTED', 'YUFA_AUTH_SIGNED_IN']) {
        Object.defineProperty(window, key, {
          configurable: true,
          get: () => true,
          set: () => {}
        });
      }
    });
    await page.locator('#calendar-agenda-form input[name="title"]').fill('Calendar time input smoke');
    await page.locator('#calendar-agenda-form input[name="date"]').fill(selectedAgendaDate);
    await page.locator('#calendar-agenda-form input[name="time"]').fill(selectedAgendaTime);
    await page.locator('#calendar-agenda-form button[type="submit"]').click();
    await page.waitForFunction(({ title, time }) => {
      const main = document.getElementById('app-main')?.innerText || '';
      return main.includes(title) && main.includes(time);
    }, { title: 'Calendar time input smoke', time: selectedAgendaTime }, { timeout: 10000 });
    console.log('PASS calendar agenda: live local-time default, date/time alignment, manual time selection, and save');

    await page.evaluate(() => {
      // The smoke fixture is in-memory only; this lets report-period generation
      // run without a real account or any persistent/cloud financial data.
      Object.defineProperty(window, 'YUFA_CLOUD_CONNECTED', {
        configurable: true,
        get: () => true,
        set: () => {}
      });
      document.querySelector('#app-bottom-nav [data-nav-page="menu"]')?.click();
      document.querySelector('#app-main [data-yufa-menu="reports"]')?.click();
    });
    await page.waitForSelector('.stage13-report-print', { timeout: 15000 });
    const savedReports = page.locator('.stage13-report-print');
    const savedReportCount = await savedReports.count();
    if (savedReportCount < 3) throw new Error('Expected weekly, monthly, and yearly reports in the report archive.');
    for (let index = 0; index < 3; index++) {
      await savedReports.nth(index).click();
      await page.waitForSelector('#stage13-report-preview-layer', { timeout: 5000 });
      const preview = await page.evaluate(() => {
        const layer = document.getElementById('stage13-report-preview-layer');
        const viewport = layer?.querySelector('.stage13-report-preview-viewport');
        const page = layer?.querySelector('.report-page');
        const selectors = ['header', '.grid', 'h2', '.category-table', '.activity-table', 'footer'];
        const boxes = selectors.map(selector => {
          const element = page?.querySelector(selector);
          const rect = element?.getBoundingClientRect();
          return rect ? { selector, left: rect.left, right: rect.right, width: rect.width } : null;
        }).filter(Boolean);
        const close = layer?.querySelector('[data-stage13-preview-close]')?.getBoundingClientRect();
        const save = layer?.querySelector('[data-stage13-preview-save]')?.getBoundingClientRect();
        return {
          viewportWidth: viewport?.clientWidth || 0,
          pageWidth: page?.getBoundingClientRect().width || 0,
          pageScrollWidth: page?.scrollWidth || 0,
          boxes,
          closeHeight: close?.height || 0,
          saveHeight: save?.height || 0
        };
      });
      if (!preview.viewportWidth || preview.pageWidth > preview.viewportWidth + 1 ||
          preview.pageScrollWidth > preview.pageWidth + 1 ||
          preview.closeHeight < 44 || preview.saveHeight < 44 ||
          preview.boxes.some(box => Math.abs(box.left - preview.boxes[0].left) > 1.5 ||
                                    Math.abs(box.right - preview.boxes[0].right) > 1.5)) {
        throw new Error('Report preview alignment or mobile action controls failed: ' + JSON.stringify(preview));
      }
      await page.locator('#stage13-report-preview-layer [data-stage13-preview-close]').click();
      await page.waitForFunction(() => !document.getElementById('stage13-report-preview-layer'));
    }
    console.log('PASS reports: weekly, monthly, yearly in-app preview, return control, and aligned mobile content');

    const rangeEndDate = await page.locator('#stage13-range-end').inputValue();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rangeEndDate)) {
      throw new Error('Report range end date is not initialized: ' + rangeEndDate);
    }
    await page.locator('#stage13-range-start').fill(rangeEndDate.slice(0, 7) + '-01');
    await page.locator('#stage13-range-end').fill(rangeEndDate);
    await page.locator('#stage13-range-generate').click();
    const rangePdf = page.locator('#stage13-range-pdf');
    await page.waitForTimeout(50);
    const rangeGenerationState = await page.evaluate(() => ({
      enabled: !!document.getElementById('stage13-range-pdf') &&
        !document.getElementById('stage13-range-pdf').disabled,
      error: document.getElementById('stage13-range-error')?.textContent || '',
      errorHidden: document.getElementById('stage13-range-error')?.classList.contains('hidden') ?? true,
      start: document.getElementById('stage13-range-start')?.value || '',
      end: document.getElementById('stage13-range-end')?.value || '',
      generateExists: !!document.getElementById('stage13-range-generate'),
      reportArchiveExists: !!document.getElementById('stage13-report-archive'),
      previewText: document.getElementById('stage13-range-preview')?.textContent || ''
    }));
    if (!rangeGenerationState.enabled) {
      throw new Error('Custom range report did not generate: ' +
        JSON.stringify({ ...rangeGenerationState, runtimeErrors:runtimeErrors.slice(-5) }));
    }
    await rangePdf.click();
    await page.waitForSelector('#stage13-report-preview-layer', { timeout: 5000 });
    await page.locator('#stage13-report-preview-layer [data-stage13-preview-save]').click();
    await page.waitForFunction(() => !!window.__yufaReportShare, { timeout: 10000 });
    const sharedPdf = await page.evaluate(() => window.__yufaReportShare);
    if (sharedPdf.type !== 'application/pdf' || sharedPdf.size < 1000 || !sharedPdf.header.startsWith('%PDF-1.')) {
      throw new Error('Custom-range PDF share output is invalid: ' + JSON.stringify(sharedPdf));
    }
    await page.locator('#stage13-report-preview-layer [data-stage13-preview-close]').click();
    await page.waitForFunction(() => !document.getElementById('stage13-report-preview-layer'));
    console.log('PASS reports: custom-range PDF generation and Web Share file payload');

    const ui = await page.evaluate(() => {
      document.querySelector('#app-bottom-nav [data-nav-page="menu"]')?.click();
      const menuText = document.getElementById('app-main')?.innerText || '';
      const menuHasAdmin = menuText.includes('YUFA Admin Center');
      document.querySelector('#app-bottom-nav [data-nav-page="dashboard"]')?.click();
      const beforeTheme = document.documentElement.getAttribute('data-theme') || 'dark';
      document.getElementById('shell-theme-toggle')?.click();
      const toggledTheme = document.documentElement.getAttribute('data-theme') || 'dark';
      document.getElementById('shell-theme-toggle')?.click();
      const restoredTheme = document.documentElement.getAttribute('data-theme') || 'dark';
      // setAppTheme re-renders the active page; measure the current elements, not detached nodes.
      const balance = document.getElementById('dashboard-balance-toggle');
      const theme = document.getElementById('shell-theme-toggle');
      const dimensions = element => {
        if (!element) return null;
        const style = getComputedStyle(element);
        return { width: style.width, height: style.height, radius: style.borderRadius };
      };
      return {
        menuHasAdmin,
        balance: dimensions(balance),
        theme: dimensions(theme),
        themeToggle: { before: beforeTheme, toggled: toggledTheme, restored: restoredTheme },
        dateRule: (() => {
          const input = document.createElement('input');
          input.type = 'date';
          document.getElementById('app-main')?.appendChild(input);
          const style = getComputedStyle(input);
          const result = { display: style.display, height: style.height, alignItems: style.alignItems };
          input.remove();
          return result;
        })()
      };
    });
    if (ui.menuHasAdmin) throw new Error('Admin Center duplicate is present in Menu.');
    for (const key of ['balance', 'theme']) {
      if (!ui[key] || ui[key].width !== '44px' || ui[key].height !== '44px') {
        throw new Error(key + ' icon hit area is not 44x44: ' + JSON.stringify(ui[key]));
      }
    }
    if (!ui.themeToggle || ui.themeToggle.toggled === ui.themeToggle.before ||
        ui.themeToggle.restored !== ui.themeToggle.before) {
      throw new Error('Dark/light theme toggle did not switch and restore correctly: ' + JSON.stringify(ui.themeToggle));
    }
    console.log('PASS dark/light theme: toggle switches theme and restores the original theme');

    await page.click('#app-bottom-nav [data-nav-page="settings"]');
    const accountAccordion = page.locator('#yufa-settings-account-details');
    await accountAccordion.waitFor({ state: 'visible', timeout: 10000 });
    const initialAccountAccordion = await page.evaluate(() => {
      const details = document.getElementById('yufa-settings-account-details');
      const summary = details?.querySelector(':scope > summary');
      const chevron = summary?.querySelector('.yufa-chevron');
      const container = document.getElementById('yufa-account-security-panel');
      const containerRect = container?.getBoundingClientRect();
      const summaryRect = summary?.getBoundingClientRect();
      const chevronRect = chevron?.getBoundingClientRect();
      return {
        detailsCount: document.querySelectorAll('#app-main details').length,
        internationalSettings: !!document.querySelector('#yufa-intl-settings-details'),
        currencyConverterRemoved: !document.querySelector('#yufa-intl-fx-convert'),
        languageControl: !!document.querySelector('#yufa-intl-language'),
        timezoneSearch: !!document.querySelector('#yufa-intl-timezone-search'),
        open: details?.open ?? null,
        title: summary?.innerText || '',
        chevronTransform: chevron ? getComputedStyle(chevron).transform : null,
        chevronTransitionDuration: chevron ? getComputedStyle(chevron).transitionDuration : null,
        chevronInside: !!(containerRect && chevronRect &&
          chevronRect.left >= containerRect.left - 1 &&
          chevronRect.right <= containerRect.right + 1),
        summaryInside: !!(containerRect && summaryRect &&
          summaryRect.left >= containerRect.left - 1 &&
          summaryRect.right <= containerRect.right + 1)
      };
    });
    if (initialAccountAccordion.detailsCount !== 6 || !initialAccountAccordion.internationalSettings ||
        !initialAccountAccordion.currencyConverterRemoved || !initialAccountAccordion.languageControl ||
        !initialAccountAccordion.timezoneSearch || initialAccountAccordion.open !== false ||
        !initialAccountAccordion.title.includes('Keamanan Akun') ||
        initialAccountAccordion.chevronTransform !== 'none' ||
        !initialAccountAccordion.chevronTransitionDuration?.includes('0.18s') ||
        !initialAccountAccordion.chevronInside || !initialAccountAccordion.summaryInside) {
      throw new Error('Account Security disclosure initial UI does not match native Settings pattern: ' +
        JSON.stringify(initialAccountAccordion));
    }
    await accountAccordion.locator(':scope > summary').click();
    await page.waitForFunction(() =>
      document.getElementById('yufa-settings-account-details')?.open === true,
      { timeout: 5000 }
    );
    // Let the shared 180ms chevron transition reach its final state before asserting computed styles.
    await page.waitForTimeout(220);
    const expandedAccountAccordion = await page.evaluate(() => {
      const details = document.getElementById('yufa-settings-account-details');
      const chevron = details?.querySelector(':scope > summary .yufa-chevron');
      const visibleIds = [
        'yufa-profile-password-open', 'yufa-settings-account-status',
        'yufa-settings-signout', 'yufa-settings-cloud-tools'
      ];
      const profile = document.getElementById('yufa-profile-readonly');
      return {
        open: details?.open ?? false,
        chevronTransform: chevron ? getComputedStyle(chevron).transform : 'missing',
        securityControlsVisible: visibleIds.every(id => {
          const element = document.getElementById(id);
          return !!element && element.getClientRects().length > 0;
        }),
        profileHeading: document.querySelector('#yufa-profile-section h3')?.textContent || '',
        profileVisible: !!profile && profile.getClientRects().length > 0,
        passwordHeading: details?.querySelector('#yufa-profile-security h3')?.textContent || '',
        accountHeading: details?.querySelector('#yufa-cloud-account-section h3')?.textContent || ''
      };
    });
    if (!expandedAccountAccordion.open || expandedAccountAccordion.chevronTransform === 'none' ||
        !expandedAccountAccordion.securityControlsVisible || !expandedAccountAccordion.profileVisible ||
        expandedAccountAccordion.profileHeading !== 'Profil' ||
        expandedAccountAccordion.passwordHeading !== 'Ganti Kata Sandi' ||
        expandedAccountAccordion.accountHeading !== 'Akun dan Keamanan') {
      throw new Error('Opening Account Security did not reveal security controls while preserving the separate Profile panel: ' +
        JSON.stringify(expandedAccountAccordion));
    }
    await accountAccordion.locator(':scope > summary').click();
    await page.waitForFunction(() =>
      document.getElementById('yufa-settings-account-details')?.open === false,
      { timeout: 5000 }
    );
    await page.waitForTimeout(220);
    const collapsedAccountAccordion = await page.evaluate(() => {
      const details = document.getElementById('yufa-settings-account-details');
      const chevron = details?.querySelector(':scope > summary .yufa-chevron');
      const securityField = document.getElementById('yufa-profile-password-open');
      const profile = document.getElementById('yufa-profile-readonly');
      return {
        open: details?.open ?? true,
        chevronTransform: chevron ? getComputedStyle(chevron).transform : 'missing',
        securityContentHidden: !!securityField &&
          (typeof securityField.checkVisibility === 'function' ? !securityField.checkVisibility() : securityField.getClientRects().length === 0),
        profileRemainsVisible: !!profile && profile.getClientRects().length > 0
      };
    });
    if (collapsedAccountAccordion.open !== false ||
        collapsedAccountAccordion.chevronTransform !== 'none' ||
        !collapsedAccountAccordion.securityContentHidden ||
        !collapsedAccountAccordion.profileRemainsVisible) {
      throw new Error('Closing Account Security should hide its controls while leaving the separate Profile panel visible: ' +
        JSON.stringify(collapsedAccountAccordion));
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    const desktopAccountAccordion = await accountAccordion.locator(':scope > summary').boundingBox();
    if (!desktopAccountAccordion || desktopAccountAccordion.width < 500) {
      throw new Error('Combined account accordion summary did not remain responsive on desktop: ' +
        JSON.stringify(desktopAccountAccordion));
    }
    await page.setViewportSize({ width: 390, height: 844 });
    console.log('PASS Settings: separate Profile panel remains visible; Account Security disclosure expands/collapses security controls with the native chevron, 180ms transition and responsive layout');

    // The i18n settings are mounted dynamically at the end of #app-main.
    // Expand the actual details element and any details ancestors if the Settings
    // route has retained a collapsed container from the preceding interaction.
    await page.evaluate(() => {
      const details = document.getElementById('yufa-intl-settings-details');
      if (!details) throw new Error('International preferences section was not mounted');
      for (let parent = details; parent; parent = parent.parentElement) {
        if (parent.tagName === 'DETAILS') parent.open = true;
      }
    });
    await page.waitForFunction(() =>
      document.getElementById('yufa-intl-language')?.getClientRects().length > 0,
      null, { timeout:5000 }
    );

    // Exercise the real language preview and Arabic RTL document direction without saving preferences.
    const internationalSettings = page.locator('#yufa-intl-settings-details');
    const languageControl = page.locator('#yufa-intl-language');
    await languageControl.selectOption('ar');
    await page.waitForFunction(() =>
      document.documentElement.lang === 'ar' && document.documentElement.dir === 'rtl',
      null, { timeout:5000 }
    );
    const rtlHeading = await page.locator('#yufa-intl-settings-details summary strong').textContent();
    if (rtlHeading?.trim() !== 'التفضيلات الدولية') {
      throw new Error('Arabic language preview did not translate the international settings heading: ' + rtlHeading);
    }
    await page.locator('#yufa-intl-timezone-mode').selectOption('manual');
    await page.locator('#yufa-intl-timezone-search').fill('Casablanca');
    await page.waitForFunction(() =>
      Array.from(document.querySelector('#yufa-intl-timezone')?.options || [])
        .some(option => option.value === 'Africa/Casablanca'),
      null, { timeout:5000 }
    );
    await page.locator('#yufa-intl-timezone').selectOption('Africa/Casablanca');
    const timezonePreview = await page.locator('#yufa-intl-timezone-offset').textContent();
    if (!timezonePreview?.includes('Africa/Casablanca')) {
      throw new Error('Manual Casablanca timezone selection did not update its preview: ' + timezonePreview);
    }

    const arabicNumberPresentation = await page.evaluate(() => {
      const i18n = window.YufaInternationalization;
      const currency = window.YufaCurrency;
      const instant = '2026-12-14T07:08:09.000Z';
      return {
        locale: i18n?.getLocale?.(),
        direction: document.documentElement.dir,
        number: i18n?.formatNumber?.(1234567.89, { maximumFractionDigits:2 }),
        dateTime: i18n?.formatDateTime?.(instant, { timeZone:'Africa/Casablanca' }),
        timezoneClock: document.querySelector('#yufa-intl-timezone-clock')?.textContent || '',
        currency: currency?.formatMoney?.(123456.78, 'USD', 'ar') || ''
      };
    });
    const forbiddenLocaleDigits = /[\\u0660-\\u0669\\u06F0-\\u06F9]/;
    for (const key of ['number','dateTime','timezoneClock','currency']) {
      const value = arabicNumberPresentation[key] || '';
      if (!/[0-9]/.test(value) || forbiddenLocaleDigits.test(value)) {
        throw new Error('Arabic system-generated ' + key + ' must use Latin digits: ' + JSON.stringify(arabicNumberPresentation));
      }
    }
    if (arabicNumberPresentation.locale !== 'ar' || arabicNumberPresentation.direction !== 'rtl') {
      throw new Error('Arabic number formatting must preserve semantic ar locale and RTL direction: ' + JSON.stringify(arabicNumberPresentation));
    }
    console.log('PASS Arabic Latin-digit browser smoke: number, date/time, timezone preview, currency; ar locale and RTL preserved.');

    // Verify reporting currency is an independent control: selecting it must not
    // alter the account base currency or wealth display currency. Do not save this
    // preview choice, so browser smoke never writes financial preferences.
    const reportingCurrencySelect = page.locator('#yufa-intl-reporting-currency');
    const baseCurrencySelect = page.locator('#yufa-intl-base-currency');
    const wealthCurrencySelect = page.locator('#yufa-intl-wealth-currency');
    const originalReportingCurrency = await reportingCurrencySelect.inputValue();
    const originalBaseCurrency = await baseCurrencySelect.inputValue();
    const originalWealthCurrency = await wealthCurrencySelect.inputValue();
    await reportingCurrencySelect.selectOption('EUR');
    const selectedReportingCurrency = await reportingCurrencySelect.inputValue();
    const unchangedBaseCurrency = await baseCurrencySelect.inputValue();
    const unchangedWealthCurrency = await wealthCurrencySelect.inputValue();
    if (selectedReportingCurrency !== 'EUR' ||
        unchangedBaseCurrency !== originalBaseCurrency ||
        unchangedWealthCurrency !== originalWealthCurrency) {
      throw new Error('Reporting currency control is not independent: ' + JSON.stringify({
        selectedReportingCurrency,originalReportingCurrency,originalBaseCurrency,
        unchangedBaseCurrency,originalWealthCurrency,unchangedWealthCurrency
      }));
    }
    await reportingCurrencySelect.selectOption(originalReportingCurrency);
    const rtlLayouts = [];
    for (const width of [390, 1024, 1440]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      rtlLayouts.push(await page.evaluate(() => {
        const main = document.getElementById('app-main');
        const details = document.getElementById('yufa-intl-settings-details')?.getBoundingClientRect();
        const search = document.getElementById('yufa-intl-timezone-search')?.getBoundingClientRect();
        return {
          viewport:window.innerWidth,
          documentWidth:document.documentElement.scrollWidth,
          bodyWidth:document.body.scrollWidth,
          mainWidth:main?.clientWidth || 0,
          mainScrollWidth:main?.scrollWidth || 0,
          detailsInside:!!details && details.left >= -1 && details.right <= window.innerWidth + 1,
          searchInside:!!search && search.left >= -1 && search.right <= window.innerWidth + 1
        };
      }));
    }
    if (rtlLayouts.some(layout => layout.documentWidth > layout.viewport + 1 ||
        layout.bodyWidth > layout.viewport + 1 ||
        layout.mainScrollWidth > layout.mainWidth + 1 ||
        !layout.detailsInside || !layout.searchInside)) {
      throw new Error('Arabic RTL layout overflow or clipped settings controls: ' + JSON.stringify(rtlLayouts));
    }
    await languageControl.selectOption('en');
    await page.waitForFunction(() =>
      document.documentElement.lang === 'en' && document.documentElement.dir === 'ltr',
      null, { timeout:5000 }
    );
    const englishHeading = await page.locator('#yufa-intl-settings-details summary strong').textContent();
    if (englishHeading?.trim() !== 'International Preferences') {
      throw new Error('English language preview did not translate the international settings heading: ' + englishHeading);
    }
    await languageControl.selectOption('en');
    await page.waitForFunction(() =>
      document.documentElement.lang === 'en' && document.documentElement.dir === 'ltr',
      null, { timeout:5000 }
    );

    // Exercise the dedicated FX page with deterministic provider data. The
    // test never treats this fixture as live market data.
    let fxRequestCount = 0;
    const openCurrencyRatesFromMenu = async function () {
      await page.locator('#app-bottom-nav [data-nav-page="menu"]').click();
      await page.locator('#app-main [data-yufa-menu="currency-rates"]').click();
      await page.waitForSelector('#yufa-fx-form', { timeout:10000 });
    };
    await page.route('**/market-data/fx**', async route => {
      fxRequestCount += 1;
      const updatedAt = new Date().toISOString();
      const usdRates = { USD:1, EUR:0.92, MAD:10, IDR:16000, GBP:0.78, JPY:150 };
      const requestedBase = new URL(route.request().url()).searchParams.get('base') || 'USD';
      const baseRate = Number(usdRates[requestedBase]);
      if (!(baseRate > 0)) {
        await route.fulfill({status:422,contentType:'application/json',body:JSON.stringify({code:'FX_CURRENCY_NOT_AVAILABLE'})});
        return;
      }
      const rates = Object.fromEntries(Object.entries(usdRates).map(([code,value]) => [code,String(value / baseRate)]));
      rates[requestedBase] = '1';
      const provider = 'YUFA FX browser fixture';
      const proofSecret = 'test-only-fx-proof-secret-for-browser-fixture-32-bytes';
      const canonicalRate = value => Number(value).toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
      const rateProofs = Object.fromEntries(Object.entries(rates).map(([quote,rate]) => {
        const payload = `yufa-fx-proof-v1|${requestedBase}|${quote}|${canonicalRate(rate)}|${updatedAt}|${provider}`;
        return [quote, crypto.createHmac('sha256', proofSecret).update(payload, 'utf8').digest('hex')];
      }));
      await route.fulfill({
        status:200,
        contentType:'application/json',
        body:JSON.stringify({
          base:requestedBase,
          rates,
          updatedAt,
          nextUpdateAt:new Date(Date.now()+60*60*1000).toISOString(),
          provider,
          attribution:'Automated browser fixture; not live market data.',
          proofVersion:1,
          proofsAvailable:true,
          rateProofs
        })
      });
    });
    await openCurrencyRatesFromMenu();
    await page.waitForFunction(() =>
      document.getElementById('yufa-fx-provider')?.textContent === 'YUFA FX browser fixture',
      null, { timeout:10000 }
    );
    await page.locator('#yufa-fx-from').selectOption('USD');
    await page.locator('#yufa-fx-to').selectOption('EUR');
    await page.locator('#yufa-fx-amount').fill('10');
    await page.waitForFunction(() =>
      /9[,.]20/.test(document.getElementById('yufa-fx-result')?.textContent || ''),
      null, { timeout:5000 }
    );
    await page.locator('#yufa-fx-search').fill('MAD');
    await page.waitForFunction(() =>
      (document.getElementById('yufa-fx-comparison')?.innerText || '').includes('MAD'),
      null, { timeout:5000 }
    );
    const englishFx = await page.evaluate(() => ({
      language:document.documentElement.lang,
      direction:document.documentElement.dir,
      provider:document.getElementById('yufa-fx-provider')?.textContent || '',
      result:document.getElementById('yufa-fx-result')?.textContent || '',
      comparison:document.getElementById('yufa-fx-comparison')?.innerText || ''
    }));
    if (englishFx.language !== 'en' || englishFx.direction !== 'ltr' ||
        !englishFx.provider.includes('YUFA FX browser fixture') ||
        !/9[,.]20/.test(englishFx.result) || !englishFx.comparison.includes('MAD') || fxRequestCount < 1) {
      throw new Error('English currency rates workflow failed: ' + JSON.stringify(englishFx));
    }
    await page.locator('#yufa-fx-swap').click();
    const swappedCurrencies = await page.evaluate(() => ({
      from:document.getElementById('yufa-fx-from')?.value,
      to:document.getElementById('yufa-fx-to')?.value
    }));
    if (swappedCurrencies.from !== 'EUR' || swappedCurrencies.to !== 'USD') {
      throw new Error('Currency swap did not exchange source and destination: ' + JSON.stringify(swappedCurrencies));
    }
    await page.locator('#app-main [data-yufa-menu-back]').click();
    // Currency Rates now belongs to Menu; return to Settings explicitly.
    await page.waitForSelector('#app-main [data-yufa-menu="currency-rates"]', { timeout:5000 });
    await page.locator('#app-bottom-nav [data-nav-page="settings"]').click();
    await page.waitForFunction(() => {
      const details = document.getElementById('yufa-intl-settings-details');
      return !!details && details.isConnected;
    }, null, { timeout:5000 });
    await page.evaluate(() => {
      const details = document.getElementById('yufa-intl-settings-details');
      if (!details) throw new Error('International preferences were not remounted after returning to Settings');
      details.open = true;
    });
    await page.waitForFunction(() =>
      document.getElementById('yufa-intl-language')?.getClientRects().length > 0,
      null, { timeout:5000 }
    );

    await languageControl.selectOption('ar');
    await page.waitForFunction(() =>
      document.documentElement.lang === 'ar' && document.documentElement.dir === 'rtl',
      null, { timeout:5000 }
    );
    await openCurrencyRatesFromMenu();
    await page.waitForFunction(() =>
      document.querySelector('#app-main h2')?.textContent?.trim() === 'صرف العملات',
      null, { timeout:5000 }
    );
    const arabicFxLayout = await page.evaluate(() => ({
      language:document.documentElement.lang,
      direction:document.documentElement.dir,
      viewport:window.innerWidth,
      documentWidth:document.documentElement.scrollWidth,
      bodyWidth:document.body.scrollWidth,
      mainWidth:document.getElementById('app-main')?.clientWidth || 0,
      mainScrollWidth:document.getElementById('app-main')?.scrollWidth || 0,
      sourceCode:document.getElementById('yufa-fx-from')?.value,
      resultDirection:document.getElementById('yufa-fx-result')?.getAttribute('dir')
    }));
    if (arabicFxLayout.language !== 'ar' || arabicFxLayout.direction !== 'rtl' ||
        arabicFxLayout.documentWidth > arabicFxLayout.viewport + 1 ||
        arabicFxLayout.bodyWidth > arabicFxLayout.viewport + 1 ||
        arabicFxLayout.mainScrollWidth > arabicFxLayout.mainWidth + 1 ||
        arabicFxLayout.resultDirection !== 'auto') {
      throw new Error('Arabic currency rates RTL layout failed: ' + JSON.stringify(arabicFxLayout));
    }
    await page.locator('#app-main [data-yufa-menu-back]').click();
    // Arabic Currency Rates also returns to Menu; re-enter Settings before switching language.
    await page.waitForSelector('#app-main [data-yufa-menu="currency-rates"]', { timeout:5000 });
    await page.locator('#app-bottom-nav [data-nav-page="settings"]').click();
    await page.waitForFunction(() => {
      const details = document.getElementById('yufa-intl-settings-details');
      return !!details && details.isConnected;
    }, null, { timeout:5000 });
    await page.evaluate(() => {
      const details = document.getElementById('yufa-intl-settings-details');
      if (!details) throw new Error('International preferences were not remounted after Arabic FX navigation');
      details.open = true;
    });
    await page.waitForFunction(() =>
      document.getElementById('yufa-intl-language')?.getClientRects().length > 0,
      null, { timeout:5000 }
    );
    await languageControl.selectOption('id');
    await page.waitForFunction(() =>
      document.documentElement.lang === 'id' && document.documentElement.dir === 'ltr',
      null, { timeout:5000 }
    );
    await page.locator('#yufa-intl-timezone-mode').selectOption('auto');
    await page.setViewportSize({ width:390, height:844 });
    console.log('PASS internationalization browser smoke: ID/EN/AR preview, Arabic RTL, Casablanca timezone search, FX convert/swap/search and currency-rate cache fixture');

    await page.evaluate(() => {
      document.getElementById('yufa-theme-mode')?.closest('details')?.setAttribute('open', '');
    });
    await page.waitForSelector('#yufa-theme-mode', { state: 'visible', timeout: 10000 });
    const themePreference = await page.evaluate(() => {
      const mode = document.getElementById('yufa-theme-mode');
      const palette = document.getElementById('yufa-theme-palette');
      if (!mode || !palette) throw new Error('Theme mode and palette controls are missing.');
      const original = { mode: mode.value, palette: palette.value };
      mode.value = 'system';
      mode.dispatchEvent(new Event('change', { bubbles: true }));
      palette.value = 'violet';
      palette.dispatchEvent(new Event('change', { bubbles: true }));
      const preview = document.getElementById('yufa-theme-preview');
      const previewAccent = preview ? getComputedStyle(preview.querySelector('span')).backgroundColor : '';
      return {
        mode: document.documentElement.getAttribute('data-theme-mode'),
        resolved: document.documentElement.getAttribute('data-theme'),
        accent: document.documentElement.getAttribute('data-accent'),
        previewAccent,
        original
      };
    });
    await page.waitForTimeout(700);
    const persistedTheme = await page.evaluate(() => {
      const prefs = JSON.parse(localStorage.getItem('yufa_finance_ui_preferences_v1') || '{}');
      return { mode: prefs.theme, palette: prefs.themePalette };
    });
    if (themePreference.mode !== 'system' || !['dark', 'light'].includes(themePreference.resolved) ||
        themePreference.accent !== 'violet' || !themePreference.previewAccent ||
        persistedTheme.mode !== 'system' || persistedTheme.palette !== 'violet') {
      throw new Error('System theme, accent preview, or persistence failed: ' + JSON.stringify({themePreference,persistedTheme}));
    }
    await page.evaluate(original => {
      const mode = document.getElementById('yufa-theme-mode');
      const palette = document.getElementById('yufa-theme-palette');
      if (palette) { palette.value = original.palette; palette.dispatchEvent(new Event('change', { bubbles: true })); }
      if (mode) { mode.value = original.mode; mode.dispatchEvent(new Event('change', { bubbles: true })); }
    }, themePreference.original);
    await page.waitForTimeout(700);
    console.log('PASS customizable themes: system mode, five-palette selector, live preview and persisted preferences');

    if (ui.dateRule.height !== '44px' || ui.dateRule.alignItems !== 'center') {
      throw new Error('Native date input alignment rule mismatch: ' + JSON.stringify(ui.dateRule));
    }

    const blockedBackendRequests = [];
    for (const pattern of ['**/supabase/**', '**/ai/assistant']) {
      await page.route(pattern, async route => {
        blockedBackendRequests.push({url:route.request().url(),method:route.request().method()});
        await route.abort('blockedbyclient');
      });
    }
    const authStorageKeys = await page.evaluate(() =>
      Object.keys(localStorage).filter(key => /supabase|auth.?token|^sb-/i.test(key))
    );
    if (authStorageKeys.length) throw new Error('Isolated E2E context contains Supabase auth storage keys: ' + authStorageKeys.join(', '));

    // This Chromium run uses an ephemeral localhost origin and cannot reach an account or production API.
    await page.evaluate(() => {
      for (const key of ['YUFA_CLOUD_CONNECTED', 'YUFA_AUTH_SIGNED_IN']) {
        Object.defineProperty(window, key, {
          configurable: true,
          get: () => true,
          set: () => {}
        });
      }
      document.querySelector('#app-bottom-nav [data-nav-page="menu"]')?.click();
      document.querySelector('#app-main [data-yufa-menu="wallets"]')?.click();
    });
    await page.waitForSelector('#stage8-add-wallet', { timeout: 10000 });
    await page.locator('#stage8-add-wallet').click();
    await page.locator('#wallet-editor-name').fill('E2E Cash');
    await page.locator('#wallet-editor-type').selectOption('cash');
    await page.locator('#wallet-editor-balance').fill('10000000');
    const walletFormAssociation = await page.evaluate(() => {
      const form = document.getElementById('wallet-editor-form');
      const button = document.getElementById('wallet-editor-save');
      return Boolean(form && button && button.form === form && button.getAttribute('form') === 'wallet-editor-form');
    });
    if (!walletFormAssociation) throw new Error('Sanitized modal did not preserve the wallet submit button form association.');
    await page.locator('#wallet-editor-save').click();
    await page.waitForFunction(() => !document.getElementById('wallet-editor-form'));
    await page.waitForFunction(() => (document.getElementById('app-main')?.innerText || '').includes('E2E Cash'));

    await page.locator('#app-main [data-yufa-menu-back]').click();
    await page.locator('#app-main [data-yufa-menu="investments"]').click();
    await page.waitForSelector('[data-investment-add="gold"]', { timeout: 10000 });
    await page.locator('[data-investment-add="gold"]').click();
    await page.locator('#wallet-editor-name').fill('E2E Emas');
    await page.locator('#wallet-investment-identity').fill('E2E gold ledger');
    await page.locator('#wallet-investment-metal').selectOption('gold');
    await page.locator('#wallet-investment-grams').fill('0');
    await page.locator('#wallet-investment-purity').fill('999.9');
    await page.locator('#wallet-investment-buy-price').fill('0');
    // No manual valuation is being supplied for this empty investment wallet.
    // An explicit zero is invalid as a market price; leave the optional field blank.
    await page.locator('#wallet-investment-manual-price').fill('');
    await page.locator('#wallet-editor-save').click();
    await page.waitForFunction(() => !document.getElementById('wallet-editor-form'), { timeout: 10000 }).catch(async () => {
      const diagnostic = await page.evaluate(() => {
        const form = document.getElementById('wallet-editor-form');
        const error = document.getElementById('wallet-editor-error');
        const controls = form ? Array.from(form.elements).map(element => ({
          id: element.id, value: element.value, required: element.required,
          valid: element.validity?.valid, validationMessage: element.validationMessage
        })) : [];
        return {
          error: error?.textContent || '',
          formValid: form?.checkValidity(),
          controls,
          walletCount: window.getState?.()?.wallets?.length ?? null,
          walletEditorSaveDisabled: document.getElementById('wallet-editor-save')?.disabled
        };
      });
      throw new Error('Investment wallet creation did not complete: ' + JSON.stringify(diagnostic));
    });
    await page.locator('#app-main [data-yufa-menu-back]').click();
    await page.locator('#app-main [data-yufa-menu="investments"]').click();
    await page.waitForSelector('[data-investment-trade][data-action="buy"]', { timeout: 10000 });

    const investmentDates = await page.evaluate(() => {
      // The app's getTodayDateString() uses the browser's local calendar date.
      // Match that exact clock for E2E trades; forcing Asia/Jakarta while the
      // CI browser runs in UTC can make today's transactions look future-dated.
      const pad = value => String(value).padStart(2, '0');
      const now = new Date();
      const today = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
      const previous = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      const yesterday = previous.getFullYear() + '-' + pad(previous.getMonth() + 1) + '-' + pad(previous.getDate());
      return { today, yesterday };
    });
    const saveInvestmentTrade = async ({ action, grams, price, note, total, fee = 0, date }) => {
      await page.locator('[data-investment-trade][data-action="' + action + '"]').first().click();
      await page.locator('#yufa-investment-grams').fill(String(grams));
      await page.locator('#yufa-investment-price').fill(String(price));
      await page.locator('#yufa-investment-fee').fill(String(fee));
      if (date) await page.locator('#yufa-investment-date').fill(date);
      await page.waitForFunction(expected => {
        const input = document.getElementById('yufa-investment-total');
        return input && Number(input.value) === expected;
      }, total, { timeout: 5000 });
      await page.locator('#yufa-investment-note').fill(note);
      await page.locator('button[form="yufa-investment-transaction-form"]').click();
      await page.waitForFunction(() => !document.getElementById('yufa-investment-transaction-form'));
    };

    await saveInvestmentTrade({ action:'buy', grams:0.5, price:2000000, note:'E2E buy lot one', total:1000000, fee:50000, date:investmentDates.yesterday });
    await saveInvestmentTrade({ action:'buy', grams:0.5, price:3000000, note:'E2E buy lot two', total:1500000, fee:100000, date:investmentDates.today });
    await saveInvestmentTrade({ action:'sell', grams:0.25, price:3000000, note:'E2E sell partial', total:750000, fee:25000, date:investmentDates.today });

    const investmentSummary = await page.locator('#app-main').innerText();
    if (!investmentSummary.includes('1.987.500') || !investmentSummary.includes('62.500')) {
      throw new Error('Investment weighted-average or realized P/L is incorrect after two buys and a partial sale: ' + investmentSummary);
    }
    console.log('PASS investment E2E: two purchase lots, partial sale, weighted average cost, and realized P/L');

    await page.locator('#app-main [data-yufa-menu-back]').click();
    await page.locator('#app-main [data-yufa-menu="wallets"]').click();
    await page.waitForSelector('#wb6-wallet-management article', { timeout: 10000 });
    const cashCard = page.locator('#wb6-wallet-management article').filter({ hasText:'E2E Cash' });
    const goldCard = page.locator('#wb6-wallet-management article').filter({ hasText:'E2E Emas' });
    const cashText = await cashCard.innerText();
    const goldText = await goldCard.innerText();
    if (!cashText.includes('8.075.000') || !goldText.includes('1.987.500')) {
      throw new Error('Cash or investment wallet settlement is inconsistent: ' + JSON.stringify({ cashText, goldText }));
    }
    console.log('PASS investment E2E: cash decreases/increases once and portfolio cost basis is counted once');

    await page.locator('#app-bottom-nav [data-nav-page="transactions"]').click();
    await page.waitForSelector('#wb7-filter-wallet', { timeout: 10000 });
    const transactionRows = page.locator('#wb7-transaction-management [data-tx-edit]');

    // Ordinary cash transaction editor must not offer metal investment wallets.
    await page.locator('#wb7-add-transaction').click();
    await page.locator('#wb7-type').selectOption('transfer');
    const ordinarySourceOptions = await page.locator('#wb7-wallet option').allTextContents();
    const ordinaryTargetOptions = await page.locator('#wb7-target option').allTextContents();
    if (ordinarySourceOptions.some(option => option.includes('E2E Emas')) ||
        ordinaryTargetOptions.some(option => option.includes('E2E Emas'))) {
      throw new Error('Ordinary transfer editor must not allow an investment metal wallet as source or destination.');
    }
    if (!ordinarySourceOptions.some(option => option.includes('E2E Cash')) ||
        !ordinaryTargetOptions.some(option => option.includes('E2E Cash'))) {
      throw new Error('Ordinary cash wallet must remain available as a transfer source and destination.');
    }
    await page.getByRole('button', { name:'Batal' }).click();
    console.log('PASS transaction E2E: ordinary cash editor excludes metal investment wallets');

    await page.locator('#wb7-filter-wallet').selectOption({ label:'E2E Emas' });
    if (await transactionRows.count() !== 3) {
      throw new Error('Investment-wallet filter should show exactly three investment transactions, once each.');
    }
    await page.locator('#wb7-filter-wallet').selectOption({ label:'E2E Cash' });
    if (await transactionRows.count() !== 3) {
      throw new Error('Cash source-wallet filter should show both investment purchases and the sale exactly once.');
    }
    await page.locator('#wb7-filter-type').selectOption('expense');
    if (await transactionRows.count() !== 2) {
      throw new Error('Combined cash-wallet and expense filter should show only the two purchase records.');
    }
    await page.locator('#wb7-search').fill('E2E sell partial');
    if (await transactionRows.count() !== 0) {
      throw new Error('Combined filters must not show the sale when expense type is selected.');
    }
    await page.locator('#wb7-filter-type').selectOption('income');
    if (await transactionRows.count() !== 1) {
      throw new Error('Combined cash-wallet, income and search filters should isolate the partial sale.');
    }
    console.log('PASS transaction E2E: asset/source wallet filters, type filter, and text search combine correctly');

    await page.locator('#wb7-filter-wallet').selectOption({label:'E2E Emas'});
    await page.locator('#wb7-filter-type').selectOption('all');
    await page.locator('#wb7-search').fill('');
    await page.locator('#wb7-filter-date-from').fill(investmentDates.today);
    await page.locator('#wb7-filter-date-to').fill(investmentDates.today);
    if (await transactionRows.count() !== 2) throw new Error('Today date range should show exactly two E2E investment transactions.');
    await page.locator('#wb7-filter-date-from').fill(investmentDates.yesterday);
    await page.locator('#wb7-filter-date-to').fill(investmentDates.yesterday);
    if (await transactionRows.count() !== 1) throw new Error('Yesterday date range should isolate the first E2E purchase.');
    console.log('PASS transaction E2E: inclusive date range combines with asset-wallet filters');

    // Edit an investment purchase and move its effective date; ledger replay must
    // recalculate the lot basis without duplicating its cash settlement.
    await page.locator('#wb7-filter-date-from').fill('');
    await page.locator('#wb7-filter-date-to').fill('');
    await page.locator('#wb7-search').fill('E2E buy lot two');
    const editedInvestmentRow = page.locator('#wb7-transaction-management article').filter({hasText:'E2E buy lot two'});
    await editedInvestmentRow.locator('[data-tx-edit]').click();
    await page.locator('#yufa-investment-price').fill('3200000');
    await page.locator('#yufa-investment-date').fill(investmentDates.yesterday);
    await page.waitForFunction(() => Number(document.getElementById('yufa-investment-total')?.value) === 1600000, { timeout: 5000 });
    await page.locator('button[form="yufa-investment-transaction-form"]').click();
    await page.waitForFunction(() => !document.getElementById('yufa-investment-transaction-form'));
    await page.locator('#wb7-search').fill('');
    await page.locator('#wb7-filter-date-from').fill(investmentDates.yesterday);
    await page.locator('#wb7-filter-date-to').fill(investmentDates.yesterday);
    if (await transactionRows.count() !== 2) {
      throw new Error('Moving the second purchase to yesterday must replay the ledger and show both dated purchase records.');
    }
    await page.locator('#wb7-filter-date-from').fill(investmentDates.today);
    await page.locator('#wb7-filter-date-to').fill(investmentDates.today);
    if (await transactionRows.count() !== 1) {
      throw new Error('After the purchase date edit, today must show only the partial sale.');
    }
    await page.locator('#wb7-filter-date-from').fill('');
    await page.locator('#wb7-filter-date-to').fill('');
    await page.locator('#wb7-filter-wallet').selectOption({label:'Semua dompet'});
    await page.locator('#app-bottom-nav [data-nav-page="menu"]').click();
    await page.locator('#app-main [data-yufa-menu="investments"]').click();
    const editedInvestmentSummary = await page.locator('#app-main').innerText();
    if (!editedInvestmentSummary.includes('2.062.500') || !editedInvestmentSummary.includes('37.500')) {
      throw new Error('Investment edit/date replay must recalculate remaining cost basis and realized P/L: ' + editedInvestmentSummary);
    }
    await page.locator('#app-bottom-nav [data-nav-page="menu"]').click();
    await page.locator('#app-main [data-yufa-menu="wallets"]').click();
    const editedCashBalance = await page.locator('#wb6-wallet-management article').filter({hasText:'E2E Cash'}).innerText();
    const editedGoldBalance = await page.locator('#wb6-wallet-management article').filter({hasText:'E2E Emas'}).innerText();
    if (!editedCashBalance.includes('7.975.000') || !editedGoldBalance.includes('2.062.500')) {
      throw new Error('Editing investment price/date must settle cash once and update portfolio value: ' + JSON.stringify({editedCashBalance,editedGoldBalance}));
    }
    await page.locator('#app-bottom-nav [data-nav-page="transactions"]').click();
    await page.locator('#wb7-filter-wallet').selectOption({label:'E2E Emas'});
    await page.locator('#wb7-filter-date-from').fill('');
    await page.locator('#wb7-filter-date-to').fill('');
    const saleRow = page.locator('#wb7-transaction-management article').filter({hasText:'E2E sell partial'});
    await saleRow.locator('[data-tx-delete]').click();
    await page.locator('#confirm-dialog-ok').click();
    await page.waitForFunction(() => !(document.getElementById('wb7-transaction-management')?.innerText || '').includes('E2E sell partial'));
    const firstBuyRow = page.locator('#wb7-transaction-management article').filter({hasText:'E2E buy lot one'});
    await firstBuyRow.locator('[data-tx-delete]').click();
    await page.locator('#confirm-dialog-ok').click();
    await page.waitForFunction(() => !(document.getElementById('wb7-transaction-management')?.innerText || '').includes('E2E buy lot one'));
    await page.locator('#app-bottom-nav [data-nav-page="menu"]').click();
    await page.locator('#app-main [data-yufa-menu="wallets"]').click();
    const deletedCashBalance = await page.locator('#wb6-wallet-management article').filter({hasText:'E2E Cash'}).innerText();
    const deletedGoldBalance = await page.locator('#wb6-wallet-management article').filter({hasText:'E2E Emas'}).innerText();
    if (!deletedCashBalance.includes('8.300.000') || !deletedGoldBalance.includes('1.700.000')) {
      throw new Error('Deleting investment sale and purchase must replay cash and remaining holdings exactly once: ' + JSON.stringify({deletedCashBalance,deletedGoldBalance}));
    }

    // The preceding assertions deliberately leave the app on the Wallets page.
    // Return to Transactions before interacting with the transaction-only filters.
    await page.locator('#app-bottom-nav [data-nav-page="transactions"]').click();
    await page.waitForSelector('#wb7-transaction-management #wb7-filter-wallet', { timeout: 10000 });

    console.log('PASS investment CRUD E2E: edit purchase price/date, delete sale and purchase, replay grams, basis, P/L, and cash');


    // Exercise the ordinary transaction CRUD flow on the isolated local state.
    // Reset the filters through their supported controls; the UI has no reset button.
    await page.locator('#wb7-filter-wallet').selectOption({label:'Semua dompet'});
    await page.locator('#wb7-filter-type').selectOption('all');
    await page.locator('#wb7-search').fill('');
    await page.locator('#wb7-filter-date-from').fill('');
    await page.locator('#wb7-filter-date-to').fill('');
    await page.locator('#wb7-add-transaction').click();
    await page.locator('#wb7-type').selectOption('expense');
    await page.locator('#wb7-amount').fill('25000');
    await selectWalletOption(page, '#wb7-wallet', 'E2E Cash');
    await page.locator('#wb7-date').fill(investmentDates.today);
    await page.locator('#wb7-note').fill('E2E generic CRUD');
    await page.locator('button[form="wb7-transaction-form"]').click();
    await page.waitForFunction(() => !document.getElementById('wb7-transaction-form'));
    let genericRow = page.locator('#wb7-transaction-management article').filter({hasText:'E2E generic CRUD'});
    await genericRow.waitFor({state:'visible',timeout:10000});
    const createdRowText = normalizeVisibleText(await genericRow.innerText());
    if (!createdRowText.includes('25.000')) {
      throw new Error('Generic transaction create did not render the saved expense amount: ' + JSON.stringify(await genericRow.innerText()));
    }

    await genericRow.locator('[data-tx-edit]').click();
    await page.locator('#wb7-amount').fill('30000');
    await page.locator('#wb7-note').fill('E2E generic CRUD edited');
    await page.locator('button[form="wb7-transaction-form"]').click();
    await page.waitForFunction(() => !document.getElementById('wb7-transaction-form'));
    genericRow = page.locator('#wb7-transaction-management article').filter({hasText:'E2E generic CRUD edited'});
    await genericRow.waitFor({state:'visible',timeout:10000});
    const editedRowText = normalizeVisibleText(await genericRow.innerText());
    if (!editedRowText.includes('30.000')) {
      throw new Error('Generic transaction edit did not update the amount and note: ' + JSON.stringify(await genericRow.innerText()));
    }

    await genericRow.locator('[data-tx-delete]').click();
    await page.locator('#confirm-dialog-ok').click();
    await page.waitForFunction(() => !(document.getElementById('wb7-transaction-management')?.innerText || '').includes('E2E generic CRUD edited'));
    console.log('PASS transaction CRUD E2E: create, edit, delete, and confirmation flow');

    // Add a second ordinary cash wallet and verify transfer create/edit/delete end to end.
    await page.locator('#app-bottom-nav [data-nav-page="menu"]').click();
    await page.locator('#app-main [data-yufa-menu="wallets"]').click();
    await page.waitForSelector('#stage8-add-wallet', { timeout: 10000 });
    await page.locator('#stage8-add-wallet').click();
    await page.locator('#wallet-editor-name').fill('E2E Bank');
    await page.locator('#wallet-editor-type').selectOption('bank');
    await page.locator('#wallet-editor-balance').fill('1000000');
    await page.locator('#wallet-editor-save').click();
    await page.waitForFunction(() => !document.getElementById('wallet-editor-form'));
    await page.locator('#app-bottom-nav [data-nav-page="transactions"]').click();
    await page.waitForSelector('#wb7-filter-wallet', { timeout: 10000 });

    const readTransferWalletBalances = async () => {
      await page.locator('#app-bottom-nav [data-nav-page="menu"]').click();
      await page.locator('#app-main [data-yufa-menu="wallets"]').click();
      await page.waitForSelector('#wb6-wallet-management article', { timeout: 10000 });
      const cash = await page.locator('#wb6-wallet-management article').filter({hasText:'E2E Cash'}).innerText();
      const bank = await page.locator('#wb6-wallet-management article').filter({hasText:'E2E Bank'}).innerText();
      await page.locator('#app-bottom-nav [data-nav-page="transactions"]').click();
      await page.waitForSelector('#wb7-filter-wallet', { timeout: 10000 });
      return {cash,bank};
    };

    await page.locator('#wb7-add-transaction').click();
    await page.locator('#wb7-type').selectOption('transfer');
    await page.locator('#wb7-amount').fill('100000');
    await selectWalletOption(page, '#wb7-wallet', 'E2E Cash');
    await selectWalletOption(page, '#wb7-target', 'E2E Bank');
    await page.locator('#wb7-admin-fee').fill('2500');
    await page.locator('#wb7-date').fill(investmentDates.today);
    await page.locator('#wb7-note').fill('E2E transfer lifecycle');
    await page.locator('button[form="wb7-transaction-form"]').click();
    await page.waitForFunction(() => !document.getElementById('wb7-transaction-form'));
    let transferRow = page.locator('#wb7-transaction-management article').filter({hasText:'E2E transfer lifecycle'});
    await transferRow.waitFor({state:'visible',timeout:10000});
    if (await transferRow.count() !== 1) throw new Error('Creating one transfer must produce exactly one history row.');
    let transferBalances = await readTransferWalletBalances();
    if (!transferBalances.cash.includes('8.197.500') || !transferBalances.bank.includes('1.100.000')) {
      throw new Error('Transfer must reduce the source by amount + fee and credit the destination by amount only: ' + JSON.stringify(transferBalances));
    }

    await transferRow.locator('[data-tx-edit]').click();
    await page.locator('#wb7-amount').fill('150000');
    await page.locator('#wb7-admin-fee').fill('5000');
    await page.locator('#wb7-note').fill('E2E transfer lifecycle edited');
    await page.locator('button[form="wb7-transaction-form"]').click();
    await page.waitForFunction(() => !document.getElementById('wb7-transaction-form'));
    transferRow = page.locator('#wb7-transaction-management article').filter({hasText:'E2E transfer lifecycle edited'});
    await transferRow.waitFor({state:'visible',timeout:10000});
    if (await transferRow.count() !== 1 ||
        await page.locator('#wb7-transaction-management article').filter({hasText:'E2E transfer lifecycle'}).count() !== 1) {
      throw new Error('Editing a transfer must update one existing record without creating a duplicate.');
    }
    transferBalances = await readTransferWalletBalances();
    if (!transferBalances.cash.includes('8.145.000') || !transferBalances.bank.includes('1.150.000')) {
      throw new Error('Edited transfer must replay source and destination balances exactly once: ' + JSON.stringify(transferBalances));
    }

    await transferRow.locator('[data-tx-delete]').click();
    await page.locator('#confirm-dialog-ok').click();
    await page.waitForFunction(() => !(document.getElementById('wb7-transaction-management')?.innerText || '').includes('E2E transfer lifecycle'));
    transferBalances = await readTransferWalletBalances();
    if (!transferBalances.cash.includes('8.300.000') || !transferBalances.bank.includes('1.000.000')) {
      throw new Error('Deleting a transfer must restore both wallet balances and remove its remaining cash effect: ' + JSON.stringify(transferBalances));
    }
    console.log('PASS transfer E2E: create, edit without duplicates, fee treatment, and delete balance replay');

    // Exercise native multi-currency wallet creation and a real cross-currency
    // transfer using the deterministic FX fixture installed by the i18n smoke.
    const createCurrencyWallet = async (name, currency) => {
      await page.locator('#app-bottom-nav [data-nav-page="menu"]').click();
      await page.locator('#app-main [data-yufa-menu="wallets"]').click();
      await page.waitForSelector('#stage8-add-wallet', { timeout:10000 });
      await page.locator('#stage8-add-wallet').click();
      await page.locator('#wallet-editor-name').fill(name);
      await page.locator('#wallet-editor-type').selectOption('cash');
      await page.locator('#wallet-editor-currency').selectOption(currency);
      await page.locator('#wallet-editor-balance').fill('0');
      await page.locator('#wallet-editor-save').click();
      await page.waitForFunction(() => !document.getElementById('wallet-editor-form'), { timeout:10000 });
    };
    await createCurrencyWallet('E2E MAD', 'MAD');
    await createCurrencyWallet('E2E USD', 'USD');
    await page.locator('#app-bottom-nav [data-nav-page="transactions"]').click();
    await page.waitForSelector('#wb7-filter-wallet', { timeout:10000 });
    await page.locator('#wb7-add-transaction').click();
    await page.locator('#wb7-type').selectOption('transfer');
    await page.locator('#wb7-amount').fill('16000');
    await selectWalletOption(page, '#wb7-wallet', 'E2E Cash');
    await selectWalletOption(page, '#wb7-target', 'E2E MAD');
    await page.locator('#wb7-admin-fee').fill('100');
    await page.locator('#wb7-date').fill(investmentDates.today);
    await page.locator('#wb7-note').fill('E2E cross currency transfer');
    await page.locator('button[form="wb7-transaction-form"]').click();
    await page.waitForFunction(() => !document.getElementById('wb7-transaction-form'), null, { timeout:15000 }).catch(async () => {
      const diagnostic = await page.evaluate(() => {
        const form = document.getElementById('wb7-transaction-form');
        const state = window.YUFA_INTL_BRIDGE?.getState?.();
        const source = state?.wallets?.find(wallet => wallet.name === 'E2E Cash');
        const target = state?.wallets?.find(wallet => wallet.name === 'E2E MAD');
        const cache = window.YufaCurrency?.readRatesCache?.();
        return {
          error:document.getElementById('wb7-error')?.textContent || '',
          formValid:form?.checkValidity(),
          type:document.getElementById('wb7-type')?.value,
          amount:document.getElementById('wb7-amount')?.value,
          sourceCurrency:source?.currency,
          targetCurrency:target?.currency,
          sourceBalance:source?.balance,
          cachedBase:cache?.base,
          cachedProvider:cache?.provider,
          cachedUpdatedAt:cache?.updatedAt,
          cachedRates:{IDR:cache?.rates?.IDR,MAD:cache?.rates?.MAD}
        };
      });
      throw new Error('Cross-currency transfer did not save: ' + JSON.stringify(diagnostic));
    });
    const crossCurrencySnapshot = await page.evaluate(() => {
      const state = window.YUFA_INTL_BRIDGE?.getState?.();
      const tx = state?.transactions?.find(item => item.note === 'E2E cross currency transfer');
      return tx ? {
        type:tx.type, amount:tx.amount, currencyCode:tx.currencyCode,
        destinationCurrencyCode:tx.destinationCurrencyCode,
        destinationAmount:tx.destinationAmount,
        rateSource:tx.exchangeSnapshot?.rateSource,
        rateTimestamp:tx.exchangeSnapshot?.rateTimestamp,
        exchangeRate:tx.exchangeSnapshot?.exchangeRate
      } : null;
    });
    if (!crossCurrencySnapshot ||
        crossCurrencySnapshot.type !== 'transfer' ||
        crossCurrencySnapshot.amount !== 16000 ||
        crossCurrencySnapshot.currencyCode !== 'IDR' ||
        crossCurrencySnapshot.destinationCurrencyCode !== 'MAD' ||
        Math.abs(Number(crossCurrencySnapshot.destinationAmount) - 10) > 1e-9 ||
        crossCurrencySnapshot.rateSource !== 'YUFA FX browser fixture' ||
        !crossCurrencySnapshot.rateTimestamp ||
        !(Number(crossCurrencySnapshot.exchangeRate) > 0)) {
      throw new Error('Cross-currency transfer did not preserve its native amount and FX snapshot: ' + JSON.stringify(crossCurrencySnapshot));
    }
    await page.locator('#app-bottom-nav [data-nav-page="menu"]').click();
    await page.locator('#app-main [data-yufa-menu="wallets"]').click();
    await page.waitForSelector('#wb6-wallet-management article', { timeout:10000 });
    const crossCash = await page.locator('#wb6-wallet-management article').filter({hasText:'E2E Cash'}).innerText();
    const crossMad = await page.locator('#wb6-wallet-management article').filter({hasText:'E2E MAD'}).innerText();
    const crossUsd = await page.locator('#wb6-wallet-management article').filter({hasText:'E2E USD'}).innerText();
    if (!crossCash.includes('8.283.900') || !crossMad.includes('10') || !crossUsd.includes('0')) {
      throw new Error('Cross-currency transfer must debit IDR amount plus fee, credit converted MAD amount, and leave USD unchanged: ' +
        JSON.stringify({crossCash,crossMad,crossUsd}));
    }
    await page.locator('#app-bottom-nav [data-nav-page="transactions"]').click();
    await page.waitForSelector('#wb7-filter-wallet', { timeout:10000 });
    let crossRow = page.locator('#wb7-transaction-management article').filter({hasText:'E2E cross currency transfer'});
    await crossRow.locator('[data-tx-edit]').click();
    await page.locator('#wb7-note').fill('E2E cross currency transfer edited');
    await page.locator('button[form="wb7-transaction-form"]').click();
    await page.waitForFunction(() => !document.getElementById('wb7-transaction-form'), { timeout:10000 });
    const editedCrossSnapshot = await page.evaluate(() => {
      const state = window.YUFA_INTL_BRIDGE?.getState?.();
      const tx = state?.transactions?.find(item => item.note === 'E2E cross currency transfer edited');
      return tx ? { amount:tx.amount, destinationAmount:tx.destinationAmount, rateSource:tx.exchangeSnapshot?.rateSource } : null;
    });
    if (!editedCrossSnapshot || editedCrossSnapshot.amount !== 16000 ||
        Math.abs(Number(editedCrossSnapshot.destinationAmount) - 10) > 1e-9 ||
        editedCrossSnapshot.rateSource !== 'YUFA FX browser fixture') {
      throw new Error('Editing a cross-currency transfer note must preserve its immutable FX snapshot: ' + JSON.stringify(editedCrossSnapshot));
    }
    crossRow = page.locator('#wb7-transaction-management article').filter({hasText:'E2E cross currency transfer edited'});
    await crossRow.locator('[data-tx-delete]').click();
    await page.locator('#confirm-dialog-ok').click();
    await page.waitForFunction(() =>
      !(document.getElementById('wb7-transaction-management')?.innerText || '').includes('E2E cross currency transfer edited')
    );
    await page.locator('#app-bottom-nav [data-nav-page="menu"]').click();
    await page.locator('#app-main [data-yufa-menu="wallets"]').click();
    await page.waitForSelector('#wb6-wallet-management article', { timeout:10000 });
    const restoredCash = await page.locator('#wb6-wallet-management article').filter({hasText:'E2E Cash'}).innerText();
    const restoredMad = await page.locator('#wb6-wallet-management article').filter({hasText:'E2E MAD'}).innerText();
    if (!restoredCash.includes('8.300.000') || !restoredMad.includes('0')) {
      throw new Error('Deleting a cross-currency transfer must restore both native wallet balances: ' +
        JSON.stringify({restoredCash,restoredMad}));
    }
    console.log('PASS multi-currency E2E: IDR/MAD/USD wallets, cross-currency transfer snapshot, edit preservation, fee and delete replay');

    await page.locator('#app-bottom-nav [data-nav-page="transactions"]').click();
    await page.waitForSelector('#wb7-filter-wallet', { timeout:10000 });

    // Change a normal transaction from expense to income and move its wallet.
    await page.locator('#wb7-add-transaction').click();
    await page.locator('#wb7-type').selectOption('expense');
    await page.locator('#wb7-amount').fill('25000');
    await selectWalletOption(page, '#wb7-wallet', 'E2E Cash');
    await page.locator('#wb7-date').fill(investmentDates.today);
    await page.locator('#wb7-note').fill('E2E type-wallet change');
    await page.locator('button[form="wb7-transaction-form"]').click();
    await page.waitForFunction(() => !document.getElementById('wb7-transaction-form'));
    let changedRow = page.locator('#wb7-transaction-management article').filter({hasText:'E2E type-wallet change'});
    await changedRow.waitFor({state:'visible',timeout:10000});
    let changedBalances = await readTransferWalletBalances();
    if (!changedBalances.cash.includes('8.275.000') || !changedBalances.bank.includes('1.000.000')) {
      throw new Error('Initial expense must reduce only the selected source wallet: ' + JSON.stringify(changedBalances));
    }

    await changedRow.locator('[data-tx-edit]').click();
    await page.locator('#wb7-type').selectOption('income');
    await selectWalletOption(page, '#wb7-wallet', 'E2E Bank');
    await page.locator('#wb7-amount').fill('30000');
    await page.locator('#wb7-note').fill('E2E type-wallet change edited');
    await page.locator('button[form="wb7-transaction-form"]').click();
    await page.waitForFunction(() => !document.getElementById('wb7-transaction-form'));
    changedRow = page.locator('#wb7-transaction-management article').filter({hasText:'E2E type-wallet change edited'});
    await changedRow.waitFor({state:'visible',timeout:10000});
    if (await page.locator('#wb7-transaction-management article').filter({hasText:'E2E type-wallet change'}).count() !== 1) {
      throw new Error('Changing transaction type and wallet must update the existing row without duplication.');
    }
    const changedRowText = normalizeVisibleText(await changedRow.innerText());
    if (!changedRowText.includes('30.000') || !changedRowText.includes('E2EBank') || !changedRowText.includes('Pemasukan')) {
      throw new Error('Edited transaction must show its new amount, income type, and destination wallet: ' + JSON.stringify(changedRowText));
    }
    changedBalances = await readTransferWalletBalances();
    if (!changedBalances.cash.includes('8.300.000') || !changedBalances.bank.includes('1.030.000')) {
      throw new Error('Editing type and wallet must reverse the old expense and apply the new income exactly once: ' + JSON.stringify(changedBalances));
    }

    await changedRow.locator('[data-tx-delete]').click();
    await page.locator('#confirm-dialog-ok').click();
    await page.waitForFunction(() => !(document.getElementById('wb7-transaction-management')?.innerText || '').includes('E2E type-wallet change'));
    changedBalances = await readTransferWalletBalances();
    if (!changedBalances.cash.includes('8.300.000') || !changedBalances.bank.includes('1.000.000')) {
      throw new Error('Deleting the edited income must restore the original balances of both wallets: ' + JSON.stringify(changedBalances));
    }
    console.log('PASS transaction E2E: change type, switch wallet, edit without duplicates, and delete replay');

    // Verify the four Home-card accordions in a real Chromium DOM.
    await page.locator('#app-bottom-nav [data-nav-page="dashboard"]').click();
    for (const key of ['health', 'bills', 'wallets', 'recent-transactions']) {
      const controls = page.locator('#app-main [data-dashboard-collapse="' + key + '"]');
      const panel = page.locator('#app-main [data-dashboard-body="' + key + '"]');
      if (await controls.count() !== 2) throw new Error('Expected header and chevron controls for dashboard card ' + key);
      if (!await panel.evaluate(element => element.classList.contains('is-collapsed'))) {
        throw new Error('Dashboard card must start minimized: ' + key);
      }
      await controls.nth(0).click();
      await page.waitForFunction(key => {
        const panel = document.querySelector('#app-main [data-dashboard-body="' + key + '"]');
        return panel && !panel.classList.contains('is-collapsed') &&
          document.querySelectorAll('#app-main [data-dashboard-collapse="' + key + '"][aria-expanded="true"]').length === 2;
      }, key, { timeout: 5000 });
      await controls.nth(1).click();
      await page.waitForFunction(key => {
        const panel = document.querySelector('#app-main [data-dashboard-body="' + key + '"]');
        return panel && panel.classList.contains('is-collapsed') &&
          document.querySelectorAll('#app-main [data-dashboard-collapse="' + key + '"][aria-expanded="false"]').length === 2;
      }, key, { timeout: 5000 });
    }
    console.log('PASS dashboard accordions: all four cards minimize and maximize with synchronized controls');

    // Kelola / Lihat semua must navigate without toggling a neighboring accordion.
    await page.locator('#app-main [data-dashboard-nav="bills"]').click();
    await page.waitForSelector('#stage10-add-bill', { timeout: 10000 });
    await page.locator('#app-bottom-nav [data-nav-page="dashboard"]').click();
    await page.locator('#app-main [data-dashboard-nav="wallets"]').click();
    await page.waitForSelector('#wb6-wallet-management', { timeout: 10000 });
    await page.locator('#app-bottom-nav [data-nav-page="dashboard"]').click();
    await page.locator('#app-main [data-dashboard-nav="transactions"]').click();
    await page.waitForSelector('#wb7-transaction-management', { timeout: 10000 });
    console.log('PASS dashboard actions: Kelola and Lihat semua open their destination pages');

    const assertAllScrollersAtTop = async label => {
      await page.waitForFunction(() => {
        const root = document.documentElement;
        const body = document.body;
        const app = document.getElementById('app-root');
        const nested = app ? Array.from(app.querySelectorAll('*')).filter(el =>
          el.scrollHeight > el.clientHeight + 1 || el.scrollTop > 0
        ) : [];
        return window.scrollY <= 1 && root.scrollTop <= 1 && body.scrollTop <= 1 &&
          nested.every(el => el.scrollTop <= 1);
      }, undefined, { timeout: 5000 }).catch(error => {
        throw new Error('Scroll-to-top failed after ' + label + ': ' + error.message);
      });
    };
    const primeScrollOffsets = async () => page.evaluate(() => {
      const app = document.getElementById('app-root');
      const nested = app ? Array.from(app.querySelectorAll('*')).filter(el =>
        el.scrollHeight > el.clientHeight + 1
      ) : [];
      nested.forEach(el => { el.scrollTop = Math.min(240, el.scrollHeight - el.clientHeight); });
      document.documentElement.scrollTop = 240;
      document.body.scrollTop = 240;
      window.scrollTo(0, 240);
      return { nested: nested.length, y: window.scrollY };
    });

    // This isolated browser fixture intentionally has no real account session.
    // Capture its initial auth-gate state and assert that soft refresh does not
    // change it; a separate authenticated recovery test covers actual login.
    const initialAuthGateState = await page.evaluate(() => {
      const gate = document.getElementById('yufa-login-layer');
      const shell = document.getElementById('app-shell');
      return {
        gateDisplay: gate ? getComputedStyle(gate).display : null,
        gateHidden: gate?.classList.contains('hidden') ?? null,
        gateAriaHidden: gate?.getAttribute('aria-hidden') ?? null,
        shellHidden: shell?.classList.contains('hidden') ?? null
      };
    });

    // Re-tapping every active primary tab is a soft refresh and must clear
    // document and nested scroll offsets without changing the auth-gate state.
    for (const route of ['dashboard', 'transactions', 'menu', 'analysis', 'settings']) {
      const tab = page.locator('#app-bottom-nav [data-nav-page="' + route + '"]');
      await tab.click();
      await primeScrollOffsets();
      await tab.click();
      await assertAllScrollersAtTop('re-tapping the active ' + route + ' tab');
      const authGateState = await page.evaluate(() => {
        const gate = document.getElementById('yufa-login-layer');
        const shell = document.getElementById('app-shell');
        return {
          gateDisplay: gate ? getComputedStyle(gate).display : null,
          gateHidden: gate?.classList.contains('hidden') ?? null,
          gateAriaHidden: gate?.getAttribute('aria-hidden') ?? null,
          shellHidden: shell?.classList.contains('hidden') ?? null
        };
      });
      if (JSON.stringify(authGateState) !== JSON.stringify(initialAuthGateState)) {
        throw new Error('Soft refresh changed the existing auth-gate state on tab ' + route +
          ': before=' + JSON.stringify(initialAuthGateState) +
          ', after=' + JSON.stringify(authGateState));
      }
    }
    console.log('PASS bottom navigation: all five active tabs soft-refresh, scroll to top, and retain the authenticated shell');

    // Switching tab also resets scrolling; Menu from a subpage returns to Semua Menu.
    await primeScrollOffsets();
    await page.locator('#app-bottom-nav [data-nav-page="transactions"]').click();
    await assertAllScrollersAtTop('switching to Transaksi');
    await page.locator('#app-bottom-nav [data-nav-page="menu"]').click();
    await page.locator('#app-main [data-yufa-menu="wallets"]').click();
    await page.waitForFunction(() => (document.getElementById('app-main')?.innerText || '').includes('Dompet'));
    await page.locator('#app-bottom-nav [data-nav-page="menu"]').click();
    await page.waitForFunction(() => (document.getElementById('app-main')?.innerText || '').includes('Semua Menu'));
    await assertAllScrollersAtTop('returning from a Menu subpage to Semua Menu');
    console.log('PASS bottom navigation: tab switches and Menu subpage return land at the top');

    // The Menu subpage assertion above intentionally leaves the app on Semua Menu.
    // Return to Beranda before measuring its four dashboard accordion cards.
    await page.locator('#app-bottom-nav [data-nav-page="dashboard"]').click();
    await page.waitForSelector('#app-main [data-dashboard-collapse-card="health"]', { timeout: 10000 });

    // Verify the four accordion headers also fit the original iPhone-sized viewport.
    const mobileLayout = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('#app-main [data-dashboard-collapse-card]'));
      const cardChecks = cards.map(card => {
        const header = card.firstElementChild;
        const controls = Array.from(header?.children || []).map(element => element.getBoundingClientRect());
        const hasOverlap = controls.some((rect, index) => index > 0 && controls[index - 1].right > rect.left + 1);
        const cardRect = card.getBoundingClientRect();
        return {
          scrollWidth: card.scrollWidth,
          clientWidth: card.clientWidth,
          controlsInside: controls.every(rect => rect.left >= cardRect.left - 1 && rect.right <= cardRect.right + 1),
          hasOverlap
        };
      });
      return {
        viewportWidth: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        bodyWidth: document.body.scrollWidth,
        cardChecks
      };
    });
    if (mobileLayout.viewportWidth !== 390 ||
        mobileLayout.documentWidth > 391 || mobileLayout.bodyWidth > 391 ||
        mobileLayout.cardChecks.length !== 4 ||
        mobileLayout.cardChecks.some(card => card.scrollWidth > card.clientWidth + 1 ||
          !card.controlsInside || card.hasOverlap)) {
      throw new Error('iPhone-sized layout overflow or dashboard control overlap: ' + JSON.stringify(mobileLayout));
    }
    console.log('PASS responsive layout: four dashboard headers fit the iPhone-sized viewport without horizontal overflow');

    // Run a second responsive-layout pass at an iPad-sized viewport.
    await page.setViewportSize({ width: 1024, height: 1366 });
    await page.locator('#app-bottom-nav [data-nav-page="dashboard"]').click();
    const tabletLayout = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('#app-main [data-dashboard-collapse-card]'));
      const cardChecks = cards.map(card => {
        const header = card.firstElementChild;
        const controls = Array.from(header?.children || []).map(element => element.getBoundingClientRect());
        const hasOverlap = controls.some((rect, index) =>
          index > 0 && controls[index - 1].right > rect.left + 1
        );
        const cardRect = card.getBoundingClientRect();
        return {
          width: cardRect.width,
          scrollWidth: card.scrollWidth,
          clientWidth: card.clientWidth,
          controlsInside: controls.every(rect => rect.left >= cardRect.left - 1 && rect.right <= cardRect.right + 1),
          hasOverlap
        };
      });
      const nav = Array.from(document.querySelectorAll('#app-bottom-nav [data-nav-page]'))
        .map(element => element.getBoundingClientRect());
      const navOverlap = nav.some((rect, index) =>
        index > 0 && nav[index - 1].right > rect.left + 1
      );
      return {
        viewportWidth: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        bodyWidth: document.body.scrollWidth,
        cardChecks,
        navCount: nav.length,
        navOverlap
      };
    });
    if (tabletLayout.viewportWidth !== 1024 ||
        tabletLayout.documentWidth > tabletLayout.viewportWidth + 1 ||
        tabletLayout.bodyWidth > tabletLayout.viewportWidth + 1 ||
        tabletLayout.cardChecks.length !== 4 ||
        tabletLayout.cardChecks.some(card => card.scrollWidth > card.clientWidth + 1 ||
          !card.controlsInside || card.hasOverlap) ||
        tabletLayout.navCount !== 5 || tabletLayout.navOverlap) {
      throw new Error('iPad-sized layout overflow or dashboard control overlap: ' + JSON.stringify(tabletLayout));
    }
    console.log('PASS responsive layout: four dashboard headers and five bottom tabs fit an iPad-sized viewport without horizontal overflow');

    const backendWrites = blockedBackendRequests.filter(item => ['POST','PUT','PATCH','DELETE'].includes(item.method));
    if (backendWrites.length) throw new Error('Browser E2E attempted backend write: ' + JSON.stringify(backendWrites));
    console.log('PASS E2E isolation: backend routes fenced; no backend write attempted');

    if (runtimeErrors.length) throw new Error('Uncaught browser runtime errors:\n' + runtimeErrors.join('\n\n'));
    if (consoleErrors.length) throw new Error('Browser console errors:\n' + consoleErrors.join('\n\n'));
    console.log('PASS browser layout: Menu, 44x44 controls, native date alignment');
    console.log('PASS browser runtime: no JavaScript page or console errors across report and core routes');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

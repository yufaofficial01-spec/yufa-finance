'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const panel = require('../cloud/auth-panel.js');
const adapter = require('../cloud/supabase-cloud-adapter.js');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const authSource = fs.readFileSync(path.join(root, 'cloud', 'auth-panel.js'), 'utf8');
const adapterSource = fs.readFileSync(path.join(root, 'cloud', 'supabase-cloud-adapter.js'), 'utf8');
const clone = (value) => JSON.parse(JSON.stringify(value));

test('cloud fingerprints ignore device-only notification permissions and writer metadata', () => {
  const cloud = {
    state: {
      meta: { schemaVersion: 1, appVersion: '1.3.0', updatedAt: '2026-01-01T00:00:00.000Z' },
      ui: { activePage: 'dashboard', sidebarCollapsed: false, theme: 'dark' },
      settings: { notificationsEnabled: true, soundEnabled: true, hapticEnabled: true },
      wallets: [{ id: 'gold', balance: 1250000 }],
      transactions: [{ id: 'tx-1', amount: 250000 }]
    },
    reports: [{ id: 'report-1' }],
    onboardingComplete: true
  };
  const newDevice = clone(cloud);
  newDevice.state.meta.schemaVersion = 7;
  newDevice.state.meta.appVersion = '2.0.0';
  newDevice.state.meta.updatedAt = '2026-12-06T00:00:00.000Z';
  newDevice.state.settings.notificationsEnabled = false;
  newDevice.state.settings.soundEnabled = false;
  newDevice.state.settings.hapticEnabled = false;
  assert.equal(panel.syncFingerprint(cloud), panel.syncFingerprint(newDevice));

  const changedBalance = clone(newDevice);
  changedBalance.state.wallets[0].balance += 1;
  assert.notEqual(panel.syncFingerprint(cloud), panel.syncFingerprint(changedBalance),
    'normalization must never mask a real wallet balance change');

  const changedTransaction = clone(newDevice);
  changedTransaction.state.transactions[0].amount += 1;
  assert.notEqual(panel.syncFingerprint(cloud), panel.syncFingerprint(changedTransaction),
    'normalization must never mask a real transaction change');
});

test('new device with debts is not treated as an empty local profile', () => {
  const local = {
    state: { wallets: [], transactions: [], budgets: [], bills: [], debts: [{ id: 'debt-1', amount: 500000 }] },
    reports: [],
    onboardingComplete: false
  };
  assert.equal(panel.isPristineLocalDocument(local), false,
    'a local debt record must be protected when a cloud row is missing');
});

test('retry uses a freshly refreshed Supabase session and verifies the active account', async () => {
  const oldSession = { access_token: 'old-access', refresh_token: 'old-refresh', user: { id: 'account-1' } };
  const newSession = { access_token: 'new-access', refresh_token: 'new-refresh', user: { id: 'account-1' } };
  let storedSession = oldSession;
  let refreshCalls = 0;
  const client = {
    auth: {
      getSession: async () => ({ data: { session: storedSession }, error: null }),
      refreshSession: async () => {
        refreshCalls += 1;
        storedSession = newSession;
        return { data: { session: newSession }, error: null };
      }
    },
    from: () => ({}),
    rpc: async () => ({ data: null, error: null })
  };
  const cloud = adapter.create(client);
  const refreshed = await cloud.refreshCurrentSession('account-1');
  assert.equal(refreshCalls, 1);
  assert.equal(refreshed.access_token, 'new-access');
  assert.equal(refreshed.user.id, 'account-1');
});

test('refresh refuses to switch accounts or proceed without a persisted session', async () => {
  const session = { access_token: 'token', refresh_token: 'refresh', user: { id: 'account-1' } };
  let storedSession = null;
  const missingPersistenceCloud = adapter.create({
    auth: {
      getSession: async () => ({ data: { session: storedSession }, error: null }),
      refreshSession: async () => ({ data: { session }, error: null })
    },
    from: () => ({}),
    rpc: async () => ({ data: null, error: null })
  });
  await assert.rejects(
    missingPersistenceCloud.refreshCurrentSession('account-1'),
    (error) => error && error.code === 'AUTH_SESSION_PERSISTENCE_FAILED'
  );

  const wrongAccountCloud = adapter.create({
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      refreshSession: async () => ({ data: { session }, error: null })
    },
    from: () => ({}),
    rpc: async () => ({ data: null, error: null })
  });
  await assert.rejects(
    wrongAccountCloud.refreshCurrentSession('different-account'),
    (error) => error && error.code === 'AUTH_SESSION_USER_MISMATCH'
  );
});

test('cloud hydration canonicalizes the remote schema before local commit and verification', () => {
  assert.match(html, /function normalizeCloudStateForLocal(state)/);
  assert.match(html, /candidate.meta.schemaVersion = CURRENT_SCHEMA_VERSION/);
  assert.match(html, /return normalizeState(candidate)/);
  assert.match(html, /normalizeSyncDocument:s*normalizeCloudDocumentForSync/);
  assert.match(html, /normalizedCloudState = normalizeCloudStateForLocal(document.state)/);
  assert.match(authSource, /syncFingerprint(a, normalizer) === syncFingerprint(b, normalizer)/);
  assert.match(authSource, /delete state.settings.notificationsEnabled/);
  assert.match(authSource, /delete state.settings.soundEnabled/);
  assert.match(authSource, /delete state.settings.hapticEnabled/);
});

test('cloud row recovery completes restore and verification before enabling autosync', () => {
  const fetch = authSource.indexOf("hydrationStage = 'cloud-fetch'");
  const restore = authSource.indexOf("reason: 'cloud-authoritative-login'");
  const verify = authSource.indexOf("hydrationStage = 'cloud-verification'");
  const enable = authSource.indexOf('await enableAutoSync(session, { requireExistingCloud: true });', verify);
  assert.ok(fetch >= 0 && restore > fetch && verify > restore && enable > verify,
    'cloud fetch, local restore and payload verification must precede automatic cloud writes');
  assert.match(authSource, /CLOUD_BASELINE_DISAPPEARED/);
  assert.match(authSource, /CLOUD_BASELINE_MISSING_LOCAL_DATA/);
  assert.match(authSource, /if (!isPristineLocalDocument(localBaseline))/);
});

test('retry reports explicit hydration phase and refreshes the token before restarting', () => {
  assert.ok(authSource.includes("cloud.refreshCurrentSession(retrySession.user.id)"));
  assert.ok(authSource.includes("stopAutoSync('')"));
  assert.ok(authSource.includes("Pemulihan cloud gagal pada tahap "));
  assert.ok(authSource.includes("hydrationStage + ' [' + code + ']"));
});

test('four requested dashboard cards start collapsed and action buttons do not toggle them', () => {
  for (const key of ['health', 'bills', 'wallets', 'recent-transactions']) {
    assert.ok(html.includes('data-dashboard-body="' + key + '"'));
    assert.ok(html.includes('data-dashboard-collapse="' + key + '"'), key + ' has a collapse trigger');
    assert.ok(html.includes('data-dashboard-body="' + key + '" aria-hidden="true" inert'));
  }
  assert.equal((html.match(/data-dashboard-collapse-card=/g) || []).length, 4);
  assert.ok(html.includes("event.preventDefault();\n          event.stopPropagation();"));
  assert.ok(html.includes("event.stopPropagation();\n          const target = button.getAttribute('data-dashboard-nav')"));
  assert.ok(html.includes('.yufa-dashboard-collapse-panel.is-collapsed {\n      grid-template-rows: 0fr;'));
});

test('bottom tab navigation soft-refreshes and resets document plus nested app scrollers', () => {
  assert.ok(html.includes('function scrollAllAppContainersToTop()'));
  assert.ok(html.includes('window.scrollTo({ top: 0, left: 0, behavior: \'smooth\' })'));
  assert.ok(html.includes('document.documentElement.scrollTop = 0'));
  assert.ok(html.includes('document.body.scrollTop = 0'));
  assert.ok(html.includes("appRoot.querySelectorAll('*').forEach"));
  assert.ok(html.includes('Re-rendering the active destination is a soft refresh'));
  assert.ok(html.includes('renderStage8Page(target, getState());\n        scrollAllAppContainersToTop();'));
  assert.ok(html.includes("updateState({ ui: { activePage: target } }, { reason: 'navigation' });\n      scrollAllAppContainersToTop();"));
});


test('four requested dashboard cards start collapsed and action buttons do not toggle them', () => {
  for (const key of ['health', 'bills', 'wallets', 'recent-transactions']) {
    assert.match(html, new RegExp('data-dashboard-body="' + key + '"[^>]*is-collapsed|class="[^"]*is-collapsed[^"]*" data-dashboard-body="' + key + '"'));
    assert.ok(html.includes('data-dashboard-collapse="' + key + '"'), key + ' has a collapse trigger');
  }
  assert.equal((html.match(/data-dashboard-collapse-card=/g) || []).length, 4);
  assert.match(html, /button.addEventListener('click', (event) => {s*event.preventDefault();s*event.stopPropagation();/);
  assert.match(html, /button.addEventListener('click', (event) => {s*event.stopPropagation();s*const target = button.getAttribute('data-dashboard-nav')/);
  assert.match(html, /.yufa-dashboard-collapse-panel.is-collapseds*{s*grid-template-rows:s*0fr;/);
});

test('bottom tab navigation soft-refreshes and resets document plus nested app scrollers', () => {
  assert.match(html, /function scrollAllAppContainersToTop()/);
  assert.match(html, /window.scrollTo({ top: 0, left: 0, behavior: 'smooth' })/);
  assert.match(html, /document.documentElement.scrollTop = 0/);
  assert.match(html, /document.body.scrollTop = 0/);
  assert.match(html, /element.scrollHeight > element.clientHeight + 1/);
  assert.match(html, /Re-rendering the active destination is a soft refresh/);
  assert.match(html, /renderStage8Page(target, getState());s*scrollAllAppContainersToTop()/);
});

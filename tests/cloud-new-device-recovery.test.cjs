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
  assert.ok(html.includes('function normalizeCloudStateForLocal(state)'));
  assert.ok(html.includes('candidate.meta.schemaVersion = CURRENT_SCHEMA_VERSION'));
  assert.ok(html.includes('return normalizeState(candidate)'));
  assert.ok(html.includes('normalizeSyncDocument: normalizeCloudDocumentForSync'));
  assert.ok(html.includes('normalizedCloudState = normalizeCloudStateForLocal(document.state)'));
  assert.ok(authSource.includes('syncFingerprint(a, normalizer) === syncFingerprint(b, normalizer)'));
  assert.ok(authSource.includes('delete state.settings.notificationsEnabled'));
  assert.ok(authSource.includes('delete state.settings.soundEnabled'));
  assert.ok(authSource.includes('delete state.settings.hapticEnabled'));
});

test('cloud row recovery completes restore and verification before enabling autosync', () => {
  const fetch = authSource.indexOf("hydrationStage = 'cloud-fetch'");
  const guard = authSource.indexOf('if (!isPristineLocalDocument(localBaseline))', fetch);
  const restore = authSource.indexOf("reason: 'cloud-pristine-device-hydration'");
  const verify = authSource.indexOf("hydrationStage = 'cloud-verification'");
  const enable = authSource.indexOf('await enableAutoSync(session, { requireExistingCloud: true, baseDocument: remoteBaseline.document });', verify);
  assert.ok(fetch >= 0 && guard > fetch && restore > guard && verify > restore && enable > verify,
    'cloud fetch, pristine-device guard, safe restore and payload verification must precede automatic cloud writes');
  assert.match(authSource, /CLOUD_BASELINE_DISAPPEARED/);
  assert.match(authSource, /CLOUD_BASELINE_MISSING_LOCAL_DATA/);
  assert.ok(authSource.includes('if (!isPristineLocalDocument(localBaseline))'));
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
  assert.ok(html.includes("window.scrollTo({ top: 0, left: 0, behavior: 'smooth' })"));
  assert.ok(html.includes('document.documentElement.scrollTop = 0'));
  assert.ok(html.includes('document.body.scrollTop = 0'));
  assert.ok(html.includes("appRoot.querySelectorAll('*').forEach"));
  assert.ok(html.includes('Re-rendering the active destination is a soft refresh'));
  assert.ok(html.includes('renderStage8Page(target, getState());\n        scrollAllAppContainersToTop();'));
  assert.ok(html.includes("updateState({ ui: { activePage: target } }, { reason: 'navigation' });\n      scrollAllAppContainersToTop();"));
});

test('a pristine login initializes an empty baseline only with verified database entitlement', () => {
  assert.doesNotMatch(authSource, /allowEmptyCloudBootstrap/,
    'the browser must not rely on a signup-only flag that is lost during email confirmation');
  const pristineGuard = authSource.indexOf('if (!isPristineLocalDocument(localBaseline))');
  const emptyTemplate = authSource.indexOf('const emptyDocument = options.getEmptyDocument()', pristineGuard);
  const activate = authSource.indexOf('await enableAutoSync(session)', emptyTemplate);
  assert.ok(pristineGuard >= 0 && emptyTemplate > pristineGuard && activate > emptyTemplate,
    'local finance data must be rejected before the empty template can be applied or written');
  assert.match(authSource, /CLOUD_BASELINE_MISSING_LOCAL_DATA/);
  const migration = fs.readFileSync(path.join(root, 'supabase/migrations/20261208010000_yufa_verified_signup_baseline_bootstrap.sql'), 'utf8');
  assert.match(migration, /after insert on auth\.users/i);
  assert.match(migration, /email_confirmed_at is not null/i);
  assert.match(migration, /private\.yufa_initial_baseline_authorized\(\)/i);
  assert.match(migration, /INITIAL_BASELINE_NOT_AUTHORIZED/);
  assert.match(migration, /INITIAL_BASELINE_MUST_BE_EMPTY/);
  assert.match(migration, /on conflict \(user_id\) do nothing/i);
});

test('cloud document normalization aligns legacy nested onboarding flag with authoritative document flag', () => {
  const start = html.indexOf('function normalizeCloudDocumentForSync(document)');
  const end = html.indexOf('function createYufaCloudSyncOptions()', start);
  assert.ok(start >= 0 && end > start, 'cloud document normalizer is present');
  const normalizer = html.slice(start, end);
  assert.match(normalizer, /const normalizedState = normalizeCloudStateForLocal\(document\.state\)/);
  assert.match(normalizer, /onboardingCompleted: document\.onboardingComplete/);
  assert.match(normalizer, /state: normalizedState/);
  assert.match(normalizer, /onboardingComplete: document\.onboardingComplete/);
});

test('a clean new-device session reads the complete cloud financial snapshot without writes', async () => {
  const session = { access_token: 'device-access', user: { id: 'account-cloud-owner' } };
  const snapshot = {
    state: {
      meta: { schemaVersion: 4, appVersion: '1.4.21' },
      profile: { name: 'Cloud Owner', monthlyIncome: 12500000 },
      wallets: [{ id: 'cash', balance: 2500000 }, { id: 'gold-wallet', type: 'investment', balance: 8750000 }],
      transactions: [{ id: 'tx-cloud-1', amount: 350000, type: 'expense' }],
      investments: [{ id: 'gold-lot-1', metal: 'gold', grams: 2.5, purchasePrice: 1400000 }],
      budgets: [{ id: 'budget-1', limit: 1000000 }],
      bills: [{ id: 'bill-1', amount: 250000 }],
      dreams: [{ id: 'dream-1', target: 5000000 }],
      debts: [{ id: 'debt-1', amount: 400000 }],
      agenda: [{ id: 'agenda-1', title: 'Cloud agenda' }],
      ui: { onboardingCompleted: false }
    },
    reports: [{ id: 'report-cloud-1' }],
    onboarding_complete: true,
    revision: 42,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-12-06T00:00:00.000Z'
  };
  let reads = 0;
  let writes = 0;
  const cloud = adapter.create({
    auth: { getSession: async () => ({ data: { session }, error: null }) },
    from: (table) => {
      assert.equal(table, adapter.TABLE);
      return {
        select: (columns) => {
          assert.ok(columns.includes('state'));
          return {
            maybeSingle: async () => {
              reads += 1;
              return { data: snapshot, error: null };
            }
          };
        }
      };
    },
    rpc: async () => { writes += 1; return { data: null, error: null }; }
  });
  const result = await cloud.fetchMyData(session);
  assert.equal(result.exists, true);
  assert.deepEqual(result.document.state, snapshot.state);
  assert.deepEqual(result.document.reports, snapshot.reports);
  assert.equal(result.document.onboardingComplete, true);
  assert.equal(result.document.revision, 42);
  assert.equal(reads, 1);
  assert.equal(writes, 0, 'new-device hydration must be read-only before verification');
});

test('a missing cloud row is reported as absent and never seeded by the read path', async () => {
  const session = { access_token: 'device-access', user: { id: 'account-cloud-owner' } };
  let writes = 0;
  const cloud = adapter.create({
    auth: { getSession: async () => ({ data: { session }, error: null }) },
    from: () => ({ select: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
    rpc: async () => { writes += 1; return { data: null, error: null }; }
  });
  const result = await cloud.fetchMyData(session);
  assert.deepEqual(result, { exists: false, document: null });
  assert.equal(writes, 0, 'a read miss must never initialize or overwrite cloud data');
});

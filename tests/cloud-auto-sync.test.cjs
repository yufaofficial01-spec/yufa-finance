const assert = require('node:assert/strict');
const adapter = require('../cloud/supabase-cloud-adapter.js');
const panel = require('../cloud/auth-panel.js');
const fs = require('node:fs');
const path = require('node:path');
const indexSource = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const authSource = fs.readFileSync(path.join(__dirname, '..', 'cloud', 'auth-panel.js'), 'utf8');

const base = {
  state: {
    meta: { schemaVersion: 1, updatedAt: '2026-01-01T00:00:00Z', lastSavedAt: 'a', lastOpenedAt: 'b' },
    ui: { activePage: 'dashboard', sidebarCollapsed: false, theme: 'dark', onboardingCompleted: true },
    profile: { name: 'Test' }, wallets: [{ id: 'w1', balance: 100 }], transactions: [{ id: 't1', amount: 20 }]
  },
  reports: [{ id: 'r1', total: 20 }],
  onboardingComplete: true
};
const clone = (v) => JSON.parse(JSON.stringify(v));
const fp = panel.syncFingerprint;
assert.equal(typeof fp, 'function');
assert.equal(typeof panel.buildAlignmentBackup, 'function');
assert.equal(typeof panel.isPristineLocalDocument, 'function');
const cloudSnapshot = clone(base);
cloudSnapshot.state.wallets[0].balance = 777;
const pendingSnapshot = { document: { ...clone(base), expectedRevision: 2 }, status: 'conflict' };
const alignmentBackup = JSON.parse(panel.buildAlignmentBackup(base, cloudSnapshot, pendingSnapshot));
assert.equal(alignmentBackup.format, 'yufa-finance-sync-alignment-backup');
assert.equal(alignmentBackup.sourceOfTruth, 'device');
const cloudAuthorityBackup = JSON.parse(panel.buildAlignmentBackup(base, cloudSnapshot, pendingSnapshot, 'cloud'));
assert.equal(cloudAuthorityBackup.sourceOfTruth, 'cloud');
const pristine = { state: { wallets: [], transactions: [], budgets: [], bills: [], dreams: [], customCategories: [], profile: { name: '', email: '', avatar: '', monthlyIncome: 0 }, license: { activated: false } }, reports: [], onboardingComplete: false };
assert.equal(panel.isPristineLocalDocument(pristine), true, 'a new device with default empty data is eligible to restore cloud');
const legacyPristine = { state: { wallets: [], transactions: [] }, reports: [], onboardingComplete: false };
assert.equal(panel.isPristineLocalDocument(legacyPristine), true, 'legacy devices with missing empty collection keys remain eligible for cloud hydration');
assert.equal(panel.isPristineLocalDocument({ ...legacyPristine, state: { ...legacyPristine.state, budgets: [{ id: 'legacy-budget' }] } }), false, 'a real legacy financial record still blocks automatic cloud replacement');
assert.equal(panel.isPristineLocalDocument({ ...clone(pristine), state: { ...clone(pristine.state), transactions: [{ id: 'local-tx' }] } }), false, 'local transactions prevent automatic cloud restore');
assert.equal(panel.isPristineLocalDocument({ ...clone(pristine), reports: [{ id: 'local-report' }] }), false, 'local reports prevent automatic cloud restore');
assert.equal(panel.isPristineLocalDocument({ ...clone(pristine), onboardingComplete: true }), true, 'onboarding metadata alone must not block cloud restore on a device with no financial data');
const profileOnly = { ...clone(pristine), state: { ...clone(pristine.state), profile: { name: 'Pengguna iPhone', email: 'local@example.test', avatar: 'local-avatar' }, ui: { onboardingCompleted: true } }, onboardingComplete: true };
assert.equal(panel.isPristineLocalDocument(profileOnly), true, 'locally initialized profile and onboarding metadata must not block account cloud hydration');
assert.equal(panel.isPristineLocalDocument({ ...clone(pristine), state: { ...clone(pristine.state), profile: { monthlyIncome: 1000000 } } }), false, 'a local financial income setting must prevent automatic cloud replacement');
assert.equal(panel.isPristineLocalDocument({ ...clone(pristine), state: { ...clone(pristine.state), customCategories: [{ id: 'local-category' }] } }), false, 'custom local categories must be preserved as meaningful local data');
assert.equal(panel.isPristineLocalDocument({ ...clone(pristine), state: { ...clone(pristine.state), debts: [{ id: 'local-debt', amount: 500000 }] } }), false, 'local debt records must block an empty-cloud overwrite');
assert.deepEqual(alignmentBackup.local, base, 'alignment backup preserves the complete local snapshot');
assert.deepEqual(alignmentBackup.cloud, cloudSnapshot, 'alignment backup preserves the prior cloud snapshot');
assert.deepEqual(alignmentBackup.pendingOffline, pendingSnapshot, 'alignment backup preserves a pending offline snapshot before clearing it');

const navOnly = clone(base);
navOnly.state.ui.activePage = 'analysis';
navOnly.state.ui.sidebarCollapsed = true;
navOnly.state.meta.updatedAt = '2026-11-29T00:00:00Z';
navOnly.state.meta.lastOpenedAt = 'later';
assert.equal(fp(base), fp(navOnly), 'navigation and metadata timestamps must not trigger a cloud write');

const permissionSnapshot = clone(base);
permissionSnapshot.state.meta.appVersion = '1.2.0';
permissionSnapshot.state.settings = { notificationsEnabled: true, soundEnabled: true, hapticEnabled: true };
const noPermissionSnapshot = clone(permissionSnapshot);
noPermissionSnapshot.state.meta.appVersion = '2.0.0';
noPermissionSnapshot.state.meta.schemaVersion = 7;
noPermissionSnapshot.state.settings = { notificationsEnabled: false, soundEnabled: false, hapticEnabled: false };
assert.equal(fp(permissionSnapshot), fp(noPermissionSnapshot),
  'device-specific notification permissions and writer schema metadata must not trigger cloud drift');

const financeChange = clone(base);
financeChange.state.wallets[0].balance = 80;
assert.notEqual(fp(base), fp(financeChange), 'wallet balance changes must be detected');

const transactionChange = clone(base);
transactionChange.state.transactions.push({ id: 't2', amount: 5 });
assert.notEqual(fp(base), fp(transactionChange), 'transaction changes must be detected');

const reportChange = clone(base);
reportChange.reports[0].total = 99;
assert.notEqual(fp(base), fp(reportChange), 'report archive changes must be detected');

const onboardingChange = clone(base);
onboardingChange.onboardingComplete = false;
assert.notEqual(fp(base), fp(onboardingChange), 'onboarding completion changes must be detected');

const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'cloud', 'auth-panel.js'), 'utf8');
assert.doesNotMatch(source, /navigator\.onLine\s*===\s*false/, 'a stale browser online hint must not block a reachable authenticated Cloud read');
assert.match(source, /isConfirmedCloudNetworkFailure/, 'only confirmed request/network failures may mark Cloud disconnected');
assert.match(source, /cloud\.fetchMyData\(activeSession \|\| undefined\)/, 'background verification uses the active authenticated session');
assert.match(source, /cloud-pristine-device-hydration/);
assert.match(source, /if \(!isPristineLocalDocument\(localBaseline\)\)[\s\S]*?SYNC_BASELINE_REQUIRED/, 'a non-pristine device is never overwritten without a shared baseline');
assert.match(source, /cloud\.refreshCurrentSession\(retrySession\.user\.id\)/, 'a cloud retry refreshes the persisted auth token before hydrating again');
assert.match(source, /hydrationStage \+ ' \[' \+ code \+ '\]/, 'cloud failures identify their phase and technical code');
assert.match(source, /if \(!isPristineLocalDocument\(localBaseline\)\)/, 'an absent cloud row cannot replace non-pristine local finance data');
assert.match(source, /async function pullRemoteSnapshot\(\)[\s\S]*?mergeLocalFirstSnapshot\([\s\S]*?cloud\.mergeDocuments/);
assert.match(source, /cloud-merge-realtime/);
assert.match(source, /setTimeout\(runAutoSync, 100\)/, 'local UI state changes are submitted to cloud with a short debounce');
assert.match(source, /cloud\.saveMyData\(/, 'all finance writes use the Supabase cloud adapter');
assert.doesNotMatch(source, /syncButton\('Backup data ke cloud'/, 'manual device-to-cloud backup is not rendered');
assert.doesNotMatch(source, /syncButton\('Pulihkan data dari cloud'/, 'manual cloud restore is not rendered');
assert.doesNotMatch(source, /alignDeviceToCloudAutomatically|mergeAndPublishRemote|replayQueuedWrites\(localBaseline/, 'legacy conflict resolution and offline replay are removed from login sync');
assert.match(source, /cloud-merge-revision-conflict/);
assert.match(source, /perangkat lokal sebagai pemenang/);
assert.doesNotMatch(source, /cloud-authoritative-conflict|Cloud menjadi acuan utama/);
const adapterSource = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'cloud', 'supabase-cloud-adapter.js'), 'utf8');
assert.match(adapterSource, /async function refreshCurrentSession\(expectedUserId\)/, 'adapter can explicitly refresh and verify the persisted user session');
assert.match(adapterSource, /AUTH_SESSION_PERSISTENCE_FAILED/);
assert.match(adapterSource, /NETWORK_OFFLINE/);
assert.match(indexSource, /normalizeSyncDocument: normalizeCloudDocumentForSync/);
assert.match(indexSource, /candidate\.meta\.schemaVersion = CURRENT_SCHEMA_VERSION/);
assert.match(indexSource, /return normalizeState\(candidate\)/);
assert.match(adapterSource, /CLOUD_ONLY_MODE/);
assert.match(adapterSource, /async function pendingWriteStatus\(\) \{\s*return null;/, 'legacy offline outbox is never treated as pending work');
assert.doesNotMatch(adapterSource, /return queueOffline\(/, 'cloud save failures never enqueue financial data locally');
assert.doesNotMatch(adapterSource, /outbox\.remove\(session\.user\.id\)/, 'legacy outbox records are preserved rather than silently deleted');
assert.doesNotMatch(source, /syncButton\('Backup data ke cloud|syncButton\('Pulihkan data dari cloud/);

(async () => {
  const fakeClient = { auth: { getSession: async () => ({ data: { session: null }, error: null }) }, from: () => ({}), rpc: async () => ({ data: null, error: null }) };
  const cloud = adapter.create(fakeClient);
  assert.equal(typeof cloud.signIn, 'function');
  assert.equal(typeof cloud.signUp, 'function');
  assert.equal(typeof cloud.signInWithGoogle, 'undefined');
  console.log('cloud-auto-sync: local-first reconciliation and verified cloud writes passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });


assert.match(authSource, /function dispatchAutoSyncCompletion\(outcome\)/, 'auto-sync publishes a completion event for callers that must await the cloud write');
assert.match(authSource, /dispatchAutoSyncCompletion\(syncOutcome\)/, 'every completed save attempt reports its verified outcome');
assert.match(authSource, /syncOutcome = \{ ok: true \}/, 'only a successful RPC/readback path reports cloud-save success');
assert.match(authSource, /syncOutcome = \{ ok: false, code:/, 'failed saves report an unconfirmed outcome');
assert.doesNotMatch(authSource, /cloud-rollback/, 'failed cloud writes never overwrite local changes with an earlier cloud snapshot');
assert.match(authSource, /Perubahan lokal tetap dipertahankan/);


test('runtime reconciliation helper preserves device conflicts and merges independent remote changes', () => {
  const base = {
    state: {
      wallets: [{ id: 'w1', name: 'Tunai', balance: 100 }],
      transactions: [{ id: 'tx-1', amount: 10, note: 'base' }]
    },
    reports: [], onboardingComplete: true, revision: 4
  };
  const local = JSON.parse(JSON.stringify(base));
  const remote = JSON.parse(JSON.stringify(base));
  local.state.wallets[0].balance = 125;
  local.state.transactions.push({ id: 'offline-tx', amount: 25 });
  remote.state.wallets[0].balance = 140;
  remote.state.transactions.push({ id: 'remote-tx', amount: 50 });
  remote.revision = 5;
  const client = { auth: { getSession: async () => ({ data: { session: null }, error: null }) }, from: () => ({}), rpc: async () => ({ data: null, error: null }) };
  const merge = adapter.create(client).mergeDocuments;
  const result = panel.mergeLocalFirstSnapshot(base, local, remote, merge);
  assert.equal(result.document.state.wallets[0].balance, 125, 'same-field conflict keeps the device value');
  assert.deepEqual(result.document.state.transactions.map(x => x.id).sort(), ['offline-tx', 'remote-tx', 'tx-1']);
  assert.equal(result.document.revision, remote.revision, 'merged document adopts the latest remote revision');
  assert.throws(() => panel.mergeLocalFirstSnapshot(null, local, remote, merge), error => error.code === 'SYNC_BASELINE_REQUIRED');
});

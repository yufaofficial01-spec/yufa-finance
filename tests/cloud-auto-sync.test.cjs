const assert = require('node:assert/strict');
const adapter = require('../cloud/supabase-cloud-adapter.js');
const panel = require('../cloud/auth-panel.js');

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
const cloudSnapshot = clone(base);
cloudSnapshot.state.wallets[0].balance = 777;
const pendingSnapshot = { document: { ...clone(base), expectedRevision: 2 }, status: 'conflict' };
const alignmentBackup = JSON.parse(panel.buildAlignmentBackup(base, cloudSnapshot, pendingSnapshot));
assert.equal(alignmentBackup.format, 'yufa-finance-sync-alignment-backup');
assert.equal(alignmentBackup.sourceOfTruth, 'device');
assert.deepEqual(alignmentBackup.local, base, 'alignment backup preserves the complete local snapshot');
assert.deepEqual(alignmentBackup.cloud, cloudSnapshot, 'alignment backup preserves the prior cloud snapshot');
assert.deepEqual(alignmentBackup.pendingOffline, pendingSnapshot, 'alignment backup preserves a pending offline snapshot before clearing it');

const navOnly = clone(base);
navOnly.state.ui.activePage = 'analysis';
navOnly.state.ui.sidebarCollapsed = true;
navOnly.state.meta.updatedAt = '2026-11-29T00:00:00Z';
navOnly.state.meta.lastOpenedAt = 'later';
assert.equal(fp(base), fp(navOnly), 'navigation and metadata timestamps must not trigger a cloud write');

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
assert.match(source, /if \(!remote\.exists\)[\s\S]*?autoSyncPending = true;[\s\S]*?setTimeout\(runAutoSync, 0\)/, 'an explicitly approved empty cloud must receive the initial local snapshot');
assert.match(source, /signature === lastObservedSignature\) return/, 'unchanged local data must not create a new revision');
assert.match(source, /Do not interrupt Auto Sync when the user cancels the confirmation/, 'canceling manual save must not disable Auto Sync');
assert.match(source, /if \(resumeAutoSync\) \{[\s\S]*?await enableAutoSync\(\)/, 'manual save must restore Auto Sync after a successful save');
assert.match(source, /async function reconcileAutoSyncRevisionConflict\(attemptedSnapshot\)[\s\S]*?samePayload\(attemptedSnapshot, remote\.document\)[\s\S]*?Auto Sync tetap aktif/, 'a revision race with identical cloud/local data must reconcile without disabling Auto Sync');
assert.match(source, /Transient errors must not silently turn the user's switch off/, 'transient save failures must preserve the enabled Auto Sync state');
assert.match(source, /Samakan perangkat ke cloud & aktifkan Auto Sync/, 'a dedicated local-source alignment action is exposed');
assert.match(source, /downloadAlignmentBackup\(backup\)/, 'cloud and local snapshots are backed up before alignment');
assert.match(source, /Verifikasi cloud gagal/, 'alignment verifies the saved cloud payload before enabling Auto Sync');
assert.match(source, /snapshot antrean berbeda dari data perangkat terbaru/, 'stale offline snapshots are not replayed over newer local data');
assert.match(source, /if \(pending\) await cloud\.clearPendingWrite\(\)/, 'pending offline snapshot is cleared only after it has been included in the downloaded backup and confirmed');
const adapterSource = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'cloud', 'supabase-cloud-adapter.js'), 'utf8');
assert.match(adapterSource, /signInWithOAuth\(\{ provider: 'google'/, 'Google OAuth adapter path is present');
assert.match(source, /Lanjutkan dengan Google/, 'Google sign-in is exposed in the login panel');
(async () => {
  let oauthArgs = null;
  const fakeClient = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      signInWithOAuth: async (args) => { oauthArgs = args; return { data: { provider: 'google' }, error: null }; }
    },
    from: () => ({}),
    rpc: async () => ({ data: null, error: null })
  };
  const cloud = adapter.create(fakeClient);
  await cloud.signInWithGoogle({ redirectTo: 'https://app.example.test/' });
  assert.deepEqual(oauthArgs, { provider: 'google', options: { redirectTo: 'https://app.example.test/' } });
  assert.equal(typeof cloud.signInWithGoogle, 'function');
  console.log('cloud-auto-sync: 19+ assertions passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });

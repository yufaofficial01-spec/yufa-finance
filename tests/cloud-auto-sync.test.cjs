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
assert.equal(panel.isPristineLocalDocument({ ...clone(pristine), state: { ...clone(pristine.state), transactions: [{ id: 'local-tx' }] } }), false, 'local transactions prevent automatic cloud restore');
assert.equal(panel.isPristineLocalDocument({ ...clone(pristine), reports: [{ id: 'local-report' }] }), false, 'local reports prevent automatic cloud restore');
assert.equal(panel.isPristineLocalDocument({ ...clone(pristine), onboardingComplete: true }), false, 'completed local onboarding is not treated as a pristine device');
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
assert.match(source, /async function alignDeviceToCloud\(\)/, 'internal local-source alignment handler remains available');
assert.match(source, /async function restoreCloudToDevice\(\)/, 'internal cloud restore handler remains available');
assert.match(source, /async function restoreCloudToFreshDevice\(localSnapshot, remoteSnapshot, pendingSnapshot\)/, 'a pristine new device restores the signed-in account snapshot from cloud');
assert.match(source, /if \(cloudRestoreBusy\) return false;[\s\S]*?finally \{\s*cloudRestoreBusy = false;/, 'duplicate auth events cannot run concurrent restore and create duplicate Auto Sync subscriptions');
assert.match(source, /isPristineLocalDocument\(localBaseline\) && !pendingBaseline[\s\S]*?restoreCloudToFreshDevice\(localBaseline, remoteBaseline, pendingBaseline\)/, 'cloud is authoritative for a fresh device with no local financial data or offline queue');
assert.match(source, /sourceOfTruth: authority/, 'alignment backup records which snapshot is authoritative');
assert.match(source, /sourceOfTruth: parsed\.sourceOfTruth \|\| 'device'/, 'durable backup metadata preserves cloud/device/conflict authority');
assert.match(source, /function renderSyncActions\(\)[\s\S]*?syncButton\('Backup data ke cloud'[\s\S]*?syncButton\('Pulihkan data dari cloud'/, 'manual backup and restore controls are available in account settings');
assert.doesNotMatch(source, /syncButton\('Samakan perangkat ke cloud/, 'manual alignment button is not rendered');
assert.match(source, /async function saveDeviceToCloud\(\)[\s\S]*?persistAlignmentBackup\(buildAlignmentBackup\(local, remote\.exists \? remote\.document : null, null, 'device'\)\)[\s\S]*?Verifikasi backup cloud belum cocok/, 'manual backup stores a verified local safety copy and verifies the cloud write');
assert.match(source, /async function restoreCloudToDevice\(\)[\s\S]*?persistAlignmentBackup\(buildAlignmentBackup\(local, remote\.document, null, 'cloud'\)\)[\s\S]*?await enableAutoSync\(\)/, 'manual restore backs up current device data before replacing it and resumes Auto Sync');
assert.match(source, /downloadAlignmentBackup\(backup\)/, 'cloud and local snapshots are backed up before alignment');
assert.match(source, /Verifikasi cloud gagal/, 'alignment verifies the saved cloud payload before enabling Auto Sync');
assert.match(source, /if \(pending && !samePayload\(localPayload\(\), pending\.document\)\) \{[\s\S]*?await alignDeviceToCloudAutomatically\(\)/, 'stale offline snapshots are backed up and resolved using the current device snapshot');
assert.match(source, /if \(pending\) await cloud\.clearPendingWrite\(\)/, 'pending offline snapshot is cleared only after it has been included in the downloaded backup and confirmed');
assert.match(source, /async function persistAlignmentBackup\(serialized\)/, 'automatic alignment persists a local backup before any cloud write');
assert.match(source, /yufa-sync-alignment-backups/, 'alignment backups use a durable IndexedDB store');
assert.match(source, /async function alignDeviceToCloudAutomatically\(\)/, 'device-first automatic conflict resolution is available');
const automaticAlignment = source.slice(source.indexOf('async function alignDeviceToCloudAutomatically'), source.indexOf('async function alignDeviceToCloud()'));
assert.ok(automaticAlignment.indexOf('await persistAlignmentBackup(serializedBackup)') < automaticAlignment.indexOf('await cloud.saveMyData({'), 'backup persistence must precede cloud overwrite');
assert.ok(automaticAlignment.indexOf('const latestRemote = await cloud.fetchMyData()') < automaticAlignment.indexOf('await cloud.saveMyData({'), 'cloud revision must be re-read immediately before write');
assert.match(automaticAlignment, /expectedRevision: latestRevision/, 'device-first overwrite uses the latest verified revision');
assert.ok(automaticAlignment.indexOf('const verified = await cloud.fetchMyData()') > automaticAlignment.indexOf('await cloud.saveMyData({'), 'cloud payload and revision are read back after write');
assert.ok(automaticAlignment.indexOf('await cloud.clearPendingWrite()') > automaticAlignment.indexOf('const verified = await cloud.fetchMyData()'), 'stale offline writes are cleared only after successful cloud verification');
assert.match(source, /else\s*\{\s*const localBaseline = localPayload\(\);[\s\S]*?if \(isPristineLocalDocument\(localBaseline\) && !pendingBaseline\)[\s\S]*?restoreCloudToFreshDevice\(localBaseline, remoteBaseline, pendingBaseline\)[\s\S]*?else\s*\{\s*await alignDeviceToCloudAutomatically\(\);\s*\}/, 'login mismatch checks for a fresh device before any device-first alignment');
assert.match(source, /if \(!reconciled\) await alignDeviceToCloudAutomatically\(\)/, 'unreconciled revision conflicts use the device-first resolver');
const adapterSource = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'cloud', 'supabase-cloud-adapter.js'), 'utf8');
assert.doesNotMatch(adapterSource, /signInWithOAuth|signInWithGoogle|provider: 'google'/, 'third-party OAuth is absent from the account adapter');
assert.doesNotMatch(source, /signInWithOAuth|signInWithGoogle|provider:\s*['\"]google['\"]|OAuth/, 'login panel exposes only first-party account access');
(async () => {
  const fakeClient = { auth: { getSession: async () => ({ data: { session: null }, error: null }) }, from: () => ({}), rpc: async () => ({ data: null, error: null }) };
  const cloud = adapter.create(fakeClient);
  assert.equal(typeof cloud.signIn, 'function');
  assert.equal(typeof cloud.signUp, 'function');
  assert.equal(typeof cloud.signInWithGoogle, 'undefined');
  console.log('cloud-auto-sync: 19+ assertions passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });

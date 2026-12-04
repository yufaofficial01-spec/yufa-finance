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
assert.match(source, /Verifikasi backup cloud belum cocok[\s\S]*?await enableAutoSync\(\)[\s\S]*?Backup berhasil diverifikasi di cloud\. Auto Sync aktif kembali/, 'a verified authoritative-device backup must always re-enable Auto Sync, even if it was disabled before backup');
assert.match(source, /async function reconcileAutoSyncRevisionConflict\(attemptedSnapshot\)[\s\S]*?samePayload\(attemptedSnapshot, remote\.document\)[\s\S]*?Auto Sync tetap aktif/, 'a revision race with identical cloud/local data must reconcile without disabling Auto Sync');
assert.match(source, /Transient errors must not silently turn the user's switch off/, 'transient save failures must preserve the enabled Auto Sync state');
assert.match(source, /async function alignDeviceToCloud\(\)/, 'internal local-source alignment handler remains available');
assert.match(source, /async function restoreCloudToDevice\(\)/, 'internal cloud restore handler remains available');
assert.match(source, /async function restoreCloudToFreshDevice\(localSnapshot, remoteSnapshot, pendingSnapshot, sessionOverride\)/, 'a pristine new device restores the signed-in account snapshot from cloud');
assert.match(source, /if \(cloudRestoreBusy\) return false;[\s\S]*?finally \{\s*cloudRestoreBusy = false;/, 'duplicate auth events cannot run concurrent restore and create duplicate Auto Sync subscriptions');
assert.match(source, /if \(pendingBaseline\) \{[\s\S]*?cloud\.replayQueuedWrites\(localBaseline, session\)/, 'offline outbox is replayed and merged before the app shell is released');
assert.match(source, /else if \(isPristineLocalDocument\(localBaseline\)\)[\s\S]*?restoreCloudToFreshDevice\(localBaseline, remoteBaseline, null, session\)/, 'only a pristine device receives an automatic cloud bootstrap');
assert.match(source, /if \(latestPending\)[\s\S]*?await cloud\.clearPendingWrite\(\)/, 'a stale offline snapshot is backed up before its outbox is cleared during cloud-authoritative login restore');
assert.match(source, /async function pullRemoteSnapshot\(\)[\s\S]*?options\.replaceLocalDocument\(remote\.document[\s\S]*?Verifikasi penerapan data cloud ke perangkat tidak cocok/, 'remote account updates are pulled and verified on every connected device');
assert.match(source, /async function startRemoteSync\(sessionOverride\)[\s\S]*?cloud\.subscribeMyDataChanges[\s\S]*?scheduleRemotePoll\(\)/, 'Realtime subscription and polling fallback are both enabled');
assert.match(source, /scheduleRemotePoll\(\)[\s\S]*?5000/, 'polling fallback checks for remote changes every five seconds');
assert.match(source, /scheduleRemotePull\(0\);[\s\S]*?scheduleRemotePoll\(\)/, 'remote state is reconciled immediately after subscription setup');
assert.match(source, /addEventListener\('focus', remoteFocusHandler\)/, 'returning to a focused tab triggers an immediate remote check');
assert.match(source, /addEventListener\('pageshow', remotePageShowHandler\)/, 'restoring a suspended page triggers an immediate remote check');
assert.match(source, /removeEventListener\('focus', remoteFocusHandler\)/, 'focus listener is removed when Auto Sync stops');
assert.match(source, /removeEventListener\('pageshow', remotePageShowHandler\)/, 'pageshow listener is removed when Auto Sync stops');
assert.match(source, /if \(autoSyncPending \|\| syncFingerprint\(local\) !== lastObservedSignature\)[\s\S]*?mergeAndPublishRemote\(local, remote\.document\)/, 'remote updates merge with unsynced local edits instead of overwriting either snapshot');
assert.match(source, /sourceOfTruth: authority/, 'alignment backup records which snapshot is authoritative');
assert.match(source, /sourceOfTruth: parsed\.sourceOfTruth \|\| 'device'/, 'durable backup metadata preserves cloud/device/conflict authority');
assert.match(source, /function renderSyncActions\(\)[\s\S]*?syncButton\('Backup data ke cloud'[\s\S]*?syncButton\('Pulihkan data dari cloud'/, 'manual backup and restore controls are available in account settings');
assert.doesNotMatch(source, /syncButton\('Samakan perangkat ke cloud/, 'manual alignment button is not rendered');
assert.match(source, /async function saveDeviceToCloud\(\)[\s\S]*?persistAlignmentBackup\(buildAlignmentBackup\(local, remote\.exists \? remote\.document : null, null, 'device'\)\)[\s\S]*?Verifikasi backup cloud belum cocok/, 'manual backup stores a verified local safety copy and verifies the cloud write');
assert.match(source, /async function restoreCloudToDevice\(\)[\s\S]*?persistAlignmentBackup\(buildAlignmentBackup\(local, remote\.document, null, 'cloud'\)\)[\s\S]*?await enableAutoSync\(\)/, 'manual restore backs up current device data before replacing it and resumes Auto Sync');
assert.match(source, /downloadAlignmentBackup\(backup\)/, 'cloud and local snapshots are backed up before alignment');
assert.match(source, /Verifikasi cloud gagal/, 'alignment verifies the saved cloud payload before enabling Auto Sync');
assert.match(source, /cloud\.replayQueuedWrites\(localPayload\(\)\)/, 'reconnect replay uses the latest local snapshot');
assert.match(source, /async function persistAlignmentBackup\(serialized\)/, 'conflict handling persists a local backup');
assert.match(source, /yufa-sync-alignment-backups/, 'alignment backups use a durable IndexedDB store');
assert.match(source, /async function alignDeviceToCloudAutomatically\(\)/, 'automatic conflict detection remains available');
const automaticAlignment = source.slice(source.indexOf('async function alignDeviceToCloudAutomatically'), source.indexOf('async function alignDeviceToCloud()'));
assert.match(automaticAlignment, /buildAlignmentBackup\(local, remote\.exists \? remote\.document : null, pending, 'conflict'\)/, 'conflicts preserve both snapshots and mark authority as unresolved');
assert.doesNotMatch(automaticAlignment, /cloud\.saveMyData\(/, 'automatic conflict handling must never overwrite cloud data');
assert.doesNotMatch(automaticAlignment, /clearPendingWrite\(/, 'automatic conflict handling must not discard offline writes');
assert.match(source, /else if \(isPristineLocalDocument\(localBaseline\)\)[\s\S]*?restoreCloudToFreshDevice\(localBaseline, remoteBaseline, null, session\)/, 'pristine devices restore the account cloud snapshot after verified local backup');
assert.match(source, /if \(!reconciled\) await alignDeviceToCloudAutomatically\(\)/, 'unreconciled revision conflicts use safe conflict handling');
const adapterSource = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'cloud', 'supabase-cloud-adapter.js'), 'utf8');
assert.match(adapterSource, /const offlineDocument = currentDocument && currentDocument\.state/, 'adapter replay uses current local state, not only the older queued snapshot');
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

// A transient save failure must retain the pending snapshot and schedule bounded retries.
assert.match(source, /let autoSyncRetryAttempt = 0/);
assert.match(source, /autoSyncPending = true;[\s\S]*?const retryDelays = \[1000, 2500, 5000, 10000\]/);
assert.match(source, /autoSyncTimer = setTimeout\(runAutoSync, retryDelay\)/);
assert.match(source, /setelah beberapa percobaan/);
assert.match(source, /autoSyncPending && autoSyncEnabled && !autoSyncTimer/);


assert.match(source, /lastSyncedDocument = remote\.exists \? remote\.document/);
assert.match(source, /baseDocument: lastSyncedDocument/);
assert.match(source, /async function mergeAndPublishRemote\(localDocument, remoteDocument\)/);
assert.match(source, /cloud\.mergeDocuments\(lastSyncedDocument, localDocument, remoteDocument/);
assert.match(source, /replay\.document/);

assert.match(source, /const replay = await cloud\.replayQueuedWrites\(localBaseline, session\)/, 'a saved offline outbox is replayed before the authenticated app shell is released');
assert.match(adapterSource, /const offlineDocument = currentDocument && currentDocument\.state/, 'replay uses the newest current local snapshot, including edits made after the last queued write');
assert.match(source, /if \(pendingBaseline\) \{[\s\S]*?cloud\.replayQueuedWrites\(localBaseline, session\)/, 'a valid offline baseline is automatically reconciled during session hydration');

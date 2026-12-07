'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const AuthPanel = require('../cloud/auth-panel.js');
const source = fs.readFileSync(path.join(__dirname, '..', 'cloud', 'auth-panel.js'), 'utf8');

function pristineDocument(overrides = {}) {
  return {
    state: {
      wallets: [],
      transactions: [],
      budgets: [],
      bills: [],
      dreams: [],
      customCategories: [],
      profile: { name: '', email: '', avatar: '', monthlyIncome: 0 }
    },
    reports: [],
    onboardingComplete: false,
    ...overrides
  };
}

assert.equal(AuthPanel.isPristineLocalDocument(pristineDocument()), true);
assert.equal(AuthPanel.isPristineLocalDocument(pristineDocument({
  state: { ...pristineDocument().state, transactions: [{ id: 'offline-change' }] }
})), false);
assert.equal(AuthPanel.isPristineLocalDocument(pristineDocument({
  state: { ...pristineDocument().state, wallets: [{ id: 'wallet-1' }] }
})), false);
assert.equal(AuthPanel.isPristineLocalDocument(pristineDocument({ reports: [{ id: 'report-1' }] })), false);
assert.equal(AuthPanel.isPristineLocalDocument(pristineDocument({ onboardingComplete: true })), true, 'onboarding metadata alone must not block cloud hydration when there are no financial edits');
assert.equal(AuthPanel.isPristineLocalDocument(pristineDocument({
  state: { ...pristineDocument().state, profile: { name: 'Local profile', email: 'local@example.test', avatar: 'avatar', monthlyIncome: 0 } },
  onboardingComplete: true
})), true, 'profile-only local state must remain eligible for cloud hydration');

// Cloud-only login never exposes a local-data conflict choice or replays queued writes.
assert.match(source, /cloud\.fetchMyData\(session\)/);
assert.match(source, /options\.replaceLocalDocument\(remoteBaseline\.document/);
assert.match(source, /isConfirmedCloudNetworkFailure/);
assert.match(source, /cloud\.fetchMyData\(activeSession \|\| undefined\)/);
assert.doesNotMatch(source, /navigator\.onLine\s*===\s*false/);
assert.doesNotMatch(source, /replayQueuedWrites\(localBaseline/);
assert.doesNotMatch(source, /syncButton\('Backup data ke cloud|syncButton\('Pulihkan data dari cloud/);

const adapterSource = fs.readFileSync(path.join(__dirname, '..', 'cloud', 'supabase-cloud-adapter.js'), 'utf8');
assert.doesNotMatch(adapterSource, /navigator\.onLine\s*===\s*false/);
assert.doesNotMatch(adapterSource, /await waitForOnline\(/);

const appSource = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const saveStart = appSource.indexOf('function saveState(');
const saveEnd = appSource.indexOf('function setState(', saveStart);
assert.ok(saveStart >= 0 && saveEnd > saveStart);
assert.doesNotMatch(appSource.slice(saveStart, saveEnd), /localStorage|storage\.setItem/, 'financial state save is memory-only; cloud adapter persists it');
assert.match(appSource, /function _yufaCanMutateCloudState/);
assert.match(appSource, /window\.YUFA_CLOUD_CONNECTED !== true/);
assert.match(appSource, /yufa:cloud-connection-state/);
assert.doesNotMatch(appSource.slice(appSource.indexOf('function _yufaCanMutateCloudState'), appSource.indexOf('function setState')), /navigator\.onLine/);
assert.match(appSource, /Koneksi cloud belum terverifikasi\. Laporan belum dapat diperbarui/);
assert.doesNotMatch(appSource.slice(appSource.indexOf('function _stage13WriteReports'), appSource.indexOf('function _stage13DateOnly')), /navigator\.onLine/);
const reportsStart = appSource.indexOf('function _stage13ReadReports');
const reportsEnd = appSource.indexOf('function _stage13DateOnly', reportsStart);
assert.doesNotMatch(appSource.slice(reportsStart, reportsEnd), /localStorage/, 'report cache never reads or writes local storage');

console.log('offline-sync-safety: cloud-only hydration and offline mutation guard passed');

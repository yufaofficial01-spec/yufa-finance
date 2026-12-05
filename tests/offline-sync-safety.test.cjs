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
assert.match(source, /Koneksi internet diperlukan untuk memuat data akun dari cloud/);
assert.doesNotMatch(source, /replayQueuedWrites\(localBaseline/);
assert.doesNotMatch(source, /syncButton\('Backup data ke cloud|syncButton\('Pulihkan data dari cloud/);

const appSource = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const saveStart = appSource.indexOf('function saveState(');
const saveEnd = appSource.indexOf('function setState(', saveStart);
assert.ok(saveStart >= 0 && saveEnd > saveStart);
assert.doesNotMatch(appSource.slice(saveStart, saveEnd), /localStorage|storage\.setItem/, 'financial state save is memory-only; cloud adapter persists it');
assert.match(appSource, /function _yufaCanMutateCloudState/);
assert.match(appSource, /window\.YUFA_CLOUD_CONNECTED !== true/);
assert.match(appSource, /yufa:cloud-connection-state/);
assert.match(appSource, /Koneksi internet diperlukan\. Data keuangan hanya dapat dilihat saat offline/);
const reportsStart = appSource.indexOf('function _stage13WriteReports');
const reportsEnd = appSource.indexOf('function _stage13DateOnly', reportsStart);
assert.doesNotMatch(appSource.slice(reportsStart, reportsEnd), /localStorage\.setItem/, 'report cache is no longer written to local storage');

console.log('offline-sync-safety: cloud-only hydration and offline mutation guard passed');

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

// A failed first cloud read must arm a one-shot reconnect retry.
assert.match(source, /addEventListener\('online', onlineHandler, \{ once: true \}\)/);
// A non-pristine local snapshot or queued write must not be silently replaced
// by the remote snapshot during initial session hydration.
assert.match(source, /if \(pendingBaseline \|\| !isPristineLocalDocument\(localBaseline\)\)/);
assert.match(source, /cloudBaselineReady = await alignDeviceToCloudAutomatically\(\);\s*\}\s*else\s*\{\s*cloudBaselineReady = await restoreCloudToFreshDevice/);

console.log('offline-sync-safety: pristine bootstrap and offline conflict protection passed');

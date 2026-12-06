'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const indexSource = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const authSource = fs.readFileSync(path.join(root, 'cloud', 'auth-panel.js'), 'utf8');

test('cloud hydration uses the application in-memory state getter', () => {
  assert.match(indexSource, /let appState = createDefaultState\(\);\s*function getState\(\)\s*\{\s*return appState;\s*\}/,
    'the app state store and getter must exist in the same lexical scope as cloud sync callbacks');
  assert.match(indexSource, /getLocalDocument:\s*\(\)\s*=>\s*\(\{\s*state:\s*getState\(\)/,
    'cloud reads must use the central state getter');
  assert.match(indexSource, /replaceLocalDocument:\s*\(document\)\s*=>[\s\S]*?setState\(cloudState/,
    'validated cloud snapshots must be committed through the existing state manager');
});

test('failed cloud hydration offers a retry without releasing the app shell', () => {
  assert.match(authSource, /const retryCloudButton = el\('button',[\s\S]*?'Coba Lagi'/,
    'a dedicated retry control is created');
  assert.match(authSource, /retryCloudButton\.addEventListener\('click',[\s\S]*?cloud\.refreshCurrentSession\(retrySession\.user\.id\)[\s\S]*?refreshSession\(refreshedSession, true\)/,
    'retry refreshes and persists a new auth session before repeating serialized hydration');
  assert.match(authSource, /stopAutoSync\(''\)/,
    'retry clears partial sync state instead of reusing a stale ready flag');
  assert.match(authSource, /Pemulihan cloud gagal pada tahap [\s\S]*?hydrationStage \+ ' \[' \+ code \+ '\]/,
    'a failed retry exposes the exact hydration stage and technical code');
  assert.match(authSource, /Pemulihan gagal pada tahap [\s\S]*?retryCloudButton\.hidden = false/);
  assert.match(authSource, /Pemulihan cloud gagal pada tahap [\s\S]*?retryCloudButton\.hidden = false/,
    'retry is exposed with an explicit phase and code when the cloud baseline cannot be loaded');
  assert.match(authSource, /if \(signedIn && !recoveryActive && deviceSessionReady && cloudBaselineReady &&[\s\S]*?retryCloudButton\.hidden = true;\s*options\.onSessionChange\(true/,
    'the app shell is released only after successful cloud hydration');
  assert.match(authSource, /sessionActions\.appendChild\(retryCloudButton\);\s*sessionActions\.appendChild\(logout\)/,
    'retry is displayed beside the sign-out action');
});

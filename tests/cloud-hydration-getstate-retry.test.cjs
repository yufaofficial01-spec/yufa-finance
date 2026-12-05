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
  assert.match(authSource, /retryCloudButton\.addEventListener\('click',[\s\S]*?refreshSession\(retrySession, !!retrySession\)/,
    'retry reuses the authenticated session and repeats the serialized hydration flow');
  assert.match(authSource, /Status sesi belum dapat diperiksa\.[\s\S]*?retryCloudButton\.hidden = false/);\n  assert.match(authSource, /Data cloud belum berhasil dimuat\.[\s\S]*?retryCloudButton\.hidden = false/,
    'retry is exposed when the cloud baseline cannot be loaded');
  assert.match(authSource, /if \(signedIn && !recoveryActive && deviceSessionReady && cloudBaselineReady &&[\s\S]*?retryCloudButton\.hidden = true;\s*options\.onSessionChange\(true/,
    'the app shell is released only after successful cloud hydration');
  assert.match(authSource, /sessionActions\.appendChild\(retryCloudButton\);\s*sessionActions\.appendChild\(logout\)/,
    'retry is displayed beside the sign-out action');
});

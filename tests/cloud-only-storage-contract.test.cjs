'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const auth = fs.readFileSync(path.join(root, 'cloud', 'auth-panel.js'), 'utf8');
const adapter = fs.readFileSync(path.join(root, 'cloud', 'supabase-cloud-adapter.js'), 'utf8');
const integration = fs.readFileSync(path.join(root, 'cloud', 'cloud-auth-integration.js'), 'utf8');

test('production has one HTML entrypoint and cloud-only boot never hydrates from device finance storage', () => {
  assert.equal(fs.existsSync(path.join(root, 'YUFA_Finance.html')), false);
  const start = html.indexOf('function initializeYufaCoreSafely()');
  const end = html.indexOf('let _yufaCloudOnlyNetworkGuardStarted', start);
  assert.ok(start >= 0 && end > start);
  const boot = html.slice(start, end);
  assert.match(boot, /appState = createDefaultState\(\)/);
  assert.doesNotMatch(boot, /loadState\s*\(/);
  assert.doesNotMatch(boot, /localStorage|STORAGE_KEY/);
  assert.match(boot, /_stage13CloudReportsCache = \[\]/);
});

test('financial state and report cache are in-memory views, not persistent device stores', () => {
  assert.match(html, /function getState\(\)\s*\{\s*return appState;\s*\}/);
  const saveStart = html.indexOf('function saveState(');
  const saveEnd = html.indexOf('function _yufaCloudOnlyFingerprint', saveStart);
  const save = html.slice(saveStart, saveEnd);
  assert.doesNotMatch(save, /localStorage|\.setItem\s*\(|indexedDB/);
  const reportsStart = html.indexOf('function _stage13ReadReports()');
  const reportsEnd = html.indexOf('function _stage13DateOnly', reportsStart);
  const reports = html.slice(reportsStart, reportsEnd);
  assert.match(reports, /_stage13CloudReportsCache/);
  assert.doesNotMatch(reports, /localStorage|\.getItem\s*\(|\.setItem\s*\(|indexedDB/);
});

test('verified backup exports only a confirmed cloud snapshot, never local finance storage', () => {
  const start = html.indexOf("document.getElementById('stage13-export-verified')?.addEventListener('click',async()=>{");
  const end = html.indexOf("document.getElementById('stage13-export-csv')?.addEventListener('click'", start);
  assert.ok(start >= 0 && end > start);
  const handler = html.slice(start, end);
  assert.match(handler, /YUFA_CLOUD_CONNECTED/);
  assert.match(handler, /YUFA_CLOUD_SYNC_PENDING/);
  assert.match(handler, /YUFA_CLOUD_REVISION/);
  assert.match(handler, /_stage13ReadReports\(\)/);
  assert.doesNotMatch(handler, /_getStorageBackend|localStorage|backend\.getItem/);
});

test('sign-out clears the previous account snapshot from page memory', () => {
  const start = html.indexOf('function leaveYufaAppForLogin()');
  const end = html.indexOf('function initializeYufaCoreSafely()', start);
  assert.ok(start >= 0 && end > start);
  const leave = html.slice(start, end);
  assert.match(leave, /appState = createDefaultState\(\)/);
  assert.match(leave, /_stage13CloudReportsCache = \[\]/);
});

test('offline writes are rejected, not queued locally; cloud Realtime refresh is exposed', () => {
  assert.match(adapter, /async function queueOffline\(\)[\s\S]*?throw cloudError\('NETWORK_OFFLINE'/);
  assert.match(adapter, /async function replayQueuedWrites\(\)[\s\S]*?throw cloudError\('CLOUD_ONLY_MODE'/);
  assert.match(adapter, /async function subscribeMyDataChanges\(/);
  assert.match(auth, /async function pullRemoteSnapshot\(\)/);
  assert.match(auth, /cloud\.subscribeMyDataChanges/);
  assert.match(integration, /function refresh\(\)/);
  assert.match(integration, /refresh, syncNow, mountAccountTools/);
});

test('manual workbench reload uses the cloud session, never the legacy device loader', () => {
  const start = html.indexOf("bindClick('wb3-btn-reload'");
  const end = html.indexOf("bindClick('wb3-btn-reset'", start);
  assert.ok(start >= 0 && end > start);
  const handler = html.slice(start, end);
  assert.match(handler, /window\.YufaCloudAccount\.refresh\(\)/);
  assert.doesNotMatch(handler, /loadState\s*\(/);
});


test('state subscriber registry is initialized before subscribe and notifySubscribers are used', () => {
  const declaration = html.indexOf('const _stateSubscribers = new Set();');
  const subscribe = html.indexOf('function subscribe(listener');
  const notify = html.indexOf('function notifySubscribers(');
  assert.ok(declaration >= 0, 'state subscriber Set must be declared');
  assert.ok(subscribe > declaration, 'subscriber registry must exist before subscribe()');
  assert.ok(notify > declaration, 'subscriber registry must exist before notifySubscribers()');
  assert.equal((html.match(/const _stateSubscribers = new Set\(\);/g) || []).length, 1,
    'exactly one state subscriber registry must be declared');
});

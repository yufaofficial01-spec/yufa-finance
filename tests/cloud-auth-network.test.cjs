'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Adapter = require('../cloud/supabase-cloud-adapter.js');

test('initial auth hydration reuses the session delivered by Supabase auth events', async () => {
  let getSessionCalls = 0;
  const session = { user: { id: 'user-1', email: 'verified@example.test', email_confirmed_at: '2026-01-01T00:00:00Z' } };
  const client = {
    auth: { getSession: async () => { getSessionCalls++; return { data: { session }, error: null }; } },
    rpc: async () => ({ data: { ok: true }, error: null }),
    from: () => ({ select() { return this; }, maybeSingle: async () => ({ data: null, error: null }) })
  };
  const cloud = Adapter.create(client);
  assert.equal((await cloud.registerCurrentDevice(session)).ok, true);
  assert.deepEqual(await cloud.fetchMyData(session), { exists: false, document: null });
  assert.equal(await cloud.pendingWriteStatus(session), null);
  assert.equal(getSessionCalls, 0, 'startup must not re-enter Supabase getSession while processing the supplied auth session');
});

test('Supabase browser requests use a bounded abort timeout', async () => {
  let createOptions;
  let timerId = 0;
  const activeAdapter = {
    currentSession: async () => null,
    refreshCurrentSession: async () => null
  };
  const sandbox = {
    AbortController,
    Promise,
    Error,
    setTimeout(callback, ms) {
      assert.equal(ms, 10000, 'the cloud request timeout is fixed at ten seconds');
      const id = ++timerId;
      queueMicrotask(callback);
      return id;
    },
    clearTimeout() {},
    fetch(_input, init) {
      return new Promise((resolve, reject) => {
        if (init.signal.aborted) reject(init.signal.reason);
        else init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
      });
    },
    YUFA_SUPABASE_CONFIG: {
      url: 'https://example.supabase.co/supabase',
      publishableKey: 'sb_publishable_test_key_123456789012345'
    },
    supabase: {
      createClient(_url, _key, options) {
        createOptions = options;
        return { auth: {}, from() {}, rpc() {} };
      }
    },
    YufaSupabaseCloudAdapter: { create: () => activeAdapter },
    YufaAuthPanel: { mount: (_container, adapter) => { assert.equal(adapter, activeAdapter); return {}; } },
    YUFA_CLOUD_SYNC_OPTIONS: {}
  };
  sandbox.window = sandbox;
  vm.runInNewContext(fs.readFileSync(require.resolve('../cloud/cloud-auth-integration.js'), 'utf8'), sandbox);
  const result = sandbox.YufaCloudAccount.mount({ setAttribute() {} });
  assert.equal(result.ok, true);
  assert.equal(sandbox.YufaSupabaseCloudSessionAdapter, activeAdapter, 'the active instance must be exposed separately from the factory');
  assert.equal(typeof sandbox.YufaSupabaseCloudAdapter.create, 'function', 'the factory namespace must remain intact');
  assert.equal(typeof createOptions.global.fetch, 'function');
  await assert.rejects(
    createOptions.global.fetch('https://example.supabase.co/auth/v1/health'),
    error => error && error.name === 'TimeoutError'
  );
  sandbox.YufaCloudAccount.destroy();
  assert.equal(sandbox.YufaSupabaseCloudSessionAdapter, null, 'destroy must clear the exposed session adapter');
});

test('auth hydration passes the authoritative event session through all initial cloud reads', () => {
  const source = fs.readFileSync(require.resolve('../cloud/auth-panel.js'), 'utf8');
  assert.match(source, /registerCurrentDevice\(session\)/);
  assert.match(source, /fetchMyData\(session\)/);
  assert.match(source, /fetchMyData\(session\)/);
  assert.match(source, /options\.replaceLocalDocument\(remoteBaseline\.document/);
  assert.match(source, /enableAutoSync\(session\)/);
  assert.doesNotMatch(source, /replayQueuedWrites\(localBaseline, session\)/);
  assert.doesNotMatch(source, /restoreCloudToFreshDevice\(localBaseline, remoteBaseline, null, session\)/);
});

test('auth integration exposes the exact active adapter used by the account panel', () => {
  const source = fs.readFileSync(require.resolve('../cloud/cloud-auth-integration.js'), 'utf8');
  assert.match(source, /root\.YufaSupabaseCloudSessionAdapter = activeAdapter/);
  assert.match(source, /YufaAuthPanel\.mount\(container, activeAdapter/);
  assert.match(source, /root\.YufaSupabaseCloudSessionAdapter === activeAdapter/);
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Bridge = require('../storage/state-transition-bridge.js');
const MutationAPI = require('../storage/async-mutation-api.js');

function fixture(overrides = {}) {
  const state = { count: 0, profile: { name: 'YUFA' } };
  const reports = [{ id: 'r1', total: 10 }];
  const calls = [];
  const bridge = Bridge.create({
    readState: () => state,
    readReports: () => reports,
    validate: value => value && Number.isInteger(value.count) && value.profile && typeof value.profile.name === 'string',
    normalize: value => value,
    persist: async (snapshot, archive) => {
      calls.push({ type: 'persist', snapshot, archive });
      if (overrides.persist) return overrides.persist(snapshot, archive);
      return { revision: snapshot.revision };
    },
    publish: (next, previous, metadata) => {
      calls.push({ type: 'publish', next, previous, metadata });
      if (overrides.publish) return overrides.publish(next, previous, metadata);
      state.count = next.count;
      state.profile = next.profile;
    }
  });
  return { state, reports, calls, bridge };
}

test('required mutation persists state and reports before publishing', async () => {
  const f = fixture();
  const result = await f.bridge.commitRequired(s => ({ ...s, count: s.count + 1 }), { reason: 'test-required' });
  assert.equal(result.ok, true);
  assert.equal(result.durable, true);
  assert.equal(result.published, true);
  assert.deepEqual(f.calls.map(x => x.type), ['persist', 'publish']);
  assert.equal(f.calls[0].snapshot.payload.count, 1);
  assert.deepEqual(f.calls[0].archive, [{ id: 'r1', total: 10 }]);
  assert.equal(f.state.count, 1);
  assert.equal(f.bridge.status().dirty, false);
});

test('required persistence failure leaves published state unchanged', async () => {
  const f = fixture({ persist: async () => { throw Object.assign(new Error('quota'), { code: 'QUOTA_EXCEEDED' }); } });
  const result = await f.bridge.commitRequired(s => ({ ...s, count: 9 }));
  assert.equal(result.ok, false);
  assert.equal(result.code, 'QUOTA_EXCEEDED');
  assert.equal(result.durable, false);
  assert.equal(result.published, false);
  assert.equal(f.state.count, 0);
  assert.deepEqual(f.calls.map(x => x.type), ['persist']);
  assert.equal(f.bridge.status().pending, 0);
});

test('invalid candidate and invalid report archive are rejected before persistence', async () => {
  const f = fixture();
  const invalidCandidate = await f.bridge.commitRequired(() => ({ count: 'bad', profile: { name: 'x' } }));
  assert.equal(invalidCandidate.ok, false);
  assert.equal(invalidCandidate.code, 'VALIDATION_ERROR');
  assert.equal(f.calls.length, 0);

  const badReports = Bridge.create({
    readState: () => f.state, readReports: () => null, validate: () => true, normalize: x => x,
    persist: async () => { throw new Error('must not persist'); }, publish: () => {}
  });
  await assert.rejects(badReports.commitRequired(s => ({ ...s, count: 1 })), error => error.code === 'INVALID_REPORTS');
});

test('required mutations serialize and build each candidate from the preceding publication', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const f = fixture({ persist: async snapshot => {
    if (snapshot.revision === 1) await gate;
    return { revision: snapshot.revision };
  }});
  const first = f.bridge.commitRequired(s => ({ ...s, count: s.count + 1 }));
  const second = f.bridge.commitRequired(s => ({ ...s, count: s.count + 1 }));
  await Promise.resolve();
  assert.equal(f.state.count, 0);
  release();
  const [a, b] = await Promise.all([first, second]);
  assert.equal(a.ok, true);
  assert.equal(b.ok, true);
  assert.equal(f.state.count, 2);
  assert.deepEqual(f.calls.filter(x => x.type === 'persist').map(x => x.snapshot.revision), [1, 2]);
});

test('deferred mutation exposes durability separately and flush waits for persistence', async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const f = fixture({ persist: async snapshot => { await gate; return { revision: snapshot.revision }; } });
  const accepted = await f.bridge.commitDeferred(s => ({ ...s, count: 4 }), { reason: 'autosave-test' });
  assert.equal(accepted.ok, true);
  assert.equal(accepted.durable, false);
  assert.equal(f.state.count, 4);
  assert.equal(f.bridge.status().dirty, true);
  let flushed = false;
  const flushing = f.bridge.flush().then(status => { flushed = true; return status; });
  await Promise.resolve();
  assert.equal(flushed, false);
  release();
  const durability = await accepted.durability;
  const status = await flushing;
  assert.equal(durability.ok, true);
  assert.equal(status.dirty, false);
  assert.equal(status.pending, 0);
});

test('deferred persistence failure remains visible as dirty state', async () => {
  const f = fixture({ persist: async () => { throw Object.assign(new Error('offline'), { code: 'OFFLINE' }); } });
  const accepted = await f.bridge.commitDeferred(s => ({ ...s, count: 3 }));
  assert.equal(accepted.ok, true);
  const outcome = await accepted.durability;
  assert.equal(outcome.ok, false);
  assert.equal(outcome.code, 'OFFLINE');
  assert.equal(f.state.count, 3);
  assert.equal(f.bridge.status().dirty, true);
  assert.equal(f.bridge.status().lastError, 'OFFLINE');
});

test('async mutation API reports required operations only after durable bridge success', async () => {
  const f = fixture();
  const api = MutationAPI.create({ bridge: f.bridge });
  api.register('counter.increment', {
    policy: 'required',
    validateInput: input => input && Number.isInteger(input.by) && input.by > 0,
    reduce: (state, input) => ({ ...state, count: state.count + input.by })
  });
  const events = [];
  api.subscribe(event => events.push(event.type));
  const invalid = await api.execute('counter.increment', { by: 0 });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.code, 'INVALID_INPUT');
  const committed = await api.execute('counter.increment', { by: 2 });
  assert.equal(committed.ok, true);
  assert.equal(committed.durable, true);
  assert.equal(f.state.count, 2);
  assert.deepEqual(events, ['committed']);
});

test('async mutation API reports unknown operations without touching storage', async () => {
  const f = fixture();
  const api = MutationAPI.create({ bridge: f.bridge });
  const result = await api.execute('missing.operation', {});
  assert.equal(result.ok, false);
  assert.equal(result.code, 'UNKNOWN_OPERATION');
  assert.equal(f.calls.length, 0);
});

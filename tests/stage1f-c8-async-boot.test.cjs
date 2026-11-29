'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Boot = require('../storage/async-boot-coordinator.js');
const Gate = require('../storage/hydration-gate.js');

const validSnapshot = { revision: 7, payload: { meta: { version: '1.4.3' }, transactions: [] } };
function makeRepository(overrides = {}) {
  const calls = { open: 0, readSnapshot: 0, readReports: 0 };
  return {
    calls,
    async open() { calls.open++; if (overrides.open) return overrides.open(); },
    async readSnapshot() { calls.readSnapshot++; return overrides.readSnapshot ? overrides.readSnapshot() : validSnapshot; },
    async readReports() { calls.readReports++; return overrides.readReports ? overrides.readReports() : []; }
  };
}
function legacy(snapshot = validSnapshot, reports = []) { return async () => ({ snapshot, reports }); }

test('C8 boot uses IndexedDB and validates the report archive', async () => {
  const repo = makeRepository(); let legacyReads = 0;
  const boot = Boot.create({ repository: repo, readLegacy: async () => { legacyReads++; return null; } });
  const result = await boot.boot();
  assert.equal(result.ready, true); assert.equal(result.source, 'indexeddb'); assert.equal(result.snapshot.revision, 7);
  assert.deepEqual(result.reports, []); assert.equal(legacyReads, 0);
  assert.deepEqual(repo.calls, { open: 1, readSnapshot: 1, readReports: 1 }); assert.equal(boot.status().ready, true);
});

test('C8 boot coalesces concurrent startup requests into one repository read', async () => {
  let release; const gate = new Promise(resolve => { release = resolve; });
  const repo = makeRepository({ open: () => gate }); const boot = Boot.create({ repository: repo, readLegacy: legacy() });
  const a = boot.boot(); const b = boot.boot(); assert.equal(a, b); release();
  const [ra, rb] = await Promise.all([a, b]); assert.equal(ra, rb);
  assert.equal(repo.calls.open, 1); assert.equal(repo.calls.readSnapshot, 1); assert.equal(repo.calls.readReports, 1);
});

test('C8 boot safely falls back to validated LocalStorage when IndexedDB is unavailable', async () => {
  const repo = makeRepository({ open: async () => { throw Object.assign(new Error('blocked'), { code: 'IDB_BLOCKED' }); } });
  const result = await Boot.create({ repository: repo, readLegacy: legacy() }).boot();
  assert.equal(result.ready, true); assert.equal(result.source, 'localStorage'); assert.equal(result.warning, 'IDB_BLOCKED'); assert.equal(result.durable, true);
});

test('C8 boot rejects when both stores fail validation and can retry', async () => {
  const repo = makeRepository({ open: async () => { throw new Error('blocked'); } }); let attempts = 0;
  const boot = Boot.create({ repository: repo, readLegacy: async () => { attempts++; return { snapshot: null, reports: [] }; } });
  await assert.rejects(boot.boot(), error => error.code === 'NO_VALID_STORAGE'); assert.equal(boot.status().ready, false);
  await assert.rejects(boot.boot(), error => error.code === 'NO_VALID_STORAGE'); assert.equal(attempts, 2);
});

test('C8 boot never deletes or mutates either storage source', async () => {
  const repo = makeRepository(); await Boot.create({ repository: repo, readLegacy: legacy() }).boot();
  assert.deepEqual(Object.keys(repo).sort(), ['calls', 'open', 'readReports', 'readSnapshot']);
});

test('C8 hydration gate remains loading until snapshot application has committed', async () => {
  let applyRelease, markApplyStarted; const applying = new Promise(resolve => { applyRelease = resolve; });
  const applyStarted = new Promise(resolve => { markApplyStarted = resolve; }); let applied = 0;
  const gate = Gate.create({
    bootCoordinator: { async boot() { return { ready: true, source: 'indexeddb', snapshot: validSnapshot, reports: [], durable: true }; } },
    async applySnapshot() { applied++; markApplyStarted(); await applying; }
  });
  const started = gate.start(); await applyStarted;
  assert.equal(gate.status().phase, 'loading'); assert.equal(gate.status().ready, false); assert.equal(applied, 1);
  applyRelease(); const result = await started;
  assert.equal(result.source, 'indexeddb'); assert.equal(gate.status().phase, 'ready'); assert.equal(gate.status().ready, true);
});

test('C8 hydration gate coalesces callers and does not apply a snapshot twice', async () => {
  let boots = 0, applies = 0;
  const gate = Gate.create({
    bootCoordinator: { async boot() { boots++; return { ready: true, source: 'localStorage', snapshot: validSnapshot, reports: [], durable: true }; } },
    async applySnapshot() { applies++; }
  });
  const [a, b] = await Promise.all([gate.start(), gate.start()]); assert.equal(a, b); await gate.start();
  assert.equal(boots, 1); assert.equal(applies, 1);
});

test('C8 hydration gate reports boot errors and permits a later retry', async () => {
  let attempts = 0, errors = 0;
  const gate = Gate.create({
    bootCoordinator: { async boot() { attempts++; if (attempts === 1) throw new Error('temporary'); return { ready: true, source: 'localStorage', snapshot: validSnapshot, reports: [], durable: true }; } },
    applySnapshot() {}, onError() { errors++; }
  });
  await assert.rejects(gate.start(), /temporary/); assert.equal(gate.status().phase, 'error'); assert.equal(errors, 1);
  const recovered = await gate.start(); assert.equal(recovered.source, 'localStorage');
  assert.equal(gate.status().phase, 'ready'); assert.equal(attempts, 2);
});

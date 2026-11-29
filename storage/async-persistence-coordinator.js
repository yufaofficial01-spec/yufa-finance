/* YUFA Finance async persistence coordinator (Stage 1F-C1).
 * Serializes IndexedDB commits without changing the synchronous app state API.
 * Not wired to production mutations until browser runtime integration is proven.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.YufaAsyncPersistenceCoordinator = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function cloneJson(value) {
    let serialized;
    try { serialized = JSON.stringify(value); }
    catch (error) { throw new TypeError('Persistence payload must be JSON-serializable.', { cause: error }); }
    if (typeof serialized !== 'string') throw new TypeError('Persistence payload must be JSON-serializable.');
    return JSON.parse(serialized);
  }

  function create(options) {
    options = options || {};
    if (!options.repository || typeof options.repository.commitStateAndReports !== 'function') {
      throw new TypeError('A repository with commitStateAndReports() is required.');
    }
    const repository = options.repository;
    let tail = Promise.resolve();
    let nextRevision = Number.isInteger(options.initialRevision) ? options.initialRevision : 0;
    let requested = 0;
    let committed = 0;
    let failed = 0;
    let lastError = null;
    let lastCommittedAt = null;

    function enqueue(snapshot, reports) {
      const frozenSnapshot = cloneJson(snapshot);
      const frozenReports = cloneJson(reports);
      if (!Array.isArray(frozenReports)) throw new TypeError('Reports must be an array.');
      const revision = Math.max(++nextRevision, Number.isInteger(frozenSnapshot.revision) ? frozenSnapshot.revision : 0);
      nextRevision = revision;
      frozenSnapshot.revision = revision;
      requested += 1;

      const operation = tail.then(async function () {
        try {
          const result = await repository.commitStateAndReports(frozenSnapshot, frozenReports);
          committed += 1;
          lastError = null;
          lastCommittedAt = new Date().toISOString();
          return { ok: true, revision, result };
        } catch (error) {
          failed += 1;
          lastError = error && (error.code || error.message) ? String(error.code || error.message) : 'PERSISTENCE_FAILED';
          throw error;
        }
      });
      // Keep the queue alive after a failed operation; the caller still receives the rejection.
      tail = operation.catch(function () {});
      return operation;
    }

    async function flush() { await tail; return status(); }
    function status() {
      return Object.freeze({ requested, committed, failed, pending: requested - committed - failed, lastError, lastCommittedAt, lastRevision: nextRevision });
    }
    return Object.freeze({ enqueue, flush, status });
  }

  return Object.freeze({ create });
});

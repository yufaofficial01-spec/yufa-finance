/* YUFA Finance async state transition bridge (Stage 1F-C3.2).
 * Explicitly separates durable-before-publish mutations from optimistic autosave.
 * Isolated contract module; not loaded by production entrypoints.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.YufaStateTransitionBridge = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function clone(value) {
    let raw;
    try { raw = JSON.stringify(value); }
    catch (error) { throw new TypeError('State must be JSON-serializable.', { cause: error }); }
    if (typeof raw !== 'string') throw new TypeError('State must be JSON-serializable.');
    return JSON.parse(raw);
  }

  function create(options) {
    options = options || {};
    const required = ['readState', 'validate', 'normalize', 'readReports', 'persist', 'publish'];
    for (const key of required) if (typeof options[key] !== 'function') throw new TypeError(`Bridge requires ${key}().`);
    let tail = Promise.resolve();
    let persistTail = Promise.resolve();
    let requestedRevision = Number.isInteger(options.initialRevision) ? options.initialRevision : 0;
    let committedRevision = requestedRevision;
    let publishedRevision = requestedRevision;
    let pending = 0;
    let lastError = null;

    function enqueue(work) {
      const result = tail.then(work);
      tail = result.catch(() => {});
      return result;
    }

    function buildCandidate(updater) {
      const previous = clone(options.readState());
      let proposed;
      if (typeof updater === 'function') proposed = updater(clone(previous));
      else proposed = updater;
      if (proposed === undefined || proposed === null || typeof proposed !== 'object' || Array.isArray(proposed)) {
        throw Object.assign(new TypeError('Updater must produce a state object.'), { code: 'INVALID_CANDIDATE' });
      }
      const candidate = options.normalize(clone(proposed));
      if (!options.validate(candidate)) throw Object.assign(new TypeError('Candidate state failed validation.'), { code: 'VALIDATION_ERROR' });
      return { previous, candidate: clone(candidate) };
    }

    function makeSnapshot(candidate, revision, reason) {
      return { schemaVersion: 1, revision, updatedAt: new Date().toISOString(), payload: clone(candidate), reason: typeof reason === 'string' ? reason : 'state-transition' };
    }

    function persistInOrder(snapshot, reports) {
      const operation = persistTail.then(() => options.persist(clone(snapshot), clone(reports)));
      persistTail = operation.catch(() => {});
      return operation;
    }

    // Strict path: no state publication or success result until the durable commit succeeds.
    function commitRequired(updater, metadata) {
      return enqueue(async () => {
        const { previous, candidate } = buildCandidate(updater);
        const reports = clone(options.readReports());
        if (!Array.isArray(reports)) throw Object.assign(new TypeError('Report archive must be an array.'), { code: 'INVALID_REPORTS' });
        const revision = ++requestedRevision;
        pending += 1;
        let persisted;
        try {
          persisted = await persistInOrder(makeSnapshot(candidate, revision, metadata && metadata.reason), reports);
        } catch (error) {
          lastError = String(error && (error.code || error.message) || 'PERSISTENCE_FAILED');
          pending -= 1;
          return { ok: false, revision, durable: false, published: false, code: lastError };
        }
        committedRevision = revision;
        lastError = null;
        try {
          options.publish(clone(candidate), clone(previous), { reason: metadata && metadata.reason || 'state-transition', revision, durable: true });
          publishedRevision = revision;
          return { ok: true, revision, durable: true, published: true, persisted };
        } catch (error) {
          lastError = String(error && (error.code || error.message) || 'PUBLISH_FAILED_AFTER_COMMIT');
          return { ok: false, revision, durable: true, published: false, code: 'PUBLISH_FAILED_AFTER_COMMIT', detail: lastError };
        } finally { pending -= 1; }
      });
    }

    // Deferred path: publish immediately, but expose durability as a separate promise.
    function commitDeferred(updater, metadata) {
      return enqueue(async () => {
        const { previous, candidate } = buildCandidate(updater);
        const reports = clone(options.readReports());
        if (!Array.isArray(reports)) throw Object.assign(new TypeError('Report archive must be an array.'), { code: 'INVALID_REPORTS' });
        const revision = ++requestedRevision;
        options.publish(clone(candidate), clone(previous), { reason: metadata && metadata.reason || 'state-transition', revision, durable: false });
        publishedRevision = revision;
        pending += 1;
        const durability = persistInOrder(makeSnapshot(candidate, revision, metadata && metadata.reason), reports).then(result => {
          committedRevision = Math.max(committedRevision, revision);
          lastError = null;
          return { ok: true, revision, durable: true, persisted: result };
        }).catch(error => {
          lastError = String(error && (error.code || error.message) || 'PERSISTENCE_FAILED');
          return { ok: false, revision, durable: false, code: lastError };
        }).finally(() => { pending -= 1; });
        // Flush must include deferred settlement (including pending decrement), not only
        // the lower-level persist request. Later writes remain ordered after settlement.
        persistTail = durability.then(() => undefined);
        return { ok: true, revision, durable: false, durability };
      });
    }

    async function flush() {
      await tail;
      await persistTail;
      return status();
    }
    function status() {
      return Object.freeze({ requestedRevision, publishedRevision, committedRevision, pending, dirty: committedRevision < publishedRevision, lastError });
    }
    return Object.freeze({ commitRequired, commitDeferred, flush, status });
  }

  return Object.freeze({ create });
});

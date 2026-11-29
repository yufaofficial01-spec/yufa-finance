/* YUFA Finance async mutation API (Stage 1F-C3.4).
 * Named operation registry over the state transition bridge.
 * Isolated contract module; not loaded by production entrypoints.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.YufaAsyncMutationAPI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function clone(value) {
    let raw;
    try { raw = JSON.stringify(value); }
    catch (error) { throw new TypeError('Mutation input must be JSON-serializable.', { cause: error }); }
    if (typeof raw !== 'string') throw new TypeError('Mutation input must be JSON-serializable.');
    return JSON.parse(raw);
  }

  function create(options) {
    options = options || {};
    const bridge = options.bridge;
    if (!bridge || typeof bridge.commitRequired !== 'function' || typeof bridge.commitDeferred !== 'function' || typeof bridge.flush !== 'function' || typeof bridge.status !== 'function') {
      throw new TypeError('A compatible state transition bridge is required.');
    }
    const operations = new Map();
    const listeners = new Set();

    function emit(event) {
      const frozen = Object.freeze({ ...event, status: bridge.status() });
      for (const listener of Array.from(listeners)) {
        try { listener(frozen); } catch (_) { /* Subscriber errors must not change mutation outcome. */ }
      }
    }

    function register(name, definition) {
      if (typeof name !== 'string' || !name.trim()) throw new TypeError('Operation name is required.');
      if (operations.has(name)) throw Object.assign(new Error(`Operation already registered: ${name}`), { code: 'DUPLICATE_OPERATION' });
      if (!definition || typeof definition.reduce !== 'function') throw new TypeError('Operation requires reduce(state, input).');
      const policy = definition.policy || 'required';
      if (policy !== 'required' && policy !== 'deferred') throw new TypeError('Policy must be required or deferred.');
      operations.set(name, Object.freeze({
        policy,
        reduce: definition.reduce,
        validateInput: typeof definition.validateInput === 'function' ? definition.validateInput : () => true,
        reason: typeof definition.reason === 'string' && definition.reason ? definition.reason : name
      }));
      return api;
    }

    async function execute(name, input) {
      const operation = operations.get(name);
      if (!operation) return { ok: false, code: 'UNKNOWN_OPERATION', operation: name };
      let safeInput;
      try {
        safeInput = clone(input === undefined ? null : input);
        if (!operation.validateInput(clone(safeInput))) return { ok: false, code: 'INVALID_INPUT', operation: name };
      } catch (error) {
        return { ok: false, code: 'INVALID_INPUT', operation: name, detail: String(error && error.message || error) };
      }

      let result;
      try {
        const updater = state => operation.reduce(clone(state), clone(safeInput));
        const metadata = { reason: operation.reason };
        result = operation.policy === 'required'
          ? await bridge.commitRequired(updater, metadata)
          : await bridge.commitDeferred(updater, metadata);
      } catch (error) {
        const code = String(error && (error.code || error.message) || 'MUTATION_FAILED');
        emit({ type: 'rejected', operation: name, code });
        return { ok: false, code, operation: name };
      }

      if (!result || result.ok !== true) {
        const failed = { ok: false, code: result && result.code || 'MUTATION_FAILED', operation: name, revision: result && result.revision };
        emit({ type: 'failed', ...failed });
        return failed;
      }

      if (operation.policy === 'required') {
        const committed = { ok: true, operation: name, policy: 'required', durable: true, revision: result.revision };
        emit({ type: 'committed', ...committed });
        return committed;
      }

      const accepted = { ok: true, operation: name, policy: 'deferred', durable: false, revision: result.revision };
      emit({ type: 'accepted', ...accepted });
      const durability = Promise.resolve(result.durability).then(outcome => {
        const settled = outcome && outcome.ok
          ? { ok: true, operation: name, durable: true, revision: outcome.revision }
          : { ok: false, operation: name, durable: false, code: outcome && outcome.code || 'PERSISTENCE_FAILED', revision: outcome && outcome.revision };
        emit({ type: settled.ok ? 'durable' : 'durability-failed', ...settled });
        return settled;
      }, error => {
        const settled = { ok: false, operation: name, durable: false, code: String(error && (error.code || error.message) || 'PERSISTENCE_FAILED'), revision: result.revision };
        emit({ type: 'durability-failed', ...settled });
        return settled;
      });
      return { ...accepted, durability };
    }

    function subscribe(listener) {
      if (typeof listener !== 'function') throw new TypeError('Subscriber must be a function.');
      listeners.add(listener);
      return () => listeners.delete(listener);
    }

    async function flush() {
      const status = await bridge.flush();
      return Object.freeze({ ...status, ok: !!status && !status.dirty && status.pending === 0 });
    }

    const api = Object.freeze({ register, execute, subscribe, flush, status: () => bridge.status(), operationNames: () => Array.from(operations.keys()) });
    return api;
  }

  return Object.freeze({ create });
});

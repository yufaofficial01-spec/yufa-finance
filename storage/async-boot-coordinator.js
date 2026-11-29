/* YUFA Finance async boot coordinator (Stage 1F-C2).
 * Read-only hydration boundary. It does not mutate app state or migrate/delete legacy data.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.YufaAsyncBootCoordinator = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function create(options) {
    options = options || {};
    const repository = options.repository;
    const readLegacy = options.readLegacy;
    const validate = options.validate || function (snapshot) {
      return Boolean(snapshot && typeof snapshot === 'object' && snapshot.payload && typeof snapshot.payload === 'object');
    };
    if (!repository || typeof repository.open !== 'function' || typeof repository.readSnapshot !== 'function' || typeof repository.readReports !== 'function') {
      throw new TypeError('A readable IndexedDB repository is required.');
    }
    if (typeof readLegacy !== 'function') throw new TypeError('readLegacy() is required for safe fallback.');

    let bootPromise = null;
    let result = null;

    async function legacyResult(reason) {
      const legacy = await readLegacy();
      if (!legacy || !legacy.snapshot || !Array.isArray(legacy.reports) || !validate(legacy.snapshot)) {
        const error = new Error('Neither IndexedDB nor validated legacy storage is available.');
        error.code = 'NO_VALID_STORAGE';
        error.cause = reason || null;
        throw error;
      }
      return Object.freeze({
        ready: true,
        source: 'localStorage',
        snapshot: legacy.snapshot,
        reports: legacy.reports,
        warning: reason ? String(reason.code || reason.message || 'INDEXEDDB_UNAVAILABLE') : 'INDEXEDDB_EMPTY',
        durable: true
      });
    }

    async function performBoot() {
      try {
        await repository.open();
        const values = await Promise.all([repository.readSnapshot(), repository.readReports()]);
        const record = values[0];
        const reports = values[1];
        if (record && validate(record)) {
          if (!Array.isArray(reports)) throw new Error('IndexedDB report archive is invalid.');
          return Object.freeze({ ready: true, source: 'indexeddb', snapshot: record, reports, warning: null, durable: true });
        }
        return await legacyResult(null);
      } catch (error) {
        return await legacyResult(error);
      }
    }

    function boot() {
      if (result) return Promise.resolve(result);
      if (!bootPromise) {
        bootPromise = performBoot().then(function (value) {
          result = value;
          return value;
        }).catch(function (error) {
          bootPromise = null;
          throw error;
        });
      }
      return bootPromise;
    }

    function status() {
      return Object.freeze({ started: Boolean(bootPromise), ready: Boolean(result), source: result ? result.source : null });
    }

    return Object.freeze({ boot, status });
  }

  return Object.freeze({ create });
});

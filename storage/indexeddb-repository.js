/* YUFA Finance IndexedDB repository (Stage 1F-B).
 * Isolated foundation: not wired into app startup until Stage 1F-C.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.YufaIndexedDBRepository = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DB_NAME = 'yufa-finance-local';
  const DB_VERSION = 1;
  const STORES = Object.freeze({ state: 'appState', reports: 'reports', meta: 'meta', outbox: 'outbox' });
  const PRIMARY_ID = 'primary';

  function makeError(code, message, cause) {
    const error = new Error(message || code);
    error.name = 'YufaStorageError';
    error.code = code;
    if (cause) error.cause = cause;
    return error;
  }

  function requestResult(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(makeError('REQUEST_FAILED', 'IndexedDB request failed.', request.error));
    });
  }

  function transactionDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(makeError('TRANSACTION_ABORTED', 'IndexedDB transaction aborted.', tx.error));
      tx.onerror = () => reject(makeError('TRANSACTION_FAILED', 'IndexedDB transaction failed.', tx.error));
    });
  }

  function create(options) {
    options = options || {};
    const idb = options.indexedDB || (typeof indexedDB !== 'undefined' ? indexedDB : null);
    const dbName = options.dbName || DB_NAME;
    let db = null;
    let opening = null;

    function ensureOpen() {
      if (db) return Promise.resolve(db);
      if (opening) return opening;
      if (!idb || typeof idb.open !== 'function') return Promise.reject(makeError('UNAVAILABLE', 'IndexedDB is not available in this browser context.'));
      opening = new Promise((resolve, reject) => {
        let settled = false;
        let request;
        try { request = idb.open(dbName, DB_VERSION); }
        catch (error) { reject(makeError('OPEN_FAILED', 'Unable to open IndexedDB.', error)); return; }
        request.onupgradeneeded = () => {
          const database = request.result;
          if (!database.objectStoreNames.contains(STORES.state)) database.createObjectStore(STORES.state, { keyPath: 'id' });
          if (!database.objectStoreNames.contains(STORES.reports)) database.createObjectStore(STORES.reports, { keyPath: 'id' });
          if (!database.objectStoreNames.contains(STORES.meta)) database.createObjectStore(STORES.meta, { keyPath: 'key' });
          if (!database.objectStoreNames.contains(STORES.outbox)) database.createObjectStore(STORES.outbox, { keyPath: 'id' });
        };
        request.onblocked = () => {
          if (!settled) { settled = true; reject(makeError('BLOCKED', 'Database upgrade is blocked by another open tab. Close older YUFA tabs and retry.')); }
        };
        request.onerror = () => {
          if (!settled) { settled = true; reject(makeError('OPEN_FAILED', 'Unable to open IndexedDB.', request.error)); }
        };
        request.onsuccess = () => {
          const opened = request.result;
          if (settled) { opened.close(); return; }
          opened.onversionchange = () => { opened.close(); if (db === opened) db = null; };
          db = opened;
          settled = true;
          resolve(opened);
        };
      }).finally(() => { opening = null; });
      return opening;
    }

    async function readSnapshot() {
      const database = await ensureOpen();
      const tx = database.transaction([STORES.state], 'readonly');
      const done = transactionDone(tx);
      const record = await requestResult(tx.objectStore(STORES.state).get(PRIMARY_ID));
      await done;
      return record || null;
    }

    async function readReports() {
      const database = await ensureOpen();
      const tx = database.transaction([STORES.reports], 'readonly');
      const done = transactionDone(tx);
      const records = await requestResult(tx.objectStore(STORES.reports).getAll());
      await done;
      return Array.isArray(records) ? records : [];
    }

    async function commitStateAndReports(snapshot, reports) {
      if (!snapshot || typeof snapshot !== 'object' || !Object.prototype.hasOwnProperty.call(snapshot, 'payload')) {
        throw makeError('INVALID_SNAPSHOT', 'Snapshot must be an object containing payload.');
      }
      if (!Array.isArray(reports)) throw makeError('INVALID_REPORTS', 'Reports must be an array.');
      const database = await ensureOpen();
      const tx = database.transaction([STORES.state, STORES.reports], 'readwrite');
      const done = transactionDone(tx);
      const stateStore = tx.objectStore(STORES.state);
      const reportStore = tx.objectStore(STORES.reports);
      stateStore.put({
        id: PRIMARY_ID,
        schemaVersion: Number.isInteger(snapshot.schemaVersion) ? snapshot.schemaVersion : 1,
        revision: Number.isInteger(snapshot.revision) ? snapshot.revision : 1,
        updatedAt: snapshot.updatedAt || new Date().toISOString(),
        payload: snapshot.payload
      });
      reportStore.clear();
      for (const report of reports) {
        if (!report || typeof report.id !== 'string' || !report.id) {
          try { tx.abort(); } catch (_) {}
          throw makeError('INVALID_REPORT', 'Every report must have a non-empty string id.');
        }
        reportStore.put(report);
      }
      await done;
      return { ok: true, revision: Number.isInteger(snapshot.revision) ? snapshot.revision : 1 };
    }

    async function getMeta(key) {
      if (typeof key !== 'string' || !key) throw makeError('INVALID_META_KEY', 'Metadata key is required.');
      const database = await ensureOpen();
      const tx = database.transaction([STORES.meta], 'readonly');
      const done = transactionDone(tx);
      const record = await requestResult(tx.objectStore(STORES.meta).get(key));
      await done;
      return record ? record.value : null;
    }

    async function setMeta(key, value) {
      if (typeof key !== 'string' || !key) throw makeError('INVALID_META_KEY', 'Metadata key is required.');
      const database = await ensureOpen();
      const tx = database.transaction([STORES.meta], 'readwrite');
      const done = transactionDone(tx);
      tx.objectStore(STORES.meta).put({ key, value });
      await done;
      return { ok: true };
    }

    async function migrateLegacy(input) {
      input = input || {};
      if (!input.snapshot || !Array.isArray(input.reports)) throw makeError('INVALID_MIGRATION', 'Legacy migration requires a validated snapshot and reports array.');
      for (const report of input.reports) {
        if (!report || typeof report.id !== 'string' || !report.id) throw makeError('INVALID_REPORT', 'Legacy report has an invalid id.');
      }
      const database = await ensureOpen();
      const tx = database.transaction([STORES.state, STORES.reports, STORES.meta], 'readwrite');
      const done = transactionDone(tx);
      const metaStore = tx.objectStore(STORES.meta);
      const markerRequest = metaStore.get('legacyMigrationV1');
      let alreadyMigrated = false;
      markerRequest.onsuccess = () => {
        const marker = markerRequest.result;
        if (marker && marker.value && marker.value.status === 'complete') {
          alreadyMigrated = true;
          return;
        }
        tx.objectStore(STORES.state).put({
          id: PRIMARY_ID,
          schemaVersion: Number.isInteger(input.snapshot.schemaVersion) ? input.snapshot.schemaVersion : 1,
          revision: Number.isInteger(input.snapshot.revision) ? input.snapshot.revision : 1,
          updatedAt: input.snapshot.updatedAt || new Date().toISOString(),
          payload: input.snapshot.payload
        });
        const reportsStore = tx.objectStore(STORES.reports);
        reportsStore.clear();
        for (const report of input.reports) reportsStore.put(report);
        metaStore.put({ key: 'legacyMigrationV1', value: {
          status: 'complete', completedAt: new Date().toISOString(),
          sourceFingerprint: input.sourceFingerprint || null,
          sourceBytes: Number.isFinite(input.sourceBytes) ? input.sourceBytes : null
        }});
      };
      await done;
      return { ok: true, alreadyMigrated };
    }

    function close() { if (db) db.close(); db = null; }

    return Object.freeze({ open: ensureOpen, readSnapshot, readReports, commitStateAndReports, getMeta, setMeta, migrateLegacy, close });
  }

  return Object.freeze({ create, DB_NAME, DB_VERSION, STORES });
});

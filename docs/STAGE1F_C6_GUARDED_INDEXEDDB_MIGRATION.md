# Stage 1F-C6 — Guarded IndexedDB migration
- SHA-256 verified backup is persisted and read back before migration.
- State and report archives migrate in one repository transaction and are verified after read-back.
- Legacy LocalStorage keys are never deleted.
- A non-empty target without a completion marker is rejected; completed migration is idempotent.
- Failure retains LocalStorage fallback.
- Activation is gated because current financial engine calls synchronous getItem/setItem throughout; IndexedDB is asynchronous. Switching source of truth requires awaited durable mutation integration and browser interruption/restore tests.
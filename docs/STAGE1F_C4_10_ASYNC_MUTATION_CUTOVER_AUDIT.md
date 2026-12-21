# Stage 1F-C4.10 — Async mutation cutover audit

Date: 2026-12-01  
Base: `main` at `edb939004352ff5bc991c2f368e0f3f0c6094fe2`  
Scope: read-only source audit and migration plan. No production HTML, runtime, data, or deployment changes in this increment.

## Executive decision

**Production IndexedDB cutover remains blocked.** The IndexedDB repository, runtime composition, migration engine, and backup primitives exist, but the production application entrypoints still use a synchronous LocalStorage persistence contract. Loading the isolated async runtime without converting every state publisher and persistence-dependent side effect would create two persistence authorities and could acknowledge a financial mutation before it is durable.

Keep LocalStorage authoritative. Do not run `indexeddb-legacy-migration.js` against production data and do not delete or clear any legacy key.

## Source evidence

The two production entrypoints, `index.html` and `YUFA_Finance.html`, were fetched at the base commit and are byte-identical according to the existing C4.8 package guard.

A source scan of the production HTML found the following raw token-occurrence counts (these include function declarations and QA/test code, so they are inventory indicators, not counts of unique production event handlers):

| Pattern | Occurrences |
|---|---:|
| `saveState(` | 17 |
| `updateState(` | 38 |
| `localStorage.getItem(` | 3 |
| `localStorage.setItem(` | 4 |
| `localStorage.removeItem(` | 2 |
| `scheduleAutosave(` | 4 |
| `_stage13ReadReports(` / `_stage13WriteReports(` combined | 11 |

Important audited behavior:

- `saveState` is synchronous and is called by immediate state transitions, autosave, onboarding, reset, and QA paths.
- `updateState` currently supports synchronous state publication and optional immediate synchronous persistence. Existing callers expect a state object or `null`, not a Promise.
- Theme changes, onboarding completion/marker reconciliation, wallet and transaction mutation adapters, and investment quote refresh all call `updateState`.
- The report archive is stored separately under `yufa_finance_reports_v1`; its read/write adapter and restore flow must be made atomic with the primary state.
- Restore currently writes/removes report and onboarding keys separately after committing the main state. This flow must be redesigned as one validated durable operation before IndexedDB can own the data.
- Onboarding has both a state flag and a separate legacy marker. Migration must preserve/reconcile both representations without silently changing user intent.
- Reset and import/restore flows have persistence and success-notification side effects that cannot run until the asynchronous durable commit resolves.
- QA routines temporarily substitute a storage backend and must remain isolated from production persistence.

## Existing isolated components

- `storage/indexeddb-repository.js`: IndexedDB repository with state, reports, metadata, and outbox stores.
- `storage/indexeddb-runtime.js`: composed async runtime; intentionally not loaded by production entrypoints.
- `storage/async-mutation-api.js`, `storage/state-transition-bridge.js`, and `storage/domain-mutation-registry.js`: asynchronous mutation contract and candidate-state publication boundary.
- `storage/async-boot-coordinator.js` and `storage/hydration-gate.js`: boot/hydration primitives.
- `storage/migration-preflight.js`, `storage/verified-backup.js`, and `storage/indexeddb-legacy-migration.js`: read-only preflight, SHA-256 backup, and guarded migration.
- `tests/browser-storage-diagnostics.html`: isolated temporary-database diagnostic harness. It explicitly does not inspect or modify the production database.

The C4.8 and C8 documents explicitly state that the async runtime and hydration gate are not integrated into production HTML. The C4.9 document states that real-browser IndexedDB, Safari/iPhone, Chrome/Android, quota/private-mode, multi-tab, and browser reload tests have not been performed.

## Required cutover work, in order

1. **Build a complete mutation inventory.** Trace every production caller of `updateState`, `saveState`, report archive writes, onboarding marker writes, import/restore, reset, autosave, and any direct storage operations. Separate production paths from QA-only paths.
2. **Define an asynchronous compatibility boundary.** Introduce explicit awaited APIs for required durable mutations. Do not silently return Promises from legacy synchronous APIs. Convert callers in coherent domains and keep the legacy path active until a domain is fully migrated.
3. **Preserve commit-before-publish semantics.** Candidate state must not become visible and no success toast, navigation, or dependent side effect may run until the IndexedDB transaction commits. On failure, retain the previous in-memory state and surface a recoverable error.
4. **Make state, reports, and onboarding metadata atomic.** Include the report archive and onboarding marker in the same migration/commit protocol; preserve exact legacy bytes in the verified backup.
5. **Cover special workflows.** Convert backup/restore, import/export, reset, category rename cascades, report archive, onboarding, autosave, investment quote refresh, and QA storage-backend isolation.
6. **Run browser tests before cutover.** Use the isolated diagnostics harness on iPhone Safari and Android Chrome, then add real-browser E2E for reload persistence, quota/blocked storage, private browsing, multi-tab version changes, interrupted writes, and recovery.
7. **Run guarded migration in a controlled test account first.** Verify SHA-256 backup, state/report read-back equality, counts and fingerprints, idempotence, and LocalStorage fallback. Never delete LocalStorage as part of the initial cutover.
8. **Enable production behind a reversible feature gate.** Start with a test account/cohort, monitor storage errors and data consistency, and retain the legacy copy and rollback route until acceptance criteria are met.

## Acceptance criteria

- Every financial mutation is awaited and durably committed before the UI reports success.
- No production code path writes state to both stores independently.
- State, reports, and onboarding metadata have a documented, tested atomicity strategy.
- Browser tests pass on iPhone Safari and Android Chrome, including reload and interrupted-write recovery.
- Backup verification and post-migration read-back match the original source.
- Migration is idempotent and fails closed on corrupt source, occupied target, quota failure, or incomplete backup.
- LocalStorage remains available as a rollback source until a separately approved retirement stage.
- Both production HTML entrypoints remain byte-identical unless an intentional coordinated change is tested.

## Verification performed for this audit

- Read-only fetch of both production HTML entrypoints and relevant storage modules.
- Static occurrence inventory recorded above.
- Existing test inventory and prior C4.8/C4.9/C8 verification documents reviewed.
- No application source was changed by this audit.
- No production database was accessed or modified.
- No browser-level test is claimed by this document.

## Next increment

Implement and test the **complete mutation inventory and domain-by-domain async adapter**, beginning with the smallest isolated domain. Do not load the IndexedDB runtime in production until all domains and special workflows satisfy the acceptance criteria.

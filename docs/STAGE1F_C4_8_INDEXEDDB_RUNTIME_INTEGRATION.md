# Stage 1F-C4.8 — IndexedDB Runtime Integration

## Work completed
- Fixed a C4.6 registry defect: create operations now pass the complete create input to their domain builders. The integration test caught this before activation.
- Added `storage/indexeddb-runtime.js` to compose the existing IndexedDB repository, async boot coordinator, hydration gate, async persistence coordinator, state-transition bridge, async mutation API, and domain mutation registry behind one runtime interface.
- Runtime exposes `start`, synchronous cloned reads after hydration, named mutation registration/execution, `flush`, status, subscription, and close.
- Data reads and writes are blocked until `start()` completes successfully (`NOT_HYDRATED`).
- Required mutations persist state and report archive in the repository's single IndexedDB read/write transaction before publishing in-memory state. A failed durable write does not publish the candidate.
- Legacy LocalStorage fallback is read-only during boot. No automatic overwrite or migration is performed.
- Production HTML is included byte-for-byte from the latest supplied source and intentionally left unchanged; the runtime is not script-loaded and event handlers are not redirected.

## Why no automatic production cutover
The C3.9 audit explicitly marks production cutover not ready. Existing UI handlers synchronously inspect mutation results and trigger success effects; backup/restore, reset, category rename cascades, report archive, onboarding, autosave, and QA fixture isolation require coordinated conversion. Activating only the new runtime would create split persistence authorities. The C4.8 runtime is therefore a tested composition boundary, not a live production migration.

## Legacy migration
The repository provides an atomic `migrateLegacy` transaction for state, reports, and a migration marker. This stage does not call it automatically: migration must follow a user-data backup, schema validation, report validation, source fingerprinting, and explicit verification. Legacy LocalStorage is preserved.

## Verification
- Runtime composition tests: 24/24 assertions passed, including a real registry-to-runtime create call using an injected domain builder using a fake repository.
- Package/source guard: 10/10 passed.
- JavaScript syntax checks passed for runtime, registry, repository, boot, hydration, persistence coordinator, bridge, and mutation API.
- HTML parsing passed; the two HTML entrypoints are byte-identical.
- ZIP integrity passed.
- Not tested: real IndexedDB browser transactions, real LocalStorage fallback, quota/private-mode behavior, blocked upgrades, multi-tab versionchange, browser reload, Chromium E2E, iPhone Safari, Android Chrome, or cloud sync.

## Exit status
C4.8 runtime composition: implemented and Node-tested. Production wiring/cutover: intentionally not done. LocalStorage remains authoritative in the supplied app HTML.

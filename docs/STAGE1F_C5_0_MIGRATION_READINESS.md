# Stage 1F-C5.0 — Production Migration Readiness & Data Safety

## Source audit (C4.9 production HTML)

The active production application remains LocalStorage-backed. The audited source identifies three distinct keys:

- `yufa_finance_state_v1`: primary JSON app state. The schema contract includes `meta`, `ui`, `profile`, optional-compatible `license`, `wallets`, `customCategories`, `transactions`, `budgets`, `bills`, `dreams`, and `settings`. `meta.schemaVersion` is currently 1. The validator checks the six array collections and financial numeric fields including `balance`, `initialBalance`, `amount`, `limit`, `spent`, `targetAmount`, and `currentAmount`.
- `yufa_finance_reports_v1`: separate JSON report archive. Reader accepts an array of plain report objects with string `id`; writer caps persisted history at 24. This archive is not inside the primary app-state object.
- `yufa_finance_onboarding_complete_v1`: separate marker; code recognizes the string `1`. State also has `ui.onboardingCompleted`, so both representations must be preserved/reconciled deliberately.

The in-app Stage 13 backup envelope (`yufa-finance-backup`, exportVersion 1) contains a clone of the primary app state. It does **not** include the separate report archive or onboarding marker. Restore also removes the reports key. Therefore this application-level backup alone is not a complete legacy-storage migration backup.

## C5.0 implementation

Added `storage/migration-preflight.js`, an isolated read-only utility. It:

- Reads only the three audited keys through an injected `getItem` adapter.
- Preserves exact raw strings, including null/missing values. It does not normalize or rewrite source bytes.
- Validates JSON structure, invokes an optional application state validator, checks report-array entries, and records collection counts, raw lengths, and stable FNV-1a diagnostic fingerprints.
- Can produce a JSON snapshot envelope containing all three exact raw values and the manifest. Fingerprints are integrity hints, **not cryptographic authentication**.
- Can assess an externally supplied target summary, and only returns `PREFLIGHT_READY_ONLY` if the target was inspected and is empty. This is not authorization to migrate.
- Contains no LocalStorage write, remove, clear, IndexedDB open, or production wiring.

## Safety gates not yet completed

- No user's live LocalStorage has been read by this module in this workspace.
- No snapshot/backup of the user's actual data has been created or verified.
- No IndexedDB production target was inspected by this module.
- No migration was invoked; no production code was redirected; LocalStorage remains authoritative.
- A real migration still requires a user-controlled downloadable backup, cryptographic digest verification, schema and business-invariant checks (wallet references, transaction IDs, transfer endpoints, report IDs), transactionally committed state+reports, post-commit read-back, and an explicit rollback/recovery procedure. Onboarding marker preservation must also be specified.
- The existing repository migration path has not been invoked and must not be treated as proven safe solely from unit tests.

## Verification

C5.0 tests use in-memory fake storage with write/delete methods that throw. They verify read-only behavior, exact raw preservation, malformed data rejection, report validation, backup envelope round-trip, target-empty gating, and fail-closed read errors. These tests do not inspect a user's device storage.

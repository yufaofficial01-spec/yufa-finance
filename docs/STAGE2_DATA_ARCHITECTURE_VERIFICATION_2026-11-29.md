# Stage 2 — Data Architecture & Schema Verification (2026-11-29)

**Status: VERIFIED SUCCESS for the defined Stage 2 scope.**

## Live project
- Supabase project: `yufa-finance-dev` (`hepnfyfyxjytwvwmwbqo`), PostgreSQL 17.12, `ACTIVE_HEALTHY`.
- Eight migrations are recorded, including `20261129044535_harden_yufa_public_default_privileges`.
- Five YUFA public tables exist: personal data, family spaces, family members, family shared data, and family invitations.
- RLS is enabled on all five tables; 17 policies are present (3 personal and 14 family).
- Personal data is keyed by `user_id` and references `auth.users`; family memberships use a composite `(family_id,user_id)` key. Family data is keyed by `family_id`. Invitations store unique 64-character token hashes with role and expiry checks.
- Foreign-key columns are indexed. Six unused-index notices are informational because family tables are currently empty; indexes were retained.
- Application state version is `meta.schemaVersion = 1`; the current migration registry is empty because no v1-to-v2 transition is required. Newer schema versions are rejected safely.

## Access-control correction
The audit found unnecessary `anon` privileges on family tables (`TRUNCATE`, `REFERENCES`, `TRIGGER`) and unnecessary non-DML privileges on family tables for authenticated/service roles. RLS does not protect `TRUNCATE`.

Migration `20261129044535_harden_yufa_public_default_privileges`:
- Revokes all table privileges from `anon` on all five YUFA tables.
- Preserves authenticated CRUD grants needed by the application and RLS policies.
- Revokes `TRUNCATE`, `REFERENCES`, `TRIGGER`, and PostgreSQL 17 `MAINTAIN` from authenticated and service roles on YUFA tables.
- Revokes default table, sequence, and function grants for future public objects created by the `postgres` migration role. Future Data API access must be explicitly granted.

The connected migration role is `postgres`; its default privileges are hardened. The internal `supabase_admin` role's separate default ACL could not be altered from the connected role (permission denied). YUFA migrations are applied as `postgres`; no `supabase_admin` role attributes or grants were changed.

## Verification evidence
- Two distinct existing authenticated subjects were tested in rolled-back transactions; each saw exactly one own personal-data row.
- ACL verification: `anon` has no table privileges on YUFA tables; authenticated retains required DML; no `TRUNCATE` remains for authenticated; service_role has no YUFA table grants.
- All five YUFA tables have RLS enabled.
- Data counts unchanged: 2 personal rows; 0 family spaces, 0 family members, 0 family shared-data rows, 0 invitations.
- Both personal JSONB states are objects with schema version 1; reports are arrays and revision values satisfy nonnegative constraints.
- Browser state/schema suite: 37/37 passed using an isolated in-memory storage adapter.
- Dedicated Stage 2 architecture assertions: 8/8 passed.
- Full Node suite: 29/29 subtests passed across 22 files.

Family tables currently contain no live family records. The schema, policies, role checks, and invitation RPC were inspected; real multi-member invitation/authorization acceptance is reserved for Stage 7. No production finance rows were inserted, updated, deleted, migrated, or reset. Only least-privilege grants/default privileges were changed.


---

# Addendum — Account Base Currency Change Safety Design (2026-12-13)

**Status: DESIGN ONLY. No database migration or production account update was run.**

## Verified application constraints
- The existing international preferences model writes the account base default through the existing account-state object and also retains the legacy `settings.currency` field.
- The UI intentionally locks base currency when financial data exists. This guard must remain until an independently reviewed migration feature is ready.
- Wallets and transactions carry their own currency code. FX snapshots retain original and converted values, source, timestamp, proof metadata, and rounding mode.
- A missing historical FX snapshot is an information gap. A current quote must never be used to reconstruct historical data.

## Non-destructive invariants
1. Do not rewrite any transaction amount, transaction currency, destination transfer amount, wallet currency, wallet opening balance, asset quantity, or user-authored text.
2. Preserve immutable historical FX snapshots exactly as recorded.
3. Keep records with missing historical conversion data explicitly marked incomplete; do not silently recalculate them.
4. Treat account base currency as a future-entry/reporting default, not a command to redenominate existing wallets.
5. Preserve the existing lock until a preview, explicit confirmation, revision guard, rollback strategy, audit trail, and cloud readback verification are implemented and tested.

## Proposed flow
- Read the authoritative account snapshot/revision and stop on pending sync, conflict, stale state, or invalid account context.
- Generate a read-only impact preview inventorying wallet currencies/balances, transaction currencies, immutable FX snapshots, transfers, assets, and report gaps.
- Obtain a validated quote with currency pair, provider, timestamp, signature/proof version, freshness, expiry, and rounding policy. Quotes may inform a preview only and must never rewrite transaction history.
- Show old/new defaults, unchanged native wallet/transaction values, future-entry effects, and any reports that remain incomplete.
- Require authenticated explicit confirmation; abort without writes when the quote or account revision changes.
- Apply only the account-level setting and append-only audit data in one atomic revision-checked mutation. If the current storage path cannot provide compare-and-swap/atomic semantics, keep the feature disabled pending a separately approved transactional RPC.
- Read back the authoritative cloud state and verify setting, audit entry, revision, and protected financial collection hashes/counts. Failure must not report success and must leave a recoverable pre-change state.

## Audit entry proposal
Store migration ID, authenticated user ID, old/new currency, confirmation timestamp, previous/resulting revision, quote provider/timestamp/rate/proof, freshness, rounding policy, application version, and verification status. Never store passwords, tokens, or credentials.

## Implementation gate
Before implementation, map every consumer of the base-currency fields, validate state merge/revision semantics on Pages production, determine a safe audit storage location, and prove retry/rollback idempotency with synthetic fixtures on a disposable test account. A dedicated Supabase schema/RPC change requires separate CEO approval. This addendum does not unlock the selector, run migrations, backfill FX snapshots, convert balances, or recompute historical reports.

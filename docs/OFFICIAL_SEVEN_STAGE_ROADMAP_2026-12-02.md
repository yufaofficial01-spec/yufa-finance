# YUFA Finance — Official Seven-Stage Development Roadmap

**Owner-approved roadmap date:** 2026-12-02  
**Repository:** `yufaofficial01-spec/yufa-finance`  
**Base audited:** `main` at `edb939004352ff5bc991c2f368e0f3f0c6094fe2`  
**Status:** Governing project roadmap; stage completion requires evidence, not implementation claims.

This seven-stage roadmap supersedes the older eleven-stage sequencing documents as the current product-development plan. Historical technical documents remain useful evidence, but conflicts in their scope or stage numbering must not override this owner-approved roadmap.

## Non-negotiable engineering rules

- Preserve all existing personal finance records, account data, calculations, and working features.
- Do not reset, truncate, rewrite, or destructively migrate production data.
- Develop on isolated feature branches and review through pull requests.
- Do not merge/deploy production changes without passing the relevant checks and explicit production-deployment approval.
- Keep the existing production entrypoints synchronized when both are shipped.
- Never report a feature as complete solely because unit tests pass; distinguish code, database, CI, preview, production, and physical-device evidence.
- Keep LocalStorage as the authoritative production store until IndexedDB migration and rollback have passed real-browser verification.
- Never expose Supabase service-role/secret keys in browser code.
- Maintain first-party YUFA email/password authentication, email confirmation, password recovery/update, and per-user data isolation. Do not add social login without a separate owner decision.
- **Leaked Password Protection is an owner-approved exception and remains skipped** on the current Supabase Free plan. Do not re-enable or use it as a release blocker unless the owner changes this decision.

## Stage 1 — Account security and reliability

Scope:
- Verify email confirmation, callback handling, and redirect allow-list.
- Verify password recovery and account restoration end to end.
- Audit Supabase RLS, ownership predicates, grants, RPC execution rights, and user isolation.
- Verify session persistence, logout, account/device history, and cross-account isolation.

Acceptance:
- Real test-account signup, email confirmation, login, logout, password reset, and password update pass.
- Auth redirect configuration matches the deployed HTTPS origin.
- Every exposed user-data table has RLS and least-privilege grants.
- Cross-user read/write attempts are denied.
- No secret/service-role key is present in public assets.

## Stage 2 — Storage engine completion

Scope:
- Audit every LocalStorage read/write path and every state/report/onboarding mutation.
- Complete the asynchronous mutation boundary and domain-by-domain adapters.
- Complete IndexedDB repository/runtime integration, boot/hydration, atomic state+reports+onboarding commits, backup, and guarded migration.
- Prove no data loss, duplication, partial commit, or split-brain dual-store writes.

Acceptance:
- Every required financial mutation is durably committed before UI success is shown.
- Real-browser tests cover reload, interrupted writes, quota errors, private-mode/storage denial, multi-tab concurrency, and recovery.
- A cryptographically verified backup and exact post-migration read-back are recorded.
- Migration is idempotent, fail-closed, and rollback-tested.
- LocalStorage remains intact as rollback source until a separately approved retirement step.

## Stage 3 — Investment accuracy

Scope:
- Synchronize approved gold and silver price providers.
- Validate product identity, metal, product form, source date, timestamp, and per-gram normalization.
- Keep physical, digital, and reference/spot prices distinct.
- Validate user buy, provider sell/buyback, purity, weight, and portfolio valuation.
- Detect stale, missing, malformed, or unavailable provider data without inventing values.

Acceptance:
- Each displayed quote has traceable provider/product/source evidence and freshness state.
- No cross-metal, cross-provider, or physical/digital substitution contaminates wallet valuation.
- All calculations are covered by deterministic regression tests.
- Live provider failures degrade safely and preserve clearly labelled last-valid data.

## Stage 4 — Device and application testing

Scope:
- Test Android and iPhone.
- Test supported browsers and installed PWA.
- Test offline/online transitions and reconnect recovery.
- Exercise every interactive control, navigation path, form, export/import, and financial workflow.

Acceptance:
- Physical-device evidence is recorded for supported Android and iOS versions.
- Install, update, reload, offline shell, data persistence, and reconnect behavior pass.
- No critical navigation, accessibility, rendering, or interaction regressions remain.

## Stage 5 — Notification system

Scope:
- Configure VAPID keys and secure server-side storage.
- Implement push subscription lifecycle and permission handling.
- Implement server-side scheduling for due dates and reminders.
- Add bounded retry, deduplication, expiry handling, observability, and delivery monitoring.

Acceptance:
- Notifications are scheduled from authoritative server-side data and delivered only to the intended account/device.
- Permission denial, token rotation, expired subscriptions, retries, and duplicate prevention are tested.
- No private VAPID secret is embedded in browser assets.

## Stage 6 — Debt and receivables

Scope:
- Add liability and receivable ledgers.
- Add installment schedules and payment tracking.
- Add due dates, overdue states, and reminders.
- Integrate liabilities and receivables into net-worth and cash-flow analysis.

Acceptance:
- Debt principal, outstanding balance, paid installments, and due amounts reconcile.
- Receivables are distinguished from cash and confirmed assets.
- Net worth and reports correctly include liabilities and receivables without double counting.
- Existing wallet and transaction history remains unchanged.

## Stage 7 — Family Workspace

Scope:
- Reintroduce Family Workspace as an explicit product stage.
- Support invitations, membership lifecycle, and role-based access.
- Support family-level synchronization and multi-account collaboration.
- Preserve personal-account boundaries and make sharing explicit and revocable.

Acceptance:
- Owner/admin/editor/viewer permissions are enforced server-side, not only in UI.
- Invitations are single-use, expiring, securely hashed, and resistant to replay.
- Personal finance data is not shared unless explicitly selected and authorized.
- Member removal, ownership changes, revocation, and conflict handling are tested.
- Cross-family and cross-user isolation tests pass.

## Current evidence snapshot (2026-12-02)

| Stage | Evidence-backed status |
|---|---|
| 1 — Account security | **Partially verified.** Supabase project is healthy; six inspected public tables have RLS; owner-scoped policies are present. Hosted Auth URL/email settings and real account round-trips remain unverified. |
| 2 — Storage engine | **In progress; production cutover blocked.** IndexedDB components exist but are not integrated into production entrypoints. PR #14 audits cutover blockers; PR #15 fixes async flush settlement and has a successful GitHub Actions test job. Cloudflare preview for PR #15 reported failure. |
| 3 — Investment accuracy | **In progress.** Unified gold/silver provider catalogue, quote normalization, stale-data safeguards, and wallet valuation logic exist in source. Continue validating provider freshness and source-specific buy/sell/buyback behavior. |
| 4 — Device testing | **Partially verified.** Prior automated Android package tests passed, but physical iPhone/Android and browser/PWA acceptance remain outstanding. |
| 5 — Notifications | **Incomplete.** In-app/device notification foundations exist; VAPID, server scheduling, push delivery, retry, and monitoring require verification/implementation. |
| 6 — Debt and receivables | **Not implemented as a dedicated module.** Do not imply the existing bills module is a debt/receivable ledger. |
| 7 — Family Workspace | **Database foundations exist; product/client functionality is not currently active.** Existing family schema is retained. This roadmap now authorizes reintroduction through a separately reviewed implementation, preserving personal-data isolation. |

## Immediate execution order

1. Finish the Stage 1 external Auth configuration and real-account verification.
2. Continue Stage 2 from the mutation inventory and async persistence contract. Review PR #14 and PR #15, resolve the preview failure, and complete domain conversion plus real-browser storage verification before any cutover.
3. Only after Stage 2 acceptance, proceed through Stages 3–7 in order.
4. Keep a per-stage evidence log with test counts, exact commit/branch, database migration IDs, preview/production status, and unresolved external gates.

A stage is complete only when all its acceptance criteria have evidence and no critical blocker remains.

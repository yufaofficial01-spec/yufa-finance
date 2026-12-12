# YUFA Finance — 11-stage roadmap audit (engineering build 1.4.6)

> **HISTORICAL / SUPERSEDED:** This audit describes engineering build 1.4.6 and the earlier hosting/database state. Its `workers.dev` production target, deployment path and pending release statements must not be used for current work. The sole approved public application origin is `https://yufa-finance-access.pages.dev/` on the `main` branch; backend Workers, where required, are backend-only.

Audit basis: application build 1.4.3, Stage 1F-C8 engineering package, current cloud outbox and personal-account implementation, and live `yufa-finance-dev` Supabase project. Status distinguishes implemented code, live database changes, and external release gates.

## Global account authentication policy (applies to all 11 stages)

YUFA Finance account access is exclusively through YUFA email/password accounts. Google sign-in, Google OAuth, social-login buttons, Google identity SDKs/client IDs, and third-party social-auth flows are not part of the product and must not be reintroduced in any stage, UI, adapter, tests, deployment configuration, or current-product documentation. Preserve email confirmation, password recovery/update, one personal YUFA Finance account path, Supabase session persistence, and all finance data features. Family account/workspace features are excluded from the current product. Historical release notes may mention superseded designs only when clearly labeled as historical.

| Stage | Scope | Current status |
|---|---|---|
| 1 | Financial engine, calculations, CRUD regression | **VERIFIED SUCCESS (2026-11-29):** Chromium runtime suites Stage 5–7 passed 62/62 (21 engine, 18 wallet CRUD, 23 transaction CRUD). Evidence: `docs/STAGE1_FINANCIAL_ENGINE_VERIFICATION_2026-11-29.md`. |
| 2 | Schema/versioning, personal-owner schema/versioning model | **VERIFIED SUCCESS (2026-11-29):** 5/5 YUFA tables have RLS, 17 policies, owner isolation verified for two users, family role/invitation schema validated, and PostgreSQL migration-owner default grants hardened. Evidence: `docs/STAGE2_DATA_ARCHITECTURE_VERIFICATION_2026-11-29.md`. |
| 3 | Supabase Auth | **IN PROGRESS:** YUFA first-party email/password only. Google OAuth UI, handlers, adapter method, and styles are absent from the current application source. Service-worker shell cache is v9 to invalidate stale login assets. User confirmed password-reset email arrived; reset-link callback, password update, and sign-in with the new password still require end-to-end confirmation. |
| 4 | Cloud sync, conflicts, retry, status | Revision-guarded cloud writes, bounded retries, explicit baseline confirmation and durable per-account IndexedDB outbox are implemented. Outbox replays on reconnect/sign-in; ambiguous commits are reconciled and revision conflicts are preserved, not overwritten. |
| 5 | Offline-first | Local app persistence remains active; failed full-state cloud snapshots are stored durably per user and replayed when online. Full transactional IndexedDB migration of the entire app state is intentionally not activated until its migration/rollback is validated against real user data. |
| 6 | Safe migration, no loss/duplication | Read-only migration preflight and verified three-part backup retained. No destructive cutover is performed. |
| 7 | Family/shared finance and roles | **REMOVED FROM PRODUCT SCOPE (2026-11-29):** family UI, invitation/member flows, and family client adapter methods are removed. Existing legacy database migrations/data are retained untouched and are not exposed by the current application client. |
| 8 | Notifications and bills | Existing bills and in-app/device notification foundations retained. Server-scheduled Web Push delivery and VAPID configuration are not included; this requires delivery credentials and deployment secrets. |
| 9 | PWA and distribution | Manifest, icons, offline shell, service-worker cache v9 and durable outbox asset caching are present. Install/offline behavior still requires real iOS/Android browser validation. |
| 10 | Security and QA | Personal-owner RLS remains enabled. Legacy family schema remains untouched and is not used by the current application client. Leaked Password Protection is an owner-approved exception (2026-12-01) and is intentionally skipped on the current Supabase Free plan; other security and QA checks remain required. |
| 11 | Production release | Cloudflare target confirmed as `yufa-finance`; workers.dev account subdomain is enabled. Candidate ZIP is not yet deployed. Custom domain, live app smoke test, monitoring/alerts and final device acceptance remain release gates. |

## Changes in engineering build 1.3.1

- Added `storage/cloud-outbox.js`, a durable IndexedDB outbox keyed by Supabase user ID. It stores only the latest full-state snapshot for each account and never mixes accounts.
- Integrated queue-on-offline/transient failure, reconnect replay, pending status, exact-payload reconciliation after ambiguous commits, and conflict preservation into the cloud adapter.
- Earlier engineering builds included family workspace UI and adapter methods; these are removed from product scope in 1.4.6.
- Added additive Supabase migrations for family spaces, members, shared data, role-based RLS, one-time invitation hashes, secure acceptance RPC, foreign-key indexes, restricted column grants and server-controlled revision/editor stamps.
- Applied those migrations to the connected `yufa-finance-dev` project. Existing personal finance rows were not deleted, reset, or rewritten.
- Bumped service-worker cache to v2 and included the outbox module in the offline shell.
- Rebuilt the extracted main inline script from the actual HTML entrypoint before syntax verification; the older extracted `.inline-script-1.js` had been stale/truncated and was replaced with the current script body.

## Verification

- All included Node test suites: **170 assertions passed**.
- All external JS modules, service worker, and the extracted main inline application script pass `node --check`.
- ZIP packaging and file integrity are checked in the release build.
- Live Supabase verification: four family tables have RLS enabled with 14 family policies in total; helper/RPC execution grants were inspected. Security advisor returns one warning: leaked-password protection disabled. Performance advisor now returns informational unused-index notices for newly created family indexes; the foreign-key coverage findings were addressed.

## Remaining external release gates

1. Enable leaked-password protection in Supabase Auth settings (Auth dashboard setting, not a SQL change).
2. Configure the exact deployed HTTPS origin as Supabase Auth Site URL and allowed redirect URL.
3. Upload the static asset contents to Cloudflare Worker `yufa-finance` (not `yufa-finance1`). The Cloudflare connector can inspect/manage deployment metadata but cannot read local ZIP bytes from the build container for multipart asset transfer.
4. After deployment, run authenticated browser tests for self-registration, email confirmation, login, password reset/update, personal save/restore, conflict behavior, offline/reconnect replay and PWA install on target devices.
5. Add a custom domain and production monitoring if desired. Web Push requires VAPID keys and a server-side delivery/scheduling path; no secrets are embedded in the browser bundle.

No production Worker was overwritten by this build. No personal finance data was migrated or reset.


## 1.3.1 continuity patch

Manual cloud save now preserves the user's Auto Sync preference: cancel leaves it untouched; confirmed save pauses background sync to avoid revision races and revalidates/re-enables it automatically after success. If the baseline cannot be verified, Auto Sync stays disabled to protect data.


## Dashboard usability follow-up — 1.4.7
Beranda now provides direct quick access to Dompet, Transaksi, Impian, Anggaran, Tagihan, Laporan, Kategori, and Analisis. Existing calculations and financial records are unchanged. Dedicated debt/receivable tracking remains outside the current app scope.


## Menu-only navigation correction — 1.4.8
Beranda restored to its original layout. The six-item Menu page is the sole location for the requested feature navigation: Dompet, Impian, Anggaran, Tagihan Rutin, Laporan, Kategori. Each item routes to its existing page/tab.


## Menu-only navigation correction — 1.4.8
Beranda restored to its original layout. The six-item Menu page is the sole location for the requested feature navigation: Dompet, Impian, Anggaran, Tagihan, Laporan, Kategori. Each item routes to its existing page/tab.

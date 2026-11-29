# QA Report — YUFA Finance engineering build 1.4.3

## Automated checks

- Re-ran all 22 unique Node test scripts after Stage 1F-C8 was added: **22/22 test files passed; 29/29 Node subtests passed**.
- The new `tests/stage1f-c8-async-boot.test.cjs` suite passed **8/8** checks covering IndexedDB preference, concurrent boot coalescing, validated LocalStorage fallback, fail-closed behavior when both stores are invalid, retry after failure, non-destructive boot, hydration pending/ready boundary, hydration coalescing, and retry after hydration failure.
- `node --check` passed for all `cloud/*.js`, `storage/*.js`, and `service-worker.js`.
- All 3 inline JavaScript blocks in each production HTML entrypoint passed `node --check`.
- `index.html` and `YUFA_Finance.html` remain byte-identical.
- ZIP integrity and SHA-256 are recorded in the accompanying release manifest.

## Live infrastructure checks

- Supabase project `yufa-finance-dev` (`hepnfyfyxjytwvwmwbqo`) reports `ACTIVE_HEALTHY`.
- Eight migrations are recorded. Five YUFA tables have RLS enabled; 17 RLS policies were inspected.
- `public.yufa_family_accept_invitation(text)` is SECURITY INVOKER; `anon` execution is false and `authenticated` execution is true. The private SECURITY DEFINER implementation is not exposed to anon.
- Security Advisor: one warning remains, leaked-password protection disabled.
- Performance Advisor: six informational unused-index findings; do not remove without workload evidence.
- Cloudflare Worker `yufa-finance` has an active 100% deployment (ID `01f2646c-d63e-4faa-9ae5-9acb050b6e58`, version `ea315c0f-291f-4723-b300-5df5fd8e16c3`). The served HTML could not be fetched from this execution environment, so matching the deployed asset to this package is not proven.

## Not verified

- Real user login, password reset, multi-account family invitation, and cloud save/restore in authenticated browsers.
- Physical-device PWA installation and background/offline behavior.
- Web Push delivery, scheduled reminders, monitoring, and production browser smoke tests.
- IndexedDB remains intentionally not activated: synchronous load/save, immediate mutations, autosave, reset, reports, and onboarding still require coordinated async conversion and browser recovery tests.
- No production data reset, destructive migration, or Cloudflare deployment was performed.

## Release decision

This is an engineering/audit package, not a production release. The existing Cloudflare Worker remains active and was not replaced. Stage 1F-C8 adds contract verification only; the production boot and mutation boundary remain synchronous.


## Stage 1 — Financial Engine browser verification (2026-11-29)

- Chromium 144.0.7559.96 executed the production inline application script and existing test runners.
- Stage 5 Financial Engine: 21/21; Stage 6 Wallet CRUD: 18/18; Stage 7 Transaction CRUD: 23/23. Total 62/62 passed, 0 failed.
- Detailed scope and evidence: `docs/STAGE1_FINANCIAL_ENGINE_VERIFICATION_2026-11-29.md` and `evidence/STAGE1_FINANCIAL_ENGINE_BROWSER_RESULTS.txt`.
- Separate later-stage failures remain open and are not included in the Stage 1 pass count.
\n\n## Stage 2 — Data Architecture & Schema (2026-11-29)\n\n- Five YUFA public tables have RLS enabled and 17 policies were inspected.\n- Two authenticated subjects each saw exactly one own personal-data row in rolled-back isolation tests.\n- Applied migration `20261129044535_harden_yufa_public_default_privileges`: removed anonymous grants and unnecessary non-DML privileges; hardened defaults for the `postgres` migration owner. Existing authenticated CRUD grants and RLS policies remain.\n- Data counts unchanged: 2 personal rows and 0 family rows. No finance rows were modified.\n- Browser state/schema suite: 37/37; dedicated Stage 2 assertions: 8/8; full Node suite: 29/29.\n- See `docs/STAGE2_DATA_ARCHITECTURE_VERIFICATION_2026-11-29.md` and `evidence/STAGE2_DATA_ARCHITECTURE_RESULTS.txt`. The internal `supabase_admin` default ACL was not alterable from the connected `postgres` role; family invitation E2E remains Stage 7.\n

## Stage 3 — Authentication recovery code fix (2026-11-29)

- Added a complete password-recovery completion path: `PASSWORD_RECOVERY` event, confirmed new password, `auth.updateUser`, and a gate that keeps the app closed until the update succeeds.
- Deferred session reads until after the synchronous Supabase Auth callback returns.
- Bumped service-worker shell cache to v7.
- Auth recovery tests: 12/12; Chromium recovery workflow: 5/5; full Node suite: 30/30 across 23 files.
- Stage 3 is not yet verified: live redirect allow-list, email delivery, and real email/password account round-trips remain untested. No live user, email, or Auth configuration was changed.


## 1.4.4 auth-provider removal — 2026-11-29

- Removed third-party Google sign-in from the login UI and Supabase client adapter.
- Kept first-party YUFA email/password signup, sign-in, email confirmation, password recovery, account sessions, and cloud sync.
- Full Node suite: 30/30 tests passed after the removal.
- Hosted Supabase Google provider toggle was not changed; the connected project interface does not expose that Auth dashboard setting. The app no longer calls any third-party OAuth provider.
- No users, account credentials, finance data, database schema, or deployed Worker were modified.

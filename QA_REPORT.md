# QA Report — YUFA Finance engineering build 1.4.3

## Automated checks

- Re-ran all 21 unique Node test scripts after Stage 1F-C8 was added: **21/21 test files passed; 28/28 Node subtests passed**.
- The new `tests/stage1f-c8-async-boot.test.cjs` suite passed **8/8** checks covering IndexedDB preference, concurrent boot coalescing, validated LocalStorage fallback, fail-closed behavior when both stores are invalid, retry after failure, non-destructive boot, hydration pending/ready boundary, hydration coalescing, and retry after hydration failure.
- `node --check` passed for all `cloud/*.js`, `storage/*.js`, and `service-worker.js`.
- All 3 inline JavaScript blocks in each production HTML entrypoint passed `node --check`.
- `index.html` and `YUFA_Finance.html` remain byte-identical.
- ZIP integrity and SHA-256 are recorded in the accompanying release manifest.

## Live infrastructure checks

- Supabase project `yufa-finance-dev` (`hepnfyfyxjytwvwmwbqo`) reports `ACTIVE_HEALTHY`.
- Seven migrations are recorded. Five YUFA tables have RLS enabled; 17 RLS policies were inspected.
- `public.yufa_family_accept_invitation(text)` is SECURITY INVOKER; `anon` execution is false and `authenticated` execution is true. The private SECURITY DEFINER implementation is not exposed to anon.
- Security Advisor: one warning remains, leaked-password protection disabled.
- Performance Advisor: six informational unused-index findings; do not remove without workload evidence.
- Cloudflare Worker `yufa-finance` has an active 100% deployment (ID `01f2646c-d63e-4faa-9ae5-9acb050b6e58`, version `ea315c0f-291f-4723-b300-5df5fd8e16c3`). The served HTML could not be fetched from this execution environment, so matching the deployed asset to this package is not proven.

## Not verified

- Real user login, password reset, Google OAuth, multi-account family invitation, and cloud save/restore in authenticated browsers.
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

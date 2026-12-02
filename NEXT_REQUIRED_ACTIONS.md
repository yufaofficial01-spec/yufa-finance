> **Status note (2026-12-02):** This file contains historical roadmap/release notes that may include superseded versions or stage descriptions. The authoritative current audit, verified remediation status, blockers, and release gates are maintained in [docs/PRODUCTION_READINESS_AND_REMEDIATION_2026-12-02.md](docs/PRODUCTION_READINESS_AND_REMEDIATION_2026-12-02.md). Review that ledger before acting on older instructions.

# Next Required Actions — YUFA Finance 1.4.5

**Global authentication rule (all 11 stages):** YUFA Finance uses first-party One personal YUFA Finance email/password account only. First-time users self-register; existing users sign in; password recovery/update remains enabled. Family accounts/workspaces and all external/social login paths are removed from the app. Preserve email confirmation, Supabase sessions, cloud sync, and all finance data/features. Legacy family database schema/data remain untouched. Service-worker shell cache is v10.

Sequential execution status: **Stage 1 VERIFIED SUCCESS; Stage 2 VERIFIED SUCCESS; Stage 3 IN PROGRESS. Stage 4 must not start until Stage 3 is verified.**

**Global authentication rule (all 11 stages):** YUFA Finance uses first-party YUFA email/password accounts only. Do not add Google OAuth, Google sign-in buttons, Google identity SDKs, Google client IDs, or third-party social-login flows to the UI, adapter, tests, deployment configuration, or roadmap. Preserve email confirmation, password recovery/update, personal/family account paths, and Supabase sessions. The app shell cache was bumped to v9 to invalidate stale login assets.

1. **Finish Stage 3 — Authentication:** verify Supabase Site URL and allowed redirect URLs for the deployed origin; confirm email confirmation and reset templates/SMTP delivery; run real test-account signup/confirmation, sign-in, sign-out, and password reset/update. User confirmed that the reset email arrives; reset-link callback, password update, and login with the new password remain to be verified. The code-level password-recovery bug is fixed; 23 test files and 30 tests pass. Hosted Auth configuration and real account round-trips remain external gates. See `docs/STAGE3_AUTH_EXTERNAL_CONFIGURATION_GATE_2026-11-29.md`.
2. **Stage 4 — Cloud Sync:** after Stage 3 passes, verify authenticated save/read, optimistic revision conflicts, ambiguous-commit reconciliation, bounded retries, per-account outbox isolation, and two-device convergence.
3. **Stage 5 — Offline-First:** complete the async mutation boundary, boot/hydration integration, and real-browser quota/abort/reload/tab-concurrency tests before any IndexedDB cutover.
4. **Stage 6 — Safe Migration:** verify real legacy-data backup, migration, read-back, rollback, and recovery without deleting the legacy source.
5. **Stage 7 — Family Features:** removed from current product scope; no family UI or client API remains. Do not drop legacy database tables/data in this release.
6. **Stage 8 — Notifications:** verify in-app reminders and bills; document VAPID/server scheduling requirements before claiming Web Push delivery.
7. **Stage 9 — PWA:** verify install, offline shell, update lifecycle, and storage behavior on supported physical devices.
8. **Stage 10 — Security & QA:** record the owner-approved Leaked Password Protection exception (skip on the current Supabase Free plan; do not upgrade or block the roadmap on this item), run security/performance advisors, browser regression, and authorization tests.
9. **Stage 11 — Production Release:** prove exact source/build provenance, deploy only after all prior stages pass, and run production smoke tests.

Do not skip stages or activate IndexedDB/deploy prematurely. Preserve all personal finance rows and legacy backups.


Dashboard 1.4.7 follow-up: verify all eight Beranda shortcuts route to their matching existing pages and confirm the wallet/bill shortcuts no longer use stale render paths. Dedicated debt/receivable feature is not implemented and must not be implied as available.


1.4.8 UI scope: keep Beranda unchanged/original; only the Menu page contains six requested feature links in order. Validate each destination after deployment.


1.4.8 UI scope: keep Beranda unchanged/original; only the Menu page contains six requested feature links in order. Validate each destination after deployment.

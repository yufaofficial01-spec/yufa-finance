# Next Required Actions — YUFA Finance 1.4.3

Sequential execution status: **Stage 1 VERIFIED SUCCESS; Stage 2 VERIFIED SUCCESS; 2/11 complete. Stage 3 is next.**

1. **Stage 3 — Authentication:** verify Supabase Auth configuration, registration, email confirmation, sign-in, sign-out, password recovery, session persistence/refresh, and Google OAuth redirect/provider settings. Separate code-path tests from real-provider acceptance.
2. **Stage 4 — Cloud Sync:** verify authenticated save/read, optimistic revision conflicts, ambiguous-commit reconciliation, bounded retries, per-account outbox isolation, and two-device convergence.
3. **Stage 5 — Offline-First:** complete the async mutation boundary, boot/hydration integration, and real-browser quota/abort/reload/tab-concurrency tests before any IndexedDB cutover.
4. **Stage 6 — Safe Migration:** verify real legacy-data backup, migration, read-back, rollback, and recovery without deleting the legacy source.
5. **Stage 7 — Family Features:** run real multi-account invitation acceptance, owner/admin/editor/viewer authorization, member changes, and shared-snapshot revision-conflict tests.
6. **Stage 8 — Notifications:** verify in-app reminders and bills; document VAPID/server scheduling requirements before claiming Web Push delivery.
7. **Stage 9 — PWA:** verify install, offline shell, update lifecycle, and storage behavior on supported physical devices.
8. **Stage 10 — Security & QA:** resolve leaked-password protection warning, run security/performance advisors, browser regression, and authorization tests.
9. **Stage 11 — Production Release:** prove exact source/build provenance, deploy only after all prior stages pass, and run production smoke tests.

Do not skip stages or activate IndexedDB/deploy prematurely. Preserve all personal finance rows and legacy backups.

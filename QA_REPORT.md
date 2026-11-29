# QA Report — YUFA Finance engineering build 1.4.1

## Automated checks

- Node test suites: 230+ assertions passed across 16 unique test scripts, including 30 navigation/auth assertions and 20 wallet UI assertions.
- `node --check` passed for all `cloud/*.js`, `storage/*.js`, `service-worker.js`, and the current main inline application script extracted from `index.html`.
- Outbox tests cover per-user isolation, durable put/get/remove, status marking, validation and conflict-safe replay behavior.
- Family package tests cover RLS migration presence, role constraints, hashed one-time invites, optimistic revisions, secure adapter API and UI integration.
- PWA package tests cover manifest, icons, service-worker registration, cache v2 and outbox shell asset.

## Live Supabase checks

- Project: `yufa-finance-dev`.
- Family tables: `yufa_family_spaces`, `yufa_family_members`, `yufa_family_data`, `yufa_family_invitations`.
- RLS enabled on all four family tables; policy counts: 4, 4, 4, and 2 respectively.
- Invitation acceptance uses a SECURITY INVOKER public wrapper and a private SECURITY DEFINER implementation; anon execution is revoked.
- Family workspace owner and member identity columns are not client-updatable; family data revision and `updated_by` are stamped by a database trigger.
- Existing personal table and data remain separate.
- Security advisor: one warning remains, leaked-password protection disabled.
- Performance advisor: no remaining unindexed-FK finding; informational unused-index notices remain because the new family tables are not yet populated/queried in normal usage.

## Not proven by these checks

- Real user login, password reset, Google OAuth, family invitation exchange between two real accounts, and cloud save/restore in the user's authenticated browser.
- iOS/Android PWA installation and background/offline behavior on physical devices.
- Web Push delivery, scheduled reminders, custom domain, production monitoring and live Cloudflare deployment.

No personal data was deleted, reset, or migrated. The 1.3.1 continuity-fix package is a new candidate and has not yet been deployed to the production Worker.

## Auto Sync continuity regression fix (1.3.1)

- Manual-save confirmation cancellation no longer stops an already active Auto Sync session.
- When manual save is confirmed, Auto Sync is paused to avoid concurrent revision writes, then revalidated against the saved cloud baseline and automatically re-enabled.
- If the manual operation cannot be reconciled, Auto Sync remains disabled as a safety measure.
- Added regression assertions for cancel-preservation and post-save reactivation.
- Full included Node test suite rerun: 170/170 assertions passed. This remains package-level verification, not a live browser end-to-end proof.


## Auto Sync continuity follow-up (1.3.2)

- Added conflict reconciliation: if a revision conflict is returned but the complete local payload already matches the cloud payload, the client adopts the latest cloud revision and keeps Auto Sync enabled.
- Transient/network failures no longer disable Auto Sync; local data remains intact and the UI reports a retry-needed state.
- Genuine content mismatch still pauses Auto Sync to prevent overwriting newer cloud data.
- Added two static regression assertions for these branches. These checks do not replace live multi-tab/multi-device browser testing.


## Auto Sync initial alignment follow-up (1.3.3)

- Root cause addressed: the prior checkbox-only activation path rejected any different local/cloud payload and offered no safe initial alignment flow.
- Added a dedicated device-source alignment action. It creates a combined JSON backup of the local and prior cloud snapshots before the user confirms a cloud replacement.
- Cloud writes use the revision observed immediately before the write; a revision conflict aborts rather than retrying over a newer cloud version.
- The saved payload is fetched back and compared with the exact local snapshot before Auto Sync is enabled. If local data changes during the operation, Auto Sync remains off and the user is told to repeat alignment.
- A pending offline outbox snapshot is preserved in the combined backup and cleared only after explicit confirmation, preventing stale replay.
- Full included Node test suite rerun: 180 assertions passed; JavaScript syntax checks pass.
- Not proven: authenticated browser/device execution, successful file download behavior on iOS Safari, actual per-account Supabase alignment, and Cloudflare deployment. No Supabase data was modified by this engineering work.


## Navigation and account entry redesign (1.4.0)

- Added a login-first entry layer with email/password and Google OAuth. Local-only continuation is retained as an explicit offline path.
- Account logout is placed in Settings; cloud sync and family workspace tools are reparented into the Settings account section after login.
- Removed the visible Auto Sync checkbox. Automatic sync is enabled after login when local and cloud payload fingerprints already match; an empty cloud account is seeded from the local device when no offline write is pending. A mismatch still requires the explicit backup-and-confirm alignment action.
- Replaced the five bottom destinations with Beranda, Transaksi, Menu, Analisis, and Pengaturan. The center Menu routes to Dompet, Impian, Anggaran, Tagihan Rutin, Laporan, and Kategori.
- Converted application settings into expandable sections. Existing financial data schema, storage keys, calculations, and Supabase migrations were not changed.
- Added 30 package-level regression assertions for the new navigation and account flow. All included Node test scripts pass.
- Not proven: actual login/OAuth and sync in the user's authenticated browser, visual acceptance on iPhone/Android, and Cloudflare deployment.


## Wallet selection and color-label polish (1.4.1)

- Smart Paste > Edit Draft Transaction now renders wallet choices as selectable wallet cards using the same wallet type metadata, icon, identity color, and display name as Wallet Management. The stable wallet ID remains the persisted reference.
- Add/Edit Wallet now presents eight human-readable color names with visible color swatches and brief descriptions instead of raw hex values. A previously saved custom hex color is preserved and remains selectable.
- Updated the service-worker shell cache to v4.
- Added 20 regression assertions for wallet labels, visual identity metadata, color names, swatches, and stable-ID persistence. All 230+ assertions across 16 unique Node test scripts pass; HTML entry points are byte-identical and inline JavaScript syntax check passes.
- Not proven: live browser interaction on iOS/Android and deployment to Cloudflare. No financial records or Supabase schemas were modified.

## 1.4.2 Blue & Playful Visual Refresh (2026-11-29)

- Updated the dark theme to a midnight-blue base with electric-blue active states and restrained cyan/blue ambient gradients.
- Updated the light theme to a soft sky-blue base with white cards and blue-tinted elevated surfaces.
- Kept the existing light/dark theme toggle and persisted `appState.ui.theme` behavior intact.
- Updated auth panel accents, browser theme color, PWA manifest colors, and service-worker cache to `yufa-finance-shell-v5`.
- Added `tests/blue-theme-package.test.cjs` with 20 assertions.
- All 17 CJS tests passed (250+ assertions); all 3 inline JavaScript blocks passed `node --check`; both HTML entrypoints are byte-identical.
- No Supabase schema, account, or financial data was changed.
- Visual QA on a live browser/device and Cloudflare deployment remain outstanding.


## 1.4.3 local revision — 2026-11-29

### Changes
- Replaced the initial login form with exactly three choices: Akun Pribadi, Akun Keluarga, and Masuk dengan Google. Email/password fields appear after a personal/family choice.
- Removed the fourth local-only login button. Local financial data and browser storage were not cleared.
- Logout returns the auth panel to the initial three-choice screen.
- Added a Keluarga tile in Menu that opens the existing account/family tools section in Settings.
- App version bumped to 1.4.3; PWA shell cache bumped to v6.

### Verification
- Node test suites: 10/10 pass, including the new login/menu/family suite.
- JavaScript syntax checks: all cloud/storage modules, service worker, and three inline scripts pass.
- HTML entry points: byte-identical.
- ZIP archive integrity: to be verified after packaging.

### Not verified
- Live email/password and Google OAuth login, logout in a signed-in browser, and family invitation acceptance between real accounts.
- Physical-device PWA behavior and post-deployment smoke test.
- Sentry monitoring, because no Sentry connector is available in this session.
- GitHub push/PR, because the connected account exposes no repositories.
- No Supabase schema, RLS, or production data changes were made.

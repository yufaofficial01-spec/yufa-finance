## 1.4.28 — Raise bottom navigation dock slightly (2026-12-20)
- The whole bottom navigation dock (Beranda through Pengaturan) is raised slightly off the phone's bottom edge: a specific `#app-bottom-nav.yufa-nav-bar` rule in `cloud/liquid-glass.css` sets `bottom: calc(16px + env(safe-area-inset-bottom))` with `padding-bottom: 6px`, winning the cascade over the `bottom-0` utility and `.safe-bottom` class on the nav markup (the previous intended 12px offset lost the cascade, so the dock sat flush against the bottom edge/home indicator). Button sizes, icons, labels, the sliding indicator, and colours are unchanged; the existing `.main-bottom-space` clearance already covers the raised dock.
- Bump `APP_VERSION` to 1.4.28 and the PWA shell cache to v72 so installed clients receive the fix.

## 1.4.27 — Fix clipped centre Menu dock button (2026-12-20)
- The centre "Menu" bottom-navigation button no longer clips: its icon circle is now a proportional 32px inside the dock (previously a raised 54px circle with -24px top margin that made the button taller than the dock track, so the active sliding indicator merged with the circle into a clipped oval). Nav buttons are locked to the 54px dock height, the indicator stays within the dock, and the icon plus "Menu" label render fully. Nothing else in the UI is changed.
- Bump `APP_VERSION` to 1.4.27 and the PWA shell cache to v71 so installed clients receive the fix.

## 1.4.26 — UI/UX Pro Max liquid-glass parity with the approved preview (2026-12-20)
- Fix the root cause of the preview/production UI gap: `cloud/liquid-glass.css` is now loaded after the inline `<style>` in `index.html` so the glass layer wins the cascade, and the modal panel (`#yufa-modal-panel`) and dashboard hero are included in the glass surfaces.
- Match the approved preview design language: clear glass (white alpha 0.05-0.11) over the navy #0B2D6B gradient with drifting colour blobs, prismatic conic edge, 155deg surface shine, 26-32px card radius, pill buttons with shine sweep + touch ripple + spring press (scale 0.965), floating-label login inputs (58px, cyan focus glow, error shake), floating pill dock with a sliding white indicator and raised centre action, staggered card/tile entrances, 0.42s screen transitions, spring sheet/modal, and pill toasts. "Masuk dengan Google" remains on the login screen with its loading state; the OAuth flow is unchanged.
- Apply UI UX Pro Max standards (nextlevelbuilder/ui-ux-pro-max-skill, MIT): touch targets >=44px, tabular numerals for financial figures, visible 3px focus ring, 4/8pt spacing and one radius scale, transform/opacity-only animation, and honoured `prefers-reduced-motion` / `prefers-reduced-transparency` plus a no-`backdrop-filter` fallback. No financial logic, database schema, data, secret, or auth logic is changed.
- Bump `APP_VERSION` to 1.4.26 and the PWA shell cache to v70 so installed clients receive the new UI.

## 1.4.25 — Liquid Glass clear-glass UI and Google sign-in restored (2026-12-20)
- Add a clear liquid-glass theme layer (`cloud/liquid-glass.css` + `cloud/liquid-glass.js`): transparent clear-glass cards, header, floating pill bottom navigation, modal/menu tiles and inputs over a navy gradient with soft colour blobs; button press/hover/focus micro-interactions and gentle staggered card entrances. Honours light/dark themes, `prefers-reduced-motion`, `prefers-reduced-transparency`, and a no-`backdrop-filter` fallback. Financial text contrast is preserved; no financial logic, database schema, or data is changed.
- Restore the "Masuk dengan Google" button on the login screen (removed in 1.4.4) with a divider, official G logo, loading state, and friendly Indonesian error handling. The Supabase adapter again exposes `signInWithGoogle` via `signInWithOAuth({ provider: 'google' })` redirecting back to the current origin/path. Google sign-in still requires the Google provider to be enabled in the Supabase Dashboard (Authentication → Providers → Google) with an allow-listed redirect URL; if it is not enabled, users see a friendly message and can still sign in with email/password.
- Bump `APP_VERSION` to 1.4.25 and the PWA shell cache to v69 so installed clients receive the new UI.

## 1.4.23 — International preferences, SFA language, and currency navigation (2026-12-13)
- Extend IANA time-zone search with city, country, Indonesian, English, and Arabic aliases without changing canonical zone IDs.
- Preserve saved manual time-zone preferences on empty searches; require a valid explicit result before saving.
- Add opt-in country recommendations for city, time zone, and local currency; the user must apply each recommendation.
- Move Currency Exchange to its own Menu tile and remove the duplicate converter from International Preferences. Keep the existing currency core, cache, and rate provenance.
- Localize SFA greeting, receipt clarification instruction, and user-facing AI provider errors according to authenticated account language.
- Separate Profile and Account Security settings, preserve Supabase flows and device/session tools, and confirm sign-out.
- Keep account base currency locked when financial records exist. No production database or financial data migration is performed.

## 1.4.21.5 — Re-enable Auto Sync after authoritative backup (2026-12-03)
- After a user-approved device-to-cloud backup is written and read-back verified, always re-enable Auto Sync on that device, even if Auto Sync was disabled before the backup because its local snapshot differed from cloud.
- This lets the explicitly selected source device continue publishing subsequent edits after its initial cloud baseline is established.
- Preserve the verified local safety backup, revision guard, pending-outbox protection, and cloud read-back verification.

## 1.4.21.4 — Faster cross-device refresh (2026-12-03)
- Run an immediate remote snapshot check after Auto Sync establishes its Realtime subscription.
- Reduce the polling fallback from 15 seconds to 5 seconds while the app is active.
- Trigger a remote refresh when the app returns to the foreground, receives focus, or is restored from the back-forward cache.
- Remove all added lifecycle listeners when Auto Sync stops to avoid duplicate handlers.
- Keep cloud revision checks and local-pending conflict protection; no blind overwrite of local edits.

## 1.4.21.3 — Auto Sync transient retry continuity (2026-12-03)
- Keep a changed local snapshot pending when a cloud save fails transiently instead of clearing the pending flag and waiting for another user edit.
- Retry automatically with bounded backoff (1 s, 2.5 s, 5 s, 10 s); after the bounded attempts, preserve the pending state and wait for reconnect or a subsequent local change.
- Reset retry backoff after a confirmed save or reconnect. Preserve revision-conflict reconciliation and never overwrite a genuinely different cloud snapshot automatically.
- Added regression assertions for pending-state retention and retry scheduling.

## 1.4.21.2 — Unified Market Catalog & Lifetime Financial Health (2026-12-01)
- Calendar month headers now list every Hijri month intersecting the selected Gregorian month (for example, Ramadan – Syawal 1448 H); the existing Menu back control survives month re-renders.
- Gold and silver share one provider/product catalogue across the market page and wallet editor. Digital, physical, and spot/reference entries are identified consistently; the separate spot cards and the apply-price action are removed.
- Added best-effort, fixed-origin public page adapters for IndoGold, ANTAM Logam Mulia, ShariaCoin, iBank BPRS Attaqwa, Treasury, and Harga-Emas.org, alongside Galeri24 and Gold-API spot references.
- All displayed market values are normalized to IDR/gram. Physical bar values derived from larger weights retain their reference weight; invalid, zero, non-per-gram, or unavailable source values are not fabricated.
- Market cards distinguish user buy price, user sell/buyback price, and non-transactional spot/aggregator references. Source publication date and fetch timestamp remain separate.
- Wallet valuation uses the exact selected provider/product sell-back quote when it is current. It no longer silently substitutes another provider's spot quote; manual wallet price remains an explicit override.
- Market data refreshes after reconnect, when stale on app entry/foreground, and on a five-minute foreground interval. Upstream edge caching is bounded; this does not imply upstream prices themselves update every five minutes.
- Financial Health now assesses lifetime recorded cashflow, current-period budget use, and active bill status. The dashboard adds full-history totals, asset allocation, lifetime expense composition, and active-bill summary.
- Preserved the existing finance data schema and unrelated feature modules. The PWA shell cache is bumped to v48.

## 1.4.21.1 — Automatic Hijri Calendar Refinement (2026-12-01)
- Removed all manual Hijri date correction controls and persisted offset usage.
- Fixed Hijri formatting to Asia/Jakarta and clarified that dates are automatic Umm al-Qura estimates, not LF PBNU official announcements.

## 1.4.21 — Calendar & Investment Refinements (2026-12-01)
- Added Calendar as the eighth Menu tile, with Gregorian month navigation, Hijri estimate, Javanese pasaran, personal agenda create/edit/delete, and a monthly list of selected national/international observances.
- Uses an automatic Umm al-Qura Hijri estimate with Asia/Jakarta timezone; removed manual date-adjustment controls. The estimate may differ from Indonesian rukyat-based announcements.
- Improved the investment wallet form spacing and hierarchy; the metal selector now contains only Gold and Silver.
- Moved manual current-price entry into each investment wallet. Editing a wallet changes the manual quote; clearing the field removes the override and returns valuation to the automatic quote.
- Added unrealized gain/loss amount and percentage based on the recorded average purchase price per gram and the current valuation.
- Product price cards now require an explicit 1 g source row; larger-weight product rows are not silently converted or presented as a 1 g source quote.
- Synced standalone HTML, PWA cache, web deployment, Android packaging, and regression tests.
- Limitations: the Hijri estimate is not an official NU Online/LF PBNU data feed. Spot silver is not a retail sell/buyback quote, and third-party digital gold/silver quotes are not fabricated where a verified public provider feed is unavailable.

## 1.4.20 — Gold & Silver Investment Tracking (2026-12-01)
- Added an Investments page to the main Menu and gold/silver subtypes to Investment wallets.
- Added gram weight, purity, product identity, and optional average purchase price per gram for metal holdings.
- Included metal holdings in net-worth and total-asset calculations using spot IDR/gram quotes adjusted for purity.
- Added a fixed-origin Cloudflare Worker proxy for XAU/XAG spot prices and USD/IDR conversion; live quote requests bypass service-worker cache and refresh on a local-day basis while the app is foregrounded.
- Added daily product price ingestion from Galeri24's published tables, including retail and buyback prices, effective IDR/gram normalization, source dates, and product reference weights.
- Gold wallet valuation now uses the selected product buyback price when available, falling back to global spot if that product has no buyback quote; silver remains spot-valued by purity.
- Added the Pusat Update & Sync Harga UI with Auto-Sync, manual reference entries, source timestamps, and a product-to-wallet apply action.
- Added a neutral provisional Financial Health score of 50/100 when no measurable indicators are available; the UI identifies it as an initial score rather than a measured assessment.
- Brand labels and product prices follow the published Galeri24 catalogue where available; this is a retailer price list, not a direct manufacturer quote. Silver remains a global spot reference unless a separate verified physical-product feed is available.
- Added automated regression tests and investment data-source documentation.

## 1.4.7 — Dashboard quick access (2026-11-29)
- Added a direct Beranda quick-access grid for wallets, transactions, dreams, budgets, recurring bills, reports, categories, and analysis.
- Dashboard shortcuts now use the central page router; wallet and bill shortcuts no longer route to stale/incorrect render targets.
- Existing dashboard financial summaries and all underlying finance data/calculations remain unchanged.
- Bumped the service-worker shell cache to v11 to refresh installed clients.
- Debt/receivable tracking is not added in this release because the existing app has no dedicated debt module or data model.

## 1.4.6 — Personal account only (2026-11-29)
- Simplified Stage 3 to one YUFA Finance personal email/password account flow.
- First-time users can create an account; existing users can sign in; password recovery and password update remain available.
- Removed family account choice, family workspace UI, invitation/member actions, family adapter methods, and family menu entry.
- Retained existing finance features, personal cloud sync, sessions, local data, and recovery behavior.
- Legacy family database migrations/data are left untouched and are no longer exposed by the application client.
- Bumped service-worker cache to v10 so installed clients refresh the updated account UI.

## 1.4.5 — Email/password-only cache refresh (2026-11-29)
- Bumped the service-worker shell cache from v8 to v9 to evict stale cached login UI that could continue displaying the superseded Google sign-in option.
- Reaffirmed YUFA email/password-only authentication as a product-wide rule across all 11 roadmap stages.
- Preserved email confirmation, password recovery/update, personal/family account flows, Supabase sessions, and finance data.
- Candidate package only; no Cloudflare deployment or hosted Supabase provider toggle is claimed by this change.

## 1.4.4 — First-party account login only (2026-11-29)

- Removed Google sign-in UI, OAuth event handling, adapter method, and Google-specific button styling.
- Kept YUFA email/password registration and login, email confirmation, password reset/update, personal/family account choices, Supabase sessions, and cloud sync.
- Updated authentication tests to assert that third-party OAuth is absent and first-party email/password auth remains available.
- Bumped app version to 1.4.4 and service-worker shell cache to v8 to refresh installed clients.
- No Supabase users, finance data, schema, or hosted Auth provider settings were modified.

# Changelog

## 1.4.2 — Blue & Playful Visual Refresh (2026-11-29)

- Reworked dark mode into a midnight-blue palette with electric-blue accents and subtle cyan ambience.
- Reworked light mode into a soft sky-blue palette with clear, high-contrast surfaces.
- Added restrained gradient depth to the app background, cards, settings sections, and menu tiles.
- Updated the login panel, browser theme color, PWA manifest colors, and service-worker cache version.
- Preserved the existing light/dark toggle, application layout, finance semantics, navigation, state model, and all feature modules.

## 1.4.1 (2026-11-29)

- Fixed Smart Paste's Edit Draft Transaction wallet picker: it now shows each actual wallet name, wallet-type icon, identity color, and opening balance instead of exposing internal wallet IDs as labels. The saved transaction still stores the stable wallet ID.
- Replaced raw hexadecimal wallet-color choices with eight named color options, each shown with a matching circular color swatch and a short description. Existing custom saved colors remain selectable and are labelled as a saved custom color.
- Kept wallet records, transaction references, financial calculations, storage schema, and Supabase schema unchanged.
- Bumped the service-worker shell cache to v4 so deployed clients fetch the updated interface.
- Added 20 UI regression assertions; all 230+ assertions across 16 unique Node test scripts pass.

## 1.4.0 (2026-11-29)

- Added a first-screen account entry with YUFA email/password login and Google OAuth; local-only mode remains available if the user chooses to continue without an account.
- Moved sign-out to Settings and kept account sync/family tools accessible there after login.
- Removed the Auto Sync checkbox. Matching local/cloud baselines activate automatic sync after login; an empty cloud account is seeded from the local device automatically when no offline write is pending; mismatches remain protected and require the explicit backed-up device-to-cloud alignment flow.
- Reorganized the bottom navigation to Beranda, Transaksi, Menu (center), Analisis, and Pengaturan.
- Moved Dompet, Impian, Anggaran, Tagihan Rutin, Laporan, and Kategori into the center Menu hub.
- Reorganized settings into collapsible sections and separated application preferences from finance feature pages.
- Kept existing financial state schema, calculations, local storage keys, and Supabase schema unchanged.
- Bumped service-worker shell cache to v3 to ensure clients fetch the redesigned app.
- Added 30 navigation/auth regression assertions; full included test suite passes.

## 1.3.3 (2026-11-29)

- Added a dedicated device-to-cloud alignment action for the confirmed local-device source of truth.
- Before replacing a different cloud snapshot, downloads one JSON backup containing both the complete local snapshot and the previous cloud snapshot; no cloud write occurs until the user confirms after the download prompt.
- Verifies the saved cloud payload by reading it back before enabling Auto Sync. Revision changes abort alignment rather than overwrite a newer cloud version.
- Includes any pending offline outbox snapshot in the combined backup and clears that per-account queue only after the backup download is initiated and the user confirms, preventing stale replay.
- Existing restore-from-cloud action remains separate and explicitly destructive to local state only after confirmation.
- Automated test suite: 180 assertions passed. Real authenticated-browser testing and deployment are still outstanding.

## 1.3.2 (2026-11-29)

- Reconcile stale Auto Sync revisions against the current cloud snapshot before pausing. If local and cloud payloads are identical, adopt the latest revision and keep Auto Sync enabled.
- Keep Auto Sync enabled after transient/network save failures; report the pending state instead of silently unchecking the control.
- Preserve the safety pause when cloud and local payloads genuinely differ.

# Changelog

## 1.3.0 — 2026-11-29

- Added durable IndexedDB cloud outbox with per-user isolation, replay on reconnect/sign-in, ambiguous-commit reconciliation and conflict preservation.
- Added family workspaces, role-scoped membership, one-time hashed invitation codes, invitation acceptance and shared finance snapshots with optimistic revision checks.
- Added additive Supabase migrations and live RLS/permission hardening; existing personal finance rows were preserved.
- Added service-worker cache v2 and offline caching for the cloud outbox module.
- Rebuilt the extracted main inline JS artifact from the current HTML entrypoint.
- Automated verification: 170 assertions pass; JavaScript syntax checks pass.

## 1.2.4 — 2026-11-29

- Retained financial engine, verified backup, migration preflight, Auth panel, manual cloud sync, PWA shell and earlier Auto Sync fixes.


## 1.3.1 - Auto Sync continuity fix

- Manual cloud save no longer disables Auto Sync when the user cancels the confirmation.
- When a manual save proceeds, Auto Sync is paused to prevent concurrent revision writes, then revalidated and re-enabled automatically after the save.
- If the manual save cannot be reconciled safely, Auto Sync remains off rather than risking an overwrite.


## 1.4.3 — Login Choice & Family Menu Access (2026-11-29)

- Added a first-screen account choice flow with exactly three entry options: Akun Pribadi, Akun Keluarga, and Masuk dengan Google.
- Email/password fields are shown only after choosing a personal or family account. Family sign-in uses the existing Supabase Auth identity and exposes existing family workspace membership tools after sign-in.
- Removed the fourth local-only continuation option from the login screen, as requested. Existing local financial records are not deleted or reset.
- Logout returns the login panel to the three-choice screen.
- Added a Keluarga tile to the Menu hub. It opens the existing account/family workspace section in Settings rather than duplicating family management logic.
- Bumped the app version to 1.4.3 and the PWA shell cache to v6.
- No Supabase schema, RLS, production data, or Cloudflare deployment changes.


## 1.4.3 Stage 1F-C8 — Async boot contract verification (2026-11-29)

- Added eight focused tests for async boot and hydration contracts: IndexedDB preference, concurrent startup coalescing, validated LocalStorage fallback, fail-closed/retry behavior, non-destructive startup, hydration pending/ready boundary, coalesced hydration, and recovery after failure.
- Added `docs/STAGE1F_C8_ASYNC_BOOT_VERIFICATION.md` and updated QA/next-actions documentation.
- Full Node suite: 21/21 test files passed; 28/28 subtests passed.
- All cloud/storage/service-worker JavaScript syntax checks passed; three inline scripts in each HTML entrypoint passed syntax checks; HTML entrypoints remain byte-identical.
- This is verification-only. IndexedDB remains isolated and is not wired into production startup or mutations. No production data, Supabase schema, or Cloudflare deployment was changed.


## 2026-11-29 — Stage 1 Financial Engine verified

- Verified Financial Engine calculations, wallet CRUD, and transaction CRUD in Chromium: 62/62 checks passed.
- Added Stage 1 verification report and browser evidence. No financial code, user data, Supabase data, or Cloudflare deployment was modified.
\n\n## 2026-11-29 — Stage 2 Data Architecture verified\n\n- Added migration `20261129044535_harden_yufa_public_default_privileges` to remove unnecessary `anon` and non-DML table grants and make future public objects created by the `postgres` migration owner opt-in.\n- Verified five YUFA tables, RLS and 17 policies, two-user personal-data isolation, schema version guard, and migration history.\n- Browser state/schema suite 37/37; Stage 2 architecture assertions 8/8; full Node suite 29/29. No financial rows were changed.\n

## 2026-11-29 — Stage 3 Auth recovery fix (in progress)

- Added the missing password-recovery completion form and adapter update method, including confirmation and a 12-character minimum. Signup/reset/OAuth now default to the current HTTPS app origin unless overridden.
- Kept the application gate closed until recovery completes and deferred session reads outside the Supabase Auth callback lock.
- Bumped service-worker shell cache to v7. Auth code tests 12/12 and Chromium recovery workflow 5/5 pass; live provider settings and OAuth/email acceptance remain pending.

## 1.4.8 — Menu-only navigation correction (2026-11-29)
- Restored Beranda to its original layout; removed the quick-access feature grid.
- Kept the Menu page limited to six entries, in order: Dompet, Impian, Anggaran, Tagihan Rutin, Laporan, Kategori.
- Corrected each Menu route, including dedicated Dompet/Tagihan/Laporan/Kategori pages and the Impian/Anggaran tabs.
- Bumped PWA shell cache to v12.


## 1.4.17 — YUFA Ascend visual identity

- Introduces the blue YUFA Ascend mark and horizontal/stacked vector wordmarks.
- Applies the brand to account entry, application header, onboarding, favicon and Android/PWA icons.
- Updates PWA theme metadata and invalidates the previous shell cache.
- No finance calculations, storage schemas, Supabase tables, credentials, or sync logic changed.


## 1.4.19 — Manual report range and transfer admin fees (2026-12-01)
- Added manual start/end date selection to Review Berkala, with report preview and PDF/CSV export.
- Added optional transfer admin fee; the source wallet is debited by transfer amount plus fee, while the destination receives only the transfer amount.
- Admin fees are included in expense summaries, daily spending, financial health, and report category totals.
- No Supabase schema migration is required; the new transaction field is optional and defaults to zero for existing transfers.

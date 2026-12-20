> **Status note (2026-12-02):** This file contains historical roadmap/release notes that may include superseded versions or stage descriptions. The authoritative current audit, verified remediation status, blockers, and release gates are maintained in [docs/PRODUCTION_READINESS_AND_REMEDIATION_2026-12-02.md](docs/PRODUCTION_READINESS_AND_REMEDIATION_2026-12-02.md). Review that ledger before acting on older instructions.

# YUFA Finance — Engineering Build 1.4.6

## Current account authentication policy

As of 1.4.28 (2026-12-20), YUFA Finance offers YUFA email/password sign-in and "Masuk dengan Google" (Supabase Google OAuth) on the login screen. Google sign-in requires the Google provider to be enabled in the Supabase Dashboard (Authentication → Providers → Google) with the production origin allow-listed as a redirect URL; until that is verified, the button shows a friendly Indonesian message and email/password sign-in remains available. Email confirmation, password recovery/update, one personal-account path, and Supabase sessions are retained. The service-worker shell cache is v72 so installed clients receive the UI/UX Pro Max liquid-glass UI (preview parity: clear glass, conic edge, pill shine/ripple buttons, floating-label login, sliding dock indicator). Historical notes below describe earlier releases (Google sign-in was removed in 1.4.4 and restored in 1.4.25).

## Package contents

Upload the **contents** of this folder to the confirmed Cloudflare Worker `yufa-finance`, preserving root paths. Do not upload to `yufa-finance1`.

## Important safety notes

- Supabase project configured in the browser remains `yufa-finance-dev` and uses a publishable key only.
- Existing personal finance rows remain intact. Existing personal finance rows remain intact.
- Auto Sync no longer uses a checkbox. After login, it activates automatically when local and cloud snapshots already match, and it seeds the local snapshot automatically if the cloud account is empty and has no pending offline write. If existing cloud data differs, use the backed-up device-to-cloud alignment action from Settings and review the backup before confirming. Do not restore cloud over local data unless that is explicitly intended.
- - - Do not put service-role/secret keys, VAPID private keys in browser files.

## Included

- Financial app and existing modules.
- Supabase Auth, revision-safe personal cloud sync and durable per-account offline outbox.
- Family workspace features are excluded from this release; legacy database schema/data are retained untouched.
- Verified local backup, migration preflight, PWA shell and offline asset cache.
- Supabase migrations, QA report, roadmap audit and tests.

## Release gates

See `NEXT_REQUIRED_ACTIONS.md`. In particular, the candidate ZIP has not been deployed to Cloudflare; upload the contents to `yufa-finance` once. Enable leaked-password protection and configure Auth redirects after the final HTTPS origin is set. Push notifications and monitoring still need server-side configuration and real-device acceptance.


## Update 1.3.2
Upload the contents of this folder to the existing `yufa-finance` Worker assets. This update changes only client-side Auto Sync conflict handling; it does not require a Supabase migration.


## Update 1.3.3 — safe initial Auto Sync alignment

After signing in, if local and cloud data differ, use **Samakan perangkat ke cloud & aktifkan Auto Sync**. The app first downloads a JSON backup containing the current device snapshot, previous cloud snapshot, and any pending offline snapshot. After confirmation, the pending queue is cleared so it cannot replay stale data. Continue only after saving that file. The app then writes the device snapshot to the currently authenticated account, reads it back, verifies full payload equality, and only then enables Auto Sync. A cloud revision race aborts the operation. Offline queued data that differs from the current device snapshot is held rather than replayed.

This is a client-side package change; no Supabase migration is required. The account-specific live flow still needs to be tested in the signed-in browser after upload.


## Update 1.4.0 — navigation and account entry redesign

- Historical 1.4.0 login design was superseded by 1.4.4: current YUFA Finance account access is first-party email/password only. Google OAuth is not part of the current app.
- Logout is in Settings. Personal account sync tools remain reachable from Settings.
- Bottom navigation is now Beranda, Transaksi, Menu, Analisis, and Pengaturan. Dompet, Impian, Anggaran, Tagihan Rutin, Laporan, and Kategori are opened from the center Menu hub.
- Settings sections use expandable/collapsible disclosure rows.
- No financial schema, storage keys, calculations, or Supabase migrations were changed for this redesign.
- Service worker cache is v3. Upload the complete package contents to the existing `yufa-finance` Worker.


## Update 1.4.1 — wallet UI consistency

- Smart Paste draft editing displays wallet names, type icons, identity colors, and opening balances using wallet records already stored in the app. The internal wallet ID remains the saved reference and is not displayed as the user-facing label.
- Wallet color selection uses named swatches: Hijau Zamrud, Biru, Ungu, Jingga, Biru Langit, Merah Muda, Toska, and Abu-abu. Existing custom saved colors are preserved.
- Service worker cache is v4. Upload the complete package contents to the existing `yufa-finance` Worker. No Supabase migration is required.

## Latest visual update: 1.4.2

Use this package as the latest build. It retains the 1.4.1 wallet selector and wallet color-label improvements, plus the 1.4.0 account/navigation redesign, and adds the blue/fun visual refresh. Upload the complete ZIP contents to the existing Cloudflare Worker `yufa-finance` (not `yufa-finance1`). The service-worker cache was bumped to `yufa-finance-shell-v5`; after deployment, reload the app so the new shell is installed. No deployment is performed by this package build.


## Update 1.4.4 — first-party account login

This revision removes Google sign-in from the application UI and Supabase client adapter. Sign-in and registration use YUFA email/password accounts only; personal/family account paths, password recovery, Supabase cloud sync, and family workspace features remain. The app version is 1.4.4 and the service-worker shell cache is now `yufa-finance-shell-v9` to invalidate previously cached login assets.

This ZIP has **not** been deployed. No Supabase schema or data changes are required. Deploy only after reviewing the repository and accepting the remaining auth/provider and browser verification gates.


## Update 1.4.6 — personal account only
The app now offers a single YUFA Finance account flow: self-registration, email/password login, and password recovery/update. Family account/workspace UI and client API methods are removed. Existing family database migrations/data are retained untouched and are not used by the app. Other finance features are unchanged.


## Update 1.4.7 — Beranda quick access
Beranda includes direct shortcuts to Dompet, Transaksi, Impian, Anggaran, Tagihan Rutin, Laporan, Kategori, and Analisis. Existing finance data and calculation logic are preserved. Debt/receivable tracking is not part of this release. Service-worker cache is v11.


## Update 1.4.8 — Menu only
Beranda has been restored to its original layout. The Menu page contains only Dompet, Impian, Anggaran, Tagihan, Laporan, and Kategori, in that order, with explicit routes to their existing screens. PWA shell cache v12.

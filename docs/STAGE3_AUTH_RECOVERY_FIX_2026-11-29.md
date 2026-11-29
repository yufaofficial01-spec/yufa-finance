# Stage 3 — Authentication Recovery Fix (2026-11-29)

**Status: IN PROGRESS — code-level recovery path repaired; live provider configuration and end-to-end acceptance remain unverified.**

## Code/config audit
- Supabase project URL in `cloud/supabase-config.js` matches the live project ref and uses HTTPS.
- Browser key is a publishable key, not a `service_role` or `sb_secret_` key.
- Supabase JS client enables `persistSession`, `autoRefreshToken`, and `detectSessionInUrl`.
- Adapter code covers email signup, password sign-in, Google OAuth, password-reset request, session lookup, sign-out, and auth-state subscription.
- Live Auth inventory: 3 users, all 3 email-confirmed; 3 email identities and no Google identities observed. This does not prove Google OAuth is disabled or enabled.

## Defect found and fixed
The previous password-reset UI could request a reset email but had no `PASSWORD_RECOVERY` handler or `updateUser({ password })` path.

The fix:
- Added adapter `updatePassword()` with a 12-character minimum and explicit Auth-client capability/error handling.
- Added a recovery-only form with new-password confirmation.
- Kept the application shell behind the login gate until password update succeeds; recovery sessions do not trigger cloud sync before completion.
- Added a cancel-recovery path that signs out.
- Signup, password-reset, and Google OAuth callbacks default to the current HTTPS app origin unless an explicit redirect is configured. The origin still must be present in Supabase's redirect allow-list.
- Deferred `refreshSession()` to a microtask after Auth callbacks return, avoiding Auth reads while the Supabase Auth callback lock is held.
- Bumped the service-worker shell cache from v6 to v7.

## Verification
- `tests/stage3-auth-recovery.test.cjs`: 12/12 assertions passed.
- Chromium browser harness: 5/5 checks passed — recovery form displayed without requiring the email field, update call succeeded, app gate stayed closed during recovery, gate opened after update, and recovery form closed.
- Full Node suite: 30/30 test-runner subtests passed across 23 files.
- All cloud/storage/service-worker modules passed `node --check`; all inline scripts in both HTML entrypoints passed; HTML entrypoints remain byte-identical.

## External acceptance gates — not verified
The connected Supabase project tools do not expose Auth provider/site-URL/SMTP configuration. The following must be checked in the Supabase Auth dashboard and then exercised with a dedicated test account:
1. Site URL and allowed redirect URLs include the actual deployed app origin(s).
2. Email confirmation and password-recovery email templates/delivery work.
3. Google provider is enabled and its OAuth client credentials and redirect URI are correct.
4. Real email signup/confirmation, sign-in, sign-out, reset-email, recovery password update, and Google OAuth round-trip succeed.

No test account was created, no email was sent, no Auth settings were changed, and no production user/session data was modified. Stage 4 has not started; Stage 3 must pass these external acceptance gates first.

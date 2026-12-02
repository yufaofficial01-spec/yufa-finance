# Stage 1 — Account Security & Reliability Audit

**Audit date:** 2026-12-02  
**Status:** IN PROGRESS — code, database ownership, and CI checks have substantial passing evidence; hosted Auth configuration and real-user end-to-end acceptance remain open.  
**Repository baseline:** `main` at `edb939004352ff5bc991c2f368e0f3f0c6094fe2`  
**Implementation branch:** `stage1/account-session-revocation-20261202`  
**Related PR:** #17 — `feat(auth): allow users to revoke other device sessions`

## Scope and safety

This audit covers first-party account authentication, session handling, personal-data authorization, database grants and RLS, device-history isolation, the same-origin Supabase API proxy, GitHub merge/deployment gates, and the available CI evidence.

No production database rows, Supabase Auth settings, secrets, GitHub rulesets, or Cloudflare deployments were changed. No user accounts were created and no authentication emails were sent. The approved Leaked Password Protection exception remains in force.

## Repository and application findings

- The browser uses a Supabase publishable key; no `service_role` or `sb_secret_` key is configured in the browser settings file.
- The Supabase JS client enables `persistSession`, `autoRefreshToken`, and `detectSessionInUrl`.
- The application exposes first-party email/password signup and login, signup confirmation resend, password-reset request, password recovery, password update, local sign-out, and auth-state subscription.
- The adapter retries transient authentication/data reads and attempts one session refresh after an expired-token response. Invalid refresh tokens trigger local-session cleanup.
- The normal sign-out path intentionally uses `scope: 'local'`; it does not unexpectedly sign out the user's other devices.
- Device history is stored as per-user metadata. It is not a live session inventory and does not itself revoke a session.
- PR #17 adds an explicit, user-confirmed `scope: 'others'` action. It revokes refresh tokens for other sessions while preserving the current device. Previously issued access JWTs may remain valid until their expiry, so the UI explicitly states this limitation.
- The Worker Supabase proxy uses a fixed upstream origin and an explicit path allow-list; the repository tests cover allowed routes, authenticated POST forwarding, and rejection of unsupported paths.

## Live Supabase database evidence

**Project:** `yufa-finance-dev`  
**Project reference:** `hepnfyfyxjytwvwmwbqo`  
**Database:** PostgreSQL 17.12.0.002  
**Project state:** `ACTIVE_HEALTHY`

Read-only live inspection returned:

| Check | Observed result |
|---|---:|
| Auth users | 6 |
| Email-confirmed users | 6 |
| Auth session records | 14 |
| Public tables | 6 |
| Public tables with RLS enabled | 6 |
| Public RLS policies | 20 |
| Applied migrations | 10 |
| Device-history rows | 9 across 3 accounts |

### Ownership and grants

- A transaction-scoped test assumed the PostgreSQL `authenticated` role and set each of the six user subject claims independently.
- Each simulated identity could read its own single finance row; it did not see another user's finance row.
- Device-history rows were visible only to the matching owner. Accounts without device-history rows saw zero device rows.
- The `anon` role has no SELECT grant on the finance or device-history tables; a direct read attempt was rejected by PostgreSQL privileges.
- Authenticated table grants are limited to the operations needed by the client; anonymous table grants are absent.
- The four-argument `public.yufa_save_my_data` function is SECURITY INVOKER, uses an empty search path, checks `auth.uid()`, validates the JSON payload and expected revision, and writes only the caller's row.
- The legacy two-argument save-function overload is SECURITY DEFINER but its execute privilege is restricted to `postgres`; it is not granted to `anon` or `authenticated`.
- The public admin-overview wrapper is SECURITY INVOKER. Its private SECURITY DEFINER implementation contains an explicit administrator identity and confirmed-email check; execute privileges are restricted.
- All six public tables, including retained legacy family tables, have RLS enabled. The family client features remain outside the active product stage and are not reintroduced by this PR.

### Supabase advisors

The live Security Advisor returned one warning: Leaked Password Protection disabled. This is the previously approved exception for the current plan and is intentionally excluded from the Stage 1 acceptance gate. The live Health Advisor returned no findings.

## GitHub and CI evidence

- The active repository ruleset is `Protect Production Main`.
- It targets `refs/heads/main`, requires a pull request, requires the `test` status check, blocks branch deletion and non-fast-forward updates, and has no bypass actors.
- Required approving review count is currently **0**. The repository tree does not contain a CODEOWNERS file, so the code-owner-review setting does not currently identify a reviewer. This configuration was not changed during this audit.
- Main commit `edb939004352ff5bc991c2f368e0f3f0c6094fe2`: Actions run `46645404477` succeeded; test, source packaging, and artifact upload completed; production deployment was skipped.
- PR #17 final Actions run `46784579810` succeeded. The full Node suite reported **76 tests passed, 0 failed**; source ZIP packaging and artifact upload succeeded. The production deployment job was skipped.
- The first PR #17 run exposed one stale test assertion after the device-history label was clarified. The assertion was corrected in a follow-up commit and the complete suite passed on rerun.

## Cloudflare build observation

A separate Cloudflare Workers Builds check attached to the main commit was traced to build `1832854b-1947-4014-9943-b170ca37f99a`. It was a preview build triggered by the older `stage1f-c4-11-async-mutation-contract-tests` branch configuration, not the production GitHub Actions deployment. The trigger had an empty build command and ran `npx wrangler preview`; Wrangler stopped because the configured `assets.directory` (`dist`) did not exist. The build failed before deployment. This is a stale preview-build configuration issue, not evidence of a failed production deployment. Cloudflare build configuration was not modified because that would change an external deployment configuration.

## External acceptance gates — still open

The connected Supabase project tools do not expose hosted Auth provider, URL, SMTP, password-policy, or session-lifetime settings. These must be verified in the Supabase Dashboard and then exercised with a dedicated test account:

1. Confirm the exact deployed HTTPS origin is configured as the Auth Site URL and every required callback is present in the redirect allow-list.
2. Confirm the intended email/password provider and email-confirmation behavior; verify confirmation and password-recovery templates and real email delivery.
3. Verify server-side password minimum length/strength settings. The 12-character check in the browser UI is not proof of a server-side policy.
4. Review the project's JWT expiry and available session-lifetime/inactivity controls. Supabase documentation states that sessions are indefinite by default unless session controls are configured; availability of some lifetime controls is plan-dependent.
5. Run real end-to-end tests for signup, confirmation, login, local logout, reset email, recovery callback, password update, and other-session revocation. Do not use a production user's credentials for this test.
6. Decide whether the main ruleset should require at least one approving review. No ruleset mutation is performed without explicit owner approval.
7. Decide whether the stale Cloudflare preview-build trigger should be corrected or disabled. No Cloudflare build configuration mutation is performed without explicit owner approval.

## Decision

**Stage 1 remains IN PROGRESS. It is not PASS.**

The database ownership/RLS checks and repository CI evidence are passing. PR #17 is a draft, unmerged, and has a successful full-suite run. Hosted Auth configuration, real Auth email/recovery end-to-end acceptance, and the external review/deployment configuration decisions remain outstanding.

No production merge or deployment was performed.

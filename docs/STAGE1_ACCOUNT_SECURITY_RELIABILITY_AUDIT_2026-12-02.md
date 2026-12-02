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


## Follow-up verification — 2026-12-02

**Verification time:** 10:42 WIB (UTC+7), with follow-up code checks completed afterward.  
**Current status:** IN PROGRESS — not PASS.

### Current repository and CI state

- PR #17 remains OPEN, DRAFT, and unmerged, targeting `main`.
- The implementation branch remains `stage1/account-session-revocation-20261202`.
- The latest tested implementation commit before this documentation update was `97e89877dde444a84a8c9af5bc135f77128efa73`.
- GitHub Actions run `46805092496` (run number 446) completed successfully on that exact commit.
- The Node test suite reported **77 tests passed, 0 failed**.
- Source ZIP packaging and artifact upload succeeded. The production deployment job was skipped.
- The latest test run includes assertions for baseline security headers and verifies that browser-origin cookies are not forwarded to Supabase.
- The repository tree contains no `CODEOWNERS` file. The active `Protect Production Main` ruleset remains enabled with required PR and `test` status check, deletion/non-fast-forward restrictions, no bypass actors, and **0 required approving reviews**.
- The connector could read the repository ruleset but the legacy branch-protection endpoint returned HTTP 403 (permission denied). Separate legacy branch protection therefore remains unverified.
- Workflow permission review: build-android, fallback deployment, and test workflows declare `contents: read`; the source-expansion workflow declares `contents: write` because it commits extracted source archives. Production deployment in the test workflow is restricted to a manual dispatch on `main` with the explicit boolean input enabled. The Cloudflare API token is referenced as a GitHub Actions secret; its value is not exposed to this audit connection and was not retrieved.

### Additional application and proxy hardening

The PR now adds the following code-level controls:

- Baseline response headers on Worker API responses and static asset responses: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, a restrictive `Permissions-Policy` for camera/microphone/geolocation, and HSTS with a one-year max-age.
- Matching static-asset header declarations in the root `_headers` file.
- The same-origin Supabase proxy removes the browser's `Cookie` header before forwarding the request upstream. The proxy continues to forward the explicit Supabase `apikey` and `Authorization` headers needed by supabase-js.
- Automated tests assert the response headers and cookie-stripping behavior. The full suite passed on the latest tested commit.

### Additional security review and residual gaps

- The Worker proxy uses a fixed Supabase upstream origin and a path allow-list; tests reject unsupported paths. The Worker does not add wildcard `Access-Control-Allow-Origin` headers. The application uses the same-origin proxy for Supabase requests.
- The browser configuration contains a Supabase publishable key, which is designed for public-client use. The configuration comment explicitly prohibits service-role and secret keys. The GitHub connector cannot read repository secret values, so absence of an exposed Cloudflare token in GitHub Secrets cannot be independently attested here.
- Static source inspection found no use of `eval()`, `new Function()`, or `insertAdjacentHTML` in the inspected main application file. The application does use multiple `innerHTML` template renderers. The reviewed calendar and printable-report paths escape dynamic values, but this is not a complete DOM-XSS proof or a substitute for browser-based injection tests.
- A Content Security Policy is not yet configured. Because the current application contains inline scripts/styles and dynamic template rendering, a strict CSP requires a deliberate nonce/hash or refactoring plan; it was not added as a blind header change.
- The Worker proxy's cookie-forwarding issue has been closed in code and covered by regression tests. No cookie-based application session was identified in the inspected Supabase client integration; Supabase JS persists its session client-side and sends explicit auth headers.
- Brute-force protection, signup abuse controls, password-reset rate limits, hosted CORS settings, password strength policy, email delivery, and session lifetime cannot be established from repository code or the connected Supabase database tools. These remain dashboard verification and real-world acceptance tasks.
- No dedicated test account was created, no authentication email was sent, and no real signup/login/recovery/password-update/other-session-revocation end-to-end flow was executed. Unit/contract tests are not equivalent to hosted Auth E2E acceptance.
- The Supabase Security Advisor continues to report only the previously approved Leaked Password Protection warning; the Health Advisor reports no findings.

### Cloudflare Workers Builds — live configuration recheck

The current Cloudflare account and `yufa-finance` Worker build configuration were read successfully:

- Worker build configuration has automatic builds enabled and Previews enabled.
- Production settings: root directory `/`, empty build command, deploy command `npx wrangler deploy`.
- Preview settings: root directory `/`, empty build command, deploy command `npx wrangler preview`.
- `wrangler.jsonc` points static assets to `./dist`.
- The GitHub production workflow explicitly stages `dist` before running Wrangler, but the separate Workers Builds integration has no equivalent build command. The Cloudflare build history contains repeated failed main-branch builds with the empty build command.
- The stale preview failure noted earlier is therefore not resolved; the production Workers Builds path is also not healthy. This is separate from the successful GitHub Actions test workflow.
- No Cloudflare build settings, triggers, secrets, or deployments were changed.

### Stage 1 progress ledger

| Workstream | Status | Evidence / limitation |
|---|---|---|
| Application auth/session code | Implemented | Adapter and UI contract tests |
| Other-session revocation | Implemented | `scope: 'others'`, explicit confirmation, expiry caveat, failure test |
| Database ownership/RLS/grants | Verified | Prior live six-user isolation and grant audit |
| Supabase proxy | Hardened | Fixed origin/path allow-list; strips app cookies |
| Response security headers | Implemented | Worker and static asset tests |
| CI regression suite | PASS | 77/77 on run `46805092496` |
| Hosted Supabase Auth configuration | BLOCKED | Not exposed by connected project tools |
| Hosted Auth E2E | BLOCKED | Requires a dedicated test account and authorized email delivery |
| GitHub approval/CODEOWNERS policy | PENDING DECISION | 0 required approvals; no CODEOWNERS; no mutation made |
| Cloudflare Workers Builds | FAIL | Empty build commands; repeated build failures; no mutation made |
| CSP and DOM-XSS browser validation | IN PROGRESS | No CSP; full browser injection testing remains outstanding |
| Abuse/rate-limit verification | BLOCKED | Hosted Auth settings not exposed |

**Implementation progress estimate: 75%** — 9 of 12 code/control workstreams are implemented; the remaining three are hosted Auth configuration, Cloudflare build configuration, and repository review-policy decisions.

**QA progress estimate: 60%** — 6 of 10 defined QA areas have passing evidence (database isolation/grants, session/recovery contract tests, session revocation, proxy allow-list/cookie isolation, response headers, and full CI). The other four areas remain incomplete or have a known failure (hosted Auth settings/E2E, abuse controls, Cloudflare Builds, and independent review policy).

### Decision and next acceptance gates

Stage 1 remains **IN PROGRESS**. It cannot be marked PASS until:

1. Hosted Supabase Auth settings are verified in the Dashboard.
2. Dedicated-account E2E tests pass without using a production user's credentials.
3. Auth rate limits and abuse controls are reviewed.
4. The Cloudflare Workers Builds failure is resolved through an explicitly approved configuration change, or an approved decision is recorded to disable/retire that separate build trigger in favor of the manually gated GitHub deployment path.
5. The owner decides whether to require at least one independent PR approval and whether to add CODEOWNERS.
6. Browser-based XSS/CSP validation is completed and remaining risks are accepted or fixed.

No merge, production deployment, Supabase Auth configuration mutation, GitHub ruleset mutation, or Cloudflare configuration mutation was performed.

# User Profile & Personalized Smart Finance Assistant

Date: 11 December 2026
Repository: `yufaofficial01-spec/yufa-finance`
Audited baseline: `main` at `2d5e2899db17572f9d147b00c8adf61ef2d05635`
Feature PR: [#122](https://github.com/yufaofficial01-spec/yufa-finance/pull/122)
Merged feature commit: `f8e60d690c0ba8d36d3ffabf4d86b5e5ab2f9cd5`

## Audit findings

- The existing onboarding already had a three-step welcome/profile/complete flow and a required display name. Step 2 still had a free-form optional email field.
- The application already stores the user's account state in `public.yufa_user_data`; `profile` is nested in that state and is covered by owner-bound RLS and a revision-controlled save RPC.
- Settings contained account/session controls but no editable Profile section.
- The existing password reset path used `updateUser({ password })`, which is appropriate for a recovery-token session. Ordinary password changes did not reauthenticate the current password.
- The Worker already authenticated the bearer token with Supabase Auth and read only that user's row. The prompt did not yet include a display name from the authenticated account profile.

## Implemented design

- Reuse `state.profile` in the existing `yufa_user_data` account document. No second profile table or migration.
- Store `name` (required), `age` (nullable integer 1–120), and `gender` (empty, male, female, prefer_not_to_say). Age and gender remain optional.
- Keep legacy `profile.email` backward-compatible but never use it as the account email, request it in onboarding, or render it in Settings.
- The email shown in Settings is read from the active Supabase Auth session.
- Profile edits use the existing state mutation and cloud auto-sync/revision path. The UI checks readback from cloud before showing a confirmed-success message.
- Normal password changes reauthenticate using the active Auth session's email, verify that the reauthenticated user ID is unchanged, and only then call the existing Supabase password update method. Password recovery remains on the existing recovery-token path.
- The Smart Finance Assistant empty-chat greeting uses the latest local profile display name with HTML escaping, or a neutral fallback.
- The Worker derives the backend display name only from the authenticated user's stored `state.profile.name`. The name is sent to the AI as a display-name cue only; age, gender, and profile email are not sent. Existing intent routing and explicit confirmation before financial mutations are retained.
- Service Worker shell cache advanced from v63 to v64.

## Files changed in feature PR #122

- `index.html`
- `worker.js`
- `cloud/supabase-cloud-adapter.js`
- `cloud/auth-panel.js`
- `cloud/cloud-auth-integration.js`
- `service-worker.js`
- `tests/user-profile-management.test.cjs` (new)
- `tests/stage3-auth-recovery.test.cjs`
- `tests/ai-worker-isolation.test.cjs`
- `tests/pwa-package.test.cjs`
- Existing cache-version and cloud-contract regression assertions in the relevant test files were synchronized with v64 and the new `syncNow` facade.
- `docs/USER_PROFILE_PERSONALIZED_AI_2026-12-11.md`
- `YUFA_PROJECT_MASTER_STATE.md`

## Security and data integrity

- No financial collections, balances, reports, wallet records, or transaction records were changed by profile updates.
- No database schema, RLS policy, RPC, Supabase project setting, or production secret changed.
- No profile table or duplicate store was introduced.
- Password values are transient request arguments only; they are not stored in app state, localStorage, IndexedDB, logs, or AI context.
- Frontend-supplied user IDs or names do not become authenticated identity. The Worker uses the user ID returned by Supabase Auth to select the account row.
- No direct push to `main`; PR #122 went through the protected-branch ruleset and was squash-merged.

## CI and deployment verification

- Required status check `test`: SUCCESS.
- Application suite: **312 passed, 0 failed**.
- Deno agenda timezone test: SUCCESS.
- Agenda Edge Function type-check: SUCCESS.
- Cloudflare Worker dry-run: SUCCESS.
- Chromium browser smoke: SUCCESS.
- CodeQL workflow: SUCCESS. Its log contains a Java build-tool diagnostic; this feature changes JS/HTML/Worker source, not Java source.
- PR #122 was merged to main with feature commit `f8e60d690c0ba8d36d3ffabf4d86b5e5ab2f9cd5`.
- Cloudflare Pages project `yufa-finance-access`, production branch `main`, deployed the exact feature commit. Deployment ID: `e5681ed8-b794-437e-9c2e-e1f3e48a1316`; deploy stage: `success`.
- The only associated Pages domain reported by Cloudflare at verification time was `https://yufa-finance-access.pages.dev`. No separate custom domain was configured.
- Cloudflare Worker `yufa-finance` deployed successfully as version `265`, ID `f8215744-d2f0-48dc-8656-7407fad2fbeb`, deployment ID `ed0192c3-65f4-4c6d-9519-ce2a020577dc`.
- Existing Durable Object bindings `AGENDA_REMINDER_CLOCK` and `YUFA_AI_RATE_LIMITER` and the one-minute Cron were verified still active.
- No Supabase migration or Edge Function deployment was needed.

### Workflow evidence

- [Automated tests and gated production Worker deployment](https://github.com/yufaofficial01-spec/yufa-finance/actions/runs/48763524569)
- [Cloudflare Pages deployment verification](https://github.com/yufaofficial01-spec/yufa-finance/actions/runs/48763524555)
- [CodeQL security analysis](https://github.com/yufaofficial01-spec/yufa-finance/actions/runs/48763524501)

## Remaining runtime verification

The completed CI browser smoke is Chromium-based and does not prove physical Safari iOS, iPad, or Android browser behavior. The automated adapter tests do not constitute a real hosted Supabase password-change/login round-trip. The Gemini isolation test uses mocked upstream requests and does not replace a real conversation from two authenticated accounts. Actual cross-device cloud synchronization also remains to be tested with a controlled account.

Classify these items as `NEEDS RUNTIME VERIFICATION`, not `USER-TESTED`. Do not request production passwords in chat and do not claim full acceptance until those controlled tests are completed.


---

## Addendum — Account Settings and SFA Internationalization (2026-12-13)

- Profile fields remain in the existing profile object and use the active Supabase Auth session for read-only account email identity.
- The Settings UI separates the Profile card from the Account Security disclosure. Existing form IDs, profile persistence/readback, password reauthentication, account-device/session mounting, and sign-out integration are preserved.
- Sign-out now requires explicit browser confirmation before the existing account adapter is called. No local or cloud financial data deletion is added.
- The SFA welcome greeting uses the centralized Indonesian, English, and Arabic translation catalogue and refreshes in place after the application language-change event.
- The Worker takes its language from the authenticated account's internationalization preference, validates it against `id`, `en`, and `ar`, and uses that value for chat/receipt instructions and localized user-facing failure messages. Frontend-supplied profile demographics remain excluded from the Worker context.
- This addendum records implementation intent; CI and hosted runtime evidence belong to the corresponding pull request, not this historical profile audit.

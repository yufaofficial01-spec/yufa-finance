# User Profile & Personalized Smart Finance Assistant

Date: 11 December 2026
Repository: `yufaofficial01-spec/yufa-finance`
Baseline: `main` at `2d5e2899db17572f9d147b00c8adf61ef2d05635`
Feature branch: `feat/user-profile-personalized-ai-20261211`

## Audit findings

- The existing onboarding already has the three-step welcome/profile/complete flow and a required display name. Step 2 still had a free-form optional email field.
- The application already stores the user's state in `public.yufa_user_data`; `profile` is a nested property of that state and is covered by the existing owner-bound RLS and revision-controlled save RPC.
- Settings contained account/session controls but no editable Profile section.
- The existing password reset path used `updateUser({ password })`, which is correct for a recovery token. Ordinary password changes did not reauthenticate the current password.
- The Worker already authenticated the bearer token with Supabase Auth and read only that user's row before building the AI context. The prompt did not yet include a profile display name.

## Implementation design

- Reuse `state.profile` in the existing `yufa_user_data` account document. Do not create a second profile table or migration.
- Store `name` (required), `age` (nullable integer 1–120), and `gender` (empty, male, female, prefer_not_to_say). Age and gender remain optional.
- Keep the legacy `profile.email` value backward-compatible but never use it as the account email, never request it in onboarding, and never render it in Settings.
- The email shown in Settings is read from the active Supabase Auth session.
- Profile edits use the existing state mutation and cloud auto-sync path. An explicit flush method uses the existing revision-aware sync, and the UI verifies the cloud readback before showing success.
- Normal password changes reauthenticate with the currently signed-in session email, verify the same Auth user ID, then call the existing Supabase password update method. Password reset continues to use the existing recovery-token flow.
- The welcome message in Smart Finance Assistant uses the latest local account profile name (HTML-escaped) or a neutral fallback. The Worker derives a sanitized display name only from the authenticated user's stored `state.profile.name`. The name is sent to Gemini only as a display-name cue; age, gender, profile email, and frontend identity claims are not sent. Conversation/transaction routing and confirmation requirements remain unchanged.
- Service-worker cache is advanced to v64 so installed PWAs revalidate the updated shell.

## Safety boundaries

- No financial collections, balances, reports, wallet records, or transaction records are modified by profile updates.
- No database schema, RLS policy, Supabase project setting, or production secret is changed.
- Password values are transient request arguments only; they are not placed in app state, localStorage, IndexedDB, logs, or AI context.
- No direct writes to `main`; feature branch and protected PR workflow are required.

## Verification status

- Repository/source audit: completed against the stated baseline commit.
- Unit and regression tests: added; awaiting CI execution.
- Real user-account password round-trip: requires a controlled account test in the hosted Supabase environment.
- Safari iOS / Chrome Android / iPad / desktop visual acceptance: needs runtime verification.
- PR, merge, and production Pages release: pending CI and production verification.

# Password policy alignment — 10 December 2026

## Owner-approved policy
- Minimum password length: 8 characters.
- No mandatory uppercase, lowercase, digit, or symbol mixture.
- The same minimum applies to signup and password updates/recovery.
- Login must not reject existing credentials based on the new-password minimum.

## Application changes in this branch
- Signup UI sets an 8-character browser minimum and explains the policy without prescribing character classes.
- Password recovery/update UI uses the same 8-character minimum and confirmation field.
- Auth panel validates the minimum before submission.
- Supabase cloud adapter enforces the minimum for both signup and password update, so direct adapter callers cannot bypass the application-level rule.
- Regression tests cover acceptance at 8 characters and rejection below 8.

## External Supabase Auth configuration still required
The hosted Supabase Auth password policy is separate from frontend and adapter validation. In each Supabase project that serves this application (development, staging, and production if separate), verify:
- Minimum password length is set to 8.
- Required password character classes are set to none / no requirements.
- Email confirmation remains enabled.
- Existing rate limits and session protections remain unchanged.

Do not enable Leaked Password Protection as part of this change; it remains a separately documented plan limitation and must not be represented as active.

## Release gate
This branch does not change Supabase project settings, database schema/data, user passwords, Cloudflare configuration, or production deployment. Merge and deployment require normal PR checks and CEO approval. Hosted Auth settings and a real signup/password-reset/password-update round-trip must be verified before the policy is considered fully active.

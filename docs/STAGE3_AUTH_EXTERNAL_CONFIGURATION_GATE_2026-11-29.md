# Stage 3 — Authentication external configuration gate (2026-11-29)

> **Origin correction (2026-12-12):** The old Workers URL previously recorded in this checkpoint is superseded. The only approved public application origin is `https://yufa-finance-access.pages.dev/`. The connected Supabase tooling cannot verify the hosted Auth Site URL, allowed redirect list, or email templates; those settings remain an external runtime gate.

## Local application verification

- Supabase project `yufa-finance-dev` (`hepnfyfyxjytwvwmwbqo`) reports `ACTIVE_HEALTHY`.
- The browser bundle contains the project URL and a publishable key; no service-role or secret key is present in the browser configuration.
- The Auth client enables persisted sessions, automatic token refresh, and session detection from callback URLs.
- The application wires email signup, password login, password-reset request, password update, sign-out, and `PASSWORD_RECOVERY` handling.
- The recovery UI requires a 12-character minimum and matching confirmation; the app session gate remains closed while recovery is pending.
- The redirect default is the current HTTPS application origin. Explicit configured redirect overrides remain available.
- Re-ran `node --test tests/*.test.cjs tests/*.cjs`: 23 test files / 30 tests passed, 0 failed.
- Supabase Auth redirect documentation was checked. Supabase requires the requested `redirectTo` to match the project's allowed redirect URL list; Site URL is the default redirect when no explicit redirect is supplied.

## External configuration that cannot be verified from the available connector

The connected Supabase integration can inspect project health, database schema, migrations, SQL, and advisors, but it does not expose hosted Auth URL configuration, provider secrets, email template settings, or SMTP delivery status. The execution environment also could not resolve the project's Supabase API hostname, so a public Auth settings probe was unavailable.

Therefore the following remain **unverified** and Stage 3 cannot be marked complete:

1. Site URL in Supabase Auth URL Configuration.
2. Additional Redirect URLs allow-list.
3. Email confirmation and password-reset template configuration and actual delivery.
4. Real test-account signup, confirmation, sign-in, sign-out, reset, and password update.

## Exact values for dashboard configuration

- Supabase Site URL: `https://yufa-finance-access.pages.dev/`
- Additional Redirect URL: `https://yufa-finance-access.pages.dev/**`

Do not paste SMTP passwords, access tokens, or Supabase secret/service-role keys into chat or source control.

## Safety and release decision

- No live users were created, modified, or deleted.
- No email was sent.
- No Auth provider, redirect, SMTP, or email-template settings were changed. The application no longer contains a Google sign-in path; the hosted Google provider toggle, if present, was not changed because the connected tool does not expose that dashboard setting.
- No production data, database schema, or Cloudflare deployment was changed.
- Stage 4 is blocked until the external Auth configuration and real account round-trips are verified.

Reference: https://supabase.com/docs/guides/auth/redirect-urls

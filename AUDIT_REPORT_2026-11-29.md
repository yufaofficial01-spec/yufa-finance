# YUFA Finance — Audit & Revision Report
Date: 2026-11-29
Base: YUFA_Finance_1.4.2_Blue_Playful_Theme_2026-11-29.zip
Local revision: 1.4.3

> **HISTORICAL / SUPERSEDED:** This report documents the infrastructure observed on 2026-11-29. Its `workers.dev` candidate URL and enabled-subdomain finding are not current production instructions. The only approved public application origin since 2026-12-04 is `https://yufa-finance-access.pages.dev/`; backend Workers are not public app origins.

## Connection audit

| Service | Read | Write | Evidence / limitation |
|---|---|---|---|
| GitHub | Account identity readable; repository list empty | Not verified | Connected account is yufaofficial01-spec; no accessible repositories returned by list/search. |
| Supabase | Read confirmed | Write not tested | Project yufa-finance-dev is ACTIVE_HEALTHY; schema, migrations, RLS metadata, advisors, and logs readable. |
| Cloudflare | Read confirmed | API write surface available; write permission not tested | Account found; Worker yufa-finance and deployment metadata readable. |
| Sentry | Unavailable | Unavailable | No Sentry connector or Sentry plugin was exposed in this session. |

## Cloudflare findings

- Account has one Workers subdomain: yufaofficial01.
- Worker yufa-finance exists and has a 100% traffic deployment created 2026-11-28T23:36:32Z (2026-11-29 06:36:32 WIB).
- workers.dev is enabled; no custom Worker domains were listed.
- Pages project list is empty.
- Worker settings returned no bindings and no secret bindings.
- Candidate URL: https://yufa-finance.yufaofficial01.workers.dev
- Public response could not be independently fetched with the available web inspection path; deployment metadata does not prove that this exact ZIP is deployed.
- Worker deployment is not modified by this revision.

## Supabase findings

- Project: yufa-finance-dev; status ACTIVE_HEALTHY; PostgreSQL 17; region ap-northeast-2.
- ZIP browser config uses the same Supabase project URL. Publishable key is configured; key material is intentionally omitted from this report.
- Five public YUFA tables found; RLS is enabled on all five.
- Seven migrations found.
- Personal table has two rows; family tables currently report zero rows.
- Personal data policies scope reads/inserts/updates to auth.uid().
- Family policies use family membership/role checks; owner/admin/editor/viewer restrictions are present in policy predicates.
- The public family invitation wrapper is SECURITY INVOKER; private invitation acceptance and membership helper functions are SECURITY DEFINER in the private schema.
- Security Advisor: leaked-password protection is disabled (WARN).
- Performance Advisor: six unused-index informational notices.
- Health Advisor: no findings.
- Auth URL/SMTP configuration could not be read through the available Supabase connector. The application no longer includes a third-party OAuth login path; the hosted Google provider toggle is not exposed by the connector.
- No schema, RLS, Auth settings, or data were changed.

## Source ZIP inspection

- ZIP found in the Library and materialized successfully.
- Original archive integrity check passed.
- 58 files extracted from the original archive; two HTML entrypoints were byte-identical.
- Supabase config matches the connected development project.
- No Sentry DSN/configuration was found in the source.
- The package includes existing Auto Sync bounded retry (3 total RPC attempts with 500 ms / 1000 ms backoff and a bounded online wait) and revision-conflict verification. This was not changed in 1.4.3.

## Implemented local revision 1.4.3

1. Initial unauthenticated screen now offers two choices: Akun Pribadi and Akun Keluarga.
2. Email/password fields appear after selecting personal or family account.
3. Family login uses the existing Supabase Auth identity; family workspace membership remains the existing separate family-space feature.
4. Removed the fourth local-only continuation button from the login screen. No local records or browser storage were deleted.
5. Logout returns the login UI to the three-choice screen.
6. Added a Keluarga tile to Menu; it opens the existing account/family tools section in Settings rather than duplicating the family implementation.
7. App version is 1.4.3 and service-worker cache is yufa-finance-shell-v6.

## Verification

- Node test suites: 10/10 passed.
- JavaScript syntax checks: all cloud/*.js, storage/*.js, service-worker.js, and three inline application scripts passed.
- index.html and YUFA_Finance.html are byte-identical.
- Final ZIP archive integrity is checked separately after packaging.
- No browser/device, family cross-account, or public post-deployment tests were run.

## Remaining blockers

1. Provide/enable the canonical GitHub repository so source comparison, branch creation, commit, and PR can be completed.
2. Confirm whether yufa-finance-dev is the intended non-production project and identify the production project if separate.
3. Confirm the public app URL and verify it in an actual browser.
4. Provide an authorized Sentry connector or monitoring access.
5. Verify Supabase email confirmation, reset templates, SMTP delivery, and the email/password redirect allow-list.
6. Review and enable leaked-password protection in Supabase after approval.
7. Deploy 1.4.3 only after review and explicit approval; no deployment was performed.

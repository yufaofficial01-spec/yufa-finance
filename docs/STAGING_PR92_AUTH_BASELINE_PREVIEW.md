# PR #92 — isolated Supabase staging preview

This branch is derived from `fix/sfa-auth-cloud-status-minimal-ui` only for end-to-end verification against the dedicated Supabase staging project.

## Isolation contract

- Pages project: `yufa-finance-staging`
- Supabase project: `yufa-finance-staging` (`vdqestrnmqsxfzluophh`)
- Pages AI service binding: `yufa-finance-sfa-staging`
- Branch deployment: Cloudflare Pages preview only
- Production branch remains: `staging/pr92-isolated`
- No changes are made to the `main` branch or the production Pages project.

The two environment-specific client settings (`worker.js` Supabase upstream and `cloud/supabase-config.js` publishable key) are overridden in this branch to target staging. Do not merge this branch into `main`; only the application/migration changes from PR #92 should be considered for the normal review and release path.

The staging bootstrap migration is applied separately to the staging Supabase project. The existing verified staging account is retained for the email-confirmation-to-login regression test.

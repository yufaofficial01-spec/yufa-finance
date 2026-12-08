# PR #93 — isolated staging preview

This branch mirrors the PR #93 application and UI changes while deliberately overriding only the environment-specific Supabase client and Pages Worker proxy settings.

- Pages project: `yufa-finance-staging`
- Supabase project: `yufa-finance-staging` (`vdqestrnmqsxfzluophh`)
- AI service binding: `yufa-finance-sfa-staging`
- Deployment environment: Cloudflare Pages preview only
- Pages production branch: `staging/pr92-isolated`
- This branch must never be merged into `main` or used as a production deployment source.

The `cloud/supabase-config.js` publishable key and `worker.js` Supabase origin/key are intentionally aligned with the isolated PR #92 staging preview. Do not replace them with production values. No production user data or production Supabase project is used by this preview.

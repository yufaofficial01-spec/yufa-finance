# PR #93 — isolated staging preview

This branch mirrors the latest PR #93 application and UI changes while overriding only the environment-specific Supabase client and Pages Worker proxy settings.

- Pages project: `yufa-finance-staging`
- Supabase project: `yufa-finance-staging` (`vdqestrnmqsxfzluophh`)
- AI service binding: `yufa-finance-sfa-staging`
- Deployment environment: Cloudflare Pages preview only
- Pages production branch: `staging/pr92-isolated`
- Never merge this branch into `main` or use it as a production deployment source.

The browser publishable key and Worker Supabase origin/key are intentionally aligned with the isolated staging project. No production Supabase project or production user data is used by this preview.

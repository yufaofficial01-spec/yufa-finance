# PR #92 isolated staging environment

This branch is used only by the separate Cloudflare Pages project `yufa-finance-staging`.

- Supabase backend: separate project `yufa-finance-staging`.
- Browser publishable key and Worker Supabase origin in this branch point only to that staging project.
- No production database rows or production Supabase users are copied.
- Production Pages project, production Worker, and `main` are not changed by this staging setup.
- Gemini credentials must be configured independently as a secret on the staging Pages project.
- Do not add service-role keys, database passwords, or provider secrets to browser configuration or Git.
- The Pages project binds `YUFA_AI_BACKEND` to the separate Worker `yufa-finance-sfa-staging`; its own `YUFA_AI_RATE_LIMITER` Durable Object namespace is isolated.
- Agenda push delivery is not included in PR #92 staging acceptance; the production VAPID private key and cron secret must not be reused here.

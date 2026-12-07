# PR #92 staging binding verification

The independent Pages project binds `YUFA_AI_BACKEND` to the isolated Cloudflare Worker `yufa-finance-sfa-staging`.

The Worker has its own Durable Object namespace for `YUFA_AI_RATE_LIMITER`. It uses the isolated Supabase project `vdqestrnmqsxfzluophh`.

This staging Worker must receive its own `GEMINI_API_KEY` secret through Cloudflare settings before provider-level AI tests. Do not copy the production Worker secret and do not commit secret values.

This environment is not an approval to merge PR #92 or deploy production.

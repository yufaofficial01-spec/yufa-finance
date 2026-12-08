# PR #93 isolated staging verification

This branch is based on the exact PR #93 head commit `8394d0644b8a58510d455e405c54d7c82c219b03`.

For an isolated preview, BOTH environment-specific files are overridden:
- `cloud/supabase-config.js`: browser publishable key points to Supabase staging project `vdqestrnmqsxfzluophh`.
- `worker.js`: Pages bundles this file as `dist/_worker.js`; its Supabase origin and publishable key must also point to the same staging project.

The current PR #93 Worker source is preserved byte-for-byte except for the two staging Supabase constants. This retains the latest auth-provider error handling, security headers, CSP, and AI endpoint safeguards. The Pages service binding `YUFA_AI_BACKEND` points to `yufa-finance-sfa-staging`, whose `GEMINI_API_KEY` secret is configured in Cloudflare. This branch is for preview verification only and must never be merged into `main`.

Staging Pages project: `yufa-finance-staging`.
Staging Supabase project: `yufa-finance-staging` (`vdqestrnmqsxfzluophh`).
Staging AI Worker: `yufa-finance-sfa-staging`.

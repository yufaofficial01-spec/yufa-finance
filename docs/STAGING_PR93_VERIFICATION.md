# PR #93 isolated staging verification

This branch is based on the exact PR #93 head commit `8394d0644b8a58510d455e405c54d7c82c219b03`.

Only `cloud/supabase-config.js` is overridden to use the isolated Supabase staging publishable key. The app code, CSP headers, camera permission policy, and Worker integration remain from the PR #93 head. This branch is for preview verification only and must never be merged into `main`.

Staging Pages project: `yufa-finance-staging`.
Staging Worker: `yufa-finance-sfa-staging`.

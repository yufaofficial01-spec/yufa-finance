# Next Required Actions — YUFA Finance 1.4.3

1. **Stage 1F-C8 — Async boot boundary:** contract tests now cover boot preference, coalescing, validated LocalStorage fallback, failure/retry, read-only safety, and hydration gating (8/8 passed). Still integrate startup so the production app awaits hydration before enabling state mutations or rendering data-dependent UI; preserve safe LocalStorage fallback.
2. **Stage 1F-C9 — Domain mutation coverage:** register every user-facing mutation (including profile, settings, categories, goals, onboarding, imports, recurring bills, reports) through required durable commits.
3. Convert `setState()` / `updateState()` and all immediate-save callers to awaited APIs; define explicit durable vs deferred UI feedback.
4. Convert autosave, flush-on-visibility, reset, import/restore, and reports to atomic async repository operations.
5. Add real-browser tests for reload, quota, transaction abort, interrupted writes, multiple tabs, backup restore, and legacy migration.
6. Only after all gates pass, enable IndexedDB behind a controlled feature gate. Retain LocalStorage backup/source until post-migration verification.
7. Deploy to Cloudflare only after the production bundle and smoke tests are verified; current Cloudflare deployment has not been replaced.
8. Review Supabase Auth security configuration after validating the production login flow; no Supabase production changes have been made.

# YUFA Finance Cloudflare Pages Production Policy

**Status:** Adopted  
**Effective date:** 2026-12-04  
**Scope:** All application development, testing, and production releases.

## 1. Canonical production platform

Cloudflare Pages is the sole public application production platform.

- Project: `yufa-finance-access`
- Production URL: `https://yufa-finance-access.pages.dev`
- Git repository: `yufaofficial01-spec/yufa-finance`
- Production branch: `main`
- Build command: `bash scripts/build-pages.sh`
- Build output: `dist`
- Pages advanced-mode runtime: `dist/_worker.js`, built from `worker.js`

All user-facing application changes, static assets, same-origin Supabase proxy routes, market-data endpoints, and PWA releases are built and verified through Pages. Do not deploy a competing user-facing application to a `workers.dev` hostname.

## 2. Pages-first release sequence

1. Run the full repository test suite and Worker-runtime dry-run.
2. Pages Git integration builds every verified `main` commit.
3. The Pages release workflow validates `YUFA_VAPID_PUBLIC_KEY` from GitHub Actions secrets and publishes only the public half into `cloud/supabase-config.js` when it is missing.
4. Pages rebuilds from the exact resulting `main` commit.
5. Verify the live Pages build SHA, VAPID public key, `/healthz`, same-origin Supabase Auth proxy, market-data endpoint, and critical browser/PWA assets.
6. Verify that `workers.dev` ingress remains disabled for the application Worker. A Worker may remain deployed for backend-only service bindings and scheduled jobs, but its hostname must never be used as the public application origin.

A Pages build failure, missing public key, failed test, or stale deployment is a release blocker. The previous working Pages deployment remains available until a new deployment succeeds.

## 3. Runtime and bindings

Pages uses the Cloudflare Workers runtime through its advanced-mode `_worker.js` entry point. The build copies the same application handler from `worker.js`; verify the `ASSETS` binding and every runtime dependency against the Pages production environment. The Pages hostname is the only public origin for the application.

## 4. Notification scheduler

Pages Functions do not provide Cron Triggers. The existing one-minute Cloudflare Cron Trigger is retained as a private, scheduler-only execution path. Its `scheduled()` handler calls the Supabase Edge Function directly; it does not call or depend on the public application hostname. The scheduler is not a second application origin and must not expose a public `workers.dev` endpoint after cutover.

Keep the existing idempotency ledger, active-device checks, retry bounds, and mandatory `YUFA_AGENDA_CRON_SECRET`. Do not create a second `pg_cron` schedule for the same dispatcher.

## 5. Security and data integrity

- Public VAPID key may be delivered to browsers; private VAPID key remains exclusively in Supabase Edge Function secrets.
- Never place service-role keys, private VAPID keys, cron secrets, or other server secrets in browser assets or source control.
- Preserve all production financial records and existing device/session history.
- Never clear, reset, truncate, or overwrite production data as a deployment shortcut.
- Preserve backup-before-restore, revision checks, and conflict handling.
- Application rollback does not roll back database data.

## 6. Required release record

Record the Pages source commit SHA and deployment ID, build/test results, live health and endpoint checks, asset/PWA checks, notification scheduler status, and any remaining real-device acceptance tests.

**Binding rule:** Pages is the only public production application. The notification Cron may remain as an internal scheduled execution path, without a public Worker hostname.

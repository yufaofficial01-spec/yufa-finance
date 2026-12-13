# YUFA Finance — Production Readiness & Remediation Ledger
**Last verified:** 2026-12-02  
**Production branch:** `main`  
**Production app:** `https://yufa-finance-access.pages.dev/`  
**Current release observed in source:** `1.4.21`

> **Historical snapshot — 2026-12-02.** This ledger records the state at that date and is not the active release checklist. Its former Workers-hosted application URL and any references to a secondary application origin are superseded. As of 2026-12-12, the canonical public application is `https://yufa-finance-access.pages.dev/`; Worker services are backend-only and must not be used as the app URL.

This document is the current remediation ledger. Older roadmap notes in `NEXT_REQUIRED_ACTIONS.md` and `README_FINAL_DEPLOY.md` are historical context and must not override the verified status below.

## Non-negotiable data-safety rules
- Never clear, reset, truncate, or replace production financial rows as part of a repair.
- Never auto-replace a non-pristine local snapshot when it may contain offline edits.
- Before any explicit device/cloud alignment, preserve and verify local and cloud snapshots.
- Treat revision conflicts as unresolved until the exact payload or a deliberate source-of-truth choice is verified.
- Deploy only from `main` after CI passes. Do not deploy an unverified branch.
- Keep Supabase publishable keys in browser code; never expose service-role/secret keys.

## Remediation priorities

| Priority | Workstream | Verified state | Required completion evidence |
|---|---|---|---|
| P1 | Offline-first financial writes | Main financial state still uses LocalStorage. Durable per-account IndexedDB outbox exists for cloud writes. | Complete IndexedDB primary-store integration only after migration, reload, quota, abort, tab-concurrency, and rollback tests pass. |
| P1 | Offline → cloud → other devices | Revision-safe RPC, bounded retry, per-account outbox, Realtime subscription, and 15-second polling exist. A reconnect/bootstrap gap and ambiguous non-pristine local/cloud mismatch required hardening. | Test offline edits, browser restart, reconnect, replay, conflict preservation, and two-device convergence in real browsers. |
| P1 | Network resilience | Main Cloudflare Worker and secondary Pages hostname are deployed. Pages automatic production deployment from `main` is enabled; preview deployments are disabled. On 2026-12-02, production smoke run #2 passed against the exact `main` commit, covering homepage, `/healthz`, six browser assets, Supabase Auth proxy, and live gold/silver/USD-IDR data. Worker deployment metadata confirms a 100% active version. Both paths remain within Cloudflare. | Complete cross-carrier/ISP testing and decide whether independent-provider hosting is required. Pages provides a second hostname and deployment path, not protection against a total Cloudflare outage or network block. |
| P1 | Full UI/browser regression | Static inventory and Node tests exist; the current button audit is not a real browser interaction test. | Add automated browser coverage for routes, visible controls, forms, core financial flows, offline/online behavior, and mobile viewport. |
| P2 | Authentication | Email/password, confirmation, reset/update, local sign-out, and session handling exist. Real hosted account round-trips remain a release gate. | Test signup/confirmation/login/reset/update/logout and multi-device sessions with controlled test accounts. |
| P2 | Notifications | Local/in-app notification surfaces exist. Service worker has no `push` event handler; background Web Push is not configured. | Decide reminder requirements; configure VAPID/server delivery securely if background push is required; test on supported devices. |
| P2 | Security | RLS enabled on six inspected public tables; browser uses publishable key. Supabase advisor still reports leaked-password protection disabled. The `main` history already contains an owner-approved exception for the current Supabase Free plan. | Preserve the documented exception, continue RLS/authorization testing, and re-evaluate if the plan or Auth configuration changes. No plan upgrade or weakening of password policy is part of this remediation. |
| P2 | Environment separation | The Supabase project named `yufa-finance-dev` is serving production Worker traffic. | Establish separate staging and production projects with verified migration, secrets, and deployment boundaries before using staging for future changes. Do not rename or migrate production data in-place. |
| P3 | Dependencies / CI | CI passed 76/76 tests on the prior production deployment. Wrangler is installed as floating major `wrangler@4`; deprecation warnings were observed. | Pin and verify exact tool versions, review transitive advisories, and preserve test→deploy dependency. |
| P3 | Documentation | `NEXT_REQUIRED_ACTIONS.md` and `README_FINAL_DEPLOY.md` contain outdated release numbers and conflicting stage notes. | Keep this ledger authoritative and reconcile historical docs without deleting useful history. |

## Completed focused code changes
PR #19: [Fix offline edit preservation during cloud recovery](https://github.com/yufaofficial01-spec/yufa-finance/pull/19) — merged to `main` as `b50d7c38f442af832ad61875740c548dff36fa62`.

- A pristine device may be initialized from cloud automatically.
- A non-pristine local snapshot or a pending outbox is treated as ambiguous; both versions are preserved and the user must choose the source of truth rather than silently losing possible offline edits.
- If a signed-in session is restored while the first cloud read fails, a one-shot reconnect retry re-runs baseline hydration when the browser reports the network online.
- Regression tests cover pristine-device detection and the reconnect/conflict guard.
- The Pages project is configured to deploy production commits from `main` automatically; preview deployments are disabled. The follow-up Pages verification PR #20 is also merged.

## Follow-up Pages verification PR #20

- PR #20: [CI verify Pages production deployment and fallback endpoints](https://github.com/yufaofficial01-spec/yufa-finance/pull/20) — merged as `26905fed9c76b019d152e3f0bbdfe80eef0b61c1`.
- Its pull-request CI run #465 completed successfully. The `test` job passed; the `deploy-production` job was skipped by design for the PR event.
- Cloudflare Pages API subsequently reported a successful production deployment for the exact merge commit `26905fed9c76b019d152e3f0bbdfe80eef0b61c1`, at the project production hostname.
- The production smoke workflow is configured to wait for `/build-info.json` to match the exact commit and then probe the homepage, `/healthz`, browser assets, Supabase Auth proxy, and market data. Its own GitHub Actions run/result has not yet been independently retrieved, and live HTTP checks from this environment were unavailable.
- Therefore the Pages build/deployment is confirmed successful by Cloudflare metadata, but the runtime smoke assertions remain unverified. Cross-carrier reachability also remains unverified.

## External gates that cannot be completed by source edits alone
1. The Pages project and Pages API access are now confirmed, and automatic production deployments from `main` are enabled. Live HTTP health/proxy verification and multi-network device testing remain outstanding.
2. Cross-ISP/carrier tests require actual devices and network paths; a successful Worker smoke test is not proof of universal reachability.
3. Background push requires protected server-side VAPID credentials and a delivery/scheduling path; no private key may be committed to the repository.
4. Leaked-password protection is disabled in Supabase Auth. The current plan constraint must be confirmed in the dashboard; do not silently upgrade or weaken password policy.
5. Staging/production separation requires an approved project/organization and migration plan; do not create a billable project or move production data without explicit cost and migration approval.

## Release acceptance criteria
A remediation is complete only when:
- code changes are reviewed and committed through a PR;
- all automated tests pass;
- browser/device acceptance evidence is recorded for affected flows;
- production deployment is triggered only from the verified `main` branch;
- post-deploy health, app assets, auth proxy, market data, and affected feature checks pass;
- no production data loss or unverified schema/config change occurred.

## Audit evidence carried forward
The prior audit observed 76/76 automated tests passing and a successful production Worker deployment. Recent edge logs showed successful authenticated data reads, save RPCs, Realtime handshakes, and no sustained 5xx pattern in the sampled window. These are point-in-time observations, not proof of cross-network availability or complete UI correctness.


## Follow-up: Pages production deployment verification (2026-12-02)

- The Pages project `yufa-finance-access` was configured to automatically deploy production commits from `main`; preview deployments remain disabled.
- PR #19 was merged as commit `b50d7c38f442af832ad61875740c548dff36fa62`. The Pages API confirmed a successful production deployment for that exact commit.
- A follow-up branch adds a source-commit stamp (`/build-info.json`) to the Pages bundle and a GitHub Actions production smoke workflow.
- The new workflow waits for the exact expected Git commit before checking the homepage, Worker `/healthz`, same-origin vendor/storage/service-worker assets, Supabase Auth proxy, and gold/silver/USD-IDR endpoint.
- This provides deployment evidence and detects stale Pages releases. It does not prove reachability on every carrier, ISP, firewall, or network that blocks Cloudflare.
- Live HTTP access from the assistant's web inspection environment was not available; the GitHub Actions production smoke workflow is intended to provide the authoritative runtime check after merge.


## Verified status update — 2026-12-02 21:09 WIB

- PR #19 and PR #20 are merged to `main`.
- PR #19 CI run #462 passed; PR #20 CI run #465 passed (test job); production deploy job was skipped on the PR event as designed.
- Cloudflare Pages production deployment for PR #20 merge commit `26905fed9c76b019d152e3f0bbdfe80eef0b61c1` reports `success`.
- The separate production smoke workflow's completed run and endpoint output have not yet been verified. Do not mark the live endpoint checks as passed until those logs are inspected.


## Verified status update — 2026-12-02 21:10 WIB (P1.1 network fallback)

- GitHub Actions application CI run #468 (`46899574244`) completed successfully on `main` commit `256d45ec10a782f9b260425f3decb17cc77c031b`: 80 tests, 0 failures. The production deployment job also completed successfully.
- GitHub Actions Pages production smoke run #2 (`46899574438`) completed successfully on the same exact commit. The workflow confirmed that Pages served the expected commit, the homepage contained the YUFA Finance title, `/healthz` returned `ok: true`, and all six required browser assets returned success.
- The same smoke run verified the same-origin Supabase Auth health proxy and validated live gold, silver, and USD/IDR market-data responses.
- Cloudflare API metadata confirms Pages project `yufa-finance-access` is connected to GitHub `main`, automatic production deployments are enabled, preview deployments are disabled, and the latest production deployment for commit `256d45ec10a782f9b260425f3decb17cc77c031b` completed successfully.
- Cloudflare Worker `yufa-finance` has a latest deployment with version `4e500c9b-a66a-43d3-9a6c-b5acfe17e816` receiving 100% traffic. This is deployment metadata, not a claim of cross-carrier reachability.
- **P1.1 complete:** secondary Pages hostname and automated deployment/runtime smoke verification are proven.
- **Still open:** cross-carrier/ISP testing requires physical devices and distinct networks; both hostnames are Cloudflare-hosted, so independent-provider redundancy is not yet implemented or claimed.
- No user financial rows, Supabase schema, credentials, or production data were modified by this verification.

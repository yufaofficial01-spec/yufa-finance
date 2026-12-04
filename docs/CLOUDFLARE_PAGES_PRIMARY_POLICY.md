# YUFA Finance Cloudflare Workers Production Policy

**Status:** Adopted  
**Effective date:** 2026-12-04  
**Scope:** All future YUFA Finance application development, testing, and production releases.

## 1. Platform decision

Cloudflare Workers with Static Assets is the sole canonical production deployment target.

- Worker: `yufa-finance`
- Production URL: `https://yufa-finance.yufaofficial01.workers.dev`
- Account workers.dev subdomain: `yufaofficial01`
- Configuration: `wrangler.jsonc`
- Static asset output: `dist`
- Production branch: `main`

The `workers.dev` hostname is assigned and operated by Cloudflare. The account controls its Worker name and deployment, but does not own or administer the parent `workers.dev` DNS zone. DNS records or custom domains cannot be created beneath that parent hostname.

## 2. Workers-first release rule

For every future application change:

1. Inspect and modify the Workers production source/build path first.
2. Run automated tests and the Wrangler dry-run build.
3. Deploy only from verified `main` after required checks pass.
4. Verify the live Worker URL, `/healthz`, homepage, browser assets, same-origin Supabase proxy, and critical application APIs.
5. Treat a change as incomplete until the exact production Worker deployment is verified.
6. Keep one canonical production hostname and one source of truth.

Do not deploy application changes to Pages as a parallel or competing production release.

## 3. Pages fallback

The existing Pages project may remain temporarily available as a migration/diagnostic fallback. Its workflow is manual-only and must never deploy automatically on a push to `main`. Do not delete the Pages project until Workers has passed device, network, authentication, data-integrity, and rollback acceptance.

## 4. Cellular-network limitations

Both Pages and Workers are Cloudflare edge services. A successful Wi-Fi test does not prove cellular reachability. The `workers.dev` parent zone is Cloudflare-managed; YUFA Finance cannot change its DNS or override filtering imposed by an ISP. If a carrier filters the Cloudflare IP prefixes or the `workers.dev` hostname, changing Worker application code cannot force the carrier to pass the traffic.

Network diagnosis must distinguish DNS resolution, TCP/TLS connection, HTTP response, and application/API failures. A failed connection with no Cloudflare response headers may indicate that traffic never reached Cloudflare. Record actual device, carrier, timestamp, DNS result, HTTP status, and CF-Ray when available.

Do not claim that XL blocks all `workers.dev` traffic without device-level DNS and route evidence. Do not claim the issue is fixed until the user's XL device can load the production URL and complete authentication and data hydration.

## 5. Data safety and release controls

- Preserve all production financial records.
- Never clear, reset, truncate, or overwrite production data as a deployment shortcut.
- Never expose Supabase service-role keys, private VAPID keys, or other server secrets in browser assets or source control.
- Preserve backup-before-restore, revision checks, and conflict handling.
- A failed build, missing required configuration, failed test, or unverified production deployment is a release blocker.
- Rollback of Worker code must not be treated as database rollback.

## 6. Required release record

For each production change, record:

- Git commit SHA and Worker version/deployment ID.
- Build and automated-test results.
- Live health and critical asset checks.
- Authentication, cloud hydration, and sync checks.
- Device/network checks, including Wi-Fi and cellular.
- Known limitations or external carrier blocks.

**Binding project rule:** Workers first, one production hostname, production verification required before declaring completion.

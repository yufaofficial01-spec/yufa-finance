# YUFA Finance — Network Reliability & Application Audit
Date: 2026-11-30
Repository baseline: main at 8f1765ac3b33ce205b20239cf69a08c9608e2ffb
Production Worker before this patch: yufa-finance / version c9425f2f-64f9-4da7-9e6c-096bdbbb86a1

## Findings and changes

1. **Third-party runtime dependencies** — The main HTML loaded Tailwind from cdn.tailwindcss.com, Chart.js from jsDelivr, and fonts from Google Fonts. A Wi-Fi or mobile carrier route that blocks one of those hosts could leave the interface or charts incomplete even while the app host is reachable.
   - Changed the app to load Tailwind and Chart.js from same-origin /vendor assets.
   - Removed the Google Fonts runtime dependency; the existing system-font fallback remains.
   - The deployment workflow packages Supabase JS 2.119.2 and Chart.js 4.4.4 from pinned npm versions and downloads the pinned Tailwind 3.4.17 browser runtime during CI, not on the user's device.
   - The service worker pre-caches all three libraries.

2. **Direct browser connection to Supabase** — The browser previously called the *.supabase.co project host directly. That created a second network destination that may be filtered or routed poorly by some mobile networks.
   - Changed the client base URL to the same-origin /supabase path on the YUFA Finance Worker. The Supabase JS client resolves Auth, REST, Storage and Realtime service paths relative to this base URL.
   - Added a fixed-origin Worker proxy for Auth, REST, Realtime, Storage, Functions, and GraphQL v1 routes.
   - HTTP requests preserve the original method, headers, API key, authorization and body. Proxy responses are marked no-store.
   - Realtime WebSockets are explicitly upgraded to Supabase and bridged in both directions using a WebSocketPair, including half-open close handling.
   - The proxy only forwards an explicit service-path allow-list to the one configured Supabase project. It is not an arbitrary open proxy.
   - Existing Supabase RLS and account ownership rules remain the security boundary.

3. **Service-worker API cache risk** — The old generic same-origin GET cache path could also cache cloud API GET responses. Serving a stale authenticated response is not acceptable for finance data.
   - Added an explicit /supabase/* bypass that always goes to the network with cache: no-store.
   - Added the new vendor assets to the offline app shell and bumped the shell cache to v42.

4. **Transient login failures** — Login retries previously recognized network-shaped messages but did not consistently retry HTTP 5xx responses from a reverse proxy.
   - Login and Admin Center now use the shared retry classifier for transient HTTP/network failures.
   - Credentials and non-transient invalid-credential responses are not rewritten as network errors.

5. **Deployment verification** — The deployment workflow checks the Worker health route, homepage, all same-origin vendor assets, and the Supabase Auth health route through the proxy using the existing browser publishable key. The first probe returned HTTP 401 because the health check omitted that required API-key header; the probe was updated to send the same public headers as the app client.

## Preserved

- No Supabase tables, migrations, RLS policies, finance records, account credentials, or user sessions were modified by this source patch.
- The publishable key remains the only browser key; no service-role or secret key was added to client code.
- Existing cloud revision checks, offline outbox, conflict preservation, backup/restore, Admin Center and app features remain in place.
- Existing email/password-only account flow remains unchanged.

## Audit inventory

- The current HTML contains 91 literal button elements, including template-generated controls. Static source inspection found click, change and submit listeners; the project has automated tests for navigation, backup/restore, reports, notifications, Admin Center, financial calculations and cloud sync.
- This inventory is not proof that every dynamic button has been exercised on every browser/device. Real UI acceptance still needs to be completed on iPhone and Android.
- The app can continue local work while offline, but login and cloud sync necessarily require a working internet path. A device operating system can also suspend background work while the PWA is closed.

## External acceptance gates

- Verify sign-in, password recovery, cloud save/read, Realtime, and reconnect replay on both Wi-Fi and cellular data using physical iPhone and Android devices.
- Some networks may block both YUFA Cloudflare hostnames (Workers and Pages) or Cloudflare itself; no application can guarantee access on every possible ISP, captive portal, DNS filter, or outage. The same-origin proxy removes the separate direct Supabase-host dependency for supported API traffic.
- Supabase Security Advisor still reports leaked-password protection disabled. This is an Auth dashboard setting and is not changed by this source/deployment patch.
- Six unused-index notices remain informational on legacy family tables; those indexes/data were not removed because family tables are outside current product scope.
- Browser push delivery/scheduled reminders remain dependent on the existing platform/permission and server-side delivery setup; no Web Push/VAPID secrets were introduced.

## Verification status

CI and production smoke-test results are recorded by the GitHub Actions run triggered by this commit. Device-level Wi-Fi/cellular acceptance is intentionally marked pending until tested on the actual devices.


## Secondary hostname

- The Cloudflare Pages fallback workflow now packages the same pinned browser libraries and stages the same proxy Worker as Pages advanced-mode `_worker.js`. Its deployment is conditional on Pages project permission; the current token lacks that permission, so this secondary hostname remains pending while the primary Workers deployment uses its separate Workers permission.

# YUFA Finance Cloudflare Pages Primary Policy

**Status:** Adopted  
**Effective date:** 2026-12-04  
**Scope:** All future YUFA Finance application development, testing, and production releases.

## 1. Platform decision

Cloudflare Pages is the canonical production platform and the primary target for all YUFA Finance application changes. The production Pages project is:

- Project: `yufa-finance-access`
- Production hostname: `https://yufa-finance-access.pages.dev`
- Production branch: `main`
- Build command: `bash scripts/build-pages.sh`
- Build output: `dist`

Pages is the production source of truth for the application experience used across desktop, iPhone/iPad, and Android devices.

## 2. Pages-first change rule

For every future application change:

1. Inspect and modify the Pages production source/build path first.
2. Run the relevant automated tests against the Pages build output and Pages Functions behavior.
3. Deploy from the protected, verified `main` branch through the Pages Git integration.
4. Verify the live Pages production deployment, not merely a local build or a skipped preview.
5. Confirm that the production deployment corresponds to the intended `main` commit and that critical routes, assets, authentication, cloud sync, and PWA behavior work.
6. Treat a change as incomplete until the Pages production deployment has been verified.

Do not independently release an application feature to a separate Workers application and assume Pages has inherited it.

## 3. Workers relationship

Cloudflare Workers is not the canonical application deployment target. Existing Workers code, APIs, or deployment workflows may be inspected as compatibility references or retained when required by Pages Functions/runtime architecture. They must not become a competing source of truth for the user-facing application.

Do not make unrelated Workers application changes as part of routine feature work. If a backend/runtime change is technically required for Pages to operate, document why it is required, preserve the Pages-first implementation and release path, and verify the complete behavior through the Pages production hostname.

Where Pages Functions use the Workers runtime internally, that implementation detail does not change the deployment authority: Pages remains the production platform.

## 4. Parity and device/network acceptance

The goal is consistent functionality through the Pages production hostname across supported devices and network types. Acceptance checks must include:

- Desktop browser over Wi-Fi and, where practical, a mobile hotspot/cellular connection.
- iPhone/iPad Safari and installed PWA behavior.
- Android browser and installed PWA behavior.
- Authentication, account hydration, financial data persistence, cloud synchronization, and offline/online recovery.
- Service worker registration, cache update behavior, and web push capability where configured.

Wi-Fi versus cellular availability is not inherently a Pages-only capability; both Pages and Workers are Cloudflare edge-hosted services. Pages is selected here as the canonical product/deployment target by project decision. Actual cellular reachability must be verified against the Pages production hostname and the user's carrier/network conditions.

## 5. Data safety and release controls

- Preserve all existing production financial records.
- Never clear, reset, truncate, or overwrite production data as a deployment shortcut.
- Never place Supabase service-role keys, private VAPID keys, or other server secrets in browser assets or source control.
- Public browser configuration (including the VAPID public key) may be delivered to the client only after format and environment validation.
- A failed build, missing required configuration, failed test, or unverified Pages production deployment is a release blocker.
- Rollback and deployment operations must not be treated as database rollback.

## 6. Required release record

For each production change, record:

- Git commit SHA deployed to Pages.
- Pages deployment ID and environment.
- Build and automated-test results.
- Live production health and critical asset checks.
- Device/network checks relevant to the changed feature.
- Known limitations or blocked external configuration.

**Binding project rule:** Pages first, Pages production verified, then consider the work complete.
# YUFA Finance — Membership & Midtrans Billing

Status: implementation in feature branch / Draft PR #120. This document describes the current code boundary; it is not evidence that a database migration, merchant setup, or production deployment has occurred.

## Product prices approved for the current implementation

| Package | Price | Duration |
|---|---:|---|
| Bulanan | Rp19.900 | 1 calendar month |
| Tahunan | Rp119.000 | 12 calendar months |
| Lifetime | Rp199.000 | No membership expiry |

Prices are read from `public.yufa_membership_packages`. The order RPC snapshots the active database price, package name, currency (IDR), and duration. A browser-supplied amount is not accepted as the charge amount.

Annual savings against 12 monthly payments: Rp119.800. Lifetime is Rp80.000 above one Annual purchase and Rp39.000 below two Annual purchases. These comparisons are calculated from the active catalogue, not hard-coded into a checkout amount.

Lifetime means that the membership entitlement has no expiry timestamp. It is not a promise that infrastructure, cloud services, support, or third-party services will continue indefinitely.

## Payment provider

Midtrans Snap is the sole payment gateway in this product implementation. Do not add another provider or expose an alternative checkout path.

The backend creates Snap transactions using the database order snapshot and the server-side Server Key. The frontend receives only the Midtrans `redirect_url`. It does not receive the Server Key or Signature Secret Key and cannot specify the amount.

The Snap request currently sets a 30-minute expiry to align with the database order TTL. The app intentionally omits the optional `enabled_payments` restriction, so Snap can display all payment channels active for the merchant account (subject to Midtrans eligibility and activation). This can include supported cards, bank/virtual-account transfers, e-wallets, QRIS, over-the-counter outlets, and cardless-credit methods where the merchant is approved. The app UI explains that the actual set depends on merchant activation; no channel is promised unless it is visible in the merchant's active configuration.

## Backend routes introduced

- `POST /billing/midtrans/orders` — verifies the user's Supabase session, creates an idempotent DB order from the server catalogue, then creates the Snap checkout.
- `GET /billing/membership/overview` — reads the signed-in user's catalogue, entitlement, and order history under user RLS.
- `GET /billing/midtrans/orders/{order_code}` — reads one order owned by the signed-in user.
- `POST /billing/midtrans/orders/{order_code}/refresh` — verifies current status with Midtrans Get Status API and processes only a signed, verified response.
- `POST /billing/midtrans/notifications` — validates notification signature, independently retrieves status from Midtrans, validates its status signature and then calls the service-role-only database RPC.
- `GET /billing/admin/reviews` — invokes an owner-guarded read-only queue for exceptional transactions.

The current route requires the `/billing/*` Worker-first route in both Worker configs. The route is source code only until a production-approved deployment occurs.

## Verification and entitlement rules

1. The notification signature is SHA-512 over `order_id + status_code + gross_amount + SignatureSecretKey`. The Signature Secret Key is a separate server-side environment secret; it must not be assumed to equal the Server Key.
2. The Worker calls Midtrans Get Status API using the Server Key and verifies the returned `signature_key` independently.
3. The order ID, transaction ID, IDR currency, and exact integer amount must match the order snapshot.
4. Only a verified status code `200`, `fraud_status=accept`, and transaction status `settlement` or `capture` can activate membership. Any other fraud status is held for manual review.
5. `pending`, `deny`, `cancel`, `expire`, `failure`, unknown status, challenge, mismatch, or unverifiable status never grants access. Exceptional cases are routed to review.
6. Database event keys and provider transaction IDs are unique. The processing RPC is service-role-only and updates payment, order, entitlement, webhook record, and audit log within one transaction.
7. A repeated event is ignored. A late non-success event cannot downgrade a paid order. Verified refund/chargeback events revoke only the entitlement created by that order; partial refund requires manual review.
8. Monthly and Annual renewals extend from the later of the current unexpired entitlement end date or the verified payment timestamp. Lifetime has `expires_at = NULL` and cannot be overwritten by an ordinary recurring renewal.

The frontend redirect is only a return path. It is never used as proof of payment or as the trigger for entitlement activation.

## Required server-side environment variables

Set these as Cloudflare Worker secrets/variables through the authorized deployment workflow, not in source code or chat:

| Name | Purpose |
|---|---|
| `MIDTRANS_ENV` | `sandbox` during testing; production is rejected unless explicitly enabled |
| `MIDTRANS_SERVER_KEY` | Server-to-server Snap creation and Get Status authentication |
| `MIDTRANS_SIGNATURE_SECRET_KEY` | Dedicated signature verification secret |
| `SUPABASE_SERVICE_ROLE_KEY` | Worker-only access for restricted billing mutation RPCs |
| `YUFA_APP_ORIGIN` | HTTPS application origin used as the Snap finish callback; expected app origin is `https://yufa-finance-access.pages.dev` |

`MIDTRANS_CLIENT_KEY` is not needed by the current redirect-based checkout because the browser does not initialize Snap.js. If the integration later changes to Snap.js, add only the public Client Key through an approved change; never expose either server-side secret.

Keep `MIDTRANS_ENV=sandbox`. Do not set `MIDTRANS_PRODUCTION_ENABLED=true` until the merchant account, credentials, notification route, enabled payment methods, database migration, test results, and explicit CEO approval are verified.

## Notification URL

Configure the Midtrans dashboard to send HTTP notifications to:

`https://yufa-finance-access.pages.dev/billing/midtrans/notifications`

The public application is deployed on Cloudflare Pages at `https://yufa-finance-access.pages.dev`. The Pages deployment includes the `_worker.js` runtime and serves both the app UI and `/billing/*` backend routes on the same Pages origin. The standalone `yufa-finance` Worker deployment is a backend/runtime component, not the public application link. Configure this Pages-origin notification URL only after the Pages release containing the billing handler is deployed and the HTTPS webhook smoke test passes. Do not use a `workers.dev` URL as the application link or Midtrans notification URL.

## Cost notes (public Midtrans pricing page, checked 11 December 2026)

Midtrans' public general pricing page currently displays general rates such as Bank Transfer/Virtual Account Rp4.000 per successful transaction, QRIS 0.7%, GoPay 2%, ShopeePay 2%, DANA 1.5%, OVO 1.5%, and card 2.9% + Rp2.000. The page states that gaming and digital-product companies may have different rates, and its fee footnote says applicable charges are subject to PPN. These are public indicative rates, not a merchant quote for YUFA Finance.

The same public page describes no monthly subscription or integration fee for its general payment gateway service. This does not guarantee YUFA's merchant category, settlement, refund, or tax treatment. Obtain written confirmation from Midtrans for a digital subscription product before production launch.

References:
- Midtrans Snap integration: https://docs.midtrans.com/docs/snap-snap-integration-guide
- Midtrans Get Transaction Status: https://docs.midtrans.com/reference/get-transaction-status
- Midtrans Access Keys: https://docs.midtrans.com/docs/access-keys
- Midtrans Pricing: https://midtrans.com/pricing

## Migration and operational boundaries

- `20261211091000_yufa_membership_billing_foundation.sql` and `20261211133000_yufa_midtrans_snap_activation.sql` are additive migrations in the feature branch. Neither has been applied to development, staging, or production databases in this work.
- Never run a production migration, alter current account entitlements, or lock existing users without a separately approved legacy-access policy.
- Do not add or activate paid infrastructure, change Cloudflare/Supabase billing plans, or enable production processing without CEO approval.
- No secret values are stored in this document or the repository.
- Existing finance tables and financial records are not modified by these migrations.

## Remaining production-readiness gaps

- Apply and verify both migrations in an isolated disposable Supabase test project; inspect resulting constraints, RLS, and RPC grants.
- Configure sandbox secrets in the Worker and verify the public webhook route.
- Complete a real Midtrans Sandbox transaction for every method available in the merchant sandbox and test webhook retries, pending, expiry, denial, capture/fraud, settlement, refund, and renewal. Snap includes only channels active for the merchant; omitting `enabled_payments` does not activate methods that the merchant has not enabled.
- For DANA, retrieve transaction status using Midtrans `transaction_id` only; do not fall back to `order_id` because Midtrans documents that DANA status lookup requires the transaction ID.
- Finish the owner review dashboard/actions and email/in-app payment notifications.
- Define and implement the entitlement gate for protected app operations. This must not cause legacy accounts to be mass-locked or financial data to be deleted.
- Define the product policy for expired memberships (for example, read-only access/export) before enforcing a global gate.
- Verify expiry transitions and user-visible membership notifications.
- Review all RPCs and run database-backed integration tests before production activation.

A passing static test or GitHub Actions run does not prove a transaction succeeded against Midtrans Sandbox. No real payment, database migration, production secret configuration, or production deployment is claimed by this change.

# YUFA Finance Membership and Billing

## Initial catalog

| Package | Initial price | Duration |
|---|---:|---:|
| Monthly | Rp19.900 | 1 month |
| Annual | Rp119.000 | 12 months |
| Lifetime | Rp199.000 | No expiry |

Prices must be read from the database. Each order must retain an immutable snapshot of package name, price, currency, and duration.

## Dynamic marketing calculations

- Annual saving = (Monthly price × 12) − Annual price.
- Lifetime difference vs Annual = Lifetime price − Annual price.
- Lifetime difference vs two Annual purchases = (Annual price × 2) − Lifetime price.
- Compare only packages currently active. A negative result is a premium, not a saving.

At the initial catalog: Annual saving Rp119.800; Lifetime is Rp80.000 above Annual; two Annual purchases total Rp238.000; Lifetime is Rp39.000 less than two Annual purchases.

## Payment gateway research

Official published pages reviewed on 11 December 2026:

- Midtrans: bank/virtual account Rp4.000 per successful transaction; QRIS 0.7%; GoPay 2%; ShopeePay 1.5%; DANA 1.5%; OVO 1.5%; cards 2.9% + Rp2.000. The provider states no monthly or integration fee on its general pricing page. Digital-product merchant categories may have different rates. https://midtrans.com/pricing
- Xendit: its Indonesia pricing page lists QRIS 0.7% plus Rp4.000 processing. Other methods can include a payment-method charge plus processing; bank VA fees vary by route/bank. Taxes may apply and merchant onboarding/activation is required. https://www.xendit.co/id/biaya

These are published general rates, not a merchant quote or approval. Before selecting a provider, confirm eligibility for a digital subscription service, actual rates, settlement/payout costs, tax treatment, refund costs, and onboarding requirements. No provider account or production credential has been assumed or activated.

## Security requirements

- Never grant paid access based on frontend state or a browser redirect.
- Create orders on the server and snapshot current package terms.
- Verify provider signatures on a trusted backend, then validate order ID, amount, currency, status, and transaction identity.
- Enforce idempotency and replay protection before changing entitlement.
- Keep provider secrets in server-side environment secrets only.
- Manual approval must be a privileged backend operation with an administrator identity, reason, and audit record. WhatsApp is only a support channel, not proof of payment or authorization.
- RLS must restrict order/payment/entitlement reads to the owning user; clients must not directly write billing state.

## Status and data preservation

Use the requested membership statuses: unpaid, pending_payment, active, expired, suspended, cancelled, refunded, lifetime. Lifetime has no expiry. Expiration or suspension never deletes the account or financial data. Existing users must not receive Lifetime automatically or be mass-locked without an explicit migration policy.

## Infrastructure cost controls

No paid plan, VPS, new domain, paid API, or paid resource is activated by this workstream. Cloudflare Free, Supabase Free, and GitHub Free remain the target subject to quotas. Payment processing fees are separate from infrastructure cost.

## Production readiness boundary

Do not enable production billing until checkout creation, provider webhook verification, payment UX, manual review workflow, admin dashboard, expiry handling, entitlement checks on every protected backend path, and isolated security tests are implemented and verified. A schema or documentation change alone is not a completed payment system.
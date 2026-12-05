# YUFA Finance — Investment Inventory and Manual Valuation

## Scope

The Investments page is reachable from Menu and is an account-scoped inventory of assets categorized as gold and silver. Each asset stores a free-text identity entered by the user, weight in grams, purity, purchase price per gram, and optional manually entered current price per gram.

## Identity and valuation policy

- Asset identity is free text. The form does not offer a fixed brand, provider, product, or market catalog.
- Purchase price per gram is historical acquisition information entered by the user.
- Current price per gram is entered and refreshed manually by the user. The investment valuation engine does not fall back to live spot prices or provider quotes.
- Current asset value = grams × manual current price per gram × purity / 999.9.
- Purchase basis = grams × purchase price per gram × purity / 999.9.
- Unrealized gain/loss and percentage are shown only when both purchase price and manual current price are available.
- If no manual current price is entered, the portfolio uses purchase basis for the financial balance fallback and explicitly does not present it as current market value.
- No automatic price polling, market-price refresh controls, or external quote requests are used by the Investments page.
- Existing legacy quote snapshots and legacy identity fields may remain in account data for backward compatibility; they are not used to calculate current investment value.

## Compatibility and data safety

- Existing investment records, wallet IDs, transactions, and financial storage are preserved. This UI change does not delete or rewrite user investment data and does not change Supabase schemas.
- Existing investment identity metadata is used as an editable initial value when opening older records; the user can replace it with any text.
- No production financial rows are cleared, reset, or overwritten by this feature.

## Financial Health score and history coverage

The Financial Health score is calculated from all valid, non-deleted, non-voided transactions retained in the account up to the current as-of date:
- 50% lifetime cashflow/savings rate since the earliest recorded transaction.
- 30% current-period budget utilization.
- 20% current active-bill status.

Available indicator weights are normalized when some indicators have no data; coverage is shown. If no measurable indicator exists, the score remains a provisional 50/100 and is labelled "Skor Awal". The dashboard also shows lifetime transaction totals, asset composition by wallet type, lifetime expense composition by category, and the total of currently active bills. "All history" means all valid history currently present and synced in the user's YUFA Finance account; data that was never entered or synced cannot be inferred.

## Compatibility and non-goals

- Existing cash, bank, e-wallet, savings, transaction, budget, bill, and investment records are retained.
- Existing financial storage and Supabase schemas are not changed by this feature.
- Market display is informational only; it is not an order-placement or provider transaction integration.
- No provider price is claimed as a guaranteed execution price. Actual transaction prices and fees remain subject to each provider's own terms and confirmation.
- Before commercial production use, confirm each upstream provider's terms, permitted usage, rate limits, and any required commercial plan. Keep private API keys on the server; never put them in browser code.

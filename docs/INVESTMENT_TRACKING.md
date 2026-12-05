# YUFA Finance — Investment Inventory

## Scope

The Investments page is reachable from Menu and is an account-scoped inventory of assets categorized as gold and silver. It displays the user's recorded asset name, metal category, product/asset identity label, weight in grams, and purity. Users can add, edit, and review their own investment records.

## Product and valuation policy

- The page is intentionally inventory-only. It does not display current market prices, provider price cards, spot references, price-refresh timestamps, automatic synchronization controls, market valuations, or unrealized gain/loss estimates.
- Product identity choices are retained as descriptive labels for existing records and are not presented as verified live-price sources.
- The optional average purchase cost per gram remains historical acquisition information in the wallet record; it is not treated as a current market price.
- Legacy quote fields and previously stored quote snapshots may remain in existing account data for backward compatibility, but the Investments page does not render them or request fresh market quotes.
- Existing investment records, wallet IDs, transactions, and financial storage are preserved. This UI change does not delete or rewrite user investment data and does not change Supabase schemas.

## Compatibility

- Existing cash, bank, e-wallet, savings, transaction, budget, bill, and investment records are retained.
- No production financial rows are cleared, reset, or overwritten by this feature.
- Existing investment data remains editable; new records are categorized by gold or silver and retain weight and purity.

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

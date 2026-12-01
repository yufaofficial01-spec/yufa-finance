# YUFA Finance — Investment Tracking

## Scope

The Investments page is reachable from Menu. Investment wallets record metal type, selected provider/product identity, physical/digital/reference type, grams, purity, optional average purchase cost per gram, and an optional per-wallet manual valuation override. The same product catalogue is used by the market display and wallet editor so the selected provider/product resolves to the corresponding quote ID.

## Market catalogue and data sources

The market catalogue is organized by metal (gold and silver), provider, and product form (digital, physical, or reference). Each product card shows only values that were successfully parsed and validated from its source:
- **Harga beli / gram**: the price the user is quoted when buying from that provider.
- **Harga jual / gram**: the amount the provider publishes for the user to sell back / redeem, where available.
- **Harga referensi / gram**: a non-transactional spot or aggregator reference. It must not be mistaken for a provider's retail buy or buyback price.

The Cloudflare Worker uses fixed upstream URLs; callers cannot supply arbitrary upstream URLs. Sources currently registered for best-effort parsing are:
- **Galeri24** — product-level physical gold retail and buyback tables: https://galeri24.co.id/harga-emas/
- **IndoGold** — public gold price page and physical silver product tables: https://www.indogold.id/ and https://www.indogold.id/harga-emas-hari-ini
- **ANTAM Logam Mulia** — public gold/silver price page and gold buyback page: https://www.logammulia.com/id/harga-emas-hari-ini and https://www.logammulia.com/id/sell/gold
- **ShariaCoin** — public gold and silver price pages: https://www.shariacoin.co.id/harga-emas and https://www.shariacoin.co.id/harga-perak
- **iBank BPRS Attaqwa** — public product site for GoldSaving and SilverSaving: https://portal.ibank.co.id/ibank-v3/home.do
- **Treasury** — public digital-gold site: https://www.treasury.id/
- **Gold-API + Open ER API** — global XAU/XAG spot in USD/troy ounce plus USD/IDR conversion. These spot values are displayed inside the metal catalogue as references, not separate brand prices.
- **Harga-Emas.org** — secondary silver market reference/aggregator only: https://harga-emas.org/perak. It is not treated as an official retail provider.

A provider being registered does not mean its latest price is always publicly accessible. Some sites render data dynamically, require an authenticated app/session, block automated requests, or do not expose a stable public price-per-gram value. In those cases the source status remains unavailable and the UI displays no invented number. A zero value is always rejected. No private credentials or logged-in customer data are scraped.

## Per-gram normalization and timestamps

Spot prices are converted with 31.1034768 grams per troy ounce and the retrieved USD/IDR rate. Physical-product prices are divided by the exact source product weight only where a dated product row explicitly supplies both the weight and total price; the source reference weight is retained and shown. Galeri24's brand catalogue requires an explicit 1 g row for its 1 g brand quote. IndoGold silver bars can use the smallest published weight as the reference basis, with that weight identified in the UI. This effective per-gram figure is not a claim that the provider sells a 1 g bar.

Every product stores its provider ID, product ID, metal, product form, source URL, source publication date (when present), fetch timestamp, and normalized per-gram price fields. The UI never treats the fetch timestamp as the source's publication date. Source values older than the allowed freshness window are flagged; missing publication dates are identified separately.

## Wallet selection and asset valuation

- The gold/silver selector is shared. Changing metal filters the same unified product catalogue; digital, physical, and reference products use the same provider/product identity model.
- For a selected provider/product, valuation uses that exact product's user-sell/buyback price per gram when the quote is valid and fresh.
- If the selected provider has no valid sell-back quote, YUFA Finance does **not** silently substitute another provider's quote or global spot. The asset falls back to its recorded purchase-cost basis if present; otherwise no current market valuation is asserted until a valid quote arrives.
- A wallet explicitly set to a spot/reference product uses XAU or XAG spot, converted to IDR/gram and adjusted for purity.
- A per-wallet manual current price overrides the automatic quote only for that wallet and is labelled as a user-entered value, not an official source quote.
- Formula: grams × selected provider's user-sell price per gram × purity / 999.9.
- Unrealized gain/loss compares current valuation with the recorded average purchase cost per gram; the app displays the amount and percentage only when a valid purchase basis exists.

## Refresh behavior

The market request bypasses the service-worker cache. The app attempts refresh when the Dashboard, Wallets, or Investments page is entered with a quote older than five minutes, after the app becomes visible if stale, immediately after network reconnection, and on a five-minute foreground interval. Public source HTML is cached at the Cloudflare edge for up to five minutes to reduce unnecessary upstream requests; spot feed caching is separately bounded. This is a best-effort refresh cadence, not a claim that upstream prices change at that frequency.

If an upstream source is unavailable, the last valid snapshot is retained for display with its source date and stale status. The UI must not present an old fetch as a new source price.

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

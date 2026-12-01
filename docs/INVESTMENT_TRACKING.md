# YUFA Finance — Investment Tracking

## Scope

This release adds an Investments page reachable from the main Menu and adds metal details to the existing Investment wallet type. Gold and silver are tracked by quantity in grams, purity, product identity, and optional average purchase price per gram.

## Valuation

- Gold: XAU spot price.
- Silver: XAG spot price.
- USD prices are converted to IDR using the public USD/IDR rate endpoint.
- Troy ounces are converted to grams using 31.1034768 g per troy ounce.
- Purity adjustment: spot IDR/gram × purity / 999.9.
- Asset value: grams × purity-adjusted IDR/gram.
- If a current quote is unavailable, the last valid quote is retained. If no quote exists, the optional recorded purchase cost is used as a temporary basis; otherwise the metal asset contributes zero until a quote is available.

## Data sources and limits

The Cloudflare Worker calls fixed upstreams only:
- Gold-API spot endpoints for XAU and XAG (USD per troy ounce).
- Open ER API for USD/IDR conversion.

The app refreshes when the Investments, Wallets, or Dashboard page is entered if the stored quote is from a different local date, when the app becomes visible/online, and at an hourly foreground check. A local-date marker avoids UTC/local-day rollover errors. The Worker caches upstream responses for 60 seconds. The service worker bypasses its offline cache for /market-data/ so cached data is not presented as a fresh quote.

Before production commercial use, confirm the current upstream provider terms and permitted usage volume. If a provider requires a commercial plan or key, use an approved plan and keep any secret on the server side; do not place private API keys in browser code.

**Brand identity is not a brand-specific quote.** Antam, Antam via Pegadaian, UBS, UBS via Pegadaian, Galeri24, Lotus Archi, EMASKU/Hartadinata, and generic bullion are available as product labels. Until YUFA has an approved commercial data agreement/API for each issuer, their valuations use the common metal spot reference. Retail premiums, taxes, minting costs, and dealer buyback spreads are not inferred or fabricated. Silver product labels and purity can be customized; spot value does not include a physical-product premium.

## Financial Health score

When there are no measurable indicators, the UI displays a neutral provisional score of 50/100 with a "Skor Awal" label and zero coverage. This is not represented as a measured health assessment. As data becomes available, the existing weighted indicators are normalized over the available weights and the measured coverage is shown.

## Compatibility

- Existing cash, bank, e-wallet, and savings wallets retain their previous balance calculation.
- Existing investment wallets without a metal subtype remain editable for backward compatibility.
- New metal wallets store grams, purity, product identity, and optional purchase cost.
- Market quotes are stored in the normal application state and therefore follow the existing local/cloud persistence pipeline.

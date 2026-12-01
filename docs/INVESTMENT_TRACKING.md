# YUFA Finance — Investment Tracking

## Scope

The Investments page is reachable from Menu. Investment wallets record metal type, product identity, grams, purity, and optional average purchase cost per gram.

## Live and daily price feeds

The Cloudflare Worker uses fixed upstreams and validates returned numeric values:
- Gold-API XAU and XAG endpoints for global spot prices in USD per troy ounce.
- Open ER API for USD/IDR conversion.
- Galeri24's published gold price page for product-level Indonesian retail and buyback tables: https://galeri24.co.id/harga-emas/

The app converts spot prices with 31.1034768 grams per troy ounce. Spot quotes are converted to IDR/gram. The product parser reads the Galeri24 page's dated tables, including the listed product weights, selling prices and buyback prices. It selects the 1-gram row when available; otherwise it uses the largest listed weight and divides the published total by that weight to show an effective price per gram. The reference weight remains visible in the UI.

The published Galeri24 table contains product categories such as Galeri24, Antam (Pegadaian), Antam Non-Pegadaian, UBS, Antam Mulia Retro, Lotus Archi, UBS themed products, Baby Series, Batik Series, Dinar G24 and Sentra Buyback. Product coverage follows what the source currently publishes; the app does not invent missing rows.

## Asset valuation

- Gold wallets use the selected product's published buyback price per gram, adjusted for the wallet's purity. If that product has no buyback price, valuation falls back to XAU spot; it does not substitute the retail selling price.
- Silver wallets use XAG spot converted to IDR/gram, adjusted for purity. The spot quote is not represented as a physical brand's retail or buyback price.
- Formula: grams × price per gram × purity / 999.9.
- If a current quote is unavailable, the last valid quote is retained and shown with its source date. If no quote exists, the optional recorded purchase cost is a temporary basis; otherwise the metal asset contributes zero until a valid quote arrives.

## Refresh behavior and timestamps

The app refreshes when the Investments, Wallets, or Dashboard page is entered if the local-date marker is stale, when the app becomes visible/online, and at an hourly foreground check. The market request bypasses the service-worker cache. Spot data is cached at the Worker edge for 60 seconds; the Galeri24 HTML response is cached at the edge for 5 minutes. The UI displays source publication dates separately from the fetch timestamp and flags product data older than 72 hours.

This is a daily refresh-on-open/foreground model. It does not claim that a new upstream price is available before the upstream publishes it. Weekends, holidays, delayed updates, upstream outages, or anti-bot blocks can leave the last valid product quote in place; the source date is displayed so the user can see its age.

## Manual references

Manual prices are stored and labelled as manual references. They are not labelled official and are not automatically used as a brand's verified price. Automatic source data remains separate.

## Data source limits

Galeri24's list is a retailer's published selling/buyback price table for products it lists. It is not represented as a direct official quote from every manufacturer or from Antam's own boutique. The official Antam Logam Mulia page can publish its own daily price list; the Worker does not use a page response containing zero/invalid prices as a fallback. Physical silver product prices are not inferred from spot: silver holdings use the global XAG spot reference unless a separate verified product feed is added.

Before commercial production use, confirm upstream provider terms, permitted usage, rate limits, and any required commercial plan. Keep private API keys on the server; never put them in browser code.

## Financial Health score

When there are no measurable indicators, the UI displays a neutral provisional score of 50/100 with a "Skor Awal" label and zero coverage. This is not represented as a measured health assessment. As data becomes available, the existing weighted indicators are normalized over available weights and measured coverage is shown.

## Compatibility

- Existing cash, bank, e-wallet and savings wallets retain their previous balance calculation.
- Existing investment wallets without a metal subtype remain editable.
- New metal wallets store grams, purity, product identity and optional purchase cost.
- Market quotes use the normal app state and existing local/cloud persistence pipeline.


### Stale product-price protection
A brand-specific gold buyback quote is used for portfolio valuation only when its published source date is no more than 48 hours old and is not in the future. If the product table is older or its source date is missing, the portfolio falls back to the latest validated XAU spot quote. The product card may still show the older source with a stale warning; its fetch timestamp must not be mistaken for a publication date.

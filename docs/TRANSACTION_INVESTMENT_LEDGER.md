# Transaction Management Investment Ledger — Implementation Notes

This module is a deterministic, side-effect-free calculation layer for investment transactions.

## Compatibility contract
- Existing wallet `investmentGrams` and `investmentBuyPricePerGram` are treated as opening inventory when no explicit `investmentLedgerOpening` snapshot exists.
- The module never writes to wallet state, transaction history, browser storage, or cloud storage.
- Legacy records without `investmentAsset` metadata are ignored by this ledger and therefore cannot unexpectedly change existing grams.
- The UI/CRUD integration must persist a verified opening snapshot before the first new asset transaction. It must not infer an opening snapshot from a wallet already modified by the new ledger.

## Supported calculation behavior
- Buy entries add grams and acquisition cost, then derive a weighted-average cost per gram.
- Sell entries validate available grams, reduce remaining cost basis at weighted-average cost, and calculate realized P/L and percentage when a valid basis exists.
- Zero/unknown legacy cost basis returns a null P/L preview rather than NaN or Infinity.
- The filter helper treats a transfer as related to both its source and destination wallet.

## Required follow-up before production
This module is not, by itself, a completed UI or Financial Engine integration. The transaction editor, save/edit/delete mutation pipeline, wallet overview, investment page, dashboard, AI proxy, and iOS browser flow must call and verify this module before any production deployment. The helper's unit tests are a foundation, not evidence that the five requested end-to-end checklists have passed.

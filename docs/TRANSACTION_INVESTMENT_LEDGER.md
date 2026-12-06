# YUFA Finance — Transaction, Investment Ledger, and Smart Finance Assistant

This document records the implementation contract for PR #86. It does not certify production readiness; CI, browser, iOS/PWA, and cross-device verification remain mandatory.

## Investment ledger source of truth

- `investment-transaction-ledger.js` is a deterministic, side-effect-free calculation layer.
- Existing wallet `investmentGrams` and `investmentBuyPricePerGram` remain the immutable opening-inventory baseline. No destructive migration or automatic snapshot rewrite is performed.
- Legacy holdings such as Emas Aa, Emas Nikah, and Perak Nikah remain opening inventory. Existing legacy records without `investmentAsset` metadata are not reinterpreted as new buy/sell events.
- Opening grams with a missing/zero cost basis remain cost-basis-unknown. The ledger must not treat the unknown basis as zero. Average cost, remaining cost basis, and realized P/L remain null when they cannot be calculated honestly.
- If a sale occurs while the opening basis is unknown, its realized P/L remains unknown. The ledger can return to a known basis only after the unknown inventory is fully cleared; historical realized P/L remains unknown if an earlier sale had an unknown basis.

## New investment transaction record

A buy or sell is a normal validated financial transaction plus asset metadata:

- `walletId`: cash/bank wallet used to pay for a purchase or receive sale proceeds.
- `investmentWalletId`: gold/silver investment wallet whose grams are affected.
- `type`: `expense` for buy, `income` for sell.
- `investmentAsset`: `metal`, `action`, `grams`, gross `pricePerGram`, gross `totalPrice`, optional `feeAmount`, and optional identity.
- `feeAmount` is non-negative. A buy settles gross metal value + purchase fee and capitalizes the fee into cost basis. A sell settles gross sale value − selling fee and computes realized P/L from net proceeds.
- `tx.amount` stores the actual cash settlement. Legacy records without `feeAmount` retain the previous zero-fee interpretation.

The cash movement is processed once by the existing financial engine. The investment ledger changes grams and cost basis independently; it does not create a second cash movement. This preserves net-worth accounting.

## Mutation and recalculation safeguards

- Create/edit validates metal-wallet ownership, cash wallet, positive finite grams/prices, total = grams × price, and available inventory for sales.
- Update/delete replays the affected ledger and rejects a mutation that would make a later valid sale exceed available grams.
- Opening grams, purity, and original cost basis cannot be edited through the wallet editor after investment transactions exist. Use explicit ledger transactions for future adjustments.
- `calculateNetWorth()` and `getWalletOverview()` consume ledger-derived grams, weighted-average cost, remaining basis, and realized P/L.
- The transaction history filter matches both the cash settlement wallet and the investment asset wallet. Buy is classified as expense; sell is classified as income.
- Transfers match either source or destination and remain one history record. Internal transfer amounts are not net income/expense; only transfer fees affect expense totals.

## History presentation

- Default view is transactions dated today in the app's local date.
- Expand/collapse changes presentation only; it does not delete or mutate transaction records.
- Type, wallet, and text filters override the date collapse and are combined with AND semantics.
- Reset clears query/type/wallet filters while preserving the current history display mode.

## Smart Finance Assistant

- The existing Smart Paste batch parser is retained under Smart Transaction Input. Batch/multiline input continues to use the local parser.
- Single-transaction input can call `POST /ai/assistant` with `mode: "parse-transaction"`. It returns a draft only; the existing transaction validation and explicit user confirmation are still required before save.
- Multi-turn Tanya YUFA AI calls the same Worker route with `mode: "assistant"`.
- The Worker validates the Supabase access token through `/auth/v1/user`, derives the user ID from the verified response, then reads only that user's `yufa_user_data` row using the user's JWT and Supabase RLS. No frontend-supplied user ID is trusted.
- Context sent to the model is minimized server-side: wallet balances and current-month summary by default; budgets, investments, and up to 12 recent transactions only when relevant to the question.
- OpenAI calls use `env.YUFA_AI_API_KEY` only. The key must be configured as a Cloudflare Worker secret and must never be placed in the frontend, localStorage, or repository.
- The Worker enforces a request-size limit, 15-second provider timeout, and 8 requests/minute per authenticated user using the `YUFA_AI_RATE_LIMITER` Durable Object.
- If the provider secret is absent or the provider fails, the Worker returns a clearly labelled deterministic local fallback. The UI also has a local fallback if the Worker cannot be reached.
- Chat history remains in page memory and is not persisted as account data.

## Offline/PWA packaging

- `investment-transaction-ledger.js` is copied by `scripts/build-pages.sh` and included in the service-worker app shell.
- The service-worker cache was incremented to `yufa-finance-shell-v57` so installed clients fetch the new module.

## Production gate still required

This implementation remains a draft until all of the following are verified:
- Full Node test suite and CI pass, including Wrangler build validation.
- Browser smoke tests cover transaction create/edit/delete, investment buy/sell, history filters, Smart Finance Assistant, and data isolation.
- iPhone Safari and installed PWA are tested for keyboard, modal scrolling, numeric input, and horizontal overflow.
- Investment edit/delete/date-change cases prove grams, cash balances, average cost, realized P/L, and net worth remain consistent.
- Cloud sync and Android-to-iPhone same-account consistency are verified against non-production test accounts.
- The Cloudflare secret `YUFA_AI_API_KEY` is configured securely before external AI is expected to work.
- Merge and production deployment occur only from `main` after all gates pass.

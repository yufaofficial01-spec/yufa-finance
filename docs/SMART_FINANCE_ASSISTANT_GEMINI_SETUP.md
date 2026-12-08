# Smart Finance Assistant — Gemini setup

## Required Cloudflare Worker secret

Set this secret on the production Worker that serves YUFA Finance:

- `GEMINI_API_KEY` — API key created in Google AI Studio. Keep it as a Worker secret; never add it to HTML, JavaScript bundles, GitHub source, or a `NEXT_PUBLIC_*` variable.

In Cloudflare Dashboard:
1. Open **Workers & Pages** and select **yufa-finance**.
2. Open **Settings → Variables and Secrets**.
3. Add a secret named `GEMINI_API_KEY` and paste the key value.
4. Save, then redeploy the Worker if the dashboard requests it.

## Optional variables

| Variable | Purpose | Default |
|---|---|---|
| `AI_PROVIDER` | Legacy provider selection for transaction text parsing | Smart Finance Assistant chat and receipt scan always require Gemini |
| `GEMINI_MODEL` | Preferred Gemini model | `gemini-3.8-flash` |
| `OPENAI_API_KEY` | Optional OpenAI server secret | Not configured |
| `OPENAI_MODEL` | Optional OpenAI model | `gpt-4o-mini` |

Legacy compatibility remains for `YUFA_AI_API_KEY` and `YUFA_AI_MODEL`. Do not configure provider keys as public frontend variables.

## Gemini fallback

The Worker uses the currently listed stable Gemini Flash model IDs and tries the preferred model first, then these stable fallbacks:
1. `GEMINI_MODEL` (default: `gemini-3.8-flash`)
2. `gemini-3.6-flash`
3. `gemini-3.5-flash-lite`
4. `gemini-3.1-flash-lite`

The receipt-analysis and ordinary Smart Finance Assistant chat paths use Gemini only. For temporary model-specific 404/429/5xx responses and network/time-out failures, the Worker may try the next distinct Gemini model within a 24-second vision budget. Authentication, invalid-request, billing, and malformed-response errors are not hidden by fallback. If Gemini cannot answer, the API returns a classified error; no local or OpenAI answer is substituted for a receipt scan or ordinary chat. The separate local batch parser for explicitly structured transaction text remains unchanged. A successful receipt result is only a reviewable draft and never writes a transaction.

## Provider references

- [Gemini stable model catalogue](https://ai.google.dev/gemini-api/docs/models)
- [Gemini Developer API pricing and Free Tier eligibility](https://ai.google.dev/gemini-api/docs/pricing)
- [Function Calling and stateless Interactions examples](https://ai.google.dev/gemini-api/docs/get-started)
- [Multimodal image input](https://ai.google.dev/gemini-api/docs/image-understanding)

Google's current pricing page lists Gemini 3.8 Flash Standard input and output at no charge on the Free Tier. Free-tier access is limited to eligible models and Google applies account/project-specific rate limits; therefore actual access must still be verified with the configured AI Studio project. The Worker sends Interactions requests with `store:false` because financial context is personal data. Google's Free Tier data-use conditions differ from the Paid Tier.

## Privacy and transaction safety

- The Worker verifies the current Supabase access token and derives the account ID from Supabase Auth; it does not trust a frontend-supplied user ID.
- Financial context is read from the authenticated account only.
- Receipt images are resized/compressed in the browser and sent transiently to the Worker/Gemini endpoint. They are not added to YUFA state, LocalStorage, or Supabase records.
- Gemini returns a draft only. The user must review and save it through the existing transaction mutation path; the AI endpoint never writes financial records.
- The Worker applies the existing per-user rate limit. Gemini Free Tier availability and quotas are controlled by Google and can change. Google currently states that Free Tier content may be used to improve its products; `store:false` prevents Interactions API state storage but does not change Free Tier data-use terms. Do not send passwords, PINs, CVVs, or complete bank-account numbers.

## Action execution and confirmation

The unified input sends natural-language finance requests to Gemini Interactions with a single structured function declaration. The Worker validates the proposed action against the authenticated account's categories, wallets, and dates, then returns a proposal only. The client shows a review card and waits for an explicit **Konfirmasi & simpan** tap.

Supported confirmed actions are:
- Budget create/update through `createBudget` / `updateBudget`.
- Calendar agenda creation through `updateState({ calendarAgendas })` with Asia/Jakarta local date-time and the existing agenda reminder/notification flow.
- Recurring bill creation through `createBill`.
- Dream creation through `createDream`.
- Debt/receivable creation through the existing debt collection and `updateState({ debts })`.

Each confirmed action produces a chat status card with **Lihat** and **Batalkan / Undo**. Undo also checks that the item has not been changed since the assistant created it; it refuses to overwrite a newer edit. The AI endpoint itself never writes financial records. All confirmed writes use the normal client state mutation and Cloud Sync path.

## Model compatibility note

As checked against Google's current stable model catalogue on 7 December 2026, the model IDs used by this Worker are `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash`, `gemini-3.5-flash-lite`, and `gemini-3.1-flash-lite`. These are listed as stable Gemini 3 models. Gemini 3.8 Flash is the current stable Flash model; Gemini 3.6 Flash and the Flash-Lite variants provide fallback options. the Gemini API documents image input for multimodal models. Free-tier eligibility and quota still depend on the Google AI Studio project/account and must be verified with a live request; a published model ID alone does not guarantee free-tier access.

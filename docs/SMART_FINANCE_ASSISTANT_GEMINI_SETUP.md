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
| `AI_PROVIDER` | Provider selection: `gemini` or `openai` | Gemini when `GEMINI_API_KEY` exists; otherwise OpenAI if configured |
| `GEMINI_MODEL` | Preferred Gemini model | `gemini-3.6-flash` |
| `OPENAI_API_KEY` | Optional OpenAI server secret | Not configured |
| `OPENAI_MODEL` | Optional OpenAI model | `gpt-4o-mini` |

Legacy compatibility remains for `YUFA_AI_API_KEY` and `YUFA_AI_MODEL`. Do not configure provider keys as public frontend variables.

## Gemini fallback

When the preferred Gemini model responds with a temporary 429/503 or a network failure, the Worker tries:
1. `GEMINI_MODEL` (or `gemini-3.8-flash`)
2. `gemini-3.5-flash-lite`
3. `gemini-3.1-flash-lite`

If all models are unavailable, text requests use the existing local financial analysis/parser fallback. Receipt scanning reports that Gemini is unavailable and does not create a transaction.

## Privacy and transaction safety

- The Worker verifies the current Supabase access token and derives the account ID from Supabase Auth; it does not trust a frontend-supplied user ID.
- Financial context is read from the authenticated account only.
- Receipt images are resized/compressed in the browser and sent transiently to the Worker/Gemini endpoint. They are not added to YUFA state, LocalStorage, or Supabase records.
- Gemini returns a draft only. The user must review and save it through the existing transaction mutation path; the AI endpoint never writes financial records.
- The Worker applies the existing per-user rate limit. Gemini Free Tier availability and quotas are controlled by Google and can change.

## Current implementation boundary

The unified input currently routes questions to the assistant, transaction-like text to the existing transaction draft parser, and receipt photos to the Gemini vision extractor. Automatic write execution for budgets, calendar agenda, recurring bills, dreams, and debts is not enabled in this change; those actions must be integrated separately through their official state mutation and Cloud Sync pathways before being exposed.

## Model compatibility note

As checked against Google's current stable model catalogue on 7 December 2026, the model IDs used by this Worker are `gemini-3.6-flash`, `gemini-3.5-flash`, `gemini-3.5-flash-lite`, and `gemini-3.1-flash-lite`. These are listed as stable Gemini 3 models. Gemini 3.6 Flash is explicitly used in Google's current Function Calling and Structured Output examples; the Gemini API documents image input for multimodal models. Free-tier eligibility and quota still depend on the Google AI Studio project/account and must be verified with a live request; a published model ID alone does not guarantee free-tier access.

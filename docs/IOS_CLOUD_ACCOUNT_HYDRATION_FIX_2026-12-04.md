# iPhone / New-device cloud hydration fix

Date: 2026-12-04

## Problem
A device with no financial records could be classified as non-pristine solely because it had locally initialized profile identity or onboarding metadata. That diverted login into the conflict-preservation path instead of automatically restoring the signed-in account's existing cloud snapshot.

## Change
- Treat profile identity and onboarding completion as non-financial metadata when deciding whether an otherwise empty device can be initialized from cloud.
- Continue to block automatic cloud replacement when local wallets, transactions, budgets, bills, goals, custom categories, report archives, monthly-income settings, or activated license state exist.
- Keep the existing verified local backup, cloud revision re-check, pending-outbox check, post-restore payload verification, and Auto Sync activation.
- Surface the actual hydration failure reason in the account sync status while preserving local data and reconnect retry behavior.

## Safety
No production financial rows, Supabase schema, credentials, or user data are changed by this code patch. Cloud remains authoritative only when no meaningful local financial data or pending offline write exists; ambiguous local data continues to be backed up and preserved for explicit resolution.

## Verification
The cloud auto-sync regression test now covers profile/onboarding-only local metadata, while asserting that real local financial content still blocks automatic replacement.


## Follow-up correction
- Missing collection keys in older local schemas count as empty during pristine-device detection; actual financial entries and malformed non-null values remain protected.
- A backed-up but unresolved local/cloud conflict no longer counts as completed hydration. The empty local dashboard stays gated until the user explicitly chooses a source of truth.

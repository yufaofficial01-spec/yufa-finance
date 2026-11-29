# Stage 1F-C5.1 — Verified Legacy Backup Core

## Delivered
- Added `storage/verified-backup.js`, a pure backup-envelope utility. It receives a successful C5.0 read-only preflight result; it does not access browser storage itself.
- Backup format v2 preserves the exact three raw legacy values (`state`, `reports`, `onboarding`) including explicit `null` values.
- Adds SHA-256 digests using Web Crypto. Verification recomputes each digest and checks the raw-string lengths against the manifest.
- Verification rejects malformed JSON, unsupported format/version, missing keys/digests, non-string raw values, changed bytes, and changed manifest lengths.
- No restore or migration function is provided. Verification only establishes integrity of the backup bytes, not correctness of the financial data.

## Critical deployment limitation
The helper is not loaded by production HTML and has no browser UI yet. A page hosted on `ship.page` is a different origin and cannot read YUFA Finance LocalStorage. Therefore the user's live backup has NOT been captured. The next integration must execute within the actual YUFA Finance origin, behind an explicit user action, and produce a downloadable file locally. Do not paste financial backup contents into chat or public hosting.

## Safety
- No live user data read or copied.
- No LocalStorage writes/deletes.
- No IndexedDB writes or migration.
- LocalStorage remains authoritative.
- SHA-256 detects accidental modification; it is not a digital signature or proof of source authenticity.

## Verification
Tests use Node Web Crypto and in-memory fake storage. They do not constitute an iPhone browser download test or a real-device backup.

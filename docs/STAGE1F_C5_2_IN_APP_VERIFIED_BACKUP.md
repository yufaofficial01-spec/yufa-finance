# Stage 1F-C5.2 — In-App Verified Legacy Backup

## Delivered
- Added an explicit **Backup lengkap terverifikasi (3 penyimpanan)** action to Settings > Backup, Export & Restore.
- The action reads the three exact legacy LocalStorage values through the app's existing storage adapter: `yufa_finance_state_v1`, `yufa_finance_reports_v1`, and `yufa_finance_onboarding_complete_v1`.
- It validates the main state using the app's `validateState`, validates the reports JSON as an array of objects with string IDs, and preserves the exact raw strings (including null values).
- It computes SHA-256 digests with Web Crypto, serializes a v2 verified-backup envelope, parses the serialized result again, and rechecks every digest and raw-string length before download.
- The action is user-initiated. It does not write, remove, clear, or migrate application storage. The existing standard backup and CSV export remain unchanged.
- Both production entrypoints remain byte-identical.

## Limitations / manual verification required
- Automated checks verify source structure and core backup logic; they do not prove that Safari's download UX saves the file successfully.
- The user must test the button inside the actual YUFA Finance origin, not on the separate ship.page diagnostic origin.
- The downloaded file must be kept private. Do not upload it to public hosting or paste its contents into chat; it contains financial data.
- This is a backup export only. No restore, IndexedDB migration, cloud sync, or production storage cutover is implemented.
- No live user data was accessed by the build/test process.

## Safety invariants
- Source storage is read-only in this action.
- If storage access, schema validation, Web Crypto, digest verification, or download preparation fails, the app reports failure and does not attempt migration.
- LocalStorage remains authoritative.

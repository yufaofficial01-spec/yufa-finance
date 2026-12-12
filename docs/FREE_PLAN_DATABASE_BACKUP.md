# YUFA Finance — Free-plan database backup

## Purpose

This workflow creates a scheduled, encrypted logical backup of the active YUFA Finance PostgreSQL database without upgrading Supabase.

It deliberately keeps the active project `hepnfyfyxjytwvwmwbqo` as the source. It does not migrate data, apply SQL migrations, change Pages configuration, or deploy application code.

## Free storage path

- GitHub Actions runs the Supabase CLI backup daily at 00:17 Asia/Jakarta (17:17 UTC).
- Backup files are encrypted with GPG AES-256 before upload.
- Only the encrypted archive and its checksum are stored as a GitHub Actions artifact.
- Artifacts expire after 14 days, creating a rolling recovery window without adding a paid storage provider.
- No SQL dump, user data, database URL, or encryption passphrase is committed to Git.

The repository is public. Therefore plaintext database dumps must never be uploaded as workflow artifacts. The workflow encrypts the archive before the upload step. The passphrase is stored as a GitHub Actions secret and must also be kept in a secure password manager outside GitHub. If the passphrase is lost, the backup cannot be decrypted.

## One-time repository secrets

In GitHub, open **Settings → Secrets and variables → Actions → New repository secret** and add:

| Secret name | Value |
|---|---|
| `YUFA_SUPABASE_DB_URL` | PostgreSQL connection string for project `hepnfyfyxjytwvwmwbqo`. Use the direct database endpoint or the **Session pooler** on port 5432; do not use the transaction pooler. |
| `YUFA_BACKUP_PASSPHRASE` | A newly generated, unique passphrase with at least 32 characters. Store a separate copy in a password manager. |

Do not paste either secret into a GitHub issue, PR, commit, workflow log, or ChatGPT conversation.

The workflow checks the connection string host/project reference before running any dump:
- Direct: `db.hepnfyfyxjytwvwmwbqo.supabase.co:5432`
- Session pooler: a `*.pooler.supabase.com:5432` host with username `postgres.hepnfyfyxjytwvwmwbqo`

The password portion of the URI must be URL-encoded if it contains reserved URL characters.

## Running the first backup

The first push of `.github/workflows/supabase-free-backup.yml` on the feature branch triggers the workflow automatically. If the repository secrets are not configured yet, the run fails at the preflight step without connecting to Supabase or exporting data.

After the two repository secrets are saved:
1. Open the repository's **Actions** tab.
2. Open the initial **YUFA Finance encrypted Supabase backup** run.
3. Select **Re-run all jobs** so the same trusted feature-branch revision uses the newly saved secrets.
4. Confirm the workflow completes successfully and has an artifact named `yufa-finance-db-backup-...`.
5. Confirm the run log states that decryption and all SHA-256 checks passed. Download the artifact and keep the encrypted file and checksum; decrypt only in a trusted, private environment.

The `workflow_dispatch` button becomes available after the workflow is present on the default branch. After PR #126 is merged, the daily schedule runs from `main`.

## What the archive contains

The Supabase CLI creates:
- `roles.sql`: custom database roles included by the CLI dump.
- `schema.sql`: application database schema.
- `data.sql`: application data, using PostgreSQL COPY output.
- `MANIFEST.txt` and `SHA256SUMS`: source project reference, timestamp, CLI version, scope notes, and checksums.

The workflow decrypts the archive on the ephemeral runner and verifies every checksum before uploading the encrypted artifact.

## Important scope limits

Supabase CLI `db dump` intentionally excludes Supabase-managed `auth`, `storage`, and extension schemas. The archive therefore protects application database schema/data for controlled migrations and recovery, but it is **not a full Supabase project disaster-recovery image** and does not contain Auth password hashes, Auth identities, Storage object bytes, Edge Function secrets, Cloudflare Worker secrets, or Pages environment variables.

YUFA Finance keeps the existing live Supabase project as the source of truth, so this workflow does not change Auth identities or move users. Do not use these SQL files to restore over the live database. A restore rehearsal must use a separate disposable project and confirm required extensions, roles, and privileges before any live recovery is attempted.

Supabase recommends CLI exports and off-site backups for Free projects:
https://supabase.com/docs/guides/platform/backups

CLI reference:
https://supabase.com/docs/reference/cli/supabase-config

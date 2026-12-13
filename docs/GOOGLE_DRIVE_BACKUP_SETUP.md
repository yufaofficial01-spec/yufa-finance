# YUFA Finance — automated encrypted Google Drive backups

## What this automation does

- Runs automatically when the backup workflow or backup script is merged/updated on `main`, runs daily at **02:00 Asia/Jakarta**, and can also be started manually from GitHub Actions.
- Reads the currently connected YUFA Finance database project `hepnfyfyxjytwvwmwbqo` only. It does not write to Supabase, change Pages, deploy the app, or alter the existing PR #126.
- Dumps the `public` and `private` application schemas and their data.
- Separately exports durable Supabase Auth account and identity records, plus MFA-factor/recovery-code tables. Session and refresh tokens are deliberately not backed up.
- Checks that Supabase Storage has no buckets or objects. If that changes, the run stops rather than silently producing an incomplete backup; Storage object-byte export must be added first.
- Creates a manifest containing only backup metadata and row counts; encrypts the archive with `age`; uploads the encrypted archive and SHA-256 sidecar to a `YUFA_Finance_Backups` folder in Google Drive.
- Downloads and compares the uploaded bytes before pruning. It retains the 14 most recent verified backup files. If a new upload or verification fails, older copies are not deleted.

The archive includes highly sensitive database data, including password hashes in `auth.users`. It is encrypted before upload. The age private key stays with the owner and must be stored offline in a separate safe location. Without that private key, the backups cannot be decrypted.

## Required GitHub Actions settings

In the repository, open **Settings → Secrets and variables → Actions**.

Create these two repository secrets:

| Name | Value |
|---|---|
| `YUFA_SUPABASE_DB_URL` | Full PostgreSQL URI copied from Supabase Dashboard → Connect for project `hepnfyfyxjytwvwmwbqo`. For **Session Pooler**, the username must be exactly `postgres.hepnfyfyxjytwvwmwbqo`; for **Direct**, use `postgres` with host `db.hepnfyfyxjytwvwmwbqo.supabase.co`. Keep the password in this secret only, URL-encode reserved characters, and use TLS (`sslmode=require`). |
| `YUFA_GOOGLE_DRIVE_RCLONE_CONFIG` | Complete `rclone.conf` content for a remote named `[drive]`, with `type = drive`, your own Google OAuth client ID/secret, `scope = drive.file`, and an OAuth token JSON containing a refresh token. Do not commit or paste this content into chat. |

Create this repository variable (not a secret):

| Name | Value |
|---|---|
| `YUFA_BACKUP_AGE_RECIPIENT` | The public `age1...` recipient from your age key pair. The matching private key stays offline and must never be uploaded to GitHub. |

Do not create `SUPABASE_SERVICE_ROLE_KEY` for this workflow; it uses a read-only PostgreSQL connection and the current project has no Storage objects. No Cloudflare secret is required.

## Google Drive OAuth setup

1. In Google Cloud Console, create a dedicated project and enable **Google Drive API**.
2. Configure the OAuth consent screen for your own account. Add only the `drive.file` scope. This is the narrow per-file scope; the automation creates and manages its own backup folder and files.
3. Create an OAuth Client ID for a Desktop application and keep the client secret private.
4. Use a current rclone installation on a trusted local computer. Create a remote named `drive`, choose Google Drive, enter your own client ID/secret, and choose `drive.file` scope. Complete the browser authorization with the Google account that will own the backups. The remote must be named `drive`.
5. Copy the generated `[drive]` section from the local `rclone.conf` into the GitHub secret `YUFA_GOOGLE_DRIVE_RCLONE_CONFIG`. The full contents include a refresh token; treat it as a password.
6. Do not leave an external OAuth application in **Testing** for long-term scheduled use: Google documents that refresh tokens issued to external apps in Testing generally expire after seven days. Set the consent screen to **In production** before relying on unattended backups. `drive.file` is a non-sensitive, narrowly scoped Drive permission, but Google's consent and verification requirements may still apply to the app configuration.

Rclone now recommends using your own OAuth client rather than its shared client ID. Do not use a service account for an ordinary personal My Drive: Google states that service accounts have no storage quota and cannot own files unless using a shared drive or acting on behalf of a human user.

## age encryption key

On a trusted local machine, generate the key with the pinned `age` v1.4.0 release (the workflow also installs v1.4.0 and verifies its official Linux AMD64 SHA-256 before use):

```sh
age-keygen -o yufa-finance-backup-key.txt
```

The command prints a public recipient beginning with `age1`. Put only that public recipient into GitHub Actions variable `YUFA_BACKUP_AGE_RECIPIENT`. Keep `yufa-finance-backup-key.txt` offline, preferably in two separately protected locations. Never commit it or upload it to Drive beside the encrypted backups.

## Database connection

From the Supabase Dashboard for `hepnfyfyxjytwvwmwbqo`, use **Connect → Session Pooler** and copy the PostgreSQL URI. Store the complete URI as `YUFA_SUPABASE_DB_URL`. Do not paste the URI into this repository, an issue, a pull request, or this chat. Never use the empty target project `ndkmxittbvaoggzjrkpu` for this backup.

## First run and verification

After all three settings are added:

1. Open **Actions → YUFA Finance encrypted Google Drive backup**.
2. Choose **Run workflow** on branch `main`.
3. Confirm the run completes successfully and reports that the uploaded encrypted archive passed remote-byte verification.
4. In Google Drive, confirm a `YUFA_Finance_Backups` folder appears and contains a `.tar.age` archive plus `.sha256` sidecar.
5. Keep the private age key offline. Do not test a restore against the live project. A recovery drill must use a separate disposable/local PostgreSQL target and must never overwrite the connected production data project.

## Scope and limitations

- The application schema/data and durable Auth user/identity records are included. Auth sessions and refresh tokens are excluded by design, so users should sign in again after an account/database recovery.
- Supabase Storage is currently empty. This workflow intentionally fails if any bucket or object is later added until a verified Storage byte-backup step is implemented.
- Secrets and external provider configuration are not included. Keep a separate private inventory of secret **names** and reconfiguration steps; do not put secret values in this backup manifest.
- The workflow validates dump readability and compares the uploaded encrypted bytes. It does **not** claim a successful full restore until a separate restore drill has been completed.
- Google personal accounts have up to 15 GB shared across Drive, Gmail and Photos. Capacity is not unlimited; the job checks available Drive capacity and stops without pruning when the new archive cannot fit.
- A backup is not a restore. Never run `pg_restore` against the live project as a test.

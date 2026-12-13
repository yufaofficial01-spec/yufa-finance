# YUFA Finance — database backup policy

## Canonical backup workflow

YUFA Finance uses the existing AGE-encrypted Google Drive backup workflow on `main`:

- Workflow: `.github/workflows/supabase-drive-backup.yml`
- Script: `scripts/backup-supabase-to-drive.sh`
- Setup and recovery notes: `docs/GOOGLE_DRIVE_BACKUP_SETUP.md`
- Encryption: age v1.4.0; only the public recipient is stored as the repository Actions variable.
- Destination: the owner's Google Drive folder `YUFA_Finance_Backups`.
- Source: the currently connected project `hepnfyfyxjytwvwmwbqo`.

Do not add a second GPG-based workflow or a second backup credential set. The canonical workflow validates the project target, AGE recipient, Google Drive OAuth, available quota, exported archive, remote byte equality, and checksum before retention cleanup.

## Data-safety scope

The canonical script backs up application schemas and durable Auth account/identity data. It deliberately excludes transient Auth sessions and provider secrets. It fails closed if Supabase Storage contains buckets or objects because object-byte backup is not yet implemented.

A database dump is not a complete disaster-recovery image. Keep a separate secure inventory of external configuration and secrets. Never commit private AGE keys, OAuth refresh tokens, database URLs, service-role/secret keys, or VAPID/HMAC secrets.

## Recovery policy

- Never restore over the currently connected live project as a test.
- First download and verify the encrypted archive and checksum.
- Decrypt only in a trusted private environment using the offline AGE private key.
- Rehearse restoration in a separate disposable PostgreSQL/Supabase environment.
- Reconcile schema, Auth identities, foreign keys, application records, and row counts before any approved recovery.
- Do not switch Cloudflare Pages or migrate users to the empty production project until a separately approved, verified data/Auth migration and end-to-end acceptance are complete.

See [the canonical Google Drive backup setup](./GOOGLE_DRIVE_BACKUP_SETUP.md) for required repository settings and operational steps.

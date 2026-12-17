# YUFA Finance — Free Supabase Backup Runbook

## Goal

Keep the existing Supabase source project `hepnfyfyxjytwvwmwbqo` as the live production data source. This backup workflow does not migrate, mutate, or switch the application database.

The workflow runs daily at 01:17 WIB and can also be started manually from GitHub Actions. It writes only encrypted backups to a private Cloudflare R2 bucket.

## Free-tier design

- Supabase remains on Free; the workflow uses the Supabase CLI's supported roles/schema/data dump path.
- GitHub Actions artifacts are deliberately not used. Existing repository artifacts are already about 1.38 GB, while GitHub Free includes 500 MB Actions storage.
- Cloudflare R2 Standard currently includes 10 GB-month storage, 1 million Class A requests and 10 million Class B requests per month. Egress is free. Usage above the included allowance can be billed. The workflow enforces a 200 MiB maximum per compressed backup and a 30-day retention window: at the maximum size this is about 6 GB-month before small overhead, leaving some free-tier headroom.
- R2 must first be enabled in the Cloudflare Dashboard. Enabling R2 may require account billing activation. Do not proceed if the dashboard shows a paid commitment or if you do not accept pay-as-you-go overage risk.

## One-time setup

### 1. Enable R2 and create a private bucket

In Cloudflare Dashboard, open **Storage & databases → R2 Object Storage** and enable R2. Create a **Standard** bucket named:

`yufa-finance-backups`

Keep public access disabled. Do not attach a public domain.

Create an R2 API token scoped only to this bucket, with **Object Read & Write** permission. Do not use an account-wide admin token.

### 2. Create an age encryption key pair

On a trusted local computer with the `age` utility installed:

```bash
age-keygen -o yufa-backup.agekey
```

Keep `yufa-backup.agekey` offline and protected. Never add it to Git, GitHub Secrets, ChatGPT, or Cloudflare. Copy only the public recipient printed by `age-keygen` (the value beginning with `age1`) into a GitHub Actions repository variable.

### 3. Configure GitHub Actions secrets and variable

In the GitHub repository, open **Settings → Secrets and variables → Actions**.

Create these repository **Secrets**:

- `YUFA_SUPABASE_DB_URL`: the source project's PostgreSQL connection string from Supabase Dashboard → Connect. Prefer the Session Pooler connection if direct IPv6 is unavailable. Do not use the Supabase service-role API key here.
- `YUFA_R2_ACCOUNT_ID`: Cloudflare account ID.
- `YUFA_R2_ACCESS_KEY_ID`: R2 access key ID.
- `YUFA_R2_SECRET_ACCESS_KEY`: matching R2 secret access key.

Create this repository **Variable**:

- `YUFA_BACKUP_AGE_RECIPIENT`: age public recipient beginning with `age1`.

Never paste secret values into issues, PR comments, source files, or ChatGPT.

## What is exported

- Custom database roles, schema and database data via `supabase db dump`.
- `auth.users` and `auth.identities` snapshots (including sensitive fields) as JSONL, within the encrypted archive.
- Storage bucket metadata.
- A manifest containing source project reference, timestamp and Auth/Storage row counts.

The current source inventory has zero Storage objects. The workflow **fails closed** if `storage.objects` is non-empty, because Storage binary objects need a separate file-export path and must not be silently omitted.

Supabase's CLI dump applies platform-aware filtering and excludes managed/internal schemas such as Auth and Storage. Auth user and identity rows are exported separately. Restoring managed Auth data into another Supabase project is not a one-command operation; perform a restore drill and review compatibility before any recovery or project cutover.

## Verify the first run

After this PR is reviewed/merged and R2 + GitHub secrets are configured:

1. Open **Actions → Supabase Free Encrypted Backup**.
2. Select **Run workflow** on `main`.
3. Confirm the run completes.
4. Confirm the R2 object exists under `yufa-finance/daily/`.
5. Confirm the workflow's read-after-write comparison succeeds.
6. Download the encrypted object locally and verify it can be decrypted with the offline age private key.
7. Perform a restore drill against a disposable local/test Supabase environment before calling the backup fully recovery-tested.

The workflow intentionally has no database write operations. It does not run migrations, alter grants, delete database records, or change Pages/Worker configuration.

## Retention and size guard

After a new upload has been verified, the workflow removes only backup objects under `yufa-finance/daily/` that are older than 30 days. It never deletes other bucket objects. It refuses to upload any single compressed backup larger than 200 MiB to preserve the R2 free-tier storage budget.

If the archive exceeds 200 MiB, the workflow fails safely and retains existing backups. Reassess the storage budget before increasing the limit.

## Restore notes

- Decrypt locally: `age --decrypt --identity yufa-backup.agekey --output backup.tar.gz backup.tar.gz.age`.
- Extract to a private local directory.
- Review the manifest and compare row counts.
- Restore schema/data only to a disposable test project first; never point a restore command at live production.
- Auth snapshots contain password hashes and sensitive Auth metadata. Keep them encrypted and tightly restricted.
- This is a logical backup workflow, not Supabase point-in-time recovery. A successful upload/read-back does not by itself prove every component can be restored. Do not perform a production cutover until a restore drill is documented and passes.

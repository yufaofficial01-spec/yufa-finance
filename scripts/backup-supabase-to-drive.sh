#!/usr/bin/env bash
set -Eeuo pipefail

# Read-only Supabase backup, encrypted locally, then uploaded to Google Drive.
# This intentionally targets the currently connected YUFA Finance data project.

readonly EXPECTED_PROJECT_REF="hepnfyfyxjytwvwmwbqo"
readonly POSTGRES_IMAGE="postgres:17-alpine"
readonly RCLONE_IMAGE="rclone/rclone:1.76.1"
readonly DRIVE_FOLDER="YUFA_Finance_Backups"
readonly RETAIN_BACKUPS=14

: "${SUPABASE_DB_URL:?Missing GitHub Actions secret YUFA_SUPABASE_DB_URL}"
: "${RCLONE_CONFIG_CONTENT:?Missing GitHub Actions secret YUFA_GOOGLE_DRIVE_RCLONE_CONFIG}"
: "${AGE_RECIPIENT:?Missing GitHub Actions repository variable or secret YUFA_BACKUP_AGE_RECIPIENT}"
: "${SUPABASE_PROJECT_REF:?Missing expected Supabase project reference}"

if [[ "$SUPABASE_PROJECT_REF" != "$EXPECTED_PROJECT_REF" ]]; then
  echo "::error::Backup source project reference does not match the verified live YUFA Finance data project."
  exit 1
fi

# Validate the actual PostgreSQL endpoint and pooler username instead of merely
# searching the URI text; this prevents an accidental cross-project dump.
node - "$EXPECTED_PROJECT_REF" <<'NODE'
const raw = process.env.SUPABASE_DB_URL || '';
const expectedRef = process.argv[2];
let url;
try { url = new URL(raw); } catch { throw new Error('YUFA_SUPABASE_DB_URL is not a valid PostgreSQL URI.'); }
if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
  throw new Error('YUFA_SUPABASE_DB_URL must use the PostgreSQL protocol.');
}
const directHost = 'db.' + expectedRef + '.supabase.co';
const username = decodeURIComponent(url.username || '');
const directMatch = url.hostname === directHost;
const poolerMatch = url.hostname.endsWith('.pooler.supabase.com') && username.includes(expectedRef);
if (!directMatch && !poolerMatch) {
  throw new Error('Database endpoint does not match the verified YUFA Finance project.');
}
if (url.port !== '5432') {
  throw new Error('Database connection must use port 5432 (Direct or Session Pooler).');
}
const sslMode = url.searchParams.get('sslmode');
if (sslMode && ['disable', 'allow', 'prefer'].includes(sslMode.toLowerCase())) {
  throw new Error('Database connection URI must not disable or downgrade TLS.');
}
NODE

if [[ ! "$AGE_RECIPIENT" =~ ^age1[0-9a-z]{40,}$ ]]; then
  echo "::error::AGE recipient does not look like a valid age public recipient."
  exit 1
fi

# Validate the actual age recipient before exporting any database data.
printf 'YUFA Finance AGE recipient preflight\n' |
  age --encrypt --recipient "$AGE_RECIPIENT" --output /dev/null

readonly WORK_ROOT="${RUNNER_TEMP:-${TMPDIR:-/tmp}}"
readonly BACKUP_DIR="$(mktemp -d "$WORK_ROOT/yufa-drive-backup.XXXXXX")"
readonly RCLONE_CONFIG_FILE="$BACKUP_DIR/rclone.conf"
readonly DUMP_DIR="$BACKUP_DIR/dump"
readonly BACKUP_TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
readonly PLAIN_ARCHIVE="$BACKUP_DIR/yufa-finance-${BACKUP_TIMESTAMP}.tar"
readonly ENCRYPTED_ARCHIVE="$PLAIN_ARCHIVE.age"
readonly REMOTE_DIR="drive:${DRIVE_FOLDER}"

cleanup() {
  rm -rf -- "$BACKUP_DIR"
}
trap cleanup EXIT

umask 077
mkdir -p "$DUMP_DIR"
printf '%s' "$RCLONE_CONFIG_CONTENT" > "$RCLONE_CONFIG_FILE"
chmod 600 "$RCLONE_CONFIG_FILE"

# Normalize common secure handoff formats without ever printing config values.
# Supported input: complete INI, a single [drive] body, base64-encoded INI,
# escaped-newline INI, or JSON containing a top-level drive remote object.
node - "$RCLONE_CONFIG_FILE" <<'NODE'
const fs = require('node:fs');
const file = process.argv[2];
const raw = fs.readFileSync(file, 'utf8').replace(/^\\uFEFF/, '').trim();
const candidates = [{text:raw, format:'plain'}];
if (!raw.includes('\\n') && raw.includes('\\\\n')) {
  candidates.push({text:raw.replace(/\\\\n/g, '\\n'), format:'escaped-newline'});
}
try {
  const decoded = Buffer.from(raw, 'base64').toString('utf8');
  if (decoded && Buffer.from(decoded, 'utf8').toString('base64').replace(/=+$/,'') === raw.replace(/=+$/,'')) {
    candidates.push({text:decoded, format:'base64'});
  }
} catch (_) {}
let normalized = null;
let detectedFormat = '';
function sectionIsDrive(text) {
  const match = text.match(/^\\s*\\[drive\\]\\s*\\r?\\n([\\s\\S]*?)(?=^\\s*\\[[^\\]]+\\]\\s*$|\\s*$)/im);
  return !!(match && /^\\s*type\\s*=\\s*drive\\s*$/im.test(match[1]));
}
function jsonRemote(text) {
  try {
    const parsed = JSON.parse(text);
    const remote = parsed && parsed.drive && typeof parsed.drive === 'object'
      ? parsed.drive
      : (parsed && parsed.type === 'drive' ? parsed : null);
    if (!remote || String(remote.type || '').toLowerCase() !== 'drive') return null;
    const lines = ['[drive]'];
    for (const [key, value] of Object.entries(remote)) {
      if (!/^[a-zA-Z0-9_.-]+$/.test(key)) continue;
      const encoded = value !== null && typeof value === 'object'
        ? JSON.stringify(value)
        : String(value ?? '');
      lines.push(key + ' = ' + encoded);
    }
    return lines.join('\\n') + '\\n';
  } catch (_) {
    return null;
  }
}
for (const candidate of candidates) {
  let text = candidate.text.replace(/\\r\\n?/g, '\\n').trim();
  if (sectionIsDrive(text)) {
    normalized = text + '\\n';
    detectedFormat = candidate.format + '-ini';
    break;
  }
  if (!/^\\s*\\[[^\\]]+\\]\\s*$/m.test(text) && /^\\s*type\\s*=\\s*drive\\s*$/im.test(text)) {
    normalized = '[drive]\\n' + text + '\\n';
    detectedFormat = candidate.format + '-single-remote';
    break;
  }
  const converted = jsonRemote(text);
  if (converted) {
    normalized = converted;
    detectedFormat = candidate.format + '-json';
    break;
  }
}
if (!normalized) {
  console.error('::error::Google Drive rclone config is not a supported config file. Provide a complete [drive] INI remote or JSON remote object. Config values were not printed.');
  process.exit(1);
}
fs.writeFileSync(file, normalized, {encoding:'utf8', mode:0o600});
console.log('Rclone config format normalized (' + detectedFormat + '); [drive] section verified.');
NODE
chmod 600 "$RCLONE_CONFIG_FILE"

# Verify Google Drive OAuth and quota before reading the database.
docker pull "$RCLONE_IMAGE" >/dev/null
rclone() {
  docker run --rm \
    --volume "$BACKUP_DIR:/work" \
    --user "$(id -u):$(id -g)" \
    --env RCLONE_CONFIG=/work/rclone.conf \
    "$RCLONE_IMAGE" "$@"
}
remote_list="$(rclone listremotes)"
if ! grep -Fxq 'drive:' <<< "$remote_list"; then
  echo "::error::The configured rclone file does not define the drive: remote."
  exit 1
fi
rclone about drive: --json > "$BACKUP_DIR/drive-about.json"

# Always use TLS for the PostgreSQL connection unless the connection URI
# explicitly overrides it. The URI should be copied from Supabase Dashboard.
export PGSSLMODE="require"

# Keep the DB URL inside the container environment; never print it.
docker pull "$POSTGRES_IMAGE" >/dev/null
docker run --rm --network host \
  --env SUPABASE_DB_URL \
  --env PGSSLMODE=require \
  --user "$(id -u):$(id -g)" \
  --volume "$DUMP_DIR:/backup" \
  "$POSTGRES_IMAGE" sh -euc '
    case "$(pg_dump --version)" in
      *" 17."*) ;;
      *) echo "::error::PostgreSQL client major version must be 17."; exit 1 ;;
    esac

    # Counts contain no row values and are used only to document backup scope.
    psql "$SUPABASE_DB_URL" --no-psqlrc --set ON_ERROR_STOP=1 --quiet --tuples-only --no-align \
      --command "SELECT json_build_object(
        '\''auth_users'\'', (SELECT count(*)::bigint FROM auth.users),
        '\''auth_identities'\'', (SELECT count(*)::bigint FROM auth.identities),
        '\''finance_snapshots'\'', (SELECT count(*)::bigint FROM public.yufa_user_data),
        '\''account_devices'\'', (SELECT count(*)::bigint FROM public.yufa_account_devices),
        '\''device_sessions'\'', (SELECT count(*)::bigint FROM public.yufa_device_sessions),
        '\''push_subscriptions'\'', (SELECT count(*)::bigint FROM public.yufa_push_subscriptions),
        '\''mfa_factors'\'', (SELECT count(*)::bigint FROM auth.mfa_factors),
        '\''mfa_recovery_code_sets'\'', (SELECT count(*)::bigint FROM auth.mfa_recovery_code_sets),
        '\''storage_buckets'\'', (SELECT count(*)::bigint FROM storage.buckets),
        '\''storage_objects'\'', (SELECT count(*)::bigint FROM storage.objects),
        '\''unexpected_schemas'\'', COALESCE((
          SELECT json_agg(nspname ORDER BY nspname)
          FROM pg_namespace
          WHERE nspname NOT LIKE '\''pg_%'\''
            AND nspname NOT IN (
              '\''public'\'', '\''private'\'', '\''auth'\'', '\''storage'\'',
              '\''information_schema'\'', '\''extensions'\'', '\''graphql'\'',
              '\''graphql_public'\'', '\''realtime'\'', '\''vault'\'', '\''cron'\'',
              '\''net'\'', '\''supabase_functions'\'', '\''supabase_migrations'\'',
              '\''pgsodium'\'', '\''pgsodium_masks'\''
            )
        ), '\''[]'\''::json)
      )::text" > /backup/counts.json

    # Application schemas: tables, rows, functions, triggers, policies, views,
    # constraints and indexes in the currently verified app schemas.
    pg_dump "$SUPABASE_DB_URL" --format=custom --compress=9 --no-owner \
      --schema=public --schema=private --file=/backup/application.dump

    # Preserve durable account records and identity mappings. Session/refresh
    # tokens and session-bound MFA claims are deliberately excluded because
    # they are transient credentials and must not be revived after recovery.
    pg_dump "$SUPABASE_DB_URL" --format=custom --compress=9 --data-only --no-owner \
      --table=auth.users \
      --table=auth.identities \
      --table=auth.mfa_factors \
      --table=auth.mfa_recovery_code_sets \
      --table=auth.mfa_recovery_codes \
      --table=auth.webauthn_credentials \
      --table=auth.scim_users \
      --file=/backup/auth-account-data.dump

    pg_restore --list /backup/application.dump > /backup/application.toc
    pg_restore --list /backup/auth-account-data.dump > /backup/auth-account-data.toc
    grep -Eq "TABLE DATA public yufa_user_data([[:space:]]|$)" /backup/application.toc
    grep -Eq "TABLE DATA auth users([[:space:]]|$)" /backup/auth-account-data.toc
    grep -Eq "TABLE DATA auth identities([[:space:]]|$)" /backup/auth-account-data.toc
  '

# Fail closed if the live project gains Storage objects or new application schemas.
node - "$DUMP_DIR/counts.json" <<'NODE'
const fs = require('node:fs');
const counts = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
if (Number(counts.storage_buckets) !== 0 || Number(counts.storage_objects) !== 0) {
  console.error('::error::Supabase Storage is no longer empty. Backup stopped because object-byte export is not yet configured.');
  process.exit(1);
}
if (!Array.isArray(counts.unexpected_schemas) || counts.unexpected_schemas.length) {
  console.error('::error::Unexpected application schema found. Review backup scope before continuing.');
  process.exit(1);
}
NODE

# Build a small, non-sensitive manifest. No account email, financial values,
# password hashes, session tokens or database rows are written to the manifest.
node - "$DUMP_DIR/counts.json" "$DUMP_DIR/manifest.json" <<'NODE'
const fs = require('node:fs');
const [countsPath, manifestPath] = process.argv.slice(2);
const counts = JSON.parse(fs.readFileSync(countsPath, 'utf8'));
const manifest = {
  product: 'YUFA Finance',
  sourceProjectRef: process.env.SUPABASE_PROJECT_REF,
  createdAt: new Date().toISOString(),
  sourceCommit: process.env.GITHUB_SHA || null,
  backupFormat: 1,
  included: [
    'public schema and data',
    'private schema and data',
    'auth.users data',
    'auth.identities data',
    'auth.mfa_factors and recovery-code data'
  ],
  deliberatelyExcluded: [
    'auth.sessions',
    'auth.refresh_tokens',
    'auth.mfa_amr_claims and other session-bound transient state',
    'Supabase Storage objects (preflight confirmed zero buckets and zero objects)',
    'provider secrets, API keys, OAuth client secrets and Cloudflare bindings'
  ],
  counts
};
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', { mode: 0o600 });
NODE

# Verify the exported archives are readable before encrypting anything.
test -s "$DUMP_DIR/application.dump"
test -s "$DUMP_DIR/auth-account-data.dump"
test -s "$DUMP_DIR/manifest.json"

tar -cf "$PLAIN_ARCHIVE" -C "$DUMP_DIR" \
  application.dump auth-account-data.dump manifest.json application.toc auth-account-data.toc

age --encrypt --recipient "$AGE_RECIPIENT" --output "$ENCRYPTED_ARCHIVE" "$PLAIN_ARCHIVE"
test -s "$ENCRYPTED_ARCHIVE"
(
  cd "$BACKUP_DIR"
  sha256sum "$(basename "$ENCRYPTED_ARCHIVE")" > "$(basename "$ENCRYPTED_ARCHIVE").sha256"
)

# Use the user's own OAuth client and least-privilege Drive remote.
rclone mkdir "$REMOTE_DIR"

archive_bytes="$(stat -c '%s' "$ENCRYPTED_ARCHIVE")"
sidecar_bytes="$(stat -c '%s' "$ENCRYPTED_ARCHIVE.sha256")"
required_bytes=$((archive_bytes + sidecar_bytes))
drive_free_bytes="$(node -e 'const x=require(process.argv[1]);if(!Number.isSafeInteger(x.free)||x.free<0){throw new Error("Google Drive quota information is unavailable.")}process.stdout.write(String(x.free))' "$BACKUP_DIR/drive-about.json")"
if [[ "$drive_free_bytes" -lt "$required_bytes" ]]; then
  echo "::error::Google Drive does not have enough free space for this encrypted backup. Older backups were not deleted."
  exit 1
fi

archive_name="$(basename "$ENCRYPTED_ARCHIVE")"
rclone copyto "/work/$archive_name" "$REMOTE_DIR/$archive_name" --retries 3 --low-level-retries 5
rclone copyto "/work/$archive_name.sha256" "$REMOTE_DIR/$archive_name.sha256" --retries 3 --low-level-retries 5

# Download remote bytes for an end-to-end content comparison. Retention is
# performed only after this comparison and checksum sidecar upload succeed.
rclone check "/work/$archive_name" "$REMOTE_DIR/$archive_name" --download --one-way
rclone check "/work/$archive_name.sha256" "$REMOTE_DIR/$archive_name.sha256" --download --one-way

# Retain the 14 most recent encrypted backups. Never prune before a new copy
# has uploaded and passed the remote-byte verification above.
backup_listing="$(rclone lsf --files-only --include 'yufa-finance-*.tar.age' "$REMOTE_DIR" | sort -r)"
existing_backups=()
if [[ -n "$backup_listing" ]]; then
  mapfile -t existing_backups <<< "$backup_listing"
fi
if (( ${#existing_backups[@]} > RETAIN_BACKUPS )); then
  for ((index=RETAIN_BACKUPS; index<${#existing_backups[@]}; index++)); do
    old_name="${existing_backups[$index]}"
    rclone deletefile "$REMOTE_DIR/$old_name"
    rclone deletefile "$REMOTE_DIR/$old_name.sha256" || true
  done
fi

printf 'Backup completed and Drive bytes verified. File: %s | Bytes: %s | Retention: %s most recent backups.\n' \
  "$archive_name" "$archive_bytes" "$RETAIN_BACKUPS"

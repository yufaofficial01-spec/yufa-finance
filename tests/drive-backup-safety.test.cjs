'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/supabase-drive-backup.yml'), 'utf8');
const script = fs.readFileSync(path.join(root, 'scripts/backup-supabase-to-drive.sh'), 'utf8');
const guide = fs.readFileSync(path.join(root, 'docs/GOOGLE_DRIVE_BACKUP_SETUP.md'), 'utf8');

test('scheduled Drive backup runs only on protected main and has read-only repository permission', () => {
  assert.match(workflow, /schedule:\s*[\s\S]*?cron:\s*'0 19 \* \* \*'/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /push:\s*\n\s*branches:\s*\n\s*- main\s*\n\s*paths:\s*\n\s*- \.github\/workflows\/supabase-drive-backup\.yml\s*\n\s*- scripts\/backup-supabase-to-drive\.sh\s*\n\s*- scripts\/normalize-rclone-config\.cjs/);
  assert.match(workflow, /if:\s*github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /permissions:\s*\n\s*contents:\s*read/);
  assert.doesNotMatch(workflow, /pull_request:/);
  assert.match(workflow, /persist-credentials:\s*false/);
});

test('backup script delegates URI validation to a dedicated secret-safe validator', () => {
  const validator = fs.readFileSync(path.join(root, 'scripts/validate-supabase-db-url.cjs'), 'utf8');
  assert.ok(script.includes('node scripts/validate-supabase-db-url.cjs "$EXPECTED_PROJECT_REF"'));
  assert.ok(validator.includes('url.hostname === directHost'));
  assert.ok(validator.includes("username !== 'postgres.' + expectedRef"));
  assert.ok(validator.includes('Database connection URI must not disable or downgrade TLS'));
  assert.doesNotMatch(validator, /console\.(?:log|error)\(.*(?:raw|password|username)/i);
});
test('application and durable Auth identity records are exported while session credentials are excluded', () => {
  assert.match(script, /--schema=public --schema=private/);
  assert.match(script, /--table=auth\.users/);
  assert.match(script, /--table=auth\.identities/);
  assert.match(script, /--table=auth\.mfa_factors/);
  assert.match(script, /auth\.sessions/);
  assert.match(script, /auth\.refresh_tokens/);
  assert.doesNotMatch(script, /--table=auth\.sessions/);
  assert.doesNotMatch(script, /--table=auth\.refresh_tokens/);
});

test('backup stops if Storage objects or unreviewed application schemas appear', () => {
  assert.match(script, /storage_buckets/);
  assert.match(script, /storage_objects/);
  assert.match(script, /unexpected_schemas/);
  assert.match(script, /Supabase Storage is no longer empty/);
  assert.match(script, /Unexpected application schema found/);
});

test('backup is encrypted before upload, byte-verified after download, and verified before retention deletion', () => {
  const encryptAt = script.indexOf('age --encrypt');
  const uploadAt = script.indexOf('rclone copyto');
  const downloadVerifyAt = script.indexOf('rclone copyto "$REMOTE_DIR/$archive_name"');
  const byteCompareAt = script.indexOf('cmp --silent "$ENCRYPTED_ARCHIVE" "$VERIFY_ARCHIVE"');
  const pruneAt = script.indexOf('rclone deletefile');
  assert.ok(encryptAt >= 0 && uploadAt > encryptAt);
  assert.ok(downloadVerifyAt > uploadAt);
  assert.ok(byteCompareAt > downloadVerifyAt);
  assert.ok(pruneAt > byteCompareAt);
  assert.match(script, /rclone copyto "\$REMOTE_DIR\/\$archive_name" "\/work\/\$\(basename "\$VERIFY_ARCHIVE"\)" --retries 3/);
  assert.match(script, /rclone copyto "\$REMOTE_DIR\/\$archive_name\.sha256" "\/work\/\$\(basename "\$VERIFY_SIDECAR"\)" --retries 3/);
  assert.match(script, /cmp --silent "\$ENCRYPTED_ARCHIVE" "\$VERIFY_ARCHIVE"/);
  assert.match(script, /cmp --silent "\$ENCRYPTED_ARCHIVE\.sha256" "\$VERIFY_SIDECAR"/);
  assert.match(script, /readonly RETAIN_BACKUPS=14/);
  assert.match(script, /backup_listing=\"\$\(rclone lsf .*\\| sort -r\)\"/);
  assert.doesNotMatch(script, /<\(rclone lsf/);
  assert.doesNotMatch(script, /rclone check .*--download --one-way/);
});

test('rclone container uploads and downloads individual Drive objects through mounted /work paths', () => {
  assert.ok(script.includes('--volume "$BACKUP_DIR:/work"'));
  assert.ok(script.includes('rclone copyto "/work/$archive_name"'));
  assert.ok(script.includes('rclone copyto "/work/$archive_name.sha256"'));
  assert.ok(script.includes('rclone copyto "$REMOTE_DIR/$archive_name" "/work/$(basename "$VERIFY_ARCHIVE")"'));
  assert.ok(script.includes('rclone copyto "$REMOTE_DIR/$archive_name.sha256" "/work/$(basename "$VERIFY_SIDECAR")"'));
  assert.ok(script.includes('cmp --silent "$ENCRYPTED_ARCHIVE" "$VERIFY_ARCHIVE"'));
  assert.ok(script.includes('cmp --silent "$ENCRYPTED_ARCHIVE.sha256" "$VERIFY_SIDECAR"'));
  assert.ok(!script.includes('rclone check "/work/$archive_name"'));
  assert.ok(!script.includes('rclone check "/work/$archive_name.sha256"'));
  assert.ok(!script.includes('rclone copyto "$ENCRYPTED_ARCHIVE"'));
});
test('credentials are external GitHub settings and the guide does not request secrets in chat', () => {
  assert.match(workflow, /secrets\.YUFA_SUPABASE_DB_URL/);
  assert.match(workflow, /secrets\.YUFA_GOOGLE_DRIVE_RCLONE_CONFIG/);
  assert.ok(workflow.includes('AGE_IDENTITY: ${{ secrets.YUFA_BACKUP_AGE_IDENTITY }}'));
  assert.ok(workflow.includes('recipient="$(age-keygen -y "$identity_file")"'));
  assert.ok(workflow.includes('echo "AGE_RECIPIENT=$recipient" >> "$GITHUB_ENV"'));
  assert.ok(!workflow.includes('YUFA_BACKUP_AGE_RECIPIENT'));
  const restoreWorkflow = fs.readFileSync(path.join(root, '.github/workflows/backup-restore-rehearsal.yml'), 'utf8');
  assert.ok(restoreWorkflow.includes('age --decrypt --identity "$RUNNER_TEMP/yufa-age-identity.txt"'));
  assert.ok(!restoreWorkflow.includes('does not match the configured backup recipient'));
  assert.doesNotMatch(script, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(guide, /Do not commit or paste this content into chat/);
  assert.match(guide, /private key stays offline/);
  assert.match(guide, /must never be uploaded to GitHub/);
});

test('restore rehearsal starts a clean isolated Supabase project without replaying YUFA migrations', () => {
  const restoreWorkflow = fs.readFileSync(path.join(root, '.github/workflows/backup-restore-rehearsal.yml'), 'utf8');
  assert.ok(restoreWorkflow.includes('recovery_project="$RUNNER_TEMP/yufa-restore-project"'));
  assert.ok(restoreWorkflow.includes('mkdir -p "$recovery_project/supabase/migrations"'));
  assert.ok(restoreWorkflow.includes('project_id = "yufa-finance-restore-rehearsal"'));
  assert.ok(restoreWorkflow.includes('find "$recovery_project/supabase/migrations"'));
  assert.match(restoreWorkflow, /cd "\$recovery_project"[\s\S]*?supabase start/);
  assert.ok(restoreWorkflow.includes("to_regclass('\\''public.yufa_user_data'\\'') IS NULL"));
  assert.ok(restoreWorkflow.includes("to_regprocedure('\\''private.yufa_admin_overview()'\\'') IS NULL"));
  assert.match(restoreWorkflow, /cd "\$recovery_project" && supabase stop --no-backup/);
  assert.ok(restoreWorkflow.includes('rm -rf "$RUNNER_TEMP/yufa-restore" "$RUNNER_TEMP/age" "$recovery_project"'));
});

test('restore rehearsal prepares the private schema namespace with YUFA least-privilege ACL before pg_restore', () => {
  const restoreWorkflow = fs.readFileSync(path.join(root, '.github/workflows/backup-restore-rehearsal.yml'), 'utf8');
  const prepareAt = restoreWorkflow.indexOf('Prepare application private schema namespace and least-privilege ACL');
  const restoreAt = restoreWorkflow.indexOf('Restore application schema, auth records and application data');
  assert.ok(prepareAt >= 0 && restoreAt > prepareAt);
  assert.ok(restoreWorkflow.includes('CREATE SCHEMA IF NOT EXISTS private AUTHORIZATION postgres;'));
  assert.ok(restoreWorkflow.includes('REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;'));
  assert.ok(restoreWorkflow.includes('GRANT USAGE ON SCHEMA private TO authenticated;'));
  assert.ok(restoreWorkflow.includes("has_schema_privilege('\\''authenticated'\\'', '\\''private'\\'', '\\''USAGE'\\'')"));
  assert.ok(restoreWorkflow.includes("NOT has_schema_privilege('\\''anon'\\'', '\\''private'\\'', '\\''USAGE'\\'')"));
});

test('Auth data restore keeps foreign-key and ownership triggers enabled', () => {
  const restoreWorkflow = fs.readFileSync(path.join(root, '.github/workflows/backup-restore-rehearsal.yml'), 'utf8');
  const preDataAt = restoreWorkflow.indexOf('--schema=public --schema=private --section=pre-data /restore/application.dump');
  const authDataAt = restoreWorkflow.indexOf('--data-only /restore/auth-account-data.dump');
  const appDataAt = restoreWorkflow.indexOf('--schema=public --schema=private --section=data /restore/application.dump');
  assert.ok(preDataAt >= 0 && authDataAt > preDataAt && appDataAt > authDataAt);
  assert.ok(!restoreWorkflow.includes('--disable-triggers'));
  assert.ok(restoreWorkflow.includes('Auth tables are owned by the internal'));
  assert.ok(restoreWorkflow.includes('FK/constraint triggers enabled'));
});

test('restore rehearsal filters only Supabase-managed default ACL entries and preserves YUFA object ACLs', () => {
  const restoreWorkflow = fs.readFileSync(path.join(root, '.github/workflows/backup-restore-rehearsal.yml'), 'utf8');
  assert.ok(restoreWorkflow.includes('DEFAULT ACL'));
  assert.ok(restoreWorkflow.includes('supabase_admin'));
  assert.ok(restoreWorkflow.includes('application.restore.toc'));
  assert.equal((restoreWorkflow.match(/--use-list=\/restore\/application\.restore\.toc/g) || []).length, 3);
  assert.match(restoreWorkflow, /Only omit DEFAULT ACL TOC records owned by Supabase's internal/);
  assert.match(restoreWorkflow, /retained all YUFA object ACLs/);
  assert.doesNotMatch(restoreWorkflow, /--no-acl/);
});

test('workflow installs pinned age v1.4.0 with the verified Linux AMD64 release checksum', () => {
  assert.ok(workflow.includes('AGE_VERSION: "1.4.0"'));
  assert.ok(workflow.includes('AGE_SHA256: "63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd"'));
  assert.ok(workflow.includes('sha256sum --check'));
  assert.ok(workflow.includes('sudo install -m 0755 "$RUNNER_TEMP/age/age"'));
  assert.ok(workflow.includes('age --version'));
  assert.ok(!workflow.includes('apt-get install --yes age'));
});

test('database URI validation reads the secret from the environment, not process arguments', () => {
  const validator = fs.readFileSync(path.join(root, 'scripts/validate-supabase-db-url.cjs'), 'utf8');
  assert.ok(script.includes('node scripts/validate-supabase-db-url.cjs "$EXPECTED_PROJECT_REF"'));
  assert.ok(validator.includes('process.env.SUPABASE_DB_URL'));
  assert.ok(!script.includes('node - "$SUPABASE_DB_URL"'));
  assert.ok(!validator.includes('process.argv[3]'));
});
test('backup preflights the AGE recipient and Drive OAuth before database export', () => {
  const recipientCheck = script.indexOf('age --encrypt --recipient');
  const driveCheck = script.indexOf('rclone about drive: --json');
  const dbDump = script.indexOf('pg_dump "$SUPABASE_DB_URL"');
  assert.ok(recipientCheck >= 0 && recipientCheck < dbDump);
  assert.ok(driveCheck >= 0 && driveCheck < dbDump);
});

test('PostgreSQL connection must use port 5432 for Direct or Session Pooler', () => {
  const validator = fs.readFileSync(path.join(root, 'scripts/validate-supabase-db-url.cjs'), 'utf8');
  assert.ok(validator.includes("if (url.port !== '5432')"));
  assert.ok(validator.includes('Database connection must use port 5432 (Direct or Session Pooler).'));
});
test('rclone config normalizer accepts complete plaintext INI and preserves the named drive remote', () => {
  const { normalizeConfigContent } = require('../scripts/normalize-rclone-config.cjs');
  const eol = String.fromCharCode(10);
  const ini = ['[drive]','type = drive','token = {"access_token":"test-only"}','[other]','type = local',''].join(eol);
  const result = normalizeConfigContent(ini);
  assert.equal(result.format, 'plain-ini');
  assert.ok(result.content.startsWith('[drive]' + eol + 'type = drive'));
  assert.ok(result.content.includes('[other]' + eol + 'type = local'));
});

test('rclone config normalizer accepts a single drive remote body without a section header', () => {
  const { normalizeConfigContent } = require('../scripts/normalize-rclone-config.cjs');
  const eol = String.fromCharCode(10);
  const body = ['type = drive','token = {"access_token":"test-only"}',''].join(eol);
  const result = normalizeConfigContent(body);
  assert.equal(result.format, 'plain-single-remote');
  assert.ok(result.content.startsWith('[drive]' + eol + 'type = drive'));
});

test('rclone config normalizer accepts base64-encoded and escaped-newline INI', () => {
  const { normalizeConfigContent } = require('../scripts/normalize-rclone-config.cjs');
  const eol = String.fromCharCode(10);
  const ini = ['[drive]','type = drive','token = {"access_token":"test-only"}',''].join(eol);
  const encoded = Buffer.from(ini).toString('base64');
  const base64Result = normalizeConfigContent(encoded);
  assert.equal(base64Result.format, 'base64-ini');
  assert.ok(base64Result.content.startsWith('[drive]'));
  const slashN = String.fromCharCode(92) + 'n';
  const escapedResult = normalizeConfigContent(ini.split(eol).join(slashN));
  assert.equal(escapedResult.format, 'escaped-newline-ini');
  assert.ok(escapedResult.content.startsWith('[drive]'));
});

test('rclone config normalizer accepts JSON drive remote objects without logging their values', () => {
  const { normalizeConfigContent } = require('../scripts/normalize-rclone-config.cjs');
  const eol = String.fromCharCode(10);
  const result = normalizeConfigContent(JSON.stringify({drive:{type:'drive',scope:'drive',token:{access_token:'test-only'}}}));
  assert.equal(result.format, 'plain-json');
  assert.ok(result.content.startsWith('[drive]' + eol + 'type = drive'));
  assert.ok(result.content.includes('token = {"access_token":"test-only"}'));
});

test('rclone config normalizer fails closed when no Google Drive remote is present', () => {
  const { normalizeConfigContent } = require('../scripts/normalize-rclone-config.cjs');
  const eol = String.fromCharCode(10);
  assert.throws(() => normalizeConfigContent(['[other]','type = local',''].join(eol)), /Unsupported rclone config input/);
});

test('backup normalizes the rclone config and confirms drive: exists before database export', () => {
  assert.ok(script.includes('node scripts/normalize-rclone-config.cjs "$RCLONE_CONFIG_FILE"'));
  const driveList = script.indexOf('rclone listremotes');
  const driveCheck = script.indexOf('rclone about drive: --json');
  const dbDump = script.indexOf('pg_dump "$SUPABASE_DB_URL"');
  assert.ok(driveList >= 0 && driveList < driveCheck);
  assert.ok(driveCheck < dbDump);
});

test('rclone config normalizer accepts official drive connection strings with quoted JSON token values', () => {
  const { normalizeConfigContent } = require('../scripts/normalize-rclone-config.cjs');
  const connection = `:drive,client_id='client-id',token='{"access_token":"test-only","refresh_token":"r,2","token_type":"Bearer"}',scope=drive:`;
  const result = normalizeConfigContent(connection);
  assert.equal(result.format, 'plain-connection-string');
  const eol = String.fromCharCode(10);
  assert.ok(result.content.startsWith('[drive]' + eol + 'type = drive'));
  assert.ok(result.content.includes('token = {"access_token":"test-only","refresh_token":"r,2","token_type":"Bearer"}'));
});

test('rclone config normalizer handles doubled quotes in connection-string values', () => {
  const { normalizeConfigContent } = require('../scripts/normalize-rclone-config.cjs');
  const connection = `:drive,scope=drive,client_tag='owner''s-device':`;
  const result = normalizeConfigContent(connection);
  assert.equal(result.format, 'plain-connection-string');
  assert.ok(result.content.includes("client_tag = owner's-device"));
});

test('rclone config normalizer rejects unsupported connection-string backends', () => {
  const { normalizeConfigContent } = require('../scripts/normalize-rclone-config.cjs');
  assert.throws(() => normalizeConfigContent(':s3,provider=AWS:'), /Unsupported rclone config input/);
});

test('rclone config show output without an explicit type is normalized as the named drive remote', () => {
  const { normalizeConfigContent } = require('../scripts/normalize-rclone-config.cjs');
  const eol = String.fromCharCode(10);
  const showOutput = ['[drive]','scope = drive','token = {"access_token":"test-only","refresh_token":"synthetic"}','team_drive =',''].join(eol);
  const result = normalizeConfigContent(showOutput);
  assert.equal(result.format, 'plain-ini-inferred-drive-type');
  assert.ok(result.content.startsWith('[drive]' + eol + 'type = drive' + eol));
  assert.ok(result.content.includes('scope = drive'));
});

test('rclone config normalizer infers the named Drive remote from a type-less OAuth option body', () => {
  const { normalizeConfigContent } = require('../scripts/normalize-rclone-config.cjs');
  const eol = String.fromCharCode(10);
  const body = [
    'client_id = synthetic-client',
    'client_secret = synthetic-secret',
    'token = {"access_token":"synthetic","refresh_token":"synthetic"}',
    'scope = drive',
    'team_drive =',
    ''
  ].join(eol);
  const result = normalizeConfigContent(body);
  assert.equal(result.format, 'plain-inferred-drive-options');
  assert.ok(result.content.startsWith('[drive]' + eol + 'type = drive' + eol));
  assert.ok(result.content.includes('scope = drive'));
  assert.ok(result.content.includes('client_secret = synthetic-secret'));
  const { safeFormatDiagnostics } = require('../scripts/normalize-rclone-config.cjs');
  assert.doesNotMatch(JSON.stringify(safeFormatDiagnostics(body)), /synthetic-secret/);
});

test('rclone config normalizer does not infer Drive from arbitrary option bodies', () => {
  const { normalizeConfigContent } = require('../scripts/normalize-rclone-config.cjs');
  const eol = String.fromCharCode(10);
  const body = ['host = example.invalid','password = synthetic','timeout = 30s',''].join(eol);
  assert.throws(() => normalizeConfigContent(body), /Unsupported rclone config input/);
});

test('safe rclone diagnostics expose option names but never option values', () => {
  const { safeFormatDiagnostics } = require('../scripts/normalize-rclone-config.cjs');
  const raw = 'client_id = PUBLIC_FIELD_NAME_ONLY' + String.fromCharCode(10) +
    'token = VERY_SECRET_TEST_VALUE';
  const diagnostics = safeFormatDiagnostics(raw);
  assert.deepEqual(diagnostics.optionKeys, ['client_id','token']);
  assert.doesNotMatch(JSON.stringify(diagnostics), /PUBLIC_FIELD_NAME_ONLY|VERY_SECRET_TEST_VALUE/);
});

test('rclone config normalizer never overwrites a non-drive backend type', () => {
  const { normalizeConfigContent } = require('../scripts/normalize-rclone-config.cjs');
  const eol = String.fromCharCode(10);
  const invalid = ['[drive]','type = s3','provider = AWS',''].join(eol);
  assert.throws(() => normalizeConfigContent(invalid), /Safe format diagnostics/);
});

test('rclone config format diagnostics contain structure only, never token values', () => {
  const { safeFormatDiagnostics } = require('../scripts/normalize-rclone-config.cjs');
  const raw = '[drive]' + String.fromCharCode(10) + 'token = VERY_SECRET_TEST_VALUE';
  const result = safeFormatDiagnostics(raw);
  assert.equal(result.driveHeader, true);
  assert.equal(result.typeOption, false);
  assert.equal(result.typeDrive, false);
  assert.doesNotMatch(JSON.stringify(result), /VERY_SECRET_TEST_VALUE/);
});

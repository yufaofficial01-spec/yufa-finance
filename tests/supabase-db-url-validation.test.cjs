'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { validateSupabaseDbUrl } = require('../scripts/validate-supabase-db-url.cjs');

const projectRef = 'hepnfyfyxjytwvwmwbqo';
const poolerHost = 'aws-1-ap-northeast-2.pooler.supabase.com';

test('accepts the verified project Session Pooler URI and returns metadata only', () => {
  const uri = 'postgresql://postgres.' + projectRef +
    ':synthetic%40password%23value@' + poolerHost +
    ':5432/postgres?sslmode=require';

  const result = validateSupabaseDbUrl(uri, projectRef);

  assert.deepEqual(result, {
    mode: 'session-pooler',
    host: poolerHost,
    port: 5432,
    database: 'postgres',
    tls: 'require'
  });
  assert.doesNotMatch(JSON.stringify(result), /synthetic|password|postgres\./);
});

test('accepts the verified project Direct URI with the postgres role', () => {
  const uri = 'postgresql://postgres:synthetic%40password@db.' +
    projectRef + '.supabase.co:5432/postgres?sslmode=verify-full';

  const result = validateSupabaseDbUrl(uri, projectRef);
  assert.equal(result.mode, 'direct');
  assert.equal(result.host, 'db.' + projectRef + '.supabase.co');
  assert.equal(result.tls, 'verify-full');
});

test('rejects a Session Pooler URI that omits the project reference in its username', () => {
  const uri = 'postgresql://postgres:synthetic@' + poolerHost + ':5432/postgres';
  assert.throws(
    () => validateSupabaseDbUrl(uri, projectRef),
    /postgres\.<verified-project-ref>/
  );
});

test('rejects usernames that merely contain the project reference but are not exact', () => {
  const uri = 'postgresql://backup-' + projectRef +
    ':synthetic@' + poolerHost + ':5432/postgres';
  assert.throws(
    () => validateSupabaseDbUrl(uri, projectRef),
    /postgres\.<verified-project-ref>/
  );
});

test('rejects a pooler endpoint paired with another project reference', () => {
  const uri = 'postgresql://postgres.abcdefghijklmnopqrst:synthetic@' +
    poolerHost + ':5432/postgres';
  assert.throws(
    () => validateSupabaseDbUrl(uri, projectRef),
    /postgres\.<verified-project-ref>/
  );
});

test('rejects a direct endpoint with a non-postgres role', () => {
  const uri = 'postgresql://postgres.' + projectRef +
    ':synthetic@db.' + projectRef + '.supabase.co:5432/postgres';
  assert.throws(
    () => validateSupabaseDbUrl(uri, projectRef),
    /Direct database connections must use the postgres database role/
  );
});

test('rejects other projects, ports, databases and non-PostgreSQL protocols', () => {
  assert.throws(() => validateSupabaseDbUrl(
    'postgresql://postgres:synthetic@db.abcdefghijklmnopqrst.supabase.co:5432/postgres',
    projectRef
  ), /does not match the verified/);

  assert.throws(() => validateSupabaseDbUrl(
    'postgresql://postgres.' + projectRef + ':synthetic@' + poolerHost + ':6543/postgres',
    projectRef
  ), /port 5432/);

  assert.throws(() => validateSupabaseDbUrl(
    'postgresql://postgres.' + projectRef + ':synthetic@' + poolerHost + ':5432/other',
    projectRef
  ), /target the postgres database/);

  assert.throws(() => validateSupabaseDbUrl(
    'https://postgres.' + projectRef + ':synthetic@' + poolerHost + ':5432/postgres',
    projectRef
  ), /PostgreSQL protocol/);
});

test('rejects missing passwords, URL fragments and invalid credential encoding', () => {
  assert.throws(() => validateSupabaseDbUrl(
    'postgresql://postgres.' + projectRef + '@' + poolerHost + ':5432/postgres',
    projectRef
  ), /username and URL-encoded password/);

  assert.throws(() => validateSupabaseDbUrl(
    'postgresql://postgres.' + projectRef + ':synthetic@' +
      poolerHost + ':5432/postgres#fragment',
    projectRef
  ), /without a fragment/);

  assert.throws(() => validateSupabaseDbUrl(
    'postgresql://postgres%ZZ.' + projectRef + ':synthetic@' +
      poolerHost + ':5432/postgres',
    projectRef
  ), /valid PostgreSQL URI|invalid percent-encoding/);
});

test('rejects insecure or ambiguous sslmode parameters', () => {
  for (const sslMode of ['disable', 'allow', 'prefer']) {
    const uri = 'postgresql://postgres.' + projectRef + ':synthetic@' +
      poolerHost + ':5432/postgres?sslmode=' + sslMode;
    assert.throws(
      () => validateSupabaseDbUrl(uri, projectRef),
      /must not disable or downgrade TLS/
    );
  }

  const duplicate = 'postgresql://postgres.' + projectRef + ':synthetic@' +
    poolerHost + ':5432/postgres?sslmode=require&sslmode=verify-full';
  assert.throws(
    () => validateSupabaseDbUrl(duplicate, projectRef),
    /multiple sslmode/
  );
});

test('never reflects connection credentials in validation errors', () => {
  const secretMarker = 'SYNTHETIC_DO_NOT_LOG_8e7f';
  const invalid = 'postgresql://backup-' + projectRef + ':' +
    secretMarker + '@' + poolerHost + ':5432/postgres';
  let errorMessage = '';

  try {
    validateSupabaseDbUrl(invalid, projectRef);
  } catch (error) {
    errorMessage = error.message;
  }

  assert.match(errorMessage, /postgres\.<verified-project-ref>/);
  assert.doesNotMatch(errorMessage, /SYNTHETIC_DO_NOT_LOG_8e7f/);
});

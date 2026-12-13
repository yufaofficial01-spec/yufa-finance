'use strict';

function fail(message) {
  throw new Error(message);
}

/**
 * Validates the connection target and supported Supabase username shape.
 * Returns metadata only; credential values are never returned or logged.
 */
function validateSupabaseDbUrl(raw, expectedRef) {
  if (typeof expectedRef !== 'string' || !/^[a-z0-9]{20}$/.test(expectedRef)) {
    fail('Expected Supabase project reference is invalid.');
  }
  if (typeof raw !== 'string' || raw.length === 0) {
    fail('YUFA_SUPABASE_DB_URL is missing.');
  }

  let url;
  try {
    url = new URL(raw);
  } catch {
    fail('YUFA_SUPABASE_DB_URL is not a valid PostgreSQL URI.');
  }

  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    fail('YUFA_SUPABASE_DB_URL must use the PostgreSQL protocol.');
  }

  let username;
  let password;
  try {
    username = decodeURIComponent(url.username || '');
    password = decodeURIComponent(url.password || '');
  } catch {
    fail('Database URI credentials contain invalid percent-encoding.');
  }

  if (!username || !password || url.hash) {
    fail('Database URI must include a username and URL-encoded password, without a fragment.');
  }

  const directHost = 'db.' + expectedRef + '.supabase.co';
  let mode;
  if (url.hostname === directHost) {
    if (username !== 'postgres') {
      fail('Direct database connections must use the postgres database role.');
    }
    mode = 'direct';
  } else if (url.hostname.endsWith('.pooler.supabase.com')) {
    if (username !== 'postgres.' + expectedRef) {
      fail('Session Pooler connections must use postgres.<verified-project-ref> as the username.');
    }
    mode = 'session-pooler';
  } else {
    fail('Database endpoint does not match the verified YUFA Finance project.');
  }

  if (url.port !== '5432') {
    fail('Database connection must use port 5432 (Direct or Session Pooler).');
  }
  if (url.pathname !== '/postgres') {
    fail('Database connection must target the postgres database.');
  }

  const sslModes = url.searchParams.getAll('sslmode').map(value => value.toLowerCase());
  if (sslModes.some(value => ['disable', 'allow', 'prefer'].includes(value))) {
    fail('Database connection URI must not disable or downgrade TLS.');
  }
  if (sslModes.length > 1) {
    fail('Database connection URI must not contain multiple sslmode parameters.');
  }

  return Object.freeze({
    mode,
    host: url.hostname,
    port: 5432,
    database: 'postgres',
    tls: sslModes[0] || 'require'
  });
}

if (require.main === module) {
  try {
    const expectedRef = process.argv[2] || '';
    const result = validateSupabaseDbUrl(process.env.SUPABASE_DB_URL || '', expectedRef);
    process.stdout.write(
      'Database URI validated (' + result.mode +
      '; verified project endpoint; port 5432; TLS ' + result.tls + ').\n'
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown validation error.';
    process.stderr.write('::error::' + message + '\n');
    process.exitCode = 1;
  }
}

module.exports = { validateSupabaseDbUrl };

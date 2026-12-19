'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const adapter = require('../cloud/supabase-cloud-adapter.js');
const panelSource = fs.readFileSync(path.join(root, 'cloud/auth-panel.js'), 'utf8');
const integration = fs.readFileSync(path.join(root, 'cloud/cloud-auth-integration.js'), 'utf8');

(async () => {
  let calls = [];
  let activeSession = null;
  const fakeClient = {
    auth: {
      getSession: async () => ({ data: { session: activeSession }, error: null }),
      signUp: async (args) => { calls.push(['signUp', args]); return { data: { user: { id: 'u1' }, session: null }, error: null }; },
      signInWithPassword: async (args) => { calls.push(['signInWithPassword', args]); activeSession = { user: { id: 'u1', email_confirmed_at: '2026-12-04T00:00:00Z' } }; return { data: { session: activeSession }, error: null }; },
      resend: async (args) => { calls.push(['resend', args]); return { data: {}, error: null }; },
      resetPasswordForEmail: async (email, options) => { calls.push(['resetPasswordForEmail', email, options]); return { data: {}, error: null }; },
      updateUser: async (args) => { calls.push(['updateUser', args]); return { data: { user: { id: 'u1' } }, error: null }; },
      signOut: async () => ({ error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } })
    },
    from: () => ({}),
    rpc: async () => ({ data: null, error: null })
  };
  let signOutScope = null;
  fakeClient.auth.signOut = async (args) => { signOutScope = args && args.scope; activeSession = null; return { error: null }; };
  const cloud = adapter.create(fakeClient);
  await assert.rejects(() => cloud.signUp({ email: 'test@example.test', password: '1234567' }), e => e.code === 'INVALID_PASSWORD');
  await cloud.signUp({ email: 'test@example.test', password: 'abcdefgh', redirectTo: 'https://app.example.test/' });
  assert.equal(calls.find(x => x[0] === 'signUp')[1].password, 'abcdefgh', 'signup accepts an eight-character password without complexity requirements');
  await cloud.signIn({ email: 'test@example.test', password: 'abcdefgh' });
  await cloud.resendSignupConfirmation({ email: 'test@example.test', redirectTo: 'https://app.example.test/' });
  await cloud.requestPasswordReset({ email: '  test@example.test  ', redirectTo: 'https://app.example.test/' });
  await assert.rejects(
    () => cloud.requestPasswordReset({ email: '   ' }),
    error => error.code === 'MISSING_EMAIL'
  );
  assert.deepEqual(
    calls[3],
    ['resetPasswordForEmail', 'test@example.test', { redirectTo: 'https://app.example.test/' }],
    'password reset trims surrounding whitespace and forwards the configured redirect'
  );
  await cloud.updatePassword({ password: '12345678' });
  await cloud.updatePassword({ password: 'abcdefgh' });
  await cloud.signOut();
  assert.equal(signOutScope, 'local', 'sign-out should affect only this device session');
  assert.deepEqual(calls.map(x => x[0]), ['signUp','signInWithPassword','resend','resetPasswordForEmail','updateUser','updateUser']);
  assert.deepEqual(calls[2][1], { type: 'signup', email: 'test@example.test', options: { emailRedirectTo: 'https://app.example.test/' } });
  assert.deepEqual(calls[4][1], { password: '12345678' });
  assert.deepEqual(calls[5][1], { password: 'abcdefgh' });
  await assert.rejects(() => cloud.updatePassword({ password: '1234567' }), e => e.code === 'INVALID_PASSWORD');

  const rateLimitCause = { status: 429, code: 'over_email_send_rate_limit', message: '429: email rate limit exceeded' };
  const rateLimitedClient = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      resetPasswordForEmail: async () => ({ data: null, error: rateLimitCause })
    },
    from: () => ({}),
    rpc: async () => ({ data: null, error: null })
  };
  await assert.rejects(
    () => adapter.create(rateLimitedClient).requestPasswordReset({ email: 'test@example.test' }),
    error => error.code === 'PASSWORD_RESET_RATE_LIMIT' &&
      error.cause === rateLimitCause &&
      !error.message.includes('email rate limit exceeded')
  );

  const networkFailureClient = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      resetPasswordForEmail: async () => { throw new TypeError('Failed to fetch'); }
    },
    from: () => ({}),
    rpc: async () => ({ data: null, error: null })
  };
  await assert.rejects(
    () => adapter.create(networkFailureClient).requestPasswordReset({ email: 'test@example.test' }),
    error => error.code === 'PASSWORD_RESET_NETWORK_FAILED'
  );

  let reauthSession = { user: { id: 'owner-1', email: 'owner@example.test', email_confirmed_at: '2026-12-11T00:00:00Z' } };
  const reauthCalls = [];
  const reauthClient = {
    auth: {
      getSession: async () => ({ data: { session: reauthSession }, error: null }),
      signInWithPassword: async args => {
        reauthCalls.push(['reauth', args.email, args.password]);
        if (args.password !== 'current-pass') return { data: { session: null }, error: { code: 'invalid_credentials', message: 'Invalid login credentials' } };
        reauthSession = { user: { id: 'owner-1', email: args.email, email_confirmed_at: '2026-12-11T00:00:00Z' } };
        return { data: { user: reauthSession.user, session: reauthSession }, error: null };
      },
      updateUser: async args => { reauthCalls.push(['update', args.password]); return { data: { user: { id: 'owner-1' } }, error: null }; },
      signOut: async () => ({ error: null })
    },
    from: () => ({}),
    rpc: async () => ({ data: null, error: null })
  };
  const reauthAdapter = adapter.create(reauthClient);
  await assert.rejects(
    () => reauthAdapter.changePassword({ currentPassword: 'wrong-pass', newPassword: 'new-pass-123' }),
    error => error.code === 'CURRENT_PASSWORD_INVALID'
  );
  assert.equal(reauthCalls.some(call => call[0] === 'update'), false, 'wrong current password must stop before updateUser');
  const changedPassword = await reauthAdapter.changePassword({ currentPassword: 'current-pass', newPassword: 'new-pass-123' });
  assert.equal(changedPassword.verified, true);
  assert.equal(reauthCalls.filter(call => call[0] === 'reauth').length, 2);
  assert.equal(reauthCalls[1][1], 'owner@example.test', 'reauthentication uses the verified session email, not a profile email');
  assert.equal(reauthCalls[1][2], 'current-pass');
  assert.deepEqual(reauthCalls.find(call => call[0] === 'update'), ['update', 'new-pass-123']);
  assert.equal(changedPassword.user.id, 'owner-1', 'password update must remain bound to the original account');

  assert.match(panelSource, /Kata sandi minimal 8 karakter/);
  assert.match(panelSource, /PASSWORD_RESET_RATE_LIMIT/);
  assert.match(panelSource, /PASSWORD_RESET_NETWORK_FAILED/);
  assert.match(panelSource, /Pengiriman tautan reset dibatasi sementara/);
  assert.doesNotMatch(panelSource, /Minimal 12 karakter|secret.length < 12/);
  assert.match(panelSource, /change\.event === 'PASSWORD_RECOVERY'/);
  assert.match(panelSource, /mode = 'update-password'/);
  assert.match(panelSource, /cloud\.updatePassword\(\{ password: secret \}\)/);
  assert.match(panelSource, /secret !== String\(confirmPassword\.value \|\| ''\)/);
  assert.match(panelSource, /onSessionChange\(true, session \|\| null\)/);
  const cloudHydrationGate = panelSource.indexOf("options.replaceLocalDocument(remoteBaseline.document");
  const authenticatedAppRelease = panelSource.indexOf('options.onSessionChange(true, session || null)');
  assert.ok(cloudHydrationGate >= 0 && authenticatedAppRelease > cloudHydrationGate, 'authenticated app shell is released only after cloud-authoritative hydration completes');
  assert.match(panelSource, /Promise\.resolve\(\)\.then\(\(\) => refreshSession\(change \? change\.session : null, true\)\)/);
  assert.match(panelSource, /hasSessionOverride \? sessionOverride : await cloud\.currentSession\(\)/);
  assert.match(panelSource, /let refreshSessionQueue = Promise\.resolve\(\)/);
  assert.match(panelSource, /refreshSessionQueue\.then\(run, run\)/);
  assert.match(panelSource, /refreshSessionInternal\(sessionOverride, hasSessionOverride\)/);
  assert.match(panelSource, /const result = await cloud\.signIn\(\{ email: address, password: secret \}\)/);
  assert.match(panelSource, /identities && identities\.length === 0/);
  assert.match(panelSource, /Email ini sudah terdaftar\. Tidak perlu membuat akun atau verifikasi ulang/);
  assert.match(panelSource, /EMAIL_NOT_CONFIRMED/);
  assert.match(panelSource, /resendSignupConfirmation/);
  assert.match(panelSource, /Verifikasi email hanya diperlukan satu kali saat membuat akun baru/);
  assert.match(panelSource, /Membuka ruang keuangan/);
  assert.doesNotMatch(panelSource, /refreshSession\(\);\s*return Object\.freeze/);
  assert.match(panelSource, /mode === 'update-password' \? null : input\('Email'/);
  assert.ok(panelSource.includes("const defaultAuthRedirect = /^https?:\\/\\//i.test(pageOrigin) ? pageOrigin : undefined;"));
  assert.match(integration, /persistSession:true, autoRefreshToken:true, detectSessionInUrl:true/);
  assert.match(panelSource, /async syncNow\(\)/);
  assert.match(integration, /function syncNow\(\)/);
  assert.match(panelSource, /signInWithGoogle/);
  assert.ok(panelSource.includes('Verifikasi email hanya diperlukan satu kali saat membuat akun baru'));
  assert.equal(typeof cloud.signInWithGoogle, 'function');

  // Verified signup must not depend on ephemeral browser state surviving an email-confirmation round trip.
  assert.doesNotMatch(panelSource, /allowEmptyCloudBootstrap/);
  assert.match(panelSource, /if \(!isPristineLocalDocument\(localBaseline\)\)/);
  assert.match(panelSource, /cloud\.fetchMyData\(session\)/);
  assert.match(panelSource, /await enableAutoSync\(session\)/);
  const baselineMigration = fs.readFileSync(path.join(root, 'supabase/migrations/20261208010000_yufa_verified_signup_baseline_bootstrap.sql'), 'utf8');
  assert.match(baselineMigration, /after insert on auth\.users/i);
  assert.match(baselineMigration, /on conflict \(user_id\) do nothing/i);
  assert.match(baselineMigration, /email_confirmed_at is not null/i);
  assert.match(baselineMigration, /private\.yufa_initial_baseline_authorized\(\)/i);
  assert.match(baselineMigration, /private\.yufa_consume_initial_baseline_authorization\(\)/i);
  assert.match(baselineMigration, /'INITIAL_BASELINE_NOT_AUTHORIZED'/);
  assert.match(baselineMigration, /'INITIAL_BASELINE_MUST_BE_EMPTY'/);
  assert.match(baselineMigration, /p_reports is distinct from '\[\]'::jsonb/i);
  for (const collection of ['wallets','transactions','budgets','bills','debts','dreams','customCategories']) {
    assert.match(baselineMigration, new RegExp("p_state -> '" + collection + "' is distinct from '\\[\\]'::jsonb", 'i'));
  }
  assert.match(baselineMigration, /p_expected_revision = 0/i);
  assert.match(baselineMigration, /revision = d\.revision \+ 1/i);

  let readAttempts = 0;
  let refreshAttempts = 0;
  const refreshClient = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }),
      refreshSession: async () => { refreshAttempts += 1; return { data: { session: { user: { id: 'u1' } } }, error: null }; }
    },
    from: () => ({ select: () => ({ maybeSingle: async () => {
      readAttempts += 1;
      return readAttempts === 1
        ? { data: null, error: { status: 401, code: 'PGRST301', message: 'JWT expired' } }
        : { data: null, error: null };
    } }) }),
    rpc: async () => ({ data: null, error: null })
  };
  const refreshedRead = await adapter.create(refreshClient).fetchMyData();
  assert.equal(refreshedRead.exists, false, 'cloud read should retry after refreshing an expired access token');
  assert.equal(refreshAttempts, 1, 'expired session refresh should run exactly once');

  assert.equal(readAttempts, 2, 'cloud read should retry exactly once after refresh');

  let transientReadAttempts = 0;
  const transientNetworkClient = {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }) },
    from: () => ({ select: () => ({ maybeSingle: async () => {
      transientReadAttempts += 1;
      if (transientReadAttempts === 1) throw new TypeError('Failed to fetch');
      return { data: null, error: null };
    } }) }),
    rpc: async () => ({ data: null, error: null })
  };
  const retriedNetworkRead = await adapter.create(transientNetworkClient).fetchMyData();
  assert.equal(retriedNetworkRead.exists, false, 'transient network read should recover');
  assert.equal(transientReadAttempts, 2, 'transient Failed to fetch should retry once before succeeding');

  let staleSessionClearedWith = null;
  const staleRefreshClient = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u1' } } }, error: null }),
      refreshSession: async () => ({ data: { session: null }, error: { code: 'refresh_token_not_found', message: 'Invalid Refresh Token: Refresh Token Not Found' } }),
      signOut: async (args) => { staleSessionClearedWith = args && args.scope; return { error: null }; }
    },
    from: () => ({ select: () => ({ maybeSingle: async () => ({ data: null, error: { status: 401, code: 'PGRST301', message: 'JWT expired' } }) }) }),
    rpc: async () => ({ data: null, error: null })
  };
  await assert.rejects(() => adapter.create(staleRefreshClient).fetchMyData(), e => e.code === 'AUTH_SESSION_REFRESH_FAILED');
  assert.equal(staleSessionClearedWith, 'local', 'an invalid refresh token should clear only this device session');


  assert.match(panelSource, /AUTH_SESSION_REFRESH_FAILED/);
  assert.match(panelSource, /CLOUD_READ_FAILED/);
  assert.match(panelSource, /CLOUD_READ_NETWORK_FAILED/);
  assert.match(panelSource, /CLOUD_HYDRATION_APPLY_FAILED/);
  assert.match(panelSource, /CLOUD_HYDRATION_VERIFY_FAILED/);
  assert.match(panelSource, /Pemulihan cloud gagal pada tahap/);
  assert.match(panelSource, /Aplikasi tetap terkunci/);
  assert.match(panelSource, /Pemulihan cloud gagal pada tahap/);
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /function handleYufaAuthSessionChange\(signedIn, session\)/);
  assert.match(html, /window\.YUFA_CLOUD_SYNC_OPTIONS = createYufaCloudSyncOptions\(\);\s*window\.YUFA_AUTH_SIGNED_IN = false;\s*window\.YUFA_CLOUD_CONNECTED = false;\s*window\.YUFA_CLOUD_SYNC_OPTIONS\.onSessionChange/);
  assert.match(html, /if \(!_yufaCoreInitialized\) \{ _yufaPendingSignedIn = true; return false; \}/);
  assert.match(html, /_yufaCloudSnapshotReady !== true/);
  assert.match(html, /_yufaCloudSnapshotReady = !!signedIn/);
  assert.match(html, /Only after all cloud\/session gates pass may the financial shell be shown/);
  assert.match(html, /gate\.style\.display = 'none'/);
  assert.match(html, /shell\.style\.display = 'flex'/);
  assert.match(html, /shell\.style\.display = 'none'/);
  assert.match(html, /yufa:supabase-sdk-ready/);
  assert.doesNotMatch(html, /onload="window\.YufaCloudAccount\?\.mount/);
  assert.ok(html.includes('function initializeYufaCoreSafely()'));
  assert.ok(html.includes("try { setupEventListeners(); }"));
  assert.ok(html.includes("failures.push('event-listeners')"));
  assert.match(html, /appState = createDefaultState\(\);[\s\S]*?applyTheme\(appState\.ui/);
  assert.doesNotMatch(html.slice(html.indexOf('function initializeYufaCoreSafely()'), html.indexOf('let _yufaCloudOnlyNetworkGuardStarted')), /loadState\s*\(/);
  assert.ok(html.includes("_yufaCoreInitialized = true;"));
  assert.ok(html.includes("window.YUFA_CORE_BOOT_WARNINGS = failures.slice()"));
  assert.ok(html.includes("if (!_yufaCoreInitialized) initializeYufaCoreSafely()"));
  assert.ok(html.includes("initializeYufaCoreSafely();"));
  console.log('stage3-auth-recovery: 33 assertions passed');
})().catch(error => { console.error(error); process.exitCode = 1; });

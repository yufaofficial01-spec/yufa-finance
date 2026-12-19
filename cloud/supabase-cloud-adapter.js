/* YUFA Finance Supabase cloud adapter — bounded safe retry for cloud writes.
 * Writes reuse the same expected revision and reconcile ambiguous outcomes.
 * Requires an initialized supabase-js v2 client supplied by the host app.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.YufaSupabaseCloudAdapter = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TABLE = 'yufa_user_data';
  const RPC = 'yufa_save_my_data';
  const SELECT_COLUMNS = 'user_id,state,reports,onboarding_complete,revision,created_at,updated_at';

  function cloudError(code, message, cause) {
    const error = new Error(message || code);
    error.name = 'YufaCloudError';
    error.code = code;
    if (cause) error.cause = cause;
    return error;
  }

  function requireClient(client) {
    if (!client || !client.auth || typeof client.auth.getSession !== 'function' ||
        typeof client.from !== 'function' || typeof client.rpc !== 'function') {
      throw new TypeError('An initialized Supabase JS v2 client is required.');
    }
  }

  // Bounded retry for transient cloud/network failures. Writes are retried with
  // the SAME expected revision, so the database RPC's optimistic lock prevents
  // duplicate commits. A lost response is reconciled by reading the remote row.
  const RETRY_DELAYS_MS = [500, 1000];
  const ONLINE_WAIT_LIMIT_MS = 20000;

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function isRetryable(error) {
    if (!error) return true;
    const status = Number(error.status || error.statusCode || 0);
    if (status === 408 || status === 425 || status === 429 || status >= 500) return true;
    const code = String(error.code || '').toLowerCase();
    if (['fetch_error', 'network_error', 'econnreset', 'etimedout', 'enotfound'].includes(code)) return true;
    const message = String(error.message || '').toLowerCase();
    return /network|fetch failed|failed to fetch|timeout|timed out|connection|temporarily unavailable|load failed/.test(message);
  }

  function isNetworkFailure(error) {
    if (!error) return false;
    const status = Number(error.status || error.statusCode || 0);
    if (error instanceof TypeError || status === 408 || status === 425 || status >= 500) return true;
    const message = String(error.message || '').toLowerCase();
    return /network|fetch failed|failed to fetch|timeout|timed out|connection|temporarily unavailable|load failed/.test(message);
  }

  async function waitForOnline(maxWaitMs) {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    if (!nav || nav.onLine !== false) return true;
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return false;
    return new Promise((resolve) => {
      let finished = false;
      const finish = (value) => {
        if (finished) return;
        finished = true;
        window.removeEventListener('online', onOnline);
        clearTimeout(timer);
        resolve(value);
      };
      const onOnline = () => finish(true);
      const timer = setTimeout(() => finish(false), maxWaitMs);
      window.addEventListener('online', onOnline, { once: true });
    });
  }

  function stableJson(value) {
    if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
    if (value && typeof value === 'object') {
      return '{' + Object.keys(value).sort().map((key) => JSON.stringify(key) + ':' + stableJson(value[key])).join(',') + '}';
    }
    return JSON.stringify(value);
  }

  function cloneJson(value) {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  }

  function sameJson(a, b) {
    return stableJson(a) === stableJson(b);
  }

  // Three-way merge for whole-account snapshots. Device-local financial data
  // is authoritative: when both sides changed the same field, the device wins
  // regardless of timestamps. Independent cloud-only changes still merge.
  // This preserves the device-as-source-of-truth policy across clock skew,
  // upload timestamps and concurrent offline edits.
  function mergeDocuments(baseDocument, localDocument, remoteDocument) {
    if (!baseDocument || !localDocument || !remoteDocument) {
      throw cloudError('MERGE_BASE_REQUIRED', 'A verified common baseline is required for automatic offline merge.');
    }
    const conflicts = [];
    const localWins = true;

    function mergeValue(base, local, remote, path) {
      if (sameJson(local, base)) return cloneJson(remote);
      if (sameJson(remote, base)) return cloneJson(local);
      if (sameJson(local, remote)) return cloneJson(local);

      if (local === undefined || remote === undefined) {
        if (base === undefined) return cloneJson(local === undefined ? remote : local);
        // A local deletion is an intentional device-side change. Likewise,
        // preserve a local update when the cloud deleted the same entity.
        // Returning undefined preserves the local deletion in the parent array.
        conflicts.push({ path, kind: 'delete-vs-update', winner: 'offline' });
        return cloneJson(local);
      }

      if (Array.isArray(base) && Array.isArray(local) && Array.isArray(remote)) {
        const isEntityArray = [base, local, remote].every((list) =>
          list.every((item) => item && typeof item === 'object' && !Array.isArray(item) && item.id !== undefined && item.id !== null && String(item.id) !== '')
        );
        if (isEntityArray) {
          const maps = [base, local, remote].map((list) => new Map(list.map((item) => [String(item.id), item])));
          const keys = [];
          [maps[2], maps[1], maps[0]].forEach((map) => map.forEach((_, key) => { if (!keys.includes(key)) keys.push(key); }));
          const merged = [];
          for (const id of keys) {
            const item = mergeValue(maps[0].get(id), maps[1].get(id), maps[2].get(id), path + '[' + id + ']');
            if (item !== undefined) merged.push(item);
          }
          return merged;
        }

        const primitiveOnly = [base, local, remote].every((list) =>
          list.every((item) => item === null || ['string', 'number', 'boolean'].includes(typeof item))
        );
        if (primitiveOnly) {
          const values = [];
          [base, local, remote].forEach((list) => list.forEach((item) => { if (!values.some((v) => sameJson(v, item))) values.push(item); }));
          return values.filter((item) => {
            const b = base.some((v) => sameJson(v, item));
            const l = local.some((v) => sameJson(v, item));
            const r = remote.some((v) => sameJson(v, item));
            if (l === b) return r;
            if (r === b) return l;
            return l || r;
          });
        }
      }

      if (local && remote &&
          typeof local === 'object' && typeof remote === 'object' &&
          !Array.isArray(local) && !Array.isArray(remote) &&
          (base === undefined || base === null || (typeof base === 'object' && !Array.isArray(base)))) {
        base = base && typeof base === 'object' ? base : {};
        const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]);
        const result = {};
        for (const key of keys) {
          const value = mergeValue(base[key], local[key], remote[key], path ? path + '.' + key : key);
          if (value !== undefined) result[key] = value;
        }
        return result;
      }

      const winner = localWins ? 'offline' : 'cloud';
      conflicts.push({ path, kind: 'same-field', winner });
      return cloneJson(localWins ? local : remote);
    }

    const base = { state: baseDocument.state, reports: baseDocument.reports, onboardingComplete: baseDocument.onboardingComplete };
    const local = { state: localDocument.state, reports: localDocument.reports, onboardingComplete: localDocument.onboardingComplete };
    const remote = { state: remoteDocument.state, reports: remoteDocument.reports, onboardingComplete: remoteDocument.onboardingComplete };
    const merged = mergeValue(base, local, remote, '');
    return {
      document: {
        state: merged.state,
        reports: merged.reports,
        onboardingComplete: merged.onboardingComplete,
        revision: Number(remoteDocument.revision) || 0,
        updatedAt: remoteDocument.updatedAt || null
      },
      conflicts,
      winner: localWins ? 'offline' : 'cloud'
    };
  }

  function validateDocument(document) {
    if (!document || typeof document !== 'object' || Array.isArray(document)) {
      throw cloudError('INVALID_STATE', 'State must be a JSON object.');
    }
    if (!Array.isArray(document.reports)) {
      throw cloudError('INVALID_REPORTS', 'Reports must be an array.');
    }
    if (typeof document.onboardingComplete !== 'boolean') {
      throw cloudError('INVALID_ONBOARDING', 'onboardingComplete must be a boolean.');
    }
    if (!Number.isInteger(document.expectedRevision) || document.expectedRevision < 0) {
      throw cloudError('INVALID_REVISION', 'expectedRevision must be a non-negative integer.');
    }
  }

  function create(client) {
    requireClient(client);

    async function currentSession() {
      const result = await client.auth.getSession();
      if (result.error) throw cloudError('AUTH_SESSION_FAILED', 'Unable to read the current session.', result.error);
      return result.data && result.data.session ? result.data.session : null;
    }

    // Explicit refresh for the locked-screen recovery action. Supabase persists
    // the rotated token pair before this resolves; the caller then repeats device
    // registration and cloud hydration with this fresh session.
    async function refreshCurrentSession(expectedUserId) {
      if (!client.auth || typeof client.auth.refreshSession !== 'function') {
        throw cloudError('AUTH_SESSION_REFRESH_UNAVAILABLE', 'Auth provider does not support token refresh.');
      }
      let refreshed;
      try {
        refreshed = await client.auth.refreshSession();
      } catch (error) {
        throw cloudError('AUTH_SESSION_REFRESH_FAILED', 'Sesi akun tidak dapat diperbarui. Silakan masuk kembali.', error);
      }
      const session = refreshed && refreshed.data && refreshed.data.session;
      if (refreshed && refreshed.error || !session || !session.user || !session.user.id) {
        throw cloudError('AUTH_SESSION_REFRESH_FAILED', 'Sesi akun tidak dapat diperbarui. Silakan masuk kembali.',
          refreshed && refreshed.error || null);
      }
      if (expectedUserId && session.user.id !== expectedUserId) {
        throw cloudError('AUTH_SESSION_USER_MISMATCH', 'Sesi yang diperbarui tidak cocok dengan akun aktif.');
      }
      // Confirm that the refreshed session is present in the SDK's persisted
      // session store before the next PostgREST/RPC request is issued.
      const persisted = await currentSession();
      if (!persisted || !persisted.user || persisted.user.id !== session.user.id) {
        throw cloudError('AUTH_SESSION_PERSISTENCE_FAILED', 'Token baru belum tersedia pada penyimpanan sesi perangkat.');
      }
      return session;
    }

    async function signUp(input) {
      input = input || {};
      if (!input.email || !input.password) throw cloudError('MISSING_CREDENTIALS', 'Email and password are required.');
      if (typeof input.password !== 'string' || input.password.length < 8) {
        throw cloudError('INVALID_PASSWORD', 'A new password must contain at least 8 characters.');
      }
      const options = {};
      if (input.redirectTo) options.emailRedirectTo = input.redirectTo;
      const displayName = String(input.displayName || '').trim();
      if (displayName) options.data = { full_name: displayName };
      const result = await client.auth.signUp({
        email: input.email,
        password: input.password,
        options: Object.keys(options).length ? options : undefined
      });
      if (result.error) throw cloudError('SIGN_UP_FAILED', 'Account registration failed.', result.error);
      if (result.data && result.data.session) await registerSessionOrFailClosed();
      return result.data;
    }


    const DEVICE_TABLE = 'yufa_account_devices';
    const DEVICE_COLUMNS = 'device_id,device_name,device_type,browser,operating_system,first_seen_at,last_seen_at,status,revoked_at,removed_from_list_at';

    function getDeviceIdentity() {
      const nav = typeof navigator !== 'undefined' ? navigator : {};
      const win = typeof window !== 'undefined' ? window : null;
      let deviceId = '';
      try { deviceId = win && win.localStorage ? String(win.localStorage.getItem('yufa-device-id-v1') || '') : ''; } catch (_) {}
      if (!/^[a-f0-9-]{32,36}$/i.test(deviceId)) {
        const cryptoApi = (win && win.crypto) || (typeof crypto !== 'undefined' ? crypto : null);
        if (cryptoApi && typeof cryptoApi.randomUUID === 'function') deviceId = cryptoApi.randomUUID();
        else {
          const bytes = new Uint8Array(16);
          if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') cryptoApi.getRandomValues(bytes);
          else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
          deviceId = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
        }
        try { if (win && win.localStorage) win.localStorage.setItem('yufa-device-id-v1', deviceId); } catch (_) {}
      }
      const ua = String(nav.userAgent || '');
      const platform = String((nav.userAgentData && nav.userAgentData.platform) || nav.platform || '');
      const source = (ua + ' ' + platform).toLowerCase();
      const operatingSystem = /android/.test(source) ? 'Android'
        : /cros|chrome os/.test(source) ? 'ChromeOS'
        : /iphone|ipad|ipod|ios/.test(source) ? 'iOS'
        : /windows/.test(source) ? 'Windows'
        : /macintosh|mac os/.test(source) ? 'macOS'
        : /linux/.test(source) ? 'Linux' : 'Tidak diketahui';
      const deviceType = /ipad|tablet/.test(source) ? 'Tablet'
        : /mobile|iphone|ipod|android/.test(source) ? 'Ponsel' : 'Desktop';
      const browser = /edg\//.test(source) ? 'Microsoft Edge'
        : /opr\//.test(source) ? 'Opera'
        : /firefox\//.test(source) ? 'Firefox'
        : /crios\//.test(source) ? 'Chrome (iOS)'
        : /chrome\//.test(source) ? 'Chrome'
        : /safari\//.test(source) ? 'Safari' : 'Browser tidak diketahui';
      return { device_id: deviceId, device_name: operatingSystem + ' · ' + browser, device_type: deviceType, browser, operating_system: operatingSystem };
    }

    function isVerifiedUser(user) {
      return !!(user && (user.email_confirmed_at || user.confirmed_at));
    }

    // Device registration is called by both the 30-second session heartbeat
    // and the Push activation button. Share one in-flight request per account so
    // simultaneous callers cannot race the same Auth/device upserts.
    let deviceRegistrationInFlight = null;
    let deviceRegistrationUserId = null;

    async function registerCurrentDevice(sessionOverride) {
      const session = sessionOverride || await currentSession();
      if (!session || !session.user || !session.user.id) throw cloudError('AUTH_REQUIRED', 'Sign in before registering a device.');
      if (!isVerifiedUser(session.user)) return { ok: false, skipped: true, reason: 'EMAIL_NOT_VERIFIED' };
      if (deviceRegistrationInFlight) {
        if (deviceRegistrationUserId === session.user.id) return deviceRegistrationInFlight;
        await deviceRegistrationInFlight.catch(() => {});
      }

      const operation = (async () => {
        const device = getDeviceIdentity();
        const register = () => client.rpc('yufa_register_device_session', {
          p_device_id: device.device_id,
          p_device_name: device.device_name,
          p_device_type: device.device_type,
          p_browser: device.browser,
          p_operating_system: device.operating_system
        });

        let response = await register();
        if (response.error) {
          const firstError = response.error;
          const firstMessage = [
            firstError.message || '',
            firstError.details || '',
            firstError.hint || ''
          ].join(' ');
          const sessionClaimMissing = /AUTH_SESSION_REQUIRED/i.test(firstMessage);
          const sessionWasRevoked = /DEVICE_SESSION_REVOKED|AUTH_SESSION_REVOKED/i.test(firstMessage);

          // A stale access token can lack a usable session_id even while the
          // refresh token still represents the same signed-in user. Refresh
          // once and retry with the SDK's newly stored Auth token; never use a
          // service-role shortcut or bypass the database session checks.
          if (sessionClaimMissing && !sessionWasRevoked &&
              client.auth && typeof client.auth.refreshSession === 'function') {
            let refreshed;
            try {
              refreshed = await client.auth.refreshSession();
            } catch (error) {
              throw cloudError('AUTH_SESSION_REFRESH_FAILED',
                'Sesi akun belum dapat diperbarui. Muat ulang aplikasi, lalu masuk kembali.',
                error);
            }
            const refreshedSession = refreshed && refreshed.data && refreshed.data.session;
            if (refreshed.error || !refreshedSession ||
                !refreshedSession.user || refreshedSession.user.id !== session.user.id) {
              throw cloudError('AUTH_SESSION_REFRESH_FAILED',
                'Sesi akun belum dapat diperbarui. Muat ulang aplikasi, lalu masuk kembali.',
                refreshed.error || firstError);
            }
            response = await register();
          }
        }

        if (response.error) {
          const cause = response.error;
          const diagnostic = [
            cause.message || '',
            cause.details || '',
            cause.hint || ''
          ].join(' ');
          const revoked = /DEVICE_SESSION_REVOKED|AUTH_SESSION_REVOKED/i.test(diagnostic);
          if (revoked) {
            throw cloudError('DEVICE_SESSION_REVOKED',
              'Sesi perangkat ini telah dicabut. Masuk kembali menggunakan email dan kata sandi.',
              cause);
          }
          if (/AUTH_SESSION_REQUIRED/i.test(diagnostic)) {
            throw cloudError('AUTH_SESSION_REQUIRED',
              'Token akun belum memuat identitas sesi yang valid. Muat ulang aplikasi; bila tetap gagal, keluar lalu masuk kembali.',
              cause);
          }
          if (/INVALID_DEVICE_METADATA/i.test(diagnostic)) {
            throw cloudError('DEVICE_METADATA_INVALID',
              'Informasi browser atau perangkat belum valid. Perbarui halaman YUFA Finance, lalu coba lagi.',
              cause);
          }
          const serverCode = /^[A-Z0-9_]+$/i.test(String(cause.code || ''))
            ? String(cause.code).toUpperCase()
            : 'UNKNOWN';
          throw cloudError('DEVICE_REGISTER_FAILED',
            'Server menolak pendaftaran sesi perangkat (kode ' + serverCode + '). Muat ulang aplikasi, lalu coba lagi.',
            cause);
        }
        return { ok: true, device: response.data };
      })();

      deviceRegistrationInFlight = operation;
      deviceRegistrationUserId = session.user.id;
      try {
        return await operation;
      } finally {
        if (deviceRegistrationInFlight === operation) {
          deviceRegistrationInFlight = null;
          deviceRegistrationUserId = null;
        }
      }
    }

    // A newly authenticated session must be bound to a device before the app
    // can use cloud data. Never report login/signup as successful when that
    // authorization prerequisite could not be established.
    async function registerSessionOrFailClosed() {
      try {
        const registration = await registerCurrentDevice();
        if (!registration || registration.ok !== true) {
          throw cloudError('DEVICE_REGISTRATION_REQUIRED', 'Email harus terverifikasi dan sesi perangkat harus terdaftar sebelum sinkronisasi cloud dapat digunakan.');
        }
        return registration;
      } catch (error) {
        // If the registration response was lost after the database committed,
        // revoke that session server-side where possible, then clear local auth.
        try { await client.rpc('yufa_unregister_current_device_session'); } catch (_) {}
        try { await client.auth.signOut({ scope: 'local' }); } catch (_) {}
        throw cloudError('DEVICE_REGISTER_FAILED', 'Login dihentikan karena keamanan sesi perangkat belum dapat diverifikasi. Periksa koneksi lalu masuk kembali.', error);
      }
    }

    async function listMyDevices() {
      const session = await currentSession();
      if (!session || !session.user || !session.user.id) throw cloudError('AUTH_REQUIRED', 'Sign in before listing account devices.');
      if (!isVerifiedUser(session.user)) return [];
      const response = await client.from(DEVICE_TABLE)
        .select(DEVICE_COLUMNS)
        .eq('user_id', session.user.id)
        .is('removed_from_list_at', null)
        .order('last_seen_at', { ascending: false })
        .limit(50);
      if (response.error) throw cloudError('DEVICE_LIST_FAILED', 'Tidak dapat memuat daftar perangkat akun.', response.error);
      const currentId = getDeviceIdentity().device_id;
      return (response.data || []).map((device) => ({ ...device, is_current: device.device_id === currentId }));
    }

    async function revokeDevice(deviceId) {
      const session = await currentSession();
      if (!session || !session.user || !session.user.id) throw cloudError('AUTH_REQUIRED', 'Sign in before revoking a device.');
      if (!/^[a-f0-9-]{32,36}$/i.test(String(deviceId || ''))) throw cloudError('INVALID_DEVICE_ID', 'Identitas perangkat tidak valid.');
      const response = await client.rpc('yufa_revoke_device', { p_device_id: String(deviceId) });
      if (response.error) throw cloudError('DEVICE_REVOKE_FAILED', 'Tidak dapat mencabut sesi perangkat.', response.error);
      const currentId = getDeviceIdentity().device_id;
      if (currentId === String(deviceId)) {
        const signedOut = await client.auth.signOut({ scope: 'local' });
        if (signedOut.error) throw cloudError('DEVICE_REVOKED_SIGNOUT_FAILED', 'Perangkat telah dicabut, tetapi sesi lokal belum dapat ditutup.', signedOut.error);
      }
      return { ok: true, current_device: currentId === String(deviceId) };
    }

    async function removeDeviceFromList(deviceId) {
      const session = await currentSession();
      if (!session || !session.user || !session.user.id) throw cloudError('AUTH_REQUIRED', 'Sign in before removing a device from the list.');
      if (!/^[a-f0-9-]{32,36}$/i.test(String(deviceId || ''))) throw cloudError('INVALID_DEVICE_ID', 'Identitas perangkat tidak valid.');
      const response = await client.rpc('yufa_remove_revoked_device_from_list', { p_device_id: String(deviceId) });
      if (response.error) throw cloudError('DEVICE_REMOVE_FAILED', 'Perangkat hanya dapat dihapus dari daftar setelah aksesnya dicabut.', response.error);
      return { ok: true, device_id: String(deviceId) };
    }

    async function hashPushEndpoint(endpoint) {
      const cryptoApi = typeof crypto !== 'undefined' ? crypto : null;
      if (!cryptoApi || !cryptoApi.subtle || typeof TextEncoder === 'undefined') {
        throw cloudError('CRYPTO_UNAVAILABLE', 'Perangkat tidak menyediakan Web Crypto untuk mengamankan langganan notifikasi.');
      }
      const digest = await cryptoApi.subtle.digest('SHA-256', new TextEncoder().encode(String(endpoint)));
      return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    }

    async function getPushSubscriptionStatus(endpoint) {
      const session = await currentSession();
      if (!session || !session.user || !session.user.id) throw cloudError('AUTH_REQUIRED', 'Sign in before checking push notifications.');
      if (!endpoint || typeof endpoint !== 'string') throw cloudError('INVALID_PUSH_SUBSCRIPTION', 'Browser push endpoint is invalid.');
      const device = getDeviceIdentity();
      const endpointHash = await hashPushEndpoint(endpoint);
      const response = await client.from('yufa_push_subscriptions')
        .select('is_active')
        .eq('user_id', session.user.id)
        .eq('device_id', device.device_id)
        .eq('endpoint_hash', endpointHash)
        .maybeSingle();
      if (response.error) throw cloudError('PUSH_SUBSCRIPTION_STATUS_FAILED', 'Tidak dapat memeriksa status langganan Push perangkat.', response.error);
      return {
        exists: !!response.data,
        active: !!(response.data && response.data.is_active === true)
      };
    }

    async function savePushSubscription(subscription) {
      const session = await currentSession();
      if (!session || !session.user || !session.user.id) throw cloudError('AUTH_REQUIRED', 'Sign in before enabling push notifications.');
      if (!subscription || !subscription.endpoint || !subscription.keys || !subscription.keys.p256dh || !subscription.keys.auth) throw cloudError('INVALID_PUSH_SUBSCRIPTION', 'Browser push subscription is invalid.');
      const device = getDeviceIdentity();
      const endpoint = String(subscription.endpoint);
      const now = new Date().toISOString();
      const expiration = subscription.expirationTime == null ? null : Number(subscription.expirationTime);
      const response = await client.from('yufa_push_subscriptions').upsert({
        user_id: session.user.id,
        device_id: device.device_id,
        endpoint,
        endpoint_hash: await hashPushEndpoint(endpoint),
        p256dh: String(subscription.keys.p256dh),
        auth_secret: String(subscription.keys.auth),
        expiration_time: Number.isFinite(expiration) && expiration > 0 ? new Date(expiration).toISOString() : null,
        device_label: device.device_name,
        is_active: true,
        revoked_at: null,
        updated_at: now,
        last_seen_at: now
      }, { onConflict: 'endpoint_hash' });
      if (response.error) throw cloudError('PUSH_SUBSCRIPTION_SAVE_FAILED', 'Tidak dapat menyimpan langganan notifikasi perangkat.', response.error);
      return { ok: true };
    }

    async function removePushSubscription(endpoint) {
      const session = await currentSession();
      if (!session || !session.user || !session.user.id) throw cloudError('AUTH_REQUIRED', 'Sign in before disabling push notifications.');
      const response = await client.from('yufa_push_subscriptions').delete()
        .eq('user_id', session.user.id).eq('endpoint', String(endpoint || ''));
      if (response.error) throw cloudError('PUSH_SUBSCRIPTION_REMOVE_FAILED', 'Tidak dapat menghapus langganan notifikasi perangkat.', response.error);
      return { ok: true };
    }

    async function signIn(input) {
      input = input || {};
      if (!input.email || !input.password) throw cloudError('MISSING_CREDENTIALS', 'Email and password are required.');
      let result = null;
      let lastError = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          result = await client.auth.signInWithPassword({ email: input.email, password: input.password });
          lastError = result && result.error ? result.error : null;
        } catch (error) { lastError = error; }
        if (!lastError) break;
        const message = String(lastError.message || '').toLowerCase();
        const retryable = isRetryable(lastError);
        if (!retryable || attempt === 2) break;
        await sleep([600, 1400][attempt]);
      }
      if (lastError) {
        const code = lastError.code || lastError.error_code || '';
        if (code === 'email_not_confirmed') throw cloudError('EMAIL_NOT_CONFIRMED', 'Email verification is required only for the initial account registration.', lastError);
        if (code === 'invalid_credentials') throw cloudError('INVALID_CREDENTIALS', 'Email or password is incorrect.', lastError);
        const message = String(lastError.message || '').toLowerCase();
        if (isNetworkFailure(lastError)) {
          throw cloudError('SIGN_IN_NETWORK_FAILED', 'Perangkat belum berhasil menjangkau layanan autentikasi melalui server YUFA Finance setelah tiga percobaan.', lastError);
        }
        throw cloudError('SIGN_IN_FAILED', lastError.message || 'Login failed.', lastError);
      }
      if (result && result.data && result.data.session) await registerSessionOrFailClosed();
      return result.data;
    }

    async function signInWithGoogle(input) {
      input = input || {};
      if (!client.auth || typeof client.auth.signInWithOAuth !== 'function') {
        throw cloudError('GOOGLE_SIGN_IN_UNAVAILABLE', 'Login Google belum tersedia di perangkat ini. Silakan masuk dengan email dan kata sandi.');
      }
      let result;
      try {
        result = await client.auth.signInWithOAuth({
          provider: 'google',
          options: input.redirectTo ? { redirectTo: input.redirectTo } : undefined
        });
      } catch (cause) {
        throw cloudError('GOOGLE_SIGN_IN_FAILED', 'Login Google belum berhasil dimulai. Periksa koneksi internet lalu coba lagi, atau masuk dengan email dan kata sandi.', cause);
      }
      if (result && result.error) {
        const message = String(result.error.message || '').toLowerCase();
        if (/provider.*(not enabled|disabled)|unsupported provider|validation_failed/.test(message)) {
          throw cloudError('GOOGLE_PROVIDER_NOT_ENABLED', 'Login Google belum diaktifkan oleh pengelola YUFA Finance. Silakan masuk dengan email dan kata sandi.', result.error);
        }
        throw cloudError('GOOGLE_SIGN_IN_FAILED', 'Login Google belum berhasil dimulai. Silakan coba lagi, atau masuk dengan email dan kata sandi.', result.error);
      }
      return (result && result.data) || { ok: true };
    }

    async function resendSignupConfirmation(input) {
      input = input || {};
      if (!input.email) throw cloudError('MISSING_EMAIL', 'Email is required.');
      if (!client.auth || typeof client.auth.resend !== 'function') throw cloudError('AUTH_RESEND_UNAVAILABLE', 'Signup confirmation resend is unavailable.');
      const options = input.redirectTo ? { emailRedirectTo: input.redirectTo } : undefined;
      const result = await client.auth.resend({ type: 'signup', email: input.email, options });
      if (result.error) throw cloudError('SIGNUP_RESEND_FAILED', result.error.message || 'Unable to resend signup confirmation.', result.error);
      return result.data || { ok: true };
    }

    function passwordResetRequestError(cause) {
      const status = Number(cause && (cause.status || cause.statusCode) || 0);
      const providerCode = String(cause && (cause.code || cause.error_code) || '').toLowerCase();
      if (status === 429 || providerCode === 'over_email_send_rate_limit' || providerCode === 'email_rate_limit_exceeded') {
        return cloudError(
          'PASSWORD_RESET_RATE_LIMIT',
          'Permintaan reset password terlalu sering. Layanan email membatasi pengiriman sementara; tunggu beberapa menit sebelum mencoba lagi.',
          cause
        );
      }
      if (isNetworkFailure(cause)) {
        return cloudError(
          'PASSWORD_RESET_NETWORK_FAILED',
          'Layanan autentikasi belum dapat dijangkau. Periksa koneksi internet dan coba lagi.',
          cause
        );
      }
      return cloudError(
        'PASSWORD_RESET_FAILED',
        'Permintaan reset password belum dapat diproses. Silakan coba lagi nanti.',
        cause
      );
    }

    async function requestPasswordReset(input) {
      input = input || {};
      const email = typeof input.email === 'string' ? input.email.trim() : '';
      if (!email) throw cloudError('MISSING_EMAIL', 'Masukkan alamat email terlebih dahulu.');
      const options = input.redirectTo ? { redirectTo: input.redirectTo } : undefined;
      let result;
      try {
        result = await client.auth.resetPasswordForEmail(email, options);
      } catch (cause) {
        throw passwordResetRequestError(cause);
      }
      if (!result) {
        throw cloudError('PASSWORD_RESET_FAILED', 'Layanan autentikasi tidak memberikan respons yang valid.');
      }
      if (result.error) throw passwordResetRequestError(result.error);
      return { ok: true };
    }

    async function updatePassword(input) {
      input = input || {};
      if (typeof input.password !== 'string' || input.password.length < 8) {
        throw cloudError('INVALID_PASSWORD', 'A new password must contain at least 8 characters.');
      }
      if (typeof client.auth.updateUser !== 'function') {
        throw cloudError('AUTH_UPDATE_UNAVAILABLE', 'Password update is not available in this Auth client.');
      }
      const result = await client.auth.updateUser({ password: input.password });
      if (result.error) throw cloudError('PASSWORD_UPDATE_FAILED', 'Password update failed.', result.error);
      return result.data || { user: null };
    }

    // Normal password changes reauthenticate the current account. Password
    // recovery continues to call updatePassword() with its recovery session.
    async function changePassword(input) {
      input = input || {};
      const currentPassword = typeof input.currentPassword === 'string' ? input.currentPassword : '';
      const newPassword = typeof input.newPassword === 'string' ? input.newPassword : '';
      if (!currentPassword) throw cloudError('CURRENT_PASSWORD_REQUIRED', 'Enter the current account password.');
      if (newPassword.length < 8) throw cloudError('INVALID_PASSWORD', 'A new password must contain at least 8 characters.');
      const originalSession = await currentSession();
      const originalUserId = originalSession && originalSession.user && originalSession.user.id;
      const email = originalSession && originalSession.user && originalSession.user.email;
      if (!originalUserId || !email) throw cloudError('AUTH_REQUIRED', 'A signed-in account is required to change its password.');
      let verification;
      try {
        verification = await signIn({ email, password: currentPassword });
      } catch (error) {
        if (error && error.code === 'INVALID_CREDENTIALS') {
          throw cloudError('CURRENT_PASSWORD_INVALID', 'The current account password is incorrect.');
        }
        throw error;
      }
      const verifiedUserId = verification && verification.user && verification.user.id;
      if (!verifiedUserId || verifiedUserId !== originalUserId) {
        throw cloudError('AUTH_USER_MISMATCH', 'The reauthenticated identity does not match the active account.');
      }
      const updated = await updatePassword({ password: newPassword });
      const latestSession = await currentSession();
      if (!latestSession || !latestSession.user || latestSession.user.id !== originalUserId) {
        throw cloudError('AUTH_SESSION_CHANGED', 'The account session changed during password update.');
      }
      const updatedUser = updated && updated.user;
      if (updatedUser && updatedUser.id && updatedUser.id !== originalUserId) {
        throw cloudError('AUTH_USER_MISMATCH', 'The password update response belongs to a different account.');
      }
      return { ...(updated || {}), user: updatedUser || latestSession.user, verified: true };
    }

    async function signOut() {
      // Revoke this device's server-side session and push endpoint before
      // removing the local Auth session. Other devices remain signed in.
      const session = await currentSession();
      if (session && session.user && session.user.id) {
        const unregistered = await client.rpc('yufa_unregister_current_device_session');
        if (unregistered.error) {
          throw cloudError('DEVICE_UNREGISTER_FAILED',
            'Perangkat belum dapat dinonaktifkan di server. Periksa koneksi, lalu coba keluar kembali agar notifikasi tidak tertinggal aktif.',
            unregistered.error);
        }
      }
      const result = await client.auth.signOut({ scope: 'local' });
      if (result.error) throw cloudError('SIGN_OUT_FAILED', 'Sign out failed.', result.error);
      return { ok: true };
    }

    async function getAccountApprovalStatus(sessionOverride) {
      const session = sessionOverride || await currentSession();
      const userId = session && session.user && session.user.id;
      if (!userId) throw cloudError('AUTH_REQUIRED', 'Sign in before checking account approval.');
      const result = await client.rpc('yufa_get_my_account_approval');
      if (result.error) {
        throw cloudError('ACCOUNT_APPROVAL_UNAVAILABLE', 'Status persetujuan akun belum dapat diverifikasi dari server.', result.error);
      }
      const data = result.data;
      const validStatuses = [
        'pending_email_verification',
        'pending_developer_approval',
        'approved',
        'rejected',
        'suspended'
      ];
      if (!data || String(data.user_id || '') !== String(userId) || !validStatuses.includes(String(data.status || ''))) {
        throw cloudError('ACCOUNT_APPROVAL_INVALID_RESPONSE', 'Server mengembalikan status persetujuan akun yang tidak valid.');
      }
      return data;
    }

    async function adminManageAccount(targetUserId, action, reason, confirmation) {
      const session = await currentSession();
      if (!session || !session.user || !session.user.id) {
        throw cloudError('AUTH_REQUIRED', 'Login administrator diperlukan.');
      }
      const targetId = String(targetUserId || '').trim();
      const selectedAction = String(action || '').trim().toLowerCase();
      if (!targetId || !['approve', 'reject', 'suspend', 'revoke', 'delete'].includes(selectedAction)) {
        throw cloudError('ADMIN_INVALID_ACTION', 'Target atau tindakan administrasi tidak valid.');
      }
      const result = await client.rpc('yufa_admin_manage_account', {
        p_target_user_id: targetId,
        p_action: selectedAction,
        p_reason: String(reason || '').slice(0, 500) || null,
        p_confirmation: String(confirmation || '') || null
      });
      if (result.error) {
        const message = String(result.error.message || 'Tindakan administrator gagal.');
        const denied = Number(result.error.status || result.error.statusCode || 0) === 403 ||
          /admin access denied|42501|permission denied/i.test(message);
        throw cloudError(denied ? 'ADMIN_ACCESS_DENIED' : 'ADMIN_ACTION_FAILED', denied
          ? 'Tindakan hanya dapat dilakukan oleh administrator utama yang telah diverifikasi.'
          : message, result.error);
      }
      if (!result.data || result.data.ok !== true) {
        const code = String(result.data && result.data.code || 'ADMIN_ACTION_FAILED');
        throw cloudError(code, String(result.data && result.data.message || 'Tindakan administrator tidak berhasil.'));
      }
      return result.data;
    }

    async function getAdminOverview() {
      const session = await currentSession();
      if (!session || !session.user || !session.user.id) throw cloudError('AUTH_REQUIRED', 'Sign in before opening the admin center.');
      let result = null, lastError = null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try { result = await client.rpc('yufa_admin_overview'); if (!result.error) break; lastError = result.error; }
        catch (error) { lastError = error; }
        const message = String(lastError && lastError.message || '').toLowerCase();
        const retryable = isRetryable(lastError);
        if (!retryable || attempt === 2) break;
        await sleep([500, 1200][attempt]);
      }
      if (lastError || !result || result.error) {
        const message = String(lastError && lastError.message || '');
        const denied = Number(lastError && (lastError.status || lastError.statusCode) || 0) === 403 || /admin access denied|42501|permission denied/i.test(message);
        throw cloudError(denied ? 'ADMIN_ACCESS_DENIED' : 'ADMIN_OVERVIEW_UNAVAILABLE', denied ? 'Admin Center tidak tersedia untuk akun ini.' : 'Admin Center gagal terhubung setelah percobaan ulang.', lastError);
      }
      if (!result.data || typeof result.data !== 'object' || !Array.isArray(result.data.users)) throw cloudError('ADMIN_INVALID_RESPONSE', 'Admin Center returned an invalid response.');
      return result.data;
    }

    async function fetchMyData(sessionOverride) {
      const session = sessionOverride || await currentSession();
      if (!session) throw cloudError('AUTH_REQUIRED', 'Sign in before accessing cloud data.');
      const authFailure = (error) => !!error && (
        Number(error.status || error.statusCode || 0) === 401 ||
        ['PGRST301', 'JWT_EXPIRED', 'invalid_token'].includes(String(error.code || '')) ||
        /jwt expired|invalid jwt|token is expired/i.test(String(error.message || ''))
      );
      const networkFailure = (error) => {
        const message = String(error && error.message || '').toLowerCase();
        return isNetworkFailure(error);
      };
      const readWithRetry = async () => {
        let lastError = null;
        for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
          try {
            const response = await client.from(TABLE).select(SELECT_COLUMNS).maybeSingle();
            if (!response.error) return response;
            lastError = response.error;
          } catch (error) {
            lastError = error;
          }
          if (!isRetryable(lastError) || attempt >= RETRY_DELAYS_MS.length) break;
          await sleep(RETRY_DELAYS_MS[attempt]);
        }
        throw lastError || new Error('Cloud read failed without a response.');
      };

      let result;
      try {
        result = await readWithRetry();
      } catch (error) {
        if (!authFailure(error) || !client.auth || typeof client.auth.refreshSession !== 'function') {
          const code = networkFailure(error) ? 'CLOUD_READ_NETWORK_FAILED' : 'CLOUD_READ_FAILED';
          throw cloudError(code, 'Tidak dapat membaca data cloud.', error);
        }
        const refreshed = await client.auth.refreshSession();
        if (refreshed.error || !refreshed.data || !refreshed.data.session) {
          const refreshError = refreshed.error || error;
          const refreshMessage = String(refreshError && refreshError.message || '').toLowerCase();
          if (/refresh token not found|invalid refresh token|session not found/.test(refreshMessage) && typeof client.auth.signOut === 'function') {
            try { await client.auth.signOut({ scope: 'local' }); } catch (_) { /* Keep the actionable session error. */ }
          }
          throw cloudError('AUTH_SESSION_REFRESH_FAILED', 'Sesi perangkat ini sudah tidak valid. Sesi lokal dibersihkan; silakan masuk kembali. Sesi perangkat lain tidak diubah.', refreshError);
        }
        try {
          result = await readWithRetry();
        } catch (retryError) {
          const code = networkFailure(retryError) ? 'CLOUD_READ_NETWORK_FAILED' : 'CLOUD_READ_FAILED';
          throw cloudError(code, 'Tidak dapat membaca data cloud setelah sesi diperbarui.', retryError);
        }
      }
      if (!result || result.error) {
        const error = result && result.error;
        const code = networkFailure(error) ? 'CLOUD_READ_NETWORK_FAILED' : 'CLOUD_READ_FAILED';
        throw cloudError(code, 'Tidak dapat membaca data cloud.', error);
      }
      if (!result.data) return { exists: false, document: null };
      return {
        exists: true,
        document: {
          state: result.data.state,
          reports: result.data.reports,
          onboardingComplete: result.data.onboarding_complete,
          revision: Number(result.data.revision),
          createdAt: result.data.created_at,
          updatedAt: result.data.updated_at
        }
      };
    }

    async function queueOffline() {
      throw cloudError('NETWORK_OFFLINE', 'YUFA Finance berjalan dalam mode cloud-only. Perubahan offline tidak disimpan atau dimasukkan ke antrean.');
    }

    async function saveMyData(document) {
      validateDocument(document);
      const session = await currentSession();
      if (!session) throw cloudError('AUTH_REQUIRED', 'Sign in before saving cloud data.');
      // Browser online flags can be stale in Safari/iOS PWAs. Let the bounded
      // RPC and readback verification below decide whether Cloud is reachable.
      const rpcArgs = {
        p_state: document.state,
        p_reports: document.reports,
        p_onboarding_complete: document.onboardingComplete,
        p_expected_revision: document.expectedRevision
      };
      let result = null;
      let lastError = null;
      for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
        try {
          result = await client.rpc(RPC, rpcArgs);
          if (!result.error) { lastError = null; break; }
          lastError = result.error;
        } catch (error) {
          lastError = error;
        }
        if (!isRetryable(lastError) || attempt >= RETRY_DELAYS_MS.length) break;
        await sleep(RETRY_DELAYS_MS[attempt]);
      }
      if (lastError) {
        // The server may have committed the RPC while its response was lost.
        // Read back and treat it as success only if the complete payload matches.
        if (isRetryable(lastError)) {
          try {
            const remote = await fetchMyData();
            if (remote.exists &&
                remote.document.revision > document.expectedRevision &&
                stableJson(remote.document.state) === stableJson(document.state) &&
                stableJson(remote.document.reports) === stableJson(document.reports) &&
                remote.document.onboardingComplete === document.onboardingComplete) {
              return { ok: true, revision: remote.document.revision, updatedAt: remote.document.updatedAt, alreadySaved: true };
            }
          } catch (_) { /* Preserve the original save failure. */ }
        }
        if (isRetryable(lastError)) throw cloudError('CLOUD_SAVE_NETWORK_FAILED', 'Cloud tidak dapat dijangkau. Perubahan tidak dimasukkan ke antrean offline.', lastError);
        throw cloudError(lastError.code === 'NETWORK_OFFLINE' ? 'NETWORK_OFFLINE' : 'CLOUD_SAVE_FAILED', 'Cloud save failed after bounded retry.', lastError);
      }
      const row = Array.isArray(result.data) ? result.data[0] : result.data;
      if (!row || row.ok !== true) {
        const code = row && row.code ? row.code : 'UNKNOWN_SAVE_RESULT';
        if (code === 'REVISION_CONFLICT') {
          // A previous attempt may have committed even though its response was lost.
          // Confirm exact payload equality before treating this retry conflict as success.
          try {
            const remote = await fetchMyData();
            if (remote.exists &&
                remote.document.revision > document.expectedRevision &&
                stableJson(remote.document.state) === stableJson(document.state) &&
                stableJson(remote.document.reports) === stableJson(document.reports) &&
                remote.document.onboardingComplete === document.onboardingComplete) {
              return { ok: true, revision: remote.document.revision, updatedAt: remote.document.updatedAt, alreadySaved: true };
            }
          } catch (_) { /* Keep the explicit conflict result. */ }
          return { ok: false, conflict: true, code };
        }
        if (code === 'AUTH_REQUIRED') throw cloudError('AUTH_REQUIRED', 'Your session is not authorized to save.');
        throw cloudError(code, 'Cloud save was rejected.');
      }
      return { ok: true, revision: Number(row.revision), updatedAt: row.updated_at };
    }

    // Cloud-only mode deliberately never replays legacy offline outbox records.
    // Existing records are left untouched as a safety archive; they cannot overwrite cloud.
    async function replayQueuedWrites() {
      throw cloudError('CLOUD_ONLY_MODE', 'Antrean offline lama dinonaktifkan. Cloud adalah satu-satunya sumber data aktif.');
    }

    async function pendingWriteStatus() {
      return null;
    }

    async function clearPendingWrite() {
      return { ok: true, preserved: true };
    }

    async function subscribeMyDataChanges(callback, sessionOverride) {
      if (typeof callback !== 'function') throw new TypeError('callback must be a function.');
      const session = sessionOverride || await currentSession();
      if (!session || !session.user || !session.user.id) throw cloudError('AUTH_REQUIRED', 'Sign in before subscribing to account changes.');
      if (typeof client.channel !== 'function') throw cloudError('REALTIME_UNAVAILABLE', 'Supabase Realtime is unavailable in this client.');
      const channel = client
        .channel('yufa-user-data:' + session.user.id)
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: TABLE,
          filter: 'user_id=eq.' + session.user.id
        }, (payload) => {
          try { callback({ type: 'CHANGE', payload }); } catch (_) { /* Keep the Realtime channel alive. */ }
        })
        .subscribe((status, error) => {
          if (status !== 'SUBSCRIBED') {
            try { callback({ type: 'STATUS', status, error: error || null }); } catch (_) { /* Status reporting is best-effort. */ }
          } else {
            try { callback({ type: 'STATUS', status }); } catch (_) { /* Status reporting is best-effort. */ }
          }
        });
      let closed = false;
      return async () => {
        if (closed) return;
        closed = true;
        if (typeof client.removeChannel === 'function') {
          await client.removeChannel(channel);
        } else if (channel && typeof channel.unsubscribe === 'function') {
          await channel.unsubscribe();
        }
      };
    }

    function onAuthStateChange(callback) {
      if (typeof callback !== 'function') throw new TypeError('callback must be a function.');
      const result = client.auth.onAuthStateChange((event, session) => callback({ event, session }));
      return result && result.data && result.data.subscription
        ? () => result.data.subscription.unsubscribe()
        : () => {};
    }

    return Object.freeze({ currentSession, refreshCurrentSession, signUp, signIn, signInWithGoogle, registerCurrentDevice, listMyDevices, revokeDevice, removeDeviceFromList, getPushSubscriptionStatus, savePushSubscription, removePushSubscription, resendSignupConfirmation, requestPasswordReset, updatePassword, changePassword, signOut, getAccountApprovalStatus, adminManageAccount, getAdminOverview, fetchMyData, saveMyData, replayQueuedWrites, pendingWriteStatus, clearPendingWrite, subscribeMyDataChanges, onAuthStateChange, mergeDocuments });
  }

  return Object.freeze({ create, TABLE, RPC, SELECT_COLUMNS });
});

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

    async function signUp(input) {
      input = input || {};
      if (!input.email || !input.password) throw cloudError('MISSING_CREDENTIALS', 'Email and password are required.');
      const options = input.redirectTo ? { emailRedirectTo: input.redirectTo } : undefined;
      const result = await client.auth.signUp({ email: input.email, password: input.password, options });
      if (result.error) throw cloudError('SIGN_UP_FAILED', 'Account registration failed.', result.error);
      return result.data;
    }

    async function signIn(input) {
      input = input || {};
      if (!input.email || !input.password) throw cloudError('MISSING_CREDENTIALS', 'Email and password are required.');
      const result = await client.auth.signInWithPassword({ email: input.email, password: input.password });
      if (result.error) throw cloudError('SIGN_IN_FAILED', 'Login failed.', result.error);
      return result.data;
    }

    async function signInWithGoogle(input) {
      input = input || {};
      const options = {};
      if (input.redirectTo) options.redirectTo = input.redirectTo;
      const result = await client.auth.signInWithOAuth({ provider: 'google', options });
      if (result.error) throw cloudError('GOOGLE_SIGN_IN_FAILED', 'Google sign-in failed.', result.error);
      return result.data;
    }

    async function requestPasswordReset(input) {
      input = input || {};
      if (!input.email) throw cloudError('MISSING_EMAIL', 'Email is required.');
      const options = input.redirectTo ? { redirectTo: input.redirectTo } : undefined;
      const result = await client.auth.resetPasswordForEmail(input.email, options);
      if (result.error) throw cloudError('PASSWORD_RESET_FAILED', 'Password reset request failed.', result.error);
      return { ok: true };
    }

    async function updatePassword(input) {
      input = input || {};
      if (typeof input.password !== 'string' || input.password.length < 12) {
        throw cloudError('INVALID_PASSWORD', 'A new password must contain at least 12 characters.');
      }
      if (typeof client.auth.updateUser !== 'function') {
        throw cloudError('AUTH_UPDATE_UNAVAILABLE', 'Password update is not available in this Auth client.');
      }
      const result = await client.auth.updateUser({ password: input.password });
      if (result.error) throw cloudError('PASSWORD_UPDATE_FAILED', 'Password update failed.', result.error);
      return result.data || { user: null };
    }

    async function signOut() {
      const result = await client.auth.signOut();
      if (result.error) throw cloudError('SIGN_OUT_FAILED', 'Sign out failed.', result.error);
      return { ok: true };
    }

    async function fetchMyData() {
      const session = await currentSession();
      if (!session) throw cloudError('AUTH_REQUIRED', 'Sign in before accessing cloud data.');
      const result = await client.from(TABLE).select(SELECT_COLUMNS).maybeSingle();
      if (result.error) throw cloudError('CLOUD_READ_FAILED', 'Unable to read cloud data.', result.error);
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

    async function queueOffline(document, session) {
      const outbox = typeof globalThis !== 'undefined' ? globalThis.YufaCloudOutbox : null;
      if (!outbox || typeof outbox.put !== 'function' || !session || !session.user || !session.user.id) {
        throw cloudError('OUTBOX_UNAVAILABLE', 'Offline queue is unavailable; local data remains on this device.');
      }
      const saved = await outbox.put(session.user.id, document);
      return { ok: true, queued: true, pending: true, revision: document.expectedRevision, queuedAt: saved.queuedAt };
    }

    async function saveMyData(document) {
      validateDocument(document);
      const session = await currentSession();
      if (!session) throw cloudError('AUTH_REQUIRED', 'Sign in before saving cloud data.');
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return queueOffline(document, session);
      const rpcArgs = {
        p_state: document.state,
        p_reports: document.reports,
        p_onboarding_complete: document.onboardingComplete,
        p_expected_revision: document.expectedRevision
      };
      let result = null;
      let lastError = null;
      for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
        const online = await waitForOnline(ONLINE_WAIT_LIMIT_MS);
        if (!online) {
          lastError = cloudError('NETWORK_OFFLINE', 'Connection did not return before the retry limit.');
          break;
        }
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
        if (isRetryable(lastError)) return queueOffline(document, session);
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

    async function replayQueuedWrites() {
      const session = await currentSession();
      if (!session) throw cloudError('AUTH_REQUIRED', 'Sign in before replaying pending writes.');
      const outbox = typeof globalThis !== 'undefined' ? globalThis.YufaCloudOutbox : null;
      if (!outbox || typeof outbox.get !== 'function') return { ok: false, code: 'OUTBOX_UNAVAILABLE', replayed: false };
      const pending = await outbox.get(session.user.id);
      if (!pending) return { ok: true, replayed: false, empty: true };
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, queued: true, offline: true };
      const remote = await fetchMyData();
      const expected = pending.document.expectedRevision;
      const actual = remote.exists ? remote.document.revision : 0;
      if (actual !== expected) {
        const sameCommittedPayload = remote.exists && actual > expected &&
          stableJson(remote.document.state) === stableJson(pending.document.state) &&
          stableJson(remote.document.reports) === stableJson(pending.document.reports) &&
          remote.document.onboardingComplete === pending.document.onboardingComplete;
        if (sameCommittedPayload) {
          await outbox.remove(session.user.id);
          return { ok: true, replayed: true, alreadyCommitted: true, revision: actual };
        }
        await outbox.mark(session.user.id, 'conflict', 'Cloud revision changed; review before resolving.');
        return { ok: false, conflict: true, expectedRevision: expected, actualRevision: actual };
      }
      const result = await saveMyData(pending.document);
      if (result.ok && !result.queued) { await outbox.remove(session.user.id); return { ok: true, replayed: true, revision: result.revision }; }
      return { ok: false, queued: true };
    }

    async function pendingWriteStatus() {
      const session = await currentSession();
      const outbox = typeof globalThis !== 'undefined' ? globalThis.YufaCloudOutbox : null;
      if (!session || !outbox || !outbox.get) return null;
      return outbox.get(session.user.id);
    }

    async function clearPendingWrite() {
      const session = await currentSession();
      const outbox = typeof globalThis !== 'undefined' ? globalThis.YufaCloudOutbox : null;
      if (!session || !session.user || !session.user.id) throw cloudError('AUTH_REQUIRED', 'Sign in before clearing a pending write.');
      if (!outbox || typeof outbox.remove !== 'function') throw cloudError('OUTBOX_UNAVAILABLE', 'Offline queue cannot be cleared safely.');
      await outbox.remove(session.user.id);
      return { ok: true };
    }

    async function listFamilySpaces() {
      const session = await currentSession();
      if (!session) throw cloudError('AUTH_REQUIRED', 'Sign in before reading family spaces.');
      const result = await client.from('yufa_family_spaces').select('id,name,owner_id,created_at,updated_at').order('created_at', { ascending: true });
      if (result.error) throw cloudError('FAMILY_READ_FAILED', 'Unable to read family spaces.', result.error);
      return result.data || [];
    }

    async function createFamilySpace(name) {
      const session = await currentSession();
      if (!session || !session.user || !session.user.id) throw cloudError('AUTH_REQUIRED', 'Sign in before creating a family space.');
      const cleanName = String(name || '').trim();
      if (cleanName.length < 2 || cleanName.length > 80) throw cloudError('FAMILY_NAME_INVALID', 'Family name must contain 2 to 80 characters.');
      const result = await client.from('yufa_family_spaces').insert({ name: cleanName, owner_id: session.user.id }).select('id,name,owner_id,created_at').single();
      if (result.error) throw cloudError('FAMILY_CREATE_FAILED', 'Unable to create family space.', result.error);
      return result.data;
    }

    async function listFamilyMembers(familyId) {
      if (!familyId) throw cloudError('FAMILY_ID_REQUIRED', 'Family ID is required.');
      const result = await client.from('yufa_family_members').select('family_id,user_id,role,joined_at').eq('family_id', familyId).order('joined_at', { ascending: true });
      if (result.error) throw cloudError('FAMILY_MEMBERS_FAILED', 'Unable to read family members.', result.error);
      return result.data || [];
    }

    async function createFamilyInvitation(familyId, role, expiresInHours) {
      const session = await currentSession();
      if (!session || !session.user || !session.user.id) throw cloudError('AUTH_REQUIRED', 'Sign in before creating invitations.');
      if (!familyId || !['admin','editor','viewer'].includes(role)) throw cloudError('INVITE_INVALID', 'Family and invitation role are required.');
      const hours = Math.max(1, Math.min(168, Number(expiresInHours) || 72));
      if (typeof crypto === 'undefined' || !crypto.getRandomValues || !crypto.subtle) throw cloudError('CRYPTO_UNAVAILABLE', 'Secure invitation generation is unavailable.');
      const bytes = new Uint8Array(32); crypto.getRandomValues(bytes);
      const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
      const tokenHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
      const expiresAt = new Date(Date.now() + hours * 3600000).toISOString();
      const result = await client.from('yufa_family_invitations').insert({ family_id: familyId, token_hash: tokenHash, role, created_by: session.user.id, expires_at: expiresAt }).select('id,family_id,role,expires_at').single();
      if (result.error) throw cloudError('INVITE_CREATE_FAILED', 'Unable to create family invitation.', result.error);
      return { invitation: result.data, token };
    }

    async function acceptFamilyInvitation(token) {
      const cleanToken = String(token || '').trim().toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(cleanToken)) throw cloudError('INVITE_INVALID', 'Invitation code is invalid.');
      const session = await currentSession();
      if (!session) throw cloudError('AUTH_REQUIRED', 'Sign in before accepting an invitation.');
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(cleanToken));
      const tokenHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
      const result = await client.rpc('yufa_family_accept_invitation', { p_token_hash: tokenHash });
      if (result.error) throw cloudError('INVITE_ACCEPT_FAILED', 'Unable to accept family invitation.', result.error);
      return result.data;
    }

    async function fetchFamilyData(familyId) {
      if (!familyId) throw cloudError('FAMILY_ID_REQUIRED', 'Family ID is required.');
      const result = await client.from('yufa_family_data').select('family_id,state,reports,onboarding_complete,revision,updated_by,updated_at').eq('family_id', familyId).maybeSingle();
      if (result.error) throw cloudError('FAMILY_DATA_READ_FAILED', 'Unable to read shared family data.', result.error);
      if (!result.data) return { exists: false, document: null };
      return { exists: true, document: { state: result.data.state, reports: result.data.reports, onboardingComplete: result.data.onboarding_complete, revision: Number(result.data.revision), updatedAt: result.data.updated_at } };
    }

    async function saveFamilyData(familyId, document) {
      if (!familyId || !document || !Number.isInteger(document.expectedRevision) || document.expectedRevision < 0 || !document.state || typeof document.state !== 'object' || !Array.isArray(document.reports) || typeof document.onboardingComplete !== 'boolean') {
        throw cloudError('FAMILY_DATA_INVALID', 'Family data or expected revision is invalid.');
      }
      const session = await currentSession();
      if (!session) throw cloudError('AUTH_REQUIRED', 'Sign in before saving family data.');
      const nextRevision = document.expectedRevision + 1;
      const result = await client.from('yufa_family_data').update({ state: document.state, reports: document.reports, onboarding_complete: document.onboardingComplete, revision: nextRevision, updated_by: session.user.id, updated_at: new Date().toISOString() }).eq('family_id', familyId).eq('revision', document.expectedRevision).select('revision,updated_at').maybeSingle();
      if (result.error) throw cloudError('FAMILY_DATA_SAVE_FAILED', 'Unable to save shared family data.', result.error);
      if (!result.data) return { ok: false, conflict: true, code: 'REVISION_CONFLICT' };
      return { ok: true, revision: Number(result.data.revision), updatedAt: result.data.updated_at };
    }

    function onAuthStateChange(callback) {
      if (typeof callback !== 'function') throw new TypeError('callback must be a function.');
      const result = client.auth.onAuthStateChange((event, session) => callback({ event, session }));
      return result && result.data && result.data.subscription
        ? () => result.data.subscription.unsubscribe()
        : () => {};
    }

    return Object.freeze({ currentSession, signUp, signIn, signInWithGoogle, requestPasswordReset, updatePassword, signOut, fetchMyData, saveMyData, replayQueuedWrites, pendingWriteStatus, clearPendingWrite, listFamilySpaces, createFamilySpace, listFamilyMembers, createFamilyInvitation, acceptFamilyInvitation, fetchFamilyData, saveFamilyData, onAuthStateChange });
  }

  return Object.freeze({ create, TABLE, RPC, SELECT_COLUMNS });
});

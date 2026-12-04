/* YUFA Finance Auth Panel — isolated UI foundation.
 * Mounts into a caller-provided element and delegates auth to the cloud adapter.
 * No credentials are logged or persisted by this module.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.YufaAuthPanel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function stableJson(value) {
    if (Array.isArray(value)) return '[' + value.map(stableJson).join(',') + ']';
    if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + stableJson(value[k])).join(',') + '}';
    return JSON.stringify(value);
  }
  function syncFingerprint(payload) {
    const state = payload && payload.state && typeof payload.state === 'object'
      ? JSON.parse(JSON.stringify(payload.state)) : payload && payload.state;
    if (state && state.meta && typeof state.meta === 'object') {
      delete state.meta.updatedAt;
      delete state.meta.lastSavedAt;
      delete state.meta.lastOpenedAt;
    }
    if (state && state.ui && typeof state.ui === 'object') {
      delete state.ui.activePage;
      delete state.ui.sidebarCollapsed;
    }
    return stableJson({ state, reports: payload && payload.reports, onboardingComplete: payload && payload.onboardingComplete });
  }

  function isPristineLocalDocument(document) {
    if (!document || !document.state || typeof document.state !== 'object' ||
        !Array.isArray(document.reports) || document.reports.length !== 0) return false;
    const state = document.state;
    // Profile identity and onboarding flags may be created locally before login
    // on a new iPhone/PWA. They are not financial edits and must not block the
    // account's cloud snapshot from being restored. Actual financial collections,
    // report archives, income settings, custom categories, and license state
    // still make the local document non-pristine. A verified local backup is
    // created before any cloud-authoritative restore.
    const collections = ['wallets', 'transactions', 'budgets', 'bills', 'dreams', 'customCategories'];
    if (collections.some((key) => {
      // Older app builds may not have initialized every collection key yet.
      // Missing/null collections are empty; actual entries and malformed
      // non-null values still prevent cloud-authoritative replacement.
      const value = state[key];
      return value != null && (!Array.isArray(value) || value.length !== 0);
    })) return false;
    const profile = state.profile && typeof state.profile === 'object' ? state.profile : {};
    if (Number(profile.monthlyIncome || 0) !== 0) return false;
    if (state.license && state.license.activated === true) return false;
    return true;
  }

  function buildAlignmentBackup(localDocument, cloudDocument, pendingDocument, sourceOfTruth) {
    if (!localDocument || !localDocument.state || !Array.isArray(localDocument.reports) || typeof localDocument.onboardingComplete !== 'boolean') throw new TypeError('Local backup payload is invalid.');
    if (cloudDocument && (!cloudDocument.state || !Array.isArray(cloudDocument.reports) || typeof cloudDocument.onboardingComplete !== 'boolean')) throw new TypeError('Cloud backup payload is invalid.');
    const authority = ['device', 'cloud', 'conflict'].includes(sourceOfTruth) ? sourceOfTruth : 'device';
    return JSON.stringify({ format: 'yufa-finance-sync-alignment-backup', version: 1, createdAt: new Date().toISOString(), sourceOfTruth: authority, local: localDocument, cloud: cloudDocument || null, pendingOffline: pendingDocument || null }, null, 2);
  }

  function mount(container, cloud, options) {
    options = options || {};
    const doc = options.document || (container && container.ownerDocument) || (typeof document !== 'undefined' ? document : null);
    const pageOrigin = doc && doc.defaultView && doc.defaultView.location ? doc.defaultView.location.origin : '';
    const defaultAuthRedirect = /^https?:\/\//i.test(pageOrigin) ? pageOrigin : undefined;
    if (!container || !doc || typeof doc.createElement !== 'function') throw new TypeError('A DOM container is required.');
    ['signUp', 'signIn', 'requestPasswordReset', 'updatePassword', 'signOut', 'currentSession', 'onAuthStateChange'].forEach((name) => {
      if (!cloud || typeof cloud[name] !== 'function') throw new TypeError('Cloud adapter method missing: ' + name);
    });

    let mode = 'login';
    let busy = false;
    let sessionActive = false;
    let recoveryPending = false;
    let unsubscribe = null;
    let unsubscribeLocal = null;
    let autoSyncEnabled = false;
    let autoSyncRevision = null;
    let lastSyncedDocument = null;
    let autoSyncTimer = null;
    let autoSyncBusy = false;
    let autoSyncPending = false;
    let autoSyncRetryAttempt = 0;
    let lastObservedSignature = null;
    let onlineHandler = null;
    let alignmentBusy = false;
    let cloudRestoreBusy = false;
    let alignmentRetryUnsubscribeLocal = null;
    let alignmentRetryOnlineHandler = null;
    let alignmentRetryTimer = null;
    let unsubscribeRemote = null;
    let remotePollTimer = null;
    let remotePullTimer = null;
    let remotePullBusy = false;
    let remoteVisibilityHandler = null;
    let remoteFocusHandler = null;
    let remotePageShowHandler = null;
    let deviceSessionCheckTimer = null;
    let deviceSessionCheckBusy = false;
    let deviceSessionCheckVisibilityHandler = null;
    let deviceSessionCheckFocusHandler = null;

    const el = (tag, attrs, text) => {
      const node = doc.createElement(tag);
      Object.keys(attrs || {}).forEach((key) => {
        if (key === 'className') node.className = attrs[key];
        else if (key === 'type' || key === 'name' || key === 'autocomplete' || key === 'required' || key === 'minLength' || key === 'inputMode' || key === 'ariaLabel') node.setAttribute(key === 'ariaLabel' ? 'aria-label' : key.toLowerCase(), attrs[key] === true ? '' : String(attrs[key]));
        else if (key === 'disabled') node.disabled = !!attrs[key];
        else node.setAttribute(key, attrs[key] === true ? '' : String(attrs[key]));
      });
      if (text !== undefined) node.textContent = text;
      return node;
    };

    const panel = el('section', { className: 'yufa-auth-panel' });
    const heading = el('h2', {}, 'Akun YUFA Finance');
    const intro = el('p', {}, 'Masuk untuk mengakses akun dan sinkronisasi pribadi.');
    const status = el('p', { className: 'yufa-auth-status', role: 'status', 'aria-live': 'polite' });
    const form = el('form', { className: 'yufa-auth-form' });
    const nav = el('div', { className: 'yufa-auth-nav' });
    const fields = el('div', { className: 'yufa-auth-fields' });
    const submit = el('button', { type: 'submit' }, 'Masuk');
    const logout = el('button', { type: 'button' }, 'Keluar');
    logout.hidden = true;
    const syncArea = el('div', { className: 'yufa-cloud-sync-actions' });
    const syncStatus = el('p', { className: 'yufa-auth-status', role: 'status', 'aria-live': 'polite' });
    syncArea.hidden = true;
    form.appendChild(fields);
    form.appendChild(submit);
    panel.appendChild(heading);
    panel.appendChild(intro);
    panel.appendChild(nav);
    panel.appendChild(status);
    panel.appendChild(form);
    panel.appendChild(syncArea);
    panel.appendChild(syncStatus);
    panel.appendChild(logout);

    function say(message, isError) {
      status.textContent = message || '';
      status.setAttribute('data-state', isError ? 'error' : 'info');
    }
    function button(label, action) {
      const b = el('button', { type: 'button' }, label);
      b.addEventListener('click', action);
      return b;
    }
    function input(labelText, name, type, autocomplete, minLength) {
      const wrap = el('label', { className: 'yufa-auth-field' });
      const label = el('span', {}, labelText);
      const field = el('input', { type, name, autocomplete, required: true });
      if (minLength) field.setAttribute('minlength', String(minLength));
      wrap.appendChild(label);
      if (type === 'password') {
        const control = el('span', { className: 'yufa-auth-password-control' });
        const toggle = el('button', {
          type: 'button',
          className: 'yufa-auth-password-toggle',
          ariaLabel: 'Tampilkan kata sandi',
          title: 'Tampilkan kata sandi'
        }, 'Lihat');
        toggle.setAttribute('aria-pressed', 'false');
        toggle.addEventListener('click', () => {
          const reveal = field.type === 'password';
          field.type = reveal ? 'text' : 'password';
          toggle.textContent = reveal ? 'Sembunyikan' : 'Lihat';
          toggle.setAttribute('aria-label', reveal ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
          toggle.setAttribute('title', reveal ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi');
          toggle.setAttribute('aria-pressed', reveal ? 'true' : 'false');
          field.focus();
        });
        control.appendChild(field);
        control.appendChild(toggle);
        wrap.appendChild(control);
      } else {
        wrap.appendChild(field);
      }
      fields.appendChild(wrap);
      return field;
    }
    function setBusy(value) {
      busy = value;
      submit.disabled = value;
      Array.from(nav.children).forEach((b) => { b.disabled = value; });
      logout.disabled = value;
      Array.from(syncArea.querySelectorAll('button')).forEach((b) => { b.disabled = value; });
    }
    function render() {
      fields.replaceChildren();
      nav.replaceChildren();
      submit.hidden = false;
      const email = mode === 'update-password' ? null : input('Email', 'email', 'email', 'email');
      if (email && mode === 'signup') {
        const emailHint = el('small', { className: 'yufa-auth-hint' }, 'Gunakan email aktif. Verifikasi email hanya diperlukan satu kali saat membuat akun baru.');
        email.parentNode.appendChild(emailHint);
        email.setAttribute('inputmode', 'email');
      }
      let password = null;
      let confirmPassword = null;
      if (mode !== 'reset') password = input('Kata sandi', 'password', 'password', mode === 'login' ? 'current-password' : 'new-password', (mode === 'signup' || mode === 'update-password') ? 12 : 0);
      if (password && mode === 'signup') {
        const passwordHint = el('small', { className: 'yufa-auth-hint' }, 'Minimal 12 karakter. Buat frasa sandi dari 3–4 kata yang tidak berkaitan, lalu tambahkan angka dan simbol. Hindari nama, tanggal lahir, atau kata sandi yang mudah ditebak.');
        password.parentNode.appendChild(passwordHint);
      }
      if (mode === 'update-password') confirmPassword = input('Konfirmasi kata sandi baru', 'confirmPassword', 'password', 'new-password', 12);
      submit.textContent = mode === 'login' ? 'Masuk' : mode === 'signup' ? 'Buat akun' : mode === 'update-password' ? 'Simpan kata sandi baru' : 'Kirim tautan reset';
      if (mode === 'login') {
        nav.appendChild(button('Buat akun', () => { mode = 'signup'; say(''); render(); }));
        nav.appendChild(button('Lupa kata sandi?', () => { mode = 'reset'; say(''); render(); }));
        intro.textContent = 'Masuk menggunakan email dan kata sandi akun YUFA Finance.';
      } else if (mode === 'signup') {
        nav.appendChild(button('Sudah punya akun? Masuk', () => { mode = 'login'; say(''); render(); }));
        intro.textContent = 'Buat akun pribadi YUFA Finance menggunakan email dan kata sandi yang kuat.';
      } else if (mode === 'update-password') {
        nav.appendChild(button('Batalkan pemulihan', async () => {
          try { await cloud.signOut(); } catch (error) { if (options.onError) options.onError(error); }
          recoveryPending = false; mode = 'login'; render(); await refreshSession();
        }));
        intro.textContent = 'Tautan pemulihan terverifikasi. Buat kata sandi baru untuk akun ini.';
      } else {
        nav.appendChild(button('Kembali ke masuk', () => { mode = 'login'; say(''); render(); }));
        intro.textContent = 'Kami akan meminta Supabase mengirim tautan pemulihan ke email.';
      }
      form.onsubmit = async (event) => {
        if (event && typeof event.preventDefault === 'function') event.preventDefault();
        if (busy) return;
        const address = email ? String(email.value || '').trim() : '';
        const secret = password ? String(password.value || '') : '';
        if ((mode !== 'update-password' && !address) || (mode !== 'reset' && !secret)) { say('Lengkapi kolom yang diperlukan.', true); return; }
        if ((mode === 'signup' || mode === 'update-password') && secret.length < 12) { say('Kata sandi baru minimal 12 karakter.', true); return; }
        if (mode === 'update-password' && (!confirmPassword || secret !== String(confirmPassword.value || ''))) { say('Konfirmasi kata sandi belum cocok.', true); return; }
        setBusy(true);
        try {
          if (mode === 'login') {
            const result = await cloud.signIn({ email: address, password: secret });
            say('Permintaan masuk berhasil. Membuka ruang keuangan…');
            // The Supabase SIGNED_IN event is the single owner of session hydration.
            // Do not start a second concurrent refresh here: it can race device registration,
            // cloud restoration, and the app-shell readiness gate.
            if (result && result.session) say('Login berhasil. Menyiapkan sesi perangkat dan memulihkan data cloud…');
          } else if (mode === 'signup') {
            const result = await cloud.signUp({ email: address, password: secret, redirectTo: options.emailRedirectTo || defaultAuthRedirect });
            const identities = result && result.user && Array.isArray(result.user.identities) ? result.user.identities : null;
            if (result && result.session) {
              say('Akun baru berhasil dibuat dan sesi tersedia.');
            } else if (identities && identities.length === 0) {
              mode = 'login';
              render();
              say('Email ini sudah terdaftar. Tidak perlu membuat akun atau verifikasi ulang. Silakan masuk menggunakan kata sandi akun yang sudah ada.');
            } else {
              say('Pendaftaran pertama diterima. Verifikasi email satu kali diperlukan sebelum login. Jika email tidak masuk, periksa folder spam atau pengaturan SMTP.');
            }
          } else if (mode === 'update-password') {
            await cloud.updatePassword({ password: secret });
            password.value = ''; confirmPassword.value = '';
            recoveryPending = false; mode = 'login';
            say('Kata sandi berhasil diperbarui. Akun siap digunakan.');
            render();
            await refreshSession();
          } else {
            await cloud.requestPasswordReset({ email: address, redirectTo: options.passwordResetRedirectTo || defaultAuthRedirect });
            say('Jika alamat tersebut terdaftar, instruksi pemulihan akan dikirim melalui email.');
          }
          if (password && mode !== 'update-password') password.value = '';
        } catch (error) {
          const errorCode = error && error.code ? String(error.code) : '';
          if (mode === 'login' && errorCode === 'EMAIL_NOT_CONFIRMED') {
            say('Akun ini belum menyelesaikan verifikasi email saat pendaftaran pertama. Akun yang sudah terverifikasi tidak perlu verifikasi lagi untuk login.', true);
            const resend = button('Kirim ulang verifikasi pendaftaran', async () => {
              if (busy || typeof cloud.resendSignupConfirmation !== 'function') return;
              setBusy(true);
              try {
                await cloud.resendSignupConfirmation({ email: address, redirectTo: options.emailRedirectTo || defaultAuthRedirect });
                say('Permintaan pengiriman ulang diterima. Periksa kotak masuk dan folder spam. Jika email tidak tiba, pengiriman SMTP Supabase perlu diperiksa.');
              } catch (resendError) {
                say('Email verifikasi belum dapat dikirim: ' + String(resendError && resendError.message || 'kesalahan layanan email'), true);
                if (options.onError) options.onError(resendError);
              } finally { setBusy(false); }
            });
            nav.appendChild(resend);
          } else if (mode === 'login' && errorCode === 'INVALID_CREDENTIALS') {
            say('Email atau kata sandi tidak cocok. Jika email sudah terdaftar, tetap gunakan menu Masuk, bukan Buat akun.', true);
          } else if (mode === 'login' && errorCode === 'SIGN_IN_NETWORK_FAILED') {
            say('Login belum dapat menjangkau server autentikasi. Sistem sudah mencoba ulang tiga kali. Periksa jaringan perangkat dan coba kembali; akun dan data tidak diubah.', true);
          } else if (mode === 'login') {
            say('Login gagal: ' + String(error && error.message || 'periksa koneksi dan coba lagi.'), true);
          } else if (mode === 'signup') {
            say('Pendaftaran belum berhasil. Jika email sudah terdaftar, pilih “Sudah punya akun? Masuk”. Verifikasi hanya dilakukan satu kali saat pendaftaran pertama.', true);
          } else {
            say(mode === 'update-password' ? 'Kata sandi baru belum berhasil disimpan. Periksa koneksi lalu coba lagi.' : 'Permintaan reset belum berhasil: ' + String(error && error.message || 'coba lagi nanti.'), true);
          }
          if (options.onError) options.onError(error);
        } finally { setBusy(false); }
      };
    }
    logout.addEventListener('click', async () => {
      if (busy) return;
      setBusy(true);
      try { await cloud.signOut(); say('Kamu sudah keluar dari akun.'); }
      catch (error) { say('Belum berhasil keluar. Coba lagi.', true); if (options.onError) options.onError(error); }
      finally { setBusy(false); await refreshSession(); }
    });
    function syncButton(label, action) {
      const b = el('button', { type: 'button' }, label);
      b.addEventListener('click', async () => {
        if (busy) return;
        setBusy(true);
        syncStatus.textContent = 'Memproses permintaan sinkronisasi…';
        try { await action(); }
        catch (error) {
          const cause = error && error.cause ? error.cause : null;
          const code = String(error && error.code || cause && cause.code || 'UNKNOWN_SYNC_ERROR');
          const detail = String(cause && cause.message || error && error.message || '').trim();
          if (/^(ALIGNMENT_|BACKUP_|RESTORE_)/.test(code) || code === 'REVISION_CONFLICT') {
            syncStatus.textContent = detail || 'Proses sinkronisasi perlu diperiksa kembali.';
          } else if (code === 'AUTH_REQUIRED' || code === 'AUTH_SESSION_FAILED' || code === 'AUTH_SESSION_REFRESH_FAILED') {
            syncStatus.textContent = 'Sesi akun pada perangkat ini tidak valid atau kedaluwarsa. Masuk kembali, lalu ulangi pemulihan. (' + code + ')';
          } else if (code === 'CLOUD_READ_NETWORK_FAILED') {
            syncStatus.textContent = 'Perangkat gagal menjangkau layanan Supabase setelah percobaan ulang. Periksa koneksi, DNS, atau pemblokiran jaringan. Detail: ' + (detail || code);
          } else if (code === 'CLOUD_READ_FAILED') {
            syncStatus.textContent = 'Supabase mengembalikan kesalahan saat membaca data cloud. Periksa sesi dan izin SELECT/RLS. Detail: ' + (detail || code);
          } else if (code === 'CLOUD_SAVE_FAILED') {
            syncStatus.textContent = 'Supabase menolak penyimpanan data. Periksa izin RPC/INSERT/UPDATE dan RLS. Detail: ' + (detail || code);
          } else {
            syncStatus.textContent = 'Sinkronisasi gagal [' + code + ']. ' + (detail || 'Periksa koneksi internet dan sesi akun.');
          }
          if (options.onError) options.onError(error);
        } finally { setBusy(false); }
      });
      syncArea.appendChild(b);
      return b;
    }
    function samePayload(a, b) { return syncFingerprint(a) === syncFingerprint(b); }
    function localPayload() {
      if (typeof options.getLocalDocument !== 'function') throw new Error('Local state bridge unavailable');
      return options.getLocalDocument();
    }
    function stopAutoSync(message) {
      autoSyncEnabled = false;
      if (autoSyncTimer) clearTimeout(autoSyncTimer);
      if (remotePollTimer) clearTimeout(remotePollTimer);
      if (remotePullTimer) clearTimeout(remotePullTimer);
      autoSyncTimer = null;
      remotePollTimer = null;
      remotePullTimer = null;
      if (typeof unsubscribeLocal === 'function') unsubscribeLocal();
      unsubscribeLocal = null;
      if (typeof unsubscribeRemote === 'function') {
        try { unsubscribeRemote(); } catch (_) { /* Channel cleanup is best-effort. */ }
      }
      unsubscribeRemote = null;
      if (onlineHandler && doc.defaultView) doc.defaultView.removeEventListener('online', onlineHandler);
      if (remoteVisibilityHandler) doc.removeEventListener('visibilitychange', remoteVisibilityHandler);
      if (remoteFocusHandler && doc.defaultView) doc.defaultView.removeEventListener('focus', remoteFocusHandler);
      if (remotePageShowHandler && doc.defaultView) doc.defaultView.removeEventListener('pageshow', remotePageShowHandler);
      remoteVisibilityHandler = null;
      remoteFocusHandler = null;
      remotePageShowHandler = null;
      onlineHandler = null;
      autoSyncRevision = null;
      lastObservedSignature = null;
      autoSyncPending = false;
      autoSyncRetryAttempt = 0;
      if (message) syncStatus.textContent = message;
    }
    function scheduleRemotePull(delay) {
      if (!autoSyncEnabled) return;
      if (remotePullTimer) clearTimeout(remotePullTimer);
      remotePullTimer = setTimeout(() => {
        remotePullTimer = null;
        pullRemoteSnapshot();
      }, Number.isFinite(delay) ? delay : 200);
    }
    async function pullRemoteSnapshot() {
      if (!autoSyncEnabled || !sessionActive || remotePullBusy) return false;
      if (autoSyncBusy || autoSyncPending) {
        scheduleRemotePull(900);
        return false;
      }
      remotePullBusy = true;
      try {
        const remote = await cloud.fetchMyData();
        if (!autoSyncEnabled || !sessionActive) return false;
        if (!remote.exists || !remote.document) return false;
        const remoteRevision = Number(remote.document.revision) || 0;
        if (remoteRevision <= Number(autoSyncRevision || 0)) return true;
        const local = localPayload();
        if (samePayload(local, remote.document)) {
          autoSyncRevision = remoteRevision;
          lastObservedSignature = syncFingerprint(local);
          return true;
        }
        if (autoSyncPending || syncFingerprint(local) !== lastObservedSignature) {
          if (lastSyncedDocument && typeof cloud.mergeDocuments === 'function') {
            await mergeAndPublishRemote(local, remote.document);
            return true;
          }
          await alignDeviceToCloudAutomatically();
          return false;
        }
        if (typeof options.replaceLocalDocument !== 'function' || !options.replaceLocalDocument(remote.document, { reason: 'cloud-realtime' })) {
          throw Object.assign(new Error('Data cloud baru diterima, tetapi perangkat gagal menerapkannya.'), { code: 'REMOTE_APPLY_FAILED' });
        }
        const applied = localPayload();
        if (!samePayload(applied, remote.document)) {
          throw Object.assign(new Error('Verifikasi penerapan data cloud ke perangkat tidak cocok.'), { code: 'REMOTE_VERIFY_FAILED' });
        }
        autoSyncRevision = remoteRevision;
        lastSyncedDocument = remote.document;
        lastObservedSignature = syncFingerprint(applied);
        syncStatus.textContent = 'Data terbaru dari perangkat lain berhasil diterapkan otomatis. Revisi cloud: ' + remoteRevision + '.';
        const notifyDevice = doc.defaultView && doc.defaultView.YUFA_NOTIFY_DEVICE;
        if (typeof notifyDevice === 'function') Promise.resolve(notifyDevice('YUFA Finance', 'Data akun Anda diperbarui dari perangkat lain.', 'yufa-cloud-update-' + remoteRevision)).catch(() => {});
        return true;
      } catch (error) {
        syncStatus.textContent = 'Pembaruan dari cloud tertunda. Data perangkat tetap dipertahankan; sistem akan mencoba kembali otomatis.';
        if (options.onError) options.onError(error);
        return false;
      } finally {
        remotePullBusy = false;
      }
    }
    async function mergeAndPublishRemote(localDocument, remoteDocument) {
      if (!lastSyncedDocument || typeof cloud.mergeDocuments !== 'function') {
        throw Object.assign(new Error('Common cloud baseline is unavailable; both snapshots must be preserved for review.'), { code: 'MERGE_BASE_REQUIRED' });
      }
      const merged = cloud.mergeDocuments(lastSyncedDocument, localDocument, remoteDocument, {
        localTimestamp: localDocument && localDocument.state && localDocument.state.meta && localDocument.state.meta.updatedAt,
        remoteTimestamp: remoteDocument && remoteDocument.updatedAt
      });
      if (merged.conflicts.length) {
        const archive = await persistAlignmentBackup(buildAlignmentBackup(localDocument, remoteDocument, null, 'conflict'));
        if (!archive || !archive.verified) throw Object.assign(new Error('Backup kedua versi gagal diverifikasi. Merge dibatalkan.'), { code: 'MERGE_ARCHIVE_FAILED' });
      }
      const result = await cloud.saveMyData({
        state: merged.document.state,
        reports: merged.document.reports,
        onboardingComplete: merged.document.onboardingComplete,
        expectedRevision: Number(remoteDocument.revision),
        baseDocument: remoteDocument
      });
      if (!result.ok || result.queued) {
        if (result.conflict) throw Object.assign(new Error('Cloud berubah lagi ketika merge berlangsung; percobaan sinkronisasi ulang dijadwalkan.'), { code: 'REVISION_CONFLICT' });
        throw Object.assign(new Error('Merge belum berhasil disimpan ke cloud.'), { code: 'MERGE_SAVE_FAILED' });
      }
      const verified = await cloud.fetchMyData();
      if (!verified.exists || !samePayload(merged.document, verified.document)) {
        throw Object.assign(new Error('Verifikasi snapshot hasil merge gagal. Kedua sumber tetap dicadangkan.'), { code: 'MERGE_VERIFY_FAILED' });
      }
      if (!samePayload(localPayload(), verified.document)) {
        if (typeof options.replaceLocalDocument !== 'function' || !options.replaceLocalDocument(verified.document, { reason: 'cloud-merge' })) {
          throw Object.assign(new Error('Cloud berhasil di-merge, tetapi perangkat belum dapat menerapkan snapshot hasil merge.'), { code: 'MERGE_LOCAL_APPLY_FAILED' });
        }
      }
      if (!samePayload(localPayload(), verified.document)) throw Object.assign(new Error('Verifikasi lokal setelah merge tidak cocok.'), { code: 'MERGE_LOCAL_VERIFY_FAILED' });
      autoSyncRevision = Number(verified.document.revision);
      lastSyncedDocument = verified.document;
      lastObservedSignature = syncFingerprint(localPayload());
      autoSyncPending = false;
      autoSyncRetryAttempt = 0;
      syncStatus.textContent = merged.conflicts.length
        ? 'Perubahan offline dan cloud berhasil digabung otomatis. Perubahan pada kolom yang sama mengikuti versi terbaru; kedua sumber sudah dicadangkan. Revisi cloud: ' + autoSyncRevision + '.'
        : 'Perubahan offline dan cloud berhasil digabung otomatis tanpa kehilangan perubahan independen. Revisi cloud: ' + autoSyncRevision + '.';
      return true;
    }
    function scheduleRemotePoll() {
      if (!autoSyncEnabled) return;
      if (remotePollTimer) clearTimeout(remotePollTimer);
      remotePollTimer = setTimeout(async () => {
        remotePollTimer = null;
        await pullRemoteSnapshot();
        scheduleRemotePoll();
      }, 5000);
    }
    async function startRemoteSync(sessionOverride) {
      if (!autoSyncEnabled) return;
      if (typeof cloud.subscribeMyDataChanges === 'function') {
        try {
          const stop = await cloud.subscribeMyDataChanges((event) => {
            if (!autoSyncEnabled || !event) return;
            if (event.type === 'STATUS') {
              if (event.status !== 'SUBSCRIBED') {
                syncStatus.textContent = 'Koneksi realtime sedang dipulihkan. Sinkronisasi tetap berjalan melalui pemeriksaan berkala.';
              }
              return;
            }
            scheduleRemotePull(180);
          }, sessionOverride);
          if (autoSyncEnabled) unsubscribeRemote = stop;
          else if (typeof stop === 'function') await stop();
        } catch (_) {
          syncStatus.textContent = 'Realtime belum tersambung. Sinkronisasi otomatis tetap berjalan melalui pemeriksaan berkala.';
        }
      }
      if (doc.defaultView) {
        remoteVisibilityHandler = () => {
          if (!doc.hidden) scheduleRemotePull(100);
        };
        remoteFocusHandler = () => scheduleRemotePull(100);
        remotePageShowHandler = () => scheduleRemotePull(100);
        doc.addEventListener('visibilitychange', remoteVisibilityHandler);
        doc.defaultView.addEventListener('focus', remoteFocusHandler);
        doc.defaultView.addEventListener('pageshow', remotePageShowHandler);
      }
      // Reconcile immediately after login/subscription setup; do not wait for
      // the first polling interval or a Realtime notification to arrive.
      scheduleRemotePull(0);
      scheduleRemotePoll();
    }
    async function enableAutoSync(sessionOverride) {
      if (typeof options.subscribeLocalChanges !== 'function') throw new Error('Local change subscription unavailable');
      syncStatus.textContent = 'Memeriksa kesesuaian data lokal dan cloud…';
      const remote = await cloud.fetchMyData(sessionOverride);
      const local = localPayload();
      if (remote.exists && !samePayload(local, remote.document)) {
        throw Object.assign(new Error('Local and cloud data differ'), { code: 'AUTO_SYNC_BASELINE_MISMATCH' });
      }
      autoSyncRevision = remote.exists ? remote.document.revision : 0;
      lastSyncedDocument = remote.exists ? remote.document : { state: local.state, reports: local.reports, onboardingComplete: local.onboardingComplete, revision: 0, updatedAt: null };
      lastObservedSignature = syncFingerprint(local);
      autoSyncEnabled = true;
      unsubscribeLocal = options.subscribeLocalChanges((latest, previous, context) => {
        if (!autoSyncEnabled || (context && String(context.reason || '').startsWith('cloud-'))) return;
        const current = localPayload();
        const signature = syncFingerprint(current);
        if (signature === lastObservedSignature) return;
        autoSyncRetryAttempt = 0;
        lastObservedSignature = signature;
        autoSyncPending = true;
        if (autoSyncTimer) clearTimeout(autoSyncTimer);
        autoSyncTimer = setTimeout(runAutoSync, 800);
      });
      if (onlineHandler && doc.defaultView) doc.defaultView.removeEventListener('online', onlineHandler);
      onlineHandler = async () => {
        try {
          const replay = await cloud.replayQueuedWrites(localPayload());
          if (replay && replay.conflict) { await alignDeviceToCloudAutomatically(); return; }
          if (replay && replay.replayed && Number.isInteger(replay.revision)) {
            autoSyncRevision = replay.revision;
            if (replay.document) {
              if (!samePayload(localPayload(), replay.document) && typeof options.replaceLocalDocument === 'function') {
                if (!options.replaceLocalDocument(replay.document, { reason: 'cloud-merge' })) throw new Error('Hasil merge cloud gagal diterapkan ke perangkat.');
              }
              if (!samePayload(localPayload(), replay.document)) throw new Error('Verifikasi hasil merge lokal gagal.');
              lastSyncedDocument = replay.document;
              lastObservedSignature = syncFingerprint(localPayload());
              autoSyncPending = false;
            }
          }
          if (autoSyncEnabled) {
            await pullRemoteSnapshot();
            if (autoSyncEnabled && autoSyncPending) {
            autoSyncRetryAttempt = 0;
            if (autoSyncTimer) clearTimeout(autoSyncTimer);
            runAutoSync();
          }
          } else if (replay && replay.replayed) syncStatus.textContent = 'Antrean offline berhasil dikirim. Revisi cloud: ' + replay.revision + '.';
        } catch (_) { syncStatus.textContent = 'Koneksi pulih, tetapi antrean belum terkirim. Data lokal tetap dipertahankan.'; }
      };
      if (doc.defaultView) doc.defaultView.addEventListener('online', onlineHandler);
      await startRemoteSync(sessionOverride);
      if (!remote.exists) {
        // A confirmed empty cloud baseline must be seeded once immediately.
        autoSyncPending = true;
        autoSyncTimer = setTimeout(runAutoSync, 0);
      }
      syncStatus.textContent = 'Auto Sync aktif. Hanya perubahan data yang bermakna akan dikirim saat aplikasi terbuka dan koneksi tersedia.';
    }
    async function reconcileAutoSyncRevisionConflict(attemptedSnapshot) {
      // A stale revision is not automatically a data conflict: another request
      // (or a response-lost retry) may already have saved the attempted snapshot.
      const remote = await cloud.fetchMyData();
      const currentLocal = localPayload();
      if (remote.exists && (samePayload(attemptedSnapshot, remote.document) || samePayload(currentLocal, remote.document))) {
        autoSyncRevision = Number(remote.document.revision);
        lastSyncedDocument = remote.document;
        lastObservedSignature = syncFingerprint(currentLocal);
        if (!samePayload(currentLocal, remote.document)) autoSyncPending = true;
        syncStatus.textContent = 'Revisi cloud berhasil diselaraskan. Auto Sync tetap aktif' + (autoSyncPending ? ' dan perubahan terbaru sedang antre.' : '.') + ' Revisi: ' + autoSyncRevision + '.';
        return true;
      }
      if (remote.exists && lastSyncedDocument) {
        await mergeAndPublishRemote(currentLocal, remote.document);
        return true;
      }
      return false;
    }
    async function runAutoSync() {
      autoSyncTimer = null;
      if (!autoSyncEnabled || !autoSyncPending || autoSyncBusy) return;
      autoSyncBusy = true;
      autoSyncPending = false;
      let attemptedSnapshot = null;
      try {
        const local = localPayload();
        attemptedSnapshot = local;
        const result = await cloud.saveMyData({ state: local.state, reports: local.reports, onboardingComplete: local.onboardingComplete, expectedRevision: autoSyncRevision, baseDocument: lastSyncedDocument });
        if (!result.ok) throw Object.assign(new Error('Auto Sync revision conflict'), { code: result.code || 'REVISION_CONFLICT' });
        if (Number.isInteger(Number(result.revision))) autoSyncRevision = Number(result.revision);
        if (!result.queued) lastSyncedDocument = { state: local.state, reports: local.reports, onboardingComplete: local.onboardingComplete, revision: autoSyncRevision, updatedAt: result.updatedAt || null };
        autoSyncRetryAttempt = 0;
        syncStatus.textContent = result.queued
          ? 'Perubahan tersimpan dalam antrean offline di perangkat ini. Akan dikirim setelah koneksi pulih.'
          : 'Auto Sync berhasil. Revisi cloud: ' + result.revision + '.';
      } catch (error) {
        if (error && (error.code === 'REVISION_CONFLICT' || error.code === 'AUTO_SYNC_BASELINE_MISMATCH')) {
          let reconciled = false;
          try { reconciled = await reconcileAutoSyncRevisionConflict(attemptedSnapshot); } catch (_) { /* Keep the original conflict state. */ }
          if (!reconciled) await alignDeviceToCloudAutomatically();
        } else {
          // Transient errors must not silently turn the user's switch off.
          autoSyncPending = true;
          autoSyncRetryAttempt += 1;
          const retryDelays = [1000, 2500, 5000, 10000];
          const retryDelay = retryDelays[autoSyncRetryAttempt - 1];
          if (retryDelay && autoSyncEnabled) {
            syncStatus.textContent = 'Auto Sync mengalami gangguan sementara. Data tetap tersimpan di perangkat; percobaan ulang otomatis ke-' + autoSyncRetryAttempt + ' dijadwalkan.';
            if (autoSyncTimer) clearTimeout(autoSyncTimer);
            autoSyncTimer = setTimeout(runAutoSync, retryDelay);
          } else {
            syncStatus.textContent = 'Auto Sync tetap aktif, tetapi pengiriman masih tertunda setelah beberapa percobaan. Data lokal aman; sistem akan mencoba lagi saat koneksi pulih atau ada perubahan berikutnya.';
          }
        }
      } finally {
        autoSyncBusy = false;
        if (autoSyncPending && autoSyncEnabled && !autoSyncTimer && autoSyncRetryAttempt === 0) {
          autoSyncTimer = setTimeout(runAutoSync, 300);
        }
      }
    }
    function downloadAlignmentBackup(serialized) {
      const view = doc.defaultView || {};
      const BlobCtor = view.Blob || (typeof Blob !== 'undefined' ? Blob : null);
      const URLApi = view.URL || (typeof URL !== 'undefined' ? URL : null);
      if (!BlobCtor || !URLApi || typeof URLApi.createObjectURL !== 'function') throw new Error('Fitur unduh cadangan tidak tersedia pada browser ini.');
      const blob = new BlobCtor([serialized], { type: 'application/json;charset=utf-8' });
      const url = URLApi.createObjectURL(blob);
      try {
        const anchor = el('a', { href: url, download: 'YUFA_Finance_Sync_Alignment_Backup_' + new Date().toISOString().replace(/[:.]/g, '-') + '.json' });
        anchor.hidden = true;
        (doc.body || container).appendChild(anchor);
        anchor.click();
        anchor.remove();
      } finally {
        const revoke = () => URLApi.revokeObjectURL(url);
        if (typeof view.setTimeout === 'function') view.setTimeout(revoke, 30000);
        else revoke();
      }
    }
    async function persistAlignmentBackup(serialized) {
      const view = doc.defaultView || {};
      const indexedDb = view.indexedDB || (typeof indexedDB !== 'undefined' ? indexedDB : null);
      if (!indexedDb || typeof indexedDb.open !== 'function') {
        throw Object.assign(new Error('Penyimpanan backup lokal tidak tersedia. Tidak ada data cloud yang diubah.'), { code: 'ALIGNMENT_BACKUP_UNAVAILABLE' });
      }
      const parsed = JSON.parse(serialized);
      const id = String(parsed.createdAt || new Date().toISOString()) + '-' + Date.now();
      const db = await new Promise((resolve, reject) => {
        const request = indexedDb.open('yufa-sync-alignment-backups', 1);
        request.onupgradeneeded = () => {
          const database = request.result;
          if (!database.objectStoreNames.contains('backups')) database.createObjectStore('backups', { keyPath: 'id' });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error('Tidak dapat membuka penyimpanan backup.'));
        request.onblocked = () => reject(new Error('Penyimpanan backup sedang digunakan tab lain.'));
      });
      try {
        await new Promise((resolve, reject) => {
          const transaction = db.transaction('backups', 'readwrite');
          transaction.objectStore('backups').put({ id, createdAt: parsed.createdAt, sourceOfTruth: parsed.sourceOfTruth || 'device', serialized });
          transaction.oncomplete = resolve;
          transaction.onerror = () => reject(transaction.error || new Error('Backup gagal disimpan.'));
          transaction.onabort = () => reject(transaction.error || new Error('Penyimpanan backup dibatalkan.'));
        });
        const saved = await new Promise((resolve, reject) => {
          const transaction = db.transaction('backups', 'readonly');
          const request = transaction.objectStore('backups').get(id);
          request.onsuccess = () => resolve(request.result || null);
          request.onerror = () => reject(request.error || new Error('Backup tidak dapat diverifikasi.'));
        });
        if (!saved || saved.serialized !== serialized || saved.sourceOfTruth !== (parsed.sourceOfTruth || 'device')) {
          throw new Error('Verifikasi backup lokal gagal. Tidak ada data cloud yang diubah.');
        }
        return { id, verified: true };
      } finally {
        db.close();
      }
    }

    function clearAlignmentRetry() {
      if (alignmentRetryTimer) clearTimeout(alignmentRetryTimer);
      alignmentRetryTimer = null;
      if (typeof alignmentRetryUnsubscribeLocal === 'function') alignmentRetryUnsubscribeLocal();
      alignmentRetryUnsubscribeLocal = null;
      if (alignmentRetryOnlineHandler && doc.defaultView) doc.defaultView.removeEventListener('online', alignmentRetryOnlineHandler);
      alignmentRetryOnlineHandler = null;
    }

    function armAlignmentRetry() {
      clearAlignmentRetry();
      const schedule = () => {
        if (alignmentRetryTimer) clearTimeout(alignmentRetryTimer);
        alignmentRetryTimer = setTimeout(() => {
          alignmentRetryTimer = null;
          if (alignmentBusy) { schedule(); return; }
          if (sessionActive) alignDeviceToCloudAutomatically();
        }, 900);
      };
      if (typeof options.subscribeLocalChanges === 'function') {
        alignmentRetryUnsubscribeLocal = options.subscribeLocalChanges((latest, previous, context) => {
          if (context && String(context.reason || '').startsWith('cloud-')) return;
          schedule();
        });
      }
      alignmentRetryOnlineHandler = schedule;
      if (doc.defaultView) doc.defaultView.addEventListener('online', alignmentRetryOnlineHandler);
    }

    async function restoreCloudToFreshDevice(localSnapshot, remoteSnapshot, pendingSnapshot, sessionOverride) {
      if (cloudRestoreBusy) return false;
      cloudRestoreBusy = true;
      try {
        if (!remoteSnapshot || !remoteSnapshot.exists || !remoteSnapshot.document ||
            typeof options.replaceLocalDocument !== 'function') {
          throw new Error('Cloud snapshot or local restore bridge is unavailable.');
        }
        syncStatus.textContent = 'Perangkat baru terdeteksi. Mencadangkan data lokal dan mengambil data akun dari cloud…';
        const backupJson = buildAlignmentBackup(localSnapshot, remoteSnapshot.document, pendingSnapshot, 'cloud');
        const backup = await persistAlignmentBackup(backupJson);
        if (!backup.verified) throw new Error('Cadangan sebelum pemulihan cloud belum terverifikasi.');
        if (!samePayload(localSnapshot, localPayload())) {
          throw Object.assign(new Error('Data lokal berubah saat cadangan dibuat. Pemulihan dibatalkan agar perubahan baru tidak tertimpa.'), { code: 'RESTORE_LOCAL_CHANGED' });
        }

        const latestRemote = await cloud.fetchMyData(sessionOverride);
        if (!latestRemote.exists ||
            Number(latestRemote.document.revision) !== Number(remoteSnapshot.document.revision) ||
            !samePayload(remoteSnapshot.document, latestRemote.document)) {
          throw Object.assign(new Error('Data cloud berubah saat proses pemulihan. Tidak ada data yang ditimpa; ulangi setelah data stabil.'), { code: 'RESTORE_CLOUD_CHANGED' });
        }
        const latestPending = typeof cloud.pendingWriteStatus === 'function' ? await cloud.pendingWriteStatus(sessionOverride) : null;
        if (stableJson(pendingSnapshot) !== stableJson(latestPending)) {
          throw Object.assign(new Error('Antrean sinkronisasi lokal berubah. Pemulihan ditunda agar antrean tidak hilang.'), { code: 'RESTORE_PENDING_CHANGED' });
        }
        if (latestPending) {
          if (typeof cloud.clearPendingWrite !== 'function') {
            throw Object.assign(new Error('Antrean offline tidak dapat diamankan untuk pemulihan cloud otomatis.'), { code: 'RESTORE_PENDING_UNSUPPORTED' });
          }
          await cloud.clearPendingWrite(sessionOverride);
        }

        const restored = options.replaceLocalDocument(latestRemote.document);
        if (!restored) throw new Error('Data cloud gagal diterapkan ke penyimpanan perangkat.');
        const localAfterRestore = localPayload();
        if (!samePayload(localAfterRestore, latestRemote.document)) {
          throw Object.assign(new Error('Verifikasi data setelah pemulihan tidak cocok. Cadangan lokal tetap dipertahankan.'), { code: 'RESTORE_VERIFY_FAILED' });
        }

        await enableAutoSync(sessionOverride);
        clearAlignmentRetry();
        syncStatus.textContent = 'Berhasil: data akun dari cloud sudah diterapkan ke perangkat ini, diverifikasi, dan sinkronisasi dua arah aktif. Revisi cloud: ' + autoSyncRevision + '.';
        return true;
      } finally {
        cloudRestoreBusy = false;
      }
    }

    async function alignDeviceToCloudAutomatically() {
      // A device/cloud mismatch is ambiguous: never assume this device is newer.
      // Preserve both snapshots locally and require an explicit user choice.
      if (alignmentBusy || !sessionActive) return false;
      alignmentBusy = true;
      clearAlignmentRetry();
      stopAutoSync('');
      syncStatus.textContent = 'Data perangkat berbeda dari cloud. Membuat cadangan aman tanpa menimpa salah satu versi…';
      try {
        const local = localPayload();
        const remote = await cloud.fetchMyData();
        const pending = typeof cloud.pendingWriteStatus === 'function' ? await cloud.pendingWriteStatus() : null;
        const backup = await persistAlignmentBackup(
          buildAlignmentBackup(local, remote.exists ? remote.document : null, pending, 'conflict')
        );
        if (!backup || !backup.verified) throw new Error('Cadangan konflik belum berhasil diverifikasi.');
        if (!samePayload(local, localPayload())) throw new Error('Data perangkat berubah saat cadangan dibuat. Tidak ada data cloud yang diubah.');
        syncStatus.textContent = 'Data perangkat dan cloud berbeda. Kedua versi sudah dicadangkan; tidak ada yang ditimpa. Pilih “Pulihkan data dari cloud” untuk memakai data cloud, atau “Backup data ke cloud” hanya jika perangkat ini memang versi terbaru.';
        // Both snapshots are backed up, but the financial source of truth is unresolved.
        // Keep the app shell gated until the user explicitly restores cloud or backs up
        // this device as authoritative; never present an empty local dashboard as ready.
        return false;
      } catch (error) {
        syncStatus.textContent = 'Konflik data belum terselesaikan. Tidak ada data cloud yang ditimpa. ' + (error && error.message ? error.message : 'Cadangan aman gagal dibuat.');
        if (options.onError) options.onError(error);
        return false;
      } finally {
        alignmentBusy = false;
      }
    }

    async function alignDeviceToCloud() {
      if (typeof options.getLocalDocument !== 'function') throw new Error('Local state bridge unavailable');
      if (autoSyncEnabled) stopAutoSync('Penyelarasan sumber utama dimulai.');
      const pending = typeof cloud.pendingWriteStatus === 'function' ? await cloud.pendingWriteStatus() : null;
      if (pending && typeof cloud.clearPendingWrite !== 'function') {
        syncStatus.textContent = 'Penyelarasan dihentikan: antrean offline ditemukan tetapi adapter tidak menyediakan penghapusan aman. Tidak ada data yang diubah.';
        return;
      }
      const remote = await cloud.fetchMyData();
      const local = localPayload();
      if (remote.exists && samePayload(local, remote.document) && !pending) {
        await enableAutoSync();
        syncStatus.textContent = 'Data perangkat dan cloud sudah sama. Auto Sync aktif.';
        return;
      }
      const backup = buildAlignmentBackup(local, remote.exists ? remote.document : null, pending);
      downloadAlignmentBackup(backup);
      const acknowledged = doc.defaultView.confirm('Cadangan JSON perangkat, cloud sebelumnya, dan antrean offline (jika ada) sudah diminta untuk diunduh. Simpan file tersebut terlebih dahulu. Setelah itu, antrean offline lama akan dibersihkan dan data cloud akun yang sedang masuk disamakan dengan data perangkat ini. Data perangkat tidak akan diubah. Lanjutkan?');
      if (!acknowledged) {
        syncStatus.textContent = 'Penyelarasan dibatalkan. Tidak ada data cloud yang diubah. Cadangan tetap tersedia jika unduhan berhasil.';
        return;
      }
      const snapshot = localPayload();
      if (!samePayload(snapshot, local)) throw Object.assign(new Error('Data perangkat berubah setelah cadangan dibuat. Tidak ada data cloud yang diubah. Buat cadangan baru lalu ulangi.'), { code: 'ALIGNMENT_LOCAL_CHANGED' });
      const latestRemote = await cloud.fetchMyData();
      const initialRevision = remote.exists ? Number(remote.document.revision) : 0;
      const latestRevision = latestRemote.exists ? Number(latestRemote.document.revision) : 0;
      if (initialRevision !== latestRevision || remote.exists !== latestRemote.exists) {
        throw Object.assign(new Error('Cloud berubah setelah cadangan dibuat. Tidak ada penimpaan. Buat cadangan baru lalu ulangi penyelarasan.'), { code: 'REVISION_CONFLICT' });
      }
      if (pending) await cloud.clearPendingWrite();
      syncStatus.textContent = 'Mengirim snapshot perangkat ke cloud…';
      const result = await cloud.saveMyData({ state: snapshot.state, reports: snapshot.reports, onboardingComplete: snapshot.onboardingComplete, expectedRevision: latestRevision });
      if (!result.ok || result.queued) {
        if (result.conflict) throw Object.assign(new Error('Cloud berubah setelah cadangan dibuat. Penyelarasan dibatalkan agar perubahan cloud terbaru tidak tertimpa. Buat cadangan baru lalu ulangi.'), { code: 'REVISION_CONFLICT' });
        throw Object.assign(new Error(result.queued ? 'Cloud masih offline; penyelarasan belum diverifikasi.' : 'Cloud menolak penyelarasan.'), { code: 'ALIGNMENT_SAVE_FAILED' });
      }
      const verified = await cloud.fetchMyData();
      if (!verified.exists || !samePayload(snapshot, verified.document)) throw Object.assign(new Error('Verifikasi cloud gagal. Data perangkat tetap aman; Auto Sync belum diaktifkan.'), { code: 'ALIGNMENT_VERIFY_FAILED' });
      const latestLocal = localPayload();
      if (!samePayload(latestLocal, verified.document)) throw Object.assign(new Error('Data lokal berubah ketika penyelarasan berlangsung. Cloud sudah menerima snapshot sebelumnya, tetapi Auto Sync belum diaktifkan. Ulangi penyelarasan agar versi terbaru dicadangkan dan disamakan.'), { code: 'ALIGNMENT_LOCAL_CHANGED' });
      await enableAutoSync();
      syncStatus.textContent = 'Berhasil. Cadangan dibuat, cloud sudah diverifikasi sama dengan perangkat, dan Auto Sync aktif. Revisi cloud: ' + autoSyncRevision + '.';
    }

    async function saveDeviceToCloud() {
      if (typeof options.getLocalDocument !== 'function') throw new Error('Local state bridge unavailable');
      // Do not interrupt Auto Sync when the user cancels the confirmation.
      if (!doc.defaultView.confirm('Backup data perangkat ini ke cloud akun yang sama? Jika cloud berisi data berbeda, data cloud akan diganti oleh snapshot perangkat ini.')) return;
      const resumeAutoSync = autoSyncEnabled;
      if (resumeAutoSync) stopAutoSync('Backup manual berlangsung. Auto Sync akan dilanjutkan setelah verifikasi.');
      try {
        while (autoSyncBusy) await new Promise((resolve) => setTimeout(resolve, 50));
        const local = localPayload();
        const pending = typeof cloud.pendingWriteStatus === 'function' ? await cloud.pendingWriteStatus() : null;
        if (pending) throw Object.assign(new Error('Masih ada antrean offline yang belum selesai. Sambungkan internet dan selesaikan sinkronisasi sebelum membuat backup manual.'), { code: 'BACKUP_PENDING_WRITE' });
        const remote = await cloud.fetchMyData();
        const backup = await persistAlignmentBackup(buildAlignmentBackup(local, remote.exists ? remote.document : null, null, 'device'));
        if (!backup || !backup.verified) throw Object.assign(new Error('Cadangan lokal belum berhasil diverifikasi. Cloud tidak diubah.'), { code: 'BACKUP_LOCAL_VERIFY_FAILED' });
        if (!samePayload(local, localPayload())) throw Object.assign(new Error('Data perangkat berubah saat backup disiapkan. Ulangi backup agar snapshot terbaru yang dikirim.'), { code: 'BACKUP_LOCAL_CHANGED' });
        const latestRemote = await cloud.fetchMyData();
        const expectedRevision = remote.exists ? Number(remote.document.revision) : 0;
        const latestRevision = latestRemote.exists ? Number(latestRemote.document.revision) : 0;
        if (remote.exists !== latestRemote.exists || expectedRevision !== latestRevision) throw Object.assign(new Error('Data cloud berubah selama proses backup. Tidak ada data cloud yang ditimpa. Ulangi backup.'), { code: 'REVISION_CONFLICT' });
        const result = await cloud.saveMyData({
          state: local.state,
          reports: local.reports,
          onboardingComplete: local.onboardingComplete,
          expectedRevision
        });
        if (!result.ok || result.queued) throw Object.assign(new Error(result.queued ? 'Cloud sedang offline. Backup lokal tetap tersimpan; data cloud belum diubah.' : 'Cloud menolak backup karena revisi berubah.'), { code: result.code || 'REVISION_CONFLICT' });
        const verified = await cloud.fetchMyData();
        if (!verified.exists || Number(verified.document.revision) !== Number(result.revision) || !samePayload(local, verified.document)) {
          throw Object.assign(new Error('Verifikasi backup cloud belum cocok. Cadangan lokal tetap tersimpan; pulihkan atau ulangi setelah memeriksa koneksi.'), { code: 'BACKUP_CLOUD_VERIFY_FAILED' });
        }
        if (!samePayload(local, localPayload())) throw Object.assign(new Error('Backup cloud berhasil, tetapi data perangkat berubah selama proses. Sinkronisasi otomatis belum dilanjutkan agar perubahan baru tidak tertimpa.'), { code: 'BACKUP_LOCAL_CHANGED' });
        // A device selected as the authoritative source may have had Auto Sync
        // disabled because its local snapshot differed from the previous cloud
        // baseline. Once the user explicitly backs up this verified snapshot,
        // always establish Auto Sync again so this device can publish later edits.
        await enableAutoSync();
        syncStatus.textContent = 'Backup berhasil diverifikasi di cloud. Auto Sync aktif kembali. Revisi: ' + verified.document.revision + '.';
      } catch (error) {
        if (resumeAutoSync) {
          try { await enableAutoSync(); }
          catch (_) { syncStatus.textContent = 'Backup belum tuntas. Auto Sync tetap nonaktif untuk melindungi data. Cadangan lokal yang sudah terverifikasi tetap dipertahankan.'; }
        }
        throw error;
      }
    }
    async function restoreCloudToDevice() {
      if (typeof options.replaceLocalDocument !== 'function') throw new Error('Local state bridge unavailable');
      const wasAutoSyncEnabled = autoSyncEnabled;
      if (wasAutoSyncEnabled) stopAutoSync('Auto Sync dihentikan sementara karena pemulihan data dimulai.');
      try {
        const remote = await cloud.fetchMyData();
        if (!remote.exists) { syncStatus.textContent = 'Belum ada backup di cloud untuk akun ini.'; if (wasAutoSyncEnabled) await enableAutoSync(); return; }
        const pending = typeof cloud.pendingWriteStatus === 'function' ? await cloud.pendingWriteStatus() : null;
        if (pending) throw Object.assign(new Error('Masih ada antrean offline pada perangkat ini. Selesaikan antrean terlebih dahulu agar pemulihan tidak menimpa perubahan yang belum terkirim.'), { code: 'RESTORE_PENDING_WRITE' });
        const local = localPayload();
        if (!doc.defaultView.confirm('Pulihkan backup dari cloud ke perangkat ini? Data lokal saat ini akan diganti. Sebelum pemulihan, sistem akan membuat cadangan lokal terverifikasi.')) { if (wasAutoSyncEnabled) await enableAutoSync(); return; }
        const backup = await persistAlignmentBackup(buildAlignmentBackup(local, remote.document, null, 'cloud'));
        if (!backup || !backup.verified) throw Object.assign(new Error('Cadangan data lokal belum terverifikasi. Pemulihan dibatalkan; data perangkat tidak diubah.'), { code: 'RESTORE_BACKUP_VERIFY_FAILED' });
        if (!samePayload(local, localPayload())) throw Object.assign(new Error('Data lokal berubah saat cadangan dibuat. Pemulihan dibatalkan.'), { code: 'RESTORE_LOCAL_CHANGED' });
        const latestRemote = await cloud.fetchMyData();
        if (!latestRemote.exists || Number(latestRemote.document.revision) !== Number(remote.document.revision) || !samePayload(remote.document, latestRemote.document)) {
          throw Object.assign(new Error('Backup cloud berubah saat proses berlangsung. Pemulihan dibatalkan agar tidak memakai snapshot yang kedaluwarsa.'), { code: 'REVISION_CONFLICT' });
        }
        if (!options.replaceLocalDocument(remote.document)) {
          throw Object.assign(new Error('Perangkat gagal menerapkan data cloud ke penyimpanan lokal. Data cloud tidak diubah; cadangan lokal terverifikasi tetap tersedia.'), { code: 'RESTORE_LOCAL_APPLY_FAILED' });
        }
        if (!samePayload(localPayload(), remote.document)) throw Object.assign(new Error('Data sudah diterapkan tetapi verifikasi lokal belum cocok. Jangan melakukan perubahan lanjutan sebelum memeriksa ulang.'), { code: 'RESTORE_LOCAL_VERIFY_FAILED' });
        await enableAutoSync();
        syncStatus.textContent = 'Backup cloud berhasil dipulihkan dan diverifikasi di perangkat ini. Auto Sync aktif. Revisi cloud: ' + remote.document.revision + '.';
      } catch (error) {
        if (wasAutoSyncEnabled && !autoSyncEnabled) {
          try { await enableAutoSync(); }
          catch (_) { syncStatus.textContent = 'Pemulihan belum tuntas. Auto Sync tetap nonaktif untuk melindungi data; cadangan lokal terverifikasi tetap tersedia.'; }
        }
        throw error;
      }
    }
    function renderSyncActions() {
      syncArea.replaceChildren();
      syncArea.hidden = !sessionActive || recoveryPending;
      const backupButton = syncButton('Backup data ke cloud', saveDeviceToCloud);
      backupButton.setAttribute('aria-label', 'Backup data perangkat ini ke cloud akun');
      const restoreButton = syncButton('Pulihkan data dari cloud', restoreCloudToDevice);
      restoreButton.setAttribute('aria-label', 'Pulihkan data dari cloud ke perangkat ini');
    }

    function stopDeviceSessionCheck() {
      if (deviceSessionCheckTimer) clearTimeout(deviceSessionCheckTimer);
      deviceSessionCheckTimer = null;
      if (deviceSessionCheckVisibilityHandler) doc.removeEventListener('visibilitychange', deviceSessionCheckVisibilityHandler);
      if (deviceSessionCheckFocusHandler && doc.defaultView) doc.defaultView.removeEventListener('focus', deviceSessionCheckFocusHandler);
      deviceSessionCheckVisibilityHandler = null;
      deviceSessionCheckFocusHandler = null;
    }
    async function runDeviceSessionCheck() {
      if (!sessionActive || recoveryPending || deviceSessionCheckBusy || doc.hidden || typeof cloud.registerCurrentDevice !== 'function') return;
      deviceSessionCheckBusy = true;
      try {
        const registration = await cloud.registerCurrentDevice(session);
        if (registration && registration.ok) return;
      } catch (error) {
        if (String(error && error.code || '') === 'DEVICE_SESSION_REVOKED') {
          stopDeviceSessionCheck();
          await refreshSession();
          return;
        }
        // A transient network failure must not erase local financial data or sign out another device.
        if (options.onError) options.onError(error);
      } finally {
        deviceSessionCheckBusy = false;
      }
    }
    function scheduleDeviceSessionCheck(delay) {
      if (!sessionActive || recoveryPending) return;
      if (deviceSessionCheckTimer) clearTimeout(deviceSessionCheckTimer);
      deviceSessionCheckTimer = setTimeout(async () => {
        deviceSessionCheckTimer = null;
        await runDeviceSessionCheck();
        if (sessionActive && !recoveryPending) scheduleDeviceSessionCheck(30000);
      }, Number.isFinite(delay) ? delay : 30000);
    }
    function startDeviceSessionCheck() {
      if (!doc.defaultView) return;
      if (!deviceSessionCheckVisibilityHandler) {
        deviceSessionCheckVisibilityHandler = () => {
          if (!doc.hidden) {
            runDeviceSessionCheck();
            scheduleDeviceSessionCheck(30000);
          }
        };
        deviceSessionCheckFocusHandler = () => {
          runDeviceSessionCheck();
          scheduleDeviceSessionCheck(30000);
        };
        doc.addEventListener('visibilitychange', deviceSessionCheckVisibilityHandler);
        doc.defaultView.addEventListener('focus', deviceSessionCheckFocusHandler);
      }
      scheduleDeviceSessionCheck(30000);
    }
    // Auth SDK may emit INITIAL_SESSION and SIGNED_IN close together. Serialize
    // hydration so device registration, cloud baseline reads, restore and app-shell
    // release cannot race over shared panel state or run duplicate restore flows.
    let refreshSessionQueue = Promise.resolve();
    function refreshSession(sessionOverride, hasSessionOverride) {
      const run = () => refreshSessionInternal(sessionOverride, hasSessionOverride);
      const task = refreshSessionQueue.then(run, run);
      refreshSessionQueue = task.catch(() => {});
      return task;
    }
    async function refreshSessionInternal(sessionOverride, hasSessionOverride) {
      try {
        // Supabase supplies the authoritative session with every auth event.
        // Use it directly instead of calling getSession() during auth-event recovery;
        // this avoids waiting on the same auth initialization/lock after a successful sign-in.
        const session = hasSessionOverride ? sessionOverride : await cloud.currentSession();
        const signedIn = !!session;
        const recoveryActive = signedIn && recoveryPending && mode === 'update-password';
        sessionActive = signedIn;
        form.hidden = signedIn && !recoveryActive;
        nav.hidden = signedIn && !recoveryActive;
        logout.hidden = !signedIn || recoveryActive;
        syncArea.hidden = !signedIn || recoveryActive;
        if (!signedIn) {
          stopDeviceSessionCheck();
          stopAutoSync('');
          clearAlignmentRetry();
          panel.appendChild(syncArea); panel.appendChild(syncStatus);
        }
        syncStatus.textContent = '';
        intro.textContent = recoveryActive ? 'Buat kata sandi baru untuk menyelesaikan pemulihan akun.' : signedIn ? 'Akun YUFA Finance terhubung. Sinkronisasi otomatis akan berjalan setelah data perangkat dan cloud cocok.' : (mode === 'login' ? 'Masuk menggunakan email dan kata sandi akun YUFA Finance.' : intro.textContent);
        let deviceSessionReady = false;
        if (signedIn && !recoveryActive && typeof cloud.registerCurrentDevice === 'function') {
          try {
            const registration = await cloud.registerCurrentDevice(session);
            deviceSessionReady = !!(registration && registration.ok);
          } catch (error) {
            if (options.onError) options.onError(error);
            if (String(error && error.code || '') === 'DEVICE_SESSION_REVOKED') {
              stopDeviceSessionCheck();
              try { await cloud.signOut(); } catch (_) {}
              sessionActive = false;
              form.hidden = false;
              nav.hidden = false;
              logout.hidden = true;
              syncArea.hidden = true;
              intro.textContent = 'Akses perangkat ini telah dicabut. Masuk kembali menggunakan email dan kata sandi untuk mendaftarkan sesi baru.';
              if (typeof options.onSessionChange === 'function') options.onSessionChange(false, null);
              return;
            }
            syncStatus.textContent = 'Mode lokal aktif. Sesi perangkat akan diverifikasi kembali saat koneksi tersedia; sinkronisasi cloud ditahan.';
          }
        }
        if (signedIn && !recoveryActive && deviceSessionReady) startDeviceSessionCheck();
        else stopDeviceSessionCheck();
        if (!deviceSessionReady && signedIn && !recoveryActive && doc.defaultView) {
          if (onlineHandler) doc.defaultView.removeEventListener('online', onlineHandler);
          onlineHandler = () => {
            doc.defaultView.removeEventListener('online', onlineHandler);
            onlineHandler = null;
            if (sessionActive) refreshSession();
          };
          doc.defaultView.addEventListener('online', onlineHandler, { once: true });
        }
        if (signedIn && !recoveryActive && !deviceSessionReady) {
          // Never leave cloud sync controls actionable when the database has not
          // registered this exact Auth session as an active device session.
          syncArea.hidden = true;
          syncStatus.hidden = false;
        }
        // Authenticated is not yet equivalent to ready for the financial app.
        // Keep the app shell/onboarding gated until the cloud baseline has been
        // reconciled and (for a fresh device) the remote snapshot is restored.
        // Do not reveal the app shell/onboarding until the account's cloud
        // baseline is reconciled. Signed-out and password-recovery states remain
        // immediately visible; a signed-in user is released only after hydration.
        if ((!signedIn || recoveryActive) && typeof options.onSessionChange === 'function') {
          options.onSessionChange(false, session || null);
        }
        let cloudBaselineReady = !!(signedIn && !recoveryActive && deviceSessionReady && autoSyncEnabled);
        if (signedIn && !recoveryActive && deviceSessionReady) {
          renderSyncActions();
          if (!autoSyncEnabled && !autoSyncBusy) {
            try {
              const remoteBaseline = await cloud.fetchMyData(session);
              const localBaseline = localPayload();
              const pendingBaseline = typeof cloud.pendingWriteStatus === 'function' ? await cloud.pendingWriteStatus(session) : null;
              if (pendingBaseline) {
                // A durable offline outbox is replayed before the app shell opens.
                // The current local snapshot is supplied so edits made after the
                // last queued write are included; the original common baseline is
                // retained by the outbox for a safe three-way merge.
                const replay = await cloud.replayQueuedWrites(localBaseline, session);
                if (replay && replay.conflict) {
                  cloudBaselineReady = await alignDeviceToCloudAutomatically();
                } else if (replay && replay.replayed && replay.document) {
                  if (!samePayload(localPayload(), replay.document) &&
                      (!options.replaceLocalDocument || !options.replaceLocalDocument(replay.document, { reason: 'cloud-merge' }))) {
                    throw Object.assign(new Error('Hasil antrean offline gagal diterapkan ke perangkat.'), { code: 'OUTBOX_LOCAL_APPLY_FAILED' });
                  }
                  if (!samePayload(localPayload(), replay.document)) throw Object.assign(new Error('Verifikasi penerapan antrean offline gagal.'), { code: 'OUTBOX_LOCAL_VERIFY_FAILED' });
                  await enableAutoSync(session);
                  syncStatus.textContent = replay.merged
                    ? 'Perubahan offline dan cloud berhasil digabung otomatis. Sinkronisasi dua arah aktif.'
                    : 'Antrean offline berhasil dikirim dan diverifikasi. Sinkronisasi dua arah aktif.';
                  cloudBaselineReady = true;
                } else {
                  syncStatus.textContent = 'Antrean offline masih menunggu koneksi atau verifikasi. Data lokal dan cloud tetap dipertahankan.';
                }
              } else if (remoteBaseline.exists && samePayload(localBaseline, remoteBaseline.document)) {
                await enableAutoSync(session);
                syncStatus.textContent = 'Sinkronisasi otomatis aktif. Data perangkat dan cloud sudah cocok.';
                cloudBaselineReady = true;
              } else if (!remoteBaseline.exists) {
                await enableAutoSync(session);
                syncStatus.textContent = 'Sinkronisasi otomatis aktif. Data perangkat dikirim sebagai data awal akun karena cloud masih kosong.';
                cloudBaselineReady = true;
              } else if (isPristineLocalDocument(localBaseline)) {
                cloudBaselineReady = await restoreCloudToFreshDevice(localBaseline, remoteBaseline, null, session);
              } else {
                cloudBaselineReady = await alignDeviceToCloudAutomatically();
              }
            } catch (error) {
              const detail = error && error.message ? ' ' + String(error.message) : '';
              syncStatus.textContent = 'Akun terhubung, tetapi pemulihan data cloud belum selesai.' + detail + ' Data lokal tidak dihapus; sistem akan mencoba kembali saat koneksi tersedia.';
              // If the saved session is restored while offline or behind a
              // captive/blocked network, retry baseline hydration on reconnect.
              // Do not overwrite a non-pristine local snapshot automatically.
              if (sessionActive && doc.defaultView && !autoSyncEnabled) {
                if (onlineHandler) doc.defaultView.removeEventListener('online', onlineHandler);
                onlineHandler = () => {
                  doc.defaultView.removeEventListener('online', onlineHandler);
                  onlineHandler = null;
                  if (sessionActive && !autoSyncEnabled) refreshSession();
                };
                doc.defaultView.addEventListener('online', onlineHandler, { once: true });
              }
            }
          }
        }
        if (signedIn && !recoveryActive && deviceSessionReady && cloudBaselineReady &&
            typeof options.onSessionChange === 'function') {
          options.onSessionChange(true, session || null);
        }
        else if (!status.textContent) say('Masuk untuk mengakses akun YUFA Finance.');
      } catch (error) { say('Status sesi belum dapat diperiksa.', true); if (options.onError) options.onError(error); }
    }
    container.replaceChildren(panel);
    render();
    unsubscribe = cloud.onAuthStateChange((change) => {
      if (change && change.event === 'PASSWORD_RECOVERY') {
        recoveryPending = true;
        mode = 'update-password';
        say('Tautan pemulihan diterima. Atur kata sandi baru untuk melanjutkan.');
        render();
      } else if (change && change.event === 'SIGNED_OUT') {
        recoveryPending = false;
      }
      // The session argument is already the current session. Pass it through
      // instead of calling getSession() again after SIGNED_IN / INITIAL_SESSION.
      Promise.resolve().then(() => refreshSession(change ? change.session : null, true));
    });
    return Object.freeze({
      refresh: refreshSession,
      signOut: () => cloud.signOut(),
      mountAccountTools(target) {
        if (!target) return false;
        target.replaceChildren();
        target.appendChild(syncArea); target.appendChild(syncStatus);

        const deviceSection = el('section', { className: 'mt-4 rounded-xl border border-yufa-border bg-yufa-surface p-3' });
        const deviceHeader = el('div', { className: 'flex items-center justify-between gap-2' });
        const deviceTitle = el('p', { className: 'text-xs font-bold text-yufa-primary' }, 'Perangkat yang login');
        const deviceRefresh = el('button', { type: 'button', className: 'yufa-dashboard-action' }, 'Perbarui');
        const deviceList = el('div', { className: 'mt-3 space-y-2', 'aria-live': 'polite' });
        deviceHeader.appendChild(deviceTitle);
        deviceHeader.appendChild(deviceRefresh);
        deviceSection.appendChild(deviceHeader);
        deviceSection.appendChild(el('p', { className: 'mt-1 text-[10px] text-yufa-secondary' }, 'Daftar browser dan perangkat yang pernah digunakan untuk masuk ke akun terverifikasi ini.'));
        deviceSection.appendChild(deviceList);
        const formatDeviceDate = (value) => value ? new Date(value).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
        const loadDeviceHistory = async () => {
          deviceRefresh.disabled = true;
          deviceList.replaceChildren(el('p', { className: 'text-[11px] text-yufa-secondary' }, 'Memuat daftar perangkat…'));
          try {
            if (!sessionActive || recoveryPending || typeof cloud.listMyDevices !== 'function') {
              deviceList.replaceChildren(el('p', { className: 'text-[11px] text-yufa-secondary' }, 'Daftar perangkat tersedia setelah akun terverifikasi dan login.'));
              return;
            }
            const devices = await cloud.listMyDevices();
            if (!devices.length) {
              deviceList.replaceChildren(el('p', { className: 'text-[11px] text-yufa-secondary' }, 'Belum ada riwayat perangkat. Perangkat ini akan tercatat setelah login terverifikasi.'));
              return;
            }
            deviceList.replaceChildren();
            devices.forEach((device) => {
              const card = el('div', { className: 'rounded-lg border border-yufa-border bg-yufa-elevated p-3' });
              const top = el('div', { className: 'flex items-start justify-between gap-2' });
              const title = el('p', { className: 'text-xs font-semibold text-yufa-primary' }, String(device.device_name || 'Perangkat tidak diketahui'));
              const marker = el('span', { className: 'text-[9px] font-bold text-yufa-emerald' }, device.is_current ? 'PERANGKAT INI' : String(device.device_type || 'PERANGKAT'));
              top.appendChild(title); top.appendChild(marker); card.appendChild(top);
              card.appendChild(el('p', { className: 'mt-1 text-[10px] text-yufa-secondary' }, String(device.device_type || '—') + ' · ' + String(device.browser || '—') + ' · ' + String(device.operating_system || '—')));
              card.appendChild(el('p', { className: 'mt-1 text-[10px] text-yufa-secondary' }, 'Pertama login: ' + formatDeviceDate(device.first_seen_at)));
              card.appendChild(el('p', { className: 'text-[10px] text-yufa-secondary' }, 'Terakhir aktif: ' + formatDeviceDate(device.last_seen_at)));
              const revoked = String(device.status || 'active') === 'revoked';
              card.appendChild(el('p', { className: 'mt-1 text-[10px] ' + (revoked ? 'text-yufa-danger' : 'text-yufa-emerald') }, revoked ? 'Status: logout/akses dicabut · login ulang diperlukan' : 'Status: aktif'));
              if (!revoked && typeof cloud.revokeDevice === 'function') {
                const revokeButton = el('button', { type: 'button', className: 'yufa-dashboard-action mt-2 w-full' }, device.is_current ? 'Keluar dari perangkat ini' : 'Keluarkan perangkat ini');
                revokeButton.addEventListener('click', async () => {
                  const confirmed = doc.defaultView && doc.defaultView.confirm
                    ? doc.defaultView.confirm('Cabut akses perangkat ini? Perangkat tersebut harus masuk kembali menggunakan email dan kata sandi. Data keuangan tidak akan dihapus.')
                    : false;
                  if (!confirmed) return;
                  revokeButton.disabled = true;
                  try {
                    await cloud.revokeDevice(device.device_id);
                    if (!device.is_current) await loadDeviceHistory();
                  } catch (error) {
                    revokeButton.disabled = false;
                    if (options.onError) options.onError(error);
                    deviceList.appendChild(el('p', { className: 'mt-2 text-[10px] text-yufa-danger', role: 'alert' }, 'Pencabutan perangkat gagal. Coba kembali setelah koneksi stabil.'));
                  }
                });
                card.appendChild(revokeButton);
              }
              if (revoked && typeof cloud.removeDeviceFromList === 'function') {
                const removeButton = el('button', { type: 'button', className: 'yufa-dashboard-action mt-2 w-full' }, 'Hapus dari daftar');
                removeButton.addEventListener('click', async () => {
                  const confirmed = doc.defaultView && doc.defaultView.confirm
                    ? doc.defaultView.confirm('Hapus perangkat ini dari daftar? Riwayat keamanan tetap disimpan, sesi yang dicabut tetap tidak berlaku, dan data keuangan tidak dihapus. Untuk menggunakan perangkat ini lagi, pengguna harus masuk kembali dengan email dan kata sandi.')
                    : false;
                  if (!confirmed) return;
                  removeButton.disabled = true;
                  try {
                    await cloud.removeDeviceFromList(device.device_id);
                    await loadDeviceHistory();
                  } catch (error) {
                    removeButton.disabled = false;
                    if (options.onError) options.onError(error);
                    deviceList.appendChild(el('p', { className: 'mt-2 text-[10px] text-yufa-danger', role: 'alert' }, 'Perangkat belum dapat dihapus dari daftar. Pastikan aksesnya sudah dicabut.'));
                  }
                });
                card.appendChild(removeButton);
              }
              deviceList.appendChild(card);
            });
          } catch (error) {
            deviceList.replaceChildren(el('p', { className: 'text-[11px] text-yufa-secondary' }, 'Riwayat perangkat belum dapat dimuat. Periksa koneksi dan konfigurasi tabel perangkat.'));
            if (options.onError) options.onError(error);
          } finally { deviceRefresh.disabled = false; }
        };
        deviceRefresh.addEventListener('click', loadDeviceHistory);
        target.appendChild(deviceSection);

        const pushSection = el('section', { className: 'mt-4 rounded-xl border border-yufa-border bg-yufa-surface p-3' });
        pushSection.appendChild(el('p', { className: 'text-xs font-bold text-yufa-primary' }, 'Notifikasi Agenda'));
        pushSection.appendChild(el('p', { className: 'mt-1 text-[10px] text-yufa-secondary' }, 'Aktifkan notifikasi pada perangkat ini agar pengingat agenda tetap diterima ketika YUFA Finance ditutup.'));
        pushSection.appendChild(el('p', { className: 'mt-1 text-[10px] text-yufa-secondary' }, 'iPhone/iPad: tambahkan YUFA Finance ke Layar Utama, buka dari ikon Home Screen, lalu izinkan notifikasi. Web Push memerlukan iOS/iPadOS 16.4 atau lebih baru.'));
        const pushStatus = el('p', { className: 'mt-2 text-[10px] text-yufa-secondary', role: 'status' }, '');
        const pushButton = el('button', { type: 'button', className: 'yufa-dashboard-action mt-2 w-full' }, 'Aktifkan notifikasi agenda & aktivitas antarperangkat');
        const view = doc.defaultView || (typeof window !== 'undefined' ? window : null);
        const vapidPublicKey = String(view?.YUFA_SUPABASE_CONFIG?.pushVapidPublicKey || '').trim();
        const pushAvailable = !!(view && view.navigator && view.navigator.serviceWorker && view.Notification && view.PushManager);
        const userAgent = String(view?.navigator?.userAgent || '');
        const isAppleMobile = /iPhone|iPad|iPod/i.test(userAgent) ||
          (view?.navigator?.platform === 'MacIntel' && Number(view?.navigator?.maxTouchPoints || 0) > 1);
        const isStandalone = !!(view?.navigator?.standalone ||
          view?.matchMedia?.('(display-mode: standalone)')?.matches);
        if (!pushAvailable) {
          pushButton.disabled = true;
          pushStatus.textContent = 'Browser atau perangkat ini belum mendukung Web Push.';
        } else if (isAppleMobile && !isStandalone) {
          pushButton.disabled = true;
          pushStatus.textContent = 'Buka menu Bagikan Safari, pilih Tambahkan ke Layar Utama, lalu buka YUFA Finance dari ikon Home Screen.';
        } else if (!vapidPublicKey) {
          pushButton.disabled = true;
          pushStatus.textContent = 'Konfigurasi push server belum selesai. Tombol akan aktif setelah konfigurasi administrator.';
        }
        const decodeVapidKey = (value) => {
          const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
          const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
          const binary = view.atob(padded);
          const key = Uint8Array.from(binary, (char) => char.charCodeAt(0));
          if (key.length !== 65 || key[0] !== 4) {
            throw Object.assign(new Error('Kunci publik Push server tidak valid. Administrator perlu memeriksa konfigurasi VAPID.'), { code: 'INVALID_VAPID_PUBLIC_KEY' });
          }
          return key;
        };
        const setPushTimer = typeof view.setTimeout === 'function' ? view.setTimeout.bind(view) : setTimeout;
        const clearPushTimer = typeof view.clearTimeout === 'function' ? view.clearTimeout.bind(view) : clearTimeout;
        const withPushTimeout = (promise, message, timeoutMs) => new Promise((resolve, reject) => {
          let settled = false;
          const timer = setPushTimer(() => {
            if (settled) return;
            settled = true;
            reject(Object.assign(new Error(message), { code: 'PUSH_STEP_TIMEOUT' }));
          }, timeoutMs);
          Promise.resolve(promise).then((value) => {
            if (settled) return;
            settled = true;
            clearPushTimer(timer);
            resolve(value);
          }, (error) => {
            if (settled) return;
            settled = true;
            clearPushTimer(timer);
            reject(error);
          });
        });
        let permissionRequestPending = false;
        pushButton.addEventListener('click', async () => {
          if (pushButton.disabled) return;
          pushButton.disabled = true;
          pushStatus.textContent = 'Memeriksa dukungan dan izin notifikasi…';
          try {
            let permission = view.Notification.permission;
            if (permission === 'denied') {
              throw new Error('Izin notifikasi ditolak. Ubah izin YUFA Finance melalui pengaturan situs/perangkat, lalu muat ulang aplikasi.');
            }
            if (permission !== 'granted') {
              if (permissionRequestPending) {
                throw new Error('Permintaan izin sebelumnya masih menunggu di browser. Selesaikan atau tutup dialog izin tersebut; jika macet, muat ulang halaman lalu coba lagi.');
              }
              // Call requestPermission synchronously inside the click gesture.
              const permissionPromise = view.Notification.requestPermission();
              permissionRequestPending = true;
              Promise.resolve(permissionPromise).then(
                () => { permissionRequestPending = false; },
                () => { permissionRequestPending = false; }
              );
              pushStatus.textContent = 'Menunggu keputusan izin browser (maksimal 30 detik)…';
              permission = await withPushTimeout(
                permissionPromise,
                'Permintaan izin browser belum selesai dalam 30 detik. Selesaikan/tutup dialog izin atau muat ulang halaman untuk mencoba kembali.',
                30000
              );
            }
            if (permission !== 'granted') throw new Error('Izin notifikasi belum diberikan pada perangkat ini.');

            pushStatus.textContent = 'Memastikan layanan latar belakang siap…';
            let registration = await withPushTimeout(
              view.navigator.serviceWorker.getRegistration(),
              'Pemeriksaan Service Worker melewati batas waktu 10 detik. Muat ulang aplikasi dan coba lagi.',
              10000
            );
            if (!registration) {
              registration = await withPushTimeout(
                view.navigator.serviceWorker.register('./service-worker.js', { scope: './', updateViaCache: 'none' }),
                'Pendaftaran Service Worker melewati batas waktu 15 detik. Periksa koneksi lalu coba lagi.',
                15000
              );
            }
            if (!registration || !registration.active) {
              registration = await withPushTimeout(
                view.navigator.serviceWorker.ready,
                'Service Worker belum aktif setelah 20 detik. Muat ulang aplikasi dan coba lagi.',
                20000
              );
            }
            if (!registration || !registration.pushManager) {
              throw new Error('Layanan Push perangkat belum tersedia. Pastikan aplikasi dibuka melalui HTTPS dan browser mendukung Web Push.');
            }

            pushStatus.textContent = 'Memverifikasi perangkat dan sesi akun…';
            if (typeof cloud.registerCurrentDevice === 'function') {
              const deviceResult = await withPushTimeout(
                cloud.registerCurrentDevice(),
                'Verifikasi perangkat melewati batas waktu 15 detik. Periksa koneksi lalu coba lagi.',
                15000
              );
              if (deviceResult && deviceResult.ok === false) {
                throw new Error('Perangkat belum dapat diverifikasi. Pastikan email akun sudah terverifikasi dan coba login ulang.');
              }
            }

            pushStatus.textContent = 'Memeriksa langganan Push perangkat…';
            let subscription = await withPushTimeout(
              registration.pushManager.getSubscription(),
              'Pemeriksaan langganan Push melewati batas waktu 10 detik.',
              10000
            );
            if (subscription && typeof cloud.getPushSubscriptionStatus === 'function') {
              pushStatus.textContent = 'Memastikan langganan Push masih aktif di server…';
              const serverStatus = await withPushTimeout(
                cloud.getPushSubscriptionStatus(subscription.endpoint),
                'Verifikasi status langganan Push melewati batas waktu 10 detik.',
                10000
              );
              if (serverStatus && serverStatus.exists && !serverStatus.active) {
                pushStatus.textContent = 'Langganan lama sudah tidak aktif. Memperbarui langganan perangkat…';
                const unsubscribed = await withPushTimeout(
                  subscription.unsubscribe(),
                  'Pelepasan langganan Push lama melewati batas waktu 10 detik.',
                  10000
                );
                if (!unsubscribed) {
                  throw Object.assign(new Error('Langganan Push lama tidak dapat diperbarui otomatis. Muat ulang aplikasi lalu coba lagi.'), { code: 'PUSH_UNSUBSCRIBE_FAILED' });
                }
                subscription = null;
              }
            }
            if (!subscription) {
              pushStatus.textContent = 'Mendaftarkan perangkat ke layanan Push…';
              subscription = await withPushTimeout(
                registration.pushManager.subscribe({
                  userVisibleOnly: true,
                  applicationServerKey: decodeVapidKey(vapidPublicKey)
                }),
                'Pendaftaran Push melewati batas waktu 20 detik. Periksa koneksi dan coba lagi.',
                20000
              );
            }
            if (!subscription || typeof subscription.toJSON !== 'function') {
              throw new Error('Browser tidak mengembalikan langganan Push yang valid.');
            }

            pushStatus.textContent = 'Menyimpan langganan secara aman ke akun…';
            await withPushTimeout(
              cloud.savePushSubscription(subscription.toJSON()),
              'Penyimpanan langganan ke server melewati batas waktu 15 detik. Coba lagi; langganan perangkat tidak dihapus.',
              15000
            );
            pushStatus.textContent = 'Notifikasi agenda dan aktivitas antarperangkat aktif pada perangkat ini.';
            pushButton.textContent = 'Perbarui langganan notifikasi agenda & aktivitas';
          } catch (error) {
            const message = String(error && error.message || 'Notifikasi belum dapat diaktifkan.');
            pushStatus.textContent = message;
            if (options.onError && error && error.code !== 'PUSH_STEP_TIMEOUT') options.onError(error);
          } finally {
            pushButton.disabled = false;
          }
        });
        pushSection.appendChild(pushButton);
        pushSection.appendChild(pushStatus);
        target.appendChild(pushSection);
        loadDeviceHistory();
        syncArea.hidden = !sessionActive || recoveryPending;
        syncStatus.hidden = !sessionActive || recoveryPending;
        return true;
      },
      async mountAdminTools(target) {
        if (!target) return false;
        target.replaceChildren();
        target.hidden = true;
        if (!sessionActive || recoveryPending || typeof cloud.getAdminOverview !== 'function') return false;
        try {
          const overview = await cloud.getAdminOverview();
          if (!sessionActive || recoveryPending) return false;
          const adminSession = await cloud.currentSession();
          const ownerCanMinimize = String(adminSession?.user?.email || '').trim().toLowerCase() === 'yusrulfalahh@gmail.com';
          const wrap = el('div', { className: 'space-y-3' });
          const head = el('div', { className: 'flex items-start justify-between gap-3 flex-wrap' });
          const titleWrap = el('div', {});
          titleWrap.appendChild(el('p', { className: 'text-sm font-extrabold text-yufa-primary' }, 'YUFA Admin Center'));
          titleWrap.appendChild(el('p', { className: 'text-[11px] text-yufa-secondary mt-1' }, 'Akses pengelola terverifikasi · pemantauan akun platform'));
          head.appendChild(titleWrap);
          const refresh = el('button', { type: 'button', className: 'yufa-dashboard-action' }, 'Perbarui');
          refresh.addEventListener('click', async () => { refresh.disabled = true; await this.mountAdminTools(target); });
          let collapse = null;
          if (ownerCanMinimize) {
            collapse = el('button', { type: 'button', className: 'yufa-dashboard-action', 'aria-label': 'Minimalkan YUFA Admin Center', 'aria-expanded': 'true' }, '⌃');
            head.appendChild(collapse);
          }
          head.appendChild(refresh);
          wrap.appendChild(head);

          const stats = el('div', { className: 'grid grid-cols-2 sm:grid-cols-3 gap-2' });
          [
            ['Total akun', overview.total_users],
            ['Email terverifikasi', overview.confirmed_users],
            ['Akun dengan cloud', overview.users_with_cloud_data]
          ].forEach(([label, value]) => {
            const card = el('div', { className: 'rounded-xl border border-yufa-border bg-yufa-elevated p-3' });
            card.appendChild(el('p', { className: 'text-[10px] text-yufa-secondary' }, label));
            card.appendChild(el('p', { className: 'mt-1 text-xl font-extrabold text-yufa-primary' }, String(Number(value) || 0)));
            stats.appendChild(card);
          });
          wrap.appendChild(stats);
          wrap.appendChild(el('p', { className: 'text-[10px] text-yufa-secondary' },
            'Privasi: dashboard tidak menampilkan kata sandi atau rincian keuangan pribadi pengguna. Ringkasan keuangan individual hanya dapat dibuka melalui alur dukungan dengan persetujuan pemilik data.'));

          const tableWrap = el('div', { className: 'overflow-x-auto rounded-xl border border-yufa-border' });
          const table = el('table', { className: 'w-full text-left text-[11px]' });
          const thead = el('thead', { className: 'bg-yufa-elevated text-yufa-secondary' });
          const headerRow = el('tr', {});
          ['Email akun', 'Verifikasi', 'Cloud', 'Terdaftar', 'Login terakhir', 'Status', 'Terakhir dilihat'].forEach((label) => headerRow.appendChild(el('th', { className: 'p-2 font-semibold whitespace-nowrap' }, label)));
          thead.appendChild(headerRow); table.appendChild(thead);
          const tbody = el('tbody', {});
          (overview.users || []).forEach((user) => {
            const tr = el('tr', { className: 'border-t border-yufa-border' });
            const date = (value) => value ? new Date(value).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
            [
              user.email || '—',
              user.email_confirmed_at ? 'Terverifikasi' : 'Belum',
              user.has_cloud_data ? 'Aktif' : 'Belum ada',
              date(user.created_at),
              date(user.last_sign_in_at),
              user.is_online ? 'Online' : 'Offline',
              date(user.last_seen_at || user.last_sign_in_at)
            ].forEach((value, index) => {
              const presenceClass = index === 5
                ? (user.is_online ? ' text-yufa-emerald font-bold' : ' text-yufa-secondary')
                : ' text-yufa-primary';
              tr.appendChild(el('td', { className: 'p-2 whitespace-nowrap' + presenceClass }, String(value)));
            });
            tbody.appendChild(tr);
          });
          table.appendChild(tbody); tableWrap.appendChild(table); wrap.appendChild(tableWrap);
          const generated = overview.generated_at ? new Date(overview.generated_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
          wrap.appendChild(el('p', { className: 'text-[10px] text-yufa-secondary' }, 'Data diperbarui: ' + generated));
          if (ownerCanMinimize && collapse) {
            const collapseKey = 'yufa-admin-center-minimized:yusrulfalahh@gmail.com';
            const applyAdminMinimized = (minimized) => {
              Array.from(wrap.children).slice(1).forEach(child => { child.hidden = minimized; });
              collapse.textContent = minimized ? '⌄' : '⌃';
              collapse.setAttribute('aria-expanded', minimized ? 'false' : 'true');
              collapse.setAttribute('aria-label', minimized ? 'Perluas YUFA Admin Center' : 'Minimalkan YUFA Admin Center');
              collapse.title = minimized ? 'Perluas' : 'Minimalkan';
            };
            let adminMinimized = false;
            try { adminMinimized = doc.defaultView.localStorage.getItem(collapseKey) === 'true'; } catch (_) {}
            collapse.addEventListener('click', () => {
              adminMinimized = !adminMinimized;
              try { doc.defaultView.localStorage.setItem(collapseKey, String(adminMinimized)); } catch (_) {}
              applyAdminMinimized(adminMinimized);
            });
            applyAdminMinimized(adminMinimized);
          }
          target.appendChild(wrap);
          target.hidden = false;
          return true;
        } catch (error) {
          target.replaceChildren();
          if (String(error && error.code || '') === 'ADMIN_ACCESS_DENIED') { target.hidden = true; return false; }
          target.appendChild(el('p', { className: 'text-xs text-yufa-secondary', role: 'status' }, 'Admin Center belum dapat dimuat. Sistem akan mencoba lagi saat koneksi pulih.'));
          const retry = el('button', { type: 'button', className: 'yufa-dashboard-action mt-2' }, 'Coba muat Admin Center lagi');
          retry.addEventListener('click', async () => { retry.disabled = true; await this.mountAdminTools(target); });
          target.appendChild(retry); target.hidden = false; return false;
        }
      },
      destroy() { stopDeviceSessionCheck(); stopAutoSync(''); clearAlignmentRetry(); if (typeof unsubscribe === 'function') unsubscribe(); container.replaceChildren(); }
    });
  }
  return Object.freeze({ mount, syncFingerprint, buildAlignmentBackup, isPristineLocalDocument });
});

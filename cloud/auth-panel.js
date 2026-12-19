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
  function syncFingerprint(payload, normalizeForComparison) {
    const comparable = typeof normalizeForComparison === 'function'
      ? normalizeForComparison(payload)
      : payload;
    const state = comparable && comparable.state && typeof comparable.state === 'object'
      ? JSON.parse(JSON.stringify(comparable.state)) : comparable && comparable.state;
    if (state && state.meta && typeof state.meta === 'object') {
      delete state.meta.updatedAt;
      delete state.meta.lastSavedAt;
      delete state.meta.lastOpenedAt;
      // Schema/app versions describe the writer, not the financial payload.
      delete state.meta.schemaVersion;
      delete state.meta.appVersion;
    }
    if (state && state.ui && typeof state.ui === 'object') {
      delete state.ui.activePage;
      delete state.ui.sidebarCollapsed;
    }
    if (state && state.settings && typeof state.settings === 'object') {
      // Notification, sound and haptics follow the permission of each device.
      // They must never make a valid cross-device cloud snapshot fail verification.
      delete state.settings.notificationsEnabled;
      delete state.settings.soundEnabled;
      delete state.settings.hapticEnabled;
    }
    return stableJson({
      state,
      reports: comparable && comparable.reports,
      onboardingComplete: comparable && comparable.onboardingComplete
    });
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
    const collections = ['wallets', 'transactions', 'budgets', 'bills', 'debts', 'dreams', 'customCategories'];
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

  function mergeLocalFirstSnapshot(baseDocument, localDocument, remoteDocument, mergeDocuments) {
    if (!localDocument || !remoteDocument) throw new TypeError('Device and cloud snapshots are required.');
    if (syncFingerprint(localDocument) === syncFingerprint(remoteDocument)) {
      return { document: remoteDocument, conflicts: [], winner: 'same' };
    }
    if (!baseDocument || typeof mergeDocuments !== 'function') {
      const error = new Error('Perangkat belum memiliki baseline bersama untuk konflik ini. Snapshot lokal dipertahankan dan tidak ditimpa.');
      error.code = 'SYNC_BASELINE_REQUIRED';
      throw error;
    }
    const result = mergeDocuments(baseDocument, localDocument, remoteDocument);
    if (!result || !result.document) {
      const error = new Error('Penggabungan tiga arah gagal. Snapshot lokal dipertahankan.');
      error.code = 'SYNC_MERGE_FAILED';
      throw error;
    }
    return result;
  }

  function mount(container, cloud, options) {
    options = options || {};
    const doc = options.document || (container && container.ownerDocument) || (typeof document !== 'undefined' ? document : null);
    const pageOrigin = doc && doc.defaultView && doc.defaultView.location ? doc.defaultView.location.origin : '';
    const DEVELOPER_WHATSAPP_NUMBER = '6285168168331';
    const defaultAuthRedirect = /^https?:\/\//i.test(pageOrigin) ? pageOrigin : undefined;
    if (!container || !doc || typeof doc.createElement !== 'function') throw new TypeError('A DOM container is required.');
    ['signUp', 'signIn', 'requestPasswordReset', 'updatePassword', 'signOut', 'currentSession', 'getAccountApprovalStatus', 'onAuthStateChange'].forEach((name) => {
      if (!cloud || typeof cloud[name] !== 'function') throw new TypeError('Cloud adapter method missing: ' + name);
    });

    let mode = 'login';
    let busy = false;
    let sessionActive = false;
    let activeSession = null;
    let recoveryPending = false;
    let approvalGateVisible = false;
    // Initial empty-baseline permission is issued and consumed by the database.
    // It survives email confirmation, but only a verified user with an active device session can use it.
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
    let offlineStatusHandler = null;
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
    let adminMountSequence = 0;
    const ADMIN_OVERVIEW_TIMEOUT_MS = 12000;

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
    const googleArea = el('div', { className: 'yufa-auth-google-area' });
    const googleDivider = el('div', { className: 'yufa-auth-divider', 'aria-hidden': 'true' }, 'atau');
    const googleButton = el('button', { type: 'button', className: 'yufa-auth-google' });
    googleButton.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.1 5.6l6.2 5.2C36.9 35.4 44 30 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg><span>Masuk dengan Google</span>';
    googleArea.appendChild(googleDivider);
    googleArea.appendChild(googleButton);
    const fields = el('div', { className: 'yufa-auth-fields' });
    const submit = el('button', { type: 'submit' }, 'Masuk');
    const sessionActions = el('div', { className: 'yufa-auth-session-actions' });
    const retryCloudButton = el('button', { type: 'button', className: 'yufa-auth-session-primary', 'aria-live': 'polite' }, 'Masuk');
    retryCloudButton.hidden = true;
    const logout = el('button', { type: 'button', className: 'yufa-auth-session-secondary' }, 'Keluar');
    logout.hidden = true;
    sessionActions.appendChild(retryCloudButton);
    sessionActions.appendChild(logout);
    const approvalGate = el('section', { className: 'mt-4 rounded-2xl border border-yufa-border bg-yufa-surface p-4' });
    approvalGate.hidden = true;
    const syncArea = el('div', { className: 'yufa-cloud-sync-actions' });
    const syncStatus = el('p', { className: 'yufa-auth-status', role: 'status', 'aria-live': 'polite' });
    syncArea.hidden = true;
    form.appendChild(fields);
    form.appendChild(submit);
    panel.appendChild(heading);
    panel.appendChild(intro);
    panel.appendChild(status);
    panel.appendChild(approvalGate);
    panel.appendChild(form);
    panel.appendChild(googleArea);
    panel.appendChild(nav);
    panel.appendChild(syncArea);
    panel.appendChild(syncStatus);
    panel.appendChild(sessionActions);

    function say(message, isError) {
      status.textContent = message || '';
      status.setAttribute('data-state', isError ? 'error' : 'info');
    }
    function hideApprovalGate() {
      approvalGateVisible = false;
      approvalGate.hidden = true;
      approvalGate.replaceChildren();
    }
    function renderApprovalGate(approval, session, error) {
      approvalGateVisible = true;
      stopDeviceSessionCheck();
      stopAutoSync('');
      clearAlignmentRetry();
      sessionActive = false;
      form.hidden = true;
      googleArea.hidden = true;
      nav.hidden = true;
      syncArea.hidden = true;
      syncStatus.hidden = true;
      logout.hidden = !session;
      retryCloudButton.hidden = !session;
      retryCloudButton.textContent = 'Periksa status persetujuan';
      approvalGate.hidden = false;
      approvalGate.replaceChildren();
      const data = approval || {};
      const account = session && session.user ? session.user : {};
      const statusValue = error ? 'unavailable' : String(data.status || 'pending_email_verification');
      const statusLabels = {
        pending_email_verification: 'Menunggu verifikasi email',
        pending_developer_approval: 'Menunggu persetujuan pengembang',
        approved: 'Disetujui',
        rejected: 'Ditolak',
        suspended: 'Ditangguhkan',
        unavailable: 'Status belum dapat diverifikasi'
      };
      const displayName = String(data.name || account.user_metadata?.full_name || account.user_metadata?.name || '—');
      const email = String(data.email || account.email || '—');
      const userId = String(data.user_id || account.id || '—');
      const title = statusValue === 'pending_developer_approval'
        ? 'Email berhasil diverifikasi'
        : statusValue === 'pending_email_verification'
          ? 'Verifikasi email diperlukan'
          : statusValue === 'rejected'
            ? 'Permohonan akun ditolak'
            : statusValue === 'suspended'
              ? 'Akun sedang ditangguhkan'
              : 'Akses akun belum dapat dibuka';
      approvalGate.appendChild(el('h3', { className: 'text-base font-extrabold text-yufa-primary' }, title));
      const description = statusValue === 'pending_developer_approval'
        ? 'Akun Anda sudah terverifikasi. Silakan ajukan persetujuan melalui WhatsApp. Akses aplikasi akan terbuka setelah pengembang menyetujui akun melalui YUFA Admin Center.'
        : statusValue === 'pending_email_verification'
          ? 'Periksa email pendaftaran dan selesaikan verifikasi melalui tautan dari Supabase. Fitur utama belum dapat digunakan sebelum email terverifikasi.'
          : statusValue === 'rejected'
            ? 'Permohonan akses akun ini telah ditolak. Hubungi pengembang melalui kanal dukungan untuk meminta penjelasan.'
            : statusValue === 'suspended'
              ? 'Akses akun ini sedang ditangguhkan oleh pengembang. Data akun tidak dihapus karena penangguhan bukan penghapusan akun.'
              : 'Status persetujuan akun belum dapat diverifikasi dari server. Akses fitur utama tetap dikunci sampai pemeriksaan berhasil.';
      approvalGate.appendChild(el('p', { className: 'mt-2 text-xs leading-relaxed text-yufa-secondary' }, description));
      const details = el('dl', { className: 'mt-4 grid gap-2 rounded-xl bg-yufa-elevated p-3 text-xs' });
      [
        ['Nama', displayName],
        ['Email', email],
        ['ID Akun', userId],
        ['Status Email', data.email_verified === true ? 'Sudah terverifikasi' : 'Belum terverifikasi'],
        ['Status Akun', statusLabels[statusValue] || statusValue]
      ].forEach(([label, value]) => {
        const row = el('div', { className: 'grid grid-cols-[110px_minmax(0,1fr)] gap-2' });
        row.appendChild(el('dt', { className: 'text-yufa-secondary' }, label));
        row.appendChild(el('dd', { className: 'break-all font-semibold text-yufa-primary' }, value));
        details.appendChild(row);
      });
      approvalGate.appendChild(details);
      if (statusValue === 'pending_developer_approval') {
        const message = [
          'Halo Admin YUFA Finance, saya telah menyelesaikan pendaftaran dan verifikasi email.',
          '',
          'Informasi akun:',
          'Nama: ' + displayName,
          'Email: ' + email,
          'ID Akun: ' + userId,
          'Status Email: Sudah Terverifikasi',
          'Status Akun: Menunggu Persetujuan Pengembang',
          '',
          'Mohon pemeriksaan dan persetujuan akun saya agar dapat mulai menggunakan YUFA Finance.',
          '',
          'Terima kasih.'
        ].join('\n');
        const whatsappUrl = 'https://wa.me/' + DEVELOPER_WHATSAPP_NUMBER + '?text=' + encodeURIComponent(message);
        approvalGate.appendChild(el('a', {
          href: whatsappUrl,
          target: '_blank',
          rel: 'noopener noreferrer',
          className: 'yufa-auth-whatsapp-button mt-4 inline-flex w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-bold'
        }, 'Ajukan persetujuan melalui WhatsApp'));
      } else if (statusValue === 'pending_email_verification' && email !== '—' && typeof cloud.resendSignupConfirmation === 'function') {
        const resend = button('Kirim ulang email verifikasi', async () => {
          resend.disabled = true;
          try {
            await cloud.resendSignupConfirmation({ email, redirectTo: options.emailRedirectTo || defaultAuthRedirect });
            say('Permintaan pengiriman ulang email verifikasi diterima. Periksa kotak masuk dan folder spam.');
          } catch (resendError) {
            say('Email verifikasi belum dapat dikirim: ' + String(resendError && resendError.message || 'coba kembali.'), true);
          } finally { resend.disabled = false; }
        });
        resend.className = 'yufa-dashboard-action mt-4 w-full';
        approvalGate.appendChild(resend);
      } else if (statusValue === 'rejected' || statusValue === 'suspended') {
        const supportMessage = [
          'Halo Admin YUFA Finance, saya ingin menanyakan status akun saya.',
          'Nama: ' + displayName,
          'Email: ' + email,
          'ID Akun: ' + userId,
          'Status Akun: ' + statusLabels[statusValue]
        ].join('\n');
        approvalGate.appendChild(el('a', {
          href: 'https://wa.me/' + DEVELOPER_WHATSAPP_NUMBER + '?text=' + encodeURIComponent(supportMessage),
          target: '_blank',
          rel: 'noopener noreferrer',
          className: 'mt-4 inline-flex w-full items-center justify-center rounded-xl border border-yufa-border px-4 py-3 text-sm font-semibold text-yufa-primary'
        }, 'Hubungi pengembang'));
      }
      if (error) {
        approvalGate.appendChild(el('p', { className: 'mt-3 text-[11px] text-yufa-danger', role: 'alert' },
          'Pemeriksaan gagal: ' + String(error.message || 'server belum dapat dihubungi.')));
      }
    }

    function button(label, action) {
      const b = el('button', { type: 'button' }, label);
      b.addEventListener('click', action);
      return b;
    }
    function isDefinitiveInvalidSessionError(error) {
      const parts = [];
      let current = error;
      let depth = 0;
      while (current && depth < 4) {
        parts.push(String(current.code || ''), String(current.message || ''));
        current = current.cause;
        depth += 1;
      }
      const detail = parts.join(' ').toLowerCase();
      // Network failures must keep the existing session and the resume action intact.
      if (/network|fetch|offline|timeout|timed out|connection|dns|socket|load failed|temporarily unavailable/.test(detail)) return false;
      return /auth_required|auth_session_required|auth_session_user_mismatch|auth_session_refresh_unavailable|auth_session_persistence_failed|invalid[_ -]?grant|jwt expired|refresh[_ -]?token.*(not found|invalid|expired|revoked)|(not found|invalid|expired|revoked).*refresh[_ -]?token|session.*(expired|invalid|revoked|not found)|(expired|invalid|revoked).*session/.test(detail);
    }
    function showCredentialLogin(message) {
      stopDeviceSessionCheck();
      stopAutoSync('');
      clearAlignmentRetry();
      activeSession = null;
      sessionActive = false;
      recoveryPending = false;
      mode = 'login';
      hideApprovalGate();
      form.hidden = false;
      googleArea.hidden = mode !== 'login';
      nav.hidden = false;
      retryCloudButton.hidden = true;
      retryCloudButton.textContent = 'Masuk';
      logout.hidden = true;
      syncArea.hidden = true;
      syncStatus.hidden = true;
      render();
      intro.textContent = 'Sesi akun tidak lagi valid. Masuk dengan email dan kata sandi untuk melanjutkan.';
      say(message || 'Sesi akun perlu diverifikasi ulang. Silakan masuk menggunakan email dan kata sandi.', true);
      if (typeof options.onSessionChange === 'function') options.onSessionChange(false, null);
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
      googleButton.disabled = value;
      Array.from(nav.children).forEach((b) => { b.disabled = value; });
      logout.disabled = value;
      retryCloudButton.disabled = value;
      Array.from(syncArea.querySelectorAll('button')).forEach((b) => { b.disabled = value; });
    }
    function render() {
      fields.replaceChildren();
      nav.replaceChildren();
      submit.hidden = false;
      const displayName = mode === 'signup' ? input('Nama lengkap', 'name', 'text', 'name') : null;
      const email = mode === 'update-password' ? null : input('Email', 'email', 'email', 'email');
      if (email && mode === 'signup') {
        const emailHint = el('small', { className: 'yufa-auth-hint' }, 'Gunakan email aktif. Verifikasi email hanya diperlukan satu kali saat membuat akun baru.');
        email.parentNode.appendChild(emailHint);
        email.setAttribute('inputmode', 'email');
      }
      let password = null;
      let confirmPassword = null;
      if (mode !== 'reset') password = input('Kata sandi', 'password', 'password', mode === 'login' ? 'current-password' : 'new-password', (mode === 'signup' || mode === 'update-password') ? 8 : 0);
      if (password && (mode === 'signup' || mode === 'update-password')) {
        const passwordHint = el('small', { className: 'yufa-auth-hint' }, 'Kata sandi minimal 8 karakter. Tidak ada persyaratan tambahan untuk huruf besar, huruf kecil, angka, atau simbol.');
        password.parentNode.parentNode.appendChild(passwordHint);
      }
      if (mode === 'update-password') confirmPassword = input('Konfirmasi kata sandi baru', 'confirmPassword', 'password', 'new-password', 8);
      googleArea.hidden = mode !== 'login';
      submit.textContent = mode === 'login' ? 'Masuk' : mode === 'signup' ? 'Buat akun' : mode === 'update-password' ? 'Simpan kata sandi baru' : 'Kirim tautan reset';
      if (mode === 'login') {
        nav.appendChild(button('Buat akun', () => { mode = 'signup'; say(''); render(); }));
        nav.appendChild(button('Lupa kata sandi?', () => { mode = 'reset'; say(''); render(); }));
        intro.textContent = 'Masuk menggunakan email dan kata sandi, atau akun Google Anda.';
      } else if (mode === 'signup') {
        nav.appendChild(button('Sudah punya akun? Masuk', () => { mode = 'login'; say(''); render(); }));
        intro.textContent = 'Pendaftaran terbuka untuk siapa pun. Masukkan nama, email aktif, dan kata sandi; verifikasi email diperlukan sebelum mengajukan persetujuan akun.';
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
        const nameValue = displayName ? String(displayName.value || '').trim() : '';
        if ((mode === 'signup' && !nameValue) || (mode !== 'update-password' && !address) || (mode !== 'reset' && !secret)) { say('Lengkapi nama, email, dan kata sandi yang diperlukan.', true); return; }
        if ((mode === 'signup' || mode === 'update-password') && secret.length < 8) { say('Kata sandi baru minimal 8 karakter.', true); return; }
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
            const result = await cloud.signUp({ email: address, password: secret, displayName: nameValue, redirectTo: options.emailRedirectTo || defaultAuthRedirect });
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
          } else if (mode === 'reset' && errorCode === 'PASSWORD_RESET_RATE_LIMIT') {
            say('Pengiriman tautan reset dibatasi sementara karena terlalu banyak permintaan. Tunggu beberapa menit, lalu coba kembali.', true);
          } else if (mode === 'reset' && errorCode === 'PASSWORD_RESET_NETWORK_FAILED') {
            say('Permintaan reset belum dapat terhubung ke layanan autentikasi. Periksa koneksi internet dan coba kembali.', true);
          } else {
            say(mode === 'update-password' ? 'Kata sandi baru belum berhasil disimpan. Periksa koneksi lalu coba lagi.' : 'Permintaan reset belum berhasil: ' + String(error && error.message || 'coba lagi nanti.'), true);
          }
          if (options.onError) options.onError(error);
        } finally { setBusy(false); }
      };
    }
    googleButton.addEventListener('click', async () => {
      if (busy) return;
      if (typeof cloud.signInWithGoogle !== 'function') {
        say('Login Google belum tersedia. Silakan masuk dengan email dan kata sandi.', true);
        return;
      }
      setBusy(true);
      googleButton.setAttribute('aria-busy', 'true');
      const label = googleButton.querySelector('span');
      const originalLabel = label ? label.textContent : '';
      if (label) label.textContent = 'Menghubungkan ke Google…';
      const spinner = el('span', { className: 'yufa-auth-spinner', 'aria-hidden': 'true' });
      googleButton.appendChild(spinner);
      say('Mengalihkan ke Google untuk masuk dengan aman…');
      try {
        const loc = doc.defaultView && doc.defaultView.location;
        const redirectTo = loc && /^https?:\/\//i.test(loc.origin)
          ? loc.origin + loc.pathname : defaultAuthRedirect;
        await cloud.signInWithGoogle({ redirectTo });
        // Browser normally redirects to Google here; if it returns, keep waiting state briefly.
        say('Mengalihkan ke Google… Jika halaman tidak berpindah, coba lagi atau masuk dengan email.');
      } catch (error) {
        say(String(error && error.message || 'Login Google belum berhasil. Silakan masuk dengan email dan kata sandi.'), true);
        if (options.onError) options.onError(error);
      } finally {
        spinner.remove();
        if (label) label.textContent = originalLabel;
        googleButton.removeAttribute('aria-busy');
        setBusy(false);
      }
    });
    logout.addEventListener('click', async () => {
      if (busy) return;
      setBusy(true);
      try { await cloud.signOut(); say('Kamu sudah keluar dari akun.'); }
      catch (error) { say('Belum berhasil keluar. Coba lagi.', true); if (options.onError) options.onError(error); }
      finally { setBusy(false); await refreshSession(); }
    });
    retryCloudButton.addEventListener('click', async () => {
      if (busy) return;
      setBusy(true);
      retryCloudButton.hidden = false;
      retryCloudButton.textContent = 'Memuat…';
      syncStatus.hidden = false;
      syncStatus.textContent = 'Memverifikasi sesi akun dan memulihkan data cloud…';
      try {
        const retrySession = activeSession && activeSession.user && activeSession.user.id
          ? activeSession
          : await cloud.currentSession();
        if (!retrySession || !retrySession.user || !retrySession.user.id) {
          showCredentialLogin('Sesi akun sudah berakhir. Masuk kembali menggunakan email dan kata sandi untuk melanjutkan.');
          return;
        }
        if (typeof cloud.refreshCurrentSession !== 'function') {
          throw Object.assign(new Error('Fitur pembaruan sesi akun belum tersedia. Silakan masuk kembali.'), {
            code: 'AUTH_SESSION_REFRESH_UNAVAILABLE'
          });
        }
        // Clear partial listeners/baseline, refresh the persisted Auth token,
        // then reuse the serialized Cloud-First hydration and verification path.
        stopAutoSync('');
        const refreshedSession = await cloud.refreshCurrentSession(retrySession.user.id);
        if (!refreshedSession || !refreshedSession.user ||
            refreshedSession.user.id !== retrySession.user.id) {
          throw Object.assign(new Error('Sesi baru tidak cocok dengan akun yang sedang terhubung.'), {
            code: 'AUTH_SESSION_USER_MISMATCH'
          });
        }
        activeSession = refreshedSession;
        await refreshSession(refreshedSession, true);
        if (!retryCloudButton.hidden && !syncStatus.textContent) {
          syncStatus.textContent = 'Pemulihan belum selesai. Periksa koneksi lalu tekan Masuk untuk mencoba kembali.';
        }
      } catch (error) {
        let invalidSession = isDefinitiveInvalidSessionError(error);
        if (!invalidSession && typeof cloud.currentSession === 'function') {
          try {
            const persistedSession = await cloud.currentSession();
            invalidSession = !persistedSession || !persistedSession.user || !persistedSession.user.id;
          } catch (sessionCheckError) {
            invalidSession = isDefinitiveInvalidSessionError(sessionCheckError);
          }
        }
        if (invalidSession) {
          showCredentialLogin('Sesi akun sudah kedaluwarsa atau tidak valid. Silakan masuk menggunakan email dan kata sandi.');
          return;
        }
        const code = String(error && error.code || 'AUTH_SESSION_REFRESH_FAILED');
        const detail = String(error && error.message || 'Periksa koneksi lalu coba kembali.');
        intro.textContent = 'Akun masih terhubung. Tekan Masuk untuk mengulang verifikasi sesi dan pemulihan data cloud.';
        syncStatus.textContent = 'Pemulihan belum berhasil pada tahap auth/session [' + code + ']. ' + detail +
          ' Sesi tidak dikeluarkan dan data cloud tidak diubah.';
        retryCloudButton.hidden = false;
        if (options.onError) options.onError(error);
      } finally {
        retryCloudButton.textContent = approvalGateVisible ? 'Periksa status persetujuan' : 'Masuk';
        setBusy(false);
      }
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
    function samePayload(a, b) {
      const normalizer = typeof options.normalizeSyncDocument === 'function'
        ? options.normalizeSyncDocument
        : null;
      return syncFingerprint(a, normalizer) === syncFingerprint(b, normalizer);
    }
    function localPayload() {
      if (typeof options.getLocalDocument !== 'function') throw new Error('Local state bridge unavailable');
      return options.getLocalDocument();
    }
    function publishCloudSyncMetadata() {
      const view = doc && doc.defaultView;
      if (!view) return;
      view.YUFA_CLOUD_REVISION = Number.isInteger(autoSyncRevision) ? autoSyncRevision : null;
      view.YUFA_CLOUD_SYNC_PENDING = !!(autoSyncPending || autoSyncBusy);
    }
    function dispatchAutoSyncCompletion(outcome) {
      const view = doc && doc.defaultView;
      if (!view || typeof view.dispatchEvent !== 'function' || typeof view.CustomEvent !== 'function') return;
      try {
        view.dispatchEvent(new view.CustomEvent('yufa:cloud-sync-complete', {
          detail: {
            ok: outcome && outcome.ok === true,
            revision: Number.isInteger(autoSyncRevision) ? autoSyncRevision : null,
            conflict: !!(outcome && outcome.conflict),
            code: String(outcome && outcome.code || '').slice(0, 80)
          }
        }));
      } catch (_) {}
    }
    function setCloudConnectionState(connected) {
      const view = doc && doc.defaultView;
      if (!view) return;
      view.YUFA_CLOUD_CONNECTED = connected === true;
      publishCloudSyncMetadata();
      try { if (typeof view.Event === 'function') view.dispatchEvent(new view.Event('yufa:cloud-connection-state')); } catch (_) {}
    }
    function isConfirmedCloudNetworkFailure(error) {
      let current = error;
      let depth = 0;
      while (current && depth < 4) {
        const code = String(current.code || '').toUpperCase();
        const name = String(current.name || '');
        const message = String(current.message || '').toLowerCase();
        if (/NETWORK|FETCH_FAILED|TIMEOUT|CONNECTION_FAILED/.test(code)) return true;
        if (name === 'TimeoutError' || name === 'AbortError') return true;
        if (/failed to fetch|load failed|networkerror|network request failed|connection (?:refused|reset|closed)|dns|socket|timed? out|timeout|offline|internet disconnected/.test(message)) return true;
        current = current.cause;
        depth += 1;
      }
      return false;
    }
    function stopAutoSync(message) {
      autoSyncEnabled = false;
      setCloudConnectionState(false);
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
      if (offlineStatusHandler && doc.defaultView) doc.defaultView.removeEventListener('offline', offlineStatusHandler);
      offlineStatusHandler = null;
      if (remoteVisibilityHandler) doc.removeEventListener('visibilitychange', remoteVisibilityHandler);
      if (remoteFocusHandler && doc.defaultView) doc.defaultView.removeEventListener('focus', remoteFocusHandler);
      if (remotePageShowHandler && doc.defaultView) doc.defaultView.removeEventListener('pageshow', remotePageShowHandler);
      remoteVisibilityHandler = null;
      remoteFocusHandler = null;
      remotePageShowHandler = null;
      onlineHandler = null;
      autoSyncRevision = null;
      publishCloudSyncMetadata();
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
      // Use the authenticated cloud read as the connectivity probe. navigator.onLine
      // is advisory only and unreliable in some Safari/iOS PWA states.
      if (autoSyncBusy) {
        scheduleRemotePull(900);
        return false;
      }
      if (autoSyncPending) {
        if (!autoSyncTimer) autoSyncTimer = setTimeout(runAutoSync, 100);
        return false;
      }
      remotePullBusy = true;
      try {
        const remote = await cloud.fetchMyData(activeSession || undefined);
        if (!autoSyncEnabled || !sessionActive) return false;
        if (!remote.exists || !remote.document) return false;
        const remoteRevision = Number(remote.document.revision) || 0;
        if (remoteRevision <= Number(autoSyncRevision || 0)) { setCloudConnectionState(true); return true; }
        const localBeforeMerge = localPayload();
        const reconciliation = mergeLocalFirstSnapshot(
          lastSyncedDocument, localBeforeMerge, remote.document, cloud.mergeDocuments
        );
        if (!samePayload(localBeforeMerge, reconciliation.document)) {
          if (typeof options.replaceLocalDocument !== 'function' ||
              !options.replaceLocalDocument(reconciliation.document, { reason: 'cloud-merge-realtime' })) {
            throw Object.assign(new Error('Hasil penggabungan lokal-cloud gagal diterapkan ke perangkat.'), { code: 'REMOTE_MERGE_APPLY_FAILED' });
          }
        }
        const applied = localPayload();
        if (!samePayload(applied, reconciliation.document)) {
          throw Object.assign(new Error('Verifikasi hasil penggabungan lokal-cloud gagal.'), { code: 'REMOTE_MERGE_VERIFY_FAILED' });
        }
        autoSyncRevision = remoteRevision;
        publishCloudSyncMetadata();
        lastSyncedDocument = remote.document;
        lastObservedSignature = syncFingerprint(applied);
        autoSyncPending = !samePayload(applied, remote.document);
        syncStatus.textContent = autoSyncPending
          ? 'Perubahan lokal dipertahankan saat menerima revisi cloud ' + remoteRevision + '. Perubahan gabungan sedang disinkronkan.'
          : 'Data perangkat dan cloud cocok pada revisi ' + remoteRevision + '.';
        setCloudConnectionState(true);
        if (autoSyncPending && !autoSyncTimer) autoSyncTimer = setTimeout(runAutoSync, 100);
        return true;
      } catch (error) {
        if (isConfirmedCloudNetworkFailure(error)) {
          setCloudConnectionState(false);
          syncStatus.textContent = 'Koneksi ke cloud gagal diverifikasi melalui request jaringan. Fitur perubahan dikunci sampai koneksi pulih.';
        } else {
          // A transient auth, HTTP, or validation error is not proof of lost internet.
          if (autoSyncEnabled && sessionActive) setCloudConnectionState(true);
          const code = String(error && error.code || 'CLOUD_READ_FAILED');
          syncStatus.textContent = 'Pemeriksaan snapshot cloud gagal [' + code + ']. Status koneksi terakhir yang telah diverifikasi dipertahankan; pemeriksaan berikutnya akan mencoba kembali.';
        }
        if (options.onError) options.onError(error);
        return false;
      } finally {
        remotePullBusy = false;
      }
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
    async function enableAutoSync(sessionOverride, requirements = {}) {
      setCloudConnectionState(false);
      if (typeof options.subscribeLocalChanges !== 'function') throw new Error('Local change subscription unavailable');
      // The authenticated snapshot request below is the source of truth for reachability.
      syncStatus.textContent = 'Menghubungkan data akun langsung ke cloud…';
      const remote = await cloud.fetchMyData(sessionOverride);
      if (requirements.requireExistingCloud === true && !remote.exists) {
        throw Object.assign(new Error('Snapshot cloud hilang saat aktivasi sinkronisasi. Perangkat tetap terkunci dan tidak mengunggah data lokal.'), {
          code: 'CLOUD_BASELINE_DISAPPEARED'
        });
      }
      let local = localPayload();
      if (remote.exists && !samePayload(local, remote.document)) {
        const baseDocument = requirements.baseDocument || lastSyncedDocument;
        let reconciliation = null;
        if (baseDocument) {
          reconciliation = mergeLocalFirstSnapshot(baseDocument, local, remote.document, cloud.mergeDocuments);
        } else if (isPristineLocalDocument(local)) {
          reconciliation = { document: remote.document };
        } else {
          const error = new Error('Perangkat ini berisi data keuangan lokal yang berbeda dari cloud dan belum memiliki baseline bersama. Data lokal dipertahankan; sinkronisasi ditahan.');
          error.code = 'SYNC_BASELINE_REQUIRED';
          throw error;
        }
        if (!samePayload(local, reconciliation.document)) {
          if (typeof options.replaceLocalDocument !== 'function' ||
              !options.replaceLocalDocument(reconciliation.document, { reason: 'cloud-merge-session-race' })) {
            throw Object.assign(new Error('Hasil rekonsiliasi gagal diterapkan ke perangkat.'), { code: 'CLOUD_HYDRATION_REQUIRED' });
          }
        }
        local = localPayload();
        if (!samePayload(local, reconciliation.document)) {
          throw Object.assign(new Error('Verifikasi rekonsiliasi gagal; data lokal tidak dianggap tersinkron.'), { code: 'CLOUD_HYDRATION_VERIFY_FAILED' });
        }
        autoSyncPending = !samePayload(local, remote.document);
      }
      autoSyncRevision = remote.exists ? remote.document.revision : 0;
      publishCloudSyncMetadata();
      lastSyncedDocument = remote.exists ? remote.document : {
        state: local.state, reports: local.reports, onboardingComplete: local.onboardingComplete,
        revision: 0, updatedAt: null
      };
      lastObservedSignature = syncFingerprint(local);
      autoSyncEnabled = true;
      unsubscribeLocal = options.subscribeLocalChanges((latest, previous, context) => {
        if (!autoSyncEnabled || (context && String(context.reason || '').startsWith('cloud-'))) return;
        const current = localPayload();
        const signature = syncFingerprint(current);
        if (signature === lastObservedSignature) return;
        lastObservedSignature = signature;
        autoSyncPending = true;
        publishCloudSyncMetadata();
        if (autoSyncTimer) clearTimeout(autoSyncTimer);
        autoSyncTimer = setTimeout(runAutoSync, 100);
      });
      if (onlineHandler && doc.defaultView) doc.defaultView.removeEventListener('online', onlineHandler);
      onlineHandler = () => scheduleRemotePull(0);
      if (doc.defaultView) {
        doc.defaultView.addEventListener('online', onlineHandler);
        if (offlineStatusHandler) doc.defaultView.removeEventListener('offline', offlineStatusHandler);
        offlineStatusHandler = () => {
          // Verify the real Cloud endpoint; do not trust a possibly stale iOS offline event.
          syncStatus.textContent = 'Memverifikasi koneksi cloud…';
          scheduleRemotePull(0);
        };
        doc.defaultView.addEventListener('offline', offlineStatusHandler);
      }
      await startRemoteSync(sessionOverride);
      if (remote.exists) setCloudConnectionState(true);
      if (!remote.exists) {
        autoSyncPending = true;
        const seeded = await runAutoSync();
        if (!seeded) {
          stopAutoSync('Pembuatan baseline cloud belum berhasil. Aplikasi tetap terkunci.');
          throw Object.assign(new Error('Baseline awal akun belum berhasil disimpan dan diverifikasi di cloud.'), { code: 'CLOUD_BOOTSTRAP_FAILED' });
        }
      }
      if (autoSyncPending) {
        autoSyncTimer = setTimeout(runAutoSync, 100);
        syncStatus.textContent = 'Data lokal dipertahankan. Perubahan gabungan menunggu konfirmasi penyimpanan cloud.';
      } else {
        syncStatus.textContent = 'Terhubung ke cloud. Perubahan yang dikonfirmasi disinkronkan ke akun ini.';
      }
    }
    async function reconcileAutoSyncRevisionConflict() {
      const remote = await cloud.fetchMyData(activeSession || undefined);
      if (!remote.exists || !remote.document) return false;
      const localBeforeMerge = localPayload();
      const reconciliation = mergeLocalFirstSnapshot(
        lastSyncedDocument, localBeforeMerge, remote.document, cloud.mergeDocuments
      );
      if (!samePayload(localBeforeMerge, reconciliation.document)) {
        if (typeof options.replaceLocalDocument !== 'function' ||
            !options.replaceLocalDocument(reconciliation.document, { reason: 'cloud-merge-revision-conflict' })) {
          throw Object.assign(new Error('Hasil penggabungan konflik gagal diterapkan; perubahan lokal tetap dipertahankan.'), { code: 'CLOUD_CONFLICT_MERGE_APPLY_FAILED' });
        }
      }
      const applied = localPayload();
      if (!samePayload(applied, reconciliation.document)) throw Object.assign(new Error('Verifikasi penggabungan konflik gagal; snapshot lokal tidak diganti dengan cloud.'), { code: 'CLOUD_CONFLICT_MERGE_VERIFY_FAILED' });
      autoSyncRevision = Number(remote.document.revision) || 0;
      publishCloudSyncMetadata();
      lastSyncedDocument = remote.document;
      lastObservedSignature = syncFingerprint(applied);
      autoSyncPending = !samePayload(applied, remote.document);
      autoSyncRetryAttempt = 0;
      syncStatus.textContent = autoSyncPending
        ? 'Konflik revisi diselesaikan dengan perangkat lokal sebagai pemenang. Perubahan gabungan menunggu konfirmasi cloud.'
        : 'Revisi cloud ' + autoSyncRevision + ' sudah cocok dengan perangkat.';
      return true;
    }
    async function runAutoSync() {
      autoSyncTimer = null;
      if (!autoSyncEnabled || !autoSyncPending || autoSyncBusy) return;
      autoSyncBusy = true;
      autoSyncPending = false;
      publishCloudSyncMetadata();
      let syncOutcome = { ok: false, code: 'CLOUD_SAVE_FAILED' };
      try {
        // saveMyData performs bounded RPC and readback verification; its result
        // is more reliable than navigator.onLine for detecting an actual outage.
        const local = localPayload();
        const result = await cloud.saveMyData({
          state: local.state, reports: local.reports,
          onboardingComplete: local.onboardingComplete,
          expectedRevision: autoSyncRevision,
          baseDocument: lastSyncedDocument
        });
        if (!result.ok || result.queued) {
          if (result.conflict) {
            const reconciled = await reconcileAutoSyncRevisionConflict();
            if (!reconciled) {
              syncOutcome = { ok: false, conflict: true, code: 'REVISION_CONFLICT' };
              return false;
            }
            if (autoSyncPending) {
              const mergedLocal = localPayload();
              const retry = await cloud.saveMyData({
                state: mergedLocal.state, reports: mergedLocal.reports,
                onboardingComplete: mergedLocal.onboardingComplete,
                expectedRevision: autoSyncRevision,
                baseDocument: lastSyncedDocument
              });
              if (!retry.ok || retry.queued) {
                autoSyncPending = true;
                throw Object.assign(new Error('Perubahan lokal hasil penggabungan belum dikonfirmasi cloud; data perangkat tetap dipertahankan.'), {
                  code: retry.code || 'REVISION_CONFLICT_RETRY_FAILED'
                });
              }
              autoSyncRevision = Number(retry.revision);
              lastSyncedDocument = {
                state: mergedLocal.state, reports: mergedLocal.reports,
                onboardingComplete: mergedLocal.onboardingComplete,
                revision: autoSyncRevision, updatedAt: retry.updatedAt || null
              };
              lastObservedSignature = syncFingerprint(mergedLocal);
              autoSyncPending = !samePayload(localPayload(), mergedLocal);
            }
            syncOutcome = { ok: !autoSyncPending, conflict: true, code: 'REVISION_CONFLICT_RECONCILED' };
            return !autoSyncPending;
          }
          throw Object.assign(new Error('Cloud menolak penyimpanan. Perubahan perangkat dibatalkan.'), { code: result.code || 'CLOUD_SAVE_FAILED' });
        }
        autoSyncRevision = Number(result.revision);
        publishCloudSyncMetadata();
        lastSyncedDocument = {
          state: local.state, reports: local.reports,
          onboardingComplete: local.onboardingComplete,
          revision: autoSyncRevision, updatedAt: result.updatedAt || null
        };
        lastObservedSignature = syncFingerprint(local);
        autoSyncRetryAttempt = 0;
        syncStatus.textContent = 'Perubahan berhasil disimpan dan dikonfirmasi oleh cloud. Revisi: ' + autoSyncRevision + '.';
        setCloudConnectionState(true);
        syncOutcome = { ok: true };
        return true;
      } catch (error) {
        const localAfterFailure = localPayload();
        autoSyncPending = !!(autoSyncEnabled && sessionActive &&
          (!lastSyncedDocument || !samePayload(localAfterFailure, lastSyncedDocument)));
        autoSyncRetryAttempt = Math.min(10, autoSyncRetryAttempt + 1);
        publishCloudSyncMetadata();
        syncOutcome = { ok: false, code: String(error && error.code || 'CLOUD_SAVE_FAILED') };
        if (isConfirmedCloudNetworkFailure(error)) {
          setCloudConnectionState(false);
          syncStatus.textContent = 'Cloud belum dapat dijangkau. Perubahan lokal tetap dipertahankan dan menunggu sinkronisasi ulang saat koneksi pulih.';
        } else {
          if (autoSyncEnabled && sessionActive) setCloudConnectionState(true);
          syncStatus.textContent = 'Cloud belum mengonfirmasi penyimpanan. Perubahan lokal tetap dipertahankan; sinkronisasi akan mencoba kembali.';
        }
        if (options.onError) options.onError(error);
        return false;
      } finally {
        autoSyncBusy = false;
        publishCloudSyncMetadata();
        dispatchAutoSyncCompletion(syncOutcome);
        if (autoSyncEnabled && sessionActive && autoSyncPending && !autoSyncTimer) {
          const delay = Math.min(30000, 1000 * Math.pow(2, Math.min(autoSyncRetryAttempt, 5)));
          autoSyncTimer = setTimeout(runAutoSync, delay);
        }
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
    function renderSyncActions() {
      syncArea.replaceChildren();
      syncArea.hidden = !sessionActive || recoveryPending;
      syncStatus.hidden = false;
      syncStatus.textContent = 'Data akun dikelola langsung oleh cloud. Status koneksi mengikuti request cloud yang berhasil diverifikasi.';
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
        const approval = await cloud.getAccountApprovalStatus(activeSession);
        if (approval.status !== 'approved') {
          renderApprovalGate(approval, activeSession, null);
          if (typeof options.onSessionChange === 'function') options.onSessionChange(false, activeSession);
          return;
        }
        const registration = await cloud.registerCurrentDevice(activeSession);
        if (registration && registration.ok) return;
      } catch (error) {
        if (String(error && error.code || '') === 'DEVICE_SESSION_REVOKED') {
          stopDeviceSessionCheck();
          await refreshSession();
          return;
        }
        // A non-retryable approval lookup failure is fail-closed. Transport errors
        // leave the current in-memory snapshot intact until the connection returns.
        if (String(error && error.code || '') === 'ACCOUNT_APPROVAL_UNAVAILABLE' ||
            String(error && error.code || '') === 'ACCOUNT_APPROVAL_INVALID_RESPONSE') {
          renderApprovalGate(null, activeSession, error);
          if (typeof options.onSessionChange === 'function') options.onSessionChange(false, activeSession);
          return;
        }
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
      let hydrationStage = 'auth/session';
      try {
        // Supabase supplies the authoritative session with every auth event.
        // Use it directly instead of calling getSession() during auth-event recovery;
        // this avoids waiting on the same auth initialization/lock after a successful sign-in.
        const session = hasSessionOverride ? sessionOverride : await cloud.currentSession();
        activeSession = session || null;
        const signedIn = !!session;
        const recoveryActive = signedIn && recoveryPending && mode === 'update-password';
        sessionActive = signedIn;
        form.hidden = signedIn && !recoveryActive;
        googleArea.hidden = (signedIn && !recoveryActive) || mode !== 'login';
        nav.hidden = signedIn && !recoveryActive;
        logout.hidden = !signedIn || recoveryActive;
        retryCloudButton.hidden = !signedIn || recoveryActive;
        retryCloudButton.textContent = 'Masuk';
        syncArea.hidden = !signedIn || recoveryActive;
        if (!signedIn) {
          activeSession = null;
          retryCloudButton.hidden = true;
          stopDeviceSessionCheck();
          stopAutoSync('');
          clearAlignmentRetry();
          panel.appendChild(syncArea); panel.appendChild(syncStatus);
        }
        syncStatus.textContent = '';
        intro.textContent = recoveryActive ? 'Buat kata sandi baru untuk menyelesaikan pemulihan akun.' : signedIn ? 'Memeriksa persetujuan akun sebelum membuka YUFA Finance.' : (mode === 'login' ? 'Masuk menggunakan email dan kata sandi, atau akun Google Anda.' : intro.textContent);
        let deviceSessionReady = false;
        if (signedIn && !recoveryActive) {
          hydrationStage = 'account-approval';
          try {
            const approval = await cloud.getAccountApprovalStatus(session);
            if (approval.status !== 'approved') {
              renderApprovalGate(approval, session, null);
              if (typeof options.onSessionChange === 'function') options.onSessionChange(false, session);
              return;
            }
            hideApprovalGate();
            intro.textContent = 'Akun YUFA Finance terhubung. Persetujuan aktif; data keuangan dimuat dari cloud.';
          } catch (approvalError) {
            renderApprovalGate(null, session, approvalError);
            if (typeof options.onSessionChange === 'function') options.onSessionChange(false, session);
            if (options.onError) options.onError(approvalError);
            return;
          }
        } else {
          hideApprovalGate();
        }
        if (signedIn && !recoveryActive && typeof cloud.registerCurrentDevice === 'function') {
          hydrationStage = 'device-registration';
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
              googleArea.hidden = mode !== 'login';
              nav.hidden = false;
              logout.hidden = true;
              retryCloudButton.hidden = true;
              syncArea.hidden = true;
              intro.textContent = 'Akses perangkat ini telah dicabut. Masuk kembali menggunakan email dan kata sandi untuk mendaftarkan sesi baru.';
              if (typeof options.onSessionChange === 'function') options.onSessionChange(false, null);
              return;
            }
            intro.textContent = 'Login berhasil, tetapi sesi perangkat belum dapat diverifikasi. Aplikasi tetap terkunci.';
            const code = String(error && error.code || 'DEVICE_REGISTER_FAILED');
            syncStatus.textContent = 'Pendaftaran sesi perangkat gagal [' + code + ']. ' +
              String(error && error.message || 'Periksa koneksi dan coba lagi.');
            retryCloudButton.hidden = false;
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
              // The authenticated Cloud read verifies reachability more reliably than
              // navigator.onLine, which can be stale on Safari/iOS installed PWAs.
              hydrationStage = 'cloud-fetch';
              const remoteBaseline = await cloud.fetchMyData(session);
              hydrationStage = 'cloud-validation';
              const localBaseline = localPayload();
              if (remoteBaseline.exists) {
                if (!samePayload(localBaseline, remoteBaseline.document)) {
                  if (!isPristineLocalDocument(localBaseline)) {
                    throw Object.assign(new Error('Perangkat ini berisi data keuangan lokal yang berbeda dari cloud dan belum memiliki baseline sinkronisasi yang dapat diverifikasi. Data lokal tidak ditimpa otomatis.'), {
                      code: 'SYNC_BASELINE_REQUIRED'
                    });
                  }
                  hydrationStage = 'cloud-restore';
                  if (typeof options.replaceLocalDocument !== 'function' ||
                      !options.replaceLocalDocument(remoteBaseline.document, { reason: 'cloud-pristine-device-hydration' })) {
                    throw Object.assign(new Error('Data cloud gagal diterapkan ke perangkat baru yang belum memiliki data keuangan lokal.'), { code: 'CLOUD_HYDRATION_APPLY_FAILED' });
                  }
                }
                hydrationStage = 'cloud-verification';
                if (!samePayload(localPayload(), remoteBaseline.document)) {
                  throw Object.assign(new Error('Verifikasi data cloud setelah normalisasi dan pemulihan gagal.'), { code: 'CLOUD_HYDRATION_VERIFY_FAILED' });
                }
                hydrationStage = 'sync-activation';
                await enableAutoSync(session, { requireExistingCloud: true, baseDocument: remoteBaseline.document });
                syncStatus.textContent = 'Login berhasil. Seluruh data terbaru telah dimuat dari cloud dan sinkronisasi antarperangkat aktif.';
                          cloudBaselineReady = true;
              } else {
                // A missing snapshot is not permission to upload device data. The
                // local document must be pristine, and the database independently
                // requires its one-time verified-signup authorization before it
                // accepts this application's empty baseline at revision zero.
                if (!isPristineLocalDocument(localBaseline)) {
                  throw Object.assign(new Error('Snapshot akun belum ditemukan di cloud, tetapi perangkat ini berisi data lokal. Data lokal dipertahankan dan tidak dikirim atau dihapus otomatis.'), {
                    code: 'CLOUD_BASELINE_MISSING_LOCAL_DATA'
                  });
                }
                if (typeof options.getEmptyDocument !== 'function' ||
                    typeof options.replaceLocalDocument !== 'function') {
                  throw Object.assign(new Error('Template data cloud kosong tidak tersedia.'), { code: 'CLOUD_EMPTY_TEMPLATE_UNAVAILABLE' });
                }
                hydrationStage = 'cloud-empty-initialization';
                const emptyDocument = options.getEmptyDocument();
                if (!emptyDocument || !options.replaceLocalDocument(emptyDocument, { reason: 'cloud-authoritative-empty-account' }) ||
                    !samePayload(localPayload(), emptyDocument)) {
                  throw Object.assign(new Error('Perangkat gagal menerapkan data awal kosong dari cloud.'), { code: 'CLOUD_EMPTY_APPLY_FAILED' });
                }
                hydrationStage = 'sync-activation';
                await enableAutoSync(session);
                syncStatus.textContent = 'Akun cloud baru berhasil diinisialisasi. Data awal kosong telah disimpan dan dikonfirmasi di cloud.';
                          cloudBaselineReady = true;
              }
            } catch (error) {
              // Fail closed even if a later activation step partially initialized
              // listeners. No local edit is allowed to write until verification passes.
              if (autoSyncEnabled) stopAutoSync('');
              const code = String(error && error.code || 'CLOUD_HYDRATION_FAILED');
              const detail = String(error && error.message || 'Kesalahan tidak diketahui.');
              intro.textContent = 'Login berhasil, tetapi pemulihan data cloud gagal. Aplikasi tetap terkunci sampai verifikasi selesai.';
              syncStatus.textContent = 'Pemulihan cloud gagal pada tahap ' + hydrationStage + ' [' + code + ']. ' +
                detail + ' Data cloud tidak digunakan sebagai tujuan penulisan selama pemulihan gagal.';
              retryCloudButton.hidden = false;
              if (options.onError) options.onError(error);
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
          retryCloudButton.hidden = true;
          options.onSessionChange(true, session || null);
        }
        else if (!status.textContent) say('Masuk untuk mengakses akun YUFA Finance.');
      } catch (error) {
        setCloudConnectionState(false);
        const code = String(error && error.code || 'AUTH_SESSION_FAILED');
        intro.textContent = 'Sesi akun belum dapat diperiksa. Aplikasi tetap terkunci.';
        syncStatus.textContent = 'Pemulihan gagal pada tahap ' + hydrationStage + ' [' + code + ']. ' +
          String(error && error.message || 'Periksa koneksi lalu coba lagi.');
        retryCloudButton.hidden = false;
        retryCloudButton.textContent = 'Masuk';
        if (options.onError) options.onError(error);
      }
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
      async syncNow() {
        if (!autoSyncEnabled || !sessionActive) {
          throw Object.assign(new Error('Sesi sinkronisasi cloud belum aktif.'), { code: 'CLOUD_SYNC_NOT_READY' });
        }
        let waitCycles = 0;
        while (autoSyncBusy && waitCycles < 200) {
          await new Promise(resolve => setTimeout(resolve, 100));
          waitCycles += 1;
        }
        if (autoSyncBusy) {
          throw Object.assign(new Error('Sinkronisasi cloud lain belum selesai.'), { code: 'CLOUD_SYNC_BUSY' });
        }
        if (autoSyncTimer) clearTimeout(autoSyncTimer);
        autoSyncTimer = null;
        autoSyncPending = true;
        publishCloudSyncMetadata();
        const completed = await runAutoSync();
        if (!completed || autoSyncPending || autoSyncBusy || !Number.isInteger(autoSyncRevision)) {
          throw Object.assign(new Error('Cloud belum mengonfirmasi penyimpanan profil.'), { code: 'CLOUD_SYNC_UNCONFIRMED' });
        }
        return { ok: true, revision: autoSyncRevision };
      },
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
        const formatDeviceDate = (value) => value ? (window.YufaInternationalization?.formatDateTime?.(value) || new Intl.DateTimeFormat(window.YufaInternationalization?.getLocale?.() || 'id-ID',{dateStyle:'medium',timeStyle:'short',numberingSystem:'latn'}).format(new Date(value))) : '—';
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

        const pushSection = el('section', { className: 'mt-4 rounded-xl border border-yufa-border bg-yufa-surface p-3', 'aria-hidden': 'true' });
        // Keep registration controls connected for automatic setup without exposing this Settings UI.
        pushSection.hidden = true;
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
            if (typeof view.YUFA_SYNC_DEVICE_NOTIFICATION_PREFERENCES === 'function') {
              view.YUFA_SYNC_DEVICE_NOTIFICATION_PREFERENCES(permission);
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
        const autoActivatePush = () => {
          if (!pushAvailable || !vapidPublicKey || !view.Notification ||
              view.Notification.permission !== 'granted' || pushButton.disabled) return false;
          setPushTimer(() => {
            if (pushButton.isConnected && !pushButton.disabled) pushButton.click();
          }, 0);
          return true;
        };
        // Existing device permission is sufficient: register this device for agenda Push automatically.
        if (view.Notification && view.Notification.permission === 'granted') {
          autoActivatePush();
        } else if (typeof view.addEventListener === 'function') {
          view.addEventListener('yufa:notification-permission-granted', autoActivatePush, { once: true });
        }
        loadDeviceHistory();
        syncArea.hidden = !sessionActive || recoveryPending;
        syncStatus.hidden = !sessionActive || recoveryPending;
        return true;
      },
      async mountAdminTools(target) {
        if (!target) return false;
        const requestId = ++adminMountSequence;
        const isCurrentRequest = () => requestId === adminMountSequence &&
          !recoveryPending && target.isConnected;
        const hideAdminTarget = () => {
          if (requestId === adminMountSequence) {
            target.replaceChildren();
            target.hidden = true;
          }
          return false;
        };
        const withAdminTimeout = (operation, code) => {
          let timeoutHandle = null;
          return Promise.race([
            Promise.resolve().then(operation),
            new Promise((_, reject) => {
              timeoutHandle = setTimeout(() => {
                const error = new Error('Pemeriksaan Admin Center melewati batas waktu.');
                error.code = code;
                reject(error);
              }, ADMIN_OVERVIEW_TIMEOUT_MS);
            })
          ]).finally(() => {
            if (timeoutHandle !== null) clearTimeout(timeoutHandle);
          });
        };
        if (!target.isConnected) return false;
        const previousAccordion = target.querySelector('details[data-yufa-admin-accordion]');
        const restoreExpanded = !!(previousAccordion && previousAccordion.open);
        target.replaceChildren();
        target.hidden = true;
        if (recoveryPending || typeof cloud.currentSession !== 'function') return false;

        // Resolve the live Supabase user; do not depend on a possibly late UI hydration flag.
        let adminSession = null;
        try { adminSession = await withAdminTimeout(() => cloud.currentSession(), 'ADMIN_SESSION_TIMEOUT'); }
        catch (_) { return hideAdminTarget(); }
        if (requestId !== adminMountSequence || recoveryPending || !target.isConnected) return hideAdminTarget();

        const adminEmail = String(adminSession?.user?.email || '').trim().toLowerCase();
        const ownerCanMinimize = adminEmail === 'yusrulfalahh@gmail.com';
        // Fail closed: ordinary accounts never see a loading label or empty Admin Center shell.
        if (!ownerCanMinimize) return hideAdminTarget();

        target.hidden = false;
        target.appendChild(el('p', { className: 'text-xs text-yufa-secondary', role: 'status' }, 'Memuat YUFA Admin Center… Memverifikasi akun pemilik dan sesi perangkat.'));
        if (typeof cloud.getAdminOverview !== 'function') {
          target.replaceChildren();
          target.appendChild(el('p', { className: 'text-xs text-yufa-danger', role: 'status' }, 'Layanan Admin Center belum siap. Coba muat ulang halaman atau periksa koneksi.'));
          return false;
        }

        try {
          const overview = await withAdminTimeout(() => cloud.getAdminOverview(), 'ADMIN_OVERVIEW_TIMEOUT');
          const verifiedSession = await withAdminTimeout(() => cloud.currentSession(), 'ADMIN_SESSION_TIMEOUT');
          if (!isCurrentRequest() ||
              String(verifiedSession?.user?.email || '').trim().toLowerCase() !== adminEmail) {
            return hideAdminTarget();
          }
          target.replaceChildren();
          const accordion = el('details', { className: 'yufa-admin-accordion' });
          accordion.setAttribute('data-yufa-admin-accordion', '');
          const head = el('summary', { className: 'yufa-admin-header flex items-center justify-between gap-3' });
          const titleWrap = el('span', { className: 'yufa-admin-heading' });
          titleWrap.appendChild(el('strong', { className: 'text-sm font-extrabold text-yufa-primary' }, 'YUFA Admin Center'));
          titleWrap.appendChild(el('small', { className: 'block text-[11px] text-yufa-secondary mt-1' }, 'Akses pengelola terverifikasi · pemantauan akun platform'));
          const actions = el('span', { className: 'yufa-admin-actions' });
          actions.appendChild(el('span', { className: 'yufa-chevron', 'aria-hidden': 'true' }, '⌄'));
          head.appendChild(titleWrap);
          head.appendChild(actions);
          accordion.appendChild(head);

          const wrap = el('div', { className: 'yufa-admin-layout pt-3' });
          const refreshRow = el('div', { className: 'flex justify-end' });
          const refresh = el('button', { type: 'button', className: 'yufa-dashboard-action yufa-admin-refresh' }, 'Perbarui');
          refresh.addEventListener('click', async () => { refresh.disabled = true; await this.mountAdminTools(target); });
          refreshRow.appendChild(refresh);
          wrap.appendChild(refreshRow);

          const stats = el('div', { className: 'grid grid-cols-2 sm:grid-cols-3 gap-2 yufa-admin-stats' });
          [
            ['Total akun terdaftar', overview.total_users],
            ['Menunggu verifikasi email', overview.pending_email_verification],
            ['Menunggu persetujuan', overview.pending_developer_approval],
            ['Disetujui', overview.approved],
            ['Ditolak', overview.rejected],
            ['Ditangguhkan', overview.suspended]
          ].forEach(([label, value]) => {
            const card = el('div', { className: 'rounded-xl border border-yufa-border bg-yufa-elevated p-3' });
            card.appendChild(el('p', { className: 'text-[10px] text-yufa-secondary' }, label));
            card.appendChild(el('p', { className: 'mt-1 text-xl font-extrabold text-yufa-primary' }, String(Number(value) || 0)));
            stats.appendChild(card);
          });
          wrap.appendChild(stats);
          wrap.appendChild(el('p', { className: 'text-[10px] text-yufa-secondary' },
            'Privasi: Admin Center hanya menampilkan metadata akun dan status perangkat. Kata sandi, token sesi, saldo, transaksi, serta rincian keuangan pribadi tidak ditampilkan.'));

          const formatAdminDate = (value) => value
            ? (window.YufaInternationalization?.formatDateTime?.(value) || new Intl.DateTimeFormat(window.YufaInternationalization?.getLocale?.() || 'id-ID',{dateStyle:'medium',timeStyle:'short',numberingSystem:'latn'}).format(new Date(value)))
            : '—';
          const approvalLabels = {
            pending_email_verification: 'Menunggu verifikasi email',
            pending_developer_approval: 'Menunggu persetujuan',
            approved: 'Disetujui',
            rejected: 'Ditolak',
            suspended: 'Ditangguhkan'
          };
          const tableWrap = el('div', { className: 'overflow-x-auto rounded-xl border border-yufa-border' });
          const table = el('table', { className: 'w-full text-left text-[11px]' });
          const thead = el('thead', { className: 'bg-yufa-elevated text-yufa-secondary' });
          const headerRow = el('tr', {});
          ['Nama', 'Email', 'User ID', 'Tanggal daftar', 'Email diverifikasi', 'Permohonan', 'Login terakhir', 'Status akun', 'Cloud', 'Status perangkat', 'Terakhir aktif', 'Tindakan'].forEach((label) =>
            headerRow.appendChild(el('th', { className: 'p-2 font-semibold whitespace-nowrap' }, label)));
          thead.appendChild(headerRow);
          table.appendChild(thead);
          const tbody = el('tbody', {});
          (overview.users || []).forEach((user) => {
            const tr = el('tr', { className: 'border-t border-yufa-border align-top' });
            const statusValue = String(user.approval_status || 'pending_developer_approval');
            const cells = [
              user.name || '—',
              user.email || '—',
              user.id || '—',
              formatAdminDate(user.created_at),
              user.email_confirmed_at ? formatAdminDate(user.email_confirmed_at) : 'Belum terverifikasi',
              formatAdminDate(user.approval_requested_at),
              formatAdminDate(user.last_sign_in_at),
              approvalLabels[statusValue] || statusValue,
              user.has_cloud_data ? 'Ada data cloud' : 'Belum ada data cloud',
              user.is_online ? 'Online' : 'Offline',
              formatAdminDate(user.last_seen_at || user.last_sign_in_at),
            ];
            cells.forEach((value) => {
              tr.appendChild(el('td', { className: 'p-2 whitespace-nowrap text-yufa-primary' }, String(value)));
            });
            const actionCell = el('td', { className: 'p-2 min-w-[190px]' });
            const actionGroup = el('div', { className: 'flex flex-wrap gap-1.5' });
            const addAdminAction = (label, action, destructive) => {
              const control = el('button', {
                type: 'button',
                className: 'rounded-lg border border-yufa-border px-2 py-1.5 text-[10px] font-semibold ' +
                  (destructive ? 'text-yufa-danger' : 'text-yufa-primary')
              }, label);
              control.addEventListener('click', async () => {
                let reason = '';
                let confirmation = '';
                const view = doc.defaultView;
                if (action === 'delete') {
                  const accepted = view && typeof view.confirm === 'function' &&
                    view.confirm('Hapus akun ' + String(user.email || user.id) + '? Tindakan ini menghapus data keuangan dan perangkat yang terikat pada akun tersebut. Data pengguna lain tidak dihapus. Audit log tetap dipertahankan. Akun pemilik Family Workspace harus memindahkan kepemilikan terlebih dahulu.');
                  if (!accepted) return;
                  confirmation = view && typeof view.prompt === 'function'
                    ? String(view.prompt('Ketik alamat email akun secara persis untuk mengonfirmasi penghapusan:', '') || '')
                    : '';
                  if (confirmation.trim().toLowerCase() !== String(user.email || '').trim().toLowerCase()) {
                    if (view && typeof view.alert === 'function') view.alert('Konfirmasi email tidak cocok. Akun tidak dihapus.');
                    return;
                  }
                  reason = view && typeof view.prompt === 'function'
                    ? String(view.prompt('Alasan penghapusan (opsional):', '') || '')
                    : '';
                } else {
                  const confirmText = action === 'approve' ? 'Setujui akses akun ' :
                    action === 'reject' ? 'Tolak permohonan akun ' :
                    action === 'suspend' ? 'Tangguhkan akun ' : 'Cabut persetujuan akun ';
                  if (!view || typeof view.confirm !== 'function' ||
                      !view.confirm(confirmText + String(user.email || user.id) + '?')) return;
                  reason = view && typeof view.prompt === 'function'
                    ? String(view.prompt('Alasan tindakan (opsional):', '') || '')
                    : '';
                }
                control.disabled = true;
                try {
                  const result = await cloud.adminManageAccount(user.id, action, reason, confirmation);
                  say('Tindakan admin berhasil: ' + String(result.action || action) + '.', false);
                  await this.mountAdminTools(target);
                } catch (error) {
                  control.disabled = false;
                  say('Tindakan admin gagal: ' + String(error && error.message || 'periksa izin server dan koneksi.'), true);
                  if (options.onError) options.onError(error);
                }
              });
              actionGroup.appendChild(control);
            };
            if (statusValue === 'pending_developer_approval') {
              addAdminAction('Setujui', 'approve', false);
              addAdminAction('Tolak', 'reject', true);
              addAdminAction('Tangguhkan', 'suspend', true);
            } else if (statusValue === 'approved') {
              addAdminAction('Cabut persetujuan', 'revoke', true);
              addAdminAction('Tangguhkan', 'suspend', true);
            } else if (statusValue === 'rejected' || statusValue === 'suspended') {
              addAdminAction('Setujui', 'approve', false);
              addAdminAction('Tolak', 'reject', true);
            } else {
              addAdminAction('Tolak', 'reject', true);
              addAdminAction('Tangguhkan', 'suspend', true);
            }
            addAdminAction('Hapus akun', 'delete', true);
            actionCell.appendChild(actionGroup);
            tr.appendChild(actionCell);
            tbody.appendChild(tr);
          });
          table.appendChild(tbody);
          tableWrap.appendChild(table);
          wrap.appendChild(tableWrap);

          const auditSection = el('section', { className: 'mt-4 rounded-xl border border-yufa-border p-3' });
          auditSection.appendChild(el('h3', { className: 'text-xs font-extrabold text-yufa-primary' }, 'Audit log tindakan admin'));
          const auditRows = Array.isArray(overview.approval_audit) ? overview.approval_audit : [];
          if (!auditRows.length) {
            auditSection.appendChild(el('p', { className: 'mt-2 text-[11px] text-yufa-secondary' }, 'Belum ada tindakan persetujuan yang tercatat.'));
          } else {
            const auditTableWrap = el('div', { className: 'mt-2 overflow-x-auto' });
            const auditTable = el('table', { className: 'w-full text-left text-[10px]' });
            const auditHead = el('tr', {});
            ['Waktu', 'Admin', 'Target', 'Tindakan', 'Perubahan status', 'Hasil', 'Alasan'].forEach((label) =>
              auditHead.appendChild(el('th', { className: 'p-2 font-semibold whitespace-nowrap text-yufa-secondary' }, label)));
            auditTable.appendChild(auditHead);
            const auditBody = el('tbody', {});
            auditRows.forEach((entry) => {
              const row = el('tr', { className: 'border-t border-yufa-border' });
              [
                formatAdminDate(entry.occurred_at),
                entry.actor_email || entry.actor_user_id || '—',
                entry.target_email || entry.target_user_id || '—',
                entry.action || '—',
                String(entry.previous_status || '—') + ' → ' + String(entry.new_status || '—'),
                entry.result || '—',
                entry.reason || '—'
              ].forEach((value) => row.appendChild(el('td', {
                className: 'p-2 whitespace-nowrap text-yufa-primary'
              }, String(value))));
              auditBody.appendChild(row);
            });
            auditTable.appendChild(auditBody);
            auditTableWrap.appendChild(auditTable);
            auditSection.appendChild(auditTableWrap);
          }
          wrap.appendChild(auditSection);
          const generated = overview.generated_at ? (window.YufaInternationalization?.formatDateTime?.(overview.generated_at) || new Intl.DateTimeFormat(window.YufaInternationalization?.getLocale?.() || 'id-ID',{dateStyle:'medium',timeStyle:'short',numberingSystem:'latn'}).format(new Date(overview.generated_at))) : '—';
          wrap.appendChild(el('p', { className: 'text-[10px] text-yufa-secondary' }, 'Data diperbarui: ' + generated));
          accordion.appendChild(wrap);
          // A fresh Settings visit starts collapsed; refresh while expanded preserves its state.
          accordion.open = restoreExpanded;
          target.appendChild(accordion);
          target.hidden = false;
          return true;
        } catch (error) {
          // Reconfirm the live account before rendering any Admin Center error state.
          let stillOwner = false;
          try {
            const latestSession = await withAdminTimeout(() => cloud.currentSession(), 'ADMIN_SESSION_TIMEOUT');
            stillOwner = isCurrentRequest() &&
              String(latestSession?.user?.email || '').trim().toLowerCase() === adminEmail;
          } catch (_) {}
          if (!stillOwner) return hideAdminTarget();

          target.replaceChildren();
          target.hidden = false;
          const errorCode = String(error && error.code || '');
          const message = errorCode === 'ADMIN_ACCESS_DENIED'
            ? 'Sesi admin belum lolos verifikasi server. Periksa kembali status akun dan perangkat.'
            : errorCode === 'ADMIN_OVERVIEW_TIMEOUT' || errorCode === 'ADMIN_SESSION_TIMEOUT'
              ? 'Pemeriksaan Admin Center melewati batas waktu. Periksa koneksi, lalu coba kembali.'
              : 'Admin Center belum dapat dimuat. Periksa koneksi, lalu coba kembali.';
          target.appendChild(el('p', { className: 'text-xs text-yufa-danger', role: 'status' }, message));
          const retry = el('button', { type: 'button', className: 'yufa-dashboard-action mt-2' }, 'Coba muat Admin Center lagi');
          retry.addEventListener('click', async () => { retry.disabled = true; await this.mountAdminTools(target); });
          target.appendChild(retry);
          return false;
        }
      },
      destroy() { stopDeviceSessionCheck(); stopAutoSync(''); clearAlignmentRetry(); if (typeof unsubscribe === 'function') unsubscribe(); container.replaceChildren(); }
    });
  }
  return Object.freeze({ mount, syncFingerprint, buildAlignmentBackup, isPristineLocalDocument, mergeLocalFirstSnapshot });
});

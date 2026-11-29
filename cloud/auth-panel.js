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

  function buildAlignmentBackup(localDocument, cloudDocument, pendingDocument) {
    if (!localDocument || !localDocument.state || !Array.isArray(localDocument.reports) || typeof localDocument.onboardingComplete !== 'boolean') throw new TypeError('Local backup payload is invalid.');
    if (cloudDocument && (!cloudDocument.state || !Array.isArray(cloudDocument.reports) || typeof cloudDocument.onboardingComplete !== 'boolean')) throw new TypeError('Cloud backup payload is invalid.');
    return JSON.stringify({ format: 'yufa-finance-sync-alignment-backup', version: 1, createdAt: new Date().toISOString(), sourceOfTruth: 'device', local: localDocument, cloud: cloudDocument || null, pendingOffline: pendingDocument || null }, null, 2);
  }

  function mount(container, cloud, options) {
    options = options || {};
    const doc = options.document || (container && container.ownerDocument) || (typeof document !== 'undefined' ? document : null);
    const pageOrigin = doc && doc.defaultView && doc.defaultView.location ? doc.defaultView.location.origin : '';
    const defaultAuthRedirect = /^https?:\/\//i.test(pageOrigin) ? pageOrigin : undefined;
    if (!container || !doc || typeof doc.createElement !== 'function') throw new TypeError('A DOM container is required.');
    ['signUp', 'signIn', 'signInWithGoogle', 'requestPasswordReset', 'updatePassword', 'signOut', 'currentSession', 'onAuthStateChange'].forEach((name) => {
      if (!cloud || typeof cloud[name] !== 'function') throw new TypeError('Cloud adapter method missing: ' + name);
    });

    let mode = 'login';
    let accountChoice = null;
    let busy = false;
    let sessionActive = false;
    let recoveryPending = false;
    let unsubscribe = null;
    let unsubscribeLocal = null;
    let autoSyncEnabled = false;
    let autoSyncRevision = null;
    let autoSyncTimer = null;
    let autoSyncBusy = false;
    let autoSyncPending = false;
    let lastObservedSignature = null;
    let onlineHandler = null;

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
    const googleButton = el('button', { type: 'button', className: 'yufa-auth-google-button' }, 'Lanjutkan dengan Google');
    const logout = el('button', { type: 'button' }, 'Keluar');
    logout.hidden = true;
    const syncArea = el('div', { className: 'yufa-cloud-sync-actions' });
    const familyArea = el('section', { className: 'yufa-family-workspaces', 'aria-label': 'Ruang keuangan keluarga' });
    const syncStatus = el('p', { className: 'yufa-auth-status', role: 'status', 'aria-live': 'polite' });
    syncArea.hidden = true;
    form.appendChild(fields);
    form.appendChild(submit);
    form.appendChild(googleButton);
    panel.appendChild(heading);
    panel.appendChild(intro);
    panel.appendChild(nav);
    panel.appendChild(status);
    panel.appendChild(form);
    panel.appendChild(syncArea);
    panel.appendChild(familyArea);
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
      wrap.appendChild(field);
      fields.appendChild(wrap);
      return field;
    }
    function setBusy(value) {
      busy = value;
      submit.disabled = value;
      googleButton.disabled = value;
      Array.from(nav.children).forEach((b) => { b.disabled = value; });
      logout.disabled = value;
      Array.from(syncArea.querySelectorAll('button')).forEach((b) => { b.disabled = value; });
    }
    function render() {
      fields.replaceChildren();
      nav.replaceChildren();
      if (!accountChoice && mode === 'login') {
        submit.hidden = true;
        googleButton.hidden = false;
        googleButton.textContent = 'Masuk dengan Google';
        intro.textContent = 'Pilih jenis akun untuk melanjutkan.';
        nav.appendChild(button('Akun Pribadi', () => {
          accountChoice = 'personal'; mode = 'login'; say(''); render();
        }));
        nav.appendChild(button('Akun Keluarga', () => {
          accountChoice = 'family'; mode = 'login'; say(''); render();
        }));
        form.onsubmit = (event) => { if (event && typeof event.preventDefault === 'function') event.preventDefault(); };
        return;
      }

      submit.hidden = false;
      const email = mode === 'update-password' ? null : input('Email', 'email', 'email', 'email');
      let password = null;
      let confirmPassword = null;
      if (mode !== 'reset') password = input('Kata sandi', 'password', 'password', mode === 'login' ? 'current-password' : 'new-password', (mode === 'signup' || mode === 'update-password') ? 12 : 0);
      if (mode === 'update-password') confirmPassword = input('Konfirmasi kata sandi baru', 'confirmPassword', 'password', 'new-password', 12);
      submit.textContent = mode === 'login' ? 'Masuk' : mode === 'signup' ? 'Buat akun' : mode === 'update-password' ? 'Simpan kata sandi baru' : 'Kirim tautan reset';
      googleButton.hidden = true;
      if (mode !== 'update-password') nav.appendChild(button('Kembali ke pilihan akun', () => { accountChoice = null; mode = 'login'; say(''); render(); }));
      if (mode === 'login') {
        nav.appendChild(button('Buat akun', () => { mode = 'signup'; say(''); render(); }));
        nav.appendChild(button('Lupa kata sandi?', () => { mode = 'reset'; say(''); render(); }));
        intro.textContent = accountChoice === 'family'
          ? 'Masuk dengan akun anggota keluarga untuk membuka ruang keuangan bersama.'
          : 'Masuk menggunakan email dan kata sandi akun pribadimu.';
      } else if (mode === 'signup') {
        nav.appendChild(button('Sudah punya akun? Masuk', () => { mode = 'login'; say(''); render(); }));
        intro.textContent = accountChoice === 'family'
          ? 'Buat akun anggota keluarga. Setelah masuk, gabung ke ruang keluarga menggunakan kode undangan.'
          : 'Buat akun pribadi. Gunakan kata sandi yang kuat dan unik.';
      } else if (mode === 'update-password') {
        nav.appendChild(button('Batalkan pemulihan', async () => {
          try { await cloud.signOut(); } catch (error) { if (options.onError) options.onError(error); }
          recoveryPending = false; mode = 'login'; accountChoice = null; render(); await refreshSession();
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
            await cloud.signIn({ email: address, password: secret });
            say('Permintaan masuk berhasil. Memeriksa sesi akun…');
          } else if (mode === 'signup') {
            const result = await cloud.signUp({ email: address, password: secret, redirectTo: options.emailRedirectTo || defaultAuthRedirect });
            say(result && result.session ? 'Akun dibuat dan sesi tersedia.' : 'Pendaftaran diterima. Periksa email untuk verifikasi sebelum masuk.');
          } else if (mode === 'update-password') {
            await cloud.updatePassword({ password: secret });
            password.value = ''; confirmPassword.value = '';
            recoveryPending = false; mode = 'login'; accountChoice = null;
            say('Kata sandi berhasil diperbarui. Akun siap digunakan.');
            render();
            await refreshSession();
          } else {
            await cloud.requestPasswordReset({ email: address, redirectTo: options.passwordResetRedirectTo || defaultAuthRedirect });
            say('Jika alamat tersebut terdaftar, instruksi pemulihan akan dikirim melalui email.');
          }
          if (password && mode !== 'update-password') password.value = '';
        } catch (error) {
          say(mode === 'login' ? 'Belum bisa masuk. Periksa email, kata sandi, dan status verifikasi.' : mode === 'signup' ? 'Pendaftaran belum berhasil. Periksa email dan aturan kata sandi.' : mode === 'update-password' ? 'Kata sandi baru belum berhasil disimpan. Periksa koneksi lalu coba lagi.' : 'Permintaan reset belum berhasil. Coba lagi nanti.', true);
          if (options.onError) options.onError(error);
        } finally { setBusy(false); }
      };
    }
    googleButton.addEventListener('click', async () => {
      if (busy) return;
      setBusy(true);
      try {
        accountChoice = 'google';
        const redirectTo = options.oauthRedirectTo || defaultAuthRedirect;
        await cloud.signInWithGoogle({ redirectTo });
        say('Mengalihkan ke Google untuk verifikasi akun…');
      } catch (error) {
        say('Login Google belum tersedia. Pastikan penyedia Google dan URL pengalihan sudah dikonfigurasi di Supabase.', true);
        if (options.onError) options.onError(error);
      } finally { setBusy(false); }
    });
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
          syncStatus.textContent = error && (error.code === 'REVISION_CONFLICT' || String(error.code || '').startsWith('ALIGNMENT_'))
            ? error.message
            : 'Sinkronisasi belum berhasil. Periksa koneksi, sesi, dan kebijakan akses Supabase.';
          if (options.onError) options.onError(error);
        } finally { setBusy(false); }
      });
      syncArea.appendChild(b);
    }
    function samePayload(a, b) { return syncFingerprint(a) === syncFingerprint(b); }
    function localPayload() {
      if (typeof options.getLocalDocument !== 'function') throw new Error('Local state bridge unavailable');
      return options.getLocalDocument();
    }
    function stopAutoSync(message) {
      autoSyncEnabled = false;
      if (autoSyncTimer) clearTimeout(autoSyncTimer);
      autoSyncTimer = null;
      if (typeof unsubscribeLocal === 'function') unsubscribeLocal();
      unsubscribeLocal = null;
      if (onlineHandler && doc.defaultView) doc.defaultView.removeEventListener('online', onlineHandler);
      onlineHandler = null;
      autoSyncRevision = null;
      lastObservedSignature = null;
      autoSyncPending = false;
      if (message) syncStatus.textContent = message;
    }
    async function enableAutoSync() {
      if (typeof options.subscribeLocalChanges !== 'function') throw new Error('Local change subscription unavailable');
      syncStatus.textContent = 'Memeriksa kesesuaian data lokal dan cloud…';
      const remote = await cloud.fetchMyData();
      const local = localPayload();
      if (remote.exists && !samePayload(local, remote.document)) {
        throw Object.assign(new Error('Local and cloud data differ'), { code: 'AUTO_SYNC_BASELINE_MISMATCH' });
      }
      autoSyncRevision = remote.exists ? remote.document.revision : 0;
      lastObservedSignature = syncFingerprint(local);
      autoSyncEnabled = true;
      unsubscribeLocal = options.subscribeLocalChanges((latest, previous, context) => {
        if (!autoSyncEnabled || (context && String(context.reason || '').startsWith('cloud-'))) return;
        const current = localPayload();
        const signature = syncFingerprint(current);
        if (signature === lastObservedSignature) return;
        lastObservedSignature = signature;
        autoSyncPending = true;
        if (autoSyncTimer) clearTimeout(autoSyncTimer);
        autoSyncTimer = setTimeout(runAutoSync, 800);
      });
      onlineHandler = async () => {
        try {
          const replay = await cloud.replayQueuedWrites();
          if (replay && replay.conflict) { stopAutoSync('Ada antrean offline tetapi revisi cloud berubah. Data dipertahankan di perangkat dan perlu pemeriksaan sebelum digabung.'); return; }
          if (replay && replay.replayed && Number.isInteger(replay.revision)) autoSyncRevision = replay.revision;
          if (autoSyncEnabled) { autoSyncPending = true; runAutoSync(); }
          else if (replay && replay.replayed) syncStatus.textContent = 'Antrean offline berhasil dikirim. Revisi cloud: ' + replay.revision + '.';
        } catch (_) { syncStatus.textContent = 'Koneksi pulih, tetapi antrean belum terkirim. Data lokal tetap dipertahankan.'; }
      };
      if (doc.defaultView) doc.defaultView.addEventListener('online', onlineHandler);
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
        lastObservedSignature = syncFingerprint(currentLocal);
        if (!samePayload(currentLocal, remote.document)) autoSyncPending = true;
        syncStatus.textContent = 'Revisi cloud berhasil diselaraskan. Auto Sync tetap aktif' + (autoSyncPending ? ' dan perubahan terbaru sedang antre.' : '.') + ' Revisi: ' + autoSyncRevision + '.';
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
        const result = await cloud.saveMyData({ state: local.state, reports: local.reports, onboardingComplete: local.onboardingComplete, expectedRevision: autoSyncRevision });
        if (!result.ok) throw Object.assign(new Error('Auto Sync revision conflict'), { code: result.code || 'REVISION_CONFLICT' });
        if (Number.isInteger(Number(result.revision))) autoSyncRevision = Number(result.revision);
        syncStatus.textContent = result.queued
          ? 'Perubahan tersimpan dalam antrean offline di perangkat ini. Akan dikirim setelah koneksi pulih.'
          : 'Auto Sync berhasil. Revisi cloud: ' + result.revision + '.';
      } catch (error) {
        if (error && (error.code === 'REVISION_CONFLICT' || error.code === 'AUTO_SYNC_BASELINE_MISMATCH')) {
          let reconciled = false;
          try { reconciled = await reconcileAutoSyncRevisionConflict(attemptedSnapshot); } catch (_) { /* Keep the original conflict state. */ }
          if (!reconciled) {
            stopAutoSync('Auto Sync dijeda karena revisi cloud berbeda dan isinya tidak sama dengan perangkat. Data lokal tidak ditimpa. Periksa versi cloud sebelum mengaktifkan kembali.');
          }
        } else {
          // Transient errors must not silently turn the user's switch off.
          autoSyncPending = false;
          syncStatus.textContent = 'Auto Sync tertunda/gagal sementara. Tetap aktif; data lokal aman dan akan dicoba pada perubahan berikutnya atau saat koneksi pulih.';
        }
      } finally {
        autoSyncBusy = false;
        if (autoSyncPending && autoSyncEnabled) {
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
      if (!doc.defaultView.confirm('Simpan data dari perangkat ini ke cloud? Jika data cloud sudah ada, versi cloud akan diganti.')) return;
      const resumeAutoSync = autoSyncEnabled;
      if (resumeAutoSync) stopAutoSync('Penyimpanan manual berlangsung. Auto Sync akan dilanjutkan setelah selesai.');
      try {
        // Stop the background writer before taking the manual revision to avoid
        // two concurrent writes racing with the same expected revision.
        while (autoSyncBusy) await new Promise((resolve) => setTimeout(resolve, 50));
        const remote = await cloud.fetchMyData();
        const local = options.getLocalDocument();
        const result = await cloud.saveMyData({
          state: local.state,
          reports: local.reports,
          onboardingComplete: local.onboardingComplete,
          expectedRevision: remote.exists ? remote.document.revision : 0
        });
        if (!result.ok) throw Object.assign(new Error('Cloud revision conflict'), { code: result.code || 'REVISION_CONFLICT' });
        syncStatus.textContent = 'Berhasil menyimpan data perangkat ke cloud. Revisi: ' + result.revision + '.';
        if (resumeAutoSync) {
          await enableAutoSync();
          syncStatus.textContent = 'Berhasil menyimpan data perangkat ke cloud. Auto Sync tetap aktif. Revisi: ' + result.revision + '.';
        }
      } catch (error) {
        if (resumeAutoSync) {
          try { await enableAutoSync(); }
          catch (_) { syncStatus.textContent = 'Penyimpanan manual belum tuntas. Auto Sync tetap nonaktif untuk melindungi data. Periksa kesesuaian data perangkat dan cloud.'; }
        }
        throw error;
      }
    }
    async function restoreCloudToDevice() {
      if (autoSyncEnabled) stopAutoSync('Auto Sync dihentikan karena pemulihan data dimulai.');
      if (typeof options.replaceLocalDocument !== 'function') throw new Error('Local state bridge unavailable');
      const remote = await cloud.fetchMyData();
      if (!remote.exists) { syncStatus.textContent = 'Belum ada data tersimpan di cloud untuk akun ini.'; return; }
      if (!doc.defaultView.confirm('Pulihkan data dari cloud ke perangkat ini? Data lokal yang sekarang ada akan diganti. Pastikan sudah memiliki cadangan jika diperlukan.')) return;
      const ok = options.replaceLocalDocument(remote.document);
      if (!ok) throw new Error('Local restore failed');
      syncStatus.textContent = 'Data cloud berhasil dipulihkan ke perangkat ini. Revisi cloud: ' + remote.document.revision + '.';
    }
    function renderSyncActions() {
      syncArea.replaceChildren();
      syncButton('Samakan perangkat ke cloud & aktifkan Auto Sync', alignDeviceToCloud);
      syncButton('Pulihkan data dari cloud (mengganti data perangkat)', restoreCloudToDevice);
      syncArea.hidden = false;
    }

    async function renderFamilyActions() {
      familyArea.replaceChildren();
      familyArea.hidden = false;
      familyArea.appendChild(el('h3', {}, 'Ruang Keuangan Keluarga'));
      familyArea.appendChild(el('p', {}, 'Data keluarga terpisah dari data pribadi. Akses mengikuti peran anggota.'));
      if (typeof cloud.listFamilySpaces !== 'function') { familyArea.appendChild(el('p', {}, 'Fitur ruang keluarga belum tersedia pada koneksi ini.')); return; }
      const create = button('Buat ruang keluarga', async () => {
        const name = doc.defaultView.prompt('Nama ruang keluarga (2–80 karakter):');
        if (!name) return;
        try { await cloud.createFamilySpace(name); await renderFamilyActions(); }
        catch (error) { syncStatus.textContent = 'Gagal membuat ruang keluarga: ' + (error.message || 'periksa koneksi dan izin akun.'); }
      });
      familyArea.appendChild(create);
      const joinWrap = el('div', { className: 'yufa-family-join' });
      const tokenInput = el('input', { type: 'text', placeholder: 'Kode undangan 64 karakter', autocomplete: 'off', 'aria-label': 'Kode undangan keluarga' });
      const join = button('Gabung dengan kode', async () => {
        try { await cloud.acceptFamilyInvitation(tokenInput.value); tokenInput.value = ''; await renderFamilyActions(); syncStatus.textContent = 'Berhasil bergabung ke ruang keluarga.'; }
        catch (error) { syncStatus.textContent = 'Kode undangan gagal diproses: ' + (error.message || 'tidak valid atau kedaluwarsa.'); }
      });
      joinWrap.appendChild(tokenInput); joinWrap.appendChild(join); familyArea.appendChild(joinWrap);
      try {
        const spaces = await cloud.listFamilySpaces();
        if (!spaces.length) familyArea.appendChild(el('p', {}, 'Belum ada ruang keluarga pada akun ini.'));
        for (const space of spaces) {
          const card = el('div', { className: 'yufa-family-card' });
          card.appendChild(el('strong', {}, space.name));
          const members = await cloud.listFamilyMembers(space.id);
          card.appendChild(el('p', {}, members.length + ' anggota terdaftar.'));
          const roleSelect = el('select', { 'aria-label': 'Peran undangan' });
          [['viewer','Pembaca'],['editor','Editor'],['admin','Admin']].forEach(([value,label]) => { const option=el('option',{value},label); roleSelect.appendChild(option); });
          const invite = button('Buat kode undangan', async () => {
            try {
              const result = await cloud.createFamilyInvitation(space.id, roleSelect.value, 72);
              const output = el('textarea', { readOnly: true, rows: 2, 'aria-label': 'Kode undangan yang dapat dibagikan' });
              output.value = result.token;
              const note = el('p', {}, 'Bagikan kode ini secara pribadi. Kode berlaku 72 jam dan hanya dapat dipakai sekali.');
              card.appendChild(note); card.appendChild(output);
            } catch (error) { syncStatus.textContent = 'Tidak dapat membuat undangan: ' + (error.message || 'periksa peran akun.'); }
          });
          card.appendChild(roleSelect); card.appendChild(invite);
          const saveFamily = button('Simpan salinan data perangkat ke keluarga', async () => {
            if (typeof options.getLocalDocument !== 'function') { syncStatus.textContent = 'Jembatan data lokal belum tersedia.'; return; }
            if (!doc.defaultView.confirm('Salin seluruh data keuangan perangkat ini ke ruang keluarga ' + space.name + '? Anggota yang berhak dapat melihatnya.')) return;
            try {
              const remote = await cloud.fetchFamilyData(space.id);
              const local = options.getLocalDocument();
              const result = await cloud.saveFamilyData(space.id, { state: local.state, reports: local.reports, onboardingComplete: local.onboardingComplete, expectedRevision: remote.exists ? remote.document.revision : 0 });
              syncStatus.textContent = result.ok ? 'Salinan keluarga tersimpan. Revisi: ' + result.revision + '.' : 'Konflik revisi keluarga. Data tidak ditimpa.';
            } catch (error) { syncStatus.textContent = 'Gagal menyimpan salinan keluarga: ' + (error.message || 'periksa hak akses.'); }
          });
          card.appendChild(saveFamily);
          familyArea.appendChild(card);
        }
      } catch (error) { familyArea.appendChild(el('p', {}, 'Ruang keluarga gagal dimuat. Periksa koneksi dan kebijakan akses.')); }
    }
    async function refreshSession() {
      try {
        const session = await cloud.currentSession();
        const signedIn = !!session;
        const recoveryActive = signedIn && recoveryPending && mode === 'update-password';
        sessionActive = signedIn;
        form.hidden = signedIn && !recoveryActive;
        nav.hidden = signedIn && !recoveryActive;
        logout.hidden = !signedIn || recoveryActive;
        syncArea.hidden = !signedIn || recoveryActive;
        familyArea.hidden = !signedIn || recoveryActive;
        if (!signedIn) {
          stopAutoSync(''); familyArea.hidden = true;
          if (accountChoice) { accountChoice = null; mode = 'login'; render(); }
          panel.appendChild(syncArea); panel.appendChild(familyArea); panel.appendChild(syncStatus);
        }
        syncStatus.textContent = '';
        intro.textContent = recoveryActive ? 'Buat kata sandi baru untuk menyelesaikan pemulihan akun.' : signedIn ? 'Akun terhubung. Sinkronisasi otomatis akan berjalan setelah data perangkat dan cloud cocok.' : (!accountChoice && mode === 'login' ? 'Pilih jenis akun untuk melanjutkan.' : (mode === 'login' ? (accountChoice === 'family' ? 'Masuk dengan akun anggota keluarga untuk membuka ruang keuangan bersama.' : 'Masuk menggunakan email dan kata sandi akun pribadimu.') : intro.textContent));
        if (typeof options.onSessionChange === 'function') options.onSessionChange(signedIn && !recoveryActive, session || null);
        if (signedIn && !recoveryActive) {
          renderSyncActions();
          renderFamilyActions();
          if (!autoSyncEnabled && !autoSyncBusy) {
            try {
              const remoteBaseline = await cloud.fetchMyData();
              if (remoteBaseline.exists && samePayload(localPayload(), remoteBaseline.document)) {
                await enableAutoSync();
                syncStatus.textContent = 'Sinkronisasi otomatis aktif. Data perangkat dan cloud sudah cocok.';
              } else if (!remoteBaseline.exists) {
                const pendingBaseline = typeof cloud.pendingWriteStatus === 'function' ? await cloud.pendingWriteStatus() : null;
                if (!pendingBaseline) {
                  await enableAutoSync();
                  syncStatus.textContent = 'Sinkronisasi otomatis aktif. Data perangkat dikirim sebagai data awal akun karena cloud masih kosong.';
                } else {
                  syncStatus.textContent = 'Cloud masih kosong tetapi ada antrean offline. Antrean dipertahankan; gunakan penyelarasan setelah memeriksa cadangan.';
                }
              } else {
                syncStatus.textContent = 'Akun terhubung. Data perangkat dan cloud berbeda. Cadangkan dan samakan melalui tombol penyelarasan untuk mengaktifkan sinkronisasi otomatis.';
              }
            } catch (_) { syncStatus.textContent = 'Akun terhubung. Status sinkronisasi akan diperiksa kembali saat koneksi tersedia.'; }
          }
          if (typeof cloud.replayQueuedWrites === 'function' && (!doc.defaultView || doc.defaultView.navigator.onLine !== false)) {
            Promise.resolve(typeof cloud.pendingWriteStatus === 'function' ? cloud.pendingWriteStatus() : null).then((pending) => {
              if (pending && !samePayload(localPayload(), pending.document)) {
                syncStatus.textContent = 'Antrean offline ditahan karena snapshot antrean berbeda dari data perangkat terbaru. Data tidak ditimpa; gunakan penyelarasan perangkat setelah antrean diperiksa.';
                return null;
              }
              return cloud.replayQueuedWrites();
            }).then((r) => {
              if (r && r.conflict) syncStatus.textContent = 'Antrean offline memiliki konflik revisi. Data tidak ditimpa; periksa cloud dan perangkat terlebih dahulu.';
              else if (r && r.replayed) syncStatus.textContent = 'Antrean offline berhasil dikirim. Revisi cloud: ' + r.revision + '.';
            }).catch(() => {});
          }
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
        accountChoice = 'personal';
        say('Tautan pemulihan diterima. Atur kata sandi baru untuk melanjutkan.');
        render();
      } else if (change && change.event === 'SIGNED_OUT') {
        recoveryPending = false;
      }
      // Supabase auth callbacks run while the auth lock is held. Defer any
      // getSession/read work until after the synchronous callback has returned.
      Promise.resolve().then(() => refreshSession());
    });
    refreshSession();
    return Object.freeze({
      refresh: refreshSession,
      signOut: () => cloud.signOut(),
      mountAccountTools(target) {
        if (!target) return false;
        target.replaceChildren();
        target.appendChild(syncArea); target.appendChild(familyArea); target.appendChild(syncStatus);
        familyArea.hidden = !sessionActive || recoveryPending;
        syncArea.hidden = !sessionActive || recoveryPending;
        syncStatus.hidden = !sessionActive || recoveryPending;
        return true;
      },
      destroy() { stopAutoSync(''); if (typeof unsubscribe === 'function') unsubscribe(); container.replaceChildren(); }
    });
  }
  return Object.freeze({ mount, syncFingerprint, buildAlignmentBackup });
});

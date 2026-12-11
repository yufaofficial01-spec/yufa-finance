/* YUFA Finance Stage 3: Supabase Auth UI integration only. */
(function (root) {
  'use strict';
  let mounted = null;
  let client = null;
  let activeAdapter = null;
  function configError(config) {
    if (!config || typeof config.url !== 'string' || typeof config.publishableKey !== 'string') return 'Konfigurasi Supabase belum tersedia.';
    if (!/^https:\/\//i.test(config.url) || !/^[A-Za-z0-9._-]+$/.test(config.publishableKey) || config.publishableKey.length < 20) return 'Project URL atau Publishable Key belum diisi dengan benar.';
    if (/service_role|sb_secret_/i.test(config.publishableKey)) return 'Kunci rahasia tidak boleh digunakan di browser. Gunakan Publishable Key.';
    return '';
  }
  function destroy() {
    if (mounted && typeof mounted.destroy === 'function') mounted.destroy();
    mounted = null;
    if (root.YufaSupabaseCloudSessionAdapter === activeAdapter) root.YufaSupabaseCloudSessionAdapter = null;
    activeAdapter = null;
  }
  function createTimeoutFetch(fetchImpl, timeoutMs) {
    if (typeof fetchImpl !== 'function') throw new TypeError('A fetch implementation is required.');
    const limit = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 10000;
    return function timedFetch(input, init) {
      if (typeof AbortController !== 'function') return fetchImpl(input, init);
      const controller = new AbortController();
      const inheritedSignal = (init && init.signal) || (input && input.signal) || null;
      let onAbort = null;
      if (inheritedSignal) {
        onAbort = () => controller.abort(inheritedSignal.reason);
        if (inheritedSignal.aborted) onAbort();
        else inheritedSignal.addEventListener('abort', onAbort, { once: true });
      }
      const timer = root.setTimeout(() => {
        const error = new Error('Permintaan layanan cloud melewati batas waktu ' + limit + ' ms.');
        error.name = 'TimeoutError';
        controller.abort(error);
      }, limit);
      const requestInit = Object.assign({}, init || {}, { signal: controller.signal });
      return Promise.resolve().then(() => fetchImpl(input, requestInit)).finally(() => {
        root.clearTimeout(timer);
        if (inheritedSignal && onAbort) inheritedSignal.removeEventListener('abort', onAbort);
      });
    };
  }
  function mount(container) {
    destroy();
    if (!container) return { ok:false, code:'CONTAINER_MISSING' };
    const config = root.YUFA_SUPABASE_CONFIG;
    const issue = configError(config);
    if (issue) {
      container.textContent = issue + ' Panel akun akan aktif setelah konfigurasi lokal diisi.';
      container.setAttribute('data-cloud-state', 'not-configured');
      return { ok:false, code:'CONFIG_NOT_READY' };
    }
    if (!root.supabase || typeof root.supabase.createClient !== 'function') {
      container.textContent = 'Pustaka Supabase lokal belum berhasil dimuat. Muat ulang aplikasi setelah koneksi ke server YUFA Finance tersedia.';
      container.setAttribute('data-cloud-state', 'sdk-unavailable');
      return { ok:false, code:'SDK_UNAVAILABLE' };
    }
    if (!root.YufaSupabaseCloudAdapter || !root.YufaAuthPanel) {
      container.textContent = 'Komponen autentikasi belum termuat. Muat ulang aplikasi.';
      container.setAttribute('data-cloud-state', 'components-unavailable');
      return { ok:false, code:'COMPONENTS_UNAVAILABLE' };
    }
    try {
      const baseFetch = typeof root.fetch === 'function' ? root.fetch.bind(root) : null;
      if (!baseFetch) throw new Error('Browser fetch is unavailable.');
      client = root.supabase.createClient(config.url, config.publishableKey, {
        auth: { persistSession:true, autoRefreshToken:true, detectSessionInUrl:true },
        global: { fetch: createTimeoutFetch(baseFetch, 10000) }
      });
      activeAdapter = root.YufaSupabaseCloudAdapter.create(client);
      // Keep the factory namespace intact and expose the live session adapter separately.
      root.YufaSupabaseCloudSessionAdapter = activeAdapter;
      mounted = root.YufaAuthPanel.mount(container, activeAdapter, root.YUFA_CLOUD_SYNC_OPTIONS || {});
      container.setAttribute('data-cloud-state', 'auth-ready');
      return { ok:true };
    } catch (_) {
      if (root.YufaSupabaseCloudSessionAdapter === activeAdapter) root.YufaSupabaseCloudSessionAdapter = null;
      activeAdapter = null;
      container.textContent = 'Panel akun gagal disiapkan. Periksa konfigurasi dan muat ulang.';
      container.setAttribute('data-cloud-state', 'mount-failed');
      return { ok:false, code:'MOUNT_FAILED' };
    }
  }
  function signOut() {
    if (!mounted || typeof mounted.signOut !== 'function') return Promise.reject(new Error('Akun belum siap.'));
    return Promise.resolve(mounted.signOut()).then(async (result) => {
      if (mounted && typeof mounted.refresh === 'function') await mounted.refresh();
      return result;
    });
  }
  function syncNow() {
    if (!mounted || typeof mounted.syncNow !== 'function') return Promise.reject(new Error('Sinkronisasi akun belum siap.'));
    return Promise.resolve(mounted.syncNow());
  }
  function refresh() {
    if (!mounted || typeof mounted.refresh !== 'function') return Promise.reject(new Error('Panel akun belum siap.'));
    return Promise.resolve(mounted.refresh());
  }
  function mountAccountTools(target) {
    return !!(mounted && typeof mounted.mountAccountTools === 'function' && mounted.mountAccountTools(target));
  }
  function mountAdminTools(target) {
    if (!mounted || typeof mounted.mountAdminTools !== 'function') return Promise.resolve(false);
    return Promise.resolve(mounted.mountAdminTools(target));
  }
  root.YufaCloudAccount = Object.freeze({ mount, destroy, signOut, refresh, syncNow, mountAccountTools, mountAdminTools });
})(typeof window !== 'undefined' ? window : globalThis);

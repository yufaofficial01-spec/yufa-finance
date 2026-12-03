/* YUFA Finance Stage 3: Supabase Auth UI integration only. */
(function (root) {
  'use strict';
  let mounted = null;
  let client = null;
  function configError(config) {
    if (!config || typeof config.url !== 'string' || typeof config.publishableKey !== 'string') return 'Konfigurasi Supabase belum tersedia.';
    if (!/^https:\/\//i.test(config.url) || !/^[A-Za-z0-9._-]+$/.test(config.publishableKey) || config.publishableKey.length < 20) return 'Project URL atau Publishable Key belum diisi dengan benar.';
    if (/service_role|sb_secret_/i.test(config.publishableKey)) return 'Kunci rahasia tidak boleh digunakan di browser. Gunakan Publishable Key.';
    return '';
  }
  function destroy() {
    if (mounted && typeof mounted.destroy === 'function') mounted.destroy();
    mounted = null;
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
      client = root.supabase.createClient(config.url, config.publishableKey, {
        auth: { persistSession:true, autoRefreshToken:true, detectSessionInUrl:true }
      });
      const adapter = root.YufaSupabaseCloudAdapter.create(client);
      mounted = root.YufaAuthPanel.mount(container, adapter, root.YUFA_CLOUD_SYNC_OPTIONS || {});
      container.setAttribute('data-cloud-state', 'auth-ready');
      return { ok:true };
    } catch (_) {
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
  function mountAccountTools(target) {
    return !!(mounted && typeof mounted.mountAccountTools === 'function' && mounted.mountAccountTools(target));
  }
  function mountAdminTools(target) {
    if (!mounted || typeof mounted.mountAdminTools !== 'function') return Promise.resolve(false);
    return Promise.resolve(mounted.mountAdminTools(target));
  }
  async function getAccessToken() {
    if (!client || !client.auth || typeof client.auth.getSession !== 'function') {
      throw new Error('Akun belum siap.');
    }
    const result = await client.auth.getSession();
    if (result.error) throw result.error;
    const token = result.data && result.data.session && result.data.session.access_token;
    if (!token) throw new Error('Silakan masuk ke akun YUFA Finance terlebih dahulu.');
    return token;
  }
  root.YufaCloudAccount = Object.freeze({ mount, destroy, signOut, mountAccountTools, mountAdminTools, getAccessToken });
})(typeof window !== 'undefined' ? window : globalThis);

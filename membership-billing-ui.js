(() => {
  "use strict";

  const PACKAGE_COPY = {
    monthly: {
      title: "Bulanan",
      description: "Nikmati kemudahan mengelola keuangan pribadi dengan sistem yang terstruktur. Cocok untuk penggunaan fleksibel dengan pembayaran setiap bulan.",
      badge: ""
    },
    annual: {
      title: "Tahunan",
      description: "Pilihan hemat untuk penggunaan jangka panjang. Nikmati manfaat membership selama 12 bulan dengan harga lebih ekonomis dibandingkan pembayaran bulanan.",
      badge: "Best Value"
    },
    lifetime: {
      title: "Lifetime",
      description: "Satu kali pembayaran untuk hak akses membership tanpa tanggal kedaluwarsa dan tanpa tagihan perpanjangan.",
      badge: "Sekali Bayar"
    }
  };

  const rupiah = value => new Intl.NumberFormat("id-ID", {
    style: "currency", currency: "IDR", maximumFractionDigits: 0
  }).format(Number(value) || 0);

  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));

  const dateLabel = value => {
    if (!value) return "—";
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "—";
  };

  const statusLabel = status => ({
    unpaid: "Belum dibayar",
    pending_payment: "Menunggu pembayaran",
    active: "Membership aktif",
    lifetime: "Lifetime aktif",
    expired: "Kedaluwarsa",
    failed: "Pembayaran gagal",
    cancelled: "Dibatalkan",
    refunded: "Direfund",
    suspended: "Ditangguhkan"
  }[String(status || "").toLowerCase()] || "Perlu pemeriksaan");

  const statusTone = status => {
    const value = String(status || "").toLowerCase();
    if (["active", "lifetime"].includes(value)) return "border-yufa-emerald/30 bg-yufa-emerald-soft text-yufa-emerald";
    if (["pending_payment", "unpaid"].includes(value)) return "border-yufa-warning/30 bg-yufa-warning-soft text-yufa-warning";
    if (["failed", "cancelled", "expired", "refunded", "suspended"].includes(value)) return "border-yufa-danger/30 bg-yufa-danger-soft text-yufa-danger";
    return "border-yufa-border bg-yufa-elevated text-yufa-secondary";
  };

  async function getSession() {
    const adapter = window.YufaSupabaseCloudSessionAdapter;
    if (!adapter || typeof adapter.currentSession !== "function") {
      throw new Error("Sesi akun belum siap. Muat ulang aplikasi setelah login.");
    }
    let session = await adapter.currentSession();
    const expiresAt = Number(session?.expires_at || 0) * 1000;
    if ((!session?.access_token || (expiresAt && expiresAt < Date.now() + 60000)) &&
        typeof adapter.refreshCurrentSession === "function") {
      session = await adapter.refreshCurrentSession(session?.user?.id || undefined);
    }
    if (!session?.access_token || !session?.user?.id) {
      throw new Error("Sesi login tidak tersedia. Silakan login kembali.");
    }
    return session;
  }

  async function api(path, method = "GET", payload = null) {
    const session = await getSession();
    const response = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "Accept": "application/json",
        "Authorization": "Bearer " + session.access_token,
        ...(payload ? { "Content-Type": "application/json" } : {})
      },
      ...(payload ? { body: JSON.stringify(payload) } : {})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.code || "BILLING_REQUEST_FAILED");
      error.code = data.code || "BILLING_REQUEST_FAILED";
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function showMessage(container, message, tone = "neutral") {
    const node = container.querySelector("[data-membership-message]");
    if (!node) return;
    const classes = tone === "error"
      ? "border-yufa-danger/30 bg-yufa-danger-soft text-yufa-danger"
      : tone === "success"
        ? "border-yufa-emerald/30 bg-yufa-emerald-soft text-yufa-emerald"
        : "border-yufa-border bg-yufa-elevated text-yufa-secondary";
    node.className = "rounded-xl border p-3 text-xs " + classes;
    node.textContent = message;
    node.hidden = !message;
  }

  function renderShell(container) {
    container.innerHTML = `
      <div class="space-y-4 animate-yufa-in pb-5" data-membership-root>
        <section class="rounded-2xl border border-yufa-border bg-gradient-to-br from-yufa-emerald-soft to-yufa-elevated p-4">
          <p class="text-xs text-yufa-secondary">Akun dan akses</p>
          <h2 class="mt-1 text-2xl font-extrabold text-yufa-primary">YUFA Membership</h2>
          <p class="mt-1 text-xs leading-5 text-yufa-secondary">Pilih paket untuk mengakses fitur utama YUFA Finance. Membership aktif setelah pembayaran diverifikasi oleh server.</p>
        </section>
        <div data-membership-message hidden class="rounded-xl border border-yufa-border bg-yufa-elevated p-3 text-xs text-yufa-secondary" role="status" aria-live="polite"></div>
        <section class="yufa-settings-section p-4">
          <div class="flex items-start justify-between gap-3">
            <div><p class="text-xs text-yufa-secondary">Status akun</p><h3 class="mt-1 text-base font-bold text-yufa-primary">Membership Anda</h3></div>
            <span data-membership-current-status class="rounded-full border px-3 py-1 text-[10px] font-bold">Memuat…</span>
          </div>
          <p data-membership-current-detail class="mt-2 text-xs text-yufa-secondary">Memeriksa entitlement akun…</p>
        </section>
        <section>
          <div class="mb-3"><h3 class="text-base font-bold text-yufa-primary">Pilih paket membership</h3><p class="mt-1 text-[11px] text-yufa-secondary">Harga ditampilkan dari katalog resmi database YUFA Finance.</p></div>
          <div data-membership-packages class="grid grid-cols-1 gap-3 md:grid-cols-3"></div>
        </section>
        <section class="yufa-settings-section p-4" data-membership-admin hidden>
          <h3 class="text-sm font-bold text-yufa-primary">Pemeriksaan transaksi</h3>
          <p class="mt-1 text-[11px] text-yufa-secondary">Antrean transaksi khusus admin terotorisasi.</p>
          <div data-membership-reviews class="mt-3 space-y-2"></div>
        </section>
        <section class="yufa-settings-section p-4">
          <h3 class="text-sm font-bold text-yufa-primary">Metode pembayaran</h3>
          <p class="mt-2 text-xs leading-5 text-yufa-secondary">Checkout menggunakan Midtrans Snap. Pilihan QRIS, Virtual Account, e-wallet, dan metode lain yang tampil di halaman checkout bergantung pada metode yang sudah diaktifkan pada akun merchant Midtrans. YUFA Finance tidak menampilkan metode yang belum tersedia.</p>
        </section>
        <section class="yufa-settings-section p-4">
          <div class="flex items-center justify-between gap-3"><div><h3 class="text-sm font-bold text-yufa-primary">Riwayat pembayaran</h3><p class="mt-1 text-[11px] text-yufa-secondary">Status order berasal dari backend, bukan dari halaman redirect.</p></div><button type="button" data-membership-reload class="yufa-dashboard-action text-xs">Muat ulang</button></div>
          <div data-membership-orders class="mt-3 space-y-2"><p class="text-xs text-yufa-secondary">Memuat riwayat…</p></div>
        </section>
        <p class="text-[10px] leading-4 text-yufa-secondary">Lifetime berarti membership tidak memiliki tanggal kedaluwarsa. Istilah ini bukan jaminan bahwa server, infrastruktur, atau layanan pihak ketiga tersedia tanpa batas waktu.</p>
      </div>`;
  }

  function renderCurrent(root, data) {
    const current = root.querySelector("[data-membership-current-status]");
    const detail = root.querySelector("[data-membership-current-detail]");
    const entitlement = data.entitlement;
    if (!entitlement) {
      current.textContent = "Belum berlangganan";
      current.className = "rounded-full border px-3 py-1 text-[10px] font-bold " + statusTone("unpaid");
      detail.textContent = "Pilih salah satu paket untuk mengaktifkan membership. Pembuatan akun saja tidak memberikan akses berbayar.";
      return;
    }
    const periodEnded = entitlement.status === "active" && entitlement.expires_at &&
      Number.isFinite(new Date(entitlement.expires_at).getTime()) && new Date(entitlement.expires_at).getTime() <= Date.now();
    const effectiveStatus = periodEnded ? "expired" : entitlement.status;
    current.textContent = statusLabel(effectiveStatus);
    current.className = "rounded-full border px-3 py-1 text-[10px] font-bold " + statusTone(effectiveStatus);
    if (entitlement.status === "lifetime") {
      detail.textContent = "Paket Lifetime aktif sejak " + dateLabel(entitlement.starts_at) + ". Tidak memiliki tanggal kedaluwarsa membership.";
    } else if (periodEnded) {
      detail.textContent = "Masa berlaku paket " + (PACKAGE_COPY[entitlement.package_code]?.title || entitlement.package_code) +
        " berakhir pada " + dateLabel(entitlement.expires_at) + ". Hak akses berbayar sudah tidak aktif.";
    } else if (entitlement.status === "active") {
      detail.textContent = "Paket " + (PACKAGE_COPY[entitlement.package_code]?.title || entitlement.package_code) +
        " berlaku sampai " + dateLabel(entitlement.expires_at) + ".";
    } else {
      detail.textContent = "Status entitlement: " + statusLabel(entitlement.status) + ". Data keuangan akun tetap dipertahankan.";
    }
  }

  function renderPackages(root, catalog, entitlement) {
    const target = root.querySelector("[data-membership-packages]");
    const packages = Array.isArray(catalog?.packages) ? catalog.packages : [];
    if (!packages.length) {
      target.innerHTML = '<p class="text-xs text-yufa-secondary">Katalog paket belum tersedia. Coba muat ulang halaman.</p>';
      return;
    }
    const hasLifetime = entitlement?.status === "lifetime";
    target.innerHTML = packages.map(item => {
      const copy = PACKAGE_COPY[item.code] || { title: item.name, description: "", badge: "" };
      const duration = item.code === "lifetime" ? "Tanpa tanggal kedaluwarsa" : (Number(item.duration_months) === 12 ? "12 bulan" : "1 bulan");
      const disabled = hasLifetime || !item.code;
      const badge = copy.badge ? '<span class="inline-flex rounded-full bg-yufa-emerald-soft px-2.5 py-1 text-[10px] font-bold text-yufa-emerald">' + escapeHtml(copy.badge) + '</span>' : "";
      const saving = item.code === "annual" && Number(catalog?.comparisons?.annual_saving_idr) > 0
        ? '<p class="mt-2 text-[10px] font-semibold text-yufa-emerald">Hemat ' + rupiah(catalog.comparisons.annual_saving_idr) + ' dibanding 12 pembayaran bulanan.</p>' : "";
      return `
        <article class="yufa-settings-section flex h-full flex-col p-4">
          <div class="flex min-h-6 items-center justify-between gap-2"><h4 class="text-base font-extrabold text-yufa-primary">${escapeHtml(copy.title)}</h4>${badge}</div>
          <p class="mt-2 text-2xl font-extrabold tracking-tight text-yufa-primary">${rupiah(item.price_idr)}</p>
          <p class="mt-1 text-[11px] font-semibold text-yufa-secondary">${duration}</p>
          <p class="mt-3 min-h-14 text-xs leading-5 text-yufa-secondary">${escapeHtml(copy.description)}</p>
          ${saving}
          <button type="button" data-membership-buy="${escapeHtml(item.code)}" ${disabled ? "disabled" : ""}
            class="mt-4 w-full rounded-xl bg-yufa-emerald px-4 py-3 text-xs font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
            ${hasLifetime ? "Lifetime sudah aktif" : "Lanjut ke pembayaran"}
          </button>
        </article>`;
    }).join("");
  }

  function renderOrders(root, orders) {
    const target = root.querySelector("[data-membership-orders]");
    if (!Array.isArray(orders) || !orders.length) {
      target.innerHTML = '<p class="text-xs text-yufa-secondary">Belum ada riwayat order membership.</p>';
      return;
    }
    target.innerHTML = orders.map(order => {
      const code = escapeHtml(order.order_code);
      const status = String(order.status || "");
      const canRefresh = ["pending_payment", "unpaid"].includes(status) && order.provider === "midtrans";
      const canContinue = canRefresh && order.checkout_url;
      const action = canRefresh
        ? '<div class="mt-2 flex flex-wrap gap-2"><button type="button" data-membership-check="' + code + '" class="yufa-dashboard-action text-[11px]">Periksa status</button>' +
          (canContinue ? '<button type="button" data-membership-continue="' + code + '" class="yufa-dashboard-action text-[11px]">Lanjutkan checkout</button>' : "") + '</div>'
        : "";
      return `
        <article class="rounded-xl border border-yufa-border bg-yufa-elevated p-3">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <div><p class="text-xs font-bold text-yufa-primary">${escapeHtml(order.package_name_snapshot || order.package_code)}</p><p class="mt-1 text-[10px] text-yufa-secondary">${code} · ${dateLabel(order.created_at)}</p></div>
            <span class="rounded-full border px-2.5 py-1 text-[10px] font-bold ${statusTone(status)}">${statusLabel(status)}</span>
          </div>
          <p class="mt-2 text-sm font-bold text-yufa-primary">${rupiah(order.amount_idr_snapshot)}</p>
          ${order.paid_at ? '<p class="mt-1 text-[10px] text-yufa-secondary">Pembayaran terverifikasi: ' + dateLabel(order.paid_at) + '</p>' : ""}
          ${action}
        </article>`;
    }).join("");
  }

  function renderAdminReviews(root, reviews) {
    const section = root.querySelector("[data-membership-admin]");
    const target = root.querySelector("[data-membership-reviews]");
    if (!section || !target) return;
    target.replaceChildren();
    section.hidden = !Array.isArray(reviews) || !reviews.length;
    if (section.hidden) return;
    reviews.forEach(item => {
      const article = document.createElement("article");
      article.className = "rounded-xl border border-yufa-border bg-yufa-elevated p-3";
      const title = document.createElement("p");
      title.className = "text-xs font-bold text-yufa-primary";
      title.textContent = String(item.package_name || item.package_code || "Membership") + " · " + String(item.order_code || "");
      const identity = document.createElement("p");
      identity.className = "mt-1 text-[10px] text-yufa-secondary";
      identity.textContent = String(item.email || item.user_id || "Akun pengguna") + " · " + dateLabel(item.created_at);
      const amount = document.createElement("p");
      amount.className = "mt-2 text-sm font-bold text-yufa-primary";
      amount.textContent = rupiah(item.amount_idr);
      const note = document.createElement("p");
      note.className = "mt-1 text-[11px] text-yufa-secondary";
      note.textContent = String(item.admin_note || item.user_note || "Alasan belum tersedia.");
      article.append(title, identity, amount, note);
      target.appendChild(article);
    });
  }
  async function load(root, options = {}) {
    const data = await api("/billing/membership/overview");
    let adminReviews = [];
    try {
      const admin = await api("/billing/admin/reviews");
      adminReviews = Array.isArray(admin.reviews) ? admin.reviews : [];
    } catch (_) {
      // Regular members cannot inspect the privileged review queue.
    }
    renderAdminReviews(root, adminReviews);
    renderCurrent(root, data);
    renderPackages(root, data.catalog, data.entitlement);
    renderOrders(root, data.orders);
    root.__membershipData = data;

    root.querySelector("[data-membership-reload]")?.addEventListener("click", async () => {
      await load(root, { silent: true });
    });

    root.querySelectorAll("[data-membership-buy]").forEach(button => {
      button.addEventListener("click", async () => {
        const code = button.getAttribute("data-membership-buy");
        button.disabled = true;
        button.textContent = "Menyiapkan checkout…";
        showMessage(root, "Membuat order dari harga resmi database dan meminta sesi checkout Midtrans…");
        try {
          const requestKey = crypto.randomUUID();
          const result = await api("/billing/midtrans/orders", "POST", {
            package_code: code,
            request_key: requestKey
          });
          const checkout = new URL(result.checkout_url);
          if (!["app.sandbox.midtrans.com", "app.midtrans.com"].includes(checkout.hostname) ||
              checkout.protocol !== "https:") throw new Error("Alamat checkout tidak dikenali.");
          window.location.assign(checkout.toString());
        } catch (error) {
          showMessage(root, error.code === "BILLING_NOT_CONFIGURED"
            ? "Checkout Sandbox belum dikonfigurasi di server. Belum ada pembayaran yang diproses."
            : "Checkout belum dapat dibuat (" + String(error.code || error.message) + "). Periksa koneksi dan coba lagi.", "error");
          button.disabled = false;
          button.textContent = "Coba lagi";
        }
      });
    });

    root.querySelectorAll("[data-membership-check]").forEach(button => {
      button.addEventListener("click", async () => {
        const code = button.getAttribute("data-membership-check");
        button.disabled = true;
        button.textContent = "Memeriksa…";
        try {
          const result = await api("/billing/midtrans/orders/" + encodeURIComponent(code) + "/refresh", "POST", {});
          showMessage(root, result.order?.status === "active" || result.order?.status === "lifetime"
            ? "Pembayaran telah diverifikasi oleh backend dan membership sudah aktif."
            : "Status saat ini: " + statusLabel(result.order?.status) + ". Membership belum diaktifkan.", result.order?.status === "active" || result.order?.status === "lifetime" ? "success" : "neutral");
          await load(root, { silent: true });
        } catch (error) {
          showMessage(root, "Status belum dapat diperiksa (" + String(error.code || error.message) + "). Tidak ada aktivasi yang dilakukan.", "error");
          button.disabled = false;
          button.textContent = "Coba lagi";
        }
      });
    });

    root.querySelectorAll("[data-membership-continue]").forEach(button => {
      button.addEventListener("click", () => {
        const code = button.getAttribute("data-membership-continue");
        const order = data.orders.find(item => item.order_code === code);
        if (!order?.checkout_url) return;
        try {
          const checkout = new URL(order.checkout_url);
          if (checkout.protocol === "https:" && ["app.sandbox.midtrans.com", "app.midtrans.com"].includes(checkout.hostname)) {
            window.location.assign(checkout.toString());
          }
        } catch (_) {}
      });
    });

    if (!options.silent) {
      const query = new URLSearchParams(window.location.search);
      if (query.get("membership") === "return") {
        const orderCode = query.get("order_id");
        showMessage(root, "Anda kembali dari checkout. Redirect bukan bukti pembayaran; periksa status order melalui backend.", "neutral");
        if (orderCode) {
          const matchingOrder = (data.orders || []).find(item => item.order_code === orderCode);
          if (matchingOrder && ["pending_payment","unpaid"].includes(matchingOrder.status)) {
            try {
              const checked = await api("/billing/midtrans/orders/" + encodeURIComponent(orderCode) + "/refresh", "POST", {});
              showMessage(root, checked.order?.status === "active" || checked.order?.status === "lifetime"
                ? "Pembayaran diverifikasi. Membership aktif."
                : "Pembayaran belum terverifikasi. Status: " + statusLabel(checked.order?.status) + ".", checked.order?.status === "active" || checked.order?.status === "lifetime" ? "success" : "neutral");
              await load(root, { silent: true });
            } catch (_) {
              showMessage(root, "Status pembayaran belum dapat diverifikasi. Tidak ada aktivasi yang dilakukan; gunakan tombol Periksa status.", "neutral");
            }
          }
        }
        query.delete("membership");
        query.delete("order_id");
        const cleaned = window.location.pathname + (query.toString() ? "?" + query.toString() : "") + window.location.hash;
        window.history.replaceState({}, "", cleaned);
      }
    }
  }

  function render(container) {
    if (!container) return;
    renderShell(container);
    const root = container.querySelector("[data-membership-root]");
    load(root).catch(error => {
      showMessage(root, "Informasi membership belum dapat dimuat (" + String(error.code || error.message) + "). Pastikan Anda sudah login dan coba muat ulang.", "error");
      const packages = root.querySelector("[data-membership-packages]");
      if (packages) packages.innerHTML = '<p class="text-xs text-yufa-secondary">Katalog membership tidak tersedia saat ini.</p>';
    });
  }

  window.YufaMembershipUI = Object.freeze({ render });
})();

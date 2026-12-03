const CACHE_NAME = 'yufa-finance-shell-v48';
const APP_SHELL = [
  './',
  './index.html',
  './calendar.js',
  './manifest.webmanifest',
  './icons/yufa-icon-192.png',
  './icons/yufa-icon-512.png',
  './cloud/auth-panel.css',
  './cloud/supabase-config.js',
  './vendor/supabase.js',
  './vendor/tailwind.js',
  './vendor/chart.umd.js',
  './storage/cloud-outbox.js',
  './cloud/supabase-cloud-adapter.js',
  './cloud/auth-panel.js',
  './cloud/cloud-auth-integration.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('yufa-finance-') && key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const sameOrigin = url.origin === self.location.origin;

  // Only same-origin requests are intercepted. Cloud API calls use the same-origin Worker proxy.
  if (!sameOrigin) return;

  // Never cache authenticated cloud/API responses. A stale cached GET could
  // otherwise make a disconnected device appear to have newer cloud data.
  if (url.pathname.startsWith('/supabase/')) {
    event.respondWith(fetch(new Request(request, { cache: 'no-store' })));
    return;
  }

  // Market prices are always revalidated; an offline cache must not appear current.
  if (url.pathname.startsWith('/market-data/')) {
    event.respondWith(fetch(new Request(request, { cache: 'no-store' })));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then((response) => {
      if (response && response.ok) caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', response.clone()));
      return response;
    }).catch(async () => (await caches.match('./index.html')) || Response.error()));
    return;
  }

  // Always revalidate executable code and styles while online. A cache-first
  // strategy here can leave installed PWAs running stale JS after HTML updates.
  if (request.destination === 'script' || request.destination === 'style') {
    event.respondWith((async () => {
      try {
        const freshRequest = new Request(request, { cache: 'no-store' });
        const response = await fetch(freshRequest);
        if (response && (response.ok || response.type === 'opaque')) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      } catch (_) {
        return (await caches.match(request)) || Response.error();
      }
    })());
    return;
  }

  if (['font', 'image'].includes(request.destination)) {
    event.respondWith(caches.match(request).then(async (cached) => {
      if (cached) return cached;
      const response = await fetch(request);
      if (response && (response.ok || response.type === 'opaque')) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    }).catch(() => caches.match(request).then((cached) => cached || Response.error())));
    return;
  }

  if (sameOrigin) {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (response && response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()));
      return response;
    })));
  }
});

self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let payload = {};
    try {
      payload = event.data ? event.data.json() : {};
    } catch (_) {
      payload = { body: event.data ? event.data.text() : '' };
    }

    const title = typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.trim().slice(0, 100)
      : 'YUFA Finance';
    const body = typeof payload.body === 'string'
      ? payload.body.trim().slice(0, 240)
      : 'Anda memiliki pengingat agenda.';
    const rawUrl = typeof payload.url === 'string' ? payload.url : './';
    let safeUrl = './';
    try {
      const parsed = new URL(rawUrl, self.location.origin);
      if (parsed.origin === self.location.origin) safeUrl = parsed.pathname + parsed.search + parsed.hash;
    } catch (_) { /* Keep same-origin default destination. */ }

    const tag = typeof payload.tag === 'string'
      ? payload.tag.replace(/[^a-zA-Z0-9:_-]/g, '').slice(0, 120)
      : '';
    await self.registration.showNotification(title, {
      body,
      icon: './icons/yufa-icon-192.png',
      badge: './icons/yufa-icon-192.png',
      tag: tag || undefined,
      renotify: false,
      data: { url: safeUrl, kind: typeof payload.kind === 'string' ? payload.kind : 'agenda' }
    });
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawTarget = (event.notification.data && event.notification.data.url) || './';
  let targetUrl = new URL('./', self.location.origin).href;
  try {
    const parsedTarget = new URL(rawTarget, self.location.origin);
    if (parsedTarget.origin === self.location.origin) targetUrl = parsedTarget.href;
  } catch (_) { /* Keep the same-origin app root. */ }
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    const existing = clients.find((client) => client.url.startsWith(self.location.origin) && typeof client.focus === 'function');
    if (existing) return existing.focus();
    if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    return undefined;
  }));
});

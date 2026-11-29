const CACHE_NAME = 'yufa-finance-shell-v14';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/yufa-icon-192.png',
  './icons/yufa-icon-512.png',
  './cloud/auth-panel.css',
  './cloud/supabase-config.js',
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
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then((response) => {
      if (response && response.ok) caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', response.clone()));
      return response;
    }).catch(async () => (await caches.match('./index.html')) || Response.error()));
    return;
  }
  // Cache application assets, including CDN scripts/styles after the first online load.
  if (['script','style','font','image'].includes(request.destination)) {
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

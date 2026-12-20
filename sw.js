/**
 * ZanAi Service Worker
 * Offline-first PWA: caches static assets, streams network for same-origin,
 * lets cross-origin API calls (providers / relay) go straight to the network.
 * Version: bump after changing cached files.
 */

const CACHE_NAME = 'zanai-v1.4.0';// Относительные пути — работают и в корне, и в подпапке (напр. GitHub Pages /zanai/)
const STATIC_ASSETS = [
  'index.html',
  'manifest.json',
  'img/logo.svg',
  'css/fonts.css',
  'css/base.css',
  'css/stage.css',
  'css/panels.css',
  'css/mobile.css',
  'js/bridge-zanai.js',
  'js/markdown.js',
  'js/state.js',
  'js/profile.js',
  'js/auth.js',
  'js/plugins.js',
  'js/providers.js',
  'js/builtin.js',
  'js/mcp.js',
  'js/plugins-ui.js',
  'js/site.js',
  'js/general.js',
  'js/chat.js',
  'js/app.js',
  'fonts/manrope-latin.woff2',
  'fonts/manrope-cyrillic.woff2',
  'fonts/manrope-cyrillic-ext.woff2',
  'fonts/jetbrainsmono-latin.woff2',
  'fonts/jetbrainsmono-cyrillic.woff2',
  'fonts/jetbrainsmono-cyrillic-ext.woff2'
];

// Install — cache static assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
  );
});

// Activate — clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Fetch — stale-while-revalidate for static, always network for API
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET
  if (request.method !== 'GET') return;

  // Skip cross-origin (API calls to providers / relay)
  if (url.origin !== location.origin) {
    // Network only for external APIs
    event.respondWith(fetch(request).catch(() => new Response('Offline', { status: 503 })));
    return;
  }

  // Static assets: stale-while-revalidate
  event.respondWith(
    caches.match(request).then((cached) => {
      const fetchPromise = fetch(request).then((networkResponse) => {
        if (networkResponse.ok) {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return networkResponse;
      }).catch(() => cached);

      return cached || fetchPromise;
    })
  );
});

// Push notifications (оставлено для будущих версий)
self.addEventListener('push', (event) => {
  if (!event.data) return;
  const data = event.data.json();
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: 'img/logo.svg',
      badge: 'img/logo.svg',
      tag: 'zanai-notification',
      requireInteraction: true,
      actions: [{ action: 'open', title: 'Открыть' }]
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'open') {
    event.waitUntil(clients.openWindow('index.html'));
  }
});

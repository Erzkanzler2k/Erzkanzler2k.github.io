/* Service Worker — cache-first for static assets, network-first for HTML */

const CACHE_NAME = 'erzkanzler-v3';
const OFFLINE_URL = '/index.html';

const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/404.html',
  '/assets/css/style.css',
  '/assets/js/main.js',
  '/assets/fonts/inter-400.woff2',
  '/assets/fonts/inter-500.woff2',
  '/assets/fonts/inter-600.woff2',
  '/assets/fonts/inter-cyr-400.woff2',
  '/assets/fonts/inter-cyr-500.woff2',
  '/assets/fonts/inter-cyr-600.woff2',
  '/assets/fonts/unbounded-400.woff2',
  '/assets/fonts/unbounded-600.woff2',
  '/assets/fonts/unbounded-700.woff2',
  '/assets/fonts/unbounded-cyr-400.woff2',
  '/assets/fonts/unbounded-cyr-600.woff2',
  '/assets/fonts/unbounded-cyr-700.woff2',
  '/assets/img/og.jpg',
  '/favicon.svg',
  '/manifest.webmanifest',
  '/assets/img/icon-192.png',
  '/assets/img/icon-512.png',
  '/assets/img/apple-touch-icon.png',
  '/robots.txt',
  '/sitemap.xml',
];

// Install — cache each asset independently so one 404 cannot break install
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.all(
        STATIC_ASSETS.map(async (url) => {
          try {
            await cache.add(url);
          } catch (err) {
            // Skip assets that are missing or redirect unexpectedly.
          }
        })
      );
    })()
  );
  self.skipWaiting();
});

// Activate — drop old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

// Fetch — cache-first for static, network-first for HTML with offline fallback
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET') return;
  if (url.origin !== location.origin) return;

  const isHTML = (request.headers.get('accept') || '').includes('text/html');

  if (isHTML) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          return response;
        })
        .catch(async () => {
          return (await caches.match(request)) || (await caches.match(OFFLINE_URL));
        })
    );
    return;
  }

  const isStatic =
    url.pathname.startsWith('/assets/') ||
    /\.(woff2|jpg|jpeg|png|svg|css|js)$/.test(url.pathname);

  if (isStatic) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          return response;
        });
      })
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        return response;
      })
      .catch(() => caches.match(request))
  );
});

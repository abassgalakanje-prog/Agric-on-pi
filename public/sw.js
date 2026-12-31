/* Agric on Pi Web Push, Offline App-Shell Cache & Background Sync Service Worker */

const SHELL_CACHE_NAME = 'agripi-shell-v2';
const PRECACHE_ASSETS = [
  '/',
  '/manifest.webmanifest',
  '/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('agripi-shell-') && key !== SHELL_CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(SHELL_CACHE_NAME).then((cache) => cache.put('/', copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((cached) => cached || caches.match('/') || Response.error())
        )
    );
    return;
  }

  const isStaticAsset =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.webmanifest' ||
    url.pathname === '/icon.svg';

  if (isStaticAsset) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res && res.status === 200) {
              const copy = res.clone();
              caches.open(SHELL_CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'agripi-offline-sync') {
    event.waitUntil(
      self.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .then((windowClients) => {
          for (const client of windowClients) {
            client.postMessage({ type: 'AGRIPI_RUN_OFFLINE_SYNC' });
          }
        })
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Agric on Pi Market & Weather Alert',
    body: 'A watched commodity price or regional rain warning has triggered.',
    url: '/#news',
    tag: 'agripi-alert',
    data: {},
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          ...payload,
          ...parsed,
        };
      }
    } catch {
      const text = event.data.text();
      if (text) {
        payload.body = text;
      }
    }
  }

  const targetUrl =
    typeof payload.url === 'string' && payload.url.startsWith('/')
      ? payload.url
      : '/#news';

  event.waitUntil(
    self.registration.showNotification(String(payload.title || 'Agric on Pi Alert'), {
      body: String(payload.body || ''),
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: String(payload.tag || 'agripi-alert'),
      renotify: true,
      data: {
        ...(payload.data && typeof payload.data === 'object' ? payload.data : {}),
        url: targetUrl,
      },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl =
    event.notification &&
    event.notification.data &&
    typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/#news';
  const safePath = rawUrl.startsWith('/') ? rawUrl : '/#news';
  const targetAbsoluteUrl = new URL(safePath, self.location.origin).toString();

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin)) {
            if ('focus' in client) {
              return client.focus().then(() => {
                if ('navigate' in client && typeof client.navigate === 'function') {
                  return client.navigate(targetAbsoluteUrl).catch(() => client);
                }
                return client;
              });
            }
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetAbsoluteUrl);
        }
        return undefined;
      })
  );
});

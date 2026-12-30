const CACHE_NAME = 'finance-app-v3';

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.map(k => (k !== CACHE_NAME ? caches.delete(k) : null))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // внешние API (MOEX, ЦБ, Firebase) не кэшируем

  const isAsset = /\.(html|css|js|json)$/i.test(url.pathname) || url.pathname.endsWith('/');

  if (isAsset) {
    // Сначала сеть с обходом HTTP-кэша, потом кэш SW
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((resp) => {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          return resp;
        })
        .catch(() => caches.match(req))
    );
  } else {
    // Картинки и пр. — из кэша, иначе сеть
    event.respondWith(
      caches.match(req).then((cached) => cached || fetch(req))
    );
  }
});

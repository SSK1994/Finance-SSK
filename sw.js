const CACHE_NAME = 'finance-app-v2'; // Поменяли версию, чтобы сбросить старый кэш

self.addEventListener('install', (e) => {
  self.skipWaiting(); // Активируем новый SW сразу
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            return caches.delete(cacheName); // Удаляем старый кэш
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  // Пропускаем только GET запросы
  if (e.request.method !== 'GET') return;

  // Стратегия "Сначала сеть, потом кэш" для HTML, CSS, JS
  if (e.request.url.match(/\.(html|css|js|json)$/)) {
    e.respondWith(
      fetch(e.request)
        .then((response) => {
          // Если сеть ответила, кладем свежую версию в кэш
          const responseClone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(e.request, responseClone);
          });
          return response;
        })
        .catch(() => {
          // Если сети нет, берем из кэша
          return caches.match(e.request);
        })
    );
  } else {
    // Для остальных файлов (картинки, шрифты) - сначала кэш, потом сеть
    e.respondWith(
      caches.match(e.request).then((response) => {
        return response || fetch(e.request);
      })
    );
  }
});

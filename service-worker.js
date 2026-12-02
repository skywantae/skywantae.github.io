const CACHE_NAME = 'kostat-pwa-v1.0.200'; // {AUTO_REPLACE_CACHE_VERSION}

const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './updater.js',
  './manifest.json',
  './icon.png',
  './logo.png'
];

// 1. Install Event: 초기 캐싱 및 즉시 skipWaiting
self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      console.log('[Service Worker] Caching updated assets');
      return cache.addAll(ASSETS_TO_CACHE);
    })
  );
});

// 2. Activate Event: 구버전의 모든 캐시를 강제 삭제 및 즉시 제어권 획득
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cache => {
          if (cache !== CACHE_NAME) {
            console.log('[Service Worker] Purging old cache:', cache);
            return caches.delete(cache);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// 3. Fetch Event: 정적 에셋은 Stale-While-Revalidate(0ms 즉시 응답 + 백그라운드 갱신), HTML/version.json은 Network-First
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  const url = event.request.url;
  // 외부 API 및 Firestore/Auth 호출은 캐시 제외
  if (
    url.includes('api.github.com') ||
    url.includes('raw.githubusercontent.com') ||
    url.includes('firestore.googleapis.com') ||
    url.includes('identitytoolkit.googleapis.com')
  ) {
    return;
  }

  const reqUrl = new URL(url);
  const isNetworkFirst = (
    event.request.mode === 'navigate' ||
    reqUrl.pathname.endsWith('/index.html') ||
    reqUrl.pathname.endsWith('/version.json') ||
    reqUrl.pathname === '/' ||
    reqUrl.pathname.endsWith('/')
  );

  if (isNetworkFirst) {
    event.respondWith(
      fetch(event.request)
        .then(networkResponse => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then(cache => {
              cache.put(event.request, responseClone);
            });
          }
          return networkResponse;
        })
        .catch(() => {
          return caches.match(event.request).then(cachedResponse => {
            return cachedResponse || new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
          });
        })
    );
    return;
  }

  // 정적 스크립트/스타일/데이터 번들은 캐시 우선 즉시 반환 + 백그라운드 최신화
  event.respondWith(
    caches.match(event.request).then(cachedResponse => {
      const fetchPromise = fetch(event.request)
        .then(networkResponse => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then(cache => {
              cache.put(event.request, responseClone);
            });
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || fetchPromise.then(r => r || new Response('Offline', { status: 503, statusText: 'Service Unavailable' }));
    })
  );
});

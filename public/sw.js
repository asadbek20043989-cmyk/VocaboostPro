// VocaBoost PWA Service Worker — Offline rejim va tezkor kesh
// Quyidagi kesh nomidagi belgi build paytida (vite.config.ts) har safar yangi qiymatga almashadi — har yangilanishda eski kesh o'zi tozalanadi
const CACHE_NAME = 'vocaboost-__BUILD_ID__';
const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.png',
  '/logo.png',
  '/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      return cache.addAll(PRECACHE_URLS).catch(() => {});
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => {
      return Promise.all(
        keys.map(key => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);

  // Faqat GET so'rovlarni keshlaymiz
  if (event.request.method !== 'GET') return;

  // Begona manbalar (masalan, talaffuz audiosi) Service Worker'dan o'tmaydi: audio Range so'rovlari va CORS xatolari bo'lmasin
  if (url.origin !== self.location.origin) return;

  // Firebase REST yoki Netlify funksiyalarini keshga olmaymiz
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/.netlify/') || url.hostname.includes('firebaseio.com') || url.hostname.includes('googleapis.com')) {
    return;
  }

  // Nomida hash bor fayllar (/assets/*) hech qachon o'zgarmaydi: Cache First
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(event.request).then(cached => {
        if (cached) return cached;
        return fetch(event.request).then(response => {
          if (response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
          }
          return response;
        });
      })
    );
    return;
  }

  // Nomi o'zgarmas, lekin mazmuni yangilanishi mumkin bo'lgan fayllar (rasm, json, shrift): Stale-While-Revalidate —
  // darhol keshdan beriladi, fonda yangisi olinib keyingi safar ishlatiladi (eski fayl abadiy qolib ketmaydi)
  if (
    url.pathname.startsWith('/icons/') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.woff2') ||
    url.pathname.endsWith('.json')
  ) {
    event.respondWith(
      caches.match(event.request).then(cached => {
        const network = fetch(event.request).then(response => {
          if (response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
          }
          return response;
        }).catch(() => cached);
        return cached || network;
      })
    );
    return;
  }

  // HTML va sahifalar: Network First with Cache Fallback
  event.respondWith(
    fetch(event.request)
      .then(response => {
        if (response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => {
        return caches.match(event.request).then(cached => {
          if (cached) return cached;
          if (event.request.headers.get('accept')?.includes('text/html')) {
            return caches.match('/index.html');
          }
        });
      })
  );
});

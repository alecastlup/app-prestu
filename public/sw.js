self.addEventListener('install', (e) => {
  console.log('[Service Worker] Install');
});

self.addEventListener('fetch', (e) => {
  // Estrategia de red solamente para evitar problemas de caché en desarrollo
  e.respondWith(fetch(e.request));
});

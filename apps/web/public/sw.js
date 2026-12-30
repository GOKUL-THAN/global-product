// Makes the app installable and shows a plain message when offline. Nothing from the API or the app is cached.
self.addEventListener('install', (e) => { e.waitUntil(caches.open('gm-offline-1').then((c) => c.add('/offline.html'))); self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => caches.match('/offline.html')));
});

/* Vehicle Manager service worker
   Network-first for the app's own files (always fresh when online),
   cached copy when offline. Cross-origin requests (Firebase, photos,
   fonts) are left to the browser, except Chart.js which is cached. */
const CACHE = 'vm-v1';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/styles.css',
  'js/firebase-config.js', 'js/cloud.js', 'js/store.js', 'js/sound.js', 'js/photos.js', 'js/charts.js', 'js/demo.js', 'js/app.js',
  'icons/icon-192.png', 'icons/icon-512.png',
];
const CDN_OK = /^https:\/\/(cdnjs\.cloudflare\.com|www\.gstatic\.com\/firebasejs)\//;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  if (!sameOrigin && !CDN_OK.test(req.url)) return;
  if (sameOrigin && url.search.includes('mockfirebase')) return;

  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});

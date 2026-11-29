/* Service worker: aplikasi tetap bisa dibuka tanpa internet & bisa di-install (PWA) */
const CACHE = 'oil-boom-planner-v7';
const ASSETS = [
  './', 'index.html', 'css/style.css',
  'js/geometry.js', 'js/optimizer.js', 'js/report.js', 'js/app.js', 'js/onboarding.js',
  'manifest.webmanifest', 'assets/pertamina-logo.png', 'assets/qris-donasi.webp',
  'icons/icon.svg', 'icons/icon-maskable.svg', 'icons/icon-192.png', 'icons/icon-512.png',
  'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// network-first: selalu ambil versi terbaru bila online, pakai cache bila offline
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});

/* Apka otwiera się od razu z pamięci telefonu, także bez zasięgu. Nowa wersja dociąga się w tle i wchodzi przy następnym otwarciu. */
const CACHE = 'ile-2';
const FILES = ['./', 'logika.js', 'apka.js', 'ucho.js', 'mikrofon.js', 'silnik/vosk.js', 'manifest.webmanifest', 'ikona-192.png', 'ikona-512.png'];

/* Wszystkie pliki naraz i prosto z serwera: pół starej apki i pół nowej to zepsuta apka.
   Nagłówek „no-cache” jest po to, żeby przeglądarka nie trzymała skryptów na boku i zawsze pytała tutaj. */
async function refresh() {
  const all = await Promise.all(FILES.map(f => fetch(f, { cache: 'no-cache' })));
  if (!all.every(r => r.ok)) throw new Error('nie wszystkie pliki');
  const ready = await Promise.all(all.map(async r => new Response(await r.blob(), { headers: { 'content-type': r.headers.get('content-type'), 'cache-control': 'no-cache' } })));
  const cache = await caches.open(CACHE);
  await Promise.all(ready.map((r, i) => cache.put(FILES[i], r)));
}

self.addEventListener('install', e => e.waitUntil(refresh().then(() => self.skipWaiting())));

/* Silnik mowy trzyma ucho.js we własnej szufladzie „ile-silnik-…”: jest duży i się nie zmienia, więc nie dociąga się co otwarcie. */
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(keys => Promise.all(keys.filter(k => k !== CACHE && !k.startsWith('ile-silnik-')).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));

/* Strona odzywa się, gdy już w całości działa, więc odświeżenie nie podmieni jej skryptów w trakcie otwierania. */
self.addEventListener('message', e => e.waitUntil(refresh().catch(() => {})));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !/^https?:/.test(e.request.url)) return;
  const own = new URL(e.request.url).origin === location.origin;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const saved = await cache.match(e.request, { ignoreSearch: e.request.mode === 'navigate' });
    if (saved && own) return saved;
    const fresh = fetch(e.request).then(r => {
      if (!own && (r.ok || r.type === 'opaque')) cache.put(e.request, r.clone());       // krój pisma
      return r;
    });
    if (!saved) return fresh;
    e.waitUntil(fresh.catch(() => {}));
    return saved;
  }));
});

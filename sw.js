// Service Worker: die App funktioniert nach dem ersten Laden auch offline.
// Netz zuerst, der Cache dient als Rückfall. So ist nach einem Update sofort die neue Version da.
// Bei jeder Änderung an den App-Dateien die Nummer in CACHE hochzählen.
//
// Alle Apps der Spieletafel liegen auf derselben Adresse (spieletafel.github.io) und teilen sich deshalb
// den Cache-Speicher. Aufgeräumt werden nur die eigenen alten Caches (PREFIX), nie die der anderen Apps.
const PREFIX = 'wizard-zaehler-v';
const CACHE = 'wizard-zaehler-v3';
const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './js/game.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './docs/regeln.html',
];

self.addEventListener('install', (event) => {
  // „reload“ umgeht den HTTP-Cache des Browsers, sonst könnten alte Dateien im neuen Cache landen.
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function ausCache(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  // Nur Seitenaufrufe bekommen die Startseite. Fehlende Skripte oder Bilder bleiben ein Fehler.
  const start = request.mode === 'navigate' ? await cache.match('./index.html') : null;
  return start ?? Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.status === 200) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
        }
        return response;
      })
      .catch(() => ausCache(request)),
  );
});

// All of Gab's GitHub Pages apps share one origin, so every name here starts with "xplorer-"
// and nothing outside that prefix is ever read or deleted.
importScripts('js/release.js');
const SHELL = `xplorer-shell-${self.XPLORER_RELEASE}`;
const FILES = ['./', 'index.html', 'css/style.css', 'js/release.js', 'js/core.js', 'js/route.js', 'js/print.js', 'js/app.js', 'data/places.json', 'data/streets.json', 'manifest.webmanifest', 'icons/icon.svg'];

// The whole release is saved together, past the browser's own cache, so versions never mix.
self.addEventListener('install', e => e.waitUntil(
  caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('xplorer-shell-') && k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || e.request.cache === 'no-store' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(SHELL).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});

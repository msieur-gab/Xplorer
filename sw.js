// All of Gab's GitHub Pages apps share one origin, so every name here starts with "xplorer-"
// and nothing outside that prefix is ever read or deleted.
importScripts('js/release.js');
const SHELL = `xplorer-shell-${self.XPLORER_RELEASE}`;
const FILES = ['./', 'index.html', 'css/style.css', 'js/release.js', 'js/core.js', 'js/route.js', 'js/print.js', 'js/ui.js', 'js/camera.js', 'js/glance.js', 'js/phone.js', 'js/app.js', 'data/cities.json', 'manifest.webmanifest', 'icons/icon.svg'];

// A city's streets and places are saved the first time they are opened, and kept from then on.
const DATA = new URL('data/', self.registration.scope).href;
async function cityFiles() {
  const out = new Set();
  for (const k of await caches.keys()) if (k.startsWith('xplorer-shell-') && k !== SHELL)
    for (const r of await (await caches.open(k)).keys()) if (r.url.startsWith(DATA)) out.add(r.url);
  return [...out];
}

// The whole release is saved together, past the browser's own cache, so versions never mix.
// The cities already on this phone come along with it; a file that no longer exists is left behind.
self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(async c => {
  const kept = await cityFiles();
  await c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
  await Promise.all(kept.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
}).then(() => self.skipWaiting())));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('xplorer-shell-') && k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || e.request.cache === 'no-store' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(SHELL).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true }); if (hit) return hit;
    const r = await fetch(e.request);
    if (r.ok && e.request.url.startsWith(DATA)) c.put(e.request, r.clone());
    return r;
  }));
});

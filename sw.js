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
  const cities = await (await c.match('data/cities.json')).json(); await c.addAll(cities.map(id => new Request(`data/${id}/city.json`, { cache: 'reload' })));   // the app starts by reading what each city is
  await Promise.all(kept.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
  // Up to release 44 a city was one piece. A phone that has it gets all its neighbourhoods now, or keeps its old release: it must work without a connection.
  for (const u of kept.filter(u => u.endsWith('/streets.json') && u.slice(DATA.length).split('/').length === 3)) {
    const dir = u.slice(0, -'streets.json'.length); if (kept.some(k => k.startsWith(dir) && k.slice(dir.length).includes('/'))) continue;
    const { areas } = await (await fetch(new Request(dir + 'city.json', { cache: 'reload' }))).json();
    await c.addAll(Object.keys(areas).flatMap(k => ['streets.json', 'places.json'].map(f => new Request(`${dir}${k}/${f}`, { cache: 'reload' }))));
  }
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

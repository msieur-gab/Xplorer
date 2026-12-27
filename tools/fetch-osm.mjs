// Saves the streets of the walking areas, and named places for checking pins.
import { writeFileSync } from 'node:fs';
const AREAS = {
  'ciutat-vella': '39.4680,-0.3900,39.4840,-0.3690',      // El Carmen, Plaça de la Reina, Plaça de la Mare de Déu
  'russafa': '39.4570,-0.3810,39.4685,-0.3660',
  'cabanyal': '39.4640,-0.3350,39.4800,-0.3210'
};
const HOSTS = ['https://overpass-api.de', 'https://overpass.private.coffee'];
const wait = s => new Promise(r => setTimeout(r, s * 1000));
async function ask(q) {
  for (let turn = 0; turn < 3; turn++) for (const h of HOSTS) {
    try {
      const r = await fetch(h + '/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'User-Agent': 'Xplorer (github.com/msieur-gab/Xplorer)' }, signal: AbortSignal.timeout(60000) });
      console.log(h, r.status);
      if (r.ok) { const e = (await r.json()).elements; if (e.length) return e; }
    } catch (e) { console.log(h, e.message); }
    await wait(8);
  }
  throw new Error('No street service answered');
}
const n = x => +x.toFixed(5), streets = new Map(), named = new Map();
for (const [area, box] of Object.entries(AREAS)) {
  for (const w of await ask(`[out:json][timeout:50];way[highway~"^(pedestrian|footway|living_street|residential|service|steps|path|unclassified|tertiary|secondary|primary)$"][footway!~"sidewalk|crossing"](${box});out geom;`))
    if (w.geometry) streets.set(w.id, w.geometry.map(g => [n(g.lat), n(g.lon)]));
  await wait(5);
  for (const e of await ask(`[out:json][timeout:50];(nwr[name][~"^(amenity|tourism|historic)$"~"."](${box});nwr[tourism=artwork](${box}););out tags center;`))
    named.set(e.type + e.id, { area, at: [n(e.lat ?? e.center.lat), n(e.lon ?? e.center.lon)], name: e.tags.name, kind: e.tags.amenity ?? e.tags.tourism ?? e.tags.historic, hours: e.tags.opening_hours, artist: e.tags.artist_name });
  await wait(5);
}
writeFileSync('data/streets.json', JSON.stringify([...streets.values()]) + '\n');
writeFileSync('data/osm-named.json', '[\n' + [...named.values()].map(x => JSON.stringify(x)).join(',\n') + '\n]\n');
console.log(streets.size, 'streets', named.size, 'named places');

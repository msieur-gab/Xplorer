// Saves the streets of each city's boxes, shared out over its neighbourhoods (tools/split.mjs) ("osm" in data/<country>/<city>/city.json), and named places for checking pins.
//   node tools/fetch-osm.mjs              every city in data/cities.json
//   node tools/fetch-osm.mjs de/munich    only these
import { readFileSync, writeFileSync } from 'node:fs';
import { split } from './split.mjs';
const json = f => JSON.parse(readFileSync(f, 'utf8'));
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
const n = x => +x.toFixed(5);
for (const id of process.argv.slice(2).length ? process.argv.slice(2) : json('data/cities.json')) {
  const dir = `data/${id}/`, streets = new Map(), named = new Map();
  for (const [area, box] of Object.entries(json(dir + 'city.json').osm)) {
    for (const w of await ask(`[out:json][timeout:50];way[highway~"^(pedestrian|footway|living_street|residential|service|steps|path|unclassified|tertiary|secondary|primary)$"][footway!=sidewalk](${box});out geom;`))
      if (w.geometry) streets.set(w.id, [w.tags.footway === 'crossing' ? 'crossing' : w.tags.highway, w.tags.name ?? '', ...w.geometry.map(g => [n(g.lat), n(g.lon)])]);   // its kind, its name, then its points
    await wait(5);
    for (const e of await ask(`[out:json][timeout:50];(nwr[name][~"^(amenity|tourism|historic)$"~"."](${box});nwr[tourism=artwork](${box}););out tags center;`))
      named.set(e.type + e.id, { area, at: [n(e.lat ?? e.center.lat), n(e.lon ?? e.center.lon)], name: e.tags.name, kind: e.tags.amenity ?? e.tags.tourism ?? e.tags.historic, hours: e.tags.opening_hours, artist: e.tags.artist_name });
    await wait(5);
  }
  split(dir, [...streets.values()]);
  writeFileSync(dir + 'osm-named.json', '[\n' + [...named.values()].map(x => JSON.stringify(x)).join(',\n') + '\n]\n');
  console.log(id, streets.size, 'streets', named.size, 'named places');
}

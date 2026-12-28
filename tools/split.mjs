// Gives every neighbourhood its own streets: data/<country>/<city>/<neighbourhood>/streets.json holds each street that comes within
// REACH of one of its places, so the maps of two neighbours overlap and a way never stops at an edge. What belongs to none stays in the city's own streets.json.
//   node tools/split.mjs es/valencia    after adding or moving places. Nothing is downloaded.
import { readFileSync, writeFileSync } from 'node:fs';
const REACH = 500;                                                          // metres. From 400 on, every way is the same as with the whole city
const json = f => JSON.parse(readFileSync(f, 'utf8'));
export function split(dir, streets) {
  const flat = ([la, lo]) => [lo * 111320 * Math.cos(la * Math.PI / 180), la * 110540];
  const off = (p, a, b) => { const x = b[0] - a[0], y = b[1] - a[1], l = x * x + y * y, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / l)) : 0; return Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * y); };
  const lines = streets.map(w => w.slice(2).map(flat)), used = new Set(), save = (f, l) => writeFileSync(f, JSON.stringify(l) + '\n');
  for (const k of Object.keys(json(dir + 'city.json').areas)) {
    const spots = json(`${dir}${k}/places.json`).map(p => flat(p.at));
    const mine = streets.filter((w, i) => { const yes = lines[i].some((b, j, l) => j && spots.some(p => off(p, l[j - 1], b) <= REACH)); if (yes) used.add(i); return yes; });
    save(`${dir}${k}/streets.json`, mine); console.log(dir + k, mine.length, 'streets');
  }
  const rest = streets.filter((w, i) => !used.has(i)); save(dir + 'streets.json', rest); console.log(dir, rest.length, 'streets in between');
}
// All streets of a city again, each once.
export const whole = dir => { const all = new Map(); for (const k of ['', ...Object.keys(json(dir + 'city.json').areas).map(k => k + '/')]) for (const w of json(`${dir}${k}streets.json`)) all.set(String(w), w); return [...all.values()]; };
if (import.meta.url === `file://${process.argv[1]}`) for (const id of process.argv.slice(2)) split(`data/${id}/`, whole(`data/${id}/`));

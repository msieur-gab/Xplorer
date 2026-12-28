// node tests/test.js
const C = require('../js/core.js'), assert = require('assert'), fs = require('fs');
const city = id => ({ id, ...require(`../data/${id}/city.json`) }), parts = id => Object.keys(city(id).areas), load = id => parts(id).flatMap(k => require(`../data/${id}/${k}/places.json`).map(p => ({ ...p, area: k, xy: C.xy(...p.at) })));
const waysOf = (id, l = ['', ...parts(id).map(k => k + '/')]) => [...new Map(l.flatMap(k => require(`../data/${id}/${k}streets.json`)).map(w => [String(w), w])).values()];   // as the app puts them together
// Valencia: the first city, and the one the tests below know by heart.
C.city(city('es/valencia'));
const P = load('es/valencia'), by = id => P.find(p => p.id === id);
const at = s => Date.parse(s + '+01:00');
assert.equal(C.side([0, 0], [0, 10], [-20, 20]), 'left');
assert.equal(C.side([0, 0], [0, 10], [20, 20]), 'right');
assert.equal(C.side([0, 0], [0, -10], [20, -20]), 'left');
assert.equal(C.side([0, 0], [0, 10], [0, 40]), 'ahead');
assert.equal(C.side([0, 0], [0, 10], [0, -40]), 'behind');
const T = (id, s, want) => assert.equal(C.timely(by(id), at(s)), want, id + ' ' + s);
T('viba', '2026-12-27T13:00', false); T('viba', '2026-12-27T21:00', true); T('viba', '2026-12-28T01:00', true); T('viba', '2026-12-28T02:00', false);
T('moret', '2026-12-27T12:00', true); T('moret', '2026-12-27T23:00', false);
T('cccc', '2026-12-28T12:00', false); T('cccc', '2026-12-27T12:00', true);
T('rentaora', '2026-12-27T13:00', true); T('rentaora', '2026-12-28T13:00', false); T('rentaora', '2026-12-31T21:00', false);
T('botijo', '2027-01-01T13:00', false); T('radiocity', '2026-12-29T01:30', true);
C.RULES.openOnly = false; T('cccc', '2026-12-28T12:00', true); assert.equal(C.isOpen(by('cccc'), at('2026-12-28T12:00')), false); C.RULES.openOnly = true;   // the settings can show every place
// A closed place says when it opens; one that is open but better later says so too.
const N = (id, s, want) => { const n = C.next(by(id), at(s)); assert.deepEqual(n && [n.days, n.day, n.h, n.early], want, id + ' next ' + s); };
N('cccc', '2026-12-28T18:00', [1, 2, 10, false]); N('jimmy', '2026-12-28T18:00', [0, 1, 20, false]); N('pilareta', '2026-12-28T18:00', [0, 1, 19, true]); N('angel', '2026-12-26T23:30', [3, 2, 10.5, false]); N('moret', '2026-12-28T22:00', [1, 2, 8, false]);
const b = by('valldigna').xy, seen = new Set();
const c = C.choose(P.filter(p => p.kind === 'see'), seen, [b[0] - 50, b[1] + 1], [b[0] - 35, b[1] + 1], at('2026-12-27T12:00'));
assert.equal(c.p.id, 'valldigna'); assert.equal(c.side, 'ahead');
assert.equal(C.compass([0, 0], [10, 10]), 'north-east'); assert.equal(C.compass([0, 0], [-10, 0]), 'west'); assert.equal(C.compass([0, 0], [-1, 10]), 'north');
assert.equal(C.far(1234), '1.2 km'); assert.equal(C.far(430), '450 m'); assert.equal(C.far(62), '60 m');
assert.ok(C.nearest(P, new Set(), C.xy(39.4700, -.3760), at('2026-12-27T12:50')));
const files = fs.readFileSync(__dirname + '/../sw.js', 'utf8').match(/FILES = \[(.*?)\]/)[1].match(/'[^']+'/g).map(f => f.slice(1, -1));
files.forEach(f => assert.ok(fs.existsSync(__dirname + '/../' + f), f));
global.Core = C; const R = require('../js/route.js');
assert.equal(Math.round(R.diff(350, 10)), 20); assert.equal(Math.round(R.diff(10, 350)), -20); assert.equal(Math.round(R.deg([0, 0], [10, 0])), 90);
const L = R.measure([[0, 0], [0, 50], [50, 50], [50, 100]]); assert.deepEqual(L.turns.map(t => [Math.round(t.s), t.d > 0 ? 'right' : 'left']), [[50, 'right'], [100, 'left']]);
const streetsOf = (id, l) => { const segs = []; for (const w of waysOf(id, l).map(w => w.filter(p => typeof p !== 'string'))) for (let i = 1; i < w.length; i++) segs.push([C.xy(...w[i - 1]), C.xy(...w[i])]); return segs; };
const G = R.graph(streetsOf('es/valencia')), starts = { reina: [39.4745, -.3752], serrans: [39.4790, -.3760], russafa: [39.4615, -.3730], cabanyal: [39.4700, -.3310] };
for (const [n, s] of Object.entries(starts)) { const a = C.xy(...s), q = C.nearest(P, new Set(), a, at('2026-12-28T11:00')), w = R.find(G, a, q.xy); assert.ok(w, n); const d = C.dist(a, q.xy); assert.ok(w.length < d * 3 + 120, n); console.log(n, '->', q.name, Math.round(d), 'm straight,', Math.round(w.length), 'm walking,', w.turns.length, 'turns'); }
// The neighbourhood you chose is the one you see, even when you stand in another that touches it.
const door = by('valldigna').xy; assert.equal(C.zone(P, door), 'carmen'); assert.equal(C.area(P, door, 'centre'), 'centre'); assert.equal(C.area(P, door, null), 'carmen');
// A real way, not a dotted line, from every corner around Ruzafa to each of its places: big avenues can be crossed.
{
  const near = streetsOf('es/valencia').map(g => g[0]), far = [];
  for (let la = 39.459; la < 39.4672; la += .0016) for (let lo = -.3775; lo < -.363; lo += .0022) {
    const c = C.xy(la, lo), from = near.reduce((b, p) => C.dist(p, c) < C.dist(b, c) ? p : b);
    for (const p of P.filter(p => p.area === 'russafa')) { if (!R.way(G, from, p.xy)) far.push(`${C.geo(from).map(x => x.toFixed(5))} to ${p.id}`); }
  }
  assert.deepEqual(far, []);
  const from = C.xy(39.4634, -.3729), l = P.filter(p => p.area === 'russafa').map(p => p.xy); R.ways(G, from, l).forEach((w, i) => assert.ok(Math.abs(w.length - R.way(G, from, l[i]).length) < .01, 'one search for all finds the same ways'));
  const a = C.xy(39.46697, -.36888), b = by('dor').xy; assert.ok(R.way(G, a, b).length < 1.5 * C.dist(a, b) + 100, 'Gran Via can be crossed');
}
// The time on a card: five minutes a place and the walk between them, said in half hours.
assert.equal(C.wander([]), 0); assert.equal(Math.round(C.wander([{ xy: [0, 0] }, { xy: [0, 700] }])), 23);
assert.deepEqual([12, 30, 50, 94, 168, 230].map(C.spell), ['about 20 min', 'about 30 min', 'about 1 h', 'about 1 h 30', 'about 3 h', 'about 4 h']);
// Every city: its files, its neighbourhoods, and every place reachable on foot from another.
for (const id of require('../data/cities.json')) {
  const c = city(id); C.city(c);
  waysOf(id).forEach((w, i) => assert.ok(typeof w[0] === 'string' && typeof w[1] === 'string' && w.length > 3, `${id}: street ${i} has no kind, no name field or too few points`));
  for (const k of ['name', 'centre', 'timeZone', 'areas', 'osm']) assert.ok(c[k], `${id}: city.json needs ${k}`);
  const L = load(id), g = R.graph(streetsOf(id)), ids = new Set();
  for (const p of L) {
    assert.ok(['see', 'museum', 'art', 'cafe', 'eat', 'night', 'shop'].includes(p.kind), `${id}: ${p.id} has no tag`);
    assert.ok(!ids.has(p.id), `${id}: ${p.id} twice`); ids.add(p.id);
    assert.ok(L.some(q => q !== p && R.find(g, q.xy, p.xy)), `${id}: ${p.id} cannot be reached`);
  }
  (c.demo?.stops ?? []).forEach(k => assert.ok(ids.has(k), `${id}: demo stop ${k} is not a place`));
  // A neighbourhood on its own finds the same ways as the whole city. If not, a place was added or moved: node tools/split.mjs <city>
  for (const k of parts(id)) {
    const own = R.graph(streetsOf(id, [k + '/'])), l = L.filter(p => p.area === k).map(p => p.xy);
    for (const a of l.slice(0, 4)) { const A = R.ways(g, a, l), B = R.ways(own, a, l); A.forEach((w, i) => assert.ok(!w === !B[i] && (!w || Math.abs(w.length - B[i].length) < 1), `${id}/${k}: a way is not the same with its own streets`)); }
  }
  console.log(id, L.length, 'places');
}
const Pr = require('../js/print.js'), grey = Float32Array.from({ length: 6400 }, (_, i) => (i % 80) / 79 * 255), ink = Pr.dots(grey, 80, 80);
const sum = (a, b) => ink.reduce((s, v, i) => s + (i % 80 >= a && i % 80 < b ? v : 0), 0); assert.ok(sum(0, 20) > sum(30, 50) && sum(30, 50) > sum(60, 80));
(async () => {                                                         // the one-bit print holds the very same dots, and is a PNG others can read
  const zlib = require('zlib'), w = 83, h = 61, dots = Pr.dots(Float32Array.from({ length: w * h }, (_, i) => (i * 37) % 256), w, h);
  const f = Buffer.from(await (await Pr.png(dots, w, h)).arrayBuffer()); assert.deepEqual([...f.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  let idat = null;
  for (let at = 8; at < f.length;) {
    const n = f.readUInt32BE(at), type = f.toString('latin1', at + 4, at + 8);
    assert.equal(f.readUInt32BE(at + 8 + n), zlib.crc32(f.subarray(at + 4, at + 8 + n)), `${type}: wrong checksum`);
    if (type === 'IHDR') assert.deepEqual([f.readUInt32BE(at + 8), f.readUInt32BE(at + 12), f[at + 16], f[at + 17]], [w, h, 1, 0]);
    if (type === 'IDAT') idat = f.subarray(at + 8, at + 8 + n); at += 12 + n;
  }
  const raw = zlib.inflateSync(idat), row = 1 + Math.ceil(w / 8);
  for (let y = 0; y < h; y++) { assert.equal(raw[y * row], 0); for (let x = 0; x < w; x++) assert.equal(raw[y * row + 1 + (x >> 3)] >> (7 - (x & 7)) & 1, dots[y * w + x] ? 0 : 1, `dot ${x},${y}`); }
  console.log('all good');
})().catch(e => { console.error(e); process.exit(1); });

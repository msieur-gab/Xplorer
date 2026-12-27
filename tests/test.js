// node tests/test.js
const C = require('../js/core.js'), assert = require('assert'), fs = require('fs');
const city = id => ({ id, ...require(`../data/${id}/city.json`) }), load = id => require(`../data/${id}/places.json`).map(p => ({ ...p, xy: C.xy(...p.at) }));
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
const streetsOf = id => { const segs = []; for (const w of require(`../data/${id}/streets.json`)) for (let i = 1; i < w.length; i++) segs.push([C.xy(...w[i - 1]), C.xy(...w[i])]); return segs; };
const G = R.graph(streetsOf('es/valencia')), starts = { reina: [39.4745, -.3752], serrans: [39.4790, -.3760], russafa: [39.4615, -.3730], cabanyal: [39.4700, -.3310] };
for (const [n, s] of Object.entries(starts)) { const a = C.xy(...s), q = C.nearest(P, new Set(), a, at('2026-12-28T11:00')), w = R.find(G, a, q.xy); assert.ok(w, n); const d = C.dist(a, q.xy); assert.ok(w.length < d * 3 + 120, n); console.log(n, '->', q.name, Math.round(d), 'm straight,', Math.round(w.length), 'm walking,', w.turns.length, 'turns'); }
// Every city: its files, its neighbourhoods, and every place reachable on foot from another.
for (const id of require('../data/cities.json')) {
  const c = city(id); C.city(c);
  for (const k of ['name', 'centre', 'timeZone', 'areas', 'osm']) assert.ok(c[k], `${id}: city.json needs ${k}`);
  const L = load(id), g = R.graph(streetsOf(id)), ids = new Set();
  for (const p of L) {
    assert.ok(!ids.has(p.id), `${id}: ${p.id} twice`); ids.add(p.id);
    assert.ok(p.area in c.areas, `${id}: ${p.id} is in no neighbourhood of the city (${p.area})`);
    assert.ok(L.some(q => q !== p && R.find(g, q.xy, p.xy)), `${id}: ${p.id} cannot be reached`);
  }
  (c.demo?.stops ?? []).forEach(k => assert.ok(ids.has(k), `${id}: demo stop ${k} is not a place`));
  console.log(id, L.length, 'places');
}
const Pr = require('../js/print.js'), grey = Float32Array.from({ length: 6400 }, (_, i) => (i % 80) / 79 * 255), ink = Pr.dots(grey, 80, 80);
const sum = (a, b) => ink.reduce((s, v, i) => s + (i % 80 >= a && i % 80 < b ? v : 0), 0); assert.ok(sum(0, 20) > sum(30, 50) && sum(30, 50) > sum(60, 80));
console.log('all good');

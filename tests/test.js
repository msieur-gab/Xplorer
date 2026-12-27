// node tests/test.js
const C = require('../js/core.js'), assert = require('assert');
const P = require('../data/places.json').map(p => ({ ...p, xy: C.xy(...p.at) })), by = id => P.find(p => p.id === id);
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
const c = C.choose(P, seen, [b[0] - 50, b[1] + 1], [b[0] - 35, b[1] + 1], at('2026-12-27T12:00'));
assert.equal(c.p.id, 'valldigna'); assert.equal(c.side, 'ahead');
console.log('all good');

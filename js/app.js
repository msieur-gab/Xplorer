const $ = id => document.getElementById(id);
const { xy, dist, side, compass, nearest, far, choose, snap, RULES } = Core;
const TOUCH = { left: [180], right: [180, 160, 180], ahead: [90, 110, 90, 110, 90], here: [900], back: [350, 250, 350] };
let INK = '#000', PAPER = '#fff';
let places = [], segs = [], known = new Float32Array(0), hours = 2, W = null, whole = false, view, lock = null, watch = null, sim = null;

const touch = k => navigator.vibrate?.(TOUCH[k]);
const show = id => { ['home', 'walk', 'sum'].forEach(s => $(s).hidden = s !== id); guard(); };
const wide = () => ({ span: 240, x: 0, y: 0 });                          // the usual view of a walk, in metres across
// A row of a list: what it is, something about it, and what a tap does.
function item(name, about, pick) { const b = document.createElement('button'), s = document.createElement('small'); b.textContent = name; s.textContent = about; b.append(s); b.onclick = pick; return b; }
// The card is settled completely before the map is drawn, because its height decides the height of the map.
const say = (t, d = '', rate = false, offer = '') => {
  $('t').textContent = t; $('d').textContent = d; $('d').hidden = !d; $('rate').hidden = !rate;
  $('point').hidden = !offer; if (offer) $('point').textContent = offer; $('stay').hidden = true; bar(); draw();
};

// ---- the city: its streets and places ship with the app, one folder each (data/<country>/<city>/)
const FIRST = 'es/valencia';                                              // walks saved before there were cities were all here
let cities = [], city = null;
function closest(lat, lon) {
  const k = Math.cos(lat * Math.PI / 180), d = c => (c.centre[0] - lat) ** 2 + ((c.centre[1] - lon) * k) ** 2;
  return cities.reduce((a, b) => d(b) < d(a) ? b : a, cities[0])?.id;
}
async function enter(id) {
  if (city?.id === id) return;
  const c = cities.find(c => c.id === id) ?? cities[0], dir = `data/${c.id}/`, get = f => fetch(dir + f).then(r => r.json());
  const [ways, list] = await Promise.all([get('streets.json'), get('places.json')]);
  Core.city(c); city = c; net = null;
  segs = cut(ways); places = list.map(p => ({ ...p, xy: xy(...p.at) }));
  if (!(area in c.areas)) area = null;
  write('xplorer-city', c.id);
}
// Streets are cut into steps of 12 m at most. Each step knows its street and the street's kind: 0 main, 1 street, 2 alley or path.
const KIND = { primary: 0, secondary: 0, tertiary: 0, service: 2, footway: 2, path: 2, steps: 2 };
function cut(ways) {
  const out = [];
  ways.forEach((way, n) => {
    const named = typeof way[0] === 'string', w = named ? way.slice(1) : way, kind = named ? KIND[way[0]] ?? 1 : 1;   // a street's kind comes first
    for (let i = 1; i < w.length; i++) {
      const a = xy(...w[i - 1]), b = xy(...w[i]), m = Math.max(1, Math.ceil(dist(a, b) / 12));
      for (let k = 0; k < m; k++) {
        const p = u => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], g = [p(k / m), p((k + 1) / m)];
        g.kind = kind; g.way = n; out.push(g);
      }
    }
  });
  return out;
}
async function load() {
  try {
    cities = await Promise.all((await (await fetch('data/cities.json')).json()).map(async id => ({ id, ...await (await fetch(`data/${id}/city.json`)).json() })));
    const kept = read('xplorer-city'); await enter(cities.some(c => c.id === kept) ? kept : cities[0].id);
    try { localStorage.removeItem('xplorer-streets-1'); } catch {}
    $('state').textContent = ''; locate();
  } catch { $('state').textContent = 'The streets could not load. Reopen the app while online.'; }
}

// ---- drawing: black on white, and the greys between them
// Your walk carries a light. The streets it touched are in ink; around them the city shows in grey, weaker and weaker,
// until the unexplored is invisible (at 320 m; further when zoomed far out, or the light would be a thread). The same light on every map: walking, zoomed out, or looking back at a finished walk.
// Being led, the way ahead is lit too. Up close, the map also fades towards its edges. Holding the map shows every street.
const LOOK = { ink: [25, 100], light: [60, 320, 900], grey: 0.42, edge: [0.45, 1], halo: [240, 500], weight: [3.2, 1.7, 0.8] };
const lit = (d, far) => Math.max(ease(d, ...LOOK.ink), LOOK.grey * ease(d, LOOK.light[0], far));   // d: metres from the walk, or from the way ahead
// How far every step of street is from the way you are led, or from the place itself when there is no way. Worked out once.
function beside(R, goal) {
  if (W.beside?.R === R && W.beside.goal === goal) return W.beside.m;
  const m = new Float32Array(segs.length).fill(Infinity), pts = [goal], far = LOOK.light[2]; if (R) for (let d = 0; d < R.length; d += 16) pts.push(Route.point(R, d));
  segs.forEach(([a], i) => { for (const p of pts) if (Math.abs(p[0] - a[0]) < far && Math.abs(p[1] - a[1]) < far) m[i] = Math.min(m[i], dist(p, a)); });
  W.beside = { R, goal, m }; return m;
}
const ease = (d, from, to) => d <= from ? 1 : d >= to ? 0 : (t => 1 - t * t * (3 - 2 * t))((d - from) / (to - from));
const rgb = h => h.length === 4 ? [1, 2, 3].map(i => parseInt(h[i] + h[i], 16)) : [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
// The trail without the wobble of the GPS: a short running average, then its corners rounded.
function smooth(run) {
  let a = run.map((p, i) => i && i < run.length - 1 ? [(run[i - 1][0] + p[0] + run[i + 1][0]) / 3, (run[i - 1][1] + p[1] + run[i + 1][1]) / 3] : p);
  for (let k = 0; k < 2; k++) { const b = [a[0]]; for (let i = 1; i < a.length; i++) { const p = a[i - 1], q = a[i]; b.push([p[0] * .75 + q[0] * .25, p[1] * .75 + q[1] * .25], [p[0] * .25 + q[0] * .75, p[1] * .25 + q[1] * .75]); } if (a.length > 1) b.push(a.at(-1)); a = b; }
  return a;
}
function paint(cv, all, fit, W, known, pick) {
  const r = cv.getBoundingClientRect(), k = devicePixelRatio || 1;
  if (!r.width || !W) return;
  cv.width = r.width * k; cv.height = r.height * k;
  const c = cv.getContext('2d'); c.scale(k, k);
  c.fillStyle = PAPER; c.fillRect(0, 0, r.width, r.height);
  c.strokeStyle = c.fillStyle = INK; c.lineCap = c.lineJoin = 'round';
  const tr = W.trail; if (!tr.length) return;
  let cx, cy, s, q = 0, far = LOOK.light[1];
  if (fit) {
    const X = tr.map(p => p[0]), Y = tr.map(p => p[1]), a = Math.min(...X), b = Math.max(...X), d = Math.min(...Y), e = Math.max(...Y);
    cx = (a + b) / 2; cy = (d + e) / 2; far = Math.max(130, Math.min(far, Math.max(b - a, e - d) * 0.4));       // a short walk has a smaller light, and the frame leaves room for it to fade
    s = Math.min(r.width / (b - a + far * 1.9), r.height / (e - d + far * 1.9));
    if (pick) { [cx, cy] = pick.xy; s = Math.max(s, Math.min(r.width, r.height) / 320); }              // one place: come close enough to recognise the corner
  } else { [cx, cy] = tr.at(-1); cx += view.x; cy += view.y; s = Math.min(r.width, r.height) / view.span; q = W.rot * Math.PI / 180; far = Math.max(far, Math.min(60 / s, LOOK.light[2])); }
  const cos = Math.cos(q), sin = Math.sin(q);
  const P = p => { const x = (p[0] - cx) * s, y = (p[1] - cy) * s; return [r.width / 2 + x * cos - y * sin, r.height / 2 - x * sin - y * cos]; };
  const led = !fit && W.lead;
  // How much ink each step of street gets, in a few shades. Neighbouring steps of one street in one shade make one line.
  const way = led && W.goal && beside(W.route, W.goal), halo = all || led ? 0 : fit ? +!!pick : ease(view.span, ...LOOK.halo);
  const reach = Math.hypot(r.width, r.height) / 2 / s + 15, SHADES = 24;            // skip what is off the screen
  const I = rgb(INK), Q = rgb(PAPER), grey = n => `rgb(${I.map((v, j) => Math.round(Q[j] + (v - Q[j]) * n / SHADES)).join(',')})`;
  const lines = new Map(); let last = -2, run = null;
  const small = s < 0.2;                                                 // far out, unwalked alleys and paths are only noise
  segs.forEach((g, i) => {
    if (Math.abs(g[0][0] - cx) > reach || Math.abs(g[0][1] - cy) > reach) return;
    let a = all ? 1 : lit(Math.min(known[i] ?? Infinity, way ? way[i] : Infinity), far);
    if (!a || small && g.kind === 2 && a <= LOOK.grey) return;
    if (halo) { const [x, y] = P(g[0]); a *= 1 - halo * (1 - ease(Math.hypot(x / r.width * 2 - 1, y / r.height * 2 - 1), ...LOOK.edge)); }
    const n = Math.round(a * SHADES); if (!n) return;
    const key = n * 3 + g.kind;
    if (last === i - 1 && run.key === key && segs[last].way === g.way) run.push(g[1]);
    else { run = [g[0], g[1]]; run.key = key; (lines.get(key) ?? lines.set(key, []).get(key)).push(run); }
    last = i;
  });
  const thin = s >= 0.8 ? 1 : s >= 0.3 ? 0.65 : 0.45;                   // palest first and finest first, so ink sits on top
  [...lines.keys()].sort((a, b) => (a / 3 | 0) - (b / 3 | 0) || b % 3 - a % 3).forEach(key => {
    c.strokeStyle = grey(key / 3 | 0); c.lineWidth = LOOK.weight[key % 3] * thin; c.beginPath();
    for (const ln of lines.get(key)) { c.moveTo(...P(ln[0])); for (let j = 1; j < ln.length; j++) c.lineTo(...P(ln[j])); }
    c.stroke();
  });
  c.strokeStyle = INK;
  const line = (w, ink, path) => { c.strokeStyle = ink; c.lineWidth = w; c.beginPath(); path(); c.stroke(); c.strokeStyle = INK; };
  const gap = i => i && dist(tr[i - 1], tr[i]) > 60;                     // the phone slept here: nobody knows the way you took
  const runs = []; tr.forEach((p, i) => (i && !gap(i) ? runs.at(-1) : runs[runs.length] = []).push(p));
  const soft = runs.map(smooth), walked = () => soft.forEach(run => run.forEach((p, j) => j ? c.lineTo(...P(p)) : c.moveTo(...P(p))));
  line(7, PAPER, walked); line(led ? 2 : 3, INK, walked);
  c.setLineDash([2, 6]); line(2, INK, () => tr.forEach((p, i) => { if (gap(i)) { c.moveTo(...P(tr[i - 1])); c.lineTo(...P(p)); } })); c.setLineDash([]);
  if (led && W.goal) {                                                   // the way ahead is the strongest line on the map, dotted where it leaves the street
    const R = W.route, end = R ? R.path.at(-1) : tr.at(-1);
    if (R) { const ahead = () => { c.moveTo(...P(Route.point(R, W.along))); for (let d = W.along + 4; d < R.length; d += 4) c.lineTo(...P(Route.point(R, d))); c.lineTo(...P(end)); }; line(12, PAPER, ahead); line(7, INK, ahead); }
    c.setLineDash([0.1, 9]); line(5, INK, () => { c.moveTo(...P(end)); c.lineTo(...P(W.goal)); }); c.setLineDash([]);
  }
  const [hx, hy] = P(W.home);
  c.lineWidth = 3; c.fillStyle = PAPER; c.fillRect(hx - 8, hy - 8, 16, 16); c.strokeRect(hx - 8, hy - 8, 16, 16);
  c.fillStyle = INK;
  W.found.forEach(p => { c.fillStyle = PAPER; c.beginPath(); c.arc(...P(p.xy), 8, 0, 7); c.fill(); c.fillStyle = INK; c.beginPath(); c.arc(...P(p.xy), 5.5, 0, 7); c.fill(); if (p === pick) { c.lineWidth = 3; c.beginPath(); c.arc(...P(p.xy), 15, 0, 7); c.stroke(); } });
  if (led && W.goal) { const g = P(W.goal); for (const [n, ink] of [[17, PAPER], [14, INK], [9, PAPER], [5, INK]]) { c.fillStyle = ink; c.beginPath(); c.arc(...g, n, 0, 7); c.fill(); } c.fillStyle = INK; }
  if (!fit && (!led || W.lead.p?.gate)) W.near?.forEach(p => { c.fillStyle = PAPER; c.lineWidth = 2.5; c.beginPath(); c.arc(...P(p.xy), 6, 0, 7); c.fill(); c.stroke(); c.fillStyle = INK; });
  const face = facing();
  if (cv === $('map') && face !== null) {                                // where you are facing
    const [x, y] = P(tr.at(-1)), t = (face - (fit ? 0 : W.rot)) * Math.PI / 180;
    c.save(); c.translate(x, y); c.rotate(t); c.beginPath(); c.moveTo(0, -30); c.lineTo(11, -12); c.lineTo(-11, -12); c.fill(); c.restore();
  }
  if (!fit || cv === $('map')) { c.fillStyle = PAPER; c.lineWidth = 4; c.beginPath(); c.arc(...P(tr.at(-1)), 9, 0, 7); c.fill(); c.stroke(); }
  P.back = (x, y) => [(x - r.width / 2) / s + cx, cy - (y - r.height / 2) / s];                         // from the finished map back to the world
  return P;
}
// Beyond the known streets, an arrow at the edge of the map. While the map is turned, an N shows north.
function marks() {
  const cv = $('map'), r = cv.getBoundingClientRect(); if (!W?.trail.length || view.x || view.y) return;
  const p = W.trail.at(-1), R = Math.min(r.width, r.height) / 2 - 24, c = cv.getContext('2d');
  c.fillStyle = INK;
  if (W.goal && !W.route) {
    c.save(); c.translate(r.width / 2, r.height / 2); c.rotate((Route.deg(p, W.goal) - W.rot) * Math.PI / 180);
    c.beginPath(); c.moveTo(0, -R - 14); c.lineTo(12, -R + 10); c.lineTo(-12, -R + 10); c.fill(); c.restore();
  }
  if (W.rot) { const a = -W.rot * Math.PI / 180; c.font = '500 16px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; const x = r.width / 2 + Math.sin(a) * R, y = r.height / 2 - Math.cos(a) * R; c.save(); c.fillStyle = PAPER; c.beginPath(); c.arc(x, y, 13, 0, 7); c.fill(); c.restore(); c.fillText('N', x, y); }
}

// ---- which way the phone points
let compassAt = 0, compassDeg = null, drawnAt = 0;
const facing = () => Date.now() - compassAt < 3000 ? compassDeg : W && dist(...W.way ?? [[0, 0], [0, 0]]) > 5 ? Route.deg(...W.way) : null;
function point(e) {
  if (e.alpha === null || !e.absolute && e.type !== 'deviceorientationabsolute') return;
  const h = (360 - e.alpha) % 360;
  compassDeg = compassDeg === null ? h : (compassDeg + Route.diff(compassDeg, h) * 0.3 + 360) % 360; compassAt = Date.now();
  if (!$('north').hidden && Date.now() - drawnAt > 100) {                // the compass has a screen of its own
    drawnAt = Date.now(); const q = compassDeg * Math.PI / 180;
    $('needle').style.transform = `rotate(${-compassDeg}deg)`; $('compass').textContent = `You are facing ${compass([0, 0], [Math.sin(q), Math.cos(q)])}, ${Math.round(compassDeg)}°.`;
  }
  if (!W?.home || !$('pocket').hidden || Date.now() - drawnAt < 200) return;
  if (!W.sim && Date.now() - W.lastFix > 12e3) W.moving = false;
  drawnAt = Date.now();
  if (W.lead && !W.moving) guide(W.goal, W.title, W.trail.at(-1), false, W.now); else turnMap() && draw();
}
addEventListener('deviceorientationabsolute', point);
$('try').onclick = () => {
  $('north').hidden = false; $('compass').textContent = 'Waiting for a signal…';
  setTimeout(() => { if (Date.now() - compassAt > 3000) $('compass').textContent = 'No signal. Allow motion sensors for this site in Chrome. Until then, your direction comes from walking.'; }, 3000);
};
$('ok').onclick = () => { $('north').hidden = true; };
// While being led, what is ahead of you is at the top. While wandering, north is.
function turnMap() {
  const f = facing(), want = W.goal && f !== null ? f : 0;
  if (Math.abs(Route.diff(W.rot, want)) < (want ? 8 : 0.1)) return Math.abs(Route.diff(W.faced ?? -999, f ?? 0)) > 8 && (W.faced = f, true);
  W.rot = want; W.faced = f; return true;
}
// While being led, the map holds both you and the place, and comes closer as you do. Your own zoom always wins.
function frame() {
  if (view.mine) return; const m = W.lead && W.goal ? dist(W.trail.at(-1), W.goal) * 2.5 : 0;
  view.span = W.lead && W.goal ? [130, 180, 240, 340, 480, 700, 1000, 1500, 2200, 3000, 4200].find(n => n >= m) ?? 6000 : 240;
}
const draw = () => { if (!W) return; turnMap(); frame(); paint($('map'), whole, false, W, known); marks(); };

// ---- where to: a neighbourhood gives you a direction, not a route. Everything on the way still counts.
// A city you pick stays until the page is opened again; a real walk always goes by where you are.
let area = null, spotLL = null, chosen = false;
const left = ms => places.filter(p => Core.timely(p, ms) && !W?.found.some(f => f.id === p.id));   // still to find
const open4 = (k, ms) => left(ms).filter(p => p.area === k);
const now4 = () => RULES.openOnly ? ' open now' : '';                       // every count says what it counts
const things = n => n === 1 ? '1 discovery' : `${n || 'No'} discoveries`;
// Its nearest open discovery is the way in; being close to that counts as being in the neighbourhood.
function gate(k, pt, ms) {
  const l = open4(k, ms), p = (l.length ? l : places.filter(p => p.area === k)).sort((a, b) => dist(a.xy, pt) - dist(b.xy, pt))[0];
  return p && { id: 'area-' + k, gate: k, name: city.areas[k], text: '', xy: p.xy, r: 120 };
}
const inside = (k, pt) => places.some(p => p.area === k && dist(p.xy, pt) < 200);
function chips(box, list, pick) {
  box.replaceChildren(...list.map(([k, t]) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => pick(k); return b; }));
}
const land = c => new Intl.DisplayNames(['en'], { type: 'region' }).of(c.id.split('/')[0].toUpperCase());   // the folder says the country: es is Spain
const kmTo = c => Math.hypot((spotLL[0] - c.centre[0]) * 110.6, (spotLL[1] - c.centre[1]) * 111.3 * Math.cos(c.centre[0] * Math.PI / 180));
function whereTo() {
  // The selection comes first: countries, their cities, and the chosen neighbourhoods of the city you are looking at, nearest first.
  const spot = spotLL && xy(...spotLL), now = Date.now();
  const rows = Object.entries(city?.areas ?? {}).map(([k, name]) => {
    const g = spot && gate(k, spot, now), m = g ? dist(spot, g.xy) : Infinity, here = !!spot && inside(k, spot), n = `${things(open4(k, now).length)}${now4()}.`;
    return { k, name, m: here ? 0 : m, about: here ? `You are here. ${n}` : m < 50e3 ? `${far(m)} to the ${compass(spot, g.xy)}. ${n}${m > 2500 ? ' Ride there first.' : ''}` : n };
  });
  if (spot) rows.sort((a, b) => a.m - b.m);
  const row = (name, about, k) => { const b = item(name, about, () => { area = k; whereTo(); }); b.classList.toggle('on', k === area); return b; };
  const areas = document.createElement('div'); areas.className = 'pick';
  areas.append(...rows.map(r => row(r.name, r.about, r.k)), row(`Anywhere in ${city?.name}`, 'Start where you are, and see what comes.', null));
  const town = c => {
    const m = spotLL && kmTo(c), names = Object.values(c.areas), b = item(c.name, `${m === null ? '' : m < 15 ? 'You are here. ' : `${Math.round(m)} km away. `}${names.length} ${names.length === 1 ? 'neighbourhood' : 'neighbourhoods'} to explore.`,
      () => { chosen = true; enter(c.id).then(whereTo, () => { $('state').textContent = `${c.name} could not load. Try again while online.`; }); });
    b.className = 'town'; b.setAttribute('aria-expanded', c === city); return c === city ? [b, areas] : [b];
  };
  const lands = Map.groupBy ? Map.groupBy(cities, land) : cities.reduce((m, c) => m.set(land(c), [...m.get(land(c)) ?? [], c]), new Map());
  $('lands').replaceChildren(...[...lands].flatMap(([name, list]) => { const h = document.createElement('h2'); h.className = 'land'; h.textContent = name; return [h, ...list.flatMap(town)]; }));
}
// Your position is only read here if you already allowed it; nothing pops up.
function locate() {
  whereTo(); navigator.permissions?.query({ name: 'geolocation' }).then(s => s.state === 'granted' && navigator.geolocation.getCurrentPosition(async p => { const { latitude: la, longitude: lo } = p.coords; try { if (!W && !chosen) await enter(closest(la, lo)); } catch {} spotLL = [la, lo]; whereTo(); }, () => {}, { maximumAge: 60e3, timeout: 20000 })).catch(() => {});
}

// ---- walking
function begin(isSim) {
  W = { t0: 0, home: null, trail: [], found: [], seen: new Set(), last: -Infinity, active: null, late: false, lead: null, offer: null, met: 0, side: '', rating: null, rot: 0, goal: null, route: null, along: 0, tried: -Infinity, told: null, lined: false, moving: false, area, until: 0, title: '', log: [], sim: isSim, way: null, paused: 0, near: null };
  known = new Float32Array(segs.length).fill(Infinity); sought = 0; $('seek').hidden = true; view = wide(); show('walk'); say('Finding you…', 'This works best under open sky.');
}
let changing = null;
function fix(lat, lon, err, ms) {
  if (!W || changing || !city) return;                                  // no city yet: the next position will do
  const c = !W.home && !W.sim && closest(lat, lon);                     // the first position of a walk decides its city
  if (c && c !== city.id) { changing = enter(c).then(() => { if (W) W.area = area; }, () => {}).finally(() => { changing = null; }); return; }
  spot(xy(lat, lon), [+lat.toFixed(6), +lon.toFixed(6), Math.round(err)]);
  if (err > RULES.maxError) { if (!W.home) say('Finding you…', `GPS is within ${Math.round(err)} m. Waiting for better.`); return; }
  const raw = xy(lat, lon); W.gps = [+lat.toFixed(6), +lon.toFixed(6), Math.round(err)];
  const on = W.lead && W.route && Route.progress(W.route, raw, W.along);  // on the way you are led: do not hop to a parallel street
  const pt = on && on.off <= 12 ? Route.point(W.route, on.s) : snap(raw, segs, 20) || raw;
  if (!W.home) { W.city = city.id; W.home = pt; W.t0 = W.lastFix = ms; W.trail.push(pt); W.way = [pt, pt]; W.log.push({ t: ms, e: 'start' }); reveal(pt); return check(pt, ms); }
  const prev = W.trail.at(-1), step = dist(prev, pt), dt = (ms - W.lastFix) / 1000;
  if (step < 6) return check(pt, ms);
  if (W.lastFix && step / Math.max(dt, 1) > 4 && step > 40) return;     // a GPS jump, not a step
  W.lastFix = ms; W.trail.push(pt); reveal(pt);
  if (dist(W.way[1], pt) >= 12) W.way = [W.way[1], pt];
  check(pt, ms); draw();
}
// How close your path came to every step of street. The map draws from it.
function reveal(pt, into = known) { segs.forEach((g, i) => { const d = Math.min(dist(g[0], pt), dist(g[1], pt)); if (d < into[i]) into[i] = d; }); }
function check(pt, ms) {
  W.now = ms; keep(); seek();
  if (W.paused) return;
  const [a, b] = W.way, moving = W.moving = dist(a, b) > 5 && ms - W.lastFix < 12e3;
  if (W.lead) return follow(pt, moving, ms);
  if (hours && !W.late) {                                               // time to drift back: said once, never insisted on
    const need = dist(pt, W.home) * 1.4 / 70 + 5, left = hours * 60 - (ms - W.t0) / 60e3;
    if (left < need && dist(pt, W.home) > 40) { W.late = true; W.active = null; touch('back'); W.log.push({ t: ms, e: 'home' }); }
  }
  if (W.active) {
    const m = dist(pt, W.active.xy);
    if (m <= (W.active.r ?? RULES.arrive)) return arrive(W.active, ms);
    if (m < W.met - 18) return take(W.active, false);                   // your steps said yes
    if (m > W.met + 30 || ms - W.last > RULES.letGo) { W.log.push({ t: ms, e: 'let go', id: W.active.id }); W.active = null; }
  } else if (moving && !W.late && ms - W.last >= RULES.gap) {
    const c = choose(places, W.seen, a, b, ms);
    if (c) {
      W.last = ms; W.active = c.p; W.met = c.m; W.side = c.side; W.seen.add(c.p.id); W.rating = null;
      W.log.push({ t: ms, e: 'touch', id: c.p.id, side: c.side, m: Math.round(c.m) }); touch(c.side);
    }
  }
  if (!W.rating || W.until && ms > W.until) { W.until = 0; idle(); }
}
// Wandering: what is around, without names, and how far. Nothing to follow.
function idle() {
  const pt = W.trail.at(-1), all = left(W.now).map(p => ({ p, m: dist(pt, p.xy) })).sort((x, y) => x.m - y.m);
  W.near = all.filter(o => o.m <= RULES.sense).slice(0, 3).map(o => o.p); W.rating = null;
  const away = !W.late && W.area && !inside(W.area, pt) && gate(W.area, pt, W.now);
  const n = away ? all[0] : all.find(o => o.p.area === W.area) ?? all[0]; W.offer = W.late ? 'home' : W.active ?? (away || n?.p) ?? null;
  const offer = !W.offer ? '' : W.late ? 'Take me back' : 'Take me there';
  if (W.late) say('Time to drift back', `Your start is ${far(dist(pt, W.home))} to the ${compass(pt, W.home)}.`, false, offer);
  else if (W.active) say(W.side === 'ahead' ? 'Something ahead' : `Something on your ${W.side}`, `${far(dist(pt, W.active.xy))}. Walk towards it, or walk on.`, false, offer);
  else if (away) say(`${away.name}, ${far(dist(pt, away.xy))}`, `To the ${compass(pt, away.xy)}. ${W.near.length ? things(W.near.length) + ' around you on the way.' : 'Any street will do.'}`, false, offer);
  else if (W.near.length) say(`Something, ${far(all[0].m)}`, W.near.length > 1 ? `${W.near.length} discoveries around you.` : 'One discovery around you.', false, offer);
  else say('Just walk', n ? `Nearest discovery: ${far(n.m)} to the ${compass(pt, n.p.xy)}.` : places.length ? RULES.openOnly ? 'Nothing is open around here now.' : 'You have found everything here.' : 'The places did not load. Reopen the app while online.', false, offer);
}
function arrive(p, ms) {
  if (p.gate) {
    drop(); W.near = null; W.log.push({ t: ms, e: 'in', id: p.id }); touch('here'); W.rating = 'area'; W.until = ms + 45e3;
    return say(`You are in ${p.name}`, `${things(open4(p.gate, ms).length)}${now4()}. Take any street.`);
  }
  drop(); W.active = null; W.near = null; W.last = Math.max(W.last, ms - RULES.gap / 2); W.seen.add(p.id); W.found.push({ ...p, t: ms }); W.log.push({ t: ms, e: 'found', id: p.id });
  touch('here'); W.rating = p.id; say(p.name, p.text, true);
}
// Being led: only after a yes, by your steps or by a tap. Turn away and it lets go, without a word.
function take(p, asked) {
  view = wide(); W.active = null; W.rating = null; W.goal = W.route = null; W.lead = { p, asked, best: Infinity }; W.near = p ? [p] : null; if (p) W.seen.add(p.id);
  W.log.push({ t: W.now, e: asked ? 'asked' : 'followed', id: p?.id ?? 'home' }); check(W.trail.at(-1), W.now);
}
const drop = () => { W.lead = W.goal = W.route = null; W.lined = false; };
function follow(pt, moving, ms) {
  const { p, asked } = W.lead, goal = p ? p.xy : W.home;
  if (p?.gate) W.near = left(ms).filter(q => dist(pt, q.xy) <= RULES.sense).slice(0, 4);   // what you pass on the way
  const m = dist(pt, goal), end = W.goal === goal && W.route && W.route.length - W.along < 10 && m < 45;  // the way is walked: that is it, even if the pin is behind a wall
  if (end || m <= (p ? p.r ?? RULES.arrive : 25)) {
    if (p) return arrive(p, ms);
    drop(); W.late = false; hours = 0; touch('here'); W.rating = 'home'; return say('Back where you began', 'End the walk, or go on.');
  }
  W.hint = p && m < 60 ? ' ' + p.text : '';                              // close by: what to look for
  const go = guide(goal, p ? (asked === true || m < 60 ? p.name : asked === 'hint' ? hintOf(p) : 'Something for you') : 'Back to your start', pt, moving, ms);
  W.lead.best = Math.min(W.lead.best, go);
  // Asked for: it stays until you leave it.
  if (!asked && go > W.lead.best + 35) { W.log.push({ t: ms, e: 'let go', id: p?.id ?? 'home' }); drop(); if (p) W.last = ms; idle(); }
}

// Steps to a point: the next turn on screen, and a touch just before it. Returns the metres left.
let net = null;
const lead = (t, d) => { W.offer = 'stop'; say(t, d, false, W.lead.p ? 'Leave it' : 'Not yet'); };
function guide(goal, title, pt, moving, ms) {
  if (W.goal !== goal) { W.goal = goal; W.route = null; W.tried = -Infinity; }
  W.title = title;
  let at = W.route && Route.progress(W.route, pt, W.along);
  if (!W.route || at.off > 28) {
    if (ms - W.tried > 6000) {
      W.tried = ms; net ??= Route.graph(segs); W.route = Route.find(net, pt, goal); W.along = 0; W.told = null; W.lined = false;
      // Much longer than the crow flies: the streets in between are not in the app. Point the way, give no turns.
      if (W.route && W.route.length > 1.5 * dist(pt, goal) + 100) W.route = null;
      at = W.route && Route.progress(W.route, pt, 0);
    }
  }
  const R = W.route, course = Route.deg(...W.way), face = moving ? course : Date.now() - compassAt < 3000 ? compassDeg : null;
  if (R) W.along = at.s;
  const over = R && R.length - at.s < 6, way = over ? Route.deg(pt, goal) : R ? Route.deg(Route.point(R, at.s), Route.point(R, at.s + 16)) : Route.deg(pt, goal);
  const go = R ? R.length - at.s + dist(R.path.at(-1), goal) : dist(pt, goal), left = `${far(go)} to go.${W.hint}`, say = (t, d) => lead(t, d);
  const off = face === null ? null : Route.diff(face, way);
  if (!moving) {                                                        // standing: face the right way first
    if (off === null) { say(title, `Set off ${compass([0, 0], [Math.sin(way * Math.PI / 180), Math.cos(way * Math.PI / 180)])}. ${left}`); return go; }
    const ok = Math.abs(off) < (W.lined ? 35 : 22);
    if (ok && !W.lined) navigator.vibrate?.(60);
    W.lined = ok;
    say(title, ok ? `You are facing the right way. ${left}` : `${Math.abs(off) > 140 ? 'Turn around' : off < 0 ? 'Turn to your left' : 'Turn to your right'}. ${left}`); return go;
  }
  W.lined = false;
  if (Math.abs(off) > 120) { say(title, `It is behind you. ${left}`); return go; }
  if (!R || over) { say(title, `${Math.abs(off) < 40 ? 'Straight on' : off < 0 ? 'Bear left' : 'Bear right'}. ${left}`); return go; }
  const T = R.turns.find(t => t.s > at.s + 1), m = T ? T.s - at.s : Infinity, s = T && (T.d < 0 ? 'left' : 'right');
  if (m <= 24 && W.told !== T) { W.told = T; touch(s); W.log.push({ t: ms, e: 'turn', side: s }); }
  say(title, T && m <= 24 ? `Turn ${s} now. ${left}` : T && m < 150 ? `In ${far(m)}, turn ${s}. ${left}` : `Straight on. ${left}`);
  return go;
}

// ---- staying: nothing touches you, the clock waits, and you can see what else is close
function stay() {
  if (!W?.home || W.paused) return go();
  W.paused = Date.now(); W.held = W.lead; drop(); W.active = null; $('seek').hidden = true; const pt = W.trail.at(-1);
  W.near = left(W.now).map(p => ({ ...p, m: dist(pt, p.xy) })).filter(p => p.m < 230).sort((a, b) => a.m - b.m).slice(0, 3);
  bar(); $('t').textContent = here()?.name ?? 'Paused'; $('d').hidden = false;
  $('d').textContent = W.near.length ? 'Take your time. Also close by:' : 'Take your time. Nothing else' + (RULES.openOnly ? ' is open' : '') + ' close by.';
  $('rate').hidden = $('point').hidden = true; $('stay').hidden = false;
  $('near').replaceChildren(...W.near.map(p => item(p.name, ` ${far(p.m)}. ${p.text}`, () => go(p))));
  chips($('others'), Object.entries(city.areas).filter(([k]) => k !== W.area), k => { W.held = null; W.area = k; W.log.push({ t: Date.now(), e: 'area', id: k }); go(); });
  draw();
}
function go(p) {
  if (!W?.paused) return;
  const d = Date.now() - W.paused; W.t0 += W.sim ? 0 : d; W.last += W.sim ? 0 : d; W.paused = 0; W.near = null; idle();
  if (p) take(places.find(q => q.id === p.id), true); else if (W.held) take(W.held.p, W.held.asked);
  W.held = null; seek(true);
}
$('pause').onclick = stay;
// Under the map: Pocket and Pause while you walk. Ending is one step further, inside the pause, so it never happens by accident.
function bar() {
  const on = !!W?.home, still = !!W?.paused;
  $('pk').hidden = !on || still; $('pause').hidden = !on; $('pause').textContent = still ? 'Walk on' : 'Pause'; $('pause').classList.toggle('main', still);
  $('end').hidden = on && !still; $('end').textContent = on ? 'End walk' : 'Cancel';
}

// ---- hints: what is still to discover in the neighbourhood you are in. By kind and distance, never by name.
const HINT = { see: 'Something to see', art: 'Art on the street', cafe: 'A café', eat: 'Somewhere to eat', night: 'A bar for the evening', shop: 'A shop' };
const hintOf = p => p.hint ?? HINT[p.kind] ?? 'Something to discover';
const hhmm = h => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round(h % 1 * 60)).padStart(2, '0')}`;
function until(p, ms) {                                                   // when it closes, or stops being worth the walk
  const now = Core.local(ms), y = Core.local(ms - 864e5), end = (list, h) => list?.find(([a, b]) => h >= a && h < b)?.[1];
  const day = d => p.special?.[d.date] ?? p.hours?.[d.day], late = list => { const e = end(list, now.h + 24); return e === undefined ? undefined : e - 24; };   // a slot that began yesterday
  const shut = p.hours ? end(day(now), now.h) ?? late(day(y)) : Infinity, worth = end(p.when, now.h) ?? late(p.when);
  const t = Math.min(shut ?? Infinity, worth ?? Infinity); return isFinite(t) ? t : null;
}
const where = () => { const pt = W?.trail.at(-1); return pt && (Object.keys(city.areas).find(k => inside(k, pt)) ?? W.area); };
let sought = 0;
function seek(now) {                                                      // the button on the map: how many are left here
  if (!W || !now && Date.now() - sought < 10e3) return; sought = Date.now();
  const k = where(); $('seek').hidden = !k || !!W.paused; if (k) $('seek').textContent = `${open4(k, W.now ?? Date.now()).length} to discover`;
}
$('seek').onclick = () => {
  const k = where(), pt = W.trail.at(-1), ms = W.now ?? Date.now(); if (!k) return;
  const list = open4(k, ms).map(p => ({ p, m: dist(pt, p.xy) })).sort((a, b) => a.m - b.m);
  $('hints-t').textContent = `To discover in ${city.areas[k]}`;
  $('hints-l').replaceChildren(...list.map(({ p, m }) => {
    const t = Core.isOpen(p, ms) ? until(p, ms) : 'closed';
    return item(hintOf(p), ` ${far(m)} to the ${compass(pt, p.xy)}${t === null ? '' : t === 'closed' ? ', not open now' : `, until ${hhmm(t)}`}.`, () => { $('hints').close(); take(p, 'hint'); });
  }));
  $('hints-none').hidden = list.length > 0; $('hints').showModal();
};
$('hints-x').onclick = () => $('hints').close();
// The place you are at, if any: a picture belongs to it. Otherwise it marks a find of your own.
const here = () => { const p = W.found.at(-1); return p && dist(p.xy, W.trail.at(-1)) < 80 ? p : null; };
// A picture belongs to where the phone was when you took it: the GPS itself, not the nearest street, and never an old position.
let woke = 0; document.addEventListener('visibilitychange', () => { woke = Date.now(); });
function spot(at, gps) {
  if (!W) return; const now = Date.now(); W.raw = { at, gps, t: now };
  const s = W.shot; if (!s || gps[2] > 60 || s.done && (s.at ? now - s.done > 6e3 : now - s.done > 60e3)) return;
  if (s.at && !s.soft && gps[2] >= s.gps[2]) return;
  s.soft = false;
  s.at = at; s.gps = gps; if (s.p) { s.p.xy = at; s.p.gps = gps; delete s.p.unsure; s.tell?.(); keep(true); draw(); }
}
document.querySelectorAll('.shoot').forEach(b => b.onclick = () => {
  if (!W?.home) return; const l = W.raw, age = l ? Date.now() - l.t : Infinity;
  // Screen on and no news from the GPS means standing still. After the screen slept, an old position means nothing.
  W.shot = l && l.gps[2] <= 60 && age < 60e3 && l.t > woke ? { at: l.at, gps: l.gps, soft: age > 5e3 } : {}; keep(true); $('cam').click();
  if (!W.sim) navigator.geolocation?.getCurrentPosition(p => { const c = p.coords; spot(xy(c.latitude, c.longitude), [+c.latitude.toFixed(6), +c.longitude.toFixed(6), Math.round(c.accuracy)]); }, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
});
// The place it shows: only one you are really standing at. A second picture of your own find within a few steps joins the first.
const shown = at => at && W.found.map(p => [dist(p.xy, at), p]).filter(([m, p]) => m <= (p.own ? 10 : Math.max(25, p.r ?? 0))).sort((a, b) => a[0] - b[0])[0]?.[1] || null;
$('cam').onchange = async () => {
  const f = $('cam').files[0]; $('cam').value = ''; if (!f || !W) return;
  try {
    const key = await Print.make(f); const s = W.shot ??= {};
    for (let i = 0; i < 20 && !s.at; i++) await new Promise(r => setTimeout(r, 200));               // just woken up: give the GPS a moment
    if (!W) return Print.drop(key); s.done = Date.now(); let p = shown(s.at); const made = !p;
    if (!p) { p = { id: 'own-' + Date.now(), own: true, name: 'A find of your own', text: '', xy: s.at ?? W.trail.at(-1), gps: s.gps ?? W.gps, unsure: !s.at || undefined, share: false, t: Date.now() }; W.found.push(p); s.p = p; }
    (p.prints ??= []).push(key); fresh = { p, key, made }; calm($('bin')); keep(true); draw();
    const i = await Print.image(key); $('fresh').replaceChildren(i, ...await behind(i, key)); $('about').replaceChildren(...p.own ? [form(p, () => keep(true), s)] : []); $('paper').hidden = false; $('paper').scrollTop = 0;
  } catch { $('d').hidden = false; $('d').textContent = 'That picture could not be printed. Try another one.'; }
};
// Tap a print to see the photo behind it, tap again for the print. The photo can also go to the phone's own pictures.
async function behind(i, key) {
  const src = await Print.photo(key); if (!src) return [];
  const s = document.createElement('button'), a = document.createElement('a'), print = i.src, w = i.style.width; s.className = 'plain small'; s.textContent = 'See the photo';
  a.className = 'small save'; a.textContent = 'Save the photo'; a.href = src; a.download = `xplorer-${key.split('/')[1]}.jpg`;
  s.onclick = i.onclick = () => { const on = i.src === print; i.src = on ? src : print; i.style.width = on ? '100%' : w; i.style.imageRendering = on ? 'auto' : ''; s.textContent = on ? 'See the print' : 'See the photo'; };
  const row = document.createElement('div'); row.className = 'photo'; row.append(s, a); return [row];
}
// Removing asks for a second tap, so nothing is lost by accident.
let fresh = null;
const calm = b => { clearTimeout(b.wait); b.sure = false; b.textContent = b.dataset.say; };
function twice(b, label, act) {
  b.dataset.say = label; calm(b);
  b.onclick = () => { if (b.sure) { calm(b); return act(); } b.sure = true; b.textContent = 'Tap again to remove'; b.wait = setTimeout(() => calm(b), 3000); };
  return b;
}
function unprint(p, key) { Print.drop(key); p.prints = p.prints.filter(k => k !== key); }
twice($('bin'), 'Remove this picture', () => {
  $('paper').hidden = true; if (!fresh || !W) return;
  unprint(fresh.p, fresh.key); if (fresh.made) W.found = W.found.filter(p => p !== fresh.p);      // the find came with the picture, and goes with it
  fresh = null; keep(true); draw();
});

// A find of your own has a name, a sentence and an exact position. It is private until you say otherwise.
function form(p, done, shot) {
  const f = document.createElement('div'), field = (label, key, max) => {
    const l = document.createElement('label'), i = document.createElement('input'); l.textContent = label; i.maxLength = max; i.value = key === 'name' && p.name === 'A find of your own' ? '' : p[key];
    i.placeholder = key === 'name' ? 'A find of your own' : 'One sentence for whoever comes next'; i.oninput = () => { p[key] = i.value.trim() || (key === 'name' ? 'A find of your own' : ''); done(p); }; l.append(i); return l;
  };
  const row = document.createElement('div'); row.className = 'row';
  const kinds = [['Private', false], ['Can be shared', true]].map(([t, v]) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { p.share = v; mark(); done(p); }; b.v = v; return b; });
  const mark = () => kinds.forEach(b => { b.classList.toggle('on', b.v === !!p.share); b.setAttribute('aria-pressed', b.v === !!p.share); }); mark(); row.append(...kinds);
  const g = document.createElement('p'), tell = () => {
    const [la, lo, err] = p.gps ?? [...Core.geo(p.xy).map(v => +v.toFixed(5)), 20];
    g.textContent = p.unsure ? 'Position not certain yet. Stay a moment, or move it on the map later.' : `${la}, ${lo}, ${err ? `within ${err} m` : 'placed by you'}`;
  }; g.className = 'small'; tell(); if (shot) shot.tell = tell;
  f.className = 'form'; f.append(field('Name', 'name', 60), field('What is here', 'text', 160), row, g); return f;
}
$('dry').onclick = () => { $('paper').hidden = true; };

// ---- memory: the walk in progress survives a closed app; finished walks stay on this phone
const LIVE = 'xplorer-live', PAST = 'xplorer-walks', r1 = p => [Math.round(p[0]), Math.round(p[1])];
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const slim = w => ({ city: w.city ?? city.id, t0: w.t0, home: r1(w.home), trail: w.trail.map(r1), found: w.found.map(({ id, name, text, xy, t, prints, own, gps, share, unsure }) => ({ id, name, text, xy: r1(xy), t, prints, own, gps, share, unsure })) });
let kept = 0;
function keep(now) {
  if (!W?.home || W.sim || !now && Date.now() - kept < 5000) return; kept = Date.now();
  write(LIVE, { ...slim(W), seen: [...W.seen], hours, log: W.log, at: Date.now(), late: W.late, area: W.area, lead: (W.lead ?? W.held) && { id: (W.lead ?? W.held).p?.id ?? null, asked: (W.lead ?? W.held).asked } });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) keep(true); });
async function resume() {
  const s = read(LIVE); if (!s) return; await enter(s.city ?? FIRST); begin(false);
  Object.assign(W, { t0: s.t0, home: s.home, trail: s.trail, found: s.found, seen: new Set(s.seen), log: s.log, late: !!s.late, area: s.area ?? null, lastFix: Date.now(), now: Date.now(), way: [s.trail.at(-1), s.trail.at(-1)] });
  hours = s.hours; W.trail.forEach(reveal); W.log.push({ t: Date.now(), e: 'resumed' });
  const p = s.lead?.id && (places.find(q => q.id === s.lead.id) ?? (s.lead.id.startsWith('area-') ? gate(s.lead.id.slice(5), W.trail.at(-1), W.now) : null)); if (s.lead && (p || s.lead.id === null)) take(p || null, s.lead.asked); else idle(); listen();
}

$('point').onclick = () => {
  if (W?.offer === 'stop') { W.log.push({ t: W.now, e: 'left', id: W.lead?.p?.id ?? 'home' }); drop(); W.last = W.now; return idle(); }
  if (W?.home && W.offer) take(W.offer === 'home' ? null : W.offer, true);
};
const awake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch {} };
document.addEventListener('visibilitychange', () => { if (!document.hidden && W && !W.sim) awake(); });
function stop() {
  if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; clearInterval(sim); lock?.release?.(); lock = null; $('pocket').hidden = true; $('paper').hidden = true;
}

// ---- controls
document.querySelectorAll('[data-try]').forEach(b => b.onclick = () => touch(b.dataset.try));
$('times').onclick = e => { if (!e.target.dataset.h) return; hours = +e.target.dataset.h; [...$('times').children].forEach(b => b.classList.toggle('on', b === e.target)); };
$('go').onclick = () => {
  if (!navigator.geolocation) return $('state').textContent = 'This browser cannot read your position.';
  begin(false); listen();
};
function listen() {
  awake(); navigator.vibrate?.(60);
  watch = navigator.geolocation.watchPosition(p => fix(p.coords.latitude, p.coords.longitude, p.coords.accuracy, p.timestamp || Date.now()),
    e => (e.code === 1 || !W?.home) && say(e.code === 1 ? 'Location is switched off' : 'No position yet', e.code === 1 ? 'Allow location for this page in your browser, then start again.' : 'Step into the open for a moment.'),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
}
$('demo').onclick = () => {
  if (!city || W) return; shut();
  begin(true); W.area = null;
  const demo = city.demo ?? {}, at = xy(...demo.start ?? city.centre), first = nearest(places, new Set(), at, Date.now());
  const stops = [at, ...first ? [first.xy] : [], ...(demo.stops ?? []).filter(k => k !== first?.id).map(k => places.find(p => p.id === k)?.xy).filter(Boolean)], pts = [];
  net ??= Route.graph(segs);
  stops.forEach((p, i) => { const r = i && Route.find(net, stops[i - 1], p); if (r) for (let d = 0; d < r.length; d += 8) pts.push(Route.point(r, d)); });
  let i = 0, ms = Date.now();                                            // time runs fast, so the touches fit
  sim = setInterval(() => { if (W?.paused) return; if (i >= pts.length) return clearInterval(sim); ms += 25e3; const p = pts[i++]; fix(...Core.geo(p), 8, ms); }, 260);
};
$('rate').onclick = e => { const r = e.target.dataset.r; if (!r) return; W.log.push({ t: Date.now(), e: r, id: W.rating }); idle(); };
$('pk').onclick = () => { $('pocket').hidden = false; };
let hold; $('pocket').onpointerdown = () => hold = setTimeout(() => $('pocket').hidden = true, 900);
$('pocket').onpointerup = $('pocket').onpointercancel = () => clearTimeout(hold);
$('pocket').oncontextmenu = $('map').oncontextmenu = e => e.preventDefault();
// The map: tap to see the neighbourhood, tap again to come back. Pinch to zoom, drag to look, hold for every street.
const fingers = new Map(); let press, moved = false, gap = 0;
const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
$('map').onpointerdown = e => {
  $('map').setPointerCapture?.(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size === 1) { moved = false; press = setTimeout(() => { if (!moved) { whole = true; draw(); } }, 450); } else { clearTimeout(press); moved = true; gap = spread(); }
};
$('map').onpointermove = e => {
  const o = fingers.get(e.pointerId); if (!o || !W?.trail.length) return;
  const dx = e.clientX - o[0], dy = e.clientY - o[1];
  if (fingers.size === 1 && !moved && Math.hypot(dx, dy) < 9) return;
  clearTimeout(press); moved = true; fingers.set(e.pointerId, [e.clientX, e.clientY]);
  const r = $('map').getBoundingClientRect(), s = Math.min(r.width, r.height) / view.span, q = W.rot * Math.PI / 180, n = fingers.size, u = dx / s / n, v = -dy / s / n;
  view.mine = true; view.x -= u * Math.cos(q) + v * Math.sin(q); view.y -= -u * Math.sin(q) + v * Math.cos(q);
  if (n === 2) { const g = spread(); view.span = Math.max(90, Math.min(6000, view.span * gap / (g || 1))); gap = g; }
  draw();
};
$('map').onpointerup = $('map').onpointercancel = e => {
  if (!fingers.delete(e.pointerId)) return; clearTimeout(press);
  if (whole) { whole = false; return draw(); }
  if (moved || e.type === 'pointercancel') return;
  view = view.mine ? wide() : { span: 900, x: 0, y: 0, mine: true }; draw();
};

// ---- looking back
let open = null;
const day = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }), clock = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const length = w => { let m = 0; w.trail.forEach((p, i) => { if (i) m += dist(p, w.trail[i - 1]); }); return (m / 1000).toFixed(1) + ' km'; };
const count = w => `${w.found.length} ${w.found.length === 1 ? 'place' : 'places'}`;
function album(w, past) {
  if ((w.city ?? FIRST) !== city.id) return enter(w.city ?? FIRST).then(() => album(w, past), () => {});
  const near = new Float32Array(segs.length).fill(Infinity); w.trail.forEach(pt => reveal(pt, near));
  open = { w, near, pick: null, past }; show('sum'); $('sum').scrollTop = 0;
  $('save').hidden = past; $('del').hidden = !past; calm($('del'));
  $('list').replaceChildren(...w.found.map(p => {
    const li = document.createElement('li'), b = document.createElement('button'), d = document.createElement('div');
    b.className = 'fold'; b.textContent = p.name; b.setAttribute('aria-expanded', 'false'); d.hidden = true; b.onclick = () => look(open.pick === p ? null : p); li.append(b, d); return li;
  }));
  look(null);
}
async function look(p) {
  const { w, near } = open; open.pick = p; $('stats').textContent = total(w); open.move = null; open.P = paint($('smap'), false, true, w, near, p);
  [...$('list').children].forEach((li, i) => { const on = w.found[i] === p; li.firstChild.setAttribute('aria-expanded', on); li.lastChild.hidden = !on; });
  if (!p) return; const d = $('list').children[w.found.indexOf(p)].lastChild; if (d.childNodes.length) return;
  const t = document.createElement('p'); t.textContent = `${clock(p.t)}. ${p.text}`; d.append(t);
  if (p.own || p.id.startsWith('own-')) {
    t.textContent = `${clock(p.t)}.`;
    d.append(form(p, () => { $('list').children[w.found.indexOf(p)].firstChild.textContent = p.name; store(w); }));
  }
  for (const k of p.prints ?? []) { const i = await Print.image(k); if (!i) continue;
    const b = document.createElement('button'); b.className = 'plain small'; const more = await behind(i, k); d.append(i, ...more, twice(b, 'Remove this picture', () => { unprint(p, k); store(w); i.remove(); more.forEach(x => x.remove()); b.remove(); }));
    if (!p.own && !p.id.startsWith('own-')) {
      const o = document.createElement('button'); o.className = 'plain small'; o.textContent = 'Taken somewhere else'; d.append(o);
      o.onclick = () => {
        const n = { id: 'own-' + Date.now(), own: true, name: 'A find of your own', text: '', xy: [...p.xy], unsure: true, share: false, t: +k.split('/')[1] || p.t, prints: [k] };
        p.prints = p.prints.filter(x => x !== k); w.found.splice(w.found.indexOf(p) + 1, 0, n); store(w); album(w, open.past); look(n).then(() => moving(n));
      };
    }
  }
  if (p.own || p.id.startsWith('own-')) {
    const b = document.createElement('button'), v = document.createElement('button'); b.className = v.className = 'plain small'; v.textContent = 'Move it on the map'; v.onclick = () => moving(p);
    d.append(v, twice(b, 'Remove this find', () => { p.prints?.forEach(Print.drop); w.found = w.found.filter(x => x !== p); store(w); album(w, open.past); }));
  }
}
const total = w => `${day(w.t0)}, ${length(w)}, ${count(w)}.`;
function moving(p) { open.move = p; $('stats').textContent = 'Tap the map where it really was.'; $('sum').scrollTo({ top: 0, behavior: 'smooth' }); }
function store(w) { const all = read(PAST) ?? [], i = all.findIndex(x => x.t0 === w.t0); if (i >= 0) { all[i] = slim(w); write(PAST, all); } }
$('smap').onclick = e => {
  if (!open?.P) return; const r = $('smap').getBoundingClientRect(), at = [e.clientX - r.left, e.clientY - r.top], v = open.move;
  if (v) {
    v.xy = open.P.back(...at); v.gps = [...Core.geo(v.xy).map(n => +n.toFixed(6)), 0]; delete v.unsure; store(open.w);
    $('list').children[open.w.found.indexOf(v)].lastChild.replaceChildren(); return look(v);
  }
  const n = open.w.found.map(p => [dist(open.P(p.xy), at), p]).sort((a, b) => a[0] - b[0])[0]; look(n && n[0] < 32 ? n[1] : null);
  if (open.pick) $('list').children[open.w.found.indexOf(open.pick)].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
};
function shelf() {
  const past = read(PAST) ?? [], live = read(LIVE); $('cont').hidden = !live || Date.now() - live.at > 4 * 3600e3; $('past').hidden = !past.length;
  $('walks').replaceChildren(...past.map(w => { const li = document.createElement('li'), b = document.createElement('button'); b.className = 'fold'; b.textContent = `${day(w.t0)}, ${clock(w.t0)}. ${length(w)}, ${count(w)}`; b.onclick = () => album(w, true); li.append(b); return li; }));
}
$('cont').onclick = resume;
twice($('del'), 'Delete this walk', () => {
  open.w.found.forEach(p => p.prints?.forEach(Print.drop)); write(PAST, (read(PAST) ?? []).filter(w => w.t0 !== open.w.t0)); $('again').onclick();
});
$('end').onclick = () => {
  stop(); if (!W.home) { W = null; return show('home'); }
  W.log.push({ t: Date.now(), e: 'end' });
  if (!W.sim) { write(LIVE, null); const all = [slim(W), ...read(PAST) ?? []]; all.splice(20).forEach(w => w.found.forEach(p => p.prints?.forEach(Print.drop))); write(PAST, all); }
  album(W, false);
};
$('save').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ rules: RULES, log: W.log.map(l => ({ ...l, t: new Date(l.t).toISOString() })) }, null, 1)], { type: 'application/json' }));
  a.download = 'xplorer-walk.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
$('again').onclick = () => { if (W?.sim) W.found.forEach(p => p.prints?.forEach(Print.drop)); W = null; open = null; show('home'); shelf(); locate(); update(false); };
// ---- the phone's back gesture: always one step back inside the app, and out of it only from the first screen
// One entry in the browser's history stands for "not on the first screen". Going back uses it up; it returns if there is more to close.
let guarded = !!history.state?.xplorer, closing = false;
function guard() {
  const deep = !!(W || open || !$('settings').hidden); if (closing || deep === guarded) return;
  if (deep) { guarded = true; history.pushState({ xplorer: true }, ''); } else { closing = true; history.back(); }
}
function stepBack() {
  if (!$('north').hidden) $('north').hidden = true;
  else if (!$('settings').hidden) shut();
  else if ($('hints').open) $('hints').close();
  else if (!$('paper').hidden) $('dry').onclick();
  else if (!$('pocket').hidden) return;                                  // in the pocket: nothing happens by accident
  else if (open) $('again').onclick();
  else if (W && !W.home) $('end').onclick();
  else if (W) stay();                                                    // a walk pauses, or goes on. It is ended with End walk only
}
addEventListener('popstate', () => { guarded = !!history.state?.xplorer; if (closing) closing = false; else if (!guarded) stepBack(); guard(); });
document.addEventListener('click', guard);                             // after any button has done its work

// ---- settings: a screen of its own, over the home screen or the map
let opener = null;
document.querySelectorAll('.gear').forEach(b => b.onclick = () => {
  opener = b; $('demo').hidden = !!W; $('settings').hidden = false; $('settings').scrollTop = 0; $('back').focus({ preventScroll: true });
});
function shut() { $('settings').hidden = true; if (W) draw(); else whereTo(); opener?.focus({ preventScroll: true }); }
$('back').onclick = shut;
// Opening hours hide places only if you ask for it. Off until then, to see every place while testing.
function openOnly(on) { RULES.openOnly = on; $('openonly').setAttribute('aria-checked', on); }
$('openonly').onclick = () => {
  openOnly(!RULES.openOnly); write('xplorer-open-only', RULES.openOnly || null);
  if (!W?.home) return; seek(true); if (!W.paused && !W.lead && !W.rating) idle();
};
openOnly(!!read('xplorer-open-only'));
// ---- light or dark: your choice is remembered. Prints stay on white paper either way.
function tint(dark) {
  document.documentElement.toggleAttribute('data-dark', dark); $('dark').setAttribute('aria-checked', dark);
  [INK, PAPER] = dark ? ['#f2f2f2', '#000'] : ['#000', '#fff']; document.querySelector('meta[name=theme-color]').content = PAPER;
}
$('dark').onclick = () => { const d = !document.documentElement.hasAttribute('data-dark'); write('xplorer-dark', d || null); tint(d); };
tint(!!read('xplorer-dark'));
new ResizeObserver(() => draw()).observe($('sight'));                 // whatever changes its size, the map is redrawn, never stretched
addEventListener('resize', () => { draw(); open && look(open.pick); });

load(); shelf();
// ---- version: new ones are saved quietly in the background. The page never reloads unless asked.
const V = self.XPLORER_RELEASE, note = (t = '') => { $('v').textContent = `Version ${V}${t && '. ' + t}`; };
note();
let reg = null, next = 0;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { reg = r; }).catch(() => {});
const saved = n => caches.has(`xplorer-shell-${n}`);
async function update(asked) {
  if (asked) note('Checking…');
  try {
    const n = +(await (await fetch('js/release.js?' + Date.now(), { cache: 'no-store' })).text()).match(/RELEASE = (\d+)/)[1];
    if (n <= V) return note(asked ? 'The latest.' : '');
    await reg?.update();
    for (let i = 0; i < 20 && !await saved(n); i++) await new Promise(r => setTimeout(r, 500));
    if (!await saved(n)) return asked && note('A new one is on its way. Try again in a few minutes.');
    next = n; note(`Version ${n} is ready.`); $('check').textContent = 'Load it'; document.querySelector('#top .gear').classList.add('new');
  } catch { if (asked) note('No connection to check.'); }
}
$('check').onclick = () => next ? location.reload() : update(true);
let looked = Date.now();
document.addEventListener('visibilitychange', () => { if (!document.hidden && !W && Date.now() - looked > 60e3) { looked = Date.now(); update(false); } });
setTimeout(() => update(false), 1500);

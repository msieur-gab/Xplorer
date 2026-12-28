const $ = id => document.getElementById(id);
const { el, button, round, item, choice, calm, twice, glide, slide, fingers } = UI;
const { xy, dist, side, compass, nearest, far, choose, snap, RULES } = Core;
const TOUCH = { left: [180], right: [180, 160, 180], ahead: [90, 110, 90, 110, 90], here: [900], back: [350, 250, 350] };
let INK = '#000', PAPER = '#fff';
let places = [], segs = [], known = new Float32Array(0), hours = 0, W = null, whole = false, view, lock = null, watch = null, sim = null;

const touch = k => navigator.vibrate?.(TOUCH[k]);
const show = id => { ['home', 'past', 'walk', 'sum'].forEach(s => $(s).hidden = s !== id); if (id === 'home') whereTo(); guard(); };
const wide = () => ({ span: 240, x: 0, y: 0 });                          // the usual view of a walk, in metres across
// The words at the top are for reading only. What you can answer (offer, rate) is a button at the bottom, with the others. No title: silence.
const say = (t = '', d = '', rate = false, offer = '') => {
  $('read').classList.toggle('none', !t); if (t) { $('t').textContent = t; $('d').textContent = d; } $('rate').hidden = !rate;
  $('point').hidden = !offer; if (offer) $('point').textContent = offer; bar(); draw();
};
// The live map fills the screen. What matters on it sits in the middle of the room that the words and the bottom leave free.
let pad = 0;
const free = r => { const top = W.browse || Camera.on ? 0 : 84, h = Math.max(60, r.height - pad - top); return { mid: top + h / 2, h }; };
const settle = () => { pad = Camera.on ? $('lens').offsetHeight : $('lift').offsetHeight - sheetOf.over(); };   // as at rest, however far the sheet is pulled

// ---- the city: its streets and places ship with the app, one folder for each neighbourhood (data/<country>/<city>/<neighbourhood>/).
// Neighbours overlap, so a way crosses from one to the next. The city's own streets.json holds what lies between them.
const FIRST = 'es/valencia';                                              // walks saved before there were cities were all here
let cities = [], city = null;
function closest(lat, lon) {
  const k = Math.cos(lat * Math.PI / 180), d = c => (c.centre[0] - lat) ** 2 + ((c.centre[1] - lon) * k) ** 2;
  return cities.reduce((a, b) => d(b) < d(a) ? b : a, cities[0])?.id;
}
async function enter(id) {
  if (city?.id === id) return;
  const c = cities.find(c => c.id === id) ?? cities[0], dir = `data/${c.id}/`, get = f => fetch(dir + f).then(r => r.json());
  const parts = Object.keys(c.areas), maps = Promise.all(['', ...parts.map(k => k + '/')].map(k => get(k + 'streets.json')));
  const list = (await Promise.all(parts.map(async k => (await get(k + '/places.json')).map(p => ({ ...p, area: k }))))).flat();
  const ways = [...new Map((await maps).flat().map(w => [String(w), w])).values()];   // a street two neighbours share is there once
  Core.city(c); city = c; net = null;
  segs = cut(ways); places = list.map(p => ({ ...p, xy: xy(...p.at) }));
  if (!(area in c.areas)) area = null;
  write('xplorer-city', c.id);
}
// Streets are cut into steps of 12 m at most. Each step knows its street and the street's kind: 0 main, 1 street, 2 alley or path.
const KIND = { crossing: 3, primary: 0, secondary: 0, tertiary: 0, service: 2, footway: 2, path: 2, steps: 2 };
function cut(ways) {
  const out = [];
  ways.forEach((way, n) => {
    const [type, name] = way, w = way.filter(p => typeof p !== 'string'), kind = KIND[type] ?? 1;   // a street is its kind, its name, then its points
    for (let i = 1; i < w.length; i++) {
      const a = xy(...w[i - 1]), b = xy(...w[i]), m = Math.max(1, Math.ceil(dist(a, b) / 12));
      for (let k = 0; k < m; k++) {
        const p = u => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], g = [p(k / m), p((k + 1) / m)];
        g.kind = kind; g.way = n; g.name = typeof name === 'string' ? name : ''; out.push(g);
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
    $('state').textContent = ''; whereTo(); locate();
  } catch { $('state').textContent = 'The streets could not load. Reopen the app while online.'; }
}

// ---- drawing: black on white, and the greys between them
// Your walk carries a light. The streets it touched are in ink; around them the city shows in grey, weaker and weaker,
// until the unexplored is invisible (at 320 m; further when zoomed far out, or the light would be a thread). The same light on every map: walking, zoomed out, or looking back at a finished walk.
// Being led, the way ahead is lit too. Up close, the map also fades towards its edges. Holding the map shows every street.
const LOOK = { ink: [25, 100], light: [60, 320, 900], grey: 0.42, edge: [0.45, 1], halo: [240, 500], weight: [3.2, 1.7, 0.8] };
const lit = (d, far) => Math.max(ease(d, ...LOOK.ink), LOOK.grey * ease(d, LOOK.light[0], far));   // d: metres from the walk, or from the way ahead
// How far every step of street is from the way you are led, or from the place itself when there is no way. Worked out once.
function beside(R, goal) {                                                 // goal: a point, or several
  if (W.beside?.R === R && W.beside.goal === goal) return W.beside.m;
  const m = new Float32Array(segs.length).fill(Infinity), pts = typeof goal[0] === 'number' ? [goal] : [...goal], far = LOOK.light[2]; if (R) for (let d = 0; d < R.length; d += 16) pts.push(Route.point(R, d));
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
// The streets, each step with its own ink (0 to 1), in a few shades. Neighbouring steps of one street in one shade make one line.
function streets(c, P, s, [cx, cy], reach, ink, fine) {                         // reach: what is further than this from the middle is off the screen
  const SHADES = 24, I = rgb(INK), Q = rgb(PAPER), grey = n => `rgb(${I.map((v, j) => Math.round(Q[j] + (v - Q[j]) * n / SHADES)).join(',')})`;
  const lines = new Map(); let last = -2, run = null;
  const small = s < 0.2;                                                 // far out, unwalked alleys and paths are only noise
  segs.forEach((g, i) => {
    if (g.kind === 3) return;                                            // crossings are for finding the way, not for drawing
    if (Math.abs(g[0][0] - cx) > reach || Math.abs(g[0][1] - cy) > reach) return;
    const n = Math.round(ink(g, i, small) * SHADES); if (!n) return;
    const key = n * 3 + g.kind;
    if (last === i - 1 && run.key === key && segs[last].way === g.way) run.push(g[1]);
    else { run = [g[0], g[1]]; run.key = key; (lines.get(key) ?? lines.set(key, []).get(key)).push(run); }
    last = i;
  });
  const thin = fine ?? (s >= 0.8 ? 1 : s >= 0.3 ? 0.65 : 0.45);                   // palest first and finest first, so ink sits on top
  [...lines.keys()].sort((a, b) => (a / 3 | 0) - (b / 3 | 0) || b % 3 - a % 3).forEach(key => {
    c.strokeStyle = grey(key / 3 | 0); c.lineWidth = LOOK.weight[key % 3] * thin; c.beginPath();
    for (const ln of lines.get(key)) { c.moveTo(...P(ln[0])); for (let j = 1; j < ln.length; j++) c.lineTo(...P(ln[j])); }
    c.stroke();
  });
}
// How far every step of street is from the nearest of these points; beyond far it does not matter.
function around4(pts, far) {
  const G = new Map(), k = (x, y) => Math.floor(x / far) * 1e5 + Math.floor(y / far), m = new Float32Array(segs.length).fill(Infinity);
  for (const p of pts) { const id = k(...p); G.has(id) ? G.get(id).push(p) : G.set(id, [p]); }
  segs.forEach(([a], i) => { for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (const p of G.get(k(a[0] + x * far, a[1] + y * far)) ?? []) { const d = dist(p, a); if (d < m[i]) m[i] = d; } });
  return m;
}
// A neighbourhood at rest, on its card: light around its places, ink where you have walked, a ring for what is left and a dot for what you found.
function portrait(cv, spots, found, light, inked, room) {
  const r = cv.getBoundingClientRect(), k = devicePixelRatio || 1; if (!r.width || !spots.length) return;
  cv.width = r.width * k; cv.height = r.height * k; const c = cv.getContext('2d'); c.scale(k, k); c.fillStyle = PAPER; c.fillRect(0, 0, r.width, r.height); c.lineCap = c.lineJoin = 'round';
  const X = spots.map(p => p.xy[0]), Y = spots.map(p => p.xy[1]), a = Math.min(...X), b = Math.max(...X), d = Math.min(...Y), e = Math.max(...Y), cx = (a + b) / 2, cy = (d + e) / 2, h = r.height - room;
  const s = Math.min((r.width - 68) / Math.max(520, b - a), (h - 80) / Math.max(520, e - d)), P = p => [r.width / 2 + (p[0] - cx) * s, h / 2 - (p[1] - cy) * s];
  streets(c, P, s, [cx, cy], Math.hypot(r.width, r.height) / 2 / s + room / s, (g, i, small) => { const v = Math.max(ease(inked[i], ...LOOK.ink), LOOK.grey * ease(light[i], LOOK.light[0], LOOK.light[1])); return small && g.kind === 2 && v <= LOOK.grey ? 0 : v; }, s < 0.12 ? 0.45 : 0.7);
  c.strokeStyle = INK; c.lineWidth = 1.6; const size = s < 0.12 ? 2 : 3.6;
  for (const p of [...spots].sort((a, b) => found.has(a.id) - found.has(b.id))) { const was = found.has(p.id); c.fillStyle = was ? INK : PAPER; c.beginPath(); c.arc(...P(p.xy), was ? size + 1 : size, 0, 7); c.fill(); c.stroke(); }
}
// fit: where to look, { x, y, span, far }, for a finished walk; without it, the live view around the walker
function paint(cv, all, fit, W, known, pick) {
  const r = cv.getBoundingClientRect(), k = devicePixelRatio || 1;
  if (!r.width || !W) return;
  cv.width = r.width * k; cv.height = r.height * k;
  const c = cv.getContext('2d'); c.scale(k, k);
  c.fillStyle = PAPER; c.fillRect(0, 0, r.width, r.height);
  c.strokeStyle = c.fillStyle = INK; c.lineCap = c.lineJoin = 'round';
  const tr = W.trail; if (!tr.length) return;
  let cx, cy, s, q = 0, far = LOOK.light[1]; const mid = fit ? r.height / 2 : free(r).mid;
  if (fit) { cx = fit.x; cy = fit.y; far = fit.far; s = Math.min(r.width, r.height) / fit.span;
  } else { [cx, cy] = tr.at(-1); cx += view.x; cy += view.y; s = Math.min(r.width, r.height) / view.span; q = W.rot * Math.PI / 180; far = Math.max(far, Math.min(60 / s, LOOK.light[2])); }
  const cos = Math.cos(q), sin = Math.sin(q);
  const P = p => { const x = (p[0] - cx) * s, y = (p[1] - cy) * s; return [r.width / 2 + x * cos - y * sin, mid - x * sin - y * cos]; };
  // aim: the way on the map, to where you are led or to the place you are looking at in the list
  const list = !fit && W.browse, aim = list ? list.p && { goal: list.p.xy, route: list.route, along: 0 } : !fit && W.lead && W.goal && { goal: W.goal, route: W.route, along: W.along }, led = !fit && (list || W.lead);
  const way = aim ? beside(aim.route, aim.goal) : list && beside(null, list.spots), halo = all || led ? 0 : ease((fit ?? view).span, ...LOOK.halo);
  streets(c, P, s, [cx, cy], (Math.hypot(r.width, r.height) / 2 + Math.abs(mid - r.height / 2)) / s + 15, (g, i, small) => {
    let a = all ? 1 : lit(Math.min(known[i] ?? Infinity, way ? way[i] : Infinity), far);
    if (!a || small && g.kind === 2 && a <= LOOK.grey) return 0;
    if (halo) { const [x, y] = P(g[0]); a *= 1 - halo * (1 - ease(Math.hypot(x / r.width * 2 - 1, (y - mid) / r.height * 2), ...LOOK.edge)); }
    return a;
  });
  c.strokeStyle = INK;
  const line = (w, ink, path) => { c.strokeStyle = ink; c.lineWidth = w; c.beginPath(); path(); c.stroke(); c.strokeStyle = INK; };
  const gap = i => i && dist(tr[i - 1], tr[i]) > 60;                     // the phone slept here: nobody knows the way you took
  const runs = []; tr.forEach((p, i) => (i && !gap(i) ? runs.at(-1) : runs[runs.length] = []).push(p));
  const soft = runs.map(smooth), walked = () => soft.forEach(run => run.forEach((p, j) => j ? c.lineTo(...P(p)) : c.moveTo(...P(p))));
  line(7, PAPER, walked); line(led ? 2 : 3, INK, walked);
  c.setLineDash([2, 6]); line(2, INK, () => tr.forEach((p, i) => { if (gap(i)) { c.moveTo(...P(tr[i - 1])); c.lineTo(...P(p)); } })); c.setLineDash([]);
  if (aim && !W.visit) {                                       // the way ahead is the strongest line on the map, dotted where it leaves the street
    const R = aim.route, end = R ? R.path.at(-1) : tr.at(-1);
    if (R) { const ahead = () => { c.moveTo(...P(Route.point(R, aim.along))); for (let d = aim.along + 4; d < R.length; d += 4) c.lineTo(...P(Route.point(R, d))); c.lineTo(...P(end)); }; line(12, PAPER, ahead); line(7, INK, ahead); }
    c.setLineDash([0.1, 9]); line(5, INK, () => { c.moveTo(...P(end)); c.lineTo(...P(aim.goal)); }); c.setLineDash([]);
  }
  const [hx, hy] = P(W.home);
  if (!W.visit) { c.lineWidth = 3; c.fillStyle = PAPER; c.fillRect(hx - 8, hy - 8, 16, 16); c.strokeRect(hx - 8, hy - 8, 16, 16); }
  c.fillStyle = INK;
  W.found.forEach(p => { c.fillStyle = PAPER; c.beginPath(); c.arc(...P(p.xy), 8, 0, 7); c.fill(); c.fillStyle = INK; c.beginPath(); c.arc(...P(p.xy), 5.5, 0, 7); c.fill(); if (p === pick) { c.lineWidth = 3; c.beginPath(); c.arc(...P(p.xy), 15, 0, 7); c.stroke(); } });
  if (!fit) [...list ? list.all : [...W.near ?? [], ...W.later ?? []]].map(p => [p, asleep(p)]).sort((a, b) => b[1] - a[1]).forEach(([p, pale]) => {   // what is closed is paler, and lies under what is open
    c.fillStyle = PAPER; c.lineWidth = 2.5; c.beginPath(); c.arc(...P(p.xy), list?.rows.includes(p) ? 8 : list ? 5 : 6, 0, 7); c.fill(); c.globalAlpha = pale ? .4 : 1; c.stroke(); c.globalAlpha = 1; c.fillStyle = INK; });
  if (aim) { const g = P(aim.goal); for (const [n, ink] of [[17, PAPER], [14, INK], [9, PAPER], [5, INK]]) { c.fillStyle = ink; c.beginPath(); c.arc(...g, n, 0, 7); c.fill(); } c.fillStyle = INK; }
  const face = W.visit ? null : facing();
  if (cv === $('map') && face !== null) {                                // where you are facing
    const [x, y] = P(tr.at(-1)), t = (face - (fit ? 0 : W.rot)) * Math.PI / 180;
    c.save(); c.translate(x, y); c.rotate(t); c.beginPath(); c.moveTo(0, -30); c.lineTo(11, -12); c.lineTo(-11, -12); c.fill(); c.restore();
  }
  if (!W.visit && (!fit || cv === $('map'))) { c.fillStyle = PAPER; c.lineWidth = 4; c.beginPath(); c.arc(...P(tr.at(-1)), 9, 0, 7); c.fill(); c.stroke(); }
  P.back = (x, y) => [(x - r.width / 2) / s + cx, cy - (y - mid) / s];                         // from the finished map back to the world
  return P;
}
// Beyond the known streets, an arrow at the edge of the map. While the map is turned, an N shows north.
function marks() {
  const cv = $('map'), r = cv.getBoundingClientRect(); if (!W?.trail.length || view.x || view.y || Camera.on) return;
  const p = W.trail.at(-1), { mid, h } = free(r), R = Math.min(r.width, h) / 2 - 24, c = cv.getContext('2d');
  c.fillStyle = INK;
  if (W.goal && !W.route) {
    c.save(); c.translate(r.width / 2, mid); c.rotate((Route.deg(p, W.goal) - W.rot) * Math.PI / 180);
    c.beginPath(); c.moveTo(0, -R - 14); c.lineTo(12, -R + 10); c.lineTo(-12, -R + 10); c.fill(); c.restore();
  }
  if (W.rot) { const a = -W.rot * Math.PI / 180; c.font = '500 16px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; const x = r.width / 2 + Math.sin(a) * R, y = mid - Math.cos(a) * R; c.save(); c.fillStyle = PAPER; c.beginPath(); c.arc(x, y, 13, 0, 7); c.fill(); c.restore(); c.fillText('N', x, y); }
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
  if (!W?.home || Date.now() - drawnAt < 200) return;
  if (!W.sim && Date.now() - W.lastFix > 12e3) W.moving = false;
  drawnAt = Date.now();
  if (W.lead && !W.moving && !W.paused) guide(W.goal, W.title, W.trail.at(-1), false, W.now); else turnMap() && draw();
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
// While being led, the map stays close: the next streets, with the way running off its edge. Near the place it holds you both, and comes closer still.
// The whole way was seen before setting off, and a tap on the map shows it wide again. Your own zoom always wins.
function frame() {
  if (view.mine) return; const m = W.lead && W.goal ? dist(W.trail.at(-1), W.goal) * 2.5 : 0;
  view.span = W.lead && W.goal ? [130, 180, 240].find(n => n >= m) ?? 340 : 240;
}
const draw = () => { if (!W) return; if (Glance.up) { turnMap(); return Glance.show(moment()); } turnMap(); frame(); W.P = paint($('map'), whole, null, W, known); marks(); };

// Where that is, in words: the street if one is close, and the neighbourhood, or else the city.
function words(pt) {
  let street = '', m = 25; for (const g of segs) if (g.name) { const d = dist([(g[0][0] + g[1][0]) / 2, (g[0][1] + g[1][1]) / 2], pt); if (d < m) { m = d; street = g.name; } }
  const k = Core.zone(places, pt), zone = k ? city.areas[k] : city.name; return { zone, name: street || zone };
}

// ---- where to: a neighbourhood gives you a direction, not a route. Everything on the way still counts.
// A city you pick stays until the page is opened again; a real walk always goes by where you are.
let area = null, spotLL = null, chosen = false, picked = false;            // picked: you chose the neighbourhood, so the nearest one no longer comes first
const left = ms => places.filter(p => Core.timely(p, ms) && !W?.found.some(f => f.id === p.id) && !W?.before.has(p.id));   // still to find, on this walk or an earlier one
const open4 = (k, ms) => left(ms).filter(p => p.area === k);
const now4 = () => RULES.openOnly ? ' open now' : '';                       // every count says what it counts
const things = n => n === 1 ? '1 discovery' : `${n || 'No'} discoveries`;
// Its nearest open discovery is the way in; being close to that counts as being in the neighbourhood.
function gate(k, pt, ms) {
  const l = open4(k, ms), p = (l.length ? l : places.filter(p => p.area === k)).sort((a, b) => dist(a.xy, pt) - dist(b.xy, pt))[0];
  return p && { id: 'area-' + k, gate: k, name: city.areas[k], text: '', xy: p.xy, r: 120 };
}
const nearest4 = pt => places.reduce((a, b) => dist(b.xy, pt) < dist(a.xy, pt) ? b : a).area;
const away = () => !!spotLL && kmTo(city) > 50;                             // too far to walk there now: the neighbourhood can still be looked at
const inside = (k, pt) => places.some(p => p.area === k && dist(p.xy, pt) < 200);
const land = c => new Intl.DisplayNames(['en'], { type: 'region' }).of(c.id.split('/')[0].toUpperCase());   // the folder says the country: es is Spain
const kmTo = c => Math.hypot((spotLL[0] - c.centre[0]) * 110.6, (spotLL[1] - c.centre[1]) * 111.3 * Math.cos(c.centre[0] * Math.PI / 180));
const walksHere = () => (read(PAST) ?? []).filter(w => (w.city ?? FIRST) === city.id);
const foundBefore = () => new Set(walksHere().flatMap(w => w.found.map(p => p.id)));
// The first screen: a card for each neighbourhood, the nearest first. The one in the middle is where you go.
let inkOf = null, lightOf = new Map();                                      // worked out once for a city; the ink again after each walk
function whereTo() {
  if (!city || $('home').hidden) return;
  const past = walksHere(), before = foundBefore(), spot = spotLL && xy(...spotLL), now = Date.now(), sign = `${city.id} ${past.map(w => w.t0)}`;
  if (lightOf.city !== city.id) { lightOf = new Map(); lightOf.city = city.id; }
  if (inkOf?.sign !== sign) { inkOf = around4(past.flatMap(w => w.trail), LOOK.ink[1]); inkOf.sign = sign; }
  const rows = Object.entries(city.areas).map(([k, name]) => {
    const g = spot && gate(k, spot, now), m = g ? dist(spot, g.xy) : Infinity, here = !!spot && inside(k, spot), all = places.filter(p => p.area === k), todo = all.filter(p => !before.has(p.id)), n = todo.filter(p => Core.isOpen(p, now)).length;
    return { k, name, m: here ? 0 : m, all, about: todo.length ? `${todo.length} to discover${n < todo.length ? `, ${n || 'none'} open now` : ''}, ${Core.spell(Core.wander(todo))}` : 'You have found everything here',
      where: here ? 'You are here' : m < 50e3 ? `${far(m)} to the ${compass(spot, g.xy)}${m > 2500 ? ', ride there first' : ''}` : '' };
  }).filter(r => r.all.length);
  if (spot) rows.sort((a, b) => a.m - b.m);
  if (!picked || !rows.some(r => r.k === area)) area = rows[0].k;
  $('go').textContent = away() ? 'Look around' : 'Start walking';
  const many = cities.length > 1, town = $('town'); town.replaceChildren(el('small', '', land(city)), el('b', '', city.name)); town.disabled = !many; town.classList.toggle('many', many);
  const cards = rows.map((r, i) => { const b = el('button', 'card', '', el('canvas'), el('span', 'about', '', el('b', '', r.name), el('span', '', r.about), el('small', '', r.where))); b.onclick = () => go(i); return b; });
  const hand = $('hand'), middle = c => c.offsetLeft - (hand.clientWidth - c.offsetWidth) / 2, go = (i, behavior = 'smooth') => hand.scrollTo({ left: middle(cards[i]), behavior });
  const mark = () => { cards.forEach((c, i) => { c.classList.toggle('on', rows[i].k === area); c.setAttribute('aria-pressed', rows[i].k === area); }); [...$('dots').children].forEach((d, i) => d.classList.toggle('on', rows[i].k === area)); };
  hand.onscroll = null; hand.replaceChildren(...cards); $('dots').replaceChildren(...rows.map(() => el('i'))); mark();
  cards.forEach((c, i) => { const r = rows[i]; if (!lightOf.has(r.k)) lightOf.set(r.k, around4(r.all.map(p => p.xy), LOOK.light[1])); portrait(c.firstChild, r.all, before, lightOf.get(r.k), inkOf, 110); });
  go(rows.findIndex(r => r.k === area), 'instant');
  hand.onscroll = () => {                                                  // whatever card is in the middle is the one chosen, always
    if (!hand.clientWidth || cards[0].parentElement !== hand) return; const i = cards.reduce((b, c, i) => Math.abs(middle(c) - hand.scrollLeft) < Math.abs(middle(cards[b]) - hand.scrollLeft) ? i : b, 0);
    if (rows[i].k !== area) { area = rows[i].k; picked = true; mark(); }
  };
}
// Another city: the countries, and the cities in them.
const townSheet = slide($('towns'), { close: () => towns(false) });
function towns(open) {
  $('towns').hidden = $('shade').hidden = !open; if (!open) { townSheet.reset(); return guard(); }
  const lands = new Map(); for (const c of cities) lands.set(land(c), [...lands.get(land(c)) ?? [], c]);
  $('towns-body').replaceChildren(...[...lands].flatMap(([name, list]) => [el('h3', 'part', name), ...list.map(c => {
    const n = Object.keys(c.areas).length, m = spotLL ? kmTo(c) : null, b = item(c.name, `${n} ${n === 1 ? 'neighbourhood' : 'neighbourhoods'}${m === null ? '' : m < 15 ? ', you are here' : `, ${Math.round(m)} km away`}`, () => {
      towns(false); chosen = true; if (c === city) return; enter(c.id).then(() => { picked = false; $('state').textContent = ''; whereTo(); }, () => { $('state').textContent = `${c.name} could not load. Try again while online.`; });
    }, 'large'); return b;
  })])); guard();
}
$('town').onclick = () => towns(true); $('shade').onclick = () => towns(false);
new ResizeObserver(() => { const r = $('hand').getBoundingClientRect(), size = `${r.width} ${r.height}`; if (r.width && size !== $('hand').size) { $('hand').size = size; whereTo(); } }).observe($('hand'));
// Your position is only read here if you already allowed it; nothing pops up.
function locate() {
  navigator.permissions?.query({ name: 'geolocation' }).then(s => s.state === 'granted' && navigator.geolocation.getCurrentPosition(async p => { const { latitude: la, longitude: lo } = p.coords; try { if (!W && !chosen) await enter(closest(la, lo)); } catch {} spotLL = [la, lo]; whereTo(); }, () => {}, { maximumAge: 60e3, timeout: 20000 })).catch(() => {});
}

// ---- walking
function begin(isSim) {
  W = { t0: 0, home: null, trail: [], found: [], seen: new Set(), last: -Infinity, active: null, late: false, lead: null, offer: null, met: 0, side: '', rating: null, rot: 0, goal: null, route: null, along: 0, tried: -Infinity, told: null, lined: false, moving: false, area, until: 0, title: '', log: [], sim: isSim, way: null, paused: 0, near: null, before: isSim ? new Set() : foundBefore(), hinted: new Set(), aside: null, spot: null };
  W.seen = new Set(W.before); hours = homeIn; known = new Float32Array(segs.length).fill(Infinity); sought = 0; $('tags').hidden = true; $('tags').sign = null; view = wide(); show('walk'); say('Finding you…', 'This works best under open sky.');
}
// Finding ways needs the streets joined up. That takes a moment, so it is done in a quiet one, before the first tap.
const ready = () => (window.requestIdleCallback ?? (f => setTimeout(f, 800)))(() => { if (W) net ??= Route.graph(segs); }, { timeout: 4000 });
let changing = null;
// Looking around a neighbourhood from far away: its map, its places and its tags. Nothing is followed and nothing is kept.
function visit() {
  const k = area ?? places[0].area, l = places.filter(p => p.area === k), mean = i => l.reduce((s, p) => s + p.xy[i], 0) / l.length;
  begin(true); W.visit = true; W.area = k; W.home = [mean(0), mean(1)]; W.trail = [W.home]; W.way = [W.home, W.home]; W.before = foundBefore(); W.now = Date.now(); W.near = listed();
  known = around4(l.map(p => p.xy), LOOK.light[1]).map(d => Math.max(d, LOOK.ink[1]));                // light, and no ink: you have not walked here
  tags(true); say(city.areas[k], `${Math.round(kmTo(city)).toLocaleString('en')} km from here. Look around, and walk it when you are there.`); view = overall(); draw();
}
const overall = () => around(W.near.map(p => p.xy), 60);
const lost = why => { if (W?.home && W.lead && !W.paused) { W.aside = null; $('t').textContent = W.title; $('d').textContent = why; if (Glance.up) draw(); } };
function fix(lat, lon, err, ms) {
  if (!W || changing || !city) return;                                  // no city yet: the next position will do
  if (!W.home && !W.sim) spotLL = [lat, lon];                             // the first position of a walk decides its city, unless you chose one
  const c = !W.home && !W.sim && !chosen && closest(lat, lon);
  if (!W.home && !W.sim && (!c || c === city.id) && away()) { stop(); return visit(); }
  if (c && c !== city.id) { changing = enter(c).then(() => { area ??= nearest4(xy(lat, lon)); if (W) W.area = area; }, () => {}).finally(() => { changing = null; }); return; }
  spot(xy(lat, lon), [+lat.toFixed(6), +lon.toFixed(6), Math.round(err)]);
  if (err > RULES.maxError) {                                             // too vague to follow, and it is said, never silent
    if (!W.home) return say('Finding you…', `GPS is within ${Math.round(err)} m. Waiting for better.`);
    if (!W.weak) { W.weak = ms; W.log.push({ t: ms, e: 'gps weak', err: Math.round(err) }); } return lost(`Your position is only known within ${Math.round(err)} m. Walk on, it comes back in the open.`);
  }
  if (W.weak) { W.log.push({ t: ms, e: 'gps back', after: Math.round((ms - W.weak) / 1000) }); W.weak = 0; }
  const raw = xy(lat, lon); W.gps = [+lat.toFixed(6), +lon.toFixed(6), Math.round(err)];
  const on = W.lead && W.route && Route.progress(W.route, raw, W.along);  // on the way you are led: do not hop to a parallel street
  const pt = on && on.off <= 12 ? Route.point(W.route, on.s) : snap(raw, segs, 20) || raw;
  if (!W.home) { W.city = city.id; W.home = pt; W.t0 = W.lastFix = ms; W.trail.push(pt); W.way = [pt, pt]; W.log.push({ t: ms, e: 'start' }); reveal(pt); ready(); return check(pt, ms); }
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
  W.now = ms; keep(); tags(); nearby(pt, ms);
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
  if (!W.rating || W.until && ms > W.until || W.spot && dist(pt, W.spot.xy) > (W.spot.r ?? 18) + 30) { W.until = 0; W.spot = null; idle(); }   // the story of a place stays as long as you do
}
// Circles without names, always on the map, led or not: you can still get lost on the way.
function nearby(pt, ms) { const l = places.filter(p => p !== W.lead?.p && dist(pt, p.xy) <= RULES.sense && !W.before.has(p.id) && !W.found.some(f => f.id === p.id)); W.near = l.filter(p => Core.timely(p, ms)); W.later = l.filter(p => !Core.timely(p, ms)); }   // later: closed now, there to see but never pointed out
// Wandering: the map speaks. Words only when something is close, when the map is empty, or when you are not there yet.
function idle() {
  const pt = W.trail.at(-1), all = left(W.now).map(p => ({ p, m: dist(pt, p.xy) })).sort((x, y) => x.m - y.m);
  nearby(pt, W.now); W.rating = W.spot = null;
  const away = !W.late && W.area && !inside(W.area, pt) && gate(W.area, pt, W.now);
  const n = all.find(o => o.p.area === W.area) ?? all[0]; W.offer = W.late ? 'home' : null; const offer = W.late ? 'Take me back' : '';   // being led somewhere starts from a place you chose, never from here
  if (W.late) say('Time to drift back', `Your start is ${far(dist(pt, W.home))} to the ${compass(pt, W.home)}.`, false, offer);
  else if (W.active) say(W.side === 'ahead' ? 'Something ahead' : `Something on your ${W.side}`, `${far(dist(pt, W.active.xy))}. Walk towards it, or walk on.`, false, offer);
  else if (away) say(`${away.name}, ${far(dist(pt, away.xy))}`, `To the ${compass(pt, away.xy)}. ${W.near.length ? things(W.near.length) + ' around you on the way.' : 'Any street will do.'}`, false, offer);
  else if (W.near.length) say();
  else say('Just walk', n ? `Nearest discovery: ${far(n.m)} to the ${compass(pt, n.p.xy)}.` : places.length ? RULES.openOnly ? 'Nothing is open around here now.' : 'You have found everything here.' : 'The places did not load. Reopen the app while online.', false, offer);
}
function arrive(p, ms) {
  if (p.gate) {
    drop(); nearby(W.trail.at(-1), ms); W.log.push({ t: ms, e: 'in', id: p.id }); touch('here'); W.rating = 'area'; W.spot = null; W.until = ms + 45e3;
    return say(`You are in ${p.name}`, `${things(open4(p.gate, ms).length)}${now4()}. Take any street.`);
  }
  leave(); drop(); W.active = null; W.spot = p; W.rated = false; W.until = 0; W.last = Math.max(W.last, ms - RULES.gap / 2); W.seen.add(p.id); W.found.push({ ...p, t: ms }); W.log.push({ t: ms, e: 'found', id: p.id });
  touch('here'); W.rating = p.id; nearby(W.trail.at(-1), ms); tags(true); story();
}
const story = () => say(W.spot.name, W.spot.text, !W.rated);
// Being led: only after a yes, by your steps or by a tap. Turn away and it lets go, without a word.
function take(p, asked) {
  view = wide(); W.active = null; W.rating = null; W.goal = W.route = null; W.lead = { p, asked, best: Infinity }; W.spot = W.aside = null; if (p) W.seen.add(p.id);
  W.log.push({ t: W.now, e: asked ? 'asked' : 'followed', id: p?.id ?? 'home' }); check(W.trail.at(-1), W.now);
  W.log.push({ t: W.now, e: 'way', m: W.route ? Math.round(W.route.length) : null, straight: Math.round(dist(W.trail.at(-1), p ? p.xy : W.home)), err: W.gps?.[2] });
}
const drop = () => { W.lead = W.goal = W.route = null; W.lined = false; };
function follow(pt, moving, ms) {
  const { p, asked } = W.lead, goal = p ? p.xy : W.home;
  const m = dist(pt, goal), end = W.goal === goal && W.route && W.route.length - W.along < 10 && m < 45;  // the way is walked: that is it, even if the pin is behind a wall
  if (end || m <= (p ? p.r ?? RULES.arrive : 25)) {
    if (p) return arrive(p, ms);
    drop(); W.late = false; hours = 0; touch('here'); W.rating = 'home'; W.until = ms + 60e3; return say('Back where you began', 'End the walk, or go on.');
  }
  // What you pass is said once, in words and never as a touch: a touch while led is a turn.
  const c = moving && m > 60 && choose(places.filter(q => q !== p && !W.hinted.has(q.id)), W.seen, ...W.way, ms);
  if (c) { W.hinted.add(c.p.id); W.aside = { t: c.side === 'ahead' ? 'Something ahead' : `Something on your ${c.side}`, until: Date.now() + 6e3 }; W.log.push({ t: ms, e: 'passed', id: c.p.id }); }
  W.hint = p && m < 60 ? ' ' + p.text : '';                              // close by: what to look for
  const go = guide(goal, p ? (asked || m < 60 ? p.name : 'Something for you') : 'Back to your start', pt, moving, ms);
  W.lead.best = Math.min(W.lead.best, go);
  // Asked for: it stays until you leave it.
  if (!asked && go > W.lead.best + 35) { W.log.push({ t: ms, e: 'let go', id: p?.id ?? 'home' }); drop(); if (p) W.last = ms; idle(); }
}

// Steps to a point: the next turn on screen, and a touch just before it. Returns the metres left.
let net = null;
const sign = (a, m, text) => { W.sign = { a: a === null ? null : Math.round(a / 15) * 15 || 0, far: typeof m === 'number' ? far(m) : m, text }; };   // the same thing, for the screen you glance at
const lead = (t, d) => { W.offer = 'stop'; say(W.aside && Date.now() < W.aside.until ? W.aside.t : t, d, false, W.lead.p ? 'Leave it' : 'Not yet'); };
function guide(goal, title, pt, moving, ms) {
  if (W.goal !== goal) { W.goal = goal; W.route = null; W.tried = -Infinity; }
  W.title = title;
  let at = W.route && Route.progress(W.route, pt, W.along);
  if (!W.route || at.off > 28) {
    if (ms - W.tried > 6000) {
      W.tried = ms; net ??= Route.graph(segs); W.route = Route.way(net, pt, goal); W.along = 0; W.told = null; W.lined = false;
      at = W.route && Route.progress(W.route, pt, 0);
    }
  }
  const R = W.route, course = Route.deg(...W.way), face = moving ? course : Date.now() - compassAt < 3000 ? compassDeg : null;
  if (R) W.along = at.s;
  const over = R && R.length - at.s < 6, way = over ? Route.deg(pt, goal) : R ? Route.deg(Route.point(R, at.s), Route.point(R, at.s + 16)) : Route.deg(pt, goal);
  const go = R ? R.length - at.s + dist(R.path.at(-1), goal) : dist(pt, goal), left = `${far(go)} to go.${W.hint}`, say = (t, d) => lead(t, d);
  const off = face === null ? null : Route.diff(face, way);
  const bear = Math.abs(off) < 40 ? 'Straight on' : off < 0 ? 'Bear left' : 'Bear right';
  if (!moving) {                                                        // standing: face the right way first
    if (off === null) { sign(null, go, `Set off ${compass([0, 0], [Math.sin(way * Math.PI / 180), Math.cos(way * Math.PI / 180)])}`); say(title, `Set off ${compass([0, 0], [Math.sin(way * Math.PI / 180), Math.cos(way * Math.PI / 180)])}. ${left}`); return go; }
    const ok = Math.abs(off) < (W.lined ? 35 : 22);
    if (ok && !W.lined) navigator.vibrate?.(60);
    W.lined = ok; const how = ok ? 'You are facing the right way' : Math.abs(off) > 140 ? 'Turn around' : off < 0 ? 'Turn to your left' : 'Turn to your right';
    sign(ok ? 0 : off, go, how); say(title, `${how}. ${left}`); return go;
  }
  W.lined = false;
  if (Math.abs(off) > 120) { sign(180, go, 'It is behind you'); say(title, `It is behind you. ${left}`); return go; }
  if (!R || over) { sign(Math.abs(off) < 40 ? 0 : off, go, bear); say(title, `${bear}. ${left}`); return go; }
  const T = R.turns.find(t => t.s > at.s + 1), m = T ? T.s - at.s : Infinity, s = T && (T.d < 0 ? 'left' : 'right');
  if (m <= 24 && W.told !== T) { W.told = T; touch(s); W.log.push({ t: ms, e: 'turn', side: s }); }
  if (T && m <= 24) sign(T.d, 'Now', `Turn ${s}`); else sign(0, T ? m : go, T ? `Straight on, then ${s}` : 'Straight on');
  say(title, T && m <= 24 ? `Turn ${s} now. ${left}` : T && m < 150 ? `In ${far(m)}, turn ${s}. ${left}` : `Straight on. ${left}`);
  return go;
}

// ---- pausing: a rest, not a choice. The map stays as it was, with the way you were led on; nothing touches you and the clock waits
function stay() {
  if (!W?.home || W.paused) return go();
  leave(); W.paused = Date.now(); W.active = null; rest(); keep(true);
}
function rest() { const p = here(); say(p?.name ?? 'Paused', p?.text || 'Take your time.'); }
function go() {
  if (!W?.paused) return;
  const d = Date.now() - W.paused; W.t0 += W.sim ? 0 : d; W.last += W.sim ? 0 : d; W.paused = 0;
  if (W.lead) check(W.trail.at(-1), W.now); else if (W.spot) { nearby(W.trail.at(-1), W.now); story(); } else idle();
}
$('pause').onclick = stay;
// At the bottom: Pocket, Pause and the camera while you walk. Ending is one step further, inside the pause, so it never happens by accident.
function bar() {
  const on = !!W?.home && !W.visit, still = !!W?.paused; $('walk').classList.toggle('visiting', !!W?.visit);
  $('pk').hidden = !on || still; $('pause').hidden = $('shoot').hidden = !on; $('pause').setAttribute('aria-label', still ? 'Walk on' : 'Pause'); $('pause').querySelector('use').setAttribute('href', still ? '#i-on' : '#i-pause'); $('pause').classList.toggle('main', still);
  $('end').hidden = on && !still; $('end').textContent = on ? 'End walk' : W?.visit ? 'Back' : 'Cancel'; tags(); if (!W?.browse && !Camera.on) settle();
}

// ---- the places of the neighbourhood you are in: a list, then one of them with the way to it
const hhmm = h => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.round(h % 1 * 60)).padStart(2, '0')}`;
function until(p, ms) {                                                   // when it closes, or stops being worth the walk
  const now = Core.local(ms), y = Core.local(ms - 864e5), end = (list, h) => list?.find(([a, b]) => h >= a && h < b)?.[1];
  const day = d => p.special?.[d.date] ?? p.hours?.[d.day], late = list => { const e = end(list, now.h + 24); return e === undefined ? undefined : e - 24; };   // a slot that began yesterday
  const shut = p.hours ? end(day(now), now.h) ?? late(day(y)) : Infinity, worth = end(p.when, now.h) ?? late(p.when);
  const t = Math.min(shut ?? Infinity, worth ?? Infinity); return isFinite(t) ? t : null;
}
const where = () => { const pt = W?.trail.at(-1); return pt && Core.area(places, pt, W.area); };
// The tags: what to look for, on the map from the start. All stays in place and sets everything back; the others slide.
let sought = 0;
function tags(now) {
  const box = $('tags'); if (!W?.home) return void (box.hidden = true); if (!now && (Date.now() - sought < 10e3 || sheetOf.held())) return; sought = Date.now();
  const b = W.browse, kind = b && !b.p ? b.kind ?? 'all' : '', all = b?.all ?? listed(), kinds = Object.keys(KINDS).filter(k => all.some(p => p.kind === k)), sign = `${kinds} ${kind}`;
  box.hidden = !all.length || !!b?.p; if (box.sign === sign) return; box.sign = sign;
  const x = kind === 'all' ? 0 : box.querySelector('.strip')?.scrollLeft ?? 0, first = button('All', () => browse(null), kind === 'all' ? 'on' : ''), strip = choice(el('div', 'strip'), kinds.map(k => [k, KINDS[k][1]]), kind, k => browse(k));
  first.setAttribute('aria-pressed', kind === 'all'); box.replaceChildren(first, strip); strip.scrollLeft = x;
  const on = strip.querySelector('.on'); if (on) { const l = on.getBoundingClientRect(), r = strip.getBoundingClientRect(); if (l.left < r.left + 16) strip.scrollLeft -= r.left + 16 - l.left; else if (l.right > r.right - 16) strip.scrollLeft += l.right - r.right + 16; }
}
const KINDS = { see: ['Sight', 'Sights'], museum: ['Museum', 'Museums'], art: ['Art', 'Art'], cafe: ['Café', 'Cafés'], eat: ['Food', 'Food'], night: ['Bar', 'Bars'], shop: ['Shop', 'Shops'] };
const upper = s => s && s[0].toUpperCase() + s.slice(1), DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function opens(p, ms) {
  const n = Core.next(p, ms); if (!n) return 'closed now'; const at = hhmm(n.h), day = ['', 'tomorrow '][n.days] ?? `${DAYS[n.day]} `;
  return !p.hours ? `best ${day}from ${at}` : n.early ? `open, best ${day}from ${at}` : `opens ${day}at ${at}`;
}
let shutAt = '', shutNow = new Set();                                       // worked out once a minute, not at every drawing
function asleep(p) { const ms = W?.now ?? Date.now(), k = `${city.id} ${ms / 6e4 | 0}`; if (k !== shutAt) { shutAt = k; shutNow = new Set(places.filter(p => !Core.isOpen(p, ms))); } return shutNow.has(p); }
const hoursOf = (p, ms) => { if (!Core.isOpen(p, ms)) return opens(p, ms); const t = until(p, ms); return t === null ? '' : `open until ${hhmm(t)}`; };
const sheetOf = slide($('places'), { tall: true, close: () => leave(), grips: [$('tags')], open: () => browse(null), room: () => $('walk').clientHeight - 64 - $('lift').querySelector('.over').offsetHeight - $('tags').offsetHeight });
// What the tags speak of: the neighbourhood you are in or chose, or else the whole city. Open or closed, everything is there: a closed place says when it opens.
function listed() {
  const k = where(), l = places.filter(p => (!k || p.area === k) && !W.found.some(f => f.id === p.id));
  return [...l.filter(p => !W.before.has(p.id)), ...l.filter(p => W.before.has(p.id))];
}
// Opened by a tag (a kind, or null for all) or by a place on the map.
function browse(kind, one) {
  if (!W?.home) return; const b = W.browse;
  if (!b) { W.browse = { all: listed(), rows: [], spots: [], kind, p: null, route: null, view, direct: !!one }; if (one && !W.browse.all.includes(one)) W.browse.all.push(one); $('walk').classList.add('browsing'); $('places').hidden = false; } else b.kind = kind;
  if (one) pickPlace(one); else listPlaces();
}
function leave() {
  if (!W?.browse) return; view = W.browse.view; W.browse = null; $('places').hidden = true; sheetOf.reset(); $('walk').classList.remove('browsing'); tags(true); settle(); draw();
}
// How far each place is on foot, whether it is open, and what is still to discover on the way there.
function measured(list) {
  const pt = W.trail.at(-1), ms = W.now ?? Date.now(), todo = left(ms); if (W.visit) return list.map(p => ({ p, route: null, m: dist(pt, p.xy), open: Core.isOpen(p, ms), way: 0 }));
  net ??= Route.graph(segs);
  return Route.ways(net, pt, list.map(p => p.xy)).map((route, i) => {
    const p = list[i], m = route ? route.length + dist(route.path.at(-1), p.xy) : dist(pt, p.xy) * 1.3, pts = []; if (route) for (let d = 0; d < route.length; d += 15) pts.push(Route.point(route, d));
    return { p, route, m, open: Core.isOpen(p, ms), way: todo.filter(q => q !== p && pts.some(z => dist(z, q.xy) < 45)).length };
  });
}
// The view that holds all these points, whichever way the map is turned.
function around(pts, room) {
  const r = $('map').getBoundingClientRect(), { h } = free(r), at = W.trail.at(-1), q = W.rot * Math.PI / 180, turn = p => [p[0] * Math.cos(q) - p[1] * Math.sin(q), p[0] * Math.sin(q) + p[1] * Math.cos(q)], T = pts.map(turn);
  const X = T.map(p => p[0]), Y = T.map(p => p[1]), a = Math.min(...X), b = Math.max(...X), d = Math.min(...Y), e = Math.max(...Y), u = (a + b) / 2, v = (d + e) / 2;
  return { mine: true, x: u * Math.cos(q) + v * Math.sin(q) - at[0], y: -u * Math.sin(q) + v * Math.cos(q) - at[1], span: Math.max(160, Math.min(r.width, r.height) * Math.max((b - a) / (r.width - room), (e - d) / Math.max(80, h - room))) };
}
let gliding = null;
function show4(pts, room) {                                                 // the map moves to these points while its middle moves with the sheet
  gliding?.(); const b = W.browse, was = pad; settle(); const to = around(pts, room), end = pad; pad = was;
  gliding = glide({ x: view.x, y: view.y, span: view.span, foot: was }, { x: to.x, y: to.y, span: to.span, foot: end }, ({ foot, ...v }) => { if (W?.browse !== b) return; pad = foot; view = { ...v, mine: true }; draw(); });
}
// Open first, nearest first. The map shows the few closest, so that you see how near they are.
function listPlaces() {
  const b = W.browse, ms = W.now ?? Date.now(), rows = measured(b.kind ? b.all.filter(p => p.kind === b.kind) : b.all).sort((x, y) => x.m - y.m);
  if (b.p) sheetOf.reset(); b.p = b.route = null; b.direct = false; b.rows = rows.map(o => o.p); b.spots = b.rows.map(p => p.xy); $('places').classList.remove('one');
  const was = o => W.before.has(o.p.id), groups = [['', rows.filter(o => !was(o) && o.open)], ['Later', rows.filter(o => !was(o) && !o.open)], ['Found before', rows.filter(was)]];
  const row = o => { const r = item(o.p.name, upper([b.kind ? '' : KINDS[o.p.kind]?.[0], W.visit ? '' : far(o.m), hoursOf(o.p, ms)].filter(Boolean).join(', ')) + '.' + (o.way ? ` +${o.way} on the way.` : ''), () => pickPlace(o.p)); r.append(el('small', 'story', o.p.text)); r.classList.toggle('later', !o.open); return r; };
  const none = groups[0][1].length ? [] : [el('p', '', groups[1][1].length ? 'Nothing of this kind right now.' : 'Nothing more to find here right now.')];
  $('places-top').replaceChildren(); $('places-body').replaceChildren(...none, ...groups.filter(([, l]) => l.length).flatMap(([name, l]) => [...(name ? [el('h3', 'part', name)] : []), el('div', 'list', '', ...l.map(row))]));
  $('places-body').scrollTop = 0; tags(true); const first = groups.find(([, l]) => l.length)?.[1] ?? []; show4(W.visit ? b.spots : [W.trail.at(-1), ...first.slice(0, 5).map(o => o.p.xy)], 60);
}
function pickPlace(p) {
  const b = W.browse, [o] = measured([p]), R = b.route = o.route, h = hoursOf(p, W.now ?? Date.now()), led = W.lead?.p === p; b.p = p;
  $('places').classList.add('one'); sheetOf.reset(); $('places-top').replaceChildren(el('div', 'head', '', round('back', 'Back', () => stepBack()), el('h2', '', p.name)));
  $('places-body').replaceChildren(el('p', 'small', [KINDS[p.kind]?.[0], W.visit ? '' : `${far(o.m)}, ${Math.max(1, Math.round(o.m / 70))} min on foot`, R || W.visit ? '' : 'The streets between are not in the app: you get a direction, not a path', h && upper(h), o.way && `+${o.way} on the way`].filter(Boolean).join('. ') + '.'), el('p', '', p.text),
    ...W.visit ? [] : [el('div', 'row fill', '', led ? button('Leave it', () => { leave(); quit(); }) : button('Take me there', () => { leave(); if (W.paused) go(); view = wide(); take(p, true); }, 'main'))]);
  $('places-body').scrollTop = 0; tags(true); show4(W.visit ? [[p.xy[0] - 200, p.xy[1] - 200], [p.xy[0] + 200, p.xy[1] + 200]] : [W.trail.at(-1), p.xy, ...R?.path ?? []], 90);
}
// The place you are at, if any: a picture belongs to it. Otherwise it marks a find of your own.
const here = () => { const p = W.found.at(-1); return p && dist(p.xy, W.trail.at(-1)) < 80 ? p : null; };
// A picture belongs to where the phone was when you took it: the GPS itself, not the nearest street, and never an old position.
let woke = 0; document.addEventListener('visibilitychange', () => { woke = Date.now(); });
function spot(at, gps) {
  if (!W) return; const now = Date.now(); W.raw = { at, gps, t: now };
  const s = W.shot; if (!s || gps[2] > 60 || s.done && (s.at ? now - s.done > 6e3 : now - s.done > 60e3)) return;
  if (s.at && !s.soft && gps[2] >= s.gps[2]) return;
  s.soft = false;
  s.at = at; s.gps = gps; if (s.p) { s.p.xy = at; s.p.gps = gps; delete s.p.unsure; christen(s.p); keep(true); draw(); }
  Camera.tell();
}
document.querySelectorAll('.shoot').forEach(b => b.onclick = () => {
  if (!W?.home) return; const l = W.raw, age = l ? Date.now() - l.t : Infinity;
  // Screen on and no news from the GPS means standing still. After the screen slept, an old position means nothing.
  W.shot = l && l.gps[2] <= 60 && age < 60e3 && l.t > woke ? { at: l.at, gps: l.gps, soft: age > 5e3 } : {}; keep(true);
  leave(); $('walk').classList.add('shooting');
  Camera.open({
    sheet: $('lens'), veil: $('veil'), keep: keepPicture, closed() { $('walk').classList.remove('shooting'); settle(); draw(); if (again) { again = false; glance(); } },
    where() { const at = W.shot.at ?? W.trail.at(-1), w = words(at), p = shown(W.shot.at), name = p?.name ?? w.name; return { name, about: [name === w.zone ? '' : w.zone, clock(Date.now())].filter(Boolean).join(', ') }; }
  });
  settle(); draw();
  if (!W.sim) navigator.geolocation?.getCurrentPosition(p => { const c = p.coords; spot(xy(c.latitude, c.longitude), [+c.latitude.toFixed(6), +c.longitude.toFixed(6), Math.round(c.accuracy)]); }, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
});
// The place it shows: only one you are really standing at. A second picture of your own find within a few steps joins the first.
const shown = at => at && W.found.map(p => [dist(p.xy, at), p]).filter(([m, p]) => m <= (p.own ? 10 : Math.max(25, p.r ?? 0))).sort((a, b) => a[0] - b[0])[0]?.[1] || null;
// A find of your own is called after its street until you give it a name.
const OWN = 'A find of your own';
function christen(p) { const { name } = words(p.xy); if (p.name === (p.place ?? OWN)) p.name = name; p.place = name; }
function keepPicture(key) {
  const s = W.shot; s.done = Date.now(); let p = shown(s.at);
  if (!p) { p = { id: 'own-' + Date.now(), own: true, name: OWN, text: '', xy: s.at ?? W.trail.at(-1), gps: s.gps ?? W.gps, unsure: !s.at || undefined, share: false, t: Date.now() }; christen(p); W.found.push(p); s.p = p; }
  (p.prints ??= []).push(key); keep(true);
}
// Tap a print to see the photo behind it, tap again for the print. The photo can also go to the phone's own pictures.
async function behind(i, key) {
  const src = await Print.photo(key), row = el('div', 'row'); if (!src) return row;
  const print = i.src, w = i.style.width, a = el('a', 'button quiet', 'Save the photo'); a.href = src; a.download = `xplorer-${key.split('/')[1]}.jpg`;
  const s = button('See the photo', () => { const on = i.src === print; i.src = on ? src : print; i.style.width = on ? '100%' : w; i.style.imageRendering = on ? 'auto' : ''; s.textContent = on ? 'See the print' : 'See the photo'; }, 'quiet');
  i.onclick = s.onclick; row.append(s, a); return row;
}
function unprint(p, key) { Print.drop(key); p.prints = p.prints.filter(k => k !== key); }

// A find of your own has a name, a sentence and an exact position. It is private until you say otherwise.
function form(p, done) {
  const field = (label, key, max) => {
    const i = el('input'), none = key === 'name' ? p.place ?? OWN : ''; i.maxLength = max; i.value = p[key] === none ? '' : p[key];
    i.placeholder = none || 'One sentence for whoever comes next'; i.oninput = () => { p[key] = i.value.trim() || none; done(p); }; return el('label', '', label, i);
  };
  const [la, lo, err] = p.gps ?? [...Core.geo(p.xy).map(v => +v.toFixed(5)), 20];
  const g = el('p', 'small', p.unsure ? 'Position not certain. Move it on the map if it is wrong.' : `${la}, ${lo}, ${err ? `within ${err} m` : 'placed by you'}`);
  return el('div', 'form stack', '', field('Name', 'name', 60), field('What is here', 'text', 160), choice(el('div', 'row'), [[false, 'Private'], [true, 'Can be shared']], !!p.share, v => { p.share = v; done(p); }), g);
}

// ---- memory: the walk in progress survives a closed app; finished walks stay on this phone
const LIVE = 'xplorer-live', PAST = 'xplorer-walks', r1 = p => [Math.round(p[0]), Math.round(p[1])];
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const slim = w => ({ city: w.city ?? city.id, t0: w.t0, home: r1(w.home), trail: w.trail.map(r1), log: w.log, found: w.found.map(({ id, name, place, text, xy, t, prints, own, gps, share, unsure }) => ({ id, name, place, text, xy: r1(xy), t, prints, own, gps, share, unsure })) });
function shelve({ city, t0, home, trail, log, found }) { const all = [{ city, t0, home, trail, log, found }, ...read(PAST) ?? []]; all.splice(20).forEach(w => w.found.forEach(p => p.prints?.forEach(Print.drop))); write(PAST, all); }
let homeIn = read('xplorer-home-in') ?? 2;                                 // hours before you are told, once, to head back; 0 is never
let kept = 0;
function keep(now) {
  if (!W?.home || W.sim || !now && Date.now() - kept < 5000) return; kept = Date.now();
  write(LIVE, { ...slim(W), seen: [...W.seen], hours, log: W.log, at: Date.now(), late: W.late, area: W.area, lead: W.lead && { id: W.lead.p?.id ?? null, asked: W.lead.asked } });
}
let slept = 0;
document.addEventListener('visibilitychange', () => {
  if (W?.home && !W.sim) W.log.push({ t: Date.now(), e: document.hidden ? 'screen off' : 'screen on' });
  if (document.hidden) { slept = Date.now(); return keep(true); }
  if (!W?.home || W.sim || Date.now() - slept < 15e3) return; lost('Finding you again…');       // the phone slept, and so did the app: ask at once
  navigator.geolocation?.getCurrentPosition(p => fix(p.coords.latitude, p.coords.longitude, p.coords.accuracy, p.timestamp || Date.now()), () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
});
for (const k of ['error', 'unhandledrejection']) addEventListener(k, e => W?.log.push({ t: Date.now(), e: 'fault', what: String(e.message ?? e.reason).slice(0, 200) }));
async function resume() {
  const s = read(LIVE); if (!s) return; await enter(s.city ?? FIRST); begin(false);
  Object.assign(W, { t0: s.t0, home: s.home, trail: s.trail, found: s.found, seen: new Set(s.seen), log: s.log, late: !!s.late, area: s.area ?? null, lastFix: Date.now(), now: Date.now(), way: [s.trail.at(-1), s.trail.at(-1)] });
  hours = s.hours; W.trail.forEach(p => reveal(p)); ready(); W.log.push({ t: Date.now(), e: 'resumed' });
  const p = s.lead?.id && (places.find(q => q.id === s.lead.id) ?? (s.lead.id.startsWith('area-') ? gate(s.lead.id.slice(5), W.trail.at(-1), W.now) : null)); if (s.lead && (p || s.lead.id === null)) take(p || null, s.lead.asked); else idle(); listen();
}

function quit() {                                                          // in a pause, the pause goes on
  if (!W?.lead) return; W.log.push({ t: W.now, e: 'left', id: W.lead.p?.id ?? 'home' }); drop(); W.last = W.now; if (!W.paused) return idle(); nearby(W.trail.at(-1), W.now); rest();
}
$('point').onclick = () => {
  if (W?.offer === 'stop') return quit();
  if (W?.home && W.offer) take(W.offer === 'home' ? null : W.offer, true);
};
// The app stays upright, so the phone can be turned for a landscape picture. Installed, the manifest asks for it; this asks at once.
const upright = () => { try { screen.orientation?.lock?.('portrait')?.catch(() => {}); } catch {} };
upright();
const awake = async () => { upright(); try { lock = await navigator.wakeLock?.request('screen'); } catch {} };
document.addEventListener('visibilitychange', () => { if (!document.hidden && W && !W.sim) awake(); });
function stop() {
  if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; clearInterval(sim); lock?.release?.(); lock = null; again = false; if (Glance.up) wake(); leave(); Camera.close();
}

// ---- controls
document.querySelectorAll('[data-try]').forEach(b => b.onclick = () => touch(b.dataset.try));
choice($('times'), [[1, '1 h'], [2, '2 h'], [3, '3 h'], [0, 'Never']], homeIn, h => { homeIn = h; write('xplorer-home-in', h); if (W) { hours = h; W.late = false; } });
$('go').onclick = () => {
  if (!navigator.geolocation) return $('state').textContent = 'This browser cannot read your position.';
  if (chosen && away()) return visit();
  const old = read(LIVE); if (old?.home) { shelve(old); write(LIVE, null); }   // a walk that was never ended is kept, not lost
  begin(false); listen();
};
function listen() {
  awake(); navigator.vibrate?.(60);
  watch = navigator.geolocation.watchPosition(p => fix(p.coords.latitude, p.coords.longitude, p.coords.accuracy, p.timestamp || Date.now()),
    e => { W?.log.push({ t: Date.now(), e: 'gps error', code: e.code }); if (e.code !== 1) lost('No position right now. It comes back by itself.'); return (e.code === 1 || !W?.home) && say(e.code === 1 ? 'Location is switched off' : 'No position yet', e.code === 1 ? 'Allow location for this page in your browser, then start again.' : 'Step into the open for a moment.'); },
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
$('rate').onclick = e => { const r = e.target.dataset.r; if (!r) return; W.log.push({ t: Date.now(), e: r, id: W.rating }); W.rated = true; $('rate').hidden = true; };
// ---- the screen you glance at (js/glance.js): by its button, or by itself when the phone is locked during a walk (js/phone.js)
let again = false;                                                         // a picture taken from there goes back there
function moment() {
  const pt = W.trail.at(-1), to = W.lead ? W.title : W.spot?.name, pass = W.aside && Date.now() < W.aside.until ? W.aside.t : '';
  if (W.paused) return { paused: true, to, far: 'Paused', text: 'Take your time.' };
  if (W.lead) return W.weak ? { a: null, to, far: W.sign?.far, text: 'Finding you. Walk on, it comes back.' } : { ...W.sign, to, text: pass && W.sign?.far !== 'Now' ? pass : W.sign?.text };
  if (W.spot) return { here: true, to, text: W.spot.text };
  if (W.rating === 'home' || W.rating === 'area') return { here: true, text: $('t').textContent };
  const near = W.near ?? [], dots = near.map(p => [Math.round(Route.diff(W.rot, Route.deg(pt, p.xy)) / 15) * 15, Math.round(Math.min(1, dist(pt, p.xy) / RULES.sense) * 10) / 10]);
  return { dots, near: near.indexOf(W.active), far: W.active ? far(dist(pt, W.active.xy)) : '', text: $('read').classList.contains('none') ? '' : $('t').textContent };
}
function glance(stay) { if (!W?.home || W.visit) return; if (Camera.on) return void (again = true); leave(); Glance.open(); window.xplorerPhone?.stay(!!stay); draw(); }
function wake() { Glance.close(); window.xplorerPhone?.stay(false); draw(); }
Glance.on($('pocket'), {
  pause: () => stay(), shot() { wake(); again = true; $('shoot').onclick(); },
  leave() { const p = window.xplorerPhone; if (p) p.unlock(wake); else wake(); }   // the map is behind the lock of the phone, this screen is not
});
$('pk').onclick = () => glance(true);
addEventListener('xplorer-dark-screen', () => glance()); addEventListener('xplorer-left', () => Glance.up && wake());
// Dragging and pinching move any view: the live one, or the one of a finished walk.
function shift(v, cv, dx, dy, ratio, rot = 0) {
  const r = cv.getBoundingClientRect(), s = Math.min(r.width, r.height) / v.span, q = rot * Math.PI / 180, u = dx / s, w = -dy / s;
  v.x -= u * Math.cos(q) + w * Math.sin(q); v.y -= -u * Math.sin(q) + w * Math.cos(q); v.span = Math.max(90, Math.min(6000, v.span * ratio));
}
// The live map: tap to see the neighbourhood, tap again to come back.
fingers($('map'), {
  move(dx, dy, ratio) { if (!W?.trail.length) return; view.mine = true; shift(view, $('map'), dx, dy, ratio, W.rot); draw(); },
  tap(...at) {                                                            // a place on the map opens; beside them, the list closes, or the view changes
    if (!W?.P) return; const n = (W.browse ? W.browse.all : [...W.near ?? [], ...W.later ?? [], ...W.lead?.p ? [W.lead.p] : []]).filter(p => !p.gate).map(p => [dist(W.P(p.xy), at), p]).sort((a, b) => a[0] - b[0])[0];
    if (n && n[0] < 28) return W.browse ? pickPlace(n[1]) : browse(null, n[1]); if (W.browse) return leave();
    view = W.visit ? overall() : view.mine ? wide() : { span: 900, x: 0, y: 0, mine: true }; draw(); },
  hold(on) { whole = on; draw(); }
});

// ---- looking back: the map stays, a sheet tells the walk. Tap a place, on either, and the map goes to it
let open = null;
const day = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }), clock = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const length = w => { let m = 0; w.trail.forEach((p, i) => { if (i) m += dist(p, w.trail[i - 1]); }); return (m / 1000).toFixed(1) + ' km'; };
const count = w => `${w.found.length} ${w.found.length === 1 ? 'place' : 'places'}`;
const mine = p => p.own || p.id.startsWith('own-');
function album(w, past) {
  if ((w.city ?? FIRST) !== city.id) return enter(w.city ?? FIRST).then(() => album(w, past), () => {});
  const near = new Float32Array(segs.length).fill(Infinity); w.trail.forEach(pt => reveal(pt, near));
  open = { w, near, past, pick: null, move: null, cam: null }; show('sum');
  $('again').hidden = past; $('save').hidden = !w.log?.length; $('del').hidden = !past; calm($('del'));
  $('list').replaceChildren(...w.found.map(p => item(p.name, `${clock(p.t)}${p.prints?.length ? `, ${p.prints.length} ${p.prints.length === 1 ? 'picture' : 'pictures'}` : ''}`, () => look(p))));
  look(null);
}
// The whole walk in view, with room around it for its light to fade.
function entire(w) {
  const r = $('smap').getBoundingClientRect(), X = w.trail.map(p => p[0]), Y = w.trail.map(p => p[1]), a = Math.min(...X), b = Math.max(...X), d = Math.min(...Y), e = Math.max(...Y);
  const far = Math.max(130, Math.min(LOOK.light[1], Math.max(b - a, e - d) * 0.4));                 // a short walk has a smaller light
  return { x: (a + b) / 2, y: (d + e) / 2, far, span: Math.min(r.width, r.height) * Math.max((b - a + far * 1.9) / r.width, (e - d + far * 1.9) / r.height) };
}
const redraw = () => { if (open?.cam) open.P = paint($('smap'), whole, open.cam, open.w, open.near, open.pick); };
function goTo(cam) { open.halt?.(); const o = open; o.close = cam.span < entire(o.w).span * 0.8; o.halt = glide(o.cam ?? cam, cam, c => { if (open !== o) return; o.cam = c; redraw(); }); }
const closer = ([x, y]) => { const e = entire(open.w); goTo({ x, y, far: e.far, span: Math.min(280, e.span * 0.7) }); };
function look(p) {
  open.pick = p; open.move = null; $('overview').hidden = !!p; $('one').hidden = !p; $('tale').scrollTop = 0; taleSheet.reset();
  if (!p) $('story-top').replaceChildren(el('h2', '', day(open.w.t0)), el('p', 'small', `${clock(open.w.t0)}. ${length(open.w)}, ${count(open.w)}.`));
  if (!p) return goTo(entire(open.w));
  closer(p.xy); tell(p);
}
// One place in the sheet: when, what, and its pictures.
const taleSheet = slide($('story'), { tall: true, close: () => open?.pick && look(null) });
async function tell(p) {
  const { w } = open, o = open, title = el('h2', '', p.name), body = el('div', 'stack');
  $('story-top').replaceChildren(el('div', 'head', '', title, button('Whole walk', () => look(null)))); $('one').replaceChildren(body);
  body.append(el('p', '', mine(p) ? `${clock(p.t)}.` : `${clock(p.t)}. ${p.text}`));
  if (mine(p)) body.append(form(p, () => { title.textContent = $('list').children[w.found.indexOf(p)].firstChild.textContent = p.name; store(w); }));
  for (const k of p.prints ?? []) {
    const i = await Print.image(k); if (open !== o || o.pick !== p) return; if (!i) continue;
    const box = el('div', '', '', i), acts = await behind(i, k);
    acts.append(twice(button('', null, 'quiet'), 'Remove this picture', () => { unprint(p, k); store(w); box.remove(); }));
    if (!mine(p)) acts.append(button('Taken somewhere else', () => {
      const n = { id: 'own-' + Date.now(), own: true, name: OWN, text: '', xy: [...p.xy], unsure: true, share: false, t: +k.split('/')[1] || p.t, prints: [k] };
      p.prints = p.prints.filter(x => x !== k); w.found.splice(w.found.indexOf(p) + 1, 0, n); store(w); album(w, o.past); look(n); moving(n);
    }, 'quiet'));
    box.append(acts); body.append(box);
  }
  if (mine(p)) body.append(el('div', 'row', '', button('Move it on the map', () => moving(p)), twice(button('', null, 'quiet'), 'Remove this find', () => { p.prints?.forEach(Print.drop); w.found = w.found.filter(x => x !== p); store(w); album(w, o.past); })));
}
function moving(p) { open.move = p; $('one').prepend(el('p', '', 'Tap the map where it really was.')); $('tale').scrollTop = 0; taleSheet.reset(); }
function store(w) { const all = read(PAST) ?? [], i = all.findIndex(x => x.t0 === w.t0); if (i >= 0) { all[i] = slim(w); write(PAST, all); } }
fingers($('smap'), {
  move(dx, dy, ratio) { if (!open?.cam) return; open.halt?.(); shift(open.cam, $('smap'), dx, dy, ratio); open.close = true; redraw(); },
  // A place opens. Anywhere else the map comes closer, and a second tap shows the whole walk again.
  tap(...at) {
    if (!open?.P) return; const v = open.move, to = open.P.back(...at);
    if (v) { v.xy = to; v.gps = [...Core.geo(to).map(n => +n.toFixed(6)), 0]; delete v.unsure; christen(v); $('list').children[open.w.found.indexOf(v)].firstChild.textContent = v.name; store(open.w); return look(v); }
    const n = open.w.found.map(p => [dist(open.P(p.xy), at), p]).sort((a, b) => a[0] - b[0])[0];
    if (n && n[0] < 32) look(n[1]); else if (open.close) look(null); else closer(to);
  },
  hold(on) { whole = on; redraw(); }
});
function shelf() {
  const past = read(PAST) ?? [], live = read(LIVE); $('cont').hidden = !live || Date.now() - live.at > 4 * 3600e3; $('trips').hidden = !past.length;
  const name = live && cities.find(c => c.id === (live.city ?? FIRST))?.areas[live.area]; $('cont').textContent = name ? `Continue in ${name}` : 'Continue';
  $('walks').replaceChildren(...past.map(w => item(day(w.t0), `${clock(w.t0)}. ${length(w)}, ${count(w)}.`, () => album(w, true))));
}
$('cont').onclick = resume;
twice($('del'), 'Delete this walk', () => {
  open.w.found.forEach(p => p.prints?.forEach(Print.drop)); write(PAST, (read(PAST) ?? []).filter(w => w.t0 !== open.w.t0)); $('again').onclick();
});
$('end').onclick = () => {
  stop(); if (!W.home || W.visit) { W = null; return show('home'); }
  W.log.push({ t: Date.now(), e: 'end' });
  if (!W.sim) { write(LIVE, null); shelve(slim(W)); }
  album(W, false);
};
$('save').onclick = async () => {
  const log = open.w.log.map(l => ({ ...l, t: new Date(l.t).toISOString() })), f = new File([JSON.stringify({ release: self.XPLORER_RELEASE, rules: RULES, log }, null, 1)], 'xplorer-walk.txt', { type: 'text/plain' });
  if (navigator.canShare?.({ files: [f] })) return navigator.share({ files: [f] }).catch(() => {});
  const a = el('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
$('again').onclick = () => { if (W?.sim) W.found.forEach(p => p.prints?.forEach(Print.drop)); const past = open?.past; W = null; open = null; shelf(); show(past && !$('trips').hidden ? 'past' : 'home'); if (!past) { locate(); update(false); } };
$('trips').onclick = () => show('past'); $('past-back').onclick = () => stepBack();
// ---- the phone's back gesture: always one step back inside the app, and out of it only from the first screen
// One entry in the browser's history stands for "not on the first screen". Going back uses it up; it returns if there is more to close.
let guarded = !!history.state?.xplorer, closing = false;
function guard() {
  const deep = !!(W || open || !$('settings').hidden || !$('past').hidden || !$('towns').hidden); if (closing || deep === guarded) return;
  if (deep) { guarded = true; history.pushState({ xplorer: true }, ''); } else { closing = true; history.back(); }
}
function stepBack() {
  if (!$('north').hidden) $('north').hidden = true;
  else if (!$('settings').hidden) shut();
  else if (!$('towns').hidden) towns(false);
  else if (!$('past').hidden) show('home');
  else if (W?.browse) { if (W.browse.p && !W.browse.direct) listPlaces(); else leave(); }
  else if (Camera.on) Camera.back();
  else if (Glance.up) return;                                             // in the pocket: nothing happens by accident
  else if (open?.pick) look(null);
  else if (open) $('again').onclick();
  else if (W && (!W.home || W.visit)) $('end').onclick();
  else if (W) stay();                                                    // a walk pauses, or goes on. It is ended with End walk only
}
addEventListener('popstate', () => { guarded = !!history.state?.xplorer; if (closing) closing = false; else if (!guarded) stepBack(); guard(); });
$('leave').onclick = stepBack;
slide($('lens'), { close: () => $('veil').onclick?.() });                // the camera: swiping it away is the tap beside it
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
  if (!W?.home) return; tags(true); nearby(W.trail.at(-1), W.now); if (!W.paused && !W.lead && !W.rating) idle();
};
openOnly(!!read('xplorer-open-only'));
// ---- light or dark: like the phone, unless you chose. Prints stay on white paper either way.
// The page colours the bar at the top. The one at the bottom belongs to Android and follows the phone, so the manifest names no colour.
const night = matchMedia('(prefers-color-scheme:dark)');
function tint() {
  const dark = read('xplorer-dark') ?? night.matches; document.documentElement.toggleAttribute('data-dark', dark);
  [INK, PAPER] = dark ? ['#f2f2f2', '#000'] : ['#000', '#fff']; document.querySelector('meta[name=theme-color]').content = PAPER; draw(); redraw(); whereTo();
}
choice($('theme'), [[null, 'Like the phone'], [false, 'Light'], [true, 'Dark']], read('xplorer-dark'), v => { write('xplorer-dark', v); tint(); });
night.addEventListener('change', tint); tint();
new ResizeObserver(() => { if (W) settle(); draw(); }).observe($('sight'));                 // whatever changes its size, the map is redrawn, never stretched
new ResizeObserver(redraw).observe($('smap'));

load().then(shelf); shelf();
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
    next = n; note(`Version ${n} is ready.`); $('check').textContent = 'Load it'; document.querySelector('#home .gear').classList.add('new');
  } catch { if (asked) note('No connection to check.'); }
}
$('check').onclick = () => next ? location.reload() : update(true);
let looked = Date.now();
document.addEventListener('visibilitychange', () => { if (!document.hidden && !W && Date.now() - looked > 60e3) { looked = Date.now(); update(false); } });
setTimeout(() => update(false), 1500);

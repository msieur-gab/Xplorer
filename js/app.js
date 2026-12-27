const $ = id => document.getElementById(id);
const { xy, dist, side, compass, nearest, far, choose, snap, RULES } = Core;
const TOUCH = { left: [180], right: [180, 160, 180], ahead: [90, 110, 90, 110, 90], here: [900], back: [350, 250, 350] };
let places = [], segs = [], met = new Set(), hours = 2, W = null, whole = false, wide = false, lock = null, watch = null, sim = null;

const touch = k => navigator.vibrate?.(TOUCH[k]);
const show = id => ['home', 'walk', 'sum'].forEach(s => $(s).hidden = s !== id);
const say = (t, d = '', rate = false) => { $('t').textContent = t; $('d').textContent = d; $('d').hidden = !d; $('rate').hidden = !rate; $('point').hidden = true; draw(); };
const idle = () => { say('Just walk'); $('point').hidden = false; };

// ---- streets: shipped with the app
function cut(ways) {
  const out = [];
  for (const w of ways) for (let i = 1; i < w.length; i++) {
    const a = xy(...w[i - 1]), b = xy(...w[i]), n = Math.max(1, Math.ceil(dist(a, b) / 12));
    for (let k = 0; k < n; k++) {
      const p = u => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
      out.push([p(k / n), p((k + 1) / n)]);
    }
  }
  return out;
}
async function loadStreets() {
  try {
    segs = cut(await (await fetch('data/streets.json')).json());
    try { localStorage.removeItem('xplorer-streets-1'); } catch {}
    $('state').textContent = 'Ready. This works offline too.';
  } catch { $('state').textContent = 'The streets could not load. Reopen the app while online.'; }
}

// ---- drawing: black on white, nothing else
function paint(cv, all, fit) {
  const r = cv.getBoundingClientRect(), k = devicePixelRatio || 1;
  if (!r.width || !W) return;
  cv.width = r.width * k; cv.height = r.height * k;
  const c = cv.getContext('2d'); c.scale(k, k);
  c.fillStyle = '#fff'; c.fillRect(0, 0, r.width, r.height);
  c.strokeStyle = c.fillStyle = '#000'; c.lineCap = c.lineJoin = 'round';
  const tr = W.trail; if (!tr.length) return;
  let cx, cy, s, q = 0;
  if (fit) {
    const X = tr.map(p => p[0]), Y = tr.map(p => p[1]), a = Math.min(...X), b = Math.max(...X), d = Math.min(...Y), e = Math.max(...Y);
    cx = (a + b) / 2; cy = (d + e) / 2; s = Math.min((r.width - 60) / Math.max(b - a, 80), (r.height - 60) / Math.max(e - d, 80));
  } else { [cx, cy] = tr.at(-1); s = Math.min(r.width, r.height) / 240; q = W.rot * Math.PI / 180; }
  const cos = Math.cos(q), sin = Math.sin(q);
  const P = p => { const x = (p[0] - cx) * s, y = (p[1] - cy) * s; return [r.width / 2 + x * cos - y * sin, r.height / 2 - x * sin - y * cos]; };
  c.lineWidth = 1.2; c.beginPath();
  const reach = Math.hypot(r.width, r.height) / 2 / s + 15;            // skip what is off the screen
  segs.forEach((g, i) => { if ((all || met.has(i)) && Math.abs(g[0][0] - cx) < reach && Math.abs(g[0][1] - cy) < reach) { c.moveTo(...P(g[0])); c.lineTo(...P(g[1])); } });
  c.stroke();
  c.lineWidth = 6; c.beginPath(); tr.forEach((p, i) => i ? c.lineTo(...P(p)) : c.moveTo(...P(p))); c.stroke();
  if (W.route && cv === $('map')) {                                      // the way ahead, dotted
    const R = W.route; c.lineWidth = 5; c.setLineDash([0.1, 11]); c.beginPath(); c.moveTo(...P(tr.at(-1)));
    for (let d = W.along + 4; d < R.length; d += 6) c.lineTo(...P(Route.point(R, d))); c.lineTo(...P(R.path.at(-1))); c.stroke(); c.setLineDash([]);
  }
  const [hx, hy] = P(W.home);
  c.lineWidth = 3; c.fillStyle = '#fff'; c.fillRect(hx - 8, hy - 8, 16, 16); c.strokeRect(hx - 8, hy - 8, 16, 16);
  c.fillStyle = '#000';
  W.found.forEach(p => { c.beginPath(); c.arc(...P(p.xy), 6, 0, 7); c.fill(); });
  const face = facing();
  if (cv === $('map') && face !== null) {                                // where you are facing
    const [x, y] = P(tr.at(-1)), t = (face - (fit ? 0 : W.rot)) * Math.PI / 180;
    c.save(); c.translate(x, y); c.rotate(t); c.beginPath(); c.moveTo(0, -30); c.lineTo(11, -12); c.lineTo(-11, -12); c.fill(); c.restore();
  }
  if (!fit || cv === $('map')) { c.fillStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.arc(...P(tr.at(-1)), 9, 0, 7); c.fill(); c.stroke(); }
}
// Beyond the known streets, an arrow at the edge of the map. While the map is turned, an N shows north.
function marks() {
  const cv = $('map'), r = cv.getBoundingClientRect(); if (!W?.trail.length || wide) return;
  const p = W.trail.at(-1), R = Math.min(r.width, r.height) / 2 - 24, c = cv.getContext('2d');
  c.fillStyle = '#000';
  if (W.goal && !W.route) {
    c.save(); c.translate(r.width / 2, r.height / 2); c.rotate((Route.deg(p, W.goal) - W.rot) * Math.PI / 180);
    c.beginPath(); c.moveTo(0, -R - 14); c.lineTo(12, -R + 10); c.lineTo(-12, -R + 10); c.fill(); c.restore();
  }
  if (W.rot) { const a = -W.rot * Math.PI / 180; c.font = '500 16px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; const x = r.width / 2 + Math.sin(a) * R, y = r.height / 2 - Math.cos(a) * R; c.save(); c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, 13, 0, 7); c.fill(); c.restore(); c.fillText('N', x, y); }
}

// ---- which way the phone points
let compassAt = 0, compassDeg = null, drawnAt = 0;
const facing = () => Date.now() - compassAt < 3000 ? compassDeg : W && dist(...W.way ?? [[0, 0], [0, 0]]) > 5 ? Route.deg(...W.way) : null;
function point(e) {
  if (e.alpha === null || !e.absolute && e.type !== 'deviceorientationabsolute') return;
  const h = (360 - e.alpha) % 360;
  compassDeg = compassDeg === null ? h : (compassDeg + Route.diff(compassDeg, h) * 0.3 + 360) % 360; compassAt = Date.now();
  if (!W && Date.now() - drawnAt > 200) {                               // on the first screen: a compass to check
    drawnAt = Date.now(); const N = Math.sin(compassDeg * Math.PI / 180), E = Math.cos(compassDeg * Math.PI / 180);
    $('compass').innerHTML = '<span id="needle">↑</span> Compass: the arrow points north. You are facing <span></span>.';
    $('needle').style.transform = `rotate(${-compassDeg}deg)`; $('compass').lastElementChild.textContent = `${compass([0, 0], [N, E])}, ${Math.round(compassDeg)}°`;
  }
  if (!W?.home || !$('pocket').hidden || Date.now() - drawnAt < 200) return;
  if (!W.sim && Date.now() - W.lastFix > 12e3) W.moving = false;
  drawnAt = Date.now();
  if (W.goal && !W.moving) guide(W.goal, W.title, W.trail.at(-1), false, W.now); else turnMap() && draw();
}
addEventListener('deviceorientationabsolute', point);
setTimeout(() => { if (compassDeg === null) $('compass').textContent = 'No compass signal. Allow motion sensors for this site in Chrome; until then, your direction comes from walking.'; }, 4000);
// While being led, what is ahead of you is at the top. While wandering, north is.
function turnMap() {
  const f = facing(), want = W.goal && f !== null ? f : 0;
  if (Math.abs(Route.diff(W.rot, want)) < (want ? 8 : 0.1)) return Math.abs(Route.diff(W.faced ?? -999, f ?? 0)) > 8 && (W.faced = f, true);
  W.rot = want; W.faced = f; return true;
}
const draw = () => { if (!W) return; turnMap(); paint($('map'), whole, wide); marks(); };

// ---- walking
function begin(isSim) {
  W = { t0: 0, home: null, trail: [], found: [], seen: new Set(), last: -Infinity, active: null, homing: false, guide: true, target: null, rot: 0, goal: null, route: null, along: 0, tried: -Infinity, told: null, lined: false, moving: false, title: '', log: [], sim: isSim, way: null };
  met = new Set(); wide = false; show('walk'); say('Finding you…', 'This works best under open sky.');
}
function fix(lat, lon, err, ms) {
  if (!W) return;
  if (err > RULES.maxError) { if (!W.home) say('Finding you…', `GPS is within ${Math.round(err)} m. Waiting for better.`); return; }
  const raw = xy(lat, lon);
  const pt = snap(raw, segs, 20) || raw;
  if (!W.home) { W.home = pt; W.t0 = W.lastFix = ms; W.trail.push(pt); W.way = [pt, pt]; W.log.push({ t: ms, e: 'start' }); reveal(pt); return check(pt, ms); }
  const prev = W.trail.at(-1), step = dist(prev, pt), dt = (ms - W.lastFix) / 1000;
  if (step < 6) return check(pt, ms);
  if (W.lastFix && step / Math.max(dt, 1) > 4 && step > 40) return;     // a GPS jump, not a step
  W.lastFix = ms; W.trail.push(pt); reveal(pt);
  if (dist(W.way[1], pt) >= 12) W.way = [W.way[1], pt];
  check(pt, ms); draw();
}
function reveal(pt) { segs.forEach((g, i) => { if (dist(g[0], pt) < 32 || dist(g[1], pt) < 32) met.add(i); }); }
function check(pt, ms) {
  W.now = ms;
  const [a, b] = W.way, moving = W.moving = dist(a, b) > 5 && ms - W.lastFix < 12e3;
  if (W.active) {
    if (dist(pt, W.active.xy) <= (W.active.r ?? RULES.arrive)) {
      const p = W.active; W.active = null; W.found.push(p); W.log.push({ t: ms, e: 'found', id: p.id });
      touch('here'); W.rating = p.id; return say(p.name, p.text, true);
    }
    if (ms - W.last > RULES.letGo) { W.log.push({ t: ms, e: 'let go', id: W.active.id }); W.active = null; idle(); }
    return;
  }
  if (hours) {                                                // time to drift back
    const need = dist(pt, W.home) * 1.4 / 70 + 5, left = hours * 60 - (ms - W.t0) / 60e3;
    if (W.homing || left < need && dist(pt, W.home) > 40) {
      if (!W.homing) { W.homing = true; free(); touch('back'); W.log.push({ t: ms, e: 'home' }); }
      if (dist(pt, W.home) > 25) return guide(W.home, 'Time to drift back', pt, moving, ms);
      W.homing = false; hours = 0; free(); touch('here'); return say('Back where you began', 'End the walk, or go on.');
    }
  }
  if (W.guide) return lead(pt, a, b, moving, ms);
  const c = moving && ms - W.last >= RULES.gap ? choose(places, W.seen, a, b, ms) : null;
  if (!c) return;
  free(); W.last = ms; W.active = c.p; W.seen.add(c.p.id); W.rating = null;
  W.log.push({ t: ms, e: 'touch', id: c.p.id, side: c.side, m: Math.round(c.m) });
  touch(c.side); say(c.side === 'ahead' ? 'Something ahead' : `Something on your ${c.side}`, 'Follow it, or walk on.');
}
// Lead to the nearest place that makes sense now, street by street.
function lead(pt, a, b, moving, ms) {
  // Keep one destination, unless the walk has clearly gone towards something else.
  const N = nearest(places, W.seen, pt, ms), keep = W.target && Core.timely(W.target, ms) && dist(pt, N.xy) > dist(pt, W.target.xy) * 0.6;
  const T = keep ? W.target : W.target = N;
  if (!T) { free(); say(places.length ? 'Nothing to point to now' : 'No places loaded', places.length ? 'Just walk. Something may open later.' : 'Reopen the app while online.'); return; }
  if (dist(pt, T.xy) <= (T.r ?? RULES.arrive)) { free(); W.active = T; W.seen.add(T.id); W.last = ms; return check(pt, ms); }
  guide(T.xy, W.found.length ? 'Something for you' : 'Your first discovery', pt, moving, ms);
}
const free = () => { W.guide = false; W.target = W.goal = W.route = null; W.lined = false; };

// Steps to a point: the next turn on screen, a touch just before it, two long ones when going the wrong way.
let net = null;
function guide(goal, title, pt, moving, ms) {
  if (W.goal !== goal) { W.goal = goal; W.route = null; W.tried = -Infinity; }
  W.title = title;
  let at = W.route && Route.progress(W.route, pt, W.along);
  if (!W.route || at.off > 28) {
    if (ms - W.tried > 6000) {
      W.tried = ms; net ??= Route.graph(segs); W.route = Route.find(net, pt, goal); W.along = 0; W.told = null; W.lined = false;
      at = W.route && Route.progress(W.route, pt, 0);
    }
  }
  const R = W.route, course = Route.deg(...W.way), face = moving ? course : Date.now() - compassAt < 3000 ? compassDeg : null;
  if (R) W.along = at.s;
  const way = R ? Route.deg(Route.point(R, at.s), Route.point(R, at.s + 16)) : Route.deg(pt, goal);
  const go = R ? R.length - at.s : dist(pt, goal), left = `${far(go)} to go.`;
  const off = face === null ? null : Route.diff(face, way);
  if (!moving) {                                                        // standing: face the right way first
    if (off === null) return say(title, `Set off ${compass([0, 0], [Math.sin(way * Math.PI / 180), Math.cos(way * Math.PI / 180)])}. ${left}`);
    const ok = Math.abs(off) < (W.lined ? 35 : 22);
    if (ok && !W.lined) navigator.vibrate?.(60);
    W.lined = ok;
    return say(title, ok ? `You are facing the right way. ${left}` : `${Math.abs(off) > 140 ? 'Turn around' : off < 0 ? 'Turn to your left' : 'Turn to your right'}. ${left}`);
  }
  W.lined = false;
  if (Math.abs(off) > 120) {
    if (W.told !== 'back' || ms - W.toldAt > 40e3) { W.told = 'back'; W.toldAt = ms; touch('back'); W.log.push({ t: ms, e: 'wrong way' }); }
    return say(title, `Turn around. ${left}`);
  }
  if (W.told === 'back') W.told = null;
  if (!R) return say(title, `${Math.abs(off) < 40 ? 'Straight on' : off < 0 ? 'Bear left' : 'Bear right'}. ${left}`);
  const T = R.turns.find(t => t.s > at.s + 1), m = T ? T.s - at.s : Infinity, s = T && (T.d < 0 ? 'left' : 'right');
  if (m <= 24 && W.told !== T) { W.told = T; touch(s); W.log.push({ t: ms, e: 'turn', side: s }); }
  say(title, T && m <= 24 ? `Turn ${s} now. ${left}` : T && m < 150 ? `In ${far(m)}, turn ${s}. ${left}` : `Straight on. ${left}`);
}
$('point').onclick = () => { if (!W?.home) return; W.guide = true; W.target = null; check(W.trail.at(-1), W.now); };
const awake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch {} };
document.addEventListener('visibilitychange', () => { if (!document.hidden && W && !W.sim) awake(); });
function stop() {
  if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; clearInterval(sim); lock?.release?.(); lock = null; $('pocket').hidden = true;
}

// ---- controls
document.querySelectorAll('[data-try]').forEach(b => b.onclick = () => touch(b.dataset.try));
$('times').onclick = e => { if (!e.target.dataset.h) return; hours = +e.target.dataset.h; [...$('times').children].forEach(b => b.classList.toggle('on', b === e.target)); };
$('go').onclick = () => {
  if (!navigator.geolocation) return $('state').textContent = 'This browser cannot read your position.';
  begin(false); awake(); navigator.vibrate?.(60);
  watch = navigator.geolocation.watchPosition(p => fix(p.coords.latitude, p.coords.longitude, p.coords.accuracy, p.timestamp || Date.now()),
    e => (e.code === 1 || !W?.home) && say(e.code === 1 ? 'Location is switched off' : 'No position yet', e.code === 1 ? 'Allow location for this page in your browser, then start again.' : 'Step into the open for a moment.'),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
};
$('demo').onclick = () => {
  begin(true);
  const at = xy(39.4752, -0.3757), first = nearest(places, new Set(), at, Date.now());      // from Plaça de la Reina
  const stops = [at, ...first ? [first.xy] : [], ...['valldigna', 'moret', 'gats', 'julieta'].filter(k => k !== first?.id).map(k => places.find(p => p.id === k).xy)], pts = [];
  net ??= Route.graph(segs);
  stops.forEach((p, i) => { const r = i && Route.find(net, stops[i - 1], p); if (r) for (let d = 0; d < r.length; d += 8) pts.push(Route.point(r, d)); });
  let i = 0, ms = Date.now();                                            // time runs fast, so the touches fit
  sim = setInterval(() => { if (i >= pts.length) return clearInterval(sim); ms += 25e3; const p = pts[i++]; fix(...Core.geo(p), 8, ms); }, 260);
};
$('rate').onclick = e => { const r = e.target.dataset.r; if (!r) return; W.log.push({ t: Date.now(), e: r, id: W.rating }); idle(); };
$('pk').onclick = () => { $('pocket').hidden = false; };
let hold; $('pocket').onpointerdown = () => hold = setTimeout(() => $('pocket').hidden = true, 900);
$('pocket').onpointerup = $('pocket').onpointercancel = () => clearTimeout(hold);
$('pocket').oncontextmenu = $('map').oncontextmenu = e => e.preventDefault();
let press, tap = 0;
$('map').onpointerdown = () => press = setTimeout(() => { whole = true; draw(); }, 450);
$('map').onpointerup = $('map').onpointercancel = () => { clearTimeout(press); if (whole) { whole = false; draw(); } else { const n = Date.now(); if (n - tap < 350) { wide = !wide; draw(); } tap = n; } };
$('end').onclick = () => {
  stop(); if (!W.home) { W = null; return show('home'); }
  W.log.push({ t: Date.now(), e: 'end' });
  let m = 0; W.trail.forEach((p, i) => { if (i) m += dist(p, W.trail[i - 1]); });
  show('sum'); $('stats').textContent = `${(m / 1000).toFixed(1)} km, ${W.found.length} ${W.found.length === 1 ? 'place' : 'places'} found.`;
  $('list').replaceChildren(...W.found.map(p => { const li = document.createElement('li'); li.textContent = p.name; return li; }));
  paint($('smap'), false, true);
};
$('save').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ rules: RULES, log: W.log.map(l => ({ ...l, t: new Date(l.t).toISOString() })) }, null, 1)], { type: 'application/json' }));
  a.download = 'xplorer-walk.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
$('again').onclick = () => { W = null; show('home'); update(false); };
addEventListener('resize', draw);

fetch('data/places.json').then(r => r.json()).then(l => { places = l.map(p => ({ ...p, xy: xy(...p.at) })); }).catch(() => { $('state').textContent = 'The places could not load. Reopen the page.'; });
loadStreets();
// ---- version: always say which one is running, and never leave someone on an old one
const V = self.XPLORER_VERSION, note = t => { $('v').textContent = `Version ${V}${t ? '. ' + t : ''}`; };
note('');
let reg = null;
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { reg = r; }).catch(() => {});
  // A new release appears at once, but never interrupts a walk.
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !W) location.reload(); });
}
async function latest() {
  const t = await (await fetch('js/version.js?' + Date.now(), { cache: 'no-store' })).text();
  return +t.match(/VERSION = (\d+)/)[1];
}
async function update(asked) {
  if (asked) note('Checking…');
  let n; try { n = await latest(); } catch { return asked && note('No connection to check.'); }
  if (n <= V) return note(asked ? 'This is the latest.' : '');
  note(`Version ${n} is ready${W ? ' after your walk' : ', loading…'}`);
  if (W) return;
  // Start clean: remove this app's own saved files only, then load the new ones.
  for (const k of await caches.keys()) if (k.startsWith('xplorer-')) await caches.delete(k);
  await reg?.unregister(); location.reload();
}
$('check').onclick = () => update(true);
// An installed app can stay open for days, so look again each time it comes back.
document.addEventListener('visibilitychange', () => { if (!document.hidden) update(false); });
update(false);

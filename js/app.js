const $ = id => document.getElementById(id);
const { xy, dist, turn, side, compass, nearest, far, choose, snap, RULES } = Core;
const TOUCH = { left: [180], right: [180, 160, 180], ahead: [90, 110, 90, 110, 90], here: [900], home: [350, 500, 350] };
const BOX = '39.4685,-0.3900,39.4840,-0.3700';          // El Carmen and the streets leading to it
const STORE = 'xplorer-data', STREETS = 'data/streets-2.json', OLD = 'xplorer-streets-1';
let places = [], segs = [], met = new Set(), hours = 2, W = null, whole = false, wide = false, lock = null, watch = null, sim = null;

const touch = k => navigator.vibrate?.(TOUCH[k]);
const show = id => ['home', 'walk', 'sum'].forEach(s => $(s).hidden = s !== id);
const say = (t, d = '', rate = false) => { $('t').textContent = t; $('d').textContent = d; $('d').hidden = !d; $('rate').hidden = !rate; $('point').hidden = true; draw(); };
const idle = () => { say('Just walk'); $('point').hidden = false; };

// ---- streets: fetched once for the whole neighbourhood, then kept on the phone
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
  let box = null, old = null;
  try { box = await caches.open(STORE); const s = await (await box.match(STREETS))?.json(); if (s?.length) { segs = cut(s); return ready(); } } catch {}
  try { old = JSON.parse(localStorage.getItem(OLD)); if (old?.length) segs = cut(old); } catch {}
  $('state').textContent = 'Fetching the streets…';
  const q = `[out:json][timeout:25];way[highway~"^(pedestrian|footway|living_street|residential|service|steps|path|unclassified|tertiary|secondary|primary)$"][footway!~"sidewalk|crossing"](${BOX});out geom;`;
  for (const host of ['https://overpass-api.de', 'https://overpass.private.coffee']) {
    try {
      const r = await fetch(host + '/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: q }), signal: AbortSignal.timeout(30000) });
      if (!r.ok) continue;
      const ways = (await r.json()).elements.filter(e => e.geometry).map(e => e.geometry.map(g => [+g.lat.toFixed(5), +g.lon.toFixed(5)]));
      if (!ways.length) continue;
      try { await box.put(STREETS, new Response(JSON.stringify(ways), { headers: { 'Content-Type': 'application/json' } })); localStorage.removeItem(OLD); } catch {}
      segs = cut(ways); return ready();
    } catch {}
  }
  if (old?.length) return ready();
  $('state').textContent = 'The streets could not load. You can still walk; only your own line will be drawn. Reopen the page to try again.';
}
const ready = () => { $('state').textContent = 'Streets saved. Ready to walk offline.'; };

// ---- drawing: black on white, nothing else
function paint(cv, all, fit) {
  const r = cv.getBoundingClientRect(), k = devicePixelRatio || 1;
  if (!r.width || !W) return;
  cv.width = r.width * k; cv.height = r.height * k;
  const c = cv.getContext('2d'); c.scale(k, k);
  c.fillStyle = '#fff'; c.fillRect(0, 0, r.width, r.height);
  c.strokeStyle = c.fillStyle = '#000'; c.lineCap = c.lineJoin = 'round';
  const tr = W.trail; if (!tr.length) return;
  let cx, cy, s;
  if (fit) {
    const X = tr.map(p => p[0]), Y = tr.map(p => p[1]), a = Math.min(...X), b = Math.max(...X), d = Math.min(...Y), e = Math.max(...Y);
    cx = (a + b) / 2; cy = (d + e) / 2; s = Math.min((r.width - 60) / Math.max(b - a, 80), (r.height - 60) / Math.max(e - d, 80));
  } else { [cx, cy] = tr.at(-1); s = Math.min(r.width, r.height) / 240; }
  const P = p => [r.width / 2 + (p[0] - cx) * s, r.height / 2 - (p[1] - cy) * s];
  c.lineWidth = 1.2; c.beginPath();
  segs.forEach((g, i) => { if (all || met.has(i)) { c.moveTo(...P(g[0])); c.lineTo(...P(g[1])); } });
  c.stroke();
  c.lineWidth = 6; c.beginPath(); tr.forEach((p, i) => i ? c.lineTo(...P(p)) : c.moveTo(...P(p))); c.stroke();
  const [hx, hy] = P(W.home);
  c.lineWidth = 3; c.fillStyle = '#fff'; c.fillRect(hx - 8, hy - 8, 16, 16); c.strokeRect(hx - 8, hy - 8, 16, 16);
  c.fillStyle = '#000';
  W.found.forEach(p => { c.beginPath(); c.arc(...P(p.xy), 6, 0, 7); c.fill(); });
  if (!fit || cv === $('map')) { c.fillStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.arc(...P(tr.at(-1)), 9, 0, 7); c.fill(); c.stroke(); }
}
// A small arrow at the edge of the map, only while being led somewhere.
function arrow() {
  const cv = $('map'), r = cv.getBoundingClientRect(), T = W?.guide && W.target;
  if (!T || wide || !W.trail.length) return;
  const p = W.trail.at(-1), a = Math.atan2(T.xy[0] - p[0], T.xy[1] - p[1]), R = Math.min(r.width, r.height) / 2 - 24, c = cv.getContext('2d');
  c.save(); c.translate(r.width / 2, r.height / 2); c.rotate(a); c.fillStyle = '#000';
  c.beginPath(); c.moveTo(0, -R - 14); c.lineTo(12, -R + 10); c.lineTo(-12, -R + 10); c.fill(); c.restore();
}
const draw = () => { paint($('map'), whole, wide); arrow(); };

// ---- walking
function begin(isSim) {
  W = { t0: 0, home: null, trail: [], found: [], seen: new Set(), last: -Infinity, active: null, homeAt: -Infinity, guide: true, target: null, led: -Infinity, log: [], sim: isSim, way: null };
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
  const [a, b] = W.way, moving = dist(a, b) > 5;
  if (W.active) {
    if (dist(pt, W.active.xy) <= RULES.arrive) {
      const p = W.active; W.active = null; W.found.push(p); W.log.push({ t: ms, e: 'found', id: p.id });
      touch('here'); W.rating = p.id; return say(p.name, p.text, true);
    }
    if (ms - W.last > RULES.letGo) { W.log.push({ t: ms, e: 'let go', id: W.active.id }); W.active = null; idle(); }
    return;
  }
  if (hours && moving) {                                                // time to drift back
    const need = dist(pt, W.home) * 1.4 / 70 + 5, left = hours * 60 - (ms - W.t0) / 60e3;
    if (left < need && dist(pt, W.home) > 40) {
      if (ms - W.homeAt > 3 * 60e3) { W.homeAt = ms; const s = side(a, b, W.home); touch('home'); W.log.push({ t: ms, e: 'home' }); say('Time to drift back', s === 'behind' ? 'Your start is behind you.' : s === 'ahead' ? 'Your start is ahead.' : `Your start is on the ${s}.`); }
      return;
    }
  }
  if (W.guide && lead(pt, a, b, moving, ms)) return;
  if (!moving || !W.guide && ms - W.last < RULES.gap) return;
  const c = choose(places, W.seen, a, b, ms);
  if (!c) return;
  W.guide = false; W.target = null; W.last = ms; W.active = c.p; W.seen.add(c.p.id); W.rating = null;
  W.log.push({ t: ms, e: 'touch', id: c.p.id, side: c.side, m: Math.round(c.m) });
  touch(c.side); say(c.side === 'ahead' ? 'Something ahead' : `Something on your ${c.side}`, 'Follow it, or walk on.');
}
// Lead towards the nearest place that makes sense now. Straight line, not a route: the streets are yours to choose.
// Returns false once something is close enough for an ordinary touch.
function lead(pt, a, b, moving, ms) {
  const T = W.target && Core.timely(W.target, ms) ? W.target : W.target = nearest(places, W.seen, pt, ms);
  if (!T) { W.guide = false; say(places.length ? 'Nothing to point to now' : 'No places loaded', places.length ? 'Just walk. Something may open later.' : 'Reopen the app while online.'); return true; }
  const m = dist(pt, T.xy);
  if (m <= RULES.arrive) { W.guide = false; W.target = null; W.active = T; W.seen.add(T.id); W.last = ms; check(pt, ms); return true; }
  if (m <= RULES.notice && moving && side(a, b, T.xy) !== 'behind') return false;
  const title = W.found.length ? 'Something for you' : 'Your first discovery';
  if (!moving) { say(title, `About ${far(m)} to the ${compass(pt, T.xy)}. Start walking.`); return true; }
  const d = turn(a, b, T.xy), s = Math.abs(d) < 50 ? 'ahead' : d < 0 ? 'left' : 'right';
  say(title, `About ${far(m)}, ${Math.abs(d) > 135 ? 'behind you' : s === 'ahead' ? 'ahead' : 'to your ' + s}.`);
  if (W.led === -Infinity || s !== 'ahead' && ms - W.led > 75e3) { W.led = ms; touch(s); W.log.push({ t: ms, e: 'lead', id: T.id, side: s, m: Math.round(m) }); }
  return true;
}
$('point').onclick = () => { if (!W?.home) return; W.guide = true; W.target = null; W.led = -Infinity; check(W.trail.at(-1), W.now); };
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
  begin(false); awake(); touch('left');
  watch = navigator.geolocation.watchPosition(p => fix(p.coords.latitude, p.coords.longitude, p.coords.accuracy, p.timestamp || Date.now()),
    e => (e.code === 1 || !W?.home) && say(e.code === 1 ? 'Location is switched off' : 'No position yet', e.code === 1 ? 'Allow location for this page in your browser, then start again.' : 'Step into the open for a moment.'),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
};
$('demo').onclick = () => {
  begin(true);
  const R = [[39.4738, -0.3786], [39.4752, -0.3792], [39.4763, -0.3801], [39.4770, -0.3799], [39.4776, -0.3793], [39.4776, -0.3786], [39.4785, -0.3785], [39.4795, -0.3778], [39.4797, -0.3790], [39.4797, -0.3796], [39.4783, -0.3797], [39.4778, -0.3803]];
  const pts = []; R.forEach((p, i) => { if (!i) return; const q = R[i - 1], n = Math.ceil(dist(xy(...q), xy(...p)) / 8); for (let k = 0; k < n; k++) pts.push([q[0] + (p[0] - q[0]) * k / n, q[1] + (p[1] - q[1]) * k / n]); });
  let i = 0, ms = Date.now();                                            // time runs fast, so the touches fit
  sim = setInterval(() => { if (i >= pts.length) return clearInterval(sim); ms += 60e3; fix(...pts[i++], 8, ms); }, 260);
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
$('again').onclick = () => { W = null; show('home'); };
addEventListener('resize', draw);

fetch('data/places.json').then(r => r.json()).then(l => { places = l.map(p => ({ ...p, xy: xy(...p.at) })); }).catch(() => { $('state').textContent = 'The places could not load. Reopen the page.'; });
loadStreets();
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  // A new release appears at once, but never interrupts a walk.
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !W) location.reload(); });
}

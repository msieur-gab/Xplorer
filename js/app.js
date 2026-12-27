const $ = id => document.getElementById(id);
const { xy, dist, side, compass, nearest, far, choose, snap, RULES } = Core;
const TOUCH = { left: [180], right: [180, 160, 180], ahead: [90, 110, 90, 110, 90], here: [900], back: [350, 250, 350] };
let INK = '#000', PAPER = '#fff';
let places = [], segs = [], met = new Set(), hours = 2, W = null, whole = false, view = { span: 240, x: 0, y: 0 }, lock = null, watch = null, sim = null;

const touch = k => navigator.vibrate?.(TOUCH[k]);
const show = id => ['home', 'walk', 'sum'].forEach(s => $(s).hidden = s !== id);
// The card is settled completely before the map is drawn, because its height decides the height of the map.
const say = (t, d = '', rate = false, offer = '') => {
  $('t').textContent = t; $('d').textContent = d; $('d').hidden = !d; $('rate').hidden = !rate;
  $('point').hidden = !offer; if (offer) $('point').textContent = offer; $('stay').hidden = true; draw();
};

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
function paint(cv, all, fit, W, met, pick) {
  const r = cv.getBoundingClientRect(), k = devicePixelRatio || 1;
  if (!r.width || !W) return;
  cv.width = r.width * k; cv.height = r.height * k;
  const c = cv.getContext('2d'); c.scale(k, k);
  c.fillStyle = PAPER; c.fillRect(0, 0, r.width, r.height);
  c.strokeStyle = c.fillStyle = INK; c.lineCap = c.lineJoin = 'round';
  const tr = W.trail; if (!tr.length) return;
  let cx, cy, s, q = 0;
  if (fit) {
    const X = tr.map(p => p[0]), Y = tr.map(p => p[1]), a = Math.min(...X), b = Math.max(...X), d = Math.min(...Y), e = Math.max(...Y);
    cx = (a + b) / 2; cy = (d + e) / 2; s = Math.min((r.width - 60) / Math.max(b - a, 80), (r.height - 60) / Math.max(e - d, 80));
  } else { [cx, cy] = tr.at(-1); cx += view.x; cy += view.y; s = Math.min(r.width, r.height) / view.span; q = W.rot * Math.PI / 180; all ||= view.span > 420; }
  const cos = Math.cos(q), sin = Math.sin(q);
  const P = p => { const x = (p[0] - cx) * s, y = (p[1] - cy) * s; return [r.width / 2 + x * cos - y * sin, r.height / 2 - x * sin - y * cos]; };
  c.lineWidth = view.span > 800 && !fit ? 0.8 : 1.2; c.beginPath();
  const reach = Math.hypot(r.width, r.height) / 2 / s + 15;            // skip what is off the screen
  segs.forEach((g, i) => { if ((all || met.has(i)) && Math.abs(g[0][0] - cx) < reach && Math.abs(g[0][1] - cy) < reach) { c.moveTo(...P(g[0])); c.lineTo(...P(g[1])); } });
  c.stroke();
  c.lineWidth = 6; c.beginPath(); tr.forEach((p, i) => i ? c.lineTo(...P(p)) : c.moveTo(...P(p))); c.stroke();
  if (W.route && cv === $('map')) {                                      // the way ahead, dotted
    const R = W.route; c.lineWidth = 5; c.setLineDash([0.1, 11]); c.beginPath(); c.moveTo(...P(tr.at(-1)));
    for (let d = W.along + 4; d < R.length; d += 6) c.lineTo(...P(Route.point(R, d))); c.lineTo(...P(R.path.at(-1))); c.stroke(); c.setLineDash([]);
  }
  const [hx, hy] = P(W.home);
  c.lineWidth = 3; c.fillStyle = PAPER; c.fillRect(hx - 8, hy - 8, 16, 16); c.strokeRect(hx - 8, hy - 8, 16, 16);
  c.fillStyle = INK;
  W.found.forEach(p => { c.beginPath(); c.arc(...P(p.xy), 6, 0, 7); c.fill(); if (p === pick) { c.lineWidth = 3; c.beginPath(); c.arc(...P(p.xy), 15, 0, 7); c.stroke(); } });
  if (!fit) W.near?.forEach(p => { c.fillStyle = PAPER; c.lineWidth = 2.5; c.beginPath(); c.arc(...P(p.xy), 6, 0, 7); c.fill(); c.stroke(); c.fillStyle = INK; });
  const face = facing();
  if (cv === $('map') && face !== null) {                                // where you are facing
    const [x, y] = P(tr.at(-1)), t = (face - (fit ? 0 : W.rot)) * Math.PI / 180;
    c.save(); c.translate(x, y); c.rotate(t); c.beginPath(); c.moveTo(0, -30); c.lineTo(11, -12); c.lineTo(-11, -12); c.fill(); c.restore();
  }
  if (!fit || cv === $('map')) { c.fillStyle = PAPER; c.lineWidth = 4; c.beginPath(); c.arc(...P(tr.at(-1)), 9, 0, 7); c.fill(); c.stroke(); }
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
const draw = () => { if (!W) return; turnMap(); paint($('map'), whole, false, W, met); marks(); };

// ---- walking
function begin(isSim) {
  W = { t0: 0, home: null, trail: [], found: [], seen: new Set(), last: -Infinity, active: null, late: false, lead: null, offer: null, met: 0, side: '', rating: null, rot: 0, goal: null, route: null, along: 0, tried: -Infinity, told: null, lined: false, moving: false, title: '', log: [], sim: isSim, way: null, paused: 0, near: null };
  met = new Set(); view = { span: 240, x: 0, y: 0 }; show('walk'); say('Finding you…', 'This works best under open sky.');
}
function fix(lat, lon, err, ms) {
  if (!W) return;
  if (err > RULES.maxError) { if (!W.home) say('Finding you…', `GPS is within ${Math.round(err)} m. Waiting for better.`); return; }
  const raw = xy(lat, lon); W.gps = [+lat.toFixed(6), +lon.toFixed(6), Math.round(err)];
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
  W.now = ms; keep();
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
  if (!W.rating) idle();
}
// Wandering: what is around, without names, and how far. Nothing to follow.
function idle() {
  const pt = W.trail.at(-1), all = places.filter(p => !W.found.some(f => f.id === p.id) && Core.timely(p, W.now)).map(p => ({ p, m: dist(pt, p.xy) })).sort((x, y) => x.m - y.m);
  W.near = all.filter(o => o.m <= RULES.sense).slice(0, 3).map(o => o.p); W.rating = null;
  const n = all[0]; W.offer = W.late ? 'home' : W.active ?? n?.p ?? null;
  const offer = !W.offer ? '' : W.late ? 'Take me back' : 'Take me there';
  if (W.late) say('Time to drift back', `Your start is ${far(dist(pt, W.home))} to the ${compass(pt, W.home)}.`, false, offer);
  else if (W.active) say(W.side === 'ahead' ? 'Something ahead' : `Something on your ${W.side}`, `${far(dist(pt, W.active.xy))}. Walk towards it, or walk on.`, false, offer);
  else if (W.near.length) say(`Something, ${far(n.m)}`, W.near.length > 1 ? `${W.near.length} discoveries around you.` : 'One discovery around you.', false, offer);
  else say('Just walk', n ? `Nearest discovery: ${far(n.m)} to the ${compass(pt, n.p.xy)}.` : places.length ? 'Nothing is open around here now.' : 'The places did not load. Reopen the app while online.', false, offer);
}
function arrive(p, ms) {
  drop(); W.active = null; W.near = null; W.last = Math.max(W.last, ms - RULES.gap / 2); W.seen.add(p.id); W.found.push({ ...p, t: ms }); W.log.push({ t: ms, e: 'found', id: p.id });
  touch('here'); W.rating = p.id; say(p.name, p.text, true);
}
// Being led: only after a yes, by your steps or by a tap. Turn away and it lets go, without a word.
function take(p, asked) {
  W.active = null; W.rating = null; W.goal = W.route = null; W.lead = { p, asked, best: Infinity }; W.near = p ? [p] : null; if (p) W.seen.add(p.id);
  W.log.push({ t: W.now, e: asked ? 'asked' : 'followed', id: p?.id ?? 'home' }); check(W.trail.at(-1), W.now);
}
const drop = () => { W.lead = W.goal = W.route = null; W.lined = false; };
function follow(pt, moving, ms) {
  const { p, asked } = W.lead, goal = p ? p.xy : W.home;
  if (dist(pt, goal) <= (p ? p.r ?? RULES.arrive : 25)) {
    if (p) return arrive(p, ms);
    drop(); W.late = false; hours = 0; touch('here'); W.rating = 'home'; return say('Back where you began', 'End the walk, or go on.');
  }
  const go = guide(goal, p ? (W.lead.named ? p.name : 'Something for you') : 'Back to your start', pt, moving, ms);
  W.lead.best = Math.min(W.lead.best, go);
  if (go > W.lead.best + (asked ? 90 : 35)) { W.log.push({ t: ms, e: 'let go', id: p?.id ?? 'home' }); drop(); if (p) W.last = ms; idle(); }
}

// Steps to a point: the next turn on screen, and a touch just before it. Returns the metres left.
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
    if (off === null) { say(title, `Set off ${compass([0, 0], [Math.sin(way * Math.PI / 180), Math.cos(way * Math.PI / 180)])}. ${left}`); return go; }
    const ok = Math.abs(off) < (W.lined ? 35 : 22);
    if (ok && !W.lined) navigator.vibrate?.(60);
    W.lined = ok;
    say(title, ok ? `You are facing the right way. ${left}` : `${Math.abs(off) > 140 ? 'Turn around' : off < 0 ? 'Turn to your left' : 'Turn to your right'}. ${left}`); return go;
  }
  W.lined = false;
  if (Math.abs(off) > 120) { say(title, `It is behind you. ${left}`); return go; }
  if (!R) { say(title, `${Math.abs(off) < 40 ? 'Straight on' : off < 0 ? 'Bear left' : 'Bear right'}. ${left}`); return go; }
  const T = R.turns.find(t => t.s > at.s + 1), m = T ? T.s - at.s : Infinity, s = T && (T.d < 0 ? 'left' : 'right');
  if (m <= 24 && W.told !== T) { W.told = T; touch(s); W.log.push({ t: ms, e: 'turn', side: s }); }
  say(title, T && m <= 24 ? `Turn ${s} now. ${left}` : T && m < 150 ? `In ${far(m)}, turn ${s}. ${left}` : `Straight on. ${left}`);
  return go;
}

// ---- staying: nothing touches you, the clock waits, and you can see what else is close
function stay() {
  if (!W?.home || W.paused) return go();
  W.paused = Date.now(); drop(); W.active = null; const pt = W.trail.at(-1);
  W.near = places.filter(p => !W.found.some(f => f.id === p.id) && Core.timely(p, W.now)).map(p => ({ ...p, m: dist(pt, p.xy) })).filter(p => p.m < 230).sort((a, b) => a.m - b.m).slice(0, 3);
  $('pause').textContent = 'Walk on'; $('t').textContent = here()?.name ?? 'Paused'; $('d').hidden = false;
  $('d').textContent = W.near.length ? 'Take your time. Also close by:' : 'Take your time. Nothing else is open close by.';
  $('rate').hidden = $('point').hidden = true; $('stay').hidden = false;
  $('near').replaceChildren(...W.near.map(p => { const b = document.createElement('button'), s = document.createElement('small'); b.textContent = p.name; s.textContent = ` ${far(p.m)}. ${p.text}`; b.append(s); b.onclick = () => go(p); return b; }));
  draw();
}
function go(p) {
  if (!W?.paused) return;
  const d = Date.now() - W.paused; W.t0 += W.sim ? 0 : d; W.last += W.sim ? 0 : d; W.paused = 0; W.near = null; $('pause').textContent = 'Pause'; idle();
  if (p) { take(places.find(q => q.id === p.id), true); if (W.lead) { W.lead.named = true; check(W.trail.at(-1), W.now); } }
}
$('pause').onclick = stay; $('linger').onclick = stay;
// The place you are at, if any: a picture belongs to it. Otherwise it marks a find of your own.
const here = () => { const p = W.found.at(-1); return p && dist(p.xy, W.trail.at(-1)) < 80 ? p : null; };
document.querySelectorAll('.shoot').forEach(b => b.onclick = () => { if (W?.home) { keep(true); $('cam').click(); } });
$('cam').onchange = async () => {
  const f = $('cam').files[0]; $('cam').value = ''; if (!f || !W) return;
  try {
    const key = await Print.make(f); let p = here(); const made = !p;
    if (!p) { p = { id: 'own-' + Date.now(), own: true, name: 'A find of your own', text: '', xy: W.trail.at(-1), gps: W.gps, share: false, t: Date.now() }; W.found.push(p); }
    (p.prints ??= []).push(key); fresh = { p, key, made }; calm($('bin')); keep(true); draw();
    const i = await Print.image(key); $('fresh').replaceChildren(i); $('about').replaceChildren(...p.own ? [form(p, () => keep(true))] : []); $('paper').hidden = false; $('paper').scrollTop = 0;
  } catch { $('d').hidden = false; $('d').textContent = 'That picture could not be printed. Try another one.'; }
};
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
function form(p, done) {
  const f = document.createElement('div'), field = (label, key, max) => {
    const l = document.createElement('label'), i = document.createElement('input'); l.textContent = label; i.maxLength = max; i.value = key === 'name' && p.name === 'A find of your own' ? '' : p[key];
    i.placeholder = key === 'name' ? 'A find of your own' : 'One sentence for whoever comes next'; i.oninput = () => { p[key] = i.value.trim() || (key === 'name' ? 'A find of your own' : ''); done(p); }; l.append(i); return l;
  };
  const row = document.createElement('div'); row.className = 'row';
  const kinds = [['Private', false], ['Can be shared', true]].map(([t, v]) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { p.share = v; mark(); done(p); }; b.v = v; return b; });
  const mark = () => kinds.forEach(b => { b.classList.toggle('on', b.v === !!p.share); b.setAttribute('aria-pressed', b.v === !!p.share); }); mark(); row.append(...kinds);
  const g = document.createElement('p'), [la, lo, err] = p.gps ?? [...Core.geo(p.xy).map(v => +v.toFixed(5)), 20]; g.className = 'small'; g.textContent = `${la}, ${lo}, within ${err} m`;
  f.className = 'form'; f.append(field('Name', 'name', 60), field('What is here', 'text', 160), row, g); return f;
}
$('dry').onclick = () => { $('paper').hidden = true; };

// ---- memory: the walk in progress survives a closed app; finished walks stay on this phone
const LIVE = 'xplorer-live', PAST = 'xplorer-walks', r1 = p => [Math.round(p[0]), Math.round(p[1])];
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const slim = w => ({ t0: w.t0, home: r1(w.home), trail: w.trail.map(r1), found: w.found.map(({ id, name, text, xy, t, prints, own, gps, share }) => ({ id, name, text, xy: r1(xy), t, prints, own, gps, share })) });
let kept = 0;
function keep(now) {
  if (!W?.home || W.sim || !now && Date.now() - kept < 5000) return; kept = Date.now();
  write(LIVE, { ...slim(W), seen: [...W.seen], hours, log: W.log, at: Date.now(), late: W.late });
}
document.addEventListener('visibilitychange', () => { if (document.hidden) keep(true); });
function resume() {
  const s = read(LIVE); if (!s) return; begin(false);
  Object.assign(W, { t0: s.t0, home: s.home, trail: s.trail, found: s.found, seen: new Set(s.seen), log: s.log, late: !!s.late, lastFix: Date.now(), now: Date.now(), way: [s.trail.at(-1), s.trail.at(-1)] });
  hours = s.hours; W.trail.forEach(reveal); idle(); listen();
}

$('point').onclick = () => { if (W?.home && W.offer) take(W.offer === 'home' ? null : W.offer, true); };
const awake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch {} };
document.addEventListener('visibilitychange', () => { if (!document.hidden && W && !W.sim) awake(); });
function stop() {
  if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; clearInterval(sim); lock?.release?.(); lock = null; $('pocket').hidden = true; $('paper').hidden = true; $('pause').textContent = 'Pause';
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
  begin(true);
  const at = xy(39.4752, -0.3757), first = nearest(places, new Set(), at, Date.now());      // from Plaça de la Reina
  const stops = [at, ...first ? [first.xy] : [], ...['valldigna', 'cccc', 'gats', 'julieta'].filter(k => k !== first?.id).map(k => places.find(p => p.id === k).xy)], pts = [];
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
  view.x -= u * Math.cos(q) + v * Math.sin(q); view.y -= -u * Math.sin(q) + v * Math.cos(q);
  if (n === 2) { const g = spread(); view.span = Math.max(90, Math.min(3000, view.span * gap / (g || 1))); gap = g; }
  draw();
};
$('map').onpointerup = $('map').onpointercancel = e => {
  if (!fingers.delete(e.pointerId)) return; clearTimeout(press);
  if (whole) { whole = false; return draw(); }
  if (moved || e.type === 'pointercancel') return;
  view = view.span !== 240 || view.x || view.y ? { span: 240, x: 0, y: 0 } : { span: 900, x: 0, y: 0 }; draw();
};

// ---- looking back
let open = null;
const day = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }), clock = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const length = w => { let m = 0; w.trail.forEach((p, i) => { if (i) m += dist(p, w.trail[i - 1]); }); return (m / 1000).toFixed(1) + ' km'; };
const count = w => `${w.found.length} ${w.found.length === 1 ? 'place' : 'places'}`;
function album(w, past) {
  const near = new Set(); w.trail.forEach(pt => segs.forEach((g, i) => { if (dist(g[0], pt) < 32) near.add(i); }));
  open = { w, near, pick: null, past }; show('sum'); $('sum').scrollTop = 0;
  $('stats').textContent = `${day(w.t0)}, ${length(w)}, ${count(w)}.`; $('save').hidden = past; $('del').hidden = !past; $('del').textContent = 'Delete this walk';
  $('list').replaceChildren(...w.found.map(p => {
    const li = document.createElement('li'), b = document.createElement('button'), d = document.createElement('div');
    b.className = 'fold'; b.textContent = p.name; b.setAttribute('aria-expanded', 'false'); d.hidden = true; b.onclick = () => look(open.pick === p ? null : p); li.append(b, d); return li;
  }));
  look(null);
}
async function look(p) {
  const { w, near } = open; open.pick = p; open.P = paint($('smap'), false, true, w, near, p);
  [...$('list').children].forEach((li, i) => { const on = w.found[i] === p; li.firstChild.setAttribute('aria-expanded', on); li.lastChild.hidden = !on; });
  if (!p) return; const d = $('list').children[w.found.indexOf(p)].lastChild; if (d.childNodes.length) return;
  const t = document.createElement('p'); t.textContent = `${clock(p.t)}. ${p.text}`; d.append(t);
  if (p.own || p.id.startsWith('own-')) {
    t.textContent = `${clock(p.t)}.`;
    d.append(form(p, () => { $('list').children[w.found.indexOf(p)].firstChild.textContent = p.name; store(w); }));
  }
  for (const k of p.prints ?? []) { const i = await Print.image(k); if (!i) continue;
    const b = document.createElement('button'); b.className = 'plain small'; d.append(i, twice(b, 'Remove this picture', () => { unprint(p, k); store(w); i.remove(); b.remove(); }));
  }
  if (p.own || p.id.startsWith('own-')) {
    const b = document.createElement('button'); b.className = 'plain small';
    d.append(twice(b, 'Remove this find', () => { p.prints?.forEach(Print.drop); w.found = w.found.filter(x => x !== p); store(w); album(w, open.past); }));
  }
}
function store(w) { const all = read(PAST) ?? [], i = all.findIndex(x => x.t0 === w.t0); if (i >= 0) { all[i] = slim(w); write(PAST, all); } }
$('smap').onclick = e => {
  if (!open?.P) return; const r = $('smap').getBoundingClientRect(), at = [e.clientX - r.left, e.clientY - r.top];
  const n = open.w.found.map(p => [dist(open.P(p.xy), at), p]).sort((a, b) => a[0] - b[0])[0]; look(n && n[0] < 32 ? n[1] : null);
  if (open.pick) $('list').children[open.w.found.indexOf(open.pick)].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
};
function shelf() {
  const past = read(PAST) ?? [], live = read(LIVE); $('cont').hidden = !live || Date.now() - live.at > 4 * 3600e3; $('past').hidden = !past.length;
  $('walks').replaceChildren(...past.map(w => { const li = document.createElement('li'), b = document.createElement('button'); b.className = 'fold'; b.textContent = `${day(w.t0)}, ${clock(w.t0)}. ${length(w)}, ${count(w)}`; b.onclick = () => album(w, true); li.append(b); return li; }));
}
$('cont').onclick = resume;
let sure = false;
$('del').onclick = () => {
  if (!sure) { sure = true; $('del').textContent = 'Tap again to delete it'; return setTimeout(() => { sure = false; $('del').textContent = 'Delete this walk'; }, 3000); }
  sure = false; open.w.found.forEach(p => p.prints?.forEach(Print.drop)); write(PAST, (read(PAST) ?? []).filter(w => w.t0 !== open.w.t0)); $('again').onclick();
};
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
$('again').onclick = () => { if (W?.sim) W.found.forEach(p => p.prints?.forEach(Print.drop)); W = null; open = null; show('home'); shelf(); update(false); };
// ---- light or dark: your choice is remembered. Prints stay on white paper either way.
function tint(dark) {
  document.documentElement.toggleAttribute('data-dark', dark); $('dark').setAttribute('aria-checked', dark);
  [INK, PAPER] = dark ? ['#f2f2f2', '#000'] : ['#000', '#fff']; document.querySelector('meta[name=theme-color]').content = PAPER;
}
$('dark').onclick = () => { const d = !document.documentElement.hasAttribute('data-dark'); write('xplorer-dark', d || null); tint(d); };
tint(!!read('xplorer-dark'));
new ResizeObserver(() => draw()).observe($('sight'));                 // whatever changes its size, the map is redrawn, never stretched
addEventListener('resize', () => { draw(); open && look(open.pick); });

fetch('data/places.json').then(r => r.json()).then(l => { places = l.map(p => ({ ...p, xy: xy(...p.at) })); }).catch(() => { $('state').textContent = 'The places could not load. Reopen the page.'; });
loadStreets(); shelf();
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
    next = n; note(`Version ${n} is ready.`); $('check').textContent = 'Load it';
  } catch { if (asked) note('No connection to check.'); }
}
$('check').onclick = () => next ? location.reload() : update(true);
let looked = Date.now();
document.addEventListener('visibilitychange', () => { if (!document.hidden && !W && Date.now() - looked > 60e3) { looked = Date.now(); update(false); } });
setTimeout(() => update(false), 1500);

// Walking along real streets: a graph of small steps, the shortest way through it, and its turns.
const Route = (() => {
  const { dist } = Core;
  const deg = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI;     // 0 is north, 90 is east
  const diff = (from, to) => ((to - from) % 360 + 540) % 360 - 180;              // negative is left

  function graph(segs) {
    const id = new Map(), pts = [], next = [];
    const node = p => { const k = p[0].toFixed(1) + ',' + p[1].toFixed(1); if (!id.has(k)) { id.set(k, pts.length); pts.push(p); next.push([]); } return id.get(k); };
    for (const [a, b] of segs) { const i = node(a), j = node(b), d = dist(a, b); if (i !== j) { next[i].push([j, d]); next[j].push([i, d]); } }
    const part = new Int32Array(pts.length).fill(-1), size = [];                  // connected pieces; tiny ones are ignored
    for (let i = 0; i < pts.length; i++) if (part[i] < 0) {
      const c = size.length, stack = [i]; part[i] = c; size.push(0);
      while (stack.length) { const u = stack.pop(); size[c]++; for (const [v] of next[u]) if (part[v] < 0) { part[v] = c; stack.push(v); } }
    }
    return { pts, next, part, size };
  }
  function close(G, p, part) {
    let best = -1, bd = Infinity;
    for (let i = 0; i < G.pts.length; i++) if (part === undefined ? G.size[G.part[i]] > 200 : G.part[i] === part) { const d = dist(p, G.pts[i]); if (d < bd) { bd = d; best = i; } }
    return [best, bd];
  }
  const ends4 = new WeakMap();                                             // where a place touches the streets is worked out once
  function end4(G, p, part) { let m = ends4.get(p); if (m?.G !== G || m.part !== part) ends4.set(p, m = { G, part, at: close(G, p, part) }); return m.at; }
  const find = (G, from, to) => fan(G, from, [to])[0];
  // The shortest way to each of these points, in one search: a whole list costs about as much as its furthest place.
  function fan(G, from, goals) {
    const [s, sd] = close(G, from); if (s < 0 || sd > 120) return goals.map(() => null);
    const ends = goals.map(p => { const [t, td] = end4(G, p, G.part[s]); return td > 90 ? -1 : t; }), want = new Set(ends.filter(t => t >= 0)), one = want.size === 1 ? G.pts[[...want][0]] : null;
    const cost = new Map([[s, 0]]), prev = new Map(), done = new Set(), heap = [[0, s]];
    const push = x => { let i = heap.push(x) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], x = heap.pop(); if (heap.length) { heap[0] = x; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return top; };
    while (heap.length && want.size) {
      const u = pop()[1]; want.delete(u); if (!want.size) break; if (done.has(u)) continue; done.add(u);
      for (const [v, d] of G.next[u]) { const n = cost.get(u) + d; if (n < (cost.get(v) ?? Infinity)) { cost.set(v, n); prev.set(v, u); push([n + (one ? dist(G.pts[v], one) : 0), v]); } }
    }
    return ends.map(t => {
      if (t < 0 || s !== t && !prev.has(t)) return null;
      const path = []; for (let u = t; u !== undefined; u = prev.get(u)) path.push(G.pts[u]);
      path.reverse(); if (dist(from, path[0]) > 1) path.unshift(from);
      return measure(path);
    });
  }
  // The way to follow. A real detour (around a railway, along a river) is kept; only an absurd one is refused:
  // there the streets in between are missing from the app, and a direction is better than a wrong way.
  const ways = (G, from, goals) => fan(G, from, goals).map((R, i) => R && R.length <= 3 * dist(from, goals[i]) + 600 ? R : null);
  const way = (G, from, to) => ways(G, from, [to])[0];
  function measure(path) {
    const cum = [0]; for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + dist(path[i - 1], path[i]));
    const R = { path, cum, length: cum.at(-1), turns: [] };
    for (let i = 1; i < path.length - 1; i++) {
      const s = cum[i]; if (s < 8 || R.length - s < 8) continue;
      const d = diff(deg(point(R, s - 14), path[i]), deg(path[i], point(R, s + 14)));
      if (Math.abs(d) < 40) continue;
      const l = R.turns.at(-1);
      if (l && s - l.s < 20 && Math.sign(l.d) === Math.sign(d)) { if (Math.abs(d) > Math.abs(l.d)) Object.assign(l, { s, d }); } else R.turns.push({ s, d });
    }
    return R;
  }
  function point(R, s) {
    s = Math.max(0, Math.min(R.length, s));
    let i = 1; while (i < R.cum.length - 1 && R.cum[i] < s) i++;
    if (R.path.length < 2) return R.path[0];
    const a = R.path[i - 1], b = R.path[i], u = (s - R.cum[i - 1]) / (R.cum[i] - R.cum[i - 1] || 1);
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  }
  // Where someone is along the way, never jumping far back or ahead at a crossing of the way with itself.
  function progress(R, p, near = 0) {
    let best = { s: near, off: Infinity };
    for (let i = 1; i < R.path.length; i++) {
      if (R.cum[i] < near - 40 || R.cum[i - 1] > near + 120) continue;
      const a = R.path[i - 1], b = R.path[i], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
      const u = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0, off = dist(p, [a[0] + dx * u, a[1] + dy * u]);
      if (off < best.off - 0.01) best = { s: R.cum[i - 1] + Math.sqrt(l) * u, off };
    }
    return best;
  }
  return { graph, find, way, ways, measure, point, progress, deg, diff };
})();
if (typeof module !== 'undefined') module.exports = Route;

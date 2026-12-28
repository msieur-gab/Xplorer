// Decisions only: no screen, no sensors. Everything here can be tested in Node.
const Core = (() => {
  // Positions become metres east and north of the city's centre. Flat is close enough within a city.
  let LAT0 = 0, LON0 = 0, KX = 111320, ZONE = 'UTC';
  const KY = 110574;
  function city(c) { [LAT0, LON0] = c.centre; KX = 111320 * Math.cos(LAT0 * Math.PI / 180); ZONE = c.timeZone; }
  const xy = (lat, lon) => [(lon - LON0) * KX, (lat - LAT0) * KY];
  const geo = p => [LAT0 + p[1] / KY, LON0 + p[0] / KX];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const RULES = {
    sense: 200,        // metres: how close before it appears on the map, without a name
    notice: 70,        // metres: how close before a touch
    arrive: 18,        // metres: how close counts as being there
    gap: 12 * 60e3,    // at most five touches an hour
    letGo: 4 * 60e3,   // an ignored invitation is dropped after this
    maxError: 35,      // metres: with worse GPS, stay silent
    openOnly: true     // only places that are open, and worth it at this hour; the app sets it from the settings
  };

  // Degrees to turn towards a target, for someone walking from a to b. Negative is left.
  function turn(a, b, target) {
    const h = Math.atan2(b[0] - a[0], b[1] - a[1]);
    const t = Math.atan2(target[0] - b[0], target[1] - b[1]);
    const d = (t - h) * 180 / Math.PI;
    return ((d + 540) % 360) - 180;
  }
  function side(a, b, target) {
    const d = turn(a, b, target);
    if (Math.abs(d) > 135) return 'behind';
    return Math.abs(d) < 30 ? 'ahead' : d < 0 ? 'left' : 'right';
  }

  const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  const compass = (a, b) => POINTS[(Math.round(Math.atan2(b[0] - a[0], b[1] - a[1]) * 4 / Math.PI) + 8) % 8];
  const nearest = (places, seen, pt, ms) => places.filter(p => !seen.has(p.id) && timely(p, ms)).sort((x, y) => dist(pt, x.xy) - dist(pt, y.xy))[0] || null;
  const far = m => m >= 950 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(m / (m > 200 ? 50 : 10)) * (m > 200 ? 50 : 10))} m`;

  // The neighbourhood you are standing in: the one with the closest place, within 200 m.
  const zone = (places, pt) => places.reduce((b, p) => { const d = dist(p.xy, pt); return d < b[0] ? [d, p.area] : b; }, [200, null])[1];
  // The neighbourhood of this walk: the one you chose, wherever you stand. Without a choice, the one you are in.
  const area = (places, pt, chosen) => chosen ?? zone(places, pt);

  // How long to wander through these places, in minutes: from each to the nearest one left, at an easy pace, five minutes at each.
  function wander(places) {
    const rest = [...places]; let at = rest.shift(), m = 0; if (!at) return 0;
    while (rest.length) { const i = rest.reduce((b, p, i) => dist(p.xy, at.xy) < dist(rest[b].xy, at.xy) ? i : b, 0), [n] = rest.splice(i, 1); m += dist(at.xy, n.xy); at = n; }
    return places.length * 5 + m * 1.3 / 70;
  }
  const spell = min => min < 25 ? 'about 20 min' : min < 45 ? 'about 30 min' : (h => `about ${Math.floor(h)} h${h % 1 ? ' 30' : ''}`)(Math.round(min / 30) / 2);

  // Opening hours are decimal hours on the city's own time; 25.5 means 1:30 the next morning.
  function local(ms) {
    const p = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(ms).forEach(x => p[x.type] = x.value);
    const date = `${p.year}-${p.month}-${p.day}`;
    return { date, day: new Date(date + 'T12:00Z').getUTCDay(), h: +p.hour + p.minute / 60 };
  }
  const slots = (pl, date, day) => pl.special?.[date] ?? pl.hours?.[day] ?? [];
  const timely = (pl, ms) => !RULES.openOnly || isOpen(pl, ms);
  function isOpen(pl, ms) {
    const now = local(ms), y = local(ms - 864e5);
    const inside = (list, h) => list.some(([a, b]) => h >= a && h < b);
    const open = !pl.hours || inside(slots(pl, now.date, now.day), now.h) || inside(slots(pl, y.date, y.day), now.h + 24);
    return open && (inside(pl.when, now.h) || inside(pl.when, now.h + 24));
  }

  // When it is worth going again: in how many days, on which day of the week, at what hour. early: its door is open already.
  function next(pl, ms) {
    const now = local(ms), y = local(ms - 864e5), on = (l, h) => l.some(([a, b]) => h >= a && h < b), early = !!pl.hours && (on(slots(pl, now.date, now.day), now.h) || on(slots(pl, y.date, y.day), now.h + 24));
    for (let i = 0; i < 8; i++) {
      const d = i ? local(ms + i * 864e5) : now, starts = (pl.hours ? slots(pl, d.date, d.day) : [[0, 24]]).flatMap(([a, b]) => pl.when.filter(([c, e]) => Math.max(a, c) < Math.min(b, e)).map(([c]) => Math.max(a, c))).filter(h => i || h > now.h);
      if (starts.length) return { days: i, day: d.day, h: Math.min(...starts), early };
    }
    return null;
  }

  function choose(places, seen, a, b, ms) {
    return places.filter(p => !seen.has(p.id) && timely(p, ms))
      .map(p => ({ p, m: dist(b, p.xy), side: side(a, b, p.xy) }))
      .filter(c => c.m <= RULES.notice && c.side !== 'behind')
      .sort((x, y) => x.m - y.m)[0] || null;
  }

  // Nearest point on the street network, within `max` metres.
  function snap(pt, segs, max) {
    let best = null, bd = max;
    for (const [a, b] of segs) {
      const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
      const u = l ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / l)) : 0;
      const q = [a[0] + u * dx, a[1] + u * dy], d = dist(pt, q);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }
  return { city, xy, geo, dist, turn, side, compass, nearest, zone, area, wander, spell, far, local, timely, isOpen, next, choose, snap, RULES };
})();
if (typeof module !== 'undefined') module.exports = Core;

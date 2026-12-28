// The parts every screen is made of. How they look is in css/style.css; design.html shows them all.
const UI = (() => {
  function el(tag, cls = '', text = '', ...inside) { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; e.append(...inside); return e; }
  function button(text, act, cls = '') { const b = el('button', cls, text); b.onclick = act; return b; }
  // A round button with a picture on it, from the symbols at the top of index.html.
  const round = (icon, label, act, cls = '') => { const b = button('', act, `round ${cls}`.trim()); b.innerHTML = `<svg class="icon" aria-hidden="true"><use href="#i-${icon}"/></svg>`; b.setAttribute('aria-label', label); return b; };
  // A row of a list: its name, something about it, and what a tap does.
  const item = (name, about, act, cls = '') => { const b = button(name, act, `item ${cls}`.trim()); if (about) b.append(el('small', '', about)); return b; };
  // One of a few pills is chosen. list: [[value, label], …]
  function choice(box, list, now, act) {
    const mark = v => [...box.children].forEach(b => { if (b.tagName !== 'BUTTON') return; b.classList.toggle('on', b.choice === v); b.setAttribute('aria-pressed', b.choice === v); });
    box.append(...list.map(([v, label]) => { const b = button(label, () => { mark(v); act(v); }); b.choice = v; return b; })); mark(now); return box;
  }
  // Removing asks for a second tap, so nothing is lost by accident.
  const calm = b => { clearTimeout(b.wait); b.sure = false; b.textContent = b.say; };
  function twice(b, label, act) {
    b.say = label; calm(b);
    b.onclick = () => { if (b.sure) { calm(b); return act(); } b.sure = true; b.textContent = 'Tap again to remove'; b.wait = setTimeout(() => calm(b), 3000); };
    return b;
  }
  // From one set of numbers to another in a third of a second; at once for whoever prefers no motion.
  function glide(from, to, step) {
    const keys = Object.keys(to), t0 = performance.now(), ms = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 350; let live = true;
    (function on() {
      if (!live) return; const u = ms ? Math.min(1, (performance.now() - t0) / ms) : 1, e = u * u * (3 - 2 * u);
      step(Object.fromEntries(keys.map(k => [k, from[k] + (to[k] - from[k]) * e]))); if (u < 1) requestAnimationFrame(on);
    })();
    return () => { live = false; };
  }
  // Fingers on a map: one drags, two pinch, a tap, and a hold. Every map of the app moves the same way.
  function fingers(cv, { move, tap, hold }) {
    const on = new Map(); let press, moved = false, held = false, gap = 0;
    const spread = () => { const [a, b] = [...on.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    cv.oncontextmenu = e => e.preventDefault();
    cv.onpointerdown = e => {
      cv.setPointerCapture?.(e.pointerId); on.set(e.pointerId, [e.clientX, e.clientY]);
      if (on.size === 1) { moved = false; press = setTimeout(() => { if (!moved) { held = true; hold(true); } }, 450); } else { clearTimeout(press); moved = true; gap = spread(); }
    };
    cv.onpointermove = e => {
      const o = on.get(e.pointerId); if (!o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1];
      if (on.size === 1 && !moved && Math.hypot(dx, dy) < 9) return;
      clearTimeout(press); moved = true; on.set(e.pointerId, [e.clientX, e.clientY]);
      let ratio = 1; if (on.size === 2) { const g = spread(); ratio = gap / (g || 1); gap = g; }
      move(dx / on.size, dy / on.size, ratio);
    };
    cv.onpointerup = cv.onpointercancel = e => {
      if (!on.delete(e.pointerId)) return; clearTimeout(press);
      if (held) { held = false; return hold(false); }
      if (moved || e.type === 'pointercancel') return;
      const r = cv.getBoundingClientRect(); tap(e.clientX - r.left, e.clientY - r.top);
    };
  }
  return { el, button, round, item, choice, calm, twice, glide, fingers };
})();

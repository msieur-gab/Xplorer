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
  // A sheet moves under the finger: down to close it, up to open it wide (tall). It can be taken by its head (.grab) anywhere,
  // and by its .body once that is scrolled to the top. close() may answer false: the sheet then comes back.
  // A finger is read once: sideways it belongs to what is inside (a .strip of filters), up or down it moves the sheet. Never both.
  // Wide open is as tall as its content needs, and no more. The room it takes over the map never changes while it moves, so the map stays still.
  // A sheet that lifts what lies above it (room: how tall it may get) only grows and shrinks; the rest rides on it. grips: those parts move it too,
  // and when it is closed, pulling them up calls open().
  function slide(sheet, { close, tall = false, room, grips = [], open }) {
    let held = false, shut = false, from = 0, rest = 0, full = 0, start = 0, side = 0, mine = null, body = null, y = 0, v = 0, at = 0, moved = false;
    const soft = () => parseFloat(getComputedStyle(sheet).borderTopLeftRadius) || 0;
    const set = h => { if (room) return void (sheet.style.height = `${Math.max(0, Math.min(full, h))}px`); const over = Math.max(rest, Math.min(full, h)); sheet.style.height = `${over}px`; sheet.style.marginTop = `${-soft() - (over - rest)}px`; sheet.style.transform = h < rest ? `translateY(${rest - h}px)` : ''; };
    const reset = () => { rest = 0; for (const k of ['height', 'marginTop', 'transform', 'maxHeight', 'transition']) sheet.style[k] = ''; };
    const ease = (h, then) => { sheet.style.transition = 'height .25s,margin-top .25s,transform .25s'; set(h); setTimeout(() => { sheet.style.transition = ''; then?.(); }, 250); };
    const needs = () => { const b = sheet.querySelector('.body'); return b ? sheet.offsetHeight - b.clientHeight + parseFloat(getComputedStyle(b).paddingBottom) + [...b.children].reduce((m, c) => c.hidden ? m : Math.max(m, c.offsetTop + c.offsetHeight - b.offsetTop), 0) : sheet.scrollHeight; };
    function begin(target, px, py) {
      held = true; shut = sheet.hidden; if (shut) { start = py; side = px; mine = open ? null : false; moved = false; return; }
      if (target.closest('input')) return void (mine = false); if (!rest) { rest = sheet.offsetHeight; sheet.style.maxHeight = 'none'; }
      from = sheet.offsetHeight; full = tall ? Math.max(from, Math.min(room ? room() : sheet.parentElement.clientHeight - 72, needs())) : rest; start = y = py; side = px; v = 0; at = performance.now(); mine = null; moved = false; body = target.closest('.body');
    }
    function move(px, py) {                                                   // true: the sheet takes this finger; false: the list scrolls
      if (mine === false) return false; const d = py - start;
      if (shut) { if (Math.abs(px - side) > 12) mine = false; else if (d < -20) { mine = false; moved = true; setTimeout(() => { moved = false; }, 400); open(); } return false; }
      if (mine === null) { const across = Math.abs(px - side); if (Math.max(Math.abs(d), across) < 6) return false; mine = Math.abs(d) > across && (!body || (d > 0 ? body.scrollTop <= 0 : from < full - 1)); if (!mine) return false; start = py; y = py; return true; }
      const now = performance.now(); v = 0.6 * v + 0.4 * (py - y) / Math.max(1, now - at); y = py; at = now; moved = true; set(from - (py - start)); return true;
    }
    function end() {
      held = false; if (!mine) return; mine = false; setTimeout(() => { moved = false; }, 60); const h = from - (y - start), fast = performance.now() - at < 80 ? v : 0;
      if (h < rest * 0.75 || fast > 0.5 && from <= rest + 1) return ease(0, () => { reset(); if (close() === false) return; });
      ease(fast < -0.4 || fast <= 0.4 && h > (rest + full) / 2 ? full : rest);
    }
    for (const part of [sheet, ...grips]) {
    part.addEventListener('touchstart', e => { if (e.touches.length === 1) begin(e.target, e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    part.addEventListener('touchmove', e => { if (move(e.touches[0].clientX, e.touches[0].clientY) && e.cancelable) e.preventDefault(); }, { passive: false });
    part.addEventListener('touchend', end); part.addEventListener('touchcancel', end);
    part.addEventListener('mousedown', e => {
      begin(e.target, e.clientX, e.clientY); const strip = e.target.closest('.strip'), was = strip?.scrollLeft, m = f => { if (!move(f.clientX, f.clientY) && mine === false && strip && Math.abs(f.clientX - e.clientX) > 6) { moved = true; strip.scrollLeft = was - (f.clientX - e.clientX); } };   // a mouse has no other way to push the strip
      const u = () => { removeEventListener('mousemove', m); removeEventListener('mouseup', u); end(); setTimeout(() => { moved = false; }, 60); }; addEventListener('mousemove', m); addEventListener('mouseup', u); });
    part.addEventListener('click', e => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
    }
    return { reset, held: () => held, over: () => rest ? sheet.offsetHeight - rest : 0 };   // over: how much taller it is now than at rest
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
  return { el, button, round, item, choice, calm, twice, glide, slide, fingers };
})();

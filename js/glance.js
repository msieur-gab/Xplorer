// The screen you glance at: one sign, how far, a few words, and two buttons. In the pocket, over the locked phone, or on the bars of a bike.
// It only draws a moment, and knows nothing of positions or phones:
//   { a, far, text, to }     led: a is where to go, in degrees from straight ahead (null: not known); to: the name of the place
//   { dots, near, … }        wandering: dots are [degrees, 0 close to 1 far] around you, near is the one that is said
//   { here } { paused }      arrived; resting
const Glance = (() => {
  const { el } = UI, INK = 'var(--ink)', PAPER = 'var(--paper)', dab = (r, c) => `<circle r="${r}" fill="${c}"/>`, slow = matchMedia('(update: slow)').matches;   // slow: e-ink
  let box, top, clock, sign, far, words, hint, rest, last = '', tick = null, quiet = null;

  function drawn(m) {
    if (m.paused) return `<path d="M-26,-48V48M26,-48V48" stroke="${INK}" stroke-width="22" stroke-linecap="round"/>`;
    if (m.here) return dab(74, INK) + dab(60, PAPER) + dab(40, INK);
    if (m.dots) return m.dots.map(([a, d], i) => { const r = 26 + d * 64, t = a * Math.PI / 180, on = i === m.near; return `<circle cx="${Math.sin(t) * r}" cy="${-Math.cos(t) * r}" r="${on ? 13 : 7}" fill="${on ? INK : PAPER}" stroke="${INK}" stroke-width="4"/>`; }).join('') + `<path d="M0,-15L11,12L0,6L-11,12Z" fill="${INK}"/>`;
    if (m.a === null) return `<circle r="62" fill="none" stroke="${INK}" stroke-width="10" stroke-dasharray="4 22" stroke-linecap="round"/>` + dab(12, INK);
    if (Math.abs(m.a) > 125) return `<g${m.a > 0 ? ' transform="scale(-1,1)"' : ''}><path d="M34,84V-22A34,34 0 0 0 -34,-22V34" fill="none" stroke="${INK}" stroke-width="22"/><path d="M-34,80L-68,26H0Z" fill="${INK}"/></g>`;
    const t = m.a * Math.PI / 180, y = m.a ? -14 : 0, L = m.a ? 48 : 34, ex = Math.sin(t) * L, ey = y - Math.cos(t) * L;
    return `<path d="M0,88V${y}L${ex},${ey}" fill="none" stroke="${INK}" stroke-width="22" stroke-linejoin="round"/><path transform="translate(${ex},${ey}) rotate(${m.a})" d="M0,-52L36,4H-36Z" fill="${INK}"/>`;
  }
  const time = () => { const t = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false }); if (clock.textContent !== t) clock.textContent = t; };
  const tell = t => { hint.textContent = t; clearTimeout(quiet); quiet = setTimeout(() => { hint.textContent = ''; }, 2000); };
  const icon = n => `<svg class="icon" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  // A brush in the pocket does nothing: what you press, you hold. On e-ink, which is looked at and never in a pocket, the buttons answer a tap.
  function held(b, act, said, tap) {
    if (tap) return void (b.onclick = act);
    let t = 0; const off = () => { b.classList.remove('held'); if (!t) return; clearTimeout(t); t = 0; tell(said); };
    b.onpointerdown = () => { b.classList.add('held'); clearTimeout(t); t = setTimeout(() => { t = 0; b.classList.remove('held'); act(); }, 600); };
    b.onpointerup = b.onpointerleave = b.onpointercancel = off;
    b.onkeydown = e => { if (e.key === 'Enter' && !e.repeat) act(); };
  }
  // o: { pause(), shot(), leave() }
  function on(where, o) {
    box = where; top = el('b'); clock = el('span'); sign = el('div', 'sign'); far = el('div', 'far'); words = el('p', 'words'); hint = el('span', 'small');
    rest = el('button', 'key'); const shot = el('button', 'key main'); rest.innerHTML = icon('pause'); shot.innerHTML = icon('camera'); shot.setAttribute('aria-label', 'Take a picture');
    sign.tabIndex = 0; sign.setAttribute('role', 'button'); sign.setAttribute('aria-label', 'Back to the map');
    box.replaceChildren(el('div', 'line', '', top, clock), sign, far, words, el('div', 'line', '', rest, hint, shot)); box.oncontextmenu = e => e.preventDefault();
    held(rest, o.pause, 'Hold a little longer', slow); held(shot, o.shot, 'Hold a little longer', slow); held(sign, o.leave, 'Hold for the map');
  }
  // Drawn again only when something changed: that saves the battery, and e-ink does not flicker.
  function show(m) {
    const now = JSON.stringify(m); if (now === last) return; last = now;
    top.textContent = m.to ?? ''; far.textContent = m.far ?? ''; words.textContent = m.text ?? ''; sign.innerHTML = `<svg viewBox="-100 -100 200 200" aria-hidden="true">${drawn(m)}</svg>`;
    rest.setAttribute('aria-label', m.paused ? 'Walk on' : 'Pause'); rest.querySelector('use').setAttribute('href', m.paused ? '#i-on' : '#i-pause');
  }
  function open() { if (!box.hidden) return; last = ''; hint.textContent = ''; box.hidden = false; time(); clearInterval(tick); tick = setInterval(time, 5000); }
  function close() { box.hidden = true; clearInterval(tick); }
  return { on, show, open, close, get up() { return !!box && !box.hidden; } };
})();

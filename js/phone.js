// Inside the Android app (android/), the phone itself gives the position and the touches, so a walk goes on when it is locked.
// The rest of Xplorer does not know: it asks the browser as always, and this answers in its place. In a browser, nothing here runs.
(() => {
  const P = window.XplorerPhone; if (!P) return;
  document.documentElement.setAttribute('data-phone', '');
  const put = (k, v) => Object.defineProperty(navigator, k, { value: v, configurable: true });
  const watches = new Map(), once = new Set(); let n = 0, free = null;
  window.xplorerPhone = {                                                  // called by the app
    fix(latitude, longitude, accuracy, timestamp) { const p = { coords: { latitude, longitude, accuracy }, timestamp }, now = [...once]; once.clear(); for (const w of [...now, ...watches.values()]) w.ok(p); },
    fail(code) { const now = [...once]; once.clear(); for (const w of [...now, ...watches.values()]) w.no?.({ code }); },
    dark() { dispatchEvent(new Event('xplorer-dark-screen')); },           // the phone was locked
    left() { dispatchEvent(new Event('xplorer-left')); },                  // another app was opened
    opened() { const f = free; free = null; f?.(); },
    unlock(then) { if (!P.unlock) return then(); free = then; P.unlock(); },
    stay(yes) { P.stay?.(yes); }                                           // the screen stays on, or sleeps as the phone wishes
  };
  put('geolocation', {
    watchPosition(ok, no) { watches.set(++n, { ok, no }); P.follow(); return n; },
    clearWatch(id) { if (watches.delete(id) && !watches.size) P.rest(); },
    getCurrentPosition(ok, no, o) { const w = { ok, no }; once.add(w); if (o?.timeout) setTimeout(() => once.delete(w) && no?.({ code: 3 }), o.timeout); P.where(); }
  });
  put('permissions', { query: async q => ({ state: q.name === 'geolocation' && P.allowed() ? 'granted' : 'prompt' }) });
  put('vibrate', t => { P.touch([].concat(t).join()); return true; });

  // Photos and walk logs leave through the phone.
  const give = (blob, name, share) => new Promise((ok, no) => { const r = new FileReader(); r.onerror = no; r.onload = () => { P.give(name, blob.type || 'application/octet-stream', r.result.split(',')[1], share); ok(); }; r.readAsDataURL(blob); });
  put('canShare', d => !!d?.files?.length); put('share', d => give(d.files[0], d.files[0].name, true));
  document.addEventListener('click', e => { const a = e.target.closest?.('a[download]'); if (!a) return; e.preventDefault(); fetch(a.href).then(r => r.blob()).then(b => give(b, a.download, false)); });

  // The words at the top of the map are also on the locked screen; the bars of the phone follow the page.
  const $ = id => document.getElementById(id), meta = document.querySelector('meta[name=theme-color]');
  const words = () => watches.size && ($('read').classList.contains('none') ? P.words('Xplorer', 'Walking') : P.words($('t').textContent, $('d').textContent)), bars = () => P.bars(meta.content.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3'));   // Android reads only the long form of a colour
  new MutationObserver(words).observe($('read'), { attributes: true, childList: true, characterData: true, subtree: true });
  new MutationObserver(bars).observe(meta, { attributes: true }); bars();
})();

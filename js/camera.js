// The camera, in a sheet over the foot of the walk. Two buttons, always in the same place: left is one step back,
// the middle goes forward. Before the picture: leave, take. After it: take it again, keep it.
const Camera = (() => {
  const { el, button, round } = UI;
  let now = null, turn = 0, stream = null, back = null, away = false;      // turn: whatever was started for an earlier step stops by itself
  const rest = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; };
  const next = () => { rest(); return ++turn; };

  // o: { sheet, veil, where() → { name, about }, keep(key), closed() }
  function open(o) { now = o; o.sheet.hidden = o.veil.hidden = false; aim(); }
  function close() { if (!now) return; const o = now; next(); now = back = null; away = false; o.sheet.hidden = o.veil.hidden = true; o.sheet.replaceChildren(); o.closed(); }
  function tell() { if (!now?.said) return; const w = now.where(); now.said.replaceChildren(el('h2', '', w.name), el('p', 'small', w.about)); }
  function lay(view, middle) {
    now.said = el('div', 'said'); tell(); now.view = view;
    now.sheet.replaceChildren(view, now.said, el('div', 'foot', '', round('back', 'Back', () => back()), middle));
  }

  async function aim() {
    const me = next(), o = now, video = el('video'), press = button('', () => take(video), 'shutter'); press.setAttribute('aria-label', 'Take the picture'); press.disabled = true;
    video.muted = video.playsInline = true; back = o.veil.onclick = close; away = false; lay(el('div', 'view', '', video), press);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 2560 }, height: { ideal: 1920 } } });
      if (me !== turn) return s.getTracks().forEach(t => t.stop());
      stream = s; video.srcObject = s; await video.play(); if (me === turn) press.disabled = false;
    } catch { if (me === turn) phone(); }
  }
  // No camera in the page, or not allowed: the phone's own camera takes the picture, and it comes back here.
  function phone() {
    const pick = el('input'); pick.type = 'file'; pick.accept = 'image/*'; pick.capture = 'environment'; pick.onchange = () => pick.files[0] && develop(pick.files[0]);
    now.view.replaceChildren(el('div', 'stack', '', el('p', '', 'Xplorer cannot use the camera. Allow it in your browser, or take the picture with the phone.'), button('Open the phone’s camera', () => { away = true; pick.click(); })));
  }
  // What you saw is what you keep: the picture is cut to the shape of the view.
  function take(video) {
    const r = now.view.getBoundingClientRect(), w = video.videoWidth, h = video.videoHeight, k = Math.min(w / r.width, h / r.height), cv = el('canvas');
    cv.width = Math.round(r.width * k); cv.height = Math.round(r.height * k); cv.getContext('2d').drawImage(video, (cv.width - w) / 2, (cv.height - h) / 2);
    navigator.vibrate?.(30); video.pause(); return develop(new Promise(ok => cv.toBlob(ok, 'image/jpeg', 0.92)));
  }
  async function develop(file) {
    const me = next(), o = now; back = close; o.sheet.querySelectorAll('.shutter').forEach(b => { b.disabled = true; });
    try {
      const key = await Print.make(await file); if (me !== turn) return Print.drop(key);
      const print = await Print.image(key); if (me !== turn) return Print.drop(key);
      // Beside the sheet, or into the pocket: the picture is kept. Only the step back lets it go.
      const keep = () => { away = false; o.keep(key); close(); };
      lay(el('div', 'view feed', '', print), round('check', 'Keep this picture', keep, 'big'));
      back = () => { Print.drop(key); aim(); }; o.veil.onclick = o.hide = keep;
    } catch { if (me === turn) { await aim(); now?.said?.replaceChildren(el('p', '', 'That picture could not be printed. Try again.')); } }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden || !now || away) return; if (now.view?.classList.contains('feed')) now.hide(); else if (stream) close(); });
  return { open, close, tell, back: () => back?.(), get on() { return !!now; } };
})();

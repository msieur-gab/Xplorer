// Pictures as a good thermal printer would make them: black or nothing, one dot for every pixel of your screen.
// The photo itself is kept behind the print, in colour. Both stay on this phone.
const Print = (() => {
  const STORE = 'xplorer-prints', PHOTO = 2048, behind = key => key.replace('print/', 'photo/');
  // A soft copy, to find out what stands out from its surroundings.
  function blur(g, w, h, r) {
    let a = g; const n = 2 * r + 1, end = (h - 1) * w;
    for (let k = 0; k < 2; k++) {
      const o = new Float32Array(a.length), p = new Float32Array(a.length), sum = new Float64Array(w);
      for (let y = 0, at = 0; y < h; y++, at += w) {                      // along the rows
        const last = at + w - 1; let s = 0; for (let i = -r; i <= r; i++) s += a[at + Math.max(0, Math.min(w - 1, i))];
        for (let x = 0; x < w; x++) { o[at + x] = s / n; const to = at + x + r + 1, from = at + x - r; s += a[to < last ? to : last] - a[from > at ? from : at]; }
      }
      for (let i = -r; i <= r; i++) { const at = Math.max(0, Math.min(h - 1, i)) * w; for (let x = 0; x < w; x++) sum[x] += o[at + x]; }
      for (let y = 0, at = 0; y < h; y++, at += w) {                      // then down all columns together, row by row: a phone reads memory in that order
        const to = Math.min(end, at + (r + 1) * w), from = Math.max(0, at - r * w);
        for (let x = 0; x < w; x++) { p[at + x] = sum[x] / n; sum[x] += o[to + x] - o[from + x]; }
      }
      a = p;
    }
    return a;
  }
  // Atkinson dithering keeps whites clean and blacks deep, like heat on paper. `g` holds greys, 0 to 255.
  function dots(g, w, h) {
    const seen = new Uint32Array(256); for (const v of g) seen[Math.max(0, Math.min(255, v | 0))]++;
    let lo = 0, hi = 255, n = 0; while (lo < 254 && (n += seen[lo]) < g.length * 0.02) lo++;
    n = 0; while (hi > lo + 1 && (n += seen[hi]) < g.length * 0.02) hi--;
    const f = new Float32Array(g.length); for (let i = 0; i < f.length; i++) f[i] = 255 * Math.pow(Math.max(0, Math.min(1, (g[i] - lo) / (hi - lo))), 0.85);
    if (w >= 300) {                                                      // lift shapes out of shadow first, then sharpen edges and lettering
      const far = blur(f, w, h, Math.round(w / 40)); for (let i = 0; i < f.length; i++) f[i] += 0.5 * (f[i] - far[i]);
      const near = blur(f, w, h, 1); for (let i = 0; i < f.length; i++) f[i] = Math.max(0, Math.min(255, f[i] + f[i] - near[i]));
    }
    const out = new Uint8Array(w * h);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const on = f[i] < 128, e = (f[i] - (on ? 0 : 255)) / 8, r = x + 1 < w, d = y + 1 < h; out[i] = on ? 1 : 0;
      if (r) f[i + 1] += e; if (x + 2 < w) f[i + 2] += e;
      if (d) { if (x) f[i + w - 1] += e; f[i + w] += e; if (r) f[i + w + 1] += e; }
      if (y + 2 < h) f[i + 2 * w] += e;
    }
    return out;
  }
  const sheet = (im, w, h) => {
    const cv = document.createElement('canvas'), k = Math.max(w / im.width, h / im.height); cv.width = w; cv.height = h;
    const c = cv.getContext('2d', { willReadFrequently: true }); c.imageSmoothingQuality = 'high';
    c.drawImage(im, (w - im.width * k) / 2, (h - im.height * k) / 2, im.width * k, im.height * k); return [cv, c];
  };
  const blob = (cv, ...as) => new Promise(r => cv.toBlob(r, ...as));
  // The print as a PNG of one bit a dot, about five times smaller than the canvas makes it, every dot the same.
  const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n; });
  const chunk = (type, data) => {
    const c = new Uint8Array(12 + data.length), v = new DataView(c.buffer); v.setUint32(0, data.length);
    for (let i = 0; i < 4; i++) c[4 + i] = type.charCodeAt(i); c.set(data, 8);
    let s = ~0; for (let i = 4; i < 8 + data.length; i++) s = CRC[(s ^ c[i]) & 255] ^ (s >>> 8);
    v.setUint32(8 + data.length, ~s >>> 0); return c;
  };
  async function png(ink, w, h) {
    const row = 1 + Math.ceil(w / 8), raw = new Uint8Array(row * h);   // each row: a zero (no filter), then eight dots a byte, a set bit is white paper
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (!ink[i]) raw[y * row + 1 + (x >> 3)] |= 128 >> (x & 7);
    const head = new Uint8Array(13), v = new DataView(head.buffer); v.setUint32(0, w); v.setUint32(4, h); head[8] = 1;   // one bit, grey
    const packed = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
    return new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', packed), chunk('IEND', new Uint8Array())], { type: 'image/png' });
  }
  const saving = new Map();                                                // photos still on their way behind their print
  // file: a picture from the phone, or the canvas the camera just drew
  async function make(file) {
    const im = file instanceof HTMLCanvasElement ? file : await createImageBitmap(file), w = Math.max(384, Math.min(1200, Math.floor(Math.min(innerWidth - 48, 384) * (devicePixelRatio || 1)))), h = Math.round(w * Math.min(1.34, im.height / im.width));
    const [cv, c] = sheet(im, w, h), d = c.getImageData(0, 0, w, h), g = new Float32Array(w * h);
    for (let i = 0; i < g.length; i++) g[i] = d.data[i * 4] * 0.3 + d.data[i * 4 + 1] * 0.59 + d.data[i * 4 + 2] * 0.11;
    const ink = dots(g, w, h);
    const small = globalThis.CompressionStream ? await png(ink, w, h).catch(() => null) : null;   // older phones: the canvas makes it, bigger
    if (!small) { ink.forEach((v, i) => { d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v ? 0 : 255; d.data[i * 4 + 3] = 255; }); c.putImageData(d, 0, 0); }
    const key = 'print/' + Date.now(), box = await caches.open(STORE); await box.put(key, new Response(small ?? await blob(cv, 'image/png')));
    saving.set(key, store(im, key, box).finally(() => saving.delete(key))); return key;   // the print is ready: nobody waits for the photo
  }
  async function store(im, key, box) {
    try {                                                                  // no room for the photo? The print is still yours
      const k = Math.min(1, PHOTO / Math.max(im.width, im.height)), [ph] = sheet(im, Math.round(im.width * k), Math.round(im.height * k));
      await box.put(behind(key), new Response(await blob(ph, 'image/jpeg', 0.88))); navigator.storage?.persist?.();
    } catch {}
    im.close?.();
  }
  const read = async key => { const r = await (await caches.open(STORE)).match(key); return r ? URL.createObjectURL(await r.blob()) : null; };
  // One dot is always a whole number of screen pixels: anything else blurs the print into stripes.
  async function image(key) {
    const src = await read(key); if (!src) return null;
    const i = new Image(); i.className = 'print'; i.alt = 'Your picture, printed in black dots'; i.src = src; await i.decode().catch(() => {});
    const k = devicePixelRatio || 1; i.style.width = `${i.naturalWidth * Math.max(1, Math.floor(Math.min(innerWidth - 48, 384) * k / i.naturalWidth)) / k}px`; return i;
  }
  const photo = async key => { await saving.get(key); return read(behind(key)); };
  const drop = async key => { await saving.get(key); const box = await caches.open(STORE); await box.delete(behind(key)); return box.delete(key); };
  return { dots, png, make, image, photo, drop };
})();
if (typeof module !== 'undefined') module.exports = Print;

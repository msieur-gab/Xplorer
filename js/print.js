// Pictures as a thermal printer would make them: 384 dots wide, black or nothing.
const Print = (() => {
  const WIDE = 384, STORE = 'xplorer-prints';
  // Atkinson dithering keeps whites clean and blacks deep, like heat on paper. `g` holds greys, 0 to 255.
  function dots(g, w, h) {
    const seen = new Uint32Array(256); for (const v of g) seen[Math.max(0, Math.min(255, v | 0))]++;
    let lo = 0, hi = 255, n = 0; while (lo < 254 && (n += seen[lo]) < g.length * 0.02) lo++;
    n = 0; while (hi > lo + 1 && (n += seen[hi]) < g.length * 0.02) hi--;
    const f = Float32Array.from(g, v => 255 * Math.pow(Math.max(0, Math.min(1, (v - lo) / (hi - lo))), 0.85)), out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, on = f[i] < 128, e = (f[i] - (on ? 0 : 255)) / 8; out[i] = on ? 1 : 0;
      for (const [a, b] of [[1, 0], [2, 0], [-1, 1], [0, 1], [1, 1], [0, 2]]) if (x + a >= 0 && x + a < w && y + b < h) f[i + b * w + a] += e;
    }
    return out;
  }
  async function make(file) {
    const im = await createImageBitmap(file), h = Math.round(WIDE * Math.min(1.34, im.height / im.width)), k = Math.max(WIDE / im.width, h / im.height);
    const cv = document.createElement('canvas'); cv.width = WIDE; cv.height = h;
    const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high';
    c.drawImage(im, (WIDE - im.width * k) / 2, (h - im.height * k) / 2, im.width * k, im.height * k); im.close();
    const d = c.getImageData(0, 0, WIDE, h), g = new Float32Array(WIDE * h);
    for (let i = 0; i < g.length; i++) g[i] = d.data[i * 4] * 0.3 + d.data[i * 4 + 1] * 0.59 + d.data[i * 4 + 2] * 0.11;
    dots(g, WIDE, h).forEach((v, i) => { d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v ? 0 : 255; d.data[i * 4 + 3] = 255; });
    c.putImageData(d, 0, 0);
    const key = 'print/' + Date.now(), blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    await (await caches.open(STORE)).put(key, new Response(blob));
    return key;                                                          // only the print is kept, never the photo
  }
  async function image(key) {
    const r = await (await caches.open(STORE)).match(key); if (!r) return null;
    const i = new Image(); i.className = 'print'; i.alt = 'Your picture, printed in black dots'; i.src = URL.createObjectURL(await r.blob()); return i;
  }
  const drop = async key => (await caches.open(STORE)).delete(key);
  return { dots, make, image, drop };
})();
if (typeof module !== 'undefined') module.exports = Print;

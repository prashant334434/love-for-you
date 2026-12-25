'use strict';
/* Turns the cropped photo into a texture: its own colours in RGB, and how brightly the words
   should burn there in A. Runs in a worker, off the main thread. */

const PW = 960, PH = 1200;

function readLight(px, w, h) {
  const n = w * h, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const blur = (src, r) => {                               // box blur, twice
    const pass = (a, len, lines, step, jump) => {
      const out = new Float32Array(n), d = 2 * r + 1;
      for (let j = 0; j < lines; j++) {
        const o = j * jump, at = i => a[o + (i < 0 ? 0 : i >= len ? len - 1 : i) * step];
        let sum = 0;
        for (let i = -r; i <= r; i++) sum += at(i);
        for (let i = 0; i < len; i++) { out[o + i * step] = sum / d; sum += at(i + r + 1) - at(i - r); }
      }
      return out;
    };
    for (let i = 0; i < 2; i++) src = pass(pass(src, w, h, 1, w), h, w, w, 1);
    return src;
  };

  const lum = new Float32Array(n), hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[(lum[i] = .2126 * px[i * 4] + .7152 * px[i * 4 + 1] + .0722 * px[i * 4 + 2]) | 0]++;
  let lo = 0, hi = 255, a = 0, b = 0;
  while (lo < 254 && (a += hist[lo]) < n * .02) lo++;
  while (hi > 1 && (b += hist[hi]) < n * .01) hi--;
  if (hi - lo < 50) { lo = Math.max(0, lo - 25); hi = lo + 100; }          // a flat photo: do not amplify noise
  for (let i = 0; i < n; i++) lum[i] = (lum[i] - lo) / (hi - lo);

  // local contrast: broad for the shape of the face, fine for eyes, brows, lips and beard
  const wide = blur(lum, Math.round(w * .05)), near = blur(lum, Math.round(w * .006));
  let mean = 0;
  for (let i = 0; i < n; i++) mean += lum[i] = clamp(lum[i] + .4 * (near[i] - wide[i]) + 1.1 * (lum[i] - near[i]), 0, 1);
  const gamma = clamp(Math.log(.36) / Math.log(clamp(mean / n, .04, .96)), .6, 2.2);

  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const u = x / w - .5, v = y / h - .48;
    let l = lum[i] ** gamma;
    l = l * .7 + smooth(0, 1, l) * .3;
    l += .3 * (1 - l) * (Math.sqrt(l) - l);                                // keep some shape in dark hair and beards
    l *= 1 - .7 * smooth(.42, .72, Math.hypot(u * 1.15, v));               // the surroundings fall away into the dark
    l *= smooth(0, .09, Math.min(.5 - Math.abs(u), y / h, 1 - y / h));
    px[i * 4 + 3] = 255 * l;
  }
  return px;
}

function preparePhoto(source, signal) {                    // -> Uint8Array, PW x PH, RGBA
  const c = document.createElement('canvas'); c.width = PW; c.height = PH;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high'; x.drawImage(source, 0, 0, PW, PH);
  const px = x.getImageData(0, 0, PW, PH).data;
  return new Promise((yes, no) => {
    let worker, url;
    const end = () => { worker?.terminate(); URL.revokeObjectURL(url); signal.removeEventListener('abort', stop); };
    const stop = () => { end(); no(new DOMException('replaced', 'AbortError')); };
    const here = () => { end(); yes(new Uint8Array(readLight(px, PW, PH).buffer)); };   // no worker: do it on this thread
    signal.addEventListener('abort', stop);
    try {
      // built from a blob so it also works when the page is opened straight from disk
      url = URL.createObjectURL(new Blob([`${readLight}; onmessage = e => { const p = readLight(e.data, ${PW}, ${PH}); postMessage(p, [p.buffer]); }`], { type: 'text/javascript' }));
      worker = new Worker(url);
      worker.onmessage = e => { end(); yes(new Uint8Array(e.data.buffer)); };
      worker.onerror = e => { e.preventDefault(); here(); };
      worker.postMessage(px);                              // copied, so `here` still has it if the worker fails
    } catch { here(); }
  });
}

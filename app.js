'use strict';
const $ = id => document.getElementById(id);
const art = $('art'), stage = $('stage'), calm = matchMedia('(prefers-reduced-motion: reduce)');
const DEFAULT_WORDS = 'until it became you', MAX_MB = 25, MIN_SIDE = 320, BRAND = 'Until You';

let painter = null, source = null, pixels = null;          // source: the crop, for sharing; pixels: what the GPU has
let job = null, t = 0, clock = 0, loop = 0, visible = true, slow = 0, sharp = 1;
let colour = 0, colourTo = 0, holding = false, touched = false;
let pick = null;
const eye = { z: 1, x: 0, y: 0 };                          // the viewer's own zoom, once the portrait is finished
// pressing glides in on that spot: zoom (log), where in the picture, how strong; v holds their speeds
const LENS = .1, lens = { zoom: 0, x: 0, y: 0, on: 0, v: {}, at: [.5, .5], from: 0, until: 0 };
function spring(key, to, rate, dt) {                       // critically damped: no bounce, and it can be interrupted
  const gap = lens[key] - to, v = lens.v[key] || 0, push = (v + rate * gap) * dt, fade = Math.exp(-rate * dt);
  lens[key] = to + (gap + push) * fade; lens.v[key] = (v - rate * push) * fade;
}

const done = () => t >= Painter.END && !!pixels;
const words = () => $('words').value.trim() || DEFAULT_WORDS;

/* ---------- the picture ---------- */

function view() {                                          // without the lens
  const s = painter.scene(t), [hw, hh] = painter.half();
  eye.x = clamp(eye.x, -hw * (1 - 1 / eye.z), hw * (1 - 1 / eye.z)); eye.y = clamp(eye.y, -hh * (1 - 1 / eye.z), hh * (1 - 1 / eye.z));
  s.zoom *= eye.z; s.x += eye.x; s.y += eye.y; s.end *= 1 - ease(1, 1.25, eye.z);
  return s;
}
function scene() {                                         // the pressed spot stays under the finger while everything grows around it
  const s = view(), m = Math.exp(lens.zoom);
  s.zoom *= m; s.x = lens.x + (s.x - lens.x) / m; s.y = lens.y + (s.y - lens.y) / m; s.end *= clamp(1 - lens.on * 1.4);
  return s;
}
function moveLens(now, dt) {
  const on = holding || now < lens.until;
  if (!on && lens.on < .001 && lens.zoom < .001) { lens.on = lens.zoom = 0; lens.v = {}; return; }
  const [x, y] = target(), still = calm.matches;
  if (still) { lens.x = x; lens.y = y; lens.on = +on; lens.zoom = 0; }
  else { spring('zoom', on ? Math.log(Math.max(1, 2.8 / eye.z)) : 0, 2.9, dt); spring('x', x, 6.5, dt); spring('y', y, 6.5, dt); spring('on', +on, 3.6, dt); }
  const w = on && lens.on > .6 && painter.wordAt([lens.x, lens.y]);
  if (w) tag(w.lang, lens.at, 92);
  if (!pick) $('tip').classList.toggle('on', !!w);
}
const target = () => { const [x, y] = painter.locate(...lens.at, view()); return [clamp(x, -.4, .4), clamp(y, -.5, .5)]; };
function pickSize(s) {                                     // enough to read it: about 17 CSS pixels tall
  const [, hh] = painter.half(), px = pick.w && ROW * s.zoom * art.clientHeight / 2 / hh;
  return Math.max(1.15, 17 / px);
}
function paint(now) {
  loop = requestAnimationFrame(paint);
  const dt = (now - clock) / 1000; clock = now;
  if (document.hidden || !visible || dt > 1) return;
  const step = Math.min(dt, .05);
  // a device that can't keep up gets a slightly softer picture instead of a stuttering one
  slow = dt > .03 ? slow + 1 : Math.max(0, slow - .5);
  if (slow > 25 && sharp > .5) { sharp = Math.max(.5, sharp - .2); slow = 0; size(); }

  if (t < Painter.END) t = Math.min(pixels ? Painter.END : 5.5, t + step);   // the photo must be read before it can form
  const ease2 = (v, to, sec) => calm.matches ? to : v < to ? Math.min(to, v + step / sec) : Math.max(to, v - step / sec);
  colour = ease2(colour, colourTo, .7);
  moveLens(now, step);
  render(now / 1000);
}
function render(time = 0) {
  const s = scene();
  painter.draw(s, { time, sway: calm.matches ? 0 : 1, colour: ease(0, 1, colour), lens: [lens.x, lens.y, LENS, lens.on], pick, pickSize: pick ? pickSize(s) : 1 });
  $('ending').style.opacity = s.end;
  $('hint').classList.toggle('on', done() && !touched && !pick && eye.z === 1);
}
function play() {
  t = calm.matches && pixels ? Painter.END : 0; eye.z = 1; eye.x = eye.y = 0;
  letGo(); lens.on = lens.zoom = 0; lens.v = {}; point(null);
}
function size() {
  const d = Math.min(2, devicePixelRatio || 1) * sharp, w = Math.max(2, Math.round(stage.clientWidth * d)), h = Math.max(2, Math.round(stage.clientHeight * d));
  if (art.width !== w || art.height !== h) { art.width = w; art.height = h; if (painter) render(); }
}

// Start the words at once; the photo is read in the worker while they gather
async function setPhoto(canvas) {
  job?.abort(); const me = job = new AbortController();
  source = canvas; pixels = null; play();
  try {
    const px = await preparePhoto(canvas, me.signal);
    if (me.signal.aborted) return;
    painter.setPhoto(px); pixels = px; job = null;
    if (calm.matches) t = Painter.END;
  } catch (e) { if (e.name !== 'AbortError') { console.error(e); fail('That photo couldn’t be read. Try another one.'); } }
}

/* ---------- touch and hold, pointing at words, pinch to look closer ---------- */

const fingers = new Map();
const spot = e => { const b = art.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };

function tag(text, at, lift) {                             // the language, just above the finger or pointer
  const tip = $('tip'), W = stage.clientWidth, x = at[0] * W, y = at[1] * stage.clientHeight;
  if (tip.textContent !== text) tip.textContent = text;
  const half = tip.offsetWidth / 2 + 6;
  tip.style.transform = `translate(${clamp(x, half, W - half)}px, ${y > lift + 12 ? y - lift : y + 34}px) translateX(-50%)`;
}
function point(at) {                                       // a mouse passing over; at: 0..1 on the stage, or null
  pick = at && done() && lens.on < .05 ? painter.wordAt(painter.locate(...at, view())) : null;
  if (pick) tag(pick.lang, at, 52);
  $('tip').classList.toggle('on', !!pick);
}
function press(at) {
  if (!done()) return;
  point(null); lens.at = at; holding = touched = true; lens.from = performance.now();
  if (lens.on < .02) [lens.x, lens.y] = target();
}
// stay a moment after letting go, so a quick click still gets to see the words
function release() { if (holding) { holding = false; const now = performance.now(); lens.until = Math.max(now + 800, lens.from + 2200); } }
function letGo() { holding = false; lens.until = 0; }
function look(factor, at, move = [0, 0]) {                 // zoom about a point, and slide
  if (!done()) return;
  const a = painter.locate(at[0] - move[0], at[1] - move[1], view());
  eye.z = clamp(eye.z * factor, 1, 8); if (eye.z < 1.02) eye.z = 1;
  const b = painter.locate(...at, view()); eye.x += a[0] - b[0]; eye.y += a[1] - b[1];
  point(null);
}
art.addEventListener('pointerdown', e => {
  if (e.button) return;
  const at = spot(e); fingers.set(e.pointerId, at); art.setPointerCapture(e.pointerId);
  if (fingers.size === 1) press(at); else letGo();
});
art.addEventListener('pointermove', e => {
  const at = spot(e), was = fingers.get(e.pointerId);
  if (!was) { if (e.pointerType !== 'touch') point(at); return; }
  const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
  if (other) {
    const r = art.clientHeight / art.clientWidth, gap = p => Math.max(.02, Math.hypot(p[0] - other[0], (p[1] - other[1]) * r));
    look(gap(at) / gap(was), [(at[0] + other[0]) / 2, (at[1] + other[1]) / 2], [(at[0] - was[0]) / 2, (at[1] - was[1]) / 2]);
  } else if (holding) lens.at = [clamp(at[0]), clamp(at[1])];
  fingers.set(e.pointerId, at);
});
function lift(e) { if (fingers.delete(e.pointerId)) release(); }
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) art.addEventListener(type, lift);
art.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') point(null); });
for (const type of ['contextmenu', 'dragstart', 'selectstart']) art.addEventListener(type, e => e.preventDefault());
art.addEventListener('wheel', e => {
  if (e.ctrlKey || e.metaKey) { e.preventDefault(); look(Math.exp(-e.deltaY * .01), spot(e)); }         // trackpad pinch
  else if (eye.z > 1) { e.preventDefault(); look(1, spot(e), [-e.deltaX / art.clientWidth, -e.deltaY / art.clientHeight]); }
}, { passive: false });
art.addEventListener('keydown', e => {
  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) press([.5, .45]); }
  else if (e.key === '+' || e.key === '=') look(1.25, [.5, .5]); else if (e.key === '-') look(.8, [.5, .5]);
});
art.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') release(); });
art.addEventListener('blur', () => { if (!fingers.size) release(); });
addEventListener('blur', () => { fingers.clear(); letGo(); point(null); });

/* ---------- choosing and framing a photo ---------- */

let crop = null;                                           // { src, x, y }
const frame = $('frame'), fx = frame.getContext('2d');
function fail(message) { $('error').textContent = message; }
function load(src) { return new Promise((yes, no) => { const i = new Image(); i.onload = () => yes(i); i.onerror = no; i.src = src; }); }

async function openPhoto(file) {
  if (!file) return;
  fail('');
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return fail('That file type isn’t supported. Choose a JPG, PNG or WebP photo.');
  if (file.size > MAX_MB * 1e6) return fail(`That photo is ${Math.round(file.size / 1e6)} MB. Choose one under ${MAX_MB} MB.`);
  const url = URL.createObjectURL(file);
  try {
    const img = await load(url), w = img.naturalWidth, h = img.naturalHeight;
    if (Math.min(w, h) < MIN_SIDE) return fail(`That photo is only ${w} × ${h} pixels. Choose one at least ${MIN_SIDE} pixels on each side.`);
    const k = Math.min(1, 2400 / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
    crop = { src: c, x: .5, y: h > w ? .4 : .5 }; $('zoom').value = 1;
    if (!$('crop').open) $('crop').showModal();
    const d = Math.min(2, devicePixelRatio || 1); frame.width = Math.round(frame.clientWidth * d); frame.height = Math.round(frame.width * 1.25);
    drawCrop();
  } catch { fail('That photo couldn’t be opened. Try another one, or a screenshot of it.'); }
  finally { URL.revokeObjectURL(url); }
}
function cropBox() {
  const { width: iw, height: ih } = crop.src, w = Math.min(iw, ih * .8) / $('zoom').value, h = w / .8;
  crop.x = clamp(crop.x, w / 2 / iw, 1 - w / 2 / iw); crop.y = clamp(crop.y, h / 2 / ih, 1 - h / 2 / ih);
  return [crop.x * iw - w / 2, crop.y * ih - h / 2, w, h];
}
function drawCrop() { fx.imageSmoothingQuality = 'high'; fx.drawImage(crop.src, ...cropBox(), 0, 0, frame.width, frame.height); }
function slide(dx, dy) { const [, , w, h] = cropBox(); crop.x -= dx * w / crop.src.width; crop.y -= dy * h / crop.src.height; drawCrop(); }
function zoomCrop(f) { $('zoom').value = $('zoom').value * f; drawCrop(); }

const grips = new Map(), grip = e => { const b = frame.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
frame.addEventListener('pointerdown', e => { if (!e.button) { frame.setPointerCapture(e.pointerId); grips.set(e.pointerId, grip(e)); } });
frame.addEventListener('pointermove', e => {
  const was = grips.get(e.pointerId); if (!was) return;
  const at = grip(e), other = [...grips].find(([id]) => id !== e.pointerId)?.[1];
  if (other) {
    const gap = p => Math.max(.02, Math.hypot(p[0] - other[0], (p[1] - other[1]) * 1.25));
    slide((at[0] - was[0]) / 2, (at[1] - was[1]) / 2); zoomCrop(gap(at) / gap(was));
  } else slide(at[0] - was[0], at[1] - was[1]);
  grips.set(e.pointerId, at);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) frame.addEventListener(type, e => grips.delete(e.pointerId));
frame.addEventListener('wheel', e => { e.preventDefault(); zoomCrop(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .002))); }, { passive: false });
frame.addEventListener('keydown', e => {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (d) { e.preventDefault(); slide(d[0] * .03, d[1] * .03); } else if (e.key === '+' || e.key === '=') zoomCrop(1.08); else if (e.key === '-') zoomCrop(1 / 1.08);
});
$('zoom').oninput = drawCrop;
$('cancel').onclick = () => $('crop').close();
$('crop').addEventListener('close', () => { crop = null; grips.clear(); });
$('use').onclick = () => {
  const c = document.createElement('canvas'); c.width = PW; c.height = PH;
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(crop.src, ...cropBox(), 0, 0, PW, PH);
  $('crop').close(); show('made'); setPhoto(c); music.play(true);
  stage.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
};
for (const b of document.querySelectorAll('[data-pick]')) b.onclick = () => $('file').click();
$('file').onchange = e => { openPhoto(e.target.files[0]); e.target.value = ''; };
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer?.files[0]) openPhoto(e.dataTransfer.files[0]); });

/* ---------- the panel ---------- */

function show(mode) {
  document.body.dataset.mode = mode; fail('');
  for (const s of document.querySelectorAll('[data-for]')) s.hidden = s.dataset.for !== mode;
}
const ending = () => $('ending').textContent = words();
$('words').oninput = ending;
for (const r of document.getElementsByName('style')) r.onchange = () => { colourTo = +r.value; };
$('again').onclick = $('again2').onclick = () => { play(); music.play(true); };
$('agree').onchange = () => fail('');

const canvasBlob = (c, type, q) => new Promise((yes, no) => c.toBlob(b => b ? yes(b) : no(Error('no image')), type, q));

function still(w, h) {                                     // the finished portrait at any size, drawn fresh from the letters
  const old = [art.width, art.height], out = document.createElement('canvas'), x = out.getContext('2d');
  art.width = w; art.height = h; out.width = w; out.height = h;
  painter.draw(painter.scene(Painter.END), { colour: colourTo });
  x.drawImage(art, 0, 0); [art.width, art.height] = old; render();
  x.fillStyle = '#f7ead8'; x.textAlign = 'center'; x.textBaseline = 'middle';
  let px = h * .044; const face = () => x.font = `italic 400 ${px}px Newsreader, Georgia, serif`;
  face(); px *= Math.min(1, w * .88 / x.measureText(words()).width); face(); x.fillText(words(), w / 2, h * .058);
  x.fillStyle = 'rgb(247 234 216 / .75)'; x.font = `500 ${h * .017}px Newsreader, Georgia, serif`; x.fillText(BRAND, w / 2, h * .972);
  return out;
}
async function busy(button, text, work) {
  const was = button.textContent; button.disabled = true; button.textContent = text;
  try { await work(); } finally { button.disabled = false; button.textContent = was; }
}
$('save').onclick = () => busy($('save'), 'Preparing…', async () => {
  fail('');
  if (!pixels) return fail('Your photo is still being read. Try again in a moment.');
  try {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(await canvasBlob(still(2400, 3000), 'image/png')), download: 'i-love-you.png' });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3e4);
  } catch (e) { console.error(e); fail('The image couldn’t be saved. Close other tabs to free some memory, then try again.'); }
});

/* Creating a short link uploads a small copy of the photo, the words and the style to the server
   and returns /g/<id>. Opening it loads the gift and builds the portrait on the recipient's screen. */
async function encodePhoto() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 320;
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(source, 0, 0, 256, 320);
  let blob;
  for (let q = .7; q > .1; q -= .1) {
    blob = await canvasBlob(c, 'image/webp', q);
    if (blob.type !== 'image/webp') blob = await canvasBlob(c, 'image/jpeg', q);                        // Safari
    if (blob.size < 6000) break;
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = ''; for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  const code = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${blob.type === 'image/webp' ? 'w' : 'j'}${code}`;
}
async function makeLink() {
  if (!source) throw new Error('Choose a photo first.');
  const photo = await encodePhoto();
  const res = await fetch('/api/gifts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ photo, colour: colourTo, words: words() }),
  });
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok || !data?.url) {
    throw new Error(data?.error || (res.status === 404
      ? 'Short-link storage isn’t running here. Open the deployed site to create a link.'
      : 'The link couldn’t be made. Try again.'));
  }
  return data.url;
}
// No payment provider is connected, so this charges nothing and says so. To sell links, take and
// verify the payment on a server (api/gifts/index.js) before saving the gift and returning the link.
$('get').onclick = () => busy($('get'), 'Creating link…', async () => {
  fail('');
  if (!$('agree').checked) { fail('Tick the box to agree first.'); return $('agree').focus(); }
  try { $('url').value = await makeLink(); }
  catch (e) { return fail(e.message || 'The link couldn’t be made. Try again.'); }
  $('link-note').textContent = 'Anyone with this short link can view the gift.' +
    (location.protocol === 'file:' || /^(localhost|127\.)/.test(location.hostname) ? ' This page is running on your computer, so the link only opens here until the site is online.' : '');
  $('link').showModal();
});
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('url').value); $('copy').textContent = 'Copied'; setTimeout(() => $('copy').textContent = 'Copy test link', 2000); }
  catch { $('url').select(); $('link-note').textContent = 'Copying is blocked here. The link is selected, so copy it from the box.'; }
};

/* ---------- starting and stopping ---------- */

async function backdrop() {                                // oversized phrases behind the page, drawn once per size
  const c = $('backdrop'), x = c.getContext('2d'), w = c.width = innerWidth, h = c.height = innerHeight, s = clamp(w / 9, 70, 150);
  x.fillStyle = '#f2b672'; x.font = `700 ${s}px ${TYPE_FACE}`; x.textBaseline = 'middle';
  for (let y = s * .4, k = 0; y < h + s; y += s * 1.2) for (let at = -(k * 137 % 400); at < w; k++) { const p = PHRASES[k * 7 % PHRASES.length][1]; x.fillText(p, at, y); at += x.measureText(p).width + s * .4; }
}
function toCanvas(img) { const c = document.createElement('canvas'); c.width = PW; c.height = PH; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, PW, PH); return c; }

async function openGift(code, wordsText, isColour) {
  if (!/^[wj][\w-]{100,80000}$/.test(code)) throw Error('bad link');
  const img = await load(`data:image/${code[0] === 'w' ? 'webp' : 'jpeg'};base64,${code.slice(1).replace(/-/g, '+').replace(/_/g, '/')}`);
  $('words').value = (wordsText || DEFAULT_WORDS).slice(0, 40);
  colour = colourTo = +Boolean(isColour);
  $('own').href = '/'; ending(); show('gift');
  // a gift can't make sound until it is touched, so the first touch or key starts the music
  const first = e => { removeEventListener('pointerup', first); removeEventListener('keydown', first); if (!music.on && !e.target.closest?.('button, a')) music.play(true); };
  addEventListener('pointerup', first); addEventListener('keydown', first);
  return setPhoto(toCanvas(img));
}

async function start() {
  const pathMatch = location.pathname.match(/^\/g\/([A-Za-z0-9_-]{6,16})\/?$/);
  const giftId = pathMatch?.[1] || new URLSearchParams(location.search).get('g');
  if (giftId) {
    try {
      const res = await fetch(`/api/gifts/${encodeURIComponent(giftId)}`);
      if (!res.ok) throw Error(res.status === 404 ? 'not found' : 'failed');
      const gift = await res.json();
      return await openGift(gift.photo, gift.words, gift.colour === 1);
    } catch {
      show('home'); fail('This gift link couldn’t be found. Ask them to send it again.');
    }
  } else {
    const link = new URLSearchParams(location.hash.slice(1)), code = link.get('p');
    if (code) {
      try {
        return await openGift(code, link.get('e'), link.get('c') === '1');
      } catch {
        show('home'); fail('This link is incomplete. Ask them to send it again.');
      }
    } else show('home');
  }
  ending(); setPhoto(toCanvas(await load(SAMPLE)));
}
addEventListener('hashchange', () => location.reload());

function wake() { if (painter && !loop) { clock = performance.now(); loop = requestAnimationFrame(paint); } }
function sleep() { cancelAnimationFrame(loop); loop = 0; }
art.addEventListener('webglcontextlost', e => { e.preventDefault(); sleep(); });
art.addEventListener('webglcontextrestored', () => { painter = new Painter(art); if (pixels) painter.setPhoto(pixels); wake(); });

(async () => {
  const all = PHRASES.map(p => p[1]).join('');
  await Promise.race([Promise.all([document.fonts.load(`700 88px ${TYPE_FACE}`, all), document.fonts.load('italic 400 40px Newsreader')]), new Promise(r => setTimeout(r, 4000))]).catch(() => {});
  backdrop(); addEventListener('resize', backdrop);
  try { painter = new Painter(art); }
  catch (e) { console.error(e); show('home'); for (const b of document.querySelectorAll('[data-pick]')) b.disabled = true; return fail('This browser can’t draw the portrait. Open this page in a current version of Chrome, Safari, Edge or Firefox.'); }
  const sized = new ResizeObserver(size), seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
  sized.observe(stage); seen.observe(stage); size();
  addEventListener('pagehide', e => { sleep(); job?.abort(); if (!e.persisted) { sized.disconnect(); seen.disconnect(); painter.dispose(); } });
  addEventListener('pageshow', e => { if (e.persisted) wake(); });
  await start(); wake();
  setTimeout(() => music.loop().catch(() => {}), 1500);     // have it ready before it is asked for
})();

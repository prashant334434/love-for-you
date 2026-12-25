'use strict';
/* Draws thousands of phrases as one instanced WebGL2 call. The shader decides, for every pixel of
   every letter, how thick and how bright it is from the photo beneath it.

   World units: the photo is .8 wide and 1 tall, centred on 0,0. y points up. */

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const glide = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * t * (t * (6 * t - 15) + 10); };

const TYPE_FACE = '"Source Serif 4", "Noto Serif", Georgia, serif';
const ROW = .0054, REACH_X = 1.2, REACH_Y = .68;           // line height, and how far the words extend
const EM = 88, CELL = 128, PAD = 14, SHEET = 2048;         // the sheet of phrases

const WORDS_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 corner;
layout(location=1) in vec4 box;    // centre, size
layout(location=2) in vec4 cut;    // where it is on the sheet
layout(location=3) in vec4 own;    // two random numbers, tilt, 1 for the first phrase
uniform vec2 uCam, uHalf; uniform float uZoom, uFill, uForm, uTime, uSway, uGrow; uniform vec4 uLens;   // lens: centre, radius, strength
out vec2 vCut, vAt; out float vX, vShow, vTurn, vNear; flat out vec4 vOwn;
void main() {
  float c = cos(own.z), s = sin(own.z);
  vec2 p = corner * box.zw * uGrow;
  p = vec2(p.x * c - p.y * s, p.x * s + p.y * c) + box.xy;
  p += uSway * .0007 * vec2(sin(uTime * .8 + box.y * 23. + own.x * 2.), cos(uTime * .65 + box.x * 19. + own.y * 2.));
  vAt = p;
  // under the finger the words swell, move apart to make room, and float
  vec2 away = box.xy - uLens.xy; vNear = uLens.w * exp(-1.4 * dot(away, away) / (uLens.z * uLens.z));
  p += vNear * (.6 * away + .8 * vNear * (p - box.xy) + uSway * box.w * .16 * vec2(sin(uTime * .9 + own.x * 6.28), cos(uTime * 1.1 + own.y * 6.28)));
  gl_Position = vec4((p - uCam) * uZoom / uHalf, 0., 1.);
  float far = length(box.xy * vec2(.8, 1.25));
  vShow = own.w > .5 ? 1. : smoothstep(0., 1., uFill * 2.6 - far * 1.1 - own.x * .5);
  vTurn = smoothstep(0., 1., uForm * 2.3 - own.y * .75 - min(far, .8) * .65);
  vCut = mix(cut.xy, cut.zw, vec2(corner.x + .5, .5 - corner.y));
  vX = corner.x + .5; vOwn = own;
  if (vShow <= 0.) gl_Position = vec4(3., 3., 3., 1.);
}`;
const WORDS_FS = `#version 300 es
precision highp float;
in vec2 vCut, vAt; in float vX, vShow, vTurn, vNear; flat in vec4 vOwn;
uniform sampler2D uSheet, uPhoto;
uniform float uBlur, uColour, uTyped, uCrisp, uPicked, uGain, uShade; uniform vec4 uHush;
out vec4 o;
void main() {
  vec2 type = texture(uSheet, vCut, -.6).rg;                        // regular letters, heavy letters
  type = mix(type, smoothstep(.25, .75, type), uCrisp);
  if (uPicked > .5) { o = vec4(vec3(1., .80, .47) * type.r, type.r); return; }

  // before: plain lamplit type, each phrase its own shade between ivory and copper
  vec3 plain = mix(vec3(1., .88, .70), vec3(.90, .47, .23), vOwn.y) * (.34 + .5 * vOwn.x) * type.r;
  if (vOwn.w > .5) plain = vec3(1., .92, .78) * type.r * smoothstep(uTyped + .02, uTyped - .06, vX);

  // after: the photo decides. It arrives blurred, as a silhouette, and sharpens into features
  vec2 uv = vec2(vAt.x / .8 + .5, .5 - vAt.y);
  vec4 ph = textureLod(uPhoto, uv, uBlur);
  float inside = step(abs(vAt.x), .4) * step(abs(vAt.y), .5), l = ph.a * inside;
  float ink = mix(type.r, type.g, smoothstep(.15, .95, l));         // brighter places carry heavier letters
  vec3 ivory = mix(vec3(.80, .36, .15), vec3(1., .90, .75), smoothstep(.06, .7, l));
  float top = max(ph.r, max(ph.g, ph.b));
  vec3 true_ = mix(vec3(dot(ph.rgb, vec3(.33))), ph.rgb, 1.35) / max(.25, top);
  vec3 made = mix(ivory, max(true_, 0.), uColour) * ink * l * uGain + vec3(.13, .072, .042) * type.r;

  // under the finger: the photo's own colours, glowing
  float halo = textureLod(uSheet, vCut, 3.5).g * smoothstep(0., .06, vX) * smoothstep(1., .94, vX);
  vec3 lit = clamp(mix(vec3(dot(ph.rgb, vec3(.33))), ph.rgb, 1.55) / max(.3, top), 0., 1.4) * (type.r * (.55 + .85 * l) + halo * (.08 + .3 * l)) * inside;
  made = mix(made, lit, smoothstep(0., .85, vNear));

  vec3 col = mix(plain, made, vTurn);
  col += vec3(1., .52, .22) * type.r * .5 * vTurn * (1. - vTurn) * 2.;   // a word glows as it changes
  col *= vShow * (1. - .8 * uShade * smoothstep(.49, .535, vAt.y));  // quiet behind the closing words
  float d = length(max(abs(vAt - uHush.xy) - uHush.zw, 0.)) / max(uHush.w, 1e-5);
  col *= mix(1., smoothstep(0., 1.3, d) * .92 + .08, step(1e-5, uHush.w));       // and around a phrase being pointed at
  o = vec4(col, max(col.r, max(col.g, col.b)));
}`;
function sheetOfPhrases() {
  const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), font = `700 ${EM}px ${TYPE_FACE}`;
  // leave out scripts this device has no font for, rather than printing empty boxes
  const t = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const look = ch => { t.clearRect(0, 0, 64, 64); t.font = `700 32px ${TYPE_FACE}`; t.fillText(ch, 8, 42); return t.getImageData(0, 0, 64, 64).data.join(); };
  const missing = look('\u{10fffe}');
  x.font = font;
  const words = PHRASES.filter(([, p]) => look([...p.replace(/[\s\p{M}]/gu, '')][1]) !== missing)
    .map(([lang, text]) => ({ lang, text, w: x.measureText(text).width })).filter(w => w.w + 2 * PAD < SHEET);
  let at = 0, row = 0;
  for (const w of words) { const need = Math.ceil(w.w) + 2 * PAD; if (at + need > SHEET) { at = 0; row++; } w.x = at; w.y = row * CELL; at += need; }
  c.width = SHEET; c.height = (row + 1) * CELL;
  const read = heavy => {
    x.clearRect(0, 0, c.width, c.height); x.font = font; x.fillStyle = x.strokeStyle = '#fff'; x.lineJoin = 'round'; x.lineWidth = 9;
    for (const w of words) { x.fillText(w.text, w.x + PAD, w.y + CELL * .7); if (heavy) x.strokeText(w.text, w.x + PAD, w.y + CELL * .7); }
    return x.getImageData(0, 0, c.width, c.height).data;
  };
  const thin = read(false), heavy = read(true), px = new Uint8Array(c.width * c.height * 2);
  for (let i = 0; i < px.length / 2; i++) { px[i * 2] = thin[i * 4 + 3]; px[i * 2 + 1] = heavy[i * 4 + 3]; }
  return { words, px, w: c.width, h: c.height };
}

function setWords(sheet) {
  let seed = 41; const rnd = () => { seed = Math.imul(seed ^ seed >>> 15, 2246822519) + 0x9e3779b9 | 0; return ((seed ^ seed >>> 13) >>> 0) / 4294967296; };
  const data = [], rows = []; let bag = [], inPhoto = 0;
  const next = () => { if (!bag.length) { bag = sheet.words.map((_, i) => i); for (let i = bag.length; i--;) { const j = rnd() * (i + 1) | 0;[bag[i], bag[j]] = [bag[j], bag[i]]; } } return sheet.words[bag.pop()]; };
  const first = sheet.words[0]; let firstWidth = 0;
  for (let y = REACH_Y; y > -REACH_Y;) {
    const middle = y > 0 && y - ROW * 1.1 <= 0, h = ROW * (middle ? 1 : mix(.84, 1.18, rnd())), row = { top: y, h, items: [] };
    const put = (word, x, dir, lead) => {
      const em = h * .92 * (lead ? 1 : mix(.88, 1.1, rnd())), w = word.w / EM * em, cx = x + dir * w / 2, cy = y - h / 2 + (lead ? 0 : (rnd() - .5) * h * .22);
      row.items.push({ x: cx, w, y: cy, lang: word.lang, i: data.length / 12 });
      data.push(cx, cy, (word.w + 2 * PAD) / EM * em, CELL / EM * em, word.x / sheet.w, word.y / sheet.h, (word.x + word.w + 2 * PAD) / sheet.w, (word.y + CELL) / sheet.h,
        rnd(), rnd(), lead ? 0 : (rnd() - .5) * .07, +!!lead);
      if (Math.abs(cx) < .4 && Math.abs(cy) < .5) inPhoto++;
      return w + h * mix(.12, .42, rnd());
    };
    let right = -REACH_X - rnd() * .03, left = null;
    if (middle) { firstWidth = put(first, 0, 0, true) && row.items[0].w; right = firstWidth / 2 + h * .3; left = -right; }
    while (right < REACH_X) right += put(next(), right, 1);
    while (left !== null && left > -REACH_X) left -= put(next(), left, -1);
    rows.push(row); y -= h;
  }
  const lead = rows.find(r => r.items[0].i !== undefined && data[r.items[0].i * 12 + 11] === 1).items[0];
  return { data: new Float32Array(data), count: data.length / 12, rows, inPhoto, first: { x: lead.x, y: lead.y, w: firstWidth } };
}

class Painter {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw Error('WebGL2 is not available');
    this.canvas = canvas; this.ready = false;
    const sheet = this.sheet = sheetOfPhrases(); this.set = setWords(sheet);
    this.languages = new Set(sheet.words.map(w => w.lang)).size;
    this.words = this.program(WORDS_VS, WORDS_FS);
    const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-.5, -.5, .5, -.5, -.5, .5, .5, .5]), gl.STATIC_DRAW);
    const layout = data => {
      const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      for (let k = 0; k < 3; k++) { gl.enableVertexAttribArray(k + 1); gl.vertexAttribPointer(k + 1, 4, gl.FLOAT, false, 48, k * 16); gl.vertexAttribDivisor(k + 1, 1); }
      return { vao, buf };
    };
    this.all = layout(this.set.data); this.one = layout(new Float32Array(12));
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.texture(0); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, sheet.w, sheet.h, 0, gl.RG, gl.UNSIGNED_BYTE, sheet.px); gl.generateMipmap(gl.TEXTURE_2D);
    sheet.px = null;
    this.photoTex = this.texture(1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); gl.generateMipmap(gl.TEXTURE_2D);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  texture(unit) {
    const { gl } = this, t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  program(vs, fs) {
    const { gl } = this, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw Error(gl.getProgramInfoLog(p) || gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s)).join());
    const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
    gl.useProgram(p); if (u.uSheet) gl.uniform1i(u.uSheet, 0); if (u.uPhoto) gl.uniform1i(u.uPhoto, 1);
    return { p, u };
  }
  setPhoto(px) {
    const { gl } = this; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.photoTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, PW, PH, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.generateMipmap(gl.TEXTURE_2D);
  }
  half(w = this.canvas.width, h = this.canvas.height) { const hh = Math.max(.6, .43 * h / w); return [hh * w / h, hh]; }

  // what the camera and the words are doing, `t` seconds in
  static END = 12;
  scene(t) {
    const { first } = this.set, [hw] = this.half(), pull = glide(1.5, 6.2, t), near = Math.max(1, hw * .8 / first.w);
    return { zoom: Math.exp(Math.log(near) * (1 - pull)), x: mix(first.x, 0, pull), y: mix(first.y, .024, pull),
      typed: ease(.2, 1.5, t) * 1.1, fill: ease(1.7, 6.4, t), form: clamp((t - 5.6) / 5.6), end: ease(10.8, 12, t) };
  }
  // where a point of the canvas (0..1, from the top left) is in the picture
  locate(px, py, s) { const [hw, hh] = this.half(); return [s.x + (px * 2 - 1) * hw / s.zoom, s.y + (1 - py * 2) * hh / s.zoom]; }
  wordAt([x, y]) {
    const row = this.set.rows.find(r => y <= r.top && y > r.top - r.h);
    let best = null, gap = ROW * .5;
    for (const w of row?.items ?? []) { const d = Math.abs(w.x - x) - w.w / 2; if (d < gap) { gap = d; best = w; } }
    return best;
  }
  draw(s, { time = 0, sway = 0, colour = 0, lens = [0, 0, 1, 0], pick = null, pickSize = 1 } = {}) {
    const { gl, canvas, set } = this, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, [hw, hh] = this.half();
    gl.viewport(0, 0, w, h); gl.clearColor(.047, .024, .016, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const { p, u } = this.words, pxPerUnit = h / 2 / hh * s.zoom, base = Math.max(0, Math.log2(PH / pxPerUnit));
    gl.useProgram(p);
    gl.uniform2f(u.uCam, s.x, s.y); gl.uniform2f(u.uHalf, hw, hh); gl.uniform1f(u.uZoom, s.zoom);
    gl.uniform1f(u.uFill, s.fill); gl.uniform1f(u.uForm, s.form); gl.uniform1f(u.uTyped, s.typed);
    gl.uniform1f(u.uTime, time); gl.uniform1f(u.uSway, sway); gl.uniform1f(u.uColour, colour); gl.uniform1f(u.uShade, s.end);
    gl.uniform1f(u.uBlur, base + 6.2 * (1 - ease(.3, 1, s.form)));
    gl.uniform1f(u.uCrisp, ease(1, 2.4, pxPerUnit * ROW / EM)); gl.uniform1f(u.uGain, mix(1.32, 1.05, ease(5, 22, pxPerUnit * ROW)));
    gl.uniform4f(u.uHush, pick?.x ?? 0, pick?.y ?? 0, pick ? pick.w / 2 * pickSize : 0, pick ? ROW * pickSize * .55 : 0);
    gl.uniform4f(u.uLens, ...lens); gl.uniform1f(u.uPicked, 0); gl.uniform1f(u.uGrow, 1);
    gl.bindVertexArray(this.all.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, set.count);
    if (pick) {
      gl.bindVertexArray(this.one.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.one.buf);
      const d = set.data.slice(pick.i * 12, pick.i * 12 + 12); d[10] = 0;
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, d);
      gl.uniform1f(u.uPicked, 1); gl.uniform1f(u.uGrow, pickSize); gl.uniform1f(u.uSway, 0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 1);
    }
  }
  dispose() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}

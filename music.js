'use strict';
/* A soft piano loop, composed here and rendered in the browser, so there is no audio file and no licence.
   To use your own track instead, make music.loop() return its decoded AudioBuffer. */
const music = {
  on: false, muted: false, ctx: null, voice: null, made: null,

  loop() { return this.made ??= this.render().catch(e => { this.made = null; throw e; }); },
  async render() {
    const RATE = 22050, BAR = 4, LONG = 8 * BAR, TAIL = 7;       // nothing here is above 4 kHz
    const c = new OfflineAudioContext(2, (LONG + TAIL) * RATE, RATE);
    const room = c.createConvolver(), wet = c.createGain(), dry = c.createGain(), air = c.createBuffer(2, 3 * RATE, RATE);
    for (const ch of [0, 1]) { const d = air.getChannelData(ch); for (let i = 0, low = 0; i < d.length; i++) { low += .25 * (Math.random() * 2 - 1 - low); d[i] = low * (1 - i / d.length) ** 3; } }
    room.buffer = air; wet.gain.value = .5; dry.connect(c.destination); dry.connect(room).connect(wet).connect(c.destination);
    const tone = (hz, at, loud, attack, fall, side) => {
      const o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); o.frequency.value = hz; p.pan.value = side;
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(loud, at + attack); g.gain.setTargetAtTime(0, at + attack, fall);
      o.connect(g).connect(p).connect(dry); o.start(at); o.stop(at + attack + fall * 7);
    };
    const hz = n => 440 * 2 ** ((n - 69) / 12);
    const piano = (n, at, loud) => [1, .32, .12, .05].forEach((k, i) => tone(hz(n) * (i + 1) * (1 + i * i * .0003), at, loud * k, .012, 1.1 / (i + 1), (n - 66) / 40));
    const chords = [[38, 57, 62, 66], [35, 54, 62, 66], [43, 59, 62, 66], [45, 57, 61, 64], [38, 57, 62, 66], [42, 57, 61, 66], [43, 59, 62, 67], [45, 57, 62, 64]];
    const tune = [[0, 78], [2.5, 76], [4, 74], [7, 73], [8, 74], [10, 71], [12, 69], [16, 78], [18.5, 81], [20, 78], [23, 76], [24, 74], [26, 76], [28, 73], [30, 69]];
    chords.forEach((ch, b) => {
      const at = b * BAR; piano(ch[0], at, .2);
      [1, 2, 3, 2, 1, 2, 3].forEach((k, i) => piano(ch[k], at + .5 + i * .5, .075 + .015 * (i % 2)));
      for (const n of ch.slice(1)) for (const d of [.998, 1.002]) tone(hz(n) * d, at, .012, 1.6, 1.2, (d - 1) * 300);   // a quiet breath under it
    });
    for (const [t, n] of tune) piano(n, t, .15);
    const all = await c.startRendering(), out = new AudioBuffer({ length: LONG * RATE, numberOfChannels: 2, sampleRate: RATE });
    let top = 0; const half = [0, 1].map(ch => {                         // the last echoes are laid over the start, so it loops cleanly
      const d = all.getChannelData(ch), n = LONG * RATE; for (let i = n; i < d.length; i++) d[i - n] += d[i]; return d.subarray(0, n);
    });
    for (const d of half) for (const v of d) top = Math.max(top, Math.abs(v));
    half.forEach((d, ch) => { const to = out.getChannelData(ch); for (let i = 0; i < to.length; i++) to[i] = d[i] / top * .6; });
    return out;
  },

  // call from a click or tap: browsers keep a page silent until then
  async play() {
    if (this.muted) return;
    this.stop(); this.on = true; this.show();
    const me = this.turn = {};
    try {
      this.ctx ??= new AudioContext(); this.ctx.resume();
      const buffer = await this.loop(); if (this.turn !== me || !this.on) return;
      const src = this.ctx.createBufferSource(), gain = this.ctx.createGain(), now = this.ctx.currentTime;
      src.buffer = buffer; src.loop = true; gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(.8, now + 1.2);
      src.connect(gain).connect(this.ctx.destination); src.start(); this.voice = { src, gain };
    } catch (e) { console.error(e); this.on = false; this.show(); }     // the portrait works without it
  },
  stop() {
    this.on = false; this.show(); if (!this.voice) return;
    const { src, gain } = this.voice, now = this.ctx.currentTime; this.voice = null;
    gain.gain.cancelScheduledValues(now); gain.gain.setTargetAtTime(0, now, .15); src.stop(now + 1);
  },
  show() { const b = document.getElementById('sound'); b.setAttribute('aria-pressed', this.on); b.title = this.on ? 'Turn music off' : 'Turn music on'; },
};
document.getElementById('sound').onclick = () => { music.muted = music.on; music.on ? music.stop() : music.play(); };
document.addEventListener('visibilitychange', () => { if (music.ctx) document.hidden ? music.ctx.suspend() : music.ctx.resume(); });

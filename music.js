'use strict';
/* Background music: streams your MP3 starting from 40 seconds, looping back to 40s when it ends. */
const music = {
  src: encodeURI('/Tum Se Tum Tak(KoshalWorld.Com).mp3'),
  startAt: 40,
  targetVolume: 0.8,
  on: false,
  muted: false,
  audio: null,
  fade: 0,
  turn: 0,
  pausedByTab: false,

  ensure() {
    if (this.audio) return this.audio;
    const a = new Audio();
    a.preload = 'auto';
    a.src = this.src;
    a.volume = 0;
    a.addEventListener('ended', () => {
      if (!this.on || this.muted) return;
      a.currentTime = this.targetTime(a);
      a.play().catch(e => { console.error(e); this.on = false; this.show(); });
    });
    this.audio = a;
    return a;
  },

  targetTime(a) {
    return Number.isFinite(a.duration) && a.duration > 0
      ? Math.min(this.startAt, Math.max(0, a.duration - 0.1))
      : this.startAt;
  },

  // Preloads audio so playback starts promptly when the photo begins playing.
  loop() {
    this.ensure();
    return Promise.resolve();
  },

  ramp(to, ms, onDone) {
    cancelAnimationFrame(this.fade);
    const a = this.audio;
    if (!a) return onDone?.();
    const from = a.volume, start = performance.now();
    const step = now => {
      const p = Math.min(1, (now - start) / ms);
      try { a.volume = from + (to - from) * p; } catch {}
      if (p < 1) this.fade = requestAnimationFrame(step);
      else { this.fade = 0; onDone?.(); }
    };
    this.fade = requestAnimationFrame(step);
  },

  // Call from a click or tap: browsers keep a page silent until then.
  // Pass restart = true to jump back to 40 seconds.
  async play(restart = false) {
    if (this.muted) return;
    const me = ++this.turn;
    const a = this.ensure();
    const needSeek = restart || a.currentTime < this.startAt;
    this.on = true;
    this.pausedByTab = false;
    this.show();
    cancelAnimationFrame(this.fade);
    try { a.volume = 0; } catch {}

    const fadeIn = () => {
      if (this.turn === me && this.on && !a.paused) this.ramp(this.targetVolume, 1200);
    };

    const seekAndFade = () => {
      if (this.turn !== me || !this.on) return;
      const target = this.targetTime(a);
      if (Math.abs(a.currentTime - target) < 0.5) { fadeIn(); return; }
      const onSeeked = () => { if (this.turn === me && this.on) fadeIn(); };
      a.addEventListener('seeked', onSeeked, { once: true });
      try { a.currentTime = target; } catch { a.removeEventListener('seeked', onSeeked); onSeeked(); }
    };

    if (needSeek && a.readyState >= 1) {
      try { a.currentTime = this.targetTime(a); } catch {}
    }

    try {
      // Start synchronously within the user gesture so Safari/iOS allows playback.
      await a.play();
      if (this.turn !== me || !this.on) { a.pause(); return; }
      if (!needSeek) fadeIn();
      else if (a.readyState >= 1) seekAndFade();
      else a.addEventListener('loadedmetadata', seekAndFade, { once: true });
    } catch (e) {
      if (this.turn !== me) return;
      console.error(e);
      this.on = false;
      this.show();
    }
  },

  stop() {
    const me = ++this.turn;
    this.on = false;
    this.pausedByTab = false;
    this.show();
    const a = this.audio;
    if (!a) return;
    this.ramp(0, 250, () => {
      if (this.turn === me && !this.on) a.pause();
    });
  },

  show() {
    const b = document.getElementById('sound');
    if (!b) return;
    b.setAttribute('aria-pressed', this.on);
    b.title = this.on ? 'Turn music off' : 'Turn music on';
  },
};

document.getElementById('sound').onclick = () => { music.muted = music.on; music.on ? music.stop() : music.play(); };
document.addEventListener('visibilitychange', () => {
  const a = music.audio;
  if (!a) return;
  if (document.hidden) {
    if (music.on && !a.paused) { music.pausedByTab = true; a.pause(); }
  } else if (music.pausedByTab && music.on && !music.muted) {
    music.pausedByTab = false;
    a.play().catch(() => {});
  }
});

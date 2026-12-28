// Real recordings, played softly. src/sounds/README.md says where they came from. Browsers only allow sound after a tap.
const EFFECTS = Object.fromEntries(Object.entries(import.meta.glob('./sounds/*.mp3', { eager: true, query: '?url', import: 'default' })).map(([path, url]) => [path.split('/').pop().replace('.mp3', ''), url]));

export class Sound {
  ctx = null;
  muted = false;
  clips = {};

  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? window.webkitAudioContext;
      if (!Ctx) return;
      const c = (this.ctx = new Ctx());
      this.out = c.createGain();
      this.out.gain.value = this.muted ? 0 : 0.8;
      this.out.connect(c.createDynamicsCompressor()).connect(c.destination);
      Promise.all(Object.entries(EFFECTS).map(async ([name, url]) => {
        try { this.clips[name] = await c.decodeAudioData(await (await fetch(url)).arrayBuffer()); } catch (err) { console.warn('Sound could not be loaded', name, err); }
      })).then(() => { this.wind = this.#loop('wind', 1, 'highpass', 60); this.snow = this.#loop('wind', 2.6, 'highpass', 1500); this.roar = this.#loop('wind', 0.42, 'lowpass', 420); });
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
  #loop(name, rate, type, frequency) {
    if (!this.clips[name]) return null;
    const n = this.ctx.createBufferSource();
    const f = new BiquadFilterNode(this.ctx, { type, frequency });
    const g = this.ctx.createGain();
    g.gain.value = 0;
    n.buffer = this.clips[name];
    n.playbackRate.value = rate;
    n.loop = true;
    n.loopStart = 0.2;
    n.loopEnd = 4.2;
    n.connect(f).connect(g).connect(this.out);
    n.start();
    return g;
  }
  /** Wind for speed, a hiss while the tray touches snow, and a roar when the avalanche is near. Each from 0 to 1. */
  ride(speed, snow, roar) { for (const [g, v] of [[this.wind, 0.08 + speed * 0.2], [this.snow, snow * 0.35], [this.roar, roar * 1.6]]) g?.gain.setTargetAtTime(v, this.ctx.currentTime, 0.07); }
  setMuted(m) { this.muted = m; if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.02); }
  play(name, gain = 1, rate = 1, wait = 0, wander = 0.05) {
    const buffer = this.clips[name];
    if (!buffer) return;
    const n = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    n.buffer = buffer;
    n.playbackRate.value = rate * (1 - wander + Math.random() * wander * 2);
    g.gain.value = gain;
    n.connect(g).connect(this.out);
    n.start(this.ctx.currentTime + wait);
  }
}

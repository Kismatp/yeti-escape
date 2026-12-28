// The rules, with no drawing or sound. Distances are metres down the slope, times are seconds.
// Three tracks; x is sideways, z is height above the snow.
// The leaderboard server replays rides with this same file, so it must give the same answer in every browser:
// fixed steps, its own dice, and only + - * / on the way (Math.sin and Math.exp may differ in the last digit).
export const STEP = 1 / 60;
const EASE = 0.22; // share of the way to the next track covered in one step
export const ACTS = ['left', 'right', 'up', 'down'];
export const LANE = 2.5; // between tracks
export const LENGTH = 760; // to the cave
export const BABIES = 5;
export const HATS = 8; // kinds of hat
export const PITCH = 0.3; // how much each hat adds to the tower
/** How far behind the avalanche settles: closer on every slope, until one mistake is enough. */
export const lead = (slope) => Math.max(5, 13 - 1.25 * (slope - 1));
const GRAVITY = 30;
const HOP = 11; // about 0.7 s in the air
const BOUNCE = 17; // off a tent: about 1.1 s
const DUCK = 0.65;
const EARLY = 0.2; // a swipe made this long before landing still counts

/** Speed at a point of the slope when nothing goes wrong. */
export const pace = (y, slope = 1) => (13 + 7 * Math.min(1, Math.max(0, y) / 620)) * Math.min(1.4, 1 + 0.07 * (slope - 1));
/** How many hats pass under a rope at this height. */
export const fit = (high, duck) => Math.max(0, Math.floor((high - (duck ? 1.6 : 2.9)) / PITCH + 0.001));
/** Whether tracks a to b cover this place. Forgiving at the edges. */
export const covers = (it, x) => x > (it.a - 0.5) * LANE + 0.35 && x < (it.b + 0.5) * LANE - 0.35;

/** Dice that always fall the same way for the same number. */
export function dice(n) { let a = n | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export class Run {
  constructor({ seed = 1, slope = 1 } = {}) {
    this.random = dice(Math.imul(seed, 0x9e3779b1) + slope * 7919);
    this.slope = slope;
    this.tick = 0;
    this.log = []; // every swipe: step number * 4 + which
    this.rival = null; // a tourist on a sledge, riding beside him
    this.y = 0;
    this.v = 0;
    this.lane = 0;
    this.x = 0;
    this.z = 0;
    this.vz = 0;
    this.air = false;
    this.ducking = 0;
    this.grip = 0.35; // share of full speed; a hit costs some
    this.safe = 0; // seconds left in which nothing can hit him
    this.want = null; // a swipe waiting for him to land
    this.hats = []; // kinds of hat, bottom first
    this.stolen = 0;
    this.behind = lead(slope); // the avalanche
    this.over = false;
    this.home = false;
    this.id = 0;
    this.items = [];
    this.events = [];
    this.#lay();
  }
  #tell(type, more) { this.events.push({ type, ...more }); }

  // ---- swipes ----
  act(name) {
    if (this.over || this.home) return;
    this.log.push(this.tick * 4 + ACTS.indexOf(name));
    if (name === 'left') this.move(-1); else if (name === 'right') this.move(1); else if (name === 'up') this.jump(); else this.duck();
  }
  move(d) {
    const to = Math.max(-1, Math.min(1, this.lane + d));
    if (to === this.lane || this.over || this.home) return;
    this.lane = to;
    this.#tell('lane', { d });
  }
  jump() {
    if (this.over || this.home) return;
    if (this.air) { this.want = { do: 'jump', t: EARLY }; return; }
    this.air = true;
    this.vz = HOP;
    this.ducking = 0;
    this.#tell('jump');
  }
  duck() {
    if (this.over || this.home) return;
    if (this.air) { this.vz = Math.min(this.vz, -18); this.want = { do: 'duck', t: 0.5 }; return; } // straight back down
    this.ducking = DUCK;
    this.#tell('duck');
  }

  get t() { return this.tick * STEP; }
  step() {
    if (this.over || this.home) return;
    const dt = STEP;
    this.tick++;
    this.grip = Math.min(1, this.grip + dt * 0.55);
    this.safe = Math.max(0, this.safe - dt);
    this.ducking = Math.max(0, this.ducking - dt);
    this.v = pace(this.y, this.slope) * this.grip;
    const from = this.y;
    this.y += this.v * dt;
    this.x += (this.lane * LANE - this.x) * EASE;
    if (this.want && (this.want.t -= dt) < 0) this.want = null;
    if (this.air) {
      this.z += this.vz * dt - (GRAVITY / 2) * dt * dt;
      this.vz -= GRAVITY * dt;
      if (this.z <= 0) {
        this.#tell('land', { hard: -this.vz });
        this.z = this.vz = 0;
        this.air = false;
        const next = this.want?.do;
        this.want = null;
        if (next) this[next]();
      }
    }
    this.behind = Math.min(lead(this.slope), this.behind + dt * 0.4);
    for (const it of this.items) {
      if (it.y > this.y) break;
      if (it.done || it.y + (it.long ?? 0) < from) continue;
      this.#meet(it);
      if (this.over) return;
    }
    if (this.rival) this.#duel();
    while (this.items.length && this.items[0].y < this.y - 26) this.items.shift();
    if (this.y >= LENGTH) { this.home = true; this.#tell('home', { hats: this.hats.length }); }
  }
  #meet(it) {
    const { x, z } = this;
    switch (it.kind) {
      case 'tourist':
        it.done = true;
        if (Math.abs(x - it.x) < 1.75 && z < 2) this.#take(it, Math.sign(it.x - x) || 1);
        break;
      case 'air':
        it.done = true;
        if (Math.abs(x - it.x) < 1.6 && Math.abs(z - it.z) < 1.7) this.#take(it, 1);
        break;
      case 'tent':
        it.done = true;
        if (covers(it, x) && z < 1.5) { this.air = true; this.vz = BOUNCE; this.z = Math.max(z, 0.1); this.ducking = 0; this.want = null; this.#tell('bounce', { id: it.id }); }
        break;
      case 'rope': {
        it.done = true;
        const n = this.hats.length;
        const room = fit(it.high - z, this.ducking > 0);
        if (n > room && covers(it, x)) { this.hats.length = room; this.#tell('rope', { id: it.id, gone: n - room }); }
        break;
      }
      case 'rival': it.done = true; this.rival = { x: (this.lane ? 0 : it.side) * LANE, t: 0, wait: 0, reach: 1.3, got: [], hat: it.hat, lane: this.lane ? 0 : it.side }; this.#tell('rival'); break;
      case 'ball': it.done = true; if (covers(it, x) && z < 1.2) this.#hit(it); break;
      case 'rock': it.done = true; if (covers(it, x) && z < 2.2) this.#hit(it); break;
      case 'log': it.done = true; if (covers(it, x) && z < 0.55) this.#hit(it); break;
      case 'gap': if (z <= 0) { it.done = true; this.#hit(it); } break;
    }
  }
  /** He rides beside the yeti and picks hats off the top. Swiping into him knocks him over and wins everything back. */
  #duel() {
    const r = this.rival;
    r.t += STEP;
    if (Math.abs(r.lane - this.lane) === 2) { if ((r.wait += STEP) > 0.45) { r.lane = 0; r.wait = 0; } } else r.wait = 0;
    r.x += (r.lane * LANE - r.x) * 0.12;
    if (r.t > 0.4 && Math.abs(this.x - r.x) < 1.3 && this.z < 1.3) {
      this.rival = null;
      this.#tell('bump', { side: r.x > this.x ? 1 : -1, x: r.x, got: r.got.length });
      for (const hat of [...r.got, r.hat]) this.#take({ id: -1, hat }, 1);
      return;
    }
    if (Math.abs(r.lane - this.lane) === 1 && Math.abs(this.x - r.x) < 3.2 && this.hats.length && (r.reach -= STEP) < 0) {
      r.reach = 0.85;
      r.got.push(this.hats.pop());
      this.#tell('snatch', { hat: r.got.at(-1) });
    }
    if (r.t > 4.4) { this.rival = null; this.#tell('away', { got: r.got.length, x: r.x }); }
  }
  #take(it, side) { this.hats.push(it.hat); this.stolen++; it.taken = true; this.#tell('hat', { id: it.id, hat: it.hat, side, n: this.hats.length }); }
  #hit(it) {
    if (this.safe) return;
    const n = this.hats.length;
    const gone = Math.min(n, Math.max(2, Math.ceil(n * 0.4)));
    this.hats.length = n - gone;
    this.behind -= n ? 5.5 : 9; // hats soften the blow
    this.grip = 0.5;
    this.safe = 1;
    this.#tell('hit', { id: it.id, kind: it.kind, gone });
    if (this.behind <= 0) { this.behind = 0; this.over = true; this.#tell('over', { kind: it.kind }); }
  }

  /** Builds the slope from short scenes, each asking for one swipe or offering one choice. */
  #lay() {
    const r = this.random;
    const { slope } = this;
    const fast = (y) => pace(y, slope);
    const pick = (l) => l[Math.floor(r() * l.length)];
    const add = (kind, y, more) => this.items.push({ id: ++this.id, kind, y, ...more });
    const hat = () => Math.floor(r() * HATS);
    const rock = (y, lane) => add('rock', y, { a: lane, b: lane });
    /** A tour group beside this track. In the middle track they stand on alternate sides. */
    const group = (y, lane, n, side = pick([-1, 1])) => { for (let i = 0; i < n; i++) add('tourist', y + i * 4.2, { x: (lane + 0.5 * (i % 2 ? -side : side)) * LANE, hat: hat() }); return n * 4.2; };
    const flags = (y) => [3.4, 3.8, 4.4][Math.min(2, Math.floor((y / LENGTH) * 3))];
    const scenes = {
      slalom: (y) => { const a = pick([-1, 0, 1]); const b = a ? 0 : pick([-1, 1]); rock(y, a); rock(y + fast(y) * 0.85, b); return fast(y) * 0.85; },
      door: (y) => { const open = pick([-1, 0, 1]); for (const l of [-1, 0, 1]) if (l !== open) rock(y, l); return 2 + group(y + 5, open, 1); },
      tour: (y) => { const l = pick([-1, 0, 1]); rock(y, l ? 0 : pick([-1, 1])); return group(y, l, 2); },
      logs: (y) => { add('log', y, { a: -1, b: 1 }); return 6 + group(y + 9, pick([-1, 0, 1]), 1); },
      gap: (y) => { add('gap', y, { a: -1, b: 1, long: 3 }); return 6 + group(y + 12, pick([-1, 0, 1]), 1); },
      // Tourists stand by the rope; the empty track has no hats but keeps yours.
      rope: (y) => { const s = pick([-1, 1]); const [a, b] = s < 0 ? [-1, 0] : [0, 1]; const n = group(y, s, 2, s); add('rope', y + n + 3, { a, b, high: flags(y) }); return n + 3; },
      tent: (y) => { const l = pick([-1, 0, 1]); add('tent', y, { a: l, b: l }); for (const o of [-1, 0, 1]) if (o !== l && r() < 0.7) rock(y + 1, o); const v = fast(y); for (const t of [0.3, 0.52, 0.74]) add('air', y + v * t, { x: l * LANE, z: BOUNCE * t - (GRAVITY / 2) * t * t, hat: hat() }); return v * 1.15; },
      weave: (y) => { const s = pick([-1, 1]); let u = y; for (const l of [s, 0, -s]) { group(u, l, 1, l || 1); u += fast(y) * 0.6; } rock(y + fast(y) * 0.6, s); rock(u + 1, 0); return u - y; },
    };
    if (slope > 1) scenes.rival = (y) => { const long = fast(y) * 4.6; add('rival', y, { side: pick([-1, 1]), hat: hat() }); group(y + long * 0.4, 0, 1); group(y + long * 0.75, 0, 1); return long; };
    // A snowball rolls in from the side and is on this track just as he gets there.
    if (slope > 2) scenes.balls = (y) => { let u = y; for (let i = 0; i < 2; i++, u += fast(y) * 0.9) { const l = pick([-1, 0, 1]); add('ball', u, { a: l, b: l, from: pick([-1, 1]) }); } return u - y + group(u, pick([-1, 0, 1]), 1); };
    // The first stretch shows one new thing at a time.
    let y = 24;
    if (slope === 1) {
    group(20, 0, 2, 1);
    group(44, -1, 2, -1); rock(46, 0);
    add('log', 76, { a: -1, b: 1 });
    group(88, 0, 2, 1);
    group(112, 1, 2, 1); add('rope', 124, { a: 0, b: 1, high: 3.2 }); rock(124, -1);
    add('tent', 150, { a: 0, b: 0 }); rock(151, -1); rock(151, 1);
    { const v = fast(150); for (const t of [0.3, 0.52, 0.74]) add('air', 150 + v * t, { x: 0, z: BOUNCE * t - (GRAVITY / 2) * t * t, hat: hat() }); }
    y = 190;
    } else y += group(y, 0, 2, 1) + 12;
    let bag = [];
    let last = '';
    while (y < LENGTH - 100 - slope * 6) {
      if (!bag.length) { bag = Object.keys(scenes); for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; } if (!last && slope < 4) { const fresh = ['', '', 'rival', 'balls'][slope]; if (fresh) bag = [fresh, ...bag.filter((b) => b !== fresh)]; } } // the new thing comes first
      if (bag[0] === last) bag.push(bag.shift());
      last = bag.shift();
      y += scenes[last](y);
      y += fast(y) * (1.25 - 0.4 * (y / LENGTH) - Math.min(0.35, 0.06 * (slope - 1)));
    }
    group(LENGTH - 38, 0, 2, 1); // one last gift before the cave
    this.items.sort((a, b) => a.y - b.y);
  }
}

/** Rides every slope again from the swipes alone. Gives the hats brought home, or null if it does not add up. */
export function replay(seed, logs) {
  let hats = 0;
  for (let i = 0; i < logs.length; i++) {
    const run = new Run({ seed, slope: i + 1 });
    const log = logs[i];
    let k = 0;
    while (!run.over && !run.home) {
      while (k < log.length && log[k] >> 2 === run.tick) run.act(ACTS[log[k++] & 3]);
      run.step();
      run.events.length = 0;
      if (run.tick > 7200) return null;
    }
    if (!run.home || k < log.length) return null;
    hats += run.hats.length;
  }
  return { hats, slopes: logs.length };
}

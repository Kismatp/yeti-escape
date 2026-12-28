import test from 'node:test';
import assert from 'node:assert/strict';
import { Run, LANE, LENGTH, HATS, PITCH, STEP, fit, covers, pace, replay } from '../src/sim.js';
import { slide, journey, PLAYERS } from './walker.js';

/** A slope with only these things on it, ridden at full speed. */
function slope(...items) {
  const s = new Run();
  s.items = items.map((it, i) => ({ id: i + 1, ...it }));
  s.grip = 1;
  return s;
}
const ride = (s, to) => { while (s.y < to && !s.over && !s.home) s.step(); return s; };
const types = (s) => s.events.map((e) => e.type);
const all = { a: -1, b: 1 };

test('a swipe moves one track, and never off the edge', () => {
  const s = slope();
  s.move(1); s.move(1); s.move(1);
  ride(s, 10);
  assert.equal(s.lane, 1);
  assert.ok(Math.abs(s.x - LANE) < 0.05);
});
test('passing beside a tourist takes the hat, passing far away does not', () => {
  const near = ride(slope({ kind: 'tourist', y: 5, x: LANE / 2, hat: 3 }), 6);
  assert.deepEqual(near.hats, [3]);
  assert.equal(ride(slope({ kind: 'tourist', y: 5, x: -LANE * 1.5, hat: 3 }), 6).hats.length, 0);
});
test('logs and cracks are jumped, rocks are not', () => {
  const over = (it) => { const s = slope(it); ride(s, it.y - 3); s.jump(); return types(ride(s, it.y + 8)).includes('hit'); };
  assert.ok(!over({ kind: 'log', y: 12, ...all }));
  assert.ok(!over({ kind: 'gap', y: 12, long: 3, ...all }));
  assert.ok(over({ kind: 'rock', y: 12, ...all }));
});
test('a hit costs hats and lets the avalanche closer; hits in a row end the ride', () => {
  const s = slope({ kind: 'rock', y: 5, a: 0, b: 0 }, { kind: 'rock', y: 30, a: 0, b: 0 });
  s.hats = Array(10).fill(0);
  const far = s.behind;
  ride(s, 6);
  assert.equal(s.hats.length, 6);
  assert.ok(s.behind < far - 4);
  const bare = slope({ kind: 'rock', y: 5, a: 0, b: 0 }, { kind: 'rock', y: 30, a: 0, b: 0 });
  ride(bare, 40);
  assert.ok(bare.over);
});
test('flags take only the hats above them, and ducking saves more', () => {
  const pass = (duck) => { const s = slope({ kind: 'rope', y: 9, high: 4.4, a: 0, b: 1 }); s.hats = Array(12).fill(1); ride(s, 6); if (duck) s.duck(); return ride(s, 10).hats.length; };
  assert.equal(pass(false), fit(4.4, false));
  assert.equal(pass(true), fit(4.4, true));
  assert.ok(fit(4.4, true) > fit(4.4, false) + 1 / PITCH);
  const round = slope({ kind: 'rope', y: 9, high: 3.4, a: 0, b: 1 });
  round.hats = Array(12).fill(1);
  round.move(-1);
  assert.equal(ride(round, 10).hats.length, 12);
});
test('a tent throws him over the hats above it', () => {
  const v = pace(5);
  const s = slope({ kind: 'tent', y: 5, a: 0, b: 0 }, { kind: 'air', y: 5 + v * 0.52, x: 0, z: 17 * 0.52 - 15 * 0.52 ** 2, hat: 2 });
  ride(s, 5 + v * 0.6);
  assert.ok(types(s).includes('bounce'));
  assert.deepEqual(s.hats, [2]);
});
test('a swipe just before landing still counts, and down cuts a jump short', () => {
  const s = slope();
  s.jump();
  while (!(s.vz < 0 && s.z < 0.8)) s.step();
  s.jump();
  while (types(s).filter((t) => t === 'land').length < 1) s.step();
  assert.ok(s.air);
  const d = slope();
  d.jump(); for (let i = 0; i < 6; i++) d.step(); d.duck();
  for (let i = 0; i < 20; i++) d.step();
  assert.ok(!d.air && d.ducking > 0);
});
test('the first hat comes within three seconds without touching anything', () => {
  const s = new Run({ seed: 3 });
  while (!s.hats.length) s.step();
  assert.ok(s.t < 3, `${s.t}`);
});
test('everything fits on the slope and can be drawn', () => {
  for (let i = 0; i < 80; i++) for (const it of new Run({ seed: i, slope: 1 + (i % 9) }).items) {
    assert.ok(it.y > 15 && it.y < LENGTH - 20, `${it.kind} at ${it.y}`);
    if (it.hat !== undefined) assert.ok(it.hat >= 0 && it.hat < HATS);
    if (it.kind === 'tourist') assert.ok(Math.abs(it.x) <= LANE * 1.5);
  }
});
test('every slope can be ridden without a single hit', () => {
  // Tries every track at each step and keeps the ones that survive, moving at most one track per 0.2 s.
  for (let i = 0; i < 400; i++) {
    const slope = 1 + (i % 10);
    const s = new Run({ seed: i, slope });
    let open = new Set([0]);
    let y = 0;
    const tents = s.items.filter((it) => it.kind === 'tent');
    while (y < LENGTH) {
      const next = y + pace(y, slope) * 0.2;
      const rocks = s.items.filter((it) => (it.kind === 'rock' || it.kind === 'ball') && it.y >= y - 1 && it.y < next + 1);
      const free = (l) => !rocks.some((it) => covers(it, l * LANE)) || tents.some((t) => covers(t, l * LANE) && t.y <= next && t.y > y - 20);
      const to = new Set();
      for (const l of open) for (const d of [0, -1, 1]) if (Math.abs(l + d) <= 1 && free(l + d) && (!d || free(l))) to.add(l + d);
      assert.ok(to.size, `seed ${i}, slope ${slope} is shut at ${Math.round(y)} m`);
      open = to;
      y = next;
    }
  }
});
test('a sledge rider steals hats, and swiping into him wins them back', () => {
  const meet = () => { const s = slope({ kind: 'rival', y: 3, side: 1, hat: 7 }); s.hats = [0, 1, 2, 3, 4, 5]; for (let i = 0; i < 2 / STEP; i++) s.step(); return s; };
  const s = meet();
  assert.equal(s.hats.length, 5);
  s.move(1);
  for (let i = 0; i < 0.3 / STEP; i++) s.step();
  assert.equal(s.rival, null);
  assert.equal(s.hats.length, 7);
  const lazy = meet();
  for (let i = 0; i < 4 / STEP; i++) lazy.step();
  assert.ok(lazy.hats.length <= 3 && types(lazy).includes('away'));
});
test('new things arrive with the slopes', () => {
  const kinds = (n) => new Set(Array.from({ length: 5 }, (_, i) => new Run({ seed: i, slope: n }).items.map((it) => it.kind)).flat());
  assert.ok(!kinds(1).has('rival') && kinds(2).has('rival') && !kinds(2).has('ball') && kinds(3).has('ball'));
  assert.ok(pace(300, 3) > pace(300, 1));
});
test('a ride replayed from its swipes gives the same hats, and tampering is caught', () => {
  let checked = 0;
  for (let seed = 1; seed < 25; seed++) {
    const r = journey(PLAYERS.fair, seed, 4);
    if (!r.logs.length) continue;
    checked++;
    assert.deepEqual(replay(seed, r.logs), { hats: r.total, slopes: r.logs.length });
  }
  assert.ok(checked > 15);
  const { logs } = journey(PLAYERS.sharp, 3, 1);
  assert.equal(replay(3, [[...logs[0], 5]]), null); // out of order
  assert.equal(replay(3, [[]]), null); // nobody gets home without touching anything
});
test('better players get home more often and with more hats', () => {
  const group = (who) => { const l = Array.from({ length: 80 }, (_, i) => slide(PLAYERS[who], i + 1)); return [l.filter((s) => s.home).length, l.reduce((a, s) => a + s.hats, 0)]; };
  const [a, b, c] = ['careless', 'new', 'fair'].map(group);
  assert.ok(a[0] < b[0] && b[0] < c[0] && a[1] < b[1] && b[1] < c[1], JSON.stringify([a, b, c]));
  assert.ok(b[0] > 48);
});

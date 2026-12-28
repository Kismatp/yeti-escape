// Pretend players. react: how far ahead they see trouble, in seconds. miss: how often they fail to notice something.
import { Run, LANE, covers, fit, dice } from '../src/sim.js';
export function slide({ see = 1.5, miss = 0 }, seed, slope = 1) {
  const s = new Run({ seed, slope });
  const r = dice(seed + 5000);
  const blind = new Set(s.items.filter(() => r() < miss).map((i) => i.id));
  if (r() < miss * 2) blind.add(-1); // never thinks of knocking the rival over
  const o = { hits: 0, roped: 0, best: 0, act: 0 };
  let wait = 0;
  while (!s.over && !s.home && s.t < 120) {
    const v = s.v;
    const ahead = s.items.filter((i) => !i.done && !blind.has(i.id) && i.y > s.y && i.y < s.y + Math.max(8, v * see));
    const value = (lane) => {
      const x = lane * LANE;
      let n = lane === s.lane ? 0.3 : 0;
      for (const i of ahead) {
        const d = i.y - s.y;
        if ((i.kind === 'rock' || i.kind === 'ball') && covers(i, x)) n -= 100 / (1 + d / 5);
        if (i.kind === 'tourist' && Math.abs(i.x - x) < 1.75) n += 1;
        if (i.kind === 'tent' && covers(i, x)) n += 2;
        if (i.kind === 'rope' && covers(i, x)) n -= Math.max(0, s.hats.length - fit(i.high, true));
      }
      if (s.rival && s.rival.t > 0.5 && s.rival.lane === lane && !blind.has(-1)) n += 4;
      return n;
    };
    if ((wait -= 1 / 60) < 0) {
      const best = [-1, 0, 1].sort((a, b) => value(b) - value(a))[0];
      if (best !== s.lane) { s.act(best > s.lane ? 'right' : 'left'); o.act++; wait = 0.16; }
    }
    for (const i of ahead) {
      const t = (i.y - s.y) / Math.max(1, v);
      if ((i.kind === 'log' || i.kind === 'gap') && t < 0.2 && !s.air) { s.act('up'); o.act++; }
      if (i.kind === 'rope' && t < 0.3 && !s.air && !s.ducking && covers(i, s.x) && s.hats.length > fit(i.high, false)) { s.act('down'); o.act++; }
    }
    s.step();
    o.best = Math.max(o.best, s.hats.length);
    for (const e of s.events.splice(0)) { if (e.type === 'hit') o.hits++; if (e.type === 'rope') o.roped += e.gone; }
  }
  return Object.assign(o, { t: s.t, y: s.y, hats: s.home ? s.hats.length : 0, home: s.home, stolen: s.stolen, log: s.log });
}
export const PLAYERS = { careless: { see: 0.9, miss: 0.4 }, new: { see: 1.1, miss: 0.2 }, fair: { see: 1.3, miss: 0.08 }, sharp: { see: 1.6, miss: 0 } };
/** A whole run: slope after slope until the avalanche wins. */
export function journey(p, seed, most = 12) { let total = 0; const logs = []; for (let slope = 1; slope <= most; slope++) { const s = slide(p, seed, slope); if (!s.home) break; total += s.hats; logs.push(s.log); } return { total, logs }; }

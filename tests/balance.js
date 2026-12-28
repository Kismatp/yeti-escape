// How pretend players do, slope by slope, and over whole runs.
import { slide, journey, PLAYERS } from './walker.js';
const N = 120;
const mean = (l) => (l.reduce((a, b) => a + b, 0) / (l.length || 1)).toFixed(1);
for (const [name, p] of Object.entries(PLAYERS)) {
  const row = [1, 2, 3, 5, 8].map((slope) => { const l = Array.from({ length: N }, (_, i) => slide(p, i + 1, slope)); const home = l.filter((s) => s.home); return `slope ${slope}: ${Math.round((home.length / N) * 100)}% ${mean(home.map((s) => s.hats))} hats`; });
  const all = Array.from({ length: N }, (_, i) => journey(p, i + 1));
  console.log(name.padEnd(9), row.join('  '), ` run: ${mean(all.map((r) => r.logs.length))} slopes, ${mean(all.map((r) => r.total))} hats`);
}

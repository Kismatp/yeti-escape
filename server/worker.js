// Hands out the game's files and keeps the leaderboard.
// It never trusts a score: it rides the run again from the swipes and counts the hats itself.
import { replay } from '../src/sim.js';

const TOP = 10;
const BIGGEST = 40_000; // bytes; a run of 40 slopes is about 5,000
const RUDE = /fuck|shit|bitch|cunt|nigg|muji|machik|chikn|randi/i;

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
/** Letters of any script, numbers and a little punctuation; 2 to 14 characters. */
export function cleanName(name) {
  const s = String(name ?? '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim();
  const short = [...s].slice(0, 14).join('').trim();
  return [...short].length < 2 || RUDE.test(short.replace(/[^\p{L}]/gu, '')) ? null : short;
}
const isId = (id) => typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id);
const isRun = (r) => Number.isInteger(r?.seed) && Array.isArray(r.logs) && r.logs.length > 0 && r.logs.length <= 40 && r.logs.every((l) => Array.isArray(l) && l.length <= 600 && l.every((n) => Number.isInteger(n) && n >= 0 && n < 40_000));

/** One object holds the whole board in its own small SQLite database, so there is nothing to set up. */
export class Board {
  constructor(ctx) {
    this.sql = ctx.storage.sql;
    // id: random, made by the player's browser, never sent to anyone else. at: when the best was set; earlier wins a tie.
    this.sql.exec('CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, name TEXT NOT NULL, hats INTEGER NOT NULL, slopes INTEGER NOT NULL, at INTEGER NOT NULL)');
    this.sql.exec('CREATE INDEX IF NOT EXISTS ranking ON players (hats DESC, at)');
  }
  #rows(query, ...values) { return this.sql.exec(query, ...values).toArray(); }
  #show(id) {
    const top = this.#rows('SELECT id, name, hats, slopes FROM players ORDER BY hats DESC, at LIMIT ?', TOP).map(({ id: who, ...p }) => ({ ...p, you: who === id }));
    const [{ total }] = this.#rows('SELECT COUNT(*) AS total FROM players');
    const [me] = isId(id) ? this.#rows('SELECT name, hats, slopes, at FROM players WHERE id = ?', id) : [];
    if (!me) return { total, top, me: null };
    const [{ better }] = this.#rows('SELECT COUNT(*) AS better FROM players WHERE hats > ? OR (hats = ? AND at < ?)', me.hats, me.hats, me.at);
    return { total, top, me: { name: me.name, hats: me.hats, slopes: me.slopes, rank: better + 1 } };
  }
  async fetch(req) {
    if (req.method === 'GET') return json(this.#show(req.headers.get('x-player')));
    if (req.method !== 'POST') return json({ error: 'method' }, 405);
    const text = await req.text();
    if (text.length > BIGGEST) return json({ error: 'too big' }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: 'not json' }, 400); }
    if (!isId(body?.id) || !isRun(body)) return json({ error: 'bad run' }, 400);
    const name = cleanName(body.name);
    if (!name) return json({ error: 'name' }, 422);
    const run = replay(body.seed, body.logs);
    if (!run) return json({ error: 'the run does not add up' }, 422);
    // A new name always sticks; hats only when they beat the old best.
    const [old] = this.#rows('SELECT hats FROM players WHERE id = ?', body.id);
    if (!old) this.sql.exec('INSERT INTO players (id, name, hats, slopes, at) VALUES (?, ?, ?, ?, ?)', body.id, name, run.hats, run.slopes, Date.now());
    else if (run.hats > old.hats) this.sql.exec('UPDATE players SET name = ?, hats = ?, slopes = ?, at = ? WHERE id = ?', name, run.hats, run.slopes, Date.now(), body.id);
    else this.sql.exec('UPDATE players SET name = ? WHERE id = ?', name, body.id);
    return json(this.#show(body.id));
  }
}

export default {
  async fetch(req, env) {
    if (new URL(req.url).pathname !== '/api/scores') return json({ error: 'not found' }, 404);
    try { return await env.BOARD.get(env.BOARD.idFromName('board')).fetch(req); } catch (err) { console.error(err); return json({ error: 'server' }, 500); }
  },
};

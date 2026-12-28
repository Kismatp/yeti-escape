import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker, { Board, cleanName } from '../server/worker.js';
import { journey, PLAYERS } from './walker.js';

/** A small stand-in for Cloudflare's storage, on top of real SQLite. */
function fakeBoard() {
  const db = new DatabaseSync(':memory:');
  const board = new Board({ storage: { sql: { exec: (sql, ...args) => { const q = db.prepare(sql); if (/^SELECT/.test(sql)) { const rows = q.all(...args); return { toArray: () => rows.map((r) => ({ ...r })) }; } q.run(...args); return { toArray: () => [] }; } } } });
  return { idFromName: (n) => n, get: () => board };
}
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const post = async (env, body) => { const r = await worker.fetch(new Request('https://x.test/api/scores', { method: 'POST', body: JSON.stringify(body) }), env); return [r.status, await r.json()]; };
const ride = (seed, who = 'sharp', most = 1) => { const { logs, total } = journey(PLAYERS[who], seed, most); return { seed, logs, total }; };

test('a real run is counted and ranked, and other ids stay secret', async () => {
  const env = { BOARD: fakeBoard() };
  const a = ride(3), b = ride(4, 'sharp', 2);
  await post(env, { id: id(1), name: 'Asha', ...a });
  const [status, got] = await post(env, { id: id(2), name: 'Bikash', ...b });
  assert.equal(status, 200);
  assert.deepEqual(got.me, { name: 'Bikash', hats: b.total, slopes: 2, rank: 1 });
  assert.equal(got.total, 2);
  assert.ok(!JSON.stringify(got).includes(id(1)));
});
test('a claimed score is ignored and a made-up run is refused', async () => {
  const env = { BOARD: fakeBoard() };
  const a = ride(3);
  const [, got] = await post(env, { id: id(1), name: 'Asha', ...a, hats: 9999 });
  assert.equal(got.me.hats, a.total);
  assert.equal((await post(env, { id: id(2), name: 'Cheat', seed: 3, logs: [[1, 2, 3]] }))[0], 422);
  assert.equal((await post(env, { id: 'me', name: 'Cheat', ...a }))[0], 400);
  assert.equal((await post(env, { id: id(2), name: 'Cheat', seed: 3, logs: 'x' }))[0], 400);
});
test('a worse run keeps the best score but takes the new name', async () => {
  const env = { BOARD: fakeBoard() };
  const good = ride(4, 'sharp', 3), poor = ride(3);
  await post(env, { id: id(1), name: 'Old', ...good });
  const [, got] = await post(env, { id: id(1), name: 'New', ...poor });
  assert.deepEqual(got.me, { name: 'New', hats: good.total, slopes: 3, rank: 1 });
});
test('nicknames are tidied, in any script', () => {
  assert.equal(cleanName('  <b>Ram</b>  '), 'bRamb');
  assert.equal(cleanName('कृष्ण'), 'कृष्ण');
  assert.equal(cleanName('Grape Fan'), 'Grape Fan');
  assert.equal(cleanName('x'), null);
  assert.equal([...cleanName('a very long nickname indeed')].length, 14);
});

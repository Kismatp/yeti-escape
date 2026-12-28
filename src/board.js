// The nickname, and talking to the leaderboard. Everything still works when it cannot be reached.
const keep = {
  get(k, or) { try { return JSON.parse(localStorage.getItem(k)) ?? or; } catch { return or; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } },
};
export { keep };

function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const h = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
// Only this browser knows the id, so nobody else can change this player's score or name.
let id = keep.get('yeti-id', null);
if (!id) keep.set('yeti-id', (id = newId()));

export const player = {
  get name() { return keep.get('yeti-name', ''); },
  set name(v) { keep.set('yeti-name', v); },
};
/** Same rule as the server: letters of any script, numbers and a little punctuation. */
export const tidy = (s) => [...String(s).normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim()].slice(0, 14).join('').trim();

async function ask(options) {
  const res = await fetch('/api/scores', { ...options, headers: { 'content-type': 'application/json', 'x-player': id }, signal: AbortSignal.timeout(8000) });
  const type = res.headers.get('content-type') ?? '';
  if (!type.includes('json')) throw new Error('no leaderboard here');
  const body = await res.json();
  if (!res.ok) throw Object.assign(new Error(body.error), { refused: res.status >= 400 && res.status < 500 && res.status !== 429, why: body.error });
  return body;
}
export const load = () => ask({ method: 'GET' });
/** Sends a run. If the network is down it is kept and sent next time. */
export async function send(run) {
  const waiting = keep.get('yeti-waiting', null);
  if (!waiting || run.hats >= waiting.hats) keep.set('yeti-waiting', run);
  return flush();
}
export async function flush() {
  const run = keep.get('yeti-waiting', null);
  if (!run) return null;
  try {
    const got = await ask({ method: 'POST', body: JSON.stringify({ id, name: player.name, seed: run.seed, logs: run.logs }) });
    keep.set('yeti-waiting', null);
    return got;
  } catch (err) {
    if (err.refused && err.why !== 'name') keep.set('yeti-waiting', null);
    throw err;
  }
}

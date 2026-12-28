import '@fontsource/modak/400.css';
import '@fontsource/mukta/500.css';
import '@fontsource/mukta/700.css';
import '@fontsource/rozha-one/400.css';
import './style.css';
import { Run, LENGTH, BABIES, STEP, lead } from './sim.js';
import { keep, player, tidy, load, send, flush } from './board.js';
import { View } from './view.js';
import { Sound } from './audio.js';

const $ = (id) => document.getElementById(id);
const sound = new Sound();
let view;
let run;
let screen = 'loading'; // menu, play, pause, over, home
let after = 0; // seconds since the ride ended
let stop = 0; // the picture freezes for a moment on a hit
let taught = 0;
let streak = 0;
let lastHat = 0;

let best = keep.get('yeti-best-run', 0);
const show = (name) => { screen = name; document.body.dataset.screen = name; };
const hats = (n) => `${n} ${n === 1 ? 'hat' : 'hats'}`;
let hintTimer;
function hint(text, time = 0) {
  clearTimeout(hintTimer);
  $('hint').classList.toggle('on', !!text);
  if (text) $('hint').textContent = text;
  if (time) hintTimer = setTimeout(() => $('hint').classList.remove('on'), time * 1000);
}
function pop(text, kind = '') {
  const [x, y] = view.screen(view.top());
  const b = document.createElement('b');
  b.textContent = text;
  b.className = kind;
  b.style.left = `${Math.min(innerWidth - 90, Math.max(90, x))}px`;
  b.style.top = `${Math.max(110, y)}px`;
  b.onanimationend = () => b.remove();
  if ($('pops').childElementCount > 3) $('pops').firstElementChild.remove();
  $('pops').append(b);
}

// A run is slope after slope until the avalanche wins. trip.logs holds the swipes of every slope that reached the cave.
let trip;
let spare = 0; // time not yet played, less than one step
let before = { x: 0, y: 0, z: 0 };
function ride(slope) {
  run = new Run({ seed: trip.seed, slope });
  view.reset(run);
  before = { x: 0, y: 0, z: 0 };
  after = stop = streak = spare = 0;
  $('pops').replaceChildren();
  $('slope').textContent = `Slope ${slope}`;
  hud();
}
function fresh() { trip = { seed: crypto.getRandomValues(new Int32Array(1))[0], logs: [], hats: 0 }; ride(1); }
const NEWS = { 2: 'Sledge thieves! Swipe into them', 3: 'Snowballs! Watch where they roll' };
function start() {
  sound.unlock();
  if (screen === 'menu') { player.name = tidy($('name').value).length > 1 ? tidy($('name').value) : player.name || $('name').placeholder; } else fresh();
  taught = keep.get('yeti-slides', 0) < 2 ? 0 : 9;
  show('play');
  hint('');
}
function onward() {
  sound.unlock();
  ride(trip.logs.length + 1);
  taught = 9;
  show('play');
  hint(NEWS[run.slope] ?? `Slope ${run.slope}. The avalanche is closer`, 2.6);
}
function menu() {
  fresh();
  hint('');
  $('name').value = player.name;
  $('best').textContent = best ? `Your best run: ${hats(best)}` : '';
  show('menu');
}
const place = (b) => (b?.me ? `#${b.me.rank} of ${b.total}` : '');
let asked = 0;
/** Sends the run so far and writes the new rank on whichever ending is showing. */
async function rank() {
  const mine = ++asked;
  $('h-rank').textContent = 'Checking your rank…';
  try { const b = await send({ seed: trip.seed, logs: trip.logs, hats: trip.hats }); standing = place(b); } catch (err) { standing = err.why === 'name' ? 'Pick another nickname to be ranked.' : 'Leaderboard is out of reach. Your run is saved and will be sent later.'; }
  if (mine === asked) { $('h-rank').textContent = standing.startsWith('#') ? `You are ${standing} on the leaderboard.` : standing; $('p-rank').textContent = standing.startsWith('#') ? standing : '–'; }
}
let standing = '';
async function openBoard() {
  const list = $('rows');
  list.replaceChildren();
  $('b-note').textContent = 'Loading…';
  if (!$('board').open) $('board').showModal();
  try {
    const b = (await flush().catch(() => null)) ?? (await load());
    const row = (n, p, you) => { const li = document.createElement('li'); if (you) li.className = 'you'; for (const [tag, text] of [['b', n], ['span', p.name], ['i', `slope ${p.slopes}`], ['strong', p.hats]]) { const e = document.createElement(tag); e.textContent = text; li.append(e); } list.append(li); };
    b.top.forEach((p, i) => row(i + 1, p, p.you));
    if (b.me && !b.top.some((p) => p.you)) row(b.me.rank, b.me, true);
    $('b-note').textContent = b.total ? 'Most hats brought home in one run' : 'Nobody has brought a hat home yet. Be the first.';
  } catch { $('b-note').textContent = best ? `The leaderboard is out of reach right now. Your best run is ${hats(best)}.` : 'The leaderboard is out of reach right now.'; }
}
function hud() {
  const n = run.hats.length;
  $('count').textContent = n;
  $('far').style.setProperty('--k', Math.min(1, run.y / LENGTH));
  [...$('babies').children].forEach((b, i) => b.classList.toggle('warm', n > i));
}

const HEADS = [
  (n) => (n > 3 ? `Avalanche returns ${n} stolen hats` : 'Local snowman moves house'),
  () => 'Expert: “Definitely just a yak on a tray”',
  () => 'Yeti exists, cannot steer',
  (n) => (n > 5 ? 'Hat shops sold out from Lukla to Namche' : 'Yeti denies everything'),
  () => 'Kitchen tray found after three-day search',
  (n) => (n > 2 ? 'Cold heads blamed on local wildlife' : 'Blurry photo not blurry for once'),
];
let headN = Math.floor(Math.random() * HEADS.length);
function front(photo) {
  $('p-photo').getContext('2d').drawImage(photo, 0, 0);
  $('p-head').textContent = HEADS[headN++ % HEADS.length](run.stolen);
  $('p-date').textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  $('p-slope').textContent = run.slope;
  $('p-hats').textContent = trip.hats;
  $('p-rank').textContent = trip.logs.length ? (standing.startsWith('#') ? standing : '–') : '–';
}
function family(n) {
  trip.logs.push(run.log);
  trip.hats += n;
  const record = trip.hats > best;
  if (record) { best = trip.hats; keep.set('yeti-best-run', best); }
  const cold = BABIES - Math.min(BABIES, n);
  $('h-title').textContent = `${hats(n)} home`;
  $('h-text').textContent = (cold ? `${cold} of ${BABIES} babies ${cold === 1 ? 'is' : 'are'} still cold.` : n >= BABIES * 2 ? 'Every baby is warm. Some are overdressed.' : 'Every baby is warm.') + (run.slope > 1 ? ` ${trip.hats} hats in this run.` : '');
  $('h-best').textContent = record && run.slope > 1 ? 'Your best yet!' : '';
  $('more').textContent = `Slope ${run.slope + 1}`;
  rank();
}

function react(e) {
  switch (e.type) {
    case 'lane': sound.play('step', 0.45, 1.25, 0, 0.12); break;
    case 'jump': sound.play('step', 0.5, 1.5); view.jumped(); break;
    case 'duck': sound.play('step', 0.4, 0.9); break;
    case 'land': sound.play('step', Math.min(1, e.hard / 14), 0.62); view.landed(e.hard); break;
    case 'bounce': sound.play('drop', 0.5, 1.5); sound.play('pop', 0.5, 0.6); view.bounce(e.id); break;
    case 'hat': {
      // Quick thefts climb in pitch.
      streak = run.t - lastHat < 1.6 ? streak + 1 : 0;
      lastHat = run.t;
      view.take(e);
      sound.play('pop', 0.65, 0.9 + Math.min(10, streak) * 0.07, 0, 0);
      sound.play('clink', 0.16, 1 + Math.min(10, streak) * 0.08, 0.16, 0);
      if (e.n % 5 === 0) pop(hats(e.n));
      break;
    }
    case 'rope': view.lose(e.gone); view.flick(e.id); sound.play('clap', 0.25, 1.6); sound.play('drop', 0.45, 1.2); pop(`−${e.gone}`, 'bad'); if (taught < 9) hint('Tall tower, low flags. Duck, or go around', 2.2); break;
    case 'rival': sound.play('step', 0.5, 0.8); if (taught >= 9 || run.slope > 1) hint(touch ? 'Hat thief! Swipe into them' : 'Hat thief! Steer into them', 1.8); break;
    case 'snatch': view.snatched(e.hat); sound.play('pop', 0.6, 0.6); pop('−1', 'bad'); break;
    case 'bump': view.bumped(e); stop = 0.06; sound.play('drop', 0.8, 0.9); sound.play('clap', 0.3, 1.1); pop(e.got ? 'Got them back!' : 'Out of the way!'); break;
    case 'away': view.left(e); break;
    case 'hit': stop = 0.07; view.hit(e.id, e.kind); view.lose(e.gone); sound.play('drop', 0.9, 0.7); sound.play('drop', 0.6, 1, 0.08); if (e.gone) pop(`−${e.gone}`, 'bad'); if (!run.over && run.behind < lead(run.slope) - 4) hint('Avalanche!', 1.4); break;
    case 'over': after = 0.001; hint(''); keep.set('yeti-slides', keep.get('yeti-slides', 0) + 1); break;
    case 'home': after = 0.001; hint(''); show('home'); family(e.hats); sound.play('clap', 0.5); keep.set('yeti-slides', keep.get('yeti-slides', 0) + 1); break;
  }
}
// On the first two rides, each swipe is named just before it is needed.
const touch = matchMedia('(pointer: coarse)').matches;
const LESSONS = [
  [2, 'Steal hats for your babies'],
  [32, touch ? 'Swipe left' : 'Press ← or swipe left'],
  [60, touch ? 'Swipe up to jump' : 'Press ↑ to jump'],
  [106, touch ? 'Swipe down to duck' : 'Press ↓ to duck'],
  [136, 'Tents are bouncy'],
];
function teach() { if (taught < LESSONS.length && run.y > LESSONS[taught][0]) hint(LESSONS[taught++][1], 1.7); }

export function tick(dt) {
  if (screen === 'pause') return;
  if (stop > 0) { stop -= dt; dt *= 0.05; }
  const ending = run.over || run.home;
  if (screen === 'play' && !ending) {
    // Fixed steps, so the leaderboard can ride it again; the picture slides between the last two.
    spare += dt;
    while (spare >= STEP && !run.over && !run.home) { before = { x: run.x, y: run.y, z: run.z }; run.step(); spare -= STEP; }
    for (const e of run.events.splice(0)) react(e);
    teach();
    hud();
  }
  if (after) {
    const was = after;
    after += dt;
    if (run.over && was < 0.75 && after >= 0.75) { front(view.photo()); sound.play('shutter', 0.9); $('flash').classList.remove('on'); void $('flash').offsetWidth; $('flash').classList.add('on'); show('over'); }
  }
  const playing = screen === 'play' && !run.over;
  const k = playing ? Math.min(1, spare / STEP) : 1;
  view.between(before, k);
  sound.ride(playing ? Math.min(1, run.v / 22) : 0, playing && !run.air ? Math.min(1, run.v / 22) : 0, playing ? Math.max(0, 1 - run.behind / (lead(run.slope) - 1)) : run.over && screen === 'play' ? 1 : 0);
  view.update(dt, run.over ? 'over' : screen);
}

// ---- controls: swipe, or arrow keys ----
const act = (d) => { if (screen === 'play') run.act(d); };
let finger = null;
$('stage').addEventListener('pointerdown', (e) => { finger = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { $('stage').setPointerCapture(e.pointerId); } catch { /* already gone */ } });
$('stage').addEventListener('pointermove', (e) => {
  if (!finger || e.pointerId !== finger.id) return;
  const dx = e.clientX - finger.x, dy = e.clientY - finger.y;
  if (Math.hypot(dx, dy) < 26) return;
  // It counts as soon as the finger has clearly moved. The same way again needs a longer pull, so one swipe is one track.
  const way = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
  if (way === finger.way && Math.hypot(dx, dy) < 95) return;
  finger.x = e.clientX; finger.y = e.clientY; finger.way = way;
  act(way);
});
for (const type of ['pointerup', 'pointercancel']) $('stage').addEventListener(type, () => { finger = null; });
const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', Space: 'up', ArrowDown: 'down', KeyS: 'down' };
addEventListener('keydown', (e) => {
  if ($('board').open) return;
  if (e.target.id === 'name') { if (e.code === 'Enter') { e.preventDefault(); $('name').blur(); start(); } return; }
  if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) pause(screen === 'play'); return; }
  if (e.code === 'KeyM') { if (!e.repeat) mute(); return; }
  if (screen !== 'play') {
    // Enter and Space press the focused button by themselves; from nothing focused, they start.
    if (e.code === 'Space' && !e.repeat && screen !== 'pause' && document.activeElement?.tagName !== 'BUTTON') { e.preventDefault(); if (screen === 'home') onward(); else start(); }
    return;
  }
  if (!KEYS[e.code]) return;
  e.preventDefault();
  if (!e.repeat) act(KEYS[e.code]);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
addEventListener('contextmenu', (e) => e.preventDefault());
function pause(on) {
  if (on && screen === 'play' && !run.over) { show('pause'); sound.ctx?.suspend(); $('resume').focus({ preventScroll: true }); } else if (!on && screen === 'pause') { show('play'); document.activeElement?.blur(); sound.unlock(); }
}
function mute() {
  sound.setMuted(!sound.muted);
  $('mute').setAttribute('aria-pressed', sound.muted);
  $('mute').setAttribute('aria-label', sound.muted ? 'Turn sound on' : 'Turn sound off');
}
$('mute').onclick = () => { mute(); $('mute').blur(); };
$('pause').onclick = () => pause(true);
$('resume').onclick = () => pause(false);
$('leave').onclick = () => { sound.unlock(); menu(); };
for (const id of ['start', 'again']) $(id).onclick = () => { document.activeElement?.blur(); start(); };
$('more').onclick = () => { document.activeElement?.blur(); onward(); };
$('stopping').onclick = menu;
for (const b of document.querySelectorAll('.ranks')) b.onclick = openBoard;
$('b-close').onclick = () => $('board').close();
$('board').addEventListener('click', (e) => { if (e.target === $('board')) $('board').close(); });

let then = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - then) / 1000 || 0);
  then = now;
  if (!window.__hold) tick(dt);
}
addEventListener('resize', () => { view?.resize(); if (screen === 'pause') view.update(0, 'play'); });

for (let i = 0; i < BABIES; i++) $('babies').append(document.createElement('i'));
view = new View($('stage'));
view.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
view.onGive = (n) => { sound.play('pop', 0.6, 0.85 + Math.min(14, n) * 0.06, 0, 0); };
$('name').placeholder = `Yeti ${100 + Math.floor(Math.random() * 900)}`;
menu();
flush().catch(() => {}); // a run from last time that never got through
requestAnimationFrame(frame);
if (import.meta.env.DEV) window.game = { tick, start, menu, act, onward, ride, get trip() { return trip; }, get run() { return run; }, set run(r) { run = r; view.reset(r); }, get view() { return view; }, get screen() { return screen; } };

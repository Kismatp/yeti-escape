// Draws the slope. One unit is a metre; downhill is towards -z, so slope distance y is at z = -y.
// The slope bends and drops, but every point on one row (same z) has the same height and the same bend.
import * as THREE from 'three';
import { LANE, LENGTH, BABIES, PITCH, lead } from './sim.js';
import { mat, put, fuse, free, hat, tourist, rest, yeti, nanglo, HAT_COLORS } from './actors.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
// Each quarter of the slope is later in the day: sky top, horizon, sun, snow light, sun strength, night
const DAY = [
  ['#4aa3e8', '#cfeaff', '#fff1d6', '#a9c8ff', 2.9, 0],
  ['#3b7fd0', '#ffe3b8', '#ffd79a', '#b7b6f0', 2.7, 0],
  ['#4b4a9c', '#ff9e7a', '#ffac78', '#a78fd8', 2.3, 0.15],
  ['#1b1f52', '#7a5a9e', '#c7a6ff', '#7f86d0', 1.35, 0.6],
  ['#111a4a', '#46609f', '#c3d6ff', '#8fa3e6', 1.9, 1],
  ['#33539c', '#ffc3c9', '#ffd0c0', '#9fa9e8', 2, 0.35],
].map(([a, b, c, d, e, f]) => ({ top: new THREE.Color(a), low: new THREE.Color(b), sun: new THREE.Color(c), snow: new THREE.Color(d), power: e, night: f }));
const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };


const HOURS = [[0, 1, 2, 3], [4, 4, 5, 5], [0, 0, 1, 2]]; // morning to dusk, night to dawn, a short day

// ---- the shape of the mountain ----
const LEVEL = LENGTH - 30; // it flattens out before the cave
const along = (y) => { const e = Math.max(0, y - LEVEL); return y - e + 14 * (1 - Math.exp(-e / 14)); };
const bend = (y) => { const u = along(y); return smooth(10, 110, u) * (10 * Math.sin(u / 47) + 4.5 * Math.sin(u / 21 + 1)); };
const drop = (y) => { const u = along(y); return -0.3 * u + smooth(20, 60, u) * smooth(LEVEL + 14, LEVEL - 20, u) * 1.5 * Math.sin(u / 9.5); };
const steep = (y) => Math.atan(drop(y + 0.5) - drop(y - 0.5));
const bank = (x, y) => { const a = Math.max(0, Math.abs(x) - 5.4); return 7 * (1 - Math.exp(-a * a * 0.004)) * (0.75 + 0.25 * Math.sin(y * 0.13 + x)) + Math.sin(x * 0.7 + y * 0.31) * 0.12 * Math.min(1, a); };
const move = (v, y, x, up) => v.set(bend(y) + x, drop(y) + up, -y); // same place as at(), without making a new vector
const at = (y, x = 0, up = 0) => v3(bend(y) + x, drop(y) + up, -y);

const cone = new THREE.ConeGeometry(1, 1, 7);
const lump = new THREE.IcosahedronGeometry(1, 1);
const pole = new THREE.CylinderGeometry(1, 1, 1, 8);
// A ridge tent seen from its door end
const TENT = (() => { const p = new THREE.Shape(); p.moveTo(-1.2, 0); p.lineTo(1.2, 0); p.lineTo(0, 1.75); p.closePath(); return new THREE.ExtrudeGeometry(p, { depth: 2.4, bevelEnabled: false }).translate(0, 0, -1.2); })();
const DOOR = (() => { const p = new THREE.Shape(); p.moveTo(-0.5, 0); p.lineTo(0.5, 0); p.lineTo(0, 1.2); p.closePath(); return new THREE.ExtrudeGeometry(p, { depth: 0.04, bevelEnabled: false }).translate(0, 0, 1.2); })();
const FLAGS = ['#2f6fd0', '#f6f6f2', '#d8362f', '#2f9e5b', '#f5c52c'];

function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
const dot = () => canvas(32, 32, (g) => { g.fillStyle = '#fff'; g.beginPath(); g.arc(16, 16, 14, 0, 7); g.fill(); });
/** Groomed snow with three tracks. */
const piste = () => canvas(512, 256, (g, w, h) => {
  g.fillStyle = '#d3e2f8'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 32) { g.fillStyle = 'rgb(150 178 224 / .22)'; g.fillRect(0, y, w, 9); }
  for (const k of [1 / 3, 2 / 3]) { g.fillStyle = '#9db9e8'; g.fillRect(w * k - 5, 24, 10, h - 100); }
  for (const x of [0, w - 12]) { g.fillStyle = '#f4f9ff'; g.fillRect(x, 0, 12, h); }
});

const SIZE = 0.7; // he is drawn smaller than built, so the way ahead stays in view; flags hang lower to match
const ROWS = 90, STEP = 2, WIDE = 96;

export class View {
  constructor(el) {
    const gl = (this.gl = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' }));
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFShadowMap;
    gl.toneMapping = THREE.NeutralToneMapping;
    const s = (this.scene = new THREE.Scene());
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.3, 500);
    this.fog = s.fog = new THREE.Fog('#cfeaff', 45, 125);
    this.hemi = new THREE.HemisphereLight('#dcecff', '#a9c8ff', 1.5);
    this.sun = new THREE.DirectionalLight('#fff', 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(matchMedia('(pointer: coarse)').matches ? 1024 : 2048);
    Object.assign(this.sun.shadow.camera, { left: -18, right: 18, top: 34, bottom: -14, near: 1, far: 100 });
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.05; this.sun.shadow.radius = 4;
    s.add(this.hemi, this.sun, this.sun.target);
    this.day = { top: new THREE.Color(), low: new THREE.Color(), sun: new THREE.Color(), snow: new THREE.Color(), power: 3, night: 0 };
    this.time = 0;
    this.shake = 0;
    this.#land();
    this.#cast();
    this.resize();
  }
  #land() {
    const s = this.scene;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, night: { value: 0 } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 top, low; uniform float night; varying vec3 d; void main(){ vec3 n = normalize(d); float k = pow(clamp(n.y * 2.2 + .05, 0., 1.), .7); vec3 c = mix(low, top, k); vec3 g = floor(n * 90.); float r = fract(sin(dot(g, vec3(12.9, 78.2, 37.7))) * 43758.5); c += step(.9965, r) * night * smoothstep(.05, .3, n.y); gl_FragColor = vec4(c, 1.);\n#include <colorspace_fragment>\n}' }));
    this.sky = sky;
    s.add(sky);
    // The Himalaya, always the same distance away
    this.far = new THREE.Group();
    s.add(this.far);
    this.peaks = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false });
    // Their feet fade into the haze, so they never seem to float.
    this.haze = { value: new THREE.Color() }; this.base = { value: 0 };
    this.peaks.onBeforeCompile = (m) => {
      m.uniforms.haze = this.haze; m.uniforms.base = this.base;
      m.vertexShader = m.vertexShader.replace('#include <common>', '#include <common>\nvarying float high;').replace('#include <begin_vertex>', '#include <begin_vertex>\nhigh = (modelMatrix * vec4(position, 1.)).y;');
      m.fragmentShader = m.fragmentShader.replace('#include <common>', '#include <common>\nvarying float high; uniform vec3 haze; uniform float base;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = mix(haze, gl_FragColor.rgb, smoothstep(4., 30., high - base));');
    };
    const peak = (x, z, r, h, split) => {
      const g = new THREE.ConeGeometry(r, h, 9, 7);
      const at = g.attributes.position;
      const col = new Float32Array(at.count * 3);
      const c = new THREE.Color();
      for (let i = 0; i < at.count; i++) {
        const k = at.getY(i) / h + 0.5;
        const n = hash(Math.round(at.getX(i) * 9 + at.getZ(i) * 17 + x));
        at.setX(i, at.getX(i) * (0.85 + n * 0.35)); at.setZ(i, at.getZ(i) * (0.85 + n * 0.3));
        if (split && k > 0.93) at.setX(i, at.getX(i) + split);
        c.set(k + n * 0.18 > 0.5 ? '#ffffff' : '#7f93c4'); c.toArray(col, i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const flat = g.toNonIndexed(); flat.computeVertexNormals();
      const m = new THREE.Mesh(flat, this.peaks); m.position.set(x, h / 2 - 9, z); this.far.add(m);
    };
    for (let i = 0; i < 15; i++) peak(-150 + i * 21 + hash(i) * 9, -165 - hash(i + 5) * 30, 26 + hash(i + 9) * 16, 34 + hash(i + 2) * 34);
    peak(34, -150, 27, 82, -1.6); peak(41, -151, 20, 74, 1.2); // Machhapuchhre's two tips
    this.snowMat = mat('#eef5ff', 0.95);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(WIDE, ROWS * STEP, 48, ROWS), this.snowMat);
    this.track = new THREE.Mesh(new THREE.PlaneGeometry(LANE * 3 + 0.5, ROWS * STEP, 1, ROWS), new THREE.MeshStandardMaterial({ map: piste(), roughness: 1 }));
    this.track.material.map.wrapT = THREE.RepeatWrapping; this.track.material.map.anisotropy = 8;
    for (const m of [this.ground, this.track]) { m.receiveShadow = true; m.frustumCulled = false; m.home = Float32Array.from(m.geometry.attributes.position.array); s.add(m); }
    this.cells = new Map();
    this.leafMats = [mat('#2f6f63'), mat('#3f8373')];
    this.barkMat = mat('#6d4a36'); this.rockMat = mat('#76849f', 0.95);
  }
  /** Moves the ground mesh under him, row by row, so rows always sit on whole steps. */
  #shape(first) {
    this.shapedAt = first;
    for (const m of [this.ground, this.track]) {
      const p = m.geometry.attributes.position;
      const uv = m.geometry.attributes.uv;
      const n = p.count / (ROWS + 1);
      for (let r = 0; r <= ROWS; r++) {
        const y = first + (ROWS - r) * STEP;
        const b = bend(y), d = drop(y);
        for (let c = 0; c < n; c++) {
          const i = r * n + c;
          const x = m.home[i * 3];
          if (m === this.track) { p.setXYZ(i, b + x, d + 0.02, -y); uv.setY(i, y / 8); } else p.setXYZ(i, b + x, d + bank(x, y), -y);
        }
      }
      p.needsUpdate = uv.needsUpdate = true;
      m.geometry.computeVertexNormals();
    }
  }
  #scenery(n) {
    const g = new THREE.Group();
    const add = (geo, m, x, y, z, a, b = a, c = a) => put(g, geo, m, x, y, z, a, b, c);
    for (const s of [-1, 1]) for (let i = 0; i < 2; i++) {
      const q = n * 2 + i * 0.37;
      const r = hash(q * 2 + s);
      const sy = n * 4 + hash(q * 5.1 + s) * 4;
      const off = s * (i ? 11 + hash(q * 3.3 + s) * 14 : 5.9 + hash(q * 3.3 + s) * 4);
      const p = at(sy, off, bank(off, sy));
      const [x, y, z] = [p.x, p.y, p.z];
      const k = 0.8 + hash(q * 7.7 + s) * 0.7;
      if (r < 0.74) {
        add(pole, this.barkMat, x, y + 0.3 * k, z, 0.17 * k, 1.1 * k, 0.17 * k);
        for (let j = 0; j < 3; j++) { add(cone, this.leafMats[(n + j) & 1], x, y + (1.35 + j * 0.95) * k, z, (1.35 - j * 0.33) * k, 1.6 * k, (1.35 - j * 0.33) * k).rotation.y = j + n; add(cone, this.snowMat, x, y + (1.72 + j * 0.95) * k, z, (0.92 - j * 0.24) * k, 0.92 * k, (0.92 - j * 0.24) * k).rotation.y = j + n; }
      } else if (r < 0.92) { add(lump, this.rockMat, x, y + 0.2, z, 1.1 * k, 0.9 * k, k).rotation.set(n, n * 2, 0); add(lump, this.snowMat, x, y + 0.8 * k, z, 0.85 * k, 0.4 * k, 0.75 * k); }
      else { add(lump, this.snowMat, x, y + 0.7, z, 0.95, 0.85, 0.95); add(lump, this.snowMat, x, y + 1.9, z, 0.6); add(cone, mat('#f07f1c'), x, y + 1.95, z + 0.75, 0.09, 0.5, 0.09).rotation.x = Math.PI / 2; for (const e of [-1, 1]) add(lump, mat('#20202c'), x + e * 0.2, y + 2.12, z + 0.53, 0.07); }
    }
    this.scene.add(fuse(g));
    return g;
  }
  #cast() {
    const s = this.scene;
    this.yeti = yeti();
    this.ride = new THREE.Group(); // tray and yeti together
    this.ride.rotation.order = 'YXZ';
    this.ride.scale.setScalar(SIZE);
    this.tray = nanglo();
    this.ride.add(this.tray, this.yeti.g);
    s.add(this.ride);
    // A rival on a sledge
    const g = new THREE.Group();
    const rider = tourist(3);
    rider.worn.removeFromParent();
    rider.g.position.y = 0.05; rider.g.rotation.y = Math.PI;
    for (const s of [-1, 1]) put(g, 'box', '#5b2c1c', s * 0.42, 0.1, 0, 0.1, 0.14, 2.1);
    put(g, 'box', '#d8362f', 0, 0.27, 0, 1.05, 0.12, 1.7); put(g, 'box', '#d8362f', 0, 0.5, -0.85, 1.05, 0.5, 0.1);
    fuse(g);
    g.add(rider.g);
    const loot = new THREE.Group(); loot.position.y = 1.9; g.add(loot);
    s.add(g);
    this.sled = { g, rider, loot, x: 0, fall: 0 };
    // The family in the cave
    this.den = new THREE.Group();
    s.add(this.den);
    this.den.position.copy(at(LENGTH + 14));
    const rock = mat('#66738f', 0.95);
    for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI; const o = put(this.den, lump, rock, Math.cos(a) * 6.6, Math.sin(a) * 6.2 - 0.3, -hash(i) * 0.8, 1.9 + hash(i + 3) * 0.7, 1.7, 2.2); o.rotation.set(i, i * 2, i); if (i > 2 && i < 12) put(this.den, lump, this.snowMat, Math.cos(a) * 7.1, Math.sin(a) * 7.2 + 0.6, -0.6, 1.9, 0.9, 1.9); }
    put(this.den, new THREE.CircleGeometry(6.4, 32), new THREE.MeshBasicMaterial({ color: '#3a1d2b' }), 0, 0, -0.9).castShadow = false;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvas(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 2, 64, 64, 64); r.addColorStop(0, 'rgb(255 180 80 / .95)'); r.addColorStop(1, 'rgb(255 120 40 / 0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }), transparent: true, depthWrite: false, fog: false }));
    glow.scale.set(11, 9, 1); glow.position.set(0, 2.4, -0.7); this.den.add(glow);
    // Lights are always in the scene and only dimmed: adding one later would rebuild every material mid-ride.
    this.fire = new THREE.PointLight('#ffb066', 0, 22, 1.8); this.fire.position.copy(at(LENGTH + 14)).add(v3(0, 2.6, 3.2));
    this.flash = new THREE.DirectionalLight('#ffffff', 0);
    s.add(this.fire, this.flash, this.flash.target);
    this.babies = Array.from({ length: BABIES }, (_, i) => { const b = yeti(); const k = i - (BABIES - 1) / 2; b.g.scale.setScalar(0.4); b.head.scale.setScalar(1.3); b.stack.position.y = 3.2; b.g.position.copy(at(LENGTH + 7.6 - Math.abs(k) * 0.55, k * 1.42)); b.g.rotation.y = -k * 0.16; s.add(b.g); return b; });

    // Snow: falling, thrown, and the avalanche
    const n = 420;
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { p[i * 3] = Math.random() * 44 - 22; p[i * 3 + 1] = Math.random() * 18; p[i * 3 + 2] = Math.random() * 50; }
    this.flakes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(p, 3)), new THREE.PointsMaterial({ color: '#fff', size: 0.13, map: dot(), alphaTest: 0.3, transparent: true, opacity: 0.85 }));
    this.flakes.frustumCulled = false;
    s.add(this.flakes);
    this.bits = Array.from({ length: 170 }, () => { const o = new THREE.Mesh(lump, new THREE.MeshLambertMaterial({ color: '#fff' })); o.visible = false; s.add(o); return { o, t: 9, long: 1, v: v3(0, 0, 0) }; });
    this.slide = new THREE.InstancedMesh(lump, new THREE.MeshLambertMaterial({ color: '#f3f8ff' }), 230);
    this.slide.frustumCulled = false;
    this.rolls = Array.from({ length: 230 }, (_, i) => ({ x: (hash(i) - 0.5) * 30, deep: hash(i + 99) ** 1.3 * 11, r: 0.7 + hash(i + 7) * 1.3, w: 5 + hash(i + 31) * 6 }));
    s.add(this.slide);
    this.grooves = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.35, 0.7).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#9db6e4', transparent: true, opacity: 0.6, depthWrite: false }), 90);
    this.grooves.frustumCulled = false;
    this.grooveN = 0;
    s.add(this.grooves);
    this.things = new Map();
    this.loose = [];
    this.gapMat = new THREE.MeshBasicMaterial({ map: canvas(16, 64, (g) => { const r = g.createLinearGradient(0, 0, 0, 64); r.addColorStop(0, '#0d2458'); r.addColorStop(0.65, '#1f55a8'); r.addColorStop(1, '#8fd0ff'); g.fillStyle = r; g.fillRect(0, 0, 16, 64); }) });
    this.tentMats = ['#ff8a1f', '#f4c21d', '#e4572e'].map((c) => mat(c));
  }
  /** One thing on the slope, built around its own point on the middle track. */
  #thing(it) {
    const g = new THREE.Group();
    const t = { g, it };
    const mid = it.a === undefined ? 0 : ((it.a + it.b) / 2) * LANE;
    const wide = it.a === undefined ? 0 : (it.b - it.a + 1) * LANE;
    if (it.kind === 'tourist') { const p = tourist(it.hat); Object.assign(t, p); t.g = g; t.body = p.g; t.person = p;  p.g.position.x = it.x; p.g.rotation.y = Math.PI - Math.sign(it.x || 1) * 0.5; g.add(p.g); }
    if (it.kind === 'air') { t.worn = hat(it.hat); t.worn.scale.setScalar(1.6); t.worn.position.set(it.x, it.z + 1.3, 0); g.add(t.worn); }
    if (it.kind === 'rock') { const k = hash(it.id); put(g, lump, this.rockMat, mid, 0.75, 0, 1.12, 1.25, 1).rotation.set(k * 6, k * 9, 0); put(g, lump, this.rockMat, mid + 0.5, 0.35, 0.4, 0.62).rotation.y = k * 4; put(g, lump, this.snowMat, mid, 1.72, 0, 0.85, 0.42, 0.75); fuse(g); }
    if (it.kind === 'ball') { t.ball = new THREE.Group(); put(t.ball, lump, this.snowMat, 0, 0, 0, 1.15); for (let i = 0; i < 6; i++) put(t.ball, lump, this.rockMat, Math.cos(i * 2.4) * 0.95, Math.sin(i * 1.7) * 0.8, Math.sin(i * 2.4) * 0.75, 0.2); fuse(t.ball); g.add(t.ball); }
    if (it.kind === 'log') { const o = put(g, pole, this.barkMat, mid, 0.42, 0, 0.42, wide + 0.4, 0.42); o.rotation.z = Math.PI / 2; for (const s of [-1, 1]) { const e = put(g, pole, mat('#e2b981'), mid + s * (wide / 2 + 0.21), 0.42, 0, 0.34, 0.05, 0.34); e.rotation.z = Math.PI / 2; } for (let i = 0; i < 4; i++) put(g, lump, this.snowMat, mid - wide / 2 + (i + 0.5) * (wide / 4), 0.8, 0, wide / 8, 0.13, 0.34); fuse(g); }
    if (it.kind === 'gap') { const o = put(g, new THREE.PlaneGeometry(1, 1), this.gapMat, 0, 0.09, -it.long / 2, LANE * 3 + 3.4, it.long, 1); o.rotation.x = -Math.PI / 2; o.castShadow = false; for (let i = 0; i < 12; i++) for (const e of [0, 1]) put(g, lump, this.snowMat, -5.2 + i * 0.95, 0.03, -e * it.long, 0.62, 0.2, 0.3); fuse(g, [o]); }
    if (it.kind === 'tent') { const m = this.tentMats[it.id % 3]; const o = put(g, TENT, m, mid, 0, 0); put(g, DOOR, '#5b2c1c', mid, 0, 0); for (let i = 0; i < 3; i++) { const a = put(g, new THREE.ConeGeometry(0.42, 0.55, 3), '#fff6d8', mid, 0.05, 2.6 + i * 1.5, 1, 1, 0.12); a.rotation.x = -Math.PI / 2; } fuse(g); }
    if (it.kind === 'rope') {
      const top = it.high * SIZE + 0.5;
      for (const s of [-1, 1]) { put(g, pole, '#8b3a2a', mid + (s * wide) / 2, top / 2, 0, 0.11, top + 0.3, 0.11); put(g, 'ball', '#ffd23f', mid + (s * wide) / 2, top + 0.22, 0, 0.2); }
      put(g, 'box', '#fff6e6', mid, top, 0, wide, 0.05, 0.05);
      const n = Math.round(wide / 0.62);
      for (let i = 0; i < n; i++) { const c = FLAGS[i % 5]; put(g, 'box', c, mid - wide / 2 + (i + 0.5) * (wide / n), top - 0.27, 0, 0.5, 0.5, 0.03); }
      fuse(g);
      t.swing = g;
    }
    g.position.copy(at(it.y));
    g.rotation.x = it.kind === 'rope' || it.kind === 'tourist' ? 0 : steep(it.y);
    this.scene.add(g);
    return t;
  }
  #drop(t) { if (t.person) rest(t.person); this.scene.remove(t.g); free(t.g); }

  /** Shows him a little way between the last two steps, so motion is smooth on any screen. */
  between(from, k) { for (const a of ['x', 'y', 'z']) this.run[a] = from[a] + (this.real[a] - from[a]) * k; }
  reset(run) {
    this.real = run;
    this.run = Object.create(run, Object.fromEntries(['x', 'y', 'z'].map((a) => [a, { value: run[a], writable: true }]))); // the ride as drawn; everything else reads through
    for (const t of this.things.values()) this.#drop(t);
    this.things.clear();
    for (const h of this.loose) this.scene.remove(h.o);
    this.loose = [];
    this.yeti.stack.clear();
    this.hats = [];
    for (const b of this.babies) { b.stack.clear(); b.count = 0; b.hop = 0; }
    this.sled.g.visible = false; this.sled.loot.clear(); this.sled.fall = 0; this.giving = 0;
    this.lean = this.leanV = this.puff = this.puffV = this.vx = 0;
    this.lastX = 0; this.lastGroove = 0; this.trick = 0; this.hurt = 0; this.grab = null; this.glide = 0; this.gave = 0; this.buried = 0;
    this.facing = 0.35;
    this.back = 8; this.shapedAt = null; this.placed = false;
    for (const b of this.bits) { b.t = 9; b.o.visible = false; }
    this.grooves.count = 0; this.grooveN = 0;
  }
  resize() {
    const w = innerWidth, h = innerHeight;
    this.gl.setPixelRatio(Math.min(devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.6 : 2));
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.tall = w / h < 0.85;
    this.wideFov = this.tall ? 66 : 50;
    this.camera.updateProjectionMatrix();
  }
  screen(p) { const q = p.clone().project(this.camera); return [((q.x + 1) / 2) * innerWidth, ((1 - q.y) / 2) * innerHeight]; }
  top() { return this.yeti.stack.getWorldPosition(v3(0, 0, 0)).add(v3(0, (0.6 + this.hats.length * PITCH) * SIZE, 0)); }

  // ---- things that happen ----
  /** Throws up snow. push carries it down the slope with him. */
  spray(p, n, speed, color = '#ffffff', up = 1, push = 0, size = 1) {
    for (const b of this.bits) { if (n <= 0) break; if (b.t < b.long) continue; n--; const a = Math.random() * 6.3; b.t = 0; b.long = 0.35 + Math.random() * 0.5; b.o.visible = true; b.o.material.color.set(color); b.o.position.copy(p); b.size = (0.07 + Math.random() * 0.14) * size; b.v.set(Math.cos(a) * speed * Math.random(), speed * up * (0.4 + Math.random() * 0.7), Math.sin(a) * speed * Math.random() - push); }
  }
  take({ id, hat: kind, side }) {
    const t = this.things.get(id);
    const o = hat(kind);
    const from = this.top();
    if (id === -1) this.sled.g.getWorldPosition(from).add(v3(0, 1.6, 0));
    if (t) { t.worn.getWorldPosition(from); t.worn.removeFromParent(); t.robbed = 0.001; t.side = side; }
    o.position.copy(from);
    this.scene.add(o);
    this.grab = { side, t: 0 };
    this.loose.push({ o, from, t: 0, long: 0.2, to: 'head', kind });
    this.spray(from, 7, 3, HAT_COLORS[kind], 1, this.run.v);
  }
  #wear(kind) { const o = hat(kind); this.yeti.stack.add(o); this.hats.push(o); this.pop = 0.2; this.puffV -= 1.6; }
  lose(n) {
    // Hats still flying to his head go first, then the top of the tower.
    for (; n > 0; n--) {
      const k = this.loose.findLastIndex((h) => h.to === 'head');
      const o = k >= 0 ? this.loose.splice(k, 1)[0].o : this.hats.pop();
      if (!o) break;
      const p = o.getWorldPosition(v3(0, 0, 0));
      this.scene.add(o);
      o.position.copy(p);
      this.loose.push({ o, t: 0, long: 1.6, v: v3((Math.random() - 0.5) * 9, 3 + Math.random() * 5, -this.run.v * (0.45 + Math.random() * 0.4)) });
    }
  }
  hit(id, kind) {
    const t = this.things.get(id);
    const c = { ball: '#ffffff', rock: '#76849f', log: '#7d5640', gap: '#8fd0ff' }[kind];
    this.spray(at(this.run.y, this.run.x, 0.8), 26, 8, c, 1, this.run.v, 1.9);
    this.spray(at(this.run.y, this.run.x, 0.4), 22, 9, '#ffffff', 1, this.run.v, 1.4);
    if (t && kind !== 'gap') t.g.visible = false;
    this.hurt = 0.7; this.shake = 1; this.puffV -= 5;
  }
  snatched(kind) {
    const k = this.loose.findLastIndex((h) => h.to === 'head');
    const o = k >= 0 ? this.loose.splice(k, 1)[0].o : this.hats.pop();
    if (!o) return;
    const from = o.getWorldPosition(v3(0, 0, 0));
    this.scene.add(o); o.position.copy(from);
    this.sled.arm = 0.35;
    this.loose.push({ o, from, t: 0, long: 0.25, to: 'thief', kind });
  }
  /** Over he goes: the sledge spins off the slope and his loot flies back. */
  bumped({ side, x }) { this.sled.fall = 0.001; this.sled.side = side; this.sled.x = x; this.sled.loot.clear(); this.shake = 0.6; this.spray(at(this.run.y, x, 0.6), 26, 6, '#ffffff', 1, this.run.v, 1.5); }
  left() { this.sled.going = 0.001; }
  #thief(dt, t, y) {
    const s = this.sled;
    const r = this.run.rival;
    if (r) { if (!s.on) { s.x = r.x; s.from = 9; s.on = true; s.loot.clear(); } s.x = damp(s.x, r.x, 20, dt); s.from = damp(s.from, 0, 4, dt); s.fall = s.going = 0; } else if (!s.fall && !s.going) { s.on = false; s.g.visible = false; return; }
    s.on = !!r;
    s.g.visible = true;
    s.arm = Math.max(0, (s.arm ?? 0) - dt);
    let back = s.from, x = s.x, up = 0, spin = 0, tip = 0;
    if (s.fall) { s.fall += dt; const k = s.fall; back = k * 9; x += s.side * k * 9; up = Math.max(0, 5 * k - 9 * k * k); spin = k * 11 * s.side; tip = k * 5 * s.side; if (k > 1.1) s.fall = 0; }
    if (s.going) { s.going += dt; back = -s.going * 9; x += Math.sign(x || 1) * s.going * 5; if (s.going > 1.6) s.going = 0; }
    s.g.position.copy(at(y - back, x, bank(x, y - back) + 0.03 + up));
    s.g.rotation.set(steep(y), -Math.atan(bend(y + 1) - bend(y - 1)) / 2 + spin, -tip);
    // He leans over and reaches for the tower just before he takes one.
    const near = r && r.reach < 0.4 ? 1 : 0;
    const to = Math.sign(this.run.x - x) || 1;
    s.lean = damp(s.lean ?? 0, near ? -to * 0.35 : 0, 12, dt);
    s.rider.g.rotation.z = s.lean;
    s.rider.arms.forEach((a, i) => { const mine = (i ? -1 : 1) === to; a.rotation.x = damp(a.rotation.x, s.fall ? -2.8 : 0, 16, dt); a.rotation.z = damp(a.rotation.z, (i ? 1 : -1) * (s.fall ? 0.4 : mine && (near || s.arm) ? 2.6 : 0.5), 16, dt); });
    s.rider.head.rotation.y = damp(s.rider.head.rotation.y, r ? -to * 1.1 : 0, 8, dt);
    if (Math.random() < dt * 40 && !s.fall) this.spray(at(y - back, x, 0.1), 1, 2.4, '#ffffff', 1, this.run.v * 0.6);
  }
  bounce(id) { const t = this.things.get(id); if (t) t.squash = 0.001; this.trick = 1; this.puffV -= 4; }
  jumped() { this.puffV -= 2.5; this.spray(at(this.run.y, this.run.x, 0.1), 8, 3.5, '#ffffff', 1, this.run.v * 0.7); }
  landed(hard) { this.puffV -= hard * 0.32; this.trick = 0; this.shake = Math.max(this.shake, hard / 45); this.spray(at(this.run.y, this.run.x, 0.1), Math.round(hard), hard * 0.35, '#ffffff', 0.8, this.run.v * 0.8, 1.2); }
  flick(id) { const t = this.things.get(id); if (t) t.swung = 0.001; }

  /** The picture on the front page: a rescuer's view of him in the snow. */
  photo() {
    const r = this.run;
    const y = this.yeti;
    const target = at(r.y, r.x, 1.1);
    const cam = new THREE.PerspectiveCamera(40, 1.5, 0.1, 400);
    cam.position.copy(at(r.y + 4.8, r.x + 1.6, 1.6));
    cam.lookAt(target);
    const { flash } = this;
    flash.intensity = 1.1 + this.day.night * 1.5;
    flash.position.copy(cam.position).add(v3(0, 1.5, 0)); flash.target.position.copy(target);
    const was = [y.spin.rotation.y, this.ride.position.y, this.ride.rotation.x, this.ride.rotation.z];
    y.spin.rotation.y = Math.PI - 0.3; this.ride.position.y -= 0.72; this.ride.rotation.x = 0; this.ride.rotation.z = 0.16;
    y.arms.l.rotation.set(-0.2, 0, -2.5); y.arms.r.rotation.set(-0.2, 0, 2.3);
    const pile = new THREE.Group();
    for (let i = 0; i < 16; i++) put(pile, lump, this.snowMat, Math.cos(i * 0.39) * 1.25, 0.05, Math.sin(i * 0.39) * 1.1, 0.55 + hash(i) * 0.35, 0.45, 0.6);
    pile.position.copy(at(r.y, r.x)); this.scene.add(pile);
    const hide = [this.slide, ...[...this.things.values()].filter((t) => Math.abs(t.it.y - r.y) < 7).map((t) => t.g)].filter((o) => o.visible);
    hide.forEach((o) => { o.visible = false; });
    const size = this.gl.getSize(new THREE.Vector2());
    const ratio = this.gl.getPixelRatio();
    this.gl.setPixelRatio(1); this.gl.setSize(720, 480, false);
    this.gl.render(this.scene, cam);
    const c = document.createElement('canvas'); c.width = 720; c.height = 480;
    const g = c.getContext('2d'); g.filter = `grayscale(1) brightness(${0.95 + this.day.night * 0.3}) contrast(1.15)`; g.drawImage(this.gl.domElement, 0, 0);
    this.gl.setPixelRatio(ratio); this.gl.setSize(size.x, size.y, false);
    flash.intensity = 0;
    this.scene.remove(pile);
    [y.spin.rotation.y, this.ride.position.y, this.ride.rotation.x, this.ride.rotation.z] = was;
    hide.forEach((o) => { o.visible = true; });
    return c;
  }

  update(dt, mode) {
    const s = this.run;
    const t = (this.time += dt);
    if (mode === 'home') this.glide += (10.6 - this.glide) * (1 - Math.exp(-2.6 * dt));
    const y = (this.y = s.y + this.glide);
    const here = at(y);
    const z = -y;
    this.#sky(dt, y, here);
    const first = Math.floor((y - 34) / STEP) * STEP;
    if (this.shapedAt === null || Math.abs(first - this.shapedAt) >= 6) this.#shape(first);
    const c0 = Math.floor((y - 18) / 4), c1 = Math.floor(Math.min(LENGTH + 40, y + 125) / 4);
    let made = 0;
    for (let n = c0; n <= c1; n++) if (!this.cells.has(n) && !(n * 4 > LENGTH + 4 && n * 4 < LENGTH + 24)) { this.cells.set(n, this.#scenery(n)); if (this.placed && ++made > 2) break; }
    for (const [n, g] of this.cells) if (n < c0 || n > c1) { this.scene.remove(g); free(g); this.cells.delete(n); }
    this.den.visible = y > LENGTH - 150 || !this.warm;
    this.fire.intensity = 55 * smooth(LENGTH - 150, LENGTH - 90, y);
    for (const b of this.babies) b.g.visible = this.den.visible;

    this.#yeti(dt, t, y, mode);
    this.#things(dt, t, y);
    this.#thief(dt, t, y);
    this.#family(dt, t, mode);
    this.#hats(dt);
    for (const b of this.bits) { if (b.t >= b.long) continue; b.t += dt; b.v.y -= 13 * dt; b.o.position.addScaledVector(b.v, dt); b.o.scale.setScalar(b.size * (1 - b.t / b.long)); if (b.t >= b.long) b.o.visible = false; }
    const f = this.flakes.geometry.attributes.position;
    this.flakes.position.set(here.x, here.y - 3, 0);
    for (let i = 0; i < f.count; i++) { let u = f.getY(i) - dt * (0.9 + (i % 7) * 0.14); if (u < 0) u += 18; f.setY(i, u); let q = f.getZ(i); while (q > z + 9) q -= 50; while (q < z - 41) q += 50; f.setZ(i, q); }
    f.needsUpdate = true;

    // The avalanche rolls along behind, and over him at the end.
    const near = mode === 'over' ? (this.buried = Math.min(9, this.buried + dt * 16)) - s.behind : -s.behind;
    this.slide.visible = mode !== 'menu' && mode !== 'home' && y > 18 && -near < this.back + 2; // nothing to draw while it is behind the lens
    if (this.slide.visible) {
      const { m, q, e, sc, p } = (this.hand ??= { m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), sc: v3(1, 1, 1), p: v3(0, 0, 0) });
      this.rolls.forEach((o, i) => {
        const wave = Math.sin(t * o.w * 0.5 + i) * 0.8;
        const yy = y + near - o.deep + wave;
        // Low in the middle and high at the sides, so it is felt at the edges of the picture and never hides the way ahead.
        const side = smooth(2.5, 9, Math.abs(o.x - s.x));
        move(p, yy, o.x, bank(o.x, yy) + side * 1.6 + Math.abs(Math.sin(t * o.w * 0.7 + i * 2)) * (0.4 + side) - 0.2);
        const clear = smooth(this.back - 2, this.back - 4.5, y - yy); // nothing right in front of the lens
        e.set(-t * o.w, i, 0); q.setFromEuler(e); sc.setScalar(Math.max(0.001, o.r * (0.55 + side * 0.6) * clear));
        this.slide.setMatrixAt(i, m.compose(p, q, sc));
      });
      this.slide.instanceMatrix.needsUpdate = true;
      if (s.behind < Math.min(7, lead(s.slope) - 3) || mode === 'over') { this.shake = Math.max(this.shake, 0.32); this.spray(at(y + near + 0.5, (Math.random() - 0.5) * 12, 1), 3, 4, '#ffffff', 1.2, s.v, 1.8); }
    }
    this.#camera(dt, t, y, here, mode);
    if (!this.warm) this.#warmUp();
    this.gl.render(this.scene, this.camera);
  }
  /** Draws one of everything during the menu, so nothing is prepared for the first time in the middle of a ride. */
  #warmUp() {
    const all = ['tourist', 'air', 'rock', 'log', 'gap', 'tent', 'rope', 'ball'].map((kind, i) => this.#thing({ id: -9 - i, kind, y: 6, x: 0, z: 1, a: 0, b: 0, long: 3, high: 4, hat: 1, from: 1 }));
    const hidden = [this.sled.g, this.slide, this.bits[0].o].filter((o) => !o.visible);
    const loose = []; this.scene.traverse((o) => { if ((o.isMesh || o.isSprite) && o.frustumCulled) { o.frustumCulled = false; loose.push(o); } });
    hidden.forEach((o) => { o.visible = true; });
    this.grooves.count = 1;
    this.gl.render(this.scene, this.camera);
    this.grooves.count = 0;
    hidden.forEach((o) => { o.visible = false; });
    loose.forEach((o) => { o.frustumCulled = true; });
    all.forEach((t) => this.#drop(t));
    this.warm = true;
  }
  #sky(dt, y, here) {
    const want = DAY[HOURS[(this.run.slope - 1) % 3][Math.min(3, Math.floor((y / LENGTH) * 4))]];
    const d = this.day;
    const e = this.placed ? 1 - Math.exp(-dt * 0.7) : 1;
    for (const k of ['top', 'low', 'sun', 'snow']) d[k].lerp(want[k], e);
    d.power += (want.power - d.power) * e; d.night += (want.night - d.night) * e;
    const u = this.sky.material.uniforms;
    u.top.value.copy(d.top); u.low.value.copy(d.low); u.night.value = d.night;
    this.fog.color.copy(d.low); this.haze.value.copy(d.low);
    this.hemi.groundColor.copy(d.snow); this.hemi.color.copy(d.top).lerp(d.low, 0.6); this.hemi.intensity = 1.45 + d.night * 0.35;
    this.sun.color.copy(d.sun); this.sun.intensity = d.power;
    this.peaks.color.copy(d.low).lerp(new THREE.Color('#ffffff'), 0.45 * (1 - d.night * 0.6));
    this.sun.position.set(here.x - 13, here.y + 25, here.z + 6); this.sun.target.position.set(here.x, here.y - 2, here.z - 10);
    this.sky.position.copy(here); this.far.position.set(here.x * 0.9, here.y - 24, here.z); this.base.value = here.y - 24;
  }
  #yeti(dt, t, y, mode) {
    const s = this.run;
    const k = this.yeti;
    const playing = mode === 'play';
    const slope = steep(y);
    const x = s.x * (mode === 'home' ? Math.exp(-this.glide * 0.35) : 1);
    if (dt > 0) {
      const vx = (x - this.lastX) / dt;
      const curve = (bend(y + 2) - 2 * bend(y) + bend(y - 2)) / 4;
      const n = this.hats.length;
      // The tower swings against his turns, and squashes and stretches with jumps.
      this.leanV += (-(62 / (1 + n * 0.09)) * this.lean - 4.2 * this.leanV - curve * s.v * s.v * 0.35) * dt - (vx - this.vx) * 0.06;
      this.lean = Math.max(-0.8, Math.min(0.8, this.lean + this.leanV * dt));
      const float = s.air && s.vz < 4 ? 0.7 : 0;
      this.puffV += (-(110 / (1 + n * 0.04)) * (this.puff - float) - 7 * this.puffV) * dt;
      this.puff = Math.max(-0.5, Math.min(1.5, this.puff + this.puffV * dt));
      this.vx = vx; this.lastX = x;
    }
    const turnTo = -Math.atan(bend(y + 1) - bend(y - 1)) / 2;
    const roll = Math.max(-0.5, Math.min(0.5, this.vx * 0.03));
    const r = this.ride;
    r.position.copy(at(y, x, s.z + 0.02));
    const pitch = s.air ? slope * 0.4 + s.vz * 0.018 : slope;
    r.rotation.x = damp(r.rotation.x, mode === 'home' ? 0 : pitch, 16, dt);
    r.rotation.y = damp(r.rotation.y, turnTo - roll * 0.7, 18, dt);
    r.rotation.z = damp(r.rotation.z, -roll, 20, dt);
    this.hurt = Math.max(0, this.hurt - dt);
    this.tray.rotation.y += dt * (this.hurt ? 14 : 0.6);
    this.tray.position.y = damp(this.tray.position.y, s.air ? 0.12 : 0, 14, dt);

    // Facing: the camera in the menu and at home, downhill in between; a full turn off a tent.
    const showing = mode === 'menu' || mode === 'home';
    this.facing = damp(this.facing, showing ? 0.25 : Math.PI, mode === 'home' ? 4 : 9, dt);
    if (this.trick > 0) this.trick = Math.max(0.0001, this.trick - dt / 1.05);
    k.spin.rotation.y = this.facing + (this.trick > 0 ? (1 - this.trick) * Math.PI * 2 : 0) + (this.hurt ? Math.sin(this.hurt * 18) * 0.5 : 0);

    const duck = s.ducking > 0 && playing;
    const low = duck ? 0.54 : 1;
    k.body.scale.y = damp(k.body.scale.y, low * (1 - Math.max(-0.12, Math.min(0.2, -this.puff * 0.35))), 26, dt);
    k.body.scale.x = k.body.scale.z = damp(k.body.scale.x, duck ? 1.13 : 1, 26, dt);
    k.body.position.y = 0.2;
    k.body.rotation.x = damp(k.body.rotation.x, showing ? 0 : duck ? 0.12 : 0.1, 12, dt);
    this.grab && (this.grab.t += dt) > 0.28 && (this.grab = null);
    const wave = Math.sin(t * 6);
    for (const [q, sign] of [['l', -1], ['r', 1]]) {
      const a = k.arms[q];
      let fwd = 0, out = 1.05 + Math.sin(t * 9 + sign) * 0.06 + roll * sign * 1.3;
      if (duck) { fwd = 0.6; out = 1.5; }
      if (s.air) { fwd = 0; out = this.trick > 0 ? 2.7 : 2.1; }
      if (this.hurt || mode === 'over') { fwd = -0.6; out = 2.5 + Math.sin(t * 30 + sign) * 0.3; }
      if (mode === 'menu') { out = sign > 0 ? 2.5 + wave * 0.25 : 0.4; fwd = 0; }
      if (mode === 'home') { out = 2.4 + wave * 0.2 * sign; fwd = 0; }
      // Seen from behind, his right hand is on the left of the body as built.
      if (this.grab && -sign === this.grab.side) { out = 1.75; fwd = -0.2; }
      a.rotation.x = damp(a.rotation.x, fwd, 24, dt);
      a.rotation.z = damp(a.rotation.z, out * sign, 24, dt);
      k.legs[q].rotation.x = damp(k.legs[q].rotation.x, s.air ? -0.7 : 0, 14, dt);
      k.legs[q].rotation.z = sign * 0.12;
    }
    const scared = mode === 'over' || this.hurt > 0 || (playing && s.behind < lead(s.slope) - 5);
    k.eyes.forEach(({ e, pupil }) => { e.scale.setScalar(damp(e.scale.x, scared ? 1.35 : 1, 14, dt)); pupil.position.x = showing ? Math.sin(t * 0.9) * 0.03 : 0; });
    k.mouth.scale.y = damp(k.mouth.scale.y, scared ? 0.16 : 0.08, 12, dt);

    // Groove in the snow, and spray off the edge of the tray
    if (s.air || y - this.lastGroove > 3) this.lastGroove = y;
    while (playing && !s.air && y - this.lastGroove > 0.7) {
      this.lastGroove += 0.7;
      const m = new THREE.Matrix4().compose(at(this.lastGroove - 0.35, x, 0.05), new THREE.Quaternion().setFromEuler(new THREE.Euler(slope, 0, 0)), v3(1, 1, 1));
      this.grooves.setMatrixAt(this.grooveN++ % 90, m); this.grooves.count = Math.min(90, this.grooveN); this.grooves.instanceMatrix.needsUpdate = true;
      const turning = Math.min(1, Math.abs(this.vx) / 12);
      for (const e of [-1, 1]) this.spray(at(y - 0.4, x + e * 0.85, 0.1), 1 + Math.round(turning * 4), 2 + turning * 4, '#ffffff', 1, s.v * 0.55, 1.1);
    }

    // The tower
    this.pop = Math.max(0, (this.pop ?? 0) - dt);
    k.stack.position.y = 0.2 + 2.72 * k.body.scale.y;
    let hx = 0, hy = 0;
    const lean = this.lean + Math.sin(t * 2.1) * 0.02;
    const gap = PITCH * (1 + this.puff * 0.75);
    const last = this.hats.length - 1;
    this.hats.forEach((o, i) => {
      const b = lean * Math.min(1.25, 0.12 + i * 0.075);
      o.position.set(hx, hy, 0);
      o.rotation.set(0, i * 1.7, 0); o.rotateOnWorldAxis(Z, -b);
      hx += Math.sin(b) * gap; hy += Math.cos(b) * gap;
      const w = i === last ? Math.sin((this.pop / 0.2) * Math.PI) * 0.35 : 0;
      o.scale.set(1.45 + w, 1.45 - w, 1.45 + w);
    });
    k.stack.rotation.set(-r.rotation.x, 0, -r.rotation.z * 0.6); // the tower itself stays upright
  }
  #things(dt, t, y) {
    for (const it of this.run.items) { if (it.y > y + 120) break; if (!this.things.has(it.id) && it.y > y - 12) this.things.set(it.id, this.#thing(it)); }
    for (const [id, o] of this.things) {
      const it = o.it;
      if (it.y < y - 24) { this.#drop(o); this.things.delete(id); continue; }
      if (y - it.y > this.back - 3.4 && it.kind !== 'gap') o.g.visible = false; // about to fill the lens
      if (it.kind === 'tourist') {
        const b = o.body;
        if (o.robbed) {
          // Spins round and sits down in the snow, holding his head.
          o.robbed += dt;
          const k = Math.min(1, o.robbed / 0.75);
          b.position.x = it.x + o.side * k * 2.4; b.position.y = Math.sin(k * Math.PI) * 1.3 - k * 0.35;
          b.rotation.y += dt * 17 * (1 - k) * o.side; b.rotation.x = -k * 0.35;
          o.arms.forEach((a, i) => { a.rotation.x = -2.8; a.rotation.z = (i ? -1 : 1) * 0.35; });
        } else { o.head.rotation.y = Math.sin(t * 1.3 + it.id) * 0.5; o.arms[1].rotation.x = -1.55; b.position.y = Math.abs(Math.sin(t * 2.4 + it.id)) * 0.04; }
      }
      if (o.ball) { // rolls in from the side and is on its track as he arrives
        const d = Math.min(46, it.y - y);
        const x = it.a * LANE + it.from * Math.max(-3, d) * 0.24;
        o.ball.position.set(x, bank(x, it.y) + 1.05, 0); o.ball.rotation.z = x * -0.9;
      }
      if (it.kind === 'air' && !o.robbed) { o.worn.rotation.y = t * 3 + it.id; o.worn.position.y = it.z + 1.3 + Math.sin(t * 4 + it.id) * 0.12; }
      if (o.squash) { o.squash += dt; const k = o.squash; o.g.scale.y = 1 - Math.exp(-k * 5) * Math.cos(k * 22) * 0.75; }
      if (o.swing) { if (o.swung) o.swung += dt; o.g.rotation.x = Math.sin(t * 3 + it.id) * 0.03 - (o.swung ? Math.exp(-o.swung * 3) * Math.sin(o.swung * 16) * 0.4 : 0); }
    }
  }
  #family(dt, t, mode) {
    if (!this.den.visible) return;
    this.babies.forEach((b, i) => {
      const warm = b.count > 0;
      b.hop = Math.max(0, (b.hop ?? 0) - dt);
      const joy = warm ? Math.abs(Math.sin(t * 7 + i * 1.3)) * 0.22 : 0;
      b.body.position.y = joy * 2 + Math.sin((b.hop / 0.3) * Math.PI) * 0.6;
      b.body.position.x = warm ? 0 : Math.sin(t * 52 + i) * 0.03; // shivering
      b.arms.l.rotation.z = -(warm ? 2.4 + Math.sin(t * 9 + i) * 0.3 : 0.25); b.arms.r.rotation.z = warm ? 2.4 - Math.sin(t * 9 + i) * 0.3 : 0.25;
      b.arms.l.rotation.x = b.arms.r.rotation.x = warm ? 0 : -1.1;
      b.mouth.scale.y = warm ? 0.13 : 0.03;
      b.stack.position.y = 3.2 + b.body.position.y;
    });
    // Hats go round the family, one each, then a second round.
    if (mode === 'home' && this.glide > 9.4 && this.hats.length && (this.giving = (this.giving ?? 0) - dt) < 0) {
      this.giving = Math.max(0.07, 0.24 - this.gave * 0.012);
      const o = this.hats.pop();
      const from = o.getWorldPosition(v3(0, 0, 0));
      const baby = this.babies[[2, 1, 3, 0, 4][this.gave++ % BABIES]];
      this.scene.add(o); o.position.copy(from);
      this.loose.push({ o, from, t: 0, long: 0.36, to: 'baby', baby });
    }
  }
  #hats(dt) {
    for (const h of this.loose) {
      h.t += dt;
      const k = Math.min(1, h.t / h.long);
      if (h.v) { h.v.y -= 15 * dt; h.o.position.addScaledVector(h.v, dt); h.o.rotation.x += dt * 7; h.o.rotation.z += dt * 5; const floor = drop(-h.o.position.z) + 0.12; if (h.o.position.y < floor) { h.o.position.y = floor; h.v.multiplyScalar(0.6).setY(2); } }
      else {
        const to = h.to === 'head' ? this.top() : h.to === 'thief' ? this.sled.loot.getWorldPosition(v3(0, 0, 0)).add(v3(0, this.sled.loot.children.length * 0.2, 0)) : h.baby.stack.getWorldPosition(v3(0, 0, 0)).add(v3(0, h.baby.count * 0.2, 0));
        h.o.position.lerpVectors(h.from, to, k); h.o.position.y += Math.sin(k * Math.PI) * (h.to === 'head' ? 0.8 : 1.8); h.o.rotation.y = k * 9;
      }
      if (k < 1) continue;
      h.end = true;
      this.scene.remove(h.o);
      if (h.to === 'head') this.#wear(h.kind);
      if (h.to === 'thief' && this.run.rival) { const l = this.sled.loot; h.o.position.set(0, l.children.length * 0.24, 0); h.o.rotation.set(0, l.children.length, 0); h.o.scale.setScalar(1.05); l.add(h.o); }
      if (h.to === 'baby') { const b = h.baby; h.o.position.set(0, b.count * 0.42, 0); h.o.rotation.set(0, b.count, 0); h.o.scale.setScalar(1.75); b.stack.add(h.o); b.count++; b.hop = 0.3; this.onGive?.(this.gave, this.hats.length); }
    }
    this.loose = this.loose.filter((h) => !h.end);
  }
  #camera(dt, t, y, here, mode) {
    const s = this.run;
    const more = Math.min(20, this.hats.length);
    const back = this.back = (this.tall ? 9.6 : 8.4) + more * 0.14;
    const up = (this.tall ? 9.4 : 8.2) + more * 0.32;
    let eye = at(y - back, s.x * 0.62);
    eye.y = Math.max(here.y + up, eye.y + 2.2) + s.z * 0.8;
    let look = at(y + 11, s.x * 0.45, 0.4 + more * 0.05);
    look.y += s.z * 0.8;
    let follow = 11;
    if (mode === 'menu') { eye = v3(here.x + (this.tall ? 0.9 : 0.3) + Math.sin(t * 0.3) * 0.5, here.y + 2.7, here.z + (this.tall ? 7.2 : 5.9)); look = this.tall ? v3(here.x, here.y - 0.6, here.z) : v3(here.x - 1.85, here.y + 1.2, here.z); follow = 3; }
    if (mode === 'home') { const c = at(LENGTH + 8.5); eye = this.tall ? v3(c.x, c.y + 4.4, c.z + 15.2) : v3(c.x - 0.4, c.y + 3.4, c.z + 11); look = this.tall ? v3(c.x, c.y - 0.6, c.z) : v3(c.x - 2.7, c.y + 1.9, c.z); follow = 2.4; }
    if (mode === 'over') { eye.y += 1; follow = 3; }
    this.eyeAt ??= eye.clone(); this.lookAt ??= look.clone();
    if (!this.placed) { this.eyeAt.copy(eye); this.lookAt.copy(look); }
    // Carried along exactly with him; only the framing is eased.
    const moved = here.clone().sub(this.lastHere ?? here);
    if (this.placed) { this.eyeAt.add(moved); this.lookAt.add(moved); }
    this.lastHere = here;
    const e = 1 - Math.exp(-dt * follow);
    this.eyeAt.lerp(eye, e); this.lookAt.lerp(look, e);
    this.placed = true;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const j = this.calm ? 0 : this.shake ** 2 * 0.55;
    const c = this.camera;
    c.position.copy(this.eyeAt).add(v3((Math.random() - 0.5) * j, (Math.random() - 0.5) * j, 0));
    c.lookAt(this.lookAt);
    if (mode === 'play') c.rotateZ(-Math.max(-0.05, Math.min(0.05, this.vx * 0.003)));
    const fast = mode === 'play' ? Math.min(1.35, s.v / 20) * 9 - 4 : 0;
    this.fov = damp(this.fov ?? this.wideFov, this.wideFov + fast, 3, dt);
    if (Math.abs(this.fov - c.fov) > 0.02) { c.fov = this.fov; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }
}
const Z = new THREE.Vector3(0, 0, 1);

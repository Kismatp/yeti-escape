// The yeti, the tourists, their hats and the tray. Everyone is built facing +z with feet at y = 0.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const mat = (color, roughness = 0.85, more) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
const M = {};
const paint = (color, roughness) => (M[color + roughness] ??= mat(color, roughness)); // shared, so hundreds of parts need few materials
const G = {
  ball: new THREE.SphereGeometry(1, 24, 16),
  bead: new THREE.SphereGeometry(1, 14, 9), // for small things, a quarter of the work
  tube: new THREE.CylinderGeometry(1, 1, 1, 20),
  cone: new THREE.ConeGeometry(1, 1, 20),
  box: new THREE.BoxGeometry(1, 1, 1),
  pill: new THREE.CapsuleGeometry(1, 1.4, 6, 16),
  stub: new THREE.CapsuleGeometry(1, 1.4, 4, 10),
  ring: new THREE.TorusGeometry(1, 0.28, 6, 18),
  tuft: new THREE.ConeGeometry(0.13, 0.42, 5),
};
export const put = (parent, geo, m, x, y, z, sx = 1, sy = sx, sz = sx) => { const o = new THREE.Mesh(G[geo] ?? geo, typeof m === 'string' ? paint(m, 0.85) : m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o; };
const group = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
/** Joins the plain parts of every group into one mesh each, so a crowd stays cheap to draw. Parts in `keep` stay separate.
 *  With a name, everything built the same way shares one set of shapes. */
const shared = new Map();
export function fuse(root, keep = [], name = '') {
  const groups = [];
  root.traverse((o) => { if (!o.isMesh) groups.push(o); });
  for (const [n, g] of groups.entries()) {
    const parts = g.children.filter((o) => o.isMesh && !o.isInstancedMesh && !o.material.transparent && o.material.side === THREE.FrontSide && !keep.includes(o));
    if (parts.length < 2) continue;
    const key = name && name + n;
    const shape = shared.get(key) ?? mergeGeometries(parts.map((o) => {
      o.updateMatrix();
      const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrix);
      geo.deleteAttribute('uv');
      const n = geo.attributes.position.count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) o.material.color.toArray(col, i * 3);
      return geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }));
    if (key) shared.set(key, shape);
    const m = new THREE.Mesh(shape, painted);
    m.castShadow = m.receiveShadow = true;
    m.userData.own = !key;
    g.remove(...parts);
    g.add(m);
  }
  return root;
}
/** Frees the joined shapes of something that has left the scene. */
export const free = (root) => root.traverse((o) => { if (o.userData.own) o.geometry.dispose(); });

/** Eight hats, each about 0.3 m tall and centred on its brim. */
export const HAT_COLORS = ['#e23d3d', '#f2b632', '#2f9e8f', '#8d5fd3', '#ef7d2d', '#3f7fe0', '#e85d9a', '#7a5230'];
const made = [];
/** All hats of a kind share one shape. */
export const hat = (kind) => (made[kind] ??= sew(kind)).clone();
function sew(kind) {
  const g = new THREE.Group();
  const c = HAT_COLORS[kind];
  if (kind === 0) { put(g, 'bead', c, 0, 0.06, 0, 0.37, 0.34, 0.37); put(g, 'ring', '#fff6ea', 0, 0.03, 0, 0.34, 0.34, 0.5).rotation.x = Math.PI / 2; put(g, 'bead', '#fff6ea', 0, 0.44, 0, 0.13); } // bobble hat
  if (kind === 1) { put(g, 'tube', c, 0, 0.17, 0, 0.32, 0.36, 0.32).rotation.z = 0.06; for (const y of [0.06, 0.18, 0.3]) put(g, 'ring', '#a3262a', 0, y, 0, 0.325, 0.325, 0.09).rotation.x = Math.PI / 2; } // Dhaka topi
  if (kind === 2) { put(g, 'tube', c, 0, 0.02, 0, 0.62, 0.05, 0.62); put(g, 'tube', c, 0, 0.18, 0, 0.31, 0.32, 0.31); put(g, 'tube', '#1d3c46', 0, 0.09, 0, 0.325, 0.09, 0.325); } // sun hat
  if (kind === 3) { put(g, 'cone', c, 0, 0.36, 0, 0.36, 0.78, 0.36); put(g, 'bead', '#ffe27a', 0, 0.78, 0, 0.11); for (let i = 0; i < 5; i++) put(g, 'bead', '#ffe27a', Math.cos(i * 1.26) * 0.27, 0.18, Math.sin(i * 1.26) * 0.27, 0.055); } // party hat
  if (kind === 4) { put(g, 'bead', c, 0, 0.04, 0, 0.4, 0.33, 0.42); put(g, 'tube', '#2a2f3a', 0, 0.02, 0, 0.42, 0.06, 0.44); put(g, 'tube', '#fff3c4', 0, 0.12, 0.38, 0.1, 0.1, 0.1).rotation.x = Math.PI / 2; } // climbing helmet
  if (kind === 5) { put(g, 'bead', c, 0, 0.03, 0, 0.36, 0.28, 0.36); put(g, 'tube', c, 0, 0.03, 0.36, 0.27, 0.05, 0.3); } // cap
  if (kind === 6) { for (const s of [-1, 1]) put(g, 'stub', c, s * 0.16, 0.42, 0, 0.085, 0.16, 0.06); put(g, 'bead', c, 0, 0.05, 0, 0.36, 0.26, 0.36); for (const s of [-1, 1]) put(g, 'stub', '#ffd3e4', s * 0.16, 0.42, 0.045, 0.045, 0.11, 0.03); } // rabbit ears
  if (kind === 7) { const b = put(g, 'tube', c, 0, 0.03, 0, 0.6, 0.05, 0.5); b.rotation.z = 0.04; put(g, 'bead', c, 0, 0.18, 0, 0.3, 0.27, 0.34); put(g, 'tube', '#2a1a12', 0, 0.09, 0, 0.32, 0.07, 0.35); } // cowboy hat
  return fuse(g);
}

const JACKETS = ['#e4572e', '#2e86ab', '#f3a712', '#7b3fa0', '#1f9d73', '#d7263d', '#3a57c4', '#e36fa6'];
const SKINS = ['#f1c7a3', '#d9a077', '#b97a50', '#8f5a37', '#f5d6bd'];
const any = (l) => l[Math.floor(Math.random() * l.length)];
const resting = [];
/** A tourist with a camera, wearing the given kind of hat. Those who have left the picture are used again. */
export function tourist(kind) {
  const p = resting.length > 9 ? resting.splice(Math.floor(Math.random() * resting.length), 1)[0] : dress();
  p.g.position.set(0, 0, 0); p.g.rotation.set(0, 0, 0); p.head.rotation.set(0, 0, 0);
  p.arms.forEach((a, i) => a.rotation.set(0, 0, i ? 0.2 : -0.2));
  p.worn = hat(kind);
  p.worn.position.set(0, 0.26, -0.02);
  p.head.add(p.worn);
  return p;
}
export function rest(p) { p.worn.removeFromParent(); p.g.removeFromParent(); resting.push(p); }
function dress() {
  const g = new THREE.Group();
  const jacket = any(JACKETS);
  for (const s of [-1, 1]) { put(g, 'stub', '#2b3350', s * 0.16, 0.3, 0, 0.12, 0.2, 0.13); put(g, 'bead', '#4b2f22', s * 0.16, 0.08, 0.06, 0.14, 0.09, 0.2); }
  const top = group(g, 0, 0.95, 0);
  for (const [y, r] of [[-0.24, 0.35], [-0.02, 0.38], [0.2, 0.34]]) put(top, 'bead', jacket, 0, y, 0, r, 0.19, r * 0.86); // a puffy jacket
  put(top, 'bead', any(JACKETS), 0, 0.02, -0.38, 0.27, 0.36, 0.2);
  put(top, 'stub', '#3a4358', 0, 0.42, -0.36, 0.1, 0.1, 0.1).rotation.z = Math.PI / 2;
  const arms = [-1, 1].map((s) => { const a = group(top, s * 0.36, 0.17, 0); put(a, 'stub', jacket, 0, -0.2, 0, 0.115, 0.15, 0.115); put(a, 'bead', '#2b2b33', 0, -0.44, 0, 0.11); a.rotation.z = s * 0.2; return a; });
  const cam = group(arms[1], 0, -0.5, 0.08);
  put(cam, 'box', '#22242c', 0, 0, 0.06, 0.3, 0.2, 0.14); put(cam, 'tube', '#0f1014', 0, 0, 0.17, 0.08, 0.1, 0.08).rotation.x = Math.PI / 2;
  const head = group(g, 0, 1.58, 0);
  put(head, 'bead', any(SKINS), 0, 0, 0, 0.38, 0.37, 0.36);
  put(head, 'bead', any(['#2a1a14', '#5b3820', '#c98a3c', '#8d3b1e']), 0, 0.06, -0.06, 0.4, 0.36, 0.37);
  for (const s of [-1, 1]) { put(head, 'bead', '#ffffff', s * 0.14, 0.04, 0.33, 0.082, 0.1, 0.05); put(head, 'bead', '#171218', s * 0.14, 0.04, 0.362, 0.045, 0.06, 0.03); }
  put(head, 'bead', '#e58a6b', 0, -0.05, 0.38, 0.06);
  put(head, 'bead', '#7a2620', 0, -0.19, 0.33, 0.07, 0.05, 0.03);
  fuse(g);
  return { g, head, arms };
}

/** The round woven tray he rides on. */
export function nanglo() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#d9a95c'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { g.fillStyle = (x + y) & 1 ? '#c08a3e' : '#e8c07a'; g.fillRect(x * 16 + 1, y * 16 + 1, 14, 14); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const o = new THREE.Group();
  put(o, 'tube', new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }), 0, 0.1, 0, 1.35, 0.08, 1.35);
  const rim = put(o, new THREE.TorusGeometry(1.36, 0.11, 8, 36), '#a8682a', 0, 0.17, 0); rim.rotation.x = Math.PI / 2;
  return o;
}
export function yeti() {
  const g = new THREE.Group(); // hats ride on this
  const spin = group(g); // turns him round
  const body = group(spin);
  const fur = mat('#f4f8ff', 0.95);
  const skin = mat('#6f8fc0', 0.7);
  put(body, 'ball', fur, 0, 1.25, 0, 0.98, 1.08, 0.86);
  const head = group(body, 0, 2.3, 0.04);
  put(head, 'ball', fur, 0, 0.05, 0, 0.74, 0.7, 0.68);
  put(head, 'ball', skin, 0, -0.03, 0.3, 0.53, 0.45, 0.42);
  const eyes = [-1, 1].map((s) => { const e = group(head, s * 0.2, 0.11, 0.66); put(e, 'ball', paint('#ffffff', 0.25), 0, 0, 0, 0.16, 0.19, 0.1); const pupil = put(e, 'ball', paint('#14111c', 0.2), 0, 0, 0.075, 0.065, 0.08, 0.045); return { e, pupil }; });
  const brows = [-1, 1].map((s) => put(head, 'pill', fur, s * 0.2, 0.36, 0.64, 0.06, 0.1, 0.06));
  brows.forEach((b) => { b.rotation.z = Math.PI / 2; });
  put(head, 'ball', mat('#4d6a99', 0.6), 0, -0.05, 0.72, 0.1, 0.075, 0.07);
  const mouth = put(head, 'ball', '#33233f', 0, -0.24, 0.66, 0.2, 0.05, 0.07);
  for (const s of [-1, 1]) put(head, 'cone', paint('#fffdf2', 0.4), s * 0.11, -0.19, 0.72, 0.045, 0.12, 0.04);
  const cheeks = [-1, 1].map((s) => put(head, 'ball', skin, s * 0.32, -0.17, 0.55, 0.13));
  const arm = (s) => { const a = group(body, s * 0.86, 1.72, 0); put(a, 'pill', fur, 0, -0.52, 0, 0.26, 0.42, 0.26); put(a, 'ball', skin, 0, -1.14, 0.04, 0.24, 0.24, 0.22); return a; };
  const leg = (s) => { const l = group(body, s * 0.42, 0.55, 0); put(l, 'pill', fur, 0, -0.18, 0, 0.3, 0.2, 0.3); put(l, 'ball', skin, 0, -0.45, 0.14, 0.31, 0.13, 0.42); return l; };
  const arms = { l: arm(-1), r: arm(1) };
  const legs = { l: leg(-1), r: leg(1) };
  // Shaggy fur: tufts on spirals round the body and head, all pointing down and out.
  const q = new THREE.Quaternion();
  const down = new THREE.Vector3(0, 1, 0);
  const cover = (parent, n, cx, cy, cz, rx, ry, rz, skip) => {
    const list = [];
    for (let i = 0; i < n; i++) {
      const y = 1 - (2 * (i + 0.5)) / n;
      const r = Math.sqrt(1 - y * y);
      const a = i * 2.39996;
      const d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      if (skip?.(d)) continue;
      const p = new THREE.Vector3(cx + d.x * rx * 0.99, cy + d.y * ry * 0.99, cz + d.z * rz * 0.99);
      q.setFromUnitVectors(down, d.clone().add(new THREE.Vector3(0, -1.25, 0)).normalize());
      list.push(new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 0.8 + ((i * 7) % 5) * 0.12, 1)));
    }
    const m = new THREE.InstancedMesh(G.tuft, fur, list.length);
    list.forEach((x, i) => { m.setMatrixAt(i, x); m.setColorAt(i, new THREE.Color(i % 3 ? '#ffffff' : '#d6e4fa')); });
    m.castShadow = true;
    parent.add(m);
  };
  cover(body, 330, 0, 1.25, 0, 0.98, 1.08, 0.86);
  cover(head, 150, 0, 0.05, 0, 0.74, 0.7, 0.68, (d) => d.z > 0.45 && d.y < 0.62 && Math.abs(d.x) < 0.72);
  for (const a of Object.values(arms)) cover(a, 60, 0, -0.5, 0, 0.27, 0.66, 0.27);
  const stack = group(g, 0, 2.95, 0);
  fuse(g, [mouth, ...brows, ...cheeks, ...eyes.map((o) => o.pupil)], 'yeti');
  return { g, spin, body, head, eyes, brows, mouth, cheeks, arms, legs, stack };
}

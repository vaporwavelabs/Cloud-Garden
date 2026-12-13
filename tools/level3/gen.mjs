// Level 3 "Lagoon Isles" generator: builds models-src/l3/floating_island_l3.gltf, src/creature/walkmap_l3.json and
// zones_l3.json from Thalrex's reference image (models-src/l3/ref-lagoon.jpg): a floating turquoise lagoon holding a
// white-sand island with a thatched hut, palms, bushes with orange flowers, white boulders, barrels and crates, a
// smaller hut islet behind-left, a rocky palm islet behind-right and two rowboats. Textures come from
// tools/level3/ref-textures.py (run it first). The Level 1 document supplies the clouds, lanterns, birds and petals;
// its House and Tree nodes keep their names and frames (the Sprouts' home/roof/shelter code uses them) with new meshes.
//   python3 tools/level3/ref-textures.py && cd tools && node level3/gen.mjs   (then node optimize-models.mjs, node build.mjs)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import { writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from '../../src/vendor/three/three.module.js';
import { mergeGeometries } from '../level2/bgu.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const TEXDIR = join(ROOT, 'models-src/l3tex');

// ------------------------------------------------------------------ noise
let seed = 7654321;
const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rr = (a, b) => a + (b - a) * rnd();
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, z) { const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi; const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
const fbm = (x, z) => vnoise(x, z) * 0.6 + vnoise(x * 2.1 + 7, z * 2.1 + 3) * 0.3 + vnoise(x * 4.3 + 1, z * 4.3 + 9) * 0.1;
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ layout (Island-local metres, +z toward the camera)
const WATER_Y = 0.6, GROUND_Y = 0.74, SEABED = 0.22;
const LAG = { x: 0, z: -0.35, rx: 6.3, rz: 6.75 };          // the floating lagoon disc
function lagR(th) { const e = 1 / Math.sqrt((Math.cos(th) / LAG.rx) ** 2 + (Math.sin(th) / LAG.rz) ** 2);
  return e * (1 + 0.025 * Math.sin(5 * th + 0.7) + 0.018 * Math.sin(11 * th + 2.1)); }
// islands: centre, radii, outline wobble, plateau height
const ISLES = [
  { id: 'main', x: 0.15, z: 0.95, rx: 3.05, rz: 3.65, top: GROUND_Y, ph: 0.3 },
  { id: 'hutA', x: -3.05, z: -3.45, rx: 1.55, rz: 1.4, top: 0.72, ph: 1.7 },
  { id: 'rockB', x: 3.35, z: -3.7, rx: 1.2, rz: 1.1, top: 0.71, ph: 4.2 },
];
function isleS(I, x, z) {   // 1 = this island's waterline outline
  const dx = (x - I.x) / I.rx, dz = (z - I.z) / I.rz, th = Math.atan2(dz, dx);
  const w = 1 + 0.07 * Math.sin(3 * th + I.ph) + 0.05 * Math.sin(5 * th + I.ph * 2) + 0.03 * Math.sin(9 * th + I.ph * 3);
  return Math.hypot(dx, dz) / w;
}
const MAIN = ISLES[0];
const mainS = (x, z) => isleS(MAIN, x, z);
export function groundY(x, z) {
  let y = SEABED + (fbm(x * 0.4 + 9, z * 0.4) - 0.5) * 0.08;
  for (const I of ISLES) {
    const s = isleS(I, x, z);
    // plateau, then a beach that slopes into the water at s = 1, then the shelf
    let h = s < 0.78 ? I.top + (fbm(x * 0.6, z * 0.6) - 0.5) * 0.05 : s < 1.0 ? I.top + (WATER_Y - 0.03 - I.top) * smooth((s - 0.78) / 0.22) : WATER_Y - 0.03 - (s - 1) * 1.1;
    y = Math.max(y, h);
  }
  return y;
}
const onLand = (x, z, s = 0.97) => ISLES.some((I) => isleS(I, x, z) < s);

// ------------------------------------------------------------------ geometry helpers
function geoFrom(pos, uv, idx, col = null) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; }
const place = (g, x, y, z, ry = 0, s = 1, rx = 0, rz = 0) => { g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s))); return g; };
function clean(g, keepColor = false) { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', ...(keepColor ? ['color'] : [])].includes(k)) g.deleteAttribute(k); if (!g.index) { const n = g.attributes.position.count, ix = []; for (let i = 0; i < n; i++) ix.push(i); g.setIndex(ix); } return g; }
const merge = (list) => mergeGeometries(list.map((g) => clean(g)), false);
function jitter(g, amt, f = 3) { const p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 1 + (vnoise(v.x * f + 11, v.y * f + v.z * 2) - 0.5) * amt * 2; p.setXYZ(i, v.x * n, v.y * n, v.z * n); } g.computeVertexNormals(); }
function sphereUV(g, su = 1, sv = 1) { const p = g.attributes.position, uv = []; const v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); uv.push((Math.atan2(v.z, v.x) / Math.PI + 1) * su, (v.y * 1.5 + 0.5) * sv); } g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); }
function boxUV(g, s = 1) { const p = g.attributes.position, n = g.attributes.normal, uv = []; for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)); uv.push(ay > 0.7 ? p.getX(i) * s : ax > 0.7 ? p.getZ(i) * s : p.getX(i) * s, ay > 0.7 ? p.getZ(i) * s : p.getY(i) * s); } g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); }
function roundBox(g, k) { g.computeBoundingBox(); const b = g.boundingBox, c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()).multiplyScalar(0.5), p = g.attributes.position, v = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).sub(c); n.set(v.x / s.x, v.y / s.y, v.z / s.z).normalize().multiply(s); v.lerp(n, k).add(c); p.setXYZ(i, v.x, v.y, v.z); } }

// ---- ground: one height field over the lagoon; only what stands above the water is kept (the water is opaque)
function buildGround() {
  const RES = 0.07, x0 = LAG.x - LAG.rx * 1.05, z0 = LAG.z - LAG.rz * 1.05, NX = Math.ceil(LAG.rx * 2.1 / RES), NZ = Math.ceil(LAG.rz * 2.1 / RES);
  const pos = [], uv = [], col = [], idx = [], Y = [];
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const x = x0 + i * RES, z = z0 + j * RES, y = groundY(x, z); Y.push(y);
    pos.push(x, y, z); uv.push(x * 0.55, z * 0.55);
    // colour (multiplies the sand map): white sand, warm wet sand at the waterline, greener where the bushes grow
    let c = [1, 1, 1]; const wet = smooth(1 - (y - WATER_Y) / 0.06); c = c.map((v, k) => v * (1 - wet * 0.18) + wet * [0.9, 0.84, 0.72][k] * 0.18);
    const g = greenAt(x, z); if (g > 0) c = c.map((v, k) => v * (1 - g) + g * [0.56, 0.64, 0.34][k]);
    col.push(...c);
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1;
    const ys = [Y[a], Y[a + 1], Y[b], Y[b + 1]]; if (Math.max(...ys) < WATER_Y - 0.06) continue;
    const cx = x0 + (i + 0.5) * RES - LAG.x, cz = z0 + (j + 0.5) * RES - LAG.z; if (Math.hypot(cx, cz) > lagR(Math.atan2(cz, cx)) * 0.95) continue;
    idx.push(a, b, a + 1, a + 1, b, b + 1); }
  // drop unused vertices
  const used = new Map(), P = [], U = [], Cc = [], I = [];
  for (const k of idx) { if (!used.has(k)) { used.set(k, P.length / 3); P.push(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]); U.push(uv[k * 2], uv[k * 2 + 1]); Cc.push(col[k * 3], col[k * 3 + 1], col[k * 3 + 2]); } I.push(used.get(k)); }
  return geoFrom(P, U, I, Cc);
}
// green ground under bush belts (soft patches)
const GREEN = [];
function greenAt(x, z) { let g = 0; for (const p of GREEN) { const d = Math.hypot(x - p.x, z - p.z) / p.r; if (d < 1) g = Math.max(g, (1 - d * d) * 0.8); } return g; }

// ---- lagoon water: opaque, coloured by depth (shallow pale aqua at the beaches, deeper blue patches in the middle)
function buildWater() {
  const NA = 160, NR = 46, pos = [], uv = [], col = [], idx = [];
  const SH = [0.9, 1.0, 0.96], MID = [0.6, 0.92, 0.9], DEEP = [0.36, 0.74, 0.82];
  for (let j = 0; j <= NR; j++) { const s = j / NR;
    for (let i = 0; i <= NA; i++) { const th = i / NA * Math.PI * 2, R = lagR(th) * 0.975 * s, x = LAG.x + Math.cos(th) * R, z = LAG.z + Math.sin(th) * R;
      pos.push(x, WATER_Y, z); uv.push(x / 1.4, z / 1.4);
      const depth = WATER_Y - groundY(x, z), patch = fbm(x * 0.35 + 3, z * 0.35 + 8);
      const kSh = smooth(1 - depth / 0.16), kDeep = smooth((patch - 0.5) / 0.2) * smooth((depth - 0.2) / 0.1);
      const c = MID.map((m, k) => m + (DEEP[k] - m) * kDeep); col.push(...c.map((m, k) => m + (SH[k] - m) * kSh)); } }
  for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, b = a + NA + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  return geoFrom(pos, uv, idx, col);
}

// ---- the floating disc's edge and underside: a sandy lip round the water, then pale rock tapering to a rounded bottom
function buildBase() {
  const NA = 360, prof = [[0.955, WATER_Y - 0.05], [0.972, WATER_Y + 0.07], [0.99, WATER_Y + 0.1], [1.012, WATER_Y + 0.06], [1.02, WATER_Y - 0.06], [1.01, WATER_Y - 0.25], [0.97, WATER_Y - 0.45], [0.88, WATER_Y - 0.7], [0.72, WATER_Y - 0.98], [0.52, WATER_Y - 1.25], [0.3, WATER_Y - 1.45], [0.1, WATER_Y - 1.56], [0, WATER_Y - 1.58]];
  const pos = [], uv = [], col = [], idx = [], NP = prof.length;
  for (let j = 0; j < NP; j++) for (let i = 0; i <= NA; i++) {
    const th = i / NA * Math.PI * 2, R = lagR(th), [k, y0] = prof[j];
    const lump = j > 3 && j < NP - 1 ? 1 + 0.03 * Math.abs(Math.sin(th * 19 + j)) + 0.03 * (vnoise(th * 6, j * 0.7) - 0.5) : 1;
    const x = LAG.x + Math.cos(th) * R * k * lump, z = LAG.z + Math.sin(th) * R * k * lump, y = y0 + (j > 3 ? 0.07 * (vnoise(th * 5, j) - 0.5) : 0.015 * Math.sin(th * 31));
    pos.push(x, y, z); uv.push(th * 9, (WATER_Y + 0.1 - y) * 2.4);
    const sand = j <= 4 ? 1 : smooth(1 - (j - 4) / 2); col.push(...[1, 1, 1].map((v, c) => sand * [1, 0.98, 0.93][c] + (1 - sand) * [0.86, 0.85, 0.83][c]));
  }
  for (let j = 0; j < NP - 1; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, b = a + NA + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  return geoFrom(pos, uv, idx, col);
}

// ---- boulders: soft, pale, slightly faceted
const ROCKS = [];
function boulder(x, z, s, out, sink = 0.35) {
  const g = new THREE.IcosahedronGeometry(1, 2); jitter(g, 0.18, 1.6); g.scale(s * rr(1.0, 1.4), s * rr(0.62, 0.85), s * rr(0.9, 1.2)); sphereUV(g, 1.5, 1.2);
  place(g, x, Math.max(groundY(x, z), WATER_Y - 0.05) + s * (0.62 - sink), z, rr(0, 6.3)); out.push(g);
  if (onLand(x, z, 1.0)) ROCKS.push({ x, z, r: s * 1.15 });
  ALLROCKS.push({ x, z, r: s * 1.2 });
}
const ALLROCKS = [], BOATS = [];
// ---- bushes: lumpy clumps, with orange flower dots on top
const BUSHES = [];
function bush(x, z, s, leaves, flowers, nFlowers = 6) {
  const y0 = groundY(x, z), n = 3 + Math.floor(rnd() * 4);
  for (let k = 0; k < n; k++) { const a = rr(0, 6.3), d = s * rr(0.1, 0.65), r = s * rr(0.45, 0.75), bx = x + Math.cos(a) * d, bz = z + Math.sin(a) * d;
    const g = new THREE.IcosahedronGeometry(1, 2); jitter(g, 0.2, 2.2); g.scale(r, r * rr(0.65, 0.85), r); sphereUV(g, 2, 1.5); place(g, bx, y0 + r * 0.35, bz, rr(0, 6)); leaves.push(g);
    for (let f = 0; f < Math.round(nFlowers / n * 1.5); f++) { const fa = rr(0, 6.3), fe = rr(0.25, 1.1); const fl = new THREE.IcosahedronGeometry(s * rr(0.05, 0.085), 0);
      fl.translate(bx + Math.cos(fa) * Math.cos(fe) * r * 0.98, y0 + r * 0.35 + Math.sin(fe) * r * 0.78, bz + Math.sin(fa) * Math.cos(fe) * r * 0.98); flowers.push(fl); } }
  GREEN.push({ x, z, r: s * 1.5 });
  if (onLand(x, z, 0.98)) BUSHES.push({ x, z, r: s * 0.95 });
}
// ---- palms: curved ringed trunk, a crown of drooping fronds (alpha-cut cards folded along the rib), coconuts
const PALMS = [];
function palm(x, z, H, lean, leanDir, trunks, fronds, nuts, opts = {}) {
  const y0 = groundY(x, z) - 0.05, lx = Math.cos(leanDir), lz = Math.sin(leanDir);
  const pts = []; for (let k = 0; k <= 6; k++) { const t = k / 6, off = lean * H * (t * t * 0.7 + t * 0.3); pts.push(new THREE.Vector3(x + lx * off, y0 + H * t, z + lz * off)); }
  const curve = new THREE.CatmullRomCurve3(pts), NS = 10, NH = 22, pos = [], uv = [], idx = [], r0 = (opts.r || 0.075) * (H / 2.6) ** 0.5;
  const fr = curve.computeFrenetFrames(NH, false);
  for (let j = 0; j <= NH; j++) { const t = j / NH, c = curve.getPointAt(t), N = fr.normals[j], B = fr.binormals[j];
    const r = r0 * (1 - 0.35 * t) * (1 + 0.6 * Math.exp(-t * 14)) * (1 + 0.06 * Math.sin(t * 60));
    for (let i = 0; i <= NS; i++) { const a = i / NS * Math.PI * 2; pos.push(c.x + (N.x * Math.cos(a) + B.x * Math.sin(a)) * r, c.y + (N.y * Math.cos(a) + B.y * Math.sin(a)) * r, c.z + (N.z * Math.cos(a) + B.z * Math.sin(a)) * r); uv.push(i / NS, t * H * 1.6); } }
  for (let j = 0; j < NH; j++) for (let i = 0; i < NS; i++) { const a = j * (NS + 1) + i, b = a + NS + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const trunk = geoFrom(pos, uv, idx); trunks.push(trunk);
  const top = curve.getPointAt(1); const nF = opts.fronds || 13, L = (opts.frondL || 1.0) * (0.75 + 0.25 * H / 2.8);
  for (let f = 0; f < nF; f++) {
    const az = f / nF * Math.PI * 2 + rr(-0.18, 0.18), up = f % 3 === 0 ? rr(0.6, 0.95) : rr(0.25, 0.55), len = L * rr(0.8, 1.08), droop = rr(0.85, 1.25);
    const NSg = 9, P = [], U = [], I = [];
    for (let s = 0; s <= NSg; s++) { const t = s / NSg, w = 0.36 * len * Math.sin(Math.PI * Math.min(1, t * 1.02)) ** 0.55 + 0.02;
      const along = t * len, h = Math.sin(up) * along - droop * along * along * 0.75 / len;   // arch up, then droop
      const cx = top.x + Math.cos(az) * along * Math.cos(up * 0.5), cz = top.z + Math.sin(az) * along * Math.cos(up * 0.5), cy = top.y + h;
      const px = -Math.sin(az), pz = Math.cos(az), fold = w * 0.35;   // leaflets hang down from the rib: a V fold
      P.push(cx - px * w, cy - fold, cz - pz * w, cx, cy + 0.01, cz, cx + px * w, cy - fold, cz + pz * w); U.push(0, t, 0.5, t, 1, t); }
    for (let s = 0; s < NSg; s++) { const a = s * 3; I.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5); }
    fronds.push(geoFrom(P, U, I)); }
  for (let k = 0; k < (opts.nuts ?? 3); k++) { const a = rr(0, 6.3), g = new THREE.IcosahedronGeometry(0.055, 1); g.translate(top.x + Math.cos(a) * 0.08, top.y - 0.07, top.z + Math.sin(a) * 0.08); nuts.push(g); }
  PALMS.push({ x, z, r: r0 * 1.6 + 0.05, top: [top.x, top.y, top.z] });
  return { trunk, top };
}
// ---- thatched hut, in the House node's own frame (walls x -0.8..0.8, z -0.9..0.98, eave 0.844, ridge 1.74, door x 0.15, window x -0.35)
const roofY = (x) => 0.844 + Math.max(0, 0.8 - Math.abs(x)) * 1.12;
function buildHut() {
  const walls = [], thatch = [], dark = [];
  const X0 = -0.8, X1 = 0.8, Z0 = -0.9, Z1 = 0.98, WY = 0.844;
  const deck = new THREE.BoxGeometry(1.9, 0.1, 2.15, 4, 1, 4); deck.translate(0, 0.03, 0.05); boxUV(deck, 1.6); walls.push(deck);
  // walls: four plank panels (boxes) and gable triangles
  for (const [w, d, x, z] of [[X1 - X0, 0.06, 0, Z1], [X1 - X0, 0.06, 0, Z0], [0.06, Z1 - Z0, X0, (Z0 + Z1) / 2], [0.06, Z1 - Z0, X1, (Z0 + Z1) / 2]]) {
    const g = new THREE.BoxGeometry(w, WY - 0.06, d, 6, 3, 6); g.translate(x, 0.06 + (WY - 0.06) / 2, z); boxUV(g, 1.3); walls.push(g); }
  for (const z of [Z0, Z1]) { const s = new THREE.Shape(); s.moveTo(X0, WY); s.lineTo(X1, WY); s.lineTo(0, roofY(0)); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false }); g.translate(0, 0, z - 0.03); boxUV(g, 1.3); walls.push(g); }
  // corner posts
  for (const [x, z] of [[X0, Z0], [X1, Z0], [X0, Z1], [X1, Z1]]) { const g = new THREE.CylinderGeometry(0.05, 0.055, WY + 0.04, 8); g.translate(x, (WY + 0.04) / 2, z); boxUV(g, 1.3); walls.push(g); }
  // door and window (dark recesses on the front), with a small thatch awning over the window
  const door = new THREE.PlaneGeometry(0.34, 0.56); door.translate(0.15, 0.06 + 0.28, Z1 + 0.032); dark.push(door);
  const win = new THREE.PlaneGeometry(0.34, 0.26); win.translate(-0.35, 0.3 + 0.13, Z1 + 0.032); dark.push(win);
  const aw = new THREE.BoxGeometry(0.5, 0.035, 0.22, 3, 1, 2); aw.rotateX(0.45); aw.translate(-0.35, 0.62, Z1 + 0.1); thatch.push(aw);
  // roof: a thick, shaggy hip roof (ridge along z, slope 1.12 on all four sides), overhanging the walls; its long sides follow roofY
  const OVX = 0.3, ZA = Z0 - 0.26, ZB = Z1 + 0.34, XA = X0 - OVX, XB = X1 + OVX, N = 34, TH = 0.13, zc = (ZA + ZB) / 2, hz = (ZB - ZA) / 2;
  const topAt = (x, z) => { const dx = 0.8 - Math.abs(x), dz = hz - 0.3 - Math.abs(z - zc) + 0.8; return 0.844 + Math.min(dx, dz) * 1.12; };
  const P = [], U = [], I = [], S = (N + 1) * (N + 1);
  for (const layer of [0, 1]) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const u = i / N, v = j / N, x = XA + (XB - XA) * u, z = ZA + (ZB - ZA) * v;
    const rim = Math.min(u, 1 - u, v, 1 - v) < 0.035, shag = rim ? -0.04 * (0.6 + 0.4 * Math.sin(x * 53 + z * 41)) : 0;
    const y = topAt(x, z) + 0.02 + shag + 0.014 * Math.sin(x * 21 + z * 17) - (layer ? TH : 0);
    const out = rim ? 1.02 : 1; P.push(x * out, y, zc + (z - zc) * out);
    // thatch strands run down the slope: v along the fall line of whichever face this is
    const side = (0.8 - Math.abs(x)) < (hz - 0.3 - Math.abs(z - zc) + 0.8); U.push(side ? z * 1.6 : x * 1.6, (side ? Math.abs(x) : Math.abs(z - zc)) * 1.9 + layer * 0.2); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; I.push(a, b, a + 1, a + 1, b, b + 1, S + a, S + a + 1, S + b, S + a + 1, S + b + 1, S + b); }
  for (let k = 0; k < N; k++) for (const [a, b] of [[k, k + 1], [N * (N + 1) + k + 1, N * (N + 1) + k], [(k + 1) * (N + 1) + 0, k * (N + 1) + 0], [k * (N + 1) + N, (k + 1) * (N + 1) + N]]) I.push(a, S + a, b, b, S + a, S + b);
  thatch.push(geoFrom(P, U, I));
  const ridge = new THREE.CylinderGeometry(0.075, 0.075, hz * 2 - 2 * (hz - 0.3 + 0.8 - 0.8) + 0.1, 10, 4); ridge.rotateX(Math.PI / 2); ridge.translate(0, topAt(0, zc) + 0.03, zc); jitter(ridge, 0.1, 8); thatch.push(ridge);
  return { walls: merge(walls), thatch: merge(thatch), dark: merge(dark) };
}
// ---- props: barrels (bulged staves with dark hoops), crates
function barrel(x, y, z, s, staves, hoops, ry = 0) {
  const g = new THREE.CylinderGeometry(0.085, 0.085, 0.2, 14, 6); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + 0.18 * Math.cos(p.getY(i) / 0.1 * Math.PI / 2); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  g.computeVertexNormals(); const uv = []; for (let i = 0; i < p.count; i++) uv.push((Math.atan2(p.getZ(i), p.getX(i)) / Math.PI + 1) * 1.2, p.getY(i) * 2); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  place(g, x, y + 0.1 * s, z, ry, s); staves.push(g);
  for (const hy of [-0.06, 0.06]) { const t = new THREE.TorusGeometry(0.095, 0.008, 4, 16); t.rotateX(Math.PI / 2); t.translate(0, hy, 0); place(t, x, y + 0.1 * s, z, 0, s); hoops.push(t); }
}
function crate(x, y, z, s, out, ry = 0) { const g = new THREE.BoxGeometry(0.2, 0.17, 0.2, 2, 2, 2); boxUV(g, 2.5); place(g, x, y + 0.085 * s, z, ry, s); out.push(g); }
// ---- rowboat: a pointed hull shell (plank texture inside and out), two thwarts
function rowboat(x, z, ang, out) {
  const L = 0.95, W = 0.36, D = 0.17, NU = 18, NV = 10, P = [], U = [], I = [];
  for (let i = 0; i <= NU; i++) { const u = i / NU * 2 - 1, half = W / 2 * Math.pow(Math.max(0, 1 - Math.abs(u) ** 2.4), 0.6) + 0.003, sheer = 0.035 * u * u;
    for (let j = 0; j <= NV; j++) { const v = j / NV * Math.PI; P.push(Math.cos(v) * half, -Math.sin(v) * D * (0.4 + 0.6 * half / (W / 2)) + sheer, u * L / 2); U.push(j / NV * 1.2, u * 1.6); } }
  for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j, b = a + NV + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  const hull = geoFrom(P, U, I), parts = [hull];
  for (const tz of [-0.15, 0.2]) { const t = new THREE.BoxGeometry(W * 0.8, 0.02, 0.07); t.translate(0, -0.04, tz); boxUV(t, 3); parts.push(t); }
  const g = merge(parts); place(g, x, WATER_Y + 0.06, z, ang); out.push(g); BOATS.push({ x, z, r: 0.55 });
}

// ------------------------------------------------------------------ build everything
const HOUSE = { x: 0.535, y: 0.678, z: -0.289, th: 2 * Math.atan2(-0.2164396494626999, 0.9762960076332092) };   // the Level 1 House node frame
const toW = (lx, lz) => { const c = Math.cos(HOUSE.th), s = Math.sin(HOUSE.th); return [HOUSE.x + lx * c + lz * s, HOUSE.z - lx * s + lz * c]; };
const hut = buildHut();
// main island: palm cluster behind the hut, one each side, one at the front; bush belts round the clearing
const trunks = [], fronds = [], nuts = [], leaves = [], flowerDots = [], rocks = [], staves = [], hoops = [], crates = [], boats = [];
for (const [x, z, H, lean, dir] of [[0.15, -1.75, 3.2, 0.08, -2.0], [1.25, -1.95, 2.75, 0.12, -0.6], [2.05, -1.0, 2.95, 0.22, -0.3], [-0.55, -1.55, 2.45, 0.18, -2.6], [-2.35, 0.75, 2.2, 0.2, 3.3], [2.0, 2.15, 1.35, 0.1, 0.5], [0.05, 3.55, 1.75, 0.08, 1.9], [-1.95, 3.2, 1.25, 0.1, 2.5]])
  palm(x, z, H, lean, dir, trunks, fronds, nuts);
for (let i = 0; i < 84; i++) { const th = i / 84 * Math.PI * 2 + rr(-0.03, 0.03); const front = Math.abs(((th - Math.PI / 2 + Math.PI) % (Math.PI * 2)) - Math.PI) < 0.3;
  if (front && i % 4) continue; const s0 = rr(0.62, 0.92), x = MAIN.x + Math.cos(th) * MAIN.rx * s0, z = MAIN.z + Math.sin(th) * MAIN.rz * s0;   // a dense, flowering hedge round the clearing
  if (Math.hypot(...[x - HOUSE.x, z - HOUSE.z]) < 1.35) continue; if (rnd() < 0.18) continue; bush(x, z, rr(0.26, 0.46), leaves, flowerDots, 12); }
for (const [x, z, s] of [[-1.3, 1.6, 0.3], [1.55, 1.45, 0.34], [1.15, 2.5, 0.28], [-1.05, -0.95, 0.3], [-1.5, 0.15, 0.36], [1.75, -0.2, 0.3], [-0.6, 2.75, 0.22]]) bush(x, z, s, leaves, flowerDots, 6);
// shore boulders: biggest at the left and front, as in the image
for (let i = 0; i < 34; i++) { const th = rr(0, Math.PI * 2), s0 = rr(0.88, 1.06), x = MAIN.x + Math.cos(th) * MAIN.rx * s0, z = MAIN.z + Math.sin(th) * MAIN.rz * s0;
  const big = (Math.cos(th) < -0.4 || Math.sin(th) > 0.6) ? 1.4 : 1; boulder(x, z, rr(0.1, 0.22) * big, rocks); }
for (const [x, z, s] of [[-2.55, 2.35, 0.34], [-2.85, 1.35, 0.3], [-0.75, 4.25, 0.3], [0.55, 4.45, 0.24], [-1.55, 3.95, 0.26], [1.5, 0.75, 0.2], [-0.95, 0.55, 0.17], [2.55, 0.9, 0.22]]) boulder(x, z, s, rocks, 0.25);
// hut props: barrels and crates by the right front corner, a couple in the clearing
const sy = (x, z) => groundY(x, z);
for (const [lx, lz, s] of [[1.05, 0.75, 1], [1.2, 0.95, 0.9], [0.98, 1.12, 1.05], [1.3, 0.55, 0.85], [-1.0, 1.0, 0.9]]) { const [x, z] = toW(lx, lz); barrel(x, sy(x, z), z, s, staves, hoops, rr(0, 6)); ROCKS.push({ x, z, r: 0.12 }); }
{ const [x, z] = toW(1.18, 0.78); barrel(x, sy(x, z) + 0.19, z, 0.85, staves, hoops); }
for (const [lx, lz, s, r] of [[1.35, 0.15, 1, 0.3], [1.38, -0.2, 0.85, 0.7]]) { const [x, z] = toW(lx, lz); crate(x, sy(x, z), z, s, crates, HOUSE.th + r); ROCKS.push({ x, z, r: 0.14 }); }
for (const [x, z] of [[-0.1, 1.45], [0.35, 1.9]]) { crate(x, sy(x, z), z, 0.8, crates, rr(0, 1)); ROCKS.push({ x, z, r: 0.12 }); }
// islet A: a second, smaller hut with palms, bushes, boulders and props
const HUT2 = { x: -3.0, z: -3.5, s: 0.72, th: -0.35 };
for (const [x, z, H, lean, dir] of [[-3.85, -4.05, 2.1, 0.15, -2.4], [-2.2, -4.15, 1.95, 0.12, -0.8], [-4.0, -2.9, 1.3, 0.12, 2.8]]) palm(x, z, H, lean, dir, trunks, fronds, nuts);
for (let i = 0; i < 14; i++) { const th = i / 14 * Math.PI * 2, s0 = rr(0.7, 0.92), x = ISLES[1].x + Math.cos(th) * ISLES[1].rx * s0, z = ISLES[1].z + Math.sin(th) * ISLES[1].rz * s0; if (Math.hypot(x - HUT2.x, z - HUT2.z) < 0.85) continue; bush(x, z, rr(0.2, 0.32), leaves, flowerDots, 5); }
for (let i = 0; i < 16; i++) { const th = rr(0, Math.PI * 2), s0 = rr(0.9, 1.08); boulder(ISLES[1].x + Math.cos(th) * ISLES[1].rx * s0, ISLES[1].z + Math.sin(th) * ISLES[1].rz * s0, rr(0.1, 0.24), rocks); }
for (const [dx, dz] of [[0.65, 0.45], [0.8, 0.25], [0.55, 0.65]]) barrel(HUT2.x + dx, sy(HUT2.x + dx, HUT2.z + dz), HUT2.z + dz, 0.75, staves, hoops, rr(0, 6));
// islet B: rocks, palms and bushes
for (const [x, z, H, lean, dir] of [[3.1, -3.95, 1.9, 0.12, -1.2], [3.75, -3.35, 1.5, 0.2, 0.2]]) palm(x, z, H, lean, dir, trunks, fronds, nuts);
for (let i = 0; i < 9; i++) { const th = rr(0, 6.3), s0 = rr(0.3, 0.85); bush(ISLES[2].x + Math.cos(th) * ISLES[2].rx * s0, ISLES[2].z + Math.sin(th) * ISLES[2].rz * s0, rr(0.2, 0.3), leaves, flowerDots, 5); }
for (let i = 0; i < 14; i++) { const th = rr(0, Math.PI * 2), s0 = rr(0.75, 1.05); boulder(ISLES[2].x + Math.cos(th) * ISLES[2].rx * s0, ISLES[2].z + Math.sin(th) * ISLES[2].rz * s0, rr(0.14, 0.3), rocks, 0.2); }
// a few rocks standing in the shallows, and boulders on the lagoon lip
for (const [x, z, s] of [[-4.3, -0.8, 0.2], [4.4, 1.2, 0.17], [-1.9, -2.35, 0.14], [2.6, 4.35, 0.15], [-3.3, 3.6, 0.18]]) boulder(x, z, s, rocks, 0.5);
for (let i = 0; i < 40; i++) { const th = i / 40 * Math.PI * 2 + rr(-0.04, 0.04), R = lagR(th) * rr(0.965, 0.995); boulder(LAG.x + Math.cos(th) * R, LAG.z + Math.sin(th) * R, rr(0.12, 0.26), rocks, 0.45); }
rowboat(-4.35, -1.55, 0.55, boats);
rowboat(4.05, 3.75, 2.6, boats);

const ground = buildGround(), water = buildWater(), base = buildBase();

// ------------------------------------------------------------------ into the Level 1 document
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(join(ROOT, 'models-src/floating_island.gltf'));
const R0 = doc.getRoot(), buf = R0.listBuffers()[0];
const byName = (n) => R0.listNodes().find((x) => x.getName() === n);
const island = byName('Island');
for (const n of ['Grass_Top', 'Island_Base', 'Waterfall', 'Stepping_Stones', 'Waterfall_Pool', 'Bush', 'Fence_L', 'Fence_R', 'Smoke']) { const x = byName(n); if (x) x.dispose(); }
const rd = (f) => readFileSync(join(TEXDIR, f));
for (const k of ['water', 'sand', 'bush', 'thatch', 'planks', 'rock', 'trunk', 'boat']) if (!existsSync(join(TEXDIR, k + '.jpg'))) throw new Error('missing ' + k + '.jpg: run python3 tools/level3/ref-textures.py');
function tex(name, bytes, mime = 'image/jpeg') { return doc.createTexture(name).setImage(bytes).setMimeType(mime); }
function mat(name, { map = null, normal = null, nScale = 1, rough = 0.9, color = [1, 1, 1, 1], double = false, mask = false, mirror = false }) {
  const m = doc.createMaterial(name).setBaseColorFactor(color).setRoughnessFactor(rough).setMetallicFactor(0).setDoubleSided(double);
  const wrap = mirror ? 33648 : 10497;
  if (map) { m.setBaseColorTexture(map); m.getBaseColorTextureInfo().setWrapS(wrap).setWrapT(wrap); }
  if (normal) { m.setNormalTexture(normal).setNormalScale(nScale); m.getNormalTextureInfo().setWrapS(wrap).setWrapT(wrap); }
  if (mask) m.setAlphaMode('MASK').setAlphaCutoff(0.45);
  return m;
}
const T = {}; for (const k of ['water', 'sand', 'bush', 'thatch', 'planks', 'rock', 'trunk', 'boat']) T[k] = { map: tex('L3_' + k, rd(k + '.jpg')), n: tex('L3_' + k + '_n', rd(k + '_n.jpg')) };
const frondTex = tex('L3_frond', rd('frond.png'), 'image/png');
const M = {
  sand: mat('L3_Sand', { map: T.sand.map, normal: T.sand.n, nScale: 0.8, rough: 1, mirror: true }),
  water: mat('L3_Water', { map: T.water.map, normal: T.water.n, nScale: 0.5, rough: 0.12, mirror: true }),
  base: mat('L3_Base', { map: T.rock.map, normal: T.rock.n, rough: 1, mirror: true }),
  rock: mat('L3_Rock', { map: T.rock.map, normal: T.rock.n, nScale: 1.2, rough: 0.95, color: [1.04, 1.04, 1.02, 1], mirror: true }),
  bush: mat('L3_Bush', { map: T.bush.map, normal: T.bush.n, nScale: 1.3, rough: 0.95, mirror: true }),
  flower: mat('L3_Flower', { color: [1, 0.56, 0.14, 1], rough: 0.7 }),
  trunk: mat('L3_PalmTrunk', { map: T.trunk.map, normal: T.trunk.n, nScale: 1.4, rough: 0.95 }),
  frond: mat('L3_Frond', { map: frondTex, rough: 0.85, double: true, mask: true }),
  nut: mat('L3_Coconut', { color: [0.42, 0.3, 0.16, 1], rough: 0.8 }),
  planks: mat('L3_Planks', { map: T.planks.map, normal: T.planks.n, rough: 0.9 }),
  thatch: mat('L3_Thatch', { map: T.thatch.map, normal: T.thatch.n, nScale: 1.5, rough: 1, double: true, mirror: true }),
  dark: mat('L3_Opening', { color: [0.2, 0.14, 0.1, 1], rough: 1 }),
  boat: mat('L3_Boat', { map: T.boat.map, normal: T.boat.n, rough: 0.9, double: true }),
  hoop: mat('L3_Hoop', { color: [0.3, 0.22, 0.15, 1], rough: 0.8 }),
};
function addMesh(name, geo, material, parent = island, withColor = false) {
  const g = geo; clean(g, withColor); if (!g.attributes.normal) g.computeVertexNormals();
  const acc = (arr, type) => doc.createAccessor().setArray(arr).setType(type).setBuffer(buf);
  const prim = doc.createPrimitive().setMaterial(material)
    .setAttribute('POSITION', acc(new Float32Array(g.attributes.position.array), 'VEC3'))
    .setAttribute('NORMAL', acc(new Float32Array(g.attributes.normal.array), 'VEC3'))
    .setAttribute('TEXCOORD_0', acc(new Float32Array(g.attributes.uv.array), 'VEC2'))
    .setIndices(acc(g.attributes.position.count > 65535 ? new Uint32Array(g.index.array) : new Uint16Array(g.index.array), 'SCALAR'));
  if (withColor && g.attributes.color) prim.setAttribute('COLOR_0', acc(new Float32Array(g.attributes.color.array), 'VEC3'));
  const node = doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)); parent.addChild(node); return node;
}
function setMeshes(node, list) { const mesh = doc.createMesh(node.getName()); for (const [geo, m] of list) { const tmpN = addMesh('_tmp', geo, m); mesh.addPrimitive(tmpN.getMesh().listPrimitives()[0]); tmpN.getMesh().dispose(); tmpN.dispose(); } const old = node.getMesh(); node.setMesh(mesh); if (old) old.dispose(); }
// names the game knows: Grass_Top (walking ground, framing, physics), Island_Base, Pond_Water (the water, fishing), House, Tree_Trunk / Tree_Canopy
addMesh('Grass_Top', ground, M.sand, island, true);
addMesh('Island_Base', base, M.base, island, true);
addMesh('Pond_Water', water, M.water, island, true);
// the hut replaces the House mesh in the House node's own frame; a second, smaller hut on islet A
{ const hn = byName('House'); setMeshes(hn, [[hut.walls.clone(), M.planks]]);   // House stays one mesh (the game reads House.geometry); roof and openings ride as children
  addMesh('House_Thatch', hut.thatch.clone(), M.thatch, hn); addMesh('House_Openings', hut.dark.clone(), M.dark, hn); }
{ const g2 = [hut.walls.clone(), hut.thatch.clone(), hut.dark.clone()].map((g) => place(g, HUT2.x, groundY(HUT2.x, HUT2.z) - 0.04, HUT2.z, HUT2.th, HUT2.s));
  addMesh('Hut_2_Walls', g2[0], M.planks); addMesh('Hut_2_Thatch', g2[1], M.thatch); addMesh('Hut_2_Openings', g2[2], M.dark); }
// the Level 1 cherry tree becomes a palm, still as Tree_Trunk + Tree_Canopy (shelter, physics, falling leaves)
{ const tt = byName('Tree_Trunk'), tc = byName('Tree_Canopy'), ttT = tt.getTranslation(), tcT = tc.getTranslation();
  const ptr = [], pfr = [], pnut = []; const p = palm(-0.84, -0.21, 2.85, 0.2, 3.6, ptr, pfr, pnut, { fronds: 15, frondL: 1.1, r: 0.085 });
  setMeshes(tt, [[merge(ptr).translate(-ttT[0], -ttT[1], -ttT[2]), M.trunk]]);
  setMeshes(tc, [[merge(pfr).translate(-tcT[0], -tcT[1], -tcT[2]), M.frond]]); nuts.push(...pnut);   // one primitive: the game reads Tree_Canopy.geometry
  // the cherry petals become frond bits hanging in the crown, tinted green
  const lp = byName('Leaves_Petals'), lpT = lp.getTranslation(); const kids = lp.listChildren();
  kids.forEach((n, i) => { if (i >= 24) { n.dispose(); return; } const a = i / 24 * Math.PI * 2 + rr(-0.2, 0.2), d = rr(0.25, 0.85);
    n.setTranslation([p.top.x + Math.cos(a) * d - lpT[0], p.top.y - 0.05 - d * 0.45 - lpT[1], p.top.z + Math.sin(a) * d - lpT[2]]); });
  const pm = kids[0] && kids[0].getMesh() && kids[0].getMesh().listPrimitives()[0].getMaterial();
  if (pm) { const gm = pm.clone().setName('L3_LeafBit').setBaseColorFactor([0.55, 0.72, 0.32, 1]); gm.setBaseColorTexture(null); for (const n of lp.listChildren()) if (n.getMesh()) for (const pr of n.getMesh().listPrimitives()) pr.setMaterial(gm); } }
addMesh('Palm_Trunks', merge(trunks), M.trunk);
addMesh('Palm_Fronds', merge(fronds), M.frond);
addMesh('Coconuts', merge(nuts), M.nut);
addMesh('Bushes', merge(leaves), M.bush);
addMesh('Bush_Flowers', merge(flowerDots), M.flower);
addMesh('Boulders', merge(rocks), M.rock);
addMesh('Barrels', merge(staves), M.boat);
addMesh('Barrel_Hoops', merge(hoops), M.hoop);
addMesh('Crates', merge(crates), M.planks);
addMesh('Rowboats', merge(boats), M.boat);

// clouds: a ring of puffs hugging the disc's underside; lanterns out past the rim
const clouds = byName('Clouds'), ct = clouds.getTranslation();
const cl = clouds.listChildren().filter((n) => n.getMesh() && /^Cloud_/.test(n.getName()));
const NC = 40, k0 = cl.length;
while (cl.length < NC) { const src = cl[cl.length % k0], c = doc.createNode('Cloud_' + String(cl.length + 1).padStart(2, '0')).setMesh(src.getMesh()).setExtras(src.getExtras()); clouds.addChild(c); cl.push(c); }
cl.forEach((n, i) => { const th = i / NC * Math.PI * 2 + rr(-0.05, 0.05), R = lagR(th), inner = i % 2 === 0, d = R * (inner ? 0.98 : 1.08) + rr(-0.05, 0.05);
  const x = LAG.x + Math.cos(th) * d, z = LAG.z + Math.sin(th) * d, sc = inner ? rr(0.55, 0.66) : rr(0.6, 0.74);
  n.setTranslation([x - ct[0], WATER_Y - (inner ? 0.95 : 0.8) + rr(-0.05, 0.04) - ct[1], z - ct[2]]); n.setScale([sc, sc * rr(0.75, 0.9), sc]); });
const lan = byName('Lanterns'), lt = lan.getTranslation();
for (const n of lan.listChildren()) { const t = n.getTranslation(), lx = t[0] + lt[0], lz = t[2] + lt[2], dx = lx - LAG.x, dz = lz - LAG.z, d = Math.hypot(dx, dz) || 1, nd = Math.max(d * 2.2, 6.4);
  n.setTranslation([LAG.x + dx / d * nd - lt[0], t[1] + 1.0, LAG.z + dz / d * nd - lt[2]]); }
const birds = byName('Birds'); if (birds) for (const n of birds.listChildren()) { const t = n.getTranslation(); n.setTranslation([t[0] * 1.6, t[1] + 1.2, t[2] * 1.4 - 1]); }
await doc.transform(prune());
mkdirSync(join(ROOT, 'models-src/l3'), { recursive: true }); await io.write(join(ROOT, 'models-src/l3/floating_island_l3.gltf'), doc);

// ------------------------------------------------------------------ walk map: the main island's sand and beach (the islets are across the water)
const RES = 0.06, X0 = MAIN.x - MAIN.rx * 1.15, Z0 = MAIN.z - MAIN.rz * 1.15, NX = Math.round(MAIN.rx * 2.3 / RES) + 1, NZ = Math.round(MAIN.rz * 2.3 / RES) + 1;
const blocked = (x, z) => {
  if (mainS(x, z) > 0.93 || groundY(x, z) < WATER_Y + 0.02) return true;
  for (const t of PALMS) if (Math.hypot(x - t.x, z - t.z) < t.r + 0.1) return true;
  for (const b of BUSHES) if (Math.hypot(x - b.x, z - b.z) < b.r) return true;
  for (const r of ROCKS) if (Math.hypot(x - r.x, z - r.z) < r.r) return true;
  const c = Math.cos(-HOUSE.th), s = Math.sin(-HOUSE.th), hx = (x - HOUSE.x) * c + (z - HOUSE.z) * s, hz = -(x - HOUSE.x) * s + (z - HOUSE.z) * c;
  if (Math.abs(hx) < 1.0 && hz > -1.12 && hz < 1.12) return true;   // the hut and its deck (Sprouts reach the door from the front)
  return false;
};
const walk = [], h = [], clear = [], B = [];
for (let j = 0; j < NZ; j++) { const row = []; for (let i = 0; i < NX; i++) row.push(blocked(X0 + i * RES, Z0 + j * RES) ? 0 : 1); B.push(row); }
const W = Math.ceil(0.6 / RES);
for (let j = 0; j < NZ; j++) { let ws = ''; const hr = [], cr = [];
  for (let i = 0; i < NX; i++) { const x = X0 + i * RES, z = Z0 + j * RES; ws += B[j][i] ? '1' : '0'; hr.push(+groundY(x, z).toFixed(3));
    let best = 0.6; if (B[j][i]) { for (let dj = -W; dj <= W; dj++) for (let di = -W; di <= W; di++) { const jj = j + dj, ii = i + di; if (jj < 0 || ii < 0 || jj >= NZ || ii >= NX || !B[jj][ii]) { const d = Math.hypot(di, dj) * RES; if (d < best) best = d; } } } else best = 0;
    cr.push(+best.toFixed(2)); }
  walk.push(ws); h.push(hr); clear.push(cr); }
// fishing spots on the beach, facing the water
const fishAt = (x, z, dx, dz) => ({ x: +x.toFixed(2), z: +z.toFixed(2), dir: [+dx.toFixed(3), +dz.toFixed(3)], cloud: [+(x + dx * 0.9).toFixed(3), WATER_Y, +(z + dz * 0.9).toFixed(3)] });
function shore(th) { let s = 0.92; let x, z; for (; s > 0.6; s -= 0.01) { x = MAIN.x + Math.cos(th) * MAIN.rx * s; z = MAIN.z + Math.sin(th) * MAIN.rz * s; if (!blocked(x, z)) break; }
  const dx = Math.cos(th) / MAIN.rx, dz = Math.sin(th) / MAIN.rz, n = Math.hypot(dx, dz); return fishAt(x, z, dx / n, dz / n); }
const spots = { sleep: { x: -0.25, z: 1.0, face: [0.3, 1] }, shelter: { x: -0.55, z: 0.55 }, fish: [shore(Math.PI * 0.5), shore(Math.PI * 0.18), shore(Math.PI * 0.82)] };
writeFileSync(join(ROOT, 'src/creature/walkmap_l3.json'), JSON.stringify({ res: RES, x0: X0, z0: Z0, nx: NX, nz: NZ, walk, h, clear, spots, clearance: { obstacle: 0.15, edge: 0.1 } }));
// zones: 'spring-pool' (where a thirsty Sprout drinks) in the shallows off the front beach; the lagoon is fishable
const fr = shore(Math.PI * 0.5), zones = [{ id: 'spring-pool', type: 'circle', x: +(fr.x + fr.dir[0] * 0.75).toFixed(3), z: +(fr.z + fr.dir[1] * 0.75).toFixed(3), r: 0.5, fishable: true }];
// swimming: a coarse grid of open water (deep enough, clear of rocks, boats, islands and the rim) and beach entry points
const SR = 0.12, SX0 = LAG.x - LAG.rx, SZ0 = LAG.z - LAG.rz, SNX = Math.round(LAG.rx * 2 / SR) + 1, SNZ = Math.round(LAG.rz * 2 / SR) + 1, swim = [];
const swimOK = (x, z) => { const dx = x - LAG.x, dz = z - LAG.z; if (Math.hypot(dx, dz) > lagR(Math.atan2(dz, dx)) * 0.9) return false;
  if (groundY(x, z) > WATER_Y - 0.1) return false; for (const r of ALLROCKS) if (Math.hypot(x - r.x, z - r.z) < r.r + 0.12) return false;
  for (const b of BOATS) if (Math.hypot(x - b.x, z - b.z) < b.r) return false; return true; };
for (let j = 0; j < SNZ; j++) { let row = ''; for (let i = 0; i < SNX; i++) row += swimOK(SX0 + i * SR, SZ0 + j * SR) ? '1' : '0'; swim.push(row); }
const entries = [];
for (let k = 0; k < 28; k++) { const th = k / 28 * Math.PI * 2; let land = null, water = null;
  for (let s = 0.5; s < 1.6; s += 0.01) { const x = MAIN.x + Math.cos(th) * MAIN.rx * s, z = MAIN.z + Math.sin(th) * MAIN.rz * s;
    if (!water && !blocked(x, z)) land = [x, z]; else if (land && swimOK(x, z)) { water = [x, z]; break; } }
  if (land && water && Math.hypot(water[0] - land[0], water[1] - land[1]) < 0.9) entries.push({ land: land.map((v) => +v.toFixed(3)), water: water.map((v) => +v.toFixed(3)) }); }
const lagoon = { waterY: WATER_Y, res: SR, x0: SX0, z0: SZ0, nx: SNX, nz: SNZ, swim, entries };
writeFileSync(join(ROOT, 'src/creature/zones_l3.json'), JSON.stringify({ zones, lagoon, pond: { x: LAG.x, z: LAG.z, a: LAG.rx, b: LAG.rz }, waterY: WATER_Y, center: { x: MAIN.x, z: MAIN.z } }));
console.log('swim cells', swim.join('').split('').filter((c) => c === '1').length, 'entries', entries.length); console.log('level 3 written; walk cells', walk.join('').split('').filter((c) => c === '1').length, 'of', NX * NZ, 'palms', PALMS.length, 'bushes', BUSHES.length, 'rocks', ROCKS.length, 'fish', JSON.stringify(spots.fish));

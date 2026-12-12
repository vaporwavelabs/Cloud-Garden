// Level 2 island generator: builds models-src/floating_island_l2.gltf (+ .bin + .jpg textures) and creature/walkmap_l2.json
// from the Level 1 island (house, cherry tree, fences, clouds, lanterns) plus a new, larger island made to the blueprint:
// wide wavy island with a lumpy dirt edge, an oval lily pond with a wooden dock in front of the house, stone paths
// (a ring round the pond, house path, front path, left and right loops), four big redwoods, smaller redwoods and
// pines behind, fallen split logs and flower clumps. Textures are cut from the blueprint's texture sheet.
//   cd tools && npm install && node level2/gen.mjs     (then node optimize-models.mjs and node build.mjs)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune } from '@gltf-transform/functions';
import sharp from 'sharp';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from '../../src/vendor/three/three.module.js';
import { mergeGeometries, mergeVertices } from './bgu.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SHEET = join(ROOT, 'models-src/l2/blueprint-texture-sheet.jpg');
const OUTDIR = join(ROOT, 'models-src');
mkdirSync(join(OUTDIR, 'l2tex'), { recursive: true });

// ------------------------------------------------------------------ deterministic noise
let seed = 1234567;
const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rr = (a, b) => a + (b - a) * rnd();
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, z) { const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi; const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
const fbm = (x, z) => vnoise(x, z) * 0.6 + vnoise(x * 2.1 + 7, z * 2.1 + 3) * 0.3 + vnoise(x * 4.3 + 1, z * 4.3 + 9) * 0.1;

// ------------------------------------------------------------------ layout (Island-local metres; +z is toward the camera)
export const C = { x: 0, z: 1.55 };                     // island centre (the Level 1 house sits near the back)
const RX = 4.9, RZ = 4.05;
function edgeR(th) {                                     // wavy outline radius along direction th (elliptical base)
  const e = 1 / Math.sqrt((Math.cos(th) / RX) ** 2 + (Math.sin(th) / RZ) ** 2);
  const front = Math.exp(-((th - Math.PI / 2 - 0.05) ** 2) / 0.05) * 0.38;   // lobe where the front path leaves
  return e * (1 + 0.035 * Math.sin(5 * th + 1.3) + 0.028 * Math.sin(9 * th + 0.4) + 0.016 * Math.sin(14 * th + 2.2)) + front;
}
const POND = { x: 0.12, z: 2.95, a: 1.78, b: 1.12 };
const pondS = (x, z) => Math.hypot((x - POND.x) / POND.a, (z - POND.z) / POND.b);   // 1 = water edge
const GROUND_Y = 0.74, WATER_Y = 0.655;
export function groundY(x, z) {
  let y = GROUND_Y + (fbm(x * 0.55, z * 0.55) - 0.5) * 0.09;
  const ps = pondS(x, z);
  if (ps < 1.25) { const t = Math.min(1, Math.max(0, (1.25 - ps) / 0.35)); y -= t * t * (3 - 2 * t) * 0.2; }   // bank down to the water
  if (ps < 0.9) y = Math.min(y, 0.52);
  const dx = x - C.x, dz = z - C.z, r = Math.hypot(dx, dz), R = edgeR(Math.atan2(dz, dx)), s = r / R;
  if (s > 0.9) { const t = (s - 0.9) / 0.1; y -= Math.min(1, t) ** 2 * 0.1; }   // the grass rolls over the edge
  return y;
}
function insideIsland(x, z, s = 1) { const dx = x - C.x, dz = z - C.z; return Math.hypot(dx, dz) < edgeR(Math.atan2(dz, dx)) * s; }

// ------------------------------------------------------------------ textures (cut from the texture sheet)
async function crop(box, w, h, out, opts = {}) {
  let img = sharp(SHEET).extract({ left: box[0], top: box[1], width: box[2] - box[0], height: box[3] - box[1] }).resize(w, h, { fit: 'fill' });
  if (opts.modulate) img = img.modulate(opts.modulate);
  if (opts.tint) img = img.tint(opts.tint);
  if (opts.linear) img = img.linear(opts.linear[0], opts.linear[1]);
  const buf = await img.jpeg({ quality: 88 }).toBuffer();
  writeFileSync(join(OUTDIR, 'l2tex', out), buf);
  return buf;
}
async function lilyTex() {   // a round pad cut from the pond, with the water outside the circle replaced by pad colour
  const raw = await sharp(SHEET).extract({ left: 1137, top: 612, width: 60, height: 50 }).resize(128, 128, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
  const { data, info } = raw; const out = Buffer.from(data);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const d = Math.hypot(x - 64, y - 64) / 64; if (d > 0.82) { const k = (y * 128 + x) * info.channels; out[k] = 96; out[k + 1] = 140; out[k + 2] = 70; } }
  const buf = await sharp(out, { raw: info }).jpeg({ quality: 88 }).toBuffer(); writeFileSync(join(OUTDIR, 'l2tex', 'lily.jpg'), buf); return buf;
}
const TEX = {
  grass: await crop([70, 80, 515, 435], 512, 512, 'grass.jpg', { modulate: { brightness: 1.12, saturation: 1.25, hue: 8 } }),
  bark: await crop([48, 478, 182, 690], 256, 512, 'bark.jpg'),
  dirt: await crop([45, 818, 150, 905], 256, 256, 'dirt.jpg'),
  water: await crop([1052, 524, 1118, 598], 256, 256, 'water.jpg', { modulate: { brightness: 1.45, saturation: 1.1, hue: -12 } }),
  stone: await crop([1612, 224, 1680, 286], 128, 128, 'stone.jpg', { modulate: { brightness: 1.15 } }),
  dock: await crop([975, 492, 1040, 600], 128, 256, 'dock.jpg'),
  log: await crop([1392, 88, 1712, 128], 512, 64, 'log.jpg'),
  foliage: await crop([1450, 222, 1530, 290], 256, 256, 'foliage_green.jpg', { modulate: { hue: 92, saturation: 1.35, brightness: 0.82 } }),
  pine: await crop([1450, 222, 1530, 290], 256, 256, 'pine.jpg', { modulate: { hue: 125, saturation: 0.75, brightness: 0.62 } }),
  pink: await crop([1450, 222, 1530, 290], 256, 256, 'foliage_pink.jpg'),
  lily: await lilyTex(),
};
// the clay look: textures cut from the reference images by tools/level2/ref-textures.py (run it first), with normal maps
import { readFileSync, existsSync } from 'node:fs';
const REFDIR = join(ROOT, 'models-src/l2tex/ref');
const REF = {}; for (const k of ['grass', 'bark', 'stump', 'fence', 'pine', 'leaves', 'cherry', 'stone', 'footing', 'water', 'cloud', 'dirt', 'rings', 'split']) {
  if (!existsSync(join(REFDIR, k + '.jpg'))) throw new Error('missing ' + k + '.jpg: run python3 tools/level2/ref-textures.py');
  REF[k] = { map: readFileSync(join(REFDIR, k + '.jpg')), n: readFileSync(join(REFDIR, k + '_n.jpg')) }; }

// ------------------------------------------------------------------ geometry helpers
function geoFrom(pos, uv, idx) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g; }
const place = (g, x, y, z, ry = 0, s = 1, rx = 0, rz = 0) => { g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s))); return g; };
const toNonIndexedSafe = (g) => (g.index ? g : g);
function clean(g) { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.index) { const n = g.attributes.position.count, ix = []; for (let i = 0; i < n; i++) ix.push(i); g.setIndex(ix); } return g; }
const merge = (list) => mergeGeometries(list.map(clean), false);

// ---- grass top: polar grid out to the rolled edge
function buildGrass() {
  const NA = 220, NR = 64, pos = [], uv = [], idx = [];
  const RIM = [[1.018, -0.035], [1.03, -0.09], [1.034, -0.16], [1.028, -0.23], [1.016, -0.28]];   // rounded mossy lip
  for (let j = 0; j <= NR + RIM.length; j++) {
    const s = Math.min(1, j / NR);
    for (let i = 0; i <= NA; i++) {
      const th = i / NA * Math.PI * 2, R = edgeR(th);
      let x = C.x + Math.cos(th) * R * s, z = C.z + Math.sin(th) * R * s, y = groundY(x, z);
      if (j > NR) { const [k, dy] = RIM[j - NR - 1], w = 1 + 0.012 * Math.sin(th * 23); x = C.x + Math.cos(th) * R * k * w; z = C.z + Math.sin(th) * R * k * w; y = groundY(C.x + Math.cos(th) * R, C.z + Math.sin(th) * R) + dy; }
      pos.push(x, y, z); uv.push(x / 0.9, z / 0.9 + (j > NR ? (j - NR) * 0.06 : 0));   // grass tile: ~0.9 world units, as measured in the tree close-up
    }
  }
  for (let j = 0; j < NR + RIM.length; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, b = a + NA + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  return geoFrom(pos, uv, idx);
}
// ---- dirt edge + underside: lumpy bulging cliff that tapers to a rounded bottom
function buildBase() {
  const NA = 440, prof = [[1.012, -0.26], [1.02, -0.36], [1.012, -0.5], [0.97, -0.66], [0.88, -0.84], [0.72, -1.05], [0.52, -1.25], [0.3, -1.42], [0.1, -1.52], [0.0, -1.54]];
  const pos = [], uv = [], idx = [], NP = prof.length;
  for (let j = 0; j < NP; j++) for (let i = 0; i <= NA; i++) {
    const th = i / NA * Math.PI * 2, R = edgeR(th), [k, dy] = prof[j];
    const lump = j > 0 && j < NP - 1 ? 1 + 0.035 * Math.abs(Math.sin(th * 21 + j * 0.9)) * (j < 5 ? 1 : 0.5) + 0.03 * (vnoise(th * 6, j * 0.6) - 0.5) : 1;
    const x = C.x + Math.cos(th) * R * k * lump, z = C.z + Math.sin(th) * R * k * lump;
    const top = groundY(C.x + Math.cos(th) * R, C.z + Math.sin(th) * R);
    const y = top + dy - (j > 2 ? 0.08 * (vnoise(th * 5, 3) - 0.5) : 0);
    pos.push(x, y, z); uv.push(th * 7.5, -dy * 2.2);
  }
  for (let j = 0; j < NP - 1; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, b = a + NA + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  return geoFrom(pos, uv, idx);
}
// ---- pond water + lily pads
function buildWater() {
  const N = 72, pos = [POND.x, WATER_Y, POND.z], uv = [0.5, 0.5], idx = [];
  for (let i = 0; i <= N; i++) { const t = i / N * Math.PI * 2, x = POND.x + Math.cos(t) * POND.a * 1.02, z = POND.z + Math.sin(t) * POND.b * 1.02; pos.push(x, WATER_Y, z); uv.push(x / 3.0, z / 1.5); }
  uv[0] = POND.x / 3.0; uv[1] = POND.z / 1.5;
  for (let i = 1; i <= N; i++) idx.push(0, i + 1, i);
  return geoFrom(pos, uv, idx);
}
function lilyPad(x, z, r, rot) {
  const N = 20, pos = [x, WATER_Y + 0.006, z], uv = [0.5, 0.5], idx = [];
  const notch = 0.5;
  for (let i = 0; i <= N; i++) { const t = notch / 2 + i / N * (Math.PI * 2 - notch) + rot; pos.push(x + Math.cos(t) * r, WATER_Y + 0.006, z + Math.sin(t) * r); uv.push(0.5 + Math.cos(t - rot) * 0.42, 0.5 + Math.sin(t - rot) * 0.42); }
  for (let i = 1; i <= N; i++) idx.push(0, i + 1, i);
  return geoFrom(pos, uv, idx);
}
// ---- dock: planks, two stringers, posts with rounded tops
function buildDock() {
  const parts = [], sx = -0.28, sz = 1.78, ex = 0.32, ez = 2.95, len = Math.hypot(ex - sx, ez - sz), ang = Math.atan2(ex - sx, ez - sz), W = 0.48, topY = 0.735;
  const nP = 10;
  for (let i = 0; i < nP; i++) { const g = new THREE.BoxGeometry(W + rr(-0.02, 0.03), 0.035, len / nP * 0.88, 1, 1, 1); place(g, rr(-0.01, 0.01), topY, -len / 2 + (i + 0.5) * len / nP, rr(-0.03, 0.03)); parts.push(g); }
  for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(0.05, 0.06, len); place(g, s * (W / 2 - 0.06), topY - 0.045, 0); parts.push(g); }
  for (const s of [-1, 1]) for (const f of [-0.48, 0, 0.48]) { const g = new THREE.CylinderGeometry(0.042, 0.046, 0.42, 10); place(g, s * (W / 2 + 0.01), topY - 0.1, f * len); parts.push(g);
    const cap = new THREE.SphereGeometry(0.043, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2); place(cap, s * (W / 2 + 0.01), topY + 0.11, f * len); parts.push(cap); }
  const g = merge(parts); place(g, 0, 0, 0, ang); g.translate((sx + ex) / 2, 0, (sz + ez) / 2); return g;
}
// ---- stone path tiles along curves
function stoneTile(x, z, r, rot) {   // a round, softly domed stepping stone (the island reference: flat beige discs set in the grass)
  const N = 18, RINGS = 3, pos = [], uv = [], idx = [], h = 0.03, y0 = groundY(x, z) - 0.004;
  const rad = []; const ph = rnd() * 6.3; for (let i = 0; i < N; i++) { const t = i / N * Math.PI * 2; rad.push(r * (0.94 + 0.05 * Math.sin(t * 2 + ph) + 0.03 * Math.sin(t * 3 + ph * 2))); }
  const ca = Math.cos(rot), sa = Math.sin(rot), P = (t, k) => { const ex = Math.cos(t) * k * 0.86, ez = Math.sin(t) * k; return [x + ex * ca - ez * sa, z + ex * sa + ez * ca]; };
  pos.push(x, y0 + h + 0.006, z); uv.push(0.5, 0.5);
  // domed top in rings, then a rounded shoulder down into the ground
  const prof = [[0.4, 1.0], [0.75, 0.93], [0.93, 0.72], [1.0, 0.35], [1.02, -0.3]];
  for (const [k, hy] of prof) for (let i = 0; i < N; i++) { const t = i / N * Math.PI * 2, [px, pz] = P(t, rad[i] * k); pos.push(px, y0 + h * hy + (hy > 0.9 ? 0.006 * (1 - k) : 0), pz); uv.push(0.5 + Math.cos(t) * 0.48 * Math.min(k, 1), 0.5 + Math.sin(t) * 0.48 * Math.min(k, 1)); }
  for (let i = 0; i < N; i++) idx.push(0, 1 + (i + 1) % N, 1 + i);
  for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < N; i++) { const a = 1 + j * N + i, b = 1 + j * N + (i + 1) % N, c = a + N, d = b + N; idx.push(a, b, d, a, d, c); }
  return geoFrom(pos, uv, idx);
}
function stonesAlong(pts, spacing = 0.3, r = 0.12, out = [], skip = null) {   // stepping stones in single file with grass between, like the reference
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), pts.closed);
  const step = r * 2.35, L = curve.getLength(), n = Math.floor(L / step);
  for (let i = 0; i <= n; i++) { const u = i / Math.max(1, n), p = curve.getPointAt(u), tg = curve.getTangentAt(u), nx = -tg.z, nz = tg.x, rot = Math.atan2(tg.z, tg.x);
    const o = rr(-0.25, 0.25) * r, x = p.x + nx * o, z = p.z + nz * o;
    if (!insideIsland(x, z, 0.965) || pondS(x, z) < 1.13) continue; if (skip && skip(x, z)) continue;
    out.push(stoneTile(x, z, r * rr(0.85, 1.05), rot + rr(-0.5, 0.5))); STONES.push([x, z]); }
  return out;
}
const STONES = [];
// ---- redwoods: fluted, flared trunk + chunky foliage tiers; pines: stacked cones
const TREES = [];
function redwood(x, z, H, rb, trunks, leaves) {
  const NS = 16, NH = 14, pos = [], uv = [], idx = [], y0 = groundY(x, z) - 0.06;
  for (let j = 0; j <= NH; j++) { const t = j / NH;
    for (let i = 0; i <= NS; i++) { const ph = i / NS * Math.PI * 2;
      let r = rb * (1 - 0.62 * t) + rb * 0.75 * Math.exp(-t * 9) * (0.7 + 0.3 * Math.sin(ph * 5 + x));
      r *= 1 + 0.07 * Math.sin(ph * 9 + t * 3 + z) + 0.04 * Math.sin(ph * 17 + t * 7);
      pos.push(x + Math.cos(ph) * r, y0 + t * H * 0.97, z + Math.sin(ph) * r); uv.push(i / NS * Math.max(1, Math.round(2 * Math.PI * rb * 0.85 / 0.8)), t * H * 0.97 / 1.1); } }   // bark tile 0.8 x 1.1 world units
  for (let j = 0; j < NH; j++) for (let i = 0; i < NS; i++) { const a = j * (NS + 1) + i, b = a + NS + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  trunks.push(geoFrom(pos, uv, idx));
  // a few short branches under the foliage
  for (let k = 0; k < 4; k++) { const by = y0 + H * rr(0.45, 0.8), a = rr(0, Math.PI * 2), L = rb * rr(1.2, 2.0); const g = new THREE.CylinderGeometry(rb * 0.08, rb * 0.16, L, 6); g.translate(0, L / 2, 0); place(g, x, by, z, a, 1, 0, -1.1); trunks.push(g); }
  // foliage: tiers of clumps, widest a third of the way up the crown
  const tiers = 9;
  for (let k = 0; k < tiers; k++) { const t = k / (tiers - 1), ty = y0 + H * (0.48 + 0.5 * t), spread = rb * (1.55 - 1.0 * t) + 0.1, n = Math.max(3, Math.round(7 - 4 * t));
    for (let m = 0; m < n; m++) { const a = m / n * Math.PI * 2 + rr(-0.3, 0.3) + k * 0.7, s = (0.13 + 0.1 * (1 - t)) * (H / 4) * rr(0.8, 1.2);
      const g = new THREE.IcosahedronGeometry(1, 2); jitter(g, 0.22); g.scale(s * 1.25, s * 0.7, s * 1.25); sphereUV(g); const px = x + Math.cos(a) * spread, py = ty + rr(-0.05, 0.05), pz = z + Math.sin(a) * spread; place(g, px, py, pz, rr(0, 6)); leaves.push(smoothed(g));
      // broccoli-like bumps over the clump's top, as in the references
      for (let b = 0; b < 6; b++) { const ba = rr(0, Math.PI * 2), bu = rr(0.15, 1), q = Math.sqrt(1 - bu * bu), br = s * rr(0.34, 0.5), bg = new THREE.IcosahedronGeometry(br, 1); jitter(bg, 0.12); sphereUV(bg);
        bg.translate(px + Math.cos(ba) * q * s * 1.15, py + bu * s * 0.62, pz + Math.sin(ba) * q * s * 1.15); leaves.push(smoothed(bg)); } } }
  const top = new THREE.IcosahedronGeometry(1, 2); jitter(top, 0.2); const s = 0.17 * H / 4; top.scale(s, s * 0.9, s); sphereUV(top); place(top, x, y0 + H * 1.0, z); leaves.push(smoothed(top));
  TREES.push({ x, z, r: rb * 1.45 });
}
function pine(x, z, H, out, trunks) {
  const y0 = groundY(x, z) - 0.04;
  const tr = new THREE.CylinderGeometry(0.03 * H, 0.05 * H, H * 0.35, 8); tr.translate(x, y0 + H * 0.17, z); trunks.push(tr);
  for (let k = 0; k < 5; k++) { const r = H * (0.31 - 0.05 * k), h = H * 0.34; const g = new THREE.ConeGeometry(r, h, 28, 3, true);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const yy = p.getY(i); if (yy < -h * 0.49) { const a = Math.atan2(p.getZ(i), p.getX(i)), sc = 1 + 0.12 * Math.sin(a * 9 + k), d = 0.06 * h * (1 + Math.cos(a * 9 + k)); p.setXYZ(i, p.getX(i) * sc, yy - d, p.getZ(i) * sc); } }
    g.computeVertexNormals(); cylUV(g, Math.max(2, Math.round(2 * Math.PI * r / 0.45)), 1 / 0.35); g.translate(x, y0 + H * (0.28 + 0.15 * k) + h / 2, z); out.push(g); }
  TREES.push({ x, z, r: H * 0.12 });
}
function cylUV(g, ru = 1, rv = 1) { const p = g.attributes.position, uv = []; for (let i = 0; i < p.count; i++) uv.push((Math.atan2(p.getZ(i), p.getX(i)) / Math.PI * 0.5 + 0.5) * ru, (p.getY(i) + 1) * rv); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); }
function roundBox(g, k) {   // pull a box's vertices toward its ellipsoid: a soft, pebble-like block
  g.computeBoundingBox(); const b = g.boundingBox, c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()).multiplyScalar(0.5), p = g.attributes.position, v = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).sub(c); n.set(v.x / s.x, v.y / s.y, v.z / s.z).normalize().multiply(s); v.lerp(n, k).add(c); p.setXYZ(i, v.x, v.y, v.z); } }
function smoothed(g) { g.deleteAttribute('normal'); const m = mergeVertices(g, 1e-4); m.computeVertexNormals(); return m; }   // indexed + soft clay shading
function jitter(g, amt) { const p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 1 + (vnoise(v.x * 3 + 11, v.y * 3 + v.z * 2) - 0.5) * amt * 2; p.setXYZ(i, v.x * n, v.y * n, v.z * n); } g.computeVertexNormals(); }
function sphereUV(g) { const p = g.attributes.position, uv = []; const v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); uv.push(Math.atan2(v.z, v.x) / Math.PI + 1, v.y * 1.5 + 0.5); } g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); }
// ---- fallen split logs: a bundle of splintered planks
const LOGS = [];
const logEnds = [];
const splitFaces = [];
function splitLog(x, z, ang, L, out) {   // two half-logs lying split face up/out, like the island reference
  const y0 = groundY(x, z), ax = new THREE.Vector3(Math.sin(ang), 0, Math.cos(ang)), side = new THREE.Vector3(Math.cos(ang), 0, -Math.sin(ang));
  for (const k of [-1, 1]) { const r = rr(0.07, 0.09), l = L * rr(0.8, 1.0), roll = k * rr(1.2, 1.6), off = k * r * 1.05;
    const g = new THREE.CylinderGeometry(r, r, l, 16, 4, true, 0, Math.PI); jitter(g, 0.05); cylUV(g, 1, 1 / 1.1);
    const f = new THREE.PlaneGeometry(r * 2, l, 6, 8); const fp = f.attributes.position; for (let i = 0; i < fp.count; i++) fp.setZ(i, (rnd() - 0.5) * 0.012); f.computeVertexNormals(); f.rotateY(Math.PI / 2);
    const fuv = []; for (let i = 0; i < fp.count; i++) fuv.push(fp.getX(i) / 0.12, fp.getY(i) / 0.36); f.setAttribute('uv', new THREE.Float32BufferAttribute(fuv, 2));
    for (const m of [g, f]) { m.rotateX(Math.PI / 2); m.rotateZ(roll); m.rotateY(ang); m.translate(x + side.x * off, y0 + r * 0.55, z + side.z * off); }
    out.push(g); splitFaces.push(f); }
  LOGS.push({ a: [x - Math.sin(ang) * L / 2, z - Math.cos(ang) * L / 2], b: [x + Math.sin(ang) * L / 2, z + Math.cos(ang) * L / 2], r: 0.22 });
}
function fallenLog(x, z, ang, L, out) {   // a bundle of round logs (bark sides, ringed cut ends)
  if ((LOGS.length & 1) === 1) return splitLog(x, z, ang, L, out);
  const y0 = groundY(x, z), n = 2 + Math.floor(rnd() * 2);
  const lay = [[0, 0], [1, 0], [0.5, 1]].slice(0, n);
  const ax = new THREE.Vector3(Math.sin(ang), 0, Math.cos(ang)), side = new THREE.Vector3(Math.cos(ang), 0, -Math.sin(ang));
  for (const [c, row] of lay) { const r = rr(0.06, 0.085), l = L * rr(0.75, 1.0), off = (c - (n > 1 ? 0.5 : 0)) * r * 2.05, sh = rr(-0.1, 0.1) * L;
    const g = new THREE.CylinderGeometry(r, r * rr(0.95, 1.05), l, 14, 4, true); jitter(g, 0.05); cylUV(g, 1, 1 / 1.1);
    const m = new THREE.Matrix4().makeRotationX(Math.PI / 2); g.applyMatrix4(m); g.rotateY(ang);
    const cx = x + side.x * off + ax.x * sh, cz = z + side.z * off + ax.z * sh, cy = y0 + r + row * r * 1.75 - 0.01; g.translate(cx, cy, cz); out.push(g);
    for (const e of [-1, 1]) { const d = new THREE.CircleGeometry(r * 0.98, 16); d.rotateX(e > 0 ? 0 : Math.PI); d.applyMatrix4(m); d.rotateY(ang); d.translate(cx + ax.x * e * l / 2, cy, cz + ax.z * e * l / 2); logEnds.push(d); } }
  LOGS.push({ a: [x - Math.sin(ang) * L / 2, z - Math.cos(ang) * L / 2], b: [x + Math.sin(ang) * L / 2, z + Math.cos(ang) * L / 2], r: 0.22 });
}
// ---- flower clumps: tiny four-petal stars on short stems
const leafBlades = [];
function flowers(x, z, n, color, out) {   // a clump: leaf blades and stems topped with clusters of small rounded blooms
  for (let i = 0; i < n; i++) { const fx = x + rr(-0.13, 0.13), fz = z + rr(-0.1, 0.1), y = groundY(fx, fz), hgt = rr(0.07, 0.13);
    const st = new THREE.CylinderGeometry(0.005, 0.006, hgt, 4); st.translate(fx, y + hgt / 2, fz); out.push([st, 'stem']);
    for (let k = 0; k < 4; k++) { const b = new THREE.IcosahedronGeometry(0.014, 0); b.scale(1, 0.8, 1); b.translate(fx + rr(-0.012, 0.012), y + hgt - k * 0.016 + 0.01, fz + rr(-0.012, 0.012)); out.push([b, color]); }
    if (i % 2 === 0) { const l = new THREE.PlaneGeometry(0.022, rr(0.07, 0.11), 1, 2); const lp = l.attributes.position; for (let k = 0; k < lp.count; k++) if (lp.getY(k) > 0) lp.setX(k, lp.getX(k) * 0.2); l.translate(0, 0.045, 0); l.rotateX(rr(-0.5, 0.5)); l.rotateY(rr(0, 6.3)); l.translate(fx, y, fz); leafBlades.push(l); } }
}

// ------------------------------------------------------------------ build everything
const grass = buildGrass(), base = buildBase(), water = buildWater(), dock = buildDock();
const lilies = []; for (const [u, v, r] of [[-0.95, 0.15, 0.13], [-0.7, -0.35, 0.1], [-1.25, -0.1, 0.09], [-0.4, 0.5, 0.12], [0.55, 0.55, 0.11], [0.95, 0.2, 0.13], [1.25, -0.25, 0.1], [0.85, -0.55, 0.09], [-0.15, 0.82, 0.08], [1.45, 0.25, 0.08], [-1.4, 0.4, 0.1], [0.25, -0.75, 0.08], [1.1, 0.62, 0.07], [-0.95, -0.62, 0.08]]) lilies.push(lilyPad(POND.x + u, POND.z + v * 1.05, r, rr(0, 6)));
const stones = [];
const ring = []; for (let i = 0; i < 40; i++) { const t = i / 40 * Math.PI * 2; ring.push([POND.x + Math.cos(t) * POND.a * 1.3, POND.z + Math.sin(t) * POND.b * 1.45]); } ring.closed = true;
const nearDock = (x, z) => Math.hypot(x + 0.33, z - 1.55) < 0.32;
stonesAlong(ring, 0, 0.2, stones, nearDock);
stonesAlong([[1.1, 1.0], [1.0, 1.25], [0.8, 1.45]], 0, 0.18, stones);                       // from the door to the ring
stonesAlong([[0.2, 4.6], [0.35, 5.0], [0.25, 5.35], [0.4, 5.7]], 0, 0.22, stones);            // front path to the edge
stonesAlong([[-2.2, -0.5], [-3.5, 0.4], [-3.95, 1.9], [-3.4, 3.6], [-2.1, 4.7], [-0.6, 5.2], [0.2, 5.25]], 0, 0.2, stones);   // left loop
stonesAlong([[1.75, 0.65], [2.7, 1.5], [2.75, 2.9], [2.1, 3.9], [1.6, 4.3]], 0, 0.2, stones);  // right loop
const trunks = [], leaves = [], pines = [], pineTrunks = [];
redwood(-3.15, 1.55, 4.1, 0.46, trunks, leaves);    // left front (big)
redwood(-2.85, -0.75, 3.4, 0.28, trunks, leaves);   // left back
redwood(2.45, -0.75, 4.6, 0.48, trunks, leaves);     // right back (tallest)
redwood(3.4, 1.75, 4.3, 0.5, trunks, leaves);      // right front (big)
redwood(-1.7, -1.95, 2.9, 0.2, trunks, leaves);     // behind the cherry tree
redwood(1.55, -1.95, 3.1, 0.22, trunks, leaves);    // behind the house
redwood(3.55, -1.1, 2.7, 0.2, trunks, leaves);
for (const [x, z, h] of [[-1.05, -2.15, 1.5], [-0.35, -2.3, 1.2], [0.6, -2.2, 1.35], [2.4, -1.9, 1.6], [-2.45, -1.75, 1.7], [-3.7, -0.1, 1.3], [3.9, 0.35, 1.25], [4.1, 2.9, 1.1], [-4.15, 3.0, 1.0]]) pine(x, z, h, pines, pineTrunks);
// stumps: short flared trunks cut flat
const stumpSides = [], stumpTops = [];
for (const [x, z, h, r] of [[-1.95, -1.15, 0.34, 0.17], [2.0, -1.45, 0.28, 0.15], [-1.55, -0.55, 0.26, 0.15], [3.05, 0.55, 0.3, 0.16]]) {
  const y0 = groundY(x, z) - 0.04, g = new THREE.CylinderGeometry(r * 0.9, r * 1.3, h, 18, 3, true); jitter(g, 0.05); cylUV(g, Math.max(1, Math.round(2 * Math.PI * r / 0.5)), 1 / 0.34); g.translate(x, y0 + h / 2, z); stumpSides.push(g);
  const t = new THREE.CircleGeometry(r * 0.93, 24); t.rotateX(-Math.PI / 2); t.translate(x, y0 + h - 0.004, z); stumpTops.push(t); TREES.push({ x, z, r: r * 1.3 }); }
// the house's stone footing and two front steps (grey, rounded, as in the close-up)
const footing = [];
{ const hc = [0.5355, -0.2887], th = 2 * Math.atan2(-0.2164396494626999, 0.9762960076332092), c = Math.cos(th), sn = Math.sin(th);
  const toW = (lx, lz) => [hc[0] + lx * c + lz * sn, hc[1] - lx * sn + lz * c];
  const X0 = -0.8, X1 = 0.8, Z0 = -0.9, Z1 = 0.98, door = 0.12;
  const stone = (lx, lz, w, d, h, ry = 0) => { const [x, z] = toW(lx, lz), y = groundY(x, z); const g = new THREE.BoxGeometry(w, h, d, 3, 2, 3); roundBox(g, 0.45); jitter(g, 0.04); g.rotateY(th + ry); g.translate(x, y + h / 2 - 0.03, z); g.computeVertexNormals(); footing.push(g); };
  const run = (a, b, fixed, alongX, skip = null) => { const n = Math.max(2, Math.round(Math.abs(b - a) / 0.2)), st = (b - a) / n;
    for (let i = 0; i < n; i++) { const t = a + (i + 0.5) * st; if (skip && skip(t)) continue; const L = Math.abs(st) * 0.9; alongX ? stone(t, fixed, L, 0.13, 0.12 + rr(-0.01, 0.015)) : stone(fixed, t, 0.13, L, 0.12 + rr(-0.01, 0.015)); } };
  run(X0, X1, Z1, true, (t) => Math.abs(t - door) < 0.24); run(X0, X1, Z0, true); run(Z0, Z1, X0, false); run(Z0, Z1, X1, false);
  stone(door, Z1 + 0.16, 0.46, 0.22, 0.1); stone(door, Z1 + 0.36, 0.56, 0.22, 0.055); }
const logs = [];
for (const [x, z, a, L] of [[-2.05, 0.85, 1.25, 1.05], [-2.5, 2.4, 1.0, 1.1], [-1.75, 3.15, 1.85, 1.05], [-2.05, 1.85, 0.25, 0.8], [1.2, 4.5, 2.2, 0.9], [2.25, 3.0, 0.6, 0.95], [2.05, 0.6, 2.4, 0.9], [-1.35, 0.25, 1.35, 0.85], [3.0, 3.9, 1.2, 0.7]]) fallenLog(x, z, a, L, logs);
const fl = [];
for (const [x, z, c] of [[-0.6, 1.0, 'purple'], [1.6, 0.95, 'purple'], [-2.6, 1.3, 'purple'], [2.95, 2.1, 'pink'], [-0.85, 4.05, 'purple'], [1.9, 3.6, 'white'], [-3.5, 2.8, 'purple'], [3.6, 3.4, 'purple'], [0.9, 4.9, 'white'], [-1.6, 4.7, 'purple'], [-2.6, -0.2, 'pink'], [2.9, 0.9, 'white'], [1.55, 2.15, 'purple'], [-1.55, 2.1, 'pink'],
  [-0.38, 0.22, 'purple'], [-1.3, 0.12, 'purple'], [-0.45, -0.6, 'purple'], [-0.05, 0.85, 'purple'], [1.15, 0.6, 'purple'], [-2.75, 1.85, 'purple'], [3.2, 1.3, 'purple'], [-1.75, -0.9, 'purple']]) flowers(x, z, 9, c, fl);

// ------------------------------------------------------------------ into the Level 1 document
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(join(ROOT, 'models-src/floating_island.gltf'));
const R0 = doc.getRoot(), buf = R0.listBuffers()[0], scene = R0.getDefaultScene();
const byName = (n) => R0.listNodes().find((x) => x.getName() === n);
const island = byName('Island');
// the Level 1 ground, stream and waterfall go; the house, cherry tree, fences, bush and smoke stay
for (const n of ['Grass_Top', 'Island_Base', 'Waterfall', 'Stepping_Stones', 'Waterfall_Pool']) { const x = byName(n); if (x) x.dispose(); }
// the reference house is cream walls with brown wood trim and a brown shingle roof (Level 1's is red trim + salmon roof):
// recolour the house atlas by class, keeping the painted shading (door pink, windows, walls and stone stay)
{ const hn = byName('House'), hm = hn && hn.getMesh() && hn.getMesh().listPrimitives()[0].getMaterial(), bt = hm && hm.getBaseColorTexture();
  if (bt) { const { data, info } = await sharp(Buffer.from(bt.getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const WOOD = [124, 90, 66], SHINGLE = [132, 88, 64], CREAM = [1.0, 0.98, 0.94];
    for (let i = 0; i < data.length; i += 3) { const r = data[i], g = data[i + 1], b = data[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx < 30) continue;
      const sat = (mx - mn) / mx, v = mx / 255;
      if (sat < 0.2 && v > 0.8) { for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] * CREAM[c]); continue; }   // walls: warmer, as measured
      if (b >= g - 2 || g > r * 0.82) continue;
      let t = null, k = 1; if (sat > 0.3 && v < 0.8) { t = WOOD; k = v / 0.62; } else if (sat > 0.18 && sat < 0.45 && v >= 0.8) { t = SHINGLE; k = v / 0.9; }
      if (t) for (let c = 0; c < 3; c++) data[i + c] = Math.max(0, Math.min(255, Math.round(t[c] * k))); }
    const jpg = await sharp(data, { raw: info }).jpeg({ quality: 90 }).toBuffer();
    const nt = doc.createTexture('L2_House').setImage(new Uint8Array(jpg)).setMimeType('image/jpeg'); const nm = hm.clone().setName('L2_House').setBaseColorTexture(nt);
    for (const pr of hn.getMesh().listPrimitives()) pr.setMaterial(nm); } }
const sampler = { wrapS: 10497, wrapT: 10497 };
function tex(name, bytes, mirrored = false) { const t = doc.createTexture(name).setImage(bytes).setMimeType('image/jpeg'); return t; }
function mat(name, { map, normal = null, nScale = 1, rough = 0.9, metal = 0, color = [1, 1, 1, 1], emissive = null, double = false, mirror = false }) {
  const m = doc.createMaterial(name).setBaseColorFactor(color).setRoughnessFactor(rough).setMetallicFactor(metal).setDoubleSided(double);
  if (map) { m.setBaseColorTexture(map); const ti = m.getBaseColorTextureInfo(); ti.setWrapS(mirror ? 33648 : sampler.wrapS).setWrapT(mirror ? 33648 : sampler.wrapT); }
  if (normal) { m.setNormalTexture(normal).setNormalScale(nScale); const ti = m.getNormalTextureInfo(); ti.setWrapS(mirror ? 33648 : sampler.wrapS).setWrapT(mirror ? 33648 : sampler.wrapT); }
  if (emissive) m.setEmissiveFactor(emissive);
  return m;
}
const T = Object.fromEntries(Object.entries(TEX).map(([k, v]) => [k, tex('L2_' + k, v)]));
const R = Object.fromEntries(Object.entries(REF).map(([k, v]) => [k, { map: tex('L2R_' + k, v.map), n: tex('L2R_' + k + '_n', v.n) }]));
const refMat = (name, k, o = {}) => mat(name, { map: R[k].map, normal: R[k].n, ...o });
const M = {
  grass: mat('L2_Grass', { map: T.grass, rough: 0.95, mirror: true }), dirt: mat('L2_Dirt', { map: T.dirt, rough: 1, color: [1.05, 0.92, 0.9, 1], mirror: true }),
  water: mat('L2_Water', { map: T.water, rough: 0.12, color: [0.85, 0.95, 1, 1], mirror: true }), lily: mat('L2_Lily', { map: T.lily, rough: 0.7, double: true }),
  dock: mat('L2_Dock', { map: T.dock, rough: 0.85 }), stone: mat('L2_Stone', { map: T.stone, rough: 0.9, color: [1.12, 0.98, 0.82, 1] }),
  bark: mat('L2_Bark', { map: T.bark, rough: 0.95, mirror: true }), leaves: mat('L2_Leaves', { map: T.foliage, rough: 0.9 }),
  pine: mat('L2_Pine', { map: T.pine, rough: 0.9 }), log: mat('L2_Log', { map: T.log, rough: 0.95 }),
  purple: mat('L2_FlowerPurple', { color: [0.66, 0.58, 0.86, 1], rough: 0.85, double: true }), pink: mat('L2_FlowerPink', { color: [0.98, 0.62, 0.78, 1], rough: 0.8, double: true }),
  white: mat('L2_FlowerWhite', { color: [0.98, 0.96, 0.9, 1], rough: 0.8, double: true }), stem: mat('L2_Stem', { color: [0.42, 0.55, 0.32, 1], rough: 0.9, double: true }),
};
function addMesh(name, geo, material, parent = island) {
  const g = geo.index ? geo : geo; clean(g); if (!g.attributes.normal) g.computeVertexNormals();
  const acc = (arr, type) => doc.createAccessor().setArray(arr).setType(type).setBuffer(buf);
  const prim = doc.createPrimitive().setMaterial(material)
    .setAttribute('POSITION', acc(new Float32Array(g.attributes.position.array), 'VEC3'))
    .setAttribute('NORMAL', acc(new Float32Array(g.attributes.normal.array), 'VEC3'))
    .setAttribute('TEXCOORD_0', acc(new Float32Array(g.attributes.uv.array), 'VEC2'))
    .setIndices(acc(g.attributes.position.count > 65535 ? new Uint32Array(g.index.array) : new Uint16Array(g.index.array), 'SCALAR'));
  const node = doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)); parent.addChild(node); return node;
}
// keep the names the game knows: Grass_Top (ground, grass for digging), Island_Base (dirt), Stepping_Stones (walkable stones)
// the reference look replaces the sheet textures
Object.assign(M, {
  grass: refMat('L2_Grass', 'grass', { rough: 1, nScale: 0.9 }), dirt: refMat('L2_Dirt', 'dirt', { rough: 1 }),
  water: refMat('L2_Water', 'water', { rough: 0.08, nScale: 0.6, mirror: true }), stone: refMat('L2_Stone', 'stone', { rough: 0.95, nScale: 1.2 }),
  bark: refMat('L2_Bark', 'bark', { rough: 0.95, nScale: 1.6 }), leaves: refMat('L2_Leaves', 'leaves', { rough: 0.95, nScale: 1.3 }),
  pine: refMat('L2_Pine', 'pine', { rough: 1, nScale: 0.8 }), log: refMat('L2_Log', 'bark', { rough: 0.95, nScale: 1.4, color: [0.92, 0.88, 0.86, 1] }),
  dock: refMat('L2_Dock', 'fence', { rough: 0.9 }), fence: refMat('L2_Fence', 'fence', { rough: 0.9 }), stump: refMat('L2_Stump', 'stump', { rough: 0.95, nScale: 1.4 }),
  rings: refMat('L2_Rings', 'rings', { rough: 0.9 }), split: refMat('L2_Split', 'split', { rough: 0.9, color: [1, 1, 1, 1], double: true }), footing: refMat('L2_Footing', 'footing', { rough: 0.95, nScale: 1.2 }),
  cherry: refMat('L2_Cherry', 'cherry', { rough: 0.95, nScale: 1.3 }), cloud: refMat('L2_Cloud', 'cloud', { rough: 1, nScale: 1.4 }),
});
addMesh('Grass_Top', grass, M.grass);
addMesh('Island_Base', base, M.dirt);
addMesh('Stepping_Stones', merge(stones), M.stone);
addMesh('Pond_Water', water, M.water);
addMesh('Lily_Pads', merge(lilies), M.lily);
addMesh('Dock', dock, M.dock);
addMesh('Redwood_Trunks', merge([...trunks, ...pineTrunks]), M.bark);
addMesh('Redwood_Foliage', merge(leaves), M.leaves);
addMesh('Pines', merge(pines), M.pine);
addMesh('Fallen_Logs', merge(logs), M.log);
if (logEnds.length) addMesh('Log_Ends', merge(logEnds), M.rings);
if (splitFaces.length) addMesh('Log_Split', merge(splitFaces), M.split);
addMesh('Stumps', merge(stumpSides), M.stump);
addMesh('Stump_Tops', merge(stumpTops), M.rings);
addMesh('House_Footing', merge(footing), M.footing);
if (leafBlades.length) addMesh('Flower_Leaves', merge(leafBlades), M.stem);
for (const c of ['purple', 'pink', 'white', 'stem']) { const gs = fl.filter((f) => f[1] === c).map((f) => f[0]); if (gs.length) addMesh('Flowers_' + c, merge(gs), M[c]); }

// clouds and lanterns move out past the new edge; clouds grow so the sea still reads as a sea
// Level 1 pieces get the reference textures: new UVs suited to tiling maps
function reUV(node, mode, su = 1, sv = 1) {
  const mesh = node.getMesh(); if (!mesh) return;
  for (const prim of mesh.listPrimitives()) { const pa = prim.getAttribute('POSITION'), na = prim.getAttribute('NORMAL'), nv = [0, 0, 0], N = pa.getCount(), uv = new Float32Array(N * 2), v = [0, 0, 0];
    const mn = pa.getMin([]), mx = pa.getMax([]), c = [0, 1, 2].map((k) => (mn[k] + mx[k]) / 2);
    for (let i = 0; i < N; i++) { pa.getElement(i, v); const x = v[0] - c[0], y = v[1] - c[1], z = v[2] - c[2];
      if (mode === 'cyl') { uv[i * 2] = (Math.atan2(z, x) / Math.PI * 0.5 + 0.5) * su; uv[i * 2 + 1] = v[1] * sv; }
      else if (mode === 'sph') { const r = Math.hypot(x, y, z) || 1; uv[i * 2] = (Math.atan2(z, x) / Math.PI * 0.5 + 0.5) * su; uv[i * 2 + 1] = (Math.acos(Math.max(-1, Math.min(1, y / r))) / Math.PI) * sv; }
      else if (mode === 'box') { na.getElement(i, nv); const ax = Math.abs(nv[0]), ay = Math.abs(nv[1]), az = Math.abs(nv[2]);   // pick the projection the surface faces: no smearing on twisted trunks
        if (ay > ax && ay > az) { uv[i * 2] = v[0] * su; uv[i * 2 + 1] = v[2] * su; } else if (ax > az) { uv[i * 2] = v[2] * su; uv[i * 2 + 1] = v[1] * sv; } else { uv[i * 2] = v[0] * su; uv[i * 2 + 1] = v[1] * sv; } }
      else { uv[i * 2] = (v[0] + v[2]) * su; uv[i * 2 + 1] = v[1] * sv; } }
    prim.setAttribute('TEXCOORD_0', doc.createAccessor().setArray(uv).setType('VEC2').setBuffer(buf)); } }
for (const [name, mode, m, su, sv] of [['Tree_Trunk', 'box', M.bark, 1 / 0.8, 1 / 1.1], ['Tree_Canopy', 'sph', M.cherry, 6, 4], ['Fence_L', 'plan', M.fence, 1 / 0.12, 1 / 0.36], ['Fence_R', 'plan', M.fence, 1 / 0.12, 1 / 0.36]]) {
  const nd = byName(name); if (!nd || !nd.getMesh()) continue; reUV(nd, mode, su, sv); for (const p of nd.getMesh().listPrimitives()) p.setMaterial(m); }
// clouds: a full ring of puffs hugging the base, tops just under the grass rim (as in the turnaround video)
const clouds = byName('Clouds'), ct = clouds.getTranslation();
const cl = clouds.listChildren().filter((n) => n.getMesh() && /^Cloud_/.test(n.getName()));
for (const n of cl) { reUV(n, 'sph', 5, 3); for (const p of n.getMesh().listPrimitives()) p.setMaterial(M.cloud); }   // cauliflower-textured puffs
// the reference clouds are cauliflower clusters: build one from domes on domes (big lobes, then bumps, then little bumps)
// and give every cloud node that mesh, at the size of the old puff
function cauliCloud() {
  const parts = [], big = [], mid = [], E = [1.75, 0.9, 1.0];
  const ell = (x, y, z) => (x / E[0]) ** 2 + (y / E[1]) ** 2 + (z / E[2]) ** 2;
  while (big.length < 16) { const x = rr(-1.2, 1.2), y = rr(-0.35, 0.35), z = rr(-0.6, 0.6), r = rr(0.42, 0.62); if (ell(x, y, z) > 0.55) continue; big.push([x, y, z, r]); }
  const onTop = (src, n, rmin, rmax, keep) => { let k = 0, out = []; while (out.length < n && k++ < n * 40) { const [cx, cy, cz, cr] = src[Math.floor(rnd() * src.length)];
    const dy = rr(-0.25, 1), a = rr(0, Math.PI * 2), q = Math.sqrt(Math.max(0, 1 - dy * dy)), x = cx + Math.cos(a) * q * cr * 0.9, y = cy + dy * cr * 0.9, z = cz + Math.sin(a) * q * cr * 0.9;
    if (y < -0.45 || ell(x, y, z) > 1.15) continue; out.push([x, y, z, rr(rmin, rmax)]); } keep.push(...out); return out; };
  const m2 = onTop(big, 70, 0.17, 0.27, mid); const small = []; onTop(m2, 150, 0.08, 0.13, small);
  for (const [list, det] of [[big, 2], [mid, 1], [small, 1]]) for (const [x, y, z, r] of list) { const g = new THREE.IcosahedronGeometry(r, det); g.translate(x, y, z); parts.push(g); }
  const g = merge(parts), p = g.attributes.position, uv = [];
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), rr2 = Math.hypot(x, y, z) || 1; uv.push((Math.atan2(z, x) / Math.PI * 0.5 + 0.5) * 6, Math.acos(Math.max(-1, Math.min(1, y / rr2))) / Math.PI * 3); }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return mergeVertices(g, 1e-5);
}
{ const tmp = addMesh('CauliCloud', cauliCloud(), M.cloud, clouds), cm = tmp.getMesh(); tmp.setMesh(null); tmp.dispose();
  for (const n of cl) n.setMesh(cm); }
const NC = 36; let k0 = cl.length;
while (cl.length < NC) { const src = cl[cl.length % k0], c = doc.createNode('Cloud_' + String(cl.length + 1).padStart(2, '0')).setMesh(src.getMesh()).setExtras(src.getExtras()); clouds.addChild(c); cl.push(c); }
const cbox = (() => { const a = cl[0].getMesh().listPrimitives()[0].getAttribute('POSITION'); return [a.getMin([]), a.getMax([])]; })();
console.log('cloud mesh box', cbox.map((v) => v.map((x) => +x.toFixed(2))));
cl.forEach((n, i) => {
  const th = i / NC * Math.PI * 2 + rr(-0.06, 0.06), R = edgeR(th), inner = i % 2 === 0;
  const d = R * (inner ? 1.02 : 1.1) + rr(-0.05, 0.05), x = C.x + Math.cos(th) * d, z = C.z + Math.sin(th) * d;
  const sc = inner ? rr(0.46, 0.56) : rr(0.52, 0.64);
  n.setTranslation([x - ct[0], GROUND_Y - (inner ? 1.0 : 0.88) + rr(-0.05, 0.04) - ct[1], z - ct[2]]); n.setScale([sc, sc * rr(0.75, 0.9), sc]); n.setRotation([0, Math.sin(th / 2 + i), 0, Math.cos(th / 2 + i)].map((v, k, a) => v / Math.hypot(a[1], a[3])));
});
const lan = byName('Lanterns'), lt = lan.getTranslation();
for (const n of lan.listChildren()) { const t = n.getTranslation(), lx = t[0] + lt[0], lz = t[2] + lt[2], dx = lx - C.x, dz = lz - C.z, d = Math.hypot(dx, dz) || 1, nd = Math.max(d * 1.6, 4.6);
  n.setTranslation([C.x + dx / d * nd - lt[0], t[1] + 0.9, C.z + dz / d * nd - lt[2]]); }
await doc.transform(prune());
mkdirSync(join(OUTDIR, 'l2'), { recursive: true }); await io.write(join(OUTDIR, 'l2/floating_island_l2.gltf'), doc);

// ------------------------------------------------------------------ walk map for the Sprouts
const RES = 0.06, X0 = -5.4, Z0 = -3.0, NX = Math.round(10.8 / RES) + 1, NZ = Math.round(9.6 / RES) + 1;
const blocked = (x, z) => {
  if (!insideIsland(x, z, 0.92)) return true;
  if (pondS(x, z) < 1.08) return true;
  for (const t of TREES) if (Math.hypot(x - t.x, z - t.z) < t.r + 0.12) return true;
  for (const l of LOGS) { const [ax, az] = l.a, [bx, bz] = l.b, vx = bx - ax, vz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz))); if (Math.hypot(x - ax - vx * u, z - az - vz * u) < l.r) return true; }
  // the house (rotated box), the cherry trunk, fences and bush, as in Level 1
  const hc = [0.54, -0.17], ha = 0.44, hx = (x - hc[0]) * Math.cos(ha) - (z - hc[1]) * Math.sin(ha), hz = (x - hc[0]) * Math.sin(ha) + (z - hc[1]) * Math.cos(ha);
  if (Math.abs(hx) < 0.95 && Math.abs(hz) < 1.05) return true;
  if (Math.hypot(x + 0.84, z + 0.21) < 0.5) return true;
  if (x > -1.85 && x < -1.0 && z > -0.12 && z < 0.78) return true;
  if (x > 0.9 && x < 1.86 && z > -0.17 && z < 0.9 && Math.abs((z - (-0.15)) - (x - 0.92) * 1.1) < 0.18) return true;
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
const dockEnd = [0.32, 2.95], dockStart = [-0.28, 1.78], dl = Math.hypot(dockEnd[0] - dockStart[0], dockEnd[1] - dockStart[1]), dd = [(dockEnd[0] - dockStart[0]) / dl, (dockEnd[1] - dockStart[1]) / dl];
const fishAt = (x, z, dx, dz) => ({ x: +x.toFixed(2), z: +z.toFixed(2), dir: [+dx.toFixed(3), +dz.toFixed(3)], cloud: [+(x + dx * 0.9).toFixed(3), WATER_Y, +(z + dz * 0.9).toFixed(3)] });
const shore = (t) => { const x = POND.x + Math.cos(t) * POND.a * 1.16, z = POND.z + Math.sin(t) * POND.b * 1.2, dx = POND.x - x, dz = POND.z - z, n = Math.hypot(dx, dz); return fishAt(x, z, dx / n, dz / n); };
const spots = { sleep: { x: -1.1, z: 0.5, face: [1.0, 0.25] }, shelter: { x: -0.8, z: 0.6 }, fish: [shore(Math.PI * 0.62), shore(Math.PI * 0.05), shore(Math.PI * 0.95)] };
const walkmap = { res: RES, x0: X0, z0: Z0, nx: NX, nz: NZ, walk, h, clear, spots, clearance: { obstacle: 0.15, edge: 0.1 } };
writeFileSync(join(ROOT, 'src/creature/walkmap_l2.json'), JSON.stringify(walkmap));
// zones the Sprouts keep out of (the pond; 'spring-pool' is where a thirsty Sprout goes to drink)
const pondPoly = []; for (let i = 0; i < 24; i++) { const t = i / 24 * Math.PI * 2; pondPoly.push([+(POND.x + Math.cos(t) * POND.a * 1.04).toFixed(3), +(POND.z + Math.sin(t) * POND.b * 1.04).toFixed(3)]); }
const zones = [{ id: 'spring-pool', type: 'circle', x: POND.x - 1.0, z: POND.z - 0.1, r: 0.72, fishable: true }, { id: 'pond', type: 'polygon', points: pondPoly, fishable: true }];
writeFileSync(join(ROOT, 'src/creature/zones_l2.json'), JSON.stringify({ zones, pond: POND, waterY: WATER_Y, center: C }));
console.log('level 2 written; walk cells', walk.join('').split('').filter((c) => c === '1').length, 'of', NX * NZ, 'stones', STONES.length);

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
      pos.push(x, y, z); uv.push(x * 0.42, z * 0.42 + (j > NR ? (j - NR) * 0.06 : 0));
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
  for (let i = 0; i <= N; i++) { const t = i / N * Math.PI * 2, x = POND.x + Math.cos(t) * POND.a * 1.02, z = POND.z + Math.sin(t) * POND.b * 1.02; pos.push(x, WATER_Y, z); uv.push(x * 0.9, z * 0.9); }
  uv[0] = POND.x * 0.9; uv[1] = POND.z * 0.9;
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
function stoneTile(x, z, r, rot) {
  const N = 8, pos = [], uv = [], idx = [], h = 0.022, y0 = groundY(x, z) + 0.004;
  const rad = []; for (let i = 0; i < N; i++) rad.push(r * (0.82 + rnd() * 0.22));
  pos.push(x, y0 + h, z); uv.push(0.5, 0.5);
  const ca = Math.cos(rot), sa = Math.sin(rot), P = (t, k) => { const ex = Math.cos(t) * k * 0.78, ez = Math.sin(t) * k * 1.0; return [x + ex * ca - ez * sa, z + ex * sa + ez * ca]; };
  for (let i = 0; i < N; i++) { const t = i / N * Math.PI * 2, [px, pz] = P(t, rad[i] * 0.9); pos.push(px, y0 + h, pz); uv.push(0.5 + Math.cos(t) * 0.45, 0.5 + Math.sin(t) * 0.45); }
  for (let i = 0; i < N; i++) { const t = i / N * Math.PI * 2, [px, pz] = P(t, rad[i]); pos.push(px, y0 - 0.01, pz); uv.push(0.5 + Math.cos(t) * 0.5, 0.5 + Math.sin(t) * 0.5); }
  for (let i = 0; i < N; i++) { const a = 1 + i, b = 1 + (i + 1) % N; idx.push(0, b, a); idx.push(a, b, N + b, a, N + b, N + a); }
  return geoFrom(pos, uv, idx);
}
function stonesAlong(pts, spacing = 0.3, r = 0.12, out = [], skip = null) {   // a paved path: flagstones packed two abreast, rows staggered
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), pts.closed);
  const step = r * 1.35, L = curve.getLength(), n = Math.floor(L / step), half = r * 0.95;
  for (let i = 0; i <= n; i++) { const u = i / Math.max(1, n), p = curve.getPointAt(u), tg = curve.getTangentAt(u), nx = -tg.z, nz = tg.x, rot = Math.atan2(tg.z, tg.x);
    for (const [o, k] of (i % 2 ? [[-half * 0.6, 1], [half * 0.6, 1]] : [[0, 1], [-half * 1.2, 0.62], [half * 1.2, 0.62]])) {
      const x = p.x + nx * o + rr(-0.01, 0.01), z = p.z + nz * o + rr(-0.01, 0.01);
      if (!insideIsland(x, z, 0.965) || pondS(x, z) < 1.13) continue; if (skip && skip(x, z)) continue;
      out.push(stoneTile(x, z, r * k * rr(0.8, 1.0), rot + Math.PI / 2 + rr(-0.35, 0.35))); STONES.push([x, z]); } }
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
      pos.push(x + Math.cos(ph) * r, y0 + t * H * 0.97, z + Math.sin(ph) * r); uv.push(i / NS * 2, t * H * 0.9); } }
  for (let j = 0; j < NH; j++) for (let i = 0; i < NS; i++) { const a = j * (NS + 1) + i, b = a + NS + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  trunks.push(geoFrom(pos, uv, idx));
  // a few short branches under the foliage
  for (let k = 0; k < 4; k++) { const by = y0 + H * rr(0.45, 0.8), a = rr(0, Math.PI * 2), L = rb * rr(1.2, 2.0); const g = new THREE.CylinderGeometry(rb * 0.08, rb * 0.16, L, 6); g.translate(0, L / 2, 0); place(g, x, by, z, a, 1, 0, -1.1); trunks.push(g); }
  // foliage: tiers of clumps, widest a third of the way up the crown
  const tiers = 9;
  for (let k = 0; k < tiers; k++) { const t = k / (tiers - 1), ty = y0 + H * (0.48 + 0.5 * t), spread = rb * (1.55 - 1.0 * t) + 0.1, n = Math.max(3, Math.round(7 - 4 * t));
    for (let m = 0; m < n; m++) { const a = m / n * Math.PI * 2 + rr(-0.3, 0.3) + k * 0.7, s = (0.13 + 0.1 * (1 - t)) * (H / 4) * rr(0.8, 1.2);
      const g = new THREE.IcosahedronGeometry(1, 2); jitter(g, 0.22); g.scale(s * 1.25, s * 0.7, s * 1.25); sphereUV(g); place(g, x + Math.cos(a) * spread, ty + rr(-0.05, 0.05), z + Math.sin(a) * spread, rr(0, 6)); leaves.push(g); } }
  const top = new THREE.IcosahedronGeometry(1, 2); jitter(top, 0.2); const s = 0.17 * H / 4; top.scale(s, s * 0.9, s); sphereUV(top); place(top, x, y0 + H * 1.0, z); leaves.push(top);
  TREES.push({ x, z, r: rb * 1.45 });
}
function pine(x, z, H, out, trunks) {
  const y0 = groundY(x, z) - 0.04;
  const tr = new THREE.CylinderGeometry(0.03 * H, 0.05 * H, H * 0.35, 8); tr.translate(x, y0 + H * 0.17, z); trunks.push(tr);
  for (let k = 0; k < 4; k++) { const t = k / 4, r = H * (0.3 - 0.06 * k), h = H * 0.42; const g = new THREE.ConeGeometry(r, h, 12, 2); jitter(g, 0.06); g.translate(x, y0 + H * (0.3 + 0.18 * k) + h / 2, z); out.push(g); }
  TREES.push({ x, z, r: H * 0.12 });
}
function jitter(g, amt) { const p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 1 + (vnoise(v.x * 3 + 11, v.y * 3 + v.z * 2) - 0.5) * amt * 2; p.setXYZ(i, v.x * n, v.y * n, v.z * n); } g.computeVertexNormals(); }
function sphereUV(g) { const p = g.attributes.position, uv = []; const v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); uv.push(Math.atan2(v.z, v.x) / Math.PI + 1, v.y * 1.5 + 0.5); } g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); }
// ---- fallen split logs: a bundle of splintered planks
const LOGS = [];
function fallenLog(x, z, ang, L, out) {
  const y0 = groundY(x, z);
  const n = 4 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) { const w = rr(0.07, 0.12), h = rr(0.05, 0.09), l = L * rr(0.65, 1.0);
    const g = new THREE.BoxGeometry(w, h, l, 1, 1, 6); const p = g.attributes.position; for (let k = 0; k < p.count; k++) { const zz = p.getZ(k); if (Math.abs(zz) > l * 0.45) { p.setY(k, p.getY(k) * rr(0.3, 1)); p.setX(k, p.getX(k) * rr(0.3, 1.1)); p.setZ(k, zz * rr(0.92, 1.08)); } }
    g.computeVertexNormals(); const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 0.3, uv.getY(k) * 1.0);
    place(g, x + rr(-0.08, 0.08), y0 + h / 2 + (i > 2 ? 0.06 : 0), z + rr(-0.08, 0.08), ang + rr(-0.15, 0.15), 1, rr(-0.05, 0.12)); out.push(g); }
  LOGS.push({ a: [x - Math.sin(ang) * L / 2, z - Math.cos(ang) * L / 2], b: [x + Math.sin(ang) * L / 2, z + Math.cos(ang) * L / 2], r: 0.22 });
}
// ---- flower clumps: tiny four-petal stars on short stems
function flowers(x, z, n, color, out) {
  for (let i = 0; i < n; i++) { const fx = x + rr(-0.16, 0.16), fz = z + rr(-0.12, 0.12), y = groundY(fx, fz);
    const st = new THREE.CylinderGeometry(0.006, 0.006, 0.08, 4); st.translate(fx, y + 0.04, fz); out.push([st, 'stem']);
    const g = new THREE.CircleGeometry(0.028, 5); g.rotateX(-Math.PI / 2 + rr(-0.4, 0.4)); g.translate(fx, y + 0.085, fz); out.push([g, color]); }
}

// ------------------------------------------------------------------ build everything
const grass = buildGrass(), base = buildBase(), water = buildWater(), dock = buildDock();
const lilies = []; for (const [u, v, r] of [[-0.95, 0.15, 0.13], [-0.7, -0.35, 0.1], [-1.25, -0.1, 0.09], [-0.4, 0.5, 0.12], [0.55, 0.55, 0.11], [0.95, 0.2, 0.13], [1.25, -0.25, 0.1], [0.85, -0.55, 0.09], [-0.15, 0.82, 0.08], [1.45, 0.25, 0.08], [-1.4, 0.4, 0.1], [0.25, -0.75, 0.08], [1.1, 0.62, 0.07], [-0.95, -0.62, 0.08]]) lilies.push(lilyPad(POND.x + u, POND.z + v * 1.05, r, rr(0, 6)));
const stones = [];
const ring = []; for (let i = 0; i < 40; i++) { const t = i / 40 * Math.PI * 2; ring.push([POND.x + Math.cos(t) * POND.a * 1.3, POND.z + Math.sin(t) * POND.b * 1.45]); } ring.closed = true;
const nearDock = (x, z) => Math.hypot(x + 0.33, z - 1.55) < 0.32;
stonesAlong(ring, 0, 0.095, stones, nearDock);
stonesAlong([[1.1, 1.0], [1.0, 1.25], [0.8, 1.45]], 0, 0.09, stones);                       // from the door to the ring
stonesAlong([[0.2, 4.6], [0.35, 5.0], [0.25, 5.35], [0.4, 5.7]], 0, 0.1, stones);            // front path to the edge
stonesAlong([[-2.2, -0.5], [-3.5, 0.4], [-3.95, 1.9], [-3.4, 3.6], [-2.1, 4.7], [-0.6, 5.2], [0.2, 5.25]], 0, 0.09, stones);   // left loop
stonesAlong([[1.75, 0.65], [2.7, 1.5], [2.75, 2.9], [2.1, 3.9], [1.6, 4.3]], 0, 0.09, stones);  // right loop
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
for (const [x, z, h, r] of [[-1.95, -1.15, 0.34, 0.17], [2.0, -1.45, 0.28, 0.15]]) {
  const y0 = groundY(x, z) - 0.04, g = new THREE.CylinderGeometry(r * 0.85, r * 1.25, h, 14, 2); jitter(g, 0.05); g.translate(x, y0 + h / 2, z); trunks.push(g); TREES.push({ x, z, r: r * 1.2 }); }
const logs = [];
for (const [x, z, a, L] of [[-2.05, 0.85, 1.25, 1.05], [-2.5, 2.4, 1.0, 1.1], [-1.75, 3.15, 1.85, 1.05], [-2.05, 1.85, 0.25, 0.8], [1.2, 4.5, 2.2, 0.9], [2.25, 3.0, 0.6, 0.95], [2.05, 0.6, 2.4, 0.9], [-1.35, 0.25, 1.35, 0.85], [3.0, 3.9, 1.2, 0.7]]) fallenLog(x, z, a, L, logs);
const fl = [];
for (const [x, z, c] of [[-0.6, 1.0, 'purple'], [1.6, 0.95, 'purple'], [-2.6, 1.3, 'pink'], [2.95, 2.1, 'pink'], [-0.85, 4.05, 'purple'], [1.9, 3.6, 'white'], [-3.5, 2.8, 'pink'], [3.6, 3.4, 'purple'], [0.9, 4.9, 'white'], [-1.6, 4.7, 'purple'], [-2.6, -0.2, 'pink'], [2.9, 0.9, 'white'], [1.55, 2.15, 'purple'], [-1.55, 2.1, 'pink']]) flowers(x, z, 7, c, fl);

// ------------------------------------------------------------------ into the Level 1 document
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(join(ROOT, 'models-src/floating_island.gltf'));
const R0 = doc.getRoot(), buf = R0.listBuffers()[0], scene = R0.getDefaultScene();
const byName = (n) => R0.listNodes().find((x) => x.getName() === n);
const island = byName('Island');
// the Level 1 ground, stream and waterfall go; the house, cherry tree, fences, bush and smoke stay
for (const n of ['Grass_Top', 'Island_Base', 'Waterfall', 'Stepping_Stones', 'Waterfall_Pool']) { const x = byName(n); if (x) x.dispose(); }
const sampler = { wrapS: 10497, wrapT: 10497 };
function tex(name, bytes, mirrored = false) { const t = doc.createTexture(name).setImage(bytes).setMimeType('image/jpeg'); return t; }
function mat(name, { map, rough = 0.9, metal = 0, color = [1, 1, 1, 1], emissive = null, double = false, mirror = false }) {
  const m = doc.createMaterial(name).setBaseColorFactor(color).setRoughnessFactor(rough).setMetallicFactor(metal).setDoubleSided(double);
  if (map) { m.setBaseColorTexture(map); const ti = m.getBaseColorTextureInfo(); ti.setWrapS(mirror ? 33648 : sampler.wrapS).setWrapT(mirror ? 33648 : sampler.wrapT); }
  if (emissive) m.setEmissiveFactor(emissive);
  return m;
}
const T = Object.fromEntries(Object.entries(TEX).map(([k, v]) => [k, tex('L2_' + k, v)]));
const M = {
  grass: mat('L2_Grass', { map: T.grass, rough: 0.95, mirror: true }), dirt: mat('L2_Dirt', { map: T.dirt, rough: 1, color: [1.05, 0.92, 0.9, 1], mirror: true }),
  water: mat('L2_Water', { map: T.water, rough: 0.12, color: [0.85, 0.95, 1, 1], mirror: true }), lily: mat('L2_Lily', { map: T.lily, rough: 0.7, double: true }),
  dock: mat('L2_Dock', { map: T.dock, rough: 0.85 }), stone: mat('L2_Stone', { map: T.stone, rough: 0.9, color: [1.12, 0.98, 0.82, 1] }),
  bark: mat('L2_Bark', { map: T.bark, rough: 0.95, mirror: true }), leaves: mat('L2_Leaves', { map: T.foliage, rough: 0.9 }),
  pine: mat('L2_Pine', { map: T.pine, rough: 0.9 }), log: mat('L2_Log', { map: T.log, rough: 0.95 }),
  purple: mat('L2_FlowerPurple', { color: [0.62, 0.5, 0.92, 1], rough: 0.8, double: true }), pink: mat('L2_FlowerPink', { color: [0.98, 0.62, 0.78, 1], rough: 0.8, double: true }),
  white: mat('L2_FlowerWhite', { color: [0.98, 0.96, 0.9, 1], rough: 0.8, double: true }), stem: mat('L2_Stem', { color: [0.35, 0.55, 0.25, 1], rough: 0.9 }),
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
for (const c of ['purple', 'pink', 'white', 'stem']) { const gs = fl.filter((f) => f[1] === c).map((f) => f[0]); if (gs.length) addMesh('Flowers_' + c, merge(gs), M[c]); }

// clouds and lanterns move out past the new edge; clouds grow so the sea still reads as a sea
// clouds: a full ring of puffs hugging the base, tops just under the grass rim (as in the turnaround video)
const clouds = byName('Clouds'), ct = clouds.getTranslation();
const cl = clouds.listChildren().filter((n) => n.getMesh() && /^Cloud_/.test(n.getName()));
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

// The Battle Lab world (from Thalrex's painted map, 2026-12-20): islands in a wide river, joined by bridges, free to roam.
//
//   Dune Sea (north, the stone tower)            The main road (pathX) runs south to north:
//   Redwood Grove (west)   Ember Fields (east)   Sprout Docks -> Village Green -> Redwood Grove -> Dune Sea.
//   Village Green (middle) Thornmire (south-west) Side bridges lead to the Thornmire and the Ember Fields.
//   Sprout Docks (south, where the Cloud Lift lands)
//
// Each island is a section: its ground, scenery and landmarks are built when the leader comes near and destroyed
// (GPU and page memory) once the leader is far away. Water and the bridges are always there (a few boxes).
import * as THREE from 'three';
import { buildTown, TOWN_ROADS } from './town.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const vn = (() => { const h = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
  return (x, z) => { const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf); return (h(xi, zi) * (1 - u) + h(xi + 1, zi) * u) * (1 - v) + (h(xi, zi + 1) * (1 - u) + h(xi + 1, zi + 1) * u) * v; }; })();

export const WORLD_LEN = 262;   // the road ends at the tower in the Dune Sea
export const BOUNDS = { x0: -118, x1: 90, z0: 18, z1: -286 };
export const ISLES = [
  { id: 'docks', name: 'Sprout Docks', icon: '⚓', biome: 'village', shapes: [[2, 2, 15, 12]] },
  { id: 'village', name: 'Village Green', icon: '🏘️', biome: 'village', shapes: [[6, -55, 30, 33]] },
  { id: 'thorn', name: 'Thornmire', icon: '🕸️', biome: 'thorn', shapes: [[-56, -48, 20, 32]] },
  { id: 'redwood', name: 'Redwood Grove', icon: '🌲', biome: 'redwood', shapes: [[-16, -143, 38, 43]] },
  { id: 'lava', name: 'Ember Fields', icon: '🌋', biome: 'lava', shapes: [[58, -135, 26, 44], [58, -188, 10, 16]] },
  { id: 'desert', name: 'Dune Sea', icon: '🏜️', biome: 'desert', shapes: [[4, -238, 76, 42]] },
  { id: 'town', name: 'Big Back', icon: '🐰', biome: 'town', shapes: [[-90, -140, 21, 34]] },   // Thalrex's town of Big Back (town.js): west of the Redwood Grove, reached through the forest
];
const BIOME = {
  village: { grass: ['#7fc25a', '#8fd06a', '#6fb34f'], path: '#d9c59a', rock: '#a3a39b', shore: '#d8c690', fog: '#cfe8d8', far: 52 },
  redwood: { grass: ['#3f6b3a', '#4a7a42', '#35592f'], path: '#b89a6a', rock: '#7d7a70', shore: '#8a7a55', fog: '#a9c4a4', far: 48 },
  thorn: { grass: ['#3b423c', '#464c42', '#2f362f'], path: '#8a8370', rock: '#4a4852', shore: '#4a4a40', fog: '#8d93a3', far: 40 },
  lava: { grass: ['#2b2727', '#342d2b', '#211e1e'], path: '#6f655e', rock: '#2c2a30', shore: '#1a1718', fog: '#6a4038', far: 48 },
  desert: { grass: ['#e2c48a', '#d9b878', '#ecd29c'], path: '#cdb98f', rock: '#b59a6c', shore: '#e9d7a6', fog: '#ecd9b0', far: 56 },
  town: { grass: ['#6fc04a', '#7fd05a', '#62b344'], path: '#9c9ca8', rock: '#a3a39b', shore: '#cfc9b4', fog: '#d6ecff', far: 56 },
};
// bridges: [x0, z0, x1, z1, kind]; the three on the main road are filled in from pathX by createWorld
const SIDE_BRIDGES = [[-38, -47, -21, -51, 'wood'], [-50, -77, -39, -108, 'wood'], [19, -138, 35, -136, 'stone'], [27, -75, 42, -102, 'wood'], [-52.5, -153, -70.5, -153, 'wood']];
const ROAD_GAPS = [[-7, -25], [-85, -103], [-183, -199]];
// trails from the main road to the side bridges (coloured like the road)
export const TRAILS = [[-5, -50, -21, -51], [-55, -50, -38, -47], [-52, -62, -50, -77], [-39, -108, -8, -122], [3, -138, 19, -138], [35, -136, 58, -130], [2, -72, 27, -75], [42, -102, 56, -118], [58, -150, 58, -196], [58, -196, 20, -226], [4, -153, -52.5, -153]];
/** Seed Rot camps, [x, z, 'abs']: one in the Thornmire, one in the grove, two in the Ember Fields, two in the dunes */
export const NEST_SPOTS = [[-60, -40, 'abs'], [-36, -160, 'abs'], [48, -118, 'abs'], [46, -160, 'abs'], [-38, -232, 'abs'], [44, -244, 'abs']];

const segDist = (x, z, x0, z0, x1, z1) => { const dx = x1 - x0, dz = z1 - z0, L2 = dx * dx + dz * dz || 1; const t = clamp(((x - x0) * dx + (z - z0) * dz) / L2, 0, 1); return Math.hypot(x - x0 - dx * t, z - z0 - dz * t); };
const shapeD = (x, z, [cx, cz, rx, rz]) => { const a = Math.abs((x - cx) / rx), b = Math.abs((z - cz) / rz); return (1 - Math.pow(a * a * a * a + b * b * b * b, 0.25)) * Math.min(rx, rz); };
/** how far inside island i the point is (metres, negative = outside), with a wobbly shore */
export function isleD(i, x, z) { let d = -1e9; for (const s of ISLES[i].shapes) d = Math.max(d, shapeD(x, z, s)); return d + (vn(x * 0.13 + i * 7, z * 0.13) - 0.5) * 2.2; }
export function landAt(x, z) { let d = -1e9, isle = -1; for (let i = 0; i < ISLES.length; i++) { const v = isleD(i, x, z); if (v > d) { d = v; isle = i; } } return { d, isle }; }

let BRIDGES = null;   // set once pathX is known
function bridges(pathX) { if (!BRIDGES) BRIDGES = [...ROAD_GAPS.map(([a, b]) => [pathX(a), a, pathX(b), b, 'wood']), ...SIDE_BRIDGES]; return BRIDGES; }
const bridgeD = (x, z, pathX) => { let d = 1e9; for (const [x0, z0, x1, z1] of bridges(pathX)) d = Math.min(d, segDist(x, z, x0, z0, x1, z1)); return d; };
export const BRIDGE_LIST = (pathX) => bridges(pathX);
export const walkable = (x, z, pathX, r = 0) => bridgeD(x, z, pathX) < 1.55 - r * 0.5 || landAt(x, z).d > 0.5 + r;
/** one step for a walker: slide along the shore instead of entering the water */
export function worldStep(px, pz, nx, nz, pathX) {
  nx = clamp(nx, BOUNDS.x0 + 1, BOUNDS.x1 - 1); nz = clamp(nz, BOUNDS.z1 + 1, BOUNDS.z0 - 1);
  if (walkable(nx, nz, pathX)) return { x: nx, z: nz }; if (walkable(nx, pz, pathX)) return { x: nx, z: pz }; if (walkable(px, nz, pathX)) return { x: px, z: nz };
  return { x: px, z: pz };
}
/** terrain height of the world: low rolling islands, beaches sloping under the water, flat bridge decks */
export function worldHeight(x, z, pathX) {
  const L = landAt(x, z), b = L.isle >= 0 ? ISLES[L.isle].biome : 'village';
  let h = 0.72 + (vn(x * 0.08, z * 0.08) - 0.5) * 1.0 + (vn(x * 0.25 + 9, z * 0.25) - 0.5) * 0.3;
  if (b === 'desert') h += (Math.sin(x * 0.2 + z * 0.1) * 0.8 + Math.sin(z * 0.27 + x * 0.06) * 0.45) * smooth(2.5, 7, Math.abs(x - pathX(z))) * smooth(3, 10, L.d);
  if (b === 'lava') h = 0.5 + (h - 0.72) * 0.45;
  if (b === 'town') h = 0.62 + (h - 0.72) * 0.12;
  h = -1.25 + (h + 1.25) * smooth(-3, 3.5, L.d);
  const bd = bridgeD(x, z, pathX); if (bd < 2.4) h = Math.max(h, 0.6 * smooth(2.4, 1.7, bd) + h * (1 - smooth(2.4, 1.7, bd)));
  return h;
}
/** where a walker at (x, z) should head to reach (tx, tz): null when the straight line is dry, else a bridge end */
export function worldGuide(x, z, tx, tz, pathX) {
  const d = Math.hypot(tx - x, tz - z); if (d < 2) return null;
  const n = Math.min(28, Math.ceil(d / 2.2)); let wet = false;
  for (let k = 1; k < n; k++) { const t = k / n; if (!walkable(x + (tx - x) * t, z + (tz - z) * t, pathX)) { wet = true; break; } }
  if (!wet) return null;
  let best = null;
  for (const [x0, z0, x1, z1] of bridges(pathX)) for (let f = 0; f < 2; f++) { const ax = f ? x1 : x0, az = f ? z1 : z0, bx = f ? x0 : x1, bz = f ? z0 : z1;
    const c = Math.hypot(ax - x, az - z) + Math.hypot(bx - ax, bz - az) + Math.hypot(tx - bx, tz - bz); if (!best || c < best.c) best = { c, ax, az, bx, bz }; }
  return segDist(x, z, best.ax, best.az, best.bx, best.bz) < 1.7 ? { x: best.bx, z: best.bz, bridge: true } : { x: best.ax, z: best.az, bridge: true };
}
/** the nearest dry spot to (x, z), for catching up */
export function dryNear(x, z, pathX) { if (walkable(x, z, pathX, 0.4)) return { x, z }; for (let r = 1; r < 12; r += 1) for (let a = 0; a < 6.28; a += 0.6) { const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (walkable(px, pz, pathX, 0.4)) return { x: px, z: pz }; } return { x, z }; }
/** a random spot on dry land, for caches and loot */
export function randLand(rnd, pathX) { for (let t = 0; t < 60; t++) { const x = BOUNDS.x0 + rnd() * (BOUNDS.x1 - BOUNDS.x0), z = BOUNDS.z1 + rnd() * (BOUNDS.z0 - BOUNDS.z1); const L = landAt(x, z); if (L.d > 3 && L.isle > 0) return { x, z }; } return { x: pathX(-50), z: -50 }; }

export function createWorld({ scene, pathX, height, rng, colliders, inPlaza = () => false, onEnter = () => {}, onLoad = () => {} }) {
  const loaded = new Map(); let cur = -1, built = 0, dropped = 0; const BR = bridges(pathX);
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S3 = new THREE.Vector3(), E3 = new THREE.Euler();
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...o });
  const roadD = (x, z) => { let d = Math.abs(x - pathX(z)); if (z > 6 || z < -WORLD_LEN) d = 1e9; for (const [x0, z0, x1, z1] of TRAILS) d = Math.min(d, segDist(x, z, x0, z0, x1, z1) + 0.25); if (x < -60) for (const [x0, z0, x1, z1] of TOWN_ROADS) d = Math.min(d, segDist(x, z, x0, z0, x1, z1) - 1.0); return d; };

  // ---- always there: the water and the bridges
  const base = new THREE.Group(); base.name = 'world-base'; scene.add(base);
  { const w = new THREE.Mesh(new THREE.PlaneGeometry(420, 520), new THREE.MeshStandardMaterial({ color: '#3f8fc4', roughness: 0.18, metalness: 0.1, transparent: true, opacity: 0.86 })); w.rotation.x = -Math.PI / 2; w.position.set(4, -0.38, -134); w.receiveShadow = true; base.add(w);
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(420, 520), new THREE.MeshBasicMaterial({ color: '#2a6288' })); bed.rotation.x = -Math.PI / 2; bed.position.set(4, -1.3, -134); base.add(bed);
    const planks = [], posts = [], stones = [];
    for (const [x0, z0, x1, z1, kind] of BR) { const len = Math.hypot(x1 - x0, z1 - z0), ry = Math.atan2(x1 - x0, z1 - z0), n = Math.ceil(len / 0.62), list = kind === 'stone' ? stones : planks;
      for (let k = 0; k <= n; k++) { const t = k / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; list.push({ x, y: 0.6 + Math.sin(t * Math.PI) * 0.22, z, sx: 3.2, sy: 0.16, sz: 0.55, ry });
        if (k % 4 === 0) for (const sd of [-1, 1]) { const px = x + Math.cos(ry) * sd * 1.62, pz = z - Math.sin(ry) * sd * 1.62; posts.push({ x: px, y: 0.73 + Math.sin(t * Math.PI) * 0.22, z: pz, sx: 0.16, sy: 1.5, sz: 0.16, ry }); } }
      for (const sd of [-1, 1]) posts.push({ x: (x0 + x1) / 2 + Math.cos(ry) * sd * 1.62, y: 1.43, z: (z0 + z1) / 2 - Math.sin(ry) * sd * 1.62, sx: 0.09, sy: 0.09, sz: len, ry }); }
    const inst = (geo, mat, list) => { if (!list.length) return; const im = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((t, k) => { Q.setFromEuler(E3.set(0, t.ry || 0, 0)); M4.compose(V.set(t.x, t.y, t.z), Q, S3.set(t.sx, t.sy, t.sz)); im.setMatrixAt(k, M4); }); im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; base.add(im); };
    inst(new THREE.BoxGeometry(1, 1, 1), std('#8a5f38'), planks); inst(new THREE.BoxGeometry(1, 1, 1), std('#5d5862'), stones); inst(new THREE.BoxGeometry(1, 1, 1), std('#6b4526'), posts); }

  function buildIsle(i) {
    const I = ISLES[i], B = BIOME[I.biome], g = new THREE.Group(); g.name = 'isle-' + I.id; const rnd = rng(7001 + i * 131), cols = [];
    let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9; for (const [cx, cz, rx, rz] of I.shapes) { bx0 = Math.min(bx0, cx - rx - 5); bx1 = Math.max(bx1, cx + rx + 5); bz0 = Math.min(bz0, cz - rz - 5); bz1 = Math.max(bz1, cz + rz + 5); }
    const inst = (geo, mat, list, shadow = true) => { if (!list.length) return null; const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((t, k) => { Q.setFromEuler(E3.set(t.rx || 0, t.ry || 0, t.rz || 0)); M4.compose(V.set(t.x, t.y, t.z), Q, S3.set(t.sx, t.sy ?? t.sx, t.sz ?? t.sx)); im.setMatrixAt(k, M4); if (t.c) im.setColorAt(k, t.c); });
      im.castShadow = shadow; im.receiveShadow = true; im.frustumCulled = false; g.add(im); return im; };
    const add = (m, x, y, z, shadow = true) => { m.position.set(x, y, z); if (m.isMesh) { m.castShadow = shadow; m.receiveShadow = true; } g.add(m); return m; };
    const coll = (x, z, r) => cols.push({ x, z, r, sec: i });
    const keepOut = [];   // landmark footprints: [x, z, r]
    const free = (x, z, r = 1, road = 2.6) => isleD(i, x, z) > 1.5 + r && roadD(x, z) > road + r * 0.4 && !inPlaza(x, z, r) && !keepOut.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr + r);
    /** n tries at random spots on this island */
    const scatter = (n, fn, r = 1, road = 2.6) => { for (let k = 0; k < n; k++) { const x = bx0 + rnd() * (bx1 - bx0), z = bz0 + rnd() * (bz1 - bz0); if (free(x, z, r, road)) fn(x, z, height(x, z)); } };
    const shade = (m) => m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

    // ---- ground: the island's patch of the heightfield, beach at the shore, the road and trails
    { const step = 0.95, gx = Math.round((bx1 - bx0) / step), gz = Math.round((bz1 - bz0) / step), geo = new THREE.PlaneGeometry(bx1 - bx0, bz1 - bz0, gx, gz); geo.rotateX(-Math.PI / 2); geo.translate((bx0 + bx1) / 2, 0, (bz0 + bz1) / 2);
      const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), tmp = new THREE.Color(), t2 = new THREE.Color(), G = B.grass.map((c) => new THREE.Color(c)), pc = new THREE.Color(B.path), shore = new THREE.Color(B.shore);
      const lavaC = new THREE.Color('#ff6a1a'), lavaH = new THREE.Color('#ffd23d'), ash = new THREE.Color('#151314'), dark = new THREE.Color('#1f3320');
      for (let v = 0; v < pos.count; v++) { const x = pos.getX(v), z = pos.getZ(v), dI = isleD(i, x, z); let y = height(x, z); if (inPlaza(x, z, -0.3)) y -= 0.15; if (dI < -3.2) y = -3;
        const n = vn(x * 0.35, z * 0.35), n2 = vn(x * 1.3 + 4, z * 1.3); tmp.copy(G[Math.floor(n * G.length) % G.length]).lerp(G[(Math.floor(n * G.length) + 1) % G.length], n2);
        const rd = roadD(x, z), pw = 1.25 + 0.35 * vn(z * 0.3, 2), edge = smooth(pw + 0.35, pw - 0.15, rd);
        if (I.biome === 'redwood') tmp.lerp(dark, 0.3 * vn(x * 0.2, z * 0.2));
        if (I.biome === 'lava') { const c = Math.abs(vn(x * 0.16 + 3, z * 0.16) - 0.5), c2 = Math.abs(vn(x * 0.33, z * 0.33 + 7) - 0.5), crack = Math.max(1 - smooth(0, 0.03, c), (1 - smooth(0, 0.018, c2)) * 0.8) * smooth(2, 3.4, rd) * smooth(1, 4, dI);
          if (crack > 0.05) { tmp.lerp(crack > 0.7 ? lavaH : lavaC, Math.min(1, crack * 1.2)); y -= crack * 0.1; } else tmp.lerp(ash, 0.25 * vn(x * 0.9, z * 0.9)); }
        if (edge > 0) { const stone = I.biome === 'town' ? 0.96 + 0.04 * vn(x * 2, z * 2) : 0.85 + 0.15 * Math.sign(Math.sin(x * 4.1 + Math.sin(z * 3.3) * 1.5) * Math.sin(z * 3.7)); tmp.lerp(t2.copy(pc).multiplyScalar(stone), edge); }
        tmp.lerp(shore, smooth(2.4, 0.2, dI));
        pos.setY(v, y); col[v * 3] = tmp.r; col[v * 3 + 1] = tmp.g; col[v * 3 + 2] = tmp.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
      const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })); ground.receiveShadow = true; g.add(ground); }

    // ---- flagstones on the main road
    { const slabs = [], pc = new THREE.Color(B.path);
      for (let z = Math.min(5, bz1); z > Math.max(bz0, -WORLD_LEN + 1); z -= 0.45) { const cx0 = pathX(z); if (isleD(i, cx0, z) < 1 || bridgeD(cx0, z, pathX) < 2) continue; const w = 1.15 + 0.3 * vn(z * 0.3, 2);
        for (let j = -2; j <= 2; j++) { if (rnd() < 0.14) continue; const x = cx0 + j * w * 0.42 + (rnd() - 0.5) * 0.18, zz = z + (rnd() - 0.5) * 0.15, s2 = 0.2 + rnd() * 0.07; if (inPlaza(x, zz, 0.2)) continue;
          slabs.push({ x, y: height(x, zz) + 0.03, z: zz, sx: s2 * (1 + rnd() * 0.5), sy: 0.05, sz: s2, ry: rnd() * 6, c: pc.clone().offsetHSL((rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.12) }); } }
      inst(new THREE.CylinderGeometry(1, 0.95, 1, 6), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), slabs, false); }

    const rocks = [], rc = new THREE.Color(B.rock), tufts = [], gcol = B.grass.map((c) => new THREE.Color(c)), trunks = [], crowns = [], cones = [], pads = [];
    const rock = (x, z, s) => { rocks.push({ x, y: height(x, z) + s * 0.35, z, sx: s * (1 + rnd() * 0.4), sy: s * (0.8 + rnd() * 0.8), sz: s, rx: rnd(), ry: rnd() * 6, c: rc.clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.1) }); coll(x, z, s * 0.95); };
    // lily pads in the water round the island
    for (let k = 0; k < 40; k++) { const x = bx0 + rnd() * (bx1 - bx0), z = bz0 + rnd() * (bz1 - bz0), L = landAt(x, z); if (L.d > -1.5 || L.d < -7 || L.isle !== i || I.biome === 'lava' || bridgeD(x, z, pathX) < 3) continue; pads.push({ x, y: -0.35, z, sx: 0.35 + rnd() * 0.45, sy: 0.03, ry: rnd() * 6, c: new THREE.Color(rnd() < 0.18 ? '#f4f1e6' : '#4f9a4a') }); }

    if (I.id === 'docks') {
      const wood = std('#8a5f38'), dark = std('#6b4526'); keepOut.push([2.5, 0, 4]);
      { const x = -6, z = 13; for (let k = 0; k < 14; k++) add(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.55), wood), x, 0.12, z + k * 0.6 - 2); for (const [px, pz] of [[-7.3, 12], [-4.7, 12], [-7.3, 19], [-4.7, 19]]) add(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 2.2, 6), dark), px, -0.3, pz);
        const boat = new THREE.Group(), hull = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 3.6), std('#a8703f')); hull.position.y = 0.05; const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3, 6), dark); mast.position.y = 1.6; const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2), new THREE.MeshStandardMaterial({ color: '#f4efe0', side: THREE.DoubleSide })); sail.position.set(0, 1.9, 0.1); boat.add(hull, mast, sail); shade(boat); boat.position.set(-9.4, -0.25, 16.5); boat.rotation.y = 0.3; g.add(boat); }
      for (const [x, z] of [[9, 6], [10.5, 4.6], [-9, -2]]) { if (!free(x, z, 0.6)) continue; add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), wood), x, height(x, z) + 0.5, z).rotation.y = rnd(); coll(x, z, 0.8); }
      scatter(26, (x, z, y) => { const s = 0.7 + rnd() * 0.6; coll(x, z, 0.6 * s); trunks.push({ x, y: y + 0.9 * s, z, sx: 0.32 * s, sy: 1.8 * s, ry: rnd() * 6 }); const c = new THREE.Color('#62ad4a').offsetHSL(0, 0, (rnd() - 0.5) * 0.08); for (let j = 0; j < 3; j++) crowns.push({ x: x + (rnd() - 0.5) * 1.2 * s, y: y + (2.4 + rnd() * 0.9) * s, z: z + (rnd() - 0.5) * 1.2 * s, sx: (1.1 + rnd() * 0.5) * s, sy: s, sz: (1.1 + rnd() * 0.5) * s, ry: rnd() * 6, c }); }, 1.2, 4);
    }

    if (I.id === 'village') {
      const leaf = ['#4f9a3f', '#62ad4a', '#3f8636'].map((c) => new THREE.Color(c));
      const wallM = std('#e9dcc0'), woodM = std('#7a5230'), roofs = ['#a4532f', '#7c4a2a', '#5b6f8a'].map((c) => std(c));
      const cottage = (x, z, ry, s = 1) => { if (!free(x, z, 2.6, 2)) return; keepOut.push([x, z, 3.2 * s]); const y = height(x, z), c = new THREE.Group(); const body = new THREE.Mesh(new THREE.BoxGeometry(3.2 * s, 2.1 * s, 2.6 * s), wallM); body.position.y = 1.05 * s;
        const roof = new THREE.Mesh(new THREE.ConeGeometry(2.6 * s, 1.7 * s, 4), roofs[(rnd() * 3) | 0]); roof.position.y = 2.95 * s; roof.rotation.y = Math.PI / 4; roof.scale.z = 0.85;
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.7 * s, 1.3 * s, 0.08), woodM); door.position.set(0, 0.65 * s, 1.32 * s); const win = new THREE.Mesh(new THREE.BoxGeometry(0.6 * s, 0.6 * s, 0.08), new THREE.MeshStandardMaterial({ color: '#ffe9a8', emissive: '#ffb84a', emissiveIntensity: 0.6 })); win.position.set(0.95 * s, 1.25 * s, 1.32 * s);
        const ch = new THREE.Mesh(new THREE.BoxGeometry(0.4 * s, 1.1 * s, 0.4 * s), std('#8d8a84')); ch.position.set(-0.9 * s, 3.1 * s, 0);
        c.add(body, roof, door, win, ch); shade(c); c.position.set(x, y - 0.05, z); c.rotation.y = ry; g.add(c); coll(x, z, 1.9 * s); coll(x + Math.cos(ry) * 1.1 * s, z - Math.sin(ry) * 1.1 * s, 1.4 * s); coll(x - Math.cos(ry) * 1.1 * s, z + Math.sin(ry) * 1.1 * s, 1.4 * s); };
      { const x = 24, z = -58, y = height(x, z), keep = new THREE.Group(); keepOut.push([x, z, 4.4]); const t = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.8, 5.4, 16), std('#c9a66a', { flatShading: false })); t.position.y = 2.7; keep.add(t);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.75, 0.5, 16), std('#efe6d2', { flatShading: false })); band.position.y = 5.5; keep.add(band);
        for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283, b = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.6, 0.5), std('#efe6d2')); b.position.set(Math.cos(a) * 2.6, 6.0, Math.sin(a) * 2.6); b.rotation.y = -a + Math.PI / 2; keep.add(b); }
        shade(keep); keep.position.set(x, y, z); g.add(keep); coll(x, z, 3.0); }
      for (const [x, z, ry] of [[-12, -36, 1.2], [-15, -60, 1.6], [-9, -74, 0.6], [14, -82, -0.4], [20, -72, -1.2], [26, -40, -1.4], [12, -66, 3.1], [-2, -62, 0.2]]) cottage(x, z, ry, 0.9 + rnd() * 0.25);
      scatter(150, (x, z, y) => { const s = 0.8 + rnd() * 0.8; coll(x, z, 0.7 * s); trunks.push({ x, y: y + 0.9 * s, z, sx: 0.32 * s, sy: 1.8 * s, ry: rnd() * 6 }); const c = leaf[(rnd() * 3) | 0].clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.08);
        for (let j = 0; j < 3; j++) crowns.push({ x: x + (rnd() - 0.5) * 1.2 * s, y: y + (2.4 + rnd() * 0.9) * s, z: z + (rnd() - 0.5) * 1.2 * s, sx: (1.1 + rnd() * 0.5) * s, sy: (0.95 + rnd() * 0.3) * s, sz: (1.1 + rnd() * 0.5) * s, ry: rnd() * 6, c }); }, 1.4, 4.5);
      const fl = [], fc = ['#ffffff', '#ffd24d', '#ff8fb1', '#b89cff'].map((c) => new THREE.Color(c));
      scatter(40, (x, z) => { const c = fc[(rnd() * 4) | 0]; for (let j = 0; j < 8; j++) { const fx = x + (rnd() - 0.5) * 1.6, fz = z + (rnd() - 0.5) * 1.6; if (free(fx, fz, 0.2, 1.6)) fl.push({ x: fx, y: height(fx, fz) + 0.12, z: fz, sx: 0.09 + rnd() * 0.05, c }); } }, 0.8, 1.8);
      inst(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.6 }), fl, false);
      scatter(8, (x, z) => { for (let k = 0; k < 3; k++) rock(x + (rnd() - 0.5) * 2, z + (rnd() - 0.5) * 2, 0.5 + rnd() * 0.7); }, 2);
    }

    if (I.id === 'town') {
      buildTown({ g, height, rnd, coll, keepOut, inst, shade });
      const leaf = ['#4f9a3f', '#62ad4a', '#3f8636'].map((c) => new THREE.Color(c));
      scatter(110, (x, z, y) => { const s = 0.75 + rnd() * 0.5; coll(x, z, 0.6 * s); trunks.push({ x, y: y + 0.9 * s, z, sx: 0.3 * s, sy: 1.8 * s, ry: rnd() * 6 }); const c = leaf[(rnd() * 3) | 0].clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.08);
        for (let j = 0; j < 3; j++) crowns.push({ x: x + (rnd() - 0.5) * 1.0 * s, y: y + (2.4 + rnd() * 0.8) * s, z: z + (rnd() - 0.5) * 1.0 * s, sx: (1.05 + rnd() * 0.4) * s, sy: (0.95 + rnd() * 0.3) * s, sz: (1.05 + rnd() * 0.4) * s, ry: rnd() * 6, c }); }, 1.4, 3.6);
    }

    if (I.id === 'redwood') {
      const bark = [], canopy = [], decks = [], huts = [], hutRoofs = [], steps = [], leafC = ['#2f6b34', '#3a7a3c', '#28592c'].map((c) => new THREE.Color(c)); let house = 0;
      scatter(70, (x, z, y) => { const r = 1.3 + rnd() * 1.0, h = 20 + rnd() * 9; if (keepOut.some(([kx, kz]) => Math.hypot(x - kx, z - kz) < 7)) return; keepOut.push([x, z, r + 1.5]); coll(x, z, r + 0.3);
        bark.push({ x, y: y + h / 2 - 0.5, z, sx: r, sy: h, sz: r, ry: rnd() * 6, c: new THREE.Color('#7a3f24').offsetHSL(0, 0, (rnd() - 0.5) * 0.08) });
        for (let j = 0; j < 5; j++) canopy.push({ x, y: y + h * (0.55 + j * 0.1), z, sx: (5.2 - j * 0.8) * (r / 1.6), sy: 5.5, ry: rnd() * 6, c: leafC[(rnd() * 3) | 0] });
        if (house < 6 && rnd() < 0.5) { house++; const py = y + 4.2; decks.push({ x, y: py, z, sx: r + 2.4, sy: 0.22, sz: r + 2.4 }); const a = rnd() * 6.28, hx = x + Math.cos(a) * (r + 1.2), hz = z + Math.sin(a) * (r + 1.2);
          huts.push({ x: hx, y: py + 0.9, z: hz, sx: 1.0, sy: 1.5, sz: 1.0, ry: a }); hutRoofs.push({ x: hx, y: py + 2.15, z: hz, sx: 1.2, sy: 1.1, ry: a });
          for (let k = 0; k < 16; k++) { const b = a + 1 + k * 0.33, rr = r + 0.75; steps.push({ x: x + Math.cos(b) * rr, y: y + 0.3 + k * 0.25, z: z + Math.sin(b) * rr, sx: 0.9, sy: 0.1, sz: 0.4, ry: -b }); } } }, 3, 4);
      inst(new THREE.CylinderGeometry(0.82, 1.15, 1, 10), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), bark);
      inst(new THREE.ConeGeometry(1, 1, 9), new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), canopy);
      inst(new THREE.CylinderGeometry(1, 1, 1, 14), std('#8a5f38'), decks); inst(new THREE.CylinderGeometry(1, 1, 1, 8), std('#9a6b40'), huts); inst(new THREE.ConeGeometry(1, 1, 8), std('#5c3a22'), hutRoofs); inst(new THREE.BoxGeometry(1, 1, 1), std('#7a5230'), steps);
      scatter(170, (x, z, y) => { const s = 0.7 + rnd() * 0.7; coll(x, z, 0.6 * s); trunks.push({ x, y: y + 0.9 * s, z, sx: 0.3 * s, sy: 1.8 * s, ry: rnd() * 6 }); const c = leafC[(rnd() * 2) | 0]; for (let j = 0; j < 3; j++) cones.push({ x, y: y + (1.5 + j * 1.0) * s * 1.1, z, sx: (1.5 - j * 0.38) * s, sy: 1.6 * s, ry: rnd() * 6, c }); }, 1.2, 4.5);
      const ferns = []; scatter(260, (x, z, y) => ferns.push({ x, y: y + 0.2, z, sx: 0.5 + rnd() * 0.4, sy: 0.35, ry: rnd() * 6, c: new THREE.Color('#4d9a48').offsetHSL(0, 0, (rnd() - 0.5) * 0.1) }), 0.3, 1.8);
      inst(new THREE.ConeGeometry(1, 1, 5), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), ferns, false);
      scatter(10, (x, z) => { for (let k = 0; k < 3; k++) rock(x + (rnd() - 0.5) * 2, z + (rnd() - 0.5) * 2, 0.6 + rnd() * 0.9); }, 2);
    }

    if (I.id === 'thorn') {
      const spires = [], dc = new THREE.Color('#1c1a22');
      scatter(70, (x, z, y) => { const n = 3 + ((rnd() * 5) | 0); coll(x, z, 1.1); for (let j = 0; j < n; j++) { const h = 2.5 + rnd() * 6.5; spires.push({ x: x + (rnd() - 0.5) * 2.2, y: y + h / 2 - 0.2, z: z + (rnd() - 0.5) * 2.2, sx: 0.28 + rnd() * 0.35, sy: h, rx: (rnd() - 0.5) * 0.25, rz: (rnd() - 0.5) * 0.25, ry: rnd() * 6, c: dc.clone().offsetHSL(0.07 * rnd(), 0, rnd() * 0.06) }); } }, 1.8, 4);
      inst(new THREE.ConeGeometry(1, 1, 6), new THREE.MeshStandardMaterial({ roughness: 0.7, flatShading: true }), spires);
      const dead = [], twigs = []; scatter(60, (x, z, y) => { const s = 0.8 + rnd() * 0.9; coll(x, z, 0.5 * s); dead.push({ x, y: y + 1.6 * s, z, sx: 0.22 * s, sy: 3.4 * s, rz: (rnd() - 0.5) * 0.2, ry: rnd() * 6 }); for (let j = 0; j < 3; j++) twigs.push({ x, y: y + (2 + j * 0.6) * s, z, sx: 0.07 * s, sy: 1.5 * s, rz: (j % 2 ? 1 : -1) * (0.7 + rnd() * 0.5), ry: rnd() * 6 }); }, 1, 3.5);
      inst(new THREE.CylinderGeometry(0.5, 0.9, 1, 6), std('#3a3238'), dead); inst(new THREE.CylinderGeometry(0.5, 1, 1, 5), std('#3a3238'), twigs, false);
      const ponds = [], glowM = new THREE.MeshBasicMaterial({ color: '#b48cff', transparent: true, opacity: 0.55, depthWrite: false });
      scatter(16, (x, z, y) => { const r = 1.4 + rnd() * 1.6; ponds.push({ x, y: y + 0.04, z, sx: r, sy: 0.04, sz: r * (0.7 + rnd() * 0.4), ry: rnd() * 6 }); for (let j = 0; j < 5; j++) pads.push({ x: x + (rnd() - 0.5) * r * 1.3, y: y + 0.08, z: z + (rnd() - 0.5) * r, sx: 0.25 + rnd() * 0.2, sy: 0.03, ry: rnd() * 6, c: new THREE.Color(rnd() < 0.25 ? '#f2d9ff' : '#3f7a4a') });
        const wisp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), glowM); wisp.position.set(x, y + 0.9 + rnd(), z); wisp.userData.bob = rnd() * 6; g.add(wisp); }, 2.5, 3);
      inst(new THREE.CylinderGeometry(1, 1, 1, 14), new THREE.MeshStandardMaterial({ color: '#2f5560', roughness: 0.2, metalness: 0.2 }), ponds, false);
      scatter(10, (x, z) => { for (let k = 0; k < 3; k++) rock(x + (rnd() - 0.5) * 2, z + (rnd() - 0.5) * 2, 0.6 + rnd() * 0.9); }, 2);
    }

    if (I.id === 'lava') {
      const dark = std('#2a2730'), dark2 = std('#3a3540'), glowW = new THREE.MeshStandardMaterial({ color: '#ffb066', emissive: '#ff6a1a', emissiveIntensity: 1.6 });
      { const x = 66, z = -128, y = height(x, z), c = new THREE.Group(); keepOut.push([x, z, 9]); const spire = (px, pz, w, h) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), dark); b.position.set(px, h / 2, pz); const t = new THREE.Mesh(new THREE.ConeGeometry(w * 0.75, h * 0.7, 4), dark2); t.position.set(px, h + h * 0.35, pz); t.rotation.y = Math.PI / 4; c.add(b, t);
          const wv = new THREE.Mesh(new THREE.BoxGeometry(w * 0.3, h * 0.28, 0.06), glowW); wv.position.set(px, h * 0.62, pz + w / 2 + 0.02); const wv2 = wv.clone(); wv2.rotation.y = Math.PI / 2; wv2.position.set(px - w / 2 - 0.02, h * 0.62, pz); c.add(wv, wv2); };
        const hall = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 6), dark); hall.position.y = 2.5; c.add(hall); const gate = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.2, 2), glowW); gate.position.set(-4.56, 1.6, 0); c.add(gate);
        spire(0, 0, 3, 11); spire(-3.6, 2.4, 1.7, 8); spire(-3.6, -2.4, 1.7, 8); spire(3.6, 2.4, 1.7, 9); spire(3.6, -2.4, 1.7, 9); spire(0, 3.2, 1.3, 6.5); spire(0, -3.2, 1.3, 6.5); spire(-1.9, 0, 1.2, 9.5); spire(1.9, 0, 1.2, 9.5);
        for (let k = 0; k < 14; k++) { const a = k / 14 * 6.28, s = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.4 + rnd() * 2.5, 5), dark2); s.position.set(Math.cos(a) * 6.3, 1.2, Math.sin(a) * 4.6); c.add(s); }
        shade(c); c.position.set(x, y - 0.1, z); g.add(c); for (let k = -1; k <= 1; k++) coll(x + k * 3.4, z, 3.6); const l = new THREE.PointLight('#ff7a3a', 40, 30, 2); l.position.set(x - 6, y + 3, z); g.add(l); }
      { const x = 66, z = -160, y = height(x, z) - 1; keepOut.push([x, z, 12]); const cone = add(new THREE.Mesh(new THREE.ConeGeometry(11, 15, 14, 1, true), std('#262224')), x, y + 7.5, z); cone.castShadow = false; add(new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.7, 0.6, 12), new THREE.MeshBasicMaterial({ color: '#ff7a1a', fog: false })), x, y + 14.4, z, false);
        for (let k = 0; k < 6; k++) { const a = rnd() * 6.28, s = add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 11), new THREE.MeshBasicMaterial({ color: '#ff5a14' })), x + Math.cos(a) * 4.4, y + 8, z + Math.sin(a) * 4.4, false); s.rotation.set(0.94, -a + Math.PI / 2, 0, 'YXZ'); }
        const smoke = new THREE.Mesh(new THREE.SphereGeometry(3, 10, 8), new THREE.MeshBasicMaterial({ color: '#3a3436', transparent: true, opacity: 0.6, depthWrite: false })); smoke.position.set(x + 1, y + 18, z); smoke.userData.bob = 1; g.add(smoke); for (let k = 0; k < 8; k++) coll(x + Math.cos(k * 0.785) * 6, z + Math.sin(k * 0.785) * 6, 4.6); }
      scatter(40, (x, z) => { for (let k = 0; k < 3; k++) rock(x + (rnd() - 0.5) * 2.4, z + (rnd() - 0.5) * 2.4, 0.6 + rnd() * 1.2); }, 2, 3.5);
      const emb = [], ec = new THREE.Color('#ff8a3a'); scatter(120, (x, z, y) => emb.push({ x, y: y + 0.5 + rnd() * 3, z, sx: 0.05 + rnd() * 0.05, c: ec }), 0, 0);
      inst(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: '#ffffff' }), emb, false);
    }

    if (I.id === 'desert') {
      const stone = std('#8d8778'), stone2 = std('#6f6a5f');
      { const z = -WORLD_LEN - 9, x = pathX(-WORLD_LEN + 2), y = height(x, z) - 0.4, t = new THREE.Group(); keepOut.push([x, z, 6]); const body = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.4, 17, 12), stone); body.position.y = 8.5; t.add(body);
        const top = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 2.7, 2.2, 12), stone2); top.position.y = 18; t.add(top); const roof = new THREE.Mesh(new THREE.ConeGeometry(3.1, 3.4, 12), std('#4a4650')); roof.position.y = 20.8; t.add(roof);
        for (let k = 0; k < 8; k++) { const a = k / 8 * 6.28, b = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.4, 5), stone2); b.position.set(Math.cos(a) * 3.9, 1.1, Math.sin(a) * 3.9); t.add(b); }
        const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.4, 0.2), new THREE.MeshBasicMaterial({ color: '#1a120c' })); door.position.set(0, 1.2, 3.25); t.add(door);
        for (let k = 0; k < 5; k++) { const w = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.1), new THREE.MeshStandardMaterial({ color: '#ffd98a', emissive: '#ffb84a', emissiveIntensity: 1 })); w.position.set(Math.sin(k * 1.3) * 2.2, 5 + k * 2.6, 2.75 - k * 0.1); t.add(w); }
        shade(t); t.position.set(x, y, z); g.add(t); coll(x, z, 3.6); }
      { const x = -30, z = -222, y = height(x, z); keepOut.push([x, z, 5]); for (let k = 0; k < 9; k++) { const a = k / 9 * 6.28, r = k % 3 ? 2.3 : 0, h = k % 3 ? 3 + rnd() * 2 : 6.5; add(new THREE.Mesh(new THREE.ConeGeometry(0.55, h, 6), std('#4f4a52')), x + Math.cos(a) * r, y + h / 2 - 0.2, z + Math.sin(a) * r); } add(new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.5, 0.5, 12), stone), x, y + 0.1, z); coll(x, z, 3.3); }
      const brush = []; scatter(260, (x, z, y) => brush.push({ x, y: y + 0.15, z, sx: 0.25 + rnd() * 0.3, sy: 0.3 + rnd() * 0.3, ry: rnd() * 6, c: new THREE.Color('#a89a5a').offsetHSL(0, 0, (rnd() - 0.5) * 0.12) }), 0.3, 2);
      inst(new THREE.ConeGeometry(1, 1, 5), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), brush, false);
      scatter(34, (x, z) => { for (let k = 0; k < 3; k++) rock(x + (rnd() - 0.5) * 2.4, z + (rnd() - 0.5) * 2.4, 0.6 + rnd() * 1.1); }, 2, 3.5);
    }

    if (I.biome === 'village' || I.biome === 'redwood' || I.biome === 'thorn') scatter(I.id === 'docks' ? 120 : 520, (x, z, y) => tufts.push({ x, y: y + 0.1, z, sx: 0.12 + rnd() * 0.1, sy: 0.25 + rnd() * 0.25, ry: rnd() * 6, c: gcol[(rnd() * gcol.length) | 0].clone().multiplyScalar(0.8) }), 0.2, 1.8);
    inst(new THREE.CylinderGeometry(0.5, 0.7, 1, 7), new THREE.MeshStandardMaterial({ color: '#6b4a2b', roughness: 1 }), trunks);
    inst(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }), crowns);
    inst(new THREE.ConeGeometry(1, 1.4, 8), new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), cones);
    inst(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true }), rocks);
    inst(new THREE.ConeGeometry(1, 1, 4), new THREE.MeshStandardMaterial({ roughness: 1 }), tufts, false);
    inst(new THREE.CylinderGeometry(1, 1, 1, 9), new THREE.MeshStandardMaterial({ roughness: 0.8 }), pads, false);
    let tris = 0, meshes = 0; g.traverse((m) => { if (m.geometry) { meshes++; const gi = m.geometry.index, n = gi ? gi.count : m.geometry.attributes.position.count; tris += n / 3 * (m.isInstancedMesh ? m.count : 1); } });
    return { group: g, colliders: cols, stats: { meshes, tris: Math.round(tris) } };
  }

  function load(i) { if (loaded.has(i) || i < 0 || i >= ISLES.length) return; const t0 = performance.now(), s = buildIsle(i); scene.add(s.group); colliders.push(...s.colliders); s.stats.ms = Math.round(performance.now() - t0); loaded.set(i, s); built++; onLoad(ISLES[i].id, true); }
  function unload(i) { const s = loaded.get(i); if (!s) return; scene.remove(s.group);
    s.group.traverse((n) => { if (n.geometry) n.geometry.dispose(); const ms = n.material ? (Array.isArray(n.material) ? n.material : [n.material]) : []; for (const m of ms) { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); } if (n.isInstancedMesh) n.dispose(); });
    for (let k = colliders.length - 1; k >= 0; k--) if (colliders[k].sec === i) colliders.splice(k, 1);
    loaded.delete(i); dropped++; onLoad(ISLES[i].id, false); }

  const NEAR = 30, FAR = 44;   // build an island when its shore is within 30 m; destroy it beyond 44 m
  let frame = 0;
  /** call every frame with the leader's position */
  function update(x, z, t = 0) {
    if ((frame++ & 3) === 0 || cur < 0) { const L = landAt(x, z); let here = cur; if (L.d > 0 && L.isle !== cur) here = L.isle; if (cur < 0) here = L.isle;
      if (here !== cur) { const first = cur < 0; cur = here; load(cur); onEnter({ ...ISLES[cur], ...BIOME[ISLES[cur].biome] }, cur, first); }
      let one = false; for (let i = 0; i < ISLES.length; i++) { const d = -isleD(i, x, z); if (i === cur) continue; if (!loaded.has(i)) { if (d < NEAR && !one) { load(i); one = true; } } else if (d > FAR) unload(i); } }
    for (const s of loaded.values()) for (const n of s.group.children) if (n.userData.bob != null) n.position.y += Math.sin(t * 1.3 + n.userData.bob) * 0.004;
  }
  return { update, current: () => cur, section: () => ISLES[Math.max(0, cur)], isLoaded: (id) => [...loaded.keys()].some((i) => ISLES[i].id === id),
    stats: () => ({ current: cur < 0 ? null : ISLES[cur].id, loaded: [...loaded.entries()].sort((a, b) => a[0] - b[0]).map(([i, s]) => ({ id: ISLES[i].id, ...s.stats })), built, dropped }),
    dispose: () => { for (const i of [...loaded.keys()]) unload(i); cur = -1; } };
}

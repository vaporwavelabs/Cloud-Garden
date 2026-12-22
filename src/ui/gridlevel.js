// Grid test level: a flat grey tile floor with modular concrete walls, laid out after Thalrex's "Test level - trim mesh grid"
// picture. One tile is T metres; every wall runs along a grid line and is built from tile-long panels with a post at each end.
// Also holds the level's collision circles and a small grid path-finder so Sprouts, soldiers and foes walk round the walls.
import * as THREE from 'three';

const T = 2, COLS = 18, ROWS = 16, WALL_H = 2, WALL_W = 0.5;
const tx = (i) => (i - COLS / 2) * T, tz = (j) => -4 - (ROWS - j) * T;   // tile corner (i, j) to world; row 0 is the far (north) edge
// walls as [i1, j1, i2, j2] in tile units
const WALLS = [
  [0, 1, 9, 1], [0, 1, 0, 3], [5, 1, 5, 2.5],                                   // long north-west wall with a return and a stub
  [9, 1, 9, 0], [9, 0, 12, 0], [12, 0, 12, 1.5],                                // bracket at the top
  [6, 3, 10, 3], [6, 3, 6, 5], [6, 5, 9, 5], [9, 5, 9, 4.2],                    // long narrow room
  [11, 2, 16, 2], [11, 2, 11, 5], [11, 5, 12.5, 5], [13.5, 5, 16, 5], [16, 2, 16, 5], [14, 3, 15, 3], [14, 3, 14, 3.8],   // top room with an inner corner
  [13, 0.5, 18, 0.5], [18, 0.5, 18, 3], [17, 1.5, 17, 6], [18, 4, 18, 6.5], [18, 7.5, 18, 10],   // north-east wall and the east corridor
  [16, 7, 16, 9], [16, 10.5, 18, 10.5], [18, 10.5, 18, 12.5], [16, 10.5, 16, 11.5],
  [15, 13, 17, 13], [17, 13, 17, 15], [17, 15, 15, 15], [15, 15, 15, 13],       // closed square block
  [0, 4, 5, 4], [0, 4, 0, 6], [3, 4, 3, 5.5],                                   // west walls
  [3, 6.5, 6, 6.5], [4, 6.5, 4, 8], [0, 7.5, 2, 7.5], [0, 7.5, 0, 9],
  [7.5, 6.5, 7.5, 8.5], [6, 8.5, 7.5, 8.5], [9, 9.5, 9, 11],                    // the L and the free-standing slab in the middle
  [2, 10, 2, 13], [2, 10, 3.5, 10], [5, 10, 8, 10], [8, 10, 8, 13], [8, 13, 6, 13],   // south-west room with the floor hatch
  [10, 12, 10, 15.5], [10, 12, 12.5, 12], [12.5, 12, 12.5, 9.5], [12.5, 9.5, 14.5, 9.5], [14.5, 9.5, 14.5, 11.5], [14.5, 12.5, 14.5, 14], [10, 15.5, 13, 15.5],   // south room with a stepped corner
];
export const GRID = { T, COLS, ROWS, LEN: 48, half: 21, x0: tx(0), x1: tx(COLS), z0: tz(ROWS), z1: tz(0),
  walls: WALLS.map(([a, b, c, d]) => [tx(a), tz(b), tx(c), tz(d)]),
  nests: [[tx(12.6), tz(3.6), true], [tx(11.6), tz(14), true], [tx(1.5), tz(5.2), true]], npc: { x: -4, z: -1 },
  swarms: [[tx(10), tz(7.5), 8], [tx(13), tz(3.6), 7], [tx(4.5), tz(11.6), 7], [tx(12), tz(13.8), 8], [tx(8), tz(4), 6], [tx(17.5), tz(8.5), 6]] };   // [x, z, how many]: packs that gather in the rooms

function concrete(size, draw) { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); g.fillStyle = '#8f8d88'; g.fillRect(0, 0, size, size);
  let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 2600; i++) { const v = 120 + r() * 50; g.fillStyle = `rgba(${v},${v},${v - 4},${0.05 + r() * 0.08})`; const w = 2 + r() * 14; g.fillRect(r() * size, r() * size, w, w * (0.4 + r())); }
  draw(g, size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; }

// Path-finding on half-metre cells. solid(x, z, pad) says whether a point is inside or within pad of something solid.
// gate(test, on) shuts or opens the cells test(x, z, pad) covers (a door), and forgets the cached routes.
export function gridNav({ x0, x1, z0, z1, pad = 0.5, solid }) {
  const CS = 0.5, NX0 = x0, NZ0 = z0, NW = Math.ceil((x1 - x0) / CS), NH = Math.ceil((z0 - z1) / CS), block = new Uint8Array(NW * NH), shut = new Uint8Array(NW * NH);
  const cx = (i) => NX0 + (i + 0.5) * CS, cz = (j) => NZ0 - (j + 0.5) * CS, ci = (x) => Math.floor((x - NX0) / CS), cj = (z) => Math.floor((NZ0 - z) / CS);
  for (let j = 0; j < NH; j++) for (let i = 0; i < NW; i++) if (solid(cx(i), cz(j), pad)) block[j * NW + i] = 1;
  const free = (i, j) => i >= 0 && j >= 0 && i < NW && j < NH && !block[j * NW + i] && !shut[j * NW + i];
  const nearFree = (i, j) => { if (free(i, j)) return [i, j]; for (let r = 1; r < 8; r++) for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (Math.max(Math.abs(a), Math.abs(b)) === r && free(i + a, j + b)) return [i + a, j + b]; return null; };
  const clear = (x1, z1, x2, z2) => { const d = Math.hypot(x2 - x1, z2 - z1), n = Math.ceil(d / 0.25); for (let k = 1; k < n; k++) { const t = k / n; if (!free(ci(x1 + (x2 - x1) * t), cj(z1 + (z2 - z1) * t))) return false; } return true; };
  const fields = new Map();
  function field(ti, tj) { const key = tj * NW + ti; let f = fields.get(key); if (f) { fields.delete(key); fields.set(key, f); return f; }
    f = new Int16Array(NW * NH).fill(-1); const q = new Int32Array(NW * NH); let h = 0, t = 0; f[key] = 0; q[t++] = key;
    while (h < t) { const k = q[h++], i = k % NW, j = (k / NW) | 0, d = f[k] + 1;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const ni = i + a, nj = j + b; if (!free(ni, nj)) continue; if (a && b && (!free(i + a, j) || !free(i, j + b))) continue; const nk = nj * NW + ni; if (f[nk] < 0) { f[nk] = d; q[t++] = nk; } } }
    fields.set(key, f); if (fields.size > 24) fields.delete(fields.keys().next().value); return f; }
  // next point to walk to on the way to (gx, gz); last: the goal itself is in clear sight
  function navStep(m, gx, gz) { const px = m.pos ? m.pos.x : m.x, pz = m.pos ? m.pos.z : m.z;
    if (clear(px, pz, gx, gz)) return { x: gx, z: gz, last: true };
    const a = nearFree(ci(px), cj(pz)), b = nearFree(ci(gx), cj(gz)); if (!a || !b) return null; const f = field(b[0], b[1]); let [i, j] = a; if (f[j * NW + i] < 0) return null;
    let best = null; for (let s = 0; s < 14; s++) { let bd = f[j * NW + i], bi = i, bj = j; if (bd === 0) break;
      for (let q2 = -1; q2 <= 1; q2++) for (let p2 = -1; p2 <= 1; p2++) { const ni = i + p2, nj = j + q2; if ((!p2 && !q2) || !free(ni, nj)) continue; if (p2 && q2 && (!free(i + p2, j) || !free(i, j + q2))) continue; const d = f[nj * NW + ni]; if (d >= 0 && d < bd) { bd = d; bi = ni; bj = nj; } }
      if (bi === i && bj === j) break; i = bi; j = bj; if (s > 0 && !clear(px, pz, cx(i), cz(j))) break; best = { x: cx(i), z: cz(j), last: false }; }
    return best; }
  const reach = (x, z, fx, fz) => { const a = nearFree(ci(x), cj(z)), b = nearFree(ci(fx), cj(fz)); return !!(a && b && field(b[0], b[1])[a[1] * NW + a[0]] >= 0); };
  const gate = (test, on) => { for (let j = 0; j < NH; j++) for (let i = 0; i < NW; i++) if (test(cx(i), cz(j), pad)) shut[j * NW + i] = on ? 1 : 0; fields.clear(); };
  return { navStep, clear, reach, blockedAt: (x, z) => !free(ci(x), cj(z)), gate };
}

export function createGridLevel({ scene, colliders }) {
  const g = new THREE.Group(); g.name = 'grid-level';
  // floor: one big plane, one texture tile per grid tile
  const FW = 64, FD = 76, floorTex = concrete(256, (c, n) => { c.strokeStyle = 'rgba(40,40,44,.75)'; c.lineWidth = 3; c.strokeRect(0, 0, n, n); c.strokeStyle = 'rgba(255,255,255,.10)'; c.lineWidth = 1; c.strokeRect(3, 3, n - 6, n - 6); });
  floorTex.repeat.set(FW / T, FD / T); const fg = new THREE.PlaneGeometry(FW, FD); fg.rotateX(-Math.PI / 2);
  const floor = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.92 })); floor.position.set(0, 0, -20); floor.receiveShadow = true; g.add(floor);
  // walls: tile-long panels (instanced) with a trim line top and bottom, and a post at every wall end
  const wallTex = concrete(256, (c, n) => { c.fillStyle = 'rgba(30,30,34,.35)'; c.fillRect(0, 0, n, 10); c.fillRect(0, n - 14, n, 14); c.strokeStyle = 'rgba(40,40,44,.6)'; c.lineWidth = 3; c.strokeRect(0, 0, n, n); c.strokeStyle = 'rgba(214,170,80,.35)'; c.lineWidth = 1; c.strokeRect(5, 14, n - 10, n - 32); });
  const wm = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.88 }), pm = new THREE.MeshStandardMaterial({ color: '#99968f', roughness: 0.85 });
  const panels = [], posts = new Map();
  for (const [x1, z1, x2, z2] of GRID.walls) { const len = Math.hypot(x2 - x1, z2 - z1), ux = (x2 - x1) / len, uz = (z2 - z1) / len, ry = Math.atan2(-uz, ux);
    for (let d = 0; d < len - 1e-6; d += T) { const l = Math.min(T, len - d), m = d + l / 2; panels.push({ x: x1 + ux * m, z: z1 + uz * m, ry, sx: l / T }); }
    for (const [x, z] of [[x1, z1], [x2, z2]]) posts.set(`${x.toFixed(2)},${z.toFixed(2)}`, [x, z]);
    for (let d = 0; d <= len + 1e-6; d += 0.4) colliders.push({ x: x1 + ux * Math.min(d, len), z: z1 + uz * Math.min(d, len), r: 0.34 }); }
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E3 = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
  const pim = new THREE.InstancedMesh(new THREE.BoxGeometry(T, WALL_H, WALL_W), wm, panels.length);
  panels.forEach((p, i) => { Q.setFromEuler(E3.set(0, p.ry, 0)); M4.compose(V.set(p.x, WALL_H / 2, p.z), Q, S.set(p.sx, 1, 1)); pim.setMatrixAt(i, M4); }); pim.castShadow = pim.receiveShadow = true; g.add(pim);
  const pl = [...posts.values()], qim = new THREE.InstancedMesh(new THREE.BoxGeometry(WALL_W + 0.14, WALL_H + 0.08, WALL_W + 0.14), pm, pl.length);
  pl.forEach(([x, z], i) => { M4.makeTranslation(x, (WALL_H + 0.08) / 2, z); qim.setMatrixAt(i, M4); }); qim.castShadow = qim.receiveShadow = true; g.add(qim);
  // the floor hatch in the south-west room
  { const hx = tx(5), hz = tz(11.7), fr = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 2.2), pm), inn = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 1.7), new THREE.MeshStandardMaterial({ color: '#77756f', roughness: 0.9 }));
    fr.position.set(hx, 0.04, hz); inn.position.set(hx, 0.05, hz); fr.receiveShadow = inn.receiveShadow = true; g.add(fr, inn); }
  scene.add(g);

  const segD = (x, z, [x1, z1, x2, z2]) => { const dx = x2 - x1, dz = z2 - z1, t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - x1 - dx * t, z - z1 - dz * t); };
  const nav = gridNav({ x0: -GRID.half - 1, x1: GRID.half + 1, z0: 5, z1: -GRID.LEN, solid: (x, z, pad) => GRID.walls.some((w) => segD(x, z, w) < WALL_W / 2 + pad) });
  return { group: g, ...nav, walls: GRID.walls };
}

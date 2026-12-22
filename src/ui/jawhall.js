// Stripe Jaw Hall: a dev level for testing the Stripe Jaw boss. A tall dark-grey panelled stone hall modelled after Thalrex's
// "Test level - grid walls & floors" picture: 2 m floor tiles with inset borders, two-storey wall modules with a trim band,
// heavy square pillars, steps up to a raised platform at the back, and a side room on each side with a sliding door.
// Everything solid is a rectangle [x0, z0, x1, z1] in metres (x0 < x1, z0 < z1).
import * as THREE from 'three';
import { gridNav } from './gridlevel.js';

const H1 = 3.2, TRIM = 0.4, H = 6.6, PY = 0.9, WT = 0.4;            // lower storey, trim band, full wall height, platform height, half wall thickness
const HX = 14, ZS = 4, ZP = -30, ZN = -42, RX = 20.8;               // hall half width, south end, platform front, north wall, outer side of the side rooms
const wallX = (x, z0, z1) => [x - WT, z0, x + WT, z1], wallZ = (z, x0, x1) => [x0, z - WT, x1, z + WT];
const WALLS = [
  wallX(-HX, -6, ZS), wallX(-HX, ZN, -10), wallX(HX, -20, ZS), wallX(HX, ZN, -24), wallZ(ZN, -HX - WT, HX + WT),      // hall shell with a door gap on each side
  wallZ(-4, -RX, -HX - WT), wallZ(-12, -RX, -HX - WT), wallX(-RX, -12 - WT, -4 + WT),                                   // west room
  wallZ(-18, HX + WT, RX), wallZ(-26, HX + WT, RX), wallX(RX, -26 - WT, -18 + WT),                                      // east room
  [-HX + WT, -17, -11.2, -14], [9.6, -16, HX - WT, -11],                                                                // piers jutting from the side walls
];
const PIL = 0.8;   // half a pillar
const PILLARS = [[-7, -22, 0], [7, -22, 0], [-7, -6, 0], [-4, -31, PY], [4.6, -31, PY], [-9, -38, PY], [0, -38, PY], [9, -38, PY]];   // [x, z, floor height]
const STAIRS = [[-11.5, -8.5], [1, 3.4]], SZ = -27.3;               // x range of each stair; they rise from z = SZ to the platform front
const CHEEKS = STAIRS.flatMap(([a, b]) => [[a - 0.3, ZP, a, SZ], [b, ZP, b + 0.3, SZ]]);
const EDGE = [[-HX + WT, -11.8], [-8.2, 0.7], [3.7, HX - WT]].map(([a, b]) => [a, ZP - 0.15, b, ZP + 0.15]);   // the platform front between the stairs (no way up there)
const DOORS = [{ x: -HX, z0: -10, z1: -6, name: 'west room' }, { x: HX, z0: -24, z1: -20, name: 'east room' }];
const SOLID = [...WALLS, ...PILLARS.map(([x, z]) => [x - PIL, z - PIL, x + PIL, z + PIL]), ...CHEEKS, ...EDGE];
const mid = ([x0, z0, x1, z1]) => (x1 - x0 > z1 - z0 ? [x0, (z0 + z1) / 2, x1, (z0 + z1) / 2] : [(x0 + x1) / 2, z0, (x0 + x1) / 2, z1]);

export const HALL = { T: 2, LEN: 46, half: 21, x0: -RX, x1: RX, z0: ZS, z1: ZN, walls: [...WALLS, ...CHEEKS, ...EDGE].map(mid), nests: [], npc: { x: 4, z: 1 }, swarms: [],
  boss: { home: [0, -17], leash: 40, roam: 9, avoid: [] }, rooms: [[-RX, -12, -HX, -4], [HX, -26, RX, -18]] };

function slab(w, h, base, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, w, h);
  let s = 11; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 2200; i++) { const v = 70 + r() * 60; g.fillStyle = `rgba(${v},${v},${v + 3},${0.04 + r() * 0.07})`; const q = 2 + r() * 16; g.fillRect(r() * w, r() * h, q, q * (0.4 + r())); }
  draw(g, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; }
// an inset panel: dark groove, light top-left bevel
function inset(g, x, y, w, h, fill) { g.fillStyle = 'rgba(18,18,22,.55)'; g.fillRect(x - 4, y - 4, w + 8, h + 8); g.fillStyle = fill; g.fillRect(x, y, w, h); g.strokeStyle = 'rgba(255,255,255,.13)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y); g.lineTo(x + w, y); g.stroke(); g.strokeStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.moveTo(x + w, y); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.stroke(); }

// a little mesh builder: boxes with wall-space uvs (u in modules along the face, v up the face)
function builder() { const p = [], n = [], u = [], ix = []; const quad = (a, b, c, d, nx, ny, nz, uv) => { const k = p.length / 3; p.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) n.push(nx, ny, nz); u.push(...uv); ix.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  return { quad,
    sides(x0, z0, x1, z1, y0, y1, mod, v0 = 0, v1 = 1) { const w = (x1 - x0) / mod, d = (z1 - z0) / mod;
      quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, [0, v0, w, v0, w, v1, 0, v1]); quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1, [0, v0, w, v0, w, v1, 0, v1]);
      quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0, [0, v0, d, v0, d, v1, 0, v1]); quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0, [0, v0, d, v0, d, v1, 0, v1]); },
    top(x0, z0, x1, z1, y, s = 2) { quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], 0, 1, 0, [x0 / s, -z1 / s, x1 / s, -z1 / s, x1 / s, -z0 / s, x0 / s, -z0 / s]); },
    box(x0, z0, x1, z1, y0, y1) { this.sides(x0, z0, x1, z1, y0, y1, 1); this.top(x0, z0, x1, z1, y1); },
    count: () => ix.length,
    mesh(mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m; } }; }

export function createJawHall({ scene, colliders }) {
  const g = new THREE.Group(); g.name = 'jaw-hall';
  // ---- looks ----
  const floorTex = slab(256, 256, '#77787d', (c, n) => { c.fillStyle = 'rgba(20,20,24,.7)'; c.fillRect(0, 0, n, 5); c.fillRect(0, 0, 5, n); c.fillRect(0, n - 5, n, 5); c.fillRect(n - 5, 0, 5, n); inset(c, 22, 22, n - 44, n - 44, 'rgba(110,111,116,.35)'); });
  const wallTex = slab(512, 1024, '#74757a', (c, w, h) => { const y = (m) => h - m / H * h, S = h / H;   // one 4 m module, both storeys; y(m) = pixel row of a height in metres
    c.fillStyle = 'rgba(22,22,26,.5)'; c.fillRect(0, 0, 6, h); c.fillRect(w - 6, 0, 6, h);                       // module joints
    inset(c, 34, y(1.15), w - 68, 0.75 * S, '#66676c');                                                           // low panel
    inset(c, 34, y(2.75), w / 2 - 46, 1.4 * S, '#7b7c81'); inset(c, w / 2 + 12, y(2.75), w / 2 - 46, 1.4 * S, '#6e6f74');   // two mid panels
    c.fillStyle = '#a58a63'; c.fillRect(20, y(H1 - 0.02), w - 40, 0.28 * S); c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(20, y(H1 - 0.02) + 0.28 * S - 3, w - 40, 3);   // tan strip under the trim band
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) inset(c, 40 + i * (w / 2 - 14), y(H - 0.35 - j * 1.3), w / 2 - 66, 1.1 * S, '#55565b'); });   // upper storey: four dark window panels
  const pilTex = slab(256, 1024, '#6c6d72', (c, w, h) => { const y = (m) => h - m / H * h, S = h / H; c.fillStyle = 'rgba(20,20,24,.45)'; c.fillRect(0, 0, 8, h); c.fillRect(w - 8, 0, 8, h);
    inset(c, 40, y(2.9), w - 80, 2.0 * S, '#636469'); inset(c, 40, y(H - 0.3), w - 80, 2.5 * S, '#5d5e63'); });
  const M = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o });
  const floorM = M({ map: floorTex }), wallM = M({ map: wallTex }), pilM = M({ map: pilTex }), trimM = M({ color: '#5f6065', roughness: 0.82 }), darkM = M({ color: '#3a3b40' });
  const FW = 64, FD = 72, fg = new THREE.PlaneGeometry(FW, FD); fg.rotateX(-Math.PI / 2); { const uv = fg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * FW / 2, uv.getY(i) * FD / 2); }
  const floor = new THREE.Mesh(fg, floorM); floor.position.set(0, 0, -20); floor.receiveShadow = true; g.add(floor);
  const WB = builder(), PB = builder(), TB = builder(), FB = builder(), DB = builder();
  // Anything tall that can stand between the camera (south, looking north) and the leader is its own piece, so it can turn to glass
  const ghost = (m) => { const c = m.clone(); c.transparent = true; c.opacity = 0.16; c.depthWrite = false; return c; }, GM = new Map([[wallM, ghost(wallM)], [pilM, ghost(pilM)], [trimM, ghost(trimM)], [darkM, ghost(darkM)]]);
  const hiders = [], FRONT = new Set([5, 8, 11, 12]);   // the south wall of each side room and the two piers
  const wallInto = (W, P, T, D, [x0, z0, x1, z1]) => { W.sides(x0, z0, x1, z1, 0, H, 4); D.top(x0, z0, x1, z1, H);
    T.box(x0 - 0.1, z0 - 0.1, x1 + 0.1, z1 + 0.1, 0, 0.32); T.box(x0 - 0.14, z0 - 0.14, x1 + 0.14, z1 + 0.14, H1 + 0.26, H1 + 0.26 + TRIM); T.box(x0 - 0.1, z0 - 0.1, x1 + 0.1, z1 + 0.1, H - 0.25, H + 0.04); };
  const pillarInto = (W, P, T, D, [x, z, y]) => { P.sides(x - PIL, z - PIL, x + PIL, z + PIL, y, H, PIL * 2); T.box(x - PIL - 0.22, z - PIL - 0.22, x + PIL + 0.22, z + PIL + 0.22, y, y + 0.5); T.box(x - PIL - 0.12, z - PIL - 0.12, x + PIL + 0.12, z + PIL + 0.12, y + 0.5, y + 0.72);
    T.box(x - PIL - 0.14, z - PIL - 0.14, x + PIL + 0.14, z + PIL + 0.14, H1 + 0.26, H1 + 0.26 + TRIM); T.box(x - PIL - 0.1, z - PIL - 0.1, x + PIL + 0.1, z + PIL + 0.1, H - 0.25, H + 0.04); };
  const piece = (fill, arg, rect) => { const W = builder(), P = builder(), T = builder(), D = builder(); fill(W, P, T, D, arg); const ms = [[W, wallM], [P, pilM], [T, trimM], [D, darkM]].filter(([q]) => q.count()).map(([q, m]) => { const me = q.mesh(m); me.userData.solid = m; g.add(me); return me; }); hiders.push({ rect, ms, on: false }); };
  WALLS.forEach((R, i) => (FRONT.has(i) ? piece(wallInto, R, R) : wallInto(WB, PB, TB, DB, R)));
  for (const p of PILLARS) piece(pillarInto, p, [p[0] - PIL, p[1] - PIL, p[0] + PIL, p[1] + PIL]);
  // raised platform, its steps and their cheek walls
  FB.top(-HX + WT, ZN + WT, HX - WT, ZP, PY); TB.sides(-HX + WT, ZP - 0.3, HX - WT, ZP, 0, PY, 1); TB.box(-HX + WT, ZP, HX - WT, ZP + 0.12, PY - 0.2, PY + 0.02);
  for (const [a, b] of STAIRS) { const n = 6, d = (SZ - ZP) / n; for (let i = 0; i < n; i++) TB.box(a, ZP + i * d, b, ZP + (i + 1) * d, 0, PY * (n - i) / n); }
  for (const [x0, z0, x1, z1] of CHEEKS) { TB.box(x0, z0, x1, z1 - 0.9, 0, PY + 0.25); TB.box(x0, z1 - 0.9, x1, z1, 0, 0.55); }
  g.add(WB.mesh(wallM), PB.mesh(pilM), TB.mesh(trimM), FB.mesh(floorM), DB.mesh(darkM));
  // tan and coloured inset panels, as in the picture (blue left, red and yellow at the back, green right)
  const plate = (x, y, z, w, h, face, col, glow) => { const m = new THREE.Mesh(new THREE.BoxGeometry(face === 'x' ? 0.08 : w, h, face === 'x' ? w : 0.08), M({ color: col, roughness: 0.7, emissive: glow ? col : '#000000', emissiveIntensity: glow ? 0.35 : 0 })); m.position.set(x, y, z); g.add(m); };
  plate(-11.16, 1.9, -15.5, 1.5, 1.3, 'x', '#a88d66'); plate(-12.4, 1.0, -13.96, 0.55, 1.1, 'z', '#3f7fd0', true);
  plate(11.6, 1.9, -10.96, 2.0, 2.0, 'z', '#a88d66'); plate(9.56, 1.0, -12, 0.5, 1.0, 'x', '#3fae52', true);
  plate(-6, PY + 1.6, ZN + WT + 0.04, 0.5, 1.0, 'z', '#c8362e', true); plate(6, PY + 1.6, ZN + WT + 0.04, 0.5, 1.0, 'z', '#d6a51e', true); plate(0, PY + 1.9, ZN + WT + 0.04, 2.0, 2.0, 'z', '#a88d66');
  plate(HX - WT - 0.04, 1.9, -4, 2.0, 2.0, 'x', '#a88d66'); plate(-HX + WT + 0.04, 1.9, -24, 2.0, 2.0, 'x', '#a88d66');
  // the wall lamp in the west room
  { const lx = -RX + WT + 0.12, lz = -8, box = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.32), M({ color: '#ffe2a6', emissive: '#ffc873', emissiveIntensity: 2.2 })); box.position.set(lx, 2.2, lz); g.add(box);
    const pl = new THREE.PointLight('#ffc27a', 26, 13, 2); pl.position.set(lx + 0.5, 2.3, lz); g.add(pl); }
  scene.add(g);

  // ---- collision and path-finding ----
  const ring = ([x0, z0, x1, z1]) => { const out = []; if (Math.min(x1 - x0, z1 - z0) <= 0.9) { const [a, b, c, d] = mid([x0, z0, x1, z1]), len = Math.hypot(c - a, d - b), r = Math.min(x1 - x0, z1 - z0) / 2 + 0.06; for (let t = 0; t <= len + 1e-6; t += 0.4) { const k = Math.min(t, len) / (len || 1); out.push({ x: a + (c - a) * k, z: b + (d - b) * k, r }); } return out; }
    const r = 0.4, a = x0 + r, b = z0 + r, c = x1 - r, d = z1 - r; for (let x = a; x <= c + 1e-6; x += 0.4) out.push({ x, z: b, r: r + 0.04 }, { x, z: d, r: r + 0.04 }); for (let z = b; z <= d + 1e-6; z += 0.4) out.push({ x: a, z, r: r + 0.04 }, { x: c, z, r: r + 0.04 }); return out; };
  for (const R of SOLID) colliders.push(...ring(R));
  const near = (x, z, [x0, z0, x1, z1], pad) => x > x0 - pad && x < x1 + pad && z > z0 - pad && z < z1 + pad;
  const solid = (x, z, pad) => SOLID.some((R) => near(x, z, R, pad));
  const B = { x0: -HALL.half - 1, x1: HALL.half + 1, z0: 5, z1: -HALL.LEN };
  const nav = gridNav({ ...B, pad: 0.45, solid }), bossNav = gridNav({ ...B, pad: 1.45, solid });   // Stripe Jaw is wide: it needs its own, roomier map

  // ---- sliding doors ----
  const doorM = M({ color: '#6b5a44', roughness: 0.75 }), doors = DOORS.map((D) => { const len = D.z1 - D.z0, rect = [D.x - 0.25, D.z0, D.x + 0.25, D.z1], grp = new THREE.Group();
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.3, len), doorM); leaf.position.y = 1.65; leaf.castShadow = leaf.receiveShadow = true; grp.add(leaf);
    for (const dz of [-len / 4, len / 4]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.46, 2.3, len / 2 - 0.5), M({ color: '#57493a' })); p.position.set(0, 1.6, dz); grp.add(p); }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, len), M({ color: '#d6a51e', emissive: '#d6a51e', emissiveIntensity: 0.3 })); bar.position.y = 3.1; grp.add(bar);
    grp.position.set(D.x, 0, (D.z0 + D.z1) / 2); g.add(grp);
    const cs = ring(rect); cs.forEach((c) => { c.hx = c.x; c.x = 1e6; }); colliders.push(...cs);
    const d = { ...D, zc: (D.z0 + D.z1) / 2, shut: false, k: 0, grp, len, set(on) { d.shut = !!on; cs.forEach((c) => { c.x = d.shut ? c.hx : 1e6; }); const t = (x, z, pad) => near(x, z, rect, pad); nav.gate(t, d.shut); bossNav.gate(t, d.shut); } };
    return d; });
  // the door slides north into the wall when it opens
  const update = (dt, at) => { if (at) for (const h of hiders) { const [x0, z0, x1] = h.rect, on = at.x > x0 - 2.2 && at.x < x1 + 2.2 && at.z < z0 + 0.3 && at.z > z0 - 9; if (on !== h.on) { h.on = on; for (const m of h.ms) { m.material = on ? GM.get(m.userData.solid) : m.userData.solid; m.castShadow = !on; } } }
    for (const d of doors) { d.k += ((d.shut ? 1 : 0) - d.k) * Math.min(1, dt * 7); d.grp.position.z = d.zc - (1 - d.k) * (d.len - 0.15); } };
  update(1);
  const doorNear = (x, z, r = 3.6) => { let best = null, bd = r; for (const d of doors) { const q = Math.hypot(x - d.x, z - Math.max(d.z0, Math.min(d.z1, z))); if (q < bd) { bd = q; best = d; } } return best; };

  const heightAt = (x, z) => { if (z <= ZP) return z > ZN ? PY : 0; if (z < SZ) for (const [a, b] of STAIRS) if (x >= a && x <= b) return PY * (SZ - z) / (SZ - ZP); return 0; };
  return { group: g, ...nav, bossNav, walls: HALL.walls, doors, doorNear, update, heightAt };
}

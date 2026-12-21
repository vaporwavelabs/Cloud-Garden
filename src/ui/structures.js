// Structures: buildings Sprouts can walk around, under and on top of (Thalrex, 2026-12-20).
//
// The Blue House, from Thalrex's finished render and collision wireframes:
//  - a two-storey blue house on a cobblestone plaza. The ground floor is open at the front behind four pillars; its back
//    and sides are walls. Above it a deck covers the whole footprint; on the deck an L-shaped upper room (windows,
//    doorways, wall lamps) and two balconies with railings at the front. Blue neon strips run under the deck edge.
//  - Collision as in the wireframes: red (walls, pillars, the upper room's walls) blocks; green (the plaza, the floor
//    under the deck, the deck itself) is walkable; orange (railings) keeps Sprouts on the deck.
//  - The wireframes show no way up, so a wooden stair runs up the right side to a gap in the railing.
// Coordinates: the house is built in its own frame (x right, z to the open front, y up), then turned and placed.
import * as THREE from 'three';

const H = 2.5;                       // deck height above the plaza
const DECK = { x0: -6, x1: 6, z0: -4.4, z1: 4.6 };
const STAIR = { x0: 6, x1: 10, z0: 2.8, z1: 4.2 };
const PLAZA = { x0: -6.8, x1: 12.4, z0: -5, z1: 7.2 };
const ROOM = [{ x0: -5.4, x1: 5.4, z0: -4.1, z1: -1.4 }, { x0: -5.4, x1: 0.8, z0: -1.4, z1: 1.3 }];   // the upper room's floor plan (L)

function canvasTex(w, h, draw, rep = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function rand(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/** worn blue plaster with cracks and chipped edges */
function plasterTex() {
  return canvasTex(256, 256, (g, w, h) => { const r = rand(7);
    g.fillStyle = '#3f6fae'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const v = r(); g.fillStyle = v < 0.5 ? `rgba(20,40,80,${r() * 0.12})` : `rgba(160,200,255,${r() * 0.1})`; g.fillRect(r() * w, r() * h, 2 + r() * 10, 2 + r() * 10); }
    g.strokeStyle = 'rgba(20,30,60,.45)'; g.lineWidth = 1; for (let i = 0; i < 14; i++) { let x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 30; y += r() * 18; g.lineTo(x, y); } g.stroke(); }
    for (let i = 0; i < 18; i++) { g.fillStyle = 'rgba(190,195,205,.55)'; const x = r() * w, y = r() * h; g.beginPath(); g.ellipse(x, y, 2 + r() * 7, 1 + r() * 4, r() * 3, 0, 6.28); g.fill(); }
  });
}
/** irregular cobblestones */
function cobbleTex() {
  return canvasTex(512, 512, (g, w, h) => { const r = rand(11);
    g.fillStyle = '#4a4540'; g.fillRect(0, 0, w, h);
    const rows = 9; for (let j = 0; j < rows; j++) { let x = -r() * 40; const y = j * h / rows; while (x < w) { const sw = 36 + r() * 46, sh = h / rows - 5, l = 120 + r() * 60, tint = r();
      g.fillStyle = `rgb(${l + tint * 18},${l + 4},${l - 6 + tint * 4})`; g.beginPath(); const rr = 7; g.roundRect ? g.roundRect(x + 2, y + 2, sw - 4, sh, rr) : g.rect(x + 2, y + 2, sw - 4, sh); g.fill();
      g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(x + 4, y + sh - 4, sw - 8, 4); g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x + 4, y + 3, sw - 8, 3);
      if (r() < 0.3) { g.strokeStyle = 'rgba(30,25,20,.5)'; g.beginPath(); g.moveTo(x + r() * sw, y + 3); g.lineTo(x + r() * sw, y + sh); g.stroke(); } x += sw; } }
  }, [3, 3]);
}
function woodTex() {
  return canvasTex(128, 128, (g, w, h) => { const r = rand(3); g.fillStyle = '#4b4448'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(${r() < 0.5 ? '20,15,20' : '120,110,115'},${r() * 0.25})`; g.beginPath(); const y = r() * h; g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 6, w * 0.6, y + (r() - 0.5) * 6, w, y); g.stroke(); } });
}

/**
 * Build the Blue House.
 * o: { scene, x, z, rot, baseHeight(x,z) }   baseHeight is the terrain before the plaza flattens it.
 * Returns the house: { group, y0, toLocal, toWorld, groundAt, groundColliders, ... } and the walking helpers.
 */
export function createBlueHouse(o) {
  const cos = Math.cos(o.rot), sin = Math.sin(o.rot);
  const toWorld = (lx, lz) => ({ x: o.x + lx * cos + lz * sin, z: o.z - lx * sin + lz * cos });
  const toLocal = (wx, wz) => { const dx = wx - o.x, dz = wz - o.z; return { x: dx * cos - dz * sin, z: dx * sin + dz * cos }; };
  // the plaza sits level, a touch above the highest ground under it
  let y0 = -1e9; for (let lx = PLAZA.x0; lx <= PLAZA.x1; lx += 1) for (let lz = PLAZA.z0; lz <= PLAZA.z1; lz += 1) { const w = toWorld(lx, lz); y0 = Math.max(y0, o.baseHeight(w.x, w.z)); }
  y0 += 0.08;
  const PAD = 2.2;   // ground blends back to the terrain over this distance
  function groundAt(wx, wz, h) {
    const l = toLocal(wx, wz), dx = Math.max(PLAZA.x0 - l.x, 0, l.x - PLAZA.x1), dz = Math.max(PLAZA.z0 - l.z, 0, l.z - PLAZA.z1), d = Math.hypot(dx, dz);
    if (d >= PAD) return h; if (d <= 0) return y0 + 0.12; const k = d / PAD, s = k * k * (3 - 2 * k); return (y0 + 0.1) * (1 - s) + h * s;
  }
  const inPlaza = (wx, wz, pad = 0) => { const l = toLocal(wx, wz); return l.x > PLAZA.x0 - pad && l.x < PLAZA.x1 + pad && l.z > PLAZA.z0 - pad && l.z < PLAZA.z1 + pad; };
  return { toWorld, toLocal, y0, groundAt, inPlaza, build: () => build(o, toWorld, toLocal, y0) };
}

function build(o, toWorld, toLocal, y0) {
  const g = new THREE.Group(); g.position.set(o.x, y0, o.z); g.rotation.y = o.rot; g.name = 'BlueHouse';
  const plaster = plasterTex(), cobble = cobbleTex(), wood = woodTex();
  const M = {
    wall: new THREE.MeshStandardMaterial({ map: plaster, roughness: 0.85 }),
    trim: new THREE.MeshStandardMaterial({ color: '#2f5592', roughness: 0.7 }),
    edge: new THREE.MeshStandardMaterial({ color: '#8a96a8', roughness: 0.8 }),
    deck: new THREE.MeshStandardMaterial({ color: '#7d8796', roughness: 0.9, map: cobble }),
    cobble: new THREE.MeshStandardMaterial({ map: cobble, roughness: 0.95 }),
    rail: new THREE.MeshStandardMaterial({ map: wood, color: '#8d8790', roughness: 0.8 }),
    glass: new THREE.MeshStandardMaterial({ color: '#0d1a2e', roughness: 0.15, metalness: 0.3, emissive: '#10254a', emissiveIntensity: 0.5 }),
    dark: new THREE.MeshStandardMaterial({ color: '#141a26', roughness: 1 }),
    door: new THREE.MeshStandardMaterial({ color: '#3a4f7a', roughness: 0.8 }),
    neon: new THREE.MeshBasicMaterial({ color: '#7ad7ff' }),
    lamp: new THREE.MeshStandardMaterial({ color: '#e8f6ff', emissive: '#7fd3ff', emissiveIntensity: 2.2 }),
    metal: new THREE.MeshStandardMaterial({ color: '#59606e', roughness: 0.5, metalness: 0.6 }),
    stair: new THREE.MeshStandardMaterial({ map: wood, color: '#9a8a7a', roughness: 0.85 }),
  };
  let cur = g; const up = new THREE.Group(); g.add(up);
  const box = (w, h, d, m, x, y, z, parent = cur) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = true; b.receiveShadow = true; parent.add(b); return b; };
  const segs = { ground: [], upper: [] };   // blocking line segments in house space: [x0,z0,x1,z1]
  const glow = [];

  // ---- plaza: cobbles with a thin kerb, and a front step out to the path
  { const pw = PLAZA.x1 - PLAZA.x0, pd = PLAZA.z1 - PLAZA.z0; const p = box(pw, 0.3, pd, M.cobble, (PLAZA.x0 + PLAZA.x1) / 2, -0.02, (PLAZA.z0 + PLAZA.z1) / 2); p.castShadow = false;
    p.material = M.cobble.clone(); p.material.map = cobble.clone(); p.material.map.needsUpdate = true; p.material.map.repeat.set(pw / 3.2, pd / 3.2);
    for (const [x, z, w, d] of [[(PLAZA.x0 + PLAZA.x1) / 2, PLAZA.z1, pw, 0.18], [(PLAZA.x0 + PLAZA.x1) / 2, PLAZA.z0, pw, 0.18], [PLAZA.x0, (PLAZA.z0 + PLAZA.z1) / 2, 0.18, pd], [PLAZA.x1, (PLAZA.z0 + PLAZA.z1) / 2, 0.18, pd]]) box(w, 0.3, d, M.edge, x, 0, z);
    // drain grates like the render
    for (const [x, z] of [[-3.5, 5.8], [3.2, 6.2]]) for (let i = 0; i < 6; i++) box(0.08, 0.05, 0.7, M.dark, x + i * 0.18, 0.11, z); }

  // ---- walls with openings: a wall along x (at z) or along z (at x); holes: [a, b, bottom, top, kind]
  function wall(axis, at, a0, a1, yb, h, holes = [], thick = 0.24, list = null) {
    const L = a1 - a0, place = (a, b, y1, y2, m = M.wall) => { if (b - a < 0.01 || y2 - y1 < 0.01) return; const mid = (a + b) / 2, len = b - a, hh = y2 - y1;
      const w = axis === 'x' ? box(len, hh, thick, m, mid, yb + y1 + hh / 2, at) : box(thick, hh, len, m, at, yb + y1 + hh / 2, mid);
      const tex = m.map; if (tex) { w.material = m.clone(); w.material.map = tex.clone(); w.material.map.needsUpdate = true; w.material.map.repeat.set(len / 2.4, hh / 2.4); } };
    const hs = [...holes].sort((p, q) => p[0] - q[0]); let a = a0;
    for (const [h0, h1, b0, b1, kind] of hs) { place(a, h0, 0, h); place(h0, h1, 0, b0); place(h0, h1, b1, h); a = h1;
      // frames and glass / doors
      const mid = (h0 + h1) / 2, len = h1 - h0, hh = b1 - b0, fy = yb + b0 + hh / 2, out = thick / 2 + 0.03;
      const fr = (w, hgt, dx, dy) => axis === 'x' ? box(w, hgt, thick + 0.1, M.trim, mid + dx, fy + dy, at) : box(thick + 0.1, hgt, w, M.trim, at, fy + dy, mid + dx);
      fr(len + 0.16, 0.09, 0, hh / 2); if (kind !== 'door') fr(len + 0.2, 0.1, 0, -hh / 2); fr(0.09, hh, -len / 2, 0); fr(0.09, hh, len / 2, 0);
      if (kind === 'window') { const gl = axis === 'x' ? box(len, hh, 0.04, M.glass, mid, fy, at) : box(0.04, hh, len, M.glass, at, fy, mid); gl.castShadow = false;
        const panes = Math.max(1, Math.round(len / 0.55)); for (let i = 1; i < panes; i++) { const px = -len / 2 + i * len / panes; axis === 'x' ? box(0.05, hh, thick + 0.06, M.trim, mid + px, fy, at) : box(thick + 0.06, hh, 0.05, M.trim, at, fy, mid + px); } }
      void out; }
    place(a, a1, 0, h);
    // collision: windows block, doorways don't
    if (list) { let s = a0; for (const [h0, h1, , , kind] of hs) { if (kind === 'door') { if (h0 > s) list.push(axis === 'x' ? [s, at, h0, at] : [at, s, at, h0]); s = h1; } } if (a1 > s) list.push(axis === 'x' ? [s, at, a1, at] : [at, s, at, a1]); }
    void L;
  }

  // ---- ground floor: closed back and left, right wall on the back half, a door and window inside; open front behind pillars
  const GH = H - 0.15;
  wall('x', -4.1, -5.6, 5.6, 0, GH, [[2.3, 3.3, 0, 1.9, 'door']], 0.26, null);                               // back (its door leads nowhere yet: blocks)
  segs.ground.push([-5.6, -4.1, 5.6, -4.1]);
  wall('z', -5.6, -4.1, 4.4, 0, GH, [[-0.6, 1.0, 0.8, 1.8, 'window']], 0.26, segs.ground);                    // left, with a window
  wall('z', 5.6, -4.1, 0.6, 0, GH, [[-3.2, -2.0, 0.7, 1.7, 'window']], 0.26, segs.ground);                   // right, back half
  wall('x', -1.6, -5.6, -2.6, 0, GH, [], 0.2, segs.ground);                                                    // a short inner wall
  for (const [x, z] of [[-2.6, 4.2], [0.3, 4.2], [3.0, 4.2], [5.6, 4.2], [5.6, 1.6]]) {                       // pillars with caps
    box(0.5, GH, 0.5, M.wall, x, GH / 2, z); box(0.66, 0.16, 0.66, M.trim, x, GH - 0.08, z); box(0.66, 0.14, 0.66, M.trim, x, 0.07, z);
    segs.ground.push([x - 0.25, z, x + 0.25, z], [x, z - 0.25, x, z + 0.25]); }
  // wall lamp inside and a pipe like the render
  box(0.06, 1.6, 0.06, M.metal, 4.9, 1.3, -3.95);

  // ---- everything from the deck up hides when the leader walks under it (a cutaway), so they stay in view
  cur = up;
  // ---- the deck: slab, trim band, neon strips under the front edge
  { const w = DECK.x1 - DECK.x0, d = DECK.z1 - DECK.z0, cx = (DECK.x0 + DECK.x1) / 2, cz = (DECK.z0 + DECK.z1) / 2;
    const slab = box(w, 0.3, d, M.deck, cx, H - 0.15, cz); slab.material = M.deck.clone(); slab.material.map = cobble.clone(); slab.material.map.needsUpdate = true; slab.material.map.repeat.set(w / 3.4, d / 3.4);
    box(w + 0.2, 0.16, 0.22, M.trim, cx, H - 0.28, DECK.z1 + 0.02); box(0.22, 0.16, d + 0.2, M.trim, DECK.x0 - 0.02, H - 0.28, cz); box(0.22, 0.16, d + 0.2, M.trim, DECK.x1 + 0.02, H - 0.28, cz);
    for (const [a, b] of [[-5.3, -0.6], [1.4, 5.3]]) { const n = box(b - a, 0.06, 0.06, M.neon, (a + b) / 2, H - 0.4, DECK.z1 + 0.14); n.castShadow = false; glow.push(n); } }

  // ---- upper room: L-shaped, windows and lamps on the front, doorways onto the deck
  const UH = 2.3, yb = H;
  wall('x', -4.1, -5.4, 5.4, yb, UH, [[-3.6, -2.0, 0.9, 1.9, 'window']], 0.24, segs.upper);                   // back
  wall('z', -5.4, -4.1, 1.3, yb, UH, [[-2.4, -1.0, 0.9, 1.8, 'window']], 0.24, segs.upper);                   // left
  wall('x', 1.3, -5.4, 0.8, yb, UH, [[-4.6, -3.3, 0.8, 1.9, 'window'], [-2.6, -0.7, 0.7, 1.95, 'window']], 0.24, segs.upper);   // front of the left room
  wall('z', 0.8, -1.4, 1.3, yb, UH, [], 0.24, segs.upper);                                                     // right end of the left room
  wall('x', -1.4, 0.8, 5.4, yb, UH, [[1.4, 2.4, 0, 2.0, 'door'], [3.6, 4.6, 0, 2.0, 'door']], 0.24, segs.upper);   // front of the back room: two doorways
  wall('z', 5.4, -4.1, -1.4, yb, UH, [], 0.24, segs.upper);                                                    // right
  // a dark panel under the big front window (like the render's boarded lower half)
  box(1.7, 0.75, 0.06, M.door, -1.65, yb + 0.4, 1.44);
  // roof: flat with a cornice and a raised hatch
  const roof = new THREE.Group(); up.add(roof);
  { const rt = yb + UH; box(10.9, 0.18, 2.9, M.trim, 0, rt + 0.09, -2.75, roof); box(6.4, 0.18, 2.8, M.trim, -2.3, rt + 0.09, -0.05, roof);
    box(11.2, 0.1, 3.2, M.edge, 0, rt + 0.22, -2.75, roof); box(6.7, 0.1, 3.0, M.edge, -2.3, rt + 0.22, -0.05, roof);
    // pitched slate roofs (hip roofs) over both wings of the L, meeting in a valley; a chimney on the back wing
    const slate = new THREE.MeshStandardMaterial({ color: 0x3f4f6e, roughness: 0.85, flatShading: true, side: THREE.DoubleSide });
    const hip = (x0, x1, z0, z1, y, ov = 0.35) => { x0 -= ov; x1 += ov; z0 -= ov; z1 += ov; const w = x1 - x0, d = z1 - z0, h = Math.min(w, d) * 0.42, xc = (x0 + x1) / 2, zc = (z0 + z1) / 2; let r0, r1;
      if (w >= d) { r0 = [x0 + d / 2, y + h, zc]; r1 = [x1 - d / 2, y + h, zc]; } else { r0 = [xc, y + h, z0 + w / 2]; r1 = [xc, y + h, z1 - w / 2]; }
      const A = [x0, y, z0], B = [x1, y, z0], C = [x1, y, z1], D = [x0, y, z1], v = [];
      const tri = (p, q, r) => v.push(...p, ...q, ...r);
      if (w >= d) { tri(D, C, r1); tri(D, r1, r0); tri(B, A, r0); tri(B, r0, r1); tri(A, D, r0); tri(C, B, r1); }
      else { tri(A, D, r1); tri(A, r1, r0); tri(C, B, r0); tri(C, r0, r1); tri(B, A, r0); tri(D, C, r1); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, slate); m.castShadow = true; m.receiveShadow = true; roof.add(m);
      // ridge cap
      const rl = Math.hypot(r1[0] - r0[0], r1[2] - r0[2]); if (rl > 0.05) { const cap = box(w >= d ? rl + 0.2 : 0.16, 0.1, w >= d ? 0.16 : rl + 0.2, M.trim, (r0[0] + r1[0]) / 2, y + h + 0.02, (r0[2] + r1[2]) / 2, roof); cap.castShadow = false; } };
    hip(-5.4, 5.4, -4.1, -1.4, rt + 0.27); hip(-5.4, 0.8, -1.4, 1.3, rt + 0.27);
    box(0.6, 1.5, 0.6, M.wall, 3.4, rt + 1.2, -3.0, roof); box(0.75, 0.12, 0.75, M.trim, 3.4, rt + 1.98, -3.0, roof); }
  // floor inside the upper room (so the room isn't hollow from above when the roof hides)
  // lamps: bracket, glowing globe, a halo sprite
  const halo = new THREE.SpriteMaterial({ map: canvasTex(64, 64, (c, w, h) => { const gr = c.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(160,220,255,.95)'); gr.addColorStop(1, 'rgba(60,140,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  for (const [x, z, face] of [[-4.95, 1.43, 1], [-2.7, 1.43, 1], [0.35, 1.43, 1], [3.0, -1.27, 1]]) {
    const b = box(0.06, 0.06, 0.3, M.metal, x, yb + 1.95, z + face * 0.15); void b; box(0.05, 0.45, 0.05, M.metal, x, yb + 1.75, z + face * 0.05);
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), M.lamp); globe.scale.y = 1.3; globe.position.set(x, yb + 2.05, z + face * 0.3); up.add(globe);
    const s = new THREE.Sprite(halo); s.position.copy(globe.position); s.scale.setScalar(1.3); up.add(s); glow.push(globe); }
  // under-deck lamp in the passage
  { const s = new THREE.Sprite(halo); s.position.set(1.5, H - 0.5, 0.5); s.scale.setScalar(2.4); s.material = halo.clone(); s.material.opacity = 0.5; g.add(s); }

  // ---- railings (orange in the wireframe): two front balconies, left and right edges, with a gap to the stair
  function railing(ax, at, a0, a1) {
    const len = a1 - a0, n = Math.max(2, Math.round(len / 0.42)), top = H + 0.75;
    for (let i = 0; i <= n; i++) { const a = a0 + i * len / n; const px = ax === 'x' ? a : at, pz = ax === 'x' ? at : a;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.68, 6), M.rail); p.position.set(px, H + 0.36, pz); p.castShadow = true; up.add(p);
      const k = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 5), M.rail); k.position.set(px, H + 0.42, pz); up.add(k); }
    ax === 'x' ? box(len + 0.1, 0.08, 0.14, M.rail, (a0 + a1) / 2, top, at) : box(0.14, 0.08, len + 0.1, M.rail, at, top, (a0 + a1) / 2);
    ax === 'x' ? box(len, 0.05, 0.08, M.rail, (a0 + a1) / 2, H + 0.08, at) : box(0.08, 0.05, len, M.rail, at, H + 0.08, (a0 + a1) / 2);
  }
  railing('x', DECK.z1 - 0.12, DECK.x0 + 0.1, DECK.x1 - 0.1);
  railing('z', DECK.x0 + 0.12, 1.4, DECK.z1 - 0.1);
  railing('z', DECK.x1 - 0.12, -1.3, STAIR.z0 - 0.05);
  railing('z', DECK.x1 - 0.12, STAIR.z1 + 0.05, DECK.z1 - 0.1);

  cur = g;   // the stair stays visible
  // ---- the stair up the right side: treads on two stringers, handrails
  { const steps = 12, run = STAIR.x1 - STAIR.x0, w = STAIR.z1 - STAIR.z0, cz = (STAIR.z0 + STAIR.z1) / 2;
    for (let i = 0; i < steps; i++) { const t = (i + 0.5) / steps, x = STAIR.x1 - t * run, y = t * H; box(run / steps + 0.04, 0.09, w, M.stair, x, y - 0.03, cz); box(run / steps, Math.max(0.05, y), 0.08, M.stair, x, y / 2 - 0.04, STAIR.z0 + 0.04).visible = i % 3 === 0; }
    const len = Math.hypot(run, H), ang = Math.atan2(H, run);
    for (const z of [STAIR.z0 + 0.05, STAIR.z1 - 0.05]) { const s = box(len, 0.22, 0.1, M.rail, (STAIR.x0 + STAIR.x1) / 2, H / 2 - 0.1, z); s.rotation.z = -ang;
      const hr = box(len, 0.07, 0.09, M.rail, (STAIR.x0 + STAIR.x1) / 2, H / 2 + 0.72, z); hr.rotation.z = -ang;
      for (let i = 0; i <= 4; i++) { const t = i / 4, x = STAIR.x1 - t * run; const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.75, 5), M.rail); p.position.set(x, t * H + 0.36, z); g.add(p); } }
    box(0.3, H, 0.3, M.rail, STAIR.x0 + 0.2, H / 2, STAIR.z0 + 0.1); }
  // ground walkers can only start up the stair at its foot: block its sides and the space beneath
  segs.ground.push([STAIR.x0, STAIR.z0 - 0.1, STAIR.x1 - 0.7, STAIR.z0 - 0.1], [STAIR.x0, STAIR.z1 + 0.1, STAIR.x1 - 0.7, STAIR.z1 + 0.1], [STAIR.x0 + 0.1, STAIR.z0, STAIR.x0 + 0.1, STAIR.z1]);

  g.traverse((n) => { if (n.isMesh && n.material && n.material.map) n.material.map.colorSpace = THREE.SRGBColorSpace; });
  o.scene.add(g);

  // ---- collision overlay (red = blocks, green = walkable, orange = railings), like the wireframes
  const dbg = new THREE.Group(); dbg.visible = false; g.add(dbg);
  { const wire = (geo, col, x, y, z, op = 0.35) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide }));
      m.position.set(x, y, z); dbg.add(m); const e = new THREE.LineSegments(new THREE.WireframeGeometry(geo), new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.9 })); e.position.copy(m.position); dbg.add(e); return m; };
    const segBox = (s, yb2, h2, col) => { const [x0, z0, x1, z1] = s, len = Math.hypot(x1 - x0, z1 - z0); if (len < 0.01) return; const geo = new THREE.BoxGeometry(len, h2, 0.3, Math.ceil(len * 2), Math.ceil(h2 * 2), 1); const m = wire(geo, col, (x0 + x1) / 2, yb2 + h2 / 2, (z0 + z1) / 2); m.rotation.y = -Math.atan2(z1 - z0, x1 - x0); m.parent.children[m.parent.children.length - 1].rotation.copy(m.rotation); };
    for (const s of segs.ground) segBox(s, 0, GH, '#ff2b2b'); for (const s of segs.upper) segBox(s, H, UH, '#ff2b2b');
    const flat = (r, y, col) => { const geo = new THREE.PlaneGeometry(r.x1 - r.x0, r.z1 - r.z0, Math.ceil((r.x1 - r.x0) * 1.5), Math.ceil((r.z1 - r.z0) * 1.5)); geo.rotateX(-Math.PI / 2); wire(geo, '#39ff5a', (r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2, 0.22); };
    flat(PLAZA, 0.16, 0); flat(DECK, H + 0.04, 0);
    { const run = STAIR.x1 - STAIR.x0, len = Math.hypot(run, H), geo = new THREE.PlaneGeometry(len, STAIR.z1 - STAIR.z0, 8, 3); geo.rotateX(-Math.PI / 2); const m = wire(geo, '#39ff5a', (STAIR.x0 + STAIR.x1) / 2, H / 2 + 0.05, (STAIR.z0 + STAIR.z1) / 2, 0.22); m.rotation.z = Math.atan2(H, run); dbg.children[dbg.children.length - 1].rotation.copy(m.rotation); }
    for (const [a, b, c, d] of [[DECK.x0, DECK.z1, DECK.x1, DECK.z1], [DECK.x0, 1.3, DECK.x0, DECK.z1], [DECK.x1, -1.4, DECK.x1, STAIR.z0], [DECK.x1, STAIR.z1, DECK.x1, DECK.z1]]) segBox([a, b, c, d], H, 0.8, '#ff9a2b'); }

  return { group: g, roof, up, upper: up, segs, glow, dbg, H, y0, M };
}

// ---------------------------------------------------------------- walking: two levels joined by the stair
const inRect = (p, r, pad = 0) => p.x > r.x0 - pad && p.x < r.x1 + pad && p.z > r.z0 - pad && p.z < r.z1 + pad;
function clampRect(p, r, pad) { return { x: Math.max(r.x0 + pad, Math.min(r.x1 - pad, p.x)), z: Math.max(r.z0 + pad, Math.min(r.z1 - pad, p.z)) }; }
function pushSegs(p, list, rad) {
  for (const [x0, z0, x1, z1] of list) { const dx = x1 - x0, dz = z1 - z0, L2 = dx * dx + dz * dz || 1; let t = ((p.x - x0) * dx + (p.z - z0) * dz) / L2; t = Math.max(0, Math.min(1, t));
    const cx = x0 + dx * t, cz = z0 + dz * t, ox = p.x - cx, oz = p.z - cz, d = Math.hypot(ox, oz); if (d < rad) { if (d < 1e-4) { p.x += rad; continue; } p.x = cx + ox / d * rad; p.z = cz + oz / d * rad; } }
}

/** the house as a level: collision circles for the ground, and moving members across the two levels */
export function houseLevel(house, built) {
  const { toLocal, toWorld, y0 } = house, segs = built.segs;
  // ground walls as chains of small circles so every walker (foes, seeds, soldiers) bumps into them
  const colliders = [];
  for (const [x0, z0, x1, z1] of segs.ground) { const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(len / 0.32)); for (let i = 0; i <= n; i++) { const t = i / n, w = toWorld(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t); colliders.push({ x: w.x, z: w.z, r: 0.2, house: true }); } }
  const stairY = (lx) => Math.max(0, Math.min(1, (STAIR.x1 - lx) / (STAIR.x1 - STAIR.x0))) * H;
  /** where a member at local p stands when on the upper level (deck or stair) */
  function upperY(p) { return inRect(p, DECK) ? H : stairY(p.x); }
  /**
   * Move a member to world (nx, nz). Returns true when the house handled it (upper level, or stepping onto the stair);
   * m.lvl is 1 while on the stair or deck. Sets m.pos.
   */
  function move(m, nx, nz) {
    const p = toLocal(nx, nz);
    if (!m.lvl) {   // ground: step onto the stair at its foot
      if (inRect(p, STAIR) && p.x > STAIR.x1 - 1.0) m.lvl = 1; else return false;
    }
    // upper level: stay on the deck or the stair; the railings and room walls block
    if (!inRect(p, DECK) && !inRect(p, STAIR)) {
      if (p.x > STAIR.x1 - 0.05 && p.z > STAIR.z0 && p.z < STAIR.z1) { m.lvl = 0; const w = toWorld(p.x, p.z); m.pos.x = w.x; m.pos.z = w.z; return false; }   // walked off the foot
      const a = clampRect(p, DECK, 0.3), b = clampRect(p, STAIR, 0.15); const da = Math.hypot(a.x - p.x, a.z - p.z), db = Math.hypot(b.x - p.x, b.z - p.z); const q = da <= db ? a : b; p.x = q.x; p.z = q.z; }
    else if (inRect(p, DECK)) { const q = clampRect(p, DECK, 0.3); if (!(p.x > DECK.x1 - 0.3 && p.z > STAIR.z0 + 0.1 && p.z < STAIR.z1 - 0.1)) { p.x = q.x; } p.z = q.z; }
    else { p.z = Math.max(STAIR.z0 + 0.25, Math.min(STAIR.z1 - 0.25, p.z)); }
    if (inRect(p, DECK)) pushSegs(p, segs.upper, 0.34);
    const w = toWorld(p.x, p.z); m.pos.x = w.x; m.pos.z = w.z; m.pos.y = y0 + upperY(p);
    return true;
  }
  /** a point for a member to walk to so it reaches the level of its target (companions using the stair) */
  function route(m, tx, tz, wantUp) {
    const lvl = m.lvl ? 1 : 0; if (lvl === (wantUp ? 1 : 0)) return null;
    const p = toLocal(m.pos.x, m.pos.z), cz = (STAIR.z0 + STAIR.z1) / 2;
    if (!lvl) { const foot = { x: STAIR.x1 + 0.5, z: cz };
      if (Math.hypot(p.x - foot.x, p.z - foot.z) < 0.9) return toWorld(STAIR.x1 - 1.6, cz);
      if (p.x < STAIR.x1 + 0.6) { const side = p.z > cz ? STAIR.z1 + 1.1 : STAIR.z0 - 1.1;   // round the stair's side, not through it
        if (inRect(p, DECK, 0.3) && p.z < 4.4) return toWorld(Math.min(p.x + 2, 7), 1.9);      // out from under the deck between the pillars
        return toWorld(STAIR.x1 + 1.3, side); }
      return toWorld(foot.x, foot.z); }
    if (inRect(p, DECK)) return toWorld(STAIR.x0 + 0.4, cz); return toWorld(STAIR.x1 + 1.0, cz);
  }
  const onUpper = (wx, wz) => { const p = toLocal(wx, wz); return inRect(p, DECK) || inRect(p, STAIR); };
  const inRoom = (wx, wz) => { const p = toLocal(wx, wz); return ROOM.some((r) => inRect(p, r, 0.2)); };

  // ---------------------------------------------------------------- navigation mesh
  // Thalrex's wireframes as a nav grid in house space: layer 0 = ground (the plaza, the floor under the deck and the
  // grass around), layer 1 = the deck and the stair. A cell is walkable when it is green in the wireframe and an agent
  // fits (not within AGENT of a red wall). The stair's foot joins the two layers. A* over 8 neighbours, then the path
  // is pulled straight wherever there is a clear line.
  const CS = 0.5, NX0 = PLAZA.x0 - 3, NX1 = PLAZA.x1 + 3, NZ0 = PLAZA.z0 - 3, NZ1 = PLAZA.z1 + 3, AGENT = 0.36;
  const GW = Math.ceil((NX1 - NX0) / CS), GH = Math.ceil((NZ1 - NZ0) / CS), N = GW * GH;
  const segDist = (x, z, [x0, z0, x1, z1]) => { const dx = x1 - x0, dz = z1 - z0, L2 = dx * dx + dz * dz || 1; let t = ((x - x0) * dx + (z - z0) * dz) / L2; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - x0 - dx * t, z - z0 - dz * t); };
  const walk = [new Uint8Array(N), new Uint8Array(N)];
  const cx = (i) => NX0 + (i + 0.5) * CS, cz = (j) => NZ0 + (j + 0.5) * CS;
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const x = cx(i), z = cz(j), k = j * GW + i;
    walk[0][k] = segs.ground.every((sg) => segDist(x, z, sg) > AGENT) && !(x > STAIR.x0 - 0.1 && x < STAIR.x1 - 0.6 && z > STAIR.z0 - 0.3 && z < STAIR.z1 + 0.3) ? 1 : 0;
    const onDeck = inRect({ x, z }, DECK, -0.3), onStair = x >= STAIR.x0 - 0.3 && x <= STAIR.x1 && z > STAIR.z0 + 0.2 && z < STAIR.z1 - 0.2;
    walk[1][k] = (onDeck || onStair) && segs.upper.every((sg) => segDist(x, z, sg) > AGENT) ? 1 : 0; }
  const cellOf = (p) => ({ i: Math.floor((p.x - NX0) / CS), j: Math.floor((p.z - NZ0) / CS) });
  const okCell = (L, i, j) => i >= 0 && j >= 0 && i < GW && j < GH && walk[L][j * GW + i] === 1;
  const footI = Math.floor((STAIR.x1 + 0.25 - NX0) / CS), topI = footI - 1;   // the ground cell at the foot and the stair cell above it
  function nearestOk(L, i, j) { if (okCell(L, i, j)) return { i, j }; for (let r = 1; r < 5; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) if ((Math.abs(di) === r || Math.abs(dj) === r) && okCell(L, i + di, j + dj)) return { i: i + di, j: j + dj }; return null; }
  function astar(L0, s, L1, g) {
    const key = (L, i, j) => (L * GH + j) * GW + i, open = [], gs = new Map(), from = new Map(), h = (L, i, j) => Math.hypot(i - g.i, j - g.j) + (L !== L1 ? 2 : 0);
    const push = (n) => { open.push(n); let c = open.length - 1; while (c > 0) { const p2 = (c - 1) >> 1; if (open[p2].f <= open[c].f) break; [open[p2], open[c]] = [open[c], open[p2]]; c = p2; } };
    const pop = () => { const top = open[0], last = open.pop(); if (open.length) { open[0] = last; let c = 0; for (;;) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < open.length && open[l].f < open[m].f) m = l; if (r < open.length && open[r].f < open[m].f) m = r; if (m === c) break; [open[m], open[c]] = [open[c], open[m]]; c = m; } } return top; };
    const k0 = key(L0, s.i, s.j); gs.set(k0, 0); push({ L: L0, i: s.i, j: s.j, f: h(L0, s.i, s.j) }); let steps = 0;
    while (open.length && steps++ < 6000) { const n = pop(), kn = key(n.L, n.i, n.j), gn = gs.get(kn);
      if (n.L === L1 && n.i === g.i && n.j === g.j) { const out = []; let k = kn; while (k !== undefined) { const L = Math.floor(k / (GW * GH)), r = k - L * GW * GH; out.push({ L, i: r % GW, j: Math.floor(r / GW) }); k = from.get(k); } return out.reverse(); }
      const nb = []; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const i = n.i + di, j = n.j + dj; if (!okCell(n.L, i, j)) continue; if (di && dj && (!okCell(n.L, n.i + di, n.j) || !okCell(n.L, n.i, n.j + dj))) continue; nb.push([n.L, i, j, di && dj ? 1.414 : 1]); }
      // the stair joins the layers at its foot
      const stairZ = cz(n.j) > STAIR.z0 + 0.2 && cz(n.j) < STAIR.z1 - 0.2; if (stairZ && n.L === 0 && n.i === footI && okCell(1, topI, n.j)) nb.push([1, topI, n.j, 1]); if (stairZ && n.L === 1 && n.i === topI && okCell(0, footI, n.j)) nb.push([0, footI, n.j, 1]);
      for (const [L, i, j, c] of nb) { const k = key(L, i, j), gg = gn + c; if (gs.has(k) && gs.get(k) <= gg) continue; gs.set(k, gg); from.set(k, kn); push({ L, i, j, f: gg + h(L, i, j) }); } }
    return null;
  }
  function clear(L, a, b) { const n = Math.ceil(Math.hypot(b.i - a.i, b.j - a.j) * 2); for (let t = 0; t <= n; t++) { const i = Math.round(a.i + (b.i - a.i) * t / n), j = Math.round(a.j + (b.j - a.j) * t / n); if (!okCell(L, i, j) || !okCell(L, i + 1, j) && !okCell(L, i - 1, j)) return false; } return true; }
  function smoothPath(cells) { const out = [cells[0]]; let a = 0; while (a < cells.length - 1) { let b = cells.length - 1; while (b > a + 1 && (cells[b].L !== cells[a].L || !clear(cells[a].L, cells[a], cells[b]) || cells.slice(a, b).some((c) => c.L !== cells[a].L))) b--; out.push(cells[b]); a = b; } return out; }
  const inArea = (p, pad = 0) => p.x > NX0 + 1 - pad && p.x < NX1 - 1 + pad && p.z > NZ0 + 1 - pad && p.z < NZ1 - 1 + pad;
  /**
   * Next point to head for (world), for an agent at its pos and level going to (tx, tz) on level wantL, or null when the
   * house is not in the way (both ends outside the nav area and the straight line misses it) or the agent is close.
   */
  function navStep(a, tx, tz, wantL = 0) {
    const p = toLocal(a.pos.x, a.pos.z), q = toLocal(tx, tz), L0 = a.lvl ? 1 : 0;
    if (!inArea(p) && !inArea(q)) { const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2; if (!inArea({ x: mx, z: mz }, -2)) return null; }
    const now = performance.now(), N2 = a._nav;
    if (!N2 || now - N2.t > 600 || Math.hypot(N2.q.x - q.x, N2.q.z - q.z) > 1 || N2.L0 !== L0 || N2.wantL !== wantL) {
      const s0 = cellOf(p), g0 = cellOf({ x: Math.max(NX0 + 0.3, Math.min(NX1 - 0.3, q.x)), z: Math.max(NZ0 + 0.3, Math.min(NZ1 - 0.3, q.z)) }), s = nearestOk(L0, s0.i, s0.j), g = nearestOk(wantL, g0.i, g0.j);
      const cells = s && g ? astar(L0, s, wantL, g) : null; a._nav = { t: now, q, L0, wantL, pts: cells ? smoothPath(cells).slice(1).map((c) => ({ L: c.L, ...toWorld(cx(c.i), cz(c.j)) })) : null, i: 0 }; }
    const st = a._nav; if (!st.pts || !st.pts.length) return null;
    while (st.i < st.pts.length - 1 && Math.hypot(st.pts[st.i].x - a.pos.x, st.pts[st.i].z - a.pos.z) < 0.45) st.i++;
    const w = st.pts[st.i]; if (st.i === st.pts.length - 1 && st.pts[st.i].L === wantL) return Math.hypot(w.x - a.pos.x, w.z - a.pos.z) < 0.3 ? null : { x: tx, z: tz, last: true };
    return w;
  }
  /** for the dev overlay: the walkable cells of both layers */
  const navCells = () => { const out = []; for (let L = 0; L < 2; L++) for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) if (walk[L][j * GW + i]) out.push({ L, x: cx(i), z: cz(j) }); return out; };
  return { colliders, move, route, onUpper, inRoom, navStep, navCells, CS, upperYAt: (wx, wz) => y0 + upperY(toLocal(wx, wz)) };
}

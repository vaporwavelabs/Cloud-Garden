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
    box(3.6, 0.5, 2.0, M.wall, -2.6, rt + 0.45, -2.6, roof); box(3.9, 0.12, 2.3, M.trim, -2.6, rt + 0.74, -2.6, roof); box(1.0, 0.35, 0.8, M.metal, -1.4, rt + 0.95, -2.6, roof); }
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
  return { colliders, move, route, onUpper, inRoom, upperYAt: (wx, wz) => y0 + upperY(toLocal(wx, wz)) };
}

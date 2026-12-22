// Big Back (Thalrex's name for it): a town island for the world map, built in low-poly 3D after Thalrex's picture (a bunny-eared base with greenhouse
// pods, planters and rovers) and his video stills (the base in a town of shop buildings: a purple cafe with a sunglasses face, a
// brick music shop with a turntable roof and a big mouth, snack-box shops, a burger-box diner, grey roads, parks, benches, lamps).
// His words (2026-12-22): "Use these asset and create a town in the world map". Everything here is modelled, no picture files.
// Layout after his town picture (IMG_3773): base in the middle, brick house NW, music shop NE, cafe W, the four snack boxes E, diner S,
// a grid of grey streets with zebra crossings. He wants it reached through the forest: the bridge comes from the Redwood Grove.
import * as THREE from 'three';

export const TOWN = { x: -90, z: -140 };
/** the town's streets as segments [x0, z0, x1, z1]: a ring round the base, the street from the bridge, three spokes and a loop */
/** the town's streets as segments [x0, z0, x1, z1]: two east-west streets, two north-south streets and the bottom street */
export const TOWN_ROADS = [[-19, -13, 19.5, -13], [-19, 9, 19, 9], [-10.5, -30, -10.5, 28], [7.5, -30, 7.5, 28], [-10.5, 28, 7.5, 28]].map(([a, b, c, d]) => [TOWN.x + a, TOWN.z + b, TOWN.x + c, TOWN.z + d]);

const tex = (w, h, draw) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
const label = (lines, bg, fg, o = {}) => tex(256, o.h || 128, (g, w, h) => { if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); } if (o.band) { g.fillStyle = o.band; g.fillRect(0, h * 0.78, w, h * 0.22); }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; const fs = o.fs || Math.min(60, h / lines.length * 0.78); g.font = `900 ${fs}px Nunito, "Arial Black", system-ui, sans-serif`;
  lines.forEach((t, i) => { const y = h * (o.top || 0) + (h * (1 - (o.top || 0)) * (o.band ? 0.78 : 1)) * (i + 0.5) / lines.length; if (o.stroke) { g.lineWidth = fs * 0.22; g.strokeStyle = o.stroke; g.strokeText(t, w / 2, y); }
    if (Array.isArray(fg)) { const tw = g.measureText(t).width; let x = w / 2 - tw / 2; g.textAlign = 'left'; [...t].forEach((ch, k) => { g.fillStyle = fg[(k + i * 2) % fg.length]; g.fillText(ch, x, y); x += g.measureText(ch).width; }); g.textAlign = 'center'; } else { g.fillStyle = fg; g.fillText(t, w / 2, y); } }); });

export function buildTown({ g, height, rnd, coll, keepOut, inst, shade }) {
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, flatShading: true, ...o });
  const smoothM = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...o });
  const glass = (color = '#bfeaff', op = 0.38) => new THREE.MeshStandardMaterial({ color, roughness: 0.1, metalness: 0.1, transparent: true, opacity: op, depthWrite: false });
  const box = (w, h, d, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); return o; };
  const cyl = (r0, r1, h, m, x = 0, y = 0, z = 0, seg = 16) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), m); o.position.set(x, y, z); return o; };
  const ball = (r, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); return o; };
  const plane = (w, h, map, x, y, z, ry = 0) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true })); o.position.set(x, y, z); o.rotation.y = ry; return o; };
  const C = TOWN;
  /** put a building at town-local (lx, lz); cols = collision circles in the building's own frame */
  const place = (grp, lx, lz, ry, cols, sc = 1) => { const x = C.x + lx, z = C.z + lz; keepOut.push([x, z, Math.max(...cols.map(([dx, dz, r]) => Math.hypot(dx, dz) + r)) * sc + 0.6]); shade(grp); grp.scale.setScalar(sc); grp.position.set(x, height(x, z) - 0.04, z); grp.rotation.y = ry; g.add(grp); for (const [dx, dz, r] of cols) { if (r > 8) continue; const c = Math.cos(ry), s = Math.sin(ry); coll(x + (dx * c + dz * s) * sc, z + (-dx * s + dz * c) * sc, r * sc); } };

  // ---- the bunny-ear base on its blue platform (the picture)
  { const b = new THREE.Group(), white = smoothM('#f4f8ff'), blue = smoothM('#2f6fd6'), sky = smoothM('#8fc6ff'), navy = smoothM('#1f4fae'), pink = smoothM('#f6b8b4'), yel = smoothM('#f6c443');
    b.add(cyl(8.4, 8.8, 0.7, blue, 0, 0.35, 0, 8)); b.add(cyl(8.7, 8.7, 0.12, navy, 0, 0.06, 0, 8));
    b.add(cyl(4.3, 4.5, 2.8, white, 0, 2.1, 0, 28)); b.add(cyl(4.42, 4.42, 0.35, blue, 0, 3.45, 0, 28)); b.add(cyl(4.56, 4.56, 0.3, sky, 0, 0.9, 0, 28));
    b.add(ball(4.5, white, 0, 5.4, 0, 1, 1.02, 1)); b.add(cyl(1.0, 1.1, 0.5, blue, 0, 10.0, 0)); b.add(cyl(0.6, 0.6, 0.2, white, 0, 10.3, 0));
    // the cut-away front: a glassy opening with two floors, a stair and little figures
    const win = ball(3.5, smoothM('#3f9be8', { emissive: '#1b5fb0', emissiveIntensity: 0.35 }), 0, 5.6, 1.55, 1, 0.92, 0.9); b.add(win);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(3.15, 0.22, 10, 36), white); rim.position.set(0, 5.6, 4.05); rim.scale.set(1.02, 0.93, 0.6); b.add(rim);
    b.add(box(4.6, 0.16, 1.2, white, 0, 5.75, 4.35)); b.add(box(3.8, 0.16, 1.0, white, 0.2, 4.0, 4.5));
    for (let k = 0; k < 6; k++) b.add(box(0.9, 0.16, 0.3, yel, -1.9 + k * 0.28, 4.15 + k * 0.27, 4.6));
    const bun = (x, y, z, s = 1, body = '#ffffff') => { const m = smoothM(body); b.add(ball(0.3 * s, m, x, y + 0.3 * s, z)); b.add(ball(0.24 * s, m, x, y + 0.72 * s, z)); for (const sd of [-1, 1]) b.add(ball(0.08 * s, m, x + sd * 0.11 * s, y + 1.05 * s, z, 1, 2.6, 1)); };
    bun(1.2, 5.85, 4.5, 0.8); bun(-0.3, 4.1, 4.75, 0.75, '#ffe3ea'); bun(1.3, 4.1, 4.7, 0.7);
    // ears
    for (const sd of [-1, 1]) { const ear = new THREE.Group(); ear.add(ball(1.05, white, 0, 0, 0, 1, 3.3, 0.62)); ear.add(ball(0.72, pink, 0, -0.1, 0.42, 1, 3.0, 0.42)); ear.add(ball(1.1, sky, 0, 0, -0.12, 1.03, 3.32, 0.5)); ear.position.set(sd * 2.0, 12.1, -0.2); ear.rotation.z = -sd * 0.13; b.add(ear); }
    // portholes, door and steps
    for (const [a, y] of [[1.25, 5.2], [-1.25, 5.2], [2.4, 2.3], [-2.4, 2.3]]) { const p = new THREE.Group(); const t = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.2, 8, 20), white); p.add(t); p.add(cyl(0.7, 0.7, 0.2, navy, 0, 0, 0).rotateX(Math.PI / 2)); p.position.set(Math.sin(a) * 4.45, y, Math.cos(a) * 4.45); p.rotation.y = a; b.add(p); }
    b.add(box(1.5, 1.7, 0.5, navy, -1.5, 1.55, 4.3)); b.add(cyl(0.75, 0.75, 0.5, navy, -1.5, 2.4, 4.3).rotateX(Math.PI / 2)); b.add(box(1.3, 0.1, 0.5, yel, -1.5, 0.76, 4.5));
    for (let k = 0; k < 3; k++) b.add(box(1.9, 0.22, 0.5, white, -1.5, 0.62 - k * 0.2, 4.95 + k * 0.5));
    b.add(box(2.6, 1.2, 0.3, smoothM('#57c7f0', { emissive: '#2a8fc0', emissiveIntensity: 0.3 }), 1.9, 1.9, 4.2).rotateY(0.42));
    // greenhouse jar (left) with its glass tunnel
    { const j = new THREE.Group(); j.add(cyl(1.5, 1.6, 0.6, blue, 0, 0.3, 0)); j.add(cyl(1.45, 1.45, 2.0, glass(), 0, 1.6, 0)); j.add(ball(1.45, blue, 0, 2.6, 0, 1, 0.55, 1)); j.add(cyl(0.06, 0.06, 1.4, white, 0, 3.9, 0, 6)); j.add(cyl(1.3, 1.3, 0.12, std('#c98a4b'), 0, 0.66, 0));
      for (const [px, pz] of [[-0.6, 0.2], [0.5, 0.4], [0, -0.5], [0.6, -0.4]]) { j.add(cyl(0.2, 0.16, 0.3, std('#d8482f'), px, 0.86, pz, 8)); j.add(new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.9, 6), std('#3fae4a')).translateX(px).translateY(1.45).translateZ(pz)); }
      j.position.set(-6.3, 0.7, 1.4); b.add(j); const tube = cyl(0.55, 0.55, 2.6, glass('#d6f2ff', 0.45), -4.7, 2.4, 1.0); tube.rotation.z = Math.PI / 2; tube.rotation.y = 0.2; b.add(tube); }
    // tank with solar panels (back left) and the saucer pod on its arm (right)
    { const t = new THREE.Group(); t.add(cyl(0.9, 0.9, 2.2, white, 0, 1.1, 0)); t.add(ball(0.9, white, 0, 2.2, 0, 1, 0.5, 1)); t.add(cyl(0.5, 0.5, 0.5, glass('#b6ffd0', 0.6), 0, 2.8, 0)); t.add(cyl(0.93, 0.93, 0.3, blue, 0, 0.9, 0)); for (const sd of [-1, 1]) t.add(box(1.5, 0.06, 0.8, smoothM('#2a56b8'), sd * 1.7, 1.5, 0).rotateZ(sd * 0.25)); t.position.set(-5.6, 3.2, -3.2); b.add(t); b.add(cyl(0.16, 0.16, 3.4, white, -5.6, 1.9, -3.2, 8));
      const s = new THREE.Group(); s.add(cyl(1.5, 1.1, 0.45, blue, 0, 0, 0)); s.add(ball(1.0, glass('#a8f0d8', 0.55), 0, 0.2, 0, 1, 0.8, 1)); for (let k = 0; k < 8; k++) s.add(ball(0.1, yel, Math.cos(k * 0.785) * 1.32, 0, Math.sin(k * 0.785) * 1.32)); s.position.set(6.2, 5.6, -0.6); b.add(s); const arm = cyl(0.2, 0.2, 2.6, blue, 5.0, 4.6, -0.5, 8); arm.rotation.z = -0.9; b.add(arm); }
    // planters with lettuce, a glass play dome and a water cube on the platform
    const leafM = std('#4fae3c'); for (const [px, pz, w, d, wood] of [[5.6, 3.4, 3.0, 1.9, '#ffffff'], [3.2, 6.2, 2.2, 1.5, '#c98a4b']]) { b.add(box(w, 0.55, d, std(wood), px, 0.98, pz)); b.add(box(w - 0.3, 0.1, d - 0.3, std('#7a4a2a'), px, 1.27, pz)); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) b.add(ball(0.26, leafM, px - w / 2 + 0.45 + i * (w - 0.9) / 3, 1.42, pz - d / 2 + 0.45 + j * (d - 0.9), 1, 0.7, 1)); }
    { const d = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 3.2, 18, 1, false, 0, Math.PI), glass('#e4f6ff', 0.4)); d.rotation.z = Math.PI / 2; d.rotation.y = Math.PI / 2; d.position.set(-0.4, 0.72, 6.6); d.material.side = THREE.DoubleSide; b.add(d); b.add(box(3.1, 0.08, 2.9, yel, -0.4, 0.75, 6.6)); bun(-1.0, 0.78, 6.6, 0.85, '#ffd3dc'); b.add(ball(0.28, smoothM('#3bb0e8'), 0.3, 1.0, 6.9));
      b.add(box(1.3, 0.9, 1.0, glass('#9fe8ff', 0.5), -3.9, 1.15, 5.6)); b.add(box(1.5, 0.12, 1.2, blue, -3.9, 0.72, 5.6)); }
    place(b, -1, -2, 0.3, [[0, 0, 8.6], [0, 0, 4.9], [-6.3, 1.4, 1.8], [-5.6, -3.2, 1.1], [5.6, 3.4, 1.7], [3.2, 6.2, 1.3], [-0.4, 6.6, 1.7], [-3.9, 5.6, 0.8]], 0.8); }

  // ---- shops (the video)
  const snackBox = (x, z, ry, name, body, band, fg, lid) => { const s = new THREE.Group(), W = 3.3, H = 5.0, D = 2.1;
    s.add(box(W, H, D, std(body), 0, H / 2, 0)); s.add(box(W + 0.12, 0.3, D + 0.12, std(lid), 0, H + 0.1, 0)); s.add(box(W + 0.06, 0.5, D + 0.06, std(band), 0, 1.75, 0));
    const t = label(name, body, fg, { h: 192, band, stroke: 'rgba(0,0,0,.35)' }); s.add(plane(W - 0.2, 2.6, t, 0, 3.5, D / 2 + 0.02)); s.add(plane(W - 0.2, 2.6, t, 0, 3.5, -D / 2 - 0.02, Math.PI));
    s.add(box(0.8, 1.3, 0.1, std('#22232e'), -0.7, 0.65, D / 2 + 0.03)); s.add(box(1.0, 0.8, 0.1, smoothM('#bfe9ff', { emissive: '#6fb8e0', emissiveIntensity: 0.4 }), 0.75, 0.95, D / 2 + 0.03));
    for (let k = 0; k < 5; k++) s.add(box(W / 5, 0.12, 0.7, std(k % 2 ? '#ffffff' : '#e0453a'), -W / 2 + W / 10 + k * W / 5, 1.6, D / 2 + 0.35).rotateX(0.35));
    place(s, x, z, ry, [[-0.8, 0, 1.3], [0.8, 0, 1.3]]); };
  snackBox(11.5, -4, 0.12, ['Nutty', 'Sack'], '#e0572b', '#f6c443', '#ffffff', '#b53a1e');
  snackBox(17, -2.5, -0.12, ['Butt', 'Puff'], '#27307e', '#e0453a', '#ffffff', '#1a2060');
  snackBox(12, 15.5, 0.15, ['Krun-Chi'], '#f08a1d', '#27307e', '#3a1f10', '#c96a10');
  snackBox(16.8, 22.5, -0.1, ['Like a', 'Somebody'], '#f4d21f', '#3fae4a', '#d8322b', '#3fae4a');

  { // Bruh Cafe: the purple tower with a sunglasses face, a parasol and a cocktail glass on the roof
    const c = new THREE.Group(), pur = std('#6a4fc4'), tan = std('#d9a066'), blk = smoothM('#17171d');
    c.add(box(5.2, 7.2, 4.6, pur, 0, 3.6, 0)); c.add(box(4.2, 5.6, 0.3, tan, 0, 3.3, 2.3)); c.add(box(5.5, 0.35, 4.9, std('#4f399c'), 0, 7.35, 0));
    for (const sd of [-1, 1]) c.add(box(1.7, 1.05, 0.2, blk, sd * 1.0, 5.0, 2.5)); c.add(box(0.5, 0.2, 0.2, blk, 0, 5.3, 2.5)); c.add(ball(0.5, smoothM('#d8322b'), 0, 3.85, 2.42, 1.5, 0.55, 0.4));
    c.add(plane(4.0, 1.5, label(['Bruh Cafe'], null, '#ffffff', { h: 96, fs: 46, stroke: '#2a1a5e' }), 0, 2.55, 2.5)); c.add(box(0.9, 1.5, 0.1, blk, 0, 0.75, 2.47));
    for (let k = 0; k < 6; k++) c.add(box(1.3, 0.5, 1.0, std('#7b62d6'), -3.2, 0.25 + k * 0.5, 2.0 - k * 0.75));
    c.add(cyl(0.05, 0.05, 1.6, std('#8a8a92'), 1.3, 8.3, 0.6, 6)); c.add(new THREE.Mesh(new THREE.ConeGeometry(1.3, 0.6, 10), std('#e0453a')).translateX(1.3).translateY(9.3).translateZ(0.6));
    c.add(cyl(0.9, 0.08, 1.1, glass('#ffe9a8', 0.6), -1.2, 9.0, -0.4)); c.add(cyl(0.06, 0.06, 0.9, std('#dfe8f0'), -1.2, 8.0, -0.4, 6)); c.add(ball(0.22, smoothM('#f08a1d'), -0.9, 9.6, -0.4));
    place(c, -16, 0, 0.25, [[-1.2, 0, 2.6], [1.2, 0, 2.6], [-3.2, 0.6, 1.2]]); }

  { // Huppy Music: brick shop, turntable roof, big mouth on the side
    const m = new THREE.Group(), brick = std('#8a5a3a'), blk = smoothM('#17171d');
    m.add(box(6.2, 4.6, 5.0, brick, 0, 2.3, 0)); m.add(box(6.5, 0.3, 5.3, std('#6f6f78'), 0, 4.75, 0)); m.add(cyl(1.7, 1.7, 0.16, blk, -0.6, 5.0, 0, 28)); m.add(cyl(0.55, 0.55, 0.18, smoothM('#d8322b'), -0.6, 5.02, 0)); m.add(cyl(0.08, 0.08, 0.3, std('#dcdce4'), -0.6, 5.15, 0, 6));
    m.add(box(0.14, 0.1, 1.9, std('#dcdce4'), 1.0, 5.15, 0.4).rotateY(0.5)); for (const [px, pz] of [[2.4, -1.8], [2.6, 1.6], [-2.7, 1.9]]) m.add(ball(0.5, std('#3f9a3f'), px, 5.3, pz));
    m.add(plane(4.6, 2.2, label(['HUPPY', 'MUSIC'], '#3a2416', ['#ff4f6d', '#ffb02e', '#ffe34d', '#58d36a', '#43b6ff', '#b47bff'], { h: 128 }), 0.4, 2.9, 2.52));
    m.add(box(1.2, 1.7, 0.1, smoothM('#bfe9ff', { emissive: '#6fb8e0', emissiveIntensity: 0.4 }), 1.7, 0.9, 2.52)); m.add(box(1.0, 1.7, 0.1, blk, -1.6, 0.85, 2.52)); m.add(box(6.3, 0.14, 1.0, std('#a8703f'), 0, 1.95, 2.9).rotateX(0.25));
    const mouth = new THREE.Group(); mouth.add(ball(1.5, smoothM('#d8322b'), 0, 0, 0, 0.35, 1.0, 1.0)); mouth.add(ball(1.2, smoothM('#3a0d12'), 0.08, 0, 0, 0.35, 0.95, 0.95)); for (let k = -2; k <= 2; k++) mouth.add(box(0.2, 0.42, 0.36, smoothM('#ffffff'), 0.3, 0.78 - Math.abs(k) * 0.1, k * 0.42)); mouth.add(ball(0.6, smoothM('#ff7a8a'), 0.3, -0.55, 0, 0.5, 0.5, 1.1)); mouth.position.set(-3.15, 2.4, 0); mouth.rotation.y = Math.PI; m.add(mouth);
    place(m, 13.5, -23, -0.1, [[-1.6, 0, 2.9], [1.6, 0, 2.9]]); }

  { // the burger-box diner: an open clamshell box with tables inside, a drink cup and fries
    const d = new THREE.Group(), red = std('#c8322b'), yel = std('#f6c443'), wood = std('#8a5230');
    d.add(box(6.6, 0.3, 5.2, std('#26262e'), 0, 0.15, 0)); d.add(box(5.4, 1.3, 4.0, red, 0, 0.95, 0)); d.add(box(5.0, 0.12, 3.6, wood, 0, 1.63, 0));
    for (const [w, dd, px, pz] of [[5.4, 0.2, 0, 1.9], [5.4, 0.2, 0, -1.9], [0.2, 4.0, 2.6, 0], [0.2, 4.0, -2.6, 0]]) d.add(box(w, 0.5, dd, yel, px, 1.85, pz));
    const lid = new THREE.Group(); lid.add(box(5.4, 0.25, 4.0, red, 0, 0, -2.0)); lid.add(box(5.0, 0.1, 3.6, yel, 0, 0.16, -2.0)); lid.position.set(0, 1.9, -2.0); lid.rotation.x = 1.05; d.add(lid);
    for (const [px, pz] of [[-1.5, 0.6], [0.3, -0.5], [1.6, 0.7]]) { d.add(cyl(0.45, 0.45, 0.1, std('#e9dcc0'), px, 2.15, pz, 10)); d.add(cyl(0.07, 0.07, 0.5, wood, px, 1.9, pz, 6)); }
    d.add(cyl(0.95, 0.75, 2.8, smoothM('#f4f8ff'), -3.5, 1.7, 1.4)); d.add(cyl(0.97, 0.9, 0.9, smoothM('#2f6fd6'), -3.5, 1.8, 1.4)); d.add(cyl(1.0, 1.0, 0.14, smoothM('#e9eef8'), -3.5, 3.15, 1.4)); d.add(cyl(0.07, 0.07, 1.4, smoothM('#d8322b'), -3.3, 3.8, 1.4, 6).rotateZ(-0.2));
    d.add(box(1.3, 1.2, 0.7, red, -3.4, 0.9, -0.6)); for (let k = 0; k < 7; k++) d.add(box(0.14, 1.3 + (k % 3) * 0.2, 0.14, yel, -3.9 + k * 0.17, 1.7, -0.6 + ((k % 2) - 0.5) * 0.3).rotateZ((k - 3) * 0.05));
    place(d, -1, 19, 0.1, [[-1.5, 0, 2.5], [1.5, 0, 2.5], [-3.5, 0.6, 1.3]]); }

  // two small brick houses at the edge of town
  for (const [x, z, ry, roofC] of [[-15.5, -23.5, 0.2, '#3d4a66'], [-16, 20, 1.5, '#7c3f2a']]) { const h = new THREE.Group(); h.add(box(3.0, 2.4, 2.6, std('#a5553a'), 0, 1.2, 0)); const r = new THREE.Mesh(new THREE.ConeGeometry(2.5, 1.5, 4), std(roofC)); r.position.y = 3.15; r.rotation.y = Math.PI / 4; h.add(r); h.add(box(0.7, 1.3, 0.1, std('#3a2416'), 0, 0.65, 1.32)); h.add(box(0.6, 0.6, 0.1, smoothM('#ffe9a8', { emissive: '#ffb84a', emissiveIntensity: 0.6 }), 0.95, 1.4, 1.32)); place(h, x, z, ry, [[0, 0, 1.9]]); }

  // the pink rocket spire and a rover
  { const r = new THREE.Group(), pk = smoothM('#f39ad8'); r.add(cyl(0.35, 0.5, 5.5, pk, 0, 2.75, 0, 8)); r.add(new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.4, 8), pk).translateY(6.7)); r.add(ball(0.42, smoothM('#f6c443'), 0, 5.3, 0)); for (const a of [0, 2.09, 4.19]) { const f = box(0.08, 1.3, 1.0, smoothM('#f6c8ea'), Math.sin(a) * 0.7, 0.8, Math.cos(a) * 0.7); f.rotation.y = a; r.add(f); } place(r, 17, -30, 0, [[0, 0, 0.8]]);
    const v = new THREE.Group(); v.add(box(1.5, 0.45, 0.95, smoothM('#f06aa8'), 0, 0.6, 0)); v.add(ball(0.42, glass('#e4f6ff', 0.5), 0.1, 1.0, 0)); for (const [wx, wz] of [[-0.55, 0.55], [0.55, 0.55], [-0.55, -0.55], [0.55, -0.55]]) { const w = cyl(0.34, 0.34, 0.26, smoothM('#17171d'), wx, 0.34, wz, 12); w.rotation.x = Math.PI / 2; v.add(w); } place(v, 3.5, -9.9, 0.8, [[0, 0, 0.9]]); }

  // ---- street furniture: lamps, benches, zebra crossings
  const poles = [], lamps = [], seats = [], stripes = [], onRoad = (x, z) => TOWN_ROADS.some(([a, b, c, d]) => { const dx = c - a, dz = d - b, t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a - dx * t, z - b - dz * t) < 2.9; });
  const clear = (x, z, r) => !keepOut.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr + r);
  for (const [lx, lz] of [[-13.5, -16], [10.5, -16], [-13.5, 12], [10.5, 6], [-7.5, 25], [4.5, 12], [-7.5, -10], [18, -10], [-13.5, -27], [10.5, 25]]) { const x = C.x + lx, z = C.z + lz; if (onRoad(x, z) || !clear(x, z, 0.3)) continue; const y = height(x, z); poles.push({ x, y: y + 1.5, z, sx: 0.09, sy: 3.0, sz: 0.09 }); lamps.push({ x, y: y + 3.1, z, sx: 0.26 }); coll(x, z, 0.25); }
  for (const [lx, lz, ry] of [[-5, -17, 0], [3, -17, 0], [-14.5, -8, 1.57], [-14.5, 26, 1.57], [2, 25, 0], [14, 28, 0], [-4, 12.5, 3.14]]) { const x = C.x + lx, z = C.z + lz; if (onRoad(x, z) || !clear(x, z, 0.6)) continue; const y = height(x, z); seats.push({ x, y: y + 0.42, z, sx: 1.5, sy: 0.12, sz: 0.5, ry }, { x: x - Math.sin(ry) * 0.22, y: y + 0.75, z: z - Math.cos(ry) * 0.22, sx: 1.5, sy: 0.5, sz: 0.1, ry }); coll(x, z, 0.7); }
  for (const [lx, lz, ry] of [[-10.5, -9.6, 0], [7.5, -9.6, 0], [-10.5, 12.4, 0], [7.5, 12.4, 0], [-5.5, -13, 1.5708], [2, 9, 1.5708], [11.5, 9, 1.5708], [-1.5, 28, 1.5708]]) { const x = C.x + lx, z = C.z + lz; for (let k = -2; k <= 2; k++) stripes.push({ x: x + Math.cos(ry) * k * 0.72, y: height(x, z) + 0.035, z: z - Math.sin(ry) * k * 0.72, sx: 0.36, sy: 0.03, sz: 3.6, ry }); }
  inst(new THREE.CylinderGeometry(1, 1, 1, 6), std('#2b2d38'), poles); inst(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshStandardMaterial({ color: '#fff4c8', emissive: '#ffd86a', emissiveIntensity: 0.9 }), lamps, false);
  inst(new THREE.BoxGeometry(1, 1, 1), std('#a8703f'), seats); inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#f4f4f4', roughness: 0.9 }), stripes, false);
}

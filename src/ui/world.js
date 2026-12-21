// The Battle Lab world (from Thalrex's painted map, 2026-12-20): one long road through five lands, built in sections.
// A section's ground, scenery and landmarks are only built when the leader gets near it, and are destroyed (GPU and
// page memory) once the leader has left it behind. Sections: Village Green -> Redwood Grove -> Thornmire ->
// Ember Fields -> Dune Sea. Rivers with wooden bridges part the first three; a lava stream with a stone bridge parts
// the Thornmire from the Ember Fields.
import * as THREE from 'three';

export const SEC = 84;   // metres of road per section
export const SECTIONS = [
  { id: 'village', name: 'Village Green', icon: '🏘️', grass: ['#7fc25a', '#8fd06a', '#6fb34f'], path: '#d9c59a', rock: '#a3a39b', fog: '#cfe8d8', far: 62 },
  { id: 'redwood', name: 'Redwood Grove', icon: '🌲', grass: ['#3f6b3a', '#4a7a42', '#35592f'], path: '#b89a6a', rock: '#7d7a70', fog: '#a9c4a4', far: 56 },
  { id: 'thorn', name: 'Thornmire', icon: '🕸️', grass: ['#3b423c', '#464c42', '#2f362f'], path: '#8a8370', rock: '#4a4852', fog: '#8d93a3', far: 44 },
  { id: 'lava', name: 'Ember Fields', icon: '🌋', grass: ['#2b2727', '#342d2b', '#211e1e'], path: '#6f655e', rock: '#2c2a30', fog: '#6a4038', far: 54 },
  { id: 'desert', name: 'Dune Sea', icon: '🏜️', grass: ['#e2c48a', '#d9b878', '#ecd29c'], path: '#cdb98f', rock: '#b59a6c', fog: '#ecd9b0', far: 66 },
];
export const WORLD_LEN = SEC * SECTIONS.length;
const N = SECTIONS.length, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const sectionAt = (z) => clamp(Math.floor(-z / SEC), 0, N - 1);
const BORDERS = [{ b: 1, kind: 'river' }, { b: 2, kind: 'river' }, { b: 3, kind: 'lava' }];
/** distance (m) from the middle of the nearest river or lava stream, and which one */
function stream(x, z) { let best = 1e9, kind = ''; for (const B of BORDERS) { const d = Math.abs(z + B.b * SEC + Math.sin(x * 0.2) * 1.5); if (d < best) { best = d; kind = B.kind; } } return { d: best, kind }; }
/** the world's change to the base terrain height: dunes, flat lava plain, stream beds (the road crosses on bridges) */
export function worldHeight(x, z, h, pathX) {
  const d = Math.abs(x - pathX(z));
  const wL = smooth(-SEC * 3 + 4, -SEC * 3 - 8, z) * (1 - smooth(-SEC * 4 + 8, -SEC * 4 - 6, z)), wD = smooth(-SEC * 4 + 8, -SEC * 4 - 6, z);
  if (wL > 0 && d < 16) h -= (h - 0.05) * 0.65 * wL * (1 - smooth(10, 16, d));
  if (wD > 0) h += wD * (Math.sin(x * 0.23 + z * 0.11) * 0.8 + Math.sin(z * 0.29 + x * 0.07) * 0.45) * smooth(2, 6, d);
  const s = stream(x, z); if (s.d < 3.4) h -= smooth(3.4, 1.6, s.d) * 0.95 * smooth(1.3, 2.0, d);
  return h;
}
export const inStream = (x, z, pathX) => { const s = stream(x, z); return s.d < 2.3 && Math.abs(x - pathX(z)) > 1.6 ? s.kind : ''; };
/** Seed Rot camps: one per land beyond the village, two in the Thornmire */
export const NEST_SPOTS = [[-SEC * 1.55, 1], [-SEC * 2.3, -1], [-SEC * 2.75, 1], [-SEC * 3.5, -1], [-SEC * 4.45, 1]];

export function createWorld({ scene, pathX, height, vnoise, rng, colliders, inPlaza = () => false, onEnter = () => {}, onLoad = () => {} }) {
  const loaded = new Map();   // section index -> { group, colliders, stats }
  let cur = -1, built = 0, dropped = 0;
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S3 = new THREE.Vector3(), E3 = new THREE.Euler();
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...o });

  function buildSection(i) {
    const Sx = SECTIONS[i], g = new THREE.Group(); g.name = 'section-' + Sx.id; const rnd = rng(7001 + i * 131), cols = [];
    const z1 = -i * SEC + (i === 0 ? 16 : 0), z0 = -(i + 1) * SEC - (i === N - 1 ? 14 : 0), zl = z1 - z0;
    const inst = (geo, mat, list, shadow = true) => { if (!list.length) return null; const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((t, k) => { Q.setFromEuler(E3.set(t.rx || 0, t.ry || 0, t.rz || 0)); M4.compose(V.set(t.x, t.y, t.z), Q, S3.set(t.sx, t.sy ?? t.sx, t.sz ?? t.sx)); im.setMatrixAt(k, M4); if (t.c) im.setColorAt(k, t.c); });
      im.castShadow = shadow; im.receiveShadow = true; im.frustumCulled = false; g.add(im); return im; };
    const add = (m, x, y, z, shadow = true) => { m.position.set(x, y, z); if (m.isMesh) { m.castShadow = shadow; m.receiveShadow = true; } g.add(m); return m; };
    const coll = (x, z, r) => { const c = { x, z, r, sec: i }; cols.push(c); };
    const side = () => (rnd() < 0.5 ? -1 : 1);
    const free = (x, z, r = 1) => !inPlaza(x, z, r) && stream(x, z).d > 3.6 + r * 0.3;

    // ---- ground: a strip of the heightfield, coloured by land (blended across the borders)
    { const W = 64, gx = 96, gz = Math.round(zl / 0.7), geo = new THREE.PlaneGeometry(W, zl, gx, gz); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, (z0 + z1) / 2);
      const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), tmp = new THREE.Color(), t2 = new THREE.Color();
      const pal = SECTIONS.map((s) => ({ g: s.grass.map((c) => new THREE.Color(c)), p: new THREE.Color(s.path) }));
      const sand = new THREE.Color('#cdbb8a'), bed = new THREE.Color('#4f8296'), lavaC = new THREE.Color('#ff6a1a'), lavaH = new THREE.Color('#ffd23d'), ash = new THREE.Color('#151314'), shade = new THREE.Color('#1f3320');
      const land = (k, n, n2, out) => { const P = pal[k].g; out.copy(P[Math.floor(n * P.length) % P.length]).lerp(P[(Math.floor(n * P.length) + 1) % P.length], n2); return out; };
      for (let v = 0; v < pos.count; v++) { const x = pos.getX(v), z = pos.getZ(v); let y = height(x, z); if (inPlaza(x, z, -0.3)) y -= 0.15;
        const n = vnoise(x * 0.35, z * 0.35), n2 = vnoise(x * 1.3 + 4, z * 1.3), f = clamp(-z / SEC, 0, N - 0.001), k = Math.floor(f), fr = f - k;
        land(k, n, n2, tmp); if (fr > 0.9 && k < N - 1) tmp.lerp(land(k + 1, n, n2, t2), smooth(0.9, 1, fr) * 0.5); else if (fr < 0.1 && k > 0) tmp.lerp(land(k - 1, n, n2, t2), (1 - smooth(0, 0.1, fr)) * 0.5);
        const d = Math.abs(x - pathX(z)), pw = 1.25 + 0.35 * vnoise(z * 0.3, 2), edge = smooth(pw + 0.35, pw - 0.15, d);
        if (edge > 0) { const stone = 0.85 + 0.15 * Math.sign(Math.sin(x * 4.1 + Math.sin(z * 3.3) * 1.5) * Math.sin(z * 3.7)); tmp.lerp(t2.copy(pal[k].p).multiplyScalar(stone), edge); }
        if (k === 1) tmp.lerp(shade, smooth(6, 20, d) * 0.5);
        if (k === 3) { const c = Math.abs(vnoise(x * 0.16 + 3, z * 0.16) - 0.5), c2 = Math.abs(vnoise(x * 0.33, z * 0.33 + 7) - 0.5); const crack = Math.max(1 - smooth(0, 0.03, c), (1 - smooth(0, 0.018, c2)) * 0.8) * smooth(1.8, 3.2, d) * smooth(0, 0.12, fr) * (1 - smooth(0.88, 1, fr));
          if (crack > 0.05) { tmp.lerp(crack > 0.7 ? lavaH : lavaC, Math.min(1, crack * 1.2)); y -= crack * 0.12; } else tmp.lerp(ash, 0.25 * vnoise(x * 0.9, z * 0.9)); }
        const s = stream(x, z); if (s.d < 4.6) { if (s.kind === 'lava') { tmp.lerp(ash, smooth(4.6, 3, s.d)); if (s.d < 2.6) tmp.lerp(lavaC, smooth(2.6, 1.4, s.d)); } else { tmp.lerp(sand, smooth(4.6, 3, s.d) * 0.8); if (s.d < 2.8) tmp.lerp(bed, smooth(2.8, 1.6, s.d)); } }
        pos.setY(v, y); col[v * 3] = tmp.r; col[v * 3 + 1] = tmp.g; col[v * 3 + 2] = tmp.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
      const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })); ground.receiveShadow = true; g.add(ground); }

    // ---- the stream at this section's far border, and the bridge that carries the road over it
    for (const B of BORDERS) { if (B.b !== i + 1 && !(B.b === i && false)) continue; const zw = -B.b * SEC, lava = B.kind === 'lava', zb = zw - Math.sin(pathX(zw) * 0.2) * 1.5;
      const wg = new THREE.PlaneGeometry(64, 6.4, 64, 4); wg.rotateX(-Math.PI / 2); const wp = wg.attributes.position; for (let v = 0; v < wp.count; v++) wp.setZ(v, wp.getZ(v) + zw - Math.sin(wp.getX(v) * 0.2) * 1.5);
      const water = new THREE.Mesh(wg, lava ? new THREE.MeshStandardMaterial({ color: '#ff5a14', emissive: '#ff3c00', emissiveIntensity: 1.3, roughness: 0.6 }) : new THREE.MeshStandardMaterial({ color: '#4f9fd0', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.84 }));
      water.position.y = lava ? -0.5 : -0.42; water.userData.water = true; g.add(water);
      const bx = pathX(zb), by = height(bx, zb) + 0.12, deck = lava ? std('#55505a') : std('#8a5f38'), rail = lava ? std('#3c3840') : std('#6b4526');
      for (let k = -6; k <= 6; k++) { const z = zb + k * 0.62, x = pathX(z); add(new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.16, 0.56), deck), x, height(x, z) + 0.1 + (1 - Math.abs(k) / 6) * 0.18, z).rotation.y = (rnd() - 0.5) * 0.05; }
      for (const sd of [-1, 1]) { for (let k = -6; k <= 6; k += 3) { const z = zb + k * 0.62, x = pathX(z) + sd * 1.6; add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.0, 0.16), rail), x, height(pathX(z), z) + 0.6, z); coll(x, z, 0.25); }
        const r = add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 7.6), rail), bx + sd * 1.6, by + 0.95, zb); r.rotation.y = Math.atan2(pathX(zb + 3) - pathX(zb - 3), 6); }
      if (!lava) { const pads = []; for (let k = 0; k < 26; k++) { const x = (rnd() - 0.5) * 44, z = zw - Math.sin(x * 0.2) * 1.5 + (rnd() - 0.5) * 3.6; if (Math.abs(x - pathX(z)) < 3) continue; pads.push({ x, y: -0.39, z, sx: 0.35 + rnd() * 0.4, sy: 0.03, ry: rnd() * 6, c: new THREE.Color(rnd() < 0.2 ? '#f4f1e6' : '#4f9a4a') }); }
        inst(new THREE.CylinderGeometry(1, 1, 1, 9), new THREE.MeshStandardMaterial({ roughness: 0.8 }), pads, false); }
      else { const l = new THREE.PointLight('#ff6a2a', 30, 26, 2); l.position.set(bx, by + 2.5, zb); g.add(l); } }

    // ---- flagstones of the road
    { const slabs = [], pc = new THREE.Color(Sx.path);
      for (let z = Math.min(5, z1); z > Math.max(z0, -WORLD_LEN + 1); z -= 0.45) { if (stream(pathX(z), z).d < 4.2) continue; const cx0 = pathX(z), w = 1.15 + 0.3 * vnoise(z * 0.3, 2);
        for (let j = -2; j <= 2; j++) { if (rnd() < 0.14) continue; const x = cx0 + j * w * 0.42 + (rnd() - 0.5) * 0.18, zz = z + (rnd() - 0.5) * 0.15, s2 = 0.2 + rnd() * 0.07; if (inPlaza(x, zz, 0.2)) continue;
          slabs.push({ x, y: height(x, zz) + 0.03, z: zz, sx: s2 * (1 + rnd() * 0.5), sy: 0.05, sz: s2, ry: rnd() * 6, c: pc.clone().offsetHSL((rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.12) }); } }
      inst(new THREE.CylinderGeometry(1, 0.95, 1, 6), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), slabs, false); }

    // ---- scenery shared by the lands: rocks and ground tufts
    const rocks = [], rc = new THREE.Color(Sx.rock), tufts = [], gcol = Sx.grass.map((c) => new THREE.Color(c));
    const outcrop = (cx, cz, n, sz) => { for (let k = 0; k < n; k++) { const x = cx + (rnd() - 0.5) * sz * 2, z = cz + (rnd() - 0.5) * sz * 2, s = 0.5 + rnd() * 1.1 * (sz / 2.2); if (!free(x, z, 2)) continue;
      rocks.push({ x, y: height(x, z) + s * 0.35, z, sx: s * (1 + rnd() * 0.4), sy: s * (0.8 + rnd() * 0.8), sz: s, rx: rnd(), ry: rnd() * 6, c: rc.clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.1) }); coll(x, z, s * 0.95); } };
    for (let z = z1 - 10; z > z0 + 8; z -= 12 + rnd() * 7) outcrop(pathX(z) + side() * (5.5 + rnd() * 4), z, (i === 3 ? 6 : 3) + ((rnd() * 3) | 0), 1.6 + rnd());
    if (i !== 3 && i !== 4) for (let k = 0; k < 190; k++) { const z = z1 - rnd() * zl, x = pathX(z) + (rnd() - 0.5) * 24; if (Math.abs(x - pathX(z)) < 1.8 || !free(x, z, 0.4)) continue; tufts.push({ x, y: height(x, z) + 0.1, z, sx: 0.12 + rnd() * 0.1, sy: 0.25 + rnd() * 0.25, ry: rnd() * 6, c: gcol[(rnd() * gcol.length) | 0].clone().multiplyScalar(0.8) }); }

    const trunks = [], crowns = [], cones = [];
    const placeTree = (fn, n, dMin, dMax) => { for (let k = 0; k < n; k++) { const z = z1 - rnd() * zl, d = dMin + Math.pow(rnd(), 0.6) * (dMax - dMin), x = pathX(z) + side() * d; if (Math.abs(x) > 31 || !free(x, z, 2)) continue; fn(x, z, d); } };

    if (Sx.id === 'village') {
      const leaf = ['#4f9a3f', '#62ad4a', '#3f8636'].map((c) => new THREE.Color(c));
      placeTree((x, z, d) => { const y = height(x, z), s = 0.8 + rnd() * 0.8; if (d < 12.5) coll(x, z, 0.7 * s); trunks.push({ x, y: y + 0.9 * s, z, sx: 0.32 * s, sy: 1.8 * s, ry: rnd() * 6 }); const c = leaf[(rnd() * 3) | 0].clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.08);
        for (let j = 0; j < 3; j++) crowns.push({ x: x + (rnd() - 0.5) * 1.2 * s, y: y + (2.4 + rnd() * 0.9) * s, z: z + (rnd() - 0.5) * 1.2 * s, sx: (1.1 + rnd() * 0.5) * s, sy: (0.95 + rnd() * 0.3) * s, sz: (1.1 + rnd() * 0.5) * s, ry: rnd() * 6, c }); }, 90, 9, 30);
      // cottages along the road (past the Blue House) and the round keep
      const wallM = std('#e9dcc0'), woodM = std('#7a5230'), roofs = ['#a4532f', '#7c4a2a', '#5b6f8a'].map((c) => std(c));
      const cottage = (x, z, ry, s = 1) => { const y = height(x, z), c = new THREE.Group(); const body = new THREE.Mesh(new THREE.BoxGeometry(3.2 * s, 2.1 * s, 2.6 * s), wallM); body.position.y = 1.05 * s;
        const roof = new THREE.Mesh(new THREE.ConeGeometry(2.6 * s, 1.7 * s, 4), roofs[(rnd() * 3) | 0]); roof.position.y = 2.95 * s; roof.rotation.y = Math.PI / 4; roof.scale.z = 0.85;
        const door = new THREE.Mesh(new THREE.BoxGeometry(0.7 * s, 1.3 * s, 0.08), woodM); door.position.set(0, 0.65 * s, 1.32 * s); const win = new THREE.Mesh(new THREE.BoxGeometry(0.6 * s, 0.6 * s, 0.08), new THREE.MeshStandardMaterial({ color: '#ffe9a8', emissive: '#ffb84a', emissiveIntensity: 0.6 })); win.position.set(0.95 * s, 1.25 * s, 1.32 * s);
        const ch = new THREE.Mesh(new THREE.BoxGeometry(0.4 * s, 1.1 * s, 0.4 * s), std('#8d8a84')); ch.position.set(-0.9 * s, 3.1 * s, 0);
        c.add(body, roof, door, win, ch); c.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); c.position.set(x, y - 0.05, z); c.rotation.y = ry; g.add(c); coll(x, z, 2.0 * s); coll(x + Math.cos(ry) * 1.1 * s, z - Math.sin(ry) * 1.1 * s, 1.5 * s); coll(x - Math.cos(ry) * 1.1 * s, z + Math.sin(ry) * 1.1 * s, 1.5 * s); };
      for (const [z, sd, d] of [[-34, -1, 7.5], [-44, 1, 8], [-56, -1, 8.5], [-66, 1, 7.5], [-72, -1, 9]]) { const x = pathX(z) + sd * d; if (free(x, z, 3)) cottage(x, z, sd > 0 ? -Math.PI / 2 : Math.PI / 2, 0.9 + rnd() * 0.25); }
      { const z = -50, x = pathX(z) + 9.5, y = height(x, z), keep = new THREE.Group(); const t = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.8, 5.4, 16), std('#c9a66a', { flatShading: false })); t.position.y = 2.7; keep.add(t);
        const band = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.75, 0.5, 16), std('#efe6d2', { flatShading: false })); band.position.y = 5.5; keep.add(band);
        for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283, b = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.6, 0.5), std('#efe6d2')); b.position.set(Math.cos(a) * 2.6, 6.0, Math.sin(a) * 2.6); b.rotation.y = -a + Math.PI / 2; keep.add(b); }
        keep.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); keep.position.set(x, y, z); g.add(keep); coll(x, z, 3.0); }
      const fl = [], fc = ['#ffffff', '#ffd24d', '#ff8fb1', '#b89cff'].map((c) => new THREE.Color(c));
      for (let k = 0; k < 26; k++) { const z = z1 - 14 - rnd() * (zl - 20), x = pathX(z) + (rnd() - 0.5) * 20; if (Math.abs(x - pathX(z)) < 2) continue; const c = fc[(rnd() * 4) | 0]; for (let j = 0; j < 8; j++) { const fx = x + (rnd() - 0.5) * 1.6, fz = z + (rnd() - 0.5) * 1.6; if (free(fx, fz, 0.6)) fl.push({ x: fx, y: height(fx, fz) + 0.12, z: fz, sx: 0.09 + rnd() * 0.05, c }); } }
      inst(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.6 }), fl, false);
    }

    if (Sx.id === 'redwood') {
      // giant redwoods: wide trunks that rise out of sight, a few with a round tree house and a stair around the trunk
      const bark = [], canopy = [], decks = [], huts = [], hutRoofs = [], steps = [], leafC = ['#2f6b34', '#3a7a3c', '#28592c'].map((c) => new THREE.Color(c)); let house = 0;
      placeTree((x, z, d) => { const y = height(x, z), r = 1.3 + rnd() * 1.0, h = 20 + rnd() * 9; coll(x, z, r + 0.3);
        bark.push({ x, y: y + h / 2 - 0.5, z, sx: r, sy: h, sz: r, ry: rnd() * 6, c: new THREE.Color('#7a3f24').offsetHSL(0, 0, (rnd() - 0.5) * 0.08) });
        for (let j = 0; j < 5; j++) canopy.push({ x, y: y + h * (0.55 + j * 0.1), z, sx: (5.2 - j * 0.8) * (r / 1.6), sy: 5.5, ry: rnd() * 6, c: leafC[(rnd() * 3) | 0] });
        if (d < 13 && house < 4) { house++; const py = y + 4.2; decks.push({ x, y: py, z, sx: r + 2.4, sy: 0.22, sz: r + 2.4 }); const a = rnd() * 6.28, hx = x + Math.cos(a) * (r + 1.2), hz = z + Math.sin(a) * (r + 1.2);
          huts.push({ x: hx, y: py + 0.9, z: hz, sx: 1.0, sy: 1.5, sz: 1.0, ry: a }); hutRoofs.push({ x: hx, y: py + 2.15, z: hz, sx: 1.2, sy: 1.1, ry: a });
          for (let k = 0; k < 16; k++) { const b = a + 1 + k * 0.33, rr = r + 0.75; steps.push({ x: x + Math.cos(b) * rr, y: y + 0.3 + k * 0.25, z: z + Math.sin(b) * rr, sx: 0.9, sy: 0.1, sz: 0.4, ry: -b }); } } }, 30, 6.5, 26);
      inst(new THREE.CylinderGeometry(0.82, 1.15, 1, 10), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), bark);
      inst(new THREE.ConeGeometry(1, 1, 9), new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), canopy);
      inst(new THREE.CylinderGeometry(1, 1, 1, 14), std('#8a5f38'), decks); inst(new THREE.CylinderGeometry(1, 1, 1, 8), std('#9a6b40'), huts); inst(new THREE.ConeGeometry(1, 1, 8), std('#5c3a22'), hutRoofs); inst(new THREE.BoxGeometry(1, 1, 1), std('#7a5230'), steps);
      const leaf = ['#2f6b34', '#3a7a3c'].map((c) => new THREE.Color(c));
      placeTree((x, z, d) => { const y = height(x, z), s = 0.7 + rnd() * 0.7; if (d < 12.5) coll(x, z, 0.6 * s); trunks.push({ x, y: y + 0.9 * s, z, sx: 0.3 * s, sy: 1.8 * s, ry: rnd() * 6 }); const c = leaf[(rnd() * 2) | 0];
        for (let j = 0; j < 3; j++) cones.push({ x, y: y + (1.5 + j * 1.0) * s * 1.1, z, sx: (1.5 - j * 0.38) * s, sy: 1.6 * s, ry: rnd() * 6, c }); }, 55, 9, 30);
      const ferns = []; for (let k = 0; k < 120; k++) { const z = z1 - rnd() * zl, x = pathX(z) + (rnd() - 0.5) * 22; if (Math.abs(x - pathX(z)) < 2 || !free(x, z, 0.5)) continue; ferns.push({ x, y: height(x, z) + 0.2, z, sx: 0.5 + rnd() * 0.4, sy: 0.35, ry: rnd() * 6, c: new THREE.Color('#4d9a48').offsetHSL(0, 0, (rnd() - 0.5) * 0.1) }); }
      inst(new THREE.ConeGeometry(1, 1, 5), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), ferns, false);
    }

    if (Sx.id === 'thorn') {
      // black thorn spires in clumps, bare trees, lily ponds with a faint glow, low fog
      const spires = [], dc = new THREE.Color('#1c1a22');
      for (let k = 0; k < 34; k++) { const z = z1 - 4 - rnd() * (zl - 8), d = 5.5 + rnd() * 20, x = pathX(z) + side() * d; if (Math.abs(x) > 31 || !free(x, z, 2)) continue; const y = height(x, z), n = 3 + ((rnd() * 5) | 0); if (d < 13) coll(x, z, 1.1);
        for (let j = 0; j < n; j++) { const h = 2.5 + rnd() * 6.5; spires.push({ x: x + (rnd() - 0.5) * 2.2, y: y + h / 2 - 0.2, z: z + (rnd() - 0.5) * 2.2, sx: 0.28 + rnd() * 0.35, sy: h, rx: (rnd() - 0.5) * 0.25, rz: (rnd() - 0.5) * 0.25, ry: rnd() * 6, c: dc.clone().offsetHSL(0.7 * rnd() * 0.1, 0, rnd() * 0.06) }); } }
      inst(new THREE.ConeGeometry(1, 1, 6), new THREE.MeshStandardMaterial({ roughness: 0.7, flatShading: true }), spires);
      const dead = [], twigs = []; placeTree((x, z, d) => { const y = height(x, z), s = 0.8 + rnd() * 0.9; if (d < 12.5) coll(x, z, 0.5 * s); dead.push({ x, y: y + 1.6 * s, z, sx: 0.22 * s, sy: 3.4 * s, rz: (rnd() - 0.5) * 0.2, ry: rnd() * 6 }); for (let j = 0; j < 3; j++) twigs.push({ x, y: y + (2 + j * 0.6) * s, z, sx: 0.07 * s, sy: 1.5 * s, rz: (j % 2 ? 1 : -1) * (0.7 + rnd() * 0.5), ry: rnd() * 6 }); }, 40, 7, 28);
      inst(new THREE.CylinderGeometry(0.5, 0.9, 1, 6), std('#3a3238'), dead); inst(new THREE.CylinderGeometry(0.5, 1, 1, 5), std('#3a3238'), twigs, false);
      const ponds = [], pads = [], glowM = new THREE.MeshBasicMaterial({ color: '#b48cff', transparent: true, opacity: 0.55, depthWrite: false });
      for (let k = 0; k < 9; k++) { const z = z1 - 8 - rnd() * (zl - 16), x = pathX(z) + side() * (4.5 + rnd() * 7); if (!free(x, z, 3)) continue; const y = height(x, z) + 0.04, r = 1.4 + rnd() * 1.6; ponds.push({ x, y, z, sx: r, sy: 0.04, sz: r * (0.7 + rnd() * 0.4), ry: rnd() * 6 });
        for (let j = 0; j < 5; j++) pads.push({ x: x + (rnd() - 0.5) * r * 1.3, y: y + 0.04, z: z + (rnd() - 0.5) * r, sx: 0.25 + rnd() * 0.2, sy: 0.03, ry: rnd() * 6, c: new THREE.Color(rnd() < 0.25 ? '#f2d9ff' : '#3f7a4a') });
        const wisp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), glowM); wisp.position.set(x, y + 0.9 + rnd(), z); wisp.userData.bob = rnd() * 6; g.add(wisp); }
      inst(new THREE.CylinderGeometry(1, 1, 1, 14), new THREE.MeshStandardMaterial({ color: '#2f5560', roughness: 0.2, metalness: 0.2 }), ponds, false); inst(new THREE.CylinderGeometry(1, 1, 1, 8), new THREE.MeshStandardMaterial({ roughness: 0.8 }), pads, false);
      // a ruined gate of thorns over the road
      { const z = z1 - zl * 0.5, x = pathX(z), y = height(x, z); for (const sd of [-1, 1]) { const p = add(new THREE.Mesh(new THREE.ConeGeometry(0.9, 7, 6), std('#1c1a22')), x + sd * 3.2, y + 3.4, z); p.rotation.z = -sd * 0.18; coll(x + sd * 3.2, z, 0.9); } }
    }

    if (Sx.id === 'lava') {
      // a dark castle of spires beside the road, the volcano behind it, basalt and embers
      const dark = std('#2a2730'), dark2 = std('#3a3540'), glowW = new THREE.MeshStandardMaterial({ color: '#ffb066', emissive: '#ff6a1a', emissiveIntensity: 1.6 });
      { const z = z1 - zl * 0.52, sd = 1, x = pathX(z) + sd * 14, y = height(x, z), c = new THREE.Group(); const spire = (px, pz, w, h) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), dark); b.position.set(px, h / 2, pz); const t = new THREE.Mesh(new THREE.ConeGeometry(w * 0.75, h * 0.7, 4), dark2); t.position.set(px, h + h * 0.35, pz); t.rotation.y = Math.PI / 4; c.add(b, t);
          const wv = new THREE.Mesh(new THREE.BoxGeometry(w * 0.3, h * 0.28, 0.06), glowW); wv.position.set(px, h * 0.62, pz + w / 2 + 0.02); const wv2 = wv.clone(); wv2.rotation.y = Math.PI / 2; wv2.position.set(px - w / 2 - 0.02, h * 0.62, pz); c.add(wv, wv2); };
        const hall = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 6), dark); hall.position.y = 2.5; c.add(hall); const gate = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.2, 2), glowW); gate.position.set(-4.56, 1.6, 0); c.add(gate);
        spire(0, 0, 3, 11); spire(-3.6, 2.4, 1.7, 8); spire(-3.6, -2.4, 1.7, 8); spire(3.6, 2.4, 1.7, 9); spire(3.6, -2.4, 1.7, 9); spire(0, 3.2, 1.3, 6.5); spire(0, -3.2, 1.3, 6.5); spire(-1.9, 0, 1.2, 9.5); spire(1.9, 0, 1.2, 9.5);
        for (let k = 0; k < 14; k++) { const a = k / 14 * 6.28, s = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.4 + rnd() * 2.5, 5), dark2); s.position.set(Math.cos(a) * 6.3, 1.2, Math.sin(a) * 4.6); c.add(s); }
        c.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); c.position.set(x, y - 0.1, z); g.add(c); for (let k = -1; k <= 1; k++) coll(x + k * 3.4, z, 3.6); const l = new THREE.PointLight('#ff7a3a', 40, 30, 2); l.position.set(x - 6, y + 3, z); g.add(l); }
      { const z = z1 - zl * 0.3, x = pathX(z) - 25, y = height(x, z) - 4; const cone = add(new THREE.Mesh(new THREE.ConeGeometry(13, 17, 14, 1, true), std('#262224')), x, y + 8.5, z); cone.castShadow = false; add(new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 0.6, 12), new THREE.MeshBasicMaterial({ color: '#ff7a1a', fog: false })), x, y + 16.4, z, false);
        for (let k = 0; k < 6; k++) { const a = rnd() * 6.28, s = add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 13), new THREE.MeshBasicMaterial({ color: '#ff5a14' })), x + Math.cos(a) * 5, y + 9, z + Math.sin(a) * 5, false); s.rotation.set(0.92, -a + Math.PI / 2, 0, 'YXZ'); }
        const smoke = new THREE.Mesh(new THREE.SphereGeometry(3.4, 10, 8), new THREE.MeshBasicMaterial({ color: '#3a3436', transparent: true, opacity: 0.6, depthWrite: false })); smoke.position.set(x + 1, y + 20, z); smoke.userData.bob = 1; g.add(smoke); }
      const emb = [], ec = new THREE.Color('#ff8a3a'); for (let k = 0; k < 70; k++) { const z = z1 - rnd() * zl, x = pathX(z) + (rnd() - 0.5) * 26; emb.push({ x, y: height(x, z) + 0.5 + rnd() * 3, z, sx: 0.05 + rnd() * 0.05, c: ec }); }
      const em = inst(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: '#ffffff' }), emb, false); if (em) em.userData.embers = emb;
    }

    if (Sx.id === 'desert') {
      // the stone tower at the end of the road, a spired shrine, bleached rocks and dry brush
      const stone = std('#8d8778'), stone2 = std('#6f6a5f');
      { const z = -WORLD_LEN - 6, x = pathX(-WORLD_LEN + 2), y = height(x, z) - 1.5, t = new THREE.Group(); const body = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.4, 17, 12), stone); body.position.y = 8.5; t.add(body);
        const top = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 2.7, 2.2, 12), stone2); top.position.y = 18; t.add(top); const roof = new THREE.Mesh(new THREE.ConeGeometry(3.1, 3.4, 12), std('#4a4650')); roof.position.y = 20.8; t.add(roof);
        for (let k = 0; k < 8; k++) { const a = k / 8 * 6.28, b = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.4, 5), stone2); b.position.set(Math.cos(a) * 3.9, 1.1, Math.sin(a) * 3.9); t.add(b); }
        for (let k = 0; k < 5; k++) { const w = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.1), new THREE.MeshStandardMaterial({ color: '#ffd98a', emissive: '#ffb84a', emissiveIntensity: 1 })); w.position.set(Math.sin(k * 1.3) * 2.2, 5 + k * 2.6, 2.75 - k * 0.1); t.add(w); }
        t.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); t.position.set(x, y, z); g.add(t); }
      { const z = z1 - zl * 0.45, x = pathX(z) + 11, y = height(x, z); for (let k = 0; k < 9; k++) { const a = k / 9 * 6.28, r = k % 3 ? 2.3 : 0, h = k % 3 ? 3 + rnd() * 2 : 6.5; add(new THREE.Mesh(new THREE.ConeGeometry(0.55, h, 6), std('#4f4a52')), x + Math.cos(a) * r, y + h / 2 - 0.2, z + Math.sin(a) * r); } add(new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.5, 0.5, 12), stone), x, y + 0.1, z); coll(x, z, 3.3); }
      const brush = []; for (let k = 0; k < 60; k++) { const z = z1 - rnd() * zl, x = pathX(z) + (rnd() - 0.5) * 26; if (Math.abs(x - pathX(z)) < 2) continue; brush.push({ x, y: height(x, z) + 0.15, z, sx: 0.25 + rnd() * 0.3, sy: 0.3 + rnd() * 0.3, ry: rnd() * 6, c: new THREE.Color('#a89a5a').offsetHSL(0, 0, (rnd() - 0.5) * 0.12) }); }
      inst(new THREE.ConeGeometry(1, 1, 5), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), brush, false);
    }

    inst(new THREE.CylinderGeometry(0.5, 0.7, 1, 7), new THREE.MeshStandardMaterial({ color: '#6b4a2b', roughness: 1 }), trunks);
    inst(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }), crowns);
    inst(new THREE.ConeGeometry(1, 1.4, 8), new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), cones);
    inst(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true }), rocks);
    inst(new THREE.ConeGeometry(1, 1, 4), new THREE.MeshStandardMaterial({ roughness: 1 }), tufts, false);
    let tris = 0, meshes = 0; g.traverse((m) => { if (m.geometry) { meshes++; const gi = m.geometry.index, n = gi ? gi.count : m.geometry.attributes.position.count; tris += n / 3 * (m.isInstancedMesh ? m.count : 1); } });
    return { group: g, colliders: cols, stats: { meshes, tris: Math.round(tris) } };
  }

  function load(i) { if (loaded.has(i) || i < 0 || i >= N) return; const t0 = performance.now(), s = buildSection(i); scene.add(s.group); colliders.push(...s.colliders); s.stats.ms = Math.round(performance.now() - t0); loaded.set(i, s); built++; onLoad(i, true); }
  function unload(i) { const s = loaded.get(i); if (!s) return; scene.remove(s.group);
    s.group.traverse((n) => { if (n.geometry) n.geometry.dispose(); const ms = n.material ? (Array.isArray(n.material) ? n.material : [n.material]) : []; for (const m of ms) { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); } if (n.isInstancedMesh) n.dispose(); });
    for (let k = colliders.length - 1; k >= 0; k--) if (colliders[k].sec === i) colliders.splice(k, 1);
    loaded.delete(i); dropped++; onLoad(i, false); }

  const AHEAD = 38, KEEP = 44;   // build the next land 38 m before its border; drop the last one 44 m past it
  /** call every frame with the leader's z: loads the section it stands in (and the next one as it nears the border), unloads the ones left behind */
  function update(z, t = 0) {
    const c = sectionAt(z); if (c !== cur) { const first = cur < 0; cur = c; load(c); onEnter(SECTIONS[c], c, first); }
    const dPrev = -c * SEC - z, dNext = z + (c + 1) * SEC;   // metres to the border behind (toward the start) and ahead
    if (c > 0 && dPrev < AHEAD && !loaded.has(c - 1)) load(c - 1); else if (c < N - 1 && dNext < AHEAD && !loaded.has(c + 1)) load(c + 1);
    for (const i of [...loaded.keys()]) { if (i === c) continue; const far = i < c ? dPrev : dNext; if (Math.abs(i - c) > 1 || far > KEEP) unload(i); }
    for (const s of loaded.values()) s.group.traverse((n) => { if (n.userData.bob != null) n.position.y += Math.sin(t * 1.3 + n.userData.bob) * 0.004; });
  }
  const api = { update, current: () => cur, section: () => SECTIONS[Math.max(0, cur)], isLoaded: (i) => loaded.has(i), loadedIds: () => [...loaded.keys()].sort().map((i) => SECTIONS[i].id),
    stats: () => ({ current: cur < 0 ? null : SECTIONS[cur].id, loaded: [...loaded.entries()].sort((a, b) => a[0] - b[0]).map(([i, s]) => ({ id: SECTIONS[i].id, ...s.stats })), built, dropped }),
    dispose: () => { for (const i of [...loaded.keys()]) unload(i); cur = -1; } };
  return api;
}

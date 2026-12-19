// Wearable gear on the Sprouts themselves: hats and helmets, glasses, body armour and capes, a weapon in the right
// hand and a shield in the left. Each piece is a small three.js model built here (no files to load) and hung on the
// creature's own sockets, so it shows on the island, in the profile stage and in the Lowlands (those copy the model).
//
// Socket spaces (creature.gltf, model units, the Sprout is 1 tall and faces +z):
//   head   Socket_Head on top of the head (y ~0.92). Eyes sit at about (±0.104, -0.16, 0.30) from it.
//   back   Socket_Back behind the spine (0, 0.56, -0.315); body pieces are built around the spine and shifted +z 0.315.
//   hand / handL  Socket_HandR / Socket_HandL at the paws (x -0.43 / +0.43, y 0.37), axes like the model's.
import * as THREE from 'three';

const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...o });
const mesh = (geo, mat, p = [0, 0, 0], r = [0, 0, 0], s = null) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.rotation.set(...r); if (s) m.scale.set(...s); m.castShadow = true; return m; };
const star = (r, depth, mat) => { const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; const x = Math.cos(a) * rr, y = Math.sin(a) * rr; if (i) sh.lineTo(x, y); else sh.moveTo(x, y); } sh.closePath(); const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false }); g.translate(0, 0, -depth / 2); return new THREE.Mesh(g, mat); };

// ---------------------------------------------------------------- head (hats and helmets)
const HATS = {
  straw() { const g = new THREE.Group(), straw = M('#e8c56a'), band = M('#e8402e');
    g.add(mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.025, 32), straw, [0, 0.0, 0]), mesh(new THREE.CylinderGeometry(0.22, 0.25, 0.17, 24), straw, [0, 0.09, 0]), mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.045, 24), band, [0, 0.04, 0])); return g; },
  leafcap() { const g = new THREE.Group(), leaf = M('#5fbf3a'), dark = M('#3f8f2a');
    g.add(mesh(new THREE.ConeGeometry(0.3, 0.32, 20), leaf, [0, 0.13, 0]), mesh(new THREE.CylinderGeometry(0.31, 0.33, 0.05, 20), dark, [0, -0.01, 0]), mesh(new THREE.SphereGeometry(0.09, 12, 8), leaf, [0.08, 0.3, 0.02], [0, 0, -0.7], [1.6, 0.35, 0.8])); return g; },
  acornhelm() { const g = new THREE.Group(), nut = M('#a8662e'), cap = M('#6b4223', { roughness: 0.9 });
    g.add(mesh(new THREE.SphereGeometry(0.34, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), cap, [0, -0.06, 0], [0, 0, 0], [1, 0.75, 1]), mesh(new THREE.TorusGeometry(0.335, 0.035, 8, 28), nut, [0, -0.06, 0], [Math.PI / 2, 0, 0]), mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.12, 8), cap, [0, 0.24, 0], [0, 0, 0.3])); return g; },
  knight() { const g = new THREE.Group(), steel = M('#b9c3cf', { metalness: 0.7, roughness: 0.3 }), dark = M('#2b3a55'), plume = M('#e8402e');
    g.add(mesh(new THREE.SphereGeometry(0.36, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), steel, [0, -0.07, 0], [0, 0, 0], [1, 0.9, 1]),
      mesh(new THREE.BoxGeometry(0.34, 0.035, 0.04), dark, [0, -0.06, 0.34]), mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.42, 8), steel, [0, 0.27, 0], [Math.PI / 2, 0, 0], [1, 1, 0.9]));
    for (let i = 0; i < 5; i++) g.add(mesh(new THREE.SphereGeometry(0.06, 10, 8), plume, [0, 0.3 + Math.sin(i * 0.6) * 0.03, 0.12 - i * 0.07], [0, 0, 0], [0.7, 1.1, 1]));
    return g; },
  wizard() { const g = new THREE.Group(), cloth = M('#4a5bd6'), gold = M('#ffd24d', { emissive: '#ffb000', emissiveIntensity: 0.35 });
    const cone = mesh(new THREE.ConeGeometry(0.27, 0.6, 24), cloth, [0.03, 0.3, -0.02], [-0.15, 0, -0.18]);
    const s = star(0.08, 0.025, gold); s.position.set(0.05, 0.25, 0.22); s.rotation.set(-0.2, 0, 0);
    g.add(mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.025, 32), cloth, [0, 0.0, 0]), cone, s); return g; },
  crown() { const g = new THREE.Group(), gold = M('#ffd24d', { metalness: 0.8, roughness: 0.25 }), gems = ['#e8402e', '#4ad0ff', '#7cc84a', '#ff9ec7', '#b07cff'];
    g.add(mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.1, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#ffd24d', metalness: 0.8, roughness: 0.25, side: THREE.DoubleSide }), [0, 0.02, 0]));
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; g.add(mesh(new THREE.ConeGeometry(0.045, 0.12, 8), gold, [Math.sin(a) * 0.23, 0.12, Math.cos(a) * 0.23]), mesh(new THREE.SphereGeometry(0.025, 8, 6), M(gems[i], { emissive: gems[i], emissiveIntensity: 0.3 }), [Math.sin(a) * 0.245, 0.03, Math.cos(a) * 0.245])); }
    return g; },
};

// ---------------------------------------------------------------- eyes (glasses), built on the head socket
const EY = -0.16, EZ = 0.335, EX = 0.104;
const EYES = {
  round() { const g = new THREE.Group(), rim = M('#2b3a55', { metalness: 0.4, roughness: 0.4 }), glass = new THREE.MeshStandardMaterial({ color: '#dff4ff', transparent: true, opacity: 0.25, roughness: 0.1 });
    for (const sx of [-1, 1]) g.add(mesh(new THREE.TorusGeometry(0.075, 0.012, 8, 24), rim, [sx * EX, EY, EZ]), mesh(new THREE.CircleGeometry(0.07, 20), glass, [sx * EX, EY, EZ - 0.003]), mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 6), rim, [sx * 0.2, EY + 0.01, EZ - 0.1], [Math.PI / 2, 0, 0]));
    g.add(mesh(new THREE.TorusGeometry(0.03, 0.009, 6, 12, Math.PI), rim, [0, EY + 0.005, EZ + 0.005])); return g; },
  shades() { const g = new THREE.Group(), lens = M('#1a1f2e', { metalness: 0.6, roughness: 0.15 }), rim = M('#111');
    for (const sx of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.17, 0.1, 0.02), lens, [sx * EX, EY, EZ], [0, sx * -0.12, 0]), mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 6), rim, [sx * 0.2, EY + 0.02, EZ - 0.1], [Math.PI / 2, 0, 0]));
    g.add(mesh(new THREE.BoxGeometry(0.06, 0.015, 0.015), rim, [0, EY + 0.03, EZ + 0.01])); return g; },
  goggles() { const g = new THREE.Group(), brass = M('#c89a3a', { metalness: 0.7, roughness: 0.35 }), glass = M('#6fe0ff', { emissive: '#2a9fd0', emissiveIntensity: 0.4, transparent: true, opacity: 0.8 }), strap = M('#5a3a22');
    for (const sx of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.08, 0.085, 0.06, 20), brass, [sx * EX, EY, EZ - 0.005], [Math.PI / 2, 0, 0]), mesh(new THREE.CircleGeometry(0.065, 20), glass, [sx * EX, EY, EZ + 0.027]));
    g.add(mesh(new THREE.TorusGeometry(0.34, 0.02, 6, 40), strap, [0, EY, -0.0], [Math.PI / 2, 0, 0], [1, 1.02, 1])); return g; },
};

// ---------------------------------------------------------------- body (armour, vest, cape), on the back socket
const BODY = {
  vest() { const g = new THREE.Group(), leaf = new THREE.MeshStandardMaterial({ color: '#7cc84a', roughness: 0.7, side: THREE.DoubleSide });
    g.add(mesh(new THREE.CylinderGeometry(0.395, 0.405, 0.24, 28, 1, true, 0.35, Math.PI * 2 - 0.7), leaf, [0, 0.02, 0]));
    for (const sx of [-1, 1]) g.add(mesh(new THREE.SphereGeometry(0.06, 10, 8), M('#ffd24d'), [sx * 0.11, 0.06, 0.4]));
    return g; },
  armor() { const g = new THREE.Group(), bark = M('#8a5a33', { roughness: 0.95 }), plate = M('#c9d3dd', { metalness: 0.6, roughness: 0.35 }), gem = M('#4ad0ff', { emissive: '#1a90c0', emissiveIntensity: 0.5 });
    g.add(mesh(new THREE.CylinderGeometry(0.41, 0.42, 0.28, 28, 1, true), new THREE.MeshStandardMaterial({ color: '#8a5a33', roughness: 0.95, side: THREE.DoubleSide }), [0, 0.02, 0]),
      mesh(new THREE.BoxGeometry(0.34, 0.24, 0.05), plate, [0, 0.03, 0.4]), mesh(new THREE.SphereGeometry(0.04, 10, 8), gem, [0, 0.05, 0.43]));
    for (const sx of [-1, 1]) g.add(mesh(new THREE.SphereGeometry(0.13, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), plate, [sx * 0.36, 0.13, 0.02], [0, 0, sx * -0.5]), mesh(new THREE.TorusGeometry(0.405, 0.02, 6, 32), bark, [0, sx > 0 ? 0.16 : -0.12, 0], [Math.PI / 2, 0, 0]));
    return g; },
  cape() { const g = new THREE.Group(), cloth = new THREE.MeshStandardMaterial({ color: '#8fd3ff', roughness: 0.8, side: THREE.DoubleSide }), clasp = M('#ffd24d', { metalness: 0.7, roughness: 0.3 });
    const geo = new THREE.PlaneGeometry(0.62, 0.62, 6, 6); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, -Math.cos(x * 2.2) * 0.08 - (0.31 - y) * 0.25); } geo.computeVertexNormals();
    g.add(mesh(geo, cloth, [0, -0.04, -0.37], [0.08, 0, 0]), mesh(new THREE.TorusGeometry(0.33, 0.025, 6, 30, Math.PI), clasp, [0, 0.21, 0.02], [Math.PI / 2, 0, Math.PI])); return g; },
};

// ---------------------------------------------------------------- right hand (weapons) and left hand (shields)
const HAND = {
  sword() { const g = new THREE.Group(), wood = M('#6b4223'), steel = M('#dfe6ee', { metalness: 0.8, roughness: 0.2 }), gold = M('#ffd24d', { metalness: 0.7, roughness: 0.3 });
    g.add(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.13, 8), wood, [0, 0, 0]), mesh(new THREE.BoxGeometry(0.16, 0.03, 0.045), gold, [0, 0.075, 0]), mesh(new THREE.BoxGeometry(0.055, 0.34, 0.016), steel, [0, 0.26, 0]), mesh(new THREE.ConeGeometry(0.039, 0.07, 4), steel, [0, 0.465, 0], [0, Math.PI / 4, 0], [1, 1, 0.3]), mesh(new THREE.SphereGeometry(0.03, 8, 6), gold, [0, -0.07, 0]));
    g.rotation.set(0.55, 0, 0); return g; },
  wand() { const g = new THREE.Group(), wood = M('#9a6a3a'), glow = M('#fff3a0', { emissive: '#ffd24d', emissiveIntensity: 0.9 });
    const s = star(0.075, 0.025, glow); s.position.set(0, 0.33, 0);
    g.add(mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.32, 8), wood, [0, 0.14, 0]), s); g.rotation.set(0.45, 0, 0); return g; },
  hammer() { const g = new THREE.Group(), wood = M('#6b4223'), stone = M('#8f98a3', { roughness: 0.8 });
    g.add(mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.36, 8), wood, [0, 0.12, 0]), mesh(new THREE.BoxGeometry(0.2, 0.11, 0.11), stone, [0, 0.31, 0])); g.rotation.set(0.5, 0, 0); return g; },
};
const OFF = {
  leafshield() { const g = new THREE.Group(), leaf = M('#5fbf3a'), vein = M('#3f8f2a');
    g.add(mesh(new THREE.SphereGeometry(0.19, 16, 10), leaf, [0, 0, 0], [0, 0, 0], [0.75, 1.1, 0.18]), mesh(new THREE.BoxGeometry(0.015, 0.36, 0.02), vein, [0, 0, 0.03])); g.position.set(0.05, 0.02, 0.06); g.rotation.set(0, 1.0, 0); return g; },
  shellshield() { const g = new THREE.Group(), shell = M('#f6c7a0', { roughness: 0.5 }), ridge = M('#e89a6a');
    g.add(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 24), shell, [0, 0, 0], [Math.PI / 2, 0, 0]));
    for (let i = -2; i <= 2; i++) g.add(mesh(new THREE.BoxGeometry(0.022, 0.34 - Math.abs(i) * 0.06, 0.02), ridge, [i * 0.065, 0, 0.025], [0, 0, i * 0.18]));
    g.position.set(0.05, 0.02, 0.06); g.rotation.set(0, 1.0, 0); return g; },
  mirror() { const g = new THREE.Group(), silver = M('#e6ecff', { metalness: 0.9, roughness: 0.12 }), rim = M('#b07cff', { emissive: '#6a3ad0', emissiveIntensity: 0.35 });
    g.add(mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.025, 28), silver, [0, 0, 0], [Math.PI / 2, 0, 0]), mesh(new THREE.TorusGeometry(0.185, 0.025, 8, 30), rim));
    const s = star(0.05, 0.01, rim); s.position.z = 0.02; g.add(s); g.position.set(0.05, 0.02, 0.06); g.rotation.set(0, 1.0, 0); return g; },
};

/** Which builder and socket each wearable gear id uses. */
export const WEAR = {};
for (const k in HATS) WEAR[k] = { socket: 'head', build: HATS[k] };
for (const k in EYES) WEAR[k] = { socket: 'head', build: EYES[k] };
for (const k in BODY) WEAR[k] = { socket: 'back', build: BODY[k], off: [0, -0.14, 0.315] };
for (const k in HAND) WEAR[k] = { socket: 'hand', build: HAND[k] };
for (const k in OFF) WEAR[k] = { socket: 'handL', build: OFF[k] };

const TAG = 'cgWear';
function clear(sock) { if (!sock) return; for (const c of [...sock.children]) if (c.name && c.name.startsWith(TAG)) { sock.remove(c); c.traverse((n) => { if (n.geometry) n.geometry.dispose(); }); } }
function build(id) { const W = WEAR[id]; if (!W) return null; const g = new THREE.Group(); g.name = TAG + '_' + id; const p = W.build(); if (W.off) p.position.add(new THREE.Vector3(...W.off)); g.add(p); g.traverse((n) => { if (n.isMesh) n.frustumCulled = false; }); return g; }

/** Dress a live creature from the Sprout's gear: { hat, eyes, body, hand, shield } ids. `head` = the built-in head prop to use when no hat or glasses. */
export function dressCreature(cr, gear, head = null) {
  if (!cr || !cr.getSocket) return false;
  for (const s of ['back', 'hand', 'handL']) clear(cr.getSocket(s));
  const hat = gear && gear.hat && WEAR[gear.hat] ? gear.hat : null, eyes = gear && gear.eyes && WEAR[gear.eyes] ? gear.eyes : null;
  if (hat || eyes) {
    const g = new THREE.Group(); g.name = TAG + '_head'; g.userData.showSprout = !hat;
    for (const id of [hat, eyes]) if (id) { const b = build(id); if (b) g.add(b); }
    cr.attach('head', g);
  } else {
    const cur = cr.getAttached && cr.getAttached('head');
    if (cur && cur.name === TAG + '_head') cr.detach('head');
    if (head) cr.setHeadwear(head);
  }
  for (const [slot, sock] of [['body', 'back'], ['hand', 'hand'], ['shield', 'handL']]) { const id = gear && gear[slot]; if (!id || !WEAR[id]) continue; const b = build(id), sk = cr.getSocket(sock); if (b && sk) sk.add(b); }
  return true;
}

/** Dress a copied model (the profile stage) the same way, straight on its socket nodes. */
export function dressClone(model, gear, head = null) {
  if (!model) return;
  const sock = (nm) => model.getObjectByName(nm);
  const H = sock('Socket_Head'), B = sock('Socket_Back'), R = sock('Socket_HandR'), L = sock('Socket_HandL');
  for (const s of [H, B, R, L]) clear(s);
  const hat = gear && WEAR[gear.hat] ? gear.hat : null, eyes = gear && WEAR[gear.eyes] ? gear.eyes : null;
  if (H && (hat || eyes)) {
    for (const c of H.children) c.visible = false;   // the built-in hat, flower crown or head prop
    const sp = model.getObjectByName('Sprout'); if (sp) { sp.visible = !hat; if (!hat) sp.scale.setScalar(1); }
    for (const id of [hat, eyes]) if (id) { const b = build(id); if (b) H.add(b); }
  }
  for (const [slot, s] of [['body', B], ['hand', R], ['shield', L]]) { const id = gear && gear[slot]; if (id && WEAR[id] && s) { const b = build(id); if (b) s.add(b); } }
}

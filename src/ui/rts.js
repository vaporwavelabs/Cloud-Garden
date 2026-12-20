// Seedfield camp: the RTS side of the Lowlands.
//
// On the Seedfield map the team sets up a camp beside the Cloud Lift:
//  - Resources: twigs (🪵 piles by the trees), pebbles (🪨 piles by the rocks) and dew (💧 springs). Sprouts and battle
//    seeds fill a small load, carry it back to the camp's Heartroot and go again.
//  - Buildings, on fixed pads around the Heartroot: a Seed Nursery (grows battle seeds), a Watchtower (shoots foes in reach)
//    and a Storehouse (room for more seeds). They take a while to build; Sprouts standing by build faster.
//  - Battle seeds: Sprigs fight up close, Pods throw seeds from range. Orders for all of them at once: gather, defend the
//    spot where the leader stands, patrol between the camp and that spot, or follow the leader.
//  - Raids: once the camp has a building, Seed Rots (sprouts spawned under the black clouds, out of the Rotlands) come for it every couple of minutes.
// The camp (stock, buildings, seeds) is saved in the game state per region, so it is there on the next trip.
import * as THREE from 'three';

export const RES = { twig: { icon: '🪵', name: 'Twigs', col: '#a8743f' }, pebble: { icon: '🪨', name: 'Pebbles', col: '#9d9b95' }, dew: { icon: '💧', name: 'Dew', col: '#7fd3ff' } };
export const BUILDINGS = {
  nursery: { icon: '🌱', name: 'Seed Nursery', cost: { twig: 20, pebble: 10 }, time: 14, hp: 140, desc: 'Grows battle seeds' },
  tower: { icon: '🗼', name: 'Watchtower', cost: { twig: 15, pebble: 20 }, time: 16, hp: 160, desc: 'Shoots foes within reach', range: 7.5, dmg: 6, cd: 1.3 },
  store: { icon: '📦', name: 'Storehouse', cost: { twig: 25, pebble: 5 }, time: 12, hp: 120, desc: '+4 room for battle seeds' },
};
export const SEEDS = {
  sprig: { icon: '🌿', name: 'Sprig', cost: { twig: 5, dew: 4 }, time: 8, hp: 34, dmg: 4.5, range: 1.25, cd: 0.9, speed: 3.1, col: '#8a5a2b', leaf: '#7cc84a', desc: 'Fights up close' },
  pod: { icon: '🫛', name: 'Pod', cost: { twig: 3, pebble: 5, dew: 3 }, time: 10, hp: 24, dmg: 3.5, range: 5.2, cd: 1.3, speed: 2.8, col: '#6fae3b', leaf: '#b9e07a', desc: 'Throws seeds from range' },
};
export const ORDERS = { gather: { icon: '🪓', name: 'Gather' }, defend: { icon: '🛡️', name: 'Defend' }, patrol: { icon: '🚩', name: 'Patrol' }, follow: { icon: '🐾', name: 'Follow' } };

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
/** a battle seed: Sprig or Pod. userData.body / ring for animation. */
export function seedMesh(type) {
  const T = SEEDS[type], g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), mat(T.col)); body.scale.set(1, type === 'pod' ? 1.25 : 1.1, 1); body.position.y = 0.3; g.add(body);
  const eyeM = new THREE.MeshBasicMaterial({ color: '#1d1430' }); for (const sx of [-0.08, 0.08]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 5), eyeM); e.position.set(sx, 0.36, 0.21); g.add(e); }
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), mat(T.leaf)); leaf.scale.set(1.5, 0.3, 0.7); leaf.position.set(0.06, 0.62, 0); leaf.rotation.z = -0.5; g.add(leaf);
  if (type === 'sprig') { if (!seedMesh.cap) seedMesh.cap = mat('#5a3a20'); const cap = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), seedMesh.cap); cap.position.y = 0.4; g.add(cap);
    const spear = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.6, 4), mat('#c9a76a')); spear.position.set(0.26, 0.35, 0.05); spear.rotation.x = 0.4; g.add(spear); g.userData.spear = spear; }
  else { const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 5, 10), eyeM); mouth.position.set(0, 0.25, 0.235); g.add(mouth); }
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.34, 20), new THREE.MeshBasicMaterial({ color: '#7fd3ff', transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; g.add(ring);
  g.traverse((o) => { if (o.isMesh && o !== ring) o.castShadow = true; });
  g.userData = { ...g.userData, body, ring, leaf, base: { leafZ: leaf.rotation.z } };
  return g;
}
/** procedural moves for a battle seed: walk (waddle, lean, leaf flap), idle (breathing, looking around), fight (spear thrust or
 *  pod throw) and flinch when hit. u: { obj, vel, t, type, atkT, flash }. Call every frame after the position is set. */
export function animateSeed(u, dt) {
  const ud = u.obj.userData, b = ud.body, sp = Math.hypot(u.vel.x, u.vel.z), t = u.t;
  u.atkT = Math.max(0, (u.atkT || 0) - dt);
  let lean = 0, roll = 0, sy = 1, sxz = 1, fwd = 0, look = 0;
  if (u.atkT > 0) {                                   // fight: wind up, then strike
    const k = 1 - u.atkT / 0.35, hit = k < 0.35 ? -k / 0.35 : Math.sin((k - 0.35) / 0.65 * Math.PI);
    if (u.type === 'pod') { sy = 1 - Math.max(0, -hit) * 0.18 + Math.max(0, hit) * 0.12; sxz = 2 - sy; lean = -hit * 0.25; }
    else { lean = hit * 0.45; fwd = Math.max(0, hit) * 0.18; if (ud.spear) { ud.spear.rotation.x = 0.4 + hit * 1.1; ud.spear.position.z = 0.05 + Math.max(0, hit) * 0.25; } }
  } else if (sp > 0.3) {                              // walk
    lean = Math.min(0.22, sp * 0.06); roll = Math.sin(t * 11) * 0.13; sy = 1 + Math.abs(Math.sin(t * 11)) * 0.05;
    if (ud.spear) { ud.spear.rotation.x += (0.4 + Math.sin(t * 11) * 0.25 - ud.spear.rotation.x) * Math.min(1, dt * 12); ud.spear.position.z = 0.05; }
  } else {                                            // idle: breathe, glance around now and then
    sy = 1 + Math.sin(t * 2.2) * 0.035; sxz = 1 - Math.sin(t * 2.2) * 0.02; look = Math.sin(t * 0.7 + (u.slot || u.idx || 0)) > 0.85 ? Math.sin(t * 2) * 0.5 : 0;
    if (ud.spear) { ud.spear.rotation.x += (0.4 - ud.spear.rotation.x) * Math.min(1, dt * 6); ud.spear.position.z = 0.05; }
  }
  if (u.flash > 0) lean -= 0.3 * (u.flash / 0.25);     // flinch when hit
  const e = Math.min(1, dt * 14);
  const a = u.anim || (u.anim = { lean: 0, roll: 0, look: 0 }); a.lean += (lean - a.lean) * e; a.roll += (roll - a.roll) * e; a.look += (look - a.look) * Math.min(1, dt * 4);
  u.obj.rotation.order = 'YXZ'; u.obj.rotation.x = a.lean; u.obj.rotation.z = a.roll; u.obj.rotation.y += a.look;   // the whole seed leans; heading is already set
  b.scale.y += ((u.type === 'pod' ? 1.25 : 1.1) * sy - b.scale.y) * e; b.scale.x += (sxz - b.scale.x) * e; b.scale.z += (sxz - b.scale.z) * e;
  b.position.z += (fwd - b.position.z) * e;
  if (ud.leaf) ud.leaf.rotation.z = ud.base.leafZ + (sp > 0.3 ? Math.sin(t * 14) * 0.35 : Math.sin(t * 1.6) * 0.12);
}


const CSS = `
#exp .rts-bar{position:absolute;left:50%;transform:translateX(-50%);top:calc(150px + env(safe-area-inset-top));display:none;align-items:center;gap:8px;padding:6px 12px;font-weight:900;font-size:13px;pointer-events:auto;white-space:nowrap;color:#3b3355}
#exp.play .rts-bar.on{display:flex}
#exp .rts-bar .sep{opacity:.35}
#exp .rts-cmd{position:absolute;left:50%;transform:translateX(-50%);top:calc(196px + env(safe-area-inset-top));display:none;gap:6px;pointer-events:auto}
#exp.play .rts-cmd.on{display:flex}
#exp.rts-on .exp-feed{top:calc(262px + env(safe-area-inset-top))}
#exp .rts-cmd button{font:inherit;font-weight:900;font-size:11px;border:2px solid rgba(255,255,255,.95);border-radius:14px;padding:5px 8px;min-width:52px;background:rgba(255,255,255,.78);color:#3b3355;cursor:pointer;display:flex;flex-direction:column;align-items:center;line-height:1.1}
#exp .rts-cmd button b{font-size:17px}
#exp .rts-cmd button.on{background:linear-gradient(135deg,#c6f27a,#7fd3ff);box-shadow:0 0 0 3px rgba(127,211,255,.45)}
#exp .rts-cmd .lab{align-self:center;font-weight:900;font-size:12px;background:rgba(255,255,255,.78);border-radius:12px;padding:4px 8px}
#exp .rts-campbtn{display:none;font:inherit;font-weight:900;font-size:14px;border:0;border-radius:999px;padding:10px 16px;cursor:pointer;color:#fff;background:linear-gradient(135deg,#b98a4a,#7cc84a);box-shadow:0 6px 18px rgba(90,70,30,.35)}
#exp .rts-campbtn.on{display:block}
#exp .rts-panel{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(92vw,420px);max-height:76vh;overflow:auto;padding:14px 14px 12px;display:none;pointer-events:auto;color:#3b3355;z-index:6}
#exp .rts-panel.on{display:block}
#exp .rts-panel h3{margin:0 0 2px;font-size:19px}#exp .rts-panel h4{margin:12px 0 6px;font-size:14px}
#exp .rts-panel .stock{font-weight:900;font-size:14px;margin:4px 0 2px}
#exp .rts-row{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:14px;background:rgba(255,255,255,.7);margin-bottom:6px}
#exp .rts-row .ic{font-size:26px}#exp .rts-row .tx{flex:1;min-width:0;font-size:12.5px}#exp .rts-row .tx b{display:block;font-size:14px}
#exp .rts-row button{font:inherit;font-weight:900;font-size:12.5px;border:0;border-radius:999px;padding:8px 12px;cursor:pointer;background:linear-gradient(135deg,#8fe14b,#4fc493);color:#fff;white-space:nowrap}
#exp .rts-row button:disabled{background:#ddd8e8;color:#8a83a3;cursor:default}
#exp .rts-panel .close{position:absolute;right:10px;top:8px;border:0;background:none;font-size:20px;cursor:pointer;color:#5b5378}
#exp .rts-panel .q{font-size:12px;opacity:.8}
`;

/**
 * api: everything the Lowlands share with the camp.
 * { ui, scene(), E(), region(), S(), save(), height, pathX, LIFT, lead, alive, dist2, nearestFoe, hitFoe, killFoe, spawnFoe,
 *   dmgPop, burst, toast, feed, say, blocked, esc }
 */
export function createRTS(api) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const hud = api.ui.querySelector('.exp-hud');
  const bar = document.createElement('div'); bar.className = 'rts-bar exp-glass'; hud.appendChild(bar);
  const cmd = document.createElement('div'); cmd.className = 'rts-cmd'; hud.appendChild(cmd);
  const campBtn = document.createElement('button'); campBtn.type = 'button'; campBtn.className = 'rts-campbtn'; campBtn.textContent = '🏕️ Camp';
  api.ui.querySelector('.exp-acts').prepend(campBtn);
  const panel = document.createElement('div'); panel.className = 'rts-panel exp-glass'; api.ui.appendChild(panel);
  const esc = api.esc;
  let C = null;   // the live camp for this trip

  // ------------------------------------------------------------------ saved state
  function saved() { const S = api.S(); S.rts = S.rts || {}; const k = api.region(); return S.rts[k] || (S.rts[k] = { stock: { twig: 10, pebble: 5, dew: 6 }, built: [], seeds: [], order: 'gather' }); }
  const cap = () => 4 + (C.buildings.some((b) => b.kind === 'store' && b.done) ? 4 : 0);
  const has = (k) => C.buildings.some((b) => b.kind === k && b.done);
  const afford = (cost) => Object.keys(cost).every((r) => (C.stock[r] || 0) >= cost[r]);
  const pay = (cost) => { for (const r in cost) C.stock[r] -= cost[r]; };
  const costTxt = (cost) => Object.keys(cost).map((r) => `${RES[r].icon}${cost[r]}`).join(' ');

  // ------------------------------------------------------------------ meshes
  function nodeMesh(kind) {
    const g = new THREE.Group();
    if (kind === 'twig') { const m = mat('#8a5a2b'); for (let i = 0; i < 7; i++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.0, 5), m); s.rotation.z = Math.PI / 2 + (Math.random() - 0.5) * 0.5; s.rotation.y = Math.random() * 3; s.position.set((Math.random() - 0.5) * 0.4, 0.08 + (i % 3) * 0.09, (Math.random() - 0.5) * 0.4); s.castShadow = true; g.add(s); } }
    else if (kind === 'pebble') { const m = mat('#a6a39b', { flatShading: true }); for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 + Math.random() * 0.1, 0), m); s.position.set((Math.random() - 0.5) * 0.6, 0.12 + (i > 3 ? 0.15 : 0), (Math.random() - 0.5) * 0.6); s.castShadow = true; g.add(s); } }
    else { const pool = new THREE.Mesh(new THREE.CircleGeometry(0.6, 20), new THREE.MeshStandardMaterial({ color: '#7fd3ff', roughness: 0.1, emissive: '#2c7fb0', emissiveIntensity: 0.35, transparent: true, opacity: 0.85 })); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.04; g.add(pool);
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshStandardMaterial({ color: '#bfefff', emissive: '#7fd3ff', emissiveIntensity: 0.6 })); d.scale.y = 1.4; d.position.y = 0.4; g.add(d); g.userData.drop = d; }
    return g;
  }
  function buildingMesh(kind) {
    const g = new THREE.Group();
    if (kind === 'heart') { const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 1.3, 9), mat('#7a5230')); trunk.position.y = 0.65; g.add(trunk);
      for (let i = 0; i < 5; i++) { const r = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.9, 6), mat('#6b4526')); const a = i / 5 * 6.28; r.position.set(Math.cos(a) * 0.8, 0.2, Math.sin(a) * 0.8); r.rotation.z = Math.cos(a) * 1.2; r.rotation.x = -Math.sin(a) * 1.2; g.add(r); }
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 1), mat('#7cc84a', { flatShading: true })); crown.position.y = 1.85; crown.scale.set(1.2, 0.8, 1.2); g.add(crown);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshStandardMaterial({ color: '#fff6c9', emissive: '#ffd24d', emissiveIntensity: 1 })); glow.position.set(0, 0.8, 0.5); g.add(glow); }
    else if (kind === 'nursery') { const bed = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.3, 1.3), mat('#7a5230')); bed.position.y = 0.15; g.add(bed); const soil = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, 1.1), mat('#4a3020')); soil.position.y = 0.32; g.add(soil);
      for (let i = 0; i < 6; i++) { const sp = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.35, 5), mat('#7cc84a')); sp.position.set(-0.6 + (i % 3) * 0.6, 0.5, -0.3 + ((i / 3) | 0) * 0.6); g.add(sp); }
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.06, 6, 20, Math.PI), mat('#c9e7a0')); arch.position.y = 0.3; g.add(arch); }
    else if (kind === 'tower') { const leg = mat('#8a5a2b'); for (const [x, z] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.4, 6), leg); l.position.set(x, 1.2, z); g.add(l); }
      const deck = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.16, 1.2), mat('#a8743f')); deck.position.y = 2.4; g.add(deck);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.8, 4), mat('#d8584a')); roof.position.y = 3.25; roof.rotation.y = Math.PI / 4; g.add(roof);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.25), new THREE.MeshStandardMaterial({ color: '#ffd24d', side: THREE.DoubleSide })); flag.position.set(0.2, 3.85, 0); g.add(flag); }
    else { const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 1.2), mat('#b07a45')); box.position.y = 0.5; g.add(box);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.6, 12, 1, false, 0, Math.PI), mat('#7cc84a')); roof.rotation.z = Math.PI / 2; roof.position.y = 1.0; g.add(roof);
      const door = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.55), mat('#5a3a20')); door.position.set(0, 0.3, 0.61); g.add(door); }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }
  // ------------------------------------------------------------------ setup (Seedfield map only)
  function setup() {
    C = null; const E = api.E(); if (!E || !E.R.rts) { sync(); return; }
    const sv = saved(), scene = api.scene(), z0 = -12, side = 1, cx = api.pathX(z0) + side * 4.6, cz = z0;
    C = { sv, stock: sv.stock, cx, cz, side, nodes: [], buildings: [], seeds: [], growing: null, order: sv.order || 'gather', point: null, flag: null, raidT: 95, raidN: 0, shots: [], carry: new Map(), panelOpen: false };
    // the Heartroot (always there) and the build pads around it
    const pads = [[0, -3.4], [3.1, -1.4], [3.1, 2.2], [-0.2, 3.6]];
    C.pads = pads.map(([dx, dz]) => ({ x: cx + dx, z: cz + dz, used: null }));
    addBuilding('heart', { x: cx, z: cz }, true);
    for (const b of sv.built) { const p = C.pads[b.slot]; if (p) { addBuilding(b.kind, p, true); p.used = b.kind; } }
    // pad markers
    for (const p of C.pads) { const m = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.1, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(p.x, api.height(p.x, p.z) + 0.05, p.z); scene.add(m); p.mark = m; p.mark.visible = !p.used; }
    // resource nodes: twigs by the forest edge, pebbles by the rocks, a few dew springs
    const rnd = E.rnd; const want = { twig: 8, pebble: 6, dew: 4 };
    for (const kind of Object.keys(want)) { let made = 0;
      for (let t = 0; t < 60 && made < want[kind]; t++) { const z = -5 - rnd() * 46, s2 = rnd() < 0.5 ? -1 : 1, x = api.pathX(z) + s2 * (kind === 'twig' ? 6.5 + rnd() * 3 : 2.8 + rnd() * 5);
        if (api.blocked(x, z, 0.8) || Math.hypot(x - cx, z - cz) < 5.5 || C.nodes.some((n) => Math.hypot(n.x - x, n.z - z) < 2.4)) continue;
        const obj = nodeMesh(kind); obj.position.set(x, api.height(x, z), z); scene.add(obj); const amt = kind === 'dew' ? 30 : 40;
        C.nodes.push({ kind, x, z, obj, amt, max: amt }); made++; } }
    // the seeds saved from last time come back at the camp
    for (const s of sv.seeds) spawnSeed(s.type, true);
    // order flag
    C.flag = new THREE.Group(); { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 5), mat('#ffffff')); pole.position.y = 0.7; const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.32), new THREE.MeshStandardMaterial({ color: '#7fd3ff', side: THREE.DoubleSide })); cloth.position.set(0.26, 1.22, 0); C.flag.add(pole, cloth); }
    C.flag.visible = false; scene.add(C.flag);
    // keep foes away from the camp clearing at the start
    for (const f of E.foes) if (!f.dead && !f.elder && Math.hypot(f.obj.position.x - cx, f.obj.position.z - cz) < 16) { f.obj.position.z -= 18; f.home.z -= 18; }
    sync(); renderCmd();
  }
  function addBuilding(kind, p, done) {
    const scene = api.scene(), obj = buildingMesh(kind), B = BUILDINGS[kind] || { hp: 260, time: 0 };
    obj.position.set(p.x, api.height(p.x, p.z), p.z); obj.rotation.y = Math.atan2(C.cx - p.x, C.cz - p.z) + (kind === 'heart' ? Math.PI : 0); scene.add(obj);
    const hbFg = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.1), new THREE.MeshBasicMaterial({ color: '#7cc84a', depthTest: false })); hbFg.renderOrder = 11; hbFg.visible = false; hbFg.position.set(p.x, api.height(p.x, p.z) + (kind === 'tower' ? 4.3 : 2.9), p.z); scene.add(hbFg);
    const b = { kind, x: p.x, z: p.z, obj, hp: B.hp, max: B.hp, done: !!done, prog: done ? 1 : 0, cd: 0, isUnit: true, building: true, pos: new THREE.Vector3(p.x, 0, p.z), hbFg, r: kind === 'heart' ? 1.0 : 0.9 };
    if (!done) obj.scale.setScalar(0.25);
    api.E().colliders.push(b.coll = { x: p.x, z: p.z, r: b.r });
    C.buildings.push(b); return b;
  }
  function spawnSeed(type, quiet) {
    const T = SEEDS[type], scene = api.scene(), a = Math.random() * 6.28, x = C.cx + Math.cos(a) * 2, z = C.cz + Math.sin(a) * 2;
    const obj = seedMesh(type); obj.position.set(x, api.height(x, z), z); scene.add(obj);
    const u = { type, T, obj, pos: new THREE.Vector3(x, 0, z), vel: new THREE.Vector3(), hp: T.hp, max: T.hp, cd: 0, isUnit: true, load: null, loadN: 0, target: null, node: null, leg: 0, t: Math.random() * 6, idx: C.seeds.length, flash: 0, heading: 0 };
    C.seeds.push(u); if (!quiet) { api.feed(`${T.icon} A ${T.name} sprouted at the Nursery!`, 'grow'); api.burst(x, api.height(x, z) + 0.4, z, '#9cff9c', 12, 1.5); }
    return u;
  }

  // ------------------------------------------------------------------ UI
  function sync() {
    const on = !!C; api.ui.classList.toggle('rts-on', on); bar.classList.toggle('on', on); cmd.classList.toggle('on', on && C.seeds.length > 0);
    if (!on) { campBtn.classList.remove('on'); panel.classList.remove('on'); return; }
    bar.innerHTML = `${Object.keys(RES).map((r) => `<span>${RES[r].icon} ${Math.floor(C.stock[r])}</span>`).join('')}<span class="sep">|</span><span>🌱 ${C.seeds.length}/${cap()}</span>${C.growing ? `<span class="sep">|</span><span>${SEEDS[C.growing.type].icon} ${Math.round(C.growing.t / SEEDS[C.growing.type].time * 100)}%</span>` : ''}`;
  }
  function renderCmd() {
    if (!C) return; cmd.innerHTML = `<span class="lab">🌱×${C.seeds.length}</span>` + Object.keys(ORDERS).map((k) => `<button type="button" data-o="${k}" class="${C.order === k ? 'on' : ''}"><b>${ORDERS[k].icon}</b>${ORDERS[k].name}</button>`).join('');
    cmd.classList.toggle('on', C.seeds.length > 0);
  }
  cmd.addEventListener('click', (e) => { const b = e.target.closest('[data-o]'); if (b) order(b.dataset.o); });
  function order(k) {
    if (!C || !ORDERS[k]) return; const L = api.lead(); C.order = k; C.sv.order = k;
    if (k === 'defend' || k === 'patrol') { C.point = { x: L.pos.x, z: L.pos.z }; C.flag.position.set(L.pos.x, api.height(L.pos.x, L.pos.z), L.pos.z); C.flag.visible = true; } else C.flag.visible = false;
    for (const u of C.seeds) { u.target = null; u.leg = 0; }
    api.toast(`${ORDERS[k].icon} Seeds: ${k === 'gather' ? 'gather and haul to camp' : k === 'defend' ? `hold the flag where ${L.name} stands` : k === 'patrol' ? 'walk between camp and the flag' : `follow ${L.name}`}`, 1700);
    renderCmd();
  }
  campBtn.addEventListener('click', () => { if (!C) return; C.panelOpen = !panel.classList.contains('on'); renderPanel(); panel.classList.toggle('on', C.panelOpen); });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (!b || !C) return; const a = b.dataset.a;
    if (a === 'close') { panel.classList.remove('on'); C.panelOpen = false; return; }
    if (a.startsWith('build:')) startBuild(a.slice(6));
    else if (a.startsWith('grow:')) grow(a.slice(5));
    else if (a.startsWith('order:')) order(a.slice(6));
    renderPanel();
  });
  function renderPanel() {
    if (!C) return; const free = C.pads.find((p) => !p.used);
    const bRows = Object.keys(BUILDINGS).map((k) => { const B = BUILDINGS[k], b = C.buildings.find((x) => x.kind === k);
      const state = b ? (b.done ? '✓ built' : `building <span class="pg">${Math.round(b.prog * 100)}%</span>`) : costTxt(B.cost);
      const ok = !b && free && afford(B.cost);
      return `<div class="rts-row"><span class="ic">${B.icon}</span><div class="tx"><b>${B.name}</b>${B.desc} · ${state}</div>${b ? '' : `<button type="button" data-a="build:${k}" ${ok ? '' : 'disabled'}>Build</button>`}</div>`; }).join('');
    const sRows = Object.keys(SEEDS).map((k) => { const T = SEEDS[k], ok = has('nursery') && !C.growing && C.seeds.length < cap() && afford(T.cost);
      return `<div class="rts-row"><span class="ic">${T.icon}</span><div class="tx"><b>${T.name}</b>${T.desc} · ${costTxt(T.cost)} · ${T.time}s</div><button type="button" data-a="grow:${k}" ${ok ? '' : 'disabled'}>Grow</button></div>`; }).join('');
    const html = `<button class="close" type="button" data-a="close">✕</button><h3>🏕️ Seedfield camp</h3>
      <div class="stock">${Object.keys(RES).map((r) => `${RES[r].icon} ${Math.floor(C.stock[r])} ${RES[r].name}`).join(' · ')}</div>
      <div class="q">Gather from 🪵 twig piles, 🪨 pebble piles and 💧 dew springs; walk the load back to the Heartroot.</div>
      <h4>Build</h4>${bRows}
      <h4>Battle seeds · ${C.seeds.length}/${cap()}${C.growing ? ` · growing ${SEEDS[C.growing.type].icon} <span class="pg">${Math.round(C.growing.t / SEEDS[C.growing.type].time * 100)}%</span>` : ''}</h4>${has('nursery') ? sRows : '<div class="q">Build a 🌱 Seed Nursery first.</div>'}
      <h4>Orders</h4><div style="display:flex;gap:6px;flex-wrap:wrap">${Object.keys(ORDERS).map((k) => `<button type="button" class="exp-btn${C.order === k ? ' go' : ''}" data-a="order:${k}" style="font-size:12px;padding:7px 11px;min-height:0">${ORDERS[k].icon} ${ORDERS[k].name}</button>`).join('')}</div>
      <div class="q" style="margin-top:6px">Defend and Patrol use the spot where your leader stands now.</div>`;
    // rebuild only when buttons or rows change; progress numbers update in place, so a tap never lands on a replaced button
    const pgs = [...html.matchAll(/<span class="pg">([^<]*)<\/span>/g)].map((m) => m[1]), sig = html.replace(/<span class="pg">[^<]*<\/span>/g, '');
    if (sig !== panel._sig) { panel._sig = sig; panel.innerHTML = html; } else panel.querySelectorAll('.pg').forEach((el, i) => { if (pgs[i] != null && el.textContent !== pgs[i]) el.textContent = pgs[i]; });
  }
  function startBuild(k) {
    const B = BUILDINGS[k], p = C.pads.find((x) => !x.used); if (!B || !p || !afford(B.cost) || C.buildings.some((b) => b.kind === k)) return;
    pay(B.cost); p.used = k; p.mark.visible = false; const b = addBuilding(k, p, false); b.slot = C.pads.indexOf(p);
    api.feed(`${B.icon} Building a ${B.name}…`, 'grow'); api.toast(`${B.icon} ${B.name}: stay close to build faster`, 1600); persist();
  }
  function grow(k) {
    const T = SEEDS[k]; if (!T || !has('nursery') || C.growing || C.seeds.length >= cap() || !afford(T.cost)) return;
    pay(T.cost); C.growing = { type: k, t: 0 }; api.toast(`${T.icon} Growing a ${T.name}…`, 1200); persist();
  }
  function persist() { if (!C) return; C.sv.built = C.buildings.filter((b) => b.kind !== 'heart' && b.done).map((b) => ({ kind: b.kind, slot: b.slot ?? C.pads.findIndex((p) => p.used === b.kind) })); C.sv.seeds = C.seeds.map((u) => ({ type: u.type })); try { api.save(); } catch (e) {} }

  // ------------------------------------------------------------------ simulation
  const v2 = new THREE.Vector3();
  function steer(u, tx, tz, dt, near = 0.4, spd = u.T.speed) {
    const dx = tx - u.pos.x, dz = tz - u.pos.z, d = Math.hypot(dx, dz);
    let mx = 0, mz = 0; if (d > near) { mx = dx / d; mz = dz / d; }
    // keep a little apart from other seeds
    for (const o of C.seeds) { if (o === u) continue; const ox = u.pos.x - o.pos.x, oz = u.pos.z - o.pos.z, od = Math.hypot(ox, oz); if (od < 0.6 && od > 1e-4) { mx += ox / od * 0.8; mz += oz / od * 0.8; } }
    v2.set(mx * spd, 0, mz * spd); u.vel.lerp(v2, 1 - Math.exp(-dt * 8));
    let nx = u.pos.x + u.vel.x * dt, nz = u.pos.z + u.vel.z * dt;
    for (const c of api.E().colliders) { const cx = nx - c.x, cz = nz - c.z, cd = Math.hypot(cx, cz), rr = c.r + 0.25; if (cd < rr && cd > 1e-4) { nx = c.x + cx / cd * rr; nz = c.z + cz / cd * rr; } }
    nx = Math.max(api.pathX(nz) - 14, Math.min(api.pathX(nz) + 14, nx)); u.pos.x = nx; u.pos.z = nz;
    const v = Math.hypot(u.vel.x, u.vel.z); if (v > 0.2) u.heading = Math.atan2(u.vel.x, u.vel.z);
    return d;
  }
  function foeNear(p, r) { const n = api.nearestFoe(p, r); return n ? n.f : null; }
  function strike(u, f) {
    if (u.cd > 0) return; u.cd = u.T.cd; const roll = Math.random(), dmg = u.T.dmg * (0.85 + roll * 0.3);
    u.atkT = 0.35; if (u.type === 'pod') shoot(u.pos, f.obj.position, '#b9e07a', () => { if (!f.dead) { api.hitFoe(f, dmg, u, { roll }); if (f.hp <= 0) kill(f); } });
    else { api.hitFoe(f, dmg, u, { roll }); u.obj.userData.body.position.y = 0.42; if (f.hp <= 0) kill(f); }
  }
  function kill(f) { api.killFoe(f, f.hitBy ? [...f.hitBy].filter((m) => !m.isUnit) : []); if (C) { C.stock.dew += 2; } }
  function shoot(from, to, col, onHit) {
    const scene = api.scene(), m = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: col }));
    const y0 = api.height(from.x, from.z) + 0.5; m.position.set(from.x, y0, from.z); scene.add(m);
    C.shots.push({ m, x0: from.x, y0, z0: from.z, tx: to.x, tz: to.z, ty: (to.y || api.height(to.x, to.z)) + 0.5, t: 0, life: 0.45, onHit });
  }
  function nearestNode(p, kinds) { let best = null; for (const n of C.nodes) { if (n.amt <= 0 || (kinds && !kinds.includes(n.kind))) continue; const d = Math.hypot(n.x - p.x, n.z - p.z); if (!best || d < best.d) best = { n, d }; } return best && best.n; }
  function neededKind() { const s = C.stock; const ks = ['twig', 'pebble', 'dew']; return ks.sort((a, b) => s[a] - s[b]); }
  function take(n, k = 1) { const got = Math.min(k, n.amt); n.amt -= got; const s = Math.max(0.15, n.amt / n.max); n.obj.scale.setScalar(0.4 + 0.6 * s); if (n.amt <= 0) { n.obj.visible = false; } return got; }
  function deposit(kind, n, who) { if (!n) return; C.stock[kind] = (C.stock[kind] || 0) + n; api.dmgPop({ x: C.cx, y: api.height(C.cx, C.cz), z: C.cz }, 2.6, `+${n} ${RES[kind].icon}`, 'g'); sync(); }
  const atCamp = (p) => Math.hypot(p.x - C.cx, p.z - C.cz) < 2.4;

  function seedTick(u, dt) {
    const L = api.lead(); u.cd = Math.max(0, u.cd - dt); u.t += dt;
    const aggro = C.order === 'defend' ? 5.5 : C.order === 'patrol' ? 6 : C.order === 'follow' ? 5 : 3.2;
    const anchor = C.order === 'defend' && C.point ? C.point : C.order === 'follow' ? L.pos : u.pos;
    let f = foeNear(C.order === 'defend' && C.point ? C.point : u.pos, aggro); if (!f) f = foeNear(u.pos, u.type === 'pod' ? u.T.range : 2.2);
    // raids on the camp: everyone near the camp turns to defend it
    if (!f && C.raidOn) { const rf = foeNear({ x: C.cx, z: C.cz }, 9); if (rf && Math.hypot(u.pos.x - C.cx, u.pos.z - C.cz) < 18) f = rf; }
    if (f) { const fp = f.obj.position, d = Math.hypot(fp.x - u.pos.x, fp.z - u.pos.z);
      if (d > u.T.range + f.r * 0.6) steer(u, fp.x, fp.z, dt, 0.2); else { steer(u, u.pos.x, u.pos.z, dt); u.heading = Math.atan2(fp.x - u.pos.x, fp.z - u.pos.z); strike(u, f); }
      return; }
    if (C.order === 'gather') {
      if (u.loadN >= 3 || (u.loadN > 0 && (!u.node || u.node.amt <= 0))) { if (steer(u, C.cx, C.cz, dt, 1.8) < 2.4) { deposit(u.load, u.loadN, u); u.loadN = 0; u.load = null; u.node = null; } return; }
      if (!u.node || u.node.amt <= 0) { const order = neededKind(); u.node = nearestNode(u.pos, [order[u.idx % 2 === 0 ? 0 : 1]]) || nearestNode(u.pos); if (!u.node) { steer(u, C.cx + Math.cos(u.idx) * 2.5, C.cz + Math.sin(u.idx) * 2.5, dt, 0.4); return; } }
      const n = u.node; if (steer(u, n.x + Math.cos(u.idx) * 0.6, n.z + Math.sin(u.idx) * 0.6, dt, 0.3) < 0.9) { u.gT = (u.gT || 0) + dt; if (u.gT > 0.8) { u.gT = 0; const got = take(n, 1); if (got) { u.load = n.kind; u.loadN += got; } } }
      return; }
    if (C.order === 'defend' && C.point) { const a = u.idx / Math.max(1, C.seeds.length) * 6.28, r = 1.2 + (u.idx % 2) * 0.6; steer(u, C.point.x + Math.cos(a) * r, C.point.z + Math.sin(a) * r, dt, 0.25); return; }
    if (C.order === 'patrol' && C.point) { const pts = [{ x: C.cx, z: C.cz }, C.point], tgt = pts[u.leg % 2]; if (steer(u, tgt.x + Math.cos(u.idx) * 0.8, tgt.z + Math.sin(u.idx) * 0.8, dt, 0.5) < 1.2) u.leg++; return; }
    // follow: a loose crowd behind the leader
    const back = 1.8 + (u.idx >> 1) * 0.8, lat = (u.idx % 2 ? 1 : -1) * (0.7 + (u.idx >> 2) * 0.5), hx = Math.sin(L.heading), hz = Math.cos(L.heading);
    steer(u, anchor.x - hx * back + hz * lat, anchor.z - hz * back - hx * lat, dt, 0.4, u.T.speed * 1.15);
  }
  function hurtUnit(u, f) {
    f.cd = 1.2; f.lunge = 0.25; const dmg = f.dmg * (u.building ? 0.7 : 1); u.hp -= dmg; u.flash = 0.25;
    api.dmgPop(u.pos.y != null ? { x: u.pos.x, y: api.height(u.pos.x, u.pos.z), z: u.pos.z } : u.pos, u.building ? 2.4 : 1.0, Math.round(dmg), 'm', u.building ? BUILDINGS[u.kind] ? BUILDINGS[u.kind].name : 'Heartroot' : '');
    if (u.building) { u.hbFg.visible = true; if (u.hp <= 0) wreck(u); else if (!u.warned) { u.warned = true; api.toast(`⚠️ The ${u.kind === 'heart' ? 'Heartroot' : BUILDINGS[u.kind].name} is under attack!`, 1800); } }
    else if (u.hp <= 0) { const i = C.seeds.indexOf(u); if (i >= 0) C.seeds.splice(i, 1); api.scene().remove(u.obj); api.burst(u.pos.x, api.height(u.pos.x, u.pos.z) + 0.4, u.pos.z, '#c9a76a', 10, 2); api.feed(`🥀 A ${u.T.name} wilted`); C.seeds.forEach((s, j) => (s.idx = j)); persist(); renderCmd(); }
  }
  function wreck(b) {
    if (b.kind === 'heart') { b.hp = 1; api.toast('The Heartroot holds on, but the raid scattered your stock!', 2200); for (const r in C.stock) C.stock[r] = Math.floor(C.stock[r] * 0.6); return; }
    const i = C.buildings.indexOf(b); if (i >= 0) C.buildings.splice(i, 1); api.scene().remove(b.obj); api.scene().remove(b.hbFg); const ci = api.E().colliders.indexOf(b.coll); if (ci >= 0) api.E().colliders.splice(ci, 1);
    const p = C.pads.find((x) => x.used === b.kind); if (p) { p.used = null; p.mark.visible = true; } api.feed(`💥 The ${BUILDINGS[b.kind].name} was knocked down!`, 'help'); persist();
  }
  function raid() {
    const E = api.E(), R = E.R, n = 2 + R.danger + Math.min(3, C.raidN), z = C.cz - 30;
    for (let i = 0; i < n; i++) { const x = api.pathX(z) + (Math.random() - 0.5) * 6; const f = api.spawnFoe(Math.random() < 0.8 ? 'rot' : R.foes[(Math.random() * R.foes.length) | 0], x, z - Math.random() * 4, 1 + C.raidN * 0.15); f.raid = true; f.sense = Math.max(f.sense, 9); f.home.set(C.cx, 0, C.cz); }
    C.raidN++; C.raidOn = true; api.toast(`⚠️ Seed Rots! ${n} march out of the Rotlands`, 2200); api.feed('⚠️ Seed Rots are coming for the camp. Seeds, defend!', 'help');
  }
  /** foes ask the camp for a target closer than the Sprout they had: seeds and buildings. */
  function targetFor(f, d) {
    if (!C) return null; let best = null, bd = d; const fp = f.obj.position;
    for (const u of C.seeds) { const dd = Math.hypot(u.pos.x - fp.x, u.pos.z - fp.z); if (dd < bd && dd < f.sense) { bd = dd; best = u; } }
    for (const b of C.buildings) { const dd = Math.hypot(b.x - fp.x, b.z - fp.z) - b.r; if (dd < bd && (dd < f.sense * (f.raid ? 2.5 : 0.6))) { bd = dd; best = b; } }
    return best ? { u: best, d: Math.max(0.01, bd) } : null;
  }
  /** a raider with nothing to chase walks to the camp. */
  function raidGoal(f) { return C && f.raid ? { x: C.cx, z: C.cz } : null; }

  function tick(dt) {
    if (!C) return; const E = api.E(), L = api.lead(); if (!E || E.phase !== 'play') return;
    // buildings: construction, towers, health bars
    for (const b of C.buildings) {
      if (!b.done) { const near = api.alive().filter((m) => Math.hypot(m.pos.x - b.x, m.pos.z - b.z) < 3.2).length; b.prog = Math.min(1, b.prog + dt / BUILDINGS[b.kind].time * (1 + near)); b.obj.scale.setScalar(0.25 + 0.75 * b.prog); b.obj.position.y = api.height(b.x, b.z) + Math.sin(E.t * 30) * 0.01 * (near ? 1 : 0);
        if (b.prog >= 1) { b.done = true; b.obj.scale.setScalar(1); api.burst(b.x, api.height(b.x, b.z) + 1, b.z, '#ffe27a', 20, 2.5); api.feed(`${BUILDINGS[b.kind].icon} The ${BUILDINGS[b.kind].name} is ready!`, 'grow'); api.toast(`${BUILDINGS[b.kind].icon} ${BUILDINGS[b.kind].name} built!`, 1500); persist(); if (C.panelOpen) renderPanel(); } }
      if (b.done && b.kind === 'tower') { b.cd = Math.max(0, b.cd - dt); const T = BUILDINGS.tower; const f = foeNear({ x: b.x, z: b.z }, T.range); if (f && b.cd <= 0) { b.cd = T.cd; const top = { x: b.x, z: b.z }; const sh = { x: top.x, z: top.z };
          shoot(sh, f.obj.position, '#ffd24d', () => { if (!f.dead) { api.hitFoe(f, T.dmg * (0.9 + Math.random() * 0.2), null, { strong: true, area: true }); if (f.hp <= 0) kill(f); } }); C.shots[C.shots.length - 1].y0 += 2.4; } }
      if (b.hbFg.visible) { b.hbFg.scale.x = Math.max(0.001, b.hp / b.max); b.hbFg.quaternion.copy(api.camera().quaternion); if (b.hp >= b.max) b.hbFg.visible = false; }
      if (b.done && b.hp < b.max && !foeNear({ x: b.x, z: b.z }, 8)) b.hp = Math.min(b.max, b.hp + dt * 4);
    }
    // the nursery grows one seed at a time
    if (C.growing) { C.growing.t += dt; if (C.growing.t >= SEEDS[C.growing.type].time) { const u = spawnSeed(C.growing.type); const nb = C.buildings.find((b) => b.kind === 'nursery'); if (nb) { u.pos.set(nb.x, 0, nb.z + 1.2); } C.growing = null; persist(); renderCmd(); if (C.panelOpen) renderPanel(); } }
    // seeds
    for (const u of [...C.seeds]) { seedTick(u, dt); const y = api.height(u.pos.x, u.pos.z); u.obj.position.set(u.pos.x, y + Math.abs(Math.sin(u.t * (Math.hypot(u.vel.x, u.vel.z) > 0.3 ? 10 : 3))) * 0.06, u.pos.z); u.obj.rotation.y = u.heading;
      const bd = u.obj.userData.body; bd.position.y += (0.3 - bd.position.y) * Math.min(1, dt * 10); u.flash = Math.max(0, u.flash - dt); bd.material.emissive && bd.material.emissive.set(u.flash > 0 ? '#ff6a6a' : '#000000');
      u.obj.userData.ring.material.color.set(u.loadN ? RES[u.load].col : '#7fd3ff'); animateSeed(u, dt); }
    // shots
    for (let i = C.shots.length - 1; i >= 0; i--) { const s = C.shots[i]; s.t += dt; const k = Math.min(1, s.t / s.life); s.m.position.set(s.x0 + (s.tx - s.x0) * k, s.y0 + (s.ty - s.y0) * k + Math.sin(k * Math.PI) * 0.8, s.z0 + (s.tz - s.z0) * k);
      if (k >= 1) { api.scene().remove(s.m); s.m.geometry.dispose(); s.m.material.dispose(); C.shots.splice(i, 1); try { s.onHit(); } catch (e) {} } }
    // Sprouts gather too: the leader by walking onto a pile, companions under the 🪓 Gather tactic
    for (const m of api.alive()) { const cr = C.carry.get(m) || { kind: null, n: 0, t: 0 }; C.carry.set(m, cr);
      if (cr.n && atCamp(m.pos)) { deposit(cr.kind, cr.n, m); if (m === L) api.say(m, 'happy', '😊', null); cr.n = 0; cr.kind = null; }
      if (cr.n >= 5 || api.nearestFoe(m.pos, 3)) continue;
      const n = nearestNode(m.pos); if (n && Math.hypot(n.x - m.pos.x, n.z - m.pos.z) < 1.3 && (!cr.kind || cr.kind === n.kind)) { cr.t += dt; if (cr.t > 0.6) { cr.t = 0; const got = take(n, 1); if (got) { cr.kind = n.kind; cr.n += got; api.dmgPop({ x: n.x, y: api.height(n.x, n.z), z: n.z }, 1.2, `+1 ${RES[n.kind].icon}`, 'g'); if (m === L && cr.n === 5) api.toast(`${RES[n.kind].icon} Full load: walk it back to the camp`, 1400); } } } }
    // raids
    const anyBuilt = C.buildings.some((b) => b.kind !== 'heart');
    if (anyBuilt) { C.raidT -= dt; if (C.raidT <= 0) { C.raidT = 110 + Math.random() * 40; raid(); } }
    if (C.raidOn && !E.foes.some((f) => f.raid && !f.dead)) { C.raidOn = false; api.feed('🎉 The Seed Rots are beaten back. The camp held!', 'grow'); C.stock.dew += 5; sync(); }
    // UI
    campBtn.classList.toggle('on', Math.hypot(L.pos.x - C.cx, L.pos.z - C.cz) < 5);
    if (!campBtn.classList.contains('on') && C.panelOpen) { C.panelOpen = false; panel.classList.remove('on'); }
    C.syncT = (C.syncT || 0) - dt; if (C.syncT <= 0) { C.syncT = 0.4; sync(); if (C.panelOpen) renderPanel(); }
  }
  /** companions under the 🪓 Gather tactic: returns true when it took over this frame. */
  function companionGather(m, dt, goTo) {
    if (!C) return false; const cr = C.carry.get(m) || { kind: null, n: 0, t: 0 }; C.carry.set(m, cr);
    if (cr.n >= 5 || (cr.n && !nearestNode(m.pos, [cr.kind]))) { goTo(m, C.cx, C.cz, dt, 1.5); return true; }
    const n = (cr.kind && nearestNode(m.pos, [cr.kind])) || nearestNode(m.pos, [neededKind()[m.idx % 3]]) || nearestNode(m.pos); if (!n) return false;
    goTo(m, n.x + 0.5, n.z + 0.5, dt, 0.4); return true;
  }
  function finish() { if (C) persist(); }
  return { setup, tick, targetFor, raidGoal, hurtUnit, companionGather, finish, active: () => !!C, state: () => C && { stock: { ...C.stock }, buildings: C.buildings.map((b) => ({ kind: b.kind, done: b.done, prog: +b.prog.toFixed(2), hp: Math.round(b.hp) })), seeds: C.seeds.map((u) => ({ type: u.type, hp: Math.round(u.hp), load: u.loadN, x: +u.pos.x.toFixed(1), z: +u.pos.z.toFixed(1) })), order: C.order, nodes: C.nodes.filter((n) => n.amt > 0).length, raidT: Math.round(C.raidT), raidOn: !!C.raidOn, growing: C.growing && { ...C.growing } },
    _C: () => C, order, startBuild: (k) => startBuild(k), grow: (k) => grow(k), raid: () => C && raid() };
}

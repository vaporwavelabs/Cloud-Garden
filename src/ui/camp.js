// Tree camps: Sprouts gather twigs and rocks, craft twine and rope, and build a camp up in a great tree.
//   twigs and rocks are found lying about; twine = 2 twigs + 1 rock (the rock scrapes the bark into fibres);
//   rope = 2 twine + 1 twig; a camp = 3 rope + 6 twigs, built while standing by a great tree.
// A camp is a rest spot: Sprouts near it get their health and energy back, and a roaming Sprout rests there
// instead of walking back to the Cloud Lift. Materials and camps are saved (game state `camp`).
import * as THREE from 'three';

export const RECIPES = { twine: { twig: 2, rock: 1 }, rope: { twine: 2, twig: 1 }, camp: { rope: 3, twig: 6 } };
export const MATS = { twig: { icon: '🪵', name: 'Twigs' }, rock: { icon: '🪨', name: 'Rocks' }, twine: { icon: '🧵', name: 'Twine' }, rope: { icon: '🪢', name: 'Rope' } };

export function createCamps(api) {
  let C = null, card = null, btn = null;
  const state = () => { const S = api.S(); S.camp = S.camp || { mats: { twig: 0, rock: 0, twine: 0, rope: 0 }, built: {} }; for (const k in MATS) S.camp.mats[k] = S.camp.mats[k] | 0; return S.camp; };
  const tier = () => Math.max(1, (api.tier && api.tier()) || 1);
  /** each campaign a camp costs more (Thalrex: "required resources are higher and harder to find") */
  const cost = (r) => (r === 'camp' ? { rope: Math.min(6, 2 + tier()), twig: Math.min(14, 4 + 2 * tier()) } : RECIPES[r]);
  const NEED = (r) => { const c = cost(r); return Object.keys(c).map((k) => `${c[k]} ${MATS[k].icon}`).join(' + '); };
  const lying = () => Math.max(10, 26 - 3 * tier());   // how many twig bundles and rocks lie about
  const can = (r) => { const m = state().mats, c = cost(r); return Object.keys(c).every((k) => m[k] >= c[k]); };
  const pay = (r) => { const m = state().mats, c = cost(r); for (const k in c) m[k] -= c[k]; };
  const PY = 3.4;   // height of the camp deck and of the sitting limb
  const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...o });

  function greatTree(x, z) { const g = new THREE.Group(), y = api.height(x, z); g.position.set(x, y, z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.45, 9.5, 12), M('#6b4a2e')); trunk.position.y = 4.75; trunk.castShadow = true; g.add(trunk);
    for (let i = 0; i < 5; i++) { const a = i * 1.257, r = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.6, 6), M('#5e4028')); r.position.set(Math.cos(a) * 1.5, 0.5, Math.sin(a) * 1.5); r.rotation.z = Math.cos(a) * 0.9; r.rotation.x = -Math.sin(a) * 0.9; g.add(r); }   // roots
    for (const [dx, dy, dz, s] of [[0, 11, 0, 3.6], [2.2, 9.8, 0.8, 2.5], [-2, 10, -1, 2.7], [0.4, 9.6, -2.3, 2.3], [-0.8, 9.9, 2.2, 2.4]]) { const c = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), M('#3f7d3a', { flatShading: true })); c.position.set(dx, dy, dz); c.castShadow = true; g.add(c); }
    { const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 3.4, 8), M('#6b4a2e')); limb.rotation.z = -Math.PI / 2 + 0.12; limb.position.set(2.3, PY + 0.2, 0); limb.castShadow = true; g.add(limb);   // a stout limb to sit on
      for (let k = 0; k < 7; k++) { const nub = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.2), M('#4f3722')); nub.position.set(1.22 + (k % 2) * 0.06, 0.5 + k * 0.45, (k % 2 ? 0.22 : -0.22)); g.add(nub); } }   // hand-holds up the trunk
    api.scene().add(g); return g; }
  function campMesh() { const g = new THREE.Group(), wood = M('#a27845'), dark = M('#6e5030');
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.5, 0.22, 16), wood); deck.position.y = PY; deck.castShadow = deck.receiveShadow = true; g.add(deck);
    for (let i = 0; i < 8; i++) { const a = i * 0.785, br = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.4, 5), dark); br.position.set(Math.cos(a) * 1.9, PY - 1.0, Math.sin(a) * 1.9); br.rotation.z = Math.cos(a) * 0.55; br.rotation.x = -Math.sin(a) * 0.55; g.add(br);   // braces under the deck
      if (i === 2) continue; const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 5), dark); post.position.set(Math.cos(a) * 2.5, PY + 0.5, Math.sin(a) * 2.5); g.add(post); }
    const rail = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.035, 5, 28, 5.3), M('#c9b07a')); rail.rotation.x = Math.PI / 2; rail.rotation.z = 2.1; rail.position.y = PY + 0.85; g.add(rail);   // rope rail with a gap at the ladder
    const tent = new THREE.Mesh(new THREE.ConeGeometry(1.15, 1.5, 4), M('#e9d9a8', { flatShading: true })); tent.position.set(-1.35, PY + 0.86, -0.6); tent.rotation.y = 0.6; tent.castShadow = true; g.add(tent);
    const door = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.9, 3), M('#4a3a26')); door.position.set(-0.95, PY + 0.56, -0.05); door.rotation.y = 0.6; g.add(door);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), M('#ffe2a6', { emissive: '#ffc873', emissiveIntensity: 2 })); lamp.position.set(1.5, PY + 1.25, 1.2); g.add(lamp); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.2, 5), dark); pole.position.set(1.5, PY + 0.6, 1.2); g.add(pole);
    const light = new THREE.PointLight('#ffc27a', 9, 9, 2); light.position.set(1.5, PY + 1.3, 1.2); g.add(light);
    // rope ladder on the south-east side (where the rail has its gap)
    const la = 2 * 0.785, lx = Math.cos(la) * 2.62, lz = Math.sin(la) * 2.62; for (const s of [-0.28, 0.28]) { const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, PY, 5), M('#c9b07a')); rope.position.set(lx + s, PY / 2, lz); g.add(rope); }
    for (let k = 0; k < 8; k++) { const rung = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.07), dark); rung.position.set(lx, 0.3 + k * 0.4, lz); g.add(rung); }
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.42), M('#ff7a59', { side: THREE.DoubleSide })); flag.position.set(-1.35, PY + 2.0, -0.6); g.add(flag);
    return g; }
  let nodeGeo = null;
  function nodeMesh(kind) { nodeGeo = nodeGeo || { twig: new THREE.CylinderGeometry(0.05, 0.07, 0.9, 6), rock: new THREE.DodecahedronGeometry(0.26, 0), tm: M('#8a6238', { emissive: '#3a2410', emissiveIntensity: 0.5 }), rm: M('#9a9aa2', { emissive: '#2a2a30', emissiveIntensity: 0.5, flatShading: true }) };
    const g = new THREE.Group(); if (kind === 'rock') { const r = new THREE.Mesh(nodeGeo.rock, nodeGeo.rm); r.position.y = 0.2; r.castShadow = true; g.add(r); }
    else for (const [rz, ry, dx] of [[1.45, 0.3, 0], [1.5, 1.4, 0.1], [1.35, 2.5, -0.1]]) { const t = new THREE.Mesh(nodeGeo.twig, nodeGeo.tm); t.rotation.set(0, ry, rz); t.position.set(dx, 0.09, 0); t.castShadow = true; g.add(t); }
    g.traverse((o) => { o.userData.shared = true; }); return g; }

  function setup() {
    C = null; const E = api.E(); if (!E || E.R.grid) { ui(); return; }
    const rk = api.region(); let s = 0; for (const ch of rk) s = (s * 31 + ch.charCodeAt(0)) % 2147483647; s = s * 7 + 101; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    C = { trees: [], nodes: [], t: 0, uiT: 0 }; const built = state().built[rk] || [];
    for (let i = 0, tries = 0; i < 2 && tries < 80; tries++) { const q = api.spot(rnd, 5 + rnd() * 5); if (!q || api.blocked(q.x, q.z, 3.2) || api.dist(q, api.LIFT) < 12 || C.trees.some((t) => api.dist(t, q) < 16)) continue;
      const t = { i, x: q.x, z: q.z, obj: greatTree(q.x, q.z), camp: null }; api.colliders().push({ x: q.x, z: q.z, r: 1.35 }); C.trees.push(t); if (built.includes(i)) raise(t, true); i++; }
    for (let k = 0, tries = 0, n = lying(); k < n && tries < 200; tries++) { const q = api.spot(rnd, rnd() * 10); if (!q || api.blocked(q.x, q.z, 0.6) || api.dist(q, api.LIFT) < 4) continue; addNode(k % 5 < 3 ? 'twig' : 'rock', q); k++; }
    ui(); }
  function raise(t, quiet) { t.camp = campMesh(); t.camp.position.copy(t.obj.position); api.scene().add(t.camp); t.grow = quiet ? 1 : 0; t.camp.scale.setScalar(quiet ? 1 : 0.01); }
  const nearTree = (p, r = 4.2) => (C ? C.trees.find((t) => api.dist(t, p) < r) : null);
  function craft(r, quiet) { if (!can(r)) return false; pay(r); state().mats[r]++; if (!quiet) api.toast(`${MATS[r].icon} Crafted ${MATS[r].name.toLowerCase()}`, 1000); api.save(); ui(); return true; }
  function build(m, quiet) { const t = C && nearTree(m.pos); if (!t || t.camp || !can('camp')) return false; pay('camp'); const st = state(), rk = api.region(); (st.built[rk] = st.built[rk] || []).push(t.i); raise(t, false);
    api.burst(t.x, api.height(t.x, t.z) + 3.6, t.z, '#ffe9a8', 30, 4); api.feed(`🏕️ ${m.name} built a camp in the great tree! Sprouts rest and heal here`, 'grow'); if (!quiet) api.toast('🏕️ Camp built!', 1800); api.save(); ui(); return true; }
  function addNode(kind, q) { const obj = nodeMesh(kind); obj.position.set(q.x, api.height(q.x, q.z), q.z); obj.rotation.y = Math.random() * 6.28; api.scene().add(obj); C.nodes.push({ kind, x: q.x, z: q.z, obj }); }
  function tick(dt) { if (!C) return; C.t += dt; C.uiT -= dt; const team = api.alive(), L = api.lead();
    C.respT = (C.respT || 0) + dt; if (C.respT > Math.min(21, 6 + 3 * tier()) && C.nodes.length < lying()) { C.respT = 0; const q = api.spot(Math.random, Math.random() * 10); if (q && !api.blocked(q.x, q.z, 0.6) && api.dist(q, api.LIFT) > 4) { C.drop = (C.drop || 0) + 1; addNode(C.drop % 3 === 2 ? 'rock' : 'twig', q); } }   // fallen twigs and loose rocks keep turning up
    for (let i = C.nodes.length - 1; i >= 0; i--) { const n = C.nodes[i], who = team.find((m) => Math.abs(m.pos.x - n.x) < 1.1 && Math.abs(m.pos.z - n.z) < 1.1); if (!who) continue;
      const got = n.kind === 'twig' ? 2 : 1; state().mats[n.kind] += got; api.scene().remove(n.obj); C.nodes.splice(i, 1); api.burst(n.x, api.height(n.x, n.z) + 0.4, n.z, n.kind === 'twig' ? '#c79a5a' : '#c9c9d2', 8, 1.6); api.feed(`${MATS[n.kind].icon} ${who.name} found ${got > 1 ? got + ' twigs' : 'a rock'}`); C.dirty = true; }
    for (const t of C.trees) { if (!t.camp) continue; if (t.grow < 1) { t.grow = Math.min(1, t.grow + dt * 1.4); const k = 1 - (1 - t.grow) ** 3; t.camp.scale.set(k, k, k); }
      for (const m of team) if (api.dist(t, m.pos) < 4.5 && !api.nearestFoe(m.pos, 6)) { m.st.health = Math.min(api.maxHealth(m.st), m.st.health + 4 * dt); m.st.energy = Math.min(100, m.st.energy + 6 * dt); } }
    if (C.uiT <= 0) { C.uiT = 0.3; if (C.dirty) { C.dirty = false; api.save(); if (card && !card.hidden) ui(); }
      const t = L && (L.perch ? L.perch.t : nearTree(L.pos)); if (!btn) { btn = document.createElement('button'); btn.type = 'button'; btn.className = 'exp-door exp-campb'; btn.addEventListener('click', () => { const L2 = api.lead(); if (L2.perch) { down(); return; } const t2 = nearTree(L2.pos); if (t2 && !t2.camp && can('camp')) build(L2); else if (t2) up(t2); }); api.ui.appendChild(btn); }
      const txt = !t ? '' : L.perch ? (L.perch.dir > 0 ? '🧗 Climb down' : '🧗 Climbing down…') : t.camp ? '🧗 Climb up to the camp' : can('camp') ? '🏕️ Build camp' : '🧗 Climb the tree'; btn.hidden = !t; if (t && btn.textContent !== txt) btn.textContent = txt; } }
  // ---- climbing: up the rope ladder to the camp deck, or up the hand-holds to the limb of a tree without a camp ----
  const DECK = [0.6, -0.4, 2.3, -1.3, 1.3, 3.0];   // where on the deck each Sprout sits (angles; the tent is on the far side)
  function up(tree) { const t = tree || (api.lead() && nearTree(api.lead().pos, 6)); if (!t) return false; let n = 0; api.alive().forEach((m, i) => { if (m.perch) return; m.perch = { t, k: 0, dir: 1, i, fx: m.pos.x, fz: m.pos.z }; n++; });
    if (n) api.feed(t.camp ? `🧗 ${api.lead().name} climbs the rope ladder to the camp` : `🧗 ${api.lead().name} climbs the great tree`, 'grow'); return n > 0; }
  function down() { let n = 0; for (const m of api.team()) if (m.perch && m.perch.dir > 0) { m.perch.dir = -1; n++; } return n > 0; }
  /** one frame of a climbing or perched Sprout: sets its place and heading (explore.js calls this instead of walking it) */
  function perch(m, dt) { const p = m.perch, t = p.t, gy = api.height(t.x, t.z); p.k = Math.max(0, Math.min(1, p.k + p.dir * dt / 2.2));
    const camp = !!t.camp, bx = camp ? t.x : t.x + 1.5, bz = camp ? t.z + 2.75 : t.z + (p.i % 2 ? 0.25 : -0.25), top = gy + PY + (camp ? 0.11 : 0.5);
    const a = DECK[p.i % DECK.length], sx = camp ? t.x + Math.cos(a) * 1.85 : t.x + 1.9 + (p.i % 4) * 0.55, sz = camp ? t.z + Math.sin(a) * 1.85 : t.z;
    let x, y, z; if (p.k < 0.25) { const u = p.k / 0.25; x = p.fx + (bx - p.fx) * u; z = p.fz + (bz - p.fz) * u; y = api.height(x, z); m.heading = Math.atan2(bx - p.fx, bz - p.fz); }
    else if (p.k < 0.8) { const u = (p.k - 0.25) / 0.55; x = bx; z = bz; y = gy + (top - gy) * u + Math.abs(Math.sin(u * 22)) * 0.05; m.heading = Math.atan2(t.x - bx, t.z - bz); }
    else { const u = (p.k - 0.8) / 0.2; x = bx + (sx - bx) * u; z = bz + (sz - bz) * u; y = top; if (u >= 1) m.heading += (Math.atan2(sx - t.x, sz - t.z) - m.heading) * Math.min(1, dt * 4); else m.heading = Math.atan2(sx - bx, sz - bz); }
    m.pos.set(x, y, z); m.vel.set(0, 0, 0); if (p.dir < 0 && p.k <= 0) { m.perch = null; } return p.k > 0 && p.k < 1; }
  /** a roaming Sprout crafts whatever it can and builds when it stands by a free great tree */
  function auto(m, limit = 2) { if (!C || C.trees.filter((t) => t.camp).length >= limit) return null; while (!can('camp') && state().mats.rope < cost('camp').rope && (craft('rope', true) || craft('twine', true))) { /* keep crafting */ }
    const free = C.trees.filter((t) => !t.camp); if (free.length && can('camp')) { const t = free.sort((a, b) => api.dist(a, m.pos) - api.dist(b, m.pos))[0]; if (api.dist(t, m.pos) < 3.6) { build(m, true); return null; } return { x: t.x + 2.2, z: t.z + 2.2, why: 'camp' }; }
    if (!free.length) return null; let b = null; for (const n of C.nodes) { const d = api.dist(n, m.pos); if (d < 16 && (!b || d < b.d)) b = { d, x: n.x, z: n.z, why: 'gather' }; } return b; }
  const restSpot = (p) => { let b = null; if (C) for (const t of C.trees) if (t.camp) { const d = api.dist(t, p); if (!b || d < b.d) b = { d, x: t.x + 2.2, z: t.z + 2.2 }; } return b; };

  function ui() { if (!card || card.hidden) return; const st = state(), m = st.mats, L = api.lead(), t = C && L && nearTree(L.pos), n = C ? C.trees.filter((x) => x.camp).length : 0;
    card.querySelector('.kn-box').innerHTML = `<h3>🏕️ Camp and crafting</h3>
      <p class="cp-mats">${Object.keys(MATS).map((k) => `<span>${MATS[k].icon} ${m[k]} ${MATS[k].name}</span>`).join('')}</p>
      <p>Twigs 🪵 and rocks 🪨 lie about on the ground. Walk over them to pick them up.</p>
      <p><button type="button" data-c="twine" ${can('twine') ? '' : 'disabled'}>🧵 Make twine</button> needs ${NEED('twine')}</p>
      <p><button type="button" data-c="rope" ${can('rope') ? '' : 'disabled'}>🪢 Make rope</button> needs ${NEED('rope')}</p>
      <p><button type="button" data-c="camp" ${C && t && !t.camp && can('camp') ? '' : 'disabled'}>🏕️ Build camp</button> needs ${NEED('camp')}, standing by a great tree</p>
      <p>${!C ? 'No great trees on this level.' : `Great trees here: ${C.trees.length}, camps built: ${n}. ${t ? (t.camp ? 'This tree has a camp.' : 'You are by a free great tree.') : 'Find a great tree (the tallest ones, with thick roots).'}`}</p>
      <p>Campaign ${tier()}: camps and materials last until the Sprout returns to the garden.</p><p>A camp is a rest spot: Sprouts near it get health and energy back.</p><small class="cp-x">Tap here to close</small>`; }
  function open() { if (!card) { card = document.createElement('div'); card.className = 'exp-know exp-camp'; card.innerHTML = '<div class="kn-box"></div>'; api.ui.appendChild(card);
      card.addEventListener('click', (e) => { const b = e.target.closest('button[data-c]'); if (b) { const k = b.dataset.c; if (k === 'camp') { if (build(api.lead())) card.hidden = true; } else craft(k); return; } if (e.target === card || e.target.closest('.cp-x')) card.hidden = true; }); }
    card.hidden = false; ui(); }
  /** back in the garden: the campaign is over, so its camps and gathered materials are gone (Thalrex: "camps are temp for that campaign") */
  function finish() { if (btn) btn.hidden = true; if (card) card.hidden = true; if (C) { const st = state(); st.built[api.region()] = []; for (const k in MATS) st.mats[k] = 0; api.save(); } C = null; }
  return { setup, tick, finish, open, auto, trees: () => (C ? C.trees : []), restSpot, craft, build, up, down, perch, nearTree: (p, r) => nearTree(p, r), state: () => ({ mats: { ...state().mats }, trees: C ? C.trees.map((t) => ({ x: +t.x.toFixed(1), z: +t.z.toFixed(1), camp: !!t.camp })) : [], nodes: C ? C.nodes.length : 0 }), _C: () => C };
}

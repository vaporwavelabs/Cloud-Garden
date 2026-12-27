// The Sprout's goal loop on a level (Thalrex's design):
//   gather and survive, level up, build a camp → clear the Rot thicket to free the wild Sprout that only grows there →
//   gather again and build a second camp (every extra Sprout needs its own) → plant the wild Sprout there →
//   cross the two → take the crossed Sprout to the Bark Warden, which nothing else can hurt → the next level opens.
// The stage is worked out from what has been done, and what has been done is saved per level (game state `quest`).
// A roaming Sprout (roam.js) follows the loop by itself through next().
import * as THREE from 'three';

export const STAGES = [
  { id: 'level', icon: '⭐', text: (q) => `Survive and grow to level ${q.needLv} (fly home to level up)` },
  { id: 'camp1', icon: '🏕️', text: () => 'Gather twigs and rocks and build a camp in a great tree' },
  { id: 'clear', icon: '⚔️', text: (q) => `Clear the Rot thicket to free the wild ${q.wild.name} Sprout` },
  { id: 'camp2', icon: '🏕️', text: () => 'Gather again and build a second camp for the wild Sprout' },
  { id: 'plant', icon: '🌱', text: () => 'Plant the wild Sprout at the second camp' },
  { id: 'cross', icon: '✨', text: () => 'Cross your Sprout with the wild Sprout' },
  { id: 'boss', icon: '👹', text: () => 'Take the crossed Sprout to the Bark Warden and defeat it' },
];
const WILD = { meadow: { name: 'Sunpetal', col: '#ffcf3d' }, pinewood: { name: 'Pinecone', col: '#8a5a2b' }, river: { name: 'Reedling', col: '#3fb6c9' }, frost: { name: 'Snowbell', col: '#bfe6ff' }, seedfield: { name: 'Clover', col: '#58c95a' }, battlelab: { name: 'Emberbud', col: '#ff7a3d' } };
const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

export function createQuest(api) {
  let Q = null, btn = null, card = null;
  const rec = () => { const S = api.S(), k = api.region(); S.quest = S.quest || {}; return S.quest[k] || (S.quest[k] = { found: false, planted: false, crossed: false, boss: false, round: 1 }); };
  const campsBuilt = () => { const c = api.S().camp; return ((c && c.built && c.built[api.region()]) || []).length; };
  let ckey = null;   // the Sprout whose campaign this is (the leader when the trip started)
  const tier = () => { const S = api.S(); S.campaign = S.campaign || {}; return (ckey && S.campaign[ckey]) || 1; };
  function info() { const r = rec(), L = api.lead(), R = api.E().R, needLv = Math.min(9, (R.danger || 1) + tier()), wild = WILD[api.region()] || { name: 'Wildling', col: '#c98bff' };
    const done = { level: !!L && (L.st.level || 1) >= needLv, camp1: campsBuilt() >= 1, clear: r.found, camp2: campsBuilt() >= 2, plant: r.planted, cross: r.crossed, boss: r.boss };
    let stage = 'done'; for (const s of STAGES) if (!done[s.id]) { stage = s.id; break; } return { r, needLv, wild, done, stage }; }

  function sproutling(col, col2) { const g = new THREE.Group(), body = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10, 0, 6.2832, 0, 1.5708), M(col)); body.position.y = 0.34; body.castShadow = true;
    const low = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10, 0, 6.2832, 1.5708, 1.5708), M(col2 || col)); low.position.y = 0.34; low.castShadow = true; g.add(body, low);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.3, 5), M('#4f9a3a')); stem.position.y = 0.8; g.add(stem);
    for (const s of [-1, 1]) { const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), M('#6fd04f')); leaf.scale.set(1.3, 0.35, 0.7); leaf.position.set(s * 0.15, 0.95, 0); leaf.rotation.z = s * 0.5; g.add(leaf); }
    const em = new THREE.MeshBasicMaterial({ color: '#201a2a' }); for (const s of [-0.12, 0.12]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), em); e.position.set(s, 0.42, 0.3); g.add(e); } g.userData.body = body; return g; }
  function thicketMesh(col) { const g = new THREE.Group(), dark = M('#2b2030'); for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283, c = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.6 + (i % 3) * 0.5, 5), dark); c.position.set(Math.cos(a) * 1.5, 0.8, Math.sin(a) * 1.5); c.rotation.z = Math.cos(a) * 0.5; c.rotation.x = -Math.sin(a) * 0.5; c.castShadow = true; g.add(c); }
    const glow = new THREE.Mesh(new THREE.SphereGeometry(1.25, 14, 10), new THREE.MeshBasicMaterial({ color: '#8a3fd0', transparent: true, opacity: 0.28, depthWrite: false })); glow.position.y = 0.8; g.add(glow);
    const wild = sproutling(col); wild.scale.setScalar(0.8); g.add(wild); g.userData = { glow, wild, thorns: g.children.slice(0, 11) }; return g; }

  function setup() { Q = null; const E = api.E(); ckey = E && api.lead() ? api.lead().key : null; if (!E || E.R.grid || E.R.rts) return; const { r, wild } = info(), rk = api.region();
    let s = 17; for (const ch of rk) s = (s * 131 + ch.charCodeAt(0)) % 2147483647; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    let at = null; for (let i = 0; i < 80 && !at; i++) { const q = api.spot(rnd, 6 + rnd() * 4, 0.45 + rnd() * 0.3); if (q && !api.blocked(q.x, q.z, 3) && api.dist(q, api.LIFT) > 22 && !api.trees().some((t) => api.dist(t, q) < 9)) at = q; }
    if (!at) return; const obj = thicketMesh(wild.col); obj.position.set(at.x, api.height(at.x, at.z), at.z); api.scene().add(obj);
    Q = { at, obj, guards: [], ally: null, plantObj: null, warden: null, t: 0, uiT: 0, stage: null };
    if (r.found) open(true); else for (let i = 0, n = 4 + (E.R.danger || 1) + Math.min(4, tier() - 1); i < n; i++) { const a = i / n * 6.283, f = api.spawnFoe(E.R.foes[i % E.R.foes.length], at.x + Math.cos(a) * 3, at.z + Math.sin(a) * 3, 1.15 + 0.1 * tier()); f.thicket = true; f.home.set(at.x, 0, at.z); Q.guards.push(f); }
    if (r.planted && !r.crossed) plantMesh(); if (r.crossed) ally(true); if (r.crossed && !r.boss) warden(); }
  function open(quiet) { const u = Q.obj.userData; u.glow.visible = false; u.wild.visible = false; for (const t of u.thorns) { t.rotation.z *= 2.4; t.rotation.x *= 2.4; t.position.y = 0.25; } if (!quiet) api.burst(Q.at.x, api.height(Q.at.x, Q.at.z) + 1, Q.at.z, '#c98bff', 30, 4); }
  const camp2 = () => { const c = api.S().camp, b = (c && c.built && c.built[api.region()]) || [], t = api.trees(); return b.length >= 2 ? t.find((x) => x.i === b[1]) || t[1] : null; };
  function plantMesh() { const t = camp2(); if (!t || Q.plantObj) return; const { wild } = info(), o = sproutling(wild.col); o.position.set(t.x - 2.3, api.height(t.x - 2.3, t.z + 1.2), t.z + 1.2); api.scene().add(o); Q.plantObj = o; }
  function ally(quiet) { if (Q.ally) return; const { wild } = info(), L = api.lead(), o = sproutling(L.ec || '#7ed957', wild.col); o.scale.setScalar(1.15); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.04, 6, 24), new THREE.MeshBasicMaterial({ color: '#fff2a8' })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.05; o.add(ring);
    const p = Q.plantObj ? Q.plantObj.position : L.pos; o.position.set(p.x, p.y, p.z); api.scene().add(o); if (Q.plantObj) { api.scene().remove(Q.plantObj); Q.plantObj = null; }
    Q.ally = { obj: o, x: p.x, z: p.z, cd: 0, t: 0, name: `${L.name} × ${wild.name}` }; if (!quiet) api.burst(p.x, p.y + 0.8, p.z, '#fff2a8', 34, 4); }
  function warden() { if (Q.warden) return; const f = api.spawnFoe('warden', Q.at.x, Q.at.z, 1 + 0.25 * (tier() - 1)); f.warden = true; f.obj.scale.multiplyScalar(1.9); f.r *= 1.6; f.home.set(Q.at.x, 0, Q.at.z); Q.warden = f; }
  /** hits on the Bark Warden only count while the crossed Sprout is beside it */
  function shield(f) { if (!Q || !f.warden) return 1; const a = Q.ally; if (a && Math.hypot(a.x - f.obj.position.x, a.z - f.obj.position.z) < 7) return 1; Q.shT = Q.shT || 0; if (Q.t - Q.shT > 2.5) { Q.shT = Q.t; api.pop(f.obj.position, '🛡️ only a crossed Sprout breaks its bark'); } return 0.03; }

  function plant() { const i = info(); if (i.stage !== 'plant') return false; i.r.planted = true; plantMesh(); const t = camp2(); api.burst(t.x - 2.3, api.height(t.x, t.z) + 0.5, t.z + 1.2, '#9cff9c', 20, 2.5); api.feed(`🌱 The wild ${i.wild.name} Sprout is planted at the second camp`, 'grow'); api.save(); return true; }
  function cross() { const i = info(); if (i.stage !== 'cross') return false; i.r.crossed = true; i.r.join = { name: `${api.lead().name} × ${i.wild.name}`, wild: i.wild.name }; ally(false); warden(); api.feed(`✨ ${api.lead().name} and the wild ${i.wild.name} are crossed: ${Q.ally.name} joins the team. A Bark Warden stirs in the old thicket`, 'grow'); api.toast(`✨ A crossed Sprout: ${Q.ally.name}!`, 2600); api.save(); return true; }
  const atCamp2 = (p) => { const t = camp2(); return !!t && api.dist(t, p) < 5; };

  function tick(dt) { if (!Q) return; Q.t += dt; Q.uiT -= dt; const E = api.E(), L = api.lead(), i = info(), r = i.r;
    if (!r.found && !Q.won && Q.guards.every((f) => f.dead)) { r.found = true; open(false); api.feed(`🌱 The thicket is clear! ${L.name} frees a wild ${i.wild.name} Sprout. It needs a camp of its own`, 'grow'); api.toast(`🌱 Found a wild ${i.wild.name} Sprout!`, 2400); api.save(); }
    if (!r.found && !Q.won) { Q.obj.userData.glow.material.opacity = 0.22 + Math.sin(Q.t * 2) * 0.08; Q.obj.userData.wild.position.y = Math.abs(Math.sin(Q.t * 2.4)) * 0.12; }
    if (Q.plantObj) Q.plantObj.rotation.y = Math.sin(Q.t * 1.5) * 0.4;
    if (Q.warden && Q.warden.dead && !Q.won) { Q.won = true; r.boss = false; r.found = r.planted = r.crossed = false; api.addCoins(L, 120); api.feed(`🏆 The Bark Warden falls to ${Q.ally ? Q.ally.name : 'the crossed Sprout'}! Head home: the crossed Sprout joins the garden, and the next campaign is harder`, 'grow'); api.toast('🏆 Bark Warden defeated! Head home to start the next campaign', 3000); r.won = (r.won || 0) + 1; api.save(); }
    const a = Q.ally; if (a) { a.t += dt; a.cd -= dt; const f = api.nearestFoe({ x: a.x, z: a.z }, 6), tx = f ? f.f.obj.position.x : L.pos.x - Math.sin(L.heading || 0) * 1.4 + 0.8, tz = f ? f.f.obj.position.z : L.pos.z - Math.cos(L.heading || 0) * 1.4, d = Math.hypot(tx - a.x, tz - a.z), near = f ? 1.3 + f.f.r : 0.4;
      if (d > 30 || L.perch) { a.x = L.pos.x + 0.8; a.z = L.pos.z; } else if (d > near) { const sp = Math.min(d - near, 4.4 * dt); a.x += (tx - a.x) / d * sp; a.z += (tz - a.z) / d * sp; a.obj.rotation.y = Math.atan2(tx - a.x, tz - a.z); }
      else if (f && a.cd <= 0) { a.cd = 0.9; api.hitFoe(f.f, 9 + 2 * (L.st.level || 1), 'ally'); a.hop = 0.25; }
      a.hop = Math.max(0, (a.hop || 0) - dt); a.obj.position.set(a.x, (L.perch ? L.pos.y : api.height(a.x, a.z)) + Math.abs(Math.sin(a.t * 6)) * 0.07 + a.hop * 1.2, a.z); }
    if (Q.uiT <= 0) { Q.uiT = 0.3; if (i.stage !== Q.stage) { const first = Q.stage == null; Q.stage = i.stage; const s = STAGES.find((x) => x.id === i.stage); if (s && !first) api.feed(`🎯 Next goal: ${s.text(i)}`, 'grow'); if (card && !card.hidden) draw(); }
      if (!btn) { btn = document.createElement('button'); btn.type = 'button'; btn.className = 'exp-door exp-questb'; btn.addEventListener('click', () => { const s = info().stage; if (s === 'plant') plant(); else if (s === 'cross') cross(); }); api.ui.appendChild(btn); }
      const show = (i.stage === 'plant' || i.stage === 'cross') && atCamp2(L.pos) && !L.perch; btn.hidden = !show; if (show) { const txt = i.stage === 'plant' ? `🌱 Plant the wild ${i.wild.name}` : `✨ Cross with the ${i.wild.name}`; if (btn.textContent !== txt) btn.textContent = txt; } } }
  /** what a roaming Sprout should do next for the loop: a place to go, or an action done on the spot */
  function next(m) { if (!Q) return null; const E = api.E(), i = info();
    if (i.stage === 'level') return (E.exp || 0) >= 45 && E.t > 50 ? { kind: 'home', why: 'time to grow a level' } : null;
    if (Q.won) return E.t > 20 ? { kind: 'home', why: 'the Warden is beaten: home to start the next campaign' } : null;
    if (i.stage === 'clear') return api.dist(Q.at, m.pos) > 5 ? { x: Q.at.x + 2.5, z: Q.at.z + 2.5, why: 'thicket' } : null;
    if (i.stage === 'plant' || i.stage === 'cross') { const t = camp2(); if (!t) return null; if (api.dist(t, m.pos) < 4.5) { if (i.stage === 'plant') plant(); else cross(); return null; } return { x: t.x + 2.2, z: t.z + 2.2, why: i.stage }; }
    if (i.stage === 'boss' && Q.warden && !Q.warden.dead) { const p = Q.warden.obj.position; return api.dist(p, m.pos) > 5 ? { x: p.x + 2, z: p.z + 2, why: 'warden' } : null; }
    return null; }

  function draw() { const i = info(); card.querySelector('.kn-box').innerHTML = `<h3>🎯 ${api.lead().name}'s goal here${tier() > 1 ? ` · campaign ${tier()}` : ''}</h3>${STAGES.map((s) => `<p class="${i.stage === s.id ? 'qs-now' : ''}">${i.done[s.id] ? '✅' : i.stage === s.id ? '👉' : '▫️'} ${s.icon} ${s.text(i)}</p>`).join('')}
    ${i.stage === 'done' ? '<p>🏆 Done here.</p>' : ''}${i.r.won ? `<p>Bark Wardens beaten here: ${i.r.won}</p>` : ''}<p style="opacity:.8">A campaign lasts until the Sprout returns to the garden. Then its camps come down, a crossed Sprout joins the garden, and the next campaign is harder.</p><p style="opacity:.8">With 🧠 Auto roam on, the Sprout works through these by itself.</p><small>Tap to close</small>`; }
  function show() { if (!card) { card = document.createElement('div'); card.className = 'exp-know exp-quest'; card.innerHTML = '<div class="kn-box"></div>'; card.addEventListener('click', () => { card.hidden = true; }); api.ui.appendChild(card); } card.hidden = false; draw(); }
  /** back in the garden = the campaign is over: the crossed Sprout joins the garden, the loop restarts, and the next campaign is harder */
  function finish() { if (btn) btn.hidden = true; if (card) card.hidden = true; let out = null;
    if (Q) { const r = rec(), S = api.S(), worked = campsBuilt() >= 1 || r.found || !!r.join || Q.won; out = { tier: tier(), worked, joined: null };
      if (r.join) { out.joined = { ...r.join, how: api.adopt(r.join) }; delete r.join; }
      r.found = r.planted = r.crossed = r.boss = false; if (worked && ckey) { S.campaign = S.campaign || {}; S.campaign[ckey] = tier() + 1; } api.save(); }
    Q = null; return out; }
  return { setup, tick, finish, show, next, shield, plant, cross, tier, info: () => (Q ? (({ stage, done, needLv, wild, r }) => ({ stage, done, needLv, wild: wild.name, round: tier(), won: r.won || 0, wonNow: Q.won ? 1 : 0 }))(info()) : null), _Q: () => Q };
}

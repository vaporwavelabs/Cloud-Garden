// Squads: battle prototype (Thalrex, 2026-12-20).
//
// Every Sprout on the trip can command 1–10 soldier seeds (Sprigs up close, Pods from range).
//  - Pick soldiers one by one (tap a chip), or as a group: All, Sprigs, Pods, or saved groups A and B (hold to save).
//  - Orders for the picked soldiers: Follow their Sprout, Hold here, Attack (march on a spot or the nearest known
//    enemy camp, fighting on the way) and Recon (scouts run into the fog to uncover the map).
//  - Tap the mini map to send the picked soldiers there.
//  - Fog of war: the mini map starts dark. Sprouts and soldiers uncover what they see; Recon scouts see further.
//    Resources (seed caches, dew pools, coin stashes) and Seed Rot camps show only once uncovered, and foes only
//    while someone can see them.
//  - Soldiers earn XP from hits and kills and level up (Lv 1–5: more health, harder hits). A fallen soldier regrows
//    at its Sprout after a short while, as a new Lv 1 seed.
// Runs on maps with R.battle (the 🧪 Battle Lab dev level). Nothing here is saved yet: it is a prototype.
import * as THREE from 'three';
import { createStripeJaw, jawSound, STRIPE_JAW as BOSS } from './boss.js';
import { SEEDS, seedMesh, animateSeed } from './rts.js';

export const SQUAD_MAX = 10;
const LV_XP = [0, 20, 55, 105, 170];          // xp needed for Lv 1..5
const REGROW = 14;                             // seconds until a fallen soldier regrows
// the labels on the orders tab (Thalrex's mockup): Attack, Defend (hold a spot), Heal (fall back and mend), Explore (scout the fog), Support (stay with the Sprout)
const SQ_ORDERS = { attack: { icon: '⚔️', name: 'Attack' }, hold: { icon: '🛡️', name: 'Defend' }, heal: { icon: '💚', name: 'Heal' }, recon: { icon: '🔭', name: 'Explore' }, follow: { icon: '🐾', name: 'Support' }, hide: { icon: '🕳️', name: 'Hide' } };
const ON_MISSION = (u) => !u.dead && (u.order === 'attack' || u.order === 'hold' || u.order === 'recon');
const CACHES = { seeds: { icon: '🌰', name: 'Seed cache', col: '#c9a76a', desc: 'regrows every fallen soldier' }, dew: { icon: '💧', name: 'Dew pool', col: '#7fd3ff', desc: 'heals the squad' }, coins: { icon: '🪙', name: 'Coin stash', col: '#ffd24d', desc: '+25 coins' } };
const CMD_COL = ['#7fd3ff', '#ff9ec7', '#c6f27a'];

const CSS = `
#exp .sq-bar{position:absolute;left:calc(12px + env(safe-area-inset-left));top:calc(148px + env(safe-area-inset-top));display:none;flex-direction:column;gap:4px;align-items:flex-start;pointer-events:auto;width:min(84vw,340px)}
#exp.play .sq-bar.on{display:flex}
#exp .sq-row{display:flex;gap:3px;flex-wrap:wrap}
#exp .sq-chip{font:inherit;position:relative;width:30px;height:34px;border-radius:9px;border:2px solid rgba(255,255,255,.9);background:rgba(255,255,255,.72);color:#3b3355;cursor:pointer;padding:0;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1}
#exp .sq-chip b{font-size:13px}#exp .sq-chip small{font-size:9px;font-weight:900}
#exp .sq-chip i{position:absolute;left:3px;right:3px;bottom:2px;height:3px;border-radius:2px;background:#34d399;transform-origin:left}
#exp .sq-chip.sel{background:linear-gradient(135deg,#c6f27a,#7fd3ff);box-shadow:0 0 0 2px #3b3355}
#exp .sq-chip.dead{opacity:.55;background:rgba(230,225,240,.8)}
#exp .sq-chip.dead b{filter:grayscale(1)}
#exp .sq-grp,#exp .sq-ord{font:inherit;font-weight:900;font-size:11px;border:2px solid rgba(255,255,255,.95);border-radius:12px;padding:3px 7px;background:rgba(255,255,255,.78);color:#3b3355;cursor:pointer;line-height:1.1;user-select:none;-webkit-user-select:none;touch-action:manipulation}
#exp .sq-ord{display:flex;flex-direction:column;align-items:center;min-width:48px}#exp .sq-ord b{font-size:14px}
#exp .sq-grp.on,#exp .sq-ord.on{background:linear-gradient(135deg,#c6f27a,#7fd3ff)}
#exp .sq-grp.set{border-color:#7cc84a}
#exp .sq-map{position:absolute;right:calc(10px + env(safe-area-inset-right));top:calc(300px + env(safe-area-inset-top));width:84px;height:184px;border-radius:12px;border:2px solid rgba(255,255,255,.95);box-shadow:0 4px 14px rgba(40,30,60,.3);display:none;pointer-events:auto;touch-action:none;background:#1d1626}
#exp.play .sq-map.on{display:block}
#exp .sq-map-tip{position:absolute;right:calc(10px + env(safe-area-inset-right));top:calc(488px + env(safe-area-inset-top));width:88px;font-size:9.5px;font-weight:800;text-align:center;color:#3b3355;background:rgba(255,255,255,.75);border-radius:8px;padding:2px 3px;display:none;pointer-events:none}
#exp.play .sq-map-tip.on{display:block}
#exp.sq-on .exp-feed{top:calc(270px + env(safe-area-inset-top))}
#exp .hb-roster .sq-bar{position:static;width:auto;gap:3px}
#exp .sq-grid{display:grid;grid-template-columns:repeat(5,24px);gap:2px}
#exp .hb-roster .sq-chip{width:24px;height:26px;border-radius:7px;border:1.5px solid rgba(255,255,255,.35);background:rgba(255,255,255,.12);color:#fff}
#exp .hb-roster .sq-chip b{font-size:11px}#exp .hb-roster .sq-chip small{font-size:7px}
#exp .hb-roster .sq-chip.sel{background:linear-gradient(135deg,#84cc16,#0ea5e9);box-shadow:0 0 0 1.5px #fff}
#exp .hb-roster .sq-ord{min-width:0;width:24px;height:24px;padding:0;border-radius:7px;border:1.5px solid rgba(255,255,255,.35);background:rgba(255,255,255,.12);color:#fff;justify-content:center}
#exp .hb-roster .sq-ord b{font-size:12px}
#exp .hb-roster .sq-grp{border:1.5px solid rgba(255,255,255,.35);background:rgba(255,255,255,.12);color:#fff;font-size:10px;padding:2px 5px;border-radius:7px}
#exp .hb-roster .sq-grp.on,#exp .hb-roster .sq-ord.on{background:linear-gradient(135deg,#84cc16,#0ea5e9)}
#exp .hb-roster .sq-row{gap:2px;flex-wrap:nowrap}
#exp .hb-roster .sq-groups{display:none;position:absolute;right:6px;top:calc(100% + 4px);z-index:6;padding:6px;border-radius:12px;background:#221f33;border:1.5px solid rgba(255,255,255,.25);box-shadow:0 6px 16px rgba(0,0,0,.4);flex-wrap:wrap;gap:3px;max-width:240px}
#exp .hb-roster .sq-bar.more .sq-groups{display:flex}
#exp .hb-roster .sq-dev{border-color:#b89cff;background:rgba(184,156,255,.18);color:#e9ddff;padding:2px 6px;font-size:10px}
#exp .hb-map .sq-map{position:static;display:block;width:100%;height:100%;border:0;border-radius:0;box-shadow:none}
#exp .sq-map.big{position:absolute!important;inset:auto!important;left:50%!important;top:50%!important;transform:translate(-50%,-50%);height:min(78vh,calc(min(92vw,400px)*var(--mar,1.767)))!important;width:auto!important;z-index:9;border:3px solid #fff;border-radius:16px;display:block}
#exp .sq-veil{position:absolute;inset:0;background:rgba(10,8,20,.45);display:none;pointer-events:auto;z-index:8}#exp .sq-veil.on{display:block}
#exp .sq-map-tip{display:none!important}#exp .sq-map-tip.show{display:block!important;left:50%;right:auto;transform:translateX(-50%);top:calc(50% + min(35vh,300px) + 6px);width:auto;z-index:9;font-size:12px;padding:4px 10px}
#exp .sq-dev{font:inherit;font-weight:900;font-size:11px;border:2px dashed #b89cff;border-radius:12px;padding:4px 8px;background:rgba(255,255,255,.78);color:#5b3fa0;cursor:pointer}
#exp .sq-cols{display:flex;gap:8px}
#exp .sq-col{display:flex;flex-direction:column;gap:3px;align-items:center}
#exp .sq-col+.sq-col{border-left:1.5px solid rgba(255,255,255,.14);padding-left:8px}
#exp .sq-col .hb-rt{justify-content:center;white-space:nowrap}
#exp .sq-hd{font:inherit;font-size:8.5px;font-weight:900;letter-spacing:.06em;color:#fff;background:rgba(255,255,255,.1);border:1.5px solid rgba(255,255,255,.22);border-radius:7px;padding:3px 6px;cursor:pointer;opacity:1}
#exp .sq-hd.on{background:linear-gradient(135deg,#84cc16,#0ea5e9)}
#exp .sq-col .sq-grid{display:flex;flex-wrap:wrap;gap:2px;width:max-content;max-width:106px;min-height:0;align-content:flex-start;justify-content:center}
#exp .sq-col.few .sq-grid{max-width:52px}#exp .sq-col.nil .sq-grid{display:none}
#exp .sq-cols{align-items:flex-start}
#exp .sq-col .sq-grid em{grid-column:1/-1;font-style:normal;font-size:9px;opacity:.5;text-align:center;line-height:27px}
#exp .hb-roster .sq-chip{width:25px;height:27px}
#exp .hb-roster .sq-chip.o-attack{border-color:#f59e0b}#exp .hb-roster .sq-chip.o-hold{border-color:#a78bfa}#exp .hb-roster .sq-chip.o-recon{border-color:#38bdf8}#exp .hb-roster .sq-chip.o-heal{border-color:#4ade80}
#exp .hb-roster .sq-orders{position:absolute;right:-1.5px;top:calc(100% - 2px);z-index:5;padding:5px 6px 6px;gap:4px;border-radius:0 0 14px 14px;background:var(--hb);border:1.5px solid var(--hbl);border-top:0;box-shadow:0 8px 14px rgba(10,8,20,.3)}
#exp .hb-roster .sq-orders .sq-ord,#exp .hb-roster .sq-orders .sq-more{width:46px;height:40px;min-width:0;padding:0;border-radius:9px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;border:1.5px solid rgba(255,255,255,.28);background:rgba(255,255,255,.1);color:#fff}
#exp .hb-roster .sq-orders b{font-size:15px;line-height:1}#exp .hb-roster .sq-orders small{font-size:8.5px;font-weight:900;line-height:1}
#exp .hb-roster .sq-orders .sq-more b{font-size:12px}
#exp .hb-roster .sq-groups{top:calc(100% + 52px)}
/* roster as in Thalrex's picture: ON MISSION | STAND BY side by side, order icons on a tab hanging below */
#exp .sq-cols{gap:5px;align-items:stretch}
#exp .sq-col{flex:1 1 0;min-width:0;align-items:stretch;gap:2px}
#exp .sq-col+.sq-col{padding-left:5px}
#exp .sq-hd{font-size:8px;letter-spacing:.04em;padding:2px 3px;border-radius:6px;white-space:nowrap;text-align:center}
#exp .sq-col .sq-grid,#exp .sq-col.few .sq-grid,#exp .sq-col.nil .sq-grid{display:flex;flex-wrap:wrap;gap:2px;width:auto;max-width:none;min-height:22px;max-height:46px;overflow-y:auto;scrollbar-width:none;justify-content:center;align-content:flex-start}
#exp .sq-col .sq-grid em{line-height:22px;font-size:8.5px}
#exp .hb-roster .sq-chip{flex:0 0 auto;width:18px;height:22px;border-radius:5px;box-sizing:border-box;padding:0}
#exp .hb-roster .sq-chip b{font-size:10px}#exp .hb-roster .sq-chip small{display:none}#exp .hb-roster .sq-chip.dead small{display:block;font-size:6.5px}
#exp .hb-roster .sq-orders{right:-1.5px;top:calc(100% - 2px);padding:3px 6px 5px;gap:3px;border-radius:0 0 13px 13px;background:rgba(24,22,38,.74);border:1.5px solid var(--hbl);border-top:0}
#exp .hb-roster .sq-orders .sq-ord,#exp .hb-roster .sq-orders .sq-more{width:31px;height:27px;border-radius:8px}
#exp .hb-roster .sq-orders small{display:none}#exp .hb-roster .sq-orders .sq-more b{font-size:10.5px}
#exp .hb-roster .sq-groups{top:calc(100% + 40px);right:0}
`;

/** api: the Lowlands' shared helpers (same shape as the camp's) plus coins(m, n). */
export function createSquads(api) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const hud = api.ui.querySelector('.exp-hud');
  const bar = document.createElement('div'); bar.className = 'sq-bar'; (api.ui.querySelector('.hb-roster') || hud).appendChild(bar);
  const map = document.createElement('canvas'); map.className = 'sq-map'; map.width = 184; map.height = 260; (api.ui.querySelector('.hb-map') || hud).appendChild(map);
  // the small map in the top bar opens big on a tap; a tap on the big map sends the picked soldiers there
  const mapVeil = document.createElement('div'); mapVeil.className = 'sq-veil'; hud.appendChild(mapVeil);
  const setBig = (on) => { if (WD) { const ar = (WD.bounds.z0 - WD.bounds.z1) / (WD.bounds.x1 - WD.bounds.x0); map.width = on ? 430 : 184; map.height = on ? Math.round(430 * ar) : 260; map.style.aspectRatio = on ? `430/${map.height}` : ''; map.style.setProperty('--mar', ar.toFixed(3)); } map.classList.toggle('big', on); if (Q) setTimeout(() => Q && drawMap(), 0); mapVeil.classList.toggle('on', on); tip.classList.toggle('show', on && !WD); (on ? hud : api.ui.querySelector('.hb-map') || hud).appendChild(map); };
  mapVeil.addEventListener('pointerdown', (e) => { e.preventDefault(); setBig(false); });
  const tip = document.createElement('div'); tip.className = 'sq-map-tip'; tip.textContent = 'Tap the map: send picked soldiers'; hud.appendChild(tip);
  let Q = null;   // the live battle state for this trip

  // ------------------------------------------------------------------ fog grid
  let BC = null, BN = null;   // where Stripe Jaw lives on this map (home, leash, roam, avoid), and its own path-finder in the hall
  let X0 = -30, X1 = 30, Z0 = 8, WD = null; const CELL = 2;   // WD: the island world (free roam), when the map has one
  const gx = (x) => Math.floor((x - X0) / CELL), gz = (z) => Math.floor((Z0 - z) / CELL);
  function reveal(x, z, r) {
    const W = Q.fogW, H = Q.fogH, c0 = Math.max(0, gx(x - r)), c1 = Math.min(W - 1, gx(x + r)), r0 = Math.max(0, gz(z + r)), r1 = Math.min(H - 1, gz(z - r));
    for (let j = r0; j <= r1; j++) for (let i = c0; i <= c1; i++) { const cx = X0 + (i + 0.5) * CELL, cz = Z0 - (j + 0.5) * CELL; if ((cx - x) ** 2 + (cz - z) ** 2 <= r * r) { if (!Q.fog[j * W + i]) { Q.fog[j * W + i] = 1; Q.newSeen++; } } }
  }
  const seenAt = (x, z) => { const i = gx(x), j = gz(z); return i >= 0 && j >= 0 && i < Q.fogW && j < Q.fogH && Q.fog[j * Q.fogW + i] === 1; };

  // ------------------------------------------------------------------ meshes
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });
  function nestMesh() {
    const g = new THREE.Group();
    const mound = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#3a2b3d', { flatShading: true })); mound.scale.y = 0.6; g.add(mound);
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.7, 1.6, 7), mat('#2a2030', { flatShading: true })); stump.position.y = 1.1; stump.rotation.z = 0.12; g.add(stump);
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28, sp = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.9, 5), mat('#4d5a2a')); sp.position.set(Math.cos(a) * 1.0, 0.5, Math.sin(a) * 1.0); sp.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); g.add(sp); }
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8), new THREE.MeshStandardMaterial({ color: '#b6ff5c', emissive: '#7ad12a', emissiveIntensity: 1.2 })); glow.position.set(0, 1.5, 0.35); g.add(glow);
    const cm = new THREE.MeshStandardMaterial({ color: '#16121c', roughness: 1, transparent: true, opacity: 0.88 }), cloud = new THREE.Group();
    for (let i = 0; i < 7; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.5 + (i % 3) * 0.15, 10, 8), cm); b.position.set((i - 3) * 0.45, Math.sin(i * 1.7) * 0.15, Math.cos(i * 2.3) * 0.3); cloud.add(b); }
    cloud.position.y = 3.6; g.add(cloud);
    const hb = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.14), new THREE.MeshBasicMaterial({ color: '#ff5a6e', depthTest: false })); hb.position.y = 2.6; hb.renderOrder = 11; hb.visible = false; g.add(hb);
    g.traverse((o) => { if (o.isMesh && o !== hb) o.castShadow = true; });
    g.userData = { cloud, glow, hb }; return g;
  }
  function cacheMesh(kind) {
    const g = new THREE.Group(), C = CACHES[kind];
    if (kind === 'dew') { const pool = new THREE.Mesh(new THREE.CircleGeometry(0.7, 20), new THREE.MeshStandardMaterial({ color: '#7fd3ff', emissive: '#2c7fb0', emissiveIntensity: 0.4, transparent: true, opacity: 0.85 })); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.05; g.add(pool); }
    else { const box = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.5), mat(kind === 'coins' ? '#9a6538' : '#7a5230')); box.position.y = 0.23; g.add(box); const top = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.08, 0.54), mat(C.col, { emissive: C.col, emissiveIntensity: 0.3 })); top.position.y = 0.48; g.add(top); }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.2, 6, 1, true), new THREE.MeshBasicMaterial({ color: C.col, transparent: true, opacity: 0.45, depthWrite: false })); beam.position.y = 1.4; g.add(beam);
    return g;
  }
  function soldierMesh(type, col) {
    const g = seedMesh(type);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 6, 16), new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 })); band.rotation.x = Math.PI / 2; band.position.y = 0.44; g.add(band);
    const shield = new THREE.Mesh(new THREE.CircleGeometry(0.13, 10), new THREE.MeshStandardMaterial({ color: col, side: THREE.DoubleSide })); shield.position.set(-0.25, 0.3, 0.06); shield.rotation.y = -1.2; g.add(shield);
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), new THREE.MeshStandardMaterial({ color: '#ffd24d', emissive: '#a87a00', emissiveIntensity: 0.6 })); star.position.y = 0.82; star.visible = false; g.add(star);
    g.userData.star = star; g.userData.band = band;
    return g;
  }

  // ------------------------------------------------------------------ setup
  function setup() {
    Q = null; const E = api.E(); if (!E || !E.R.battle) { sync(); return; }
    WD = (api.world && api.world()) || null; if (WD) { X0 = WD.bounds.x0; X1 = WD.bounds.x1; Z0 = WD.bounds.z0; } else { X0 = -30; X1 = 30; Z0 = 8; }
    const LEN = api.LEN, W = Math.ceil((X1 - X0) / CELL), H = WD ? Math.ceil((Z0 - WD.bounds.z1) / CELL) : Math.ceil((Z0 + LEN + 6) / CELL);
    Q = { fog: new Uint8Array(W * H), fogW: W, fogH: H, newSeen: 0, land: null, landImg: null, squads: new Map(), sel: new Set(), groups: { A: null, B: null }, point: null, nests: [], caches: [], shots: [], t: 0, uiT: 0, mapT: 0, cleared: false, viewIdx: -1 };
    const scene = api.scene(), rnd = E.rnd, sv = saved(); Q.sv = sv;
    if (sv && sv.fog) { try { const b = atob(sv.fog); if (b.length === Q.fog.length) for (let i = 0; i < b.length; i++) Q.fog[i] = b.charCodeAt(i) === 1 ? 1 : 0; } catch (e) { /* an unreadable map just starts dark */ } }
    if (WD) { Q.land = new Uint8Array(W * H); const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cg = cv.getContext('2d'), COL = { village: '#7fb04a', redwood: '#3f6b3a', thorn: '#4a5046', lava: '#4a3530', desert: '#e2c48a', town: '#7fc25a' };
      cg.fillStyle = '#3f8fc4'; cg.fillRect(0, 0, W, H); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = X0 + (i + 0.5) * CELL, z = Z0 - (j + 0.5) * CELL, L = WD.landAt(x, z); if (WD.walkable(x, z, 0)) Q.land[j * W + i] = 1; if (L.d > 0) { cg.fillStyle = COL[WD.isles[L.isle].biome]; cg.fillRect(i, j, 1, 1); } } Q.landImg = cv;
      // the world map picture (Thalrex, 2026-12-22: "Add world map"): every island in its own colours with sandy shores, shallows, bridges and the road, north at the top, 2 px per metre
      { const S = 2, B = WD.bounds, mw = Math.round((B.x1 - B.x0) * S), mh = Math.round((B.z0 - B.z1) * S), wc = document.createElement('canvas'); wc.width = mw; wc.height = mh; const wg = wc.getContext('2d'), im = wg.createImageData(mw, mh), d = im.data;
        const LAND = { village: [126, 196, 92], redwood: [62, 112, 60], thorn: [84, 96, 86], lava: [78, 54, 50], desert: [232, 204, 140], town: [120, 200, 96] }, SHORE = { village: [226, 208, 150], redwood: [170, 150, 104], thorn: [120, 118, 98], lava: [44, 36, 38], desert: [246, 226, 170], town: [214, 208, 186] };
        const hs = (x, z) => { const q = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return q - Math.floor(q); };
        for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) { const x = B.x0 + (i + 0.5) / S, z = B.z1 + (j + 0.5) / S, L = WD.landAt(x, z), o = (j * mw + i) * 4; let c;
          if (L.d > 0) { const bio = WD.isles[L.isle].biome, a = LAND[bio], b = SHORE[bio], t = L.d < 2.2 ? 1 - L.d / 2.2 : 0, n = (hs(Math.floor(x / 3), Math.floor(z / 3)) - 0.5) * 14 + Math.min(10, L.d * 0.5); c = [a[0] + (b[0] - a[0]) * t + n, a[1] + (b[1] - a[1]) * t + n, a[2] + (b[2] - a[2]) * t + n * 0.6]; }
          else { const t = Math.max(0, 1 + L.d / 7); c = [46 + 70 * t, 126 + 72 * t, 190 + 40 * t]; }
          d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; }
        wg.putImageData(im, 0, 0); const WP = (x, z) => [(x - B.x0) * S, (z - B.z1) * S]; wg.lineCap = 'round'; wg.lineJoin = 'round';
        for (const [bx0, bz0, bx1, bz1, kind] of WD.bridges) { const [ax, ay] = WP(bx0, bz0), [cx, cy] = WP(bx1, bz1); wg.strokeStyle = '#4a3320'; wg.lineWidth = 7; wg.beginPath(); wg.moveTo(ax, ay); wg.lineTo(cx, cy); wg.stroke(); wg.strokeStyle = kind === 'stone' ? '#b9b6ad' : '#b98a55'; wg.lineWidth = 4.5; wg.beginPath(); wg.moveTo(ax, ay); wg.lineTo(cx, cy); wg.stroke(); }
        wg.strokeStyle = 'rgba(244,226,176,.95)'; wg.lineWidth = 3; wg.setLineDash([6, 4]); wg.beginPath(); for (let z = 4; z >= -api.LEN; z -= 2) { const [x, y] = WP(api.pathX(z), z); z === 4 ? wg.moveTo(x, y) : wg.lineTo(x, y); } wg.stroke(); wg.setLineDash([]);
        if (WD.trails) { wg.strokeStyle = 'rgba(244,226,176,.8)'; wg.lineWidth = 2; wg.setLineDash([4, 4]); wg.beginPath(); for (const [ax, az, bx, bz] of WD.trails) { const [x0, y0] = WP(ax, az), [x1, y1] = WP(bx, bz); wg.moveTo(x0, y0); wg.lineTo(x1, y1); } wg.stroke(); wg.setLineDash([]); }
        if (WD.townRoads) { wg.strokeStyle = 'rgba(150,150,164,.95)'; wg.lineWidth = 5; wg.beginPath(); for (const [ax, az, bx, bz] of WD.townRoads) { const [x0, y0] = WP(ax, az), [x1, y1] = WP(bx, bz); wg.moveTo(x0, y0); wg.lineTo(x1, y1); } wg.stroke(); }
        Q.worldImg = wc; Q.worldS = S; } }
    // the boss prototype: Stripe Jaw roams the east meadow of the Village Green
    BC = WD ? BOSS : (api.grid && api.grid() && api.grid().boss) || null; BN = (api.bossNav && api.bossNav()) || null;
    if (BC && !(WD && sv && sv.boss && sv.boss.dead)) { const model = createStripeJaw(), [bx, bz] = BC.home; model.obj.position.set(bx, api.height(bx, bz), bz); model.obj.scale.setScalar(BOSS.scale); model.obj.visible = false; scene.add(model.obj);
      const bc = document.createElement('canvas'); bc.width = 256; bc.height = 64; const bar = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(bc), depthTest: false, transparent: true, fog: false })); bar.scale.set(4.2, 1.05, 1); bar.position.y = 6.0; bar.renderOrder = 5; model.obj.add(bar);
      Q.boss = { model, obj: model.obj, bar, bc, x: bx, z: bz, heading: 0, hp: BOSS.hp, max: BOSS.hp, mode: 'roam', mt: 0, cd: 2, t: 0, atk: 0, eaten: 0, belly: [], escaped: 0, lost: 0, lastHit: -99, pause: 2, goal: null, seen: false, dead: false, barKey: '' }; }
    // three Seed Rot camps off the path, deeper = bigger
    ((api.nestSpots && api.nestSpots()) || [[-30, 1], [-55, -1], [-78, 1]]).forEach(([a, b, abs], i) => { const z = abs ? b : a, x = abs ? a : api.pathX(a) + b * (7 + rnd() * 2); const obj = nestMesh(); obj.position.set(x, api.height(x, z), z); obj.visible = false; scene.add(obj);
      const n = { i, x, z, obj, hp: 260 + i * 120, max: 260 + i * 120, dead: false, spawnT: 4, guards: [], r: 1.4 }; api.E().colliders.push(n.coll = { x, z, r: 1.3 }); Q.nests.push(n);
      if (sv && sv.nests && sv.nests[i]) { n.dead = true; obj.userData.cloud.visible = false; obj.userData.glow.visible = false; obj.userData.hb.visible = false; obj.scale.set(1, 0.4, 1); } else for (let k = 0; k < 3 + i; k++) spawnGuard(n); });
    // resources hidden in the fog
    const kinds = ['seeds', 'dew', 'coins', 'dew', 'seeds', 'coins'];
    (WD ? [...kinds, ...kinds] : kinds).forEach((kind, i) => { let x, z, t = 0; do { if (WD) { const q = WD.randLand(rnd); x = q.x; z = q.z; } else { z = -12 - rnd() * (LEN - 22); x = api.pathX(z) + (rnd() < 0.5 ? -1 : 1) * (4 + rnd() * 8); } t++; } while (t < 30 && (api.blocked(x, z, 0.8) || Q.caches.some((c) => Math.hypot(c.x - x, c.z - z) < 8)));
      const obj = cacheMesh(kind); obj.position.set(x, api.height(x, z), z); obj.visible = false; scene.add(obj); Q.caches.push({ kind, x, z, obj, taken: false }); });
    if (sv && sv.caches) Q.caches.forEach((c, i) => { const s = sv.caches[i]; if (s && s[2] && Math.abs(s[0] - c.x) < 0.6 && Math.abs(s[1] - c.z) < 0.6) { c.taken = true; scene.remove(c.obj); } });
    // each Sprout gets a squad: the leader 10, the others 3 (dev numbers; change with the 🧪 buttons)
    E.team.forEach((m, i) => { const ss = sv && sv.squads && sv.squads[m.key], sq = { m, size: ss ? Math.max(1, Math.min(SQUAD_MAX, ss.size | 0)) : i === E.lead ? SQUAD_MAX : 3, units: [], col: CMD_COL[i % CMD_COL.length] }; Q.squads.set(m, sq); fillSquad(sq, true);
      if (ss && Array.isArray(ss.units)) sq.units.forEach((u, k) => { const s = ss.units[k]; if (!s || s[0] !== u.type) return; u.xp = +s[2] || 0; u.lv = Math.max(1, Math.min(LV_XP.length, s[1] | 0)); u.max = u.T.hp * (1 + (u.lv - 1) * 0.15); u.hp = u.max; if (u.lv > 1) { u.obj.userData.star.visible = true; u.obj.userData.star.scale.setScalar(0.8 + u.lv * 0.25); } }); });
    if (sv) { Q.cleared = !!sv.cleared; api.feed(`💾 Battle progress loaded: ${[...Q.squads.values()].reduce((a, s) => a + s.units.length, 0)} soldiers, ${Q.nests.filter((n) => n.dead).length} camps already down`, 'grow'); }
    for (const u of squadOf(api.lead()).units) Q.sel.add(u); Q.selName = 'all';
    for (const f of E.foes) if (!f.elder && !f.camp && Math.hypot(f.obj.position.x - api.LIFT.x, f.obj.position.z - api.LIFT.z) < 14) { f.obj.position.z -= 16; f.home.z -= 16; }
    reveal(api.LIFT.x, api.LIFT.z, 10);
    sync(true);
  }
  function spawnGuard(n) { const a = Math.random() * 6.28, x = n.x + Math.cos(a) * 2.4, z = n.z + Math.sin(a) * 2.4; const f = api.spawnFoe(Math.random() < 0.8 ? 'rot' : 'thorn', x, z, 1 + n.i * 0.3); f.camp = n; f.home.set(n.x, 0, n.z); n.guards.push(f); return f; }
  const squadOf = (m) => Q && Q.squads.get(m);
  function makeUnit(sq, type, slot, quiet) {
    const T = SEEDS[type], m = sq.m, a = Math.random() * 6.28, x = m.pos.x + Math.cos(a) * 1.6, z = m.pos.z + Math.sin(a) * 1.6;
    const obj = soldierMesh(type, sq.col); obj.position.set(x, api.height(x, z), z); api.scene().add(obj);
    const u = { soldier: true, isUnit: true, sq, slot, type, T, obj, pos: new THREE.Vector3(x, 0, z), vel: new THREE.Vector3(), hp: T.hp, max: T.hp, cd: 0, lv: 1, xp: 0, order: 'follow', goal: null, t: Math.random() * 6, flash: 0, heading: 0, dead: false, regrow: 0, name: `${T.name} ${slot + 1}` };
    if (!quiet) api.burst(x, api.height(x, z) + 0.4, z, '#9cff9c', 12, 1.5);
    return u;
  }
  /** keep the squad at its size: new slots get a soldier, extra slots are sent home. */
  // ---- saving: soldiers and their levels, the uncovered map, broken camps, opened caches and Stripe Jaw, per level ----
  const saved = () => { try { const s = api.S && api.S(), k = api.region && api.region(); return (s && s.battle && k && s.battle[k]) || null; } catch (e) { return null; } };
  function saveNow(loud) {
    if (!Q || !api.S) return false; const s = api.S(), k = api.region(); if (!s || !k) return false;
    let fog = ''; { const f = Q.fog, CH = 8192; for (let i = 0; i < f.length; i += CH) fog += String.fromCharCode.apply(null, f.subarray(i, i + CH)); fog = btoa(fog); }
    const squads = {}; for (const [m, sq] of Q.squads) squads[m.key] = { size: sq.size, units: sq.units.map((u) => (u.dead ? [u.type, 1, 0] : [u.type, u.lv, Math.round(u.xp)])) };
    const B = Q.boss, was = Q.sv && Q.sv.boss;
    const rec = { v: 1, at: Date.now(), fog, squads, nests: Q.nests.map((n) => (n.dead ? 1 : 0)), caches: Q.caches.map((c) => [+c.x.toFixed(1), +c.z.toFixed(1), c.taken ? 1 : 0]), cleared: !!Q.cleared, boss: B ? { dead: !!B.dead, hp: Math.round(B.hp) } : was || null };
    const sig = JSON.stringify([rec.squads, rec.nests, rec.caches, rec.boss, rec.cleared]) + fog.length + ':' + Q.fog.reduce((a, b) => a + b, 0);
    if (sig === Q.saveSig && !loud) return true; Q.saveSig = sig;
    (s.battle = s.battle || {})[k] = rec; try { api.save(); } catch (e) { if (loud) api.toast('⚠️ Could not save', 1800); return false; }
    if (loud) api.toast('💾 Saved', 1400); return true; }
  function resetSave() { const s = api.S && api.S(), k = api.region && api.region(); if (s && s.battle && k) { delete s.battle[k]; try { api.save(); } catch (e) { /* nothing to do */ } } if (Q) { Q.noSave = true; } }
  function fillSquad(sq, quiet) {
    while (sq.units.length < sq.size) { const slot = sq.units.length; sq.units.push(makeUnit(sq, slot % 5 < 3 ? 'sprig' : 'pod', slot, quiet)); }
    while (sq.units.length > sq.size) { const u = sq.units.pop(); api.scene().remove(u.obj); Q.sel.delete(u); }
  }
  const allUnits = () => { const out = []; if (Q) for (const sq of Q.squads.values()) for (const u of sq.units) out.push(u); return out; };
  const live = () => allUnits().filter((u) => !u.dead);

  // ------------------------------------------------------------------ levels
  function giveXp(u, n) {
    if (u.dead || u.lv >= LV_XP.length) { u.xp += n; return; } u.xp += n;
    while (u.lv < LV_XP.length && u.xp >= LV_XP[u.lv]) { u.lv++; const k = 1 + (u.lv - 1) * 0.15; const frac = u.hp / u.max; u.max = u.T.hp * k; u.hp = Math.max(u.hp, u.max * frac) + u.max * 0.25; u.hp = Math.min(u.hp, u.max);
      api.dmgPop({ x: u.pos.x, y: api.height(u.pos.x, u.pos.z), z: u.pos.z }, 1.3, `Lv ${u.lv}!`, 'y'); api.burst(u.pos.x, api.height(u.pos.x, u.pos.z) + 0.5, u.pos.z, '#ffe27a', 14, 2);
      u.obj.userData.star.visible = true; u.obj.userData.star.scale.setScalar(0.8 + u.lv * 0.25); api.feed(`⭐ ${u.name} reached Lv ${u.lv}`, 'grow'); }
  }
  const dmgOf = (u) => u.T.dmg * (1 + (u.lv - 1) * 0.12);

  // ------------------------------------------------------------------ orders and picking
  function pickedUnits() { return [...Q.sel].filter((u) => !u.dead && Q.squads.get(u.sq.m) === u.sq); }
  function order(k, point) {
    if (!Q || !SQ_ORDERS[k]) return; const L = api.lead(); let us = pickedUnits(); if (!us.length) { us = squadOf(L).units.filter((u) => !u.dead); us.forEach((u) => Q.sel.add(u)); }
    const p = point || (k === 'hold' ? { x: L.pos.x, z: L.pos.z } : k === 'attack' ? (Q.point || nextCamp(L.pos)) : null);
    us.forEach((u, i) => { u.order = k; u.goal = p ? { x: p.x, z: p.z, i, n: us.length } : null; u.reconGoal = null; });
    Q.lastOrder = k;
    const who = us.length === 1 ? us[0].name : `${us.length} soldiers`;
    api.toast(`${SQ_ORDERS[k].icon} ${who}: ${k === 'follow' ? 'support their Sprout' : k === 'heal' ? 'fall back and heal' : k === 'hold' ? 'defend this spot' : k === 'attack' ? (p ? 'attack!' : 'no camp found yet: send them to Explore') : k === 'hide' ? 'dig in and hide' : 'explore the fog'}`, 1500);
    if (k === 'attack' && !p) us.forEach((u) => { u.order = 'recon'; });
    sync(true);
  }
  function nextCamp(p) { let best = null; for (const n of Q.nests) { if (n.dead || !n.seen) continue; const d = Math.hypot(n.x - p.x, n.z - p.z); if (!best || d < best.d) best = { n, d }; } return best && { x: best.n.x, z: best.n.z }; }
  function pickGroup(g) {
    const L = api.lead(), units = squadOf(L).units;
    let pick = g === 'mission' ? units.filter(ON_MISSION) : g === 'standby' ? units.filter((u) => !ON_MISSION(u)) : g === 'all' ? units : g === 'sprig' || g === 'pod' ? units.filter((u) => u.type === g) : (Q.groups[g] || []).filter((u) => units.includes(u));
    if ((g === 'mission' || g === 'standby') && !pick.filter((u) => !u.dead).length) { api.toast(g === 'mission' ? 'No soldiers on a mission' : 'No soldiers standing by', 1100); return; }
    Q.sel = new Set(pick.filter((u) => !u.dead).length ? pick : units); Q.selName = g; sync(true);
  }
  function saveGroup(g) { Q.groups[g] = pickedUnits(); api.toast(`📌 Group ${g} saved: ${Q.groups[g].length} soldiers`, 1300); sync(true); }
  function toggleUnit(slot) {
    const L = api.lead(), u = squadOf(L).units[slot]; if (!u) return;
    // a tap picks just that soldier; tapping more adds them; tapping a picked one drops it
    if (Q.selName) { Q.sel = new Set(); Q.selName = null; }
    if (Q.sel.has(u)) Q.sel.delete(u); else Q.sel.add(u); sync(true);
  }
  function resize(d) { const sq = squadOf(api.lead()); sq.size = Math.max(1, Math.min(SQUAD_MAX, sq.size + d)); fillSquad(sq); api.toast(`🧪 ${sq.m.name} commands ${sq.size} soldiers`, 1100); sync(true); }

  // ------------------------------------------------------------------ UI
  let holdT = null, held = false;
  bar.addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-g]'); if (!b || !/^[AB]$/.test(b.dataset.g)) return; held = false; clearTimeout(holdT); holdT = setTimeout(() => { held = true; saveGroup(b.dataset.g); }, 550); });
  bar.addEventListener('pointerup', () => clearTimeout(holdT)); bar.addEventListener('pointerleave', () => clearTimeout(holdT));
  bar.addEventListener('click', (e) => {
    if (!Q) return; if (e.target.closest('[data-m]')) { bar.classList.toggle('more'); sync(true); return; } const c = e.target.closest('[data-u]'), g = e.target.closest('[data-g]'), o = e.target.closest('[data-o]'), d = e.target.closest('[data-d]');
    if (c) toggleUnit(+c.dataset.u);
    else if (g) { if (held) { held = false; return; } const k = g.dataset.g; if (/^[AB]$/.test(k) && !Q.groups[k]) saveGroup(k); else pickGroup(k); }
    else if (o) order(o.dataset.o);
    else if (d) { resize(+d.dataset.d); }
  });
  map.addEventListener('pointerdown', (e) => {
    if (!Q) return; e.preventDefault(); e.stopPropagation(); if (!map.classList.contains('big')) { setBig(true); return; } setTimeout(() => setBig(false), 250); const r = map.getBoundingClientRect(), mx = (e.clientX - r.left) / r.width, my = (e.clientY - r.top) / r.height;
    const v = mapView(), x = v.x0 + mx * v.w, z = WD ? v.z0 - (1 - my) * v.h : v.z0 - my * v.h; Q.point = { x, z, t: 2.5 };
    const k = Q.lastOrder === 'recon' || Q.lastOrder === 'follow' || !Q.lastOrder ? 'attack' : Q.lastOrder; order(k === 'hold' ? 'hold' : 'attack', { x, z });
  });
  function chipHtml(u) {
    const pick = Q.sel.has(u) && !u.dead;
    return `<button type="button" class="sq-chip${pick ? ' sel' : ''}${u.dead ? ' dead' : ''} o-${u.order}" data-u="${u.slot}" title="${u.name}"><b>${u.T.icon}</b><small>${u.dead ? `⏳${Math.ceil(u.regrow)}` : `Lv${u.lv}`}</small><i style="transform:scaleX(${u.dead ? 0 : Math.max(0, u.hp / u.max).toFixed(2)})"></i></button>`;
  }
  function sync(force) {
    const on = !!Q; api.ui.classList.toggle('sq-on', on); bar.classList.toggle('on', on); map.classList.toggle('on', on); tip.classList.toggle('on', on);
    if (!on) return;
    const L = api.lead(), sq = squadOf(L); if (!sq) return;
    const picked = pickedUnits().filter((u) => u.sq === sq).length;
    const out = sq.units.filter(ON_MISSION), home = sq.units.filter((u) => !ON_MISSION(u)), po = pickedUnits().filter((u) => u.sq === sq), ord = po.length && po.every((u) => u.order === po[0].order) ? po[0].order : '';
    const html = `<div class="sq-cols"><div class="sq-col${out.length ? (out.length <= 4 && home.length > 4 ? ' few' : '') : ' nil'}"><button type="button" class="hb-rt sq-hd${Q.selName === 'mission' ? ' on' : ''}" data-g="mission" title="Pick everyone on a mission">ON MISSION ${out.length}</button><div class="sq-grid">${out.map(chipHtml).join('') || '<em>none</em>'}</div></div><div class="sq-col${home.length ? (home.length <= 4 && out.length > 4 ? ' few' : '') : ' nil'}"><button type="button" class="hb-rt sq-hd${Q.selName === 'standby' ? ' on' : ''}" data-g="standby" title="Pick everyone standing by">STAND BY ${home.length}</button><div class="sq-grid">${home.map(chipHtml).join('') || '<em>none</em>'}</div></div></div>
      <div class="sq-row sq-orders">${Object.keys(SQ_ORDERS).map((k) => `<button type="button" class="sq-ord${ord === k ? ' on' : ''}" data-o="${k}" title="${SQ_ORDERS[k].name}"><b>${SQ_ORDERS[k].icon}</b><small>${SQ_ORDERS[k].name}</small></button>`).join('')}<button type="button" class="sq-grp sq-more${bar.classList.contains('more') ? ' on' : ''}" data-m="1" title="Groups"><b>✔${picked}</b><small>Group</small></button></div>
      <div class="sq-row sq-groups"><button type="button" class="sq-grp${Q.selName === 'all' ? ' on' : ''}" data-g="all">All ${sq.units.length}</button><button type="button" class="sq-grp${Q.selName === 'sprig' ? ' on' : ''}" data-g="sprig">🌿</button><button type="button" class="sq-grp${Q.selName === 'pod' ? ' on' : ''}" data-g="pod">🫛</button>
        ${['A', 'B'].map((g) => `<button type="button" class="sq-grp${Q.groups[g] ? ' set' : ''}${Q.selName === g ? ' on' : ''}" data-g="${g}" title="Tap to pick, hold to save">${g}${Q.groups[g] ? '·' + Q.groups[g].length : '+'}</button>`).join('')}
        <button type="button" class="sq-dev" data-d="-1">−</button><button type="button" class="sq-dev" data-d="1">+🌱</button></div>`;
    // rebuild only when buttons change; health bars and regrow timers update in place, so taps never land on a replaced button
    const sig = html.replace(/transform:scaleX\([^)]*\)/g, '').replace(/⏳\d+/g, '⏳');
    if (sig !== bar._sig) { bar._sig = sig; bar.innerHTML = html; }
    else sq.units.forEach((u, i) => { const c = bar.querySelector(`[data-u="${u.slot}"]`); if (!c) return; const bar2 = c.querySelector('i'), sm = c.querySelector('small');
      const sc = `scaleX(${u.dead ? 0 : Math.max(0, u.hp / u.max).toFixed(2)})`; if (bar2.style.transform !== sc) bar2.style.transform = sc; if (u.dead) { const t = `⏳${Math.ceil(u.regrow)}`; if (sm.textContent !== t) sm.textContent = t; } });
  }
  const LEN0 = () => api.LEN;
  function mapView() { const LEN = api.LEN; if (WD && !map.classList.contains('big')) { const L = api.lead(), w = 62, h = w * map.height / map.width, B = WD.bounds; return { x0: Math.max(B.x0, Math.min(B.x1 - w, L.pos.x - w / 2)), w, z0: Math.min(B.z0, Math.max(B.z1 + h, L.pos.z + h / 2)), h }; } return WD ? { x0: X0, w: X1 - X0, z0: Z0, h: Z0 - WD.bounds.z1 } : { x0: -23, w: 46, z0: 6, h: LEN + 8 }; }
  function drawMap() {
    const g = map.getContext('2d'), W = map.width, H = map.height, v = mapView(), sx = W / v.w, sz = H / v.h, P = WD ? (x, z) => [(x - v.x0) * sx, H - (v.z0 - z) * sz] : (x, z) => [(x - v.x0) * sx, (v.z0 - z) * sz];   // the world map has north (the Dune Sea) at the top, like the painting
    const big = map.classList.contains('big'), k = WD ? (big ? 1.35 : 1.5) : 1;
    g.fillStyle = '#7fb04a'; g.fillRect(0, 0, W, H); if (WD) { const S = Q.worldS, B = WD.bounds; g.imageSmoothingEnabled = true; g.drawImage(Q.worldImg, (v.x0 - B.x0) * S, (v.z0 - v.h - B.z1) * S, v.w * S, v.h * S, 0, 0, W, H); }
    else if (api.grid && api.grid()) { g.fillStyle = '#8b8a86'; g.fillRect(0, 0, W, H); g.strokeStyle = '#3c3d42'; g.lineWidth = Math.max(2, 0.5 * sx); g.lineCap = 'square'; g.beginPath(); for (const [x1, z1, x2, z2] of api.grid().walls) { const [ax, ay] = P(x1, z1), [bx, by] = P(x2, z2); g.moveTo(ax, ay); g.lineTo(bx, by); } g.stroke(); }
    else { g.strokeStyle = '#e0c890'; g.lineWidth = 7; g.beginPath(); for (let z = v.z0; z >= v.z0 - v.h; z -= 2) { const [x, y] = P(api.pathX(z), z); z === v.z0 ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke(); }
    // fog
    g.fillStyle = WD ? 'rgba(30,28,52,.3)' : '#1d1626'; for (let j = 0; j < Q.fogH; j++) for (let i = 0; i < Q.fogW; i++) { if (Q.fog[j * Q.fogW + i]) continue; const [x, y] = P(X0 + i * CELL, Z0 - (WD ? j + 1 : j) * CELL); if (WD) { const xa = Math.round(x), ya = Math.round(y); g.fillRect(xa, ya, Math.round(x + CELL * sx) - xa, Math.round(y + CELL * sz) - ya); } else g.fillRect(x - 0.5, y - 0.5, CELL * sx + 1, CELL * sz + 1); }
    const dot = (x, z, r, c, ring) => { const [px, py] = P(x, z); g.beginPath(); g.arc(px, py, r, 0, 6.28); g.fillStyle = c; g.fill(); if (ring) { g.lineWidth = 2; g.strokeStyle = ring; g.stroke(); } };
    const lift = api.LIFT; dot(lift.x, lift.z, 6 * k, '#ffffff', '#7fd3ff');
    for (const c of Q.caches) if (c.seen && !c.taken) { const [px, py] = P(c.x, c.z); g.font = Math.round(18 * k) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(CACHES[c.kind].icon, px, py); }
    for (const n of Q.nests) if (n.seen) { const [px, py] = P(n.x, n.z); g.fillStyle = n.dead ? '#8a8a8a' : '#2a2030'; g.beginPath(); g.arc(px, py, 10 * k, 0, 6.28); g.fill(); g.lineWidth = 3; g.strokeStyle = n.dead ? '#cfcfcf' : '#b6ff5c'; g.stroke(); g.font = Math.round(13 * k) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n.dead ? '✖' : '☠', px, py + 1); }
    if (Q.boss && Q.boss.seen) { const [px, py] = P(Q.boss.x, Q.boss.z); g.font = Math.round(20 * k) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.globalAlpha = Q.boss.dead ? 0.45 : 1; g.fillText('🦓', px, py); g.globalAlpha = 1; }
    for (const f of api.E().foes) if (!f.dead && f.obj.visible) dot(f.obj.position.x, f.obj.position.z, 3.5 * k, '#ff4a5e');
    for (const u of live()) dot(u.pos.x, u.pos.z, (Q.sel.has(u) ? 3.5 : 2.6) * k, u.sq.col, Q.sel.has(u) ? '#ffffff' : null);
    api.alive().forEach((m) => dot(m.pos.x, m.pos.z, (m === api.lead() ? 6 : 5) * k, m === api.lead() ? '#ffd24d' : '#ffffff', '#3b3355'));
    if (WD && big) { const L = api.lead(), [lx, ly] = P(L.pos.x, L.pos.z), pu = (Q.t * 1.2) % 1; g.strokeStyle = `rgba(255,255,255,${(1 - pu).toFixed(2)})`; g.lineWidth = 3; g.beginPath(); g.arc(lx, ly, 8 * k + pu * 22, 0, 6.28); g.stroke();
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      for (const I of WD.isles) { const [cx, cz] = I.shapes[0], [px, py0] = P(cx, cz), py = Math.min(py0, H - 62); g.font = '26px sans-serif'; g.fillText(I.icon, px, py - 16); g.font = '900 17px Nunito, system-ui, sans-serif'; g.lineWidth = 4; g.strokeStyle = 'rgba(20,16,36,.85)'; g.strokeText(I.name, px, py + 12); g.fillStyle = '#fff'; g.fillText(I.name, px, py + 12); }
      g.font = '900 15px Nunito, system-ui, sans-serif'; g.lineWidth = 4; g.strokeStyle = 'rgba(20,16,36,.85)'; g.strokeText('You are here', lx, ly - 14 * k - 8); g.fillStyle = '#ffd24d'; g.fillText('You are here', lx, ly - 14 * k - 8);
      g.fillStyle = 'rgba(20,16,36,.78)'; g.fillRect(0, 0, W, 40); g.fillRect(0, H - 34, W, 34); g.fillStyle = '#fff'; g.font = '900 20px Nunito, system-ui, sans-serif'; g.fillText('🗺️ World of Elodoria', W / 2, 21); g.font = '800 14px Nunito, system-ui, sans-serif'; g.fillText(Q.sel.size ? 'Tap a place to send the picked soldiers' : 'Mist = not explored yet · tap to close', W / 2, H - 17);
      g.font = '900 16px sans-serif'; g.fillStyle = '#fff'; g.fillText('N ▲', W - 28, 21); }
    if (Q.point && Q.point.t > 0) { const [px, py] = P(Q.point.x, Q.point.z); g.strokeStyle = '#ffd24d'; g.lineWidth = 3; g.beginPath(); g.arc(px, py, 8 + (1 - Q.point.t / 2.5) * 6, 0, 6.28); g.stroke(); }
  }

  // ------------------------------------------------------------------ simulation
  const v2 = new THREE.Vector3();
  function steer(u, tx, tz, dt, near = 0.4, spd = u.T.speed) {
    let dx = tx - u.pos.x, dz = tz - u.pos.z; const d = Math.hypot(dx, dz); let mx = 0, mz = 0;
    if (d > near) { const w = api.nav && api.nav(u, tx, tz), wg = WD && !(w && !w.last) && WD.guide(u.pos.x, u.pos.z, tx, tz); if (w && !w.last) { dx = w.x - u.pos.x; dz = w.z - u.pos.z; } else if (wg) { dx = wg.x - u.pos.x; dz = wg.z - u.pos.z; } const dd = Math.hypot(dx, dz) || 1; mx = dx / dd; mz = dz / dd; }   // nav mesh waypoint round the house
    for (const o of u.sq.units) { if (o === u || o.dead) continue; const ox = u.pos.x - o.pos.x, oz = u.pos.z - o.pos.z, od = Math.hypot(ox, oz); if (od < 0.65 && od > 1e-4) { mx += ox / od * 0.9; mz += oz / od * 0.9; } }
    v2.set(mx * spd, 0, mz * spd); u.vel.lerp(v2, 1 - Math.exp(-dt * 8));
    let nx = u.pos.x + u.vel.x * dt, nz = u.pos.z + u.vel.z * dt;
    for (const c of api.E().colliders) { const cx = nx - c.x, cz = nz - c.z, cd = Math.hypot(cx, cz), rr = c.r + 0.25; if (cd < rr && cd > 1e-4) { nx = c.x + cx / cd * rr; nz = c.z + cz / cd * rr; } }
    if (WD) { const q = WD.step(u.pos.x, u.pos.z, nx, nz); nx = q.x; nz = q.z; } else { { const hw = api.grid && api.grid() ? api.grid().half : 15; nx = Math.max(api.pathX(nz) - hw, Math.min(api.pathX(nz) + hw, nx)); } nz = Math.max(-api.LEN + 1, Math.min(5, nz)); } u.pos.x = nx; u.pos.z = nz;
    if (Math.hypot(u.vel.x, u.vel.z) > 0.2) u.heading = Math.atan2(u.vel.x, u.vel.z);
    return d;
  }
  function shoot(from, to, col, onHit) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: col })), y0 = api.height(from.x, from.z) + 0.5; m.position.set(from.x, y0, from.z); api.scene().add(m);
    Q.shots.push({ m, x0: from.x, y0, z0: from.z, tx: to.x, tz: to.z, ty: api.height(to.x, to.z) + 0.6, t: 0, life: 0.45, onHit });
  }
  function strike(u, f) {
    if (u.cd > 0) return; u.cd = u.T.cd; const roll = Math.random(), dmg = dmgOf(u) * (0.85 + roll * 0.3);
    const hit = () => { if (f.dead) return; const before = f.hp; api.hitFoe(f, dmg, u, { roll }); giveXp(u, Math.max(1, Math.round((before - Math.max(0, f.hp)) * 0.25))); if (f.hp <= 0) { api.killFoe(f, []); giveXp(u, 10 + Math.round(f.F.exp)); } };
    u.atkT = 0.35; if (u.type === 'pod') shoot(u.pos, f.obj.position, '#b9e07a', hit); else { hit(); u.obj.userData.body.position.y = 0.42; }
  }
  function hitNest(u, n) {
    if (u.cd > 0 || n.dead) return; u.cd = u.T.cd; const roll = Math.random(), dmg = dmgOf(u) * (0.85 + roll * 0.3);
    const hit = () => { if (n.dead) return; n.hp -= dmg; n.flash = 0.2; n.obj.userData.hb.visible = true; giveXp(u, 1); api.dmgPop({ x: n.x, y: api.height(n.x, n.z), z: n.z }, 2.4, Math.round(dmg), roll > 0.85 ? 'y' : 'w'); if (n.hp <= 0) breakNest(n, u); };
    u.atkT = 0.35; if (u.type === 'pod') shoot(u.pos, { x: n.x, z: n.z }, '#b9e07a', hit); else { hit(); u.obj.userData.body.position.y = 0.42; }
  }
  /** Stripe Jaw only loses life while BOSS.need or more soldiers are striking it together */
  function hitBoss(u) {
    const B = Q.boss; if (u.cd > 0 || !B || B.dead) return; u.cd = u.T.cd; u.bossT = Q.t; const roll = Math.random(), dmg = dmgOf(u) * (0.85 + roll * 0.3);
    const hit = () => { if (B.dead) return; const n = live().filter((x) => !x.eaten && x.bossT > Q.t - 1.6).length, at = { x: B.x, y: api.height(B.x, B.z), z: B.z };
      if (n >= BOSS.need) { B.hp -= dmg; B.lastHit = Q.t; B.flash = 0.2; giveXp(u, 1); api.dmgPop(at, 4.6, Math.round(dmg), roll > 0.85 ? 'y' : 'w'); if (B.hp <= 0) killBoss(u); }
      else if ((B.popT || 0) < Q.t) { B.popT = Q.t + 0.7; api.dmgPop(at, 4.6, `${n}/${BOSS.need}`, 'm'); if ((B.tipT || 0) < Q.t) { B.tipT = Q.t + 9; api.toast(`🛡️ Stripe Jaw shrugs it off: ${BOSS.need} soldiers must attack together (${n} now)`, 2200); } } };
    u.atkT = 0.35; if (u.type === 'pod') shoot(u.pos, { x: B.x, z: B.z }, '#b9e07a', hit); else { hit(); u.obj.userData.body.position.y = 0.42; }
  }
  function bossSnd(kind) { const B = Q.boss, l = api.lead && api.lead(); if (!B || !l || !api.audio) return; const d = Math.hypot(l.pos.x - B.x, l.pos.z - B.z); if (d > 30) return; const c = api.audio(); if (c) { jawSound(c, kind, (kind === 'step' ? 0.7 : 1) * (1 - d / 30)); B.snd = (B.snd || 0) + 1; } }
  function killBoss(u) { bossSnd('die');
    const B = Q.boss; if (B.eat) { spit(B, B.eat.u); B.eat = null; } for (const e of B.belly.splice(0)) { spit(B, e.u); B.escaped++; api.feed(`🧗 ${e.u.name} tumbled out of Stripe Jaw!`, 'grow'); } B.dead = true; B.hp = 0; B.mode = 'dead'; api.burst(B.x, api.height(B.x, B.z) + 2.5, B.z, '#ffffff', 40, 5); api.burst(B.x, api.height(B.x, B.z) + 2, B.z, '#22232a', 30, 4);
    if (u) giveXp(u, 60); for (const x of live()) if (Math.hypot(x.pos.x - B.x, x.pos.z - B.z) < 14) giveXp(x, 30); api.coins(api.lead(), 150);
    api.feed('🏆 Stripe Jaw is down! The soldiers cheer', 'grow'); api.toast('🏆 Stripe Jaw defeated!', 2600);
  }
  const bv = new THREE.Vector3();
  function bossBar(B) { const key = Math.ceil(B.hp / B.max * 50) + ':' + B.atk + ':' + B.dead; if (key === B.barKey) return; B.barKey = key; const g = B.bc.getContext('2d'); g.clearRect(0, 0, 256, 64);
    g.font = '900 22px Nunito, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = 'rgba(20,16,36,.9)'; const ok = B.atk >= BOSS.need, txt = B.dead ? 'Stripe Jaw · defeated' : `Stripe Jaw · ⚔ ${B.atk}/${BOSS.need}`; g.strokeText(txt, 128, 16); g.fillStyle = ok ? '#b6ff5c' : '#ffffff'; g.fillText(txt, 128, 16);
    g.fillStyle = 'rgba(20,16,36,.85)'; g.fillRect(18, 34, 220, 18); g.fillStyle = ok ? '#ff5a6e' : '#9aa0b4'; g.fillRect(21, 37, 214 * Math.max(0, B.hp / B.max), 12); B.bar.material.map.needsUpdate = true; }
  function bossTick(dt) {
    const B = Q.boss; if (!B) return; B.t += dt; B.cd = Math.max(0, B.cd - dt); const o = B.obj;
    if (B.dead) { B.model.animate(dt, 'dead'); bossBar(B); return; }
    B.atk = live().filter((x) => !x.eaten && x.bossT > Q.t - 1.6).length; if (Q.t - B.lastHit > 6) B.hp = Math.min(B.max, B.hp + dt * 8);
    if (B.eat) { const e = B.eat; e.t += dt; const k = Math.min(1, e.t / 0.4); e.u.obj.position.lerpVectors(e.from, B.model.mouth(bv), k); e.u.obj.scale.setScalar(1 - 0.6 * k);
      if (k >= 1) { e.u.obj.scale.setScalar(1); e.u.obj.visible = false; B.belly.push({ u: e.u, c: 0 }); api.feed(`😱 Stripe Jaw swallowed ${e.u.name} whole! ${e.u.name} is climbing back out…`, 'help'); B.eat = null; B.eaten++; B.mode = 'gulp'; B.mt = 0; bossSnd('gulp'); } }
    bellyTick(B, dt);
    let moving = 0;
    if (B.mode === 'bite') { B.mt += dt; const p = B.mt / 1.05; if (p >= 0.6 && !B.struck) { B.struck = true; bossBite(B); } if (p >= 1 && !B.eat) { B.mode = 'roam'; } B.model.animate(dt, 'bite', Math.min(1, p)); }
    else if (B.mode === 'gulp') { B.mt += dt; B.model.animate(dt, 'gulp', Math.min(1, B.mt / 0.9)); if (B.mt >= 0.9) B.mode = 'roam'; }
    else { // roam, or chase whoever is nearest
      let tg = null, td = BOSS.sense; const home = Math.hypot(B.x - BC.home[0], B.z - BC.home[1]);
      if (home < BC.leash) { for (const u of live()) { if (!bossCan(B, u)) continue; const d = Math.hypot(u.pos.x - B.x, u.pos.z - B.z); if (d < td) { td = d; tg = u; } } for (const m of api.alive()) { if (BN && !BN.reach(m.pos.x, m.pos.z, B.x, B.z)) continue; const d = Math.hypot(m.pos.x - B.x, m.pos.z - B.z); if (d < td - 1) { td = d; tg = m; } } }
      let gx = null, gz = 0, sp = BOSS.walk;
      if (tg) { gx = tg.pos.x; gz = tg.pos.z; sp = BOSS.run; B.goal = null; if (td - BOSS.r < 1.5 && B.cd <= 0) { B.mode = 'bite'; B.mt = 0; B.struck = false; bossSnd('roar'); B.cd = BOSS.biteCd; B.heading = Math.atan2(gx - B.x, gz - B.z); gx = null; } else if (td - BOSS.r < 1.0) gx = null; }
      else { B.pause -= dt; if (!B.goal && B.pause <= 0) { for (let k = 0; k < 8; k++) { const a = Math.random() * 6.283, r = 2 + Math.random() * BC.roam, x = BC.home[0] + Math.cos(a) * r, z = BC.home[1] + Math.sin(a) * r; if (BN ? !BN.blockedAt(x, z) && BN.reach(x, z, B.x, B.z) : WD.walkable(x, z, 2.5)) { B.goal = { x, z }; break; } } }
        if (B.goal) { gx = B.goal.x; gz = B.goal.z; if (Math.hypot(gx - B.x, gz - B.z) < 0.8) { B.goal = null; B.pause = 2 + Math.random() * 3; gx = null; } } }
      if (gx != null && B.mode !== 'bite') { if (BN) { const w = BN.navStep(B, gx, gz); if (w) { gx = w.x; gz = w.z; } } const dx = gx - B.x, dz = gz - B.z, d = Math.hypot(dx, dz) || 1, want = Math.atan2(dx, dz); let da = want - B.heading; while (da > Math.PI) da -= 6.2832; while (da < -Math.PI) da += 6.2832; B.heading += da * Math.min(1, dt * 3);
        const q = bossStep(B, B.x + Math.sin(B.heading) * sp * dt, B.z + Math.cos(B.heading) * sp * dt); for (const [ax, az, ar] of BC.avoid) { const ex = q.x - ax, ez = q.z - az, ed = Math.hypot(ex, ez); if (ed < ar && ed > 1e-3) { q.x = ax + ex / ed * ar; q.z = az + ez / ed * ar; } } moving = Math.hypot(q.x - B.x, q.z - B.z) / Math.max(dt, 1e-4); B.x = q.x; B.z = q.z; if (moving > 0.3) { B.stepT = (B.stepT || 0) - dt * (sp > BOSS.walk ? 1.6 : 1); if (B.stepT <= 0) { B.stepT = 0.65; bossSnd('step'); } } if (moving < 0.2 && !tg) { B.goal = null; B.pause = 1; } }
      if (B.mode !== 'bite') B.model.animate(dt, moving > 0.25 ? 'walk' : 'idle', 0, sp); }
    o.position.set(B.x, api.height(B.x, B.z) - 0.1, B.z); o.rotation.y = B.heading; B.bar.visible = B.seen; bossBar(B);
  }
  /** the bite lands: the nearest soldier in front is swallowed whole; a Sprout in reach is bitten and knocked back */
  // A swallowed soldier climbs back up the throat. The belly wears it down meanwhile, so a healthy soldier gets out and a badly hurt one does not.
  // Hurting Stripe Jaw (7 or more attackers) makes the climb faster.
  function spit(B, u, hurtTo) { const fx = Math.sin(B.heading), fz = Math.cos(B.heading), x = B.x + fx * (BOSS.r + 1.3), z = B.z + fz * (BOSS.r + 1.3); u.eaten = false; u.obj.visible = true; u.obj.scale.setScalar(1); u.pos.x = x; u.pos.z = z; u.obj.position.set(x, api.height(x, z), z); u.vel.set(fx * 3, 0, fz * 3); if (hurtTo != null) u.hp = hurtTo; api.burst(x, api.height(x, z) + 0.8, z, '#ffe9a8', 10, 2.4); }
  function bellyTick(B, dt) { for (let i = B.belly.length - 1; i >= 0; i--) { const e = B.belly[i], u = e.u; if (u.dead) { B.belly.splice(i, 1); continue; }
      e.c += dt / BOSS.climb * (Q.t - B.lastHit < 1.5 ? 1.8 : 1); u.hp -= u.max * BOSS.digest * dt;
      if (u.hp <= 0) { B.belly.splice(i, 1); u.eaten = false; u.obj.visible = true; u.hp = 0; B.lost++; fall(u, `💀 ${u.name} could not climb out of Stripe Jaw. A new seed regrows in ${REGROW}s`); }
      else if (e.c >= 1) { B.belly.splice(i, 1); spit(B, u); B.escaped++; bossSnd('gulp'); api.feed(`🧗 ${u.name} climbed out of Stripe Jaw!`, 'grow'); api.pop && api.pop(u.pos.x, u.pos.z, 'Escaped!'); } } }
  // can Stripe Jaw get at this soldier? Not one inside it, dug into the ground, or behind a shut door
  const bossCan = (B, u) => !u.eaten && !((u.bur || 0) > 0.5) && (!BN || BN.reach(u.pos.x, u.pos.z, B.x, B.z));
  function bossStep(B, nx, nz) { if (!BN) return WD.step(B.x, B.z, nx, nz); if (!BN.blockedAt(nx, nz)) return { x: nx, z: nz }; if (!BN.blockedAt(nx, B.z)) return { x: nx, z: B.z }; if (!BN.blockedAt(B.x, nz)) return { x: B.x, z: nz }; return { x: B.x, z: B.z }; }
  function bossBite(B) {
    const fx = Math.sin(B.heading), fz = Math.cos(B.heading); let best = null, bd = BOSS.r + 2.4;
    for (const u of live()) { if (!bossCan(B, u)) continue; const dx = u.pos.x - B.x, dz = u.pos.z - B.z, d = Math.hypot(dx, dz); if (d < bd && (dx * fx + dz * fz) / (d || 1) > 0.3) { bd = d; best = u; } }
    if (best) { best.eaten = true; best.vel.set(0, 0, 0); B.eat = { u: best, t: 0, from: best.obj.position.clone() }; api.burst(best.pos.x, api.height(best.pos.x, best.pos.z) + 0.6, best.pos.z, '#ffffff', 8, 2); return; }
    for (const m of api.alive()) { if (BN && !BN.reach(m.pos.x, m.pos.z, B.x, B.z)) continue; const dx = m.pos.x - B.x, dz = m.pos.z - B.z, d = Math.hypot(dx, dz); if (d < BOSS.r + 2.2 && (dx * fx + dz * fz) / (d || 1) > 0.2) { api.hurtBy(m, BOSS.dmg, B.x, B.z); break; } }
  }
  function breakNest(n, u) {
    n.dead = true; const sc = api.scene(); api.burst(n.x, api.height(n.x, n.z) + 1.5, n.z, '#b6ff5c', 30, 4); n.obj.userData.cloud.visible = false; n.obj.userData.glow.visible = false; n.obj.userData.hb.visible = false; n.obj.scale.set(1, 0.4, 1);
    if (u) giveXp(u, 30); for (const x of live()) if (Math.hypot(x.pos.x - n.x, x.pos.z - n.z) < 10) giveXp(x, 12);
    const left = Q.nests.filter((x) => !x.dead).length; api.feed(`💥 A Seed Rot camp is destroyed! ${3 - left}/3`, 'grow'); api.toast(left ? `💥 Rot camp destroyed: ${left} left` : '🏆 All Seed Rot camps destroyed!', 2200);
    const L = api.lead(); api.coins(L, 20 + n.i * 15);
    if (!left && !Q.cleared) { Q.cleared = true; api.feed('🏆 The Battle Lab is clear. Great commanding!', 'grow'); }
    void sc;
  }
  function nearFoe(p, r) { const n = api.nearestFoe(p, r); return n ? n.f : null; }
  function nearNest(p, r) { let best = null; for (const n of Q.nests) { if (n.dead) continue; const d = Math.hypot(n.x - p.x, n.z - p.z) - n.r; if (d < r && (!best || d < best.d)) best = { n, d }; } return best && best.n; }
  /** the nearest fogged cell to scout, a little ahead of the scout and spread between scouts. */
  function reconGoal(u) {
    let best = null; const W = Q.fogW;
    for (let j = 0; j < Q.fogH; j += 2) for (let i = 0; i < W; i += 2) { if (Q.fog[j * W + i]) continue; const x = X0 + (i + 0.5) * CELL, z = Z0 - (j + 0.5) * CELL; if (WD ? !Q.land[j * W + i] : (Math.abs(x - api.pathX(z)) > (api.grid && api.grid() ? api.grid().half + 1 : 14) || z < -api.LEN + 2 || z > 5)) continue;
      let d = Math.hypot(x - u.pos.x, z - u.pos.z); for (const o of live()) if (o !== u && o.reconGoal) { const od = Math.hypot(o.reconGoal.x - x, o.reconGoal.z - z); if (od < 8) d += (8 - od) * 2; } if (!best || d < best.d) best = { x, z, d }; }
    return best;
  }
  function unitTick(u, dt) {
    const sq = u.sq, m = sq.m; u.cd = Math.max(0, u.cd - dt); u.t += dt;
    if (u.order === 'hide') { steer(u, u.pos.x, u.pos.z, dt); return; }   // dug in: stays put, does not fight
    if (u.order === 'recon') {
      const f = nearFoe(u.pos, 2.2); if (f) { const fp = f.obj.position; if (Math.hypot(fp.x - u.pos.x, fp.z - u.pos.z) > u.T.range + f.r * 0.6) steer(u, fp.x, fp.z, dt, 0.2); else { u.heading = Math.atan2(fp.x - u.pos.x, fp.z - u.pos.z); strike(u, f); } return; }
      if (!u.reconGoal || seenAt(u.reconGoal.x, u.reconGoal.z) || u.t > (u.reconT || 0)) { u.reconGoal = reconGoal(u); u.reconT = u.t + 8; if (!u.reconGoal) { u.order = 'follow'; api.feed(`🔭 ${u.name}: the whole map is uncovered`); return; } }
      steer(u, u.reconGoal.x, u.reconGoal.z, dt, 0.5, u.T.speed * 1.25); return; }
    const anchor = u.order === 'hold' || u.order === 'attack' ? u.goal : null;
    const aggro = u.order === 'hold' ? 5 : u.order === 'attack' ? 7 : u.order === 'heal' ? 0 : 5.5;
    let f = nearFoe(anchor && u.order === 'hold' ? anchor : u.pos, aggro) || nearFoe(u.pos, u.type === 'pod' ? u.T.range : 2.2);
    if (f && u.order === 'follow' && Math.hypot(f.obj.position.x - m.pos.x, f.obj.position.z - m.pos.z) > 9) f = null;   // followers don't run off
    if (f) { const fp = f.obj.position, d = Math.hypot(fp.x - u.pos.x, fp.z - u.pos.z); if (d > u.T.range + f.r * 0.6) steer(u, fp.x, fp.z, dt, 0.2); else { steer(u, u.pos.x, u.pos.z, dt); u.heading = Math.atan2(fp.x - u.pos.x, fp.z - u.pos.z); strike(u, f); } return; }
    { const B = Q.boss; if (B && !B.dead && B.seen && u.order !== 'heal') { const d = Math.hypot(B.x - u.pos.x, B.z - u.pos.z) - BOSS.r, reach = u.order === 'attack' ? 18 : u.order === 'hold' ? 5 : 6.5;
      if (d < reach && !(u.order === 'follow' && Math.hypot(B.x - m.pos.x, B.z - m.pos.z) > 13)) { if (d > u.T.range) steer(u, B.x, B.z, dt, 0.2); else { steer(u, u.pos.x, u.pos.z, dt); u.heading = Math.atan2(B.x - u.pos.x, B.z - u.pos.z); hitBoss(u); } return; } } }
    const n = nearNest(u.pos, u.order === 'attack' ? 6 : 2.5);
    if (n && n.seen) { const d = Math.hypot(n.x - u.pos.x, n.z - u.pos.z) - n.r; if (d > u.T.range) steer(u, n.x, n.z, dt, 0.2); else { steer(u, u.pos.x, u.pos.z, dt); u.heading = Math.atan2(n.x - u.pos.x, n.z - u.pos.z); hitNest(u, n); } return; }
    if (anchor) { const a = anchor.i / Math.max(1, anchor.n) * 6.28, r = anchor.n > 1 ? 1.1 + (anchor.i % 2) * 0.7 : 0; steer(u, anchor.x + Math.cos(a) * r, anchor.z + Math.sin(a) * r, dt, 0.3);
      if (u.order === 'attack' && Math.hypot(anchor.x - u.pos.x, anchor.z - u.pos.z) < 2.5) { const nx = nextCamp(u.pos); if (nx && Math.hypot(nx.x - anchor.x, nx.z - anchor.z) < 6) return; u.order = 'hold'; }
      return; }
    // follow: a loose block behind the Sprout
    const i = u.slot, back = 1.7 + (i >> 1) * 0.7, lat = (i % 2 ? 1 : -1) * (0.6 + ((i >> 1) % 3) * 0.45), hx = Math.sin(m.heading || 0), hz = Math.cos(m.heading || 0);
    steer(u, m.pos.x - hx * back + hz * lat, m.pos.z - hz * back - hx * lat, dt, 0.4, u.T.speed * 1.2);
  }
  // a soldier that hides digs into the ground: only a little heap of earth shows where it is
  let moundGeo = null, moundMat = null;
  function mound(u, y) { if (!(u.bur > 0)) { if (u.mound) { api.scene().remove(u.mound); u.mound = null; } return; }
    if (!u.mound) { moundGeo = moundGeo || new THREE.SphereGeometry(0.42, 10, 6, 0, 6.2832, 0, 1.5708); moundMat = moundMat || new THREE.MeshStandardMaterial({ color: '#6b5238', roughness: 1 }); u.mound = new THREE.Mesh(moundGeo, moundMat); u.mound.userData.shared = true; api.scene().add(u.mound); }
    u.mound.position.set(u.pos.x, y, u.pos.z); u.mound.scale.set(u.bur, 0.38 * u.bur, u.bur); }
  function hurtUnit(u, f) {
    f.cd = 1.2; f.lunge = 0.25; if (u.dead) return; const dmg = f.dmg; u.hp -= dmg; u.flash = 0.25;
    api.dmgPop({ x: u.pos.x, y: api.height(u.pos.x, u.pos.z), z: u.pos.z }, 1.0, Math.round(dmg), 'm');
    if (u.hp <= 0) fall(u);
  }
  function fall(u, msg) {
    u.dead = true; u.hp = 0; u.regrow = REGROW; Q.fallen = (Q.fallen || 0) + 1; u.obj.visible = false; u.bur = 0; mound(u, 0); api.burst(u.pos.x, api.height(u.pos.x, u.pos.z) + 0.4, u.pos.z, '#c9a76a', 10, 2);
    api.feed(msg || `🥀 ${u.name} (Lv ${u.lv}) fell. A new seed regrows in ${REGROW}s`);
  }
  function regrow(u, quiet) {
    const sq = u.sq, fresh = makeUnit(sq, u.type, u.slot, quiet); api.scene().remove(u.obj); sq.units[u.slot] = fresh;
    for (const k of ['A', 'B']) if (Q.groups[k]) Q.groups[k] = Q.groups[k].map((x) => (x === u ? fresh : x));
    if (Q.sel.has(u)) { Q.sel.delete(u); Q.sel.add(fresh); }
    if (!quiet) api.feed(`🌱 A new ${fresh.T.name} regrew beside ${sq.m.name}`, 'grow');
  }
  function targetFor(f, d) {
    if (!Q) return null; let best = null, bd = d; const fp = f.obj.position;
    for (const u of live()) { if ((u.bur || 0) > 0.5) continue; const dd = Math.hypot(u.pos.x - fp.x, u.pos.z - fp.z); if (dd < bd && dd < f.sense) { bd = dd; best = u; } }
    return best ? { u: best, d: Math.max(0.01, bd) } : null;
  }

  function tick(dt) {
    if (!Q) return; const E = api.E(); if (!E || E.phase !== 'play') return; Q.t += dt;
    // squads follow the team: a Sprout who faints leaves its soldiers holding
    for (const [m, sq] of Q.squads) { for (const u of sq.units) {
      if (u.dead) { u.regrow -= dt; if (u.regrow <= 0 && !m.out) regrow(u); continue; } if (u.eaten) continue;
      if (WD && u.order === 'follow' && !m.out && Math.hypot(u.pos.x - m.pos.x, u.pos.z - m.pos.z) > 36) { const q = WD.dryNear(m.pos.x + (Math.random() - 0.5) * 3, m.pos.z + 1 + Math.random() * 2); u.pos.x = q.x; u.pos.z = q.z; u.vel.set(0, 0, 0); }   // left far behind in the wide world: hop back to the Sprout
      if (m.out && u.order === 'follow') { u.order = 'hold'; u.goal = { x: u.pos.x, z: u.pos.z, i: 0, n: 1 }; }
      unitTick(u, dt); const y = api.height(u.pos.x, u.pos.z), mv = Math.hypot(u.vel.x, u.vel.z) > 0.3;
      u.bur = Math.max(0, Math.min(1, (u.bur || 0) + (u.order === 'hide' ? dt / 0.45 : -dt / 0.3))); mound(u, y);
      u.obj.position.set(u.pos.x, y + Math.abs(Math.sin(u.t * (mv ? 10 : 3))) * 0.06 * (1 - u.bur) - u.bur * 1.05, u.pos.z); u.obj.rotation.y = u.heading;
      const ud = u.obj.userData, bd = ud.body; bd.position.y += (0.3 - bd.position.y) * Math.min(1, dt * 10); u.flash = Math.max(0, u.flash - dt); bd.material.emissive && bd.material.emissive.set(u.flash > 0 ? '#ff6a6a' : '#000000');
      const picked = Q.sel.has(u); ud.ring.material.color.set(picked ? '#ffffff' : sq.col); ud.ring.material.opacity = picked ? 0.6 + Math.sin(Q.t * 6) * 0.3 : 0.55;
      if (ud.star.visible) ud.star.rotation.y += dt * 3; animateSeed(u, dt);
      if (u.order === 'heal') { u.hp = Math.min(u.max, u.hp + dt * (foeNear8(u) ? 3 : 7)); if (u.hp >= u.max) { u.order = 'follow'; api.feed(`💚 ${u.name} is healed and back in support`, 'grow'); sync(true); } }
      else if (!foeNear8(u)) u.hp = Math.min(u.max, u.hp + dt * 1.5); } }
    bossTick(dt);
    Q.saveT = (Q.saveT || 0) + dt; if (Q.saveT > 12 && !Q.noSave) { Q.saveT = 0; saveNow(false); }   // autosave (wall-clock seconds of play)
    // shots
    for (let i = Q.shots.length - 1; i >= 0; i--) { const s = Q.shots[i]; s.t += dt; const k = Math.min(1, s.t / s.life); s.m.position.set(s.x0 + (s.tx - s.x0) * k, s.y0 + (s.ty - s.y0) * k + Math.sin(k * Math.PI) * 0.8, s.z0 + (s.tz - s.z0) * k);
      if (k >= 1) { api.scene().remove(s.m); s.m.geometry.dispose(); s.m.material.dispose(); Q.shots.splice(i, 1); try { s.onHit(); } catch (e) {} } }
    // camps: guards respawn while the camp stands; the cloud churns
    for (const n of Q.nests) { if (n.dead) continue; const ud = n.obj.userData; ud.cloud.rotation.y += dt * 0.3; ud.glow.material.emissiveIntensity = 1 + Math.sin(Q.t * 3 + n.i) * 0.4; n.flash = Math.max(0, (n.flash || 0) - dt);
      if (ud.hb.visible) { ud.hb.scale.x = Math.max(0.001, n.hp / n.max); ud.hb.quaternion.copy(api.camera().quaternion); }
      n.guards = n.guards.filter((f) => !f.dead); n.spawnT -= dt; if (n.spawnT <= 0) { n.spawnT = 22 - n.i * 3; if (n.guards.length < 3 + n.i) { const f = spawnGuard(n); f.obj.visible = n.seen; api.burst(n.x, api.height(n.x, n.z) + 1.2, n.z, '#3b2c3f', 10, 1.5); } } }
    // vision: fog, what shows in the world
    Q.visT = (Q.visT || 0) - dt; if (Q.visT <= 0) { Q.visT = 0.2; vision(); }
    // caches: walk onto them (Sprout or soldier)
    for (const c of Q.caches) { if (c.taken || !c.seen) continue; c.obj.rotation.y += dt; const who = [...api.alive(), ...live()].find((w) => Math.hypot(w.pos.x - c.x, w.pos.z - c.z) < 1.1); if (who) takeCache(c, who); }
    if (Q.point) Q.point.t -= dt;
    Q.uiT -= dt; if (Q.uiT <= 0) { Q.uiT = 0.35; sync(); }
    Q.mapT -= dt; if (Q.mapT <= 0) { Q.mapT = 0.15; drawMap(); }
  }
  const foeNear8 = (u) => !!api.nearestFoe(u.pos, 6);
  function vision() {
    const eyes = []; for (const m of api.alive()) eyes.push([m.pos.x, m.pos.z, 9]); for (const u of live()) eyes.push([u.pos.x, u.pos.z, u.order === 'recon' ? 10 : 6.5]);
    for (const [x, z, r] of eyes) reveal(x, z, r);
    const inView = (x, z, pad = 0) => eyes.some(([ex, ez, r]) => (ex - x) ** 2 + (ez - z) ** 2 < (r + pad) ** 2);
    for (const f of api.E().foes) if (!f.dead) f.obj.visible = inView(f.obj.position.x, f.obj.position.z, 1);
    { const B = Q.boss; if (B) { const near = eyes.some(([ex, ez]) => (ex - B.x) ** 2 + (ez - B.z) ** 2 < 26 * 26); B.obj.visible = near || B.dead && B.seen; if (near && !B.seen && eyes.some(([ex, ez]) => (ex - B.x) ** 2 + (ez - B.z) ** 2 < 17 * 17)) { B.seen = true; bossSnd('roar'); api.feed('🦓 Stripe Jaw roams here. It swallows soldiers whole!', 'help'); api.toast(`🦓 Stripe Jaw! Only ${BOSS.need} or more soldiers attacking together can hurt it`, 2800); } } }
    for (const n of Q.nests) { if (!n.seen && seenAt(n.x, n.z)) { n.seen = true; n.obj.visible = true; api.feed('☠ Recon found a Seed Rot camp!', 'help'); api.toast('☠ Seed Rot camp spotted: it shows on the map', 1600); } }
    for (const c of Q.caches) if (!c.seen && seenAt(c.x, c.z)) { c.seen = true; c.obj.visible = true; api.feed(`${CACHES[c.kind].icon} Recon found a ${CACHES[c.kind].name}`, 'grow'); }
  }
  function takeCache(c, who) {
    c.taken = true; api.scene().remove(c.obj); const C = CACHES[c.kind]; api.burst(c.x, api.height(c.x, c.z) + 0.6, c.z, C.col, 16, 2);
    const sq = who.soldier ? who.sq : squadOf(who); const units = sq ? sq.units : [];
    if (c.kind === 'seeds') { let n = 0; for (const sq2 of Q.squads.values()) for (const u of [...sq2.units]) if (u.dead) { regrow(u, true); n++; } api.toast(`🌰 Seed cache: ${n ? `${n} soldiers regrew` : 'everyone is already standing'}`, 1600); }
    else if (c.kind === 'dew') { for (const u of live()) u.hp = u.max; api.toast('💧 Dew pool: every soldier healed', 1500); }
    else { api.coins(api.lead(), 25); api.toast('🪙 Coin stash: +25', 1400); }
    void units; api.feed(`${C.icon} ${who.name || 'A soldier'} took the ${C.name}: ${C.desc}`, 'grow');
  }
  function finish() { if (!Q) return; if (!Q.noSave) saveNow(false); for (const u of allUnits()) api.scene().remove(u.obj); if (Q.boss) { api.scene().remove(Q.boss.obj); Q.boss.bar.material.map.dispose(); Q.boss.bar.material.dispose(); Q.boss.model.dispose(); } Q = null; sync(); }

  /** heal every living soldier by a share of its health (the Healing Bloom summon); returns how many */
  function healAll(frac) { if (!Q) return 0; let n = 0; for (const sq of Q.squads.values()) for (const u of sq.units) if (!u.dead) { u.hp = Math.min(u.max, u.hp + u.max * frac); n++; } return n; }
  return { setup, tick, targetFor, hurtUnit, finish, healAll, saveNow, resetSave, hasSave: () => !!saved(), active: () => !!Q,
    state: () => Q && { squads: [...Q.squads.values()].map((sq) => ({ who: sq.m.name, size: sq.size, units: sq.units.map((u) => ({ type: u.type, lv: u.lv, xp: u.xp, hp: Math.round(u.hp), dead: u.dead, order: u.order, x: +u.pos.x.toFixed(1), z: +u.pos.z.toFixed(1) })) })),
      picked: pickedUnits().length, seen: +(Q.fog.reduce((a, b) => a + b, 0) / Q.fog.length).toFixed(3), nests: Q.nests.map((n) => ({ seen: !!n.seen, dead: n.dead, hp: Math.round(n.hp), guards: n.guards.filter((f) => !f.dead).length, x: +n.x.toFixed(1), z: +n.z.toFixed(1) })), caches: Q.caches.map((c) => ({ kind: c.kind, seen: !!c.seen, taken: c.taken })), fallen: Q.fallen || 0 },
    boss: () => (Q && Q.boss ? { hp: Math.round(Q.boss.hp), max: Q.boss.max, atk: Q.boss.atk, eaten: Q.boss.eaten, belly: Q.boss.belly.length, escaped: Q.boss.escaped, lost: Q.boss.lost, mode: Q.boss.mode, dead: Q.boss.dead, seen: Q.boss.seen, x: +Q.boss.x.toFixed(1), z: +Q.boss.z.toFixed(1), joints: Q.boss.model.joints() } : null),
    _Q: () => Q, order, pickGroup, saveGroup, toggleUnit, resize, revealAll: () => { if (Q) { Q.fog.fill(1); vision(); } }, fall: (u) => fall(u) };
}

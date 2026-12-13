// Explore mode: a Sprout leaves its cloud island and forages in the Lowlands.
//
//  1. Region map: pick where to go. Four regions, from the gentle Sunny Meadow to Frostpeak. The deeper the danger,
//     the stronger the foes and the better the loot.
//  2. The Sprout glides down on a leaf and lands by the Cloud Lift (a beam of light back home).
//  3. The player steers the Sprout with the joystick (or WASD) along the winding path, picks up forage
//     (Dewdrops, wild seeds, Vitamix herbs, treats, tonics) and fights foes with its element talent (⚔ button / Space).
//     A cave at the far end holds a treasure chest, guarded by an Elder foe.
//  4. Walk back into the Cloud Lift to fly home with the pack. If the Sprout's health runs out it faints:
//     a cloud carries it home, but the pack is lost.
//
// The Lowlands are drawn by their own renderer; the island's loop pauses while an expedition runs.
// Health, energy, hunger, thirst and happiness are the Sprout's real care stats. Loot goes into the garden bag.
import * as THREE from 'three';
import { ELEMENTS, SHOP, maxHealth } from './garden-game.js';
import { SEEDS, VITAS } from './sprouts.js';
import { loadedCreatureClips } from '../creature/creature.js';

// ---------------------------------------------------------------- regions
export const REGIONS = {
  meadow: { name: 'Sunny Meadow', danger: 1, lv: 1, icon: '🌼', blurb: 'A winding stone path through flowers and boulders. Gloomlings lurk in the grass.',
    elder: 'gloom', foes: ['gloom'], trees: 'round', pal: { grass: ['#7fbf3f', '#93cc48', '#6aa83a', '#a3d257'], path: '#dcc79d', rock: '#9d9b95', leaf: ['#5f9e2f', '#86ba35', '#b9c23a', '#6fae3b'], fog: '#cfe5c4', sky: ['#bfe3f5', '#e9f4df'], flower: ['#ff9ec7', '#ffffff', '#ffd24d', '#c9a7ff'] } },
  pinewood: { name: 'Pinewood', danger: 2, lv: 3, icon: '🌲', blurb: 'Dark pines and mossy rocks. Thornbacks charge at anything that moves.',
    elder: 'thorn', foes: ['gloom', 'thorn'], trees: 'pine', pal: { grass: ['#5e9a3a', '#4f8a33', '#6ea242', '#58913a'], path: '#c9b28c', rock: '#8c8f88', leaf: ['#2f6b3f', '#3d7d48', '#2a5f3a'], fog: '#b7ccb9', sky: ['#a9c9cf', '#dbe8d8'], flower: ['#ffffff', '#c9a7ff', '#ffe08a'] } },
  river: { name: 'Riverbank', danger: 3, lv: 5, icon: '🏞️', blurb: 'A cold river cuts the path. Mire wisps drift over the water, fast and sneaky.',
    elder: 'wisp', foes: ['wisp', 'gloom', 'thorn'], trees: 'mix', water: true, pal: { grass: ['#86c24a', '#9bd35a', '#79b544', '#a8d86a'], path: '#e0c890', rock: '#a29e95', leaf: ['#4f8f3a', '#7fb03a', '#2f6b3f', '#c9b33a'], fog: '#d0e5e4', sky: ['#b5e0f0', '#e4f2e6'], flower: ['#ffd24d', '#ffffff', '#a9c8ff'] } },
  frost: { name: 'Frostpeak', danger: 4, lv: 7, icon: '🏔️', blurb: 'Snow, wind and Frost brutes. Cold drains energy fast, but the best loot hides here.',
    elder: 'brute', foes: ['brute', 'wisp'], trees: 'snowpine', cold: true, pal: { grass: ['#e9eff6', '#dce5ef', '#cfdbe7', '#f4f7fb'], path: '#b9c4cf', rock: '#8e98a3', leaf: ['#2c5a48', '#335f4c'], fog: '#e3ecf5', sky: ['#c9d9ea', '#eef3f8'], flower: ['#a9d8ff', '#ffffff'] } },
};
const FOES = {
  gloom: { name: 'Gloomling', hp: 30, dmg: 6, speed: 2.2, r: 0.55, sense: 6, col: '#4b2f6b', eye: '#ffe066', exp: 6 },
  thorn: { name: 'Thornback', hp: 45, dmg: 9, speed: 3.4, r: 0.7, sense: 7, col: '#5b3a22', eye: '#ff7a3d', exp: 9 },
  wisp: { name: 'Mire wisp', hp: 26, dmg: 7, speed: 3.9, r: 0.5, sense: 8, col: '#2c8c8a', eye: '#d6fff6', exp: 8, float: true },
  brute: { name: 'Frost brute', hp: 90, dmg: 15, speed: 1.8, r: 1.0, sense: 6.5, col: '#7fa6c9', eye: '#ffffff', exp: 16 },
};
const LEN = 92;          // path length (z from 0 down to -LEN)
const pathX = (z) => 6 * Math.sin(z * 0.07) + 3 * Math.sin(z * 0.023 + 1);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash2(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, z) { const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }

// ---------------------------------------------------------------- styles + DOM
const CSS = `
#exp{position:fixed;inset:0;z-index:60;display:none;font-family:Nunito,system-ui,sans-serif;color:#3b3355;background:#cfe5c4;touch-action:none}
body.exp-on #exp{display:block}
body.exp-on #menuBtn,body.exp-on #recenterBtn,body.exp-on #houseBtn,body.exp-on #sproutViewBtn,body.exp-on #flyBtn,body.exp-on #sgBtn,body.exp-on #sgPanel,body.exp-on #hint{visibility:hidden!important}
#exp canvas.exp-gl{position:absolute;inset:0;width:100%;height:100%;display:block}
#exp .exp-glass{background:rgba(255,255,255,.8);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1.5px solid rgba(255,255,255,.9);border-radius:22px;box-shadow:0 10px 30px rgba(50,40,80,.22)}
#exp .exp-btn{font:inherit;font-weight:900;font-size:15px;border:0;border-radius:999px;padding:11px 18px;min-height:44px;cursor:pointer;background:#ece8f4;color:#3b3355}
#exp .exp-btn.go{background:linear-gradient(135deg,#8fe14b,#4fc493);color:#fff;box-shadow:0 6px 18px rgba(79,196,147,.35)}
#exp .exp-btn:disabled{opacity:.45;cursor:default}
/* region map */
#exp .exp-map{position:absolute;inset:0;overflow:hidden;background:radial-gradient(ellipse at 50% 30%,#e9f6ff,#bcd9ea)}
#exp .exp-map h2{position:absolute;top:calc(14px + env(safe-area-inset-top));left:0;right:0;text-align:center;margin:0;font-size:34px;font-weight:900;color:#fffaf2;letter-spacing:.5px;
  text-shadow:0 1px 0 #d6c7b2,0 2px 0 #c9b8a1,0 3px 0 #bba890,0 8px 16px rgba(60,50,30,.35);z-index:2}
#exp .exp-map .sub{position:absolute;top:calc(60px + env(safe-area-inset-top));left:0;right:0;text-align:center;font-weight:800;font-size:14px;color:#4b5a6a;z-index:2}
#exp .exp-stage{position:absolute;left:50%;top:44%;width:min(94vw,560px);aspect-ratio:3/4;transform:translate(-50%,-50%) perspective(900px) rotateX(28deg);transform-style:preserve-3d}
#exp .exp-stage svg{width:100%;height:100%;display:block;border-radius:26px;box-shadow:0 30px 60px rgba(30,50,40,.35),0 0 0 6px rgba(255,255,255,.6)}
#exp .exp-pin{position:absolute;transform:translate(-50%,-100%) rotateX(-28deg);transform-origin:50% 100%;border:0;background:none;padding:0;cursor:pointer;display:flex;flex-direction:column;align-items:center}
#exp .exp-pin b{display:block;font-size:12px;font-weight:900;color:#3b3355;background:#fff;border-radius:999px;padding:4px 9px;box-shadow:0 3px 8px rgba(40,30,60,.25);white-space:nowrap}
#exp .exp-pin i{font-style:normal;font-size:24px;width:42px;height:42px;line-height:40px;text-align:center;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#fff;box-shadow:0 4px 10px rgba(40,30,60,.3);margin-top:4px}
#exp .exp-pin i span{display:inline-block;transform:rotate(45deg)}
#exp .exp-pin.sel i{background:#8fe14b}
#exp .exp-pin.sel b{background:#3b3355;color:#fff}
#exp .exp-info{position:absolute;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);width:min(560px,calc(100vw - 24px));padding:14px 16px;box-sizing:border-box;z-index:3}
#exp .exp-info h3{margin:0 0 2px;font-size:20px}
#exp .exp-info p{margin:4px 0;font-size:14px;font-weight:700;color:#625a7a}
#exp .exp-info .row{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;align-items:center}
#exp .exp-stars{color:#e0558f;font-size:15px;letter-spacing:2px}
#exp .exp-warn{color:#b0476a;font-weight:800;font-size:13px}
/* play HUD */
#exp .exp-hud{position:absolute;inset:0;pointer-events:none;display:none}
#exp.play .exp-hud{display:block}
#exp .exp-top{position:absolute;left:calc(10px + env(safe-area-inset-left));right:calc(10px + env(safe-area-inset-right));top:calc(10px + env(safe-area-inset-top));display:flex;gap:8px;align-items:flex-start}
#exp .exp-stat{padding:8px 12px;min-width:150px}
#exp .exp-stat .nm{font-weight:900;font-size:14px;display:flex;justify-content:space-between;gap:8px}
#exp .exp-bar{height:9px;border-radius:99px;background:rgba(80,60,120,.15);overflow:hidden;margin-top:4px}
#exp .exp-bar i{display:block;height:100%;border-radius:99px;transition:width .2s}
#exp .exp-pack{margin-left:auto;padding:8px 12px;font-weight:900;font-size:14px;text-align:right;pointer-events:auto;cursor:pointer}
#exp .exp-pack small{display:block;font-size:11px;color:#7a7192;font-weight:800}
#exp .exp-dir{position:absolute;left:calc(12px + env(safe-area-inset-left));top:calc(84px + env(safe-area-inset-top));max-width:calc(100vw - 150px);overflow:hidden;text-overflow:ellipsis;padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.7);font-weight:900;font-size:12.5px;white-space:nowrap}
#exp .exp-stick{position:absolute;left:calc(24px + env(safe-area-inset-left));bottom:calc(28px + env(safe-area-inset-bottom));width:128px;height:128px;border-radius:50%;pointer-events:auto;touch-action:none;
  background:radial-gradient(circle,rgba(255,255,255,.2),rgba(255,255,255,.4));border:2px solid rgba(255,255,255,.8);box-shadow:0 8px 24px rgba(40,30,70,.25)}
#exp .exp-knob{position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff,#e6e0f2);box-shadow:0 6px 14px rgba(40,30,70,.35);pointer-events:none}
#exp .exp-acts{position:absolute;right:calc(20px + env(safe-area-inset-right));bottom:calc(30px + env(safe-area-inset-bottom));display:flex;flex-direction:column;align-items:center;gap:12px;pointer-events:auto}
#exp .exp-atk{width:86px;height:86px;border-radius:50%;border:0;font-size:34px;cursor:pointer;touch-action:none;background:radial-gradient(circle at 35% 30%,#fff7d6,#ffb36b);box-shadow:0 8px 18px rgba(120,60,20,.35),inset 0 -4px 0 rgba(150,80,30,.25);position:relative;overflow:hidden}
#exp .exp-atk .cd{position:absolute;left:0;right:0;bottom:0;background:rgba(40,30,60,.35);height:0}
#exp .exp-atk small{position:absolute;left:0;right:0;bottom:8px;font-size:10px;font-weight:900;color:#6b3a14}
#exp .exp-home{display:none;font:inherit;font-weight:900;font-size:15px;border:0;border-radius:999px;padding:12px 18px;color:#fff;background:linear-gradient(135deg,#7cc7ff,#a78bfa);box-shadow:0 6px 18px rgba(120,120,220,.4);cursor:pointer;animation:exppulse 1.2s ease-in-out infinite}
#exp .exp-home.on{display:block}
@keyframes exppulse{50%{transform:scale(1.06)}}
#exp .exp-toast{position:absolute;left:50%;top:34%;transform:translate(-50%,-50%);width:min(88vw,520px);text-align:center;font-size:24px;line-height:1.2;font-weight:900;color:#fff;text-shadow:0 3px 0 #4fc493,0 6px 20px rgba(40,90,60,.4);opacity:0;transition:opacity .3s;pointer-events:none}
#exp .exp-toast.on{opacity:1}
#exp .exp-feed{position:absolute;left:calc(12px + env(safe-area-inset-left));top:calc(122px + env(safe-area-inset-top));display:flex;flex-direction:column;gap:4px;pointer-events:none}
#exp .exp-feed span{background:rgba(255,255,255,.82);border-radius:999px;padding:4px 10px;font-weight:900;font-size:12.5px;animation:expfeed 2.6s ease forwards}
@keyframes expfeed{0%{opacity:0;transform:translateX(-10px)}10%{opacity:1;transform:none}80%{opacity:1}100%{opacity:0}}
#exp .exp-quit{position:absolute;right:calc(10px + env(safe-area-inset-right));top:calc(84px + env(safe-area-inset-top));pointer-events:auto;font:inherit;font-weight:900;font-size:12px;border:0;border-radius:999px;padding:7px 11px;background:rgba(255,255,255,.7);color:#5b5378;cursor:pointer}
#exp .exp-end{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(440px,calc(100vw - 28px));padding:18px;box-sizing:border-box;display:none;z-index:5;text-align:center}
#exp .exp-end.on{display:block}
#exp .exp-end h3{margin:0 0 6px;font-size:24px}
#exp .exp-end ul{list-style:none;padding:0;margin:10px 0;display:flex;flex-wrap:wrap;gap:6px;justify-content:center}
#exp .exp-end li{background:#fff;border-radius:999px;padding:6px 11px;font-weight:900;font-size:13.5px;box-shadow:0 2px 6px rgba(60,40,90,.12)}
#exp .exp-end p{font-weight:700;color:#625a7a;margin:6px 0}
@media (max-width:640px){#exp .exp-stat{min-width:0;flex:1}#exp .exp-map h2{font-size:28px}}
`;
const MAP_SVG = `<svg viewBox="0 0 300 400" xmlns="http://www.w3.org/2000/svg"><defs>
<linearGradient id="exG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fd06a"/><stop offset="1" stop-color="#7fbf4a"/></linearGradient>
<linearGradient id="exW" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7cc6ea"/><stop offset="1" stop-color="#4fa5d6"/></linearGradient>
<radialGradient id="exT" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#7fb64a"/><stop offset="1" stop-color="#3f7a35"/></radialGradient>
<g id="exPine"><path d="M0 -14 L7 2 L-7 2Z" fill="#2f6b3f"/><path d="M0 -20 L5.5 -7 L-5.5 -7Z" fill="#3d7d48"/><rect x="-1.2" y="2" width="2.4" height="3" fill="#6b4a2b"/></g>
<g id="exTree"><rect x="-1.4" y="0" width="2.8" height="5" fill="#6b4a2b"/><circle r="7" cy="-3" fill="url(#exT)"/></g>
<g id="exSnow"><path d="M0 -16 L8 2 L-8 2Z" fill="#335f4c"/><path d="M0 -16 L4 -7 L-4 -7Z" fill="#fff"/></g></defs>
<rect width="300" height="400" fill="url(#exG)"/>
<path d="M0 300 C40 285 70 320 60 360 L0 400Z" fill="#e0c890" opacity=".8"/><path d="M300 210 C250 215 235 260 255 300 C270 330 300 330 300 330Z" fill="#e0c890" opacity=".7"/>
<path d="M300 225 C262 235 255 270 270 300 C282 322 300 318 300 318Z" fill="url(#exW)"/>
<path d="M-5 120 C40 125 70 150 95 185 C120 220 150 230 170 260 C190 290 230 300 268 290" fill="none" stroke="url(#exW)" stroke-width="9" stroke-linecap="round"/>
<path d="M175 40 L225 120 L130 120Z" fill="#9c8f80"/><path d="M175 40 L193 70 L170 78 L160 64Z" fill="#fff"/><path d="M225 70 L270 140 L185 140Z" fill="#8b8076"/><path d="M225 70 L240 95 L220 100 L212 90Z" fill="#fff"/>
<path d="M245 30 L290 105 L205 105Z" fill="#a69a8b"/><path d="M245 30 L262 58 L240 64 L232 52Z" fill="#fff"/>
<g>${[[20, 160], [35, 175], [15, 190], [50, 200], [30, 215], [60, 225], [22, 240], [45, 250], [70, 175], [85, 210], [10, 265], [40, 280]].map(([x, y]) => `<use href="#exPine" x="${x}" y="${y}"/>`).join('')}</g>
<g>${[[120, 300], [140, 320], [110, 335], [160, 345], [95, 360], [135, 370], [180, 330], [200, 360], [225, 375]].map(([x, y]) => `<use href="#exTree" x="${x}" y="${y}"/>`).join('')}</g>
<g>${[[150, 150], [165, 165], [140, 175], [200, 160], [215, 175]].map(([x, y]) => `<use href="#exSnow" x="${x}" y="${y}"/>`).join('')}</g>
<g>${[[110, 90], [95, 70], [70, 95], [60, 60], [120, 60]].map(([x, y]) => `<use href="#exTree" x="${x}" y="${y}"/>`).join('')}</g>
<path d="M150 395 C150 370 170 350 165 320 C160 290 120 280 110 250 C100 220 70 210 60 185" fill="none" stroke="#f4e6c4" stroke-width="2.5" stroke-dasharray="5 5" opacity=".9"/>
</svg>`;
const PINS = { meadow: [52, 82], pinewood: [14, 52], river: [55, 58], frost: [72, 24] };   // % of the map
const LIFT = { x: pathX(0), z: 0 };

export function createExplore({ game, garden, notify = () => {}, onStart = () => {}, onEnd = () => {} }) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const ui = document.createElement('div'); ui.id = 'exp';
  ui.innerHTML = `<canvas class="exp-gl"></canvas>
    <div class="exp-map"><h2>The Lowlands</h2><div class="sub"></div><div class="exp-stage">${MAP_SVG}</div><div class="exp-info exp-glass"></div></div>
    <div class="exp-hud">
      <div class="exp-top"><div class="exp-stat exp-glass"><div class="nm"><span class="exp-nm"></span><span class="exp-hp"></span></div><div class="exp-bar"><i class="hpb" style="background:#34d399"></i></div><div class="exp-bar"><i class="enb" style="background:#a78bfa"></i></div></div>
        <div class="exp-pack exp-glass">🎒 <span class="exp-pk">0</span><small>pack</small></div></div>
      <div class="exp-dir"></div><div class="exp-feed"></div><button class="exp-quit" type="button">Return to map</button>
      <div class="exp-stick"><div class="exp-knob"></div></div>
      <div class="exp-acts"><button class="exp-home" type="button">☁️ Fly home</button><button class="exp-atk" type="button" aria-label="Attack"><span class="ic">✨</span><div class="cd"></div><small>TALENT</small></button></div>
      <div class="exp-toast"></div>
    </div>
    <div class="exp-end exp-glass"></div>`;
  document.body.appendChild(ui);
  const $ = (s) => ui.querySelector(s);
  const canvas = $('canvas.exp-gl'), mapEl = $('.exp-map'), info = $('.exp-info'), endEl = $('.exp-end'), stick = $('.exp-stick'), knob = $('.exp-knob'), atkBtn = $('.exp-atk'), homeBtn = $('.exp-home');
  const esc = (s) => String(s == null ? '' : s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c]);
  // pins
  const stage = $('.exp-stage');
  for (const k in REGIONS) { const r = REGIONS[k], b = document.createElement('button'); b.className = 'exp-pin'; b.dataset.r = k; b.type = 'button';
    b.style.left = PINS[k][0] + '%'; b.style.top = PINS[k][1] + '%'; b.innerHTML = `<b>${esc(r.name)}</b><i><span>${r.icon}</span></i>`; stage.appendChild(b); }

  let renderer = null, scene = null, camera = null, raf = 0, E = null, sp = null, region = 'meadow', active = false, clips = [];
  const keys = new Set(), joy = { x: 0, y: 0, id: null };

  // ---------------------------------------------------------------- open / map
  function canGo(s) { const stt = game.statsOf(s); if (!stt) return 'Still growing.';
    if (stt.health < maxHealth(stt) * 0.3) return `${s.name} is too hurt to explore. Let it rest and eat first.`;
    if (stt.energy < 20) return `${s.name} is too tired. Let it nap first.`;
    return ''; }
  function open(s) {
    if (active) return false; sp = s || garden.list.find((x) => x.ready); if (!sp || !sp.ready) { notify('Plant a Sprout first.', 'Explorers need a grown Sprout.'); return false; }
    active = true; document.body.classList.add('exp-on'); ui.classList.remove('play'); mapEl.style.display = 'block'; endEl.classList.remove('on'); canvas.style.display = 'none';
    $('.exp-map .sub').textContent = `${sp.name} is ready to leave the cloud island. Where to?`;
    selectRegion(region); onStart(); return true;
  }
  function selectRegion(k) {
    region = k; const r = REGIONS[k], stt = game.statsOf(sp), why = canGo(sp);
    stage.querySelectorAll('.exp-pin').forEach((b) => b.classList.toggle('sel', b.dataset.r === k));
    const low = stt && stt.level < r.lv;
    info.innerHTML = `<h3>${r.icon} ${esc(r.name)} <span class="exp-stars">${'★'.repeat(r.danger)}${'☆'.repeat(4 - r.danger)}</span></h3><p>${esc(r.blurb)}</p>
      <p>Foes: ${r.foes.map((f) => FOES[f].name).join(', ')} · Loot ×${(1 + (r.danger - 1) * 0.6).toFixed(1)} · suggested level ${r.lv}+</p>
      ${why ? `<p class="exp-warn">${esc(why)}</p>` : low ? `<p class="exp-warn">${esc(sp.name)} is level ${stt.level}. This will be tough!</p>` : ''}
      <div class="row"><button class="exp-btn" data-a="close">Stay home</button><button class="exp-btn go" data-a="go" ${why ? 'disabled' : ''}>🍃 Glide down</button></div>`;
  }
  stage.addEventListener('click', (e) => { const b = e.target.closest('.exp-pin'); if (b) selectRegion(b.dataset.r); });
  info.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; if (b.dataset.a === 'close') close(); else if (b.dataset.a === 'go') start(region); });
  function close() { stopLoop(); active = false; document.body.classList.remove('exp-on'); ui.classList.remove('play'); disposeScene(); onEnd(); }

  // ---------------------------------------------------------------- the world
  function ensureRenderer() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    addEventListener('resize', size);
  }
  function size() { if (!renderer) return; const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.6)); renderer.setSize(w, h, false); if (camera) { camera.aspect = w / h; camera.fov = w < h ? 58 : 45; camera.updateProjectionMatrix(); } }
  function disposeScene() { if (!scene) return; if (E && E.sp) { E.sp.mixer.stopAllAction(); if (E.sp.model.parent) E.sp.model.parent.remove(E.sp.model); }   // the Sprout copy shares materials with the real one: keep them
    scene.traverse((n) => { if (n.geometry) n.geometry.dispose(); const ms = n.material ? (Array.isArray(n.material) ? n.material : [n.material]) : []; for (const m of ms) { if (m.map) m.map.dispose(); m.dispose(); } }); scene = null; E = null; }

  function height(x, z) {
    const d = Math.abs(x - pathX(z));
    let h = (vnoise(x * 0.08, z * 0.08) - 0.5) * 1.6 + (vnoise(x * 0.25 + 9, z * 0.25) - 0.5) * 0.35;
    h += smooth(11, 24, d) * 4.2 + smooth(-2, -14, z - 4) * 0 ;
    h -= (1 - smooth(0.6, 2.2, d)) * 0.12;   // the path sits a touch lower
    if (z < -LEN + 6) h += smooth(-LEN + 6, -LEN - 4, z) * 5;   // the cave rock face at the end
    if (z > 4) h += smooth(4, 16, z) * 3;
    return h;
  }
  function riverZ() { return -46; }
  function inRiver(x, z) { const r = REGIONS[region]; return !!r.water && Math.abs(z - riverZ() - Math.sin(x * 0.2) * 1.5) < 2.4; }

  function build(k) {
    disposeScene(); const R = REGIONS[k], P = R.pal, rnd = rng(k.length * 977 + 13);
    scene = new THREE.Scene();
    // sky gradient + fog
    { const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, P.sky[0]); gr.addColorStop(1, P.sky[1]); g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t; }
    scene.fog = new THREE.Fog(P.fog, 22, 62);
    camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200); size();
    const hemi = new THREE.HemisphereLight(R.cold ? '#eef4ff' : '#fffbe8', R.cold ? '#a9b8c9' : '#6f8f4a', 0.85); scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff2d8', 2.1); sun.position.set(-8, 16, 6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    const sc = sun.shadow.camera; sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 50; sun.shadow.bias = -0.0008; scene.add(sun, sun.target);
    // ground: one heightfield with vertex colours (grass shades, the stone path, snow, river bed)
    const W = 64, D = LEN + 30, gx = 128, gz = 240, geo = new THREE.PlaneGeometry(W, D, gx, gz); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, -LEN / 2);
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), cg = P.grass.map((c) => new THREE.Color(c)), cp = new THREE.Color(P.path), tmp = new THREE.Color(), dark = new THREE.Color('#2e4a2a'), sand = new THREE.Color('#d8c48c'), bed = new THREE.Color('#5d8fa3');
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i); let y = height(x, z);
      const n = vnoise(x * 0.35, z * 0.35), n2 = vnoise(x * 1.3 + 4, z * 1.3); tmp.copy(cg[Math.floor(n * cg.length) % cg.length]).lerp(cg[(Math.floor(n * cg.length) + 1) % cg.length], n2);
      const d = Math.abs(x - pathX(z)), pw = 1.25 + 0.35 * vnoise(z * 0.3, 2), edge = smooth(pw + 0.35, pw - 0.15, d);
      // the path: flat sandy stones with darker grout
      if (edge > 0) { const stone = 0.85 + 0.15 * Math.sign(Math.sin(x * 4.1 + Math.sin(z * 3.3) * 1.5) * Math.sin(z * 3.7)); tmp.lerp(cp.clone().multiplyScalar(stone), edge); }
      if (!R.cold) tmp.lerp(dark, smooth(13, 26, d) * 0.45);   // the forest floor is shady
      if (R.water) { const rz = Math.abs(z - riverZ() - Math.sin(x * 0.2) * 1.5); if (rz < 4) tmp.lerp(sand, smooth(4, 2.6, rz)); if (rz < 2.6) { tmp.lerp(bed, smooth(2.6, 1.6, rz)); y -= smooth(2.6, 1.2, rz) * 0.6; } }
      pos.setY(i, y); col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })); ground.receiveShadow = true; scene.add(ground);
    if (R.water) { const wg = new THREE.PlaneGeometry(W, 5.2, 64, 4); wg.rotateX(-Math.PI / 2); const wp = wg.attributes.position; for (let i = 0; i < wp.count; i++) wp.setZ(i, wp.getZ(i) + riverZ() + Math.sin(wp.getX(i) * 0.2) * 1.5);
      const water = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: '#69b9e0', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82 })); water.position.y = -0.38; water.name = 'river'; scene.add(water);
      // stepping stones across
      const sg = new THREE.CylinderGeometry(0.55, 0.65, 0.4, 9), sm = new THREE.MeshStandardMaterial({ color: P.rock, roughness: 0.9, flatShading: true });
      for (let i = -2; i <= 2; i++) { const z = riverZ() + i * 1.05, x = pathX(z) + Math.sin(i) * 0.4, s = new THREE.Mesh(sg, sm); s.position.set(x, -0.28, z + Math.sin(x * 0.2) * 1.5); s.rotation.y = i; s.castShadow = s.receiveShadow = true; scene.add(s); } }
    // instanced scenery
    const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S3 = new THREE.Vector3(), E3 = new THREE.Euler();
    const inst = (geo2, mat, list, shadow = true) => { const im = new THREE.InstancedMesh(geo2, mat, list.length); list.forEach((t, i) => { Q.setFromEuler(E3.set(t.rx || 0, t.ry || 0, t.rz || 0)); M4.compose(V.set(t.x, t.y, t.z), Q, S3.set(t.sx, t.sy ?? t.sx, t.sz ?? t.sx)); im.setMatrixAt(i, M4); if (t.c) im.setColorAt(i, t.c); });
      im.castShadow = shadow; im.receiveShadow = true; scene.add(im); return im; };
    const colliders = [];
    // trees: everywhere off the corridor, a few inside it
    const trunks = [], crowns = [], cones = [], caps = [];
    const leaf = P.leaf.map((c) => new THREE.Color(c));
    for (let i = 0; i < 520; i++) { const z = 12 - rnd() * (LEN + 22), side = rnd() < 0.5 ? -1 : 1, d = 8.5 + Math.pow(rnd(), 0.6) * 22, x = pathX(z) + side * d; if (Math.abs(x) > 31) continue;
      if (z < -LEN + 4 && Math.abs(x - pathX(z)) < 10) continue; const y = height(x, z), s = 0.8 + rnd() * 0.9;
      const kind = R.trees === 'round' ? (rnd() < 0.85 ? 'round' : 'pine') : R.trees === 'mix' ? (rnd() < 0.5 ? 'round' : 'pine') : 'pine';
      if (d < 12.5) colliders.push({ x, z, r: 0.7 * s });
      trunks.push({ x, y: y + 0.9 * s, z, sx: 0.32 * s, sy: 1.8 * s, ry: rnd() * 6 });
      if (kind === 'round') { const c = leaf[(rnd() * leaf.length) | 0].clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.08);
        for (let j = 0; j < 3; j++) crowns.push({ x: x + (rnd() - 0.5) * 1.2 * s, y: y + (2.4 + rnd() * 0.9) * s, z: z + (rnd() - 0.5) * 1.2 * s, sx: (1.1 + rnd() * 0.5) * s, sy: (0.95 + rnd() * 0.3) * s, sz: (1.1 + rnd() * 0.5) * s, ry: rnd() * 6, c }); }
      else { const c = leaf[(rnd() * leaf.length) | 0].clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.06);
        for (let j = 0; j < 3; j++) { const t = { x, y: y + (1.5 + j * 1.0) * s * 1.1, z, sx: (1.5 - j * 0.38) * s, sy: 1.6 * s, ry: rnd() * 6, c }; cones.push(t); if (R.trees === 'snowpine') caps.push({ ...t, y: t.y + 0.35 * s, sx: t.sx * 0.62, sy: t.sy * 0.55, c: new THREE.Color('#ffffff') }); } } }
    inst(new THREE.CylinderGeometry(0.5, 0.7, 1, 7), new THREE.MeshStandardMaterial({ color: '#6b4a2b', roughness: 1 }), trunks);
    if (crowns.length) inst(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }), crowns);
    if (cones.length) inst(new THREE.ConeGeometry(1, 1.4, 8), new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true }), cones);
    if (caps.length) inst(new THREE.ConeGeometry(1, 1.4, 8), new THREE.MeshStandardMaterial({ roughness: 0.6, flatShading: true }), caps, false);
    // rocks: outcrops along the sides (like the clearing), a ring at the middle, the cave rock face at the end
    const rocks = [], rc = new THREE.Color(P.rock);
    const outcrop = (cx, cz, n, sz, coll = true) => { for (let i = 0; i < n; i++) { const x = cx + (rnd() - 0.5) * sz * 2, z = cz + (rnd() - 0.5) * sz * 2, s = 0.5 + rnd() * 1.1 * (sz / 2.2);
      rocks.push({ x, y: height(x, z) + s * 0.35, z, sx: s * (1 + rnd() * 0.4), sy: s * (0.8 + rnd() * 0.8), sz: s, rx: rnd(), ry: rnd() * 6, c: rc.clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.1) }); if (coll) colliders.push({ x, z, r: s * 0.95 }); } };
    for (let z = -8; z > -LEN + 8; z -= 11 + rnd() * 6) { const side = rnd() < 0.5 ? -1 : 1; outcrop(pathX(z) + side * (5 + rnd() * 4), z, 4 + ((rnd() * 4) | 0), 1.8 + rnd()); }
    outcrop(pathX(-30) + 2.5, -30, 6, 1.1);
    // the cave: a big rock face with a doorway at the end of the path
    const cz = -LEN + 2, cx = pathX(cz); for (let i = 0; i < 14; i++) { const a = (i / 13 - 0.5) * 2.6, x = cx + Math.sin(a) * 4.2, z = cz - 1.5 - Math.cos(a) * 1.6 + (rnd() - 0.5), s = 1.3 + rnd() * 1.4; rocks.push({ x, y: height(x, z) + s * 0.6 + (Math.abs(a) < 0.5 ? 1.6 : 0.4), z, sx: s * 1.2, sy: s * 1.5, sz: s, ry: rnd() * 6, rx: rnd(), c: rc.clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.08) }); }
    inst(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true }), rocks);
    { const door = new THREE.Group(), y0 = height(cx, cz - 1.2); const arch = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.22, 8, 16, Math.PI), new THREE.MeshStandardMaterial({ color: '#8a5a2e', roughness: 0.8 }));
      arch.position.y = 1.3; const hole = new THREE.Mesh(new THREE.CircleGeometry(1.05, 20, 0, Math.PI), new THREE.MeshBasicMaterial({ color: '#1a120c' })); hole.position.set(0, 1.3, -0.02);
      const low = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.3), new THREE.MeshBasicMaterial({ color: '#1a120c' })); low.position.set(0, 0.65, -0.02);
      const glow = new THREE.PointLight('#ffb35c', 6, 6, 2); glow.position.set(0, 1, 0.5);
      door.add(arch, hole, low, glow); door.position.set(cx, y0, cz - 1.0); scene.add(door);
      for (let i = 0; i < 3; i++) { const st2 = new THREE.Mesh(new THREE.BoxGeometry(2.2 - i * 0.2, 0.18, 0.6), new THREE.MeshStandardMaterial({ color: P.path, roughness: 0.9 })); st2.position.set(cx, y0 + 0.09 + i * 0.18, cz + 0.6 - i * 0.5); st2.receiveShadow = true; scene.add(st2); } }
    // the stone path: irregular flagstones laid along the winding path (like the clearing)
    { const slabs = [], pc = new THREE.Color(P.path);
      for (let z = 5; z > -LEN + 1; z -= 0.42) { const cx0 = pathX(z), w = 1.15 + 0.3 * vnoise(z * 0.3, 2);
        for (let j = -2; j <= 2; j++) { if (rnd() < 0.12) continue; const x = cx0 + j * w * 0.42 + (rnd() - 0.5) * 0.18, zz = z + (rnd() - 0.5) * 0.15, s2 = 0.2 + rnd() * 0.07;
          slabs.push({ x, y: height(x, zz) + 0.03, z: zz, sx: s2 * (1 + rnd() * 0.5), sy: 0.05, sz: s2, ry: rnd() * 6, c: pc.clone().offsetHSL((rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.12) }); } }
      inst(new THREE.CylinderGeometry(1, 0.95, 1, 6), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), slabs, false); }
    // flowers + grass tufts on the meadow
    const flowers = [], fcols = P.flower.map((c) => new THREE.Color(c)), tufts = [];
    for (let i = 0; i < 70; i++) { const z = -rnd() * (LEN - 6), x = pathX(z) + (rnd() - 0.5) * 20; if (Math.abs(x - pathX(z)) < 2) continue; const c = fcols[(rnd() * fcols.length) | 0];
      for (let j = 0; j < 9; j++) { const fx = x + (rnd() - 0.5) * 1.6, fz = z + (rnd() - 0.5) * 1.6; flowers.push({ x: fx, y: height(fx, fz) + 0.12, z: fz, sx: 0.09 + rnd() * 0.05, c }); } }
    for (let i = 0; i < 900; i++) { const z = 4 - rnd() * (LEN + 4), x = pathX(z) + (rnd() - 0.5) * 24; if (Math.abs(x - pathX(z)) < 1.8) continue; tufts.push({ x, y: height(x, z) + 0.1, z, sx: 0.12 + rnd() * 0.1, sy: 0.25 + rnd() * 0.25, ry: rnd() * 6, c: cg[(rnd() * cg.length) | 0].clone().multiplyScalar(0.8) }); }
    inst(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.6 }), flowers, false);
    inst(new THREE.ConeGeometry(1, 1, 4), new THREE.MeshStandardMaterial({ roughness: 1 }), tufts, false);
    // mist: soft sprites drifting over the forest edge
    const mistTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); return t; })();
    const mists = []; for (let i = 0; i < 26; i++) { const z = 8 - rnd() * (LEN + 10), side = rnd() < 0.5 ? -1 : 1, x = pathX(z) + side * (9 + rnd() * 10); const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: mistTex, transparent: true, opacity: 0.35 + rnd() * 0.25, depthWrite: false, fog: false }));
      m.position.set(x, height(x, z) + 2 + rnd() * 3, z); m.scale.setScalar(7 + rnd() * 8); m.userData.v = (rnd() - 0.5) * 0.5; scene.add(m); mists.push(m); }
    // the Cloud Lift: a soft beam and a cloud where the Sprout landed
    const lift = new THREE.Group(); { const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 30, 24, 1, true), new THREE.MeshBasicMaterial({ color: '#dff4ff', transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, fog: false }));
      beam.position.y = 15; const ring = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.08, 8, 40), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.15;
      const cloud = new THREE.Group(); for (let i = 0; i < 7; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#dfefff', emissiveIntensity: 0.25 })); b.position.set((i - 3) * 0.75, Math.sin(i) * 0.25, (i % 2) * 0.5); b.scale.setScalar(0.7 + (i % 3) * 0.25); cloud.add(b); }
      cloud.position.y = 9; lift.add(beam, ring, cloud); lift.userData = { ring, cloud }; lift.position.set(LIFT.x, height(LIFT.x, LIFT.z), LIFT.z); scene.add(lift); }
    E = { R, P, rnd, colliders, mists, lift, sun, foes: [], loot: [], fx: [], pack: [], t: 0, kills: 0, chest: null, elder: null, pos: new THREE.Vector3(LIFT.x, 0, LIFT.z - 0.5), vel: new THREE.Vector3(), heading: Math.PI, atkCd: 0, hurtT: 0, phase: 'descend', dT: 0, near: false, done: false, cold: R.cold ? 1 : 0 };
    // foes and forage along the path: more and stronger the deeper you go
    const n = 7 + R.danger * 3;
    for (let i = 0; i < n; i++) { const t = (i + 0.6 + rnd() * 0.6) / (n + 0.8), z = -10 - t * (LEN - 24), x = pathX(z) + (rnd() - 0.5) * 10, type = R.foes[(rnd() * R.foes.length) | 0]; spawnFoe(type, x, z, 1 + t * 0.6 + (R.danger - 1) * 0.25); }
    // the Elder guards the chest by the cave
    { const z = -LEN + 6, x = pathX(z); E.elder = spawnFoe(R.elder, x, z, 2.2 + R.danger * 0.35, true); }
    const nl = 16 + R.danger * 3; for (let i = 0; i < nl; i++) { const t = rnd(), z = -4 - t * (LEN - 12), x = pathX(z) + (rnd() - 0.5) * 16; if (blocked(x, z, 0.5)) continue; spawnLoot(rollLoot(t), x, z); }
    { const z = -LEN + 4, x = pathX(z) + 1.6; const chest = new THREE.Group(); const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.75), new THREE.MeshStandardMaterial({ color: '#9a6538', roughness: 0.7 }));
      box.position.y = 0.35; const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.375, 0.375, 1.1, 14, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: '#b07a45', roughness: 0.6 })); lid.rotation.z = Math.PI / 2; lid.position.y = 0.7;
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.12, 0.79), new THREE.MeshStandardMaterial({ color: '#ffd24d', metalness: 0.6, roughness: 0.3 })); band.position.y = 0.55;
      chest.add(box, lid, band); chest.traverse((m) => { m.castShadow = true; }); chest.position.set(x, height(x, z), z); chest.rotation.y = 0.3; scene.add(chest); E.chest = { obj: chest, lid, open: false, x, z }; colliders.push({ x, z, r: 0.7 }); }
    makeSprout();
  }
  function blocked(x, z, r = 0.4) { for (const c of E.colliders) if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + r) ** 2) return true; return false; }

  // ---------------------------------------------------------------- the Sprout (a copy of the real one, same colours)
  function cloneSkinned(src) {
    const map = new Map(), clone = src.clone(); const walk = (a, b) => { map.set(a, b); for (let i = 0; i < a.children.length; i++) walk(a.children[i], b.children[i]); }; walk(src, clone);
    clone.traverse((n) => { if (!n.isSkinnedMesh) return; let s = null; for (const [a, b] of map) if (b === n) { s = a; break; }
      n.skeleton = s.skeleton.clone(); n.bindMatrix.copy(s.bindMatrix); n.skeleton.bones = s.skeleton.bones.map((b) => map.get(b)); n.bind(n.skeleton, n.bindMatrix); });
    return clone;
  }
  function makeSprout() {
    const holder = new THREE.Group(); let model = null;
    try { const live = sp.creature && sp.creature.root && sp.creature.root.getObjectByName('CreatureModel'); if (live) { model = cloneSkinned(live); model.position.set(0, 0, 0); model.rotation.set(0, 0, 0); } } catch (e) { model = null; }
    if (!model) { model = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.4, 6, 12), new THREE.MeshStandardMaterial({ color: '#8fe14b' })); model.position.y = 0.5; }
    model.scale.setScalar(1); model.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(model), h = Math.max(0.01, bb.max.y - bb.min.y);
    const k = 1.15 / h; model.scale.setScalar(k); model.position.y = -bb.min.y * k;
    model.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.frustumCulled = false; } });
    holder.add(model);
    // the leaf glider for the descent
    const glider = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.32), new THREE.MeshStandardMaterial({ color: '#7cc84a', roughness: 0.6, side: THREE.DoubleSide }));
    glider.scale.set(1.1, 0.7, 0.8); glider.position.y = 1.6; const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.4, 5), new THREE.MeshStandardMaterial({ color: '#5a8f2a' })); stem.position.y = 1.0; holder.add(glider, stem);
    // element ring for the talent burst
    const E2 = ELEMENTS[sp.seed] || ELEMENTS.moss, ec = { Earth: '#7cc84a', Fire: '#ff7a3d', Light: '#ffe066', Bloom: '#ff9ec7', Ice: '#9fe3ff' }[E2.element] || '#ffffff';
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40), new THREE.MeshBasicMaterial({ color: ec, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.12; holder.add(ring);
    scene.add(holder);
    const mixer = new THREE.AnimationMixer(model), acts = {};
    for (const c of clips) acts[c.name] = mixer.clipAction(c);
    E.sp = { holder, model, mixer, acts, cur: null, glider, stem, ring, ec, ringT: 1 };
    play('Idle');
  }
  function play(name, { once = false, ts = 1 } = {}) {
    const s = E.sp; const a = s.acts[name]; if (!a) return; if (s.cur === name && !once) { a.timeScale = ts; return; }
    const prev = s.cur && s.acts[s.cur]; a.reset(); a.timeScale = ts; a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); a.clampWhenFinished = once; a.play(); if (prev && prev !== a) prev.crossFadeTo(a, 0.18, false); s.cur = name; s.onceT = once ? a.getClip().duration / ts : 0;
  }

  // ---------------------------------------------------------------- foes
  function spawnFoe(type, x, z, mult = 1, elder = false) {
    const F = FOES[type], g = new THREE.Group(), s = (elder ? 1.7 : 1) * (type === 'brute' ? 1.3 : 1);
    const bodyMat = new THREE.MeshStandardMaterial({ color: F.col, roughness: type === 'wisp' ? 0.2 : 0.7, emissive: type === 'wisp' ? F.col : '#000000', emissiveIntensity: type === 'wisp' ? 0.6 : 0, transparent: type === 'wisp', opacity: type === 'wisp' ? 0.85 : 1 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 18, 12), bodyMat); body.scale.set(1, type === 'thorn' ? 0.6 : 0.85, type === 'thorn' ? 1.25 : 1); body.position.y = 0.48; body.castShadow = true; g.add(body);
    const eyeM = new THREE.MeshBasicMaterial({ color: F.eye }); for (const sx of [-0.17, 0.17]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), eyeM); e.position.set(sx, 0.62, 0.45 * (type === 'thorn' ? 1.2 : 1)); e.scale.y = 1.3; g.add(e); }
    if (type === 'thorn') { const sm = new THREE.MeshStandardMaterial({ color: '#2d1d12', roughness: 0.8 }); for (let i = 0; i < 7; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.35, 6), sm); const a = (i / 6 - 0.5) * 2.2; c.position.set(Math.sin(a) * 0.35, 0.78, -0.1 + Math.cos(a) * 0.1); c.rotation.z = -a * 0.6; g.add(c); } }
    if (type === 'brute') { const hm = new THREE.MeshStandardMaterial({ color: '#f0f4f8', roughness: 0.5 }); for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.45, 8), hm); h.position.set(sx * 0.32, 0.98, 0.1); h.rotation.z = -sx * 0.5; g.add(h); } }
    if (type === 'gloom') { const tm = new THREE.MeshStandardMaterial({ color: '#2f1d45' }); const t = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 6), tm); t.position.set(0, 0.98, 0); g.add(t); }
    if (elder) { const crown = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.05, 6, 12), new THREE.MeshStandardMaterial({ color: '#ffd24d', metalness: 0.7, roughness: 0.3, emissive: '#7a5a00', emissiveIntensity: 0.4 })); crown.rotation.x = Math.PI / 2; crown.position.y = 1.05; g.add(crown); }
    // a small health bar over the head
    const hb = new THREE.Group(), hbBg = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.1), new THREE.MeshBasicMaterial({ color: '#2b2140', transparent: true, opacity: 0.6, depthTest: false })), hbFg = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.07), new THREE.MeshBasicMaterial({ color: elder ? '#ffb020' : '#ff5a6e', depthTest: false }));
    hbFg.position.z = 0.001; hb.add(hbBg, hbFg); hb.position.y = 1.35; hb.renderOrder = 10; hbBg.renderOrder = 10; hbFg.renderOrder = 11; hb.visible = false; g.add(hb);
    g.scale.setScalar(s); g.position.set(x, height(x, z), z); scene.add(g);
    const f = { type, F, obj: g, body, hb, hbFg, hp: F.hp * mult, max: F.hp * mult, dmg: F.dmg * (0.85 + mult * 0.15), speed: F.speed * (elder ? 0.8 : 1), r: F.r * s, home: new THREE.Vector3(x, 0, z), wander: null, cd: 0, flash: 0, dead: false, lunge: 0, elder, mult, phase: Math.random() * 6, sense: F.sense * (elder ? 0.8 : 1) };
    E.foes.push(f); return f;
  }

  // ---------------------------------------------------------------- loot
  function rollLoot(depth, rare = 0) {
    const R = E ? E.R : REGIONS[region], q = (1 + (R.danger - 1) * 0.6) * (0.7 + depth * 0.8), r = Math.random() + rare;
    if (r > 1.35) return { kind: 'vita', id: Math.random() < 0.25 + R.danger * 0.08 ? 'rainbow' : ['sun', 'moon', 'thunder'][(Math.random() * 3) | 0] };
    if (r > 1.15) return { kind: 'food', id: 'tonic' };
    if (r > 0.92) return { kind: 'seed', id: Object.keys(SEEDS)[(Math.random() * Object.keys(SEEDS).length) | 0] };
    if (r > 0.8) return { kind: 'vita', id: ['sun', 'moon', 'thunder', 'rainbow'][Math.min(3, (Math.random() * (2.4 + R.danger * 0.4)) | 0)] };
    if (r > 0.62) return { kind: 'food', id: Math.random() < 0.35 * q ? 'nectar' : 'leaf' };
    return { kind: 'dew', n: Math.round((4 + Math.random() * 7) * q) };
  }
  const LOOT_COL = { dew: '#7cd0ff', seed: '#8fe14b', vita: '#ffd24d', food: '#ff9ec7' };
  function lootLabel(l) { return l.kind === 'dew' ? `💧 ${l.n} Dewdrops` : l.kind === 'seed' ? `🌱 ${SEEDS[l.id].name} seed` : l.kind === 'vita' ? `${l.id === 'rainbow' ? '🌈' : '✨'} ${VITAS[l.id].name}` : `${SHOP.food[l.id].icon} ${SHOP.food[l.id].name}`; }
  function spawnLoot(l, x, z, pop = false) {
    const g = new THREE.Group(), c = LOOT_COL[l.kind];
    const gem = new THREE.Mesh(l.kind === 'dew' ? new THREE.OctahedronGeometry(0.22, 0) : l.kind === 'seed' ? new THREE.SphereGeometry(0.18, 12, 8) : l.kind === 'vita' ? new THREE.BoxGeometry(0.28, 0.36, 0.12) : new THREE.DodecahedronGeometry(0.2, 0),
      new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.1 }));
    gem.position.y = 0.55; gem.castShadow = true; const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.22, 1.6, 10, 1, true), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = 0.8; g.add(gem, beam); g.position.set(x, height(x, z), z); scene.add(g);
    const it = { l, obj: g, gem, x, z, t: Math.random() * 6, pop: pop ? 0 : 1 }; if (pop) g.scale.setScalar(0.01); E.loot.push(it); return it;
  }

  // ---------------------------------------------------------------- fx
  function burst(x, y, z, color, n = 14, sp0 = 2.5) { for (let i = 0; i < n; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), new THREE.MeshBasicMaterial({ color, transparent: true }));
    m.position.set(x, y, z); const a = Math.random() * 6.28, u = Math.random(); E.fx.push({ m, v: new THREE.Vector3(Math.cos(a) * sp0 * u, 1.5 + Math.random() * 2.5, Math.sin(a) * sp0 * u), t: 0, life: 0.7 + Math.random() * 0.4 }); scene.add(m); } }
  const toastEl = $('.exp-toast'); let toastT = 0;
  function toast(t, ms = 1300) { toastEl.textContent = t; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), ms); }
  function feed(t) { const s = document.createElement('span'); s.textContent = t; $('.exp-feed').appendChild(s); setTimeout(() => s.remove(), 2700); }

  // ---------------------------------------------------------------- controls
  function joyMove(e) { const r = stick.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, rad = r.width / 2 - 10;
    let dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy); if (d > rad) { dx *= rad / d; dy *= rad / d; } joy.x = dx / rad; joy.y = dy / rad; knob.style.transform = `translate(${dx}px,${dy}px)`; }
  stick.addEventListener('pointerdown', (e) => { e.preventDefault(); joy.id = e.pointerId; stick.setPointerCapture(e.pointerId); joyMove(e); });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === joy.id) joyMove(e); });
  const joyEnd = (e) => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; knob.style.transform = ''; };
  stick.addEventListener('pointerup', joyEnd); stick.addEventListener('pointercancel', joyEnd);
  atkBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); attack(); });
  homeBtn.addEventListener('click', () => finish(true));
  $('.exp-quit').addEventListener('click', () => { if (E && E.phase === 'play') { if ($('.exp-quit').dataset.sure) { finish(false, 'quit'); } else { $('.exp-quit').dataset.sure = '1'; $('.exp-quit').textContent = 'Tap again: leave and lose the pack'; setTimeout(() => { delete $('.exp-quit').dataset.sure; $('.exp-quit').textContent = 'Return to map'; }, 3000); } } });
  $('.exp-pack').addEventListener('click', () => { if (E) toast(E.pack.length ? `${E.pack.length} items in the pack` : 'The pack is empty', 1200); });
  addEventListener('keydown', (e) => { if (!active || !E || E.phase !== 'play') return; const k = e.key.toLowerCase(); keys.add(k); if (k === ' ') { e.preventDefault(); attack(); } if (k === 'enter' && E.near) finish(true); if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault(); e.stopImmediatePropagation(); }, true);
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

  function stats() { return game.statsOf(sp); }
  function attack() {
    if (!E || E.phase !== 'play' || E.atkCd > 0) return; const s = stats(); if (!s) return;
    E.atkCd = 0.85; s.energy = Math.max(0, s.energy - 1.2); play('Cheer', { once: true, ts: 1.8 }); E.sp.ringT = 0;
    const E2 = ELEMENTS[sp.seed] || ELEMENTS.moss, tired = s.energy < 5 ? 0.5 : 1, reach = 2.6;
    let hit = 0; for (const f of E.foes) { if (f.dead) continue; const d = Math.hypot(f.obj.position.x - E.pos.x, f.obj.position.z - E.pos.z); if (d > reach + f.r) continue;
      const dmg = E2.power * (1 + 0.15 * (s.level - 1)) * (0.85 + Math.random() * 0.3) * tired; f.hp -= dmg; f.flash = 0.18; hit++;
      const k = new THREE.Vector3(f.obj.position.x - E.pos.x, 0, f.obj.position.z - E.pos.z).normalize().multiplyScalar(f.elder ? 0.6 : 1.4); f.obj.position.add(k); f.hb.visible = true;
      if (f.hp <= 0) killFoe(f); }
    burst(E.pos.x, E.pos.y + 0.6, E.pos.z, E.sp.ec, 10, 3);
    if (!hit && Math.random() < 0.3) feed(`${E2.icon} ${pickTalent(s)}!`);
  }
  function pickTalent(s) { return (s.talents && s.talents[(Math.random() * s.talents.length) | 0]) || 'Burst'; }
  function killFoe(f) {
    f.dead = true; scene.remove(f.obj); burst(f.obj.position.x, f.obj.position.y + 0.5, f.obj.position.z, f.F.col, 18, 3); E.kills++;
    E.exp = (E.exp || 0) + f.F.exp * f.mult * (f.elder ? 3 : 1);
    const depth = clamp(-f.obj.position.z / LEN, 0, 1); const drops = f.elder ? 0 : Math.random() < 0.75 ? 1 : 0;
    for (let i = 0; i < drops; i++) spawnLoot(rollLoot(depth, 0.25), f.obj.position.x + (Math.random() - 0.5), f.obj.position.z + (Math.random() - 0.5), true);
    feed(`${f.elder ? '👑 ' : ''}${f.F.name} defeated`); if (f.elder) toast('The Elder is beaten! The chest is open.', 2000);
  }

  // ---------------------------------------------------------------- run
  function start(k) {
    region = k; ensureRenderer(); clips = loadedCreatureClips(); mapEl.style.display = 'none'; canvas.style.display = 'block';
    build(k); size(); ui.classList.add('play'); homeBtn.classList.remove('on'); $('.exp-nm').textContent = sp.name; $('.exp-pk').textContent = '0'; $('.exp-feed').innerHTML = '';
    // the real Sprout leaves the island
    try { if (sp.creature) { sp.creature.setBehavior('idle'); sp.creature.root.visible = false; } } catch (e) {}
    E.phase = 'descend'; E.dT = 0; E.pos.y = height(E.pos.x, E.pos.z); last = performance.now(); loop();
    toast(`${REGIONS[k].icon} ${REGIONS[k].name}`, 2000);
  }
  let last = 0;
  function loop() { raf = requestAnimationFrame(loop); const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; try { tick(dt * (window.__expTimeScale || 1)); } catch (e) { console.error('explore', e); } if (scene && camera) renderer.render(scene, camera); }
  function stopLoop() { cancelAnimationFrame(raf); raf = 0; }
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tv = new THREE.Vector3();
  function tick(dt) {
    if (!E) return; E.t += dt; const s = stats(); if (!s) return;
    const S = E.sp; S.mixer.update(dt); if (S.onceT > 0) { S.onceT -= dt; if (S.onceT <= 0) S.cur = null; }
    // mist + lift + loot idle
    for (const m of E.mists) { m.position.x += m.userData.v * dt; m.material.rotation += dt * 0.02; }
    E.lift.userData.ring.scale.setScalar(1 + Math.sin(E.t * 3) * 0.06); E.lift.userData.cloud.position.y = 9 + Math.sin(E.t * 0.8) * 0.3;
    for (const it of E.loot) { it.t += dt; it.gem.rotation.y += dt * 1.8; it.gem.position.y = 0.55 + Math.sin(it.t * 2.4) * 0.08; if (it.pop < 1) { it.pop = Math.min(1, it.pop + dt * 4); it.obj.scale.setScalar(Math.max(0.01, it.pop)); } }
    for (let i = E.fx.length - 1; i >= 0; i--) { const p = E.fx[i]; p.t += dt; p.v.y -= 6 * dt; p.m.position.addScaledVector(p.v, dt); p.m.material.opacity = 1 - p.t / p.life; if (p.t > p.life) { scene.remove(p.m); p.m.geometry.dispose(); p.m.material.dispose(); E.fx.splice(i, 1); } }
    if (S.ringT < 1) { S.ringT = Math.min(1, S.ringT + dt * 2.6); S.ring.scale.setScalar(0.5 + S.ringT * 2.4); S.ring.material.opacity = 0.9 * (1 - S.ringT); }

    if (E.phase === 'descend') {
      E.dT += dt; const t = clamp(E.dT / 3.2, 0, 1), y0 = height(E.pos.x, E.pos.z);
      E.pos.y = y0 + (1 - t) * (1 - t) * 18; S.holder.position.copy(E.pos); S.holder.rotation.y = E.heading + Math.sin(E.t * 2) * 0.3;
      S.glider.visible = S.stem.visible = t < 0.98; S.glider.rotation.z = Math.sin(E.t * 2.2) * 0.2;
      camLook.set(E.pos.x, E.pos.y + 0.6, E.pos.z); camPos.set(E.pos.x + 2.5, E.pos.y + 4 + (1 - t) * 3, E.pos.z + 9); camera.position.copy(camPos); camera.lookAt(camLook);
      if (t >= 1) { E.phase = 'play'; play('Cheer', { once: true }); toast('Forage, fight, and come back to the Cloud Lift!', 2600); }
      return;
    }
    if (E.phase !== 'play') return;
    // needs: exploring is tiring, the cold more so
    const drain = dt / 60; s.energy = Math.max(0, s.energy - drain * (6 + E.cold * 8)); s.hunger = Math.max(0, s.hunger - drain * 2); s.thirst = Math.max(0, s.thirst - drain * 2.5);
    // move (screen-up = north, the camera looks up the path)
    const kx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    const kz = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
    let mx = clamp(joy.x + kx, -1, 1), mz = clamp(joy.y + kz, -1, 1); const m = Math.hypot(mx, mz); if (m > 1) { mx /= m; mz /= m; }
    const tired = s.energy < 5 ? 0.55 : 1, wet = inRiver(E.pos.x, E.pos.z) ? 0.6 : 1, speed = 3.6 * tired * wet;
    tv.set(mx * speed, 0, mz * speed); E.vel.lerp(tv, 1 - Math.exp(-dt * 10));
    let nx = E.pos.x + E.vel.x * dt, nz = E.pos.z + E.vel.z * dt;
    nx = clamp(nx, pathX(nz) - 12, pathX(nz) + 12); nz = clamp(nz, -LEN + 1.6, 3.5);
    for (const c of E.colliders) { const dx = nx - c.x, dz = nz - c.z, d = Math.hypot(dx, dz), rr = c.r + 0.35; if (d < rr && d > 1e-4) { nx = c.x + dx / d * rr; nz = c.z + dz / d * rr; } }
    E.pos.x = nx; E.pos.z = nz; E.pos.y = height(nx, nz) - (inRiver(nx, nz) ? 0.35 : 0);
    const v = Math.hypot(E.vel.x, E.vel.z);
    if (v > 0.25) { const want = Math.atan2(E.vel.x, E.vel.z); let d = want - E.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); E.heading += d * (1 - Math.exp(-dt * 12)); }
    if (!(S.onceT > 0)) { if (v > 0.3) play('Walk', { ts: clamp(v / 2.2, 0.6, 2.2) }); else play(s.energy < 5 ? 'Shiver' : 'Idle'); }
    S.holder.position.copy(E.pos); S.holder.rotation.y = E.heading; S.glider.visible = S.stem.visible = false;
    if (E.hurtT > 0) { E.hurtT -= dt; S.model.visible = Math.floor(E.hurtT * 20) % 2 === 0; } else S.model.visible = true;
    E.atkCd = Math.max(0, E.atkCd - dt);
    // foes
    for (const f of E.foes) { if (f.dead) continue; const o = f.obj; f.phase += dt; f.cd = Math.max(0, f.cd - dt);
      const dx = E.pos.x - o.position.x, dz = E.pos.z - o.position.z, d = Math.hypot(dx, dz), chase = d < f.sense && E.pos.z < 2.5 && Math.hypot(E.pos.x - LIFT.x, E.pos.z - LIFT.z) > 2.6;
      let tx = 0, tz = 0, sp2 = 0;
      if (chase) { tx = dx / d; tz = dz / d; sp2 = f.speed * (f.lunge > 0 ? 1.8 : 1); if (d < f.r + 0.55 && f.cd <= 0) hurt(f); }
      else { if (!f.wander || Math.random() < dt * 0.25) { const a = Math.random() * 6.28; f.wander = new THREE.Vector3(f.home.x + Math.cos(a) * 3, 0, f.home.z + Math.sin(a) * 3); }
        const wx = f.wander.x - o.position.x, wz = f.wander.z - o.position.z, wd = Math.hypot(wx, wz); if (wd > 0.3) { tx = wx / wd; tz = wz / wd; sp2 = f.speed * 0.35; } }
      if (d > f.r + 0.45 || !chase) { o.position.x += tx * sp2 * dt; o.position.z += tz * sp2 * dt; }
      f.lunge = Math.max(0, f.lunge - dt);
      if (sp2 > 0) o.rotation.y = Math.atan2(tx, tz);
      const gy = height(o.position.x, o.position.z); o.position.y = f.F.float ? gy + 0.5 + Math.sin(f.phase * 3) * 0.15 : gy + Math.abs(Math.sin(f.phase * (chase ? 9 : 4))) * 0.12;
      f.body.scale.y = (f.type === 'thorn' ? 0.6 : 0.85) * (1 + Math.sin(f.phase * 8) * 0.06);
      f.body.material.emissive.set(f.flash > 0 ? '#ffffff' : f.type === 'wisp' ? f.F.col : '#000000'); f.body.material.emissiveIntensity = f.flash > 0 ? 0.9 : f.type === 'wisp' ? 0.6 : 0; f.flash = Math.max(0, f.flash - dt);
      if (f.hb.visible) { f.hbFg.scale.x = Math.max(0.001, f.hp / f.max); f.hbFg.position.x = -0.43 * (1 - f.hbFg.scale.x); f.hb.quaternion.copy(camera.quaternion); }
      if (d < f.sense) f.hb.visible = true; }
    // loot pickup
    for (let i = E.loot.length - 1; i >= 0; i--) { const it = E.loot[i]; if (Math.hypot(it.x - E.pos.x, it.z - E.pos.z) < 0.95 && it.pop >= 1) { E.pack.push(it.l); scene.remove(it.obj); E.loot.splice(i, 1);
      burst(it.x, E.pos.y + 0.7, it.z, LOOT_COL[it.l.kind], 10, 1.5); feed(lootLabel(it.l)); $('.exp-pk').textContent = E.pack.length; } }
    // the chest
    const C = E.chest; if (C && !C.open && Math.hypot(C.x - E.pos.x, C.z - E.pos.z) < 1.6) { if (E.elder && !E.elder.dead) { if (!C.warned) { C.warned = true; toast('Beat the Elder to open the chest!', 1800); } } else openChest(); }
    if (C && C.open) C.lid.rotation.x = Math.min(1.9, C.lid.rotation.x + dt * 3);
    // the lift
    const nearLift = Math.hypot(E.pos.x - LIFT.x, E.pos.z - LIFT.z) < 2.2; E.near = nearLift; homeBtn.classList.toggle('on', nearLift && E.t > 4);
    if (s.health <= 0) { finish(false, 'faint'); return; }
    // camera: behind and above, looking up the path
    const back = innerWidth < innerHeight ? 11 : 9, up = innerWidth < innerHeight ? 9.5 : 7.5;
    camPos.set(E.pos.x, E.pos.y + up, E.pos.z + back); camera.position.lerp(camPos, 1 - Math.exp(-dt * 5)); camLook.set(E.pos.x, E.pos.y + 0.8, E.pos.z - 2.5); camera.lookAt(camLook);
    E.sun.position.set(E.pos.x - 8, E.pos.y + 16, E.pos.z + 6); E.sun.target.position.copy(E.pos);
    hud(s);
  }
  function hurt(f) {
    const s = stats(); f.cd = 1.2; f.lunge = 0.25; if (E.hurtT > 0) return;
    s.health = Math.max(0, s.health - f.dmg); E.hurtT = 0.6; s.happy = Math.max(0, s.happy - 1);
    const k = new THREE.Vector3(E.pos.x - f.obj.position.x, 0, E.pos.z - f.obj.position.z).normalize().multiplyScalar(1.1); E.pos.add(k);
    burst(E.pos.x, E.pos.y + 0.6, E.pos.z, '#ff5a6e', 8, 2); if (!(E.sp.onceT > 0)) play('Shiver', { once: true, ts: 2.2 }); if (navigator.vibrate) try { navigator.vibrate(30); } catch (e) {}
  }
  function openChest() {
    const C = E.chest; C.open = true; const R = E.R; burst(C.x, height(C.x, C.z) + 1, C.z, '#ffd24d', 30, 3);
    const n = 3 + R.danger; for (let i = 0; i < n; i++) { const a = (i / n) * 6.28; spawnLoot(rollLoot(1, 0.35), C.x + Math.cos(a) * 1.4, C.z + 1.2 + Math.sin(a) * 1.1, true); }
    spawnLoot({ kind: 'dew', n: 30 + R.danger * 25 }, C.x, C.z + 1.6, true); if (R.danger >= 3 || Math.random() < 0.4) spawnLoot({ kind: 'vita', id: 'rainbow' }, C.x - 1, C.z + 1.8, true);
    toast('Treasure!', 1600); E.exp = (E.exp || 0) + 15 * R.danger;
  }
  let hudT = 0;
  function hud(s) { hudT -= 1; if (hudT > 0) return; hudT = 6;
    const mh = maxHealth(s); $('.exp-hp').textContent = `❤️ ${Math.round(s.health)}`; $('.hpb').style.width = (s.health / mh * 100) + '%'; $('.enb').style.width = s.energy + '%';
    atkBtn.querySelector('.cd').style.height = (E.atkCd / 0.85 * 100) + '%';
    const dl = Math.round(Math.hypot(E.pos.x - LIFT.x, E.pos.z - LIFT.z));
    $('.exp-dir').textContent = E.near ? '☁️ At the Cloud Lift' : `☁️ Cloud Lift ${dl} m back · ${E.chest && E.chest.open ? 'chest opened' : '💎 chest by the cave'}${s.energy < 5 ? ' · 😴 tired' : ''}`; }

  // ---------------------------------------------------------------- end of an expedition
  function finish(ok, why) {
    if (!E || E.phase === 'end') return; E.phase = 'end'; ui.classList.remove('play'); homeBtn.classList.remove('on');
    const s = stats(), S = game.state(), got = {};
    let html = '';
    if (ok) {
      for (const l of E.pack) { if (l.kind === 'dew') S.dew += l.n; else if (l.kind === 'seed') S.seeds[l.id] = (S.seeds[l.id] || 0) + 1; else if (l.kind === 'vita') S.vitas[l.id] = (S.vitas[l.id] || 0) + 1; else if (l.kind === 'food') S.food[l.id] = (S.food[l.id] || 0) + 1;
        const key = l.kind === 'dew' ? 'dew' : l.kind + ':' + l.id; got[key] = (got[key] || 0) + (l.n || 1); }
      const exp = Math.round((E.exp || 0) + 4 + E.pack.length * 1.5); s.happy = Math.min(100, s.happy + 12); game.gainExp(sp, exp);
      const items = Object.entries(got).map(([k, n]) => { if (k === 'dew') return `💧 ${n} Dewdrops`; const [kind, id] = k.split(':'); return `${kind === 'seed' ? '🌱 ' + SEEDS[id].name + ' seed' : kind === 'vita' ? (id === 'rainbow' ? '🌈 ' : '✨ ') + VITAS[id].name : SHOP.food[id].icon + ' ' + SHOP.food[id].name}${n > 1 ? ' ×' + n : ''}`; });
      html = `<h3>☁️ Home safe!</h3><p>${esc(sp.name)} rode the Cloud Lift back with the pack.</p><ul>${items.length ? items.map((t) => `<li>${esc(t)}</li>`).join('') : '<li>Nothing this time</li>'}</ul><p>+${exp} EXP · ${E.kills} foe${E.kills === 1 ? '' : 's'} beaten${E.chest && E.chest.open ? ' · chest opened' : ''}</p>`;
      notify(`${sp.name} came home from ${E.R.name}`, `${E.pack.length} item${E.pack.length === 1 ? '' : 's'} added to your bag.`);
    } else {
      s.health = Math.max(s.health, 15); s.happy = Math.max(0, s.happy - (why === 'faint' ? 20 : 5)); if (E.exp) game.gainExp(sp, Math.round(E.exp * 0.5));
      html = why === 'faint' ? `<h3>💫 ${esc(sp.name)} fainted!</h3><p>A friendly cloud carried it home, but the pack was lost in the Lowlands${E.pack.length ? ` (${E.pack.length} item${E.pack.length === 1 ? '' : 's'})` : ''}.</p><p>Let it eat, drink and rest before the next trip.</p>`
        : `<h3>${esc(sp.name)} came home early</h3><p>The pack was left behind.</p>`;
      if (why === 'faint') play('SleepDown', { once: true });
    }
    game.save(); game.render(true);
    endEl.innerHTML = html + `<div style="display:flex;gap:8px;justify-content:center;margin-top:10px"><button class="exp-btn go" type="button" data-a="home">Back to the island</button></div>`; endEl.classList.add('on');
  }
  endEl.addEventListener('click', (e) => { const b = e.target.closest('[data-a="home"]'); if (!b) return; endEl.classList.remove('on');
    try { if (sp && sp.creature) { sp.creature.root.visible = true; sp.creature.setBehavior('cheer'); setTimeout(() => { try { sp.creature.setBehavior(garden.behavior || 'auto'); } catch (er) {} }, 2500); } } catch (er) {}
    close(); });

  return { open, close, active: () => active, state: () => (E ? { phase: E.phase, pos: E.pos.toArray().map((v) => +v.toFixed(2)), pack: E.pack.length, foes: E.foes.filter((f) => !f.dead).length, kills: E.kills, chest: !!(E.chest && E.chest.open), near: E.near } : { phase: active ? 'map' : 'off' }),
    _start: start, _E: () => E, _teleport: (x, z) => { if (E) { E.pos.x = x; E.pos.z = z; } }, _attack: attack, _finish: finish, regions: REGIONS };
}

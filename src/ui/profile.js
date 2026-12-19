// Sprout profile: the one place to look after a Sprout. Layout from Thalrex's arcade "Design" sheet (IMG_3522), in the
// Cloud Garden look: the Sprout idles in 3D in the middle of a ring HUD, gear slots run down the left rail (tap to
// dress it), tabs down the right rail, energy and mood meters beside it, four skill nodes under it, a d-pad (turn,
// explore, view) and four round care buttons (feed, water, pet, tonic), hearts for health and a LEVEL bar. Below sits
// the open tab: Wardrobe (wear, buy and swap gear, name and look), Bag (swap with storage, give to friends), Shop,
// Skills, Activity, Accolades and Friends.
// Worn gear (hats, helmets, glasses, armour, capes, weapons, shields) shows on the Sprout itself: see wear.js.
import * as THREE from 'three';
import { SEEDS, VITAS, varietyName } from './sprouts.js';
import { ELEMENTS, SHOP, MEDS, maxHealth, itemIcon, itemName } from './garden-game.js';
import { persLabel, trustOf, BAGS, BAG_ORDER, bagSlots } from './personality.js';
import { ensureEco, GEAR, SLOTS, gearBonus, abilityOf, ACCOLADES, COIN, checkAccolades, SKILLS, skillLvl, skillPoints, pointCost, DEW_PER_COIN } from './economy.js';
import { loadedCreatureClips } from '../creature/creature.js';
import { dressCreature, dressClone, WEAR } from './wear.js';

const INK = '#2b3a55';
const CSS = `
#sgProf{position:fixed;inset:0;z-index:60;display:none;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;font-family:Nunito,system-ui,sans-serif;color:${INK};-webkit-user-select:none;user-select:none;
  background:radial-gradient(70% 40% at 15% 8%,rgba(255,255,255,.9),transparent 70%),radial-gradient(60% 35% at 90% 30%,rgba(255,255,255,.7),transparent 70%),linear-gradient(180deg,#a9dbf5 0%,#d7efff 45%,#fde2f3 100%)}
#sgProf.on{display:block}
#sgProf[data-bg=sunset]{background:radial-gradient(70% 40% at 15% 8%,rgba(255,255,255,.7),transparent 70%),linear-gradient(180deg,#ffb88a 0%,#ffd9b0 45%,#f9c2e0 100%)}
#sgProf[data-bg=night]{color:#e8f0ff;background:radial-gradient(60% 30% at 80% 10%,rgba(255,255,230,.25),transparent 70%),linear-gradient(180deg,#1d2850 0%,#34407a 55%,#5a4f8f 100%)}
#sgProf[data-bg=rainbow]{background:radial-gradient(70% 40% at 15% 8%,rgba(255,255,255,.8),transparent 70%),linear-gradient(160deg,#ffd6e8,#fff1b8 30%,#c8f5d0 55%,#bfe3f5 80%,#e3d4ff)}
#sgProf .pw{position:relative;max-width:620px;margin:0 auto;padding:calc(10px + env(safe-area-inset-top)) 10px calc(26px + env(safe-area-inset-bottom))}
#sgProf .cn{position:absolute;font:700 8.5px/1.25 ui-monospace,Menlo,monospace;opacity:.6;max-width:120px;display:flex;gap:5px}#sgProf .cn b{font-size:12px;line-height:1}
#sgProf .cn.tl{left:12px;top:calc(10px + env(safe-area-inset-top))}#sgProf .cn.tr{right:60px;top:calc(10px + env(safe-area-inset-top));text-align:right;flex-direction:row-reverse}
#sgProf .top{display:flex;align-items:center;justify-content:center;gap:10px;margin-top:30px}
#sgProf h2{margin:0;font:900 clamp(30px,9vw,52px)/1 Nunito,system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#fff;-webkit-text-stroke:2.5px ${INK};paint-order:stroke fill;text-shadow:0 4px 0 rgba(43,58,85,.25);text-align:center;max-width:64vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#sgProf .rb{width:40px;height:40px;flex:none;border-radius:50%;border:2.5px solid ${INK};background:#fff;color:${INK};font:900 16px/1 Nunito,system-ui,sans-serif;cursor:pointer;padding:0;box-shadow:0 3px 0 rgba(43,58,85,.35)}
#sgProf .rb.x{position:absolute;right:10px;top:calc(8px + env(safe-area-inset-top));background:radial-gradient(circle at 35% 30%,#ffd1e4,#ff8fb8);z-index:2}
#sgProf .pill{display:flex;align-items:center;justify-content:center;gap:12px;margin:8px auto 0;font:900 14px Nunito,system-ui,sans-serif}
#sgProf .pill span{border:2.5px solid ${INK};border-radius:999px;padding:4px 16px;background:rgba(255,255,255,.85);color:${INK};white-space:nowrap}
#sgProf .pill i{font-style:normal;opacity:.55;letter-spacing:-2px}
#sgProf .sub{text-align:center;font-size:12px;font-weight:800;opacity:.75;margin-top:4px}
#sgProf .hud{display:grid;grid-template-columns:42px 22px minmax(0,1fr) 22px 42px;gap:6px;align-items:center;margin-top:8px}
#sgProf .rail{display:flex;flex-direction:column;gap:7px;align-items:center}
#sgProf .rail button{position:relative;width:40px;height:40px;border-radius:50%;border:2px solid ${INK};background:rgba(255,255,255,.8);font-size:19px;line-height:1;padding:0;cursor:pointer;color:${INK}}
#sgProf .rail button.on{background:#ffe58a;box-shadow:0 0 0 3px rgba(255,255,255,.9),0 0 0 5px #ffb000}
#sgProf .rail button.empty{opacity:.5;border-style:dashed}
#sgProf .rail button small{position:absolute;right:-3px;bottom:-3px;font-size:9px;font-weight:900;background:${INK};color:#fff;border-radius:99px;padding:1px 4px}
#sgProf .meter{display:flex;flex-direction:column;align-items:center;gap:4px;border:2px solid ${INK};border-radius:999px;padding:7px 0;background:rgba(255,255,255,.55);color:${INK}}
#sgProf .meter i{width:12px;height:12px;border-radius:50%;border:1.5px solid ${INK};background:#fff}
#sgProf .meter i.f{background:var(--c,#7cc84a)}#sgProf .meter b{font-size:12px;line-height:1}#sgProf .meter em{font:900 7px/1 Nunito,sans-serif;font-style:normal;writing-mode:vertical-rl;letter-spacing:.1em}
#sgProf .stage{position:relative;aspect-ratio:1/1.08;min-height:220px}
#sgProf .stage svg.rings{position:absolute;inset:-6%;width:112%;height:112%;pointer-events:none;opacity:.8}
#sgProf .stage .brk{position:absolute;width:24px;height:24px;border:4px solid ${INK};pointer-events:none}
#sgProf .stage .brk.a{left:8%;top:10%;border-right:0;border-bottom:0}#sgProf .stage .brk.b{right:8%;top:10%;border-left:0;border-bottom:0}#sgProf .stage .brk.c{left:8%;bottom:6%;border-right:0;border-top:0}#sgProf .stage .brk.d{right:8%;bottom:6%;border-left:0;border-top:0}
#sgProf .stage svg.cloud{position:absolute;left:14%;top:16%;width:72%;height:76%;pointer-events:none}
#sgProf .stage canvas{position:absolute;left:8%;top:10%;width:84%;height:86%;touch-action:none;cursor:grab;outline:none}
#sgProf .stage .ab{position:absolute;left:50%;top:1%;transform:translateX(-50%);display:flex;align-items:center;gap:6px;font:900 10px Nunito,sans-serif;white-space:nowrap}
#sgProf .stage .ab .bx{width:84px;height:10px;border:2px solid ${INK};border-radius:4px;background:#fff;overflow:hidden}#sgProf .stage .ab .bx i{display:block;height:100%;background:linear-gradient(90deg,#7c9cff,#b07cff)}
#sgProf .stage .hint{position:absolute;left:0;right:0;bottom:0;text-align:center;font:800 10px Nunito,sans-serif;opacity:.5;pointer-events:none}
#sgProf .stage .fb{position:absolute;inset:20%;display:none;align-items:center;justify-content:center}#sgProf .stage .fb img{width:70%}
#sgProf .stage.no3d .fb{display:flex}
#sgProf .nodes{display:flex;justify-content:center;gap:clamp(10px,4vw,26px);margin-top:4px;position:relative}
#sgProf .node{display:flex;flex-direction:column;align-items:center;cursor:pointer;background:none;border:0;padding:0;color:inherit;font-family:inherit}
#sgProf .node .c{width:44px;height:44px;border-radius:50%;border:2.5px solid ${INK};background:rgba(255,255,255,.85);display:flex;align-items:center;justify-content:center;font-size:20px;box-shadow:inset 0 0 0 4px rgba(255,255,255,.9)}
#sgProf .node.lit .c{background:radial-gradient(circle,#fff 30%,#ffe58a);box-shadow:inset 0 0 0 4px #fff,0 0 12px #ffd24d}
#sgProf .node .st{width:3px;height:22px;background:currentColor;margin-top:2px}#sgProf .node .pp{display:flex;gap:2px;margin-top:3px}#sgProf .node .pp i{width:6px;height:6px;border-radius:2px;background:rgba(43,58,85,.2)}#sgProf .node .pp i.f{background:${INK}}
#sgProf .node small{font:900 9px Nunito,sans-serif;margin-top:2px;letter-spacing:.05em}
#sgProf .ctrl{display:grid;grid-template-columns:104px 1fr 104px;align-items:center;gap:6px;margin-top:2px}
#sgProf .dpad{position:relative;width:100px;height:100px;border-radius:50%;border:2px solid rgba(43,58,85,.35)}
#sgProf .dpad button,#sgProf .abxy button{position:absolute;width:34px;height:34px;border:2.5px solid ${INK};background:rgba(255,255,255,.88);font:900 15px/1 Nunito,sans-serif;padding:0;cursor:pointer;color:${INK};display:flex;align-items:center;justify-content:center}
#sgProf .dpad button{border-radius:9px}#sgProf .dpad .u{left:31px;top:0}#sgProf .dpad .d{left:31px;bottom:0}#sgProf .dpad .l{left:0;top:31px}#sgProf .dpad .r{right:0;top:31px}#sgProf .dpad .m{position:absolute;left:35px;top:35px;width:26px;height:26px;border-radius:50%;border:2px dashed rgba(43,58,85,.4)}
#sgProf .abxy{position:relative;width:100px;height:100px;justify-self:end}
#sgProf .abxy button{border-radius:50%;width:36px;height:36px;font-size:17px;background:radial-gradient(circle at 35% 30%,#fff,#dff1ff)}#sgProf .abxy button small{position:absolute;bottom:-6px;right:-6px;font-size:9px;background:${INK};color:#fff;border-radius:99px;padding:1px 4px}
#sgProf .abxy .u{left:30px;top:0}#sgProf .abxy .d{left:30px;bottom:0}#sgProf .abxy .l{left:0;top:30px}#sgProf .abxy .r{right:0;top:30px}
#sgProf .dpad button:disabled,#sgProf .abxy button:disabled{opacity:.4;cursor:default}
#sgProf .hearts{border:2px solid ${INK};border-left-width:5px;border-right-width:5px;border-radius:6px;padding:8px 3px;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:3px;background:rgba(255,255,255,.55);color:${INK}}
#sgProf .hearts svg{width:22px;height:21px}#sgProf .hearts .hp{width:100%;text-align:center;font:900 10px Nunito,sans-serif;opacity:.75}
#sgProf .lv{display:flex;max-width:300px;margin:10px auto 0;border:2.5px solid ${INK};font:900 14px ui-monospace,Menlo,monospace;letter-spacing:.08em}
#sgProf .lv b{background:${INK};color:#fff;padding:5px 10px;white-space:nowrap}#sgProf .lv span{flex:1;padding:5px 10px;text-align:right;background:rgba(255,255,255,.85);color:${INK};position:relative;overflow:hidden}
#sgProf .lv span i{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,#ffe58a,#ffc23d);opacity:.6}#sgProf .lv span em{position:relative;font-style:normal}
#sgProf .tabs{display:flex;gap:6px;overflow-x:auto;margin:16px 0 0;padding:2px 2px 6px;scrollbar-width:none}
#sgProf .tabs button{flex:none;border:2px solid ${INK};border-radius:999px;padding:6px 12px;background:rgba(255,255,255,.75);font:900 13px Nunito,sans-serif;color:${INK};cursor:pointer}#sgProf .tabs button.on{background:${INK};color:#fff}
#sgProf .pn{background:rgba(255,255,255,.88);color:${INK};border:2.5px solid ${INK};border-radius:22px;padding:12px;box-shadow:0 5px 0 rgba(43,58,85,.25);margin-top:8px}
#sgProf .pt{display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:16px;font-weight:900}#sgProf .pt span{flex:1}#sgProf .pt small{font-size:12px;font-weight:800;opacity:.7}
#sgProf .h3{font-size:12.5px;font-weight:900;margin:12px 0 6px;letter-spacing:.04em;text-transform:uppercase;opacity:.75}
#sgProf .cells{display:grid;gap:7px}#sgProf .cells.c4{grid-template-columns:repeat(4,1fr)}#sgProf .cells.c3{grid-template-columns:repeat(3,1fr)}
#sgProf .cell{position:relative;aspect-ratio:1;border:2.5px solid ${INK};border-radius:14px;background:#eef7ff;display:flex;align-items:center;justify-content:center;font-size:24px;padding:0;cursor:pointer;font-family:inherit;color:${INK}}
#sgProf .cell img{width:70%;height:70%;object-fit:contain}#sgProf .cell small{position:absolute;right:4px;bottom:2px;font-size:12px;font-weight:900}
#sgProf .cell.empty{background:#fff;cursor:default;border-style:dashed}#sgProf .cell.lock{background:#dde3ec;cursor:default}#sgProf .cell.lock::after{content:'🔒';font-size:18px;opacity:.6}
#sgProf .cell.sel{background:#ffe58a;box-shadow:0 0 0 3px #ffb000}
#sgProf .btn{border:2px solid ${INK};border-radius:999px;padding:6px 12px;background:#fff;color:${INK};font:900 12.5px Nunito,system-ui,sans-serif;box-shadow:0 2px 0 rgba(43,58,85,.3);cursor:pointer;white-space:nowrap}
#sgProf .btn.pri{background:linear-gradient(180deg,#ffe58a,#ffc23d)}#sgProf .btn.blue{background:linear-gradient(180deg,#d7efff,#a9dbf5)}#sgProf .btn.red{background:#ffd1d1}#sgProf .btn:disabled{opacity:.42;cursor:default}
#sgProf .acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px;align-items:center}#sgProf .acts b{font-size:13px}
#sgProf .two{display:grid;grid-template-columns:1.2fr 1fr;gap:12px}#sgProf .two .pn{margin-top:8px}@media (max-width:520px){#sgProf .two{grid-template-columns:1fr;gap:0}}
#sgProf .pg{display:flex;align-items:center;justify-content:center;gap:10px;margin-top:8px;font-weight:900}
#sgProf .row{display:flex;align-items:center;gap:10px;padding:8px 4px;border-bottom:1.5px dashed rgba(43,58,85,.2)}#sgProf .row:last-child{border-bottom:0}
#sgProf .row .ic{font-size:26px;width:34px;text-align:center;flex:none}#sgProf .row .tx{flex:1;min-width:0;font-weight:900;font-size:13.5px}#sgProf .row .tx small{display:block;font-weight:700;font-size:11.5px;opacity:.7}
#sgProf .row .acts{margin:0;justify-content:flex-end}
#sgProf .row.worn{background:linear-gradient(90deg,rgba(255,229,138,.6),transparent);border-radius:12px}
#sgProf .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}#sgProf .chip{border:2px solid ${INK};border-radius:999px;padding:3px 9px;font-size:12px;font-weight:800;background:#fff;cursor:pointer;color:${INK};font-family:inherit}#sgProf .chip.on{background:${INK};color:#fff}
#sgProf .pow{display:flex;gap:10px;align-items:center;border:2px solid ${INK};border-radius:16px;background:linear-gradient(120deg,#dfe9ff,#f3e6ff);padding:9px 11px}#sgProf .pow .ic{font-size:34px}#sgProf .pow b{font-size:15px}#sgProf .pow p{margin:2px 0 0;font-size:12px;font-weight:700}
#sgProf .bar{height:9px;border:2px solid ${INK};border-radius:99px;background:#fff;overflow:hidden;margin-top:5px}#sgProf .bar i{display:block;height:100%}
#sgProf .pips{display:flex;gap:3px;margin-top:3px}#sgProf .pips i{width:14px;height:8px;border-radius:3px;border:1.5px solid ${INK};background:#fff}#sgProf .pips i.f{background:#7c9cff}
#sgProf .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:10px}#sgProf .stats div{border:2px solid ${INK};border-radius:12px;background:#fff;padding:5px;text-align:center;font-size:11px;font-weight:800}#sgProf .stats b{display:block;font-size:16px}
#sgProf .log{list-style:none;margin:0;padding:0;max-height:320px;overflow-y:auto}#sgProf .log li{display:flex;gap:8px;padding:6px 2px;border-bottom:1.5px dashed rgba(43,58,85,.2);font-size:13px;font-weight:700}#sgProf .log time{margin-left:auto;opacity:.6;font-size:11.5px;white-space:nowrap}
#sgProf .acc{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px}#sgProf .ac{border:2px solid ${INK};border-radius:14px;background:#fff3c4;padding:7px 5px;text-align:center;font-size:11px;font-weight:800;line-height:1.2}#sgProf .ac .ic{font-size:26px;display:block}#sgProf .ac.lock{background:#eef1f5;filter:grayscale(1);opacity:.55}
#sgProf .rel{display:flex;align-items:center;gap:10px;padding:6px 0}#sgProf .rel img{width:36px;height:36px;object-fit:contain}#sgProf .rel .nm{font-weight:900;font-size:14px;min-width:84px}#sgProf .rel .bar{flex:1;margin:0}#sgProf .rel small{font-weight:800;opacity:.7;min-width:92px;text-align:right}
#sgProf .muted{font-size:12.5px;font-weight:700;opacity:.7}
#sgProf input.nm{border:2px solid ${INK};border-radius:12px;padding:7px 10px;font:800 14px Nunito,sans-serif;color:${INK};width:160px;-webkit-user-select:text;user-select:text}
#sgProf .foot{display:flex;justify-content:center;gap:10px;margin-top:16px}
`;

const ago = (t) => { const s = Math.max(0, (Date.now() - t) / 1000); return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' d ago'; };
const relName = (t) => t >= 80 ? 'Best friends 💞' : t >= 60 ? 'Close friends' : t >= 30 ? 'Friends' : t >= 10 ? 'Buddies' : t > 0 ? 'Getting to know' : 'Strangers';
const esc = (s) => String(s == null ? '' : s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c]);
const HPATH = 'M2 0h3v1h1v1h1V1h1V0h3v1h1v1h1v4h-1v1h-1v1h-1v1h-1v1h-1v1H6v-1H5v-1H4V9H3V8H2V7H1V6H0V2h1V1h1z';
const HEART = (fill, i) => `<svg viewBox="-1 -1 15 14" shape-rendering="crispEdges"><defs><clipPath id="pfh${i}"><rect x="-1" y="-1" width="${(14 * fill).toFixed(2)}" height="14"/></clipPath></defs><path d="${HPATH}" fill="#fff" stroke="${INK}" stroke-width="1"/><path d="${HPATH}" fill="#ff5f8f" clip-path="url(#pfh${i})"/></svg>`;
const RINGS = `<svg class="rings" viewBox="0 0 200 200"><g fill="none" stroke="#fff" stroke-width="1.2"><circle cx="100" cy="100" r="96" opacity=".55"/><circle cx="100" cy="100" r="78" opacity=".8"/><circle cx="100" cy="100" r="60" stroke-dasharray="2 4" opacity=".9"/></g>
<g stroke="#2b3a55" stroke-width="1" opacity=".35">${Array.from({ length: 36 }, (_, i) => { const a = i / 36 * Math.PI * 2, r1 = i % 3 ? 86 : 82, r2 = 90; return `<line x1="${(100 + Math.cos(a) * r1).toFixed(1)}" y1="${(100 + Math.sin(a) * r1).toFixed(1)}" x2="${(100 + Math.cos(a) * r2).toFixed(1)}" y2="${(100 + Math.sin(a) * r2).toFixed(1)}"/>`; }).join('')}</g>
<g stroke="#2b3a55" stroke-width=".8" stroke-dasharray="3 3" opacity=".35"><line x1="0" y1="100" x2="22" y2="100"/><line x1="178" y1="100" x2="200" y2="100"/></g></svg>`;
const CLOUD = `<svg class="cloud" viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M18 92 C6 92 4 78 12 72 C4 64 8 50 18 50 C14 36 26 24 38 30 C42 16 60 14 66 26 C78 20 92 30 86 44 C96 50 96 66 86 70 C94 80 88 92 78 92 Z" fill="rgba(255,255,255,.45)" stroke="#2b3a55" stroke-width="1.4" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/></svg>`;
const HEADS = [['hat', '🍂', 'Leaf hat'], ['crown', '🌸', 'Flower crown'], ['none', '🌱', 'Sprout leaf'], ['mushroom', '🍄', 'Mushroom'], ['acorn', '🌰', 'Acorn'], ['ember', '🔥', 'Ember']];
const BGS = [['day', '☀️ Day'], ['sunset', '🌇 Sunset'], ['night', '🌙 Night'], ['rainbow', '🌈 Rainbow']];
const TABS = [['wardrobe', '👕', 'Wardrobe'], ['bag', '🎒', 'Bag'], ['shop', '🛒', 'Shop'], ['skills', '✨', 'Skills'], ['log', '📜', 'Activity'], ['awards', '🏅', 'Accolades'], ['friends', '💞', 'Friends']];

function cloneSkinned(src) {
  const map = new Map(), clone = src.clone(); const walk = (a, b) => { map.set(a, b); for (let i = 0; i < a.children.length; i++) walk(a.children[i], b.children[i]); }; walk(src, clone);
  clone.traverse((n) => { if (!n.isSkinnedMesh) return; let s = null; for (const [a, b] of map) if (b === n) { s = a; break; }
    n.skeleton = s.skeleton.clone(); n.bindMatrix.copy(s.bindMatrix); n.skeleton.bones = s.skeleton.bones.map((b) => map.get(b)); n.bind(n.skeleton, n.bindMatrix); });
  return clone;
}

export function createProfile({ game, garden, onExplore = () => {}, onView = () => {} }) {
  const st0 = document.createElement('style'); st0.textContent = CSS; document.head.appendChild(st0);
  const el = document.createElement('div'); el.id = 'sgProf'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Sprout profile'); document.body.appendChild(el);
  const ICON = (n) => new URL('../icons/' + n + '.png', import.meta.url).href;
  el.innerHTML = `<div class="pw"><div class="cn tl" id="pfTL"></div><div class="cn tr" id="pfTR"></div><button class="rb x" data-p="close" aria-label="Close">✕</button>
    <div class="top"><button class="rb" data-p="prev" aria-label="Previous Sprout">◀</button><h2 id="pfName"></h2><button class="rb" data-p="next" aria-label="Next Sprout">▶</button></div>
    <div class="pill" id="pfPill"></div><div class="sub" id="pfSub"></div>
    <div class="hud"><div class="rail" id="pfSlots"></div><div class="meter" id="pfML"></div>
      <div class="stage" id="pfStage">${RINGS}<span class="brk a"></span><span class="brk b"></span><span class="brk c"></span><span class="brk d"></span>${CLOUD}<div class="ab" id="pfAb"></div><div class="fb"><img id="pfFb" alt=""></div><canvas id="pfCv" aria-label="Your Sprout. Drag to turn it."></canvas><div class="hint">drag to turn</div></div>
      <div class="meter" id="pfMR"></div><div class="rail" id="pfTabs"></div></div>
    <div class="nodes" id="pfNodes"></div>
    <div class="ctrl"><div class="dpad"><button class="u" data-p="explore" title="Explore the Lowlands" aria-label="Explore">🧭</button><button class="l" data-p="turn:-1" aria-label="Turn left">◀</button><span class="m"></span><button class="r" data-p="turn:1" aria-label="Turn right">▶</button><button class="d" data-p="view" title="Watch on the island" aria-label="View on the island">👀</button></div>
      <div class="hearts" id="pfHearts"></div><div class="abxy" id="pfCare"></div></div>
    <div class="lv" id="pfLv"></div>
    <div class="tabs" id="pfTabBar"></div><section id="pfPanel"></section>
    <div class="foot"><button class="btn" data-p="close">Done</button><button class="btn red" data-p="release" id="pfRel">Release</button></div></div>`;
  const $ = (id) => el.querySelector('#' + id);
  const canvas = $('pfCv'), stage = $('pfStage');
  let cur = null, sel = -1, page = 0, tab = 'wardrobe', slot = 'hat', relSure = false;

  // ---------------------------------------------------------------- 3D stage: a copy of the Sprout, idling
  let R = null, scene = null, cam = null, holder = null, mixer = null, acts = {}, curClip = null, onceT = 0, raf = 0, last = 0, yaw = 0, yawT = 0, drag = null, t = 0;
  function ensure3D() {
    if (R) return true;
    try { R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' }); } catch (e) { R = null; stage.classList.add('no3d'); return false; }
    R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.setClearColor(0x000000, 0);
    scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(26, 1, 0.1, 50); cam.position.set(0, 0.78, 3.5); cam.lookAt(0, 0.55, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xbfd8ee, 1.25)); const d = new THREE.DirectionalLight(0xffffff, 1.7); d.position.set(2, 4, 3); scene.add(d); const f = new THREE.DirectionalLight(0xffe2f0, 0.6); f.position.set(-3, 1, -2); scene.add(f);
    const puff = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#dcecff', emissiveIntensity: 0.25 }), ped = new THREE.Group();
    for (const [x, z, r] of [[0, 0, 0.42], [0.36, 0.05, 0.3], [-0.36, 0.04, 0.32], [0.16, 0.26, 0.28], [-0.2, 0.24, 0.27], [0.18, -0.24, 0.27], [-0.18, -0.22, 0.28]]) { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), puff); m.position.set(x, -0.08, z); m.scale.y = 0.42; ped.add(m); }
    scene.add(ped);
    canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: yaw }; try { canvas.setPointerCapture(e.pointerId); } catch (er) {} canvas.style.cursor = 'grabbing'; });
    canvas.addEventListener('pointermove', (e) => { if (!drag) return; yaw = drag.y + (e.clientX - drag.x) * 0.012; yawT = yaw; });
    const up = () => { drag = null; canvas.style.cursor = ''; }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    return true;
  }
  function play(name, once = false) {
    const a = acts[name] || acts.Idle; if (!a) return; const prev = curClip && acts[curClip];
    a.reset(); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); a.clampWhenFinished = once; a.play(); if (prev && prev !== a) prev.crossFadeTo(a, 0.2, false);
    curClip = acts[name] ? name : 'Idle'; onceT = once ? a.getClip().duration : 0;
  }
  function setModel(sp, keepYaw = true) {
    if (!ensure3D()) { $('pfFb').src = ICON(SEEDS[sp.seed].icon); return; }
    if (holder) { scene.remove(holder); if (mixer) mixer.stopAllAction(); }   // geometry and materials are shared with the live Sprout: keep them
    holder = new THREE.Group(); let model = null;
    try { const live = sp.creature && sp.creature.root && sp.creature.root.getObjectByName('CreatureModel'); if (live) { model = cloneSkinned(live); model.position.set(0, 0, 0); model.rotation.set(0, 0, 0); } } catch (e) { model = null; }
    if (!model) { stage.classList.add('no3d'); $('pfFb').src = ICON(SEEDS[sp.seed].icon); mixer = null; acts = {}; return; }
    stage.classList.remove('no3d');
    model.scale.setScalar(1); model.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(model), h = Math.max(0.01, bb.max.y - bb.min.y);
    const k = 1.05 / h; model.scale.setScalar(k); model.position.y = -bb.min.y * k; model.traverse((n) => { if (n.isMesh) n.frustumCulled = false; });
    for (const nm of ['Rod', 'Bobber', 'FishLine', 'SwimRing', 'Duck']) { const n = model.getObjectByName(nm); if (n) n.visible = false; }
    const st = game.statsOf(sp); dressClone(model, st && st.gear, st && st.look && st.look.head);
    holder.add(model); scene.add(holder);
    mixer = new THREE.AnimationMixer(model); acts = {}; for (const c of loadedCreatureClips()) acts[c.name] = mixer.clipAction(c); curClip = null; play('Idle');
    if (!keepYaw) { yaw = 0; yawT = 0; }
  }
  function tick(now) {
    raf = requestAnimationFrame(tick); const dt = Math.min(0.05, Math.max(0, (now - (last || now)) / 1000)); last = now; t += dt;
    if (!R || !holder) return;
    const w = canvas.clientWidth, hh = canvas.clientHeight; if (!w || !hh) return;
    const pr = Math.min(2, devicePixelRatio || 1); if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(hh * pr)) { R.setPixelRatio(pr); R.setSize(w, hh, false); cam.aspect = w / hh; cam.updateProjectionMatrix(); }
    if (mixer) mixer.update(dt); if (onceT > 0) { onceT -= dt; if (onceT <= 0) play('Idle'); }
    if (!drag) yaw += (yawT - yaw) * Math.min(1, dt * 6);
    holder.rotation.y = yaw + Math.sin(t * 0.45) * 0.12; holder.position.y = Math.sin(t * 1.3) * 0.01;
    R.render(scene, cam);
  }
  function startLoop() { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } }
  function stopLoop() { if (raf) cancelAnimationFrame(raf); raf = 0; }
  let reclone = 0; function refreshModel() { if (!cur) return; setModel(cur); clearTimeout(reclone); reclone = setTimeout(() => cur && setModel(cur), 900); }

  // ---------------------------------------------------------------- wear on the island Sprouts (kept in step every 1.5 s)
  const worn = new WeakMap();
  const wearSig = (st) => { const g = (st && st.gear) || {}; return ['hat', 'eyes', 'body', 'hand', 'shield'].map((s) => g[s] || '').join('|') + '|' + ((st && st.look && st.look.head) || ''); };
  function dressAll(force = false) {
    for (const sp of garden.list) { if (!sp.ready || !sp.creature) continue; const st = game.statsOf(sp); if (!st) continue; const sig = wearSig(st);
      if (!force && worn.get(sp.creature) === sig) continue;
      try { dressCreature(sp.creature, st.gear, st.look && st.look.head); } catch (e) { console.warn('wear', e); } worn.set(sp.creature, sig); }
  }
  setInterval(() => dressAll(), 1500);
  function changed() { dressAll(); refreshModel(); }

  // the garden's Storage as a list of things a bag can take
  function storage() { const S = game.state(), out = [];
    for (const k in S.food || {}) if (S.food[k] > 0) out.push({ k: 'food', id: k, n: S.food[k] });
    for (const k in S.meds || {}) if (S.meds[k] > 0) out.push({ k: 'med', id: k, n: S.meds[k] });
    for (const k in S.vitas || {}) if (S.vitas[k] > 0 && VITAS[k]) out.push({ k: 'vita', id: k, n: S.vitas[k] });
    for (const k in S.seeds || {}) if (S.seeds[k] > 0 && SEEDS[k]) out.push({ k: 'seed', id: k, n: S.seeds[k] });
    return out; }
  const iconOf = (it) => it.k === 'seed' ? `<img src="${ICON(SEEDS[it.id].icon)}" alt="">` : it.k === 'vita' ? `<img src="${ICON(VITAS[it.id].icon)}" alt="">` : itemIcon(it);
  const ready = () => garden.list.filter((o) => o.ready);
  const dots = (v, max, col) => { const n = Math.round(Math.max(0, Math.min(1, v / max)) * 5); return Array.from({ length: 5 }, (_, i) => `<i class="${4 - i < n ? 'f' : ''}" style="--c:${col}"></i>`).join(''); };

  function render() {
    const sp = cur; if (!sp) return; const st = game.statsOf(sp); if (!st) return; ensureEco(st); checkAccolades(st);
    const S = game.state(), E = ELEMENTS[sp.seed], P = persLabel(st), A = abilityOf(sp.vita), need = game.expNeed ? game.expNeed(st.level) : st.level * 50, mh = maxHealth(st), list = ready();
    el.dataset.bg = (st.look && st.look.bg) || 'day';
    $('pfName').textContent = sp.name;
    $('pfTL').innerHTML = `<b>☁</b><span>CLOUD GARDEN<br>Sprout file ${list.indexOf(sp) + 1}/${list.length}<br>born ${new Date(st.born || Date.now()).toLocaleDateString()}</span>`;
    $('pfTR').innerHTML = `<b>${E.icon}</b><span>${esc(E.element.toUpperCase())} · ${esc(E.cls)}<br>${P.emoji} ${esc(P.name)}${st.hybrid ? '<br>HYBRID' : ''}</span>`;
    $('pfPill').innerHTML = `<i>= =</i><span>${COIN.icon} ${Math.floor(st.coins)} Cloud Coins</span><i>= =</i>`;
    $('pfSub').textContent = `${sp.variety || varietyName(sp.seed, sp.vita)} · ${VITAS[sp.vita] ? VITAS[sp.vita].name : ''}`;
    $('pfSlots').innerHTML = Object.entries(SLOTS).map(([s, D]) => { const G = GEAR[st.gear[s]]; return `<button class="${G ? '' : 'empty'}${tab === 'wardrobe' && slot === s ? ' on' : ''}" data-p="slot:${s}" title="${D.name}: ${G ? esc(G.name) : 'empty'}" aria-label="${D.name}">${G ? G.icon : D.icon}</button>`; }).join('');
    $('pfTabs').innerHTML = TABS.map(([k, ic, nm]) => `<button class="${tab === k ? 'on' : ''}" data-p="tab:${k}" title="${nm}" aria-label="${nm}">${ic}${k === 'skills' && skillPoints(st) ? `<small>${skillPoints(st)}</small>` : ''}</button>`).join('');
    $('pfML').innerHTML = `<b>⚡</b>${dots(st.energy, 100, '#ffd24d')}<em>ENERGY</em>`;
    $('pfMR').innerHTML = `<b>😊</b>${dots(st.happy, 100, '#ff9ec7')}<em>MOOD</em>`;
    $('pfAb').innerHTML = `${A.icon} ${esc(A.name.toUpperCase())} LV${st.abil.lvl}<span class="bx"><i style="width:${Math.min(100, st.abil.uses / (5 * st.abil.lvl) * 100)}%"></i></span>`;
    $('pfNodes').innerHTML = Object.entries(SKILLS).map(([id, K]) => { const l = skillLvl(st, id); return `<button class="node${l ? ' lit' : ''}" data-p="tab:skills" title="${K.name}: ${K.desc}"><span class="c">${K.icon}</span><span class="pp">${Array.from({ length: K.max }, (_, i) => `<i class="${i < l ? 'f' : ''}"></i>`).join('')}</span><small>${K.name.toUpperCase()}</small><span class="st"></span></button>`; }).join('');
    const hp = Math.max(0, st.health) / mh; $('pfHearts').innerHTML = Array.from({ length: 5 }, (_, i) => HEART(Math.max(0, Math.min(1, hp * 5 - i)), i)).join('') + `<div class="hp">HEALTH ${Math.round(st.health)}/${mh} · HUNGER ${Math.round(st.hunger)} · THIRST ${Math.round(st.thirst)}</div>`;
    const cd = (k, s) => (game.cooling ? game.cooling(sp, k, s) : 0), wc = cd('water', 20), pc = cd('pet', 15);
    $('pfCare').innerHTML = `<button class="u" data-p="care:feed" ${S.food.leaf > 0 || S.food.nectar > 0 ? '' : 'disabled'} title="Feed" aria-label="Feed">🥬<small>${(S.food.leaf || 0) + (S.food.nectar || 0)}</small></button>
      <button class="r" data-p="care:water" ${wc ? 'disabled' : ''} title="Water" aria-label="Water">💧${wc ? `<small>${wc}s</small>` : ''}</button>
      <button class="d" data-p="care:pet" ${pc ? 'disabled' : ''} title="Pet" aria-label="Pet">❤️${pc ? `<small>${pc}s</small>` : ''}</button>
      <button class="l" data-p="care:tonic" ${S.food.tonic > 0 ? '' : 'disabled'} title="Growth Tonic" aria-label="Growth tonic">🧪<small>${S.food.tonic || 0}</small></button>`;
    $('pfLv').innerHTML = `<b>LEVEL ${st.level}</b><span><i style="width:${Math.min(100, st.exp / need * 100)}%"></i><em>EXP ${Math.round(st.exp)}/${need}</em></span>`;
    $('pfTabBar').innerHTML = TABS.map(([k, ic, nm]) => `<button class="${tab === k ? 'on' : ''}" data-p="tab:${k}">${ic} ${nm}</button>`).join('');
    $('pfRel').textContent = relSure ? `Tap again to release ${sp.name}` : 'Release';
    const ae = document.activeElement; if (ae && ae.tagName === 'INPUT' && el.contains(ae)) return;   // don't wipe a name being typed
    const html = panel(sp, st, S, A); if (html !== lastPanel) { $('pfPanel').innerHTML = html; lastPanel = html; }
  }
  let lastPanel = '';

  function gearRow(sp, st, id, others) {
    const G = GEAR[id], own = st.owned.includes(id), on = st.gear[G.slot] === id;
    let b = '';
    if (own) b = `<button class="btn ${on ? '' : 'pri'}" data-p="eq:${id}">${on ? 'Take off' : 'Wear'}</button>${!on && others.length ? others.map((o) => `<button class="btn" data-p="gg:${id}:${esc(o.key)}" title="Give to ${esc(o.name)}">→ ${esc(o.name)}</button>`).join('') : ''}`;
    else if (G.find) b = '<span class="muted">found in sky chests</span>';
    else b = `<button class="btn blue" data-p="buy:${id}" ${st.coins < G.cost ? 'disabled' : ''}>${COIN.icon} ${G.cost}</button>`;
    return `<div class="row${on ? ' worn' : ''}"><span class="ic">${G.icon}</span><span class="tx">${esc(G.name)}${WEAR[id] ? ' <span title="shows on your Sprout">👁</span>' : ''}<small>${esc(G.desc)}</small></span><span class="acts">${b}</span></div>`;
  }

  function panel(sp, st, S, A) {
    const others = ready().filter((o) => o !== sp);
    if (tab === 'wardrobe') {
      const D = SLOTS[slot];
      let h = `<div class="pn"><div class="pt"><span>👕 Wardrobe</span><small>👁 shows on ${esc(sp.name)}</small></div><div class="chips">${Object.entries(SLOTS).map(([s, d]) => `<button class="chip${s === slot ? ' on' : ''}" data-p="slot:${s}">${d.icon} ${d.name}</button>`).join('')}</div>
        <div class="h3">${D.icon} ${D.name}</div>`;
      h += Object.keys(GEAR).filter((id) => GEAR[id].slot === slot && (!GEAR[id].find || st.owned.includes(id))).map((id) => gearRow(sp, st, id, others)).join('');
      const g = gearBonus(st), bon = [g.hp && `❤️ +${g.hp} health`, g.power && `✴️ +${Math.round(g.power * 100)}% power`, g.guard && `🛡️ −${Math.round(g.guard * 100)}% damage`, g.speed && `🥾 ${g.speed > 0 ? '+' : ''}${Math.round(g.speed * 100)}% speed`, g.regen && `🌙 regen ${g.regen}/s`, g.ability && `🌀 abilities +${Math.round(g.ability * 100)}%`, g.wade && '☁️ no river slowdown', g.warm && '❄️ cold-proof'].filter(Boolean);
      h += `<div class="h3">Total bonus (gear + skills)</div><div class="chips">${bon.length ? bon.map((b) => `<span class="chip">${b}</span>`).join('') : '<span class="muted">Nothing yet</span>'}</div></div>`;
      h += `<div class="pn"><div class="pt"><span>🎨 Look</span></div><div class="acts" style="margin-top:0"><input class="nm" id="pfNm" maxlength="24" value="${esc(sp.name)}" aria-label="Name"><button class="btn pri" data-p="rename">Rename</button></div>
        <div class="h3">Head when no hat or glasses</div><div class="chips">${HEADS.map(([k, ic, nm]) => `<button class="chip${(st.look.head || '') === k ? ' on' : ''}" data-p="head:${k}">${ic} ${nm}</button>`).join('')}<button class="chip${st.look.head ? '' : ' on'}" data-p="head:">✨ Default</button></div>
        <div class="h3">Profile sky</div><div class="chips">${BGS.map(([k, nm]) => `<button class="chip${((st.look.bg || 'day') === k) ? ' on' : ''}" data-p="bg:${k}">${nm}</button>`).join('')}</div></div>`;
      return h;
    }
    if (tab === 'bag') {
      const n = bagSlots(st), next = BAG_ORDER[BAG_ORDER.indexOf(st.bag.type) + 1], B = BAGS[st.bag.type];
      let h = `<div class="two"><div class="pn"><div class="pt"><span>🎒 Backpack</span><small>${B.icon} ${B.name} · ${st.bag.items.length}/${n}</small></div><div class="cells c4">`;
      for (let i = 0; i < 12; i++) { const it = st.bag.items[i]; h += i >= n ? '<div class="cell lock" title="Locked: get a bigger bag"></div>' : it ? `<button class="cell${i === sel ? ' sel' : ''}" data-p="bslot:${i}" title="${esc(itemName(it))}">${iconOf(it)}<small>${it.n}</small></button>` : '<div class="cell empty"></div>'; }
      h += '</div><div class="acts">';
      const it = sel >= 0 && st.bag.items[sel];
      if (it) h += `<b>${itemIcon(it)} ${esc(itemName(it))} ×${it.n}</b>${it.k === 'med' || it.k === 'food' ? '<button class="btn pri" data-p="use">Use</button>' : ''}<button class="btn" data-p="store">Store</button>${others.map((o) => `<button class="btn" data-p="give:${esc(o.key)}">Give ${esc(o.name)}</button>`).join('')}`;
      else h += next ? `<button class="btn blue" data-p="expand" ${st.coins < BAGS[next].cost ? 'disabled' : ''}>⬆ ${BAGS[next].icon} ${BAGS[next].name} ${COIN.icon}${BAGS[next].cost}</button>` : '<span class="muted">Biggest bag 🧳</span>';
      if (!it && st.bag.items.length) h += '<button class="btn" data-p="storeall">Store all</button>';
      h += '</div></div>';
      const stock = storage(), per = 9, pages = Math.max(1, Math.ceil(stock.length / per)); page = Math.min(page, pages - 1);
      h += `<div class="pn"><div class="pt"><span>📦 Storage</span><small>💧 ${S.dew}</small></div><div class="cells c3">`;
      for (let i = 0; i < per; i++) { const s = stock[page * per + i]; h += s ? `<button class="cell" data-p="take:${s.k}:${s.id}" title="Move ${esc(itemName(s))} into the bag">${iconOf(s)}<small>${s.n}</small></button>` : '<div class="cell empty"></div>'; }
      h += `</div><div class="pg"><button class="btn" data-p="pg:-1" ${page <= 0 ? 'disabled' : ''} aria-label="Previous page">◀</button>${page + 1}/${pages}<button class="btn" data-p="pg:1" ${page >= pages - 1 ? 'disabled' : ''} aria-label="Next page">▶</button></div><div class="muted" style="text-align:center;margin-top:4px">Tap to swap into the bag</div></div></div>`;
      return h;
    }
    if (tab === 'shop') {
      const next = BAG_ORDER[BAG_ORDER.indexOf(st.bag.type) + 1];
      let h = `<div class="pn"><div class="pt"><span>🛒 Shop</span><small>${COIN.icon} ${Math.floor(st.coins)} · 💧 ${S.dew}</small></div><div class="muted">${esc(sp.name)} pays with its own Cloud Coins. Earn them in the Lowlands: foes, chests, quests and selling to Pipcap.</div>`;
      h += `<div class="h3">Bag and skills</div>`;
      h += next ? `<div class="row"><span class="ic">${BAGS[next].icon}</span><span class="tx">${BAGS[next].name}<small>bigger bag · ${BAGS[next].slots} slots</small></span><span class="acts"><button class="btn blue" data-p="expand" ${st.coins < BAGS[next].cost ? 'disabled' : ''}>${COIN.icon} ${BAGS[next].cost}</button></span></div>` : '';
      h += `<div class="row"><span class="ic">✨</span><span class="tx">Skill point<small>learn or raise a skill in the Skills tab</small></span><span class="acts"><button class="btn blue" data-p="sp" ${st.coins < pointCost(st) ? 'disabled' : ''}>${COIN.icon} ${pointCost(st)}</button></span></div>`;
      h += `<div class="row"><span class="ic">💱</span><span class="tx">Exchange<small>💧${10 * DEW_PER_COIN} → ${COIN.icon}10 · ${COIN.icon}10 → 💧${10 * (DEW_PER_COIN - 2)}</small></span><span class="acts"><button class="btn" data-p="xcoin" ${S.dew < 10 * DEW_PER_COIN ? 'disabled' : ''}>→${COIN.icon}</button><button class="btn" data-p="xdew" ${st.coins < 10 ? 'disabled' : ''}>→💧</button></span></div>`;
      for (const s in SLOTS) { const ids = Object.keys(GEAR).filter((id) => GEAR[id].slot === s && !GEAR[id].find); if (ids.length) h += `<div class="h3">${SLOTS[s].icon} ${SLOTS[s].name}</div>` + ids.map((id) => gearRow(sp, st, id, others)).join(''); }
      h += `<div class="h3">Garden supplies (💧, go to Storage)</div>` + [...Object.entries(SHOP.food).map(([k, f]) => ['food', k, f.icon, f.name, f.cost, S.food[k] || 0]), ...Object.entries(MEDS).map(([k, m]) => ['meds', k, m.icon, m.name, m.cost, (S.meds && S.meds[k]) || 0])]
        .map(([cat, k, ic, nm, c, have]) => `<div class="row"><span class="ic">${ic}</span><span class="tx">${esc(nm)}<small>you have ${have}</small></span><span class="acts"><button class="btn" data-p="dew:${cat}:${k}" ${S.dew < c ? 'disabled' : ''}>💧 ${c}</button></span></div>`).join('');
      return h + '</div>';
    }
    if (tab === 'skills') {
      const combos = Object.keys(st.count || {}).filter((k) => k.startsWith('combo:')).map((k) => { const nm = k.slice(6), cs = (S.combos || {})[nm]; return `<span class="chip">💥 ${esc(nm)} Lv${cs ? cs.lvl : 1} · ×${st.count[k]}</span>`; });
      let h = `<div class="pn"><div class="pt"><span>✨ Skills</span><small>${skillPoints(st)} point${skillPoints(st) === 1 ? '' : 's'} to spend</small></div>
        <div class="pow"><span class="ic">${A.icon}</span><div style="flex:1"><b>${A.name} · Lv ${st.abil.lvl}</b><p>${esc(A.desc)}</p><div class="bar"><i style="width:${st.abil.uses / (5 * st.abil.lvl) * 100}%;background:#7c9cff"></i></div><p>${st.abil.uses}/${5 * st.abil.lvl} uses to level ${st.abil.lvl + 1}</p></div></div>`;
      h += Object.entries(SKILLS).map(([id, K]) => { const l = skillLvl(st, id); return `<div class="row"><span class="ic">${K.icon}</span><span class="tx">${K.name} ${l}/${K.max}<small>${esc(K.desc)}</small><span class="pips">${Array.from({ length: K.max }, (_, i) => `<i class="${i < l ? 'f' : ''}"></i>`).join('')}</span></span><span class="acts">${l >= K.max ? '<b>MAX</b>' : `<button class="btn pri" data-p="learn:${id}" ${skillPoints(st) < 1 ? 'disabled' : ''}>Learn</button>`}</span></div>`; }).join('');
      h += `<div class="acts"><span class="muted">One point every level up.</span><button class="btn blue" data-p="sp" ${st.coins < pointCost(st) ? 'disabled' : ''}>Buy a point ${COIN.icon}${pointCost(st)}</button></div>`;
      h += `<div class="h3">Talents and combos</div><div class="chips">${st.talents.map((x) => `<span class="chip">✨ ${esc(x)}</span>`).join('')}${combos.join('')}</div>
        <div class="stats"><div><b>${st.count.kills || 0}</b>foes beaten</div><div><b>${(st.pers && st.pers.trips) || 0}</b>trips</div><div><b>${Math.round(st.count.coinsEarned || 0)}</b>coins earned</div><div><b>${st.count.heals || 0}</b>friends healed</div><div><b>${st.count.quests || 0}</b>quests</div><div><b>${st.count.ledges || 0}</b>sky ledges</div></div></div>`;
      return h;
    }
    if (tab === 'log') return `<div class="pn"><div class="pt"><span>📜 Recent activity</span></div>${st.log.length ? `<ul class="log">${st.log.slice(0, 40).map((l) => `<li><span>${l.i}</span><span>${esc(l.x)}</span><time>${ago(l.t)}</time></li>`).join('')}</ul>` : '<div class="muted">Nothing yet. Trips to the Lowlands, level-ups and buys show up here.</div>'}</div>`;
    if (tab === 'awards') return `<div class="pn"><div class="pt"><span>🏅 Accolades</span><small>${st.acc.length}/${ACCOLADES.length}</small></div><div class="acc">${ACCOLADES.map((a) => `<div class="ac${st.acc.includes(a.id) ? '' : ' lock'}" title="${esc(a.desc)}"><span class="ic">${a.icon}</span>${esc(a.name)}<div style="font-weight:700;font-size:10px;margin-top:2px">${esc(a.desc)}</div></div>`).join('')}</div></div>`;
    const P = persLabel(st);
    return `<div class="pn"><div class="pt"><span>💞 Friends</span><small>${P.emoji} ${esc(P.name)}</small></div>${others.length ? others.map((o) => { const tr = Math.round(trustOf(st, o.key)), back = Math.round(trustOf(game.statsOf(o) || {}, sp.key)); return `<div class="rel"><img src="${ICON(SEEDS[o.seed].icon)}" alt=""><span class="nm">${esc(o.name)}</span><div class="bar"><i style="width:${tr}%;background:linear-gradient(90deg,#f9a8d4,#f43f5e)"></i></div><small>${relName(tr)} · ${tr}${back !== tr ? ` (↩${back})` : ''}</small><button class="btn" data-p="goto:${esc(o.key)}" aria-label="Open ${esc(o.name)}'s profile">📇</button></div>`; }).join('') : '<div class="muted">No other Sprouts yet. Plant a friend!</div>'}</div>`;
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-p]'); if (!b || b.disabled || !cur) return; const a = b.dataset.p, sp = cur, ops = game.bagOps, co = game.coinOps;
    if (a !== 'release') relSure = false;
    if (a === 'close') return close();
    if (a === 'prev' || a === 'next') { const L = ready(); if (L.length > 1) { const i = (L.indexOf(sp) + (a === 'next' ? 1 : L.length - 1)) % L.length; show(L[i]); } return; }
    if (a.startsWith('goto:')) { const o = garden.list.find((x) => x.key === a.slice(5)); if (o) show(o); return; }
    if (a.startsWith('tab:')) { tab = a.slice(4); sel = -1; }
    else if (a.startsWith('slot:')) { slot = a.slice(5); tab = 'wardrobe'; }
    else if (a.startsWith('turn:')) { yawT += +a.slice(5) * Math.PI / 4; }
    else if (a === 'explore') { close(); onExplore(sp); return; }
    else if (a === 'view') { close(); onView(sp); return; }
    else if (a.startsWith('care:')) { const k = a.slice(5), S = game.state(); let ok = false;
      if (k === 'feed') ok = game.act.feed(sp, S.food.leaf > 0 ? 'leaf' : 'nectar'); else if (k === 'water') ok = game.act.water(sp); else if (k === 'pet') ok = game.act.pet(sp); else if (k === 'tonic') ok = game.act.tonic(sp);
      if (ok) play(k === 'feed' ? 'Catch' : 'Cheer', true); }
    else if (a.startsWith('bslot:')) { const i = +a.slice(6); sel = sel === i ? -1 : i; }
    else if (a === 'use' && sel >= 0) { ops.use(sp, sel); sel = -1; play('Cheer', true); }
    else if (a === 'store' && sel >= 0) { ops.store(sp, sel); sel = -1; }
    else if (a.startsWith('give:') && sel >= 0) { const to = garden.list.find((x) => x.key === a.slice(5)); if (to) ops.give(sp, sel, to); sel = -1; }
    else if (a === 'storeall') ops.storeAll(sp);
    else if (a === 'expand') { if (ops.upgrade(sp)) play('Cheer', true); }
    else if (a.startsWith('take:')) { const [, k, id] = a.split(':'); ops.take(sp, k, id); }
    else if (a.startsWith('pg:')) page = Math.max(0, page + +a.slice(3));
    else if (a.startsWith('eq:')) { co.equip(sp, a.slice(3)); changed(); }
    else if (a.startsWith('buy:')) { if (co.buyGear(sp, a.slice(4))) { changed(); setTimeout(() => play('Cheer', true), 60); } }
    else if (a.startsWith('gg:')) { const [, id, k] = a.split(':'); const to = garden.list.find((x) => x.key === k); if (to) { co.giveGear(sp, id, to); changed(); } }
    else if (a.startsWith('learn:')) { if (co.learn(sp, a.slice(6))) play('Cheer', true); }
    else if (a === 'sp') co.buyPoint(sp);
    else if (a === 'xcoin') co.toCoins(sp); else if (a === 'xdew') co.toDew(sp);
    else if (a.startsWith('dew:')) { const [, cat, id] = a.split(':'); game.buy(cat, id); }
    else if (a.startsWith('head:')) { co.look(sp, 'head', a.slice(5) || null); changed(); }
    else if (a.startsWith('bg:')) co.look(sp, 'bg', a.slice(3));
    else if (a === 'rename') { const inp = $('pfNm'), v = ((inp && inp.value) || '').trim(); if (inp) inp.blur(); if (v) garden.rename(sp, v); }
    else if (a === 'release') { if (relSure) { relSure = false; const id = sp.id; close(); garden.remove(id); return; } relSure = true; }
    render();
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'pfNm') { e.preventDefault(); el.querySelector('[data-p=rename]').click(); } });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && cur) { e.stopPropagation(); close(); } }, true);
  let live = 0;
  function show(sp) { cur = sp; sel = -1; page = 0; relSure = false; lastPanel = ''; render(); setModel(sp, false); }
  function open(sp, t2) { if (!sp || !sp.ready) return false; if (t2) tab = t2; el.classList.add('on'); document.body.classList.add('prof-on'); el.scrollTop = 0; dressAll(true); show(sp); startLoop(); clearInterval(live); live = setInterval(() => { if (cur) render(); }, 1000); return true; }
  function close() { cur = null; el.classList.remove('on'); document.body.classList.remove('prof-on'); stopLoop(); clearInterval(live); clearTimeout(reclone); try { game.render(true); } catch (e) {} }
  return { open, close, isOpen: () => !!cur, render, dressAll, state: () => ({ open: !!cur, tab, slot, sprout: cur && cur.name, model: !!(holder && holder.children.length), clip: curClip, yaw }) };
}

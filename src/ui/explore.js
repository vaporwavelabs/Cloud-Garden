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
// Health, energy, hunger, thirst and happiness are the Sprout's real care stats.
//
// v2 (teams): up to 3 Sprouts go together. Each has its own small bag (pouch -> satchel -> backpack -> explorer pack),
// a personality that grows with what it does (curious, shy, adventurous, scared), and trust in each teammate.
// They babble (never words), show emotions, call for help, heal each other with Dew Balm, carry loot for a full bag,
// harvest geodes together and unleash combo talents (Thunder Frost and friends) that level up with use.
// Each region has a friendly NPC with tips, a gift, trades and a side quest.
import * as THREE from 'three';
import { ELEMENTS, SHOP, maxHealth, itemIcon, itemName } from './garden-game.js';
import { collect as collectAssets } from '../engine/assets.js';
import { createWorld, worldHeight, worldStep, worldGuide, walkable, randLand, dryNear, landAt, BRIDGE_LIST, WORLD_LEN, NEST_SPOTS, BOUNDS, ISLES, TRAILS } from './world.js';
import { ensurePers, persLabel, persKnobs, grow, trustOf, addTrust, BAGS, BAG_ORDER, MEDS, bagSlots, bagUsed, bagRoom, bagAdd, bagCount, bagTake } from './personality.js';
import { SEEDS, VITAS } from './sprouts.js';
import { loadedCreatureClips } from '../creature/creature.js';
import { createRTS } from './rts.js';
import { createSquads } from './squad.js';
import { TOWN_ROADS } from './town.js';
import { createUiEdit } from './ui-edit.js';
import { createGridLevel, GRID as GRID0 } from './gridlevel.js';
import { createJawHall, HALL } from './jawhall.js';
import { createRoam, awayRun } from './roam.js';
import { createCamps } from './camp.js';
import { createQuest } from './quest.js';
let GRID = GRID0;   // the flat level that is open: the grid test level or the Stripe Jaw hall
import { createBlueHouse, houseLevel } from './structures.js';
import { showRunReport, closeRunReport } from './run-report.js';
import { ensureEco, gearBonus, abilityOf, useAbility, addCoins, bump, logAct, checkAccolades, GEAR, COIN } from './economy.js';

// ---------------------------------------------------------------- regions
export const REGIONS = {
  meadow: { name: 'Sunny Meadow', danger: 1, lv: 1, icon: '🌼', blurb: 'A winding stone path through flowers and boulders. Gloomlings lurk in the grass.',
    npc: { id: 'mossback', name: 'Old Mossback', icon: '🐢', kind: 'tortoise', hello: 'Slow and steady, little sprouts. The meadow is kind, if you stay on the stones.',
      tips: ['Gloomlings hide in tall grass. Walk on the path and you will see them first.', 'Two sprouts make a geode crack twice as fast.', 'A Dew Balm heals a friend. Share them, and trust grows.'],
      gift: () => ({ k: 'food', id: 'leaf', n: 2 }), quest: { item: 'clover', name: 'Lucky Clover', icon: '🍀', need: 3, ask: 'My back is too stiff to bend. Could you find me 3 Lucky Clovers? They sparkle green.', thanks: 'Lucky me! Take these, with thanks.' } },
    elder: 'gloom', foes: ['rot', 'rot', 'gloom'], trees: 'round', pal: { grass: ['#7fbf3f', '#93cc48', '#6aa83a', '#a3d257'], path: '#dcc79d', rock: '#9d9b95', leaf: ['#5f9e2f', '#86ba35', '#b9c23a', '#6fae3b'], fog: '#cfe5c4', sky: ['#bfe3f5', '#e9f4df'], flower: ['#ff9ec7', '#ffffff', '#ffd24d', '#c9a7ff'] } },
  pinewood: { name: 'Pinewood', danger: 2, lv: 3, icon: '🌲', blurb: 'Dark pines and mossy rocks. Thornbacks charge at anything that moves.',
    npc: { id: 'pipcap', name: 'Pipcap the Trader', icon: '🍄', kind: 'mushroom', hello: 'Psst! Pipcap trades fair. Mostly. What have you got?',
      tips: ['Thornbacks charge in a straight line. Step aside, then strike.', 'A bigger bag means more loot home. I sell upgrades, cheap!', 'Scared sprouts get braver every trip they finish.'],
      gift: () => ({ k: 'med', id: 'balm', n: 1 }), quest: { item: 'pinecone', name: 'Golden Pinecone', icon: '🌰', need: 4, ask: 'Golden Pinecones! 4 of them, and I will make it worth your while.', thanks: 'Shiny! A deal is a deal.' },
      trades: [
        { label: '2 🥬 → 1 🩹', can: (st) => bagCount(st, 'food', 'leaf') >= 2 && bagRoom(st, { k: 'med', id: 'balm' }) > 0, give: (st) => { bagTake(st, 'food', 'leaf', 2); bagAdd(st, { k: 'med', id: 'balm', n: 1 }); }, yes: 'Leaves for a balm. Pleasure!', no: 'You need 2 Leafy greens (and a free slot).' },
        { label: '1 🌱 seed → 1 ✨ Vitamix', can: (st) => bagCount(st, 'seed') >= 1 && bagRoom(st, { k: 'vita', id: 'sun' }) > 0, give: (st) => { const s = st.bag.items.find((i) => i.k === 'seed'); bagTake(st, 'seed', s.id, 1); bagAdd(st, { k: 'vita', id: 'sun', n: 1 }); }, yes: 'A seed for sunshine. Done!', no: 'Bring me a wild seed first.' },
        { label: '🪙50 → bigger bag', can: (st) => (st.coins || 0) >= 50 && BAG_ORDER.indexOf(st.bag.type) < BAG_ORDER.length - 1, give: (st) => { addCoins(st, -50); st.bag.type = BAG_ORDER[BAG_ORDER.indexOf(st.bag.type) + 1]; logAct(st, '🎒', `Bought a ${BAGS[st.bag.type].name} from Pipcap`); }, yes: 'Stitched and ready. Roomy!', no: 'That costs 🪙50 (or your bag is already the biggest).' },
        { label: 'Sell forage for 🪙', can: (st) => st.bag.items.some((i) => i.k === 'food' || i.k === 'seed' || i.k === 'dew'), give: (st) => { let c = 0; st.bag.items = st.bag.items.filter((i) => { if (i.k === 'dew') { c += i.n / 10; return false; } if (i.k === 'food' || i.k === 'seed') { c += (i.id === 'nectar' || i.id === 'tonic' ? 6 : 3) * i.n; return false; } return true; }); c = Math.max(1, Math.round(c)); addCoins(st, c, 'sold forage to Pipcap'); return `Pipcap weighs it all… ${c} 🪙 for you!`; }, yes: 'Sold!', no: 'Nothing I buy: bring food, seeds or Dewdrops.' },
      ] },
    elder: 'thorn', foes: ['rot', 'rot', 'gloom', 'thorn', 'beetle'], trees: 'pine', pal: { grass: ['#5e9a3a', '#4f8a33', '#6ea242', '#58913a'], path: '#c9b28c', rock: '#8c8f88', leaf: ['#2f6b3f', '#3d7d48', '#2a5f3a'], fog: '#b7ccb9', sky: ['#a9c9cf', '#dbe8d8'], flower: ['#ffffff', '#c9a7ff', '#ffe08a'] } },
  river: { name: 'Riverbank', danger: 3, lv: 5, icon: '🏞️', blurb: 'A cold river cuts the path. Mire wisps drift over the water, fast and sneaky.',
    npc: { id: 'ferrio', name: 'Ferrio the Frog', icon: '🐸', kind: 'frog', hello: 'Ribbit! Mind the water, it is colder than it looks.',
      tips: ['Mire wisps are fast but fragile. Freeze them first.', 'Crossing the river drains energy. Rest at the Lift if you are tired.', 'Curious sprouts wander off to forage. Call them if they go too far.'],
      gift: () => ({ k: 'food', id: 'tonic', n: 1 }), quest: { item: 'pearl', name: 'River Pearl', icon: '🦪', need: 3, ask: 'I dropped my 3 River Pearls along the bank. Would you find them?', thanks: 'My pearls! You are true friends of the river.' } },
    elder: 'wisp', foes: ['rot', 'rot', 'wisp', 'gloom', 'thorn', 'beetle'], trees: 'mix', water: true, pal: { grass: ['#86c24a', '#9bd35a', '#79b544', '#a8d86a'], path: '#e0c890', rock: '#a29e95', leaf: ['#4f8f3a', '#7fb03a', '#2f6b3f', '#c9b33a'], fog: '#d0e5e4', sky: ['#b5e0f0', '#e4f2e6'], flower: ['#ffd24d', '#ffffff', '#a9c8ff'] } },
  seedfield: { name: 'Seedfield', danger: 2, lv: 2, icon: '🏕️', rts: true, blurb: 'An open valley at the edge of the Rotlands, good for a camp. Gather twigs, pebbles and dew, build a Seed Nursery, grow battle seeds and hold off the raids.',
    npc: { id: 'burrow', name: 'Granny Burrow', icon: '🦔', kind: 'tortoise', hello: 'A camp! Splendid. Twigs by the trees, pebbles by the rocks, dew in the springs.',
      tips: ['Build the Seed Nursery first: battle seeds do the hauling for you.', 'A Watchtower near the Heartroot helps when the raids come.', 'Tell your seeds to Defend where you stand, and they will hold that spot.'],
      gift: () => ({ k: 'food', id: 'leaf', n: 2 }), quest: { item: 'acorn', name: 'Shiny Acorn', icon: '🌰', need: 3, ask: 'My winter acorns rolled away. Find me 3 Shiny Acorns?', thanks: 'Oh, my acorns! Bless your little leaves.' } },
    elder: 'rot', foes: ['rot', 'rot', 'rot', 'thorn'], trees: 'round', pal: { grass: ['#8cc84a', '#9bd35a', '#7fbf3f', '#a8d86a'], path: '#e0c890', rock: '#a29e95', leaf: ['#5f9e2f', '#86ba35', '#6fae3b', '#9cc84a'], fog: '#d6ecc8', sky: ['#bfe6f7', '#eef7e2'], flower: ['#ffd24d', '#ffffff', '#ff9ec7'] } },
  battlelab: { name: 'Battle Lab', dev: true, battle: true, world: true, danger: 2, lv: 1, icon: '🧪', blurb: 'Six islands in a wide river, joined by bridges: Sprout Docks, Village Green, Thornmire, Redwood Grove, Ember Fields and the Dune Sea. Roam anywhere; each island loads as you come near. Your Sprout leads 10 soldier seeds; Seed Rot camps hide in the fog.',
    npc: { id: 'burr', name: 'Sergeant Burr', icon: '🦔', kind: 'tortoise', hello: 'Ten-hut, sprouts! Pick your soldiers, give the order, and mind the fog.',
      tips: ['Tap a soldier chip to pick one, or All, 🌿 or 🫛 for a group. Hold A or B to save a group.', 'Recon scouts run into the fog. Camps and caches show on the map once found.', 'Tap the mini map to send the picked soldiers there. Fallen soldiers regrow at their Sprout.'],
      gift: () => ({ k: 'med', id: 'balm', n: 1 }), quest: { item: 'acorn', name: 'Shiny Acorn', icon: '🌰', need: 3, ask: 'Lost my 3 lucky acorns out there. Bring them back, soldier?', thanks: 'My acorns! Carry on.' } },
    elder: 'rot', foes: ['rot', 'rot', 'thorn'], trees: 'round', pal: { grass: ['#7fae4a', '#8bb854', '#729f42', '#96bf5c'], path: '#d6c29a', rock: '#8f8a8e', leaf: ['#4f8a33', '#6a9a3a', '#5a8a3f'], fog: '#c9cfc0', sky: ['#b3c7d6', '#e2e8dc'], flower: ['#c9a7ff', '#ffffff', '#ffd24d'] } },
  frost: { name: 'Frostpeak', danger: 4, lv: 7, icon: '🏔️', blurb: 'Snow, wind and Frost brutes. Cold drains energy fast, but the best loot hides here.',
    npc: { id: 'hoo', name: 'Elder Hoo', icon: '🦉', kind: 'owl', hello: 'Hoo. Few sprouts climb this high. Stay close to each other.',
      tips: ['Cold drains energy. Fire and light talents warm the team.', 'Frost brutes hit hard. Thunder Frost freezes them in place.', 'Trust is warmth. Sprouts who trust each other heal faster.'],
      gift: () => ({ k: 'vita', id: 'moon', n: 1 }), quest: { item: 'shard', name: 'Ice Shard', icon: '🧊', need: 4, ask: 'Bring me 4 Ice Shards for my lantern, and I will share what I know.', thanks: 'Hoo-hoo! The lantern glows again. Take this.' } },
    elder: 'brute', foes: ['rot', 'brute', 'wisp', 'beetle'], trees: 'snowpine', cold: true, pal: { grass: ['#e9eff6', '#dce5ef', '#cfdbe7', '#f4f7fb'], path: '#b9c4cf', rock: '#8e98a3', leaf: ['#2c5a48', '#335f4c'], fog: '#e3ecf5', sky: ['#c9d9ea', '#eef3f8'], flower: ['#a9d8ff', '#ffffff'] } },
};
// Lore (Thalrex, 2026-12-20). Land: Elodoria. Planet: Kronodon. The black clouds' origin is unknown; under them lie the Rotlands,
// where Seed Rots emerge and attack villages and the cloud kingdoms. One seedling's quest will unravel the mystery.
export const LORE = {
  rots: 'Seed Rots are sprouts that spawned under the black clouds. What was once a thriving civilization is now a rotted patch of Kronodon.',
  story: ['No one knows where the black clouds came from. Their darkness spreads, and it has begun seeding the Rotlands, where rotted Seed Rots now emerge to attack villages and the cloud kingdoms nearby.',
    'Nobody dared enter the Rotlands until the rot started spreading. Now one seedling will face the danger and begin a quest to unravel the mystery and free the land of Elodoria, before the planet Kronodon is engulfed in darkness and rot.'],
};
const FOES = {
  rot: { name: 'Seed Rot', hp: 34, dmg: 7, speed: 2.6, r: 0.55, sense: 7, col: '#3b2c3f', eye: '#b6ff5c', exp: 8 },
  gloom: { name: 'Gloomling', hp: 30, dmg: 6, speed: 2.2, r: 0.55, sense: 6, col: '#4b2f6b', eye: '#ffe066', exp: 6 },
  thorn: { name: 'Thornback', hp: 45, dmg: 9, speed: 3.4, r: 0.7, sense: 7, col: '#5b3a22', eye: '#ff7a3d', exp: 9 },
  wisp: { name: 'Mire wisp', hp: 26, dmg: 7, speed: 3.9, r: 0.5, sense: 8, col: '#2c8c8a', eye: '#d6fff6', exp: 8, float: true },
  beetle: { name: 'Iron Beetle', hp: 55, dmg: 10, speed: 2.1, r: 0.65, sense: 6.5, col: '#8d939e', eye: '#ff4a3d', exp: 12, metal: true },
  swarm: { name: 'Swarmer', hp: 12, dmg: 3, speed: 4.3, r: 0.34, sense: 6.5, col: '#8c1f2e', eye: '#ffd24d', exp: 2 },   // small and weak, but a pack gathers and rushes as one
  warden: { name: 'Bark Warden', hp: 260, dmg: 12, speed: 2.0, r: 0.6, sense: 8, col: '#3a2a1c', eye: '#ff5a2a', exp: 40 },   // the goal loop's boss: only hurt while a crossed Sprout is beside it (ui/quest.js)
  brute: { name: 'Frost brute', hp: 90, dmg: 15, speed: 1.8, r: 1.0, sense: 6.5, col: '#7fa6c9', eye: '#ffffff', exp: 16 },
};
export let LEN = 92;          // path length (z from 0 down to -LEN)
let GRIDON = false;   // true while the flat grid test level is open: its path is a straight line
const pathX = (z) => (GRIDON ? 0 : 6 * Math.sin(z * 0.07) + 3 * Math.sin(z * 0.023 + 1));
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
#exp .exp-info .lore{font-size:12px;font-style:italic;opacity:.85;margin:4px 0}
#exp .exp-info .lore-more{font-size:12px;margin:2px 0 6px}#exp .exp-info .lore-more summary{cursor:pointer;font-weight:800;color:#6b4fa0}#exp .exp-info .lore-more p{font-style:italic;opacity:.9;margin:4px 0;max-height:none}
#exp .exp-map .sub{position:absolute;top:calc(60px + env(safe-area-inset-top));left:0;right:0;text-align:center;font-weight:800;font-size:14px;color:#4b5a6a;z-index:2}
#exp .exp-stage{position:absolute;left:50%;top:44%;width:min(94vw,560px);aspect-ratio:3/4;transform:translate(-50%,-50%) perspective(900px) rotateX(28deg);transform-style:preserve-3d}
#exp .exp-stage svg{width:100%;height:100%;display:block;border-radius:26px;box-shadow:0 30px 60px rgba(30,50,40,.35),0 0 0 6px rgba(255,255,255,.6)}
#exp .exp-know{position:absolute;inset:0;z-index:30;display:flex;align-items:center;justify-content:center;background:rgba(10,8,20,.55);pointer-events:auto}#exp .exp-know[hidden]{display:none}
#exp .kn-box{width:min(420px,90vw);max-height:76vh;overflow:auto;background:#221f33;color:#fff;border:1.5px solid rgba(255,255,255,.3);border-radius:18px;padding:14px 16px;font:600 13px/1.4 Nunito,system-ui,sans-serif}#exp .kn-box h3{margin:0 0 8px;font-size:17px}#exp .kn-box p{margin:5px 0}#exp .kn-box .kn-row{margin:2px 0 2px 10px;font-size:12px;opacity:.92}#exp .kn-box small{display:block;margin-top:10px;opacity:.6;text-align:center}
#exp .exp-campb{bottom:calc(env(safe-area-inset-bottom,0px) + 226px)}#exp .exp-questb{bottom:calc(env(safe-area-inset-bottom,0px) + 274px);border-color:#9cff9c}#exp .kn-box .qs-now{font-weight:900;color:#ffe27a}#exp .kn-box button{font:900 13px/1 Nunito,system-ui,sans-serif;border:1.5px solid #ffd24d;background:rgba(255,210,77,.16);color:#fff;border-radius:999px;padding:8px 12px;margin-right:6px}#exp .kn-box button:disabled{opacity:.4;border-color:rgba(255,255,255,.3)}#exp .cp-mats{display:flex;flex-wrap:wrap;gap:6px}#exp .cp-mats span{background:rgba(255,255,255,.1);border-radius:999px;padding:4px 9px;font-weight:900}
#exp .exp-door{position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 178px);transform:translateX(-50%);z-index:6;border:2px solid #ffd24d;background:rgba(40,36,30,.88);color:#fff;font:900 15px/1 Nunito,system-ui,sans-serif;padding:11px 18px;border-radius:999px;box-shadow:0 6px 14px rgba(10,8,20,.4)}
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
REGIONS.gridtest = { ...REGIONS.battlelab, name: 'Grid Test Level', world: false, grid: true, danger: 1, icon: '🧱', swarm: true,
  blurb: 'A flat grey test floor with concrete walls, rooms and corridors on a 2 m grid. Swarmers gather in packs in the rooms and rush you together. Your Sprout leads 10 soldier seeds.',
  pal: { ...REGIONS.battlelab.pal, fog: '#55575d', sky: ['#3a3c42', '#5c5e65'] } };
REGIONS.jawhall = { ...REGIONS.gridtest, name: 'Stripe Jaw Hall', hall: true, swarm: false, icon: '🦓',
  blurb: 'A tall grey stone hall for testing Stripe Jaw. Soldiers can dig into the ground with the Hide order, and the two side rooms have doors you can shut. Stripe Jaw cannot find anyone it cannot reach.',
  pal: { ...REGIONS.gridtest.pal, fog: '#6a6b71', sky: ['#4a4b51', '#6f7076'] } };
const PINS = { meadow: [52, 82], pinewood: [14, 52], river: [55, 58], frost: [72, 24], seedfield: [30, 30], battlelab: [80, 44], gridtest: [80, 64], jawhall: [77, 81] };   // % of the map
const LIFT = { x: pathX(0), z: 0 };


const CSS3 = `
#exp .exp-dmg{position:absolute;left:0;top:0;z-index:5;font-weight:900;font-size:21px;line-height:1;color:#fff;white-space:nowrap;text-align:center;pointer-events:none;will-change:transform,opacity;
  text-shadow:0 2px 0 #2b2140,2px 0 0 #2b2140,-2px 0 0 #2b2140,0 -2px 0 #2b2140,1.5px 1.5px 0 #2b2140,-1.5px 1.5px 0 #2b2140,1.5px -1.5px 0 #2b2140,-1.5px -1.5px 0 #2b2140,0 4px 8px rgba(0,0,0,.35)}
#exp .exp-dmg.y{color:#ffd83d;font-size:26px}
#exp .exp-dmg.r{color:#ff3b3b;font-size:32px}
#exp .exp-dmg.m{color:#bfe9ff;font-size:16px}
#exp .exp-dmg.g{font-size:20px}
#exp .exp-dmg i{display:block;font-style:normal;font-size:10px;letter-spacing:.06em;text-transform:uppercase;margin-top:1px}
#exp .exp-tac{position:absolute;left:calc(22px + env(safe-area-inset-left));bottom:calc(172px + env(safe-area-inset-bottom));display:none;flex-direction:column;gap:7px;pointer-events:auto}
#exp.play .exp-tac.on{display:flex}
#exp .exp-tac button{width:54px;height:54px;border-radius:50%;border:3px solid rgba(255,255,255,.9);background:rgba(255,255,255,.72);font:inherit;cursor:pointer;padding:0;display:flex;flex-direction:column;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(40,30,80,.2);color:#3b3355}
#exp .exp-tac button b{font-size:20px;line-height:1}#exp .exp-tac button small{font-size:8.5px;font-weight:900;margin-top:1px}
#exp .exp-tac button.on{background:linear-gradient(135deg,#ffe08a,#ff9bd2);border-color:#fff;box-shadow:0 0 0 3px rgba(255,155,210,.45),0 6px 14px rgba(120,60,140,.3)}
#exp .exp-mem .tac{font-size:10px;font-weight:900;color:#a0368a}
`;
const CSS4 = `
/* battle HUD (2026-12-20, from Thalrex's mockup): one top bar, portraits + bag low, one action bar */
#exp .exp-hud{--hb:rgba(24,22,38,.86);--hbl:rgba(255,255,255,.14)}
#exp .hb-top{position:absolute;left:calc(6px + env(safe-area-inset-left));right:calc(6px + env(safe-area-inset-right));top:calc(6px + env(safe-area-inset-top));display:flex;gap:6px;align-items:stretch;padding:6px;border-radius:16px;background:var(--hb);border:1.5px solid var(--hbl);box-shadow:0 6px 18px rgba(10,8,20,.35);pointer-events:auto;color:#fff;min-height:64px}
#exp .hb-lead{flex:1 1 34%;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:3px}
#exp .hb-nm{font-weight:900;font-size:12.5px;letter-spacing:.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#exp .hb-st{display:flex;align-items:center;gap:4px}#exp .hb-st b{font-size:9px;width:15px;opacity:.85}
#exp .hb-st .exp-bar{flex:1;height:8px;margin:0;background:rgba(255,255,255,.15);border-radius:6px}
#exp .hb-st i{display:block;height:100%;border-radius:6px;transition:width .3s}
#exp .hb-st i.hp{background:linear-gradient(90deg,#7ed957,#a3e635)}#exp .hb-st i.sp{background:linear-gradient(90deg,#38bdf8,#60a5fa)}#exp .hb-st i.xp{background:linear-gradient(90deg,#ef4444,#f87171)}
#exp .hb-map{flex:0 0 58px;border-radius:10px;overflow:hidden;background:#1d1626;display:none;border:1.5px solid var(--hbl)}
#exp.sq-on .hb-map{display:block}
#exp .hb-view{position:static!important;flex:0 0 44px;width:auto!important;height:auto!important;border-radius:12px!important;background:rgba(255,255,255,.1)!important;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:19px!important;border:1.5px solid var(--hbl)!important}
#exp .hb-view small{font-size:7px;font-weight:900;line-height:1.05;text-align:center;opacity:.85}
#exp .hb-roster{flex:0 1 auto;display:none;flex-direction:column;gap:3px;border-left:1.5px solid var(--hbl);padding-left:6px}
#exp.sq-on .hb-roster{display:flex}
#exp .hb-rt{font-size:8.5px;font-weight:900;letter-spacing:.06em;opacity:.8;display:flex;justify-content:space-between;gap:6px}
#exp .hb-sub{position:absolute;left:calc(8px + env(safe-area-inset-left));right:calc(8px + env(safe-area-inset-right));top:calc(var(--hbh,84px) + 10px + env(safe-area-inset-top));display:flex;gap:6px;align-items:center;pointer-events:none}
#exp .hb-sub .exp-dir{position:static;flex:1;min-width:0;max-width:none;font-size:11.5px;padding:4px 10px;background:rgba(24,22,38,.55);color:#fff}
#exp .hb-sub .exp-mute,#exp .hb-sub .exp-quit{position:static;pointer-events:auto;flex:0 0 auto;width:auto;height:28px;border-radius:999px;padding:0 10px;font-size:12px;background:rgba(24,22,38,.55);color:#fff}
#exp .exp-cams{top:calc(var(--hbh,84px) + 44px + env(safe-area-inset-top));right:calc(8px + env(safe-area-inset-right))}
/* floating joystick: invisible until a thumb lands in the open play area */
#exp .exp-stick{left:0!important;right:0;top:calc(var(--hbh,84px) + 48px + env(safe-area-inset-top));bottom:calc(196px + env(safe-area-inset-bottom))!important;width:auto!important;height:auto!important;border-radius:0!important;background:none!important;box-shadow:none!important;border:0!important}
#exp .exp-ring{position:absolute;width:120px;height:120px;margin:-60px 0 0 -60px;border-radius:50%;background:rgba(255,255,255,.22);border:2px solid rgba(255,255,255,.6);opacity:0;transition:opacity .15s;pointer-events:none;left:25%;top:75%}
#exp .exp-stick.on .exp-ring{opacity:1}
#exp .exp-feed{top:auto!important;bottom:calc(190px + env(safe-area-inset-bottom));left:calc(8px + env(safe-area-inset-left));max-width:62vw}
#exp .exp-feed span{font-size:11px!important;padding:3px 9px;background:rgba(24,22,38,.6);color:#fff}
#exp .exp-feed span:not(:nth-last-child(-n+2)){display:none}
#exp .exp-feed span.grow,#exp .exp-feed span.combo,#exp .exp-feed span.help{color:#2a2440}
#exp .exp-toast{font-size:18px;top:30%}
#exp .exp-dmg{font-size:16px}#exp .exp-dmg.y{font-size:19px}#exp .exp-dmg.r{font-size:24px}#exp .exp-dmg.m{font-size:12px}
#exp .hb-low{position:absolute;left:calc(8px + env(safe-area-inset-left));right:calc(8px + env(safe-area-inset-right));bottom:calc(92px + env(safe-area-inset-bottom));display:flex;align-items:flex-end;gap:8px;pointer-events:none}
#exp .hb-low .exp-team{display:flex;gap:6px;padding:0;background:none;box-shadow:none;border:0;flex:0 1 auto;max-width:none;pointer-events:auto}
#exp .hb-low .exp-mem{flex:0 0 auto;width:70px;padding:4px;border-radius:14px;background:var(--hb);border:2px solid var(--hbl);color:#fff;text-align:center}
#exp .hb-low .exp-mem.lead{border-color:#f59e0b;background:linear-gradient(180deg,rgba(120,60,20,.92),rgba(40,24,30,.92))}
#exp .exp-mem .pf{font-size:30px;line-height:38px;height:38px;border-radius:10px;background:rgba(255,255,255,.1)}
#exp .exp-mem .pn{font-size:10.5px;font-weight:900;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#exp .exp-mem .exp-bar{height:5px;margin-top:3px;background:rgba(255,255,255,.15)}
#exp .hb-low .exp-pack{margin-left:auto;padding:5px;border-radius:14px;background:var(--hb);border:2px solid var(--hbl);color:#fff;text-align:center;pointer-events:auto;font-size:inherit}
#exp .hb-bag{display:grid;grid-template-columns:repeat(4,26px);gap:3px}
#exp .hb-bag i{font-style:normal;width:26px;height:26px;border-radius:7px;background:rgba(255,255,255,.1);font-size:15px;line-height:26px;position:relative}
#exp .hb-bag i em{position:absolute;right:1px;bottom:-1px;font-size:8px;font-style:normal;font-weight:900}
#exp .hb-low .exp-pack small{display:block;color:#cfc8e6;font-size:9px;margin-top:2px}
#exp .hb-bar{position:absolute;left:calc(6px + env(safe-area-inset-left));right:calc(6px + env(safe-area-inset-right));bottom:calc(8px + env(safe-area-inset-bottom));display:flex;gap:6px;align-items:stretch;pointer-events:none;height:76px}
#exp .hb-l,#exp .hb-r{flex:0 0 auto;display:flex;gap:6px;align-items:center;padding:6px;border-radius:18px;background:var(--hb);border:1.5px solid var(--hbl);pointer-events:auto;position:relative}
#exp .hb-bar .exp-acts{position:relative;right:auto;bottom:auto;flex-direction:row}
#exp .hb-m{flex:1;min-width:0;display:flex;pointer-events:auto}
#exp .hb-m>button{flex:1;min-width:0;border-radius:18px!important;border:2px solid rgba(255,255,255,.8)!important;font-weight:900;font-size:15px!important;color:#fff!important;background:linear-gradient(180deg,#2bb5a0,#13897a)!important;box-shadow:0 6px 16px rgba(10,60,60,.35)!important;padding:4px 8px!important;line-height:1.15;position:static!important;transform:none!important;white-space:normal}
#exp .hb-m .exp-auto.on{background:linear-gradient(180deg,#7ed957,#3fae5a)!important}
#exp .hb-m .exp-home,#exp .hb-m .exp-talk{display:none}
#exp .hb-m .exp-home.on,#exp .hb-m .exp-talk.on{display:block}
#exp .hb-m .exp-home.on~.exp-auto,#exp .hb-m .exp-talk.on~.exp-auto,#exp .hb-m .exp-home.on~.exp-talk{display:none}
#exp .hb-m .exp-home{background:linear-gradient(180deg,#7cc7ff,#8b7cf6)!important}
#exp .hb-m .exp-talk{background:linear-gradient(180deg,#fbbf24,#f59e0b)!important}
#exp .hb-bar .exp-pow{width:58px;height:58px}
#exp .hb-bar .exp-combo{position:static;width:58px;height:58px;border-radius:50%;padding:2px;border:2px solid #fff;overflow:hidden}#exp .hb-bar .exp-combo b{font-size:17px}#exp .hb-bar .exp-combo small{font-size:7px;line-height:1.05;white-space:normal}
#exp .hb-bar .exp-atk{width:62px;height:62px;font-size:26px}
#exp .hb-bar .exp-atk small{bottom:6px;font-size:8.5px}
#exp .hb-tacb{width:52px;height:52px;border-radius:50%;border:2px solid #fff;background:radial-gradient(circle at 35% 30%,#d9f99d,#65a30d);font:inherit;cursor:pointer;padding:0;display:none;flex-direction:column;align-items:center;justify-content:center;color:#1a2e05}
#exp .hb-tacb span{font-size:20px;line-height:1}#exp .hb-tacb small{font-size:7.5px;font-weight:900}
#exp .hb-r:has(.exp-tac.on) .hb-tacb{display:flex}
#exp .hb-r .exp-tac{left:auto;right:0;bottom:84px;position:absolute}
#exp .hb-r .exp-tac.on{display:none}
#exp .hb-r.tac-open .exp-tac.on{display:flex}
@media (min-width:700px){#exp .hb-top{left:50%;right:auto;transform:translateX(-50%);width:min(760px,96vw)}#exp .hb-bar{left:50%;right:auto;transform:translateX(-50%);width:min(760px,96vw)}#exp .hb-low{left:50%;right:auto;transform:translateX(-50%);width:min(760px,96vw)}}

/* battle HUD v2 (2026-12-20, Thalrex's second mockups): roster split On Mission / Stand By, labelled orders under the top bar, one bottom panel */
#exp.sq-on .exp-hud{--hbo:50px}
#exp .hb-map{flex:0 0 74px}
#exp .hb-lead{flex:1 1 30%}
#exp .hb-sub{top:calc(var(--hbh,84px) + var(--hbo,0px) + 10px + env(safe-area-inset-top))}
#exp .hb-sub .exp-cam{position:static;pointer-events:auto;flex:0 0 auto;width:auto;height:28px;border-radius:999px;padding:0 10px;font-size:13px;background:rgba(24,22,38,.55);color:#fff}
#exp .exp-cams{top:calc(var(--hbh,84px) + var(--hbo,0px) + 44px + env(safe-area-inset-top))}
#exp .exp-stick{top:calc(var(--hbh,84px) + var(--hbo,0px) + 48px + env(safe-area-inset-top));bottom:calc(var(--hbb,176px) + 14px + env(safe-area-inset-bottom))!important}
#exp .exp-feed{bottom:calc(var(--hbb,176px) + 16px + env(safe-area-inset-bottom))}
#exp .hb-panel{position:absolute;left:calc(6px + env(safe-area-inset-left));right:calc(6px + env(safe-area-inset-right));bottom:calc(8px + env(safe-area-inset-bottom));padding:8px;border-radius:20px;background:var(--hb);border:1.5px solid var(--hbl);box-shadow:0 6px 18px rgba(10,8,20,.35);pointer-events:auto;color:#fff;display:flex;flex-direction:column;gap:6px}
#exp .hb-panel .hb-low{position:static;transform:none;width:auto;display:flex;align-items:center;gap:10px;padding-bottom:6px;border-bottom:1.5px solid var(--hbl);pointer-events:auto}
#exp .hb-panel.min .hb-low{display:none}
#exp .hb-min{position:absolute;left:14px;top:-22px;width:44px;height:22px;border-radius:12px 12px 0 0;border:1.5px solid var(--hbl);border-bottom:0;background:var(--hb);color:#fff;font:inherit;font-weight:900;font-size:13px;line-height:18px;cursor:pointer;padding:0}
#exp .hb-min{writing-mode:vertical-rl}#exp .hb-panel.min .hb-min{transform:scaleY(-1)}
#exp .hb-face{flex:0 0 72px;height:72px;border-radius:50%;border:2.5px solid #f3e3b0;background:radial-gradient(circle at 40% 30%,rgba(255,255,255,.22),rgba(255,255,255,.05));display:flex;align-items:center;justify-content:center;font-size:42px;line-height:1}
#exp .hb-who{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}
#exp .hb-wn{font-size:21px;font-weight:900;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#exp .hb-wl{font-size:14px;font-weight:900;opacity:.9}
#exp .hb-who .hb-m{flex:0 0 auto;margin-top:4px}
#exp .hb-who .hb-m>button{flex:0 1 auto;border-radius:999px!important;font-size:11.5px!important;padding:5px 12px!important;border-width:1.5px!important;box-shadow:none!important;white-space:nowrap}
#exp .hb-panel .exp-pack{margin:0;padding:0;border:0;background:none;flex:0 0 auto}
#exp .hb-panel .hb-bag{grid-template-columns:repeat(4,27px)}
#exp .hb-panel .hb-bag i{width:27px;height:27px;line-height:27px;background:rgba(160,120,80,.35);border:1px solid rgba(255,220,170,.25);box-sizing:border-box}
#exp .hb-panel .exp-pack small{display:none}
#exp .hb-panel .hb-bar{position:static;transform:none;width:auto;height:62px;gap:6px;align-items:center;pointer-events:auto}
#exp .hb-panel .hb-l,#exp .hb-panel .hb-r{padding:0;border:0;background:none;border-radius:0}
#exp .hb-panel .exp-team{flex:1;min-width:0;display:flex;justify-content:center;gap:5px;padding:0;background:none;box-shadow:none;border:0;max-width:none}
#exp .hb-panel .exp-mem{flex:0 1 50px;min-width:0;width:auto;padding:3px;border-radius:11px;background:rgba(255,255,255,.08);border:2px solid var(--hbl);color:#fff;text-align:center}
#exp .hb-panel .exp-mem.lead{border-color:#f59e0b;background:linear-gradient(180deg,rgba(120,60,20,.92),rgba(40,24,30,.92))}
#exp .hb-panel .exp-mem .pf{font-size:22px;line-height:28px;height:28px;border-radius:8px}
#exp .hb-panel .exp-mem .pn{font-size:9px;margin-top:1px}
#exp .hb-panel .exp-mem .exp-bar{height:4px;margin-top:2px}
#exp .hb-panel .exp-pow,#exp .hb-panel .exp-combo{width:54px;height:54px}
#exp .hb-panel .exp-atk{width:56px;height:56px;font-size:24px}
#exp .hb-panel .hb-tacb{width:54px;height:54px}
#exp .hb-panel .hb-r .exp-tac{bottom:70px}
@media (min-width:700px){#exp .hb-panel{left:50%;right:auto;transform:translateX(-50%);width:min(760px,96vw)}}

#exp .hb-face{padding:0;font:inherit;color:#fff;cursor:pointer;position:relative;overflow:visible}
#exp .hb-face span{width:100%;height:100%;border-radius:50%;overflow:hidden;display:flex;align-items:center;justify-content:center}
#exp .hb-face img{width:100%;height:100%;object-fit:cover;display:block}
#exp .hb-face em{position:absolute;right:-4px;bottom:-2px;width:24px;height:24px;border-radius:50%;background:#2a2740;border:1.5px solid #f3e3b0;font-style:normal;font-size:12px;line-height:22px;text-align:center}
#exp .hb-face.on{border-color:#7dd3fc;box-shadow:0 0 0 3px rgba(125,211,252,.45)}#exp .hb-face.on em{background:#0ea5e9}
#exp .exp-mem .pf img{width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block}
#exp .hb-pov{position:absolute;right:0;bottom:calc(100% + 8px);display:none;gap:4px;padding:5px;border-radius:14px;background:var(--hb);border:1.5px solid var(--hbl)}
#exp .hb-pov.on{display:flex}
#exp .hb-pov button{width:34px;height:34px;border-radius:10px;border:1.5px solid rgba(255,255,255,.3);background:rgba(255,255,255,.12);color:#fff;font:inherit;font-weight:900;font-size:15px;cursor:pointer;padding:0}
#exp .hb-sum{position:absolute;left:66px;bottom:calc(100% + 8px);display:flex;gap:5px}
#exp .hb-panel:has(.hb-pov.on) .hb-sum{display:none}
#exp .hb-card{position:relative;width:48px;height:62px;border-radius:10px;border:2px solid #f3e3b0;background:linear-gradient(180deg,#3a2f52,#1d1830);color:#fff;font:inherit;cursor:pointer;padding:2px;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;box-shadow:0 4px 10px rgba(10,8,20,.4)}
#exp .hb-card b{font-size:24px;line-height:1}#exp .hb-card small{font-size:7.5px;font-weight:900;line-height:1.05;text-align:center}
#exp .hb-card i{position:absolute;left:0;right:0;top:0;background:rgba(12,10,22,.78);pointer-events:none}
#exp .hb-card u{position:absolute;inset:0;display:none;align-items:center;justify-content:center;font-size:17px;font-weight:900;text-decoration:none;text-shadow:0 1px 3px #000}
#exp .hb-card.cd u{display:flex}#exp .hb-card.cd{border-color:rgba(255,255,255,.3)}
#exp .hb-card.rdy{animation:hbrdy 1.6s ease-in-out infinite}
@keyframes hbrdy{50%{box-shadow:0 0 0 3px rgba(243,227,176,.35),0 4px 10px rgba(10,8,20,.4)}}
#exp .exp-feed{bottom:calc(var(--hbb,176px) + 84px + env(safe-area-inset-bottom))}
#exp .exp-stick{bottom:calc(var(--hbb,176px) + 80px + env(safe-area-inset-bottom))!important}

#exp .hb-free{position:absolute;left:0;right:0;bottom:calc(100% + 8px);display:none;gap:6px;justify-content:center}
#exp .hb-free.on{display:flex}
#exp .hb-free button{border-radius:999px;border:2px solid rgba(255,255,255,.85);background:linear-gradient(180deg,#2bb5a0,#13897a);color:#fff;font:inherit;font-weight:900;font-size:13px;padding:9px 14px;cursor:pointer;box-shadow:0 6px 14px rgba(10,8,20,.35)}
#exp .hb-free button[data-fr="back"]{background:linear-gradient(180deg,#7cc7ff,#8b7cf6)}
#exp .hb-panel:has(.hb-free.on) .hb-sum{display:none}
#exp .hb-cross{position:fixed;left:50%;top:50%;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:2.5px solid #fff;box-shadow:0 0 0 2px rgba(20,16,40,.5),inset 0 0 0 2px rgba(20,16,40,.5);display:none;pointer-events:none}
#exp .hb-cross::after{content:"";position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;background:#fff}
#exp .hb-panel:has(.hb-free.on) .hb-cross{display:block}

#exp .hb-stab{display:flex;flex-direction:column;gap:4px;justify-content:center}
#exp .hb-stab button{height:29px;border-radius:9px;border:1.5px solid rgba(255,255,255,.3);background:var(--hb);color:#fff;font:inherit;font-weight:900;font-size:10px;padding:0 7px;cursor:pointer;white-space:nowrap}
#exp .hb-stab button.on{background:linear-gradient(180deg,#65a30d,#3f7a12);border-color:#fff}
#exp .hb-stab button[data-st="conjure"].on{background:linear-gradient(180deg,#f59e0b,#c2620a)}

#exp .hb-face span{background:radial-gradient(circle at 50% 35%,#bfe3ff,#6f8fd0)}
#exp .exp-toast{top:calc(var(--hbh,84px) + var(--hbo,0px) + 70px + env(safe-area-inset-top))}
#exp .hb-who .hb-m>button{white-space:normal;max-width:100%}
@media (max-width:350px){#exp .hb-panel .hb-bag{grid-template-columns:repeat(3,27px)}#exp .hb-face{flex-basis:58px;height:58px;font-size:34px}#exp .hb-wn{font-size:17px}}

#exp .hb-sum{max-width:calc(100% - 60px);overflow-x:auto;scrollbar-width:none}
#exp .hb-card{flex:0 0 auto;width:43px}#exp .hb-sum{gap:4px}#exp .hb-stab button{font-size:9.5px;padding:0 5px}#exp .hb-card img{width:37px}
#exp .hb-card img{width:40px;height:34px;object-fit:contain;display:block;filter:drop-shadow(0 1px 2px rgba(0,0,0,.5))}

/* top bar without empty gaps (Thalrex, 2026-12-21): stats fill their column, the map fills the height, soldier groups take only the room they need */
#exp .hb-top{align-items:stretch;gap:7px}
#exp .hb-lead{flex:1 1 0;min-width:86px;justify-content:space-between;gap:2px;padding:1px 0}
#exp .hb-nm{font-size:14px}
#exp .hb-st .exp-bar{height:10px}
#exp .hb-st b{font-size:9.5px;width:17px}
#exp .hb-mini{font-size:10.5px;font-weight:900;opacity:.9;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#exp .hb-map{flex:0 0 62px;align-self:stretch}
#exp .hb-roster{flex:0 0 auto;justify-content:flex-start}

/* Compact HUD (Thalrex, 2026-12-21: "minimize the top and bottom menu as much as possible", "add min hud mode"). Like mobile RTS screens: thin strips on the edges, commands on one line, details fold away. */
#exp.sq-on .exp-hud{--hbo:0px}
#exp .hb-top{padding:4px 5px;gap:5px;min-height:0;border-radius:13px;background:rgba(24,22,38,.74);align-items:center}
#exp .hb-lead{flex:0 0 84px;min-width:0;gap:1px;justify-content:center;padding:0}
#exp .hb-nm{font-size:11.5px}
#exp .hb-st{gap:3px}#exp .hb-st b{font-size:8px;width:14px}#exp .hb-st .exp-bar{height:6px}
#exp .hb-mini{display:none}
#exp .hb-map{flex:0 0 36px;height:46px;align-self:center;border-radius:8px}
#exp .hb-roster{flex:1 1 0;min-width:0;border-left:0;padding-left:0}
#exp .hb-sub{top:calc(var(--hbh,60px) + 10px + env(safe-area-inset-top));gap:4px;justify-content:flex-end}
#exp .hb-sub .exp-dir{flex:0 1 auto;margin-right:auto;max-width:calc(100% - 276px);font-size:10.5px;padding:4px 8px}
#exp:not(.sq-on) .hb-sub .exp-dir,#exp.hud-min .hb-sub .exp-dir{max-width:calc(100% - 70px)}
#exp .hb-sv.ok{background:#2f9e44}
#exp .hb-hud,#exp .hb-sv,#exp .hb-more{pointer-events:auto;flex:0 0 auto;width:28px;height:28px;border-radius:50%;border:0;padding:0;font:inherit;font-size:14px;font-weight:900;line-height:28px;background:rgba(24,22,38,.6);color:#fff;cursor:pointer}
#exp .hb-hud.on{background:#0ea5e9}
#exp .hb-menu{display:none;position:absolute;right:0;top:34px;flex-direction:column;gap:5px;padding:6px;border-radius:12px;background:#221f33;border:1.5px solid rgba(255,255,255,.25);box-shadow:0 6px 16px rgba(0,0,0,.4);z-index:7;pointer-events:auto}
#exp .hb-sub.open .hb-menu{display:flex}
#exp .hb-menu button{position:static!important;width:auto!important;height:30px!important;border-radius:999px!important;padding:0 12px!important;font-size:12px!important;background:rgba(255,255,255,.12)!important;color:#fff!important;white-space:nowrap;pointer-events:auto}
#exp .exp-cams{top:calc(var(--hbh,60px) + 46px + env(safe-area-inset-top));z-index:8}
#exp .exp-toast{top:calc(var(--hbh,60px) + 54px + env(safe-area-inset-top))}
#exp .hb-panel{padding:5px 6px;gap:4px;border-radius:16px;background:rgba(24,22,38,.74)}
#exp .hb-panel .hb-low{padding-bottom:4px;gap:8px}
#exp .hb-who{flex-direction:row;align-items:baseline;gap:7px;flex-wrap:wrap}
#exp .hb-wn{font-size:15px}#exp .hb-wl{font-size:11px}#exp .hb-mini2{font-size:10.5px;font-weight:900;opacity:.9}
#exp .hb-panel .hb-bag{grid-template-columns:repeat(6,23px);gap:2px}
#exp .hb-panel .hb-bag i{width:23px;height:23px;line-height:23px;font-size:13px}
#exp .hb-panel .hb-bar{height:48px;gap:5px}
#exp .hb-face{flex:0 0 46px;height:46px;font-size:26px;border-width:2px}
#exp .hb-face em{width:17px;height:17px;font-size:9px;line-height:15px;right:-3px;bottom:-2px}
#exp .hb-panel .exp-pow,#exp .hb-panel .exp-combo,#exp .hb-panel .hb-tacb{width:44px;height:44px}
#exp .hb-panel .exp-atk{width:46px;height:46px;font-size:20px}
#exp .hb-panel .exp-pow small,#exp .hb-panel .exp-atk small,#exp .hb-tacb small{font-size:6.5px}
#exp .hb-panel .exp-mem{flex:0 1 40px;padding:2px;border-radius:9px;border-width:1.5px}
#exp .hb-panel .exp-mem .pf{font-size:19px;line-height:24px;height:24px}
#exp .hb-panel .exp-mem .pn{font-size:8px;margin-top:0}
#exp .hb-panel .exp-mem .exp-bar{height:3px;margin-top:1px}
#exp .hb-panel .hb-r .exp-tac{bottom:56px}
#exp .hb-panel>.hb-m{position:absolute;right:48px;bottom:calc(100% + 6px);display:flex;flex:0 0 auto;margin:0}
#exp .hb-panel>.hb-m>button{flex:0 0 auto;font-size:11px!important;padding:6px 10px!important;border-radius:999px!important;border-width:1.5px!important;white-space:nowrap;box-shadow:0 4px 10px rgba(10,8,20,.35)!important}
#exp .hb-min{left:auto;right:8px;top:-22px;width:34px}
#exp .hb-sum{left:0;gap:3px;bottom:calc(100% + 6px);max-width:calc(100% - 46px)}
#exp .hb-panel:has(.hb-m .on) .hb-sum{max-width:calc(100% - 150px)}
#exp .hb-card{width:36px;height:40px;border-radius:9px;border-width:1.5px;padding:1px}
#exp .hb-card small{display:none}#exp .hb-card b{font-size:20px}#exp .hb-card img{width:31px;height:30px}#exp .hb-card u{font-size:14px}
#exp .hb-stab{gap:2px}#exp .hb-stab button{height:19px;font-size:8.5px;padding:0 5px;border-radius:7px}
#exp .hb-panel>.hb-m .exp-auto{max-width:34px;overflow:hidden;padding:6px 9px!important;text-overflow:clip}
#exp .hb-panel:not(.min)>.hb-m .exp-auto,#exp .hb-panel>.hb-m .exp-auto.on{max-width:none}
#exp .exp-feed{bottom:calc(var(--hbb,70px) + 54px + env(safe-area-inset-bottom))}
#exp .exp-stick{top:calc(var(--hbh,60px) + 44px + env(safe-area-inset-top));bottom:calc(var(--hbb,70px) + 50px + env(safe-area-inset-bottom))!important}
#exp .hb-pov,#exp .hb-free{bottom:calc(100% + 6px)}
@media (max-width:350px){#exp .hb-sub .exp-dir{display:none}#exp .hb-lead{flex-basis:66px}#exp .hb-panel .hb-bag{grid-template-columns:repeat(4,23px)}}
/* Min HUD: only health, the map, the avatar and the attack buttons stay */
#exp.hud-min .hb-roster,#exp.hud-min .hb-sum,#exp.hud-min .exp-team,#exp.hud-min .hb-low,#exp.hud-min .hb-min,#exp.hud-min .hb-tacb,#exp.hud-min .hb-nm,#exp.hud-min .hb-st:nth-child(4),#exp.hud-min .hb-panel>.hb-m .exp-auto:not(.on){display:none!important}
#exp.hud-min .hb-top{right:auto;width:auto;background:rgba(24,22,38,.45);border-color:transparent;box-shadow:none;padding:3px 5px}
#exp.hud-min .hb-lead{flex:0 0 96px}
#exp.hud-min .hb-map{flex:0 0 30px;height:34px}
#exp.hud-min .hb-sub{top:calc(8px + env(safe-area-inset-top));left:auto}
#exp.hud-min .hb-sub .exp-dir{display:none}
#exp.hud-min .hb-panel{background:none;border-color:transparent;box-shadow:none;pointer-events:none}
#exp.hud-min .hb-panel .hb-bar{justify-content:space-between;pointer-events:none}
#exp.hud-min .hb-panel .hb-bar>*{pointer-events:auto}
#exp.hud-min .hb-panel>.hb-m{right:0;pointer-events:auto}
#exp.hud-min .exp-stick{bottom:calc(var(--hbb,70px) + 8px + env(safe-area-inset-bottom))!important}
#exp.hud-min .exp-feed{bottom:calc(var(--hbb,70px) + 12px + env(safe-area-inset-bottom))}

/* Layout from Thalrex's own picture (2026-12-21: "Use the exact image I gave earlier"): top box with name + HP/SP/XP, map, ON MISSION | STAND BY and the order icons hanging below; a fold tab on the left edge; Sprout cards bottom left, bag bottom right; three pills along the bottom (powers, portrait + name, summon + talent). Kept as small as it goes. */
#exp .hb-top{align-items:stretch;padding:5px 6px;gap:6px}
#exp .hb-lead{flex:0 0 88px;justify-content:space-between;padding:1px 0}
#exp .hb-map{flex:0 0 46px;height:auto;align-self:stretch}
#exp .hb-map{position:relative}#exp .hb-map .sq-map{position:absolute!important;inset:0;width:100%!important;height:100%!important}
#exp .hb-roster{flex:1 1 0;min-width:0;border-left:1.5px solid var(--hbl);padding-left:6px}
#exp .hb-sub{justify-content:flex-start;right:auto;max-width:calc(100% - 228px)}
#exp:not(.sq-on) .hb-sub,#exp.hud-min .hb-sub{max-width:none}
#exp .hb-sub .exp-dir{margin-right:0;max-width:none;flex:0 1 auto;min-width:0}
#exp .hb-menu{right:auto;left:0}
#exp .hb-panel{padding:0;background:none;border-color:transparent;box-shadow:none;pointer-events:none;display:flex;flex-direction:column;gap:5px}
#exp .hb-panel .hb-low{border:0;padding:0;align-items:flex-end;justify-content:space-between;gap:8px;pointer-events:none}
#exp .hb-panel .hb-low .exp-team{flex:0 1 auto;justify-content:flex-start;gap:5px;pointer-events:auto}
#exp .hb-panel .hb-low .exp-mem{flex:0 0 46px;padding:2px;border-radius:10px;border:2px solid #f3e3b0;background:linear-gradient(180deg,#3a2f52,#1d1830);box-shadow:0 4px 10px rgba(10,8,20,.4)}
#exp .hb-panel .hb-low .exp-mem.lead{border-color:#f59e0b;background:linear-gradient(180deg,rgba(120,60,20,.95),rgba(40,24,30,.95))}
#exp .hb-panel .hb-low .exp-mem .pf{height:34px;line-height:34px;font-size:22px}
#exp .hb-panel .hb-low .exp-mem .pn{font-size:8.5px}
#exp .hb-panel .exp-pack{pointer-events:auto;padding:5px;border-radius:12px;background:rgba(24,22,38,.74);border:1.5px solid var(--hbl)}
#exp .hb-panel .hb-bag{grid-template-columns:repeat(4,22px);gap:2px}
#exp .hb-panel .hb-bag i{width:22px;height:22px;line-height:22px;font-size:12px}
#exp .hb-mini2{font-size:9.5px;font-weight:900;opacity:.9;color:#fff;text-align:center;margin-top:3px;white-space:nowrap}
#exp .hb-panel .hb-bar{height:auto;justify-content:space-between;align-items:stretch;gap:5px;pointer-events:none}
#exp .hb-panel .hb-l,#exp .hb-panel .hb-r,#exp .hb-c{display:flex;align-items:center;gap:4px;padding:3px 5px;border-radius:16px;background:rgba(24,22,38,.74);border:1.5px solid var(--hbl);pointer-events:auto;box-shadow:0 4px 12px rgba(10,8,20,.3)}
#exp .hb-c{flex:0 1 auto;min-width:0;padding-right:9px;color:#fff}
#exp .hb-face{flex:0 0 42px;height:42px}
#exp .hb-who{flex-direction:column;align-items:flex-start;gap:0;flex-wrap:nowrap;min-width:0}
#exp .hb-wn{font-size:13px;max-width:74px}#exp .hb-wl{font-size:10px}
#exp .hb-sb{width:44px;height:44px;border-radius:50%;border:2px solid #fff;background:radial-gradient(circle at 35% 30%,#bbf7d0,#3f9b3a);font:inherit;cursor:pointer;padding:0;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.45)}
#exp .hb-sb span{font-size:18px;line-height:1}#exp .hb-sb small{font-size:6.5px;font-weight:900}
#exp .hb-sb.on{box-shadow:0 0 0 3px rgba(134,239,172,.6)}
#exp .hb-sum{display:none;left:0;bottom:calc(100% + 6px)}
#exp.sum-on .hb-sum{display:flex}
#exp .hb-sum,#exp .hb-pov,#exp .hb-free,#exp .hb-panel>.hb-m{pointer-events:auto}
#exp .hb-card{width:46px;height:54px}#exp .hb-card small{display:block;font-size:6.5px}#exp .hb-card img{width:38px;height:30px}
#exp .hb-panel>.hb-m{right:0}
#exp .hb-min{position:fixed;left:0;right:auto;top:50%;margin-top:-26px;width:20px;height:52px;border-radius:0 12px 12px 0;border:1.5px solid var(--hbl);border-left:0;background:rgba(24,22,38,.74);writing-mode:horizontal-tb;transform:none!important;line-height:50px;font-size:14px;padding:0;text-align:center;pointer-events:auto}
#exp .hb-panel.min .hb-low{display:none}
@media (min-width:700px){#exp .hb-min{position:absolute;left:-26px;top:auto;bottom:0;margin:0}}
@media (max-width:350px){#exp .hb-lead{flex-basis:70px}#exp .hb-map{flex-basis:36px}#exp .hb-who{display:none}#exp .hb-c{padding-right:5px}#exp .hb-panel .exp-pow,#exp .hb-panel .exp-combo,#exp .hb-panel .hb-tacb,#exp .hb-sb{width:40px;height:40px}#exp .hb-panel .exp-atk{width:42px;height:42px}#exp .hb-panel .hb-low .exp-mem{flex-basis:40px}}
/* no overlaps (Thalrex's screenshot, 2026-12-22): the main button never runs under the summon cards, the tactic choices open as a row and the bag steps aside for them, messages sit above the cards */
#exp .hb-panel>.hb-m>button{max-width:164px;overflow:hidden;text-overflow:ellipsis}
#exp .hb-panel:has(.hb-m .on) .hb-sum{max-width:calc(100% - 190px)}
#exp .hb-panel .hb-r .exp-tac{flex-direction:row;gap:5px;right:0;bottom:calc(100% + 6px)}
#exp .hb-panel .hb-r .exp-tac button{width:48px;height:48px}
#exp .hb-panel:has(.hb-r.tac-open) .exp-pack,#exp .hb-panel:has(.hb-r.tac-open)>.hb-m,#exp .hb-panel:has(.hb-r.tac-open) .hb-sum{visibility:hidden}
#exp.sum-on .exp-feed{bottom:calc(var(--hbb,70px) + 70px + env(safe-area-inset-bottom))}
/* Min HUD: only health, the map, the portrait and the action buttons stay */
#exp.hud-min .hb-who,#exp.hud-min .hb-sb{display:none!important}
#exp.hud-min .hb-sub{left:auto;right:calc(8px + env(safe-area-inset-right))}#exp.hud-min .hb-menu{left:auto;right:0}
#exp.hud-min .hb-panel .hb-l,#exp.hud-min .hb-panel .hb-r,#exp.hud-min .hb-c{background:none;border-color:transparent;box-shadow:none;padding:0}
`;
const CSS2 = `
#exp .exp-team{display:flex;gap:5px;padding:5px;pointer-events:auto;flex-wrap:nowrap;flex:1;min-width:0;max-width:560px}
#exp .exp-mem{flex:1;min-width:0;padding:5px 8px;border-radius:14px;background:rgba(255,255,255,.55);cursor:pointer;border:2px solid transparent}
#exp .exp-mem.lead{border-color:#8fe14b;background:#fff}
#exp .exp-mem.out{opacity:.5;filter:grayscale(.7)}
#exp .exp-mem .nm{font-weight:900;font-size:12px;display:flex;flex-direction:column;gap:1px;white-space:nowrap}
#exp .exp-mem .nm span{overflow:hidden;text-overflow:ellipsis}
#exp .exp-mem .nm span+span{font-size:11px;color:#625a7a}
#exp .exp-bar.thin{height:5px;margin-top:3px}
#exp .exp-bubs{position:absolute;inset:0;pointer-events:none;overflow:hidden}
#exp .exp-bub{position:absolute;left:0;top:0;white-space:nowrap;background:#fff;border-radius:16px;padding:4px 10px;font-weight:900;font-size:13px;color:#5a4a7a;box-shadow:0 4px 12px rgba(50,40,80,.25);opacity:0;transition:opacity .25s;will-change:transform}
#exp .exp-bub i{font-style:normal;font-size:16px}
#exp .exp-bub:after{content:'';position:absolute;left:50%;bottom:-6px;margin-left:-6px;border:6px solid transparent;border-bottom:0;border-top-color:#fff}
#exp .exp-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
#exp .exp-chip{font:inherit;font-weight:900;font-size:13px;border:2px solid #ddd5ee;background:#fff;border-radius:999px;padding:7px 12px;min-height:38px;cursor:pointer;color:#3b3355}
#exp .exp-chip.on{border-color:#4fc493;background:#e8fbf2}
#exp .exp-chip:disabled{opacity:.45}
#exp .exp-chip small{font-weight:800;color:#7a7192}
#exp .exp-combo{display:none;font:inherit;font-weight:900;border:0;border-radius:999px;padding:9px 14px;cursor:pointer;color:#fff;background:linear-gradient(135deg,#60a5fa,#f472b6);box-shadow:0 6px 18px rgba(120,80,200,.35);text-align:center;line-height:1.1}
#exp .exp-combo.on{display:block;animation:expglow 1.4s ease-in-out infinite}
#exp .exp-pow{width:64px;height:64px;border-radius:50%;border:3px solid #fff;font:inherit;cursor:pointer;touch-action:none;background:radial-gradient(circle at 35% 30%,#e0f2ff,#7c9cff);box-shadow:0 6px 16px rgba(60,80,200,.35);position:relative;overflow:hidden;padding:0}
#exp .exp-pow .ic{font-size:26px;line-height:1;display:block;margin-top:-6px}#exp .exp-pow small{position:absolute;left:0;right:0;bottom:7px;font-size:7.5px;letter-spacing:-.02em;font-weight:900;color:#1e2a5a;white-space:nowrap;overflow:hidden}
#exp .exp-pow .cd{position:absolute;left:0;right:0;bottom:0;background:rgba(20,30,60,.45);pointer-events:none}#exp .exp-pow.go{animation:expglow 1.4s ease-in-out infinite}
#exp .exp-combo b{display:block;font-size:14px}#exp .exp-combo small{display:block;font-size:10.5px;opacity:.9}
@keyframes expglow{50%{box-shadow:0 0 0 6px rgba(244,114,182,.25),0 6px 18px rgba(120,80,200,.35)}}
#exp .exp-talk{display:none;font:inherit;font-weight:900;font-size:14px;border:0;border-radius:999px;padding:10px 16px;cursor:pointer;background:#fff;color:#3b3355;box-shadow:0 6px 16px rgba(50,40,80,.25)}
#exp .exp-talk.on{display:block}
#exp .exp-mute{position:absolute;right:calc(10px + env(safe-area-inset-right));top:calc(120px + env(safe-area-inset-top));pointer-events:auto;border:0;border-radius:50%;width:38px;height:38px;background:rgba(255,255,255,.85);font-size:17px;cursor:pointer}
#exp .exp-npc{position:absolute;left:50%;bottom:calc(14px + env(safe-area-inset-bottom));transform:translateX(-50%);width:min(520px,calc(100vw - 20px));padding:12px 14px;box-sizing:border-box;display:none;z-index:6;max-height:62vh;overflow:auto}
#exp .exp-npc.on{display:block}
#exp .exp-npch{display:flex;gap:10px;align-items:center}
#exp .exp-npch .ic{font-size:38px}
#exp .exp-npch h3{margin:0;font-size:18px}
#exp .exp-npch .bab{font-weight:800;font-style:italic;color:#8a7fa6;font-size:13px}
#exp .exp-npch .x{margin-left:auto;border:0;background:#ece8f4;border-radius:50%;width:36px;height:36px;font-size:16px;cursor:pointer}
#exp .exp-npc .tr{font-weight:800;color:#4b4366;margin:8px 0;font-size:14px}
#exp .exp-nrow{display:flex;flex-wrap:wrap;gap:6px}
#exp .exp-nrow .exp-btn{font-size:13px;padding:9px 13px;min-height:40px}
#exp .exp-qprog{font-weight:900;padding:9px 12px;background:#fff6d8;border-radius:999px;font-size:13px}
#exp .exp-feed span.combo{background:linear-gradient(90deg,#dbeafe,#fce7f3)}
#exp .exp-feed span.help{background:#ffe4e6}
#exp .exp-feed span.grow{background:#dcfce7}
#exp .exp-auto{position:absolute;left:50%;transform:translateX(-50%);bottom:calc(178px + env(safe-area-inset-bottom));pointer-events:auto;font:inherit;font-weight:900;font-size:13px;border:0;border-radius:999px;padding:9px 14px;min-height:40px;cursor:pointer;background:rgba(255,255,255,.85);color:#3b3355;box-shadow:0 4px 12px rgba(50,40,80,.22);white-space:nowrap}
#exp .exp-auto.on{background:linear-gradient(135deg,#8fe14b,#4fc493);color:#fff}
#exp .exp-btn.auto{background:linear-gradient(135deg,#ffe08a,#8fe14b);color:#3b3355}
#exp .exp-res{list-style:none;padding:0;margin:10px 0;text-align:left;display:block!important}
#exp .exp-end .exp-res li{display:block;border-radius:14px;margin:6px 0}
#exp .exp-dir,#exp .exp-quit{top:calc(96px + env(safe-area-inset-top))}
#exp .exp-feed{top:calc(136px + env(safe-area-inset-top))}
#exp .exp-mute{top:calc(140px + env(safe-area-inset-top))}
#exp .exp-cam{position:absolute;right:calc(10px + env(safe-area-inset-right));top:calc(186px + env(safe-area-inset-top));pointer-events:auto;border:0;border-radius:50%;width:38px;height:38px;background:rgba(255,255,255,.85);font-size:17px;cursor:pointer}
#exp .exp-cams{position:absolute;right:calc(54px + env(safe-area-inset-right));top:calc(186px + env(safe-area-inset-top));display:none;gap:4px;pointer-events:auto;max-width:calc(100vw - 70px);overflow-x:auto;padding:2px;scrollbar-width:none;z-index:4}
#exp .exp-cams.on{display:flex}
#exp .exp-cams button{font:inherit;font-weight:900;font-size:12px;white-space:nowrap;border:2px solid rgba(255,255,255,.95);border-radius:999px;padding:6px 10px;background:rgba(255,255,255,.88);color:#3b3355;cursor:pointer}
#exp .exp-cams button.on{background:linear-gradient(135deg,#c6f27a,#7fd3ff)}
@media (max-width:600px){#exp .exp-feed span{font-size:11.5px}#exp .exp-pack{padding:6px 9px}}
`;

export function createExplore({ game, garden, notify = () => {}, onStart = () => {}, onEnd = () => {}, labOnly = () => false, leaveLab = () => {} }) {
  let UE = null;   // the UI edit mode (ui-edit.js)
  const st0 = document.createElement('style'); st0.textContent = CSS + CSS2 + CSS3 + CSS4; document.head.appendChild(st0);
  const ui = document.createElement('div'); ui.id = 'exp';
  ui.innerHTML = `<canvas class="exp-gl"></canvas>
    <div class="exp-map"><h2>The Lowlands</h2><div class="sub"></div><div class="exp-stage">${MAP_SVG}</div><div class="exp-info exp-glass"></div></div>
    <div class="exp-hud">
      <div class="hb-top">
        <div class="hb-lead"><div class="hb-nm"></div><div class="hb-st"><b>HP</b><div class="exp-bar"><i class="hp"></i></div></div><div class="hb-st"><b>SP</b><div class="exp-bar"><i class="sp"></i></div></div><div class="hb-st"><b>XP</b><div class="exp-bar"><i class="xp"></i></div></div><div class="hb-mini"></div></div>
        <div class="hb-map"></div>
        <div class="hb-roster"></div>
      </div>
      <div class="hb-sub"><div class="exp-dir"></div><button class="hb-hud" type="button" aria-label="Min HUD: hide or show the menus">⤢</button><button class="hb-sv" type="button" aria-label="Save progress">💾</button><button class="hb-more" type="button" aria-label="More">⋯</button><div class="hb-menu"><button class="exp-cam" type="button" aria-label="Sprout view">📷 Views</button><button class="exp-mute" type="button" aria-label="Sprout voices">🔊</button><button class="hb-goal" type="button">🎯 Goal</button><button class="hb-camp" type="button">🏕️ Camp</button><button class="hb-roam" type="button">🧠 Auto roam</button><button class="hb-know" type="button">🧠 What it knows</button><button class="hb-save" type="button">💾 Save</button><button class="hb-new" type="button">↺ New battle</button><button class="hb-edit" type="button">🛠️ Edit UI</button><button class="exp-quit" type="button">🗺️ Map</button></div></div>
      <div class="exp-cams"></div>
      <div class="exp-bubs"></div>
      <div class="exp-stick"><div class="exp-ring"><div class="exp-knob"></div></div></div>
      <div class="exp-feed"></div>
      <div class="hb-panel">
      <div class="hb-m"><button class="exp-home" type="button">☁️ Fly home</button><button class="exp-talk" type="button">💬 Talk</button><button class="exp-auto" type="button"></button></div>
      <button class="hb-min" type="button" aria-label="Hide or show the Sprouts and the bag">«</button>
      <div class="hb-sum"></div>
      <div class="hb-pov"><button type="button" data-pv="l" aria-label="Turn left">◀</button><button type="button" data-pv="in" aria-label="Closer">＋</button><button type="button" data-pv="out" aria-label="Further">－</button><button type="button" data-pv="up" aria-label="Higher or lower">↕</button><button type="button" data-pv="r" aria-label="Turn right">▶</button><button type="button" data-pv="free" aria-label="Unlock from the Sprout and roam the map">🔓</button><button type="button" data-pv="x" aria-label="Back to the normal camera">✖</button></div>
      <div class="hb-free"><button type="button" data-fr="call">📣 Call Sprout here</button><button type="button" data-fr="back">🎯 Back to Sprout</button></div>
      <div class="hb-cross"></div>
      <div class="hb-low">
        <div class="exp-team"></div>
        <div class="exp-pack"><div class="hb-bag"></div><div class="hb-mini2"></div><small><span class="exp-pk">0</span> items</small></div></div>
      <div class="hb-bar">
        <div class="hb-l exp-acts"><button class="exp-pow" type="button"><span class="ic">⚡</span><div class="cd"></div><small></small></button><button class="exp-combo" type="button"><b></b><small></small></button></div>
        <div class="hb-c"><button class="hb-face" type="button" aria-label="Lock the camera on this Sprout"><span></span><em>🎥</em></button><div class="hb-who"><b class="hb-wn"></b><small class="hb-wl"></small></div></div>
        <div class="hb-r"><button class="hb-tacb" type="button" aria-label="Team tactic"><span>🛡️</span><small>TACTIC</small></button><button class="hb-sb" type="button" aria-label="Show or hide the summon cards"><span>☁️</span><small>SUMMON</small></button><button class="exp-atk" type="button" aria-label="Attack"><span class="ic">✨</span><div class="cd"></div><small>TALENT</small></button><div class="exp-tac"><button type="button" data-t="guard" title="Stick together (1)"><b>🛡️</b><small>TOGETHER</small></button><button type="button" data-t="focus" title="Focus the same foe (2)"><b>🎯</b><small>FOCUS</small></button><button type="button" data-t="flank" title="One distracts, the others hit from behind (3)"><b>🎭</b><small>FLANK</small></button><button type="button" data-t="gather" title="Friends gather resources for the camp (4)"><b>🪓</b><small>GATHER</small></button></div></div>
      </div>
      </div>
      <div class="exp-toast"></div>
    </div>
    <div class="exp-npc exp-glass"></div>
    <div class="exp-end exp-glass"></div>`;
  document.body.appendChild(ui);
  const $ = (s) => ui.querySelector(s);
  let canvas = $('canvas.exp-gl'); const mapEl = $('.exp-map'), info = $('.exp-info'), endEl = $('.exp-end'), stick = $('.exp-stick'), knob = $('.exp-knob'), atkBtn = $('.exp-atk'), homeBtn = $('.exp-home'),
    comboBtn = $('.exp-combo'), powBtn = $('.exp-pow'), talkBtn = $('.exp-talk'), npcEl = $('.exp-npc'), teamEl = $('.exp-team'), bubsEl = $('.exp-bubs');
  const esc = (s) => String(s == null ? '' : s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c]);
  const stage = $('.exp-stage');
  for (const k in REGIONS) { const r = REGIONS[k], b = document.createElement('button'); b.className = 'exp-pin'; b.dataset.r = k; b.type = 'button';
    b.style.left = PINS[k][0] + '%'; b.style.top = PINS[k][1] + '%'; b.innerHTML = `<b>${esc(r.name)}${r.dev ? ' · dev' : ''}</b><i><span>${r.icon}</span></i>`; stage.appendChild(b); }

  let renderer = null, scene = null, camera = null, raf = 0, E = null, region = 'meadow', active = false, clips = [], leadSp = null, crew = [];
  const keys = new Set(), joy = { x: 0, y: 0, id: null };
  const S = () => game.state();
  // camera views, like the home base's Sprout views (relative to where the leader faces)
  const CAMS = { follow: { label: '🧭 Follow' }, behind: { label: 'Behind', ang: Math.PI, dist: 5.2, h: 3.0, look: 0.9, ahead: 3 }, backq: { label: 'Back ¾', ang: Math.PI * 0.78, dist: 5, h: 2.8, look: 0.9, ahead: 2 },
    quarter: { label: 'Quarter', ang: Math.PI * 0.25, dist: 4.4, h: 2.2, look: 0.8, ahead: 0.5, turn: 1.5 }, side: { label: 'Side', ang: Math.PI * 0.5, dist: 5, h: 1.9, look: 0.8, ahead: 0.6, turn: 1.5 },
    front: { label: 'Front', ang: 0, dist: 4.2, h: 1.7, look: 0.8, ahead: 0, turn: 1.5 }, close: { label: '👀 Close', ang: Math.PI, dist: 2.1, h: 1.35, look: 0.9, ahead: 4, turn: 4 }, top: { label: '⬇️ Top' }, lock: { label: '🔒 Locked on Sprout', hide: true }, free: { label: '🔓 Free camera', hide: true } };
  const freeAt = { x: 0, z: 0 };   // where the free camera looks once the player unlocks it from the Sprout
  function setFree(on) { if (on === (camMode === 'free')) return; if (on) { if (camMode !== 'lock') camBefore = camMode; camMode = 'free'; if (E) { freeAt.x = lead().pos.x; freeAt.z = lead().pos.z; } if (E && E.auto) setAuto(false); toast('🔓 Free camera: move with the stick', 1500); } else camMode = CAMS[camBefore] && !CAMS[camBefore].hide ? camBefore : 'follow';
    $('.hb-face').classList.toggle('on', camMode === 'free'); $('.hb-pov').classList.remove('on'); $('.hb-free').classList.toggle('on', camMode === 'free'); }
  function callSprout() { if (!E) return; const L = lead(), q = isWorld ? dryNear(freeAt.x, freeAt.z, pathX) : { x: freeAt.x, z: freeAt.z }; E.call = { x: q.x, z: q.z, t: 0 }; toast(`📣 ${L.name} is on the way`, 1200); feed(`📣 ${L.name} heads to the spot you marked`); }
  let lockAng = Math.PI, lockDist = 3.8, lockHi = 0.42, camBefore = 'follow';   // the avatar's camera lock: an orbit round the lead Sprout that the player turns and zooms
  function setLock(on) { if (camMode === 'free') { setFree(false); if (!on) return; } if (on === (camMode === 'lock')) return; if (on) { camBefore = camMode; camMode = 'lock'; lockAng = E ? lead().heading + Math.PI : Math.PI; toast('🎥 Camera locked on ' + (E ? lead().name : 'your Sprout'), 1200); } else { camMode = CAMS[camBefore] && camBefore !== 'lock' ? camBefore : 'follow'; } $('.hb-face').classList.toggle('on', camMode === 'lock'); $('.hb-pov').classList.toggle('on', camMode === 'lock'); }
  let camMode = (() => { try { const v = localStorage.getItem('cg.expCam'); return CAMS[v] && v !== 'lock' ? v : 'follow'; } catch (e) { return 'follow'; } })(), camYaw = Math.PI;

  // ---------------------------------------------------------------- babble: cute syllables, never words
  let AC = null, muted = (() => { try { return localStorage.getItem('cg.babble') === '0'; } catch (e) { return false; } })();
  $('.exp-mute').textContent = muted ? '🔇' : '🔊';
  { const cams = $('.exp-cams'), render = () => { cams.innerHTML = Object.keys(CAMS).filter((k) => !CAMS[k].hide).map((k) => `<button type="button" data-cam="${k}" class="${k === camMode ? 'on' : ''}">${CAMS[k].label}</button>`).join(''); };
    $('.hb-face').addEventListener('click', () => { if (camMode === 'free') setFree(false); else setLock(camMode !== 'lock'); });
    $('.hb-free').addEventListener('click', (e) => { const b = e.target.closest('[data-fr]'); if (!b) return; if (b.dataset.fr === 'call') callSprout(); else setFree(false); });
    $('.hb-pov').addEventListener('click', (e) => { const b = e.target.closest('[data-pv]'); if (!b) return; const k = b.dataset.pv; if (k === 'l') lockAng -= Math.PI / 4; else if (k === 'r') lockAng += Math.PI / 4; else if (k === 'in') lockDist = Math.max(1.8, lockDist - 0.9); else if (k === 'out') lockDist = Math.min(9, lockDist + 0.9); else if (k === 'up') lockHi = lockHi > 1 ? 0.12 : lockHi > 0.3 ? 1.3 : 0.42; else if (k === 'free') setFree(true); else setLock(false); });
    $('.hb-sum').addEventListener('click', (e) => { const t = e.target.closest('[data-st]'); if (t) { sumTab = t.dataset.st; hudT = 0; return; } const b = e.target.closest('[data-sm]'); if (b) summon(b.dataset.sm); });
    if (!UE) UE = createUiEdit({ ui, hud: $('.exp-hud'), toast }); $('.hb-edit').addEventListener('click', () => UE.open(true));
    $('.hb-more').addEventListener('click', () => { $('.hb-sub').classList.toggle('open'); const on = squads.active(); $('.hb-roam').textContent = E && E.roam ? '🧠 Stop roaming' : '🧠 Auto roam'; $('.hb-new').hidden = !on; });
    $('.hb-goal').addEventListener('click', () => { quest.show(); $('.hb-sub').classList.remove('open'); });
    $('.hb-camp').addEventListener('click', () => { camps.open(); $('.hb-sub').classList.remove('open'); });
    $('.hb-roam').addEventListener('click', () => { setRoam(!(E && E.roam)); $('.hb-sub').classList.remove('open'); });
    $('.hb-know').addEventListener('click', () => { showKnow(); $('.hb-sub').classList.remove('open'); });
    $('.hb-save').addEventListener('click', () => { tripSave(true); $('.hb-sub').classList.remove('open'); });
    $('.hb-sv').addEventListener('click', () => tripSave(true));
    const hideSave = () => { if (document.visibilityState === 'hidden') tripSave(false); }; document.addEventListener('visibilitychange', hideSave); window.addEventListener('pagehide', () => tripSave(false));   // an iPhone gives no other warning before it closes the page
    let newArm = 0; $('.hb-new').addEventListener('click', () => { const b = $('.hb-new'); if (Date.now() - newArm > 4000) { newArm = Date.now(); b.textContent = '↺ Tap again to wipe'; setTimeout(() => { b.textContent = '↺ New battle'; }, 4000); return; }
      newArm = 0; b.textContent = '↺ New battle'; squads.resetSave(); $('.hb-sub').classList.remove('open'); toast('↺ Battle progress on this level wiped. It starts fresh next time you come here', 3200); });
    $('.hb-menu').addEventListener('click', (e) => { if (!e.target.closest('.exp-quit')) setTimeout(() => $('.hb-sub').classList.remove('open'), 150); });
    const setHudMin = (on) => { ui.classList.toggle('hud-min', on); $('.hb-hud').classList.toggle('on', on); $('.hb-sub').classList.remove('open'); hudT = 0; try { localStorage.setItem('cg.hudMin', on ? '1' : '0'); } catch (e) {} };
    $('.hb-hud').addEventListener('click', () => { const on = !ui.classList.contains('hud-min'); setHudMin(on); toast(on ? '⤢ Min HUD: tap ⤢ again for the menus' : '⤢ Full menus', 1300); });
    try { if (localStorage.getItem('cg.hudMin') === '1') setHudMin(true); } catch (e) {}
    $('.hb-min').addEventListener('click', () => { const on = $('.hb-panel').classList.toggle('min'); $('.hb-min').textContent = on ? '»' : '«'; hudT = 0; try { localStorage.setItem('cg.hudFold', on ? '1' : '0'); } catch (e) { /* private mode */ } });
    try { if (localStorage.getItem('cg.hudFold') === '1') { $('.hb-panel').classList.add('min'); $('.hb-min').textContent = '»'; } } catch (e) { /* private mode */ }
    $('.hb-sb').addEventListener('click', () => { const on = ui.classList.toggle('sum-on'); $('.hb-sb').classList.toggle('on', on); hudT = 0; });
    $('.exp-cam').addEventListener('click', () => { render(); cams.classList.toggle('on'); });
    cams.addEventListener('click', (e) => { const b = e.target.closest('[data-cam]'); if (!b) return; setCam(b.dataset.cam); render(); setTimeout(() => cams.classList.remove('on'), 700); }); }
  function setCam(k) { if (!CAMS[k]) return; if (camMode === 'free') setFree(false); if (camMode === 'lock') setLock(false); camMode = k; if (E) camYaw = lead().heading; try { localStorage.setItem('cg.expCam', k); } catch (e) {} if (E) toast(`🎥 ${CAMS[k].label.replace(/^[^A-Za-z]+ /, '')} view`, 900); }
  $('.exp-mute').addEventListener('click', () => { muted = !muted; try { localStorage.setItem('cg.babble', muted ? '0' : '1'); } catch (e) {} $('.exp-mute').textContent = muted ? '🔇' : '🔊'; });
  function ac() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; } } if (AC && AC.state === 'suspended') AC.resume().catch(() => {}); return AC; }
  const SYL = { happy: ['ba', 'bu', 'pi', 'mi', 'doo', 'yay'], call: ['pii', 'eep', 'PII', 'pi'], sad: ['mee', 'wuu', 'nn', 'mu'], curious: ['ooh', 'bi', 'ba?', 'mm?'], funny: ['pfft', 'brrr', 'boing', 'blep'],
    shy: ['mi..', 'hm', 'um', 'pi..'], scared: ['eep', 'yip', 'ii', 'wah'], love: ['mwa', 'aww', 'doo', 'nya'], cheer: ['YAY', 'ba-DA', 'woo', 'BOO-ya'], tell: ['bobo', 'ba', 'du', 'mimi', 'ta'] };
  const PITCH = { moss: 255, ember: 318, glow: 272, pearl: 352, frost: 228 }, VMUL = { sun: 1.12, moon: 0.88, thunder: 0.97, rainbow: 1.04, nimbus: 1.06 }, PMUL = { shy: 1.12, scared: 1.08, adventurous: 0.92, curious: 1.0 };
  let lastSound = 0;
  function babble(m, mood = 'happy') {
    const sy = SYL[mood] || SYL.happy, n = 2 + ((Math.random() * 2.5) | 0), parts = []; for (let i = 0; i < n; i++) parts.push(sy[(Math.random() * sy.length) | 0]);
    const text = parts.join('-') + (mood === 'curious' ? '?' : mood === 'sad' || mood === 'shy' ? '…' : '!');
    const c = !muted && ac(); const now = performance.now(); if (!c || now - lastSound < 160) return text; lastSound = now;
    const fam = m.st.pers ? m.st.pers.fam : 'curious', f0 = (PITCH[m.sp.seed] || 280) * (VMUL[m.sp.vita] || 1) * (PMUL[fam] || 1) * 1.6, vol = (fam === 'shy' ? 0.6 : fam === 'adventurous' ? 1 : 0.8) * 0.16;
    let t = c.currentTime + 0.01;
    for (let i = 0; i < n; i++) { const dur = mood === 'call' ? 0.16 : mood === 'funny' ? 0.2 : 0.1 + Math.random() * 0.05;
      const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), bp = c.createBiquadFilter(); o.type = 'triangle'; o2.type = 'sine';
      let a = f0 * (0.9 + Math.random() * 0.25), b = a;
      if (mood === 'happy' || mood === 'cheer' || mood === 'love') b = a * 1.35; else if (mood === 'sad' || mood === 'shy') b = a * 0.75; else if (mood === 'curious') b = i === n - 1 ? a * 1.6 : a * 1.1; else if (mood === 'call') { a *= 1.3; b = a * 1.25; } else if (mood === 'funny') { a *= i % 2 ? 0.45 : 1.2; b = a * (i % 2 ? 2.2 : 0.5); }
      o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(Math.max(60, b), t + dur); o2.frequency.setValueAtTime(a * 2, t); o2.frequency.exponentialRampToValueAtTime(Math.max(60, b * 2), t + dur);
      bp.type = 'bandpass'; bp.frequency.value = 900 + Math.random() * 1500; bp.Q.value = 1.2;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      if (mood === 'scared') { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 22; lg.gain.value = vol * 0.6; l.connect(lg); lg.connect(g.gain); l.start(t); l.stop(t + dur); }
      o.connect(bp); o2.connect(bp); bp.connect(g); g.connect(c.destination); o.start(t); o2.start(t); o.stop(t + dur + 0.02); o2.stop(t + dur + 0.02);
      t += dur * (mood === 'call' ? 1.05 : 0.85); }
    return text;
  }
  // a Sprout "says" something: babble bubble + emotion over its head, and a line for the player in the feed
  function say(m, mood, emoji, line, opts = {}) {
    if (!m || m.out) return; const txt = babble(m, mood); m.emo = emoji; m.emoT = 3;
    let b = m.bub; if (!b) { b = m.bub = document.createElement('div'); b.className = 'exp-bub'; bubsEl.appendChild(b); }
    b.innerHTML = `<i>${emoji}</i> ${esc(txt)}`; b.style.opacity = '1'; m.bubT = opts.long ? 3 : 2.2;
    if (line) feed(line, opts.cls);
  }

  // ---------------------------------------------------------------- open / map / team
  function canGo(s) { const stt = game.statsOf(s); if (!stt) return 'Still growing.';
    if (stt.health < maxHealth(stt) * 0.3) return `${s.name} is too hurt to explore. Let it rest and eat first.`;
    if (stt.energy < 20) return `${s.name} is too tired. Let it nap first.`;
    return ''; }
  /** the Sprout left roaming carried on while the game was closed: work out what it did, save it, and show a short report */
  function awayCheck() { try { const St = S(), a = St && St.away; if (!a || (E && E.phase)) return null; const sp = garden.list.find((x) => x.key === a.key); if (!sp) return null; const st = game.statsOf(sp); ensureEco(st);
      const r = awayRun(St, st, { now: Date.now(), grid: !!(REGIONS[a.region] && REGIONS[a.region].grid), addCoins, bagAdd, maxHealth }); if (!r) return null; game.save(); game.render && game.render(true);
      const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])), h = Math.floor(r.mins / 60), mm = r.mins % 60, place = (REGIONS[r.region] && REGIONS[r.region].name) || 'the Lowlands';
      const d = document.createElement('div'); d.className = 'cg-away'; d.style.cssText = 'position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;background:rgba(10,8,20,.55);font:600 14px/1.45 Nunito,system-ui,sans-serif';
      d.innerHTML = `<div style="width:min(400px,88vw);background:#221f33;color:#fff;border:1.5px solid rgba(255,255,255,.3);border-radius:18px;padding:16px 18px"><h3 style="margin:0 0 8px;font-size:18px">🧠 While you were away</h3>
        <p style="margin:6px 0">${esc(r.name)} kept roaming ${esc(place)} for ${h ? h + ' h ' : ''}${mm} min${r.capped ? ' (8 hours is the most that counts)' : ''}.</p>
        <p style="margin:6px 0">⚔️ ${r.fights} fight${r.fights === 1 ? '' : 's'}: won ${r.wins}, backed off from ${r.fled}. Rested ${r.rests} time${r.rests === 1 ? '' : 's'}.</p>
        <p style="margin:6px 0">🪙 ${r.coins} coins · 🥬 found ${r.food} food, ate ${r.ate}${r.kept ? ', bag was full for ' + r.kept : ''}</p>
        ${r.twig || r.rock ? `<p style="margin:6px 0">🪵 ${r.twig} twigs · 🪨 ${r.rock} rocks${r.camps ? ` · 🏕️ built ${r.camps} camp${r.camps === 1 ? '' : 's'}` : ''}</p>` : ''}
        <p style="margin:6px 0;opacity:.8">It is still roaming. Steer it yourself on a trip to call it back.</p>
        <div style="display:flex;gap:8px;margin-top:12px"><button type="button" data-k="ok" style="flex:1;font:inherit;font-weight:900;border:0;border-radius:999px;padding:10px;background:#7ed957;color:#17301a">Nice!</button><button type="button" data-k="home" style="flex:1;font:inherit;font-weight:900;border:1.5px solid rgba(255,255,255,.4);border-radius:999px;padding:10px;background:none;color:#fff">Call it home</button></div></div>`;
      d.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (!b) return; if (b.dataset.k === 'home') { delete S().away; game.save(); } d.remove(); }); document.body.appendChild(d); return r; } catch (er) { console.error('explore away', er); return null; } }
  // ---- the trip itself is saved (place, where everyone stands, experience and coins earned so far), so closing the game mid-trip loses nothing
  function tripSave(loud) { if (!E || E.phase !== 'play' || !E.team.length) { if (loud) { game.save(); toast('💾 Saved', 1400); } return false; } const St = S(), L = lead();
    St.trip = { v: 1, region, at: Date.now(), t: Math.round(E.t), exp: Math.round(E.exp || 0), kills: E.kills | 0, lead: L.key, roam: !!E.roam, crew: E.team.map((m) => ({ k: m.key, x: +m.pos.x.toFixed(1), z: +m.pos.z.toFixed(1), c: m.coinsTrip | 0 })) };
    if (squads.active()) squads.saveNow(false); game.save(); E.tripAt = Date.now(); const b = $('.hb-sv'); if (b) { b.classList.add('ok'); clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('ok'), 1500); }
    if (loud) toast('💾 Saved. You can close the game and carry on from here later', 2400); return true; }
  function tripRestore() { const T = S().trip; if (!T || !E || T.region !== region) return false; let n = 0;
    for (const c of T.crew || []) { const m = E.team.find((o) => o.key === c.k); if (!m) continue; if (!m.out && !blocked(c.x, c.z, 0.2)) { m.pos.x = c.x; m.pos.z = c.z; m.pos.y = height(c.x, c.z); m.vel.set(0, 0, 0); } m.coinsTrip = c.c | 0; n++; }
    if (!n) return false; E.exp = T.exp || 0; E.kills = T.kills | 0; E.t = Math.max(E.t, T.t || 0); const li = E.team.findIndex((o) => o.key === T.lead && !o.out); if (li > 0) E.lead = li;
    feed(`💾 Trip resumed where you left off: ${Math.round(E.exp)} experience so far, ${E.kills} foes beaten`, 'grow'); toast('💾 Trip resumed where you left off', 2400); if (T.roam) setTimeout(() => setRoam(true), 600); return true; }
  function tripCheck() { try { const T = S().trip; if (!T || active || document.querySelector('.cg-trip') || !REGIONS[T.region]) return null; const sp = garden.list.find((x) => x.key === T.lead && x.ready) || garden.list.find((x) => x.ready && (T.crew || []).some((c) => c.k === x.key)); if (!sp) return null;
      const mins = Math.max(0, Math.round((Date.now() - T.at) / 60000)), ago = mins < 1 ? 'just now' : mins < 90 ? `${mins} min ago` : `${Math.round(mins / 60)} hours ago`, R = REGIONS[T.region];
      const d = document.createElement('div'); d.className = 'cg-away cg-trip'; d.style.cssText = 'position:fixed;inset:0;z-index:8990;display:flex;align-items:center;justify-content:center;background:rgba(10,8,20,.55);font:600 14px/1.45 Nunito,system-ui,sans-serif';
      d.innerHTML = `<div style="max-width:330px;margin:16px;padding:16px 18px;border-radius:18px;background:#221f33;color:#fff;box-shadow:0 12px 40px rgba(0,0,0,.5)"><h3 style="margin:0 0 6px;font-size:17px">💾 Saved trip</h3>
        <p style="margin:6px 0">${esc(sp.name)} is still out in ${R.icon} ${esc(R.name)} (saved ${ago}).</p><p style="margin:6px 0">${T.exp} experience and ${T.kills} foes beaten so far. Camps, supplies and the goal are kept too.</p>
        <div style="display:flex;gap:8px;margin-top:12px"><button type="button" data-k="go" style="flex:1;font:inherit;font-weight:900;border:0;border-radius:999px;padding:10px;background:#7ed957;color:#17301a">Continue trip</button><button type="button" data-k="no" style="flex:1;font:inherit;font-weight:900;border:1.5px solid rgba(255,255,255,.4);border-radius:999px;padding:10px;background:none;color:#fff">Not now</button></div>
        <p style="margin:8px 0 0;opacity:.7;font-size:12px">"Not now" keeps the save. It resumes when you go back to ${esc(R.name)}.</p></div>`;
      d.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (!b) return; d.remove(); if (b.dataset.k === 'go') tripResume(); }); document.body.appendChild(d); return T; } catch (er) { console.error('explore trip', er); return null; } }
  function tripResume() { const T = S().trip; if (!T) return false; const sp = garden.list.find((x) => x.key === T.lead && x.ready) || garden.list.find((x) => x.ready && (T.crew || []).some((c) => c.k === x.key)); if (!sp || !open(sp, T.region)) return false;
    const more = (T.crew || []).map((c) => garden.list.find((x) => x.key === c.k && x.ready)).filter((x) => x && x !== sp); crew = [sp, ...more].slice(0, 3); selectRegion(region); if (region !== T.region) return false; ac(); start(region, false); return true; }
  function open(s, startRegion) { closeRunReport(); awayCheck();
    if (active) return false; leadSp = s || garden.list.find((x) => x.ready); if (!leadSp || !leadSp.ready) { notify('Plant a Sprout first.', 'Explorers need a grown Sprout.'); return false; }
    active = true; document.body.classList.add('exp-on'); ui.classList.remove('play'); mapEl.style.display = 'block'; endEl.classList.remove('on'); npcEl.classList.remove('on'); canvas.style.display = 'none';
    crew = [leadSp, ...garden.list.filter((x) => x !== leadSp && x.ready && !canGo(x))].slice(0, 3);
    if (startRegion && REGIONS[startRegion]) region = startRegion;
    const lab = labOnly(); if (lab && region !== 'gridtest' && region !== 'jawhall') region = 'battlelab';   // the Battle Lab is its own level: only its pin, no island to go back to
    ui.classList.toggle('lab-only', lab); stage.querySelectorAll('.exp-pin').forEach((b) => { b.style.display = lab && b.dataset.r !== 'battlelab' && b.dataset.r !== 'gridtest' && b.dataset.r !== 'jawhall' ? 'none' : ''; });
    $('.exp-map h2').textContent = lab ? '🧪 Battle Lab' : 'The Lowlands';
    selectRegion(region); onStart(); return true;
  }
  function selectRegion(k) {
    region = k; const r = REGIONS[k], why = canGo(leadSp);
    stage.querySelectorAll('.exp-pin').forEach((b) => b.classList.toggle('sel', b.dataset.r === k));
    const lv = Math.max(...crew.map((x) => game.statsOf(x).level));
    const chips = garden.list.filter((x) => x.ready).map((x) => { const on = crew.includes(x), bad = canGo(x), P = persLabel(game.statsOf(x));
      return `<button class="exp-chip${on ? ' on' : ''}" data-k="${esc(x.key)}" ${bad && !on ? 'disabled title="' + esc(bad) + '"' : ''}>${on ? '✓ ' : ''}${esc(x.name)} <small>${P.emoji}${x === leadSp ? ' · leader' : ''}</small></button>`; }).join('');
    $('.exp-map .sub').textContent = crew.length > 1 ? `${crew.map((x) => x.name).join(', ')} are going together.` : (labOnly() ? `${leadSp.name} leads the squad. Dev level.` : `${leadSp.name} is ready to leave the cloud island. Where to?`);
    info.innerHTML = `<h3>${r.icon} ${esc(r.name)} <span class="exp-stars">${'★'.repeat(r.danger)}${'☆'.repeat(4 - r.danger)}</span></h3><p>${esc(r.blurb)}</p>
      ${r.rts ? `<p class="lore">🖤 ${LORE.rots}</p><details class="lore-more"><summary>📜 The story of Elodoria</summary>${LORE.story.map((t) => `<p>${t}</p>`).join('')}</details>` : ""}<p>Foes: ${[...new Set(r.foes)].map((f) => FOES[f].name).join(', ')} · ${r.npc.icon} ${esc(r.npc.name)} lives here · suggested level ${r.lv}+</p>
      <div class="exp-chips">${chips}</div>
      ${why ? `<p class="exp-warn">${esc(why)}</p>` : lv < r.lv ? `<p class="exp-warn">Your team is level ${lv}. This will be tough!</p>` : ''}
      <div class="row">${labOnly() ? '<button class="exp-btn" data-a="leave">🏝️ Island levels</button>' : '<button class="exp-btn" data-a="close">Stay home</button>'}<button class="exp-btn go" data-a="go" ${why ? 'disabled' : ''}>🍃 Glide down${crew.length > 1 ? ' together' : ''}</button></div>
      <div class="row"><button class="exp-btn auto" data-a="auto" ${why ? 'disabled' : ''}>🌿 Let ${crew.length > 1 ? 'them' : esc(crew[0] ? crew[0].name : 'it')} explore on ${crew.length > 1 ? 'their' : 'its'} own</button></div>`;
  }
  stage.addEventListener('click', (e) => { const b = e.target.closest('.exp-pin'); if (b) selectRegion(b.dataset.r); });
  info.addEventListener('click', (e) => { const b = e.target.closest('[data-a],[data-k]'); if (!b || b.disabled) return;
    if (b.dataset.k) { const x = garden.list.find((y) => y.key === b.dataset.k); if (!x) return; if (crew.includes(x)) { if (crew.length > 1) { crew = crew.filter((y) => y !== x); if (x === leadSp) leadSp = crew[0]; } } else if (crew.length < 3) crew.push(x); else notify('Up to 3 Sprouts can go together.'); selectRegion(region); return; }
    if (b.dataset.a === 'leave') leaveLab(); else if (b.dataset.a === 'close') close(); else if (b.dataset.a === 'go') { ac(); start(region); } else if (b.dataset.a === 'auto') { ac(); start(region, true); } });
  function close() { stopLoop(); active = false; document.body.classList.remove('exp-on'); ui.classList.remove('play'); npcEl.classList.remove('on'); bubsEl.innerHTML = ''; disposeScene(); releaseRenderer(); onEnd(); }
  // the Lowlands get their own full-screen WebGL context: give it back when the trip ends, so only the island's stays in memory
  function releaseRenderer() { if (!renderer) return; removeEventListener('resize', size); try { renderer.dispose(); renderer.forceContextLoss(); } catch (e) {} renderer = null;
    const c2 = canvas.cloneNode(false); c2.style.display = 'none'; canvas.replaceWith(c2); canvas = c2; }

  // ---------------------------------------------------------------- the world
  function ensureRenderer() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    addEventListener('resize', size);
  }
  function size() { if (!renderer) return; const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.6)); renderer.setSize(w, h, false); if (camera) { camera.aspect = w / h; camera.fov = w < h ? 58 : 45; camera.updateProjectionMatrix(); } }
  function disposeScene() { if (!scene) return; if (E && E.team) for (const m of E.team) { m.mixer.stopAllAction(); if (m.model.parent) m.model.parent.remove(m.model); }   // the Sprout copies share materials with the real ones: keep them
    scene.traverse((n) => { if (n.geometry) n.geometry.dispose(); const ms = n.material ? (Array.isArray(n.material) ? n.material : [n.material]) : []; for (const m of ms) { if (m.map) m.map.dispose(); m.dispose(); } }); scene = null; E = null; }

  const NAV_DEV = /[?&]nav=1/.test(location.search);
  let HOUSE = null, HL = null, HB = null;   // the Blue House on battle maps: plan, walking, built meshes
  let GL = null, WORLD = null, isWorld = false, fogTo = null, fogFar = 62;   // the sectioned Battle Lab world (ui/world.js)
  function height(x, z) { const h = isWorld ? worldHeight(x, z, pathX) : baseHeight(x, z); return HOUSE ? HOUSE.groundAt(x, z, h) : h; }
  function baseHeight(x, z) {
    if (GRIDON) return GL && GL.heightAt ? GL.heightAt(x, z) : 0;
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
    if (camMode === 'free' || camMode === 'lock') setLock(false);   // every trip starts on the Sprout
    loadArt();
    disposeScene(); const R = REGIONS[k], P = R.pal, rnd = rng(k.length * 977 + 13); WORLD = null; isWorld = !!R.world; GRIDON = !!R.grid; GRID = R.hall ? HALL : GRID0; GL = null; LEN = isWorld ? WORLD_LEN : GRIDON ? GRID.LEN : 92; fogTo = null; fogFar = 62; const CL = !isWorld && !GRIDON;   // CL: the classic one-piece map
    scene = new THREE.Scene();
    HOUSE = null; HL = null; HB = null;
    if (R.battle && !R.grid) { const hz = isWorld ? -40 : -16; HOUSE = createBlueHouse({ scene, x: pathX(hz) + (isWorld ? 9 : 7.2), z: hz, rot: -Math.PI / 2, baseHeight: (x, z) => (isWorld ? worldHeight(x, z, pathX) : baseHeight(x, z)) }); }
    // sky gradient + fog
    { const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, P.sky[0]); gr.addColorStop(1, P.sky[1]); g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t; }
    scene.fog = new THREE.Fog(P.fog, 22, 62);
    camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200); size();
    const hemi = new THREE.HemisphereLight(R.grid ? '#f2f4f8' : R.cold ? '#eef4ff' : '#fffbe8', R.grid ? '#85878d' : R.cold ? '#a9b8c9' : '#6f8f4a', R.hall ? 1.5 : R.grid ? 1.0 : 0.85); scene.add(hemi);
    const sun = new THREE.DirectionalLight(R.grid ? '#ffffff' : '#fff2d8', R.grid ? 1.7 : 2.1); sun.position.set(-8, 16, 6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    const sc = sun.shadow.camera; sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 50; sun.shadow.bias = -0.0008; scene.add(sun, sun.target);
    // ground: one heightfield with vertex colours (grass shades, the stone path, snow, river bed)
    const W = 64, D = LEN + 30, gx = CL ? 128 : 1, gz = CL ? 240 : 1, geo = new THREE.PlaneGeometry(W, D, gx, gz); geo.rotateX(-Math.PI / 2); geo.translate(0, 0, -LEN / 2);
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), cg = P.grass.map((c) => new THREE.Color(c)), cp = new THREE.Color(P.path), tmp = new THREE.Color(), dark = new THREE.Color('#2e4a2a'), sand = new THREE.Color('#d8c48c'), bed = new THREE.Color('#5d8fa3');
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i); let y = height(x, z); if (HOUSE && HOUSE.inPlaza(x, z, -0.3)) y -= 0.15;   // tuck the grass under the cobbles
      const n = vnoise(x * 0.35, z * 0.35), n2 = vnoise(x * 1.3 + 4, z * 1.3); tmp.copy(cg[Math.floor(n * cg.length) % cg.length]).lerp(cg[(Math.floor(n * cg.length) + 1) % cg.length], n2);
      const d = Math.abs(x - pathX(z)), pw = 1.25 + 0.35 * vnoise(z * 0.3, 2), edge = smooth(pw + 0.35, pw - 0.15, d);
      // the path: flat sandy stones with darker grout
      if (edge > 0) { const stone = 0.85 + 0.15 * Math.sign(Math.sin(x * 4.1 + Math.sin(z * 3.3) * 1.5) * Math.sin(z * 3.7)); tmp.lerp(cp.clone().multiplyScalar(stone), edge); }
      if (!R.cold) tmp.lerp(dark, smooth(13, 26, d) * 0.45);   // the forest floor is shady
      if (R.water) { const rz = Math.abs(z - riverZ() - Math.sin(x * 0.2) * 1.5); if (rz < 4) tmp.lerp(sand, smooth(4, 2.6, rz)); if (rz < 2.6) { tmp.lerp(bed, smooth(2.6, 1.6, rz)); y -= smooth(2.6, 1.2, rz) * 0.6; } }
      pos.setY(i, y); col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })); ground.receiveShadow = true; if (CL) scene.add(ground);
    if (R.water) { const wg = new THREE.PlaneGeometry(W, 5.2, 64, 4); wg.rotateX(-Math.PI / 2); const wp = wg.attributes.position; for (let i = 0; i < wp.count; i++) wp.setZ(i, wp.getZ(i) + riverZ() + Math.sin(wp.getX(i) * 0.2) * 1.5);
      const water = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: '#69b9e0', roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82 })); water.position.y = -0.38; water.name = 'river'; scene.add(water);
      // stepping stones across
      const sg = new THREE.CylinderGeometry(0.55, 0.65, 0.4, 9), sm = new THREE.MeshStandardMaterial({ color: P.rock, roughness: 0.9, flatShading: true });
      for (let i = -2; i <= 2; i++) { const z = riverZ() + i * 1.05, x = pathX(z) + Math.sin(i) * 0.4, s = new THREE.Mesh(sg, sm); s.position.set(x, -0.28, z + Math.sin(x * 0.2) * 1.5); s.rotation.y = i; s.castShadow = s.receiveShadow = true; scene.add(s); } }
    // instanced scenery
    const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S3 = new THREE.Vector3(), E3 = new THREE.Euler();
    const inst = (geo2, mat, list, shadow = true) => { if (!list.length) return null; const im = new THREE.InstancedMesh(geo2, mat, list.length); list.forEach((t, i) => { Q.setFromEuler(E3.set(t.rx || 0, t.ry || 0, t.rz || 0)); M4.compose(V.set(t.x, t.y, t.z), Q, S3.set(t.sx, t.sy ?? t.sx, t.sz ?? t.sx)); im.setMatrixAt(i, M4); if (t.c) im.setColorAt(i, t.c); });
      im.castShadow = shadow; im.receiveShadow = true; scene.add(im); return im; };
    const colliders = [];
    if (GRIDON) { GL = (R.hall ? createJawHall : createGridLevel)({ scene, colliders }); ground.geometry.dispose(); ground.material.dispose(); }
    if (HOUSE) { HB = HOUSE.build(); HL = houseLevel(HOUSE, HB); colliders.push(...HL.colliders);
      if (NAV_DEV) {   // dev only (?nav=1): the collision wireframe and the nav mesh cells built from it
        HB.dbg.visible = true; const cells = HL.navCells(), geo = new THREE.PlaneGeometry(HL.CS * 0.8, HL.CS * 0.8); geo.rotateX(-Math.PI / 2);
        const im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthWrite: false }), cells.length), M4 = new THREE.Matrix4(), C0 = new THREE.Color('#39ff5a'), C1 = new THREE.Color('#4cc9ff');
        cells.forEach((c, i) => { M4.makeTranslation(c.x, c.L ? HL.upperYAt(c.x, c.z) + 0.06 : height(c.x, c.z) + 0.1, c.z); im.setMatrixAt(i, M4); im.setColorAt(i, c.L ? C1 : C0); }); im.renderOrder = 5; scene.add(im); } }
    const LZ = -LEN * 0.55, LS = (k.length % 2) ? 1 : -1, LEDGE = { x: pathX(LZ) + LS * (GRIDON ? 30 : 9.5), z: LZ, side: LS };
    // trees: everywhere off the corridor, a few inside it
    const trunks = [], crowns = [], cones = [], caps = [];
    const leaf = P.leaf.map((c) => new THREE.Color(c));
    for (let i = 0; i < (CL ? 520 : 0); i++) { const z = 12 - rnd() * (LEN + 22), side = rnd() < 0.5 ? -1 : 1, d = 8.5 + Math.pow(rnd(), 0.6) * 22, x = pathX(z) + side * d; if (Math.abs(x) > 31) continue; if (Math.hypot(x - LEDGE.x, z - LEDGE.z) < 6) continue;
      if (z < -LEN + 4 && Math.abs(x - pathX(z)) < 10) continue; if (R.rts && z > -30 && z < 6 && d < 14) continue; if (HOUSE && HOUSE.inPlaza(x, z, 3)) continue; const y = height(x, z), s = 0.8 + rnd() * 0.9;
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
    const outcrop = (cx, cz, n, sz, coll = true) => { for (let i = 0; i < n; i++) { const x = cx + (rnd() - 0.5) * sz * 2, z = cz + (rnd() - 0.5) * sz * 2, s = 0.5 + rnd() * 1.1 * (sz / 2.2); if (HOUSE && HOUSE.inPlaza(x, z, 2)) continue;
      rocks.push({ x, y: height(x, z) + s * 0.35, z, sx: s * (1 + rnd() * 0.4), sy: s * (0.8 + rnd() * 0.8), sz: s, rx: rnd(), ry: rnd() * 6, c: rc.clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.1) }); if (coll) colliders.push({ x, z, r: s * 0.95 }); } };
    for (let z = R.rts ? -28 : -8; CL && z > -LEN + 8; z -= 11 + rnd() * 6) { const side = rnd() < 0.5 ? -1 : 1; outcrop(pathX(z) + side * (5 + rnd() * 4), z, 4 + ((rnd() * 4) | 0), 1.8 + rnd()); }
    if (!R.rts && CL) outcrop(pathX(-30) + 2.5, -30, 6, 1.1);
    // the cave: a big rock face with a doorway at the end of the path
    const cz = -LEN + 2, cx = pathX(cz); for (let i = 0; i < (CL ? 14 : 0); i++) { const a = (i / 13 - 0.5) * 2.6, x = cx + Math.sin(a) * 4.2, z = cz - 1.5 - Math.cos(a) * 1.6 + (rnd() - 0.5), s = 1.3 + rnd() * 1.4; rocks.push({ x, y: height(x, z) + s * 0.6 + (Math.abs(a) < 0.5 ? 1.6 : 0.4), z, sx: s * 1.2, sy: s * 1.5, sz: s, ry: rnd() * 6, rx: rnd(), c: rc.clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.08) }); }
    inst(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.92, flatShading: true }), rocks);
    { const door = new THREE.Group(), y0 = height(cx, cz - 1.2); const arch = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.22, 8, 16, Math.PI), new THREE.MeshStandardMaterial({ color: '#8a5a2e', roughness: 0.8 }));
      arch.position.y = 1.3; const hole = new THREE.Mesh(new THREE.CircleGeometry(1.05, 20, 0, Math.PI), new THREE.MeshBasicMaterial({ color: '#1a120c' })); hole.position.set(0, 1.3, -0.02);
      const low = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.3), new THREE.MeshBasicMaterial({ color: '#1a120c' })); low.position.set(0, 0.65, -0.02);
      const glow = new THREE.PointLight('#ffb35c', 6, 6, 2); glow.position.set(0, 1, 0.5);
      door.add(arch, hole, low, glow); door.position.set(cx, y0, cz - 1.0); if (CL) scene.add(door);
      for (let i = 0; i < (CL ? 3 : 0); i++) { const st2 = new THREE.Mesh(new THREE.BoxGeometry(2.2 - i * 0.2, 0.18, 0.6), new THREE.MeshStandardMaterial({ color: P.path, roughness: 0.9 })); st2.position.set(cx, y0 + 0.09 + i * 0.18, cz + 0.6 - i * 0.5); st2.receiveShadow = true; scene.add(st2); } }
    // the stone path: irregular flagstones laid along the winding path (like the clearing)
    { const slabs = [], pc = new THREE.Color(P.path);
      for (let z = CL ? 5 : -1e9; z > -LEN + 1; z -= 0.42) { const cx0 = pathX(z), w = 1.15 + 0.3 * vnoise(z * 0.3, 2);
        for (let j = -2; j <= 2; j++) { if (rnd() < 0.12) continue; const x = cx0 + j * w * 0.42 + (rnd() - 0.5) * 0.18, zz = z + (rnd() - 0.5) * 0.15, s2 = 0.2 + rnd() * 0.07; if (HOUSE && HOUSE.inPlaza(x, zz, 0.2)) continue;
          slabs.push({ x, y: height(x, zz) + 0.03, z: zz, sx: s2 * (1 + rnd() * 0.5), sy: 0.05, sz: s2, ry: rnd() * 6, c: pc.clone().offsetHSL((rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.12) }); } }
      inst(new THREE.CylinderGeometry(1, 0.95, 1, 6), new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), slabs, false); }
    // flowers + grass tufts on the meadow
    const flowers = [], fcols = P.flower.map((c) => new THREE.Color(c)), tufts = [];
    for (let i = 0; i < (CL ? 70 : 0); i++) { const z = -rnd() * (LEN - 6), x = pathX(z) + (rnd() - 0.5) * 20; if (Math.abs(x - pathX(z)) < 2) continue; const c = fcols[(rnd() * fcols.length) | 0];
      for (let j = 0; j < 9; j++) { const fx = x + (rnd() - 0.5) * 1.6, fz = z + (rnd() - 0.5) * 1.6; if (HOUSE && HOUSE.inPlaza(fx, fz, 0.6)) continue; flowers.push({ x: fx, y: height(fx, fz) + 0.12, z: fz, sx: 0.09 + rnd() * 0.05, c }); } }
    for (let i = 0; i < (CL ? 900 : 0); i++) { const z = 4 - rnd() * (LEN + 4), x = pathX(z) + (rnd() - 0.5) * 24; if (Math.abs(x - pathX(z)) < 1.8 || (HOUSE && HOUSE.inPlaza(x, z, 0.6))) continue; tufts.push({ x, y: height(x, z) + 0.1, z, sx: 0.12 + rnd() * 0.1, sy: 0.25 + rnd() * 0.25, ry: rnd() * 6, c: cg[(rnd() * cg.length) | 0].clone().multiplyScalar(0.8) }); }
    inst(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ roughness: 0.6 }), flowers, false);
    inst(new THREE.ConeGeometry(1, 1, 4), new THREE.MeshStandardMaterial({ roughness: 1 }), tufts, false);
    // mist: soft sprites drifting over the forest edge
    const mistTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 62); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); return t; })();
    const mists = []; for (let i = 0; i < (GRIDON ? 0 : 26); i++) { const z = 8 - rnd() * (LEN + 10), side = rnd() < 0.5 ? -1 : 1, x = pathX(z) + side * (9 + rnd() * 10); const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: mistTex, transparent: true, opacity: 0.35 + rnd() * 0.25, depthWrite: false, fog: false }));
      m.position.set(x, height(x, z) + 2 + rnd() * 3, z); m.scale.setScalar(7 + rnd() * 8); m.userData.v = (rnd() - 0.5) * 0.5; scene.add(m); mists.push(m); }
    // the Cloud Lift: a soft beam and a cloud where the Sprout landed
    const lift = new THREE.Group(); { const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 30, 24, 1, true), new THREE.MeshBasicMaterial({ color: '#dff4ff', transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, fog: false }));
      beam.position.y = 15; const ring = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.08, 8, 40), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.15;
      const cloud = new THREE.Group(); for (let i = 0; i < 7; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#dfefff', emissiveIntensity: 0.25 })); b.position.set((i - 3) * 0.75, Math.sin(i) * 0.25, (i % 2) * 0.5); b.scale.setScalar(0.7 + (i % 3) * 0.25); cloud.add(b); }
      cloud.position.y = 9; lift.add(beam, ring, cloud); lift.userData = { ring, cloud }; lift.position.set(LIFT.x, height(LIFT.x, LIFT.z), LIFT.z); scene.add(lift); }
    E = { R, P, rnd, colliders, mists, lift, sun, team: [], lead: 0, geodes: [], foes: [], loot: [], fx: [], t: 0, kills: 0, chest: null, elder: null, phase: 'descend', dT: 0, near: false, done: false, cold: R.cold ? 1 : 0, comboCd: 0, help: null, npc: null, veil: 0, ledge: null, ride: null, ledgeAt: GRIDON ? null : LEDGE, nums: [], heavy: [], tactic: 'guard', decoy: null, focus: null, decoyT: 0 };
    if (isWorld) {   // the world is built in sections around the leader; section 0 (and the Blue House in it) comes first
      WORLD = createWorld({ scene, pathX, height, rng, colliders, inPlaza: (x, z, r) => !!(HOUSE && HOUSE.inPlaza(x, z, r)),
        onEnter: (Sx, i, first) => { fogTo = new THREE.Color(Sx.fog); fogFar = Sx.far; if (!first) { toast(`${Sx.icon} ${Sx.name}`, 2200); feed(`${Sx.icon} Entering ${Sx.name}`, 'grow'); } },
        onLoad: (id, on) => { if (id !== 'village' || !HB) return; if (on) { if (!HB.group.parent) scene.add(HB.group); } else if (HB.group.parent) { scene.remove(HB.group); const c = collectAssets([HB.group]); for (const t of c.tex) t.dispose(); for (const g2 of c.geo) g2.dispose(); } } });
      WORLD.update(LIFT.x, LIFT.z, 0); }
    // foes and forage along the path: more and stronger the deeper you go
    const n = R.battle ? 0 : 7 + R.danger * 3;
    for (let i = 0; i < n; i++) { const t = (i + 0.6 + rnd() * 0.6) / (n + 0.8), z = (R.rts ? -30 : -10) - t * (LEN - (R.rts ? 44 : 24)), x = pathX(z) + (rnd() - 0.5) * 10, type = R.foes[(rnd() * R.foes.length) | 0]; spawnFoe(type, x, z, 1 + t * 0.6 + (R.danger - 1) * 0.25); }
    if (R.swarm && GL) { E.packs = []; GRID.swarms.forEach(([px, pz, n], pi) => { const P = { n, tgt: null, until: 0, x: px, z: pz }; E.packs.push(P); for (let i = 0; i < n; i++) { const a = i / n * 6.28, f = spawnFoe('swarm', px + Math.cos(a) * 1.1, pz + Math.sin(a) * 1.1, 1); f.pack = P; f.pi = pi; } }); }
    // the Elder guards the chest by the cave
    { const z = -LEN + 6, x = pathX(z); E.elder = spawnFoe(R.elder, x, z, 2.2 + R.danger * 0.35, true); }
    const nl = (16 + R.danger * 3) * (isWorld ? 3 : 1); for (let i = 0; i < nl; i++) { let t = rnd(), z = -4 - t * (LEN - 12), x = pathX(z) + (rnd() - 0.5) * 16; if (isWorld && i % 2) { const q = randLand(rnd, pathX); x = q.x; z = q.z; t = clamp(-z / LEN, 0, 1); } if (blocked(x, z, 0.5)) continue; spawnLoot(rollLoot(t), x, z); }
    { const z = -LEN + 4, x = pathX(z) + 1.6; const chest = new THREE.Group(); const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.75), new THREE.MeshStandardMaterial({ color: '#9a6538', roughness: 0.7 }));
      box.position.y = 0.35; const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.375, 0.375, 1.1, 14, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: '#b07a45', roughness: 0.6 })); lid.rotation.z = Math.PI / 2; lid.position.y = 0.7;
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.12, 0.79), new THREE.MeshStandardMaterial({ color: '#ffd24d', metalness: 0.6, roughness: 0.3 })); band.position.y = 0.55;
      chest.add(box, lid, band); chest.traverse((m) => { m.castShadow = true; }); chest.position.set(x, height(x, z), z); chest.rotation.y = 0.3; scene.add(chest); E.chest = { obj: chest, lid, open: false, x, z }; colliders.push({ x, z, r: 0.7 }); }
    E.team = crew.map((sp, i) => makeMember(sp, i)); makeNpc(); makeLedge(); spawnGeodes(); spawnHeavy(); spawnQuestItems(); rts.setup(); squads.setup(); camps.setup(); quest.setup();
    // what the trip report compares against at the end
    E.stat = { dmg: 0, crits: 0, combos: 0, killsBy: {}, depth: 0 };
    E.snap = { bags: Object.fromEntries(E.team.map((m) => [m.key, bagMap(m.st)])), quests: JSON.stringify((S().quests || {})[R.npc.id] || {}), stock: rts.active() ? { ...rts.state().stock } : null }; setTactic(R.rts && E.team.length > 1 ? 'gather' : 'guard', true);
  }
  function blocked(x, z, r = 0.4) { if (isWorld && !walkable(x, z, pathX, r)) return true; if (HOUSE && HOUSE.inPlaza(x, z, r + 0.5)) return true; for (const c of E.colliders) if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + r) ** 2) return true; return false; }


  // ---------------------------------------------------------------- foes
  function spawnFoe(type, x, z, mult = 1, elder = false) {
    const F = FOES[type], g = new THREE.Group(), s = (elder ? 1.7 : 1) * (type === 'brute' ? 1.3 : 1) * (type === 'swarm' ? 0.55 : 1);
    const bodyMat = new THREE.MeshStandardMaterial({ color: F.col, roughness: type === 'wisp' ? 0.2 : 0.7, emissive: type === 'wisp' ? F.col : '#000000', emissiveIntensity: type === 'wisp' ? 0.6 : 0, transparent: type === 'wisp', opacity: type === 'wisp' ? 0.85 : 1 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 18, 12), bodyMat); body.scale.set(1, type === 'thorn' ? 0.6 : 0.85, type === 'thorn' ? 1.25 : 1); body.position.y = 0.48; body.castShadow = true; g.add(body);
    const eyeM = new THREE.MeshBasicMaterial({ color: F.eye }); for (const sx of [-0.17, 0.17]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), eyeM); e.position.set(sx, 0.62, 0.45 * (type === 'thorn' ? 1.2 : 1)); e.scale.y = 1.3; g.add(e); }
    if (type === 'thorn') { const sm = new THREE.MeshStandardMaterial({ color: '#2d1d12', roughness: 0.8 }); for (let i = 0; i < 7; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.35, 6), sm); const a = (i / 6 - 0.5) * 2.2; c.position.set(Math.sin(a) * 0.35, 0.78, -0.1 + Math.cos(a) * 0.1); c.rotation.z = -a * 0.6; g.add(c); } }
    if (type === 'brute') { const hm = new THREE.MeshStandardMaterial({ color: '#f0f4f8', roughness: 0.5 }); for (const sx of [-1, 1]) { const h = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.45, 8), hm); h.position.set(sx * 0.32, 0.98, 0.1); h.rotation.z = -sx * 0.5; g.add(h); } }
    if (F.metal) { bodyMat.metalness = 0.9; bodyMat.roughness = 0.28; body.scale.set(1.15, 0.7, 1.25); const am = new THREE.MeshStandardMaterial({ color: '#5b6069', metalness: 0.9, roughness: 0.3 });
      for (const sx of [-1, 1]) { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 5), am); a.position.set(sx * 0.15, 0.9, 0.35); a.rotation.x = 0.5; a.rotation.z = -sx * 0.3; g.add(a); }
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 1.2), am); seam.position.y = 0.62; g.add(seam); }
    if (type === 'rot') { bodyMat.roughness = 0.95; body.scale.set(0.9, 1.05, 0.9); const lm = new THREE.MeshStandardMaterial({ color: '#4d5a2a', roughness: 0.9 }), sm2 = new THREE.MeshStandardMaterial({ color: '#2a2030' });
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.35, 5), sm2); stem.position.set(0, 1.02, 0); stem.rotation.z = 0.5; g.add(stem);
      for (const sx of [-1, 1]) { const lf = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), lm); lf.scale.set(1.6, 0.25, 0.7); lf.position.set(0.1 + sx * 0.16, 1.05, 0); lf.rotation.z = sx * 0.9 + 0.4; g.add(lf); }   // wilted leaves
      for (let i = 0; i < 5; i++) { const sp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 5), new THREE.MeshStandardMaterial({ color: '#6b5a2a', roughness: 1 })); const a = i * 1.3; sp.position.set(Math.cos(a) * 0.45, 0.35 + (i % 3) * 0.18, Math.sin(a) * 0.45); g.add(sp); }   // rot spots
      const cm = new THREE.MeshStandardMaterial({ color: '#1c1822', roughness: 1, transparent: true, opacity: 0.85 }), cl = new THREE.Group(); for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.16 + (i % 2) * 0.05, 8, 6), cm); b.position.set((i - 1.5) * 0.17, 0, (i % 2) * 0.06); cl.add(b); }
      cl.position.y = 1.55; g.add(cl); g.userData.cloud = cl; }
    if (type === 'gloom') { const tm = new THREE.MeshStandardMaterial({ color: '#2f1d45' }); const t = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 6), tm); t.position.set(0, 0.98, 0); g.add(t); }
    if (elder) { const crown = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.05, 6, 12), new THREE.MeshStandardMaterial({ color: '#ffd24d', metalness: 0.7, roughness: 0.3, emissive: '#7a5a00', emissiveIntensity: 0.4 })); crown.rotation.x = Math.PI / 2; crown.position.y = 1.05; g.add(crown); }
    // a small health bar over the head
    const hb = new THREE.Group(), hbBg = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.1), new THREE.MeshBasicMaterial({ color: '#2b2140', transparent: true, opacity: 0.6, depthTest: false })), hbFg = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.07), new THREE.MeshBasicMaterial({ color: elder ? '#ffb020' : '#ff5a6e', depthTest: false }));
    hbFg.position.z = 0.001; hb.add(hbBg, hbFg); hb.position.y = 1.35; hb.renderOrder = 10; hbBg.renderOrder = 10; hbFg.renderOrder = 11; hb.visible = false; g.add(hb);
    g.scale.setScalar(s); g.position.set(x, height(x, z), z); scene.add(g);
    const f = { type, F, obj: g, body, hb, hbFg, hp: F.hp * mult, max: F.hp * mult, dmg: F.dmg * (0.85 + mult * 0.15), speed: F.speed * (elder ? 0.8 : 1), r: F.r * s, home: new THREE.Vector3(x, 0, z), wander: null, cd: 0, flash: 0, dead: false, lunge: 0, elder, mult, phase: Math.random() * 6, sense: F.sense * (elder ? 0.8 : 1) };
    E.foes.push(f); return f;
  }


  // ---------------------------------------------------------------- the team: copies of the real Sprouts, same colours
  function cloneSkinned(src) {
    const map = new Map(), clone = src.clone(); const walk = (a, b) => { map.set(a, b); for (let i = 0; i < a.children.length; i++) walk(a.children[i], b.children[i]); }; walk(src, clone);
    clone.traverse((n) => { if (!n.isSkinnedMesh) return; let s = null; for (const [a, b] of map) if (b === n) { s = a; break; }
      n.skeleton = s.skeleton.clone(); n.bindMatrix.copy(s.bindMatrix); n.skeleton.bones = s.skeleton.bones.map((b) => map.get(b)); n.bind(n.skeleton, n.bindMatrix); });
    return clone;
  }
  const ELCOL = { Earth: '#7cc84a', Fire: '#ff7a3d', Light: '#ffe066', Bloom: '#ff9ec7', Ice: '#9fe3ff' };
  function makeMember(sp, idx) {
    const st = game.statsOf(sp); ensurePers(st, sp.key);
    const holder = new THREE.Group(); let model = null;
    try { const live = sp.creature && sp.creature.root && sp.creature.root.getObjectByName('CreatureModel'); if (live) { model = cloneSkinned(live); model.position.set(0, 0, 0); model.rotation.set(0, 0, 0); } } catch (e) { model = null; }
    if (!model) { model = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.4, 6, 12), new THREE.MeshStandardMaterial({ color: '#8fe14b' })); model.position.y = 0.5; }
    model.scale.setScalar(1); model.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(model), h = Math.max(0.01, bb.max.y - bb.min.y);
    const k = 1.15 / h; model.scale.setScalar(k); model.position.y = -bb.min.y * k; model.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.frustumCulled = false; } });
    holder.add(model);
    const glider = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.32), new THREE.MeshStandardMaterial({ color: '#7cc84a', roughness: 0.6, side: THREE.DoubleSide }));
    glider.scale.set(1.1, 0.7, 0.8); glider.position.y = 1.6; const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.4, 5), new THREE.MeshStandardMaterial({ color: '#5a8f2a' })); stem.position.y = 1.0; holder.add(glider, stem);
    const el = ELEMENTS[sp.seed] || ELEMENTS.moss, ec = ELCOL[el.element] || '#ffffff';
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40), new THREE.MeshBasicMaterial({ color: ec, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.12; holder.add(ring);
    // a small coloured marker under the leader
    const mark = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.55, 30), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })); mark.rotation.x = -Math.PI / 2; mark.position.y = 0.06; holder.add(mark);
    scene.add(holder);
    const mixer = new THREE.AnimationMixer(model), acts = {}; for (const c of clips) acts[c.name] = mixer.clipAction(c);
    const off = [[0, 0], [-1.3, 1.0], [1.3, 1.0]][idx];
    const m = { sp, st, key: sp.key, name: sp.name, el, idx, holder, model, mixer, acts, cur: null, onceT: 0, glider, stem, ring, ec, ringT: 1, mark,
      pos: new THREE.Vector3(LIFT.x + off[0], 0, LIFT.z - 0.5 + off[1]), vel: new THREE.Vector3(), heading: Math.PI, hurtT: 0, atkCd: 0, out: false, emo: '', emoT: 0, bub: null, bubT: 0,
      ai: { goal: null, foe: null, task: null, t: 0, heal: null }, chatT: 8 + Math.random() * 10, helpT: 0, knobs: persKnobs(st), dropT: Math.random() * 0.6,
      gb: gearBonus(ensureEco(st)), abil: abilityOf(sp.vita), abCd: 3, coinsTrip: 0, onLedge: false };
    play(m, 'Idle'); return m;
  }
  function play(m, name, { once = false, ts = 1 } = {}) {
    const a = m.acts[name]; if (!a) return; if (m.cur === name && !once) { a.timeScale = ts; return; }
    const prev = m.cur && m.acts[m.cur]; a.reset(); a.timeScale = ts; a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); a.clampWhenFinished = once; a.play(); if (prev && prev !== a) prev.crossFadeTo(a, 0.18, false); m.cur = name; m.onceT = once ? a.getClip().duration / ts : 0;
  }
  const lead = () => E.team[E.lead];
  const alive = () => E.team.filter((m) => !m.out);
  const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

  // ---------------------------------------------------------------- loot (into each Sprout's own bag)
  function rollLoot(depth, rare = 0) {
    const R = E ? E.R : REGIONS[region], q = (1 + (R.danger - 1) * 0.6) * (0.7 + depth * 0.8), r = Math.random() + rare;
    if (r > 1.5 && Math.random() < 0.3) return { k: 'bag', id: R.danger >= 3 ? 'backpack' : 'satchel', n: 1 };
    if (r > 1.35) return { k: 'vita', id: Math.random() < 0.25 + R.danger * 0.08 ? 'rainbow' : ['sun', 'moon', 'thunder', 'nimbus'][(Math.random() * 4) | 0], n: 1 };
    if (r > 1.2) return { k: 'food', id: 'tonic', n: 1 };
    if (r > 1.02) return { k: 'med', id: 'balm', n: 1 };
    if (r > 0.9) return { k: 'seed', id: Object.keys(SEEDS)[(Math.random() * Object.keys(SEEDS).length) | 0], n: 1 };
    if (r > 0.8) return { k: 'vita', id: ['sun', 'moon', 'thunder', 'rainbow'][Math.min(3, (Math.random() * (2.4 + R.danger * 0.4)) | 0)], n: 1 };
    if (r > 0.62) return { k: 'food', id: Math.random() < 0.35 * q ? 'nectar' : 'leaf', n: 1 };
    return { k: 'dew', id: null, n: Math.round((4 + Math.random() * 7) * q) };
  }
  const LOOT_COL = { dew: '#7cd0ff', seed: '#8fe14b', vita: '#ffd24d', food: '#ff9ec7', med: '#ff6b81', bag: '#c58b4a', quest: '#b8f2ff', coin: '#ffcf3d', gear: '#c084fc' };
  const lootLabel = (l) => l.k === 'coin' ? `${COIN.icon} ${l.n} coins` : l.k === 'gear' ? `${GEAR[l.id].icon} ${GEAR[l.id].name}` : l.k === 'bag' ? `${BAGS[l.id].icon} ${BAGS[l.id].name}` : l.k === 'quest' ? `${l.icon} ${l.name}` : `${itemIcon(l)} ${l.k === 'dew' ? l.n + ' ' : ''}${itemName(l)}`;
  function spawnLoot(l, x, z, pop = false, onLedge = false) {
    const g = new THREE.Group(), c = LOOT_COL[l.k] || '#ffffff';
    const geo = l.k === 'coin' ? new THREE.CylinderGeometry(0.2, 0.2, 0.06, 18).rotateX(Math.PI / 2) : l.k === 'gear' ? new THREE.TorusKnotGeometry(0.14, 0.05, 40, 6) : l.k === 'dew' ? new THREE.OctahedronGeometry(0.22, 0) : l.k === 'seed' ? new THREE.SphereGeometry(0.18, 12, 8) : l.k === 'vita' ? new THREE.BoxGeometry(0.28, 0.36, 0.12) : l.k === 'med' ? new THREE.CapsuleGeometry(0.1, 0.22, 4, 8) : l.k === 'bag' ? new THREE.BoxGeometry(0.4, 0.34, 0.22) : l.k === 'quest' ? new THREE.IcosahedronGeometry(0.2, 0) : new THREE.DodecahedronGeometry(0.2, 0);
    const gem = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.1 }));
    gem.position.y = 0.55; gem.castShadow = true; const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.22, 1.6, 10, 1, true), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: l.k === 'quest' ? 0.45 : 0.28, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = 0.8; g.add(gem, beam); g.position.set(x, onLedge && E.ledge ? E.ledge.y : height(x, z), z); scene.add(g);
    const it = { l, obj: g, gem, x, z, t: Math.random() * 6, pop: pop ? 0 : 1, claim: null, ledge: !!onLedge }; if (pop) g.scale.setScalar(0.01); E.loot.push(it); return it;
  }
  // pick up into this Sprout's bag; a full bag calls a teammate to carry it
  function pickUp(m, it) {
    const l = it.l; roam.onLoot(m, it);
    if (l.k === 'coin') { gone(it); addCoins(m.st, l.n); m.coinsTrip += l.n; coinPop(m.pos, l.n); feed(`${COIN.icon} ${m.name} picked up ${l.n} coins`); return true; }
    if (l.k === 'gear') { gone(it); const G = GEAR[l.id]; ensureEco(m.st); if (!m.st.owned.includes(l.id)) { m.st.owned.push(l.id); if (!m.st.gear[G.slot]) { m.st.gear[G.slot] = l.id; m.gb = gearBonus(m.st); }
        logAct(m.st, G.icon, `Found gear: ${G.name}`); feed(`${G.icon} ${m.name} found ${G.name}! (${G.desc})`, 'grow'); say(m, 'cheer', '🤩', null); }
      else { addCoins(m.st, 20); m.coinsTrip += 20; feed(`${m.name} already has ${G.name}: swapped for 🪙20`); } return true; }
    if (l.k === 'quest') { const Q = questState(); Q.have = Math.min(Q.need, Q.have + 1); gone(it); feed(`${l.icon} ${m.name} found a ${l.name} (${Q.have}/${Q.need})`); say(m, 'happy', '✨', null); if (Q.have >= Q.need) toast(`All ${Q.need}! Bring them to ${E.R.npc.name}`, 2000); return true; }
    if (l.k === 'bag') { const cur = BAG_ORDER.indexOf(m.st.bag.type), nw = BAG_ORDER.indexOf(l.id); gone(it);
      if (nw > cur) { m.st.bag.type = l.id; feed(`${BAGS[l.id].icon} ${m.name} found a ${BAGS[l.id].name}! (${BAGS[l.id].slots} slots)`); say(m, 'cheer', '🤩', null); }
      else { const left = bagAdd(m.st, { k: 'dew', n: 25 }); feed(`${m.name} swapped a spare bag for 💧25${left ? ' (bag full, some lost)' : ''}`); } return true; }
    const left = bagAdd(m.st, { ...l });
    if (left === (l.n || 1)) { if (!it.full) { it.full = m; const helper = alive().filter((o) => o !== m && bagRoom(o.st, l) > 0).sort((a, b) => dist2(a.pos, it) - dist2(b.pos, it))[0];
        if (helper) { say(m, 'call', '😣', `🎒 ${m.name}'s bag is full, so it calls ${helper.name} to carry the ${itemName(l)}`); helper.ai.task = { kind: 'carry', it }; it.claim = helper; }
        else say(m, 'sad', '😣', `🎒 Everyone's bags are full. Leave it or upgrade a bag.`); } return false; }
    if (left) { l.n = left; } else gone(it);
    burst(it.x, m.pos.y + 0.7, it.z, LOOT_COL[l.k], 8, 1.5); feed(`${lootLabel({ ...l, n: (l.n || 1) - left })} → ${m.name}'s bag`); grow(m.st, 'curiosity', 0.6); updPack();
    if (it.claim && it.claim === m && it.full && it.full !== m) { const o = it.full; say(m, 'happy', '💪', `🤝 ${m.name} carries it for ${o.name}`); trust(m, o, 3, 4); }
    return true;
  }
  function gone(it) { scene.remove(it.obj); const i = E.loot.indexOf(it); if (i >= 0) E.loot.splice(i, 1); }
  function updPack() { $('.exp-pk').textContent = E.team.reduce((a, m) => a + (m.out ? 0 : bagUsed(m.st)), 0); }

  // ---------------------------------------------------------------- trust + growth messages
  function trust(a, b, n, back = n) { const msgs = addTrust(a.st, a.key, b.st, b.key, n, back); for (const [s, msg] of msgs) { const who = E.team.find((m) => m.st === s); if (who) grew(who, msg); } }
  function grew(m, msg) { if (!msg) return; feed(`🌱 ${m.name} grew: ${msg}`, 'grow'); say(m, 'cheer', '✨', null); m.knobs = persKnobs(m.st); }
  function courage(m, n) { grew(m, grow(m.st, 'courage', n)); }

  // ---------------------------------------------------------------- combos: two elements together, stronger and levelling with use
  const COMBOS = [['Ice', 'thunder', 'Thunder Frost', '⚡❄️', 'freeze'], ['Fire', 'Ice', 'Steam Burst', '♨️', 'push'], ['Fire', 'sun', 'Solar Blaze', '☀️🔥', 'burn'], ['Earth', 'Bloom', 'Thorn Bloom', '🌹', 'root'],
    ['Light', 'moon', 'Moonbeam', '🌙', 'freeze'], ['Earth', 'thunder', 'Quake Bolt', '🌩️', 'push'], ['Bloom', 'rainbow', 'Prism Petal', '🌈', 'heal'], ['Ice', 'moon', 'Moon Frost', '🌙❄️', 'freeze'],
    ['Light', 'Fire', 'Flare Star', '🌟', 'burn'], ['Earth', 'Ice', 'Glacier Root', '🧊', 'root'], ['Fire', 'thunder', 'Storm Fire', '⛈️', 'burn'], ['Light', 'sun', 'Sun Prism', '🔆', 'heal'], ['Bloom', 'sun', 'Sunflower Burst', '🌻', 'heal'], ['Earth', 'moon', 'Night Moss', '🍄', 'root'],
    ['Ice', 'nimbus', 'Blizzard Puff', '🌨️', 'freeze'], ['Light', 'nimbus', 'Silver Lining', '🌤️', 'heal'], ['Fire', 'nimbus', 'Steam Cloud', '♨️', 'push'], ['thunder', 'nimbus', 'Storm Cloud', '⛈️', 'burn'], ['Bloom', 'nimbus', 'Spring Rain', '🌦️', 'heal']];
  const tokens = (m) => [m.el.element, m.sp.vita];
  function comboFor(a, b) {
    const ta = tokens(a), tb = tokens(b);
    for (const [x, y, name, icon, fx] of COMBOS) if ((ta.includes(x) && tb.includes(y)) || (ta.includes(y) && tb.includes(x))) return { name, icon, fx };
    const n = [a.el.element, b.el.element].sort(); return n[0] === n[1] ? { name: `Twin ${n[0]} Burst`, icon: '💥', fx: 'push' } : { name: `${n[0]}-${n[1]} Burst`, icon: '💥', fx: 'push' };
  }
  function comboStat(name) { const s = S(); s.combos = s.combos || {}; return s.combos[name] || (s.combos[name] = { uses: 0, lvl: 1 }); }
  function comboPartner() { const L = lead(); if (!L || L.out) return null; let best = null; for (const m of alive()) { if (m === L) continue; const d = dist2(m.pos, L.pos); if (d < 4.5 && (!best || d < best.d)) best = { m, d }; } return best && best.m; }
  function doCombo() {
    if (!E || E.phase !== 'play' || E.comboCd > 0) return; const L = lead(), P = comboPartner(); if (!P) return;
    const C = comboFor(L, P), cs = comboStat(C.name); cs.uses++; bump(L.st, 'combo:' + C.name); bump(P.st, 'combo:' + C.name);
    const lvl = cs.lvl, power = (L.el.power + P.el.power) * 1.7 * (1 + 0.3 * (lvl - 1)) * (1 + 0.1 * Math.min(10, trustOf(L.st, P.key) / 10)), rad = 4 + 0.3 * lvl;
    E.comboCd = 6; if (E.stat) E.stat.combos++; L.atkCd = P.atkCd = 1; play(L, 'Cheer', { once: true, ts: 1.6 }); play(P, 'Cheer', { once: true, ts: 1.6 });
    const cx = (L.pos.x + P.pos.x) / 2, cz = (L.pos.z + P.pos.z) / 2, cy = height(cx, cz);
    // the burst: two element rings + bolts to every foe it hits
    for (const m of [L, P]) m.ringT = 0;
    E.blast = { x: cx, z: cz, t: 0, rad, col: L.ec, col2: P.ec };
    let hits = 0;
    for (const f of E.foes) { if (f.dead) continue; const d = Math.hypot(f.obj.position.x - cx, f.obj.position.z - cz); if (d > rad + f.r) continue; hits++;
      hitFoe(f, power * (0.9 + Math.random() * 0.2), L, { strong: true, area: true }); f.hitBy.add(P); bolt(cx, cy + 1, cz, f.obj.position, C.fx === 'freeze' ? '#bff3ff' : L.ec);
      if (C.fx === 'freeze' || C.fx === 'root') f.frozen = 2 + lvl * 0.3; if (C.fx === 'push') { const k = new THREE.Vector3(f.obj.position.x - cx, 0, f.obj.position.z - cz).normalize().multiplyScalar(2.2); f.obj.position.add(k); }
      if (C.fx === 'burn') f.burn = 3; if (f.hp <= 0) killFoe(f, [L, P]); }
    if (C.fx === 'heal') for (const m of alive()) { m.st.health = Math.min(maxHealth(m.st), m.st.health + 12 + lvl * 3); burst(m.pos.x, m.pos.y + 0.8, m.pos.z, '#9cff9c', 6, 1); }
    burst(cx, cy + 0.8, cz, L.ec, 18, 4); burst(cx, cy + 0.8, cz, P.ec, 18, 4);
    say(L, 'cheer', C.icon, `${C.icon} ${L.name} + ${P.name}: ${C.name}! (Lv ${lvl})${hits ? ` · hit ${hits}` : ''}`, { cls: 'combo' }); setTimeout(() => say(P, 'cheer', C.icon, null), 180);
    trust(L, P, 2);
    if (cs.uses >= 4 * cs.lvl) { cs.uses = 0; cs.lvl++; feed(`⬆️ ${C.name} reached level ${cs.lvl}!`, 'grow'); toast(`${C.icon} ${C.name} Lv ${cs.lvl}!`, 1600); }
  }
  function bolt(x, y, z, to, col) { const pts = [new THREE.Vector3(x, y, z)]; for (let i = 1; i < 6; i++) { const t = i / 6; pts.push(new THREE.Vector3(x + (to.x - x) * t + (Math.random() - 0.5) * 0.5, y + (to.y + 0.6 - y) * t + (Math.random() - 0.5) * 0.4, z + (to.z - z) * t + (Math.random() - 0.5) * 0.5)); } pts.push(new THREE.Vector3(to.x, to.y + 0.6, to.z));
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: col, transparent: true })); scene.add(l); E.fx.push({ m: l, v: new THREE.Vector3(), t: 0, life: 0.35, line: true }); }

  // ---------------------------------------------------------------- NPC: info, gifts, side quests, trades
  function questState() { const s = S(); s.quests = s.quests || {}; const q = E.R.npc.quest; return s.quests[E.R.npc.id] || (s.quests[E.R.npc.id] = { active: false, have: 0, need: q.need, done: 0 }); }
  function makeNpc() {
    const N = E.R.npc, z = isWorld ? -70 : GRIDON ? GRID.npc.z : -LEN * 0.34, side = pathX(z - 1) > pathX(z) ? -1 : 1, x = GRIDON ? GRID.npc.x : pathX(z) + side * 4.2, y = height(x, z), g = new THREE.Group();
    const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, ...o });
    if (N.kind === 'tortoise') { const shell = new THREE.Mesh(new THREE.SphereGeometry(0.9, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M('#6f8f3a', { flatShading: true })); shell.position.y = 0.35; shell.scale.set(1, 0.75, 1.15);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.25, 16), M('#c9b27a')); body.position.y = 0.3; const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), M('#c9b27a')); head.position.set(0, 0.55, 1.05);
      const moss = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), M('#4f8a33', { flatShading: true })); moss.position.set(0.2, 1.0, -0.1); moss.scale.y = 0.5; g.add(shell, body, head, moss); E.npcHead = head; }
    else if (N.kind === 'mushroom') { const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.4, 1.0, 12), M('#f3ead8')); stem.position.y = 0.5; const cap = new THREE.Mesh(new THREE.SphereGeometry(0.75, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), M('#d8423a'));
      cap.position.y = 0.95; cap.scale.y = 0.7; g.add(stem, cap); for (let i = 0; i < 6; i++) { const d = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), M('#ffffff')); const a = i * 1.05; d.position.set(Math.cos(a) * 0.45, 1.2, Math.sin(a) * 0.45); g.add(d); }
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.3), M('#9a6538')); pack.position.set(0, 0.6, -0.42); g.add(pack); E.npcHead = stem; }
    else if (N.kind === 'frog') { const body = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 12), M('#5fae4a')); body.scale.set(1.1, 0.8, 1); body.position.y = 0.5; g.add(body);
      for (const sx of [-0.28, 0.28]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), M('#ffffff')); e.position.set(sx, 0.95, 0.25); const p = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), M('#222')); p.position.set(sx, 0.97, 0.4); g.add(e, p); }
      const hat = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.35, 12), M('#e0c890')); hat.position.y = 1.15; g.add(hat); E.npcHead = body; }
    else { const body = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 12), M('#d9d2c3')); body.scale.set(1, 1.25, 0.95); body.position.y = 0.75; g.add(body);
      for (const sx of [-0.22, 0.22]) { const e = new THREE.Mesh(new THREE.CircleGeometry(0.17, 16), M('#ffcf3d', { emissive: '#7a5a00', emissiveIntensity: 0.3 })); e.position.set(sx, 1.05, 0.56); const p = new THREE.Mesh(new THREE.CircleGeometry(0.07, 12), M('#1a1a1a')); p.position.set(sx, 1.05, 0.57); const t = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 6), M('#b8ad99')); t.position.set(sx * 1.6, 1.5, 0.1); g.add(e, p, t); }
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 6), M('#e0a030')); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.92, 0.62); g.add(beak); E.npcHead = body; }
    g.traverse((n) => { if (n.isMesh) n.castShadow = true; }); g.position.set(x, y, z); g.rotation.y = Math.atan2(pathX(z) - x, 0.0001) ; scene.add(g);
    const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTex(N.icon), transparent: true, depthWrite: false })); sign.position.set(x, y + 2.3, z); sign.scale.setScalar(0.8); scene.add(sign);
    E.npc = { obj: g, sign, x, z, gift: false, talked: false }; E.colliders.push({ x, z, r: 0.9 });
  }
  function emojiTex(e) { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill(); g.font = '76px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e, 64, 70); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
  function spawnQuestItems() { const Q = questState(); if (!Q.active || Q.have >= Q.need) return; const q = E.R.npc.quest, n = Q.need - Q.have + 2;
    for (let i = 0; i < n; i++) { const z = -8 - E.rnd() * (LEN - 16), x = pathX(z) + (E.rnd() - 0.5) * 18; if (blocked(x, z, 0.5)) { i--; continue; } spawnLoot({ k: 'quest', id: q.item, icon: q.icon, name: q.name, n: 1 }, x, z); } }
  function npcTalk() {
    if (!E || !E.npc) return; const N = E.R.npc, L = lead(), Q = questState(), q = N.quest; E.npc.talked = true;
    const hum = babbleNpc(); say(L, 'curious', '👋', null);
    let h = `<div class="exp-npch"><span class="ic">${N.icon}</span><div><h3>${esc(N.name)}</h3><div class="bab">“${esc(hum)}”</div></div><button class="x" data-n="bye" aria-label="Close">✕</button></div>`;
    h += `<p class="tr">${esc(N.hello)}</p><div class="exp-nrow">`;
    h += `<button class="exp-btn" data-n="info">💡 Ask about this place</button>`;
    h += `<button class="exp-btn" data-n="gift" ${E.npc.gift ? 'disabled' : ''}>🎁 ${E.npc.gift ? 'Gift received' : 'Say hello (gift?)'}</button>`;
    if (!Q.active) h += `<button class="exp-btn go" data-n="quest">📜 Side quest: ${q.icon} ${esc(q.name)} ×${Q.need}</button>`;
    else if (Q.have >= Q.need) h += `<button class="exp-btn go" data-n="turnin">📜 Hand in ${Q.need} ${q.icon}</button>`;
    else h += `<span class="exp-qprog">📜 ${q.icon} ${Q.have}/${Q.need} found</span>`;
    if (N.trades) h += N.trades.map((t, i) => `<button class="exp-btn" data-n="trade:${i}">🔁 ${esc(t.label)}</button>`).join('');
    h += `</div>`; npcEl.innerHTML = h; npcEl.classList.add('on');
  }
  function babbleNpc() { const c = !muted && ac(); const sy = ['hrrm', 'bo', 'mm', 'ho', 'wub', 'rrr'], n = 3; const t = Array.from({ length: n }, () => sy[(Math.random() * sy.length) | 0]).join('-') + '…';
    if (c) { let t0 = c.currentTime + 0.02; for (let i = 0; i < n; i++) { const o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; const f = 110 + Math.random() * 40; o.frequency.setValueAtTime(f, t0); o.frequency.linearRampToValueAtTime(f * 0.85, t0 + 0.18);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.12, t0 + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2); o.connect(lp); lp.connect(g); g.connect(c.destination); o.start(t0); o.stop(t0 + 0.22); t0 += 0.2; } }
    return t; }
  npcEl.addEventListener('click', (e) => { const b = e.target.closest('[data-n]'); if (!b || b.disabled || !E) return; npcDo(b.dataset.n); });
  function npcDo(a) { if (!E) return; const N = E.R.npc, L = lead(), Q = questState(), q = N.quest;
    const line = (t) => { const p = npcEl.querySelector('.tr'); if (p) p.textContent = t; const bb = npcEl.querySelector('.bab'); if (bb) bb.textContent = '“' + babbleNpc() + '”'; };
    if (a === 'bye') { npcEl.classList.remove('on'); say(L, 'happy', '👋', null); return; }
    if (a === 'info') { const tips = [...N.tips, `The Elder by the cave is a ${FOES[E.R.elder].name}. Fight it together!`, E.chest && E.chest.open ? 'You already opened the chest. Clever sprouts!' : 'The chest by the cave holds the best loot.']; line(tips[(E.tipI = ((E.tipI ?? -1) + 1) % tips.length)]); grow(L.st, 'curiosity', 1); return; }
    if (a === 'gift') { E.npc.gift = true; const g = N.gift(); const left = bagAdd(L.st, g); line(left ? `${N.name} wanted to give you ${itemName(g)}, but ${L.name}'s bag is full!` : `${N.name} gives ${L.name} ${itemIcon(g)} ${g.n > 1 ? g.n + ' ' : ''}${itemName(g)}.`); if (!left) { say(L, 'love', '🥰', `🎁 ${N.name} gave ${L.name} a gift`); updPack(); } npcTalk(); return; }
    if (a === 'quest') { Q.active = true; Q.have = 0; line(q.ask); spawnQuestItems(); feed(`📜 Side quest: find ${Q.need} ${q.icon} ${q.name}`, 'grow'); setTimeout(npcTalk, 1600); return; }
    if (a === 'turnin') { Q.active = false; Q.have = 0; Q.done++; const R = E.R, dew = 40 + R.danger * 30, got = [];
      const lb = bagAdd(L.st, { k: 'dew', n: dew }); if (lb < dew) got.push(`💧${dew - lb}`); if (!bagAdd(L.st, { k: 'med', id: 'balm', n: 2 })) got.push('🩹×2');
      const cur = BAG_ORDER.indexOf(L.st.bag.type); if (Q.done === 1 && cur < BAG_ORDER.length - 1) { L.st.bag.type = BAG_ORDER[cur + 1]; got.push(`${BAGS[L.st.bag.type].icon} ${BAGS[L.st.bag.type].name}`); }
      const qc = 10 * R.danger; for (const m of alive()) { game.gainExp(m.sp, 20 * R.danger); addCoins(m.st, qc); m.coinsTrip += qc; bump(m.st, 'quests'); logAct(m.st, '📜', `Finished ${N.name}'s quest: ${q.name}`); } got.push(`${COIN.icon}${qc} each`);
      line(`${q.thanks} (${got.join(', ')})`); say(L, 'cheer', '🥳', `📜 Quest done for ${N.name}: ${got.join(', ')}`, { cls: 'grow' }); updPack(); setTimeout(npcTalk, 1800); return; }
    if (a.startsWith('trade:')) { const t = N.trades[+a.slice(6)]; const ok = t.can(L.st); if (!ok) { line(t.no); return; } const msg = t.give(L.st); line(typeof msg === 'string' ? msg : t.yes); feed(`🔁 ${L.name} traded with ${N.name}: ${t.label}`); updPack(); npcTalk(); return; }
  }

  // ---------------------------------------------------------------- geodes: harvest together
  function spawnGeodes() { const n = 2 + (E.R.danger > 2 ? 1 : 0);
    for (let i = 0; i < n; i++) { const z = -14 - (i + E.rnd() * 0.6) * (LEN - 30) / n, x = pathX(z) + (E.rnd() < 0.5 ? -1 : 1) * (3 + E.rnd() * 3); if (blocked(x, z, 1)) continue;
      const g = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 0), new THREE.MeshStandardMaterial({ color: '#8f8aa8', roughness: 0.5, flatShading: true })); g.position.set(x, height(x, z) + 0.6, z); g.castShadow = true; scene.add(g);
      const crys = new THREE.Group(); for (let j = 0; j < 5; j++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.6, 5), new THREE.MeshStandardMaterial({ color: '#b8f2ff', emissive: '#4fc0e0', emissiveIntensity: 0.6, roughness: 0.2 })); c.position.set((j - 2) * 0.2, 0.7, Math.sin(j) * 0.2); c.rotation.z = (j - 2) * 0.25; crys.add(c); } g.add(crys);
      E.geodes.push({ obj: g, x, z, prog: 0, done: false, called: false }); E.colliders.push({ x, z, r: 1.0 }); } }

  // ---------------------------------------------------------------- fx + HUD bits
  function burst(x, y, z, color, n = 14, sp0 = 2.5) { for (let i = 0; i < n; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), new THREE.MeshBasicMaterial({ color, transparent: true }));
    m.position.set(x, y, z); const a = Math.random() * 6.28, u = Math.random(); E.fx.push({ m, v: new THREE.Vector3(Math.cos(a) * sp0 * u, 1.5 + Math.random() * 2.5, Math.sin(a) * sp0 * u), t: 0, life: 0.7 + Math.random() * 0.4 }); scene.add(m); } }
  const toastEl = $('.exp-toast'); let toastT = 0;
  function toast(t, ms = 1300) { toastEl.textContent = t; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), ms); }
  function feed(t, cls = '') { const s = document.createElement('span'); s.textContent = t; if (cls) s.className = cls; const f = $('.exp-feed'); f.appendChild(s); while (f.children.length > 5) f.firstChild.remove(); setTimeout(() => s.remove(), 4200); }

  // ---------------------------------------------------------------- controls
  const ring = $('.exp-ring'); let joyC = { x: 0, y: 0 };
  function joyMove(e) { const cx = joyC.x, cy = joyC.y, rad = 50;
    let dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy); if (d > rad) { dx *= rad / d; dy *= rad / d; } joy.x = dx / rad; joy.y = dy / rad; knob.style.transform = `translate(${dx}px,${dy}px)`; }
  stick.addEventListener('pointerdown', (e) => { e.preventDefault(); if (joy.id != null) return; joy.id = e.pointerId; stick.setPointerCapture(e.pointerId); const r = stick.getBoundingClientRect(); joyC = { x: e.clientX, y: e.clientY }; ring.style.left = (e.clientX - r.left) + 'px'; ring.style.top = (e.clientY - r.top) + 'px'; stick.classList.add('on'); joyMove(e); });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === joy.id) joyMove(e); });
  const joyEnd = (e) => { if (e.pointerId !== joy.id) return; joy.id = null; joy.x = joy.y = 0; knob.style.transform = ''; stick.classList.remove('on'); };
  stick.addEventListener('pointerup', joyEnd); stick.addEventListener('pointercancel', joyEnd);
  atkBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); attack(lead()); });
  comboBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); doCombo(); });
  powBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); const o = E && powOwner(); if (o) useAbil(o.m); });
  talkBtn.addEventListener('click', () => npcTalk());
  $('.exp-tac').addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) { setTactic(b.dataset.t); $('.hb-r').classList.remove('tac-open'); } });
  $('.hb-tacb').addEventListener('click', () => $('.hb-r').classList.toggle('tac-open'));
  homeBtn.addEventListener('click', () => finish(true));
  teamEl.addEventListener('click', (e) => { const r = e.target.closest('[data-i]'); if (!r || !E) return; const i = +r.dataset.i; if (E.team[i] && !E.team[i].out && i !== E.lead) { E.lead = i; say(lead(), 'cheer', '🫡', `🎮 You now steer ${lead().name}`); } });
  $('.exp-quit').addEventListener('click', () => { if (E && E.phase === 'play') { const q = $('.exp-quit'); if (q.dataset.sure) { finish(false, 'quit'); } else { q.dataset.sure = '1'; q.textContent = 'Tap again: leave, bags dropped'; setTimeout(() => { delete q.dataset.sure; q.textContent = 'Return to map'; }, 3000); } } });
  $('.exp-pack').addEventListener('click', () => { if (!E) return; toast(E.team.map((m) => `${m.name} ${bagUsed(m.st)}/${bagSlots(m.st)}`).join(' · '), 1800); });
  addEventListener('keydown', (e) => { if (!active || !E || E.phase !== 'play') return; const k = e.key.toLowerCase(); keys.add(k); if (k === ' ') { e.preventDefault(); attack(lead()); } if (k === 'f') doorUse(); if (k === 'c') doCombo(); if (k === 'e') { const o = powOwner(); if (o) useAbil(o.m); } if (k === 't') npcTalk(); if (k === '1') setTactic('guard'); if (k === '2') setTactic('focus'); if (k === '3') setTactic('flank'); if (k === '4' && rts.active()) setTactic('gather');
    if (k === 'tab') { e.preventDefault(); const n = E.team.length; for (let j = 1; j <= n; j++) { const i = (E.lead + j) % n; if (!E.team[i].out) { E.lead = i; break; } } }
    if (k === 'enter' && E.near) finish(true); if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault(); e.stopImmediatePropagation(); }, true);
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

  // ---------------------------------------------------------------- fighting
  function attack(m) {
    if (!E || E.phase !== 'play' || !m || m.out || m.atkCd > 0) return; const s = m.st;
    roam.used(m, 'talent', 0.5);
    m.atkCd = m === lead() ? 0.85 : 1.4; s.energy = Math.max(0, s.energy - 1.2); play(m, 'Cheer', { once: true, ts: 1.8 }); m.ringT = 0; m.swingT = 0.34;
    const tired = s.energy < 5 ? 0.5 : 1, reach = 2.6, brave = 0.8 + m.knobs.brave * 0.4;
    let hit = 0; for (const f of E.foes) { if (f.dead) continue; const d = Math.hypot(f.obj.position.x - m.pos.x, f.obj.position.z - m.pos.z); if (d > reach + f.r) continue;
      const roll = Math.random(); let dmg = m.el.power * (1 + 0.15 * (s.level - 1)) * (0.85 + roll * 0.3) * tired * brave * (1 + m.gb.power);
      if (f.F.metal) { dmg *= 0.3; if (!E.metalHint) { E.metalHint = true; const zap = alive().find((o) => o.sp.vita === 'thunder'); say(m, 'scared', '😖', zap ? `🔩 Clink! Talents barely dent metal foes. ${zap.name} can call ⚡ lightning!` : '🔩 Clink! Metal foes shrug off talents. A Thunder Sprout\'s ⚡ lightning would crush them.', { cls: 'help' }); } }
      hitFoe(f, dmg, m, { roll }); hit++; if (m === lead() && (!E.focus || E.focus.dead || E.focus === f || dist2(E.focus.obj.position, m.pos) > 4)) E.focus = f;
      const k = new THREE.Vector3(f.obj.position.x - m.pos.x, 0, f.obj.position.z - m.pos.z).normalize().multiplyScalar(f.elder ? 0.6 : 1.3); f.obj.position.add(k); f.hb.visible = true;
      if (f.hp <= 0) killFoe(f, [...f.hitBy]); }
    burst(m.pos.x, m.pos.y + 0.6, m.pos.z, m.ec, 10, 3);
  }
  // ---------------------------------------------------------------- hits: floating numbers (white normal, yellow strong, red critical)
  // A hit from behind (the foe faces someone else) is stronger and far more likely to be critical: the heart of the flank tactic.
  function behind(f, p) { const fx = Math.sin(f.obj.rotation.y), fz = Math.cos(f.obj.rotation.y), dx = p.x - f.obj.position.x, dz = p.z - f.obj.position.z, d = Math.hypot(dx, dz) || 1; return (fx * dx + fz * dz) / d < -0.3; }
  function hitFoe(f, dmg, m, o = {}) {
    if (f.dead) return 0; const back = !!m && !o.area && behind(f, m.pos), decoyed = !!(f.taunt && m && f.taunt.m !== m);
    let kind = o.strong || back || (o.roll != null && o.roll > 0.8) ? 'y' : 'w';
    const crit = 0.07 + (back ? 0.3 : 0) + (decoyed ? 0.08 : 0) + (m && m.gb && m.gb.crit ? m.gb.crit : 0);
    if (Math.random() < crit) { kind = 'r'; dmg *= 1.8; } else if (back) dmg *= 1.4;
    if (f.warden) dmg *= quest.shield(f);
    f.hp -= dmg; if (m) roam.onHit(m, f, dmg, o.roll != null); f.flash = Math.max(f.flash, kind === 'r' ? 0.3 : 0.18); f.hb.visible = true;
    if (m) { f.hitBy = f.hitBy || new Set(); f.hitBy.add(m); f.threat = f.threat || new Map(); f.threat.set(m, (f.threat.get(m) || 0) + dmg); if (m.st) { if (back) bump(m.st, 'backhits'); if (kind === 'r') bump(m.st, 'crits'); }
      if (back && m.st && !E.backHint) { E.backHint = true; feed(`🎭 ${m.name} struck from behind: extra damage!`, 'grow'); } }
    dmgPop(f.obj.position, 1.35 * f.obj.scale.y, Math.max(1, Math.round(dmg)), kind, kind === 'r' ? (back ? 'crit · behind' : 'critical') : back ? 'behind' : '');
    if (kind === 'r') burst(f.obj.position.x, f.obj.position.y + 0.8, f.obj.position.z, '#ff4a4a', 8, 3);
    return dmg;
  }
  function bagMap(st) { const o = {}; for (const it of (st.bag && st.bag.items) || []) { const k = `${it.k}:${it.id}`; o[k] = (o[k] || 0) + (it.n || 1); } return o; }
  function dmgPop(p, up, text, kind = 'w', tag = '') {
    if (E && E.stat && (kind === 'w' || kind === 'y' || kind === 'r') && typeof text === 'number') { E.stat.dmg += text; if (kind === 'r') E.stat.crits++; }
    if (!E) return; const el = document.createElement('div'); el.className = 'exp-dmg ' + kind; el.textContent = String(text); if (tag) { const i = document.createElement('i'); i.textContent = tag; el.appendChild(i); } bubsEl.appendChild(el);
    E.nums.push({ el, x: p.x + (Math.random() - 0.5) * 0.4, y: (p.y || 0) + up, z: p.z, t: 0, life: kind === 'r' ? 1.25 : 0.95, dx: (Math.random() - 0.5) * 36 });
    while (E.nums.length > 28) { const o = E.nums.shift(); o.el.remove(); }
  }
  function updNums(dt) {
    for (let i = E.nums.length - 1; i >= 0; i--) { const n = E.nums[i]; n.t += dt; if (n.t > n.life) { n.el.remove(); E.nums.splice(i, 1); continue; }
      proj.set(n.x, n.y + n.t * 1.2, n.z).project(camera); if (proj.z > 1) { n.el.style.opacity = '0'; continue; }
      const k = n.t / n.life, pop = n.t < 0.1 ? 0.5 + n.t / 0.1 * 0.8 : Math.max(1, 1.3 - (n.t - 0.1) * 2);
      n.el.style.transform = `translate(${(proj.x + 1) / 2 * innerWidth + n.dx * k}px,${(1 - proj.y) / 2 * innerHeight}px) translate(-50%,-50%) scale(${pop.toFixed(3)})`; n.el.style.opacity = String(k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1); } }

  // ---------------------------------------------------------------- team tactics (the RTS side): stick together, focus one foe, or distract and flank
  const TACTICS = { guard: { icon: '🛡️', name: 'Stick together', tip: 'Friends guard each other' }, focus: { icon: '🎯', name: 'Focus', tip: 'Everyone hits the same foe' }, flank: { icon: '🎭', name: 'Distract & flank', tip: 'One distracts, the others sneak behind' }, gather: { icon: '🪓', name: 'Gather', tip: 'Friends gather and haul to camp' } };
  function setTactic(t, quiet = false, fromAuto = false) {
    if (!E || !TACTICS[t]) return; if (fromAuto && E.tacByPlayer) return; if (!fromAuto && !quiet) E.tacByPlayer = true; const was = E.tactic; E.tactic = t; E.decoyT = 0; tacticTick(0);
    const bar = $('.exp-tac'); bar.classList.toggle('on', E.team.length > 1); { const tb = ui.querySelector(`.exp-tac [data-t="${t}"] b`); if (tb) $('.hb-tacb span').textContent = tb.textContent; } for (const b of bar.querySelectorAll('[data-t]')) { b.classList.toggle('on', b.dataset.t === t); if (b.dataset.t === 'gather') b.style.display = rts.active() ? '' : 'none'; }
    if (quiet || was === t) return; const T = TACTICS[t];
    if (t === 'flank' && E.decoy) { toast(`🎭 ${E.decoy.name} distracts, the others sneak behind`, 1800); say(E.decoy, 'funny', '😜', `🎭 ${E.decoy.name} will be the decoy. Hits from behind are stronger and crit more!`, { cls: 'combo' }); }
    else toast(`${T.icon} ${T.name}: ${T.tip}`, 1500);
    hudT = 0;
  }
  function tacTarget() { const L = lead(); if (!L || L.out) return null; if (E.focus && !E.focus.dead && dist2(E.focus.obj.position, L.pos) < 9) return E.focus; const n = nearestFoe(L.pos, 6.5); return n ? n.f : null; }
  function flankSpot(f, m) { const fp = f.obj.position, fx = Math.sin(f.obj.rotation.y), fz = Math.cos(f.obj.rotation.y), rx = fz, rz = -fx, lat = (m.idx === 1 ? -0.7 : m.idx === 2 ? 0.7 : 0), back = f.r + 0.95;
    let x = fp.x - fx * back + rx * lat, z = fp.z - fz * back + rz * lat;
    // still in front of it? go round the side first instead of walking into its face
    if (!behind(f, m.pos) && dist2(m.pos, fp) < 3.2) { const sgn = (m.pos.x - fp.x) * rx + (m.pos.z - fp.z) * rz >= 0 ? 1 : -1; x = fp.x + rx * sgn * (f.r + 1.6) - fx * 0.5; z = fp.z + rz * sgn * (f.r + 1.6) - fz * 0.5; }
    return { x, z }; }
  function taunt(m, f) { if ((m.tauntCd || 0) > 0 || f.dead) return; m.tauntCd = 3.2; f.taunt = { m, t: 4.2 }; m.emo = '😜'; m.emoT = 1.6; play(m, 'Cheer', { once: true, ts: 2 });
    dmgPop(f.obj.position, 1.6 * f.obj.scale.y, '❗', 'g'); bump(m.st, 'taunts');
    if (!f.taunted) { f.taunted = true; say(m, 'funny', '😜', `😜 ${m.name} waves and babbles at the ${f.F.name}: over here!`); } }
  function tacticTick(dt) {
    if (!E) return; for (const m of E.team) m.tauntCd = Math.max(0, (m.tauntCd || 0) - dt);
    if (E.focus && E.focus.dead) E.focus = null;
    E.decoyT -= dt; if (E.decoyT <= 0 || (E.decoy && E.decoy.out)) { E.decoyT = 1.5; const L = lead(), cand = alive().filter((m) => m !== L);
      const score = (m) => m.knobs.brave + m.gb.guard * 2 + m.st.health / maxHealth(m.st) + (m === E.decoy ? 0.25 : 0);
      E.decoy = cand.length ? cand.sort((a, b) => score(b) - score(a))[0] : null; }
    // a ring on the ground shows the leader where to stand for a hit from behind
    const f = E.tactic === 'flank' && E.decoy ? tacTarget() : null, L = lead();
    if (!E.flankMark) { E.flankMark = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.46, 28), new THREE.MeshBasicMaterial({ color: '#ff9bd2', transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })); E.flankMark.rotation.x = -Math.PI / 2; scene.add(E.flankMark); }
    E.flankMark.visible = !!(f && L && E.decoy !== L && !E.auto);
    if (E.flankMark.visible) { const sp = flankSpot(f, L); E.flankMark.position.set(sp.x, height(sp.x, sp.z) + 0.08, sp.z); E.flankMark.scale.setScalar(1 + Math.sin(E.t * 6) * 0.12); }
    if (E.tactic !== 'guard' && E.team.length > 1 && !E.tacFoeHint && f) { E.tacFoeHint = true; feed(`🎭 Walk ${L.name} to the pink ring behind the foe`, 'grow'); }
  }

  // ---------------------------------------------------------------- heavy logs and boulders: too heavy for one Sprout, easy for two
  function spawnHeavy() { const n = 1 + (E.R.danger >= 3 ? 1 : 0); let made = 0;
    for (let tries = 0; tries < 14 && made < n; tries++) { const z = -18 - E.rnd() * (LEN * 0.62), side = E.rnd() < 0.5 ? -1 : 1, x = pathX(z) + side * (4.6 + E.rnd() * 1.4);
      if (blocked(x, z, 1.8) || E.heavy.some((h) => Math.abs(h.z - z) < 12) || (E.ledgeAt && Math.hypot(E.ledgeAt.x - x, E.ledgeAt.z - z) < 8)) continue;
      const kind = (made + (E.R.cold ? 1 : 0)) % 2 ? 'boulder' : 'log', g = new THREE.Group(), y = height(x, z); let R, cols;
      if (kind === 'log') { const inner = new THREE.Group(); const bark = new THREE.MeshStandardMaterial({ color: '#7a5230', roughness: 0.9 }), ring = new THREE.MeshStandardMaterial({ color: '#e0b77a', roughness: 0.8 });
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.52, 3.4, 14), bark); log.castShadow = true; inner.add(log);
        for (const sy of [-1, 1]) { const c = new THREE.Mesh(new THREE.CircleGeometry(0.47, 14), ring); c.position.y = sy * 1.701; c.rotation.x = sy * -Math.PI / 2; inner.add(c); }
        for (let i = 0; i < 3; i++) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.45, 6), bark); st.position.set(Math.cos(i * 2.1) * 0.5, -1 + i * 0.9, Math.sin(i * 2.1) * 0.5); st.rotation.z = Math.cos(i * 2.1) * 1.2; st.rotation.x = Math.sin(i * 2.1) * 1.2; inner.add(st); }
        const moss = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshStandardMaterial({ color: '#6fae3f', roughness: 1 })); moss.scale.set(1.4, 0.35, 1); moss.position.set(0, 0.3, 0.45); inner.add(moss);
        inner.rotation.x = Math.PI / 2; inner.position.y = 0.5; g.add(inner); g.userData.spin = inner; R = 0.6; cols = [-1.15, 0, 1.15].map((dz) => ({ x, z: z + dz, r: 0.62, dz })); }
      else { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 1), new THREE.MeshStandardMaterial({ color: E.R.cold ? '#a9b8c8' : '#8d8579', roughness: 0.85, flatShading: true })); b.scale.set(1, 0.85, 1); b.position.y = 0.9; b.castShadow = true; g.add(b); g.userData.spin = b; R = 1.2; cols = [{ x, z, r: 1.2, dz: 0 }]; }
      const glint = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), new THREE.MeshStandardMaterial({ color: '#b8f2ff', emissive: '#4fc0e0', emissiveIntensity: 0.9 })); glint.position.set(side * (R + 0.15), 0.25, 0.4); scene.add(glint); glint.position.add(new THREE.Vector3(x, y, z));
      g.position.set(x, y, z); scene.add(g); for (const c of cols) E.colliders.push(c);
      E.heavy.push({ kind, obj: g, glint, x, z, x0: x, side, R, cols, need: 2, prog: 0, done: false, helpers: new Set(), called: false, hinted: false, soloT: 0, popT: 0 }); made++; } }
  function pushSpot(h, m) { const lat = h.kind === 'log' ? (m.idx === 0 ? 0 : m.idx === 1 ? -0.95 : 0.95) : (m.idx === 0 ? 0 : m.idx === 1 ? -0.8 : 0.8); return { x: h.x - h.side * (h.R + 0.55), z: h.z + lat }; }
  function heavyTick(dt) {
    const L = lead(); if (!L || L.out) return;
    for (const h of E.heavy) { if (h.done) { continue; }
      h.glint.rotation.y += dt * 2; h.glint.visible = Math.sin(E.t * 2.2 + h.x) > -0.2;
      const near = (m) => Math.abs(m.pos.z - h.z) < (h.kind === 'log' ? 2.1 : h.R + 0.9) && Math.abs(m.pos.x - h.x) < h.R + 1.05;
      for (const m of [...h.helpers]) if (m.out || !near(m)) h.helpers.delete(m);
      const pushers = alive().filter((m) => near(m) && (m === L || h.helpers.has(m) || (m.ai.task && m.ai.task.kind === 'push')));
      const dl = dist2(h, L.pos);
      if (!h.hinted && dl < 5.5) { h.hinted = true; say(L, 'curious', '🤔', `${h.kind === 'log' ? '🪵 A heavy log' : '🪨 A big boulder'}… something glints underneath. ${alive().length > 1 ? 'Push it together!' : 'Too heavy alone: bring a friend next time.'}`, { cls: 'grow' }); }
      if (near(L) && !h.called && alive().length > 1) { h.called = true; const buddy = alive().filter((m) => m !== L).sort((a, b) => trustOf(L.st, b.key) - trustOf(L.st, a.key))[0]; buddy.ai.task = { kind: 'push', h }; say(L, 'call', '📣', `📣 ${L.name} calls ${buddy.name}: push together!`); }
      if (!near(L) && dl > 9) h.called = false;
      const n = pushers.length;
      if (n === 1) { h.soloT += dt; if (h.soloT > 1.2 && !h.soloSaid) { h.soloSaid = true; toast(`${h.kind === 'log' ? '🪵' : '🪨'} Too heavy for one Sprout: it takes ${h.need} pushing together`, 1800); } }
      else h.soloT = 0;
      if (n >= h.need) { const was = h.prog; h.prog = Math.min(1, h.prog + dt * 0.26 * (n / h.need)); for (const m of pushers) { m.heading = Math.atan2(h.side, 0); if (m !== L || !E.auto) play(m, 'Walk', { ts: 0.5 }); }
        h.popT -= dt; if (h.popT <= 0) { h.popT = 0.55; dmgPop({ x: h.x, y: height(h.x, h.z), z: h.z }, h.R * 2 + 0.6, `💪 ${Math.round(h.prog * 100)}%`, 'g'); if (Math.random() < 0.4) burst(h.x - h.side * h.R, height(h.x, h.z) + 0.2, h.z, '#c9b38a', 4, 1.2); }
        if (was === 0) feed(`💪 ${pushers.map((m) => m.name).join(' & ')} push together`); }
      // slide and roll outward, away from the path
      const off = h.side * h.prog * 2.8; h.x = h.x0 + off; h.obj.position.x = h.x + (n === 1 ? Math.sin(E.t * 40) * 0.025 : 0); h.obj.position.y = height(h.x, h.z); const roll = -h.side * h.prog * 2.8 / (h.kind === 'log' ? 0.5 : 1.15); if (h.kind === 'log') h.obj.userData.spin.rotation.y = roll; else h.obj.userData.spin.rotation.z = roll;
      for (const c of h.cols) c.x = h.x;
      if (h.prog >= 1) { h.done = true; for (const c of h.cols) { const i = E.colliders.indexOf(c); if (i >= 0) E.colliders.splice(i, 1); } scene.remove(h.glint);
        const hx = h.x0, hz = h.z, who = pushers.length ? pushers : [L]; burst(hx, height(hx, hz) + 0.6, hz, '#b8f2ff', 26, 3);
        spawnLoot({ k: 'dew', n: (20 + E.R.danger * 12) | 0 }, hx, hz - 0.6, true); spawnLoot(rollLoot(0.9, 0.4), hx, hz + 0.6, true); if (who.length >= 3) spawnLoot(rollLoot(1, 0.5), hx - h.side * 0.8, hz, true);
        const pay = 3 + E.R.danger * 2; for (const m of who) { addCoins(m.st, pay); m.coinsTrip += pay; bump(m.st, 'pushes'); courage(m, 2); say(m, 'cheer', '🥳', null); if (m.ai.task && m.ai.task.kind === 'push') m.ai.task = null; } coinPop({ x: hx, y: height(hx, hz), z: hz }, pay * who.length);
        for (let i = 0; i < who.length; i++) for (let j = i + 1; j < who.length; j++) trust(who[i], who[j], 4);
        feed(`${h.kind === 'log' ? '🪵' : '🪨'} ${who.map((m) => m.name).join(' & ')} ${h.kind === 'log' ? 'rolled the log' : 'shoved the boulder'} away together: a hidden stash!`, 'grow'); toast('Teamwork! A hidden stash', 1500); } } }

  function killFoe(f, by = []) {
    by = by.filter((m) => m && m.st);   // battle seeds help, but only Sprouts earn coins and trust
    if (f.dead) return; f.dead = true; roam.onKill(f); if (E.stat) E.stat.killsBy[f.F.name] = (E.stat.killsBy[f.F.name] || 0) + 1; scene.remove(f.obj); burst(f.obj.position.x, f.obj.position.y + 0.5, f.obj.position.z, f.F.col, 18, 3); E.kills++;
    { const who = by.filter((m) => !m.out); const pay = Math.max(1, Math.round((2 + E.R.danger * 1.5) * (f.elder ? 5 : 1) * (f.F.metal ? 1.6 : 1) / Math.max(1, who.length)));
      for (const m of who) { addCoins(m.st, pay); m.coinsTrip += pay; bump(m.st, 'kills'); if (f.elder) bump(m.st, 'elders'); if (f.F.metal && f.zapped) bump(m.st, 'metal'); }
      if (who.length) coinPop(f.obj.position, pay * who.length); }
    E.exp = (E.exp || 0) + f.F.exp * f.mult * (f.elder ? 3 : 1);
    const depth = clamp(-f.obj.position.z / LEN, 0, 1); if (!f.elder && Math.random() < 0.75) spawnLoot(rollLoot(depth, 0.25), f.obj.position.x + (Math.random() - 0.5), f.obj.position.z + (Math.random() - 0.5), true);
    feed(`${f.elder ? '👑 ' : ''}${f.F.name} defeated${by.length > 1 ? ' together' : ''}`); if (f.elder) toast('The Elder is beaten! The chest is open.', 2000);
    const near = alive().filter((m) => dist2(m.pos, f.obj.position) < 7); for (const m of near) courage(m, f.elder ? 8 : 2);
    if (by.length > 1) for (let i = 0; i < by.length; i++) for (let j = i + 1; j < by.length; j++) if (!by[i].out && !by[j].out) trust(by[i], by[j], 2);
    if (near.length && Math.random() < 0.5) { const m = near[(Math.random() * near.length) | 0]; say(m, 'cheer', '😆', null); }
  }
  function hurt(m, f) {
    f.cd = 1.2; f.lunge = 0.25; if (m.hurtT > 0 || m.out) return; const s = m.st;
    if (f.taunt && f.taunt.m === m && Math.random() < 0.3 + m.knobs.brave * 0.2 + m.gb.speed) { m.hurtT = 0.35; dmgPop(m.pos, 1.5, 'dodge', 'm'); play(m, 'Cheer', { once: true, ts: 2.4 }); return; }
    { const taken = f.dmg * (1 - m.gb.guard) * (E.veil > 0 ? 0.5 : 1); s.health = Math.max(0, s.health - taken); roam.onHurt(m, f, taken); } m.hurtT = 0.6; s.happy = Math.max(0, s.happy - 1);
    const k = new THREE.Vector3(m.pos.x - f.obj.position.x, 0, m.pos.z - f.obj.position.z).normalize().multiplyScalar(1.1); m.pos.add(k);
    burst(m.pos.x, m.pos.y + 0.6, m.pos.z, '#ff5a6e', 8, 2); if (!(m.onceT > 0)) play(m, 'Shiver', { once: true, ts: 2.2 }); if (m === lead() && navigator.vibrate) try { navigator.vibrate(30); } catch (e) {}
    const mh = maxHealth(s);
    // calls for help: scared ones call early, brave ones late
    if (s.health < mh * (0.35 + (1 - m.knobs.brave) * 0.25) && m.helpT <= 0 && alive().length > 1) { m.helpT = 7; E.help = { m, f, t: 6 };
      say(m, 'call', m.knobs.brave < 0.5 ? '😨' : '😣', `🆘 ${m.name} calls for help!`, { cls: 'help' }); }
    if (s.health <= 0) faint(m);
  }
  function faint(m) {
    m.out = true; m.st.health = 15; m.st.happy = Math.max(0, m.st.happy - 15); const lost = bagUsed(m.st); m.st.bag.items = [];
    play(m, 'SleepDown', { once: true }); m.outT = 0; feed(`💫 ${m.name} fainted! A cloud carries it home${lost ? ` (its bag spilled: ${lost} item${lost === 1 ? '' : 's'} lost)` : ''}.`, 'help');
    for (const o of alive()) { say(o, 'sad', '😢', null); }
    if (E.help && E.help.m === m) E.help = null; updPack();
    if (!alive().length) { setTimeout(() => finish(false, 'faint'), 1200); return; }
    if (lead() === m) { E.lead = E.team.indexOf(alive()[0]); feed(`🎮 You now steer ${lead().name}`); }
  }
  function medFor(m) { return bagCount(m.st, 'med', 'balm') > 0; }
  function heal(healer, target) { bagTake(healer.st, 'med', 'balm', 1); const mh = maxHealth(target.st); target.st.health = Math.min(mh, target.st.health + MEDS.balm.heal); burst(target.pos.x, target.pos.y + 0.9, target.pos.z, '#9cff9c', 12, 1.2);
    if (healer === target) { say(healer, 'happy', '🩹', `🩹 ${healer.name} used a Dew Balm (+${MEDS.balm.heal} ❤️)`); }
    else { bump(healer.st, 'heals'); logAct(healer.st, '🩹', `Healed ${target.name} with a Dew Balm`); say(healer, 'love', '🩹', `🩹 ${healer.name} shares a Dew Balm with ${target.name} (+${MEDS.balm.heal} ❤️)`); setTimeout(() => say(target, 'love', '🥰', null), 600); trust(target, healer, 8, 4); }
    updPack(); }

  // ---------------------------------------------------------------- run
  function start(k, auto = false) {
    region = k; ensureRenderer(); clips = loadedCreatureClips(); mapEl.style.display = 'none'; canvas.style.display = 'block';
    build(k); size(); ui.classList.add('play'); homeBtn.classList.remove('on'); $('.exp-feed').innerHTML = ''; bubsEl.innerHTML = ''; npcEl.classList.remove('on');
    for (const m of E.team) { try { if (m.sp.creature) { m.sp.creature.setBehavior('idle'); m.sp.creature.root.visible = false; } } catch (e) {} m.st.pers.trips = (m.st.pers.trips || 0) + 1; }
    E.phase = 'descend'; E.dT = 0; E.auto = auto; E.AP = { goal: null, t: 0, stuckT: 0, lastP: null, npcStep: 0, npcT: 0, sayT: 4 }; setAuto(auto, true); last = performance.now(); updPack(); loop();
    toast(`${REGIONS[k].icon} ${REGIONS[k].name}`, 2000);
  }
  let last = 0;
  function loop() { raf = requestAnimationFrame(loop); const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now; try { tick(dt * (window.__expTimeScale || 1)); } catch (e) { console.error('explore', e); } if (scene && camera) renderer.render(scene, camera); }
  function stopLoop() { cancelAnimationFrame(raf); raf = 0; }
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tv = new THREE.Vector3(), proj = new THREE.Vector3();

  let catchT = 0;
  /** the world is wide: a friend left far behind (stuck at a shore, or the leader was carried off) hops back beside the leader */
  function worldCatchUp(dt) { catchT -= dt; if (catchT > 0) return; catchT = 1; const L = lead(); if (L.onLedge || L.lvl) return;
    E.team.forEach((m, i) => { if (m === L || m.out || m.onLedge || m.carry) return; if (Math.hypot(m.pos.x - L.pos.x, m.pos.z - L.pos.z) < 34) return; const q = dryNear(L.pos.x + (i % 2 ? 1.4 : -1.4), L.pos.z + 1.2, pathX); m.pos.x = q.x; m.pos.z = q.z; m.pos.y = height(q.x, q.z); m.lvl = 0; m.vel.set(0, 0, 0); burst(q.x, m.pos.y + 0.5, q.z, '#ffffff', 8, 1.5); }); }
  function moveMember(m, mx, mz, speed, dt) {
    if (m.perch) { const moving = camps.perch(m, dt); if (!(m.onceT > 0)) play(m, moving ? 'Walk' : 'Idle', moving ? { ts: 1.4 } : undefined); return 0; }   // climbing a great tree or sitting up in it
    const spd = speed * (1 + (m.gb ? m.gb.speed : 0)); tv.set(mx * spd, 0, mz * spd); m.vel.lerp(tv, 1 - Math.exp(-dt * 10));
    let nx = m.pos.x + m.vel.x * dt, nz = m.pos.z + m.vel.z * dt;
    if (HL && HL.move(m, nx, nz)) { const v = Math.hypot(m.vel.x, m.vel.z);   // on the house's stair or deck
      for (const o of E.team) { if (o === m || o.out || !o.lvl) continue; const ox = m.pos.x - o.pos.x, oz = m.pos.z - o.pos.z, od = Math.hypot(ox, oz); if (od < 0.7 && od > 1e-4) { m.pos.x = o.pos.x + ox / od * 0.7; m.pos.z = o.pos.z + oz / od * 0.7; } }
      if (v > 0.25) { const want = Math.atan2(m.vel.x, m.vel.z); let d2 = want - m.heading; d2 = Math.atan2(Math.sin(d2), Math.cos(d2)); m.heading += d2 * (1 - Math.exp(-dt * 12)); }
      if (!(m.onceT > 0)) { if (v > 0.3) play(m, 'Walk', { ts: clamp(v / 2.2, 0.6, 2.2) }); else play(m, 'Idle'); } return v; }
    if (m.onLedge && E.ledge) { const Lg = E.ledge, dx = nx - Lg.x, dz = nz - Lg.z, d = Math.hypot(dx, dz), rr = Lg.r - 0.4; if (d > rr) { nx = Lg.x + dx / d * rr; nz = Lg.z + dz / d * rr; }
      for (const o of E.team) { if (o === m || o.out || !o.onLedge) continue; const ox = nx - o.pos.x, oz = nz - o.pos.z, od = Math.hypot(ox, oz); if (od < 0.7 && od > 1e-4) { nx = o.pos.x + ox / od * 0.7; nz = o.pos.z + oz / od * 0.7; } }
      m.pos.x = nx; m.pos.z = nz; m.pos.y = Lg.y; const v = Math.hypot(m.vel.x, m.vel.z);
      if (v > 0.25) { const want = Math.atan2(m.vel.x, m.vel.z); let d2 = want - m.heading; d2 = Math.atan2(Math.sin(d2), Math.cos(d2)); m.heading += d2 * (1 - Math.exp(-dt * 12)); }
      if (!(m.onceT > 0)) { if (v > 0.3) play(m, 'Walk', { ts: clamp(v / 2.2, 0.6, 2.2) }); else play(m, 'Idle'); } return v; }
    if (E.ledge && Math.hypot(nx - E.ledge.x, nz - E.ledge.z) < E.ledge.r + 0.3) { const dx = nx - E.ledge.x, dz = nz - E.ledge.z, d = Math.hypot(dx, dz) || 1; nx = E.ledge.x + dx / d * (E.ledge.r + 0.3); nz = E.ledge.z + dz / d * (E.ledge.r + 0.3); }
    if (!isWorld) { const hw = GRIDON ? GRID.half : 12; nx = clamp(nx, pathX(nz) - hw, pathX(nz) + hw); nz = clamp(nz, -LEN + 1.6, 3.5); }
    for (const c of E.colliders) { const dx = nx - c.x, dz = nz - c.z, d = Math.hypot(dx, dz), rr = c.r + 0.35; if (d < rr && d > 1e-4) { nx = c.x + dx / d * rr; nz = c.z + dz / d * rr; } }
    for (const o of E.team) { if (o === m || o.out) continue; const dx = nx - o.pos.x, dz = nz - o.pos.z, d = Math.hypot(dx, dz); if (d < 0.75 && d > 1e-4) { nx = o.pos.x + dx / d * 0.75; nz = o.pos.z + dz / d * 0.75; } }
    if (isWorld) { const q = worldStep(m.pos.x, m.pos.z, nx, nz, pathX); nx = q.x; nz = q.z; }   // water stops a Sprout: slide along the shore
    m.pos.x = nx; m.pos.z = nz; m.pos.y = height(nx, nz) - (inRiver(nx, nz) ? 0.35 : 0);
    const v = Math.hypot(m.vel.x, m.vel.z);
    if (v > 0.25) { const want = Math.atan2(m.vel.x, m.vel.z); let d = want - m.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); m.heading += d * (1 - Math.exp(-dt * 12)); }
    if (!(m.onceT > 0)) { if (v > 0.3) play(m, 'Walk', { ts: clamp(v / 2.2, 0.6, 2.2) }); else play(m, m.st.energy < 5 ? 'Shiver' : 'Idle'); }
    return v;
  }
  function goTo(m, x, z, dt, near = 0.6, fast = 1) {
    if (HL && m !== lead()) { const L = lead(), r = HL.navStep(m, x, z, L.lvl && HL.onUpper(x, z) ? 1 : 0); if (r && !r.last) { const d0 = Math.hypot(x - m.pos.x, z - m.pos.z); goRaw(m, r.x, r.z, dt, 0.2, fast); return Math.max(d0, near + 1); } }
    if (GL && m !== lead()) { const r = GL.navStep(m, x, z); if (r && !r.last) { const d0 = Math.hypot(x - m.pos.x, z - m.pos.z); goRaw(m, r.x, r.z, dt, 0.2, fast); return Math.max(d0, near + 1); } }
    return goRaw(m, x, z, dt, near, fast); }
  function goRaw(m, x, z, dt, near = 0.6, fast = 1) { if (isWorld) { const w = worldGuide(m.pos.x, m.pos.z, x, z, pathX); if (w) { const d0 = Math.hypot(x - m.pos.x, z - m.pos.z); x = w.x; z = w.z; const dx = x - m.pos.x, dz = z - m.pos.z, d = Math.hypot(dx, dz) || 1; moveMember(m, dx / d, dz / d, 3.6 * fast * 1.3, dt); return Math.max(d0, near + 1); } } const dx = x - m.pos.x, dz = z - m.pos.z, d = Math.hypot(dx, dz); const L = lead(); const far = dist2(m.pos, L.pos) > 9 ? 1.5 : 1;
    const sp2 = 3.6 * fast * far * (m.st.energy < 5 ? 0.6 : 1) * (inRiver(m.pos.x, m.pos.z) && !m.gb.wade ? 0.6 : 1); if (d > near) moveMember(m, dx / d, dz / d, sp2, dt); else moveMember(m, 0, 0, 0, dt); return d; }
  function nearestFoe(p, r) { let best = null; for (const f of E.foes) { if (f.dead) continue; const d = dist2(f.obj.position, p); if (d < r && (!best || d < best.d)) best = { f, d }; } return best; }

  // companion brain: help, heal, protect, carry, harvest, forage, follow, chat
  function companion(m, dt) {
    const L = lead(), s = m.st, mh = maxHealth(s), K = m.knobs, A = m.ai;
    // 1. heal myself, or a friend who asked
    if (s.health < mh * 0.3 && medFor(m)) { heal(m, m); return; }
    if (A.task && A.task.kind === 'heal') { const t = A.task.m; if (t.out || t.st.health > maxHealth(t.st) * 0.7 || !medFor(m)) A.task = null; else { if (goTo(m, t.pos.x, t.pos.z, dt, 1.1, 1.3) < 1.2) { heal(m, t); A.task = null; } return; } }
    // 2. answer a call for help (trust and kindness decide how fast)
    if (E.help && E.help.m !== m && !E.help.f.dead) { const h = E.help, tr = trustOf(s, h.m.key); if (!A.answered || A.answered !== h) { A.answered = h; if (tr > 15 || K.brave > 0.5 || Math.random() < 0.6) { A.task = { kind: 'help', f: h.f, who: h.m }; say(m, 'cheer', '😤', `🛡️ ${m.name} runs to protect ${h.m.name}`); trust(h.m, m, 4, 1); } else say(m, 'scared', '😨', `${m.name} is too scared to help ${h.m.name}…`); } }
    if (A.task && A.task.kind === 'help') { const f = A.task.f; if (f.dead) { A.task = null; } else { if (goTo(m, f.obj.position.x, f.obj.position.z, dt, 1.5, 1.35) < 2.3) attack(m); return; } }
    // 3. carry loot for a friend with a full bag
    if (A.task && A.task.kind === 'carry') { const it = A.task.it; if (!E.loot.includes(it) || bagRoom(s, it.l) <= 0) A.task = null; else { if (goTo(m, it.x, it.z, dt, 0.5, 1.2) < 0.9) { pickUp(m, it); A.task = null; } return; } }
    // 4. harvest a geode with the leader
    if (A.task && A.task.kind === 'geode') { const g = A.task.g; if (g.done) A.task = null; else { if (goTo(m, g.x + (m.idx === 1 ? -1.2 : 1.2), g.z + 0.9, dt, 0.4) < 0.6) { g.helpers.add(m); play(m, 'Cheer', { ts: 0.8 }); } return; } }
    // 4b. push a heavy log or boulder with a friend
    if (A.task && A.task.kind === 'push') { const h = A.task.h; if (h.done) A.task = null; else { const sp = pushSpot(h, m); if (goTo(m, sp.x, sp.z, dt, 0.3, 1.25) < 0.6) { h.helpers.add(m); m.heading = Math.atan2(h.x - m.pos.x, h.z - m.pos.z); play(m, 'Walk', { ts: 0.55 }); } return; } }
    // 5. a hurt friend without meds: go share
    if (medFor(m)) for (const o of alive()) if (o !== m && o.st.health < maxHealth(o.st) * 0.4 && !medFor(o) && o.medAsk) { A.task = { kind: 'heal', m: o }; o.medAsk = false; return; }
    autoAbil(m);
    // 6. scared Sprouts keep away from foes when hurt
    const nf = nearestFoe(m.pos, 3.2);
    if (nf && K.brave < 0.45 && s.health < mh * 0.6) { const dx = m.pos.x - nf.f.obj.position.x, dz = m.pos.z - nf.f.obj.position.z, d = Math.hypot(dx, dz) || 1; moveMember(m, dx / d, dz / d, 3.8, dt); if (m.emoT <= 0) { m.emo = '😨'; m.emoT = 1.5; } return; }
    // 6b. team tactics: focus the leader's target, or one distracts while the others hit from behind
    if (E.tactic === 'gather' && !nearestFoe(m.pos, 4) && rts.companionGather(m, dt, goTo)) return;
    if (E.tactic === 'focus' || E.tactic === 'flank') { const f = tacTarget(); if (f) { const fp = f.obj.position;
      if (E.tactic === 'flank' && E.decoy === m) { const d = goTo(m, fp.x, fp.z, dt, 1.7, 1.25); if (d < 3.4) taunt(m, f); if (d < 2.5) attack(m); return; }
      if (E.tactic === 'flank' && E.decoy) { const sp = flankSpot(f, m); const d = goTo(m, sp.x, sp.z, dt, 0.35, 1.35); if (d < 0.8 || (dist2(m.pos, fp) < 2.4 + f.r && behind(f, m.pos))) { m.heading = Math.atan2(fp.x - m.pos.x, fp.z - m.pos.z); attack(m); } return; }
      if (goTo(m, fp.x, fp.z, dt, 1.5, 1.2) < 2.4) attack(m); return; } }
    // 7. protect: foes near the leader or me; adventurous ones seek them out
    const threat = nearestFoe(L.pos, 3.5) || nearestFoe(m.pos, 2.8) || (Math.random() < 1 && K.seekFoes > 0.6 ? nearestFoe(m.pos, 7) : null);
    if (threat && (K.brave > 0.3 || dist2(threat.f.obj.position, m.pos) < 1.8)) { if (goTo(m, threat.f.obj.position.x, threat.f.obj.position.z, dt, 1.5) < 2.4) attack(m); return; }
    // 8. curious ones grab loot nearby (only if the leader is close)
    if (K.seekLoot > 0.5 && dist2(m.pos, L.pos) < 8) { let best = null; for (const it of E.loot) { if (it.l.k === 'quest' && false) continue; if (it.claim && it.claim !== m) continue; if (!it.ledge !== !m.onLedge) continue; const d = dist2(it, m.pos); if (d < 5.5 && bagRoom(s, it.l) > 0 && (!best || d < best.d)) best = { it, d }; }
      if (best) { if (goTo(m, best.it.x, best.it.z, dt, 0.5) < 0.9) { pickUp(m, best.it); if (Math.random() < 0.4) say(m, 'curious', '🤩', `🔍 ${m.name} found something shiny`); } return; } }
    // 9. follow the leader
    const off = [[0, 0], [-1.4, 1.3], [1.4, 1.3]][m.idx] || [0, 1.6], fx = L.pos.x + off[0] * K.follow / 2, fz = L.pos.z + off[1] * K.follow / 2;
    goTo(m, fx, fz, dt, 0.9);
  }
  // little conversations between two Sprouts that are close: news, jokes, worries. Trust grows.
  const TOPICS = [
    { a: 'tell', ea: '🌼', b: 'happy', eb: '😊', line: (a, b) => `💬 ${a.name} tells ${b.name} about the flowers` },
    { a: 'funny', ea: '😝', b: 'funny', eb: '😂', line: (a, b) => `😂 ${a.name} makes a funny noise and ${b.name} giggles` },
    { a: 'curious', ea: '🤔', b: 'tell', eb: '💡', line: (a, b) => `💬 ${a.name} asks ${b.name} which way to go` },
    { a: 'scared', ea: '😟', b: 'love', eb: '🤗', line: (a, b) => `🤗 ${a.name} is worried, ${b.name} cheers it up` },
    { a: 'tell', ea: '👀', b: 'curious', eb: '😮', line: (a, b) => `💬 ${a.name} points out something behind the rocks to ${b.name}` },
    { a: 'happy', ea: '🥰', b: 'love', eb: '🥰', line: (a, b) => `💞 ${a.name} and ${b.name} are glad to be together` },
  ];
  function chatter(dt) {
    const team = alive(); if (team.length < 2) return;
    for (const m of team) { m.chatT -= dt * (0.5 + m.knobs.chatty); if (m.chatT > 0) continue; m.chatT = 10 + Math.random() * 14;
      const o = team.filter((x) => x !== m && dist2(x.pos, m.pos) < 4)[0]; if (!o || nearestFoe(m.pos, 6)) continue;
      // shy Sprouts only chat with friends they trust
      if (m.st.pers.fam === 'shy' && m.st.pers.stage === 0 && trustOf(m.st, o.key) < 25) { say(m, 'shy', '😳', Math.random() < 0.3 ? `😳 ${m.name} wants to say something to ${o.name}, but is shy` : null); trust(m, o, 1, 1); continue; }
      const T = TOPICS[(Math.random() * TOPICS.length) | 0]; say(m, T.a, T.ea, T.line(m, o)); setTimeout(() => { if (E) say(o, T.b, T.eb, null); }, 700); trust(m, o, 1.5, 1.5); }
  }

  // doors of the Stripe Jaw hall: a button appears while the leader stands by one (key F does the same)
  let doorBtn = null;
  function doorUse() { const L = lead(), d = GL && GL.doorNear && L && GL.doorNear(L.pos.x, L.pos.z); if (!d) return; d.set(!d.shut); toast(d.shut ? `🚪 The ${d.name} door is shut` : `🚪 The ${d.name} door is open`, 1400); feed(d.shut ? `🚪 Door shut: Stripe Jaw cannot get into the ${d.name}` : `🚪 Door opened to the ${d.name}`); }
  function doorTick(dt) { if (!GL || !GL.update) { if (doorBtn) doorBtn.hidden = true; return; } { const L0 = lead(); GL.update(dt, L0 && L0.pos); }
    if (!doorBtn) { doorBtn = document.createElement('button'); doorBtn.type = 'button'; doorBtn.className = 'exp-door'; doorBtn.addEventListener('click', doorUse); ui.appendChild(doorBtn); }
    const L = lead(), d = L && GL.doorNear(L.pos.x, L.pos.z), txt = d ? (d.shut ? '🚪 Open door' : '🚪 Close door') : ''; doorBtn.hidden = !d; if (d && doorBtn.textContent !== txt) doorBtn.textContent = txt; }
  function tick(dt) {
    if (!E) return; E.t += dt;
    for (const m of E.team) { m.mixer.update(dt); if (m.onceT > 0) { m.onceT -= dt; if (m.onceT <= 0) m.cur = null; } if (m.ringT < 1) { m.ringT = Math.min(1, m.ringT + dt * 2.6); m.ring.scale.setScalar(0.5 + m.ringT * 2.4); m.ring.material.opacity = 0.9 * (1 - m.ringT); } }
    for (const mi of E.mists) { mi.position.x += mi.userData.v * dt; }
    E.lift.userData.ring.scale.setScalar(1 + Math.sin(E.t * 3) * 0.06); E.lift.userData.cloud.position.y = 9 + Math.sin(E.t * 0.8) * 0.3;
    for (const it of E.loot) { if (it.pull && !it.pull.out) { const P = it.pull.pos, dx = P.x - it.x, dz = P.z - it.z, d = Math.hypot(dx, dz); if (d > 0.4) { const st2 = Math.min(d, dt * 9); it.x += dx / d * st2; it.z += dz / d * st2; it.obj.position.set(it.x, (it.ledge && E.ledge ? E.ledge.y : height(it.x, it.z)) + Math.sin(Math.min(1, d / 6) * Math.PI) * 0.6, it.z); } else { const who = it.pull; it.pull = null; if (it.pop >= 1) pickUp(who, it); } }
      it.t += dt; it.gem.rotation.y += dt * 1.8; it.gem.position.y = 0.55 + Math.sin(it.t * 2.4) * 0.08; if (it.pop < 1) { it.pop = Math.min(1, it.pop + dt * 4); it.obj.scale.setScalar(Math.max(0.01, it.pop)); } }
    for (let i = E.fx.length - 1; i >= 0; i--) { const p = E.fx[i]; p.t += dt; if (!p.line) { p.v.y -= 6 * dt; p.m.position.addScaledVector(p.v, dt); } p.m.material.opacity = 1 - p.t / p.life; if (p.t > p.life) { scene.remove(p.m); p.m.geometry.dispose(); p.m.material.dispose(); E.fx.splice(i, 1); } }
    if (E.blast) { const b = E.blast; b.t += dt; if (!b.mesh) { b.mesh = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 48), new THREE.MeshBasicMaterial({ color: b.col, transparent: true, side: THREE.DoubleSide, depthWrite: false })); b.mesh.rotation.x = -Math.PI / 2; b.mesh.position.set(b.x, height(b.x, b.z) + 0.2, b.z); scene.add(b.mesh); }
      b.mesh.scale.setScalar(0.3 + b.t * b.rad * 2); b.mesh.material.opacity = 1 - b.t * 2; if (b.t > 0.5) { scene.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh.material.dispose(); E.blast = null; } }
    if (E.npc) { E.npc.sign.position.y = height(E.npc.x, E.npc.z) + 2.3 + Math.sin(E.t * 2) * 0.1; }
    // bubbles over heads
    for (const m of E.team) { if (!m.bub) continue; m.bubT -= dt; if (m.bubT <= 0 || m.out) { m.bub.style.opacity = '0'; continue; }
      proj.set(m.pos.x, m.pos.y + 1.75, m.pos.z).project(camera); m.bub.style.transform = `translate(${(proj.x + 1) / 2 * innerWidth}px,${(1 - proj.y) / 2 * innerHeight}px) translate(-50%,-100%)`; }
    for (const m of E.team) m.emoT = Math.max(0, m.emoT - dt);
    updNums(dt);

    if (E.phase === 'descend') {
      E.dT += dt; const t = clamp(E.dT / 3.2, 0, 1);
      for (const m of E.team) { const y0 = height(m.pos.x, m.pos.z), tt = clamp(t * 1.1 - m.idx * 0.06, 0, 1); m.pos.y = y0 + (1 - tt) * (1 - tt) * 18; m.holder.position.copy(m.pos); m.holder.rotation.y = m.heading + Math.sin(E.t * 2 + m.idx) * 0.3; m.glider.visible = m.stem.visible = tt < 0.98; m.glider.rotation.z = Math.sin(E.t * 2.2 + m.idx) * 0.2; m.mark.visible = false; }
      const L = lead(); camLook.set(L.pos.x, L.pos.y + 0.6, L.pos.z); camPos.set(L.pos.x + 2.5, L.pos.y + 4 + (1 - t) * 3, L.pos.z + 9); camera.position.copy(camPos); camera.lookAt(camLook);
      if (t >= 1) { E.phase = 'play'; for (const m of E.team) play(m, 'Cheer', { once: true }); if (!tripRestore()) toast(E.team.length > 1 ? 'Stick together, forage, and come back to the Cloud Lift!' : 'Forage, fight, and come back to the Cloud Lift!', 2600);
        if (E.team.length > 1) setTimeout(() => { if (!E) return; const a = E.team[1]; say(a, 'happy', '😊', `💬 ${a.name} babbles hello to ${E.team[0].name}`); }, 900); }
      return;
    }
    if (E.phase !== 'play') return;
    if (E.ledge) { const pd = E.ledge.pad; pd.puffs.rotation.y += dt * 1.5; pd.obj.children[0].scale.setScalar(1 + Math.sin(E.t * 3) * 0.08); }
    if (E.ride) { rideTick(dt); hud(); return; }
    E.veil = Math.max(0, (E.veil || 0) - dt);
    E.comboCd = Math.max(0, (E.comboCd || 0) - dt); if (E.sum) for (const k in E.sum) E.sum[k] = Math.max(0, E.sum[k] - dt); spawnsTick(dt); castsTick(dt); if (E.stat) E.stat.depth = Math.max(E.stat.depth, Math.round(-lead().pos.z)); if (E.help) { E.help.t -= dt; if (E.help.t <= 0) E.help = null; }
    // needs: exploring is tiring, the cold more so
    const drain = dt / 60; for (const m of alive()) { const s = m.st; s.energy = Math.max(0, s.energy - drain * (6 + (m.gb.warm ? 0 : E.cold) * 8)); if (m.gb.regen && !nearestFoe(m.pos, 6)) s.health = Math.min(maxHealth(s), s.health + m.gb.regen * dt); m.abCd = Math.max(0, m.abCd - dt); s.hunger = Math.max(0, s.hunger - drain * 2); s.thirst = Math.max(0, s.thirst - drain * 2.5); m.atkCd = Math.max(0, m.atkCd - dt); m.helpT = Math.max(0, m.helpT - dt);
      if (m.hurtT > 0) { m.hurtT -= dt; m.model.visible = Math.floor(m.hurtT * 20) % 2 === 0; } else m.model.visible = true;
      // hurt and no meds: ask a friend
      if (s.health < maxHealth(s) * 0.4 && !medFor(m) && !m.medAsk && !m.medAskT && alive().some((o) => o !== m && medFor(o))) { m.medAsk = true; m.medAskT = 12; say(m, 'sad', '🥺', `🩹 ${m.name} has no meds and asks for a Dew Balm${m !== lead() && medFor(lead()) ? ` · walk ${lead().name} over to share` : ''}`, { cls: 'help' }); }
      if (m.medAskT) m.medAskT = Math.max(0, m.medAskT - dt); }
    // the leader shares meds too: walk up to a friend who asked and the leader hands over a balm; at very low health it uses one itself
    const L = lead();
    if (!L.out && medFor(L)) { if (L.st.health < maxHealth(L.st) * 0.25) heal(L, L); else for (const m of alive()) if (m !== L && m.medAsk && dist2(m.pos, L.pos) < 2.6) { heal(L, m); m.medAsk = false; break; } }
    // the leader: player-steered
    const kx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    const kz = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
    let mx = clamp(joy.x + kx, -1, 1), mz = clamp(joy.y + kz, -1, 1); const mm = Math.hypot(mx, mz); if (mm > 1) { mx /= mm; mz /= mm; }
    if (camMode !== 'follow' && camMode !== 'top' && (mx || mz)) { let fx = camLook.x - camera.position.x, fz = camLook.z - camera.position.z; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;   // up on the stick = away from the camera
      const rx = -fz, rz = fx, wx = rx * mx - fx * mz, wz = rz * mx - fz * mz; mx = wx; mz = wz; }
    if (camMode === 'free') {   // the stick moves the camera, not the Sprout
      const jx = clamp(joy.x + kx, -1, 1), jz = clamp(joy.y + kz, -1, 1); freeAt.x += jx * 17 * dt; freeAt.z += jz * 17 * dt;
      if (isWorld) { freeAt.x = clamp(freeAt.x, BOUNDS.x0 + 4, BOUNDS.x1 - 4); freeAt.z = clamp(freeAt.z, BOUNDS.z1 + 4, BOUNDS.z0 - 4); } else { freeAt.z = clamp(freeAt.z, -LEN, 4); freeAt.x = clamp(freeAt.x, pathX(freeAt.z) - 14, pathX(freeAt.z) + 14); }
      mx = 0; mz = 0; }
    else if (E.call && (Math.abs(mx) > 0.15 || Math.abs(mz) > 0.15)) E.call = null;   // taking the stick back cancels the call
    if (E.auto && (Math.abs(mx) > 0.15 || Math.abs(mz) > 0.15)) setAuto(false);   // touching the stick takes over
    if (E.call && !E.auto) { E.call.t += dt; const dC = goTo(L, E.call.x, E.call.z, dt, 0.9, 1.25); if (dC < 1.1 || E.call.t > 90) { E.call = null; toast(`📣 ${L.name} arrived`, 1000); } }
    else if (E.auto) autoLead(L, dt); else moveMember(L, mx, mz, 3.6 * (L.st.energy < 5 ? 0.55 : 1) * (inRiver(L.pos.x, L.pos.z) && !L.gb.wade ? 0.6 : 1), dt);
    if (L.st.health < maxHealth(L.st) * 0.25 && medFor(L) && !L.selfHealT) { heal(L, L); L.selfHealT = 4; } if (L.selfHealT) L.selfHealT = Math.max(0, L.selfHealT - dt);
    tacticTick(dt); heavyTick(dt); rts.tick(dt); squads.tick(dt); camps.tick(dt); quest.tick(dt); doorTick(dt); if (E.roam) roam.tick(dt); if (E.phase === 'play' && Date.now() - (E.tripAt || 0) > 8000) tripSave(false);
    if (WORLD) { if (camMode === 'free') WORLD.update(freeAt.x, freeAt.z, E.t); else WORLD.update(lead().pos.x, lead().pos.z, E.t); worldCatchUp(dt); if (fogTo && scene.fog) { scene.fog.color.lerp(fogTo, 1 - Math.exp(-dt * 1.2)); scene.fog.far += (fogFar - scene.fog.far) * (1 - Math.exp(-dt * 1.2)); scene.fog.near = scene.fog.far * 0.35; } }
    if (HB) { const L = lead(), p = HOUSE.toLocal(L.pos.x, L.pos.z), under = !L.lvl && p.x > -6.2 && p.x < 6.2 && p.z > -4.6 && p.z < 4.8;
      const inRoom = !!(L.lvl && HL.inRoom(L.pos.x, L.pos.z)); E.inHouse = under ? 'under' : inRoom ? 'room' : ''; HB.upper.visible = !under; HB.roof.visible = !under && !inRoom; for (const n of HB.glow) if (n.material.emissiveIntensity != null) n.material.emissiveIntensity = 1.9 + Math.sin(E.t * 2.3) * 0.35; }
    // companions
    for (const m of alive()) if (m !== L) companion(m, dt);
    for (const m of E.team) { if (m.out) { m.outT = (m.outT || 0) + dt; m.holder.position.set(m.pos.x, m.pos.y + m.outT * m.outT * 3, m.pos.z); if (m.outT > 3) m.holder.visible = false; continue; }
      m.holder.position.copy(m.pos); m.holder.rotation.y = m.heading; m.glider.visible = m.stem.visible = false; m.mark.visible = m === L && E.team.length > 1;
      // fight moves on top of the clips: a lunge into each attack, a flinch when hit
      { m.swingT = Math.max(0, (m.swingT || 0) - dt); const sw = m.swingT > 0 ? Math.sin((1 - m.swingT / 0.34) * Math.PI) : 0, fl = m.hurtT > 0.3 ? (m.hurtT - 0.3) / 0.3 : 0;
        const lean = sw * 0.32 - fl * 0.28; m.model.rotation.order = 'YXZ'; m.model.rotation.x += (lean - m.model.rotation.x) * Math.min(1, dt * 18);
        if (sw > 0) { m.holder.position.x += Math.sin(m.heading) * sw * 0.28; m.holder.position.z += Math.cos(m.heading) * sw * 0.28; } } }
    chatter(dt);
    // foes: chase the nearest Sprout
    for (const f of E.foes) { if (f.dead) continue; const o = f.obj; f.phase += dt; f.cd = Math.max(0, f.cd - dt);
      if (f.burn) { f.burn -= dt; f.hp -= dt * 6; f.burnAcc = (f.burnAcc || 0) + dt * 6; if (f.burnAcc >= 5) { dmgPop(f.obj.position, 1.3 * f.obj.scale.y, Math.round(f.burnAcc), 'w', 'burn'); f.burnAcc = 0; } if (f.hp <= 0) { killFoe(f, f.hitBy ? [...f.hitBy] : []); continue; } }
      if (f.taunt) { f.taunt.t -= dt; if (f.taunt.t <= 0 || f.taunt.m.out) f.taunt = null; }
      let tgt = null, d = 1e9, best = 1e9; for (const m of alive()) { if (m.onLedge || m.lvl || m.perch) continue; const dd = dist2(m.pos, o.position); let sc = dd - (f.threat ? Math.min(2.5, (f.threat.get(m) || 0) / 15) : 0); if (f.taunt && f.taunt.m === m && dd < f.sense * 1.7) sc -= 50; if (sc < best) { best = sc; d = dd; tgt = m; } }
      { const lim = tgt && !(f.taunt && f.taunt.m === tgt) ? d : (tgt ? 0 : 1e9); const ru = rts.targetFor(f, lim); if (ru) { tgt = ru.u; d = ru.d; } const su = squads.targetFor(f, ru ? ru.d : lim); if (su) { tgt = su.u; d = su.d; } }
      if (f.pack) { const P = f.pack; if (P.tgt && (P.until < E.t || P.tgt.dead || (P.tgt.st && P.tgt.st.health <= 0))) P.tgt = null;   // a pack shares one target: when one Swarmer spots you, all of them rush
        if (tgt && d < f.sense && !P.tgt) { P.tgt = tgt; P.until = E.t + 9; if (!P.called || E.t - P.called > 12) { P.called = E.t; feed(`🐜 A swarm of ${P.n} Swarmers is rushing ${tgt.name || 'your squad'}!`, 'help'); } } else if (tgt && d < f.sense) P.until = E.t + 9;
        if (P.tgt && (!tgt || d >= f.sense)) { tgt = P.tgt; d = Math.hypot(tgt.pos.x - o.position.x, tgt.pos.z - o.position.z) || 0.01; f.rush = true; } else f.rush = false; }
      const chase = tgt && (f.rush || d < f.sense || tgt.isUnit || (f.taunt && f.taunt.m === tgt && d < f.sense * 1.7)) && tgt.pos.z < 2.5 && Math.hypot(tgt.pos.x - LIFT.x, tgt.pos.z - LIFT.z) > 2.6 && !(f.frozen > 0);
      let tx = 0, tz = 0, sp2 = 0;
      if (f.frozen > 0) { f.frozen -= dt; }
      else if (chase) { tx = (tgt.pos.x - o.position.x) / d; tz = (tgt.pos.z - o.position.z) / d; if (isWorld) { const w = worldGuide(o.position.x, o.position.z, tgt.pos.x, tgt.pos.z, pathX); if (w) { const wd = Math.hypot(w.x - o.position.x, w.z - o.position.z) || 1; tx = (w.x - o.position.x) / wd; tz = (w.z - o.position.z) / wd; } } if (HL || GL) { const w = (HL || GL).navStep(f.navA || (f.navA = { pos: o.position, lvl: 0 }), tgt.pos.x, tgt.pos.z, 0); if (w && !w.last) { const wd = Math.hypot(w.x - o.position.x, w.z - o.position.z) || 1; tx = (w.x - o.position.x) / wd; tz = (w.z - o.position.z) / wd; } } sp2 = f.speed * (f.lunge > 0 ? 1.8 : 1); if (d < f.r + 0.55 && f.cd <= 0) { if (tgt.soldier) squads.hurtUnit(tgt, f); else if (tgt.isUnit) rts.hurtUnit(tgt, f); else hurt(tgt, f); } }
      else { const rg = rts.raidGoal(f); if (rg) f.wander = new THREE.Vector3(rg.x, 0, rg.z); else if (!f.wander || Math.random() < dt * 0.25) { const a = Math.random() * 6.28; f.wander = new THREE.Vector3(f.home.x + Math.cos(a) * 3, 0, f.home.z + Math.sin(a) * 3); }
        const wx = f.wander.x - o.position.x, wz = f.wander.z - o.position.z, wd = Math.hypot(wx, wz); if (wd > 0.3) { tx = wx / wd; tz = wz / wd; sp2 = f.speed * 0.35; } }
      if (!chase || d > f.r + 0.45) { const fx = o.position.x + tx * sp2 * dt, fz = o.position.z + tz * sp2 * dt; if (isWorld) { const q = worldStep(o.position.x, o.position.z, fx, fz, pathX); o.position.x = q.x; o.position.z = q.z; } else { o.position.x = fx; o.position.z = fz; } }
      f.lunge = Math.max(0, f.lunge - dt); if (sp2 > 0) o.rotation.y = Math.atan2(tx, tz);
      const gy = height(o.position.x, o.position.z); o.position.y = f.F.float ? gy + 0.5 + Math.sin(f.phase * 3) * 0.15 : gy + (f.frozen > 0 ? 0 : Math.abs(Math.sin(f.phase * (chase ? 9 : 4))) * 0.12);
      f.body.scale.y = (f.type === 'thorn' ? 0.6 : f.type === 'rot' ? 1.05 : 0.85) * (1 + Math.sin(f.phase * 8) * 0.06); if (o.userData.cloud) { o.userData.cloud.position.x = Math.sin(f.phase * 1.3) * 0.08; o.userData.cloud.rotation.y += dt * 0.6; }
      f.body.material.emissive.set(f.flash > 0 ? '#ffffff' : f.frozen > 0 ? '#5fc8ff' : f.burn > 0 ? '#ff6a2a' : f.type === 'wisp' ? f.F.col : '#000000'); f.body.material.emissiveIntensity = f.flash > 0 ? 0.9 : f.frozen > 0 || f.burn > 0 ? 0.6 : f.type === 'wisp' ? 0.6 : 0; f.flash = Math.max(0, f.flash - dt);
      if (f.hb.visible) { f.hbFg.scale.x = Math.max(0.001, f.hp / f.max); f.hbFg.position.x = -0.43 * (1 - f.hbFg.scale.x); f.hb.quaternion.copy(camera.quaternion); }
      if (d < f.sense) f.hb.visible = true; }
    // the leader picks up what it walks over
    for (let i = E.loot.length - 1; i >= 0; i--) { const it = E.loot[i]; if (it.pop >= 1 && !it.ledge === !L.onLedge && dist2(it, L.pos) < 0.95) pickUp(L, it); }
    for (const it of E.loot) if (it.full && dist2(it, it.full.pos) > 2.5 && it.claim !== it.full) it.full = it.claim ? it.full : null;
    // geodes: one Sprout chips slowly, two together crack it fast
    for (const g of E.geodes) { if (g.done) continue; g.helpers = g.helpers || new Set(); const near = alive().filter((m) => dist2(m.pos, g) < 2.0); for (const m of near) g.helpers.add(m); for (const m of [...g.helpers]) if (m.out || dist2(m.pos, g) > 2.4) g.helpers.delete(m);
      if (dist2(L.pos, g) < 2.0 && !g.called && alive().length > 1) { g.called = true; const buddy = alive().filter((m) => m !== L).sort((a, b) => trustOf(L.st, b.key) - trustOf(L.st, a.key))[0]; buddy.ai.task = { kind: 'geode', g }; say(L, 'call', '📣', `📣 ${L.name} calls ${buddy.name} to help crack the geode`); }
      const n = g.helpers.size; if (n) { g.prog += dt * (n >= 2 ? 0.35 : 0.11); g.obj.rotation.y += dt * 0.4 * n; g.obj.position.y = height(g.x, g.z) + 0.6 + Math.sin(E.t * 30) * 0.02 * n; if (Math.random() < dt * 6) burst(g.x, g.obj.position.y + 0.6, g.z, '#b8f2ff', 2, 1.2); }
      if (g.prog >= 1) { g.done = true; scene.remove(g.obj); burst(g.x, height(g.x, g.z) + 1, g.z, '#b8f2ff', 30, 3); const hs = [...g.helpers];
        spawnLoot({ k: 'dew', n: 25 + E.R.danger * 15 * (hs.length >= 2 ? 1.5 : 1) | 0 }, g.x + 1.2, g.z + 1.2, true); spawnLoot(rollLoot(0.8, 0.3), g.x - 1.2, g.z + 1.2, true); if (hs.length >= 2) spawnLoot(rollLoot(1, 0.45), g.x, g.z + 1.8, true);
        feed(hs.length >= 2 ? `💎 ${hs.map((m) => m.name).join(' & ')} cracked a geode together (bonus loot!)` : `💎 ${hs[0] ? hs[0].name : 'The team'} cracked a geode`);
        for (const m of hs) bump(m.st, 'geodes');
        if (hs.length >= 2) { trust(hs[0], hs[1], 4); for (const m of hs) { say(m, 'cheer', '🥳', null); if (m.ai.task && m.ai.task.kind === 'geode') m.ai.task = null; } } } }
    // the chest
    const C = E.chest; if (C && !C.open && Math.hypot(C.x - L.pos.x, C.z - L.pos.z) < 1.6) { if (E.elder && !E.elder.dead) { if (!C.warned) { C.warned = true; toast('Beat the Elder to open the chest!', 1800); } } else openChest(); }
    if (C && C.open) C.lid.rotation.x = Math.min(1.9, C.lid.rotation.x + dt * 3);
    if (E.ledge) { const Lg = E.ledge;
      if (!L.onLedge && nearPad(L) && !Lg.hinted) { Lg.hinted = true; const n = nimbusOf(); if (n) say(n, 'cheer', '☁️', `☁️ A cloud swirl! ${n.name} can summon a Nimbus Cloud up to the sky ledge. Tap ☁️`, { cls: 'grow' }); else toast('A cloud swirl… only a Nimbus Sprout can ride it up to the sky ledge', 2400); }
      if (L.onLedge && !Lg.chest.open && Math.hypot(Lg.chest.x - L.pos.x, Lg.chest.z - L.pos.z) < 1.5) openSkyChest();
      if (Lg.chest.open) Lg.chest.lid.rotation.x = Math.min(1.9, Lg.chest.lid.rotation.x + dt * 3); }
    { const o = powOwner(); if (o) { const A = o.m.abil, ride = o.down || (A.id === 'nimbus' && nearPad(o.m)); powBtn.querySelector('.ic').textContent = ride ? '☁️' : A.icon; powBtn.querySelector('small').textContent = o.down ? 'RIDE DOWN' : ride ? 'RIDE UP' : A.name.toUpperCase();
      powBtn.querySelector('.cd').style.height = ride || A.id === 'nimbus' ? '0%' : (o.m.abCd / A.cd * 100) + '%'; powBtn.classList.toggle('go', !!ride); powBtn.title = `${o.m.name}: ${A.name} · ${A.desc}`; } }
    // NPC + lift buttons
    const nearNpc = E.npc && dist2(L.pos, E.npc) < 2.6; talkBtn.classList.toggle('on', !!nearNpc); if (!nearNpc && npcEl.classList.contains('on') && E.npc && dist2(L.pos, E.npc) > 4) npcEl.classList.remove('on');
    if (nearNpc && !E.npc.greeted) { E.npc.greeted = true; say(L, 'curious', '👀', `${E.R.npc.icon} ${L.name} spots ${E.R.npc.name}. Tap 💬 Talk.`); }
    const nearLift = Math.hypot(L.pos.x - LIFT.x, L.pos.z - LIFT.z) < 2.2; E.near = nearLift; homeBtn.classList.toggle('on', nearLift && E.t > 4);
    const P = comboPartner(); if (P && !E.comboCd) { const C2 = comboFor(L, P), cs = comboStat(C2.name); comboBtn.classList.add('on'); comboBtn.querySelector('b').textContent = C2.icon; comboBtn.querySelector('small').textContent = `${C2.name} Lv${cs.lvl}`; } else comboBtn.classList.remove('on');
    // camera: behind and above the leader, looking up the path
    const back = innerWidth < innerHeight ? 11 : 9, up = innerWidth < innerHeight ? 9.5 : 7.5, V = CAMS[camMode] || CAMS.follow;
    camYaw += Math.atan2(Math.sin(L.heading - camYaw), Math.cos(L.heading - camYaw)) * (1 - Math.exp(-dt * (V.turn || 2.5)));
    if (camMode === 'follow') { camPos.set(L.pos.x, L.pos.y + up, L.pos.z + back); camLook.set(L.pos.x, L.pos.y + 0.8, L.pos.z - 2.5); }
    else if (camMode === 'top') { camPos.set(L.pos.x, L.pos.y + 17, L.pos.z + 0.6); camLook.set(L.pos.x, L.pos.y, L.pos.z); }
    else if (camMode === 'free') { const fy = Math.max(0, height(freeAt.x, freeAt.z)); camPos.set(freeAt.x, fy + 15, freeAt.z + 9.5); camLook.set(freeAt.x, fy, freeAt.z); }
    else if (camMode === 'lock') { camPos.set(L.pos.x + Math.sin(lockAng) * lockDist, L.pos.y + 0.9 + lockDist * lockHi, L.pos.z + Math.cos(lockAng) * lockDist); camLook.set(L.pos.x, L.pos.y + 0.75, L.pos.z); }
    else { const a = camYaw + V.ang; camPos.set(L.pos.x + Math.sin(a) * V.dist, L.pos.y + V.h, L.pos.z + Math.cos(a) * V.dist); camLook.set(L.pos.x + Math.sin(camYaw) * V.ahead, L.pos.y + V.look, L.pos.z + Math.cos(camYaw) * V.ahead); }
    if (E.inHouse && camMode !== 'top' && camMode !== 'free') {   // inside the Blue House: the roof (or the floor above) lifts off and the camera looks down into the room, close and steep
      const a = Math.atan2(camPos.x - L.pos.x, camPos.z - L.pos.z), hz = E.inHouse === 'under' ? 7.4 : 8; camPos.set(L.pos.x + Math.sin(a) * 3.4, L.pos.y + hz, L.pos.z + Math.cos(a) * 3.4); camLook.set(L.pos.x, L.pos.y + 0.4, L.pos.z); }
    else if (HOUSE && camMode !== 'follow' && camMode !== 'top') { const q = HOUSE.toLocal(camPos.x, camPos.z); if (q.x > -7 && q.x < 7 && q.z > -5.2 && q.z < 5.4 && camPos.y < HOUSE.y0 + 6) camPos.y = HOUSE.y0 + 6; }   // never inside the house walls
    if (window.__expCamFix) { const f = window.__expCamFix; camPos.set(...f.p); camLook.set(...f.l); }
    camera.position.lerp(camPos, 1 - Math.exp(-dt * 5)); camera.lookAt(camLook);
    E.sun.position.set(L.pos.x - 8, L.pos.y + 16, L.pos.z + 6); E.sun.target.position.copy(L.pos);
    hud();
  }

  // ---------------------------------------------------------------- autonomous play: the team explores on its own
  // The leader decides where to go: fight what is close (with a combo when a friend is near), visit the NPC (gift, side quest,
  // hand-in), crack geodes, forage within reach, push on toward the Elder and the chest, and head back to the Cloud Lift when
  // the bags are full, someone is badly hurt, or the trip has run long. The player can take over any time (stick or the pill).
  const autoBtn = $('.exp-auto');
  function setAuto(on, quiet = false) { if (!E) return; E.auto = on; if (!on && E.roam) { E.roam = false; roam.stop(false); } autoBtn.textContent = on ? (E.roam ? '🧠 Roaming · tap to steer' : '🌿 On their own · tap to steer') : '🌿 Let them explore'; autoBtn.classList.toggle('on', on);
    if (!quiet) { toast(on ? 'The Sprouts explore on their own' : `You steer ${lead().name}`, 1400); if (on) say(lead(), 'cheer', '🧭', `🧭 ${lead().name} leads the way`); } }
  autoBtn.addEventListener('click', () => { if (E && E.phase === 'play') setAuto(!E.auto); });
  /** autonomous roam: the leader looks after itself and learns paths, powers and food spots (ui/roam.js) */
  function setRoam(on) { if (!E || E.phase !== 'play') return; if (on) { E.roam = true; setAuto(true, true); toast(`🧠 ${lead().name} roams on its own and learns. Touch the stick to take over`, 2600); } else setAuto(false); }
  function showKnow() { const L = lead(), k = roam.summary(L); let d = ui.querySelector('.exp-know'); if (!d) { d = document.createElement('div'); d.className = 'exp-know'; d.addEventListener('click', () => { d.hidden = true; }); ui.appendChild(d); }
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    d.innerHTML = `<div class="kn-box"><h3>🧠 What ${esc(L.name)} knows</h3>${!k ? '<p>Nothing yet. Turn on 🧠 Auto roam and let it explore.</p>' : `
      <p><b>Paths:</b> ${k.places} places mapped here, ${k.danger} marked dangerous. Roamed ${k.trips} time${k.trips === 1 ? '' : 's'}.</p>
      <p><b>Food:</b> ${k.food} food spot${k.food === 1 ? '' : 's'} remembered here, ${k.eaten} snack${k.eaten === 1 ? '' : 's'} eaten on the road.</p>
      <p><b>Power:</b></p>${k.pow.length ? k.pow.map((p) => `<p class="kn-row">vs ${esc(p.foe)}: ${p.rows.map((r, i) => `${i ? '' : '⭐ '}${esc(r.name)} ${r.avg} (${r.uses}×)`).join(' · ')}</p>`).join('') : '<p class="kn-row">No fights measured yet.</p>'}
      <p><b>Foes:</b></p>${k.foes.length ? k.foes.map((f) => `<p class="kn-row">${esc(f.foe)}: met ${f.met}, beat ${f.won}, costs about ${f.cost} ❤️ a fight</p>`).join('') : '<p class="kn-row">None met yet.</p>'}
      <p><b>Backed off:</b> ${k.fled} time${k.fled === 1 ? '' : 's'}.</p>`}<small>Tap to close</small></div>`; d.hidden = false; }
  function roomLeft() { return alive().reduce((a, m) => a + (bagSlots(m.st) - bagUsed(m.st)), 0); }
  function autoGoal(L) {
    if (E.roam) return roam.goal(L);
    const A = E.AP, mh = maxHealth(L.st), Q = questState(), weakest = Math.min(...alive().map((m) => m.st.health / maxHealth(m.st)));
    const anyMeds = alive().some(medFor), longTrip = E.t > 420, done = E.chest && E.chest.open && !E.loot.some((it) => it.pop >= 1 && it.l.k !== 'quest' && dist2(it, E.chest) < 5);
    const ready = E.npc && Q.active && Q.have >= Q.need && !E.npc.autoTurnin;
    if (L.onLedge) { let bl = null; for (const it of E.loot) { if (!it.ledge || it.pop < 1 || it.claim) continue; const d = dist2(it, L.pos); if (!bl || d < bl.d) bl = { kind: 'loot', ref: it, x: it.x, z: it.z, d }; }
      if (!E.ledge.chest.open) return { kind: 'skychest' }; if (bl && roomLeft() > 0) return bl; return { kind: 'ledgeDown' }; }
    if (E.ledge && !E.ledge.visited && nimbusOf() && dist2(E.ledge.pad, L.pos) < 22 && roomLeft() > 2 && weakest > 0.4 && !nearestFoe(L.pos, 5)) return { kind: 'ledge' };
    if ((weakest < 0.3 && !anyMeds) || roomLeft() <= 0 || longTrip || done || alive().every((m) => m.st.energy < 4)) return ready ? { kind: 'npc' } : { kind: 'home', why: roomLeft() <= 0 ? 'bags full' : longTrip ? 'getting late' : done ? 'treasure found' : 'need rest' };
    // fight: anything close, or a foe going after a friend
    const nf = nearestFoe(L.pos, L.st.health > mh * 0.35 ? 5 : 2.2); if (nf && (!nf.f.elder || L.st.health > mh * 0.5)) return { kind: 'fight', f: nf.f };
    for (const m of alive()) { const t = nearestFoe(m.pos, 2.5); if (t && dist2(m.pos, L.pos) < 9) return { kind: 'fight', f: t.f }; }
    // the NPC: say hello, take the quest, hand it in
    if (E.npc && (!E.npc.autoVisit || (ready && dist2(E.npc, L.pos) < 12))) return { kind: 'npc' };
    // quest items, geodes, loot within reach
    let best = null; const consider = (x, z, kind, ref, w = 1) => { const d = Math.hypot(x - L.pos.x, z - L.pos.z) * w; if (!best || d < best.d) best = { kind, ref, x, z, d }; };
    for (const it of E.loot) { if (it.pop < 1 || it.claim || !it.ledge !== !L.onLedge) continue; if (it.l.k === 'quest' ? !Q.active : bagRoom(L.st, it.l) <= 0 && roomLeft() <= 0) continue; const d = dist2(it, L.pos); if (d < (it.l.k === 'quest' ? 30 : 9)) consider(it.x, it.z, 'loot', it, it.l.k === 'quest' ? 0.6 : 1); }
    for (const g of E.geodes) if (!g.done && dist2(g, L.pos) < 14) consider(g.x + 1.1, g.z + 1.1, 'geode', g, 0.8);
    if (alive().length > 1) for (const h of E.heavy) if (!h.done && dist2(h, L.pos) < 16) { const sp = pushSpot(h, L); consider(sp.x, sp.z, 'push', h, 0.7); }
    if (best) return best;
    // otherwise on toward the cave: the Elder, then the chest
    if (E.elder && !E.elder.dead && dist2(E.elder.obj.position, L.pos) < 9) return L.st.health > mh * 0.5 ? { kind: 'fight', f: E.elder } : { kind: 'home', why: 'too hurt for the Elder' };
    if (E.chest && !E.chest.open && (!E.elder || E.elder.dead)) return { kind: 'chest' };
    return { kind: 'onward' };
  }
  function autoLead(L, dt) {
    const A = E.AP; A.t -= dt; A.sayT -= dt; A.powT = (A.powT || 0) - dt; if (L.abil.id !== 'nimbus' && (!E.roam || L.abil.id === 'lure')) autoAbil(L);
    if (A.t <= 0 || !A.goal) { const was = A.goal && A.goal.kind; A.goal = autoGoal(L); A.t = 0.6;
      if (A.goal.kind !== was && A.sayT <= 0) { A.sayT = 5; const G = A.goal;
        if (G.kind === 'home') say(L, 'call', '☁️', `☁️ ${L.name} decides to head home (${G.why})`, { cls: 'grow' });
        else if (G.kind === 'fight') say(L, 'call', '😠', `⚔️ ${L.name} spots a ${G.f.F.name}${alive().length > 1 ? ' and calls the team' : ''}`, { cls: 'help' });
        else if (G.kind === 'npc') say(L, 'curious', '👀', `${E.R.npc.icon} ${L.name} goes to visit ${E.R.npc.name}`);
        else if (G.kind === 'geode') say(L, 'curious', '💎', `💎 ${L.name} found a crystal geode`);
        else if (G.kind === 'chest') say(L, 'cheer', '🤩', `🗝️ ${L.name} runs for the chest`);
        else if (G.kind === 'ledge') say(L, 'curious', '☁️', `☁️ ${L.name} spots a sky ledge and calls ${nimbusOf().name}`);
        else if (G.kind === 'onward' && Math.random() < 0.4) say(L, 'happy', '🧭', null); } }
    const G = A.goal, sp = (L.st.energy < 5 ? 0.6 : 1); let tx = L.pos.x, tz = L.pos.z, near = 0.5;
    if (L.perch && G.kind !== 'rest') { camps.down(); moveMember(L, 0, 0, 0, dt); return; }
    if (G.kind === 'home') { tx = LIFT.x; tz = LIFT.z; near = 0.8; if (Math.hypot(L.pos.x - LIFT.x, L.pos.z - LIFT.z) < 1.4 && E.t > 4) { finish(true); return; } }
    else if (G.kind === 'fight') { const f = G.f; if (f.dead) { A.t = 0; } else { tx = f.obj.position.x; tz = f.obj.position.z; near = 1.6; E.focus = f;
      if (E.roam && A.powT <= 0 && dist2(f.obj.position, L.pos) < 6.5) { A.powT = 1.3; const ready = []; if (L.abil.id !== 'nimbus' && L.abil.id !== 'lure' && !(L.abCd > 0)) ready.push(L.abil.id); if (E.R.battle) for (const id in SUMMONS) if (!SUMMONS[id].conjure && !((E.sum || {})[id] > 0)) ready.push('sum:' + id);
        const pw = roam.power(f, ready); if (pw) { if (pw.startsWith('sum:')) summon(pw.slice(4)); else useAbil(L, true); } }
      if (alive().length > 1 && E.tactic === 'guard' && (f.elder || f.hp > 25 || f.F.metal)) setTactic('flank', false, true);
      if (E.tactic === 'flank' && E.decoy && E.decoy !== L) { const sp = flankSpot(f, L); tx = sp.x; tz = sp.z; near = 0.35; }
      const d = dist2(f.obj.position, L.pos); if (d < 2.6 + (E.tactic === 'flank' ? f.r : 0)) { attack(L); const P = comboPartner(); if (P && !E.comboCd && (f.elder || f.hp > 20)) doCombo(); } } }
    else if (G.kind === 'npc') { tx = E.npc.x; tz = E.npc.z + 1.6; near = 0.6; if (dist2(L.pos, { x: tx, z: tz }) < 1.4) { autoNpc(dt); moveMember(L, 0, 0, 0, dt); return; } }
    else if (G.kind === 'loot') { tx = G.x; tz = G.z; near = 0.2; if (!E.loot.includes(G.ref)) A.t = 0; }
    else if (G.kind === 'go') { tx = G.x; tz = G.z; near = 0.8; }
    else if (G.kind === 'rest') { tx = G.x ?? LIFT.x; tz = G.z ?? LIFT.z; near = 0.9; if (L.perch || Math.hypot(L.pos.x - tx, L.pos.z - tz) < 1.8) { if (G.x != null && !L.perch) camps.up(); L.st.energy = Math.min(100, L.st.energy + 9 * dt); L.st.health = Math.min(maxHealth(L.st), L.st.health + 5 * dt); moveMember(L, 0, 0, 0, dt); return; } }
    else if (G.kind === 'geode') { tx = G.x; tz = G.z; near = 0.3; if (G.ref.done) A.t = 0; }
    else if (G.kind === 'push') { const sp = pushSpot(G.ref, L); tx = sp.x; tz = sp.z; near = 0.3; if (G.ref.done) A.t = 0; }
    else if (G.kind === 'chest') { tx = E.chest.x; tz = E.chest.z + 1.2; near = 0.4; }
    else if (G.kind === 'ledge') { tx = E.ledge.pad.x; tz = E.ledge.pad.z; near = 0.3; const n = nimbusOf(); if (dist2(L.pos, E.ledge.pad) < 1.6 && n && alive().every((m) => dist2(m.pos, L.pos) < 5)) { rideCloud(true, n); A.t = 0; return; } }
    else if (G.kind === 'skychest') { tx = E.ledge.chest.x; tz = E.ledge.chest.z + 0.8; near = 0.3; }
    else if (G.kind === 'ledgeDown') { moveMember(L, 0, 0, 0, dt); if (!A.downT) A.downT = 1.2; A.downT -= dt; if (A.downT <= 0) { A.downT = 0; rideCloud(false); A.t = 0; } return; }
    else { const z = Math.max(-LEN + 6, L.pos.z - 5); tx = pathX(z); tz = z; }
    // unstick: if barely moving for a while, sidestep
    if (A.side > 0) { A.side -= dt; moveMember(L, A.sx, A.sz, 3.6 * sp, dt); return; }
    if (E.roam && G.kind !== 'fight') { const w = roam.route(L, tx, tz); if (w) { tx = w.x; tz = w.z; near = Math.min(near, 0.5); } }
    const d = goTo(L, tx, tz, dt, near, sp * (G.why === 'flee' ? 1.2 : 1));
    A.stuckT += dt; if (A.stuckT > 2.5) { if (A.lastP && Math.hypot(L.pos.x - A.lastP.x, L.pos.z - A.lastP.z) < 0.6 && d > near + 0.5) { const a = Math.random() * 6.28; A.sx = Math.cos(a); A.sz = Math.sin(a) * 0.5 + 0.5; A.side = 0.9; } A.stuckT = 0; A.lastP = { x: L.pos.x, z: L.pos.z }; }
  }
  function autoNpc(dt) {   // a little visit: hello, gift, quest, hand-in, goodbye; the player watches it in the NPC card
    const A = E.AP, Q = questState(); A.npcT -= dt; if (A.npcT > 0) return; A.npcT = 1.6;
    if (!npcEl.classList.contains('on')) { npcTalk(); return; }
    if (!E.npc.gift) { npcDo('gift'); return; }
    if (Q.active && Q.have >= Q.need) { npcDo('turnin'); E.npc.autoTurnin = true; return; }
    if (!Q.active && !E.npc.autoQuest) { E.npc.autoQuest = true; npcDo('quest'); A.npcT = 2.4; return; }
    if (!E.npc.autoInfo) { E.npc.autoInfo = true; npcDo('info'); A.npcT = 2.2; return; }
    npcDo('bye'); E.npc.autoVisit = true; A.t = 0;
  }
  // ---------------------------------------------------------------- coins
  function coinPop(p, n) { if (!E || !n) return; burst(p.x, (p.y || height(p.x, p.z)) + 0.8, p.z, '#ffcf3d', Math.min(18, 6 + n), 2); toast(`+${Math.round(n)} ${COIN.icon}`, 900); }

  // ---------------------------------------------------------------- special abilities (one per Vitamix, levelling with use)
  const nimbusOf = () => alive().find((m) => m.sp.vita === 'nimbus');
  const nearPad = (m) => E.ledge && !m.onLedge && dist2(m.pos, E.ledge.pad) < 2.6;
  /** Whose ability the ☁️/⚡ button uses: the Nimbus Sprout at a cloud swirl or on a ledge, otherwise the leader. */
  function powOwner() { const L = lead(); if (!L || L.out) return null; if (L.onLedge) return { m: L, down: true }; if (nearPad(L)) { const n = nimbusOf(); if (n) return { m: n }; } return { m: L }; }
  function zapBolt(x, y, z) { const pts = []; let px = x, pz = z; for (let i = 0; i <= 8; i++) { const yy = y + 12 - i * 1.5; pts.push(new THREE.Vector3(px, yy, pz)); px = x + (Math.random() - 0.5) * (i < 8 ? 0.9 : 0); pz = z + (Math.random() - 0.5) * (i < 8 ? 0.9 : 0); }
    pts[8].set(x, y, z); const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#fff27a', transparent: true }));
    scene.add(ln); E.fx.push({ m: ln, t: 0, life: 0.35, line: true }); burst(x, y + 0.4, z, '#fff27a', 12, 3); }
  // Summon cards: rechargeable elemental attacks and spells that any lead Sprout can call (Thalrex, 2026-12-20)
  // Two kinds (his words): "Summons: elemental summon" = an elemental attack or spell, "Conjure: summons spawns" = helpers that fight beside the Sprout for a while
  const SUMMONS = { ember: { icon: '🔥', name: 'Ember Storm', cd: 28, col: '#ff7a2a' }, frost: { icon: '❄️', name: 'Frost Nova', cd: 34, col: '#7fd3ff' }, bolt: { icon: '⚡', name: 'Storm Cloud', cd: 22, col: '#8fc2ff', art: 'storm-cloud', first: 1 }, rainbow: { icon: '🌈', name: 'Rainbow Beam', cd: 30, col: '#ff9ecb', art: 'rainbow-cloud', first: 2 }, bloom: { icon: '🌸', name: 'Healing Bloom', cd: 40, col: '#ff9ecb' },
    wisps: { icon: '🕯️', name: 'Flame Wisps', cd: 45, col: '#ffb13d', conjure: { n: 3, life: 24, dmg: 9, rate: 0.8, speed: 5.2, size: 0.26, range: 1.2 } }, vinejaw: { icon: '🌿', name: 'Vine Jaw', cd: 50, col: '#8fd04a', art: 'vine-jaw', first: 1, conjure: { n: 1, life: 26, dmg: 24, rate: 0.9, speed: 0, size: 0.75, range: 3.2, root: true } } };
  let sumTab = 'summon';
  // Thalrex's own summon pictures (2026-12-21, "use exact images"): cut out of their backgrounds and shown as billboards. If a picture is missing the summon falls back to a plain effect.
  const ART = { 'storm-cloud': { asp: 1.455 }, 'storm-bolt': { asp: 1.471 }, 'rainbow-cloud': { asp: 1.251 }, 'vine-jaw': { asp: 1.061 } };
  const artUrl = (n) => new URL(`assets/summons/${n}.webp`, document.baseURI).href;
  function loadArt() { for (const n in ART) { const A = ART[n]; if (A.tex) continue; A.ok = undefined; A.tex = new THREE.TextureLoader().load(artUrl(n), () => { A.ok = true; hudT = 0; }, undefined, () => { A.ok = false; hudT = 0; }); A.tex.colorSpace = THREE.SRGBColorSpace; } }
  function artSprite(n, h, cx = 0.5, cy = 0) { const A = ART[n]; if (!A || !A.tex || A.ok === false) return null; const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: A.tex, transparent: true, depthWrite: false, fog: false, toneMapped: false })); s.scale.set(h * A.asp, h, 1); s.center.set(cx, cy); s.renderOrder = 5; s.userData.h = h; s.userData.w = h * A.asp; return s; }
  /** a summoned cloud over an enemy: 'storm' strikes with lightning, 'rainbow' pours its beam on the spot */
  function cast(kind, f, L, k) { E.casts = E.casts || []; const c = { kind, f, L, k, t: 0, x: f.obj.position.x, z: f.obj.position.z, next: kind === 'storm' ? 0.5 : 0.3, flash: 0 };
    if (kind === 'storm') { c.cloud = artSprite('storm-cloud', 3.2); c.bolt = artSprite('storm-bolt', 3.3); if (c.bolt) c.bolt.visible = false; } else c.cloud = artSprite('rainbow-cloud', 6.4, 0.9, 0.05);
    for (const o of [c.cloud, c.bolt]) if (o) { o.material.opacity = 0; scene.add(o); } E.casts.push(c); }
  function castsTick(dt) { if (!E.casts || !E.casts.length) return;
    for (let i = E.casts.length - 1; i >= 0; i--) { const c = E.casts[i], dur = c.kind === 'storm' ? 3.2 : 2.9; c.t += dt; c.flash = Math.max(0, c.flash - dt);
      if (c.t >= dur || E.phase !== 'play') { for (const o of [c.cloud, c.bolt]) if (o) { scene.remove(o); o.material.dispose(); } E.casts.splice(i, 1); continue; }
      if (c.f && !c.f.dead) { const fp = c.f.obj.position; c.x += (fp.x - c.x) * Math.min(1, dt * 6); c.z += (fp.z - c.z) * Math.min(1, dt * 6); }
      else { let b = null, bd = 8; for (const f of E.foes) { if (f.dead) continue; const d = Math.hypot(f.obj.position.x - c.x, f.obj.position.z - c.z); if (d < bd) { bd = d; b = f; } } c.f = b; }   // the cloud drifts to the next Seed Rot nearby
      const gy = height(c.x, c.z), fade = clamp(Math.min(c.t / 0.35, (dur - c.t) / 0.45), 0, 1), hit = (r, main, side, strong) => { let n = 0; for (const f of [...E.foes]) { if (f.dead) continue; const fp = f.obj.position, d = Math.hypot(fp.x - c.x, fp.z - c.z); if (d > r) continue; hitFoe(f, (f === c.f ? main : side) * c.k, c.L, { area: true, strong }); n++; } return n; };
      if (c.kind === 'storm') {
        if (c.cloud) { c.cloud.position.set(c.x, gy + 3.1 + Math.sin(c.t * 5) * 0.06, c.z); c.cloud.material.opacity = fade; const sq = 1 + c.flash * 0.5; c.cloud.scale.set(c.cloud.userData.w * sq, c.cloud.userData.h * (1 - c.flash * 0.3), 1); }
        if (c.bolt) { c.bolt.position.set(c.x, gy + 0.05, c.z); c.bolt.visible = c.flash > 0; c.bolt.material.opacity = Math.min(1, c.flash * 9); }
        if (c.t >= c.next && c.t < dur - 0.5) { c.next += 0.8; c.flash = 0.26; hit(2.6, 30, 15, true); burst(c.x, gy + 0.5, c.z, '#bfe0ff', 16, 3.6);
          if (!c.bolt) { const bm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.2, 3.2, 5), new THREE.MeshBasicMaterial({ color: '#fff7b0' })); bm.position.set(c.x, gy + 1.6, c.z); scene.add(bm); const sc = scene; setTimeout(() => { sc.remove(bm); bm.geometry.dispose(); bm.material.dispose(); }, 200); } } }
      else {
        if (c.cloud) { const pu = 1 + Math.sin(c.t * 16) * 0.025; c.cloud.position.set(c.x, gy + 0.15, c.z); c.cloud.material.opacity = fade; c.cloud.scale.set(c.cloud.userData.w * pu, c.cloud.userData.h * pu, 1); }
        if (c.t >= c.next && c.t < dur - 0.3) { c.next += 0.3; hit(3, 10, 8, false); burst(c.x + (Math.random() - 0.5) * 2, gy + 0.4, c.z + (Math.random() - 0.5) * 2, ['#ff5a7a', '#ffb13d', '#ffe14d', '#6fe07a', '#5ab8ff', '#b07cff'][(c.t * 10 | 0) % 6], 8, 2.6); } } } }
  function conjure(id, L) { const S2 = SUMMONS[id], C = S2.conjure; E.spawns = E.spawns || [];
    if (C.root) { let at = null, bd = 12; for (const f of E.foes) { if (f.dead) continue; const d = dist2(f.obj.position, L.pos); if (d < bd) { bd = d; at = f.obj.position; } }   // it sprouts right beside the nearest Seed Rot
      let x = at ? at.x + 0.9 : L.pos.x + Math.sin(L.heading) * 2.2, z = at ? at.z + 0.5 : L.pos.z + Math.cos(L.heading) * 2.2; if (isWorld) { const q = dryNear(x, z, pathX); x = q.x; z = q.z; }
      let g = artSprite(S2.art, 3.3, 0.5, 0.03); if (!g) { g = new THREE.Group(); for (let j = 0; j < 4; j++) { const hd = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), new THREE.MeshStandardMaterial({ color: '#6aa43a', roughness: 0.8 })); hd.position.set((j - 1.5) * 0.55, 1.1 + (j % 2) * 0.6, 0); g.add(hd); } }
      g.position.set(x, height(x, z), z); scene.add(g); burst(x, g.position.y + 0.8, z, S2.col, 18, 2.6); E.spawns.push({ id, C, obj: g, t: C.life, cd: 0.3, ph: 0, slot: 0, x, z, grow: 0 }); return; }
    for (let i = 0; i < C.n; i++) { const a = i / C.n * 6.28 + Math.random(), g = new THREE.Group(), golem = id === 'golem';
      const body = new THREE.Mesh(golem ? new THREE.DodecahedronGeometry(C.size, 0) : new THREE.SphereGeometry(C.size, 10, 8), golem ? new THREE.MeshStandardMaterial({ color: '#7d8a6a', roughness: 0.9, flatShading: true }) : new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.92 })); body.position.y = golem ? C.size : 0.9; body.castShadow = golem; g.add(body);
      if (golem) { const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 0), new THREE.MeshStandardMaterial({ color: '#9fd36a', roughness: 0.9, flatShading: true })); head.position.y = 1.55; g.add(head); for (const sx of [-0.13, 0.13]) { const ey = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), new THREE.MeshBasicMaterial({ color: '#fff7b0' })); ey.position.set(sx, 1.6, 0.3); g.add(ey); } for (const sx of [-1, 1]) { const arm = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 0), body.material); arm.position.set(sx * 0.85, 0.85, 0.1); g.add(arm); } }
      else { const halo = new THREE.Mesh(new THREE.SphereGeometry(C.size * 1.7, 10, 8), new THREE.MeshBasicMaterial({ color: '#ff8a2a', transparent: true, opacity: 0.28, depthWrite: false })); halo.position.y = 0.9; g.add(halo); }
      const x = L.pos.x + Math.cos(a) * 1.6, z = L.pos.z + Math.sin(a) * 1.6; g.position.set(x, height(x, z), z); scene.add(g); burst(x, g.position.y + 0.8, z, S2.col, 12, 2);
      E.spawns.push({ id, C, obj: g, t: C.life, cd: 0, ph: Math.random() * 6, slot: i }); } }
  function spawnsTick(dt) { if (!E.spawns || !E.spawns.length) return; const L = lead();
    for (let i = E.spawns.length - 1; i >= 0; i--) { const s = E.spawns[i], o = s.obj, C = s.C; s.t -= dt; s.cd = Math.max(0, s.cd - dt); s.ph += dt;
      if (s.t <= 0 || E.phase !== 'play') { burst(o.position.x, o.position.y + 0.7, o.position.z, SUMMONS[s.id].col, 10, 1.6); scene.remove(o); o.traverse((n) => { if (n.geometry && !n.isSprite) n.geometry.dispose(); if (n.material) n.material.dispose(); }); E.spawns.splice(i, 1); continue; }
      if (C.root) { s.grow = Math.min(1, s.grow + dt * 3); s.bite = Math.max(0, (s.bite || 0) - dt); let tg = null, td = C.range; for (const f of E.foes) { if (f.dead) continue; const d = Math.hypot(f.obj.position.x - s.x, f.obj.position.z - s.z); if (d < td) { td = d; tg = f; } }
        if (tg && s.cd <= 0) { s.cd = C.rate; s.bite = 0.3; hitFoe(tg, C.dmg * (1 + 0.12 * ((L.st.level || 1) - 1)), L, { area: true, strong: true }); burst(tg.obj.position.x, tg.obj.position.y + 0.5, tg.obj.position.z, '#8fd04a', 8, 2.4); if (!tg.dead && !tg.elder) { tg.frozen = Math.max(tg.frozen || 0, 0.35); } }   // a bite holds the Seed Rot for a moment
        const fd = Math.min(1, s.t / 1.2) * s.grow, sw = 1 + Math.sin(s.ph * 2.2) * 0.03, bt = Math.sin(Math.min(1, s.bite / 0.3) * Math.PI);
        if (o.isSprite) { o.scale.set(o.userData.w * fd * (sw + bt * 0.12), o.userData.h * fd * (2 - sw - bt * 0.14), 1); o.material.rotation = Math.sin(s.ph * 1.7) * 0.04 + (tg ? Math.sign(s.x - tg.obj.position.x) * bt * 0.1 : 0); } else o.scale.setScalar(fd * (1 + bt * 0.15));
        o.position.y = height(s.x, s.z); continue; }
      let tgt = null, bd = 1e9; for (const f of E.foes) { if (f.dead) continue; if (dist2(f.obj.position, L.pos) > 13) continue; const d = dist2(f.obj.position, o.position); if (d < bd) { bd = d; tgt = f; } }
      let tx = L.pos.x + Math.cos(s.ph * 0.6 + s.slot * 2.1) * 1.8, tz = L.pos.z + Math.sin(s.ph * 0.6 + s.slot * 2.1) * 1.8, near = 0.3;
      if (tgt) { tx = tgt.obj.position.x; tz = tgt.obj.position.z; near = C.range + tgt.r * 0.5; }
      const dx = tx - o.position.x, dz = tz - o.position.z, d = Math.hypot(dx, dz);
      if (d > 40) { o.position.x = L.pos.x; o.position.z = L.pos.z; }   // left behind (a hop or a teleport): rejoin the Sprout
      else if (d > near) { let gx = tx, gz = tz; if (isWorld) { const w = worldGuide(o.position.x, o.position.z, tx, tz, pathX); if (w) { gx = w.x; gz = w.z; } } const ex = gx - o.position.x, ez = gz - o.position.z, ed = Math.hypot(ex, ez) || 1; let nx = o.position.x + ex / ed * C.speed * dt, nz = o.position.z + ez / ed * C.speed * dt; if (isWorld) { const q = worldStep(o.position.x, o.position.z, nx, nz, pathX); nx = q.x; nz = q.z; } o.position.x = nx; o.position.z = nz; o.rotation.y = Math.atan2(ex, ez); }
      else if (tgt && s.cd <= 0) { s.cd = C.rate; hitFoe(tgt, C.dmg * (1 + 0.12 * ((L.st.level || 1) - 1)), L, { area: true, strong: s.id === 'golem' }); if (s.id === 'wisps' && !tgt.dead) tgt.burn = Math.max(tgt.burn || 0, 1.5); burst(tx, tgt.obj.position.y + 0.6, tz, SUMMONS[s.id].col, 6, 2); s.hop = 0.25; }
      s.hop = Math.max(0, (s.hop || 0) - dt); o.position.y = height(o.position.x, o.position.z) + (s.id === 'wisps' ? Math.sin(s.ph * 4) * 0.12 : Math.abs(Math.sin(s.ph * 5)) * 0.05) + s.hop * 1.2; const fade = Math.min(1, s.t / 2); o.scale.setScalar(0.6 + 0.4 * fade); } }
  function summon(id) {
    const S2 = SUMMONS[id]; if (!S2 || !E || E.phase !== 'play') return false; const L = lead(); if (L.out) return false; E.sum = E.sum || {};
    if (E.sum[id] > 0) { toast(`${S2.icon} ${S2.name} recharges: ${Math.ceil(E.sum[id])} s`, 900); return false; }
    roam.used(L, 'sum:' + id, 3.5);
    const near = (r) => E.foes.filter((f) => !f.dead && dist2(f.obj.position, L.pos) < r).sort((a, b) => dist2(a.obj.position, L.pos) - dist2(b.obj.position, L.pos)), k = 1 + 0.12 * ((L.st.level || 1) - 1); let n = 0;
    if (S2.conjure) { if (E.spawns && E.spawns.some((s) => s.id === id)) { toast(`${S2.icon} Your ${S2.name} ${S2.conjure.n > 1 ? 'are' : 'is'} still here`, 1000); return false; } conjure(id, L); n = S2.conjure.n; }
    else if (id === 'ember') { const fs = near(9); n = fs.length; for (const f of fs) { hitFoe(f, 26 * k, L, { area: true, strong: true }); if (!f.dead) f.burn = 4; burst(f.obj.position.x, f.obj.position.y + 0.6, f.obj.position.z, '#ff7a2a', 14, 3); }
      for (let a = 0; a < 6.28; a += 0.52) burst(L.pos.x + Math.cos(a) * 4.5, L.pos.y + 0.4, L.pos.z + Math.sin(a) * 4.5, a % 1 < 0.5 ? '#ffb13d' : '#ff5a1a', 5, 2.4); }
    else if (id === 'frost') { const fs = near(10); n = fs.length; for (const f of fs) { hitFoe(f, 10 * k, L, { area: true }); if (!f.dead) f.frozen = 4.5; burst(f.obj.position.x, f.obj.position.y + 0.6, f.obj.position.z, '#bfe9ff', 10, 1.6); }
      for (let a = 0; a < 6.28; a += 0.4) burst(L.pos.x + Math.cos(a) * 3, L.pos.y + 0.3, L.pos.z + Math.sin(a) * 3, '#e6f7ff', 3, 3.2); }
    else if (id === 'bolt' || id === 'rainbow') { const fs = near(14); n = fs.length ? 1 : 0; if (n) cast(id === 'bolt' ? 'storm' : 'rainbow', fs[0], L, k); }
    else if (id === 'bloom') { for (const o of alive()) { o.st.health = Math.min(maxHealth(o.st), o.st.health + maxHealth(o.st) * 0.4); o.st.energy = Math.min(100, o.st.energy + 15); burst(o.pos.x, o.pos.y + 0.9, o.pos.z, '#ff9ecb', 14, 1.4); n++; } n += squads.healAll ? squads.healAll(0.6) : 0; }
    if ((id === 'ember' || id === 'frost' || id === 'bolt' || id === 'rainbow') && !n) { toast(`${S2.icon} No Seed Rots in reach`, 1000); return false; }
    E.sum[id] = S2.cd; if (!(L.onceT > 0)) play(L, 'Cheer', { once: true }); toast(`${S2.icon} ${S2.name}!`, 1100);
    feed(id === 'bolt' || id === 'rainbow' ? `${S2.icon} ${L.name} summons a ${S2.name} over the nearest Seed Rot` : S2.conjure ? `${S2.icon} ${L.name} conjures ${n > 1 ? n + ' ' : 'a '}${S2.name} for ${S2.conjure.life} s` : `${S2.icon} ${L.name} summons ${S2.name}: ${id === 'bloom' ? `${n} friends and soldiers mended` : `${n} Seed Rot${n === 1 ? '' : 's'} ${id === 'frost' ? 'frozen' : 'struck'}`}`, 'combo'); hudT = 0; return true;
  }
  /** a picture of the Sprout's own model for the avatar, drawn once with the game's renderer */
  function facePic(m) {
    try { const mdl = m.model, par = mdl.parent, pp = mdl.position.clone(), pr = mdl.rotation.clone(); if (!par || !renderer) return '';
      const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight('#ffffff', '#b9b0d0', 3)); const dl = new THREE.DirectionalLight('#ffffff', 2.4); dl.position.set(1.5, 3, 4); sc.add(dl); sc.add(mdl); mdl.position.set(0, 0, 0); mdl.rotation.set(0, 0, 0); mdl.updateMatrixWorld(true); const bones = () => mdl.traverse((o) => { if (o.isSkinnedMesh && o.skeleton) o.skeleton.update(); }); bones();   // the renderer refreshes bones once a frame: do it by hand for this extra draw
      const bb = new THREE.Box3().setFromObject(mdl), c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3()), R = Math.max(sz.x, sz.y) * 0.52 || 0.6, cam2 = new THREE.PerspectiveCamera(30, 1, 0.05, 50); cam2.position.set(c.x + R * 0.5, c.y + sz.y * 0.12, c.z + R / Math.tan(Math.PI / 12)); cam2.lookAt(c.x, c.y + sz.y * 0.1, c.z);
      const N = 160, rt = new THREE.WebGLRenderTarget(N, N), buf = new Uint8Array(N * N * 4), prev = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.setClearColor('#2b2740', 0); renderer.clear(); renderer.render(sc, cam2); renderer.readRenderTargetPixels(rt, 0, 0, N, N, buf); renderer.setRenderTarget(prev); rt.dispose();
      par.add(mdl); mdl.position.copy(pp); mdl.rotation.copy(pr); mdl.updateMatrixWorld(true); bones();
      const cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d'), im = g.createImageData(N, N), enc = (v) => Math.round(255 * Math.pow(v / 255, 1 / 2.2));
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const s = ((N - 1 - y) * N + x) * 4, d = (y * N + x) * 4; im.data[d] = enc(buf[s]); im.data[d + 1] = enc(buf[s + 1]); im.data[d + 2] = enc(buf[s + 2]); im.data[d + 3] = buf[s + 3]; }
      g.putImageData(im, 0, 0); let ink = 0; for (let k = 3; k < im.data.length; k += 64) if (im.data[k] > 40) ink++; return ink > 60 ? cv.toDataURL('image/png') : '';
    } catch (err) { return ''; }
  }
  function useAbil(m, quiet = false) {
    if (!E || E.phase !== 'play' || !m || m.out || E.ride) return false;
    const A = m.abil, st = m.st; ensureEco(st);
    if (A.id === 'nimbus' || m.onLedge) { if (m.onLedge) { rideCloud(false); return true; } if (nearPad(m)) { rideCloud(true, m); return true; }
      if (!quiet) toast('Find a ☁️ cloud swirl: the Nimbus Cloud rides up to the sky ledge', 1800); return false; }
    if (m.abCd > 0) return false;
    roam.used(m, A.id, 1.6);
    const k = (1 + 0.25 * (st.abil.lvl - 1)) * (1 + m.gb.ability); let ok = true;
    if (A.id === 'sunbeam') { const hurt = alive().filter((o) => dist2(o.pos, m.pos) < 9); for (const o of hurt) { o.st.health = Math.min(maxHealth(o.st), o.st.health + 16 * k); o.st.energy = Math.min(100, o.st.energy + 4); burst(o.pos.x, o.pos.y + 1, o.pos.z, '#ffe27a', 12, 1.2); }
      say(m, 'cheer', '☀️', `☀️ ${m.name} calls a Sunbeam: the team heals (+${Math.round(16 * k)} ❤️)`); for (const o of hurt) if (o !== m) trust(o, m, 2, 1); }
    else if (A.id === 'veil') { E.veil = 6 * k; for (const o of alive()) burst(o.pos.x, o.pos.y + 0.8, o.pos.z, '#d9e2ff', 10, 1); say(m, 'happy', '🌙', `🌙 ${m.name} casts a Moon Veil: half damage for ${Math.round(6 * k)} s`); }
    else if (A.id === 'lightning') { const n = 3 + ((st.abil.lvl - 1) >> 1), hit = E.foes.filter((f) => !f.dead && dist2(f.obj.position, m.pos) < 7.5).sort((a, b) => dist2(a.obj.position, m.pos) - dist2(b.obj.position, m.pos)).slice(0, n);
      if (!hit.length) { if (!quiet) toast('No foes in reach for lightning', 1000); return false; }
      let metal = 0; for (const f of hit) { const big = f.F.metal ? 4 : 1; const dmg = m.el.power * 2.2 * k * big * (1 + m.gb.power); hitFoe(f, dmg, m, { strong: true, area: true });
        if (f.F.metal) { f.frozen = Math.max(f.frozen || 0, 2.5); f.zapped = true; metal++; } zapBolt(f.obj.position.x, f.obj.position.y + 0.3, f.obj.position.z); if (f.hp <= 0) killFoe(f, [...f.hitBy]); }
      say(m, 'cheer', '⚡', `⚡ ${m.name} calls Lightning on ${hit.length} foe${hit.length > 1 ? 's' : ''}${metal ? ` (metal ones crackle and stop!)` : ''}`); }
    else if (A.id === 'lure') { const r = 9 * k; let n = 0; for (const it of E.loot) { if (it.pop < 1 || it.pull || !it.ledge !== !m.onLedge) continue; if (it.l.k === 'quest' && !questState().active) continue; if (dist2(it, m.pos) < r && bagRoom(m.st, it.l) > 0) { it.pull = m; n++; } }
      if (!n) { if (!quiet) toast('No loot nearby to pull', 1000); return false; } burst(m.pos.x, m.pos.y + 0.8, m.pos.z, '#f9a8ff', 16, 2); say(m, 'happy', '🌈', `🌈 ${m.name}'s Prism Lure pulls ${n} thing${n > 1 ? 's' : ''} in`); }
    else ok = false;
    if (!ok) return false;
    m.abCd = A.cd; play(m, 'Cheer', { once: true, ts: 1.6 }); m.ringT = 0; bump(st, 'abil');
    const up = useAbility(st); if (up) { feed(`⭐ ${m.name}'s ${A.name} reached level ${up}!`, 'grow'); logAct(st, A.icon, `${A.name} reached level ${up}`); }
    return true;
  }
  // companions (and the auto leader) use their abilities when it matters
  function autoAbil(m) {
    if (m.abCd > 0 || m.out || E.ride) return; const id = m.abil.id, team = alive();
    if (id === 'sunbeam') { if (team.some((o) => o.st.health < maxHealth(o.st) * 0.5 && dist2(o.pos, m.pos) < 9)) useAbil(m, true); }
    else if (id === 'veil') { if (!(E.veil > 0) && (team.filter((o) => nearestFoe(o.pos, 4)).length >= 2 || (E.elder && !E.elder.dead && dist2(E.elder.obj.position, m.pos) < 6))) useAbil(m, true); }
    else if (id === 'lightning') { const near = E.foes.filter((f) => !f.dead && dist2(f.obj.position, m.pos) < 7); if (near.some((f) => f.F.metal || f.elder) || near.length >= 2) useAbil(m, true); }
    else if (id === 'lure') { if (E.loot.filter((it) => it.pop >= 1 && !it.pull && !it.ledge === !m.onLedge && it.l.k !== 'quest' && dist2(it, m.pos) < 9).length >= 3) useAbil(m, true); }
  }

  // ---------------------------------------------------------------- the sky ledge: a floating rock only a Nimbus Cloud can reach
  function makeLedge() {
    const at = E.ledgeAt; if (!at) return; let gy = -1e9; for (let a = 0; a < 6.28; a += 0.7) for (const r of [0, 2, 3.4]) gy = Math.max(gy, height(at.x + Math.cos(a) * r, at.z + Math.sin(a) * r));
    const y = gy + 5.2, R2 = 3.2, g = new THREE.Group(); g.position.set(at.x, y, at.z);
    const rock = new THREE.Mesh(new THREE.CylinderGeometry(R2 + 0.3, 0.5, 3.2, 9, 3), new THREE.MeshStandardMaterial({ color: E.P.rock || '#8a8178', roughness: 0.9, flatShading: true }));
    { const ps = rock.geometry.attributes.position; for (let i = 0; i < ps.count; i++) { if (ps.getY(i) < 1.5) { ps.setX(i, ps.getX(i) * (0.85 + Math.random() * 0.3)); ps.setZ(i, ps.getZ(i) * (0.85 + Math.random() * 0.3)); } } rock.geometry.computeVertexNormals(); }
    rock.position.y = -1.6; rock.castShadow = true; const top = new THREE.Mesh(new THREE.CylinderGeometry(R2 + 0.35, R2 + 0.3, 0.25, 24), new THREE.MeshStandardMaterial({ color: (E.P.grass && E.P.grass[0]) || '#8fd16a', roughness: 0.95 })); top.position.y = -0.1; top.receiveShadow = true;
    g.add(rock, top);
    // clouds hugging the rock
    const cm = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#e8f4ff', emissiveIntensity: 0.3 });
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28, b = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), cm); b.position.set(Math.cos(a) * (R2 + 0.6), -1.2 + Math.sin(i * 2.1) * 0.3, Math.sin(a) * (R2 + 0.6)); b.scale.set(1.1, 0.6, 1.1); g.add(b); }
    // a sky chest on top
    const chest = new THREE.Group(); const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.55, 0.6), new THREE.MeshStandardMaterial({ color: '#7fb6e6', roughness: 0.5 })); box.position.y = 0.27;
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 14, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: '#a8d4ff', roughness: 0.4 })); lid.rotation.z = Math.PI / 2; lid.position.y = 0.55;
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.1, 0.64), new THREE.MeshStandardMaterial({ color: '#ffd24d', metalness: 0.6, roughness: 0.3 })); band.position.y = 0.42; chest.add(box, lid, band); chest.position.set(-at.side * 1.2, 0, -1.2); chest.rotation.y = -at.side * 0.6; g.add(chest);
    scene.add(g);
    // the cloud swirl on the ground by the path
    const px = pathX(at.z) + at.side * 4.2, pz = at.z, pad = new THREE.Group(); const sw = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.12, 8, 36), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 })); sw.rotation.x = -Math.PI / 2; sw.position.y = 0.15;
    const puffs = new THREE.Group(); for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), cm); const a = i / 6 * 6.28; b.position.set(Math.cos(a) * 0.9, 0.3, Math.sin(a) * 0.9); puffs.add(b); }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 6, 18, 1, true), new THREE.MeshBasicMaterial({ color: '#dff4ff', transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })); beam.position.y = 3;
    pad.add(sw, puffs, beam); pad.position.set(px, height(px, pz), pz); scene.add(pad);
    E.ledge = { x: at.x, z: at.z, y, r: R2, obj: g, side: at.side, pad: { x: px, z: pz, obj: pad, puffs }, chest: { obj: chest, lid, open: false, x: at.x - at.side * 1.2, z: at.z - 1.2 }, visited: false, hinted: false };
    // shiny things up there, visible from below
    for (let i = 0; i < 3; i++) { const a = 0.8 + i * 1.6; spawnLoot({ k: 'coin', n: Math.round(6 + E.R.danger * 3) }, at.x + Math.cos(a) * 1.8, at.z + Math.sin(a) * 1.8, false, true); }
    spawnLoot(rollLoot(1, 0.5), at.x + at.side * 1.4, at.z + 1.2, false, true);
  }
  function rideCloud(up, who) {
    const Lg = E.ledge; if (!Lg || E.ride) return; const team = alive(); const cx = up ? Lg.x : Lg.pad.x, cz = up ? Lg.z + 0.6 : Lg.pad.z + 0.4;
    const cloud = new THREE.Group(), cm = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#dff1ff', emissiveIntensity: 0.35 });
    for (let i = 0; i < 8; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.7, 14, 10), cm); const a = i / 8 * 6.28; b.position.set(Math.cos(a) * 1.3, -0.25, Math.sin(a) * 1.0); b.scale.set(1, 0.55, 1); cloud.add(b); }
    const c0 = team.reduce((a, m) => a.add(m.pos), new THREE.Vector3()).multiplyScalar(1 / team.length); cloud.position.copy(c0); scene.add(cloud);
    E.ride = { t: 0, dur: 2.8, up, cloud, from: c0.clone(), to: new THREE.Vector3(cx, up ? Lg.y : height(cx, cz), cz), mem: team.map((m, i) => ({ m, off: new THREE.Vector3([0, -0.8, 0.8][i] || 0, 0, [0, 0.6, 0.6][i] ?? 0.9) })) };
    for (const m of team) { m.vel.set(0, 0, 0); if (m.ai) m.ai.task = null; }
    if (up) { const n = who || nimbusOf(); if (n) { say(n, 'cheer', '☁️', `☁️ ${n.name} summons a Nimbus Cloud: everyone hop on!`); bump(n.st, 'abil'); const lv = useAbility(n.st); if (lv) feed(`⭐ ${n.name}'s Nimbus Cloud reached level ${lv}!`, 'grow'); } }
    else feed('☁️ The Nimbus Cloud floats the team back down');
    npcEl.classList.remove('on');
  }
  function rideTick(dt) {
    const R2 = E.ride; R2.t += dt; const s = clamp(R2.t / R2.dur, 0, 1), e = s * s * (3 - 2 * s);
    const c = new THREE.Vector3().lerpVectors(R2.from, R2.to, e); c.y += Math.sin(Math.PI * s) * 3.2; R2.cloud.position.set(c.x, c.y - 0.05, c.z); R2.cloud.rotation.y += dt * 0.6;
    for (const { m, off } of R2.mem) { m.pos.set(c.x + off.x, c.y, c.z + off.z); m.holder.position.copy(m.pos); m.holder.rotation.y = m.heading; if (!(m.onceT > 0)) play(m, 'Idle'); }
    if (s >= 1) { scene.remove(R2.cloud); for (const { m } of R2.mem) { m.onLedge = R2.up; m.vel.set(0, 0, 0); }
      if (R2.up && !E.ledge.visited) { E.ledge.visited = true; for (const { m } of R2.mem) { bump(m.st, 'ledges'); logAct(m.st, '☁️', `Rode a Nimbus Cloud to a sky ledge in ${E.R.name}`); } toast('Sky ledge! Grab the treasure', 1800); }
      if (R2.up) for (const { m } of R2.mem) say(m, 'cheer', '🤩', null); E.ride = null; }
    const L = lead(); camPos.set(L.pos.x, L.pos.y + 7, L.pos.z + 9); camera.position.lerp(camPos, 1 - Math.exp(-dt * 4)); camLook.set(L.pos.x, L.pos.y + 0.6, L.pos.z - 1.5); camera.lookAt(camLook);
  }
  function openSkyChest() {
    const C = E.ledge.chest, Lg = E.ledge; C.open = true; const wx = Lg.x + (C.x - Lg.x), wz = C.z; burst(wx, Lg.y + 0.8, wz, '#ffd24d', 30, 3);
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.4; spawnLoot({ k: 'coin', n: Math.round(8 + E.R.danger * 5) }, wx + Math.cos(a) * 1.0, wz + 0.8 + Math.sin(a) * 0.7, true, true); }
    const owns = (id) => alive().some((m) => (m.st.owned || []).includes(id)); const pool = Object.keys(GEAR).filter((id) => !GEAR[id].find && !owns(id));
    const gid = !owns('crown') ? 'crown' : pool.length ? pool[(Math.random() * pool.length) | 0] : null; if (gid) spawnLoot({ k: 'gear', id: gid, n: 1 }, wx, wz + 1.4, true, true);
    spawnLoot(rollLoot(1, 0.6), wx - 1.1, wz + 1.2, true, true); for (const m of alive()) bump(m.st, 'chests'); toast('Sky treasure!', 1600);
  }

  function openChest() {
    const C = E.chest; C.open = true; const R = E.R; burst(C.x, height(C.x, C.z) + 1, C.z, '#ffd24d', 30, 3);
    const n = 3 + R.danger; for (let i = 0; i < n; i++) { const a = (i / n) * 6.28; spawnLoot(rollLoot(1, 0.35), C.x + Math.cos(a) * 1.4, C.z + 1.2 + Math.sin(a) * 1.1, true); }
    spawnLoot({ k: 'dew', n: 30 + R.danger * 25 }, C.x, C.z + 1.6, true); if (R.danger >= 3 || Math.random() < 0.4) spawnLoot({ k: 'vita', id: 'rainbow', n: 1 }, C.x - 1, C.z + 1.8, true);
    if (Math.random() < 0.35 + R.danger * 0.1) spawnLoot({ k: 'bag', id: R.danger >= 3 ? 'explorer' : 'backpack', n: 1 }, C.x + 1, C.z + 1.9, true);
    for (let i = 0; i < 2; i++) spawnLoot({ k: 'coin', n: Math.round(6 + R.danger * 3) }, C.x - 1.6 + i * 3.2, C.z + 2.2, true);
    if (Math.random() < 0.25) { const pool = Object.keys(GEAR).filter((id) => !GEAR[id].find); spawnLoot({ k: 'gear', id: pool[(Math.random() * pool.length) | 0], n: 1 }, C.x, C.z + 2.6, true); }
    for (const m of alive()) bump(m.st, 'chests');
    toast('Treasure!', 1600); E.exp = (E.exp || 0) + 15 * R.danger; for (const m of alive()) say(m, 'cheer', '🤩', null);
  }
  let hudT = 0;
  const rts = createRTS({ ui, scene: () => scene, E: () => E, camera: () => camera, region: () => region, S, save: () => game.save(), height, pathX, LIFT, lead: () => lead(), alive: () => alive(), dist2,
    nearestFoe: (p, r) => nearestFoe(p, r), hitFoe: (...a) => hitFoe(...a), killFoe: (...a) => killFoe(...a), spawnFoe: (...a) => spawnFoe(...a), dmgPop: (...a) => dmgPop(...a), burst: (...a) => burst(...a),
    toast: (...a) => toast(...a), feed: (...a) => feed(...a), say: (...a) => say(...a), blocked: (...a) => blocked(...a), esc });
  const camps = createCamps({ tier: () => quest.tier(), ui, E: () => E, S, save: () => game.save(), region: () => region, scene: () => scene, height, LIFT, alive: () => alive(), lead: () => lead(), team: () => E.team, blocked: (x, z, r) => blocked(x, z, r), nearestFoe: (p, r) => nearestFoe(p, r), maxHealth, dist: dist2,
    colliders: () => E.colliders, burst: (...a) => burst(...a), feed: (...a) => feed(...a), toast: (...a) => toast(...a),
    spot: (rnd, off) => { if (isWorld) return { x: LIFT.x + (rnd() - 0.5) * 70, z: LIFT.z - 4 - rnd() * 60 }; const z = -6 - rnd() * (LEN - 14), x = pathX(z) + (rnd() < 0.5 ? -1 : 1) * off; return { x, z }; } });
  const quest = createQuest({ adopt: (j) => game.adoptCross(lead().sp, j.name, j.wild), ui, E: () => E, S, save: () => game.save(), region: () => region, scene: () => scene, height, LIFT, lead: () => lead(), blocked: (x, z, r) => blocked(x, z, r), nearestFoe: (p, r) => nearestFoe(p, r), dist: dist2, trees: () => camps.trees(),
    spawnFoe: (...a) => spawnFoe(...a), burst: (...a) => burst(...a), feed: (...a) => feed(...a), toast: (...a) => toast(...a), pop: (pos, txt) => dmgPop(pos, 2.2, txt, 'm'), addCoins: (m, n) => { addCoins(m.st, n); m.coinsTrip += n; },
    hitFoe: (f, dmg) => { hitFoe(f, dmg, null, { area: true }); if (f.hp <= 0) killFoe(f, [lead()]); },
    spot: (rnd, off, frac) => { if (isWorld) return { x: LIFT.x + (rnd() < 0.5 ? -1 : 1) * (14 + off * 2), z: LIFT.z - 22 - frac * 40 }; const z = -LEN * frac, x = pathX(z) + (rnd() < 0.5 ? -1 : 1) * off; return { x, z }; } });
  const roam = createRoam({ extra: (m) => quest.next(m) || camps.auto(m, !quest.info() ? 2 : quest.info().stage === 'level' ? 0 : !quest.info().done.clear ? 1 : 2), restSpot: (p) => camps.restSpot(p), E: () => E, S, save: () => game.save(), region: () => region, alive: () => alive(), dist2, LIFT, nearestFoe: (p, r) => nearestFoe(p, r), blocked: (x, z, r) => blocked(x, z, r), maxHealth, bagCount, bagTake, bagRoom,
    inside: (x, z) => isWorld || (Math.abs(x - pathX(z)) < (GRIDON ? GRID.half : 12) - 1 && z > -LEN + 2.5 && z < 3), feed: (...a) => feed(...a),
    powerName: (s) => (s === 'talent' ? 'its talent' : s.startsWith('sum:') ? (SUMMONS[s.slice(4)] ? `${SUMMONS[s.slice(4)].icon} ${SUMMONS[s.slice(4)].name}` : s) : (() => { const m = E && E.team.find((o) => o.abil && o.abil.id === s); return m ? `${m.abil.icon || ''} ${m.abil.name}`.trim() : s; })()),
    ate: (m, F) => { burst(m.pos.x, m.pos.y + 0.9, m.pos.z, '#9cff9c', 10, 1.2); say(m, 'happy', F.icon, `🧠 ${m.name} eats ${F.name} to keep going (+${F.en} energy)`, { cls: 'grow' }); updPack(); } });
  const squads = createSquads({ ui, scene: () => scene, E: () => E, camera: () => camera, height, pathX, LIFT, get LEN() { return LEN; }, nestSpots: () => (isWorld ? NEST_SPOTS : GRIDON ? GRID.nests : null), world: () => (isWorld ? { townRoads: TOWN_ROADS, trails: TRAILS, bounds: BOUNDS, isles: ISLES, bridges: BRIDGE_LIST(pathX), walkable: (x, z, r) => walkable(x, z, pathX, r), step: (px, pz, nx, nz) => worldStep(px, pz, nx, nz, pathX), guide: (x, z, tx, tz) => worldGuide(x, z, tx, tz, pathX), randLand: (rnd) => randLand(rnd, pathX), dryNear: (x, z) => dryNear(x, z, pathX), landAt } : null), lead: () => lead(), alive: () => alive(),
    audio: () => (muted ? null : ac()), hurtBy: (m, dmg, x, z) => hurt(m, { dmg, obj: { position: new THREE.Vector3(x, 0, z) } }), nearestFoe: (p, r) => nearestFoe(p, r), hitFoe: (...a) => hitFoe(...a), killFoe: (...a) => killFoe(...a), spawnFoe: (...a) => spawnFoe(...a), dmgPop: (...a) => dmgPop(...a), burst: (...a) => burst(...a),
    toast: (...a) => toast(...a), feed: (...a) => feed(...a), blocked: (...a) => blocked(...a), nav: (u, tx, tz) => HL ? HL.navStep(u, tx, tz, 0) : GL ? GL.navStep(u, tx, tz) : null, grid: () => (GL ? GRID : null), S, save: () => game.save(), region: () => region, bossNav: () => (GL && GL.bossNav) || null, coins: (m, n) => { if (!m || !m.st) return; addCoins(m.st, n); m.coinsTrip = (m.coinsTrip || 0) + n; coinPop(m.pos, n); } });
  function hud() { hudT -= 1; if (hudT > 0) return; hudT = 6; const L = lead(); if (UE) { UE.tick(); if (window.__uiEditNext && E.phase === 'play' && E.t > 1.5) { window.__uiEditNext = false; UE.open(true); } } { const hh = $('.hb-top').offsetHeight; if (hh && hh !== ui._hbh) { ui._hbh = hh; ui.style.setProperty('--hbh', hh + 'px'); } const pb = $('.hb-panel').offsetHeight; if (pb && pb !== ui._hbb) { ui._hbb = pb; ui.style.setProperty('--hbb', (pb + 8) + 'px'); } }
    { const html = E.team.map((m, i) => { const mh = maxHealth(m.st), P = persLabel(m.st);
      return `<div class="exp-mem${i === E.lead ? ' lead' : ''}${m.out ? ' out' : ''}" data-i="${i}" title="${esc(m.name)}: ❤️${Math.round(m.st.health)} · 🎒${bagUsed(m.st)}/${bagSlots(m.st)}"><div class="pf">${m.out ? '💫' : m.emoT > 0 && m.emo ? m.emo : m.face ? `<img alt="" src="${m.face}">` : P.emoji}</div><div class="pn">${esc(m.name)}${E.tactic === 'flank' && E.decoy === m ? ' 🎭' : ''}</div>
        <div class="exp-bar"><i style="width:${m.out ? 0 : m.st.health / mh * 100}%;background:#7ed957"></i></div></div>`; }).join('');
      if (html !== teamEl._h) { teamEl._h = html; teamEl.innerHTML = html; } }
    { const mh = maxHealth(L.st); $('.hb-nm').textContent = `${persLabel(L.st).emoji} ${L.name}`; { if (E.phase === 'play' && E.t > 1.2) for (const m of E.team) if (m.face === undefined && !m.out) { const f = facePic(m); m.faceTry = (m.faceTry || 0) + 1; if (f || m.faceTry > 3) m.face = f; break; }
      const fc = L.face ? `<img alt="" src="${L.face}">` : (L.out ? '💫' : persLabel(L.st).emoji), fs = $('.hb-face span'); if (fs._h !== fc) { fs._h = fc; fs.innerHTML = fc; }
      { const sh = `<div class="hb-stab"><button type="button" data-st="summon" class="${sumTab === 'summon' ? 'on' : ''}">✨ Summon</button><button type="button" data-st="conjure" class="${sumTab === 'conjure' ? 'on' : ''}">🌀 Conjure</button></div>` + Object.keys(SUMMONS).filter((k) => !!SUMMONS[k].conjure === (sumTab === 'conjure')).sort((a, b) => (SUMMONS[a].first || 9) - (SUMMONS[b].first || 9)).map((k) => { const cd = (E.sum && E.sum[k]) || 0, S2 = SUMMONS[k]; return `<button type="button" class="hb-card ${cd > 0 ? 'cd' : 'rdy'}" data-sm="${k}" title="${S2.name}" style="border-color:${cd > 0 ? '' : S2.col}">${S2.art && ART[S2.art].ok ? `<img alt="" src="${artUrl(S2.art)}">` : `<b>${S2.icon}</b>`}<small>${S2.name}</small><i></i><u></u></button>`; }).join(''), se = $('.hb-sum'); if (se._h !== sh) { se._h = sh; se.innerHTML = sh; }
        for (const c of se.querySelectorAll('[data-sm]')) { const k = c.dataset.sm, cd = (E.sum && E.sum[k]) || 0, hgt = Math.round(cd / SUMMONS[k].cd * 100) + '%', tx = cd > 0 ? String(Math.ceil(cd)) : '', ii = c.querySelector('i'), u = c.querySelector('u'); if (ii.style.height !== hgt) ii.style.height = hgt; if (u.textContent !== tx) u.textContent = tx; } } if ($('.hb-wn').textContent !== L.name) $('.hb-wn').textContent = L.name; const lt = 'Lv. ' + L.st.level; if ($('.hb-wl').textContent !== lt) $('.hb-wl').textContent = lt; } { const mi = `🪙 ${L.st.coins || 0} · 🎒 ${bagUsed(L.st)}/${bagSlots(L.st)}`, me = $('.hb-mini2'); if (me.textContent !== mi) me.textContent = mi; } { const xb = $('.hb-st:nth-last-child(2) b'); const t = 'L' + L.st.level; if (xb.textContent !== t) xb.textContent = t; } $('.hb-st .hp').style.width = Math.max(0, L.st.health / mh * 100) + '%'; $('.hb-st .sp').style.width = Math.max(0, Math.min(100, L.st.energy)) + '%'; $('.hb-st .xp').style.width = Math.min(100, (L.st.exp || 0) / (L.st.level * 50) * 100) + '%';
      const its = L.st.bag.items.slice(0, 12), slots = Math.min(12, Math.max(8, bagSlots(L.st))); let bh = ''; for (let k = 0; k < slots; k++) { const it = its[k]; bh += it ? `<i>${itemIcon(it)}${it.n > 1 ? `<em>${it.n}</em>` : ''}</i>` : '<i></i>'; } const bg = $('.hb-bag'); if (bg._h !== bh) { bg._h = bh; bg.innerHTML = bh; } }
    atkBtn.querySelector('.cd').style.height = (L.atkCd / 0.85 * 100) + '%';
    const dl = Math.round(Math.hypot(L.pos.x - LIFT.x, L.pos.z - LIFT.z)), Q = questState();
    $('.exp-dir').textContent = E.near ? '☁️ At the Cloud Lift' : `☁️ Lift ${dl} m${Q.active ? ` · 📜 ${E.R.npc.quest.icon} ${Q.have}/${Q.need}` : ''}${E.chest && E.chest.open ? '' : (isWorld ? ` · ${WORLD ? WORLD.section().icon + ' ' + WORLD.section().name : ''}` : ' · 💎 chest by the cave')}${L.st.energy < 5 ? ' · 😴 tired' : ''}`; }

  // ---------------------------------------------------------------- end of an expedition
  function finish(ok, why) {
    if (!E || E.phase === 'end') return; E.phase = 'end'; delete S().trip; ui.classList.remove('play'); homeBtn.classList.remove('on'); npcEl.classList.remove('on');
    let html = '';
    const home = alive();
    if (ok) {
      const exp = Math.round((E.exp || 0) / Math.max(1, home.length) + 4); for (const m of home) { m.st.happy = Math.min(100, m.st.happy + 12); game.gainExp(m.sp, exp); courage(m, 3); }
      for (let i = 0; i < home.length; i++) for (let j = i + 1; j < home.length; j++) trust(home[i], home[j], 3);
      const newAcc = {}; for (const m of E.team) { logAct(m.st, '🧭', `Trip to ${E.R.name}: ${m.out ? 'fainted' : 'home safe'}${m.coinsTrip ? ` · +${Math.round(m.coinsTrip)} 🪙` : ''}`); newAcc[m.key] = checkAccolades(m.st); } E.newAcc = newAcc;
      const rows = E.team.map((m) => { const P = persLabel(m.st); const items = m.st.bag.items.map((it) => `${itemIcon(it)}${it.n > 1 ? '×' + it.n : ''}`).join(' ');
        const fr = E.team.filter((o) => o !== m).map((o) => `${o.name} ❤️${Math.round(trustOf(m.st, o.key))}`).join(', ');
        const acc = newAcc[m.key].map((a) => `${a.icon} ${esc(a.name)}`).join(', ');
        return `<li><b>${P.emoji} ${esc(m.name)}</b>${m.out ? ' 💫 fainted' : ''} · ${COIN.icon} +${Math.round(m.coinsTrip)} (${Math.round(m.st.coins)}) · 🎒 ${items || 'empty'}${acc ? `<br><small>🏅 New accolade: ${acc}</small>` : ''}${fr ? `<br><small>Trust: ${esc(fr)}</small>` : ''}</li>`; }).join('');
      E.expEach = exp; html = `<h3>☁️ Home safe!</h3><p>${home.map((m) => esc(m.name)).join(' & ')} rode the Cloud Lift back. Everything stays in each Sprout's own bag: store it in the Garden whenever you like.</p><ul class="exp-res">${rows}</ul><p>+${exp} EXP each · ${E.kills} foe${E.kills === 1 ? '' : 's'} beaten${E.chest && E.chest.open ? ' · chest opened' : ''}</p>`;
      notify(`Home from ${E.R.name}`, `${home.map((m) => m.name).join(' & ')} are back with full bags.`);
    } else {
      for (const m of E.team) { logAct(m.st, '💫', `Trip to ${E.R.name} ended early, bag lost`); checkAccolades(m.st); } for (const m of E.team) { if (!m.out) m.st.bag.items = []; m.st.health = Math.max(m.st.health, 15); m.st.happy = Math.max(0, m.st.happy - (why === 'faint' ? 20 : 5)); } if (E.exp) for (const m of E.team) game.gainExp(m.sp, Math.round(E.exp * 0.4 / E.team.length));
      html = why === 'faint' ? `<h3>💫 The team fainted!</h3><p>Friendly clouds carried everyone home, but their bags spilled in the Lowlands.</p><p>Let them eat, drink and rest before the next trip.</p>` : `<h3>Came home early</h3><p>The bags were left behind.</p>`;
    }
    try { E.report = runReport(!!ok, home); S().lastRun = E.report; } catch (er) { console.error('run report', er); }
    roam.stop(true); const camp = quest.finish(); camps.finish(); if (camp && (camp.worked || camp.joined)) setTimeout(() => notify(camp.joined ? (camp.joined.how === 'planted' ? `🌱 ${camp.joined.name} joins the garden!` : `🌱 ${camp.joined.name} is waiting as a cross seed`) : '🏕️ Campaign over', camp.joined && camp.joined.how !== 'planted' ? 'The garden is full. Release a Sprout, then plant it from the Garden menu.' : `The camps come down. Campaign ${camp.tier + 1} will be harder.`), 2500); rts.finish(); squads.finish(); game.save(); game.render(true);
    endEl.innerHTML = html + `<div style="display:flex;gap:8px;justify-content:center;margin-top:10px"><button class="exp-btn go" type="button" data-a="home">${labOnly() ? 'Back to the lab' : 'Back to the island'}</button></div>`; endEl.classList.add('on');
  }
  /** the trip summary shown on the home base (and kept as lastRun) */
  function runReport(ok, home) {
    const st = E.stat || {}, R = E.R, sq = squads.active() ? squads.state() : null, rs = rts.active() ? rts.state() : null;
    const team = E.team.map((m) => { const before = (E.snap && E.snap.bags[m.key]) || {}, now = bagMap(m.st), loot = [];
      if (ok || !m.out) for (const k in now) { const d = now[k] - (before[k] || 0); if (d > 0) { const [kk, id] = k.split(':'); const it = { k: kk, id: id === 'undefined' ? undefined : id, n: d }; loot.push(`${itemIcon(it)} ${itemName(it)}${d > 1 ? ' ×' + d : ''}`); } }
      const fr = E.team.filter((o) => o !== m).map((o) => `${o.name} ${Math.round(trustOf(m.st, o.key))}`).join(', ');
      return { name: m.name, emoji: persLabel(m.st).emoji, out: !!m.out, coins: Math.round(m.coinsTrip || 0), hp: Math.round(m.st.health), loot, acc: ((E.newAcc && E.newAcc[m.key]) || []).map((a) => `${a.icon} ${a.name}`), trust: fr ? `Trust: ${fr}` : '' }; });
    let quest = ''; try { const q = (S().quests || {})[R.npc.id]; if (q && (q.done || 0) > (JSON.parse(E.snap.quests || '{}').done || 0)) quest = R.npc.name; } catch (er) {}
    const res = {}; if (rs && E.snap && E.snap.stock) for (const k of Object.keys(rs.stock)) { const d = Math.floor(rs.stock[k] - (E.snap.stock[k] || 0)); if (d > 0) res[{ twig: '🪵', pebble: '🪨', dew: '💧' }[k] || k] = d; }
    const d = new Date();
    return { ok, region: R.name, icon: R.icon, when: d.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }), time: Math.round(E.t), depth: st.depth || 0, kills: E.kills, killsBy: st.killsBy || {},
      dmg: Math.round(st.dmg || 0), crits: st.crits || 0, combos: st.combos || 0, exp: ok ? (E.expEach || 0) : Math.round((E.exp || 0) * 0.4 / Math.max(1, E.team.length)), coins: team.reduce((a, m) => a + m.coins, 0),
      geodes: (E.geodes || []).filter((g) => g.done).length, chest: !!(E.chest && E.chest.open), sky: !!(E.ledge && E.ledge.chest && E.ledge.chest.open), quest, res, team,
      squad: sq && { camps: sq.nests.filter((n) => n.dead).length, campsAll: sq.nests.length, soldiers: sq.squads.reduce((a, q) => a + q.units.length, 0), best: Math.max(1, ...sq.squads.flatMap((q) => q.units.map((u) => u.lv))), fallen: sq.fallen || 0, caches: sq.caches.filter((c) => c.seen).length, seen: Math.round(sq.seen * 100) } };
  }
  endEl.addEventListener('click', (e) => { const b = e.target.closest('[data-a="home"]'); if (!b) return; endEl.classList.remove('on'); const rep = E && E.report;
    for (const sp of crew) try { if (sp.creature) { sp.creature.root.visible = true; sp.creature.setBehavior('cheer'); setTimeout(() => { try { sp.creature.setBehavior(garden.behavior || 'auto'); } catch (er) {} }, 2500); } } catch (er) {}
    const lead0 = leadSp, r0 = region === 'gridtest' || region === 'jawhall' ? region : 'battlelab'; close(); if (labOnly()) open(lead0, r0);   // the lab has no island: straight back to its map
    if (rep) setTimeout(() => showRunReport(rep), 350); });

  return { open, close, awayCheck, tripCheck, tripSave, editUI: (on = true) => UE && UE.open(on), resetUI: () => UE && UE.reset(), _ue: () => UE, active: () => active, lastRun: () => showRunReport(S().lastRun), state: () => (E ? { phase: E.phase, lead: E.lead, team: E.team.map((m) => ({ name: m.name, out: m.out, hp: Math.round(m.st.health), bag: bagUsed(m.st), pos: m.pos.toArray().map((v) => +v.toFixed(1)), task: m.ai.task && m.ai.task.kind })), foes: E.foes.filter((f) => !f.dead).length, kills: E.kills, chest: !!(E.chest && E.chest.open), near: E.near } : { phase: active ? 'map' : 'off' }),
    _E: () => E, _teleport: (x, z, all = true) => { if (!E) return; E.team.forEach((m, i) => { if (all || i === E.lead) { m.pos.x = x + (i ? (i === 1 ? -1 : 1) : 0); m.pos.z = z + (i ? 1 : 0); } }); }, _attack: () => attack(lead()), _combo: doCombo, _auto: (on = true) => setAuto(on), _roam: (on = true) => setRoam(on), _awayBack: (ms) => { const a2 = S().away; if (a2) { a2.at -= ms; game.save(); } return a2; }, _camps: () => camps, _quest: () => quest, _S: () => S(), _garden: () => game, _roamer: () => roam, _know: showKnow, _goal: () => E && E.AP && E.AP.goal && E.AP.goal.kind, _talk: npcTalk, _finish: finish, _abil: (i) => E && useAbil(E.team[i ?? E.lead]), _pow: () => { const o = E && powOwner(); return o && { name: o.m.name, down: !!o.down, txt: powBtn.querySelector('small').textContent }; }, _crew: () => crew, _rts: () => rts, _sq: () => squads, _cam: (k) => { if (k) setCam(k); return camMode; }, _step: (mx, mz, n = 1) => { const L = lead(); let v = 0; for (let i = 0; i < n; i++) v = moveMember(L, mx, mz, 3.6, 0.05); return v; }, memory: () => (active && renderer ? { textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries, region: E ? region : null, ...(WORLD ? { sections: WORLD.stats() } : {}) } : null), _world: () => WORLD, _summon: (id) => summon(id), _art: () => Object.fromEntries(Object.entries(ART).map(([k, v]) => [k, v.ok])), _free: (on, x, z) => { if (on != null) setFree(on); if (x != null) { freeAt.x = x; freeAt.z = z; } return { mode: camMode, at: { ...freeAt }, call: E && E.call }; }, _call: callSprout, _lock: (on) => { setLock(on ?? camMode !== 'lock'); return camMode; }, _nav: () => HL, _house: () => HB && { lvl: E.team.map((m) => m.lvl || 0), local: E.team.map((m) => { const p = HOUSE.toLocal(m.pos.x, m.pos.z); return { x: +p.x.toFixed(2), z: +p.z.toFixed(2), y: +(m.pos.y - HOUSE.y0).toFixed(2) }; }), toWorld: HOUSE.toWorld, dbg: (on) => { HB.dbg.visible = on ?? !HB.dbg.visible; return HB.dbg.visible; }, upper: HB.upper.visible, roof: HB.roof.visible }, regions: REGIONS };
}

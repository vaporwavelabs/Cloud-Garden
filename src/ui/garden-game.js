// Sprout Garden: the care + growth layer on top of the Cloud House Sprouts.
// Needs (hunger, thirst, energy, happiness, health), EXP and levels, seed drops into the inventory, Dewdrops,
// a shop, and cross-breeding. The Sprouts' own activities feed it: a grilled cloud fish fills hunger, a sip at the
// spring fills thirst, a nap restores energy. Low needs send a Sprout off to look after itself.
// Saved in localStorage 'sg.game'. Exposes window.__game for tests.
import { SEEDS, VITAS, varietyName } from './sprouts.js';
import { ensurePers, persLabel, trustOf, BAGS, BAG_ORDER, MEDS, bagSlots, bagAdd, bagTake, bagCount } from './personality.js';
import { ensureEco, gearBonus, GEAR, SLOTS, equip, abilityOf, addCoins, logAct, checkAccolades, DEW_PER_COIN, COIN } from './economy.js';
export { MEDS, BAGS };
/** A bag item as text: {k:'dew'|'seed'|'vita'|'food'|'med', id, n} */
export function itemIcon(it) { return it.k === 'dew' ? '💧' : it.k === 'seed' ? '🌱' : it.k === 'vita' ? (it.id === 'rainbow' ? '🌈' : it.id === 'nimbus' ? '☁️' : '✨') : it.k === 'food' ? SHOP.food[it.id].icon : it.k === 'med' ? MEDS[it.id].icon : '❔'; }
export function itemName(it) { return it.k === 'dew' ? 'Dewdrops' : it.k === 'seed' ? SEEDS[it.id].name + ' seed' : it.k === 'vita' ? VITAS[it.id].name : it.k === 'food' ? SHOP.food[it.id].name : it.k === 'med' ? MEDS[it.id].name : it.k; }

// ---------------------------------------------------------------- reference data (from sprout_garden.py, fixed)
export const ELEMENTS = {
  moss:  { element: 'Earth', cls: 'Forest Guardian', icon: '🌿', likes: 'rain and soft cloud', power: 12 },
  ember: { element: 'Fire',  cls: 'Ember Warden',    icon: '🔥', likes: 'sunshine and heat', power: 15 },
  glow:  { element: 'Light', cls: 'Glow Keeper',     icon: '✨', likes: 'night and rain', power: 13 },
  pearl: { element: 'Bloom', cls: 'Petal Sage',      icon: '🌸', likes: 'clear, mild days', power: 11 },
  frost: { element: 'Ice',   cls: 'Frost Sentinel',  icon: '❄️', likes: 'snow, fog and cold', power: 14 },
};
const TALENTS = {
  moss: ['Root Bind', 'Spore Burst', 'Bark Armor'], ember: ['Ember Shot', 'Flame Bloom', 'Heat Aura'], glow: ['Glow Pulse', 'Photon Burst', 'Illuminate'],
  pearl: ['Petal Wave', 'Pollen Drift', 'Mist Veil'], frost: ['Frost Spike', 'Chill Wind', 'Crystal Guard'],
};
const VITA_TALENT = { sun: 'Solar Flare', moon: 'Lunar Tide', thunder: 'Storm Strike', rainbow: 'Prism Burst', nimbus: 'Mist Glide' };
const HYBRID_TALENTS = ['Hybrid Vigor', 'Cross Bloom', 'Elemental Fusion', 'Seed Surge'];
export const SHOP = {
  food: { leaf: { name: 'Leaf Mash', cost: 15, hunger: 25, exp: 3, icon: '🥬' }, nectar: { name: 'Sweet Nectar', cost: 45, hunger: 40, exp: 10, icon: '🍯' },
          tonic: { name: 'Growth Tonic', cost: 80, exp: 40, icon: '🧪' } },
  vitas: { sun: 60, moon: 55, thunder: 85, nimbus: 95, rainbow: 140 },
  seeds: { moss: 40, ember: 55, glow: 50, pearl: 45, frost: 60 },
};
const START = () => ({ v: 1, dew: 250, seeds: { moss: 3, ember: 2, glow: 1, pearl: 1, frost: 1 }, vitas: { sun: 2, moon: 1, thunder: 1, nimbus: 1, rainbow: 0 },
  food: { leaf: 5, nectar: 1, tonic: 0 }, meds: { balm: 2 }, cross: [], stats: {}, at: Date.now(), firstFree: true });

// per real minute while awake; hybrids decay 20% slower
const RATE = { hunger: 1.0, thirst: 1.3, energy: 0.7, sleepEnergy: 6, happyUp: 0.4, happyDown: 1.5, hurt: 1.0, heal: 0.8 };
const expNeed = (lv) => lv * 50;
const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
const pick = (a) => a[(Math.random() * a.length) | 0];
const RAINY = new Set(['drizzle', 'rain', 'heavyrain', 'thunderstorm', 'sleet']);

function newStats(seed, vita, hybrid = false) {
  const t = [...TALENTS[seed]].sort(() => Math.random() - 0.5).slice(0, 2); t.push(VITA_TALENT[vita]); if (hybrid) t.push(pick(HYBRID_TALENTS));
  return { level: 1, exp: 0, hunger: 80, thirst: 80, energy: 100, happy: 70, health: 100, seedsMade: 0, talents: t, hybrid: !!hybrid, born: Date.now(), fish: 0, meals: 0 };
}
export const maxHealth = (st) => Math.min(120, 100 + 5 * (st.level - 1)) + gearBonus(st).hp;

export function createGardenGame({ garden, voice = null, getWeather = () => ({}), isNight = () => false, notify = () => {}, onViewSprout = () => {}, openPlantMenu = () => {}, onExplore = () => {}, onProfile = () => {}, onChange = () => {}, onLevelUp = () => {} }) {
  let S = load();
  if (!S.nimbusGift) { S.nimbusGift = true; S.vitas.nimbus = Math.max(1, S.vitas.nimbus || 0); }   // existing saves get one Nimbus packet to try
  function load() {
    try { const v = JSON.parse(localStorage.getItem('sg.game') || 'null'); if (v && v.v === 1 && typeof v.dew === 'number') return { ...START(), ...v, stats: v.stats || {}, cross: Array.isArray(v.cross) ? v.cross : [] }; } catch (e) {}
    return START();
  }
  let saveT = 0; const save = () => { try { S.at = Date.now(); localStorage.setItem('sg.game', JSON.stringify(S)); } catch (e) {} };
  addEventListener('pagehide', save);
  const statsOf = (sp) => { if (!sp || !sp.key) return null; if (!S.stats[sp.key]) S.stats[sp.key] = newStats(sp.seed, sp.vita, !!sp.nick); const st = S.stats[sp.key]; if (!st.pers || !st.bag || !st.trust) ensurePers(st, sp.key); if (st.coins == null || !st.gear) ensureEco(st); return st; };

  // ---- time away: needs drift at half speed, a sleeping garden rests (no energy loss), capped at 12 h
  { const mins = Math.min(720, Math.max(0, (Date.now() - (S.at || Date.now())) / 60000));
    if (mins > 1) for (const k in S.stats) { const st = S.stats[k], f = st.hybrid ? 0.8 : 1;
      st.hunger = clamp(st.hunger - mins * RATE.hunger * 0.5 * f); st.thirst = clamp(st.thirst - mins * RATE.thirst * 0.5 * f); st.energy = clamp(st.energy + mins * 2);
      if (st.hunger > 50 && st.thirst > 50) st.health = clamp(st.health + mins * RATE.heal, 0, maxHealth(st)); }
    S.awayMins = mins; }

  // ---- favoured weather per element (happiness + EXP boost)
  function favoured(seed) {
    const w = getWeather() || {}, s = w.state || 'clear', night = isNight(), t = w.temp;
    switch (seed) {
      case 'moss': return RAINY.has(s) || s === 'drizzle' || s === 'partly' || s === 'overcast';
      case 'ember': return s === 'heat' || (s === 'clear' && !night) || (t != null && t >= 26);
      case 'glow': return night || RAINY.has(s) || s === 'fog';
      case 'pearl': return !night && (s === 'clear' || s === 'partly') && !(t != null && (t < 8 || t > 32));
      case 'frost': return s === 'snow' || s === 'sleet' || s === 'fog' || (t != null && t <= 5);
    }
    return false;
  }
  function mood(sp, st) {
    if (st.health < 25) return ['Wilted', '🥀'];
    if (st.energy < 20) return ['Sleepy', '😴'];
    if (st.hunger < 25) return ['Hungry', '🍽️'];
    if (st.thirst < 25) return ['Thirsty', '💧'];
    if (st.happy < 35) return ['Gloomy', '☁️'];
    if (favoured(sp.seed) && st.happy > 60) return ['Playful', '✨'];
    if (st.happy > 85) return ['Excited', '🌟'];
    if (st.happy > 65) return ['Happy', '😊'];
    return ['Content', '😌'];
  }

  // ---- EXP, levels, seed drops (fixed: drops go into the inventory)
  function gainExp(sp, n) {
    const st = statsOf(sp); if (!st) return; if (favoured(sp.seed)) n *= 1.25; st.exp += n;
    while (st.exp >= expNeed(st.level)) {
      st.exp -= expNeed(st.level); st.level++; st.health = clamp(st.health + 5, 0, maxHealth(st)); const dew = 20 + st.level * 2; S.dew += dew;
      let drop = st.level % 3 === 0 || Math.random() < 0.35;
      if (drop) { st.seedsMade++; S.seeds[sp.seed] = (S.seeds[sp.seed] || 0) + 1; }
      notify(`✨ ${sp.name} reached level ${st.level}!`, `+${dew} Dewdrops${drop ? ` · dropped a ${SEEDS[sp.seed].name} seed 🌱` : ''}`);
      try { if (voice && voice.say && sp.creature) voice.say(sp.creature, 'cheer'); } catch (e) {}
      logAct(st, '⬆️', `Reached level ${st.level}`); checkAccolades(st);
      try { onLevelUp(sp, st.level); } catch (e) { console.warn('onLevelUp', e); }
    }
    dirty();
  }
  let isDirty = false; const dirty = () => { isDirty = true; };

  // ---- events from the Sprouts' own activities
  function onEvent(sp, e) {
    const st = statsOf(sp); if (!st) return;
    if (e === 'catch') { S.dew += 5; st.fish++; st.happy = clamp(st.happy + 4); gainExp(sp, 6); }
    else if (e === 'eat') { st.hunger = clamp(st.hunger + 35); st.meals++; st.happy = clamp(st.happy + 3); gainExp(sp, 4); }
    else if (e === 'drink') { st.thirst = clamp(st.thirst + 22); gainExp(sp, 2); }
    else if (e === 'splash') { st.thirst = clamp(st.thirst + 8); st.happy = clamp(st.happy + 5); gainExp(sp, 2); }
    dirty();
  }

  // ---- needs-driven behaviour: a Sprout looks after itself (only while the garden is on Auto)
  const seek = new Map();   // key -> 'grill' | 'water' | 'sleep'
  function steer(sp, st) {
    const c = sp.creature; if (!c || !sp.ready || !c.setBehavior) return;
    const cur = seek.get(sp.key) || null;
    if (garden.behavior !== 'auto') { if (cur) seek.delete(sp.key); return; }
    let want = cur;
    if (cur === 'grill' && st.hunger > 65) want = null;
    if (cur === 'water' && st.thirst > 75) want = null;
    if (cur === 'sleep' && st.energy > 85) want = null;
    if (!want) {
      if (st.hunger < 20) want = 'grill'; else if (st.thirst < 20) want = 'water'; else if (st.energy < 15) want = 'sleep';
      else if (st.hunger < 35) want = 'grill'; else if (st.thirst < 35) want = 'water';
    }
    if (want !== cur) {
      if (want) seek.set(sp.key, want); else seek.delete(sp.key);
      try { c.setBehavior(want || 'auto'); } catch (e) {}
    }
  }

  // ---- per-frame update
  let acc = 0, steerT = 0, uiT = 0;
  function update(dt) {
    acc += dt; steerT += dt; uiT += dt;
    if (acc >= 1) {
      const m = acc / 60; acc = 0;
      for (const sp of garden.list) {
        if (!sp.ready || !sp.creature) continue; const st = statsOf(sp), f = st.hybrid ? 0.8 : 1, cs = sp.creature.getState();
        const asleep = cs.clip === 'SleepLoop' || cs.clip === 'SleepDown' || (cs.task === 'home' && cs.away);
        st.hunger = clamp(st.hunger - m * RATE.hunger * f); st.thirst = clamp(st.thirst - m * RATE.thirst * f);
        st.energy = clamp(st.energy + (asleep ? m * RATE.sleepEnergy : -m * RATE.energy * f));
        const starving = st.hunger < 20 || st.thirst < 15;
        if (starving) { st.happy = clamp(st.happy - m * RATE.happyDown); st.health = clamp(st.health - m * RATE.hurt, 0, maxHealth(st)); }
        else if (st.hunger > 50 && st.thirst > 50) st.health = clamp(st.health + m * RATE.heal, 0, maxHealth(st));
        if (st.hunger > 60 && st.thirst > 60) st.happy = clamp(st.happy + m * RATE.happyUp * (favoured(sp.seed) ? 2 : 1));
        if (cs.clip === 'Cheer') st.happy = clamp(st.happy + m * 6);
        if (st.happy > 60 && !asleep) st.xpBank = (st.xpBank || 0) + m;   // 1 EXP per happy minute
        if (st.xpBank >= 1) { const n = Math.floor(st.xpBank); st.xpBank -= n; gainExp(sp, n); }
      }
      dirty();
    }
    if (steerT >= 2) { steerT = 0; for (const sp of garden.list) { const st = statsOf(sp); if (st) steer(sp, st); } }
    if (isDirty && (saveT += dt) > 5) { saveT = 0; isDirty = false; save(); }
    if (uiT >= 1) { uiT = 0; if (panelOpen) render(); badge(); }
  }

  // ---- player actions
  const cool = new Map();   // `${key}:${act}` -> time
  const cooling = (sp, act, s) => { const k = sp.key + ':' + act, t = performance.now(), l = cool.get(k) || -1e9; if (t - l < s * 1000) return Math.ceil((s * 1000 - (t - l)) / 1000); return 0; };
  const startCool = (sp, act) => cool.set(sp.key + ':' + act, performance.now());
  function cheer(sp, mood = 'happy') { const c = sp.creature; try { if (voice && voice.say && c) voice.say(c, mood); } catch (e) {}
    if (c && garden.behavior === 'auto' && !seek.get(sp.key) && c.setBehavior) { try { c.setBehavior('cheer'); setTimeout(() => { if (!seek.get(sp.key) && garden.behavior === 'auto') c.setBehavior('auto'); }, 2600); } catch (e) {} } }
  const act = {
    feed(sp, kind = 'leaf') { const st = statsOf(sp), f = SHOP.food[kind]; if (!st || !f || !(S.food[kind] > 0) || kind === 'tonic') return false;
      if (st.hunger >= 98) { notify(`${sp.name} is full.`); return false; }
      S.food[kind]--; st.hunger = clamp(st.hunger + f.hunger); st.happy = clamp(st.happy + 5); st.meals++; gainExp(sp, f.exp); cheer(sp, 'catch'); dirty(); render(); return true; },
    water(sp) { const st = statsOf(sp); if (!st || cooling(sp, 'water', 20)) return false; startCool(sp, 'water');
      st.thirst = clamp(st.thirst + 25); st.happy = clamp(st.happy + 4); gainExp(sp, 1); cheer(sp, 'happy'); dirty(); render(); return true; },
    pet(sp) { const st = statsOf(sp); if (!st || cooling(sp, 'pet', 15)) return false; startCool(sp, 'pet');
      st.happy = clamp(st.happy + 6); gainExp(sp, 1); cheer(sp, 'happy'); dirty(); render(); return true; },
    tonic(sp) { const st = statsOf(sp); if (!st || !(S.food.tonic > 0)) return false; S.food.tonic--; gainExp(sp, SHOP.food.tonic.exp); cheer(sp, 'cheer'); dirty(); render(); return true; },
  };
  // ---- each Sprout's own bag: store into the garden storage, take from it, give to another Sprout, upgrade
  const storeBag = { dew: null, seed: 'seeds', vita: 'vitas', food: 'food', med: 'meds' };
  function toStorage(it) { if (it.k === 'dew') S.dew += it.n; else { const b = S[storeBag[it.k]] || (S[storeBag[it.k]] = {}); b[it.id] = (b[it.id] || 0) + it.n; } }
  const bagOps = {
    store(sp, i) { const st = statsOf(sp), it = st && st.bag.items[i]; if (!it) return false; st.bag.items.splice(i, 1); toStorage(it); dirty(); save(); render(true); onChange(); return true; },
    storeAll(sp) { const st = statsOf(sp); if (!st) return false; for (const it of st.bag.items) toStorage(it); st.bag.items = []; dirty(); save(); render(true); onChange(); return true; },
    take(sp, k, id) { const st = statsOf(sp), b = S[storeBag[k]]; if (!st || !b || !(b[id] > 0)) return false; if (bagAdd(st, { k, id, n: 1 })) { notify(`${sp.name}'s bag is full.`, 'Store something or get a bigger bag.'); return false; } b[id]--; dirty(); save(); render(true); return true; },
    give(sp, i, to) { const a = statsOf(sp), b = statsOf(to), it = a && a.bag.items[i]; if (!it || !b) return false; const left = bagAdd(b, { ...it }); if (left === it.n) { notify(`${to.name}'s bag is full.`); return false; }
      const moved = it.n - left; it.n = left; if (!it.n) a.bag.items.splice(i, 1); notify(`${sp.name} gave ${to.name} ${moved} ${itemName(it)}`, 'Sharing builds trust.'); a.trust[to.key] = Math.min(100, trustOf(a, to.key) + 2); b.trust[sp.key] = Math.min(100, trustOf(b, sp.key) + 4); dirty(); save(); render(true); return true; },
    use(sp, i) { const st = statsOf(sp), it = st && st.bag.items[i]; if (!it) return false;
      if (it.k === 'med') { st.health = clamp(st.health + MEDS[it.id].heal, 0, maxHealth(st)); } else if (it.k === 'food' && it.id !== 'tonic') { st.hunger = clamp(st.hunger + SHOP.food[it.id].hunger); gainExp(sp, SHOP.food[it.id].exp); } else if (it.k === 'food') gainExp(sp, SHOP.food.tonic.exp); else return false;
      bagTake(st, it.k, it.id, 1); cheer(sp, 'catch'); dirty(); save(); render(true); return true; },
    upgrade(sp) { const st = statsOf(sp); if (!st) return false; const i = BAG_ORDER.indexOf(st.bag.type), next = BAG_ORDER[i + 1]; if (!next) return false; const c = BAGS[next].cost;
      if ((st.coins || 0) < c) { notify(`${sp.name} needs more Cloud Coins.`, `${COIN.icon}${c} needed, ${sp.name} has ${Math.floor(st.coins || 0)}. Earn coins in the Lowlands.`); return false; } addCoins(st, -c); logAct(st, BAGS[next].icon, `Bought a ${BAGS[next].name}`); st.bag.type = next; notify(`${sp.name} got a ${BAGS[next].name}!`, `${BAGS[next].slots} slots.`); dirty(); save(); render(true); onChange(); return true; },
  };
  // ---- Cloud Coins: each Sprout's own purse buys gear and bags; the garden's Dewdrops change into coins and back
  const coinOps = {
    buyGear(sp, id) { const st = statsOf(sp), G = GEAR[id]; if (!st || !G || G.find) return false; if (st.owned.includes(id)) { notify(`${sp.name} already has ${G.name}.`); return false; }
      if (st.coins < G.cost) { notify(`${sp.name} needs more Cloud Coins.`, `${COIN.icon}${G.cost} needed, ${sp.name} has ${Math.floor(st.coins)}.`); return false; }
      addCoins(st, -G.cost); st.owned.push(id); if (!st.gear[G.slot]) st.gear[G.slot] = id; logAct(st, G.icon, `Bought ${G.name}`); notify(`${G.icon} ${sp.name} got ${G.name}!`, G.desc); dirty(); save(); render(true); onChange(); return true; },
    equip(sp, id) { const st = statsOf(sp); if (!st || !equip(st, id)) return false; st.health = Math.min(st.health, maxHealth(st)); dirty(); save(); render(true); onChange(); return true; },
    toCoins(sp, coins = 10) { const st = statsOf(sp), dew = coins * DEW_PER_COIN; if (!st) return false; if (S.dew < dew) { notify('Not enough Dewdrops.', `💧${dew} needed.`); return false; } S.dew -= dew; addCoins(st, coins); dirty(); save(); render(true); onChange(); return true; },
    toDew(sp, coins = 10) { const st = statsOf(sp); if (!st || st.coins < coins) { notify(`${sp ? sp.name : 'This Sprout'} doesn't have ${coins} coins.`); return false; } addCoins(st, -coins); S.dew += coins * (DEW_PER_COIN - 2); dirty(); save(); render(true); onChange(); return true; },
  };
  let shopFor = null;
  // Pet / Poke / Feed from the View Sprout bar (that bar already plays the cheer + voice)
  function careFromView(sp, kind) {
    const st = statsOf(sp); if (!st) return false;
    if (kind === 'feed') { const k = S.food.leaf > 0 ? 'leaf' : S.food.nectar > 0 ? 'nectar' : null;
      if (!k) { notify('No treats left.', 'Buy Leaf Mash in Garden → Shop.'); return false; }
      S.food[k]--; st.hunger = clamp(st.hunger + SHOP.food[k].hunger); st.happy = clamp(st.happy + 5); st.meals++; gainExp(sp, SHOP.food[k].exp); }
    else if (kind === 'pet') { if (cooling(sp, 'pet', 15)) return false; startCool(sp, 'pet'); st.happy = clamp(st.happy + 6); gainExp(sp, 1); }
    else if (kind === 'poke') { st.happy = clamp(st.happy + 2); }
    dirty(); render(); return true;
  }
  function buy(cat, id) {
    const cost = cat === 'food' ? SHOP.food[id] && SHOP.food[id].cost : cat === 'meds' ? MEDS[id] && MEDS[id].cost : SHOP[cat] && SHOP[cat][id]; if (!cost) return false;
    if (S.dew < cost) { notify('Not enough Dewdrops.', `${cost} needed, you have ${S.dew}.`); return false; }
    S.dew -= cost; const bag = cat === 'food' ? S.food : cat === 'meds' ? (S.meds || (S.meds = {})) : cat === 'vitas' ? S.vitas : S.seeds; bag[id] = (bag[id] || 0) + 1; dirty(); save(); render(); onChange(); return true;
  }
  // planting consumes a seed + a Vitamix packet (a cross seed needs no packet: its Vitamix is inside)
  async function plant(seed, vita, opts = {}) {
    if (garden.list.length >= garden.max) { notify('The garden is full (3 Sprouts).', 'Release one to make room.'); return null; }
    if (!(S.seeds[seed] > 0) || !(S.vitas[vita] > 0)) { notify('Missing a seed or Vitamix packet.', 'Buy more in the Garden → Shop.'); return null; }
    S.seeds[seed]--; S.vitas[vita]--; save(); onChange();
    const sp = await garden.plant(seed, vita, opts);
    if (!sp) { S.seeds[seed]++; S.vitas[vita]++; save(); onChange(); return null; }
    statsOf(sp); save(); render(); return sp;
  }
  async function plantCross(id) {
    const i = S.cross.findIndex((c) => c.id === id); if (i < 0) return null; const x = S.cross[i];
    if (garden.list.length >= garden.max) { notify('The garden is full (3 Sprouts).', 'Release one to make room.'); return null; }
    S.cross.splice(i, 1); save();
    const sp = await garden.plant(x.seed, x.vita, { nick: x.name });
    if (!sp) { S.cross.splice(i, 0, x); save(); return null; }
    S.stats[sp.key] = newStats(x.seed, x.vita, true); S.stats[sp.key].parents = x.parents; save(); render(); onChange(); return sp;
  }
  // ---- cross-breeding (fixed: parents' seed drops are real inventory, the check uses them)
  function canCross(a, b) {
    if (!a || !b || a === b) return 'Pick two different Sprouts.';
    const A = statsOf(a), B = statsOf(b);
    if (A.level < 4 || B.level < 4) return 'Both Sprouts must be level 4 or higher.';
    if (A.seedsMade < 1 || B.seedsMade < 1) return 'Both Sprouts must have dropped at least one seed.';
    const need = {}; need[a.seed] = (need[a.seed] || 0) + 1; need[b.seed] = (need[b.seed] || 0) + 1;
    for (const k in need) if ((S.seeds[k] || 0) < need[k]) return `You need ${need[k]} ${SEEDS[k].name} seed${need[k] > 1 ? 's' : ''} in your bag.`;
    return '';
  }
  function hybridName(a, b) {
    const pre = [a.variety || a.name, b.variety || b.name].map((n) => n.replace(/[^A-Za-z]/g, '').slice(0, 4)).concat([ELEMENTS[a.seed].element.slice(0, 3), ELEMENTS[b.seed].element.slice(0, 3)]);
    const p = pick(pre); return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() + pick(['bloom', 'sprout', 'wisp', 'bud', 'flare', 'moss', 'petal']);
  }
  function cross(a, b) {
    const why = canCross(a, b); if (why) { notify(why); return null; }
    const A = statsOf(a), B = statsOf(b);
    S.seeds[a.seed]--; S.seeds[b.seed]--;
    let seed = A.level >= B.level ? a.seed : b.seed; if (Math.random() < 0.3) seed = pick([a.seed, b.seed]);
    const vita = Math.random() < 0.5 ? a.vita : b.vita;
    const x = { id: 'x' + Date.now().toString(36), seed, vita, name: hybridName(a, b), parents: [a.name, b.name] };
    S.cross.push(x); S.dew += 30; save(); render(); onChange();
    notify(`🌟 Cross success: ${x.name}`, `${SEEDS[seed].name} + ${VITAS[vita].name} · plant it from Garden → Bag`);
    return x;
  }
  function onRemove(sp) { if (sp && sp.key) { delete S.stats[sp.key]; seek.delete(sp.key); save(); render(); } }

  // ---------------------------------------------------------------- UI: Garden button + panel
  const css = document.createElement('style'); css.textContent = `
  #sgBtn{position:fixed;z-index:22;right:calc(18px + env(safe-area-inset-right));bottom:calc(18px + env(safe-area-inset-bottom));height:52px;padding:0 16px 0 12px;border-radius:20px;border:1.5px solid var(--rim);display:flex;align-items:center;gap:8px;
    background:linear-gradient(160deg,rgba(255,255,255,.66),rgba(215,208,232,.52));backdrop-filter:blur(14px) saturate(1.2);-webkit-backdrop-filter:blur(14px) saturate(1.2);box-shadow:0 10px 26px rgba(60,40,90,.25),inset 0 1px 0 rgba(255,255,255,.9);
    font:900 15px/1 Nunito,system-ui,sans-serif;color:var(--ink)}
  #sgBtn i{font-style:normal;font-size:22px}#sgBtn b{font-weight:900;font-size:12px;color:var(--ink2)}
  #sgBtn.alert::after{content:'';position:absolute;top:-4px;right:-4px;width:14px;height:14px;border-radius:50%;background:#f43f5e;border:2px solid #fff}
  body.menu-open #sgBtn,body.house-mode #sgBtn{display:none}
  body.theme-island #sgBtn{background:linear-gradient(160deg,#2f3035,#242529);border:1px solid rgba(255,255,255,.06);color:#eee;box-shadow:5px 5px 12px rgba(0,0,0,.5)}
  body.theme-island #sgBtn b{color:#bbb}
  #sgPanel{position:fixed;z-index:31;right:0;top:0;bottom:0;width:min(400px,100vw);box-sizing:border-box;display:flex;flex-direction:column;background:var(--glass);backdrop-filter:blur(26px) saturate(1.25);-webkit-backdrop-filter:blur(26px) saturate(1.25);
    border-left:1.5px solid var(--rim);border-radius:30px 0 0 30px;box-shadow:-12px 0 40px rgba(60,40,90,.22);transform:translateX(106%);transition:transform .34s cubic-bezier(.2,.8,.2,1);color:var(--ink);font-family:Nunito,system-ui,sans-serif}
  body.sg-open #sgPanel{transform:none}
  @media (max-width:640px){#sgPanel{top:auto;left:0;width:100vw;height:78vh;border-radius:28px 28px 0 0;border-left:0;border-top:1.5px solid var(--rim);transform:translateY(106%)}}
  #sgPanel header{display:flex;align-items:center;gap:10px;padding:calc(14px + env(safe-area-inset-top)) 16px 10px 18px}
  @media (max-width:640px){#sgPanel header{padding-top:14px}}
  #sgPanel h2{margin:0;font-size:22px;font-weight:900;color:#fff;text-shadow:0 2px 4px rgba(70,55,100,.35);flex:1}
  .sg-dew{font-weight:900;font-size:14px;padding:6px 11px;border-radius:999px;background:rgba(255,255,255,.7);border:1px solid #fff}
  #sgClose{width:38px;height:38px;border-radius:13px;border:1.5px solid var(--rim);background:rgba(255,255,255,.5);color:var(--ink);font-weight:900;font-size:16px}
  .sg-tabs{display:flex;gap:4px;margin:0 14px 8px;padding:3px;border-radius:999px;background:rgba(255,255,255,.4);border:1px solid rgba(255,255,255,.8)}
  .sg-tabs button{flex:1;border:0;border-radius:999px;padding:8px 4px;background:transparent;color:var(--ink2);font:800 13px Nunito,system-ui,sans-serif}
  .sg-tabs button.on{background:#fff;color:var(--ink);box-shadow:0 2px 6px rgba(70,55,100,.15)}
  .sg-body{flex:1;overflow-y:auto;padding:2px 14px calc(18px + env(safe-area-inset-bottom));overscroll-behavior:contain;touch-action:pan-y}
  .sg-card{background:rgba(255,255,255,.42);border:1px solid rgba(255,255,255,.8);border-radius:20px;padding:12px 13px;margin:0 0 10px;box-shadow:inset 0 1px 0 rgba(255,255,255,.8)}
  .sg-top{display:flex;align-items:center;gap:10px}.sg-top img{width:40px;height:40px;object-fit:contain;filter:drop-shadow(0 3px 4px rgba(60,40,90,.25))}
  .sg-name{font-weight:900;font-size:16px;line-height:1.15}.sg-sub{font-size:11.5px;font-weight:700;color:var(--ink2)}
  .sg-lv{margin-left:auto;text-align:right;font-weight:900;font-size:13px;white-space:nowrap}.sg-mood{font-size:12px;font-weight:800;color:var(--ink2)}
  .sg-bars{display:grid;grid-template-columns:auto 1fr auto;gap:4px 8px;align-items:center;margin:10px 0 8px;font-size:11.5px;font-weight:800}
  .sg-bar{height:8px;border-radius:99px;background:rgba(90,70,130,.14);overflow:hidden}.sg-bar i{display:block;height:100%;border-radius:99px}
  .sg-num{font-variant-numeric:tabular-nums;color:var(--ink2);min-width:30px;text-align:right}
  .sg-acts{display:flex;flex-wrap:wrap;gap:6px}
  .sg-acts button,.sg-btn{border:1px solid rgba(255,255,255,.9);border-radius:999px;padding:7px 11px;background:rgba(255,255,255,.75);color:var(--ink);font:800 12.5px Nunito,system-ui,sans-serif;box-shadow:0 2px 6px rgba(70,55,100,.1)}
  .sg-acts button:disabled,.sg-btn:disabled{opacity:.42}
  .sg-btn.pri{background:linear-gradient(120deg,#a78bfa,#f472b6);color:#fff;border-color:transparent}
  .sg-tal{font-size:11px;font-weight:700;color:var(--ink2);margin-top:7px}
  .sg-tag{display:inline-block;font-size:10px;font-weight:900;letter-spacing:.06em;padding:2px 7px;border-radius:99px;background:linear-gradient(120deg,#fde68a,#f9a8d4);color:#6b2350;margin-left:4px;vertical-align:2px}
  .sg-h{font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:var(--ink2);font-weight:900;margin:12px 2px 6px}
  .sg-row{display:flex;align-items:center;gap:10px;padding:7px 9px;border-radius:14px;background:rgba(255,255,255,.4);border:1px solid rgba(255,255,255,.75);margin-bottom:6px;font-weight:800;font-size:13.5px}
  .sg-row img{width:30px;height:30px;object-fit:contain}.sg-row span{flex:1}.sg-row small{color:var(--ink2);font-weight:700}
  .sg-cnt{font-variant-numeric:tabular-nums;min-width:26px;text-align:center;font-weight:900}
  .sg-empty{text-align:center;padding:26px 10px;font-weight:800;color:var(--ink2)}
  .sg-help{font-size:12px;line-height:1.55;color:var(--ink2);font-weight:700;margin:6px 2px}
  .sg-pick{display:grid;grid-template-columns:1fr 1fr;gap:8px}.sg-pick select{width:100%;border:1px solid rgba(255,255,255,.85);border-radius:12px;padding:8px;background:rgba(255,255,255,.75);color:var(--ink);font:800 13px Nunito,system-ui,sans-serif}
  .sg-bagh{font-size:12px;font-weight:900;margin:2px 0 5px;display:flex;align-items:center;gap:6px;flex-wrap:wrap}.sg-bagh button{border:1px solid rgba(255,255,255,.9);border-radius:999px;padding:4px 9px;background:linear-gradient(120deg,#fde68a,#f9a8d4);color:#6b2350;font:900 11px Nunito,system-ui,sans-serif}.sg-bagh button:disabled{opacity:.45}
  .sg-slots{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px}.sg-slot{position:relative;width:38px;height:38px;border-radius:12px;border:1.5px solid rgba(255,255,255,.9);background:rgba(255,255,255,.7);font-size:19px;padding:0;line-height:34px;text-align:center}
  .sg-slot small{position:absolute;right:2px;bottom:0;font-size:10px;font-weight:900;line-height:1;color:var(--ink)}.sg-slot.empty{background:rgba(255,255,255,.25);border-style:dashed}.sg-slot.on{border-color:#a78bfa;box-shadow:0 0 0 2px #a78bfa}
  .sg-slotacts{margin-bottom:4px;align-items:center}.sg-slotacts b{font-size:12px;margin-right:2px}
  .sg-why{font-size:12.5px;font-weight:800;color:#b0476a;margin:8px 2px}
  `;
  document.head.appendChild(css);
  const btn = document.createElement('button'); btn.id = 'sgBtn'; btn.type = 'button'; btn.setAttribute('aria-label', 'Open the garden'); btn.innerHTML = '<i>🌱</i><span>Garden</span><b id="sgDewChip"></b>';
  const panel = document.createElement('aside'); panel.id = 'sgPanel'; panel.setAttribute('aria-label', 'Cloud Garden');
  panel.innerHTML = '<header><h2>Cloud Garden</h2><span class="sg-dew" id="sgDew"></span><button id="sgClose" type="button" aria-label="Close garden">✕</button></header><div class="sg-tabs" role="tablist"><button data-t="sprouts" class="on">Sprouts</button><button data-t="bag">Bag</button><button data-t="shop">Shop</button><button data-t="cross">Cross</button></div><div class="sg-body" id="sgBody"></div>';
  document.body.append(btn, panel);
  let panelOpen = false, tab = 'sprouts', crossSel = [null, null];
  const ICON = (n) => new URL('../icons/' + n + '.png', import.meta.url).href;
  function setOpen(v) { panelOpen = !!v; document.body.classList.toggle('sg-open', panelOpen); if (panelOpen) render(); }
  btn.onclick = () => setOpen(!panelOpen);
  panel.querySelector('#sgClose').onclick = () => setOpen(false);
  panel.querySelectorAll('.sg-tabs button').forEach((b) => b.onclick = () => { tab = b.dataset.t; panel.querySelectorAll('.sg-tabs button').forEach((x) => x.classList.toggle('on', x === b)); render(true); });
  const esc = (s) => String(s == null ? '' : s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c]);
  const COLORS = { hunger: '#f59e0b', thirst: '#38bdf8', energy: '#a78bfa', happy: '#f472b6', health: '#34d399', exp: '#fbbf24' };
  const bar = (label, v, max, key) => `<span>${label}</span><div class="sg-bar"><i style="width:${clamp(v / max * 100)}%;background:${COLORS[key]}"></i></div><span class="sg-num">${Math.round(v)}${max !== 100 ? '/' + max : ''}</span>`;
  function badge() {
    const low = garden.list.some((sp) => { const st = sp.ready && statsOf(sp); return st && (st.hunger < 25 || st.thirst < 25 || st.health < 30); });
    btn.classList.toggle('alert', low); const d = panel.querySelector('#sgDew'); if (d) d.textContent = '💧 ' + S.dew; const c = btn.querySelector('#sgDewChip'); if (c) c.textContent = '💧' + S.dew;
  }
  let lastHtml = '', bodyEl = panel.querySelector('#sgBody'), selSlot = null;
  function bagHtml(sp, st) {
    const B = BAGS[st.bag.type], n = bagSlots(st), next = BAG_ORDER[BAG_ORDER.indexOf(st.bag.type) + 1], sel = selSlot && selSlot.key === sp.key ? selSlot.i : -1;
    let h = `<div class="sg-bagh">${B.icon} ${B.name} · ${st.bag.items.length}/${n} slots${next ? ` <button data-a="bagup" ${(st.coins || 0) < BAGS[next].cost ? 'disabled' : ''}>⬆ ${BAGS[next].icon} ${BAGS[next].name} 🪙${BAGS[next].cost}</button>` : ''}</div><div class="sg-slots">`;
    for (let i = 0; i < n; i++) { const it = st.bag.items[i]; h += it ? `<button class="sg-slot${i === sel ? ' on' : ''}" data-a="slot:${i}" title="${esc(itemName(it))}">${itemIcon(it)}<small>${it.n}</small></button>` : '<span class="sg-slot empty"></span>'; }
    h += '</div>';
    const it = sel >= 0 && st.bag.items[sel];
    if (it) { const others = garden.list.filter((o) => o !== sp && o.ready);
      h += `<div class="sg-acts sg-slotacts"><b>${itemIcon(it)} ${esc(itemName(it))} ×${it.n}</b>${it.k === 'med' || (it.k === 'food') ? '<button data-a="buse">Use</button>' : ''}<button data-a="bstore">Store</button>${others.map((o) => `<button data-a="bgive:${esc(o.key)}">Give to ${esc(o.name)}</button>`).join('')}</div>`; }
    else h += `<div class="sg-acts sg-slotacts">${(S.meds.balm || 0) > 0 ? `<button data-a="btake:med:balm">+ 🩹 Balm (${S.meds.balm})</button>` : ''}${(S.food.leaf || 0) > 0 ? `<button data-a="btake:food:leaf">+ 🥬 (${S.food.leaf})</button>` : ''}${st.bag.items.length ? '<button data-a="bstoreall">Store all</button>' : ''}</div>`;
    return h;
  }
  function render(force) {
    if (!panelOpen) { badge(); return; }
    // keep a half-chosen cross form alive between ticks
    if (!force && tab === 'cross' && document.activeElement && document.activeElement.tagName === 'SELECT') return;
    let h = '';
    if (tab === 'sprouts') {
      if (!garden.list.length) h = `<div class="sg-empty">No Sprouts yet.<br><br><button class="sg-btn pri" data-a="plantmenu">🌱 Plant a Sprout</button></div>`;
      for (const sp of garden.list) {
        const st = sp.ready ? statsOf(sp) : null, E = ELEMENTS[sp.seed];
        if (!st) { h += `<div class="sg-card"><div class="sg-top"><img src="${ICON(SEEDS[sp.seed].icon)}" alt=""><div><div class="sg-name">${esc(sp.name)}</div><div class="sg-sub">Growing…</div></div></div></div>`; continue; }
        const [mn, me] = mood(sp, st), fav = favoured(sp.seed), sk = seek.get(sp.key);
        const doing = sk === 'grill' ? 'off to catch a meal' : sk === 'water' ? 'off for a drink' : sk === 'sleep' ? 'needs a nap' : '';
        h += `<div class="sg-card" data-k="${esc(sp.key)}"><div class="sg-top"><img src="${ICON(SEEDS[sp.seed].icon)}" alt=""><div><div class="sg-name">${esc(sp.name)}${st.hybrid ? '<span class="sg-tag">HYBRID</span>' : ''}</div>
          <div class="sg-sub">${esc(sp.variety || varietyName(sp.seed, sp.vita))} · ${E.icon} ${E.element} · ${E.cls}</div></div>
          <div class="sg-lv">Lv ${st.level} · ${COIN.icon}${Math.floor(st.coins)}<div class="sg-mood">${me} ${mn}${fav ? ' · boosted' : ''}</div></div></div>
          <div class="sg-bars">${bar('EXP', st.exp, expNeed(st.level), 'exp')}${bar('Health', st.health, maxHealth(st), 'health')}${bar('Hunger', st.hunger, 100, 'hunger')}${bar('Thirst', st.thirst, 100, 'thirst')}${bar('Energy', st.energy, 100, 'energy')}${bar('Happy', st.happy, 100, 'happy')}</div>
          <div class="sg-acts"><button data-a="feed:leaf" ${S.food.leaf > 0 ? '' : 'disabled'}>🥬 Leaf Mash ×${S.food.leaf}</button><button data-a="feed:nectar" ${S.food.nectar > 0 ? '' : 'disabled'}>🍯 Nectar ×${S.food.nectar}</button>
          <button data-a="water" ${cooling(sp, 'water', 20) ? 'disabled' : ''}>💧 Water${cooling(sp, 'water', 20) ? ' ' + cooling(sp, 'water', 20) + 's' : ''}</button><button data-a="pet" ${cooling(sp, 'pet', 15) ? 'disabled' : ''}>❤️ Pet${cooling(sp, 'pet', 15) ? ' ' + cooling(sp, 'pet', 15) + 's' : ''}</button>
          ${S.food.tonic > 0 ? `<button data-a="tonic">🧪 Tonic ×${S.food.tonic}</button>` : ''}<button data-a="profile">📇 Profile</button><button data-a="explore">🧭 Explore</button><button data-a="view">👀 View</button><button data-a="release">Release</button></div>
          ${bagHtml(sp, st)}
          <div class="sg-tal">${(() => { const P = persLabel(st); const fr = garden.list.filter((o) => o !== sp && trustOf(st, o.key) > 0).map((o) => `${esc(o.name)} ❤️ ${Math.round(trustOf(st, o.key))}`); return `<b>${P.emoji} ${P.name}</b>${st.pers && st.pers.stage < 2 ? ' (still growing)' : ''}${fr.length ? ' · Trust: ' + fr.join(', ') : ''}<br>`; })()}${(() => { const A = abilityOf(sp.vita); return `Ability: <b>${A.icon} ${A.name} Lv${st.abil.lvl}</b> · `; })()}Talents: ${st.talents.map(esc).join(' · ')} · seeds dropped ${st.seedsMade} · fish ${st.fish}${doing ? ` · <b>${doing}</b>` : ''}${st.parents ? ` · parents ${st.parents.map(esc).join(' × ')}` : ''}<br>Loves ${E.likes}.</div></div>`;
      }
      if (garden.list.length && garden.list.length < garden.max) h += `<button class="sg-btn pri" data-a="plantmenu" style="width:100%">🌱 Plant another Sprout (${garden.list.length}/${garden.max})</button>`;
    } else if (tab === 'bag') {
      h += `<div class="sg-h">Seeds</div>` + Object.keys(SEEDS).map((k) => `<div class="sg-row"><img src="${ICON(SEEDS[k].icon)}" alt=""><span>${SEEDS[k].name} <small>${ELEMENTS[k].icon} ${ELEMENTS[k].element}</small></span><b class="sg-cnt">${S.seeds[k] || 0}</b></div>`).join('');
      h += `<div class="sg-h">Vitamix</div>` + Object.keys(VITAS).map((k) => `<div class="sg-row"><img src="${ICON(VITAS[k].icon)}" alt=""><span>${VITAS[k].name}</span><b class="sg-cnt">${S.vitas[k] || 0}</b></div>`).join('');
      h += `<div class="sg-h">Treats</div>` + Object.entries(SHOP.food).map(([k, f]) => `<div class="sg-row"><span>${f.icon} ${f.name} <small>${f.hunger ? '+' + f.hunger + ' hunger · ' : ''}+${f.exp} EXP</small></span><b class="sg-cnt">${S.food[k] || 0}</b></div>`).join('');
      h += `<div class="sg-h">Meds</div>` + Object.entries(MEDS).map(([k, m]) => `<div class="sg-row"><span>${m.icon} ${m.name} <small>+${m.heal} health</small></span><b class="sg-cnt">${(S.meds && S.meds[k]) || 0}</b></div>`).join('');
      h += `<div class="sg-h">Cross seeds</div>` + (S.cross.length ? S.cross.map((x) => `<div class="sg-row"><img src="${ICON(SEEDS[x.seed].icon)}" alt=""><span>${esc(x.name)} <small>${SEEDS[x.seed].name} + ${VITAS[x.vita].name}</small></span><button class="sg-btn pri" data-a="plantx:${esc(x.id)}" ${garden.list.length >= garden.max ? 'disabled' : ''}>Plant</button></div>`).join('') : '<div class="sg-help">None yet. Cross two level 4+ Sprouts in the Cross tab.</div>');
      h += `<button class="sg-btn pri" data-a="plantmenu" style="width:100%;margin-top:10px" ${garden.list.length >= garden.max ? 'disabled' : ''}>🌱 Plant seed + Vitamix</button>`;
    } else if (tab === 'shop') {
      const row = (img, name, sub, cat, id, cost) => `<div class="sg-row">${img}<span>${name} <small>${sub}</small></span><button class="sg-btn" data-a="buy:${cat}:${id}" ${S.dew < cost ? 'disabled' : ''}>💧 ${cost}</button></div>`;
      h += `<div class="sg-help">Earn Dewdrops when your Sprouts catch cloud fish (+5), level up (+20 or more) and cross (+30).</div>`;
      const ready = garden.list.filter((x) => x.ready); const who = ready.find((x) => x.key === shopFor) || ready[0];
      if (who) { const wst = statsOf(who); shopFor = who.key;
        h += `<div class="sg-h">${COIN.icon} Cloud Coins · gear</div><div class="sg-help">Each Sprout has its own purse. Coins come from the Lowlands: foes, chests, quests and selling to Pipcap.</div>`;
        h += `<div class="sg-acts" style="margin-bottom:8px">${ready.map((x) => `<button data-a="shopfor:${esc(x.key)}" ${x === who ? 'style="background:linear-gradient(120deg,#fde68a,#f9a8d4);color:#6b2350"' : ''}>${esc(x.name)} ${COIN.icon}${Math.floor(statsOf(x).coins)}</button>`).join('')}</div>`;
        h += Object.entries(GEAR).filter(([, G]) => !G.find).map(([id, G]) => { const own = wst.owned.includes(id); return `<div class="sg-row"><b style="font-size:22px;width:30px;text-align:center">${G.icon}</b><span>${G.name} <small>${SLOTS[G.slot].name} · ${G.desc}</small></span>${own ? '<b class="sg-cnt">✓</b>' : `<button class="sg-btn" data-a="gear:${id}" ${wst.coins < G.cost ? 'disabled' : ''}>${COIN.icon} ${G.cost}</button>`}</div>`; }).join('');
        { const B = BAGS[wst.bag.type], nx = BAG_ORDER[BAG_ORDER.indexOf(wst.bag.type) + 1]; h += `<div class="sg-row"><b style="font-size:22px;width:30px;text-align:center">${nx ? BAGS[nx].icon : B.icon}</b><span>${nx ? BAGS[nx].name : B.name} <small>${nx ? `bag upgrade · ${BAGS[nx].slots} slots` : 'biggest bag'}</small></span>${nx ? `<button class="sg-btn" data-a="shopbag" ${wst.coins < BAGS[nx].cost ? 'disabled' : ''}>${COIN.icon} ${BAGS[nx].cost}</button>` : '<b class="sg-cnt">✓</b>'}</div>`; }
        h += `<div class="sg-row"><b style="font-size:22px;width:30px;text-align:center">💱</b><span>Exchange <small>💧${10 * DEW_PER_COIN} → ${COIN.icon}10 · ${COIN.icon}10 → 💧${10 * (DEW_PER_COIN - 2)}</small></span><button class="sg-btn" data-a="xcoin" ${S.dew < 10 * DEW_PER_COIN ? 'disabled' : ''}>→${COIN.icon}</button><button class="sg-btn" data-a="xdew" ${wst.coins < 10 ? 'disabled' : ''}>→💧</button></div>`; }
      h += `<div class="sg-h">Treats</div>` + Object.entries(SHOP.food).map(([k, f]) => row(`<b style="font-size:22px;width:30px;text-align:center">${f.icon}</b>`, f.name, `you have ${S.food[k] || 0}`, 'food', k, f.cost)).join('');
      h += `<div class="sg-h">Meds</div>` + Object.entries(MEDS).map(([k, m]) => row(`<b style="font-size:22px;width:30px;text-align:center">${m.icon}</b>`, m.name, `+${m.heal} health · you have ${(S.meds && S.meds[k]) || 0}`, 'meds', k, m.cost)).join('');
      h += `<div class="sg-h">Vitamix</div>` + Object.entries(SHOP.vitas).map(([k, c]) => row(`<img src="${ICON(VITAS[k].icon)}" alt="">`, VITAS[k].name, `you have ${S.vitas[k] || 0}`, 'vitas', k, c)).join('');
      h += `<div class="sg-h">Seeds</div>` + Object.entries(SHOP.seeds).map(([k, c]) => row(`<img src="${ICON(SEEDS[k].icon)}" alt="">`, SEEDS[k].name, `you have ${S.seeds[k] || 0}`, 'seeds', k, c)).join('');
    } else if (tab === 'cross') {
      const ready = garden.list.filter((sp) => sp.ready);
      const opts = (i) => `<select data-x="${i}"><option value="">Choose…</option>${ready.map((sp) => { const st = statsOf(sp); return `<option value="${esc(sp.key)}" ${crossSel[i] === sp.key ? 'selected' : ''}>${esc(sp.name)} · Lv ${st.level} · seeds ${st.seedsMade}</option>`; }).join('')}</select>`;
      const a = ready.find((sp) => sp.key === crossSel[0]), b = ready.find((sp) => sp.key === crossSel[1]);
      const why = a && b ? canCross(a, b) : 'Pick two Sprouts.';
      h += `<div class="sg-help">Cross two Sprouts to make a hybrid seed. Both must be <b>level 4+</b> and have <b>dropped a seed</b>; it uses one seed of each parent's kind from your bag. The hybrid takes its seed from the stronger parent (70%) and its Vitamix from either. Hybrids get an extra talent and their needs drop 20% slower.</div>
        <div class="sg-pick">${opts(0)}${opts(1)}</div><div class="sg-why">${why ? esc(why) : ''}</div><button class="sg-btn pri" data-a="cross" style="width:100%" ${why ? 'disabled' : ''}>🌟 Cross them</button>`;
    }
    if (h !== lastHtml || force) { const st = bodyEl.scrollTop; bodyEl.innerHTML = h; bodyEl.scrollTop = st; lastHtml = h; }
    badge();
  }
  bodyEl.addEventListener('change', (e) => { const s = e.target.closest('select[data-x]'); if (s) { crossSel[+s.dataset.x] = s.value || null; render(true); } });
  bodyEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; const a = b.dataset.a, card = b.closest('.sg-card'), sp = card && garden.list.find((x) => x.key === card.dataset.k);
    if (a.startsWith('feed:') && sp) act.feed(sp, a.slice(5));
    else if (a === 'water' && sp) act.water(sp);
    else if (a === 'pet' && sp) act.pet(sp);
    else if (a === 'tonic' && sp) act.tonic(sp);
    else if (a === 'view' && sp) { setOpen(false); onViewSprout(sp); }
    else if (a === 'explore' && sp) { setOpen(false); onExplore(sp); }
    else if (a === 'profile' && sp) { onProfile(sp); }
    else if (a.startsWith('shopfor:')) { shopFor = a.slice(8); render(true); }
    else if (a.startsWith('gear:') || a === 'shopbag' || a === 'xcoin' || a === 'xdew') { const w = garden.list.find((x) => x.key === shopFor); if (w) { if (a === 'shopbag') bagOps.upgrade(w); else if (a === 'xcoin') coinOps.toCoins(w); else if (a === 'xdew') coinOps.toDew(w); else coinOps.buyGear(w, a.slice(5)); } }
    else if (a.startsWith('slot:') && sp) { const i = +a.slice(5); selSlot = selSlot && selSlot.key === sp.key && selSlot.i === i ? null : { key: sp.key, i }; render(true); }
    else if (a === 'bstore' && sp && selSlot) { bagOps.store(sp, selSlot.i); selSlot = null; render(true); }
    else if (a === 'buse' && sp && selSlot) { bagOps.use(sp, selSlot.i); selSlot = null; render(true); }
    else if (a.startsWith('bgive:') && sp && selSlot) { const to = garden.list.find((x) => x.key === a.slice(6)); if (to) bagOps.give(sp, selSlot.i, to); selSlot = null; render(true); }
    else if (a === 'bstoreall' && sp) bagOps.storeAll(sp);
    else if (a.startsWith('btake:') && sp) { const [, k, id] = a.split(':'); bagOps.take(sp, k, id); }
    else if (a === 'bagup' && sp) bagOps.upgrade(sp);
    else if (a === 'release' && sp) { if (b.dataset.sure) garden.remove(sp.id); else { b.dataset.sure = '1'; b.textContent = 'Tap again to release'; } }
    else if (a === 'plantmenu') { setOpen(false); openPlantMenu(); }
    else if (a.startsWith('plantx:')) { plantCross(a.slice(7)); }
    else if (a.startsWith('buy:')) { const [, cat, id] = a.split(':'); buy(cat, id); }
    else if (a === 'cross') { const ready = garden.list.filter((x) => x.ready); const A = ready.find((x) => x.key === crossSel[0]), B = ready.find((x) => x.key === crossSel[1]); if (cross(A, B)) { crossSel = [null, null]; tab = 'bag'; panel.querySelectorAll('.sg-tabs button').forEach((x) => x.classList.toggle('on', x.dataset.t === 'bag')); render(true); } }
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && panelOpen) setOpen(false); });
  if (S.awayMins > 5 && Object.keys(S.stats).length) setTimeout(() => notify('Welcome back!', `You were away ${S.awayMins >= 60 ? Math.round(S.awayMins / 60) + ' h' : Math.round(S.awayMins) + ' min'}. Check on your Sprouts in the Garden.`), 2500);
  badge();
  return { state: () => S, statsOf, bagOps, coinOps, itemIcon, itemName, careFromView, onEvent, onRemove, update, plant, plantCross, cross, canCross, buy, act, setOpen, isOpen: () => panelOpen, render, gainExp, mood, favoured, save, seek };
}

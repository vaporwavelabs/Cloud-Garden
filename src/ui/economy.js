// Sprout economy, gear, special abilities, accolades and the activity log.
//
// Cloud Coins (🪙) are the Sprouts' own money. Each Sprout keeps its coins in its purse (they take no bag slot), earns them
// in the Lowlands (foes, chests, quests, selling loot to traders) and spends them on bags, gear and power-ups.
// Dewdrops (💧) stay the garden's money for seeds, food and care; the Shop changes 💧 into 🪙 and back.
//
// Gear: three slots (hat, charm, boots). Each piece adds health, power, speed, a damage guard or a special touch.
// Abilities: every Sprout has one special ability from its Vitamix, which grows a level with use:
//   Sunburst ☀️ Sunbeam (heals the team), Moondew 🌙 Moon Veil (shields the team), Thunder ⚡ Lightning Call
//   (strikes foes, crushing metal ones), Rainbow 🌈 Prism Lure (pulls nearby loot), Nimbus ☁️ Nimbus Cloud (carries the
//   team across cloud gaps to the sky ledges).

export const COIN = { icon: '🪙', name: 'Cloud Coins' };
export const DEW_PER_COIN = 10;   // the Shop's exchange rate

export function ensureEco(st) {
  if (st.coins == null) st.coins = 15;
  if (!st.gear) st.gear = {};
  for (const s in SLOTS) if (!(s in st.gear)) st.gear[s] = null;
  if (!st.skills) st.skills = {};
  if (!st.look) st.look = {};
  if (!Array.isArray(st.owned)) st.owned = [];
  if (!Array.isArray(st.log)) st.log = [];
  if (!st.count) st.count = {};
  if (!st.abil) st.abil = { uses: 0, lvl: 1 };
  if (!Array.isArray(st.acc)) st.acc = [];
  return st;
}

// ---------------------------------------------------------------- gear
// Slots, in the order the profile shows them. hat/eyes/body/hand/shield are worn on the Sprout (see wear.js).
export const SLOTS = {
  hat: { name: 'Hat', icon: '🎩' }, eyes: { name: 'Glasses', icon: '👓' }, body: { name: 'Armour', icon: '🦺' }, hand: { name: 'Weapon', icon: '🗡️' },
  shield: { name: 'Shield', icon: '🛡️' }, charm: { name: 'Charm', icon: '📿' }, boots: { name: 'Boots', icon: '👢' },
};
export const GEAR = {
  straw:     { slot: 'hat', name: 'Straw Hat', icon: '👒', cost: 15, hp: 5, desc: '+5 max health' },
  leafcap:   { slot: 'hat', name: 'Leaf Cap', icon: '🍃', cost: 20, hp: 10, desc: '+10 max health' },
  acornhelm: { slot: 'hat', name: 'Acorn Helm', icon: '🌰', cost: 55, hp: 20, guard: 0.1, desc: '+20 max health, takes 10% less damage' },
  wizard:    { slot: 'hat', name: 'Star Wizard Hat', icon: '🧙', cost: 75, power: 0.05, ability: 0.3, desc: '+5% power, abilities 30% stronger' },
  knight:    { slot: 'hat', name: 'Knight Helmet', icon: '⛑️', cost: 85, hp: 15, guard: 0.15, desc: '+15 max health, takes 15% less damage' },
  crown:     { slot: 'hat', name: 'Crystal Crown', icon: '👑', cost: 0, find: true, hp: 30, guard: 0.2, power: 0.1, desc: '+30 health, 20% less damage, +10% power (only found in chests)' },
  round:     { slot: 'eyes', name: 'Round Specs', icon: '👓', cost: 20, ability: 0.15, desc: 'abilities 15% stronger' },
  shades:    { slot: 'eyes', name: 'Cool Shades', icon: '🕶️', cost: 30, speed: 0.05, power: 0.05, desc: '+5% speed, +5% power' },
  goggles:   { slot: 'eyes', name: 'Storm Goggles', icon: '🥽', cost: 55, power: 0.1, guard: 0.05, desc: '+10% power, 5% less damage' },
  vest:      { slot: 'body', name: 'Leaf Vest', icon: '🦺', cost: 30, hp: 10, guard: 0.05, desc: '+10 max health, 5% less damage' },
  cape:      { slot: 'body', name: 'Cloud Cape', icon: '🧣', cost: 70, speed: 0.1, ability: 0.2, desc: '+10% speed, abilities 20% stronger' },
  armor:     { slot: 'body', name: 'Bark Armour', icon: '🪵', cost: 95, hp: 20, guard: 0.15, desc: '+20 max health, 15% less damage' },
  sword:     { slot: 'hand', name: 'Twig Sword', icon: '🗡️', cost: 40, power: 0.15, desc: '+15% talent power' },
  hammer:    { slot: 'hand', name: 'Pebble Hammer', icon: '🔨', cost: 60, power: 0.22, speed: -0.05, desc: '+22% power, 5% slower' },
  wand:      { slot: 'hand', name: 'Spark Wand', icon: '🪄', cost: 65, power: 0.05, ability: 0.3, desc: '+5% power, abilities 30% stronger' },
  leafshield:  { slot: 'shield', name: 'Leaf Shield', icon: '🍀', cost: 25, hp: 5, guard: 0.08, desc: '+5 health, 8% less damage' },
  shellshield: { slot: 'shield', name: 'Shell Shield', icon: '🐚', cost: 45, guard: 0.15, desc: 'takes 15% less damage' },
  mirror:      { slot: 'shield', name: 'Moon Mirror', icon: '🪞', cost: 85, guard: 0.12, ability: 0.2, desc: '12% less damage, abilities 20% stronger' },
  spark:     { slot: 'charm', name: 'Spark Charm', icon: '✴️', cost: 35, power: 0.15, desc: '+15% talent power' },
  locket:    { slot: 'charm', name: 'Moon Locket', icon: '🌙', cost: 60, regen: 1.5, desc: 'heals 1.5 health a second when no foe is near' },
  amulet:    { slot: 'charm', name: 'Storm Amulet', icon: '🌀', cost: 90, power: 0.1, ability: 0.5, desc: '+10% power, abilities 50% stronger' },
  mossboots: { slot: 'boots', name: 'Moss Boots', icon: '🥾', cost: 25, speed: 0.1, desc: '+10% speed' },
  slippers:  { slot: 'boots', name: 'Cloud Slippers', icon: '☁️', cost: 70, speed: 0.2, wade: true, desc: '+20% speed, no slowdown in rivers' },
  treads:    { slot: 'boots', name: 'Frost Treads', icon: '❄️', cost: 65, speed: 0.05, warm: true, desc: '+5% speed, the cold no longer drains energy' },
};

// ---------------------------------------------------------------- skills (learned with skill points: one per level, more for coins)
export const SKILLS = {
  might:  { name: 'Might', icon: '💪', max: 5, per: { power: 0.06 }, desc: '+6% power a level' },
  shell:  { name: 'Shell', icon: '🛡️', max: 5, per: { guard: 0.05 }, desc: '5% less damage a level' },
  swift:  { name: 'Swift', icon: '💨', max: 5, per: { speed: 0.05 }, desc: '+5% speed a level' },
  spirit: { name: 'Spirit', icon: '🔮', max: 5, per: { ability: 0.2 }, desc: 'abilities 20% stronger a level' },
};
export const skillLvl = (st, id) => (st && st.skills && st.skills[id]) || 0;
export const skillSpent = (st) => Object.keys(SKILLS).reduce((n, k) => n + skillLvl(st, k), 0);
export const skillPoints = (st) => Math.max(0, (st.level - 1) + (st.spBought || 0) - skillSpent(st));
export const pointCost = (st) => 40 + 20 * (st.spBought || 0);
export function learnSkill(st, id) { const S = SKILLS[id]; ensureEco(st); if (!S || skillLvl(st, id) >= S.max || skillPoints(st) < 1) return false; st.skills[id] = skillLvl(st, id) + 1; return true; }

export function gearBonus(st) {
  const b = { hp: 0, guard: 0, power: 0, speed: 0, regen: 0, ability: 0, wade: false, warm: false };
  if (!st || !st.gear) return b;
  for (const s in st.gear) { const g = GEAR[st.gear[s]]; if (!g) continue; for (const k in b) { if (typeof b[k] === 'boolean') b[k] = b[k] || !!g[k]; else b[k] += g[k] || 0; } }
  for (const id in SKILLS) { const l = skillLvl(st, id); if (!l) continue; for (const k in SKILLS[id].per) b[k] += SKILLS[id].per[k] * l; }
  b.guard = Math.min(0.6, b.guard);
  return b;
}
export function equip(st, id) { const g = GEAR[id]; if (!g || !st.owned.includes(id)) return false; st.gear[g.slot] = st.gear[g.slot] === id ? null : id; return true; }

// ---------------------------------------------------------------- abilities (from the Vitamix)
export const ABILITIES = {
  sun:     { id: 'sunbeam', name: 'Sunbeam', icon: '☀️', cd: 16, desc: 'Heals every teammate and warms them up.' },
  moon:    { id: 'veil', name: 'Moon Veil', icon: '🌙', cd: 18, desc: 'A silver shield: the team takes half damage for a while.' },
  thunder: { id: 'lightning', name: 'Lightning Call', icon: '⚡', cd: 12, desc: 'Calls lightning on nearby foes. Metal foes take huge damage and are stunned.' },
  rainbow: { id: 'lure', name: 'Prism Lure', icon: '🌈', cd: 14, desc: 'Pulls loot from all around to the team.' },
  nimbus:  { id: 'nimbus', name: 'Nimbus Cloud', icon: '☁️', cd: 6, desc: 'Summons a cloud that carries the team across cloud gaps to the sky ledges.' },
};
export const abilityOf = (vita) => ABILITIES[vita] || ABILITIES.sun;
/** Count a use; returns the new level when it levels up. */
export function useAbility(st) { const a = st.abil; a.uses++; if (a.uses >= 5 * a.lvl) { a.uses = 0; a.lvl++; return a.lvl; } return 0; }

// ---------------------------------------------------------------- activity log + counters
export function logAct(st, icon, text) { ensureEco(st); st.log.unshift({ t: Date.now(), i: icon, x: String(text).slice(0, 120) }); if (st.log.length > 40) st.log.length = 40; }
export function bump(st, key, n = 1) { ensureEco(st); st.count[key] = (st.count[key] || 0) + n; return st.count[key]; }
export function addCoins(st, n, why = '') { ensureEco(st); st.coins = Math.max(0, Math.round((st.coins + n) * 10) / 10); if (n > 0) bump(st, 'coinsEarned', n); if (why) logAct(st, '🪙', `${n > 0 ? '+' : ''}${n} coins · ${why}`); return st.coins; }

// ---------------------------------------------------------------- accolades
const maxTrust = (st) => Math.max(0, ...Object.values(st.trust || {}));
const c = (st, k) => (st.count && st.count[k]) || 0;
export const ACCOLADES = [
  { id: 'trip1', icon: '🧭', name: 'First Steps', desc: 'Went on a first trip to the Lowlands', test: (st) => (st.pers && st.pers.trips) >= 1 },
  { id: 'trip10', icon: '🗺️', name: 'Seasoned Explorer', desc: '10 trips to the Lowlands', test: (st) => (st.pers && st.pers.trips) >= 10 },
  { id: 'foes10', icon: '⚔️', name: 'Foe Chaser', desc: 'Beat 10 foes', test: (st) => c(st, 'kills') >= 10 },
  { id: 'foes50', icon: '🛡️', name: 'Lowlands Guardian', desc: 'Beat 50 foes', test: (st) => c(st, 'kills') >= 50 },
  { id: 'elder', icon: '🐉', name: 'Elder Tamer', desc: 'Helped beat an Elder', test: (st) => c(st, 'elders') >= 1 },
  { id: 'chest', icon: '💎', name: 'Treasure Hunter', desc: 'Opened a cave chest', test: (st) => c(st, 'chests') >= 1 },
  { id: 'quest1', icon: '📜', name: 'Helping Hand', desc: 'Finished a side quest', test: (st) => c(st, 'quests') >= 1 },
  { id: 'quest5', icon: '🏅', name: 'Friend of the Lowlands', desc: 'Finished 5 side quests', test: (st) => c(st, 'quests') >= 5 },
  { id: 'healer', icon: '🩹', name: 'Little Medic', desc: 'Healed friends 5 times', test: (st) => c(st, 'heals') >= 5 },
  { id: 'metal', icon: '⚡', name: 'Lightning Rod', desc: 'Struck down 5 metal foes', test: (st) => c(st, 'metal') >= 5 },
  { id: 'sky', icon: '☁️', name: 'Cloud Rider', desc: 'Reached a sky ledge', test: (st) => c(st, 'ledges') >= 1 },
  { id: 'geode', icon: '🔮', name: 'Rock Cracker', desc: 'Cracked 3 geodes', test: (st) => c(st, 'geodes') >= 3 },
  { id: 'rich', icon: '💰', name: 'Coin Keeper', desc: 'Earned 200 Cloud Coins', test: (st) => c(st, 'coinsEarned') >= 200 },
  { id: 'sneak', icon: '🎭', name: 'Sneaky Striker', desc: 'Hit foes from behind 10 times', test: (st) => c(st, 'backhits') >= 10 },
  { id: 'team', icon: '🪵', name: 'Heave Ho', desc: 'Moved 3 logs or boulders with friends', test: (st) => c(st, 'pushes') >= 3 },
  { id: 'bff', icon: '💞', name: 'Best Friends', desc: 'Trust of 80 with another Sprout', test: (st) => maxTrust(st) >= 80 },
  { id: 'lvl5', icon: '🌳', name: 'Growing Strong', desc: 'Reached level 5', test: (st) => st.level >= 5 },
  { id: 'grown', icon: '🌟', name: 'All Grown Up', desc: 'Personality reached its final stage', test: (st) => st.pers && st.pers.stage >= 2 },
];
/** Award any accolades now earned; returns the new ones. */
export function checkAccolades(st) {
  ensureEco(st); const got = [];
  for (const a of ACCOLADES) if (!st.acc.includes(a.id) && a.test(st)) { st.acc.push(a.id); got.push(a); logAct(st, a.icon, `Accolade: ${a.name}`); }
  return got;
}

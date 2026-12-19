// Sprout garden: seed x Vitamix varieties, up to 3 Sprouts, saved in localStorage ('sg.sprouts', 'sg.discovered').
// Looks, props, personality, the Grow clip and multi-creature separation all come from Game Dev's native creature API
// (variantFrom / spawnFromSeed / colony). This file only adds the menu data (packet icons, fun names), storage and passes the shared voice system through.
// (The earlier page-side tint/prop fallback is kept for reference in iter/sprouts_pageside_backup.js.)
import * as THREE from 'three';
import { createCreature, spawnFromSeed, variantFrom, SEEDS as CSEEDS, PACKETS as CPACKETS, VARIETIES, DEFAULT_AVOID_ZONES, preloadCreature } from '../creature/creature.js';

// menu keys -> the creature module's seed / packet names (names shown in the menu come from creature SEEDS / PACKETS)
const SEED_NAME = { moss: 'Moss Pod', ember: 'Ember Bean', glow: 'Glowcap', pearl: 'Petal Pearl', frost: 'Frost Nut' };
const VITA_NAME = { sun: 'Sunburst', moon: 'Moondew', thunder: 'Thunder', rainbow: 'Rainbow', nimbus: 'Nimbus' };
const pick = (table, name) => (table[name] ? name : Object.keys(table).find((k) => k.toLowerCase() === name.toLowerCase()) || name);
export const SEEDS = Object.fromEntries(Object.entries(SEED_NAME).map(([k, n]) => [k, { name: pick(CSEEDS, n), icon: 'seed_' + n.toLowerCase().replace(/ /g, '_') }]));
export const VITAS = Object.fromEntries(Object.entries(VITA_NAME).map(([k, n]) => [k, { name: pick(CPACKETS, n), icon: 'vita_' + ({ sun: 'sunburst', moon: 'moondew', thunder: 'thunder', rainbow: 'rainbow', nimbus: 'nimbus' })[k] }]));
// the 20 fun collection names (owner's list); the native variant name (e.g. "Dewy Glowcap") is shown as a subtitle
export const VARIETY_NAMES = {
  moss:  { sun: 'Sunsprig',      moon: 'Moonmoss',   thunder: 'Stormfern',    rainbow: 'Prismoss', nimbus: 'Mistfern' },
  ember: { sun: 'Blazebean',     moon: 'Emberwisp',  thunder: 'Sparkbean',    rainbow: 'Fire Opal', nimbus: 'Smokebean' },
  glow:  { sun: 'Toadstool Tot', moon: 'Lumishroom', thunder: 'Zap Puffball', rainbow: 'Candycap', nimbus: 'Fogcap' },
  pearl: { sun: 'Sunpetal',      moon: 'Moonlily',   thunder: 'Rain Lily',    rainbow: 'Opaline', nimbus: 'Cloudpetal' },
  frost: { sun: 'Slushbud',      moon: 'Aurora Nut', thunder: 'Hailstone',    rainbow: 'Crystalline', nimbus: 'Snowpuff' },
};
export const varietyId = (s, v) => s + '+' + v;
export const varietyName = (s, v) => VARIETY_NAMES[s][v];
export const nativeVariant = (s, v) => variantFrom(SEEDS[s].name, VITAS[v].name);
export const VARIETY_COUNT = VARIETIES.length;
export function varietyTraits(s, v) {
  const V = nativeVariant(s, v), p = V.personality, t = [V.name];
  if (p.nocturnal) t.push('nocturnal'); if (V.glowAtNight >= 0.5) t.push('glows at night'); if (p.likesRain >= 0.7) t.push('loves rain');
  if (p.likesHeat >= 0.7) t.push('loves heat'); if (p.likesCold >= 0.7) t.push('loves snow'); if (V.temperament) t.push(V.temperament); if (V.rainbow) t.push('iridescent');
  return t;
}

const mkKey = () => 'sp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export function createGarden({ scene, islandObj, loader, getHours, getWeather, extraZones = [], zones: zonesOverride = null, creatureOpts = null, max = 3, onChange = () => {}, voice = null, onEvent = null, onRemove = null }) {
  const list = []; let uid = 1;
  const store = { load() { try { const v = JSON.parse(localStorage.getItem('sg.sprouts') || '[]'); return Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []; } catch (e) { return []; } },
    save() { try { localStorage.setItem('sg.sprouts', JSON.stringify(list.filter((s) => !s.removed).map((s) => { const p = s.pos(); const b = { seed: s.seed, vita: s.vita, key: s.key, ...(s.nick ? { nick: s.nick } : {}) }; return p ? { ...b, x: +p.x.toFixed(3), z: +p.z.toFixed(3) } : b; }))); } catch (e) { console.warn('saving sprouts failed', e); } } };
  addEventListener('pagehide', () => store.save());
  const discovered = new Set((() => { try { const v = JSON.parse(localStorage.getItem('sg.discovered') || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch (e) { return []; } })());
  const saveDisc = () => { try { localStorage.setItem('sg.discovered', JSON.stringify([...discovered])); } catch (e) {} };
  const zones = zonesOverride || [...DEFAULT_AVOID_ZONES, ...extraZones];   // a level can bring its own (Level 2: pond + drinking spot)   // spring + stream + my measured SPH overflow polygon
  try { preloadCreature(undefined, loader); } catch (e) {}
  // voices are native: the creature registers itself with opts.voice (one shared createVoiceSystem) and unregisters on dispose()

  /** plant a Sprout. animate=true: seed drop + dirt puff + 1.6 s Grow (native spawnFromSeed); false (restore): appears grown, no Grow clip and no grow sound */
  async function plant(seed, vita, { start = null, animate = true, key = null, nick = null, creature: cOpts = null } = {}) {
    if (list.length >= max || !SEEDS[seed] || !VITAS[vita]) return null;
    const sp = { id: uid++, seed, vita, key: key || mkKey(), nick: nick || null, name: nick || varietyName(seed, vita), variety: varietyName(seed, vita), ready: false, start };
    sp.pos = () => { const c = sp.creature; if (c && sp.ready) { const s = c.getState(); if (s && Number.isFinite(s.x) && Number.isFinite(s.z)) return s; } return sp.start ? { x: sp.start[0], z: sp.start[1] } : null; };
    list.push(sp); onChange();
    const opts = { loader, variant: nativeVariant(seed, vita), avoidZones: zones, startHeading: Math.random() * 6.28, ...(creatureOpts || {}), ...(voice ? { voice } : {}),
      onEvent: (e) => { if (onEvent && !sp.removed) onEvent(sp, e); }, ...(cOpts || {}) };
    try {
      const c = animate ? await spawnFromSeed(scene, islandObj, start || undefined, opts) : createCreature(scene, islandObj, { ...opts, start: start || undefined });
      sp.creature = c; await c.ready;
      if (sp.removed) { try { c.dispose(); } catch (e) {} return null; }
      c.setTimeOfDay(getHours()); c.setWeather(getWeather());
      sp.ready = true; sp.needSave = true; if (behavior !== 'auto') c.setBehavior(behavior);
      discovered.add(varietyId(seed, vita)); saveDisc();
      store.save(); onChange();
      if (animate && c.grown) c.grown.then(() => { if (!sp.removed) store.save(); }).catch(() => {});
      return sp;
    } catch (e) {
      console.error('planting failed', e); const i = list.indexOf(sp); if (i >= 0) list.splice(i, 1);
      if (sp.creature) try { sp.creature.dispose(); } catch (er) {}
      onChange(); return null;
    }
  }
  function remove(id) {
    const i = list.findIndex((s) => s.id === id); if (i < 0) return; const sp = list[i]; sp.removed = true; list.splice(i, 1);
    if (sp.creature) { try { sp.creature.dispose(); } catch (e) {} }
    store.save(); if (onRemove) onRemove(sp); onChange();
  }
  let wT = 0, sT = 0, behavior = 'auto';
  function update(dt) {
    wT += dt; sT += dt; const h = getHours(), w = wT > 0.5 ? getWeather() : null;
    let dirty = false;
    for (const sp of list) { const c = sp.creature; if (!c || !sp.ready) continue; c.setTimeOfDay(h); c.update(dt); if (w) c.setWeather(w);
      if (sp.needSave) { const st = c.getState(); if (Number.isFinite(st.x)) { sp.needSave = false; if (!sp.start) sp.start = [st.x, st.z]; dirty = true; } } }
    if (dirty) store.save();
    if (wT > 0.5) wT = 0;
    if (sT > 20) { sT = 0; if (list.some((s) => s.ready)) store.save(); }   // remember where they wandered
  }
  function setBehavior(b) { behavior = b; for (const sp of list) if (sp.creature && sp.ready) sp.creature.setBehavior(b); }
  let restoring = false;
  async function restore() { restoring = true; try { await restoreInner(); } finally { restoring = false; } }
  async function restoreInner() { const saved = store.load().slice(0, max); for (const s of saved) if (SEEDS[s.seed] && VITAS[s.vita]) await plant(s.seed, s.vita, { start: Number.isFinite(s.x) && Number.isFinite(s.z) ? [s.x, s.z] : null, animate: false, key: typeof s.key === 'string' ? s.key : null, nick: typeof s.nick === 'string' ? s.nick.slice(0, 24) : null }); }
  function rename(sp, name) { const n = String(name || '').trim().slice(0, 24); if (!sp || sp.removed || !n) return false; sp.nick = n; sp.name = n; store.save(); onChange(); return true; }
  return { list, plant, remove, update, restore, setBehavior, rename, get restoring() { return restoring; }, discovered, max, mode: 'native', get behavior() { return behavior; },
    clearAll() { for (const s of [...list]) remove(s.id); } };
}

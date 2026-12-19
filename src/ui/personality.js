// Sprout personalities, trust and bags. Shared by the garden panel and the Lowlands.
//
// Each Sprout is born curious, shy, adventurous or scared (picked from its key, so it never changes by itself on reload).
// What happens to it grows the personality: courage from foes beaten together, warmth from trust with friends,
// curiosity from things found. Past a threshold the trait moves on a stage:
//   scared → cautious → brave · shy → warm → friendly · curious → clever → wise · adventurous → bold → heroic
// Trust is kept per pair (st.trust[otherKey], 0..100): helping, healing, combos and chatting raise it.
//
// Bags: every Sprout carries its own small bag (slots). Items stack (dew up to 50, the rest up to 5 a slot).

export const FAMILIES = {
  curious: { stages: [['curious', 'Curious', '🤔'], ['clever', 'Clever', '🧐'], ['wise', 'Wise', '🦉']], stat: 'curiosity', at: [25, 60] },
  shy: { stages: [['shy', 'Shy', '😳'], ['warm', 'Warm', '☺️'], ['friendly', 'Friendly', '🤗']], stat: 'warmth', at: [35, 70] },
  adventurous: { stages: [['adventurous', 'Adventurous', '🤠'], ['bold', 'Bold', '😤'], ['heroic', 'Heroic', '🦸']], stat: 'courage', at: [45, 85] },
  scared: { stages: [['scared', 'Scared', '😨'], ['cautious', 'Cautious', '😐'], ['brave', 'Brave', '💪']], stat: 'courage', at: [35, 70] },
};
const ORDER = ['curious', 'shy', 'adventurous', 'scared'];
function hashKey(k) { let h = 2166136261; for (const c of String(k)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

export function ensurePers(st, key) {
  if (!st.pers) { const fam = ORDER[hashKey(key) % 4]; st.pers = { fam, stage: 0, courage: fam === 'adventurous' ? 20 : fam === 'scared' ? 0 : 10, curiosity: fam === 'curious' ? 10 : 0, warmth: fam === 'shy' ? 0 : 15, trips: 0 }; }
  if (!st.trust) st.trust = {};
  if (!st.bag) st.bag = { type: 'pouch', items: [] };
  return st.pers;
}
export function persLabel(st) { const p = st.pers; if (!p) return { id: '', name: '', emoji: '' }; const [id, name, emoji] = FAMILIES[p.fam].stages[p.stage]; return { id, name, emoji, fam: p.fam, stage: p.stage }; }
/** Behaviour knobs from the personality (0..1). */
export function persKnobs(st) {
  const p = st.pers || { fam: 'curious', stage: 0 }, s = p.stage / 2;
  return {
    brave: p.fam === 'scared' ? 0.15 + s * 0.75 : p.fam === 'adventurous' ? 0.8 + s * 0.2 : p.fam === 'shy' ? 0.45 + s * 0.2 : 0.55 + s * 0.15,
    seekFoes: p.fam === 'adventurous' ? 0.8 + s * 0.2 : p.fam === 'scared' ? s * 0.5 : 0.35,
    seekLoot: p.fam === 'curious' ? 0.85 : 0.3,
    chatty: p.fam === 'shy' ? 0.25 + s * 0.5 : p.fam === 'curious' ? 0.9 : p.fam === 'adventurous' ? 0.7 : 0.5,
    follow: p.fam === 'shy' || p.fam === 'scared' ? 1.5 : 2.4,
  };
}
/** Raise a personality stat; returns a message when the trait grows a stage. */
export function grow(st, stat, n) {
  const p = st.pers; if (!p) return null; p[stat] = Math.max(0, Math.min(100, (p[stat] || 0) + n));
  const F = FAMILIES[p.fam]; if (F.stat !== stat) return null;
  if (p.stage < 2 && p[stat] >= F.at[p.stage]) { const from = F.stages[p.stage]; p.stage++; const to = F.stages[p.stage]; return `${from[2]} ${from[1]} → ${to[2]} ${to[1]}`; }
  return null;
}
export function trustOf(st, otherKey) { return (st.trust && st.trust[otherKey]) || 0; }
/** Trust between two Sprouts goes up (or down); warmth follows the average trust. Returns a grow message or null. */
export function addTrust(a, ka, b, kb, n, back = n) {
  a.trust[kb] = Math.max(0, Math.min(100, trustOf(a, kb) + n)); b.trust[ka] = Math.max(0, Math.min(100, trustOf(b, ka) + back));
  const msgs = []; for (const s of [a, b]) { const v = Object.values(s.trust); const avg = v.length ? v.reduce((x, y) => x + y, 0) / v.length : 0; if (s.pers && avg > s.pers.warmth) { const m = grow(s, 'warmth', avg - s.pers.warmth); if (m) msgs.push([s, m]); } }
  return msgs;
}

// ---------------------------------------------------------------- bags
export const BAGS = {
  pouch: { name: 'Pouch', slots: 4, cost: 0, icon: '👝' },
  satchel: { name: 'Satchel', slots: 6, cost: 30, icon: '👜' },
  backpack: { name: 'Backpack', slots: 9, cost: 75, icon: '🎒' },
  explorer: { name: 'Explorer Pack', slots: 12, cost: 160, icon: '🧳' },
};
export const BAG_ORDER = ['pouch', 'satchel', 'backpack', 'explorer'];
export const MEDS = { balm: { name: 'Dew Balm', icon: '🩹', heal: 40, cost: 30 } };
const CAP = (it) => (it.k === 'dew' ? 50 : 5);
export function bagSlots(st) { return BAGS[(st.bag && st.bag.type) || 'pouch'].slots; }
export function bagUsed(st) { return st.bag ? st.bag.items.length : 0; }
/** How many of this item would fit. */
export function bagRoom(st, item) { if (item.k === 'coin' || item.k === 'gear' || item.k === 'bag') return 99; const b = st.bag; let room = 0; for (const it of b.items) if (it.k === item.k && it.id === item.id) room += CAP(it) - it.n; room += (bagSlots(st) - b.items.length) * CAP(item); return room; }
/** Add an item {k, id, n}; returns how many did NOT fit. */
export function bagAdd(st, item) {
  const b = st.bag; let n = item.n || 1;
  for (const it of b.items) { if (!n) break; if (it.k === item.k && it.id === item.id && it.n < CAP(it)) { const m = Math.min(n, CAP(it) - it.n); it.n += m; n -= m; } }
  while (n > 0 && b.items.length < bagSlots(st)) { const m = Math.min(n, CAP(item)); b.items.push({ k: item.k, id: item.id || null, n: m }); n -= m; }
  return n;
}
export function bagCount(st, k, id = null) { return st.bag ? st.bag.items.filter((it) => it.k === k && (id == null || it.id === id)).reduce((a, it) => a + it.n, 0) : 0; }
export function bagTake(st, k, id = null, n = 1) { const b = st.bag; let left = n;
  for (let i = b.items.length - 1; i >= 0 && left > 0; i--) { const it = b.items[i]; if (it.k !== k || (id != null && it.id !== id)) continue; const m = Math.min(left, it.n); it.n -= m; left -= m; if (!it.n) b.items.splice(i, 1); }
  return n - left; }

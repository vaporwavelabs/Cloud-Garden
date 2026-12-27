// Autonomous roam: the leading Sprout looks after itself and learns as it goes. What it learns is kept per Sprout and saved:
//   paths : a coarse map per level of where it has been and where it got hurt; it routes round the dangerous cells
//   power : how much each power (its talent, its Vitamix ability, each summon) achieves against each kind of foe,
//           measured by trying them; it then picks the one that has worked best
//   food  : the spots where it found food, dew or medicine, so it can go straight back when it is hungry
// It also keeps a record per kind of foe (met, beaten, how much each fight cost) and backs off from foes that cost too much.
// The module only decides; explore.js moves the Sprout (roam goals plug into its auto-leader).

const CELL = 3, EAT = { leaf: { en: 22, hp: 0, name: 'Leafy greens', icon: '🥬' }, nectar: { en: 38, hp: 6, name: 'Nectar', icon: '🍯' }, tonic: { en: 45, hp: 18, name: 'Tonic', icon: '🧪' } };
const key = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
const centre = (i, j) => ({ x: (i + 0.5) * CELL, z: (j + 0.5) * CELL });

export function createRoam(api) {
  let R = null;   // this trip: { K (the Sprout's knowledge), G (this level's part of it), m (who), cur, path, ... }
  const blank = () => ({ v: 1, trips: 0, pow: {}, foe: {}, regions: {}, eaten: 0, fled: 0 });
  function know(m) { const S = api.S(); S.roam = S.roam || {}; const K = (S.roam[m.key] = S.roam[m.key] && S.roam[m.key].v === 1 ? S.roam[m.key] : blank()); const rk = api.region();
    const G = (K.regions[rk] = K.regions[rk] || { cells: {}, food: [] }); return { K, G }; }
  const cell = (x, z) => { const k = key(x, z); return R.G.cells[k] || (R.G.cells[k] = [0, 0]); };   // [visits, danger]
  const dangerAt = (x, z) => { const c = R.G.cells[key(x, z)]; return c ? c[1] : 0; };
  const told = (id, txt, cls = 'grow') => { if (R.said[id]) return; R.said[id] = 1; api.feed(`🧠 ${txt}`, cls); };

  function start(m) {
    const { K, G } = know(m); K.trips++; for (const k in G.cells) { G.cells[k][1] *= 0.8; if (G.cells[k][1] < 0.05) G.cells[k][1] = 0; }   // old scares fade a little each trip
    R = { m, K, G, cur: null, curT: 0, path: null, pathT: 0, probes: [], t: 0, cellT: 0, saveT: 0, said: {}, visited: new Set(), skip: new Set(), lootRef: null, lootT: 0, resting: false, eatCd: 0, fightHp: null, fightF: null };
    api.S().away = { key: m.key, name: m.name, region: api.region(), at: Date.now() };   // it keeps roaming while the game is closed (see awayRun)
    const nf = G.food.length, nc = Object.keys(G.cells).length;
    api.feed(K.trips > 1 && (nf || nc) ? `🧠 ${m.name} roams on its own. It remembers ${nc} places and ${nf} food spot${nf === 1 ? '' : 's'} here` : `🧠 ${m.name} roams on its own and starts learning this place`, 'grow');
  }
  function stop(keepAway) { if (!R) return; if (!keepAway) delete api.S().away; persist(); R = null; }
  function persist() { if (!R) return; { const a = api.S().away; if (a) a.at = Date.now(); } const cs = R.G.cells, ks = Object.keys(cs); if (ks.length > 1500) for (const k of ks) if (cs[k][0] < 1 && cs[k][1] < 0.2) delete cs[k];   // keep the save small
    for (const k in cs) { cs[k][0] = +cs[k][0].toFixed(1); cs[k][1] = +cs[k][1].toFixed(2); } try { api.save(); } catch (e) { /* saved next time */ } }

  // ---- power: try each one, measure what it did, prefer the best ----
  const powStat = (foe, src) => { const P = (R.K.pow[foe] = R.K.pow[foe] || {}); return P[src] || (P[src] = [0, 0]); };   // [uses, total effect]
  const value = (foe, src) => { const s = R.K.pow[foe] && R.K.pow[foe][src]; return s && s[0] ? s[1] / s[0] : null; };
  function teamHp() { let s = 0; for (const o of api.alive()) s += o.st.health; return s; }
  /** a power was just used: note the foes around and the team's health, and look again a little later */
  function used(m, src, wait = 1.6) { if (!R || m !== R.m) return; const E = api.E(), foes = new Set(); for (const f of E.foes) if (!f.dead && api.dist2(f.obj.position, m.pos) < 11) foes.add(f.F.name);
    if (!foes.size) return; R.probes.push({ src, t: wait, foes, dmg: {}, team: teamHp() }); }
  /** the roamer hit a foe: credit the power that did it (a talent swing says so itself; anything else is the newest other power in use) */
  function onHit(m, f, dmg, swing) { if (!R || m !== R.m || !(dmg > 0)) return; let p = null; for (let i = R.probes.length - 1; i >= 0; i--) if ((R.probes[i].src === 'talent') === !!swing) { p = R.probes[i]; break; }
    if (p) p.dmg[f.F.name] = (p.dmg[f.F.name] || 0) + Math.max(0, Math.min(dmg, f.hp + dmg)); }
  function settle(p) { const healed = p.src === 'talent' ? 0 : Math.max(0, teamHp() - p.team);
    for (const n of p.foes) { const s = powStat(n, p.src), before = best(n); s[0]++; s[1] += (p.dmg[n] || 0) + healed * 0.6; const after = best(n);
      if (after && after.n >= 2 && (!before || before.src !== after.src) && after.src !== 'talent') told(`pow:${n}:${after.src}`, `${R.m.name} learned: ${api.powerName(after.src)} works best on a ${n}`); } }
  function best(foe) { const P = R.K.pow[foe]; if (!P) return null; let b = null; for (const s in P) { if (!P[s][0]) continue; const v = P[s][1] / P[s][0]; if (!b || v > b.v) b = { src: s, v, n: P[s][0] }; } return b; }
  /** which power to use on this foe right now, out of the ones that are ready (null = just the talent) */
  function power(f, ready) { if (!R || !ready.length) return null; const n = f.F.name, base = value(n, 'talent');
    const untried = ready.find((s) => !(R.K.pow[n] && R.K.pow[n][s] && R.K.pow[n][s][0] >= 2)); if (untried) return untried;   // curiosity first: every power gets two tries on every kind of foe
    let pick = null, pv = (base == null ? 0 : base) * 1.15; for (const s of ready) { const v = value(n, s); if (v != null && v > pv) { pv = v; pick = s; } } return pick; }

  // ---- foes: is this one worth it? ----
  const foeRec = (n) => R.K.foe[n] || (R.K.foe[n] = { met: 0, won: 0, cost: 0 });
  function cost(f) { const r = R.K.foe[f.F.name]; if (!r || !r.met) return f.dmg * 2.5 * (f.elder ? 3 : 1); return r.cost / r.met; }   // unknown foe: a careful guess
  function onHurt(m, f, taken) { if (!R || m !== R.m) return; const c = cell(m.pos.x, m.pos.z), was = c[1]; c[1] = Math.min(9, c[1] + taken / 8);
    for (const [a, b] of [[CELL, 0], [-CELL, 0], [0, CELL], [0, -CELL]]) { const q = cell(m.pos.x + a, m.pos.z + b); q[1] = Math.min(9, q[1] + taken / 20); }
    if (was < 2 && c[1] >= 2) told(`dz:${key(m.pos.x, m.pos.z)}`, `${m.name} marks this spot as dangerous and will go round it`, 'help');
    if (R.fightF) R.fightCost = (R.fightCost || 0) + taken; else { foeRec(f.F.name).cost += taken; } R.path = null; }
  function onKill(f) { if (!R) return; const r = foeRec(f.F.name); if (R.fightF === f) endFight(true); else { r.met++; r.won++; } }
  function beginFight(f) { if (R.fightF === f) return; if (R.fightF) endFight(false); R.fightF = f; R.fightCost = 0; }
  function endFight(won) { const f = R.fightF; if (!f) return; const r = foeRec(f.F.name); r.met++; if (won) r.won++; r.cost += R.fightCost || 0; R.fightF = null; R.fightCost = 0; }

  // ---- food ----
  function onLoot(m, it) { if (!R || m !== R.m) return; const k = it.l.k; if (k !== 'food' && k !== 'dew' && k !== 'med') return; if (it.pop !== undefined && it.drop) return;
    let s = R.G.food.find((q) => Math.hypot(q[0] - it.x, q[1] - it.z) < 3.5); if (!s) { if (R.G.food.length >= 60) return; s = [+it.x.toFixed(1), +it.z.toFixed(1), 0]; R.G.food.push(s); if (R.G.food.length <= 3) told(`food:${R.G.food.length}`, `${m.name} will remember the food it found here`); }
    s[2]++; R.visited.add(s); }
  function eat(m) { if (R.eatCd > 0) return false; const st = m.st, mh = api.maxHealth(st); for (const id of st.energy < 25 || st.health < mh * 0.5 ? ['tonic', 'nectar', 'leaf'] : ['leaf', 'nectar', 'tonic']) { if (api.bagCount(st, 'food', id) < 1) continue;
      const F = EAT[id]; api.bagTake(st, 'food', id, 1); st.energy = Math.min(100, st.energy + F.en); st.health = Math.min(mh, st.health + F.hp); R.eatCd = 6; R.K.eaten++; api.ate(m, F); return true; } return false; }

  // ---- paths: A* over the coarse cells, dangerous cells cost more ----
  function route(m, tx, tz) {
    if (!R) return null; const d = Math.hypot(tx - m.pos.x, tz - m.pos.z); if (d < CELL * 2.2) return null;
    if (R.path && R.pathT > 0 && Math.hypot(R.path.tx - tx, R.path.tz - tz) < 2) { const P = R.path.pts; while (P.length && Math.hypot(P[0].x - m.pos.x, P[0].z - m.pos.z) < CELL * 0.8) P.shift(); return P.length ? P[0] : null; }
    const si = Math.floor(m.pos.x / CELL), sj = Math.floor(m.pos.z / CELL), gi = Math.floor(tx / CELL), gj = Math.floor(tz / CELL), open = [[0, si, sj]], came = new Map(), g = new Map([[`${si},${sj}`, 0]]); let found = null, n = 0;
    while (open.length && n++ < 700) { let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i; const [, i, j] = open.splice(bi, 1)[0]; if (i === gi && j === gj) { found = `${i},${j}`; break; } const gc = g.get(`${i},${j}`);
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const ni = i + a, nj = j + b, k = `${ni},${nj}`, c = centre(ni, nj); if (Math.abs(ni - si) > 14 || Math.abs(nj - sj) > 14) continue;
        if (!(ni === gi && nj === gj) && api.blocked(c.x, c.z, 0.7)) continue; const cs = R.G.cells[k], step = (a && b ? 1.41 : 1) * (1 + (cs ? cs[1] * 1.6 : 0)), ng = gc + step; if (g.has(k) && g.get(k) <= ng) continue;
        g.set(k, ng); came.set(k, `${i},${j}`); open.push([ng + Math.hypot(gi - ni, gj - nj), ni, nj]); } }
    R.pathT = 1.5; if (!found) { R.path = { tx, tz, pts: [] }; return null; }
    const pts = []; for (let k = found; k && k !== `${si},${sj}`; k = came.get(k)) { const [i, j] = k.split(',').map(Number); pts.unshift(centre(i, j)); } if (pts.length) pts[pts.length - 1] = { x: tx, z: tz };
    R.path = { tx, tz, pts }; return pts[0] || null; }

  // ---- what to do next ----
  function explore(m) { let bestC = null, bs = 1e9; for (let k = 0; k < 18; k++) { const a = Math.random() * 6.283, r = 7 + Math.random() * 10, x = m.pos.x + Math.cos(a) * r, z = m.pos.z + Math.sin(a) * r; if (api.blocked(x, z, 0.8) || !api.inside(x, z)) continue;
      const c = R.G.cells[key(x, z)], s = (c ? c[0] * 1.2 + c[1] * 5 : 0) + Math.random() * 0.8; if (s < bs) { bs = s; bestC = { x, z }; } } return bestC; }
  function goal(m) {
    if (!R || R.m !== m) { if (R) stop(); start(m); }
    const E = api.E(), st = m.st, mh = api.maxHealth(st), hp = st.health / mh, en = st.energy / 100, lift = api.LIFT;
    if (en < 0.45 || hp < 0.45) eat(m);
    if (R.resting) { if (hp > 0.92 && en > 0.85) { R.resting = false; api.feed(`🧠 ${m.name} is rested and heads out again`, 'grow'); } else return { kind: 'rest', ...(api.restSpot(m.pos) || {}) }; }
    const nf = api.nearestFoe(m.pos, 7);
    if (nf) { const f = nf.f, c = cost(f), can = st.health > c * 1.25 && hp > 0.3 && en > 0.08;
      if (can) { beginFight(f); R.cur = null; return { kind: 'fight', f }; }
      if (R.fightF) endFight(false); R.K.fled++; told(`flee:${f.F.name}`, `${m.name} knows a ${f.F.name} costs too much right now and backs off`, 'help');
      // run to the safest reachable point away from it
      const fp = f.obj.position; let bx = lift.x, bz = lift.z, bs = 1e9; for (let a = 0; a < 6.283; a += 0.785) { const x = m.pos.x + Math.cos(a) * 9, z = m.pos.z + Math.sin(a) * 9; if (api.blocked(x, z, 0.8) || !api.inside(x, z)) continue; const s = dangerAt(x, z) * 3 - Math.hypot(x - fp.x, z - fp.z) + Math.hypot(x - lift.x, z - lift.z) * 0.15; if (s < bs) { bs = s; bx = x; bz = z; } }
      R.cur = { kind: 'go', why: 'flee', x: bx, z: bz }; R.curT = 3; return R.cur; }
    if (R.fightF) endFight(R.fightF.dead);
    const hasFood = ['leaf', 'nectar', 'tonic'].some((id) => api.bagCount(st, 'food', id) > 0);
    if ((hp < 0.4 || en < 0.2) && !hasFood) { R.resting = true; R.cur = null; const rs = api.restSpot(m.pos); api.feed(`🧠 ${m.name} is worn out and goes to rest at ${rs ? 'its tree camp' : 'the Cloud Lift'}`, 'help'); return { kind: 'rest', ...(rs || {}) }; }
    // things lying about: food first when hungry
    const hungry = en < 0.6 || hp < 0.6; let pick = null; for (const it of E.loot) { if (it.pop < 1 || it.claim || it.ledge || it.l.k === 'quest' || R.skip.has(it)) continue; const d = api.dist2(it, m.pos), eatable = it.l.k === 'food' || it.l.k === 'dew' || it.l.k === 'med';
      if (d > (eatable && hungry ? 16 : 9) || (api.bagRoom(st, it.l) <= 0 && it.l.k !== 'coin')) continue; const s = d * (eatable && hungry ? 0.5 : 1) + dangerAt(it.x, it.z) * 3; if (!pick || s < pick.s) pick = { s, it }; }
    if (pick) { if (R.lootRef !== pick.it) { R.lootRef = pick.it; R.lootT = R.t; } else if (R.t - R.lootT > 9) { R.skip.add(pick.it); pick = null; } }   // cannot get at it: leave it
    if (pick) { R.cur = null; return { kind: 'loot', ref: pick.it, x: pick.it.x, z: pick.it.z }; }
    if (R.cur && R.cur.kind === 'go' && R.curT > 0 && Math.hypot(R.cur.x - m.pos.x, R.cur.z - m.pos.z) > 1.4) return R.cur;
    if (R.cur && R.cur.spot) R.visited.add(R.cur.spot);
    if (hungry) { let b = null; for (const s of R.G.food) { if (R.visited.has(s)) continue; const d = Math.hypot(s[0] - m.pos.x, s[1] - m.pos.z) - s[2] * 1.5 + dangerAt(s[0], s[1]) * 4; if (!b || d < b.d) b = { d, s }; }
      if (b) { told(`back:${b.s[0]},${b.s[1]}`, `${m.name} is hungry and heads for a food spot it remembers`); R.cur = { kind: 'go', why: 'food', x: b.s[0], z: b.s[1], spot: b.s }; R.curT = 25; return R.cur; } }
    { const x = api.extra && api.extra(m); if (x && x.kind) return x; if (x) { if (x.why === 'thicket') told('thicket', `${m.name} heads for the Rot thicket to free the wild Sprout`); if (x.why === 'warden') told('warden', `${m.name} leads the crossed Sprout to the Bark Warden`); if (x.why === 'gather') told('gather', `${m.name} gathers twigs and rocks for a tree camp`); if (x.why === 'camp') told('camp', `${m.name} has enough rope and twigs and heads for a great tree to build a camp`); R.cur = { kind: 'go', why: x.why, x: x.x, z: x.z }; R.curT = 12; return R.cur; } }
    const ex = explore(m); if (ex) { R.cur = { kind: 'go', why: 'explore', x: ex.x, z: ex.z }; R.curT = 14; return R.cur; }
    return { kind: 'rest' };
  }
  function tick(dt) { if (!R) return; const m = R.m; R.t += dt; R.curT -= dt; R.pathT -= dt; R.eatCd -= dt; R.cellT -= dt; R.saveT += dt;
    for (let i = R.probes.length - 1; i >= 0; i--) { const p = R.probes[i]; p.t -= dt; if (p.t <= 0) { R.probes.splice(i, 1); settle(p); } }
    if (R.cellT <= 0) { R.cellT = 0.5; const c = cell(m.pos.x, m.pos.z); c[0] = Math.min(30, c[0] + 0.5); if (api.nearestFoe(m.pos, 6)) c[1] = Math.min(9, c[1] + 0.03); }
    if (R.saveT > 20) { R.saveT = 0; persist(); } }
  /** a plain summary for the "what it knows" card */
  function summary(m) { const S = api.S(), K = S.roam && S.roam[m.key]; if (!K) return null; const G = K.regions[api.region()] || { cells: {}, food: [] }, cs = Object.values(G.cells);
    const pow = Object.keys(K.pow).map((n) => { const P = K.pow[n], rows = Object.keys(P).filter((s) => P[s][0]).map((s) => ({ src: s, name: api.powerName(s), uses: P[s][0], avg: +(P[s][1] / P[s][0]).toFixed(1) })).sort((a, b) => b.avg - a.avg); return { foe: n, rows }; }).filter((p) => p.rows.length);
    const foes = Object.keys(K.foe).map((n) => ({ foe: n, met: K.foe[n].met, won: K.foe[n].won, cost: K.foe[n].met ? +(K.foe[n].cost / K.foe[n].met).toFixed(1) : 0 }));
    return { trips: K.trips, places: cs.length, danger: cs.filter((c) => c[1] >= 2).length, food: G.food.length, eaten: K.eaten, fled: K.fled, pow, foes }; }
  return { goal, tick, stop, used, onHit, power, route, onHurt, onKill, onLoot, summary, active: () => !!R, _R: () => R };
}

/**
 * The Sprout that was left roaming carried on while the game was closed. Nothing ran meanwhile: this works out, from the
 * time away and from what the Sprout has learned, what it would have done, applies it to the save and returns a report.
 * S: game state. st: that Sprout's stats. o: { now, grid (true if the level has no great trees), addCoins, bagAdd, maxHealth }.
 */
export function awayRun(S, st, o) {
  const a = S.away; if (!a || !st) return null; const mins = Math.min(480, (o.now - a.at) / 60000); if (!(mins >= 3)) return null;
  const K = S.roam && S.roam[a.key]; if (!K) { a.at = o.now; return null; }
  const G = (K.regions[a.region] = K.regions[a.region] || { cells: {}, food: [] }), rnd = () => Math.random();
  // how well it copes: its record against the foes it knows (a newcomer is careful and slow)
  let met = 0, won = 0, cost = 0; for (const n in K.foe) { met += K.foe[n].met; won += K.foe[n].won; cost += K.foe[n].cost; }
  const skill = met ? Math.max(0.35, Math.min(0.97, won / met)) : 0.5, each = met ? cost / met : 8, known = Math.min(1, Object.keys(G.cells).length / 120);
  const fights = Math.round(mins * (0.18 + 0.12 * known) * (0.8 + rnd() * 0.4)), wins = Math.round(fights * skill), fled = fights - wins;
  const rests = Math.max(0, Math.round(fights * each / Math.max(40, o.maxHealth(st))));
  const food = Math.round(mins * (0.06 + Math.min(12, G.food.length) * 0.012) * (0.8 + rnd() * 0.4)), ate = Math.min(food, Math.round(mins / 14) + rests);
  const coins = Math.round(wins * (1.2 + rnd() * 0.6));
  const names = Object.keys(K.foe); for (let i = 0; i < fights && names.length; i++) { const f = K.foe[names[(rnd() * names.length) | 0]]; f.met++; if (i < wins) f.won++; f.cost += each * (i < wins ? 1 : 0.4); }
  K.eaten += ate; K.fled += fled; K.trips++; G.far = (G.far || 0) + Math.round(mins * 0.5);
  o.addCoins(st, coins); let kept = 0; for (let i = 0; i < food - ate; i++) if (!o.bagAdd(st, { k: 'food', id: rnd() < 0.25 ? 'nectar' : 'leaf', n: 1 })) kept++;
  st.health = o.maxHealth(st); st.energy = Math.max(st.energy || 0, 70);
  // twigs and rocks for camps: gather, craft, and build while a great tree is free
  S.camp = S.camp || { mats: { twig: 0, rock: 0, twine: 0, rope: 0 }, built: {} }; const m = S.camp.mats, twig = o.grid ? 0 : Math.round(mins * 0.22), rock = o.grid ? 0 : Math.round(mins * 0.07); m.twig = (m.twig | 0) + twig; m.rock = (m.rock | 0) + rock; m.twine |= 0; m.rope |= 0;
  let camps = 0; if (!o.grid) { const built = (S.camp.built[a.region] = S.camp.built[a.region] || []);
    for (let guard = 0; guard < 40 && built.length < 2; guard++) { if (m.rope >= 3 && m.twig >= 6) { m.rope -= 3; m.twig -= 6; built.push([0, 1].find((i) => !built.includes(i))); camps++; }
      else if (m.twine >= 2 && m.twig >= 1 + 6) { m.twine -= 2; m.twig -= 1; m.rope++; } else if (m.twig >= 2 + 7 && m.rock >= 1) { m.twig -= 2; m.rock -= 1; m.twine++; } else break; } }
  a.at = o.now;
  return { name: a.name, region: a.region, mins: Math.round(mins), capped: mins >= 480, fights, wins, fled, rests, coins, food, ate, kept, twig, rock, camps, places: Math.round(mins * 0.5) };
}

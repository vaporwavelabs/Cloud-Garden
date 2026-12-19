// Sprout profile: one full-screen page per Sprout.
// Header (level, EXP, personality, coins), the bag as a grid (locked cells past its size, an Expand button) next to
// the garden's Storage (tap to move things into the bag), gear slots, power-ups (special ability, talents, combos,
// gear bonuses), recent activity, accolades (earned and still locked) and relationships (trust with each Sprout).
// Look: bold comic panels with thick dark outlines and round red buttons, like the reference inventory screen.
import { SEEDS, VITAS, varietyName } from './sprouts.js';
import { ELEMENTS, SHOP, MEDS, maxHealth, itemIcon, itemName } from './garden-game.js';
import { persLabel, trustOf, BAGS, BAG_ORDER, bagSlots } from './personality.js';
import { ensureEco, GEAR, SLOTS, gearBonus, abilityOf, ACCOLADES, COIN, checkAccolades } from './economy.js';

const CSS = `
#sgProf{position:fixed;inset:0;z-index:60;display:none;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;background:radial-gradient(120% 80% at 50% 0%,#ffe9b8,#ffc98a 55%,#f3a86a);font-family:Nunito,system-ui,sans-serif;color:#2a1d14;-webkit-user-select:none;user-select:none}
#sgProf.on{display:block}
#sgProf .pw{max-width:760px;margin:0 auto;padding:calc(14px + env(safe-area-inset-top)) 14px calc(28px + env(safe-area-inset-bottom))}
#sgProf .ph{display:flex;align-items:center;gap:12px;background:#fff8e8;border:4px solid #2a1d14;border-radius:22px;padding:12px 14px;box-shadow:0 6px 0 #2a1d14}
#sgProf .ph img{width:64px;height:64px;object-fit:contain;filter:drop-shadow(0 3px 0 rgba(42,29,20,.35))}
#sgProf .ph h2{margin:0;font-size:24px;font-weight:900;line-height:1.05}#sgProf .ph .sub{font-size:12.5px;font-weight:800;color:#6b4a33}
#sgProf .ph .coin{margin-left:auto;text-align:right;font-weight:900;font-size:20px;white-space:nowrap}
#sgProf .xp{height:12px;border:3px solid #2a1d14;border-radius:99px;background:#fff;overflow:hidden;margin-top:6px}#sgProf .xp i{display:block;height:100%;background:linear-gradient(90deg,#ffd24d,#ff9f1c)}
#sgProf .rx{width:46px;height:46px;flex:none;border-radius:50%;border:4px solid #2a1d14;background:radial-gradient(circle at 35% 30%,#ff8a7a,#e8402e);color:#fff;font:900 20px/1 Nunito,system-ui,sans-serif;box-shadow:0 4px 0 #2a1d14;cursor:pointer;padding:0}
#sgProf .grid2{display:grid;grid-template-columns:1.25fr 1fr;gap:12px;margin-top:14px}
@media (max-width:620px){#sgProf .grid2{grid-template-columns:1fr}}
#sgProf .pn{background:#fff8e8;border:4px solid #2a1d14;border-radius:20px;padding:10px 12px 12px;box-shadow:0 5px 0 #2a1d14;margin-top:14px}
#sgProf .grid2 .pn{margin-top:0}
#sgProf .pt{display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:16px;font-weight:900}#sgProf .pt span{flex:1}
#sgProf .pt small{font-size:12px;font-weight:800;color:#6b4a33}
#sgProf .cells{display:grid;gap:7px}#sgProf .cells.c4{grid-template-columns:repeat(4,1fr)}#sgProf .cells.c3{grid-template-columns:repeat(3,1fr)}
#sgProf .cell{position:relative;aspect-ratio:1;border:3px solid #2a1d14;border-radius:14px;background:#f3e3c3;display:flex;align-items:center;justify-content:center;font-size:26px;padding:0;cursor:pointer;font-family:inherit;color:#2a1d14}
#sgProf .cell img{width:70%;height:70%;object-fit:contain}
#sgProf .cell small{position:absolute;right:4px;bottom:2px;font-size:12px;font-weight:900}
#sgProf .cell.empty{background:#fff3da;cursor:default}#sgProf .cell.empty::after{content:'✕';font-size:20px;color:#c9b08a;font-weight:900}
#sgProf .cell.lock{background:#d9cdb6;cursor:default}#sgProf .cell.lock::after{content:'⊘';font-size:24px;color:#8a7a60;font-weight:900}
#sgProf .cell.sel{background:#ffe27a;box-shadow:0 0 0 3px #ff9f1c}
#sgProf .btn{border:3px solid #2a1d14;border-radius:999px;padding:7px 13px;background:#fff;color:#2a1d14;font:900 13px Nunito,system-ui,sans-serif;box-shadow:0 3px 0 #2a1d14;cursor:pointer}
#sgProf .btn.red{background:radial-gradient(circle at 35% 30%,#ff8a7a,#e8402e);color:#fff}#sgProf .btn.gold{background:linear-gradient(180deg,#ffe58a,#ffc23d)}
#sgProf .btn:disabled{opacity:.45;cursor:default}
#sgProf .acts{display:flex;flex-wrap:wrap;gap:7px;margin-top:9px;align-items:center}#sgProf .acts b{font-size:13px}
#sgProf .pg{display:flex;align-items:center;justify-content:center;gap:12px;margin-top:9px;font-weight:900}
#sgProf .pg .btn{width:38px;height:38px;padding:0;border-radius:50%}
#sgProf .gear{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
#sgProf .gs{border:3px solid #2a1d14;border-radius:16px;background:#f3e3c3;padding:8px;text-align:center;font-weight:900;font-size:12px}
#sgProf .gs .ic{font-size:30px;display:block;line-height:1.2}#sgProf .gs.none .ic{opacity:.35}
#sgProf .own{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
#sgProf .own button{border:3px solid #2a1d14;border-radius:12px;background:#fff;padding:5px 8px;font:800 12px Nunito,system-ui,sans-serif;cursor:pointer;color:#2a1d14}#sgProf .own button.on{background:#b9f5c8}
#sgProf .pow{display:flex;gap:10px;align-items:center;border:3px solid #2a1d14;border-radius:16px;background:linear-gradient(120deg,#dfe9ff,#f3e6ff);padding:9px 11px}
#sgProf .pow .ic{font-size:34px}#sgProf .pow b{font-size:15px}#sgProf .pow p{margin:2px 0 0;font-size:12px;font-weight:700;color:#4a3a5a}
#sgProf .bar{height:9px;border:2px solid #2a1d14;border-radius:99px;background:#fff;overflow:hidden;margin-top:5px}#sgProf .bar i{display:block;height:100%}
#sgProf .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}#sgProf .chip{border:2.5px solid #2a1d14;border-radius:999px;padding:3px 9px;font-size:12px;font-weight:800;background:#fff}
#sgProf .log{list-style:none;margin:0;padding:0;max-height:240px;overflow-y:auto}#sgProf .log li{display:flex;gap:8px;padding:6px 2px;border-bottom:2px dashed #e0c9a3;font-size:13px;font-weight:700}#sgProf .log li:last-child{border-bottom:0}
#sgProf .log time{margin-left:auto;color:#8a6a4a;font-size:11.5px;white-space:nowrap}
#sgProf .acc{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px}
#sgProf .ac{border:3px solid #2a1d14;border-radius:14px;background:#fff3c4;padding:7px 5px;text-align:center;font-size:11px;font-weight:800;line-height:1.2}
#sgProf .ac .ic{font-size:26px;display:block}#sgProf .ac.lock{background:#e5dccb;filter:grayscale(1);opacity:.55}
#sgProf .rel{display:flex;align-items:center;gap:10px;padding:6px 0}#sgProf .rel img{width:36px;height:36px;object-fit:contain}#sgProf .rel .nm{font-weight:900;font-size:14px;min-width:90px}#sgProf .rel .bar{flex:1;margin:0}#sgProf .rel small{font-weight:800;color:#6b4a33;min-width:92px;text-align:right}
#sgProf .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:10px}#sgProf .stats div{border:2.5px solid #2a1d14;border-radius:12px;background:#fff;padding:5px;text-align:center;font-size:11px;font-weight:800}#sgProf .stats b{display:block;font-size:16px}
#sgProf .muted{font-size:12.5px;font-weight:700;color:#7a5a3a}
`;

const ago = (t) => { const s = Math.max(0, (Date.now() - t) / 1000); return s < 60 ? 'just now' : s < 3600 ? Math.round(s / 60) + ' min ago' : s < 86400 ? Math.round(s / 3600) + ' h ago' : Math.round(s / 86400) + ' d ago'; };
const relName = (t) => t >= 80 ? 'Best friends 💞' : t >= 60 ? 'Close friends' : t >= 30 ? 'Friends' : t >= 10 ? 'Buddies' : t > 0 ? 'Getting to know' : 'Strangers';
const esc = (s) => String(s == null ? '' : s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c]);

export function createProfile({ game, garden }) {
  const st0 = document.createElement('style'); st0.textContent = CSS; document.head.appendChild(st0);
  const el = document.createElement('div'); el.id = 'sgProf'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Sprout profile'); document.body.appendChild(el);
  const ICON = (n) => new URL('../icons/' + n + '.png', import.meta.url).href;
  let cur = null, sel = -1, page = 0;

  // the garden's Storage as a list of things a bag can take
  function storage() { const S = game.state(), out = [];
    for (const k in S.food || {}) if (S.food[k] > 0) out.push({ k: 'food', id: k, n: S.food[k] });
    for (const k in S.meds || {}) if (S.meds[k] > 0) out.push({ k: 'med', id: k, n: S.meds[k] });
    for (const k in S.vitas || {}) if (S.vitas[k] > 0 && VITAS[k]) out.push({ k: 'vita', id: k, n: S.vitas[k] });
    for (const k in S.seeds || {}) if (S.seeds[k] > 0 && SEEDS[k]) out.push({ k: 'seed', id: k, n: S.seeds[k] });
    return out; }
  const iconOf = (it) => it.k === 'seed' ? `<img src="${ICON(SEEDS[it.id].icon)}" alt="">` : it.k === 'vita' ? `<img src="${ICON(VITAS[it.id].icon)}" alt="">` : itemIcon(it);

  function render() {
    const sp = cur; if (!sp) return; const st = game.statsOf(sp); if (!st) return; ensureEco(st); checkAccolades(st);
    const S = game.state(), E = ELEMENTS[sp.seed], P = persLabel(st), A = abilityOf(sp.vita), gb = gearBonus(st), need = st.level * 50;
    let h = `<div class="pw"><div class="ph"><img src="${ICON(SEEDS[sp.seed].icon)}" alt=""><div style="flex:1;min-width:0"><h2>${esc(sp.name)}</h2>
      <div class="sub">${esc(sp.variety || varietyName(sp.seed, sp.vita))} · ${E.icon} ${E.element} · ${VITAS[sp.vita] ? esc(VITAS[sp.vita].name) : ''}</div>
      <div class="sub">Level ${st.level} · ${P.emoji} ${esc(P.name)}${st.pers && st.pers.stage < 2 ? ' (still growing)' : ''} · ❤️ ${Math.round(st.health)}/${maxHealth(st)}</div>
      <div class="xp" title="EXP ${Math.round(st.exp)}/${need}"><i style="width:${Math.min(100, st.exp / need * 100)}%"></i></div></div>
      <div class="coin">${COIN.icon} ${Math.floor(st.coins)}<div class="sub">Cloud Coins</div></div><button class="rx" data-p="close" aria-label="Close">✕</button></div>`;
    // bag + storage
    const n = bagSlots(st), next = BAG_ORDER[BAG_ORDER.indexOf(st.bag.type) + 1], B = BAGS[st.bag.type];
    h += `<div class="grid2"><div class="pn"><div class="pt"><span>🎒 Backpack</span><small>${B.icon} ${B.name} · ${st.bag.items.length}/${n}</small></div><div class="cells c4">`;
    for (let i = 0; i < 12; i++) { const it = st.bag.items[i]; h += i >= n ? '<div class="cell lock" title="Locked: get a bigger bag"></div>' : it ? `<button class="cell${i === sel ? ' sel' : ''}" data-p="slot:${i}" title="${esc(itemName(it))}">${iconOf(it)}<small>${it.n}</small></button>` : '<div class="cell empty"></div>'; }
    h += '</div><div class="acts">';
    const it = sel >= 0 && st.bag.items[sel];
    if (it) { const others = garden.list.filter((o) => o !== sp && o.ready);
      h += `<b>${itemIcon(it)} ${esc(itemName(it))} ×${it.n}</b>${it.k === 'med' || it.k === 'food' ? '<button class="btn" data-p="use">Use</button>' : ''}<button class="btn" data-p="store">Store</button>${others.map((o) => `<button class="btn" data-p="give:${esc(o.key)}">Give ${esc(o.name)}</button>`).join('')}`; }
    else h += next ? `<button class="btn red" data-p="expand" ${st.coins < BAGS[next].cost ? 'disabled' : ''}>⬆ Expand: ${BAGS[next].icon} ${BAGS[next].name} ${COIN.icon}${BAGS[next].cost}</button>` : '<span class="muted">Biggest bag 🧳</span>';
    if (!it && st.bag.items.length) h += '<button class="btn" data-p="storeall">Store all</button>';
    h += '</div></div>';
    const stock = storage(), per = 9, pages = Math.max(1, Math.ceil(stock.length / per)); page = Math.min(page, pages - 1);
    h += `<div class="pn"><div class="pt"><span>📦 Storage</span><small>💧 ${S.dew}</small></div><div class="cells c3">`;
    for (let i = 0; i < per; i++) { const s = stock[page * per + i]; h += s ? `<button class="cell" data-p="take:${s.k}:${s.id}" title="Move ${esc(itemName(s))} into the bag">${iconOf(s)}<small>${s.n}</small></button>` : '<div class="cell empty"></div>'; }
    h += `</div><div class="pg"><button class="btn" data-p="pg:-1" ${page <= 0 ? 'disabled' : ''} aria-label="Previous page">◀</button>${page + 1}/${pages}<button class="btn" data-p="pg:1" ${page >= pages - 1 ? 'disabled' : ''} aria-label="Next page">▶</button></div><div class="muted" style="text-align:center;margin-top:4px">Tap to put it in the bag</div></div></div>`;
    // gear
    h += `<div class="pn"><div class="pt"><span>🛡️ Gear</span><small>buy more in Garden → Shop</small></div><div class="gear">`;
    for (const s in SLOTS) { const G = GEAR[st.gear[s]]; h += `<div class="gs${G ? '' : ' none'}"><span class="ic">${G ? G.icon : SLOTS[s].icon}</span>${G ? esc(G.name) : SLOTS[s].name + ': empty'}${G ? `<div class="muted" style="font-size:10.5px">${esc(G.desc)}</div>` : ''}</div>`; }
    h += '</div>' + (st.owned.length ? `<div class="own">${st.owned.map((id) => { const G = GEAR[id]; return G ? `<button class="${st.gear[G.slot] === id ? 'on' : ''}" data-p="eq:${id}">${G.icon} ${esc(G.name)}${st.gear[G.slot] === id ? ' ✓' : ''}</button>` : ''; }).join('')}</div>` : '<div class="muted" style="margin-top:6px">No gear yet. Find it in chests and sky ledges, or buy it with coins.</div>') + '</div>';
    // power-ups
    const combos = Object.keys(st.count || {}).filter((k) => k.startsWith('combo:')).map((k) => { const nm = k.slice(6), cs = (S.combos || {})[nm]; return `<span class="chip">💥 ${esc(nm)} Lv${cs ? cs.lvl : 1} · ×${st.count[k]}</span>`; });
    const bon = [gb.hp && `❤️ +${gb.hp} health`, gb.power && `✴️ +${Math.round(gb.power * 100)}% power`, gb.guard && `🛡️ −${Math.round(gb.guard * 100)}% damage`, gb.speed && `🥾 +${Math.round(gb.speed * 100)}% speed`, gb.regen && `🌙 regen ${gb.regen}/s`, gb.ability && `🌀 abilities +${Math.round(gb.ability * 100)}%`, gb.wade && '☁️ no river slowdown', gb.warm && '❄️ cold-proof'].filter(Boolean);
    h += `<div class="pn"><div class="pt"><span>⚡ Power-ups</span></div><div class="pow"><span class="ic">${A.icon}</span><div style="flex:1"><b>${A.name} · Lv ${st.abil.lvl}</b><p>${esc(A.desc)}</p>
      <div class="bar"><i style="width:${st.abil.uses / (5 * st.abil.lvl) * 100}%;background:#7c9cff"></i></div><p>${st.abil.uses}/${5 * st.abil.lvl} uses to level ${st.abil.lvl + 1}</p></div></div>
      <div class="chips">${st.talents.map((t) => `<span class="chip">✨ ${esc(t)}</span>`).join('')}${combos.join('')}${bon.map((b) => `<span class="chip">${b}</span>`).join('')}</div>
      <div class="stats"><div><b>${(st.count.kills || 0)}</b>foes beaten</div><div><b>${(st.pers && st.pers.trips) || 0}</b>trips</div><div><b>${Math.round(st.count.coinsEarned || 0)}</b>coins earned</div><div><b>${st.count.heals || 0}</b>friends healed</div><div><b>${st.count.quests || 0}</b>quests</div><div><b>${st.count.ledges || 0}</b>sky ledges</div></div></div>`;
    // activity
    h += `<div class="pn"><div class="pt"><span>🕒 Recent activity</span></div>${st.log.length ? `<ul class="log">${st.log.slice(0, 25).map((l) => `<li><span>${l.i}</span><span>${esc(l.x)}</span><time>${ago(l.t)}</time></li>`).join('')}</ul>` : '<div class="muted">Nothing yet. Trips to the Lowlands, level-ups and buys show up here.</div>'}</div>`;
    // accolades
    h += `<div class="pn"><div class="pt"><span>🏅 Accolades</span><small>${st.acc.length}/${ACCOLADES.length}</small></div><div class="acc">${ACCOLADES.map((a) => `<div class="ac${st.acc.includes(a.id) ? '' : ' lock'}" title="${esc(a.desc)}"><span class="ic">${a.icon}</span>${esc(a.name)}<div style="font-weight:700;font-size:10px;margin-top:2px">${esc(a.desc)}</div></div>`).join('')}</div></div>`;
    // relationships
    const others = garden.list.filter((o) => o !== sp && o.ready);
    h += `<div class="pn"><div class="pt"><span>💞 Relationships</span></div>${others.length ? others.map((o) => { const t = Math.round(trustOf(st, o.key)), back = Math.round(trustOf(game.statsOf(o) || {}, sp.key)); return `<div class="rel"><img src="${ICON(SEEDS[o.seed].icon)}" alt=""><span class="nm">${esc(o.name)}</span><div class="bar"><i style="width:${t}%;background:linear-gradient(90deg,#f9a8d4,#f43f5e)"></i></div><small>${relName(t)} · ${t}${back !== t ? ` (↩${back})` : ''}</small></div>`; }).join('') : '<div class="muted">No other Sprouts yet. Plant a friend!</div>'}</div>`;
    h += '</div>';
    const y = el.scrollTop; el.innerHTML = h; el.scrollTop = y;
  }
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-p]'); if (!b || b.disabled || !cur) return; const a = b.dataset.p, sp = cur, ops = game.bagOps;
    if (a === 'close') return close();
    if (a.startsWith('slot:')) { const i = +a.slice(5); sel = sel === i ? -1 : i; }
    else if (a === 'use' && sel >= 0) { ops.use(sp, sel); sel = -1; }
    else if (a === 'store' && sel >= 0) { ops.store(sp, sel); sel = -1; }
    else if (a.startsWith('give:') && sel >= 0) { const to = garden.list.find((x) => x.key === a.slice(5)); if (to) ops.give(sp, sel, to); sel = -1; }
    else if (a === 'storeall') ops.storeAll(sp);
    else if (a === 'expand') ops.upgrade(sp);
    else if (a.startsWith('take:')) { const [, k, id] = a.split(':'); ops.take(sp, k, id); }
    else if (a.startsWith('pg:')) page = Math.max(0, page + +a.slice(3));
    else if (a.startsWith('eq:')) game.coinOps.equip(sp, a.slice(3));
    render();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && cur) { e.stopPropagation(); close(); } }, true);
  function open(sp) { if (!sp || !sp.ready) return false; cur = sp; sel = -1; page = 0; el.classList.add('on'); document.body.classList.add('prof-on'); el.scrollTop = 0; render(); return true; }
  function close() { cur = null; el.classList.remove('on'); document.body.classList.remove('prof-on'); try { game.render(true); } catch (e) {} }
  return { open, close, isOpen: () => !!cur, render };
}

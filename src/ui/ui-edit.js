// UI edit mode for the battle screen (Thalrex, 2026-12-22: "add ui dev mode, where I can move the icons and elements of the ui my self.
// Add collapse tab that can be used to make elements in ui collapsible", "Create the ui setting as an option in main menu that can be saved").
// Every movable part is listed below with a CSS selector. A saved layout is only offsets + which parts carry a collapse tab, kept under
// sg.uiLayout (one of the per-player keys, so it is saved with the player profile). The offsets are applied through one generated
// stylesheet (the CSS `translate` property), so they survive the HUD re-rendering its parts.
const KEY = 'sg.uiLayout';
export const UI_GROUPS = {
  top: ['.hb-top', 'Top bar'], sub: ['.hb-sub', 'Place and menu buttons'], orders: ['.hb-roster .sq-orders', 'Order icons'], sum: ['.hb-sum', 'Summon cards'],
  team: ['.hb-low .exp-team', 'Sprout cards'], pack: ['.hb-panel .exp-pack', 'Bag'], l: ['.hb-panel .hb-l', 'Powers'], c: ['.hb-c', 'Portrait and name'], r: ['.hb-panel .hb-r', 'Tactic, Summon, Talent'],
  main: ['.hb-panel>.hb-m', 'Main button'], fold: ['.hb-min', 'Fold tab'], feed: ['.exp-feed', 'Messages'],
};
export const UI_ICONS = {
  pow: ['.exp-pow', 'Power'], combo: ['.exp-combo', 'Combo'], tacb: ['.hb-tacb', 'Tactic'], sb: ['.hb-sb', 'Summon'], atk: ['.exp-atk', 'Talent'], face: ['.hb-face', 'Portrait'],
  hudb: ['.hb-hud', 'Min HUD button'], more: ['.hb-more', 'Menu button'], dir: ['.hb-sub .exp-dir', 'Place name'], map: ['.hb-map', 'Map'], lead: ['.hb-lead', 'Name and bars'], roster: ['.hb-roster .sq-cols', 'Soldier groups'],
};
const ALL = { ...UI_GROUPS, ...UI_ICONS };
const blank = () => ({ pos: {}, tabs: {}, shut: {} });
const read = () => { try { const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (o && typeof o === 'object') return { pos: o.pos || {}, tabs: o.tabs || {}, shut: o.shut || {} }; } catch (e) { /* bad save */ } return blank(); };
export const hasUiLayout = () => { const o = read(); return Object.keys(o.pos).length + Object.keys(o.tabs).length > 0; };
export const clearUiLayout = () => { try { localStorage.removeItem(KEY); } catch (e) { /* private mode */ } };

const CSS = `
#exp .ui-edit-bar{position:absolute;left:50%;top:40%;transform:translate(-50%,-50%);z-index:30;display:none;flex-direction:column;gap:6px;align-items:center;padding:9px 10px;border-radius:16px;background:rgba(24,22,38,.92);border:1.5px solid rgba(255,255,255,.35);box-shadow:0 10px 26px rgba(0,0,0,.45);color:#fff;pointer-events:auto;width:min(92vw,330px);touch-action:none}
#exp.ui-edit .ui-edit-bar{display:flex}
#exp .ui-edit-bar b{font-size:14px;font-weight:900}
#exp .ui-edit-bar span{font-size:11.5px;font-weight:800;opacity:.9;text-align:center}
#exp .ui-edit-bar div{display:flex;gap:5px;flex-wrap:wrap;justify-content:center}
#exp .ui-edit-bar button{font:inherit;font-weight:900;font-size:11.5px;color:#fff;background:rgba(255,255,255,.14);border:1.5px solid rgba(255,255,255,.3);border-radius:999px;padding:6px 10px;cursor:pointer}
#exp .ui-edit-bar button.on{background:linear-gradient(135deg,#84cc16,#0ea5e9);border-color:#fff}
#exp .ui-edit-bar button.go{background:linear-gradient(180deg,#2bb5a0,#13897a);border-color:#fff}
#exp .ui-edit-bar button:disabled{opacity:.4}
#exp .ui-tab{position:absolute;z-index:12;width:28px;height:18px;border-radius:8px 8px 0 0;border:1.5px solid rgba(255,255,255,.45);border-bottom:0;background:rgba(24,22,38,.82);color:#fff;font:inherit;font-weight:900;font-size:11px;line-height:15px;padding:0;text-align:center;cursor:pointer;pointer-events:auto}
#exp .ui-tab.shut{border-radius:8px;border-bottom:1.5px solid rgba(255,255,255,.45);height:22px;line-height:19px;background:rgba(14,165,233,.9)}
#exp.ui-edit .hb-sum{display:flex!important}#exp.ui-edit .hb-tacb{display:flex!important}
#exp.ui-edit .exp-feed{min-width:120px;min-height:26px}
`;

export function createUiEdit({ ui, hud, toast }) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const dyn = document.createElement('style'); document.head.appendChild(dyn);
  const bar = document.createElement('div'); bar.className = 'ui-edit-bar';
  bar.innerHTML = `<b>🛠️ Screen layout</b><span class="ue-sel"></span>
    <div><button type="button" data-ue="groups">Move groups</button><button type="button" data-ue="icons">Move single icons</button></div>
    <div><button type="button" data-ue="tab">Collapse tab</button><button type="button" data-ue="one">Reset this</button><button type="button" data-ue="all">Reset all</button></div>
    <div><button type="button" data-ue="undo">Undo changes</button><button type="button" data-ue="save" class="go">💾 Save</button><button type="button" data-ue="done" class="go">Save and close</button></div>`;
  hud.appendChild(bar);
  let L = read(), before = null, edit = false, mode = 'groups', sel = null, drag = null, dirty = false;
  const tabs = new Map();
  const set = () => (mode === 'icons' ? UI_ICONS : UI_GROUPS);
  const store = () => { try { localStorage.setItem(KEY, JSON.stringify(L)); } catch (e) { /* private mode */ } dirty = false; };
  function paint() {
    let s = '';
    for (const k of Object.keys(L.pos)) if (ALL[k]) { const [x, y] = L.pos[k]; if (x || y) s += `#exp ${ALL[k][0]}{translate:${Math.round(x)}px ${Math.round(y)}px}`; }
    for (const k of Object.keys(L.shut)) if (ALL[k] && L.tabs[k]) s += `#exp:not(.ui-edit) ${ALL[k][0]}{visibility:hidden!important;pointer-events:none!important}#exp.ui-edit ${ALL[k][0]}{opacity:.45}`;
    if (edit) { for (const k of Object.keys(set())) s += `#exp.ui-edit ${ALL[k][0]}{outline:2px dashed ${k === sel ? '#ffd24d' : '#7dd3fc'};outline-offset:1px}`; }
    dyn.textContent = s;
    for (const k of Object.keys(L.tabs)) if (!tabs.has(k) && ALL[k]) { const b = document.createElement('button'); b.type = 'button'; b.className = 'ui-tab'; b.dataset.k = k; b.title = 'Hide or show: ' + ALL[k][1]; hud.appendChild(b); tabs.set(k, b); }
    for (const [k, b] of tabs) if (!L.tabs[k]) { b.remove(); tabs.delete(k); }
    if (edit) { const n = sel ? ALL[sel][1] : ''; bar.querySelector('.ue-sel').textContent = sel ? `Picked: ${n}. Drag it, or give it a collapse tab.` : 'Drag anything with a dashed outline.';
      bar.querySelector('[data-ue="groups"]').classList.toggle('on', mode === 'groups'); bar.querySelector('[data-ue="icons"]').classList.toggle('on', mode === 'icons');
      const tb = bar.querySelector('[data-ue="tab"]'); tb.disabled = !sel; tb.classList.toggle('on', !!(sel && L.tabs[sel])); tb.textContent = sel && L.tabs[sel] ? 'Collapse tab: on' : 'Collapse tab: off'; bar.querySelector('[data-ue="one"]').disabled = !sel; }
    place();
  }
  /** keep each collapse tab on the top-left corner of its part */
  function place() {
    if (!tabs.size) return; const hr = hud.getBoundingClientRect();
    for (const [k, b] of tabs) { const el = ui.querySelector(ALL[k][0]), r = el && el.getBoundingClientRect(); if (!r || (!r.width && !r.height)) { b.style.display = 'none'; continue; }
      const shut = !!L.shut[k], top = r.top - hr.top - (shut ? 0 : 17); b.style.display = ''; b.classList.toggle('shut', shut); b.textContent = shut ? '▸' : '▾';
      b.style.left = Math.max(0, Math.min(hr.width - 28, r.left - hr.left)) + 'px'; b.style.top = Math.max(0, top) + 'px'; }
  }
  const hit = (x, y) => { let best = null, area = 1e12; for (const k of Object.keys(set())) { const el = ui.querySelector(ALL[k][0]); if (!el) continue; const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
    if (x >= r.left - 4 && x <= r.right + 4 && y >= r.top - 4 && y <= r.bottom + 4 && r.width * r.height < area) { area = r.width * r.height; best = k; } } return best; };
  ui.addEventListener('pointerdown', (e) => {
    const tb = e.target.closest && e.target.closest('.ui-tab');
    if (tb) { e.preventDefault(); e.stopPropagation(); const k = tb.dataset.k; if (L.shut[k]) delete L.shut[k]; else L.shut[k] = 1; if (!edit) store(); else dirty = true; paint(); return; }
    if (!edit || (e.target.closest && e.target.closest('.ui-edit-bar'))) return;
    e.preventDefault(); e.stopPropagation(); const k = hit(e.clientX, e.clientY); sel = k; if (k) { const p = L.pos[k] || [0, 0]; drag = { k, x: e.clientX, y: e.clientY, px: p[0], py: p[1] }; } paint();
  }, true);
  window.addEventListener('pointermove', (e) => { if (!drag || !edit) return; L.pos[drag.k] = [drag.px + e.clientX - drag.x, drag.py + e.clientY - drag.y]; dirty = true; paint(); });
  const drop = () => { drag = null; }; window.addEventListener('pointerup', drop, true); window.addEventListener('pointercancel', drop, true);
  for (const ev of ['click', 'pointerup', 'touchstart', 'mousedown']) ui.addEventListener(ev, (e) => { if (!edit || (e.target.closest && e.target.closest('.ui-edit-bar'))) return; e.stopPropagation(); if (ev === 'click') e.preventDefault(); }, true);
  bar.addEventListener('click', (e) => { const b = e.target.closest('[data-ue]'); if (!b) return; const a = b.dataset.ue;
    if (a === 'groups' || a === 'icons') { mode = a; sel = null; }
    else if (a === 'tab' && sel) { if (L.tabs[sel]) { delete L.tabs[sel]; delete L.shut[sel]; } else L.tabs[sel] = 1; dirty = true; }
    else if (a === 'one' && sel) { delete L.pos[sel]; delete L.tabs[sel]; delete L.shut[sel]; dirty = true; }
    else if (a === 'all') { L = blank(); sel = null; dirty = true; toast('↺ Back to the standard layout. Save to keep it.', 1600); }
    else if (a === 'undo') { L = JSON.parse(before); sel = null; dirty = false; toast('Changes undone', 1200); }
    else if (a === 'save') { store(); before = JSON.stringify(L); toast('💾 Layout saved', 1300); }
    else if (a === 'done') { store(); open(false); toast('💾 Layout saved', 1300); return; }
    paint(); });
  function open(on = !edit) { if (on === edit) return; edit = on; sel = null; drag = null; if (on) { L = read(); before = JSON.stringify(L); } ui.classList.toggle('ui-edit', on); paint(); }
  paint();
  return { open, active: () => edit, tick: place, reload: () => { L = read(); paint(); }, reset: () => { L = blank(); store(); paint(); }, layout: () => L,
    _move: (k, x, y) => { L.pos[k] = [x, y]; dirty = true; paint(); }, _tab: (k, on = true) => { if (on) L.tabs[k] = 1; else { delete L.tabs[k]; delete L.shut[k]; } paint(); } };
}

// Themes for the page chrome (menu, tiles board, App Gate tiles + slots, mini apps). The 3D island scene itself is never restyled.
//  - classic: the original lavender glass look (default, nothing changes)
//  - island:  dark soft "neumorphic" cards with orange accents and the cloud-island artwork (assets/island-art.webp),
//             following the Dec 2026 mockups (weather card with the island, month calendar, distance slider, counters,
//             progress card, search bar)
// Choice is saved in fi.theme; ?theme=island|classic overrides it for one visit. Changing it fires a 'fi-theme' event.
export const THEMES = { classic: 'Classic', island: 'Island' };
export const THEME_EVENT = 'fi-theme';
export const ISLAND_ART = new URL('../assets/island-art.webp', import.meta.url).href;

let current = 'classic';
const valid = (t) => Object.prototype.hasOwnProperty.call(THEMES, t);
function saved() { try { const v = JSON.parse(localStorage.getItem('fi.theme')); return valid(v) ? v : null; } catch (e) { return null; } }

export function getTheme() { return current; }
export const isIsland = () => current === 'island';

export function setTheme(t, { persist = true } = {}) {
  if (!valid(t)) t = 'classic';
  const changed = t !== current; current = t;
  document.documentElement.dataset.theme = t;
  if (document.body) for (const k of Object.keys(THEMES)) document.body.classList.toggle('theme-' + k, k === t);
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = t === 'island' ? '#1e1f23' : '#d9d2e6';
  if (persist) try { localStorage.setItem('fi.theme', JSON.stringify(t)); } catch (e) {}
  if (changed) dispatchEvent(new CustomEvent(THEME_EVENT, { detail: { theme: t } }));
  return t;
}

/** inject the theme CSS and apply the saved / URL theme. Safe to call more than once. */
export function installTheme() {
  if (!document.getElementById('fi-theme-css')) { const st = document.createElement('style'); st.id = 'fi-theme-css'; st.textContent = CSS; document.head.appendChild(st); }
  let t = saved() || 'classic';
  try { const q = new URLSearchParams(location.search).get('theme'); if (valid(q)) t = q; } catch (e) {}
  current = '';             // force the classes to be written on first install
  setTheme(t, { persist: false });
  // preload the artwork so the weather tile does not pop in
  if (t === 'island') { const i = new Image(); i.src = ISLAND_ART; }
  return t;
}

// ------------------------------------------------------------------------------------------------------------ island
// Shared tokens. Every rule is scoped to body.theme-island so the classic look is untouched.
const CSS = `
body.theme-island{--ink:#e9e9ee;--ink2:#8e9099;--rim:rgba(255,255,255,.06);--glass:linear-gradient(160deg,#2b2c31,#232428);
  --is-bg:#1e1f23;--is-card:#2a2b30;--is-card2:#25262a;--is-line:rgba(255,255,255,.055);--is-txt:#ececf1;--is-sub:#8e9099;--is-dim:#5f616a;
  --is-acc:#ff5b21;--is-acc2:#ff8a4c;--is-glow:0 0 16px rgba(255,91,33,.55);
  --is-out:0 14px 30px rgba(0,0,0,.42),0 2px 4px rgba(0,0,0,.3),inset 0 1px 0 rgba(255,255,255,.05);
  --is-btn:5px 5px 12px rgba(0,0,0,.5),-2px -2px 7px rgba(255,255,255,.035),inset 0 1px 0 rgba(255,255,255,.05);
  --is-in:inset 4px 4px 10px rgba(0,0,0,.5),inset -2px -2px 6px rgba(255,255,255,.035)}
/* ---- round buttons over the scene */
body.theme-island #menuBtn,body.theme-island #recenterBtn,body.theme-island #sproutViewBtn{background:linear-gradient(160deg,#2f3035,#242529);border:1px solid var(--is-line);box-shadow:var(--is-btn),0 10px 24px rgba(0,0,0,.35)}
body.theme-island #menuBtn span{background:#ececf1;box-shadow:none}
body.theme-island #sproutViewBtn.on{box-shadow:var(--is-btn),0 0 0 2px var(--is-acc),var(--is-glow)}
body.theme-island #sproutViewLabel,body.theme-island #sproutViewActs button{background:var(--is-card);border-color:var(--is-line);color:var(--is-txt);box-shadow:var(--is-btn)}
/* ---- slide-out menu */
body.theme-island #menu{background:linear-gradient(170deg,#26272b,#1e1f23);border-right:1px solid var(--is-line);box-shadow:16px 0 44px rgba(0,0,0,.45);color:var(--is-txt)}
body.theme-island #menu header{background:linear-gradient(170deg,#26272b,#232428);border-bottom:1px solid var(--is-line)}
body.theme-island #menu h1{color:var(--is-txt);text-shadow:none}
body.theme-island #menuClose{background:var(--is-card);border:1px solid var(--is-line);color:var(--is-txt);border-radius:50%;box-shadow:var(--is-btn)}
body.theme-island .sec{background:linear-gradient(165deg,#2c2d32,#26272b);border:1px solid var(--is-line);box-shadow:var(--is-out)}
body.theme-island .sec h3{color:var(--is-sub)}
body.theme-island .sec select,body.theme-island #search input,body.theme-island .cp-form input{background:var(--is-card2);border:1px solid var(--is-line);color:var(--is-txt);box-shadow:var(--is-in)}
body.theme-island .sec select option{background:#26272b;color:var(--is-txt)}
body.theme-island .sec input[type=range]{accent-color:var(--is-acc)}
body.theme-island .pillbtn,body.theme-island .sec .btns button,body.theme-island #search button,body.theme-island #plant{background:var(--is-card);border:1px solid var(--is-line);color:var(--is-txt);box-shadow:var(--is-btn)}
body.theme-island .seg{background:var(--is-card2);border:1px solid var(--is-line);box-shadow:var(--is-in)}
body.theme-island .seg button{color:var(--is-sub)}
body.theme-island .seg button.on{background:linear-gradient(160deg,var(--is-acc2),var(--is-acc));color:#fff;box-shadow:var(--is-glow)}
body.theme-island .cp-row,body.theme-island .cp-evl li,body.theme-island #garden li{background:var(--is-card2);border:1px solid var(--is-line);color:var(--is-txt)}
body.theme-island .cp-row button,body.theme-island #garden li button{background:var(--is-card);border:1px solid var(--is-line);color:var(--is-txt);box-shadow:var(--is-btn)}
body.theme-island .cp-row.now{box-shadow:0 0 0 2px var(--is-acc)}
body.theme-island .packets button{background:var(--is-card2);color:var(--is-sub)}
body.theme-island .packets button.on{background:var(--is-card);border-color:var(--is-acc);color:var(--is-txt);box-shadow:var(--is-glow)}
body.theme-island .help,body.theme-island #placeLine{color:var(--is-sub)}
/* ---- App Gate menu tiles: soft dark cards, icon in a round raised button, orange dot when open */
body.theme-island #appSec.ag-sec{background:linear-gradient(165deg,#2c2d32,#26272b);border:1px solid var(--is-line);box-shadow:var(--is-out)}
body.theme-island .ag-tile{background:linear-gradient(160deg,#2f3035,#26272b);border:1px solid var(--is-line);box-shadow:var(--is-btn);border-radius:22px}
body.theme-island .ag-tile .glow{display:none}
body.theme-island .ag-tile .ic{width:44px;height:44px;top:12px;left:12px;padding:9px;box-sizing:border-box;border-radius:50%;background:linear-gradient(160deg,#323338,#27282c);box-shadow:var(--is-btn)}
body.theme-island .ag-tile .ic svg{width:100%;height:100%}
body.theme-island .ag-tile .ic svg *{stroke:#d9d9df}
body.theme-island .ag-tile .ic svg [fill="#fff"]{fill:#d9d9df}
body.theme-island .ag-tile .lab{color:var(--is-dim)}
body.theme-island .ag-tile .nm{color:var(--is-txt);font-weight:700}
body.theme-island .ag-tile.open .dot{background:var(--is-acc);box-shadow:var(--is-glow);width:9px;height:9px}
body.theme-island .ag-tile.plus{background:linear-gradient(160deg,#2a2b30,#232428)}
body.theme-island .ag-plus{background:var(--is-card);border:1px solid var(--is-line);box-shadow:var(--is-btn)}
body.theme-island .ag-sheet{background:var(--is-card2);border:1px solid var(--is-line)}
body.theme-island .ag-sheet .row button.pri{background:linear-gradient(160deg,var(--is-acc2),var(--is-acc));color:#fff;box-shadow:var(--is-glow)}
/* ---- App Gate floating slots */
body.theme-island .slot{background:linear-gradient(165deg,#2c2d32,#242529);border:1px solid var(--is-line);box-shadow:0 26px 56px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.05)}
body.theme-island .slot::before{display:none}
body.theme-island .slot-h{background:transparent;border-bottom:1px solid var(--is-line)}
body.theme-island .slot-h b{color:var(--is-txt)}
body.theme-island .slot-h button{background:linear-gradient(160deg,#323338,#27282c);border:1px solid var(--is-line);box-shadow:var(--is-btn)}
body.theme-island .slot-b{background:transparent}
body.theme-island .slot-bar input{background:var(--is-card2);border:1px solid var(--is-line);box-shadow:var(--is-in)}
body.theme-island .slot.min{background:var(--is-card)}
/* ---- tiles board */
body.theme-island #tilesBoard{background:linear-gradient(170deg,rgba(36,37,41,.97),rgba(28,29,33,.98));border:1px solid var(--is-line);box-shadow:0 24px 60px rgba(0,0,0,.55);color:var(--is-txt);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px)}
body.theme-island .tb-h{border-bottom:1px solid var(--is-line)}
body.theme-island .tb-h h2{color:var(--is-txt);text-shadow:none;font-weight:800}
body.theme-island .tb-h button,body.theme-island .tb-foot button{background:linear-gradient(160deg,#2f3035,#27282c);border:1px solid var(--is-line);color:var(--is-txt);box-shadow:var(--is-btn)}
body.theme-island .tb-h button[aria-pressed=true]{background:linear-gradient(160deg,var(--is-acc2),var(--is-acc));color:#fff;border-color:transparent;box-shadow:var(--is-glow)}
body.theme-island .tb-foot{border-top:1px solid var(--is-line);color:var(--is-sub)}
body.theme-island .tb-grid{gap:14px}
body.theme-island .tb-tile{background:linear-gradient(165deg,#2d2e33,#26272b);border:1px solid var(--is-line);box-shadow:var(--is-out);border-radius:24px}
body.theme-island .tb-tile>header{color:var(--is-sub);letter-spacing:.06em;text-transform:none;font:700 13px/1 Nunito,system-ui,sans-serif;padding:12px 14px 6px 16px}
body.theme-island .tb-tile>header i{display:none}
body.theme-island .tb-tile.tb-art>header{display:none}
body.theme-island .tb-eye,body.theme-island .tb-rs,body.theme-island .tb-mini{background:linear-gradient(160deg,#323338,#27282c);border:1px solid var(--is-line);color:var(--is-txt);box-shadow:var(--is-btn)}
body.theme-island .tb-sz{color:var(--is-sub)}
body.theme-island .tb-wx .t{color:var(--is-txt);text-shadow:none}
body.theme-island .tb-ev li,body.theme-island .tb-tr .r{background:var(--is-card2);border:1px solid var(--is-line)}
body.theme-island .tb-notes{background:var(--is-card2);border:1px solid var(--is-line);color:var(--is-txt);box-shadow:var(--is-in)}
body.theme-island .tb-pk{background:linear-gradient(160deg,#2a2b30,#1f2024)}
body.theme-island .tb-theme{display:inline-flex}
/* ---- mini apps */
body.theme-island .ma .pill{background:linear-gradient(160deg,#323338,#27282c);border:1px solid var(--is-line);box-shadow:var(--is-btn);color:var(--is-txt)}
body.theme-island .ma .pill[aria-pressed=true]{background:linear-gradient(160deg,var(--is-acc2),var(--is-acc));color:#fff;box-shadow:var(--is-glow)}
body.theme-island .ma input[type=text],body.theme-island .ma input[type=number],body.theme-island .ma input[type=search],body.theme-island .ma input[type=url],body.theme-island .ma select{background:var(--is-card2);border:1px solid var(--is-line);box-shadow:var(--is-in);color:var(--is-txt)}
body.theme-island .ma select option{background:#26272b;color:var(--is-txt)}
body.theme-island .ma-calc .disp,body.theme-island .ma-cv .out{background:var(--is-card2);box-shadow:var(--is-in)}
body.theme-island .ma-calc .keys button{background:linear-gradient(160deg,#313237,#27282c);box-shadow:var(--is-btn);color:var(--is-txt)}
body.theme-island .ma-calc .keys button.op{color:var(--is-acc2)}
body.theme-island .ma-calc .keys button.eq{background:linear-gradient(160deg,var(--is-acc2),var(--is-acc));color:#fff;box-shadow:var(--is-glow)}
body.theme-island .ma-todo li,body.theme-island .ma-fc .d{background:var(--is-card2);border:1px solid var(--is-line)}
body.theme-island .ma-todo input[type=checkbox]{accent-color:var(--is-acc)}
body.theme-island .ma-focus .bar{background:var(--is-card2);box-shadow:var(--is-in)}
body.theme-island .ma-focus .bar i{background:linear-gradient(90deg,var(--is-acc),var(--is-acc2))}
body.theme-island .fi-err-toast{background:#2a2b30;color:var(--is-txt);border-color:var(--is-line)}
`;

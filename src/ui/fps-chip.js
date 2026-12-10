// Collapsible FPS / stats overlay: one tap toggles between a small chip ("60 fps") and the full stats panel.
// The state persists in localStorage fi.fpsCollapsed (default: collapsed).
const KEY = 'fi.fpsCollapsed';
const CSS = `
#fpsChip{position:fixed;z-index:11;right:calc(14px + env(safe-area-inset-right));top:calc(82px + env(safe-area-inset-top));max-width:min(78vw,340px);box-sizing:border-box;
  border:1.5px solid rgba(255,255,255,.85);border-radius:16px;padding:6px 10px;color:#4a3f62;cursor:pointer;text-align:left;
  background:linear-gradient(160deg,rgba(240,236,250,.74),rgba(210,204,228,.66));backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);
  box-shadow:0 6px 16px rgba(60,40,90,.16),inset 0 1px 0 rgba(255,255,255,.9);font:800 11px/1.45 ui-monospace,Menlo,monospace;white-space:pre-wrap;user-select:none;-webkit-user-select:none}
#fpsChip.collapsed{border-radius:999px;padding:5px 10px;white-space:nowrap}
#fpsChip .caret{display:inline-block;margin-left:6px;opacity:.6;font-family:Nunito,system-ui,sans-serif}
body.menu-open #fpsChip{display:none}
`;
export function createFpsChip({ getText, getFps }) {
  if (!document.getElementById('fps-css')) { const st = document.createElement('style'); st.id = 'fps-css'; st.textContent = CSS; document.head.appendChild(st); }
  const el = document.createElement('button'); el.id = 'fpsChip'; el.type = 'button'; document.body.appendChild(el);
  let collapsed = true; try { const v = localStorage.getItem(KEY); collapsed = v == null ? true : JSON.parse(v) !== false; } catch (e) {}
  const render = () => {
    el.classList.toggle('collapsed', collapsed); el.setAttribute('aria-expanded', String(!collapsed));
    el.setAttribute('aria-label', collapsed ? 'Show stats' : 'Hide stats');
    el.textContent = collapsed ? `${Math.round(getFps() || 0)} fps` : getText(); const c = document.createElement('span'); c.className = 'caret'; c.textContent = collapsed ? '▸' : '▾';
    if (collapsed) el.appendChild(c); else el.prepend(c);
  };
  el.addEventListener('click', (e) => { e.stopPropagation(); collapsed = !collapsed; try { localStorage.setItem(KEY, JSON.stringify(collapsed)); } catch (er) {} render(); });
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  render();
  return { update: render, isCollapsed: () => collapsed, el };
}

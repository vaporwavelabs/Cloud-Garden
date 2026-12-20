// Run report: the summary of the last Lowlands trip, shown on the home base when the Sprouts come back
// (Thalrex, 2026-12-20). Saved in the game state as lastRun, so the Garden card's 📜 Last run button can show it again.

const CSS = `
.rr-veil{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;background:rgba(40,30,70,.38);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);padding:14px;animation:rrIn .25s ease}
@keyframes rrIn{from{opacity:0}to{opacity:1}}
.rr-card{width:min(94vw,430px);max-height:86vh;overflow:auto;border-radius:24px;padding:16px 16px 14px;color:#3b3355;background:linear-gradient(180deg,#fdfcff,#eef6ff);box-shadow:0 18px 50px rgba(40,30,70,.35);font-family:inherit;position:relative}
.rr-card h2{margin:0;font-size:21px}.rr-card .sub{font-size:12.5px;opacity:.75;margin:2px 0 10px}
.rr-card h4{margin:12px 0 6px;font-size:13px;text-transform:uppercase;letter-spacing:.06em;opacity:.7}
.rr-tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.rr-tile{background:#fff;border-radius:14px;padding:7px 4px;text-align:center;box-shadow:0 2px 6px rgba(40,30,70,.08)}
.rr-tile b{display:block;font-size:18px}.rr-tile small{font-size:10.5px;font-weight:800;opacity:.7}
.rr-sp{background:#fff;border-radius:16px;padding:9px 11px;margin-bottom:7px;box-shadow:0 2px 6px rgba(40,30,70,.08);font-size:12.5px}
.rr-sp .top{display:flex;justify-content:space-between;align-items:center;font-weight:900;font-size:14px}
.rr-sp .loot{margin-top:4px;display:flex;flex-wrap:wrap;gap:4px}
.rr-sp .loot span{background:#eef8e2;border-radius:999px;padding:2px 8px;font-weight:800}
.rr-sp .loot .none{background:#f1eef7;opacity:.7}
.rr-sp .meta{margin-top:4px;opacity:.8}
.rr-list{display:flex;flex-wrap:wrap;gap:5px}.rr-list span{background:#fff;border-radius:999px;padding:3px 9px;font-size:12px;font-weight:800;box-shadow:0 1px 4px rgba(40,30,70,.08)}
.rr-close{position:absolute;right:12px;top:10px;border:0;background:none;font-size:20px;cursor:pointer;color:#5b5378}
.rr-ok{display:block;margin:12px auto 0;border:0;border-radius:999px;padding:11px 22px;font:inherit;font-weight:900;font-size:15px;color:#fff;background:linear-gradient(135deg,#8fe14b,#4fc493);cursor:pointer}
`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = (s) => { s = Math.round(s || 0); const m = Math.floor(s / 60); return m ? `${m}m ${String(s % 60).padStart(2, '0')}s` : `${s}s`; };

let veil = null;
export function showRunReport(r) {
  if (!r) return false;
  if (!document.getElementById('rrCss')) { const st = document.createElement('style'); st.id = 'rrCss'; st.textContent = CSS; document.head.appendChild(st); }
  closeRunReport();
  const tiles = [[r.ok ? '☁️' : '💫', r.ok ? 'Home safe' : 'Fainted'], [fmtTime(r.time), 'Time out'], [`${r.depth}m`, 'Deepest'], [r.kills, 'Foes beaten'],
    [r.dmg, 'Damage'], [r.crits, 'Criticals'], [`+${r.exp}`, 'EXP each'], [`+${r.coins}`, 'Coins']];
  const extra = [];
  if (r.combos) extra.push(`⚡ ${r.combos} combo${r.combos === 1 ? '' : 's'}`);
  if (r.geodes) extra.push(`💎 ${r.geodes} geode${r.geodes === 1 ? '' : 's'} cracked`);
  if (r.chest) extra.push('🧰 Elder chest opened'); if (r.sky) extra.push('☁️ Sky chest opened');
  if (r.quest) extra.push(`📜 Quest done for ${esc(r.quest)}`);
  for (const [k, n] of Object.entries(r.res || {})) if (n) extra.push(`${k} +${n}`);
  if (r.squad) { const q = r.squad; extra.push(`☠ ${q.camps}/${q.campsAll} Rot camps destroyed`); extra.push(`🌱 ${q.soldiers} soldiers, best Lv ${q.best}`); if (q.fallen) extra.push(`🥀 ${q.fallen} fell and regrew`); if (q.caches) extra.push(`🔭 ${q.caches} cache${q.caches === 1 ? '' : 's'} found`); extra.push(`🗺️ ${q.seen}% of the map uncovered`); }
  const kills = Object.entries(r.killsBy || {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<span>${esc(k)} ×${n}</span>`).join('');
  const sps = (r.team || []).map((m) => `<div class="rr-sp"><div class="top"><span>${esc(m.emoji || '🌱')} ${esc(m.name)}${m.out ? ' · 💫' : ''}</span><span>🪙 +${m.coins} · ❤️ ${m.hp}</span></div>
      <div class="loot">${m.loot.length ? m.loot.map((l) => `<span>${esc(l)}</span>`).join('') : '<span class="none">no new loot</span>'}</div>
      ${m.acc && m.acc.length ? `<div class="meta">🏅 ${m.acc.map(esc).join(', ')}</div>` : ''}${m.trust ? `<div class="meta">🤝 ${esc(m.trust)}</div>` : ''}</div>`).join('');
  veil = document.createElement('div'); veil.className = 'rr-veil';
  veil.innerHTML = `<div class="rr-card" role="dialog" aria-label="Last run"><button class="rr-close" type="button" data-x>✕</button>
    <h2>📜 Last run: ${esc(r.icon || '🧭')} ${esc(r.region)}</h2><div class="sub">${esc(r.when || '')}${r.ok ? ' · everyone rode the Cloud Lift home' : ' · the bags were lost on the way home'}</div>
    <div class="rr-tiles">${tiles.map(([v, l]) => `<div class="rr-tile"><b>${esc(v)}</b><small>${esc(l)}</small></div>`).join('')}</div>
    ${kills ? `<h4>Beaten</h4><div class="rr-list">${kills}</div>` : ''}
    ${extra.length ? `<h4>Also</h4><div class="rr-list">${extra.map((t) => `<span>${t}</span>`).join('')}</div>` : ''}
    <h4>Sprouts and loot</h4>${sps}
    <button class="rr-ok" type="button" data-x>Back to the garden</button></div>`;
  veil.addEventListener('click', (e) => { if (e.target === veil || e.target.closest('[data-x]')) closeRunReport(); });
  document.body.appendChild(veil); return true;
}
export function closeRunReport() { if (veil) { veil.remove(); veil = null; } }

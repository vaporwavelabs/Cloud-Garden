// Shared DOM views used by the App Gate slots, the menu and the Tiles board:
//  mountClockPicker  live-thumbnail face picker + 12/24 h, seconds, accent and second-zone options (fi.clockFace / fi.clockOpts)
//  mountNewsView     topics you type (chips, max 5) + optional source sites, merged or per-topic tabs (fi.newsTopics) -> /api/news?q=
//  mountSocialView   Bluesky (public feed, app-password sign-in), Reddit and X (OAuth when app keys exist), honest states (fi.social)
// Every view listens for the 'fi-panels' window event (fired when card-panel data changes) and keeps no secrets client-side.
import { mountClockFace, FACES, ACCENTS, ZONES, zoneLabel, normOpts } from './clock-faces.js';
import { newsTopics, socialCfg } from './card-panels.js';
const esc = (s) => String(s == null ? '' : s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[c]);
const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
const ago = (t) => { if (!t) return ''; const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const safeUrl = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch (e) { return null; } };
export const CLOCK_EVENT = 'fi-clock-change';
const CSS = `
.vw{display:flex;flex-direction:column;gap:8px;min-height:0;font-family:Nunito,"SF Pro Rounded",ui-rounded,system-ui,sans-serif}
.vw button{font:inherit;cursor:pointer}
.vw .muted{opacity:.7;font-size:12px;font-weight:700}
.vw .warn{color:#e2557a;font-size:12px;font-weight:800}
.vw input[type=text],.vw input[type=password],.vw input:not([type]){min-width:0;border:1px solid rgba(255,255,255,.55);border-radius:12px;padding:8px 11px;background:rgba(255,255,255,.18);color:inherit;font:inherit;font-size:14px;outline:none;box-shadow:inset 0 1px 3px rgba(40,30,70,.18)}
.vw input::placeholder{color:inherit;opacity:.55}
.vw .pill{border:1px solid rgba(255,255,255,.6);border-radius:999px;padding:7px 12px;background:linear-gradient(160deg,rgba(255,255,255,.42),rgba(255,255,255,.14));color:inherit;font-weight:800;font-size:13px;box-shadow:0 2px 6px rgba(40,30,70,.15),inset 0 1px 0 rgba(255,255,255,.6)}
.vw .pill.on,.vw .pill[aria-pressed=true]{background:linear-gradient(160deg,#ffffff,#e9e4f6);color:#3d3356;box-shadow:0 3px 10px rgba(40,30,70,.22),inset 0 1px 0 #fff}
.vw .row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.vw .chips{display:flex;gap:6px;flex-wrap:wrap}
.vw .chip{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:5px 6px 5px 11px;background:linear-gradient(160deg,rgba(255,255,255,.5),rgba(255,255,255,.2));border:1px solid rgba(255,255,255,.65);font-weight:800;font-size:13px;box-shadow:inset 0 1px 0 rgba(255,255,255,.7),0 2px 5px rgba(40,30,70,.12)}
.vw .chip button{width:22px;height:22px;border-radius:50%;border:0;background:rgba(0,0,0,.14);color:inherit;font-weight:900;padding:0;line-height:22px}
.vw .list{display:flex;flex-direction:column;gap:6px;overflow:auto;min-height:0;flex:1;overscroll-behavior:contain;touch-action:pan-y}
.vw .item{display:block;text-decoration:none;color:inherit;padding:8px 10px;border-radius:14px;background:linear-gradient(160deg,rgba(255,255,255,.3),rgba(255,255,255,.1));border:1px solid rgba(255,255,255,.45);box-shadow:inset 0 1px 0 rgba(255,255,255,.55)}
.vw .item b{display:block;font-size:14px;line-height:1.25;font-weight:800}
.vw .item small{display:block;font-size:11px;font-weight:800;opacity:.7;margin-bottom:2px;letter-spacing:.02em}
.vw .item .tp{display:inline-block;margin-right:6px;padding:0 6px;border-radius:6px;background:rgba(124,58,237,.22)}
.vw .post{display:flex;gap:8px}
.vw .post img.av{width:30px;height:30px;border-radius:50%;flex:0 0 auto;object-fit:cover;background:rgba(0,0,0,.15)}
.vw .post .tx{font-size:13.5px;line-height:1.3;font-weight:700;white-space:pre-wrap;word-break:break-word}
.vw .post .mt{font-size:11px;opacity:.7;font-weight:800;margin-top:3px}
.vw details summary{cursor:pointer;font-weight:800;font-size:13px}
.vw .src{display:inline-block;font-size:10px;font-weight:900;letter-spacing:.08em;text-transform:uppercase;padding:3px 8px;border-radius:999px;background:rgba(0,0,0,.14)}
.cpk{display:flex;flex-direction:column;gap:8px}
.cpk-strip{display:grid;grid-template-columns:repeat(auto-fill,minmax(74px,1fr));gap:8px}
.cpk-th{position:relative;border:1.5px solid rgba(255,255,255,.5);border-radius:16px;padding:0;background:rgba(0,0,0,.12);overflow:hidden;aspect-ratio:1/1;box-shadow:0 3px 8px rgba(30,20,50,.18)}
.cpk-th[aria-pressed=true]{border-color:#fff;box-shadow:0 0 0 2.5px rgba(167,139,250,.95),0 4px 12px rgba(30,20,50,.3)}
.cpk-th .cf{position:absolute;inset:0 0 16px 0;border-radius:0;pointer-events:none;min-height:0!important;height:auto}
.cpk-th span{position:absolute;left:0;right:0;bottom:0;height:16px;font:900 9.5px/16px Nunito,system-ui,sans-serif;letter-spacing:.04em;text-align:center;background:rgba(0,0,0,.45);color:#fff;white-space:nowrap;overflow:hidden}
.cpk-opts{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.cpk-sw{width:24px;height:24px;border-radius:50%;border:2px solid rgba(255,255,255,.75);padding:0;box-shadow:0 2px 5px rgba(0,0,0,.25),inset 0 1px 2px rgba(255,255,255,.5)}
.cpk-sw[aria-pressed=true]{box-shadow:0 0 0 2.5px #a78bfa,0 2px 5px rgba(0,0,0,.25)}
.cpk select{border:1px solid rgba(255,255,255,.55);border-radius:10px;padding:5px 8px;background:rgba(255,255,255,.2);color:inherit;font:inherit;font-size:13px}
.cpk select option{color:#222}
`;
function injectCss() { if (document.getElementById('vw-css')) return; const st = document.createElement('style'); st.id = 'vw-css'; st.textContent = CSS; document.head.appendChild(st); }

// ---------------------------------------------------------------- clock picker
export function getClockState() { const id = LS.get('fi.clockFace', 'bead'); return { face: FACES.some((f) => f.id === id) ? id : 'bead', opts: normOpts(LS.get('fi.clockOpts', {})) }; }
export function setClockState({ face, opts }) {
  if (face) LS.set('fi.clockFace', face); if (opts) LS.set('fi.clockOpts', normOpts({ ...LS.get('fi.clockOpts', {}), ...opts }));
  window.dispatchEvent(new CustomEvent(CLOCK_EVENT, { detail: getClockState() }));
}
/** mountClockPicker(host, { getTz, getCity, onPick(face), compact }) -> { destroy, sync } */
export function mountClockPicker(host, o = {}) {
  injectCss(); host.classList.add('cpk');
  const swatches = Object.entries(ACCENTS).map(([k, v]) => `<button type="button" class="cpk-sw" data-ac="${k}" title="${k}" aria-label="Accent ${k}" style="background:${v || 'conic-gradient(#ff8a2a,#2e62e6,#22b38f,#ec4f7c,#ff8a2a)'}"></button>`).join('');
  host.innerHTML = `<div class="cpk-strip" role="group" aria-label="Clock faces">${FACES.map((f) => `<button type="button" class="cpk-th" data-f="${f.id}" aria-label="${esc(f.name)} face" aria-pressed="false"><div class="cf"></div><span>${esc(f.name)}</span></button>`).join('')}</div>
    <div class="cpk-opts vw"><button type="button" class="pill" data-o="h24" aria-pressed="false">24 h</button><button type="button" class="pill" data-o="seconds" aria-pressed="true">Seconds</button>${swatches}
    <label class="muted" style="display:flex;gap:6px;align-items:center">2nd zone <select data-o="tz2">${ZONES.map((z) => `<option value="${z}">${esc(zoneLabel(z))}</option>`).join('')}</select></label></div>`;
  let thumbs = [];
  function mountThumbs() {
    thumbs.forEach((t) => t.destroy()); const st = getClockState();
    thumbs = [...host.querySelectorAll('.cpk-th')].map((b) => mountClockFace(b.querySelector('.cf'), b.dataset.f, { tz: o.getTz && o.getTz(), city: o.getCity && o.getCity(), opts: st.opts }));
  }
  function sync() {
    const st = getClockState();
    host.querySelectorAll('.cpk-th').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.f === st.face)));
    host.querySelector('[data-o=h24]').setAttribute('aria-pressed', String(st.opts.h24)); host.querySelector('[data-o=seconds]').setAttribute('aria-pressed', String(st.opts.seconds));
    host.querySelectorAll('.cpk-sw').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.ac === st.opts.accent)));
    host.querySelector('select[data-o=tz2]').value = st.opts.tz2;
    thumbs.forEach((t) => t.setOpts && t.setOpts(st.opts));
  }
  host.querySelectorAll('.cpk-th').forEach((b) => b.onclick = () => { setClockState({ face: b.dataset.f }); o.onPick && o.onPick(b.dataset.f); });
  host.querySelector('[data-o=h24]').onclick = () => setClockState({ opts: { h24: !getClockState().opts.h24 } });
  host.querySelector('[data-o=seconds]').onclick = () => setClockState({ opts: { seconds: !getClockState().opts.seconds } });
  host.querySelectorAll('.cpk-sw').forEach((b) => b.onclick = () => setClockState({ opts: { accent: b.dataset.ac } }));
  host.querySelector('select[data-o=tz2]').onchange = (e) => setClockState({ opts: { tz2: e.target.value } });
  const onEv = () => sync(); window.addEventListener(CLOCK_EVENT, onEv);
  mountThumbs(); sync();
  return { sync, destroy() { window.removeEventListener(CLOCK_EVENT, onEv); thumbs.forEach((t) => t.destroy()); thumbs = []; host.innerHTML = ''; } };
}

// ---------------------------------------------------------------- news
/** mountNewsView(host, { panels, compact }) */
export function mountNewsView(host, { panels, compact = false } = {}) {
  injectCss(); host.classList.add('vw', 'nv');
  let tab = 0;
  host.innerHTML = `<div class="row nv-head"><span class="src nv-src">News</span><span class="muted nv-st"></span></div>
    <div class="chips nv-chips" aria-label="Your topics"></div>
    <${compact ? 'details' : 'div'} class="nv-edit">${compact ? '<summary>Topics &amp; sources</summary>' : ''}
      <form class="row nv-add"><input class="nv-in" maxlength="40" placeholder="Add a topic, e.g. SpaceX" enterkeyhint="done" autocomplete="off" aria-label="Add a news topic"><button class="pill" type="submit">Add</button></form>
      <div class="row"><input class="nv-srcin" style="flex:1" maxlength="140" placeholder="Only from sites (optional): bbc.com, reuters.com" aria-label="Limit to source sites" autocomplete="off"></div>
      <div class="row"><button type="button" class="pill nv-vm" data-v="merged">Merged</button><button type="button" class="pill nv-vm" data-v="tabs">By topic</button><span class="muted">Up to 5 topics · live search, nothing invented</span></div>
    </${compact ? 'details' : 'div'}>
    <div class="row nv-tabs"></div><div class="list nv-list" aria-live="polite"></div>`;
  const q = (s) => host.querySelector(s);
  const save = (patch) => { const cur = newsTopics(); LS.set('fi.newsTopics', { ...cur, ...patch }); render(); panels && panels.loadNews(); };
  q('.nv-add').onsubmit = (e) => { e.preventDefault(); const v = q('.nv-in').value.replace(/\s+/g, ' ').trim().slice(0, 40); const cur = newsTopics();
    if (v.length < 2) return; if (cur.topics.length >= 5) { setMsg('Five topics max: remove one first', true); return; }
    if (!cur.topics.some((t) => t.toLowerCase() === v.toLowerCase())) save({ topics: [...cur.topics, v] }); q('.nv-in').value = ''; };
  q('.nv-srcin').value = newsTopics().sources.join(', ');
  q('.nv-srcin').onchange = () => save({ sources: q('.nv-srcin').value.split(/[,\s]+/).map((s) => s.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '')).filter((s) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s)).slice(0, 3) });
  host.querySelectorAll('.nv-vm').forEach((b) => b.onclick = () => { tab = 0; save({ view: b.dataset.v }); });
  let msg = '', msgWarn = false; const setMsg = (m, w) => { msg = m; msgWarn = w; render(); };
  function render() {
    if (!q('.nv-list')) return; const nt = newsTopics(), n = panels ? panels.st.news : { items: [] };
    q('.nv-chips').innerHTML = nt.topics.length ? nt.topics.map((t, i) => `<span class="chip">${esc(t)}<button type="button" data-i="${i}" aria-label="Remove ${esc(t)}">×</button></span>`).join('') : '<span class="muted">No topics yet: showing top headlines</span>';
    q('.nv-chips').querySelectorAll('button').forEach((b) => b.onclick = () => { const cur = newsTopics(); cur.topics.splice(+b.dataset.i, 1); tab = 0; save({ topics: cur.topics }); });
    host.querySelectorAll('.nv-vm').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === nt.view)));
    const byTopic = nt.view === 'tabs' && nt.topics.length > 1 && n.byTopic;
    q('.nv-tabs').innerHTML = byTopic ? n.byTopic.map((t, i) => `<button type="button" class="pill" data-t="${i}" aria-pressed="${i === tab}">${esc(t.q)}${t.error ? ' ⚠' : ''}</button>`).join('') : '';
    q('.nv-tabs').querySelectorAll('button').forEach((b) => b.onclick = () => { tab = +b.dataset.t; render(); });
    let items = n.items || [], tErr = '';
    if (byTopic) { const t = n.byTopic[Math.min(tab, n.byTopic.length - 1)] || { items: [] }; items = t.items || []; tErr = t.error ? `“${t.q}”: no feed answered right now` : ''; }
    q('.nv-src').textContent = n.source || 'News';
    q('.nv-st').textContent = msg || (n.ok ? `updated ${ago(n.at)}` : n.n ? (items.length ? 'Cached · retrying' : '') : 'Loading…');
    q('.nv-st').className = 'nv-st ' + (msgWarn ? 'warn' : 'muted');
    const max = compact ? 6 : 20;
    q('.nv-list').innerHTML = items.length ? items.slice(0, max).map((it) => { const u = safeUrl(it.url); const showTopic = nt.topics.length > 1 && !byTopic && it.topic;
      return `<${u ? `a href="${esc(u)}" target="_blank" rel="noopener noreferrer"` : 'div'} class="item"><small>${showTopic ? `<span class="tp">${esc(it.topic)}</span>` : ''}${esc(it.source || '')}${it.t ? ' · ' + esc(ago(it.t)) : ''}</small><b>${esc(it.title)}</b></${u ? 'a' : 'div'}>`; }).join('')
      : `<div class="item"><b>${n.n && !n.ok ? 'News unavailable · retrying' : tErr || 'Loading headlines…'}</b><small>Live headlines only: nothing is made up</small></div>`;
    if (tErr && items.length === 0) q('.nv-list').innerHTML = `<div class="item"><b>${esc(tErr)}</b><small>Live search only: nothing is made up</small></div>`;
    msg = '';
  }
  const onEv = () => render(); window.addEventListener('fi-panels', onEv); render();
  return { render, destroy() { window.removeEventListener('fi-panels', onEv); host.innerHTML = ''; } };
}

// ---------------------------------------------------------------- social
const PROV = [{ id: 'bluesky', name: 'Bluesky' }, { id: 'reddit', name: 'Reddit' }, { id: 'x', name: 'X' }];
async function getJ(u, opt) { try { const r = await fetch(u, { cache: 'no-store', credentials: 'same-origin', ...(opt || {}) }); const j = await r.json().catch(() => null); return { ok: r.ok, status: r.status, j }; } catch (e) { return { ok: false, status: 0, j: null }; } }
/** mountSocialView(host, { panels, compact }) */
export function mountSocialView(host, { panels, compact = false } = {}) {
  injectCss(); host.classList.add('vw', 'sv');
  const status = {}; let busy = false, note = '', noteWarn = false, dead = false;
  host.innerHTML = `<div class="row sv-tabs" role="tablist" aria-label="Social network">${PROV.map((p) => `<button type="button" class="pill" role="tab" data-p="${p.id}">${p.name}</button>`).join('')}</div><div class="sv-acct"></div><div class="row sv-st"></div><div class="list sv-list" aria-live="polite"></div>`;
  const q = (s) => host.querySelector(s);
  const setCfg = (patch) => { LS.set('fi.social', { ...socialCfg(), ...patch }); };
  host.querySelectorAll('.sv-tabs button').forEach((b) => b.onclick = () => { const c = socialCfg(); setCfg({ provider: b.dataset.p, source: b.dataset.p === c.provider ? c.source : (b.dataset.p === 'bluesky' ? 'hot' : b.dataset.p === 'reddit' ? 'public' : 'timeline') }); refresh(true); });
  async function loadStatus(p) { const r = await getJ(p === 'bluesky' ? '/api/social?p=bluesky&a=status' : `/api/auth/${p}?a=status`); status[p] = r.ok && r.j ? r.j : { error: r.status === 404 ? 'Social server is not deployed here' : 'Social server unreachable', configured: false, needs: [] }; }
  async function refresh(force) {
    const c = socialCfg(); renderAcct(); if (!status[c.provider]) { await loadStatus(c.provider); renderAcct(); }
    if (c.provider === 'bluesky' && c.source === 'timeline' && !(status.bluesky && status.bluesky.signedIn)) setCfg({ source: 'hot' });
    if (c.provider !== 'bluesky' && c.source === 'timeline' && !(status[c.provider] && status[c.provider].signedIn)) { if (c.provider === 'reddit') setCfg({ source: 'public' }); }
    renderAcct(); renderFeed();
    if (panels) { busy = true; renderFeed(); await panels.loadSocial({ force: !!force }); busy = false; renderFeed(); }
  }
  function renderAcct() {
    if (dead) return; const c = socialCfg(), s = status[c.provider], el = q('.sv-acct'); if (!el) return;
    host.querySelectorAll('.sv-tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.p === c.provider)) || b.classList.toggle('on', b.dataset.p === c.provider));
    if (!s) { el.innerHTML = '<span class="muted">Checking sign-in…</span>'; return; }
    if (c.provider === 'bluesky') {
      const signed = s.signedIn;
      el.innerHTML = `<div class="row"><span class="src">${signed ? 'Signed in · @' + esc(s.user && s.user.handle) : 'Public · not signed in'}</span>${signed ? '<button type="button" class="pill sv-out">Sign out</button>' : ''}</div>
        <div class="row" style="margin-top:6px"><button type="button" class="pill" data-src="hot" aria-pressed="${c.source === 'hot'}">What’s Hot</button>${signed ? `<button type="button" class="pill" data-src="timeline" aria-pressed="${c.source === 'timeline'}">My timeline</button>` : ''}
        <form class="row sv-actor" style="flex:1"><input maxlength="80" placeholder="@handle.bsky.social" value="${c.source.startsWith('@') ? esc(c.source) : ''}" aria-label="Show a Bluesky profile" autocomplete="off" style="flex:1;min-width:110px"><button class="pill" type="submit">Show</button></form></div>
        ${signed ? '' : `<details class="sv-login" ${compact ? '' : 'open'}><summary>Sign in to Bluesky</summary>
          ${s.configured ? `<form class="sv-lf" style="display:flex;flex-direction:column;gap:6px;margin-top:6px" autocomplete="off">
            <input name="identifier" maxlength="254" placeholder="handle.bsky.social or email" autocomplete="username" aria-label="Bluesky handle">
            <input name="password" type="password" maxlength="128" placeholder="App password (xxxx-xxxx-xxxx-xxxx)" autocomplete="off" aria-label="Bluesky app password">
            <div class="row"><button class="pill" type="submit">Sign in</button><span class="muted">Create one in Bluesky → Settings → Privacy and security → App passwords. It goes straight to Bluesky via this site’s server and is never saved; only an encrypted session cookie is kept.</span></div></form>`
          : `<div class="warn" style="margin-top:6px">Sign-in is not set up on this server yet (needs ${esc((s.needs || ['SESSION_SECRET']).join(', '))}). Public feeds still work.</div>`}</details>`}`;
      el.querySelectorAll('[data-src]').forEach((b) => b.onclick = () => { setCfg({ source: b.dataset.src }); refresh(true); });
      el.querySelector('.sv-actor').onsubmit = (e) => { e.preventDefault(); const v = e.target.querySelector('input').value.trim().replace(/^@?/, '@'); if (v.length < 4) return; setCfg({ source: v.slice(0, 80) }); refresh(true); };
      const lf = el.querySelector('.sv-lf');
      if (lf) lf.onsubmit = async (e) => { e.preventDefault(); const fd = new FormData(lf); const body = JSON.stringify({ identifier: String(fd.get('identifier') || ''), password: String(fd.get('password') || '') }); lf.reset();
        note = 'Signing in…'; noteWarn = false; renderFeed();
        const r = await getJ('/api/social?p=bluesky&a=login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
        if (r.ok) { note = ''; await loadStatus('bluesky'); setCfg({ source: 'timeline' }); refresh(true); } else { note = (r.j && r.j.error) || 'Sign-in failed'; noteWarn = true; renderFeed(); } };
      const out = el.querySelector('.sv-out'); if (out) out.onclick = async () => { await getJ('/api/social?p=bluesky&a=logout', { method: 'POST' }); await loadStatus('bluesky'); setCfg({ source: 'hot' }); refresh(true); };
      return;
    }
    const name = c.provider === 'x' ? 'X' : 'Reddit';
    const acct = !s.configured ? `<div class="warn">Not connected: needs app keys${s.needs && s.needs.length ? ` (${esc(s.needs.join(', '))})` : ''}.</div>`
      : s.signedIn ? `<div class="row"><span class="src">Signed in · ${esc(s.user && s.user.handle || '')}</span><button type="button" class="pill sv-out">Sign out</button></div>`
      : `<div class="row"><a class="pill" href="/api/auth/${c.provider}?a=start" style="text-decoration:none">Sign in with ${name}</a><span class="muted">Opens ${name}; tokens stay on the server in an encrypted cookie.</span></div>`;
    el.innerHTML = acct + (c.provider === 'reddit' ? `<div class="row" style="margin-top:6px">${s.signedIn ? `<button type="button" class="pill" data-src="timeline" aria-pressed="${c.source === 'timeline'}">My front page</button>` : ''}<form class="row sv-sub" style="flex:1"><span class="muted">r/</span><input maxlength="21" value="${esc(c.sub)}" aria-label="Subreddit" autocomplete="off" style="flex:1;min-width:90px"><button class="pill" type="submit">Show public</button></form></div>`
      : (s.configured ? '<div class="muted" style="margin-top:6px">Reading the X home timeline also needs an X API plan that allows it.</div>' : '<div class="muted" style="margin-top:6px">X has no public, key-less feed, so nothing shows until it is connected.</div>'));
    el.querySelectorAll('[data-src]').forEach((b) => b.onclick = () => { setCfg({ source: b.dataset.src }); refresh(true); });
    const sf = el.querySelector('.sv-sub'); if (sf) sf.onsubmit = (e) => { e.preventDefault(); const v = e.target.querySelector('input').value.trim().replace(/^r\//i, ''); if (!/^[A-Za-z0-9_]{2,21}$/.test(v)) { note = 'That is not a subreddit name'; noteWarn = true; renderFeed(); return; } setCfg({ sub: v, source: 'public' }); refresh(true); };
    const out = el.querySelector('.sv-out'); if (out) out.onclick = async () => { await getJ(`/api/auth/${c.provider}?a=logout`, { method: 'POST' }); await loadStatus(c.provider); setCfg({ source: c.provider === 'reddit' ? 'public' : 'timeline' }); refresh(true); };
  }
  function renderFeed() {
    if (dead || !q('.sv-list')) return; const c = socialCfg(), so = panels ? panels.st.social : { posts: [] }, mine = so.provider === c.provider;
    const posts = mine ? so.posts : [];
    q('.sv-st').innerHTML = `<span class="src">${esc(PROV.find((p) => p.id === c.provider).name)}${mine && so.label ? ' · ' + esc(so.label) : ''}${mine && so.ok ? (so.mode === 'public' ? ' · public' : ' · signed in') : ''}</span><span class="${noteWarn ? 'warn' : 'muted'}">${esc(note || (busy ? 'Loading…' : mine && so.ok ? 'updated ' + ago(so.at) : ''))}</span>`;
    const max = compact ? 5 : 12;
    if (!posts.length) { const err = mine && so.err ? so.err : ''; const needsKeys = c.provider === 'x' && status.x && !status.x.configured;
      q('.sv-list').innerHTML = `<div class="item"><b>${esc(needsKeys ? 'Not connected: needs app keys' : busy || !mine ? 'Loading posts…' : err ? err : 'No posts')}</b><small>Live posts only: nothing is made up</small></div>`; return; }
    q('.sv-list').innerHTML = posts.slice(0, max).map((p) => { const u = safeUrl(p.url), av = safeUrl(p.author && p.author.avatar);
      return `<${u ? `a href="${esc(u)}" target="_blank" rel="noopener noreferrer"` : 'div'} class="item post">${av ? `<img class="av" src="${esc(av)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="av" style="width:30px;height:30px;border-radius:50%;background:rgba(0,0,0,.15);flex:0 0 auto"></span>'}<div style="min-width:0"><small>${esc(p.author && p.author.name || '')} <span style="opacity:.75">${esc(p.author && p.author.handle ? (p.provider === 'reddit' ? p.author.handle : '@' + p.author.handle) : '')}</span>${p.t ? ' · ' + esc(ago(p.t)) : ''}</small><div class="tx">${esc(p.text)}</div><div class="mt">♥ ${p.likes || 0} · 💬 ${p.replies || 0}${p.reposts ? ' · ⟲ ' + p.reposts : ''}</div></div></${u ? 'a' : 'div'}>`; }).join('');
    note = note && !noteWarn ? note : note;
  }
  const onEv = () => { if (!busy) renderFeed(); }; window.addEventListener('fi-panels', onEv);
  refresh(false);
  return { refresh, destroy() { dead = true; window.removeEventListener('fi-panels', onEv); host.innerHTML = ''; } };
}

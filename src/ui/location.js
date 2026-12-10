// Location calibrator: first start asks "Use current location?" (styled like the island's glass UI), then uses navigator.geolocation.
// Stores only a coarse area (lat/lon rounded to 0.01°, ~1 km) + the city in localStorage fi.loc.
// Later starts: if permission is granted, re-reads the position silently; within ~25 km of the stored area -> keep it,
// otherwise update fi.loc and show a small toast. Denied / declined -> the caller falls back to the city search.
// Never invents a location: with no fix and no stored area, the caller's normal city search is used.
// Also: createPlaceWeather(), the same API as weather/liveWeather.js createLiveWeather() plus setPlaceObj(place) for coordinates
// (built only from liveWeather.js exports; weather/ is not modified).
import { geocode, fetchCurrent, mapWeather } from '../weather/liveWeather.js';

export const LOC_KEY = 'fi.loc', NEAR_KM = 25;
const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
export const coarse = (x) => Math.round(x * 100) / 100;
export function kmBetween(a, b) {
  const R = 6371, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2; return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function createPlaceWeather({ onUpdate = () => {}, onError = () => {}, intervalMs = 10 * 60 * 1000 } = {}) {
  let place = null, timer = null, seq = 0;
  async function refresh() {
    if (!place) return; const my = ++seq;
    try { const c = await fetchCurrent(place.latitude, place.longitude); if (my !== seq) return;
      if (!place.timezone && c.timezone) place.timezone = c.timezone;
      const weather = mapWeather(c); api.weather = weather; onUpdate({ place, weather, raw: c }); } catch (e) { onError(e); }
  }
  const start = async (p) => { place = p; api.place = p; clearInterval(timer); timer = setInterval(refresh, intervalMs); await refresh(); return p; };
  let epoch = 0;   // a slower name lookup must not override a newer place (e.g. the default city resolving after the user's location)
  const api = { place: null, weather: null,
    async setPlace(name) { const e = ++epoch; const p = await geocode(name); if (e !== epoch) return api.place; return start(p); },
    async setPlaceObj(p) { ++epoch; return start({ ...p }); }, refresh, stop() { clearInterval(timer); timer = null; } };
  return api;
}

/** coarse coordinates -> { name, admin1, country } (BigDataCloud's free client endpoint; no key). On failure: an honest coordinate label. */
export async function reverseCity(lat, lon) {
  try {
    const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
    if (!r.ok) throw new Error('reverse geocode ' + r.status); const j = await r.json();
    const name = j.city || j.locality || j.principalSubdivision || '';
    if (name) return { name, admin1: j.principalSubdivision || '', country: j.countryName || '' };
  } catch (e) { /* fall through */ }
  return { name: `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`, admin1: '', country: '', unnamed: true };
}

const CSS = `
.loc-ask{position:fixed;z-index:40;left:50%;bottom:calc(84px + env(safe-area-inset-bottom));transform:translateX(-50%) translateY(16px) scale(.96);opacity:0;pointer-events:none;
  width:min(88vw,340px);box-sizing:border-box;padding:18px 18px 16px;border-radius:30px;border:1.5px solid rgba(255,255,255,.85);color:#4a3f62;
  background:linear-gradient(160deg,rgba(240,236,250,.86),rgba(210,204,228,.8) 55%,rgba(196,190,218,.84));backdrop-filter:blur(22px) saturate(1.25);-webkit-backdrop-filter:blur(22px) saturate(1.25);
  box-shadow:0 18px 44px rgba(60,40,90,.26),inset 0 1px 0 rgba(255,255,255,.95);transition:opacity .35s,transform .45s cubic-bezier(.2,.9,.3,1.2);font-family:Nunito,"SF Pro Rounded",ui-rounded,system-ui,sans-serif}
.loc-ask.on{opacity:1;transform:translateX(-50%);pointer-events:auto}
.loc-ask .hd{display:flex;align-items:center;gap:12px}
.loc-ask .pin{flex:none;width:54px;height:54px}
.loc-ask h2{margin:0;font-size:20px;font-weight:900;color:#fff;text-shadow:0 2px 4px rgba(70,55,100,.35)}
.loc-ask p{margin:6px 0 0;font-size:13px;font-weight:700;color:#6c6185;line-height:1.35}
.loc-ask .row{display:flex;gap:8px;margin-top:14px}
.loc-ask button{flex:1;border:1.5px solid rgba(255,255,255,.9);border-radius:999px;padding:11px 10px;font:900 14px/1 Nunito,system-ui,sans-serif;color:#4a3f62;
  background:linear-gradient(160deg,rgba(255,255,255,.7),rgba(226,220,240,.6));box-shadow:0 6px 14px rgba(60,40,90,.14),inset 0 1px 0 #fff}
.loc-ask button.yes{color:#fff;background:linear-gradient(160deg,#9b8cf0,#7d6bdc);border-color:rgba(255,255,255,.7);text-shadow:0 1px 2px rgba(50,30,110,.35)}
.loc-ask .note{margin-top:8px;font-size:11px;font-weight:800;color:#8a7fa3;text-align:center;min-height:14px}
.loc-toast{position:fixed;z-index:41;left:50%;top:calc(18px + env(safe-area-inset-top));transform:translateX(-50%) translateY(-10px);opacity:0;pointer-events:none;
  padding:9px 16px 9px 12px;border-radius:999px;border:1.5px solid rgba(255,255,255,.85);display:flex;align-items:center;gap:8px;
  background:linear-gradient(160deg,rgba(240,236,250,.9),rgba(210,204,228,.86));backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);
  box-shadow:0 10px 26px rgba(60,40,90,.2);font:900 13px/1.1 Nunito,system-ui,sans-serif;color:#4a3f62;transition:opacity .3s,transform .4s;white-space:nowrap;max-width:86vw;overflow:hidden;text-overflow:ellipsis}
.loc-toast.on{opacity:1;transform:translateX(-50%)}
.loc-toast svg{width:18px;height:18px;flex:none}
`;
// clay-style map pin (matches the puffy icon set)
const PIN = `<svg class="pin" viewBox="0 0 64 64" aria-hidden="true"><defs><radialGradient id="lpg" cx="38%" cy="30%" r="70%"><stop offset="0" stop-color="#ffb3c8"/><stop offset=".55" stop-color="#f07da0"/><stop offset="1" stop-color="#c9577c"/></radialGradient>
  <filter id="lps" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#5a3a70" flood-opacity=".35"/></filter></defs>
  <ellipse cx="32" cy="57" rx="13" ry="4" fill="#5a4a78" opacity=".25"/>
  <path filter="url(#lps)" d="M32 6c-11 0-19 8.3-19 19 0 13.5 16.5 27.4 18 28.6a1.6 1.6 0 0 0 2 0C34.5 52.4 51 38.5 51 25 51 14.3 43 6 32 6z" fill="url(#lpg)"/>
  <circle cx="32" cy="25" r="7.5" fill="#fff8f3"/><ellipse cx="25" cy="15" rx="5" ry="3" fill="#fff" opacity=".55" transform="rotate(-30 25 15)"/></svg>`;
const MINI = `<svg viewBox="0 0 24 24"><path d="M12 2.5c-4.1 0-7 3.1-7 7 0 5 6 10.2 6.6 10.6a.7.7 0 0 0 .8 0C13 19.7 19 14.5 19 9.5c0-3.9-2.9-7-7-7z" fill="#f07da0"/><circle cx="12" cy="9.5" r="2.7" fill="#fff"/></svg>`;

export function createLocation({ onPlace, onFallback, geo = (typeof navigator !== 'undefined' && navigator.geolocation) || null } = {}) {
  if (!document.getElementById('loc-css')) { const st = document.createElement('style'); st.id = 'loc-css'; st.textContent = CSS; document.head.appendChild(st); }
  const log = []; let askEl = null, toastEl = null, toastT = 0;
  const stored = () => ls.get(LOC_KEY, null);
  function toast(msg) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'loc-toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
    toastEl.innerHTML = MINI + '<span></span>'; toastEl.querySelector('span').textContent = msg;
    requestAnimationFrame(() => toastEl.classList.add('on')); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 4200); log.push(['toast', msg]);
  }
  const position = (opts = {}) => new Promise((res, rej) => { if (!geo) return rej(Object.assign(new Error('Geolocation unavailable'), { code: 2 }));
    geo.getCurrentPosition((p) => res({ lat: coarse(p.coords.latitude), lon: coarse(p.coords.longitude) }), rej, { enableHighAccuracy: false, timeout: 12000, maximumAge: 10 * 60 * 1000, ...opts }); });
  async function permission() { try { if (!navigator.permissions || !navigator.permissions.query) return 'unknown'; return (await navigator.permissions.query({ name: 'geolocation' })).state; } catch (e) { return 'unknown'; } }
  const placeOf = (L) => ({ name: L.city, admin1: L.admin1 || '', country: L.country || '', latitude: L.lat, longitude: L.lon, timezone: L.timezone || '', fromGeo: true });
  async function locate(how) {
    const pos = await position(); log.push(['fix', pos]);
    const prev = stored(), near = prev && prev.lat != null && kmBetween(prev, pos) <= NEAR_KM;
    let L;
    if (near) L = { ...prev, choice: 'granted', at: Date.now() };   // same area: keep the stored city
    else { const c = await reverseCity(pos.lat, pos.lon); L = { v: 1, choice: 'granted', lat: pos.lat, lon: pos.lon, city: c.name, admin1: c.admin1, country: c.country, unnamed: !!c.unnamed, at: Date.now() }; }
    ls.set(LOC_KEY, L); if (!(near && how === 'silent')) onPlace(placeOf(L), { how, changed: !!(prev && prev.lat != null && !near), near: !!near });
    if (prev && prev.lat != null && !near && how === 'silent') toast(`Location updated · ${L.city}`);
    return L;
  }
  function failed(e, how) {
    const denied = e && e.code === 1; log.push(['fail', how, e && (e.message || e.code)]);
    const prev = stored() || {}; ls.set(LOC_KEY, { ...prev, v: 1, asked: true, choice: denied ? 'denied' : prev.choice === 'granted' ? 'granted' : 'unavailable', at: Date.now() });
    if (how !== 'silent') toast(denied ? 'Location is off · search a city in the menu' : 'Could not get your location · search a city');
    if (how !== 'silent' || denied) onFallback({ reason: denied ? 'denied' : 'error', how });   // a silent timeout keeps the stored (real, earlier) area
  }
  function ask() {
    if (!askEl) { askEl = document.createElement('div'); askEl.className = 'loc-ask'; askEl.setAttribute('role', 'dialog'); askEl.setAttribute('aria-label', 'Use current location?');
      askEl.innerHTML = `<div class="hd">${PIN}<div><h2>Use current location?</h2><p>The island's weather, sky and sun follow where you are. Only a rough area (about 1 km) is kept on this device.</p></div></div>
        <div class="row"><button class="no">Search a city</button><button class="yes">Use location</button></div><div class="note"></div>`;
      document.body.appendChild(askEl);
      askEl.querySelector('.yes').onclick = async () => { askEl.querySelector('.note').textContent = 'Finding you…'; askEl.querySelectorAll('button').forEach((b) => b.disabled = true);
        try { await locate('ask'); close(); } catch (e) { close(); failed(e, 'ask'); } };
      askEl.querySelector('.no').onclick = () => { ls.set(LOC_KEY, { ...(stored() || {}), v: 1, asked: true, choice: 'declined', at: Date.now() }); close(); log.push(['declined']); onFallback({ reason: 'declined', how: 'ask', openSearch: true }); };
    }
    requestAnimationFrame(() => askEl.classList.add('on')); log.push(['ask']);
  }
  function close() { if (askEl) askEl.classList.remove('on'); }
  /** returns true if location handles the start place (the caller should not run its own default search) */
  async function start() {
    const L = stored();
    if (!L || (!L.asked && !L.choice)) { if (!geo) return false; ask(); return 'asking'; }
    if (L.choice === 'granted' && L.lat != null) {
      const st = await permission(); log.push(['perm', st]);
      if (st === 'denied') { ls.set(LOC_KEY, { ...L, choice: 'denied', at: Date.now() }); log.push(['revoked']); return false; }   // permission was taken back: city search
      onPlace(placeOf(L), { how: 'stored' });   // the stored area (a real, earlier fix) right away; never prompts here
      if (st === 'granted') locate('silent').catch((e) => failed(e, 'silent'));
      return true;
    }
    return false;
  }
  return { start, ask, locate, toast, stored, log, permission, close };
}

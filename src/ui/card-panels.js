// Rotating panels for the 3D glass card: Weather, Clock, News, Calendar, Traffic.
// Every panel is drawn into its own 1000x1400 layer in the card's frosted-glass / embossed-cream clay style (weather-card.js),
// and the card crossfades between layers. Settings live in localStorage fi.cardPanels; calendar events in fi.events.
import { puffyText, clayCloud, FONT } from './weather-card.js';
import { faceSvg, isSvgFace, SVG_FACES, ACCENTS } from './clock-svg.js';
const FACE_IDS = ['bead', 'flip', 'soft', ...SVG_FACES.map((f) => f.id)];
const readLS = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
/** clock display options (fi.clockOpts) */
export function clockOpts() { const o = readLS('fi.clockOpts', {}) || {}; return { h24: o.h24 === true, seconds: o.seconds !== false, accent: Object.prototype.hasOwnProperty.call(ACCENTS, o.accent) ? o.accent : 'auto', tz2: typeof o.tz2 === 'string' ? o.tz2 : 'UTC' }; }
/** news topics (fi.newsTopics): { topics: [..<=5], sources: [..<=3], view: 'merged'|'tabs' } */
export function newsTopics() { const o = readLS('fi.newsTopics', {}) || {}; const t = Array.isArray(o.topics) ? o.topics.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 40)).slice(0, 5) : []; const src = Array.isArray(o.sources) ? o.sources.filter((x) => typeof x === 'string' && x.trim()).slice(0, 3) : []; return { topics: t, sources: src, view: o.view === 'tabs' ? 'tabs' : 'merged' }; }
export const newsUrl = (nt = newsTopics()) => nt.topics.length ? `/api/news?q=${encodeURIComponent(nt.topics.join(','))}${nt.sources.length ? '&src=' + encodeURIComponent(nt.sources.join(',')) : ''}` : '/api/news';
/** social source (fi.social): { provider:'bluesky'|'reddit'|'x', source:'hot'|'timeline'|'@handle', sub } */
export function socialCfg() { const o = readLS('fi.social', {}) || {}; return { provider: ['bluesky', 'reddit', 'x'].includes(o.provider) ? o.provider : 'bluesky', source: typeof o.source === 'string' && o.source ? o.source.slice(0, 80) : 'hot', sub: typeof o.sub === 'string' && /^[A-Za-z0-9_]{2,21}$/.test(o.sub) ? o.sub : 'popular' }; }
export function socialUrl(c = socialCfg()) {
  if (c.provider === 'bluesky') return c.source === 'timeline' ? '/api/social?p=bluesky&a=feed' : c.source.startsWith('@') ? `/api/social?p=bluesky&a=public&actor=${encodeURIComponent(c.source.slice(1))}` : '/api/social?p=bluesky&a=public';
  if (c.provider === 'reddit') return c.source === 'timeline' ? '/api/social?p=reddit&a=feed' : `/api/social?p=reddit&a=public&sub=${encodeURIComponent(c.sub)}`;
  return '/api/social?p=x&a=feed';
}
// SVG faces are drawn onto the card as images (with the Nunito font embedded so the art matches the DOM face)
let fontCss = '', fontLoading = null; const faceImgs = new Map(); let onFaceImg = () => {};
function loadFont() { if (fontLoading) return fontLoading; fontLoading = fetch(new URL('../fonts/nunito-latin.woff2', import.meta.url)).then((r) => r.ok ? r.arrayBuffer() : null).then((b) => { if (!b) return; let bin = ''; const u = new Uint8Array(b); for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); fontCss = `@font-face{font-family:Nunito;src:url(data:font/woff2;base64,${btoa(bin)}) format('woff2');font-weight:200 1000}`; }).catch(() => {}); return fontLoading; }
function faceImage(key, make) {
  let e = faceImgs.get(key); if (e) return e.ready ? e.img : null;
  e = { img: new Image(), ready: false }; faceImgs.set(key, e); if (faceImgs.size > 6) faceImgs.delete(faceImgs.keys().next().value);
  loadFont().then(() => { e.img.onload = () => { e.ready = true; onFaceImg(); }; e.img.onerror = () => { faceImgs.delete(key); }; e.img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(make(fontCss)); });
  return null;
}

const W = 1000, H = 1400;
// Cloud House keeps only the weather and clock panels (news / calendar / traffic / social belonged to the multi-app build)
export const PANEL_IDS = ['weather', 'clock'];
export const PANEL_NAMES = { weather: 'Weather', clock: 'Clock', news: 'News', calendar: 'Calendar', traffic: 'Traffic', social: 'Social' };
export const DEFAULT_CFG = { v: 1, order: [...PANEL_IDS], on: { weather: true, clock: true }, dwell: 10, pauseOnTap: true };
export function normCfg(c) {
  const d = DEFAULT_CFG, o = c && typeof c === 'object' ? c : {};
  const order = [...new Set([...(Array.isArray(o.order) ? o.order : []).filter((x) => PANEL_IDS.includes(x)), ...PANEL_IDS])];
  const on = {}; for (const id of PANEL_IDS) on[id] = o.on && typeof o.on[id] === 'boolean' ? o.on[id] : d.on[id];
  const dwell = Math.min(60, Math.max(3, +o.dwell || d.dwell));
  return { v: 1, order, on, dwell, pauseOnTap: o.pauseOnTap !== false };
}
export const activeIds = (cfg) => { const a = cfg.order.filter((id) => cfg.on[id]); return a.length ? a : ['weather']; };

// ------------------------------------------------------------------ small clay drawing kit
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
function clayRect(g, x, y, w, h, r, c0, c1, { shadow = true, shine = 0.42 } = {}) {
  g.save(); if (shadow) { g.shadowColor = 'rgba(54,40,40,0.34)'; g.shadowBlur = h * 0.07; g.shadowOffsetY = h * 0.04; }
  const gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, c0); gr.addColorStop(1, c1); g.fillStyle = gr; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); g.restore();
  g.save(); g.beginPath(); g.roundRect(x, y, w, h, r); g.clip(); const hl = g.createLinearGradient(x, y, x, y + h * 0.55); hl.addColorStop(0, `rgba(255,255,255,${shine})`); hl.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = hl; g.fillRect(x, y, w, h * 0.55);
  const sh = g.createLinearGradient(x, y + h * 0.6, x, y + h); sh.addColorStop(0, 'rgba(60,40,30,0)'); sh.addColorStop(1, 'rgba(60,40,30,0.16)'); g.fillStyle = sh; g.fillRect(x, y + h * 0.6, w, h * 0.4); g.restore();
}
function clayDisc(g, cx, cy, r, c0, c1, opt) { clayRect(g, cx - r, cy - r, r * 2, r * 2, r, c0, c1, opt); }
const CREAM = ['#fffdf8', '#e6dacb'];

function iconClock(g, x, y, s) {
  const cx = x + s * 0.5, cy = y + s * 0.52, r = s * 0.40;
  clayDisc(g, cx, cy, r * 1.07, '#ffb66a', '#e07a30'); clayDisc(g, cx, cy, r * 0.88, CREAM[0], CREAM[1], { shadow: false });
  g.save(); g.fillStyle = '#b58a64'; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.beginPath(); g.arc(cx + Math.sin(a) * r * 0.72, cy - Math.cos(a) * r * 0.72, i % 3 ? s * 0.012 : s * 0.02, 0, 7); g.fill(); }
  g.lineCap = 'round'; g.strokeStyle = '#8a5d3b'; g.lineWidth = s * 0.03; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + r * 0.32, cy - r * 0.2); g.stroke();
  g.lineWidth = s * 0.022; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx - r * 0.1, cy - r * 0.62); g.stroke(); g.fillStyle = '#e07a30'; g.beginPath(); g.arc(cx, cy, s * 0.03, 0, 7); g.fill(); g.restore();
  clayDisc(g, cx - r * 0.78, cy - r * 1.0, s * 0.07, '#ffb66a', '#e07a30'); clayDisc(g, cx + r * 0.78, cy - r * 1.0, s * 0.07, '#ffb66a', '#e07a30');
}
function iconNews(g, x, y, s) {
  g.save(); g.translate(x + s * 0.5, y + s * 0.55); g.rotate(-0.07);
  clayRect(g, -s * 0.4, -s * 0.34, s * 0.8, s * 0.68, s * 0.07, '#fffdf8', '#e3d7c6');
  clayRect(g, -s * 0.32, -s * 0.26, s * 0.64, s * 0.17, s * 0.04, '#6aa0f4', '#3f6fd0', { shine: 0.5 });
  for (let i = 0; i < 4; i++) clayRect(g, -s * 0.32, -s * 0.03 + i * s * 0.1, i % 2 ? s * 0.4 : s * 0.64, s * 0.055, s * 0.027, '#d9cdbb', '#bfb09b', { shadow: false, shine: 0.2 });
  clayRect(g, s * 0.1, -s * 0.03 + s * 0.1, s * 0.22, s * 0.2, s * 0.03, '#ffc88a', '#e8894a', { shadow: false });
  g.restore();
}
function iconCalendar(g, x, y, s, day) {
  const cx = x + s * 0.5, top = y + s * 0.12;
  clayRect(g, cx - s * 0.4, top, s * 0.8, s * 0.76, s * 0.09, '#fffdf8', '#e6dacb');
  g.save(); g.beginPath(); g.roundRect(cx - s * 0.4, top, s * 0.8, s * 0.76, s * 0.09); g.clip(); clayRect(g, cx - s * 0.4, top, s * 0.8, s * 0.22, 0, '#ff8a7a', '#e5584a', { shadow: false, shine: 0.35 }); g.restore();
  clayDisc(g, cx - s * 0.2, top + s * 0.02, s * 0.045, '#fffdf8', '#d9cdbb'); clayDisc(g, cx + s * 0.2, top + s * 0.02, s * 0.045, '#fffdf8', '#d9cdbb');
  g.save(); g.fillStyle = '#b8574c'; g.font = FONT(900, s * 0.38); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.shadowColor = 'rgba(255,255,255,0.8)'; g.shadowOffsetY = 2; g.fillText(String(day), cx, top + s * 0.64); g.restore();
}
function iconTraffic(g, x, y, s) {
  const cx = x + s * 0.5, top = y + s * 0.08;
  clayRect(g, cx - s * 0.2, top, s * 0.4, s * 0.84, s * 0.12, '#6b6578', '#3e3a4a');
  [['#ff8d80', '#d84a3e'], ['#ffe08a', '#e6b02e'], ['#9fe39c', '#4fae52']].forEach((c, i) => clayDisc(g, cx, top + s * 0.16 + i * s * 0.25, s * 0.09, c[0], c[1], { shadow: false, shine: 0.6 }));
}
// ------------------------------------------------------------------ shared layout
function header(g, { title, sub, status, icon }) {
  // compact header (the house and canopy cover the lower half of the card, so the data panels keep their content above ~y 760)
  icon(g, 78, 98, 300);
  puffyText(g, title, 937, 208, 112, { align: 'right', maxW: 480, weight: 800 });
  if (sub) puffyText(g, sub, 934, 300, 58, { align: 'right', maxW: 520, weight: 800 });
  if (status) pill(g, status, 934, sub ? 326 : 250);
}
function pill(g, text, right, py) {
  g.save(); g.font = FONT(800, 36); const tw = g.measureText(text).width, pw = tw + 52, px = right - pw;
  g.beginPath(); g.roundRect(px, py, pw, 56, 28); g.fillStyle = 'rgba(84,82,110,0.34)'; g.fill(); g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.7)'; g.stroke();
  g.fillStyle = '#fffaf2'; g.textBaseline = 'middle'; g.fillText(text, px + 26, py + 29); g.restore();
}
function wrap(g, text, maxW, size, weight, maxLines) {
  g.font = FONT(weight, size); const words = String(text).split(/\s+/), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; let l = lines[maxLines - 1]; while (l && g.measureText(l + '…').width > maxW) l = l.slice(0, -1); lines[maxLines - 1] = l.replace(/[ ,.;:–-]+$/, '') + '…'; }
  return lines;
}
const pad2 = (n) => String(n).padStart(2, '0');
export function zoneParts(tz, now = new Date()) {
  let o = {}; try { new Intl.DateTimeFormat('en-US', { timeZone: tz || undefined, hour: 'numeric', minute: '2-digit', hour12: false, weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' }).formatToParts(now).forEach((p) => { o[p.type] = p.value; }); } catch (e) { o = {}; }
  const h24 = (+o.hour || 0) % 24, m = +o.minute || 0;
  return { h24, m, h12: h24 % 12 || 12, ampm: h24 < 12 ? 'AM' : 'PM', weekday: o.weekday || '', month: o.month || '', day: +o.day || now.getDate(), year: o.year || '', dateKey: `${o.year}-${o.month}-${o.day}` };
}

// ------------------------------------------------------------------ Clock (mini versions of the three App Gate faces)
function miniBead(g, cx, cy, S, p, sleep, op = {}) {
  const AC = ACCENTS[op.accent];
  const R = S / 2, ang = (hh) => (hh % 12) / 12 * Math.PI * 2 - Math.PI / 2;
  g.save(); g.shadowColor = 'rgba(30,20,40,0.45)'; g.shadowBlur = 34; g.shadowOffsetY = 16; const mg = g.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R); mg.addColorStop(0, '#e9e4dc'); mg.addColorStop(0.6, '#a7a29c'); mg.addColorStop(1, '#6f6a67');
  g.fillStyle = mg; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill(); g.restore();
  g.lineWidth = 6; g.strokeStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.arc(cx, cy, R - 3, 0, 7); g.stroke();
  const bed = sleep.bed, wake = sleep.wake, hrs = ((wake - bed) % 24 + 24) % 24 || 24, n = Math.max(2, Math.round(hrs * 3.2)), br = R * 0.84;
  for (let ring = 0; ring < 2; ring++) for (let i = 0; i < n; i++) { const hh = bed + hrs * (i + 0.5 * ring) / n, a = ang(hh), rr = br - ring * R * 0.1, bx = cx + Math.cos(a) * rr, by = cy + Math.sin(a) * rr;
    const gr = g.createRadialGradient(bx - 5, by - 6, 1, bx, by, R * 0.07); gr.addColorStop(0, AC ? '#ffffff' : '#ffd09a'); gr.addColorStop(0.45, AC || '#f28a2e'); gr.addColorStop(1, AC || '#b74f12'); g.fillStyle = gr; g.beginPath(); g.arc(bx, by, R * 0.065, 0, 7); g.fill(); }
  const dr = R * 0.66; const dg = g.createRadialGradient(cx - dr * 0.3, cy - dr * 0.4, 0, cx, cy, dr); dg.addColorStop(0, '#34363c'); dg.addColorStop(1, '#16171b'); g.fillStyle = dg; g.beginPath(); g.arc(cx, cy, dr, 0, 7); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.8)'; for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2, l = i % 5 ? 6 : 14; g.fillRect(cx + Math.cos(a) * (dr - 14) - 1.5, cy + Math.sin(a) * (dr - 14) - 1.5, 3, 3); if (!(i % 5)) { g.beginPath(); g.arc(cx + Math.cos(a) * (dr - 12), cy + Math.sin(a) * (dr - 12), 4, 0, 7); g.fill(); } }
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = FONT(900, R * 0.34); g.fillText(`${p.h12}:${pad2(p.m)}`, cx, cy - R * 0.04); g.font = FONT(800, R * 0.12); g.fillStyle = 'rgba(255,255,255,0.65)'; g.fillText(`${p.ampm} · ${Math.round(hrs * 10) / 10 % 1 ? hrs.toFixed(1) : hrs} HRS`, cx, cy + R * 0.24);
  const na = ang(p.h12 + p.m / 60), tx = cx + Math.cos(na) * (R - 4), ty = cy + Math.sin(na) * (R - 4); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx + Math.cos(na + 2.6) * 22, ty + Math.sin(na + 2.6) * 22); g.lineTo(tx + Math.cos(na - 2.6) * 22, ty + Math.sin(na - 2.6) * 22); g.fill();
}
function miniFlip(g, cx, cy, p, op = {}) {
  if (op.h24) p = { ...p, h12: pad2(p.h24), ampm: '' };
  const cw = p.h12 < 10 ? 170 : 225, mw = 225, ch = 300, gap = 30, total = cw + mw + gap, x0 = cx - total / 2, y0 = cy - ch / 2;
  [[x0, cw, String(p.h12)], [x0 + cw + gap, mw, pad2(p.m)]].forEach(([x, w, t]) => {
    clayRect(g, x, y0, w, ch, 34, '#2c2d31', '#121316', { shine: 0.1 });
    g.save(); g.fillStyle = '#f4efe6'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = FONT(900, 225); g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowOffsetY = 6; g.fillText(t, x + w / 2, y0 + ch / 2 + 6); g.restore();
    g.fillStyle = 'rgba(0,0,0,0.85)'; g.fillRect(x, y0 + ch / 2 - 3, w, 6); g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(x, y0 + ch / 2 + 3, w, 2);
    for (const px of [x + 4, x + w - 4]) { clayRect(g, px - 7, y0 + ch / 2 - 18, 14, 36, 6, '#cfcbc4', '#77736d', { shadow: false }); } });
  g.fillStyle = '#f4efe6'; g.font = FONT(900, 36); g.textAlign = 'right'; g.fillText(p.ampm, x0 + total - 16, y0 + 46);
  g.fillStyle = 'rgba(255,255,255,0.7)'; g.textAlign = 'left'; g.font = FONT(800, 28); g.fillText('TIME —', x0 + 6, y0 + ch + 40);
}
function miniSoft(g, cx, cy, S, p, op = {}) {
  const AC = ACCENTS[op.accent] || '#2f5be0'; if (op.h24) p = { ...p, h12: p.h24, ampm: '' };
  const R = S / 2;
  g.save(); const bg = g.createLinearGradient(0, cy - R - 120, 0, cy + R + 60); bg.addColorStop(0, '#e6f1ff'); bg.addColorStop(1, '#a9c8f6'); g.beginPath(); g.roundRect(cx - R - 150, cy - R - 130, S + 300, S + 200, 56); g.fillStyle = bg; g.fill(); g.restore();
  g.save(); g.shadowColor = 'rgba(80,120,190,0.45)'; g.shadowBlur = 36; g.shadowOffsetY = 16; const fg = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R); fg.addColorStop(0, '#f4f9ff'); fg.addColorStop(1, '#bcd6f8'); g.fillStyle = fg; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill(); g.restore();
  g.save(); g.shadowColor = 'rgba(255,255,255,0.9)'; g.shadowBlur = 20; g.shadowOffsetX = -8; g.shadowOffsetY = -8; g.fillStyle = '#d3e5fb'; g.beginPath(); g.arc(cx, cy, R * 0.82, 0, 7); g.fill(); g.restore();
  g.lineCap = 'round'; g.strokeStyle = AC; const ha = ((p.h12 % 12) + p.m / 60) / 12 * Math.PI * 2, ma = p.m / 60 * Math.PI * 2;
  g.lineWidth = 11; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.sin(ha) * R * 0.45, cy - Math.cos(ha) * R * 0.45); g.stroke(); g.lineWidth = 7; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.sin(ma) * R * 0.68, cy - Math.cos(ma) * R * 0.68); g.stroke();
  g.fillStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.arc(cx, cy, 12, 0, 7); g.fill(); g.stroke();
  g.fillStyle = AC; g.textAlign = 'left'; g.font = FONT(900, 74); g.fillText(String(p.day), cx - R - 120, cy - R - 20); g.font = FONT(800, 30); g.fillText(p.month.toUpperCase(), cx - R - 118, cy - R + 16);
  g.fillStyle = 'rgba(255,255,255,0.95)'; g.textAlign = 'right'; g.font = FONT(300, 84); g.fillText(`${pad2(p.h12)} : ${pad2(p.m)}`, cx + R + 85, cy - R - 20); g.fillStyle = AC; g.font = FONT(900, 32); g.fillText(p.ampm, cx + R + 120, cy - R + 16);
}
const drawClock = (g, d) => {
  const p = zoneParts(d.tz), face = d.face;
  header(g, { title: 'Clock', sub: d.city || 'Local time', icon: iconClock });
  const op = d.opts || {};
  if (isSvgFace(face)) {
    const f = SVG_FACES.find((q) => q.id === face), img = faceImage(d.imgKey, (css) => faceSvg(face, { h24: op.h24, seconds: false, accent: ACCENTS[op.accent] || null, tz: d.tz || undefined, tz2: op.tz2, city: d.city, fontCss: css }));
    const k = Math.min(780 / f.w, 420 / f.h), w = f.w * k, h = f.h * k;
    if (img) { g.save(); g.shadowColor = 'rgba(40,30,60,0.35)'; g.shadowBlur = 30; g.shadowOffsetY = 14; g.drawImage(img, 500 - w / 2, 575 - h / 2, w, h); g.restore(); }
  } else if (face === 'flip') miniFlip(g, 500, 580, p, op); else if (face === 'soft') miniSoft(g, 500, 610, 300, p, op); else miniBead(g, 500, 575, 400, p, d.sleep || { bed: 0.5, wake: 8.5 }, op);
  puffyText(g, p.weekday, 100, 850, 66, { weight: 800, maxW: 400 });
  puffyText(g, `${p.month} ${p.day}, ${p.year}`, 100, 914, 43, { weight: 800, shadow: 0.9, depth: 0.85, maxW: 400 });
};

// ------------------------------------------------------------------ News
const ago = (t) => { if (!t) return ''; const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const drawNews = (g, d) => {
  const items = d.items || [];
  header(g, { title: 'News', sub: d.topics && d.topics.length ? d.topics.slice(0, 3).join(' · ') : (d.source || ''), status: d.status || (items[0] && items[0].t ? ago(items[0].t) : ''), icon: iconNews });
  if (!items.length) { puffyText(g, d.msg || 'News unavailable · retrying', 100, 520, 60, { weight: 800, maxW: 800 }); puffyText(g, 'Live headlines only: nothing is made up', 100, 600, 40, { weight: 800, shadow: 0.9, depth: 0.85, maxW: 800 }); return; }
  let y = 440; const n = Math.min(3, items.length);
  for (let i = 0; i < n; i++) {
    const it = items[i], pre = (d.topics && d.topics.length > 1 && it.topic ? it.topic : (it.source || '')).slice(0, 16); g.font = FONT(900, 24); const pw = pre ? g.measureText(pre.toUpperCase()).width + 14 : 0;
    const lines = wrap(g, it.title, 740 - pw, 40, 800, 2);
    clayDisc(g, 118, y - 12, 12, '#ffc88a', '#e8894a', { shadow: false });
    if (pre) { g.save(); g.font = FONT(900, 24); g.fillStyle = 'rgba(255,224,170,0.95)'; g.fillText(pre.toUpperCase(), 156, y - 3); g.restore(); }
    lines.forEach((l, k) => puffyText(g, l, 156 + (k === 0 ? pw : 0), y + k * 46, 40, { weight: 800, shadow: 0.9, depth: 0.8, maxW: 770 - (k === 0 ? pw : 0) }));
    y += lines.length * 46 + 44;
  }
};

// ------------------------------------------------------------------ Calendar
const whenLabel = (ev, now) => { const t = new Date(ev.t), a = new Date(now), day0 = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dd = Math.round((day0(t) - day0(a)) / 86400000), tm = t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return `${dd === 0 ? 'Today' : dd === 1 ? 'Tomorrow' : t.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} · ${tm}`; };
export function upcomingEvents(events, now = Date.now(), n = 3) {
  return (Array.isArray(events) ? events : []).filter((e) => e && e.t && e.title && Date.parse(e.t) >= now - 30 * 60000).sort((a, b) => Date.parse(a.t) - Date.parse(b.t)).slice(0, n);
}
const drawCalendar = (g, d) => {
  const now = d.now || Date.now(), nd = new Date(now);
  header(g, { title: 'Calendar', sub: nd.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' }), icon: (gg, x, y, s) => iconCalendar(gg, x, y, s, nd.getDate()) });
  const ev = d.events || [];
  if (!ev.length) { puffyText(g, 'Nothing coming up', 100, 540, 78, { weight: 800, maxW: 800 }); puffyText(g, 'Add events in Menu → Card', 100, 630, 43, { weight: 800, shadow: 0.9, depth: 0.85, maxW: 800 }); return; }
  let y = 460;
  ev.forEach((e) => { clayRect(g, 96, y - 40, 10, 96, 5, '#ff9a8a', '#e5584a', { shadow: false });
    const lines = wrap(g, e.title, 740, 48, 800, 1);
    puffyText(g, lines[0], 138, y, 48, { weight: 800, maxW: 760 }); puffyText(g, whenLabel(e, now), 138, y + 50, 36, { weight: 800, shadow: 0.9, depth: 0.85, maxW: 760 }); y += 124; });
};

// ------------------------------------------------------------------ Traffic (live via /api/traffic; honest unavailable if the feed fails)
const fmtDelay = (sec) => { if (sec == null || !Number.isFinite(+sec) || +sec < 30) return ''; const m = Math.round(+sec / 60); return m < 1 ? '<1 min delay' : m === 1 ? '1 min delay' : `${m} min delay`; };
const fmtSpeed = (kph, unit) => { if (!Number.isFinite(+kph)) return ''; const u = unit === 'F' || unit === 'mph' ? 'mph' : 'km/h'; const n = u === 'mph' ? Math.round(+kph * 0.621371) : Math.round(+kph); return `${n} ${u}`; };
const drawTraffic = (g, d) => {
  const ok = d.available === true, items = (d.incidents && d.incidents.items) || [], count = d.incidents && Number.isFinite(+d.incidents.count) ? +d.incidents.count : items.length;
  const flow = d.flow, city = d.city || '';
  let status = '';
  if (ok) status = count ? (count === 1 ? '1 incident' : `${count} incidents`) : 'Live';
  else if (d.loading) status = '';
  else if (d.err) status = 'Unavailable';
  header(g, { title: 'Traffic', sub: city, status, icon: iconTraffic });
  if (d.source) {
    const src = String(d.source); g.save(); g.font = FONT(800, 28); const tw = g.measureText(src).width, pw = tw + 40, px = 100, py = 388;
    g.beginPath(); g.roundRect(px, py, pw, 46, 23); g.fillStyle = 'rgba(84,82,110,0.34)'; g.fill(); g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,0.7)'; g.stroke();
    g.fillStyle = '#fffaf2'; g.textBaseline = 'middle'; g.fillText(src, px + 20, py + 24); g.restore();
  }
  if (!ok) {
    puffyText(g, d.loading ? 'Loading traffic…' : 'Traffic unavailable', 100, 500, 72, { weight: 800, maxW: 820 });
    puffyText(g, d.loading ? 'Fetching live conditions nearby' : (d.reason || 'No live feed right now. Nothing is guessed or faked.'), 100, 600, 40, { weight: 800, shadow: 0.9, depth: 0.85, maxW: 820 });
    return;
  }
  let y = d.source ? 450 : 430;
  if (flow && (flow.currentSpeed != null || flow.freeFlowSpeed != null)) {
    const cur = fmtSpeed(flow.currentSpeed, d.unit), free = fmtSpeed(flow.freeFlowSpeed, d.unit);
    clayRect(g, 96, y, 808, 100, 32, '#fffdf8', '#e6dacb', { shine: 0.5 });
    puffyText(g, flow.roadClosure ? 'Road closed nearby' : (cur ? `Now ${cur}` : 'Flow'), 128, y + 42, 44, { weight: 800, maxW: 500 });
    puffyText(g, free ? `Free-flow ${free}` : '', 128, y + 82, 32, { weight: 800, shadow: 0.9, depth: 0.8, maxW: 500 });
    y += 128;
  }
  if (!items.length) {
    puffyText(g, 'No incidents nearby', 100, y + 40, 56, { weight: 800, maxW: 820 });
    puffyText(g, 'Live report · nothing invented', 100, y + 100, 36, { weight: 800, shadow: 0.9, depth: 0.85, maxW: 820 });
    return;
  }
  const n = Math.min(5, items.length);
  for (let i = 0; i < n && y < 760; i++) {
    const it = items[i], delay = fmtDelay(it.delay);
    const typ = (it.type || 'Incident').slice(0, 28);
    clayDisc(g, 118, y - 8, 12, i === 0 ? '#ff8d80' : '#ffc88a', i === 0 ? '#d84a3e' : '#e8894a', { shadow: false });
    puffyText(g, typ, 156, y, 40, { weight: 800, maxW: 740 });
    const sub = [it.road, delay].filter(Boolean).join(' · ') || 'Nearby';
    puffyText(g, sub, 156, y + 42, 30, { weight: 800, shadow: 0.9, depth: 0.8, maxW: 740 });
    y += 92;
  }
};

// ------------------------------------------------------------------ Social (Bluesky public / signed-in timeline; Reddit; X)
function iconSocial(g, x, y, s) {
  const cx = x + s * 0.5, cy = y + s * 0.5;
  clayRect(g, cx - s * 0.38, cy - s * 0.32, s * 0.6, s * 0.44, s * 0.12, '#8ec5ff', '#3f86e6', { shine: 0.5 });
  g.save(); g.fillStyle = '#3f86e6'; g.beginPath(); g.moveTo(cx - s * 0.24, cy + s * 0.1); g.lineTo(cx - s * 0.3, cy + s * 0.24); g.lineTo(cx - s * 0.1, cy + s * 0.11); g.fill(); g.restore();
  clayRect(g, cx - s * 0.06, cy - s * 0.12, s * 0.46, s * 0.36, s * 0.1, '#fffdf8', '#e6dacb');
  [0, 1, 2].forEach((i) => clayDisc(g, cx + s * 0.06 + i * s * 0.11, cy + s * 0.06, s * 0.03, '#ffc88a', '#e8894a', { shadow: false }));
}
const PROV = { bluesky: 'Bluesky', reddit: 'Reddit', x: 'X' };
const drawSocial = (g, d) => {
  const posts = d.posts || [];
  header(g, { title: 'Social', sub: [PROV[d.provider] || '', d.label || ''].filter(Boolean).join(' · '), status: d.mode === 'public' ? 'Public' : d.mode ? 'Signed in' : '', icon: iconSocial });
  if (!posts.length) { puffyText(g, d.loading ? 'Loading posts…' : 'Social unavailable', 100, 520, 64, { weight: 800, maxW: 820 }); puffyText(g, d.loading ? 'Fetching the live feed' : (d.err || 'Nothing is made up'), 100, 600, 38, { weight: 800, shadow: 0.9, depth: 0.85, maxW: 820 }); return; }
  let y = 450;
  for (let i = 0; i < Math.min(3, posts.length) && y < 760; i++) {
    const p = posts[i]; clayDisc(g, 118, y - 12, 12, '#8ec5ff', '#3f86e6', { shadow: false });
    g.save(); g.font = FONT(900, 26); g.fillStyle = 'rgba(210,232,255,0.98)'; const by = (p.author && (p.author.name || p.author.handle) || '').slice(0, 30); g.fillText(by + (p.t ? ' · ' + ago(p.t) : ''), 156, y - 2); g.restore();
    const lines = wrap(g, p.text || '', 740, 36, 800, 2); lines.forEach((l, k) => puffyText(g, l, 156, y + 44 + k * 42, 36, { weight: 800, shadow: 0.9, depth: 0.8, maxW: 760 }));
    y += 60 + lines.length * 42 + 26;
  }
};
export const RENDER = { clock: drawClock, news: drawNews, calendar: drawCalendar, traffic: drawTraffic, social: drawSocial };
export const layerKey = (id, d) => id + '|' + JSON.stringify(d);
void mk; void clayCloud;

// ------------------------------------------------------------------ rotation controller
/**
 * createCardPanels({ card, ls, getCtx, advisoryOn, onChange })
 *  getCtx() -> { city, tz }; ls: { get(k, d), set(k, v) } (prefixes fi.)
 */
export function createCardPanels({ card, ls, getCtx, advisoryOn = () => false, onChange = () => {}, fetchNews }) {
  let cfg = normCfg(ls.get('cardPanels', null)); let events = ls.get('events', []); if (!Array.isArray(events)) events = [];
  const st = { shown: 'weather', paused: false, since: performance.now(), advHold: false, news: { items: [], topics: [], source: '', at: 0, ok: false, err: '', n: 0, q: '' }, social: { posts: [], at: 0, ok: false, err: '', n: 0, provider: '', label: '', mode: '', url: '' }, traffic: { data: null, at: 0, ok: false, err: '', reason: '', city: '', n: 0 }, log: [] };
  const act = () => activeIds(cfg);
  function dataFor(id) {
    const c = getCtx() || {};
    if (id === 'clock') { const raw = readLS('fi.clockFace', null), sl = readLS('fi.clockSleep', null), opts = clockOpts();
      const p = zoneParts(c.tz), face = FACE_IDS.includes(raw) ? raw : 'bead', k = `${p.h24}:${p.m}`, imgKey = isSvgFace(face) ? `${face}|${JSON.stringify(opts)}|${c.tz || ''}|${c.city || ''}|${k}` : '';
      return { face, tz: c.tz || '', city: c.city || '', sleep: sl && typeof sl.bed === 'number' ? sl : null, opts, k, imgKey, imgReady: imgKey && faceImgs.get(imgKey) && faceImgs.get(imgKey).ready ? 1 : 0 }; }
    if (id === 'news') { const n = st.news, stale = n.items.length && !n.ok; return { items: n.items.slice(0, 3), topics: n.topics || [], source: n.source, status: stale ? 'Cached · retrying' : '', msg: n.err ? 'News unavailable · retrying' : 'Loading headlines…', k: n.items.length ? Math.floor((Date.now() - (n.items[0].t || 0)) / 60000) : 0 }; }
    if (id === 'calendar') { const now = Date.now(); return { events: upcomingEvents(events, now, 3), now: Math.floor(now / 60000) * 60000 }; }
    if (id === 'traffic') {
      const t = st.traffic, inc = t.data && t.data.incidents, flow = t.data && t.data.flow;
      if (t.ok && t.data && t.data.available) return { available: true, city: c.city || t.city || '', unit: c.unit, source: t.data.source || '', incidents: inc || { count: 0, items: [] }, flow: flow || null, k: t.at };
      return { available: false, city: c.city || t.city || '', source: (t.data && t.data.source) || '', loading: !t.n || (!t.err && !t.ok), err: !!t.err, reason: t.reason || '', k: t.n };
    }
    if (id === 'social') { const so = st.social; return { posts: so.posts.slice(0, 3), provider: so.provider || socialCfg().provider, label: so.label, mode: so.ok ? so.mode : '', loading: !so.n, err: so.err, k: so.at + '|' + so.n + '|' + (so.posts[0] ? Math.floor((Date.now() - (so.posts[0].t || 0)) / 60000) : 0) }; }
    return null;
  }
  onFaceImg = () => { if (st.shown === 'clock') render('clock'); };
  function render(id) { if (id === 'weather') return; const d = dataFor(id); card.setPanelLayer(id, layerKey(id, d), (g) => RENDER[id](g, d)); }
  function show(id, { instant = false } = {}) {
    if (id === st.shown && !instant) return; render(id); card.showPanel(id, { instant }); st.shown = id; st.since = performance.now();
    st.log.push(['show', id, Math.round(performance.now())]); if (st.log.length > 80) st.log.shift(); indicator(); onChange(st);
    if (id === 'traffic') scheduleTraffic(); else clearTimeout(trafficTimer);
    if (id === 'social') scheduleSocial(); else clearTimeout(socialTimer);
  }
  function indicator() { const a = act(); card.setIndicator(a.length > 1 ? { n: a.length, i: Math.max(0, a.indexOf(st.shown)), paused: st.paused } : null); }
  function next() { const a = act(); if (a.length < 2) { if (!a.includes(st.shown)) show(a[0]); return; } const i = a.indexOf(st.shown); show(a[(i + 1) % a.length]); }
  function tick() {
    const a = act(), now = performance.now();
    if (!a.includes(st.shown)) { show(a[0]); return; }
    if (st.shown !== 'weather') render(st.shown);   // clock minute / calendar / news age keep fresh
    if (advisoryOn()) { // the advisory flyer outranks the rotation: show Weather and hold while it is up
      if (st.shown !== 'weather') show('weather'); st.advHold = true; st.since = now; return; }
    if (st.advHold) { st.advHold = false; st.since = now; }
    if (st.paused || a.length < 2) { st.since = now; return; }
    if (now - st.since >= cfg.dwell * 1000) next();
  }
  const iv = setInterval(tick, 250);
  // ---- news
  let newsTimer = 0;
  async function loadNews() {
    clearTimeout(newsTimer); let ok = false;
    const nt = newsTopics(), u = newsUrl(nt); if (st.news.q !== u) st.news = { ...st.news, items: [], topics: [], q: u };
    try { const r = await (fetchNews || ((x) => fetch(x, { cache: 'no-store' })))(u); if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json();
      if (!j || !Array.isArray(j.items) || !j.items.length) throw new Error('empty'); st.news = { items: j.items.filter((x) => x && x.title).slice(0, nt.topics.length ? 20 : 5), topics: nt.topics.length ? (j.topics || []).map((t) => t.q) : [], byTopic: j.topics || null, source: j.source || '', at: Date.now(), ok: true, err: '', n: st.news.n + 1, q: u }; ok = true; }
    catch (e) { st.news = { ...st.news, ok: false, err: String(e && e.message || e), n: st.news.n + 1 }; }
    onChange(st);
    if (st.shown === 'news') render('news');
    newsTimer = setTimeout(loadNews, ok ? 10 * 60000 : 60000);
  }
  // no news feed in Cloud House: loadNews() is not started
  // ---- traffic: poll at most every 5 min, and only while the traffic panel is shown
  const TRAFFIC_MS = 5 * 60000;
  let trafficTimer = 0;
  function locForTraffic() {
    const c = getCtx() || {};
    let lat = +c.lat, lon = +c.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      try { const L = JSON.parse(localStorage.getItem('fi.loc') || 'null'); if (L && L.lat != null) { lat = +L.lat; lon = +L.lon; } } catch (e) {}
    }
    return { lat, lon, city: c.city || '' };
  }
  function scheduleTraffic() {
    clearTimeout(trafficTimer);
    if (st.shown !== 'traffic') return;
    const wait = st.traffic.at ? Math.max(0, TRAFFIC_MS - (Date.now() - st.traffic.at)) : 0;
    trafficTimer = setTimeout(loadTraffic, wait);
  }
  async function loadTraffic(opt = {}) {
    clearTimeout(trafficTimer);
    if (st.shown !== 'traffic' && !opt.any) return;
    const { lat, lon, city } = locForTraffic();
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      st.traffic = { ...st.traffic, ok: false, err: 'no location', reason: 'No location yet', city, n: st.traffic.n + 1 };
      render('traffic'); return;
    }
    try {
      const r = await fetch(`/api/traffic?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`, { cache: 'no-store' });
      const j = await r.json().catch(() => null);
      if (!j || j.available !== true) {
        const reason = (j && j.reason) ? String(j.reason) : (r.ok ? 'unavailable' : ('HTTP ' + r.status));
        st.traffic = { data: null, at: Date.now(), ok: false, err: reason, reason: reason === 'missing key' ? 'No traffic key on the server' : (reason === 'invalid coordinates' ? 'Location is not valid' : 'Traffic feed could not be reached'), city, n: st.traffic.n + 1 };
      } else {
        st.traffic = { data: j, at: Date.now(), ok: true, err: '', reason: '', city, n: st.traffic.n + 1 };
      }
    } catch (e) {
      st.traffic = { ...st.traffic, ok: false, err: String(e && e.message || e), reason: 'Traffic feed could not be reached', city, n: st.traffic.n + 1, at: Date.now() };
    }
    if (st.shown === 'traffic') { render('traffic'); scheduleTraffic(); }
  }
  // ---- social: poll at most every 5 min, only while the social panel is shown (or a social tile asks)
  const SOCIAL_MS = 5 * 60000; let socialTimer = 0;
  function scheduleSocial() { clearTimeout(socialTimer); if (st.shown !== 'social') return; const wait = st.social.at && st.social.url === socialUrl() ? Math.max(0, SOCIAL_MS - (Date.now() - st.social.at)) : 0; socialTimer = setTimeout(() => loadSocial(), wait); }
  async function loadSocial({ force = false } = {}) {
    clearTimeout(socialTimer); const cfg = socialCfg(), u = socialUrl(cfg);
    if (!force && st.social.url === u && st.social.ok && Date.now() - st.social.at < 60000) { scheduleSocial(); return st.social; }
    try { let j = null;
      if (cfg.provider === 'reddit' && cfg.source !== 'timeline') j = await redditFromBrowser(cfg.sub); // the user's own connection is far less likely to be blocked than a cloud server
      if (!j) { const r = await fetch(u, { cache: 'no-store', credentials: 'same-origin' }); j = await r.json().catch(() => null);
        if (!r.ok || !j || !Array.isArray(j.posts)) throw new Error(j && j.error ? j.error : 'HTTP ' + r.status); }
      st.social = { posts: j.posts, at: Date.now(), ok: true, err: '', n: st.social.n + 1, provider: j.provider, label: j.label || '', mode: j.mode || '', url: u };
    } catch (e) { st.social = { ...st.social, posts: st.social.url === u ? st.social.posts : [], ok: false, err: String(e && e.message || e).slice(0, 140), n: st.social.n + 1, provider: cfg.provider, url: u, at: Date.now() }; }
    if (st.shown === 'social') render('social'); onChange(st); scheduleSocial(); return st.social;
  }
  async function redditFromBrowser(sub) {
    try { const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 6000); const r = await fetch(`https://www.reddit.com/r/${encodeURIComponent(sub)}/hot.json?limit=12&raw_json=1`, { signal: ctl.signal, credentials: 'omit' }); clearTimeout(to);
      if (!r.ok) return null; const j = await r.json(); const kids = j && j.data && Array.isArray(j.data.children) ? j.data.children : null; if (!kids) return null;
      const posts = kids.map((c) => c && c.data).filter((d) => d && d.title).map((d) => ({ id: 't3_' + d.id, provider: 'reddit', author: { handle: 'u/' + d.author, name: 'r/' + d.subreddit, avatar: null }, text: String(d.title).slice(0, 300), t: d.created_utc ? d.created_utc * 1000 : null, url: 'https://www.reddit.com' + d.permalink, likes: d.score || 0, replies: d.num_comments || 0, reposts: 0, image: null }));
      return { provider: 'reddit', mode: 'public', label: 'r/' + sub, posts };
    } catch (e) { return null; }
  }
  /** traffic refresh for a tile view (respects the 5-minute minimum unless forced) */
  async function refreshTraffic({ force = false } = {}) {
    if (!force && st.traffic.at && Date.now() - st.traffic.at < TRAFFIC_MS) return st.traffic;
    await loadTraffic({ any: true }); onChange(st); return st.traffic;
  }
  // ---- tap to pause
  function toggleTap() { if (!cfg.pauseOnTap) return false; st.paused = !st.paused; st.since = performance.now(); indicator(); onChange(st); return true; }
  function save() { cfg = normCfg(cfg); ls.set('cardPanels', cfg); indicator(); onChange(st); tick(); }
  indicator();
  return {
    st, get cfg() { return cfg; }, get events() { return events; }, show, next, tick, toggleTap, loadNews, loadTraffic, loadSocial, refreshTraffic, render,
    setCfg(patch) { cfg = normCfg({ ...cfg, ...patch, on: { ...cfg.on, ...(patch.on || {}) } }); save(); },
    move(id, dir) { const o = [...cfg.order], i = o.indexOf(id), j = i + dir; if (i < 0 || j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; cfg.order = o; save(); },
    addEvent(title, t) { title = String(title || '').trim().slice(0, 80); if (!title || !t || !Number.isFinite(Date.parse(t))) return false; events = [...events, { id: Math.random().toString(36).slice(2, 9), title, t }].sort((a, b) => Date.parse(a.t) - Date.parse(b.t)).slice(0, 100); ls.set('events', events); if (st.shown === 'calendar') render('calendar'); onChange(st); return true; },
    removeEvent(id) { events = events.filter((e) => e.id !== id); ls.set('events', events); if (st.shown === 'calendar') render('calendar'); onChange(st); },
    destroy() { clearInterval(iv); clearTimeout(newsTimer); clearTimeout(trafficTimer); clearTimeout(socialTimer); },
  };
}

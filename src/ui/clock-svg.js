// Six more Clock faces in the same tactile / 3D family as the user's three refs (Bead Ring, Flip, Soft Blue).
// Every face here is one self-contained SVG string, so the SAME art renders live in the DOM (Clock app, card-clock picker thumbnails)
// and on the 3D glass card (drawn into the card canvas as an image). No external assets; textures are SVG turbulence.
//  neo    Neumorphic Light: soft off-white slab, debossed digits, seconds groove with an accent knob
//  marble Marble Minimal: white veined marble dial, brushed-brass rim, slim hands, embossed date window
//  nixie  Retro Nixie: walnut plinth, glass tubes with glowing orange cathode digits and honeycomb mesh
//  arc    Bead Arc: 24-hour arc of glossy beads (lit up to now), sun/moon rider, digital time underneath
//  brutal Brutalist: poured-concrete slab, huge stacked numerals, hard offset shadow, accent seconds block
//  world  World Clock: two neumorphic dials, here vs a second zone (default UTC), day/night tint by each zone's own hour
export const SVG_FACES = [
  { id: 'neo', name: 'Neumorphic', w: 320, h: 320 },
  { id: 'marble', name: 'Marble', w: 320, h: 320 },
  { id: 'nixie', name: 'Nixie', w: 360, h: 220 },
  { id: 'arc', name: 'Bead Arc', w: 320, h: 280 },
  { id: 'brutal', name: 'Brutalist', w: 320, h: 320 },
  { id: 'world', name: 'World', w: 360, h: 230 },
];
export const ACCENTS = { auto: null, ember: '#ff8a2a', cobalt: '#2e62e6', mint: '#22b38f', rose: '#ec4f7c', gold: '#c9982f', violet: '#8b5cf6' };
export const ZONES = ['UTC', 'America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'America/Sao_Paulo', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Africa/Lagos', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland', 'Pacific/Honolulu'];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const pad = (n) => String(n).padStart(2, '0');
const x = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);

/** wall-clock parts (with weekday) in a zone; falls back to the device zone */
export function partsIn(tz, d = new Date()) {
  const opt = { hour12: false, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short' };
  let p; try { p = new Intl.DateTimeFormat('en-US', { ...opt, timeZone: tz || undefined }).formatToParts(d); } catch (e) { p = new Intl.DateTimeFormat('en-US', opt).formatToParts(d); }
  const g = (t) => (p.find((q) => q.type === t) || {}).value || '';
  const h = (+g('hour') || 0) % 24;
  return { h, m: +g('minute') || 0, s: +g('second') || 0, day: +g('day') || 1, month: (+g('month') || 1) - 1, wd: g('weekday').toUpperCase(), h12: h % 12 || 12, ampm: h < 12 ? 'AM' : 'PM' };
}
export const zoneLabel = (tz) => !tz ? 'Local' : tz === 'UTC' ? 'UTC' : tz.split('/').pop().replace(/_/g, ' ');
function offsetH(tzA, tzB, d = new Date()) { // hours B is ahead of A
  const a = partsIn(tzA, d), b = partsIn(tzB, d); let diff = (b.h * 60 + b.m) - (a.h * 60 + a.m); const dd = b.day - a.day; if (dd > 1 || dd < -1) diff += (dd > 0 ? -1 : 1) * 1440; else diff += dd * 1440;
  return Math.round(diff / 15) / 4;
}
const hourStr = (p, o) => o.h24 ? pad(p.h) : String(p.h12);
const rot = (deg, cx, cy) => `rotate(${deg.toFixed(2)} ${cx} ${cy})`;
const FONT = 'Nunito,&quot;SF Pro Rounded&quot;,ui-rounded,system-ui,sans-serif';
const MONO = 'ui-monospace,Menlo,Consolas,monospace';

// ---------------------------------------------------------------- faces
function neo(p, o, u) {
  const ac = o.accent || '#5b7cfa', base = '#e6ebf2', hh = hourStr(p, o), t = `${hh}:${pad(p.m)}`;
  const big = o.seconds ? 92 : 104, sx = 60 + (p.s / 59) * 200;
  return `<defs>
    <linearGradient id="nb${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f3f6fa"/><stop offset="1" stop-color="#d9e0ea"/></linearGradient>
    <filter id="nr${u}" x="-60%" y="-60%" width="220%" height="220%"><feDropShadow dx="-7" dy="-7" stdDeviation="7" flood-color="#ffffff" flood-opacity=".95"/><feDropShadow dx="8" dy="9" stdDeviation="9" flood-color="#a3b1c6" flood-opacity=".75"/></filter>
    <filter id="nq${u}" x="-300%" y="-300%" width="700%" height="700%"><feDropShadow dx="-3" dy="-3" stdDeviation="3" flood-color="#ffffff" flood-opacity=".95"/><feDropShadow dx="4" dy="5" stdDeviation="4" flood-color="#8d9bb3" flood-opacity=".7"/></filter>
    <filter id="ni${u}" x="-10%" y="-10%" width="120%" height="120%"><feOffset dx="2.5" dy="2.5"/><feGaussianBlur stdDeviation="2"/><feComposite operator="out" in="SourceGraphic"/><feComponentTransfer><feFuncA type="linear" slope=".55"/></feComponentTransfer><feFlood flood-color="#8d9bb3"/><feComposite operator="in" in2="SourceAlpha"/><feComposite operator="over" in2="SourceGraphic"/></filter>
    <linearGradient id="nt${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d3dbe6"/><stop offset="1" stop-color="#eef2f7"/></linearGradient>
    <radialGradient id="nk${u}" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset=".35" stop-color="${ac}"/><stop offset="1" stop-color="${ac}" stop-opacity=".85"/></radialGradient>
  </defs>
  <rect width="320" height="320" rx="36" fill="${base}"/>
  <rect x="26" y="34" width="268" height="252" rx="40" fill="url(#nb${u})" filter="url(#nr${u})"/>
  <text x="160" y="84" text-anchor="middle" font-family="${MONO}" font-size="13" font-weight="800" letter-spacing="3" fill="#8a97ad">${x(p.wd)} · ${MONTHS[p.month]} ${p.day}</text>
  <g font-family="${FONT}" font-weight="800" font-size="${hh.length > 1 ? big - 8 : big}" text-anchor="middle" letter-spacing="-4">
    <text x="162" y="${o.seconds ? 178.5 : 190.5}" fill="#ffffff">${t}</text>
    <text x="158" y="${o.seconds ? 174.5 : 186.5}" fill="#8e9bb2">${t}</text>
    <text x="160" y="${o.seconds ? 176.5 : 188.5}" fill="url(#nt${u})">${t}</text>
  </g>
  ${o.h24 ? '' : `<text x="252" y="${o.seconds ? 112 : 112}" text-anchor="end" font-family="${FONT}" font-size="16" font-weight="900" fill="${ac}">${p.ampm}</text>`}
  ${o.seconds ? `<rect x="52" y="220" width="216" height="20" rx="10" fill="${base}" filter="url(#ni${u})"/>
  <rect x="58" y="226" width="${Math.max(8, sx - 58).toFixed(1)}" height="8" rx="4" fill="${ac}" opacity=".35"/>
  <circle cx="${sx.toFixed(1)}" cy="230" r="13" fill="url(#nk${u})" filter="url(#nq${u})"/>
  <text x="160" y="268" text-anchor="middle" font-family="${MONO}" font-size="12" font-weight="800" fill="#8a97ad" letter-spacing="2">${pad(p.s)} SEC</text>` : `<circle cx="160" cy="246" r="9" fill="url(#nk${u})" filter="url(#nq${u})"/>`}`;
}
function marble(p, o, u) {
  const ac = o.accent || '#c0392b', C = 160, R = 132;
  const ticks = [...Array(60)].map((_, i) => { const a = i * 6, big = i % 5 === 0; if (i === 15 && true) return ''; return `<rect x="${C - (big ? 2.2 : 0.7)}" y="${C - R + 12}" width="${big ? 4.4 : 1.4}" height="${big ? (i % 15 === 0 ? 22 : 15) : 6}" rx="1" fill="#2b2622" opacity="${big ? .85 : .45}" transform="${rot(a, C, C)}"/>`; }).join('');
  const ha = (p.h % 12 + p.m / 60) * 30, ma = (p.m + p.s / 60) * 6, sa = p.s * 6;
  return `<defs>
    <filter id="mv${u}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.008 0.022" numOctaves="5" seed="7"/><feColorMatrix type="matrix" values="0 0 0 0 0.42  0 0 0 0 0.40  0 0 0 0 0.38  -2.8 0 0 0 1.55"/></filter>
    <radialGradient id="mw${u}" cx="38%" cy="32%" r="80%"><stop offset="0" stop-color="#ffffff"/><stop offset=".7" stop-color="#f1eee9"/><stop offset="1" stop-color="#d9d3ca"/></radialGradient>
    <linearGradient id="mb${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbe7b0"/><stop offset=".35" stop-color="#b98a3c"/><stop offset=".6" stop-color="#f3d58e"/><stop offset="1" stop-color="#7a5622"/></linearGradient>
    <filter id="ms${u}" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="1.5" dy="3" stdDeviation="2" flood-color="#3b2a12" flood-opacity=".45"/></filter>
    <clipPath id="mc${u}"><circle cx="${C}" cy="${C}" r="${R}"/></clipPath>
  </defs>
  <rect width="320" height="320" rx="36" fill="#ece7e0"/>
  <circle cx="${C + 3}" cy="${C + 8}" r="${R + 14}" fill="#5a4630" opacity=".28"/>
  <circle cx="${C}" cy="${C}" r="${R + 12}" fill="url(#mb${u})"/>
  <circle cx="${C}" cy="${C}" r="${R + 3}" fill="none" stroke="#6b4b1d" stroke-opacity=".5" stroke-width="1.5"/>
  <circle cx="${C}" cy="${C}" r="${R}" fill="url(#mw${u})"/>
  <rect width="320" height="320" clip-path="url(#mc${u})" filter="url(#mv${u})" opacity=".55"/>
  ${ticks}
  <rect x="${C + R - 52}" y="${C - 14}" width="34" height="28" rx="5" fill="#f8f5f0" stroke="#b9ad9b" stroke-width="1.2"/>
  <text x="${C + R - 35}" y="${C + 7}" text-anchor="middle" font-family="${FONT}" font-size="17" font-weight="800" fill="#3a332c">${p.day}</text>
  <text x="${C}" y="${C + 56}" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="900" letter-spacing="4" fill="#8b7f70">${o.h24 ? pad(p.h) + ':' + pad(p.m) : p.ampm}</text>
  <g filter="url(#ms${u})">
    <path d="M${C - 5} ${C + 14} L${C - 2.2} ${C - 70} L${C + 2.2} ${C - 70} L${C + 5} ${C + 14} Z" fill="#2b2622" transform="${rot(ha, C, C)}"/>
    <path d="M${C - 3.6} ${C + 18} L${C - 1.4} ${C - 108} L${C + 1.4} ${C - 108} L${C + 3.6} ${C + 18} Z" fill="#2b2622" transform="${rot(ma, C, C)}"/>
    ${o.seconds ? `<g transform="${rot(sa, C, C)}"><line x1="${C}" y1="${C + 26}" x2="${C}" y2="${C - 116}" stroke="${ac}" stroke-width="1.6" stroke-linecap="round"/><circle cx="${C}" cy="${C + 22}" r="4" fill="${ac}"/></g>` : ''}
    <circle cx="${C}" cy="${C}" r="7" fill="url(#mb${u})" stroke="#6b4b1d" stroke-width="1"/>
  </g>`;
}
function nixie(p, o, u) {
  const digits = (hourStr(p, o).padStart(2, '0') + pad(p.m) + (o.seconds ? pad(p.s) : '')).split('');
  if (!o.h24 && p.h12 < 10) digits[0] = '';
  const n = digits.length, tw = n === 6 ? 44 : 60, gap = n === 6 ? 6 : 10, groups = n / 2, colon = 18;
  const total = n * tw + (n - groups) * gap + (groups - 1) * colon, x0 = (360 - total) / 2, glow = o.accent || '#ff8c2b';
  let cx = x0, tubes = '';
  digits.forEach((d, i) => {
    tubes += `<g transform="translate(${cx.toFixed(1)} 34)">
      <rect x="0" y="0" width="${tw}" height="122" rx="${tw / 2}" fill="url(#ng${u})" stroke="#ffffff" stroke-opacity=".35" stroke-width="1.2"/>
      <rect x="3" y="6" width="${tw - 6}" height="110" rx="${(tw - 6) / 2}" fill="url(#nhex${u})" opacity=".55"/>
      <text x="${tw / 2}" y="94" text-anchor="middle" font-family="${FONT}" font-size="${n === 6 ? 62 : 78}" font-weight="300" fill="#ff8c2b" opacity=".08">8</text>
      ${d === '' ? '' : `<text x="${tw / 2}" y="94" text-anchor="middle" font-family="${FONT}" font-size="${n === 6 ? 62 : 78}" font-weight="400" fill="${glow}" filter="url(#nglow${u})">${d}</text>
      <text x="${tw / 2}" y="94" text-anchor="middle" font-family="${FONT}" font-size="${n === 6 ? 62 : 78}" font-weight="400" fill="#ffe7c2" opacity=".9">${d}</text>`}
      <path d="M${tw * 0.22} 14 Q${tw * 0.18} 60 ${tw * 0.24} 104" stroke="#fff" stroke-opacity=".35" stroke-width="3" fill="none" stroke-linecap="round"/>
      <rect x="${tw * 0.12}" y="116" width="${tw * 0.76}" height="12" rx="3" fill="url(#nc${u})"/></g>`;
    cx += tw;
    if (i % 2 === 1 && i < n - 1) { tubes += `<circle cx="${cx + colon / 2}" cy="78" r="3.6" fill="${glow}" filter="url(#nglow${u})"/><circle cx="${cx + colon / 2}" cy="112" r="3.6" fill="${glow}" filter="url(#nglow${u})"/>`; cx += colon; }
    else if (i < n - 1) cx += gap;
  });
  return `<defs>
    <filter id="nw${u}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.004 0.12" numOctaves="3" seed="3"/><feColorMatrix type="matrix" values="0 0 0 0 0.10  0 0 0 0 0.05  0 0 0 0 0.02  0 0 0 -1.1 .9"/></filter>
    <linearGradient id="nwd${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a4a2a"/><stop offset="1" stop-color="#3d2212"/></linearGradient>
    <linearGradient id="ng${u}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2a2f36" stop-opacity=".85"/><stop offset=".3" stop-color="#11141a" stop-opacity=".7"/><stop offset=".75" stop-color="#0c0e12" stop-opacity=".75"/><stop offset="1" stop-color="#3a414b" stop-opacity=".85"/></linearGradient>
    <pattern id="nhex${u}" width="7" height="12" patternUnits="userSpaceOnUse"><path d="M3.5 0 L7 2 L7 6 L3.5 8 L0 6 L0 2 Z M3.5 8 L3.5 12" stroke="#9aa3ad" stroke-width=".5" fill="none"/></pattern>
    <linearGradient id="nc${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9dde2"/><stop offset=".5" stop-color="#7d838b"/><stop offset="1" stop-color="#3b3f45"/></linearGradient>
    <filter id="nglow${u}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="4.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <rect width="360" height="220" rx="30" fill="#17110d"/>
  <rect x="10" y="150" width="340" height="56" rx="18" fill="url(#nwd${u})"/>
  <rect x="10" y="150" width="340" height="56" rx="18" filter="url(#nw${u})"/>
  <rect x="10" y="150" width="340" height="6" rx="3" fill="#fff" opacity=".12"/>
  ${tubes}
  <text x="180" y="194" text-anchor="middle" font-family="${MONO}" font-size="11" font-weight="800" letter-spacing="3" fill="#f3c9a0" opacity=".75">${o.h24 ? '24H' : p.ampm} · ${x(p.wd)} ${MONTHS[p.month]} ${p.day}</text>`;
}
function arc(p, o, u) {
  const C = 160, CY = 176, R = 128, N = 48, cur = (p.h * 60 + p.m) / 30; // beads every 30 min, 0h at left, 24h at right
  const pos = (k) => { const a = Math.PI - (k / N) * Math.PI; return [C + Math.cos(a) * R, CY - Math.sin(a) * R]; };
  const ac = o.accent; let beads = '';
  for (let k = 0; k <= N; k++) { const [bx, by] = pos(k), lit = k <= cur, am = k < N / 2; const fill = lit ? (ac ? `url(#ba${u})` : am ? `url(#bw${u})` : `url(#bn${u})`) : `url(#bd${u})`; const r = k % 6 === 0 ? 8.6 : 7;
    beads += `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="${r}" fill="${fill}"/><ellipse cx="${(bx - r * 0.33).toFixed(1)}" cy="${(by - r * 0.4).toFixed(1)}" rx="${(r * 0.36).toFixed(1)}" ry="${(r * 0.22).toFixed(1)}" fill="#fff" opacity="${lit ? .85 : .35}"/>`; }
  const [rx, ry] = pos(Math.min(N, cur)), day = p.h >= 6 && p.h < 18;
  const rider = day ? `<circle r="15" fill="#ffd36b"/><circle r="15" fill="none" stroke="#fff3c4" stroke-width="2"/>${[...Array(8)].map((_, i) => `<line x1="0" y1="-20" x2="0" y2="-25" stroke="#ffd36b" stroke-width="3" stroke-linecap="round" transform="rotate(${i * 45})"/>`).join('')}` : `<circle r="14" fill="#e8ecf8"/><circle cx="6" cy="-4" r="12" fill="#1c2235"/>`;
  const labels = [[0, '0'], [12, '6'], [24, '12'], [36, '18'], [48, '24']].map(([k, t]) => { const a = Math.PI - (k / N) * Math.PI; return `<text x="${(C + Math.cos(a) * (R - 26)).toFixed(1)}" y="${(CY - Math.sin(a) * (R - 26) + 4).toFixed(1)}" text-anchor="middle" font-family="${MONO}" font-size="10" font-weight="800" fill="#a99fc4">${t}</text>`; }).join('');
  return `<defs>
    <radialGradient id="bg${u}" cx="50%" cy="20%" r="90%"><stop offset="0" stop-color="#3a3354"/><stop offset="1" stop-color="#14111f"/></radialGradient>
    <radialGradient id="bw${u}" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#ffd08a"/><stop offset=".4" stop-color="#ff9a2e"/><stop offset="1" stop-color="#b54a08"/></radialGradient>
    <radialGradient id="bn${u}" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#c9d4ff"/><stop offset=".4" stop-color="#6c7cf0"/><stop offset="1" stop-color="#2b2f86"/></radialGradient>
    <radialGradient id="ba${u}" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#ffffff"/><stop offset=".35" stop-color="${ac || '#fff'}"/><stop offset="1" stop-color="${ac || '#fff'}"/></radialGradient>
    <radialGradient id="bd${u}" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#5b5670"/><stop offset="1" stop-color="#211d2e"/></radialGradient>
    <filter id="bs${u}" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0.8" dy="2" stdDeviation="1.4" flood-color="#000" flood-opacity=".6"/></filter>
    <filter id="bglow${u}" x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation="5"/></filter>
  </defs>
  <rect width="320" height="280" rx="34" fill="url(#bg${u})"/>
  <path d="M${C - R} ${CY} A${R} ${R} 0 0 1 ${C + R} ${CY}" fill="none" stroke="#0c0a14" stroke-width="26" stroke-linecap="round" opacity=".55"/>
  <g filter="url(#bs${u})">${beads}</g>${labels}
  <g transform="translate(${rx.toFixed(1)} ${ry.toFixed(1)})"><circle r="22" fill="${day ? '#ffcf5a' : '#9fb0ff'}" opacity=".45" filter="url(#bglow${u})"/>${rider}</g>
  <text x="${C}" y="${CY - 10}" text-anchor="middle" font-family="${FONT}" font-size="54" font-weight="800" fill="#fff" letter-spacing="-1">${hourStr(p, o)}:${pad(p.m)}${o.seconds ? `<tspan font-size="22" fill="#cfc6ea" dx="4">${pad(p.s)}</tspan>` : ''}</text>
  <text x="${C}" y="${CY + 22}" text-anchor="middle" font-family="${MONO}" font-size="12" font-weight="800" letter-spacing="3" fill="#cfc6ea">${o.h24 ? '' : p.ampm + ' · '}${x(p.wd)} ${MONTHS[p.month]} ${p.day}</text>
  <text x="${C}" y="${CY + 62}" text-anchor="middle" font-family="${MONO}" font-size="10" font-weight="800" letter-spacing="2" fill="#8a80a8">${Math.round(cur / N * 100)}% OF THE DAY</text>`;
}
function brutal(p, o, u) {
  const ac = o.accent || '#ff5a1f';
  return `<defs>
    <filter id="cc${u}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" seed="11"/><feColorMatrix type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.35  0 0 0 0 0.34  0 0 0 -1.3 1.05"/></filter>
    <filter id="cp${u}" x="0" y="0" width="100%" height="100%"><feTurbulence type="turbulence" baseFrequency="0.035" numOctaves="2" seed="4"/><feColorMatrix type="matrix" values="0 0 0 0 0.2  0 0 0 0 0.2  0 0 0 0 0.2  0 0 0 -3 1.1"/></filter>
    <linearGradient id="cg${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9c7c2"/><stop offset="1" stop-color="#a9a6a0"/></linearGradient>
  </defs>
  <rect width="320" height="320" fill="#2a2928"/>
  <rect x="34" y="34" width="266" height="266" fill="#111"/>
  <rect x="20" y="20" width="266" height="266" fill="url(#cg${u})"/>
  <rect x="20" y="20" width="266" height="266" filter="url(#cc${u})" opacity=".55"/>
  <rect x="20" y="20" width="266" height="266" filter="url(#cp${u})" opacity=".18"/>
  <circle cx="36" cy="36" r="4" fill="#77746e"/><circle cx="270" cy="36" r="4" fill="#77746e"/><circle cx="36" cy="270" r="4" fill="#77746e"/><circle cx="270" cy="270" r="4" fill="#77746e"/>
  <g font-family="Impact,'Arial Black',${FONT}" font-weight="900" fill="#1b1b1b" letter-spacing="-6">
    <text x="34" y="150" font-size="132">${hourStr(p, o).padStart(2, '0')}</text>
    <text x="270" y="266" font-size="132" text-anchor="end">${pad(p.m)}</text>
  </g>
  <text x="38" y="186" font-family="${MONO}" font-size="12" font-weight="900" letter-spacing="2" fill="#1b1b1b">${x(p.wd)}/${MONTHS[p.month]}/${pad(p.day)}</text>
  ${o.h24 ? '' : `<text x="38" y="206" font-family="${MONO}" font-size="12" font-weight="900" letter-spacing="2" fill="#1b1b1b">${p.ampm}</text>`}
  <rect x="200" y="46" width="70" height="70" fill="${ac}"/><rect x="206" y="52" width="70" height="70" fill="none" stroke="#1b1b1b" stroke-width="3"/>
  <text x="235" y="${o.seconds ? 96 : 92}" text-anchor="middle" font-family="${MONO}" font-size="${o.seconds ? 30 : 13}" font-weight="900" fill="#1b1b1b">${o.seconds ? pad(p.s) : 'TIME'}</text>
  ${o.seconds ? `<rect x="20" y="290" width="${(266 * p.s / 59).toFixed(1)}" height="6" fill="${ac}"/>` : ''}`;
}
function dial(cx, cy, r, p, o, u, k, label, sub) {
  const day = p.h >= 6 && p.h < 18, ink = day ? '#3b4a66' : '#e9eefc', ac = o.accent || (day ? '#ff8a2a' : '#8fa6ff');
  const ha = (p.h % 12 + p.m / 60) * 30, ma = (p.m + p.s / 60) * 6;
  const ticks = [...Array(12)].map((_, i) => `<circle cx="${cx}" cy="${cy - r + 14}" r="${i % 3 ? 1.8 : 3}" fill="${ink}" opacity=".6" transform="${rot(i * 30, cx, cy)}"/>`).join('');
  return `<circle cx="${cx}" cy="${cy}" r="${r + 10}" fill="url(#wr${u})" filter="url(#wo${u})"/>
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${day ? 'wd' : 'wn'}${u})"/>
  <circle cx="${cx}" cy="${cy}" r="${r - 1}" fill="none" stroke="#000" stroke-opacity=".12" stroke-width="2"/>${ticks}
  <text x="${cx}" y="${cy + r * 0.48}" text-anchor="middle" font-family="${MONO}" font-size="10" font-weight="800" fill="${ink}" opacity=".75">${o.h24 ? pad(p.h) + ':' + pad(p.m) : p.ampm}</text>
  <g stroke-linecap="round"><line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - r * 0.48}" stroke="${ink}" stroke-width="5" transform="${rot(ha, cx, cy)}"/>
  <line x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - r * 0.74}" stroke="${ink}" stroke-width="3" transform="${rot(ma, cx, cy)}"/>
  ${o.seconds ? `<line x1="${cx}" y1="${cy + 10}" x2="${cx}" y2="${cy - r * 0.8}" stroke="${ac}" stroke-width="1.5" transform="${rot(p.s * 6, cx, cy)}"/>` : ''}</g>
  <circle cx="${cx}" cy="${cy}" r="5" fill="${ac}"/>
  <text x="${cx}" y="${cy + r + 34}" text-anchor="middle" font-family="${FONT}" font-size="15" font-weight="900" fill="#3b4a66">${x(label)}</text>
  <text x="${cx}" y="${cy + r + 50}" text-anchor="middle" font-family="${MONO}" font-size="10" font-weight="800" fill="#7d8aa5">${x(sub)}</text>`;
}
function world(p, o, u) {
  const tzA = o.tz || undefined, tzB = o.tz2 || 'UTC', pb = partsIn(tzB, o.now), off = offsetH(tzA, tzB, o.now);
  const offS = off === 0 ? 'same time' : `${off > 0 ? '+' : '−'}${Math.abs(off)}h`;
  return `<defs>
    <linearGradient id="wr${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#cfd8e6"/></linearGradient>
    <radialGradient id="wd${u}" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="#fdfdff"/><stop offset="1" stop-color="#dfe7f3"/></radialGradient>
    <radialGradient id="wn${u}" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="#34406a"/><stop offset="1" stop-color="#151b33"/></radialGradient>
    <filter id="wo${u}" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="-5" dy="-5" stdDeviation="5" flood-color="#fff" flood-opacity=".95"/><feDropShadow dx="6" dy="7" stdDeviation="7" flood-color="#9eabc2" flood-opacity=".8"/></filter>
  </defs>
  <rect width="360" height="230" rx="34" fill="#e7ecf3"/>
  ${dial(92, 96, 62, p, o, u, 'a', o.city || zoneLabel(tzA), `${p.wd} ${o.h24 ? '' : ''}${hourStr(p, o)}:${pad(p.m)}`)}
  ${dial(268, 96, 62, pb, o, u, 'b', zoneLabel(tzB), `${pb.wd} ${hourStr(pb, o)}:${pad(pb.m)} · ${offS}`)}`;
}
const MAKE = { neo, marble, nixie, arc, brutal, world };
let U = 0;
/** full SVG markup for a face; opts { h24, seconds, accent, tz, tz2, city, now, fontCss } */
export function faceSvg(id, opts = {}) {
  const f = SVG_FACES.find((q) => q.id === id) || SVG_FACES[0], o = { h24: false, seconds: true, ...opts }, p = partsIn(o.tz, o.now || new Date()), u = 'k' + (++U);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${f.w}" height="${f.h}" viewBox="0 0 ${f.w} ${f.h}" data-face="${f.id}">${o.fontCss ? `<style>${o.fontCss}</style>` : ''}${MAKE[f.id](p, o, u)}</svg>`;
}
export const isSvgFace = (id) => SVG_FACES.some((q) => q.id === id);

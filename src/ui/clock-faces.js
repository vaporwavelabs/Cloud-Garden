// Three selectable Clock faces for the App Gate clock slot and its pop-out tab.
//  bead: 'Bead Ring' sleep watch (marble dial, glossy orange beads from the moon/bedtime button clockwise to the bell/alarm button; hours = arc length)
//  flip: 'Flip' black flip-card clock (hours, minutes, seconds; flips animate every second)
//  soft: 'Soft Blue' neumorphic face (no numerals, royal-blue hands, date on top, pale digital time at the bottom)
// mountClockFace(host, id, { tz, sleep:{bed,wake}, onSleep }) -> { destroy(), setTz(tz), setSleep(s) }
import { SVG_FACES, faceSvg, isSvgFace, ACCENTS, ZONES, zoneLabel } from './clock-svg.js';
export { ACCENTS, ZONES, zoneLabel };
// 3 faces from the user's refs + 6 more SVG faces (clock-svg.js) in the same tactile family
export const FACES = [{ id: 'bead', name: 'Bead Ring' }, { id: 'flip', name: 'Flip' }, { id: 'soft', name: 'Soft Blue' }, ...SVG_FACES.map((f) => ({ id: f.id, name: f.name }))];
export const FACE_IDS = FACES.map((f) => f.id);
// display options shared by every face: 12/24 h, seconds on/off, accent colour (null = the face's own colour). Stored in fi.clockOpts.
export const DEFAULT_OPTS = { h24: false, seconds: true, accent: 'auto', tz2: 'UTC' };
export function normOpts(o) { o = o && typeof o === 'object' ? o : {}; return { h24: o.h24 === true, seconds: o.seconds !== false, accent: Object.prototype.hasOwnProperty.call(ACCENTS, o.accent) ? o.accent : 'auto', tz2: ZONES.includes(o.tz2) ? o.tz2 : 'UTC' }; }
export const accentHex = (o) => ACCENTS[normOpts(o).accent] || null;
export const DEFAULT_SLEEP = { bed: 0.5, wake: 8.5 };   // 12:30 -> 8:30 on the 12-hour dial = 8 h

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** wall-clock parts in a timezone (falls back to the device zone) */
export function nowParts(tz, d = new Date()) {
  let p; try { p = new Intl.DateTimeFormat('en-US', { timeZone: tz || undefined, hour12: false, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(d); }
  catch (e) { p = new Intl.DateTimeFormat('en-US', { hour12: false, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(d); }
  const g = (t) => +((p.find((x) => x.type === t) || {}).value || 0);
  const h = g('hour') % 24; return { h, m: g('minute'), s: g('second'), day: g('day'), month: g('month') - 1, h12: h % 12 || 12, ampm: h < 12 ? 'AM' : 'PM' };
}
export const sleepHours = (s) => { const d = ((s.wake - s.bed) % 12 + 12) % 12; return d === 0 ? 12 : d; };
const fmtH = (h) => (Math.round(h * 4) / 4).toString().replace(/\.25$/, '¼').replace(/\.5$/, '½').replace(/\.75$/, '¾');

const CSS = `
.cf{position:relative;flex:1;min-height:0;overflow:hidden;border-radius:14px;display:flex;align-items:center;justify-content:center}
.cf-stage{position:absolute;left:50%;top:50%;transform-origin:50% 50%}
.cf-bead{background:radial-gradient(120% 90% at 30% 20%,#3a2c24 0%,#1d1612 55%,#120d0a 100%)}
.cf-bead svg{display:block}
.cf-bead .knob{cursor:grab;touch-action:none}
.cf-flip{background:radial-gradient(130% 100% at 30% 10%,#2b2b2e 0%,#151517 60%,#0c0c0d 100%)}
.cf-flip .tex,.cf-bead .tex{position:absolute;inset:0;opacity:.35;mix-blend-mode:overlay;pointer-events:none}
.ff-wrap{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:10px;font-family:Nunito,"SF Pro Rounded",ui-rounded,system-ui,sans-serif}
.ff-label{color:#c9c6cf;font:800 11px/1 ui-monospace,Menlo,monospace;letter-spacing:.22em;writing-mode:vertical-rl;transform:rotate(180deg);display:flex;align-items:center;gap:8px}
.ff-label i{display:block;width:1.5px;height:26px;background:#c9c6cf;border-radius:2px}
.ff-house{position:relative;display:flex;align-items:center;gap:0;padding:12px 10px;border-radius:16px;background:linear-gradient(#141416,#050506);box-shadow:inset 0 1px 0 rgba(255,255,255,.08),0 10px 24px rgba(0,0,0,.6),0 0 0 1px #000}
.ff-card{position:relative;width:92px;height:100px;perspective:320px;font-weight:900;color:#fff;font-size:64px;line-height:100px;text-align:center;letter-spacing:-.03em}
.ff-card.one{width:70px}
.ff-half{position:absolute;left:0;right:0;height:50%;overflow:hidden;background:linear-gradient(#202023,#111113);backface-visibility:hidden}
.ff-half span{display:block;height:100px}
.ff-top{top:0;border-radius:9px 9px 0 0}
.ff-bot{bottom:0;border-radius:0 0 9px 9px;background:linear-gradient(#0e0e10,#19191b)}
.ff-bot span{margin-top:-50px}
.ff-flap{transform-origin:50% 100%;z-index:2}
.ff-flap.go{animation:ffdown .32s cubic-bezier(.4,.1,.7,.4) forwards}
.ff-flapb{top:50%;transform-origin:50% 0;transform:rotateX(90deg);z-index:2}
.ff-flapb.go{animation:ffup .26s .3s cubic-bezier(.2,.6,.4,1) forwards}
@keyframes ffdown{to{transform:rotateX(-90deg)}}
@keyframes ffup{to{transform:rotateX(0)}}
.ff-card::after{content:"";position:absolute;left:0;right:0;top:50%;height:2px;margin-top:-1px;background:#000;box-shadow:0 1px 0 rgba(255,255,255,.06);z-index:3}
.ff-ampm{position:absolute;top:7px;right:7px;font:900 11px/1 Nunito,system-ui,sans-serif;color:#e9e6ee;letter-spacing:.04em;z-index:4}
.ff-pin{width:9px;height:30px;margin:0 3px;border-radius:3px;background:repeating-linear-gradient(0deg,#8d8f95 0 2px,#c9ccd2 2px 3px,#5d5f64 3px 4px);box-shadow:0 0 0 1px #000,0 2px 3px rgba(0,0,0,.6);z-index:4}
.ff-wheel{width:22px;height:112px;border-radius:9px;background:repeating-linear-gradient(0deg,#1b1b1e 0 3px,#3a3a3f 3px 4px,#0b0b0c 4px 6px),#111;box-shadow:inset 6px 0 8px rgba(0,0,0,.7),inset -6px 0 8px rgba(0,0,0,.7),0 0 0 1px #000,0 6px 14px rgba(0,0,0,.5);position:relative;overflow:hidden}
.ff-wheel::before{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,.55),rgba(255,255,255,.07) 45%,rgba(0,0,0,.6))}
.cf-soft{background:linear-gradient(160deg,#dcefff 0%,#b9dcff 48%,#9dccfb 100%)}
.sb{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:16px 0 18px;font-family:Nunito,"SF Pro Rounded",ui-rounded,system-ui,sans-serif}
.sb-date{display:flex;align-items:flex-end;gap:6px;line-height:.85}
.sb-day{font-size:58px;font-weight:800;color:#fff;text-shadow:0 3px 8px rgba(40,100,190,.28),0 -1px 0 rgba(255,255,255,.8)}
.sb-mon{font-size:15px;font-weight:900;color:#2f6fe0;letter-spacing:.06em;padding-bottom:6px}
.sb-face{width:170px;height:170px;border-radius:50%;background:linear-gradient(145deg,#b5d8fd,#d6ebff);box-shadow:inset 9px 9px 18px rgba(80,140,215,.45),inset -9px -9px 18px rgba(255,255,255,.85),0 0 0 7px rgba(255,255,255,.18);position:relative}
.sb-face svg{position:absolute;inset:0}
.sb-dig{display:flex;align-items:flex-start;gap:6px}
.sb-time{font-size:50px;font-weight:300;color:rgba(255,255,255,.92);letter-spacing:.02em;font-variant-numeric:tabular-nums;text-shadow:0 2px 6px rgba(50,110,200,.25)}
.sb-ampm{font-size:14px;font-weight:900;color:#2f6fe0;margin-top:9px}
`;
function injectCss() { if (document.getElementById('cf-css')) return; const st = document.createElement('style'); st.id = 'cf-css'; st.textContent = CSS; document.head.appendChild(st); }
const NOISE = (seed, freq, oct) => `<filter id="n${seed}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="${oct}" seed="${seed}"/><feColorMatrix type="saturate" values="0"/></filter>`;
let uidN = 0;

/** scale a fixed-size design stage to fit its host */
function fitStage(host, stage, w, h) {
  stage.style.width = w + 'px'; stage.style.height = h + 'px';
  const fit = () => { const r = host.getBoundingClientRect(); const k = Math.max(0.2, Math.min(r.width / w, r.height / h)); stage.style.transform = `translate(-50%,-50%) scale(${k})`; };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null; ro && ro.observe(host); fit(); return () => ro && ro.disconnect();
}

// ---------------------------------------------------------------- Bead Ring
function bead(host, o) {
  const id = ++uidN, S = 320, C = 160, RIM = 151, OUT = 147, IN = 99, MID = (IN + OUT) / 2;
  let sleep = { ...DEFAULT_SLEEP, ...(o.sleep || {}) };
  host.classList.add('cf-bead');
  host.innerHTML = `<svg class="tex" width="100%" height="100%"><defs>${NOISE(id + 50, 0.9, 2)}</defs><rect width="100%" height="100%" filter="url(#n${id + 50})"/></svg><div class="cf-stage"></div>`;
  const stage = host.querySelector('.cf-stage');
  const ticks = [...Array(60)].map((_, i) => { const a = i * 6 * Math.PI / 180, r0 = i % 5 ? 89 : 84, r1 = 94; return `<line x1="${C + r0 * Math.sin(a)}" y1="${C - r0 * Math.cos(a)}" x2="${C + r1 * Math.sin(a)}" y2="${C - r1 * Math.cos(a)}" stroke="#fff" stroke-opacity="${i % 5 ? 0.55 : 0.95}" stroke-width="${i % 5 ? 1 : 2}" stroke-linecap="round"/>`; }).join('');
  const nums = [...Array(12)].map((_, i) => { const n = i + 1, a = n * 30 * Math.PI / 180, r = 72; return `<text x="${C + r * Math.sin(a)}" y="${C - r * Math.cos(a) + 5.5}" text-anchor="middle" font-size="15" font-weight="800" fill="#fff">${n}</text>`; }).join('');
  stage.innerHTML = `<svg width="${S}" height="${S}" viewBox="0 0 ${S} ${S}" font-family="Nunito,ui-rounded,system-ui,sans-serif">
    <defs>
      <filter id="m${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.03" numOctaves="4" seed="${id}"/><feColorMatrix type="matrix" values="0 0 0 0 0.16  0 0 0 0 0.16  0 0 0 0 0.17  0 0 -2.2 1.5 0"/></filter>
      <radialGradient id="g${id}" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="#4a4b4f"/><stop offset="1" stop-color="#232427"/></radialGradient>
      <radialGradient id="d${id}" cx="45%" cy="40%" r="70%"><stop offset="0" stop-color="#2f3034"/><stop offset="1" stop-color="#141517"/></radialGradient>
      <linearGradient id="r${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f5f7"/><stop offset=".45" stop-color="#8a8d93"/><stop offset=".7" stop-color="#d7d9de"/><stop offset="1" stop-color="#55585e"/></linearGradient>
      <radialGradient id="b${id}" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#ffd08a"/><stop offset=".35" stop-color="#ff9a2e"/><stop offset=".85" stop-color="#e2630a"/><stop offset="1" stop-color="#a94204"/></radialGradient>
      <filter id="s${id}" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0.8" dy="1.6" stdDeviation="1.3" flood-color="#000" flood-opacity=".6"/></filter>
      <clipPath id="c${id}"><circle cx="${C}" cy="${C}" r="${OUT}"/></clipPath>
    </defs>
    <circle cx="${C}" cy="${C}" r="${RIM + 2}" fill="#000" opacity=".45" transform="translate(2 5)"/>
    <circle cx="${C}" cy="${C}" r="${RIM}" fill="url(#r${id})"/>
    <circle cx="${C}" cy="${C}" r="${OUT}" fill="url(#g${id})"/>
    <rect width="${S}" height="${S}" clip-path="url(#c${id})" filter="url(#m${id})" opacity=".9"/>
    <circle cx="${C}" cy="${C}" r="${OUT - 1}" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="2"/>
    <g class="beads" filter="url(#s${id})"></g>
    <circle cx="${C}" cy="${C}" r="${IN}" fill="#000" opacity=".55" transform="translate(1 3)"/>
    <circle cx="${C}" cy="${C}" r="${IN}" fill="url(#d${id})" stroke="#5b5d62" stroke-width="1.5"/>
    <circle cx="${C}" cy="${C}" r="${IN}" fill="#000" filter="url(#m${id})" opacity=".55" clip-path="circle(${IN}px at ${C}px ${C}px)"/>
    ${ticks}${nums}
    <text class="hrs" x="${C - 4}" y="${C + 14}" text-anchor="middle" font-size="46" font-weight="900" fill="#fff">8</text>
    <text class="hrsl" x="${C + 20}" y="${C + 14}" font-size="11" font-weight="900" fill="#fff" letter-spacing=".08em">HRS</text>
    <path class="now" d="" fill="#fff" opacity=".9"/>
    <g class="knob bed" data-k="bed"><circle r="17" fill="#1b1c1f" stroke="#fff" stroke-opacity=".85" stroke-width="1.6"/><path d="M3.5 -7.5a8 8 0 1 0 4.5 12.5a6.5 6.5 0 1 1 -4.5 -12.5z" fill="#fff"/></g>
    <g class="knob wake" data-k="wake"><circle r="17" fill="#1b1c1f" stroke="#fff" stroke-opacity=".85" stroke-width="1.6"/><path d="M0 -8a5.5 5.5 0 0 1 5.5 5.5v4l2.2 2.8h-15.4l2.2 -2.8v-4a5.5 5.5 0 0 1 5.5 -5.5zM-2.2 5.6a2.2 2.2 0 0 0 4.4 0z" fill="#fff"/></g>
  </svg>`;
  const svg = stage.querySelector('svg'), gB = svg.querySelector('.beads'), hrs = svg.querySelector('.hrs'), hrsl = svg.querySelector('.hrsl');
  const P = (hours, r) => { const a = (hours % 12) / 12 * Math.PI * 2; return [C + r * Math.sin(a), C - r * Math.cos(a)]; };
  function accentBeads() { const ac = o.opts && ACCENTS[o.opts.accent]; const st = svg.querySelectorAll(`#b${id} stop`); const cols = ac ? ['#ffffff', ac, ac, ac] : ['#ffd08a', '#ff9a2e', '#e2630a', '#a94204']; st.forEach((e, i) => e.setAttribute('stop-color', cols[i])); if (st[3]) st[3].setAttribute('stop-opacity', ac ? '.75' : '1'); }
  function draw() {
    accentBeads(); const span = sleepHours(sleep), rows = [[MID - 12, 10.6], [MID + 12, 10.6], [MID, 9.2]]; let html = '';
    // pseudo-random but stable jitter so the beads look packed by hand
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    rows.forEach(([r, br], ri) => { const step = (br * 2.02) / r, n = Math.max(1, Math.floor(span / 12 * Math.PI * 2 / step));
      for (let i = 0; i <= n; i++) { if (ri === 2 && i % 2) continue; const h = sleep.bed + (i / n) * span, j = (rnd() - 0.5) * 2.4, [x, y] = P(h, r + (ri === 2 ? 0 : j)), rr = br * (0.92 + rnd() * 0.12);
        html += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rr.toFixed(1)}" fill="url(#b${id})"/><ellipse cx="${(x - rr * 0.32).toFixed(1)}" cy="${(y - rr * 0.38).toFixed(1)}" rx="${(rr * 0.34).toFixed(1)}" ry="${(rr * 0.22).toFixed(1)}" fill="#fff" opacity=".8"/>`; } });
    gB.innerHTML = html;
    const t = fmtH(span); hrs.textContent = t; const w = hrs.getComputedTextLength ? hrs.getComputedTextLength() : 26 * t.length;
    hrs.setAttribute('x', C - 12); hrs.setAttribute('text-anchor', 'middle'); hrsl.setAttribute('x', C - 12 + w / 2 + 3);
    for (const k of ['bed', 'wake']) { const [x, y] = P(sleep[k], MID); svg.querySelector('.' + k).setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`); }
  }
  function tick() { const p = nowParts(o.tz), h = p.h % 12 + p.m / 60; const [x, y] = P(h, RIM - 1), [x1, y1] = P(h - 0.12, RIM + 5), [x2, y2] = P(h + 0.12, RIM + 5);
    svg.querySelector('.now').setAttribute('d', `M${x} ${y}L${x1} ${y1}L${x2} ${y2}Z`); svg.querySelector('.now').setAttribute('aria-label', `${p.h12}:${String(p.m).padStart(2, '0')}`); }
  // drag the moon / bell along the ring (15-minute steps); the beads + hours follow
  let drag = null;
  svg.querySelectorAll('.knob').forEach((k) => k.addEventListener('pointerdown', (e) => { drag = k.dataset.k; k.setPointerCapture(e.pointerId); e.preventDefault(); e.stopPropagation(); }));
  svg.addEventListener('pointermove', (e) => { if (!drag) return; const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * S - C, y = (e.clientY - r.top) / r.height * S - C;
    let h = (Math.atan2(x, -y) / (Math.PI * 2) * 12 + 12) % 12; h = Math.round(h * 4) / 4; if (h !== sleep[drag]) { sleep = { ...sleep, [drag]: h }; draw(); } });
  const end = () => { if (drag) { drag = null; o.onSleep && o.onSleep({ ...sleep }); } };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  const unfit = fitStage(host, stage, S, S); draw(); tick(); const iv = setInterval(tick, 1000);
  return { destroy() { clearInterval(iv); unfit(); }, setSleep(s) { sleep = { ...DEFAULT_SLEEP, ...s }; draw(); }, getSleep: () => ({ ...sleep }), hours: () => sleepHours(sleep) };
}

// ---------------------------------------------------------------- Flip
function flip(host, o) {
  const id = ++uidN; host.classList.add('cf-flip');
  host.innerHTML = `<svg class="tex" width="100%" height="100%"><defs>${NOISE(id + 70, 0.75, 3)}</defs><rect width="100%" height="100%" filter="url(#n${id + 70})"/></svg><div class="cf-stage"><div class="ff-wrap">
    <div class="ff-label">TIME<i></i></div>
    <div class="ff-house"><div class="ff-card one" data-i="0"></div><div class="ff-pin"></div><div class="ff-card" data-i="1"></div><div class="ff-pin"></div><div class="ff-card" data-i="2"><b class="ff-ampm">AM</b></div></div>
    <div class="ff-wheel" aria-hidden="true"></div></div></div>`;
  const stage = host.querySelector('.cf-stage'), cards = [...host.querySelectorAll('.ff-card')], cur = ['', '', ''];
  const half = (cls, v) => `<div class="ff-half ${cls}"><span>${v}</span></div>`;
  function set(i, v, animate) {
    const c = cards[i], old = cur[i]; if (old === v) return; cur[i] = v; const keep = c.querySelector('.ff-ampm');
    if (!animate || !old) { c.innerHTML = half('ff-top', v) + half('ff-bot', v); }
    else { c.innerHTML = half('ff-top', v) + half('ff-bot', old) + half('ff-top ff-flap', old) + half('ff-bot ff-flapb', v);
      const a = c.querySelector('.ff-flap'), b = c.querySelector('.ff-flapb'); requestAnimationFrame(() => { a.classList.add('go'); b.classList.add('go'); });
      b.addEventListener('animationend', () => { if (cur[i] === v) c.innerHTML = half('ff-top', v) + half('ff-bot', v) + (keep ? keep.outerHTML : ''); }, { once: true }); }
    if (keep) c.appendChild(keep);
  }
  let first = true;
  const h24 = () => !!(o.opts && o.opts.h24), secs = () => !(o.opts && o.opts.seconds === false);
  function tick() { const p = nowParts(o.tz); cards[0].classList.toggle('one', !h24() && p.h12 < 10); set(0, h24() ? String(p.h).padStart(2, '0') : String(p.h12), !first); set(1, String(p.m).padStart(2, '0'), !first); set(2, String(p.s).padStart(2, '0'), !first);
    const sh = secs(); cards[2].style.display = sh ? '' : 'none'; const pins = host.querySelectorAll('.ff-pin'); if (pins[1]) pins[1].style.display = sh ? '' : 'none';
    const ap = host.querySelector('.ff-ampm'); if (ap) { ap.textContent = h24() ? '' : p.ampm; if (!sh) { cards[1].appendChild(ap); } } first = false; }
  const unfit = fitStage(host, stage, 440, 170); tick(); const iv = setInterval(tick, 1000);
  return { destroy() { clearInterval(iv); unfit(); } };
}

// ---------------------------------------------------------------- Soft Blue
function soft(host, o) {
  host.classList.add('cf-soft');
  host.innerHTML = `<div class="cf-stage"><div class="sb"><div class="sb-date"><span class="sb-day">12</span><span class="sb-mon">FEB</span></div>
    <div class="sb-face"><svg viewBox="0 0 170 170"><defs><filter id="sbsh" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="1.5" dy="2.5" stdDeviation="1.8" flood-color="#1d4fb0" flood-opacity=".35"/></filter></defs>
      <g filter="url(#sbsh)"><line class="hh" x1="85" y1="85" x2="85" y2="48" stroke="#2e62e6" stroke-width="5" stroke-linecap="round"/><line class="mh" x1="85" y1="85" x2="85" y2="30" stroke="#2e62e6" stroke-width="3.4" stroke-linecap="round"/>
      <circle cx="85" cy="85" r="5.5" fill="#2e62e6"/><circle cx="85" cy="85" r="2" fill="#dbeeff"/></g></svg></div>
    <div class="sb-dig"><span class="sb-time">04 : 03</span><span class="sb-ampm">AM</span></div></div></div>`;
  const stage = host.querySelector('.cf-stage'), q = (s) => host.querySelector(s);
  const svgEl = q('.sb-face svg'); const sec = document.createElementNS('http://www.w3.org/2000/svg', 'line'); sec.setAttribute('class', 'sh'); sec.setAttribute('x1', '85'); sec.setAttribute('y1', '95'); sec.setAttribute('x2', '85'); sec.setAttribute('y2', '24'); sec.setAttribute('stroke-width', '1.6'); sec.setAttribute('stroke-linecap', 'round'); svgEl.querySelector('g').insertBefore(sec, svgEl.querySelector('g circle'));
  function tick() { const p = nowParts(o.tz), op = o.opts || {}, ac = ACCENTS[op.accent] || '#2e62e6';
    q('.sb-day').textContent = String(p.day); q('.sb-mon').textContent = MONTHS[p.month];
    q('.sb-time').textContent = `${String(op.h24 ? p.h : p.h12).padStart(2, '0')} : ${String(p.m).padStart(2, '0')}`; q('.sb-ampm').textContent = op.h24 ? '' : p.ampm;
    q('.hh').setAttribute('stroke', ac); q('.mh').setAttribute('stroke', ac); sec.setAttribute('stroke', op.accent && op.accent !== 'auto' ? '#ffffff' : '#ff7a3d'); sec.style.display = op.seconds === false ? 'none' : ''; sec.setAttribute('transform', `rotate(${p.s * 6} 85 85)`);
    q('.hh').setAttribute('transform', `rotate(${(p.h % 12 + p.m / 60) * 30} 85 85)`); q('.mh').setAttribute('transform', `rotate(${(p.m + p.s / 60) * 6} 85 85)`); }
  const unfit = fitStage(host, stage, 260, 330); tick(); const iv = setInterval(tick, 1000);
  return { destroy() { clearInterval(iv); unfit(); } };
}

// ---------------------------------------------------------------- SVG faces (clock-svg.js), re-drawn once a second
function svgFace(host, o, id) {
  host.classList.add('cf-svg'); host.style.background = 'transparent';
  host.innerHTML = '<div class="cf-stage"></div>'; const stage = host.querySelector('.cf-stage'), f = SVG_FACES.find((q) => q.id === id);
  const draw = () => { const op = o.opts || {}; stage.innerHTML = faceSvg(id, { h24: !!op.h24, seconds: op.seconds !== false, accent: ACCENTS[op.accent] || null, tz: o.tz, tz2: op.tz2 || 'UTC', city: o.city || '' }); };
  const unfit = fitStage(host, stage, f.w, f.h); draw(); const iv = setInterval(draw, 1000);
  return { destroy() { clearInterval(iv); unfit(); }, redraw: draw };
}

/** mountClockFace(host, face, { tz, city, sleep, onSleep, opts:{h24,seconds,accent,tz2} }) */
export function mountClockFace(host, face, opts = {}) {
  injectCss(); host.classList.remove('cf-bead', 'cf-flip', 'cf-soft', 'cf-svg'); host.style.background = ''; host.classList.add('cf'); host.innerHTML = '';
  const o = { ...opts, opts: normOpts(opts.opts) };
  let inst, fid;
  if (isSvgFace(face)) { fid = face; inst = svgFace(host, o, face); }
  else { const make = { bead, flip, soft }[face] || bead; fid = make === bead ? 'bead' : make === flip ? 'flip' : 'soft'; inst = make(host, o); }
  host.dataset.face = fid;
  return { face: fid, ...inst, setTz(tz) { o.tz = tz; }, setCity(c) { o.city = c; }, setOpts(op) { o.opts = normOpts({ ...o.opts, ...op }); if (inst.redraw) inst.redraw(); if (fid === 'bead' && inst.setSleep) inst.setSleep(inst.getSleep()); }, getOpts: () => ({ ...o.opts }) };
}

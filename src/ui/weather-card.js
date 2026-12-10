// 3D frosted-glass weather card that stands BEHIND the island (art style of weather_card_ref.jpg).
// The card is a textured plane in the scene. Its plane is kept behind the island's bounding sphere
// (relative to the camera), so the island, tree and house always occlude its lower part.
import * as THREE from 'three';

const W = 1000, H = 1400, M = 16, R = 112;
const imgCache = new Map();
export function loadIcon(url) {
  if (!imgCache.has(url)) imgCache.set(url, new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = url; }));
  return imgCache.get(url);
}
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
/** draw a shape's blurred silhouette in one colour (shadow trick: works where ctx.filter does not, e.g. iOS Safari) */
function shade(ctx, img, x, y, color, blur, ox = 0, oy = 0) {
  ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = blur; ctx.shadowOffsetX = 20000 + ox; ctx.shadowOffsetY = oy; ctx.drawImage(img, x - 20000, y); ctx.restore();
}
export const FONT = (w, s) => `${w} ${s}px Nunito, "SF Pro Rounded", ui-rounded, system-ui, sans-serif`;

/** soft, raised, embossed cream "clay" lettering: cast shadow on the glass, a short extrusion, bevel light top-left and shade bottom-right */
export function puffyText(ctx, text, x, y, px, { align = 'left', weight = 700, maxW = 0, shadow = 1, depth = 1 } = {}) {
  if (!text) return px;
  let size = px; ctx.font = FONT(weight, size); let m = ctx.measureText(text);
  if (maxW && m.width > maxW) { size = Math.max(px * 0.45, px * maxW / m.width); ctx.font = FONT(weight, size); m = ctx.measureText(text); }
  const asc = m.actualBoundingBoxAscent, desc = Math.max(m.actualBoundingBoxDescent, size * 0.05), pad = Math.ceil(size * 0.22);
  const w = m.width + pad * 2, h = asc + desc + pad * 2, bx = pad, by = pad + asc;
  const glyph = (fill, dx = 0, dy = 0) => { const c = mk(w, h), g = c.getContext('2d'); g.font = FONT(weight, size); g.fillStyle = fill; g.fillText(text, bx + dx, by + dy); return c; };
  const mask = glyph('#000');
  // face: warm cream, slightly darker toward the bottom of each line
  const face = mk(w, h), f = face.getContext('2d'); f.drawImage(mask, 0, 0); f.globalCompositeOperation = 'source-in';
  const gr = f.createLinearGradient(0, by - asc, 0, by + desc); gr.addColorStop(0, '#fffefb'); gr.addColorStop(0.5, '#f8f1e6'); gr.addColorStop(1, '#e0d2c0');
  f.fillStyle = gr; f.fillRect(0, 0, w, h);
  // bevel: shade = glyph minus glyph shifted up-left (bottom/right rims), light = glyph minus glyph shifted down-right (top/left rims)
  const e = Math.max(1.5, size * 0.035 * depth);
  const rim = (dx, dy) => { const c = glyph('#000'), g = c.getContext('2d'); g.globalCompositeOperation = 'destination-out'; g.drawImage(mask, dx, dy); return c; };
  f.globalCompositeOperation = 'source-atop';
  shade(f, rim(-e, -e), 0, 0, 'rgba(112,86,66,0.78)', e * 1.5);
  shade(f, rim(e * 0.8, e * 0.8), 0, 0, 'rgba(255,255,255,0.95)', e * 1.2);
  const ox = align === 'right' ? x - m.width - pad : align === 'center' ? x - m.width / 2 - pad : x - pad, oy = y - asc - pad;
  // soft contact + cast shadow on the glass (down and slightly right, like the ref's top-left light)
  shade(ctx, mask, ox, oy, `rgba(44,42,64,${0.44 * shadow})`, size * 0.085, size * 0.02, size * 0.06);
  shade(ctx, mask, ox, oy, `rgba(34,30,50,${0.38 * shadow})`, size * 0.022, size * 0.008, size * 0.022);
  // extrusion: stacked darker copies toward the bottom-right
  const ext = Math.max(1, Math.round(size * 0.028 * depth)), side = glyph('#b9a692');
  for (let i = ext; i >= 1; i--) ctx.drawImage(side, ox + i * 0.45, oy + i);
  ctx.drawImage(face, ox, oy);
  return size;
}

// ---- clay icons drawn to match the ref (matte puffy sun behind a fluffy cream cloud). Unknown kinds fall back to the PNG set.
export function claySun(g, cx, cy, r, hot = false) {
  g.save(); g.shadowColor = 'rgba(150,96,40,0.35)'; g.shadowBlur = r * 0.25; g.shadowOffsetY = r * 0.08;
  const s = g.createRadialGradient(cx - r * 0.35, cy - r * 0.45, r * 0.1, cx, cy, r * 1.02);
  if (hot) { s.addColorStop(0, '#ffd27a'); s.addColorStop(0.55, '#f8a245'); s.addColorStop(1, '#e46a2e'); }
  else { s.addColorStop(0, '#ffe39a'); s.addColorStop(0.5, '#f8c45c'); s.addColorStop(1, '#e8a446'); }
  g.fillStyle = s; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); g.restore();
  const hl = g.createRadialGradient(cx - r * 0.4, cy - r * 0.5, 0, cx - r * 0.4, cy - r * 0.5, r * 0.7); hl.addColorStop(0, 'rgba(255,250,220,0.55)'); hl.addColorStop(1, 'rgba(255,250,220,0)');
  g.fillStyle = hl; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
}
function clayMoon(g, cx, cy, r) {
  const c = mk(r * 2.4, r * 2.4), m = c.getContext('2d'), o = r * 1.2;
  const s = m.createRadialGradient(o - r * 0.3, o - r * 0.4, r * 0.1, o, o, r); s.addColorStop(0, '#fff4c4'); s.addColorStop(1, '#e9cf7a');
  m.fillStyle = s; m.beginPath(); m.arc(o, o, r, 0, Math.PI * 2); m.fill();
  m.globalCompositeOperation = 'destination-out'; m.beginPath(); m.arc(o + r * 0.5, o - r * 0.3, r * 0.85, 0, Math.PI * 2); m.fill();
  shade(g, c, cx - o, cy - o, 'rgba(110,90,60,0.35)', r * 0.2, 0, r * 0.08); g.drawImage(c, cx - o, cy - o);
}
/** fluffy cloud: flat-ish base with three puffs (left small, middle big, right medium), cream with soft bottom shading */
export function clayCloud(g, x, y, w, { tone = 0, alpha = 1 } = {}) {
  const h = w * 0.42, c = mk(w * 1.1, h * 1.4), m = c.getContext('2d'), ox = w * 0.05, oy = h * 0.2;
  const puffs = [[0.21, 0.64, 0.17], [0.47, 0.42, 0.25], [0.74, 0.58, 0.19], [0.34, 0.72, 0.18], [0.62, 0.72, 0.18]];
  m.fillStyle = '#000'; for (const [px, py, pr] of puffs) { m.beginPath(); m.arc(ox + px * w, oy + py * h, pr * w, 0, Math.PI * 2); m.fill(); }
  rr(m, ox + 0.04 * w, oy + 0.62 * h, 0.92 * w, 0.36 * h, 0.18 * h); m.fill();
  const base = tone ? ['#e9e8ee', '#c9c7d2', '#a9a6b6'] : ['#fffcf6', '#f3ebe0', '#d9cbbb'];
  m.globalCompositeOperation = 'source-in'; const gr = m.createLinearGradient(0, oy, 0, oy + h); gr.addColorStop(0, base[0]); gr.addColorStop(0.55, base[1]); gr.addColorStop(1, base[2]);
  m.fillStyle = gr; m.fillRect(0, 0, c.width, c.height);
  m.globalCompositeOperation = 'source-atop';   // each puff: a soft light dome
  for (const [px, py, pr] of puffs) { const hx = ox + (px - pr * 0.25) * w, hy = oy + (py - pr * 0.45) * h; const l = m.createRadialGradient(hx, hy, 0, hx, hy, pr * w * 0.9);
    l.addColorStop(0, 'rgba(255,255,255,0.75)'); l.addColorStop(1, 'rgba(255,255,255,0)'); m.fillStyle = l; m.fillRect(0, 0, c.width, c.height); }
  g.save(); g.globalAlpha = alpha; shade(g, c, x - ox, y - oy, 'rgba(70,62,80,0.38)', w * 0.06, w * 0.01, w * 0.045); g.drawImage(c, x - ox, y - oy); g.restore();
}
function clayDrops(g, x, y, w, n, col = ['#8fc3ff', '#3f86e6'], len = 1) {
  for (let i = 0; i < n; i++) { const px = x + (i + 0.5) * w / n, py = y + (i % 2) * w * 0.07, r = w * 0.045;
    g.save(); g.translate(px, py); g.rotate(0.28); const d = g.createLinearGradient(-r, -r * 2, r, r * 2); d.addColorStop(0, col[0]); d.addColorStop(1, col[1]);
    g.fillStyle = d; g.shadowColor = 'rgba(40,60,110,0.3)'; g.shadowBlur = r; g.shadowOffsetY = r * 0.4;
    g.beginPath(); g.moveTo(0, -r * 2.2 * len); g.quadraticCurveTo(r * 1.1, 0, 0, r); g.quadraticCurveTo(-r * 1.1, 0, 0, -r * 2.2 * len); g.fill(); g.restore(); }
}
function clayFlakes(g, x, y, w, n) {
  for (let i = 0; i < n; i++) { const px = x + (i + 0.5) * w / n, py = y + (i % 2) * w * 0.08, r = w * 0.05;
    g.save(); g.shadowColor = 'rgba(60,60,90,0.35)'; g.shadowBlur = r * 0.8; g.shadowOffsetY = r * 0.3; const s = g.createRadialGradient(px - r * 0.3, py - r * 0.3, 0, px, py, r);
    s.addColorStop(0, '#ffffff'); s.addColorStop(1, '#d6dcf0'); g.fillStyle = s; g.beginPath(); g.arc(px, py, r, 0, Math.PI * 2); g.fill(); g.restore(); }
}
function clayBolt(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s, s); g.shadowColor = 'rgba(120,80,20,0.4)'; g.shadowBlur = 8; g.shadowOffsetY = 4;
  const b = g.createLinearGradient(0, 0, 40, 100); b.addColorStop(0, '#ffe680'); b.addColorStop(1, '#f2a93a'); g.fillStyle = b;
  g.beginPath(); g.moveTo(22, 0); g.lineTo(0, 54); g.lineTo(20, 54); g.lineTo(10, 100); g.lineTo(44, 38); g.lineTo(24, 38); g.lineTo(36, 0); g.closePath(); g.fill(); g.restore();
}
function clayBars(g, x, y, w, n) {
  for (let i = 0; i < n; i++) { const yy = y + i * w * 0.11, xx = x + (i % 2) * w * 0.12; g.save(); g.shadowColor = 'rgba(60,60,80,0.3)'; g.shadowBlur = 8; g.shadowOffsetY = 4;
    g.fillStyle = '#f1ece6'; rr(g, xx, yy, w * 0.78, w * 0.06, w * 0.03); g.fill(); g.restore(); }
}
/** returns true if it drew a clay icon for this key; box = [x, y, w] (w ~ 400 at the ref scale) */
export function drawClayIcon(g, key, x, y, w) {
  const sunR = w * 0.285, cloudW = w, cy = y + w * 0.12;
  const sunBehind = (night) => { if (night) clayMoon(g, x + w * 0.52, y + sunR * 0.95, sunR * 0.92); else claySun(g, x + w * 0.5, y + sunR * 1.0, sunR); };
  switch (key) {
    case 'clear_day': case 'clear_night': sunBehind(key === 'clear_night'); clayCloud(g, x, cy + w * 0.24, cloudW * 1.0); return true;
    case 'partly_day': case 'partly_night': sunBehind(key === 'partly_night'); clayCloud(g, x + w * 0.02, cy + w * 0.06, cloudW * 1.05); clayCloud(g, x + w * 0.42, cy + w * 0.2, cloudW * 0.55); return true;
    case 'overcast': case 'cloud': clayCloud(g, x + w * 0.22, y, cloudW * 0.75, { tone: 1 }); clayCloud(g, x, cy + w * 0.1, cloudW); return true;
    case 'fog': clayCloud(g, x, y, cloudW * 0.95, { tone: 1 }); clayBars(g, x + w * 0.05, y + w * 0.5, w, 3); return true;
    case 'drizzle_day': case 'drizzle_night': clayCloud(g, x, y, cloudW, { tone: 1 }); clayDrops(g, x + w * 0.15, y + w * 0.58, w * 0.7, 3, undefined, 0.8); return true;
    case 'rain_day': case 'rain_night': clayCloud(g, x, y, cloudW, { tone: 1 }); clayDrops(g, x + w * 0.1, y + w * 0.58, w * 0.8, 4); return true;
    case 'heavyrain': clayCloud(g, x, y, cloudW, { tone: 1 }); clayDrops(g, x + w * 0.05, y + w * 0.58, w * 0.9, 6, ['#79b0ff', '#2f6fd4'], 1.2); return true;
    case 'snow_day': case 'snow_night': case 'snowflake': clayCloud(g, x, y, cloudW); clayFlakes(g, x + w * 0.1, y + w * 0.62, w * 0.8, 4); return true;
    case 'sleet': clayCloud(g, x, y, cloudW, { tone: 1 }); clayDrops(g, x + w * 0.1, y + w * 0.58, w * 0.4, 2); clayFlakes(g, x + w * 0.5, y + w * 0.62, w * 0.4, 2); return true;
    case 'thunderstorm_day': case 'thunderstorm_night': case 'bolt': clayCloud(g, x, y, cloudW, { tone: 1 }); clayBolt(g, x + w * 0.4, y + w * 0.5, w / 260); return true;
    case 'heat': claySun(g, x + w * 0.5, y + sunR * 1.05, sunR * 1.15, true); return true;
    default: return false;
  }
}

/** subtle frosted grain, cached */
let grain = null;
function frost() {
  if (grain) return grain; grain = mk(256, 256); const g = grain.getContext('2d'), d = g.createImageData(256, 256);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() < 0.5 ? 255 : 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = Math.random() * 14; }
  g.putImageData(d, 0, 0); return grain;
}

export class WeatherCard3D {
  constructor(scene, { iconUrl, height = 4.6 } = {}) {
    this.iconUrl = iconUrl; this.H0 = height; this.W0 = height * W / H; this.size = 1; this.base = 1; this.side = 0;
    this.anchor = new THREE.Vector3(); this.bottomY = -0.8; this.dist = 2.4; this.margin = 0.25;
    this.island = null; this.localCenter = new THREE.Vector3(); this.radius = 0;   // filled by fit()
    this.canvas = mk(W, H); this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    // transparent + depthTest: drawn after the opaque island, so wherever the island is in front the card is hidden
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, alphaTest: 0.02, depthWrite: true, depthTest: true, toneMapped: true, fog: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(this.W0, this.H0), this.mat); this.mesh.name = 'WeatherCard'; this.mesh.renderOrder = -1;
    this.mesh.frustumCulled = false; scene.add(this.mesh);
    this._layers = {}; this._lk = {}; this.shown = 'weather'; this.fade = null; this.ind = null; this.data = null; this._v = new THREE.Vector3(); this._c = new THREE.Vector3(); this.brightness = 1;
  }
  /** measure the island once (local space): centre + bounding-sphere radius. The card plane is kept beyond that sphere. */
  fit(islandObj, { bottomY } = {}) {
    islandObj.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(islandObj.matrixWorld).invert(), box = new THREE.Box3(), v = new THREE.Vector3(), pts = [];
    islandObj.traverse((o) => { if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return; const p = o.geometry.attributes.position, m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      const step = Math.max(1, Math.floor(p.count / 4000)); for (let i = 0; i < p.count; i += step) { v.fromBufferAttribute(p, i).applyMatrix4(m); box.expandByPoint(v); pts.push(v.clone()); } });
    box.getCenter(this.localCenter); let r = 0; for (const q of pts) r = Math.max(r, q.distanceTo(this.localCenter));
    this.island = islandObj; this.radius = r; this.localBox = box;
    const wb = new THREE.Box3().setFromObject(islandObj); this.bottomY = bottomY ?? wb.min.y; this.islandTop = wb.max.y; this.islandBottom = wb.min.y;
    return { radius: r, center: this.localCenter.toArray(), box: [box.min.toArray(), box.max.toArray()] };
  }
  setSize(s) { this.size = THREE.MathUtils.clamp(s, 0.5, 1.6); }
  setVisible(v) { this.mesh.visible = v; }
  /** d: { city, temp, unit, cond, humidity, wind, uv, icon, status } */
  async setData(d) {
    const key = JSON.stringify(d); if (key === this._key) return; this._key = key; this.data = d;
    const clay = d.icon && drawClayIcon(mk(4, 4).getContext('2d'), d.icon, 0, 0, 4);
    const icon = d.icon && !clay ? await loadIcon(this.iconUrl(d.icon)) : null; if (key !== this._key) return;
    await (document.fonts ? document.fonts.ready : Promise.resolve());
    this.draw(icon);
  }
  _drawGlass(ctx) {
    const x0 = M, y0 = M, w = W - 2 * M, h = H - 2 * M;
    // glass slab: bluish-lavender grey, a little lighter at the top, faint cool tint on the left
    rr(ctx, x0, y0, w, h, R);
    const body = ctx.createLinearGradient(0, y0, 0, y0 + h); body.addColorStop(0, 'rgba(112,115,126,0.90)'); body.addColorStop(0.5, 'rgba(101,106,120,0.90)'); body.addColorStop(1, 'rgba(94,98,112,0.92)');
    ctx.fillStyle = body; ctx.fill();
    ctx.save(); rr(ctx, x0, y0, w, h, R); ctx.clip();
    const cool = ctx.createLinearGradient(x0, 0, x0 + w, 0); cool.addColorStop(0, 'rgba(118,132,176,0.16)'); cool.addColorStop(0.5, 'rgba(118,132,176,0)'); ctx.fillStyle = cool; ctx.fillRect(0, 0, W, H);
    const sheen = ctx.createLinearGradient(x0, y0, x0 + w * 0.8, y0 + h * 0.45); sheen.addColorStop(0, 'rgba(255,255,255,0.16)'); sheen.addColorStop(0.45, 'rgba(255,255,255,0.05)'); sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen; ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1; ctx.fillStyle = ctx.createPattern(frost(), 'repeat'); ctx.fillRect(0, 0, W, H);
    // thick glass edge: a lighter band just inside the rim, then a soft inner shade line
    ctx.lineWidth = 34; ctx.strokeStyle = 'rgba(214,216,236,0.26)'; rr(ctx, x0, y0, w, h, R); ctx.stroke();
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(96,94,122,0.20)'; rr(ctx, x0 + 19, y0 + 19, w - 38, h - 38, R - 19); ctx.stroke();
    ctx.restore();
    // bright soft rim (brightest top-left, cooler bottom-right)
    const rim = ctx.createLinearGradient(x0, y0, x0 + w, y0 + h); rim.addColorStop(0, 'rgba(250,251,255,0.98)'); rim.addColorStop(0.5, 'rgba(222,224,246,0.85)'); rim.addColorStop(1, 'rgba(190,192,222,0.75)');
    ctx.save(); ctx.shadowColor = 'rgba(235,238,255,0.8)'; ctx.shadowBlur = 10; ctx.lineWidth = 7; ctx.strokeStyle = rim; rr(ctx, x0 + 4, y0 + 4, w - 8, h - 8, R - 4); ctx.stroke(); ctx.restore();
  }
  glass() { if (!this._glass) { this._glass = mk(W, H); this._drawGlass(this._glass.getContext('2d')); } return this._glass; }
  layer(id) { return (this._layers[id] ||= mk(W, H)); }
  draw(icon) {
    const lc = this.layer('weather'), ctx = lc.getContext('2d'), d = this.data || {}; ctx.clearRect(0, 0, W, H);
    // icon (top left): clay sun-behind-cloud etc.; PNG fallback for kinds without a clay drawing
    if (!drawClayIcon(ctx, d.icon, 74, 104, 400) && icon) { ctx.save(); ctx.shadowColor = 'rgba(60,50,80,0.3)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 12; ctx.drawImage(icon, 70, 50, 380, 380); ctx.restore(); }
    puffyText(ctx, 'Weather', 937, 246, 132, { align: 'right', maxW: 470, weight: 800 });
    puffyText(ctx, d.city || '—', 934, 392, 70, { align: 'right', maxW: 520, weight: 800 });
    if (d.status) {   // offline / cached marker: a small frosted pill under the city
      ctx.font = FONT(800, 36); const tw = ctx.measureText(d.status).width, pw = tw + 52, px = 934 - pw, py = 422;
      ctx.save(); rr(ctx, px, py, pw, 56, 28); ctx.fillStyle = 'rgba(84,82,110,0.34)'; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke();
      ctx.fillStyle = '#fffaf2'; ctx.textBaseline = 'middle'; ctx.fillText(d.status, px + 26, py + 29); ctx.restore();
    }
    const t = d.temp == null || isNaN(d.temp) ? '--' : String(Math.round(d.temp));
    puffyText(ctx, t + '°', 531, 737, 390, { align: 'center', maxW: 820, depth: 1.15, weight: 800 });
    puffyText(ctx, d.cond || '', 100, 862, 78, { maxW: 800, weight: 800 });
    const lines = [d.humidity != null ? `Humidity ${Math.round(d.humidity)}%` : 'Humidity —', d.wind != null ? `Wind ${Math.round(d.wind)} ${d.unit === 'C' ? 'km/h' : 'mph'}` : 'Wind —', d.uv != null ? `UV index ${Math.round(d.uv)}` : 'UV index —'];
    lines.forEach((l, i) => puffyText(ctx, l, 100, 978 + i * 62, 43, { weight: 800, shadow: 0.9, depth: 0.85 }));
    this.compose();
  }
  /** panels: every panel is its own layer on top of the shared glass; the card crossfades between them */
  setPanelLayer(id, key, fn) { if (this._lk[id] === key) return; this._lk[id] = key; const c = this.layer(id), g = c.getContext('2d'); g.clearRect(0, 0, W, H); fn(g); if (this.shown === id || (this.fade && (this.fade.to === id || this.fade.from === id))) this.compose(); }
  showPanel(id, { instant = false, ms = 700 } = {}) { if (id === this.shown && !this.fade) return; if (instant) { this.shown = id; this.fade = null; this.compose(); return; }
    this.fade = { from: this.fade ? this.shown : this.shown, to: id, t0: performance.now(), ms }; this.shown = id; this.compose(); }
  setIndicator(ind) { this.ind = ind; this.compose(); }
  compose() {
    const ctx = this.ctx; ctx.clearRect(0, 0, W, H); ctx.drawImage(this.glass(), 0, 0);
    const f = this.fade; let e = 1;
    if (f) { const t = Math.min(1, (performance.now() - f.t0) / f.ms); e = t * t * (3 - 2 * t); if (t >= 1) this.fade = null; }
    if (this.fade) { ctx.globalAlpha = 1 - e; ctx.drawImage(this.layer(this.fade.from), 0, 0); ctx.globalAlpha = e; ctx.drawImage(this.layer(this.fade.to), 0, 0); ctx.globalAlpha = 1; }
    else ctx.drawImage(this.layer(this.shown), 0, 0);
    const ind = this.ind;   // page dots (which panel of N) + a small "paused" pill
    if (ind) { const gap = 34, x0 = 500 - (ind.n - 1) * gap / 2; for (let i = 0; i < ind.n; i++) { ctx.beginPath(); ctx.arc(x0 + i * gap, 66, i === ind.i ? 9 : 6, 0, 7); ctx.fillStyle = i === ind.i ? 'rgba(255,252,244,0.95)' : 'rgba(255,252,244,0.38)'; ctx.fill(); }
      if (ind.paused) { ctx.save(); ctx.font = FONT(800, 30); const tw = ctx.measureText('paused').width, pw = tw + 70, px = 940 - pw; ctx.beginPath(); ctx.roundRect(px, 44, pw, 44, 22); ctx.fillStyle = 'rgba(84,82,110,0.4)'; ctx.fill(); ctx.fillStyle = '#fffaf2'; ctx.fillRect(px + 16, 56, 6, 20); ctx.fillRect(px + 28, 56, 6, 20); ctx.textBaseline = 'middle'; ctx.fillText('paused', px + 46, 67); ctx.restore(); } }
    this.tex.needsUpdate = true;
  }
  /** keep the card behind the island: its plane faces the camera (yaw only) and sits beyond the island's bounding sphere,
   *  so from any camera angle every island point is between the camera and the card. Bottom anchored in the cloud sea. */
  update(camera, dim = 1, exposure = 1) {
    if (this.fade) this.compose();
    if (this.island) this.anchor.copy(this.localCenter).applyMatrix4(this.island.matrixWorld);
    const v = this._v.copy(camera.position).sub(this.anchor); v.y = 0; if (v.lengthSq() < 1e-6) v.set(0, 0, 1); v.normalize();
    const k = this.size * this.base, hgt = this.H0 * k, m = this.mesh, d = Math.max(this.dist, this.radius + this.margin);
    const sx = this.side * this.W0 * k;   // side offset in card widths (negative = left)
    m.position.set(this.anchor.x - v.x * d + v.z * sx, this.bottomY + hgt / 2, this.anchor.z - v.z * d - v.x * sx);
    m.scale.setScalar(k); m.lookAt(this._c.copy(m.position).add(v));
    this.planeDist = d;
    // keep the glass + cream lettering at a steady brightness through the day's exposure changes (ACES output)
    this.mat.color.setScalar(this.brightness * dim / Math.pow(Math.max(0.25, exposure), 0.85));
  }
}

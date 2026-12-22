// Stripe Jaw: a boss prototype (Thalrex, 2026-12-22: "a large behemoth that roams, can swallow soldiers whole, create the idle,
// and walk animations and then attack, its life only goes down if 7 or more soldiers are attacking"). Modelled in code after his
// pictures: a hunched zebra-striped beast with a huge toothy mouth, ear and chin fins, a row of grey back spikes, four stubby
// clawed legs and a thick tail. The parts hang on pivots so idle, walk, bite, gulp and fall are animated here, no files needed.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// The sculpted parts (tools/stripe-jaw-sculpt.py, made with Blender): body, head, jaw and one leg, in the same part frames the
// code-built model uses. Each vertex carries two numbers in its uv: x = where it sits in the stripe pattern, y = what it is
// (below 0 eye socket, 0 striped hide, 0.5 pale skin, 1 the red inside of the mouth). The shader below draws crisp bands from them.
// If the file is missing or fails to load, the code-built model simply stays.
let sculptP = null;
const loadSculpt = () => sculptP || (sculptP = new Promise((res) => { try { new GLTFLoader().load('assets/boss/stripe-jaw.glb', (g) => { const parts = {}; g.scene.traverse((o) => { if (o.isMesh) parts[o.name.split('.')[0].replace(/_.*$/, '')] = o.geometry; }); res(parts.body && parts.head && parts.jaw && parts.leg ? parts : null); }, undefined, () => res(null)); } catch (e) { res(null); } }));
function hideMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.7 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSJ; varying vec3 vSP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSJ = vec2(uv.x, 1.0 - uv.y); vSP = position;   // the exporter stores v upside down');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSJ; varying vec3 vSP;').replace('#include <color_fragment>', `#include <color_fragment>
      float sjN = fract(sin(dot(floor(vSP * 34.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453), sjN2 = fract(sin(dot(floor(vSP * 9.0), vec3(39.346, 11.135, 83.155))) * 24634.6345);
      float sjBand = sin(6.2832 * vSJ.x) + (sjN - 0.5) * 0.3 + (sjN2 - 0.5) * 0.12 + 0.1, sjDark = smoothstep(-0.05, 0.05, sjBand);
      vec3 sjHide = mix(vec3(0.84, 0.86, 0.88) - sjN2 * 0.04, vec3(0.008, 0.009, 0.012) + sjN * 0.035, sjDark), sjPale = vec3(0.78, 0.8, 0.83) - sjN2 * 0.03, sjRed = vec3(0.16, 0.022, 0.03) + sjN2 * 0.03;
      float sjRib = smoothstep(0.2, 1.0, sin(6.2832 * vSJ.x));
      if (vSJ.y > 4.5) diffuseColor.rgb = vec3(0.035, 0.035, 0.045) + sjN2 * 0.02;                                   // claws
      else if (vSJ.y > 3.5) diffuseColor.rgb = mix(vec3(0.33, 0.33, 0.37), vec3(0.2, 0.2, 0.24), sjRib);               // back spikes
      else if (vSJ.y > 2.5) diffuseColor.rgb = mix(vec3(0.84, 0.8, 0.81), vec3(0.6, 0.5, 0.54), sjRib);                 // fins, with darker ribs
      else if (vSJ.y > 1.5) diffuseColor.rgb = mix(vec3(0.9, 0.5, 0.3), vec3(0.95, 0.7, 0.5), clamp(vSP.y + 0.5, 0.0, 1.0)) - sjN2 * 0.03;   // teeth, paler at the tip
      else diffuseColor.rgb = vSJ.y < 0.0 ? mix(sjHide, vec3(0.05, 0.052, 0.06), clamp(-vSJ.y * 2.0, 0.0, 1.0)) : vSJ.y < 0.5 ? mix(sjHide, sjPale, vSJ.y * 2.0) : mix(sjPale, sjRed, (vSJ.y - 0.5) * 2.0);
      roughnessFactorSJ = vSJ.y > 4.5 ? 0.35 : vSJ.y > 2.5 ? 0.6 : vSJ.y > 0.75 ? 0.3 : 0.72;`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = roughnessFactorSJ;').replace('void main() {', 'float roughnessFactorSJ = 0.7;\nvoid main() {');
  };
  return m;
}

export const STRIPE_JAW = { name: 'Stripe Jaw', hp: 900, need: 7, r: 1.9, scale: 0.8, sense: 13, leash: 28, roam: 10, walk: 1.25, run: 2.5, biteCd: 3.4, climb: 4.5, digest: 0.11, dmg: 16, home: [19, -47], avoid: [[7.2, -40, 8.5], [24, -58, 6], [26, -40, 4.5]] };   // avoid: the Blue House, the keep and a cottage [x, z, r]

// Skin sheets, drawn in code: bold zebra bands with rough grainy edges, fine wrinkle lines, and a matching height sheet so the
// folds and the grain catch the light. Also a wrinkled pale sheet for the belly and jaw, and a ribbed sheet for the fins.
function sheets() {
  let sd = 11; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const mk = (w, h, fill) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = fill; g.fillRect(0, 0, w, h); return [c, g]; };
  const tex = (c, color) => { const t = new THREE.CanvasTexture(c); if (color) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
  const wrinkles = (g, gb, w, h, n, col) => { for (let i = 0; i < n; i++) { const y0 = rnd() * h, a = 2 + rnd() * 5, f = 1 + ((rnd() * 4) | 0), ph = rnd() * 6, x0 = rnd() * w, len = w * (0.25 + rnd() * 0.6);
    for (const [c, st, lw] of [[g, col, 1.2], [gb, 'rgba(0,0,0,.5)', 2.2], [gb, 'rgba(255,255,255,.22)', 1]]) { c.strokeStyle = st; c.lineWidth = lw; c.beginPath(); for (let x = 0; x <= len; x += 6) { const xx = (x0 + x) % w, yy = y0 + Math.sin(x / w * 6.2832 * f + ph) * a + (lw === 1 ? 2.5 : 0); (x && xx > 5) ? c.lineTo(xx, yy) : c.moveTo(xx, yy); } c.stroke(); } } };
  // striped hide
  const W = 512, H = 1024, [cv, g] = mk(W, H, '#eef0f2'), [bv, gb] = mk(W, H, '#808080');
  wrinkles(g, gb, W, H, 150, 'rgba(120,124,134,.30)');
  let y = 28, k = 0; const bands = [];
  while (y < H - 14) { const th = 48 + ((k * 7) % 5) * 10, a = 16 + (k % 3) * 8, ph = k * 1.7, n = 1 + (k % 3), top = [], bot = [];
    for (let x = 0; x <= W; x += 4) { const u = x / W * 6.2832, w = Math.sin(u * n + ph) * a, t2 = th * (0.5 + 0.5 * Math.abs(Math.sin(u + k))); top.push([x, y + w + (rnd() - 0.5) * 3]); bot.push([x, y + w + t2 + (rnd() - 0.5) * 3]); }
    bands.push([top, bot]); y += th + 44 + (k % 4) * 10; k++; }
  for (const [top, bot] of bands) { for (const [c, st] of [[g, '#191a1e'], [gb, '#b4b4b4']]) { c.fillStyle = st; c.beginPath(); top.forEach(([x, yy], i) => (i ? c.lineTo(x, yy) : c.moveTo(x, yy))); for (let i = bot.length - 1; i >= 0; i--) c.lineTo(bot[i][0], bot[i][1]); c.closePath(); c.fill(); }
    g.fillStyle = 'rgba(25,26,30,.55)'; for (const [x, yy] of [...top, ...bot]) for (let q = 0; q < 4; q++) g.fillRect(x + (rnd() - 0.5) * 8, yy + (rnd() - 0.5) * 12, 1.5 + rnd() * 2.5, 1.5 + rnd() * 2); }   // soft, furry band edges
  { const d = g.getImageData(0, 0, W, H), b = gb.getImageData(0, 0, W, H); for (let i = 0; i < d.data.length; i += 4) { const dark = d.data[i] < 90, r = rnd();   // grain: rough and pitted on the dark bands, fine on the pale skin
      if (dark) { const v = r < 0.3 ? 26 + r * 60 : 0; d.data[i] += v; d.data[i + 1] += v; d.data[i + 2] += v + 2; const h2 = (rnd() - 0.5) * 90; b.data[i] += h2; b.data[i + 1] += h2; b.data[i + 2] += h2; }
      else { const v = (r - 0.5) * 12; d.data[i] += v; d.data[i + 1] += v; d.data[i + 2] += v; const h2 = (rnd() - 0.5) * 26; b.data[i] += h2; b.data[i + 1] += h2; b.data[i + 2] += h2; } }
    g.putImageData(d, 0, 0); gb.putImageData(b, 0, 0); }
  // pale belly and jaw: soft folds
  const [pc, pg] = mk(256, 256, '#e6e8ec'), [pb, pgb] = mk(256, 256, '#808080'); wrinkles(pg, pgb, 256, 256, 70, 'rgba(126,130,142,.34)');
  // fins: fine ribs along their length
  const [fc, fg] = mk(128, 128, '#f4efef'), [fb, fgb] = mk(128, 128, '#909090'); for (let x = 0; x < 128; x += 9) { fg.fillStyle = 'rgba(190,170,176,.55)'; fg.fillRect(x, 0, 2, 128); fgb.fillStyle = '#4a4a4a'; fgb.fillRect(x, 0, 3, 128); }
  // mouth: wet ridges
  const [mc, mg] = mk(128, 128, '#808080'); for (let i = 0; i < 26; i++) { mg.strokeStyle = i % 2 ? 'rgba(0,0,0,.4)' : 'rgba(255,255,255,.3)'; mg.lineWidth = 2 + rnd() * 3; mg.beginPath(); const x = rnd() * 128; mg.moveTo(x, 0); mg.bezierCurveTo(x + 20 * (rnd() - 0.5), 40, x + 30 * (rnd() - 0.5), 90, x + 20 * (rnd() - 0.5), 128); mg.stroke(); }
  return { hide: tex(cv, true), hideB: tex(bv), pale: tex(pc, true), paleB: tex(pb), fin: tex(fc, true), finB: tex(fb), mouthB: tex(mc) };
}

export function createStripeJaw() {
  const root = new THREE.Group(); root.name = 'stripe-jaw'; const TX = sheets();
  const skin = new THREE.MeshStandardMaterial({ map: TX.hide, bumpMap: TX.hideB, bumpScale: 2.2, roughness: 0.72 }), pale = new THREE.MeshStandardMaterial({ map: TX.pale, bumpMap: TX.paleB, bumpScale: 2.4, roughness: 0.78 }), grey = new THREE.MeshStandardMaterial({ color: '#9a9aa4', roughness: 0.8, flatShading: true });
  const red = new THREE.MeshStandardMaterial({ color: '#7e3338', bumpMap: TX.mouthB, bumpScale: 2, roughness: 0.28 }), pink = new THREE.MeshStandardMaterial({ color: '#c9818a', bumpMap: TX.mouthB, bumpScale: 1.5, roughness: 0.3 }), tooth = new THREE.MeshStandardMaterial({ color: '#f4b991', roughness: 0.32 });
  const black = new THREE.MeshStandardMaterial({ color: '#0c0c10', roughness: 0.15 }), fin = new THREE.MeshStandardMaterial({ map: TX.fin, bumpMap: TX.finB, bumpScale: 1.6, roughness: 0.6, side: THREE.DoubleSide }), claw = new THREE.MeshStandardMaterial({ color: '#3a3a42', roughness: 0.5 });
  const ringGeo = new THREE.SphereGeometry(1, 28, 20); ringGeo.rotateX(Math.PI / 2);   // poles front and back, so the stripes ring the body
  const sph = (m, sx, sy, sz, x = 0, y = 0, z = 0, geo = ringGeo) => { const o = new THREE.Mesh(geo, m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); return o; };
  const plain = new THREE.SphereGeometry(1, 20, 14), cone = new THREE.ConeGeometry(1, 1, 8), BY = 1.95, SIT = 0.3;   // SIT: how far it sits back on its haunches   // BY: how high the body rides. Low, on short thick legs
  const part = (geo, k) => { const g2 = geo.clone(), uv = g2.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * k); return g2; };   // a smaller part takes a smaller piece of the stripe sheet, so its bands stay as bold as the body's
  const headGeo = part(ringGeo, 0.95), tailGeo = part(ringGeo, 0.22);
  const body = new THREE.Group(); body.position.y = BY; body.rotation.x = -SIT; root.add(body);
  body.add(sph(skin, 2.1, 1.85, 2.3)); body.add(sph(skin, 1.9, 1.75, 1.7, 0, 0.5, 0.55)); body.add(sph(skin, 1.95, 1.7, 1.2, 0, 0.55, 1.3, tailGeo));   // the thick neck: the head grows out of the hump body.add(sph(skin, 1.95, 1.5, 1.5, 0, -0.35, -1.2)); body.add(sph(pale, 1.7, 1.0, 2.1, 0, -0.95, 0.3, plain));
  for (let k = 0; k < 11; k++) { const z = 1.7 - k * 0.4, top = z > 0.2 ? 0.45 + 1.7 * Math.sqrt(Math.max(0, 1 - ((z - 0.95) / 1.7) ** 2)) : 1.85 * Math.sqrt(Math.max(0, 1 - (z / 2.3) ** 2)); const s = new THREE.Mesh(cone, grey); s.scale.set(0.16, 0.5 - Math.abs(k - 4) * 0.02, 0.3); s.position.set(0, Math.max(top, 1.85 * Math.sqrt(Math.max(0, 1 - (z / 2.3) ** 2))) + 0.12, z); s.rotation.x = -0.35; body.add(s); }
  // head with its jaw: a striped dome over a pale bowl, hinged at the back, both lined in wet red so the open mouth is a deep cavity.
  // The dome's stripe sheet has its end points at the two sides of the head, just under the eyes: the bands run forward along the
  // top to the snout and curve round behind each eye, as in the reference.
  const half = (seg = 36) => { const g2 = new THREE.SphereGeometry(1, seg, 24, 0, Math.PI); g2.rotateZ(-Math.PI / 2); g2.rotateX(-Math.PI / 2); return g2; };   // the upper half of a ball whose poles point left and right
  const domeGeo = half(), bowlGeo = half(); bowlGeo.rotateZ(Math.PI);
  const redIn = new THREE.MeshStandardMaterial({ color: '#7a3036', bumpMap: TX.mouthB, bumpScale: 2.5, roughness: 0.26, side: THREE.BackSide }), lip = new THREE.MeshStandardMaterial({ color: '#cdbfc3', roughness: 0.3 });
  const socket = new THREE.MeshStandardMaterial({ color: '#4a4b52', bumpMap: TX.paleB, bumpScale: 3, roughness: 0.85 }), glint = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const HW = 1.8, HL = 1.65, HZ = 0.6, rimGeo = new THREE.TorusGeometry(1, 0.085, 10, 40, Math.PI); rimGeo.rotateX(Math.PI / 2); rimGeo.rotateY(Math.PI);   // HW, HL: half width and half length of the mouth; rim: the front half of its edge
  const head = new THREE.Group(); head.position.set(0, 0.35, 2.0); body.add(head);
  head.add(sph(skin, HW, 1.95, HL, 0, 0, HZ, domeGeo)); head.add(sph(redIn, HW * 0.93, 1.75, HL * 0.93, 0, 0, HZ, domeGeo));
  { const r = sph(pale, HW * 0.99, 1.7, HL * 0.99, 0, 0.02, HZ, rimGeo); head.add(r); }
  const throat = new THREE.MeshStandardMaterial({ color: '#3d1519', roughness: 0.4 }); head.add(sph(throat, HW * 0.88, 1.3, 1.1, 0, 0.0, HZ - 0.7, plain)); // the dark back of the mouth
  const jaw = new THREE.Group(); jaw.position.set(0, -0.02, -0.2); head.add(jaw);
  jaw.add(sph(pale, HW * 0.97, 1.2, HL * 0.97, 0, 0, HZ + 0.2, bowlGeo)); jaw.add(sph(redIn, HW * 0.9, 1.05, HL * 0.9, 0, 0, HZ + 0.2, bowlGeo));
  { const r = sph(pale, HW * 0.97, 1.9, HL * 0.97, 0, -0.02, HZ + 0.2, rimGeo); jaw.add(r); }
  { const tg = sph(pink, 1.0, 0.3, 1.25, 0, -0.42, HZ + 0.25, plain); tg.rotation.x = -0.12; jaw.add(tg); jaw.add(sph(pink, 0.6, 0.22, 0.6, 0, -0.34, HZ + 1.05, plain)); }
  for (let k = 0; k < 17; k++) { const a = -1.4 + k * 0.175, big = 0.75 + 0.45 * Math.cos(a * 1.1), up = new THREE.Mesh(cone, tooth); up.scale.set(0.105 * big, 0.5 * big, 0.105 * big); up.position.set(Math.sin(a) * HW * 0.9, -0.22 * big, HZ + Math.cos(a) * HL * 0.9); up.rotation.x = Math.PI; up.rotation.z = Math.sin(a) * 0.12; head.add(up);
    const lo = new THREE.Mesh(cone, tooth); lo.scale.set(0.095 * big, 0.4 * big, 0.095 * big); lo.position.set(Math.sin(a + 0.08) * HW * 0.85, 0.16 * big, HZ + 0.2 + Math.cos(a + 0.08) * HL * 0.85); jaw.add(lo); }
  for (const sd of [-1, 1]) { const ex = sd * 1.5, ey = 0.85, ez = HZ + 0.25;   // the eye: a glossy ball with one highlight, in a dark wrinkled socket under a heavy lid
    head.add(sph(socket, 0.2, 0.46, 0.5, ex, ey, ez, plain)); head.add(sph(black, 0.26, 0.26, 0.26, ex + sd * 0.06, ey, ez + 0.02, plain)); head.add(sph(glint, 0.04, 0.04, 0.04, ex + sd * 0.27, ey + 0.1, ez + 0.1, plain));
    const lid = sph(pale, 0.2, 0.16, 0.46, ex + sd * 0.06, ey + 0.3, ez, plain); lid.rotation.x = 0.2; head.add(lid);
    const ear = sph(fin, 0.5, 0.05, 1.3, sd * 2.15, 1.3, HZ - 1.05, plain); ear.rotation.set(0.2, sd * 0.5, sd * 1.1); ear.userData.k = 'earfin'; head.add(ear);   // long feathery ear fin sweeping back
    const cheek = sph(fin, 0.06, 0.8, 0.52, sd * 1.72, -0.75, HZ - 0.25, plain); cheek.rotation.set(0.35, 0, sd * 0.3); cheek.userData.k = 'cheekfin'; jaw.add(cheek);       // broad ribbed fin under the mouth corner
    const bar = sph(black, 0.025, 0.24, 0.07, sd * 1.52, -0.42, HZ + 0.95, plain); bar.rotation.z = -sd * 0.42; jaw.add(bar); }                   // the short dark bar on the chin
  // sculpted folds: soft rolls under the jaw and down the chest
  for (let k = 0; k < 4; k++) body.add(sph(pale, 1.7 - k * 0.1, 0.36, 1.0 - k * 0.08, 0, -0.55 - k * 0.3, 1.75 - k * 0.3, plain));
  for (const sd of [-1, 1]) for (let k = 0; k < 3; k++) { const f = sph(pale, 0.3, 0.9 - k * 0.12, 0.34, sd * (1.25 + k * 0.22), -0.55 - k * 0.1, 1.5 - k * 0.42, plain); f.rotation.z = sd * 0.5; body.add(f); }   // side folds behind the jaw
  // legs
  const foldGeo = part(new THREE.TorusGeometry(0.82, 0.14, 10, 24), 0.12); foldGeo.rotateX(Math.PI / 2); const legGeo = part(new THREE.CylinderGeometry(0.8, 0.9, 1.2, 16), 0.22), legs = [];
  for (const [x, z] of [[1.3, 1.2], [-1.3, 1.2], [1.4, -1.3], [-1.4, -1.3]]) { const L = new THREE.Group(); L.position.set(x, -0.6 + (z > 0 ? -0.42 : 0.36), z); L.userData.front = z > 0; body.add(sph(skin, z > 0 ? 1.0 : 1.25, z > 0 ? 1.15 : 1.3, z > 0 ? 1.05 : 1.45, x * (z > 0 ? 1.02 : 0.98), z > 0 ? -0.45 : -0.2, z > 0 ? z - 0.05 : z + 0.1, tailGeo)); const c = new THREE.Mesh(legGeo, skin); c.position.y = -0.55; L.add(c); { const roll = new THREE.Mesh(foldGeo, skin); roll.position.y = -0.95; L.add(roll); } L.add(sph(skin, 0.95, 0.75, 0.95, 0, 0.05, 0, tailGeo)); L.add(sph(pale, 0.95, 0.36, 1.1, 0, -1.2, 0.2, plain));   // shoulder and haunch: big rounded rolls over each leg
    for (let k = -1.5; k <= 1.5; k++) { const cl = new THREE.Mesh(cone, claw); cl.scale.set(0.09, 0.3, 0.09); cl.position.set(k * 0.36, -1.28, 1.22); cl.rotation.x = 1.9; L.add(cl); } body.add(L); legs.push(L); }
  // tail: a chain of shrinking segments
  const tail = []; let parent = body, off = [0, -0.75, -2.3];
  for (let k = 0; k < 6; k++) { const s = new THREE.Group(); s.position.set(off[0], off[1], off[2]); const r = 1.05 - k * 0.15; s.add(sph(skin, r, r * 0.9, 0.7, 0, 0, 0, tailGeo)); if (k < 5) { const sp = new THREE.Mesh(cone, grey); sp.scale.set(0.1, 0.3, 0.2); sp.position.y = r * 0.9; s.add(sp); }
    if (k === 5) { const f = new THREE.Mesh(cone, fin); f.scale.set(0.05, 0.9, 0.5); f.position.z = -0.6; f.rotation.x = -1.57; s.add(f); } parent.add(s); parent = s; tail.push(s); off = [0, k === 0 ? -0.18 : -0.06, -0.62]; }
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  // swap the rough code-built hide for the sculpted parts once they have loaded (teeth, eyes, fins, spikes, claws and tail stay)
  let gone = false, sculpted = false; const hideMat = hideMaterial();
  loadSculpt().then((parts) => { if (!parts || gone) return; const put = (grp, geo, sc = 1) => { const m = new THREE.Mesh(geo, hideMat); m.castShadow = m.receiveShadow = true; m.userData.shared = true; m.scale.setScalar(sc); grp.add(m); };
    // the small parts take the place, turn and stretch of the simple shapes they replace
    const swap = (c, geo, fat = 1, tall = 1, dy = 0, dz = 0) => { if (!geo) return; const m = new THREE.Mesh(geo, hideMat); m.position.copy(c.position); m.position.y += dy; m.position.z += dz; m.rotation.copy(c.rotation); m.scale.set(c.scale.x * fat, c.scale.y * tall, c.scale.z * fat); m.castShadow = m.receiveShadow = true; m.userData.shared = true; c.parent.add(m); c.visible = false; };
    const olds = []; root.traverse((o) => { if (o.isMesh) olds.push(o); });
    for (const c of olds) { if (c.material === tooth) swap(c, parts.tooth, 1.55); else if (c.material === claw) swap(c, parts.claw, 1.5, 1.35, 0.08, 0.14); else if (c.material === grey) swap(c, parts.spike, 1.7, 2.0, 0.28, 0);
      else if (c.material === fin) swap(c, c.userData.k ? parts[c.userData.k] : parts.tailfin); else if (c.material === skin && tail.includes(c.parent)) swap(c, parts.tailseg); }
    for (const c of [...body.children]) if (c.isMesh && (c.material === skin || c.material === pale)) c.visible = false;
    for (const c of [...head.children, ...jaw.children]) if (c.isMesh && (c.geometry === domeGeo || c.geometry === bowlGeo || c.geometry === rimGeo)) c.visible = false;
    for (const L of legs) { for (const c of L.children) if (c.isMesh && !c.userData.shared) c.visible = false; put(L, parts.leg); }
    put(body, parts.body); put(head, parts.head); put(jaw, parts.jaw); sculpted = true; });

  const J = { hx: 0, hy: 0, jaw: 0.14, by: BY, bz: 0, br: 0, bs: 1, roll: 0 }, legA = [0, 0, 0, 0]; let t = 0, ph = 0;
  const to = (cur, goal, dt, sp = 9) => cur + (goal - cur) * Math.min(1, dt * sp);
  /** mode: 'idle' | 'walk' | 'bite' | 'gulp' | 'dead'; p = 0..1 through a bite or gulp; speed = ground speed for the walk */
  function animate(dt, mode, p = 0, speed = 1.3) {
    t += dt; let hx = 0, hy = 0, jw = 0.14 + Math.sin(t * 1.3) * 0.05, by = BY, bz = 0, br = 0, bs = 1 + Math.sin(t * 1.6) * 0.015, roll = 0, sway = 0.12, lg = [0, 0, 0, 0];
    if (mode === 'idle') { hy = Math.sin(t * 0.6) * 0.16; hx = Math.sin(t * 0.9) * 0.04; }
    else if (mode === 'walk') { ph += dt * (2.2 + speed * 1.5); const s = Math.sin(ph); lg = [s * 0.5, -s * 0.5, -s * 0.5, s * 0.5]; by = BY + Math.abs(Math.cos(ph)) * 0.13; br = s * 0.045; hx = Math.cos(ph * 2) * 0.05; hy = s * 0.06; sway = 0.3; }
    else if (mode === 'bite') { if (p < 0.5) { const e = Math.sin(p / 0.5 * Math.PI / 2); hx = -0.5 * e; jw = 0.14 + 0.95 * e; bz = -0.35 * e; lg = [-0.2 * e, -0.2 * e, 0.1 * e, 0.1 * e]; } else if (p < 0.68) { const e = (p - 0.5) / 0.18; hx = -0.5 + 0.95 * e; jw = 1.09 * (1 - e); bz = -0.35 + 1.35 * e; lg = [0.35 * e, 0.35 * e, -0.2 * e, -0.2 * e]; } else { const e = (p - 0.68) / 0.32; hx = 0.45 * (1 - e); jw = 0.02; bz = 1.0 * (1 - e); } sway = 0.4; }
    else if (mode === 'gulp') { const e = Math.sin(p * Math.PI); hx = -0.55 * e; jw = 0.02 + 0.1 * Math.abs(Math.sin(p * 12)) * e; bs = 1 + 0.06 * Math.sin(p * Math.PI * 3) * e; }
    else if (mode === 'dead') { roll = 1.35; by = BY - 0.5; jw = 0.7; hx = 0.2; sway = 0; lg = [0.4, -0.3, 0.3, -0.4]; bs = 1; }
    const sp = mode === 'bite' ? 22 : mode === 'dead' ? 2.2 : 8;
    J.hx = to(J.hx, hx, dt, sp); J.hy = to(J.hy, hy, dt, sp); J.jaw = to(J.jaw, jw, dt, sp); J.by = to(J.by, by, dt, sp); J.bz = to(J.bz, bz, dt, sp); J.br = to(J.br, br, dt, sp); J.bs = to(J.bs, bs, dt, sp); J.roll = to(J.roll, roll, dt, 2.2);
    head.rotation.set(J.hx + SIT * 0.8, J.hy, 0); jaw.rotation.x = J.jaw; body.position.set(0, J.by, J.bz); body.rotation.z = J.br + J.roll; body.scale.set(J.bs, J.bs, 1);
    legs.forEach((L, i) => { legA[i] = to(legA[i], lg[i], dt, mode === 'walk' ? 30 : 8); L.rotation.x = legA[i] + SIT; });
    tail.forEach((s, i) => { s.rotation.y = Math.sin(t * (mode === 'walk' ? 3 : 1.2) - i * 0.6) * sway * (0.5 + i * 0.15); s.rotation.x = i === 0 ? SIT + 0.12 : i === 1 ? 0.12 : -0.03; });
  }
  const mouth = (v) => jaw.localToWorld(v.set(0, 0.25, 0.9));
  const dispose = () => { gone = true; hideMat.dispose(); root.traverse((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); }); headGeo.dispose(); tailGeo.dispose(); for (const m of [skin, pale, grey, red, pink, tooth, black, fin, claw]) m.dispose(); socket.dispose(); glint.dispose(); redIn.dispose(); lip.dispose(); throat.dispose(); for (const t2 of Object.values(TX)) t2.dispose(); };
  return { obj: root, animate, mouth, dispose, joints: () => ({ ...J, legs: [...legA] }), sculpted: () => sculpted };
}

// Sounds, shaped after the reference clip's track: low step thuds (most energy under 60 Hz, one about every 0.65 s) and a roar
// (energy between 60 and 400 Hz, about 0.9 s). Made with WebAudio, no sound files.
export function jawSound(c, kind, vol = 1) {
  if (!c || vol <= 0.02) return; const t = c.currentTime + 0.01, out = c.createGain(); out.gain.value = Math.min(1, vol); out.connect(c.destination);
  const noise = (dur) => { const b = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const n = c.createBufferSource(); n.buffer = b; return n; };
  if (kind === 'step') {
    const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.16);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.45);
    const n = noise(0.2), f = c.createBiquadFilter(), ng = c.createGain(); f.type = 'lowpass'; f.frequency.value = 220; ng.gain.setValueAtTime(0.35, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.18); n.connect(f); f.connect(ng); ng.connect(out); n.start(t);
  } else {
    const dur = kind === 'gulp' ? 0.45 : kind === 'die' ? 1.6 : 0.95, f0 = kind === 'gulp' ? 70 : 120, g = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(420, t); lp.frequency.linearRampToValueAtTime(kind === 'die' ? 120 : 300, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.08); g.gain.setValueAtTime(0.5, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); lp.connect(g); g.connect(out);
    for (const [m, type] of [[1, 'sawtooth'], [1.51, 'sawtooth'], [0.5, 'square']]) { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0 * m, t); o.frequency.linearRampToValueAtTime(f0 * m * (kind === 'die' ? 0.45 : 0.72), t + dur); o.connect(lp); o.start(t); o.stop(t + dur + 0.05); }
    const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 27; lg.gain.value = 0.3; l.connect(lg); lg.connect(g.gain); l.start(t); l.stop(t + dur);   // growl flutter
    const n = noise(dur), bp = c.createBiquadFilter(), ng = c.createGain(); bp.type = 'bandpass'; bp.frequency.value = 260; bp.Q.value = 0.7; ng.gain.value = 0.5; n.connect(bp); bp.connect(ng); ng.connect(g); n.start(t);
  }
}

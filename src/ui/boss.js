// Stripe Jaw: a boss prototype (Thalrex, 2026-12-22: "a large behemoth that roams, can swallow soldiers whole, create the idle,
// and walk animations and then attack, its life only goes down if 7 or more soldiers are attacking"). Modelled in code after his
// pictures: a hunched zebra-striped beast with a huge toothy mouth, ear and chin fins, a row of grey back spikes, four stubby
// clawed legs and a thick tail. The parts hang on pivots so idle, walk, bite, gulp and fall are animated here, no files needed.
import * as THREE from 'three';

export const STRIPE_JAW = { name: 'Stripe Jaw', hp: 900, need: 7, r: 1.9, scale: 0.8, sense: 13, leash: 28, roam: 10, walk: 1.25, run: 2.5, biteCd: 3.4, dmg: 16, home: [19, -47], avoid: [[7.2, -40, 8.5], [24, -58, 6], [26, -40, 4.5]] };   // avoid: the Blue House, the keep and a cottage [x, z, r]

function stripes() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512; const g = cv.getContext('2d'); g.fillStyle = '#eceef1'; g.fillRect(0, 0, 256, 512);
  g.fillStyle = '#1b1c20'; let y = 14, k = 0;
  while (y < 505) { const th = 11 + ((k * 7) % 5) * 3, a = 5 + (k % 3) * 3, ph = k * 1.7, n = 1 + (k % 3); g.beginPath();
    for (let x = 0; x <= 256; x += 4) { const w = Math.sin(x / 256 * 6.2832 * n + ph) * a; x ? g.lineTo(x, y + w) : g.moveTo(x, y + w); }
    for (let x = 256; x >= 0; x -= 4) { const w = Math.sin(x / 256 * 6.2832 * n + ph) * a, t2 = th * (0.55 + 0.45 * Math.abs(Math.sin(x / 256 * 6.2832 + k))); g.lineTo(x, y + w + t2); }
    g.closePath(); g.fill(); y += th + 15 + (k % 4) * 3; k++; }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}

export function createStripeJaw() {
  const root = new THREE.Group(); root.name = 'stripe-jaw'; const tx = stripes();
  const skin = new THREE.MeshStandardMaterial({ map: tx, roughness: 0.75 }), pale = new THREE.MeshStandardMaterial({ color: '#e4e6ea', roughness: 0.8 }), grey = new THREE.MeshStandardMaterial({ color: '#9a9aa4', roughness: 0.8, flatShading: true });
  const red = new THREE.MeshStandardMaterial({ color: '#8e2f38', roughness: 0.6 }), pink = new THREE.MeshStandardMaterial({ color: '#d9808c', roughness: 0.6 }), tooth = new THREE.MeshStandardMaterial({ color: '#f4b991', roughness: 0.5 });
  const black = new THREE.MeshStandardMaterial({ color: '#0c0c10', roughness: 0.15 }), fin = new THREE.MeshStandardMaterial({ color: '#f3eeee', roughness: 0.7, side: THREE.DoubleSide }), claw = new THREE.MeshStandardMaterial({ color: '#3a3a42', roughness: 0.5 });
  const ringGeo = new THREE.SphereGeometry(1, 28, 20); ringGeo.rotateX(Math.PI / 2);   // poles front and back, so the stripes ring the body
  const sph = (m, sx, sy, sz, x = 0, y = 0, z = 0, geo = ringGeo) => { const o = new THREE.Mesh(geo, m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); return o; };
  const plain = new THREE.SphereGeometry(1, 20, 14), cone = new THREE.ConeGeometry(1, 1, 8);
  const body = new THREE.Group(); body.position.y = 2.25; root.add(body);
  body.add(sph(skin, 2.0, 1.85, 2.6)); body.add(sph(skin, 1.8, 1.7, 1.7, 0, 0.45, 0.95)); body.add(sph(pale, 1.6, 1.0, 2.0, 0, -0.95, 0.2, plain));
  for (let k = 0; k < 11; k++) { const z = 1.7 - k * 0.4, top = z > 0.2 ? 0.45 + 1.7 * Math.sqrt(Math.max(0, 1 - ((z - 0.95) / 1.7) ** 2)) : 1.85 * Math.sqrt(Math.max(0, 1 - (z / 2.6) ** 2)); const s = new THREE.Mesh(cone, grey); s.scale.set(0.16, 0.5 - Math.abs(k - 4) * 0.02, 0.3); s.position.set(0, Math.max(top, 1.85 * Math.sqrt(Math.max(0, 1 - (z / 2.6) ** 2))) + 0.12, z); s.rotation.x = -0.35; body.add(s); }
  // head with its jaw
  const head = new THREE.Group(); head.position.set(0, 0.5, 1.75); body.add(head);
  head.add(sph(skin, 1.6, 1.0, 1.65, 0, 0.55, 0.75, plain)); head.add(sph(red, 1.3, 0.62, 1.2, 0, -0.2, 0.7, plain));   // poles up and down here, so the stripes wrap round the snout
  const jaw = new THREE.Group(); jaw.position.set(0, -0.2, -0.1); head.add(jaw);
  jaw.add(sph(pale, 1.5, 0.55, 1.6, 0, -0.42, 0.9, plain)); jaw.add(sph(pink, 0.85, 0.16, 1.05, 0, 0.02, 0.95, plain));
  for (let k = 0; k < 13; k++) { const a = -1.35 + k * 0.225, up = new THREE.Mesh(cone, tooth); up.scale.set(0.11, 0.42, 0.11); up.position.set(Math.sin(a) * 1.22, -0.36, 0.75 + Math.cos(a) * 1.28); up.rotation.x = Math.PI; head.add(up);
    const lo = new THREE.Mesh(cone, tooth); lo.scale.set(0.1, 0.34, 0.1); lo.position.set(Math.sin(a) * 1.18, 0.16, 0.9 + Math.cos(a) * 1.28); jaw.add(lo); }
  for (const sd of [-1, 1]) { head.add(sph(new THREE.MeshStandardMaterial({ color: '#3a3b42', roughness: 0.7 }), 0.12, 0.34, 0.34, sd * 1.36, 0.62, 1.0, plain)); head.add(sph(black, 0.2, 0.2, 0.2, sd * 1.42, 0.62, 1.02, plain));
    const ear = new THREE.Mesh(cone, fin); ear.scale.set(0.08, 1.2, 0.34); ear.position.set(sd * 1.75, 1.05, 0.35); ear.rotation.set(0.5, 0, -sd * 1.25); head.add(ear);
    const chin = sph(fin, 0.07, 0.5, 0.32, sd * 1.15, -0.95, 0.7, plain); chin.rotation.z = sd * 0.3; jaw.add(chin); }
  // legs
  const legGeo = new THREE.CylinderGeometry(0.62, 0.7, 1.5, 14), legs = [];
  for (const [x, z] of [[1.2, 1.25], [-1.2, 1.25], [1.25, -1.2], [-1.25, -1.2]]) { const L = new THREE.Group(); L.position.set(x, -0.6, z); const c = new THREE.Mesh(legGeo, skin); c.position.y = -0.7; L.add(c); L.add(sph(pale, 0.78, 0.36, 0.95, 0, -1.5, 0.18, plain));
    for (let k = -1.5; k <= 1.5; k++) { const cl = new THREE.Mesh(cone, claw); cl.scale.set(0.09, 0.3, 0.09); cl.position.set(k * 0.3, -1.55, 1.05); cl.rotation.x = 1.9; L.add(cl); } body.add(L); legs.push(L); }
  // tail: a chain of shrinking segments
  const tail = []; let parent = body, off = [0, -0.55, -2.25];
  for (let k = 0; k < 6; k++) { const s = new THREE.Group(); s.position.set(off[0], off[1], off[2]); const r = 0.82 - k * 0.11; s.add(sph(skin, r, r * 0.9, 0.62)); if (k < 5) { const sp = new THREE.Mesh(cone, grey); sp.scale.set(0.1, 0.3, 0.2); sp.position.y = r * 0.9; s.add(sp); }
    if (k === 5) { const f = new THREE.Mesh(cone, fin); f.scale.set(0.05, 0.9, 0.5); f.position.z = -0.6; f.rotation.x = -1.57; s.add(f); } parent.add(s); parent = s; tail.push(s); off = [0, k === 0 ? -0.18 : -0.06, -0.62]; }
  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  const J = { hx: 0, hy: 0, jaw: 0.14, by: 2.25, bz: 0, br: 0, bs: 1, roll: 0 }, legA = [0, 0, 0, 0]; let t = 0, ph = 0;
  const to = (cur, goal, dt, sp = 9) => cur + (goal - cur) * Math.min(1, dt * sp);
  /** mode: 'idle' | 'walk' | 'bite' | 'gulp' | 'dead'; p = 0..1 through a bite or gulp; speed = ground speed for the walk */
  function animate(dt, mode, p = 0, speed = 1.3) {
    t += dt; let hx = 0, hy = 0, jw = 0.14 + Math.sin(t * 1.3) * 0.05, by = 2.25, bz = 0, br = 0, bs = 1 + Math.sin(t * 1.6) * 0.015, roll = 0, sway = 0.12, lg = [0, 0, 0, 0];
    if (mode === 'idle') { hy = Math.sin(t * 0.6) * 0.16; hx = Math.sin(t * 0.9) * 0.04; }
    else if (mode === 'walk') { ph += dt * (2.2 + speed * 1.5); const s = Math.sin(ph); lg = [s * 0.5, -s * 0.5, -s * 0.5, s * 0.5]; by = 2.25 + Math.abs(Math.cos(ph)) * 0.13; br = s * 0.045; hx = Math.cos(ph * 2) * 0.05; hy = s * 0.06; sway = 0.3; }
    else if (mode === 'bite') { if (p < 0.5) { const e = Math.sin(p / 0.5 * Math.PI / 2); hx = -0.5 * e; jw = 0.14 + 0.95 * e; bz = -0.35 * e; lg = [-0.2 * e, -0.2 * e, 0.1 * e, 0.1 * e]; } else if (p < 0.68) { const e = (p - 0.5) / 0.18; hx = -0.5 + 0.95 * e; jw = 1.09 * (1 - e); bz = -0.35 + 1.35 * e; lg = [0.35 * e, 0.35 * e, -0.2 * e, -0.2 * e]; } else { const e = (p - 0.68) / 0.32; hx = 0.45 * (1 - e); jw = 0.02; bz = 1.0 * (1 - e); } sway = 0.4; }
    else if (mode === 'gulp') { const e = Math.sin(p * Math.PI); hx = -0.55 * e; jw = 0.02 + 0.1 * Math.abs(Math.sin(p * 12)) * e; bs = 1 + 0.06 * Math.sin(p * Math.PI * 3) * e; }
    else if (mode === 'dead') { roll = 1.35; by = 1.7; jw = 0.7; hx = 0.2; sway = 0; lg = [0.4, -0.3, 0.3, -0.4]; bs = 1; }
    const sp = mode === 'bite' ? 22 : mode === 'dead' ? 2.2 : 8;
    J.hx = to(J.hx, hx, dt, sp); J.hy = to(J.hy, hy, dt, sp); J.jaw = to(J.jaw, jw, dt, sp); J.by = to(J.by, by, dt, sp); J.bz = to(J.bz, bz, dt, sp); J.br = to(J.br, br, dt, sp); J.bs = to(J.bs, bs, dt, sp); J.roll = to(J.roll, roll, dt, 2.2);
    head.rotation.set(J.hx, J.hy, 0); jaw.rotation.x = J.jaw; body.position.set(0, J.by, J.bz); body.rotation.z = J.br + J.roll; body.scale.set(J.bs, J.bs, 1);
    legs.forEach((L, i) => { legA[i] = to(legA[i], lg[i], dt, mode === 'walk' ? 30 : 8); L.rotation.x = legA[i]; });
    tail.forEach((s, i) => { s.rotation.y = Math.sin(t * (mode === 'walk' ? 3 : 1.2) - i * 0.6) * sway * (0.5 + i * 0.15); s.rotation.x = i === 0 ? -0.25 : -0.05; });
  }
  const mouth = (v) => jaw.localToWorld(v.set(0, 0.25, 0.9));
  const dispose = () => { root.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); for (const m of [skin, pale, grey, red, pink, tooth, black, fin, claw]) m.dispose(); tx.dispose(); };
  return { obj: root, animate, mouth, dispose, joints: () => ({ ...J, legs: [...legA] }) };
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

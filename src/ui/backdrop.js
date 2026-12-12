// Soft depth-of-field scenic backdrop (green hills + trees, a misty lake, warm light) painted procedurally on a canvas.
// A camera-attached quad drawn right after Game Dev's sky dome and before everything else (no depth write/test), so the
// island, the card and the post-process fog all behave as if it were the sky. It follows day/night (darker, bluer) and
// weather (greyer, mistier in rain/overcast/fog). No images, no external assets: just gradients and soft blobs.
import * as THREE from 'three';

function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Level 2 (Redwood Pond): the references sit in a warm, hazy cream sky with faint pines far off
function paintCream(N) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), R = rng(11);
  const blob = (x, y, r, col, a, sy = 1) => { g.save(); g.translate(x * N, y * N); g.scale(1, sy); const gr = g.createRadialGradient(0, 0, 0, 0, 0, r * N);
    gr.addColorStop(0, col.replace('A', a)); gr.addColorStop(0.55, col.replace('A', a * 0.55)); gr.addColorStop(1, col.replace('A', 0)); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r * N, 0, 6.2832); g.fill(); g.restore(); };
  const sky = g.createLinearGradient(0, 0, 0, N); sky.addColorStop(0, '#ecdcd2'); sky.addColorStop(0.35, '#f4e8de'); sky.addColorStop(0.55, '#f6eee6'); sky.addColorStop(0.75, '#efe4dc'); sky.addColorStop(1, '#e6d8d0');
  g.fillStyle = sky; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 30; i++) blob(R(), 0.34 + R() * 0.14, 0.03 + R() * 0.05, R() < 0.5 ? 'rgba(150,164,140,A)' : 'rgba(176,184,160,A)', 0.35, 1.8);   // far pines in haze
  blob(0.75, 0.15, 0.4, 'rgba(255,240,214,A)', 0.5); blob(0.25, 0.6, 0.5, 'rgba(255,250,244,A)', 0.5, 0.5);
  for (let i = 0; i < 10; i++) blob(R(), 0.82 + R() * 0.2, 0.12 + R() * 0.1, 'rgba(250,244,242,A)', 0.7);   // cloud bank below
  const small = document.createElement('canvas'); small.width = small.height = 72; const sg = small.getContext('2d'); sg.imageSmoothingQuality = 'high'; sg.drawImage(c, 0, 0, 72, 72);
  const out = document.createElement('canvas'); out.width = out.height = 256; const og = out.getContext('2d'); og.imageSmoothingQuality = 'high'; og.drawImage(small, 0, 0, 256, 256);
  return out;
}

function paint(N) {
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), R = rng(7);
  const blob = (x, y, r, col, a, sy = 1) => { g.save(); g.translate(x * N, y * N); g.scale(1, sy); const gr = g.createRadialGradient(0, 0, 0, 0, 0, r * N);
    gr.addColorStop(0, col.replace('A', a)); gr.addColorStop(0.55, col.replace('A', a * 0.55)); gr.addColorStop(1, col.replace('A', 0)); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, r * N, 0, 6.2832); g.fill(); g.restore(); };
  // sky / mist base: warm hazy light at the top-right, cooler green-grey toward the lake
  const sky = g.createLinearGradient(0, 0, 0, N); sky.addColorStop(0, '#74925a'); sky.addColorStop(0.2, '#a5b98a'); sky.addColorStop(0.4, '#d6dac4'); sky.addColorStop(0.5, '#d9d9d2');
  sky.addColorStop(0.62, '#bcc6b4'); sky.addColorStop(0.8, '#83a461'); sky.addColorStop(1, '#4f7a3a'); g.fillStyle = sky; g.fillRect(0, 0, N, N);
  // distant forested hills (dark green ellipses, hazier toward the horizon)
  for (let i = 0; i < 9; i++) blob(0.05 + i * 0.12 + R() * 0.05, 0.08 + R() * 0.16, 0.2 + R() * 0.12, 'rgba(44,84,48,A)', 0.8, 0.62);
  for (let i = 0; i < 7; i++) blob(i * 0.16 + R() * 0.08, 0.3 + R() * 0.05, 0.17 + R() * 0.07, 'rgba(120,150,112,A)', 0.55, 0.45);   // far ridge in haze
  // tree crowns (bokeh-like clumps) along the shore, both sides
  for (let i = 0; i < 46; i++) { const side = R() < 0.55 ? 0 : 1, x = side ? 0.7 + R() * 0.3 : R() * 0.34, y = 0.12 + R() * 0.3;
    blob(x, y, 0.035 + R() * 0.05, R() < 0.5 ? 'rgba(52,92,52,A)' : 'rgba(96,138,70,A)', 0.55 + R() * 0.3); }
  // sunlit mist + warm light glow
  blob(0.78, 0.16, 0.38, 'rgba(255,238,190,A)', 0.4); blob(0.3, 0.46, 0.55, 'rgba(250,246,230,A)', 0.55, 0.38);
  // lake: pale glassy band with soft horizontal reflections
  const lake = g.createLinearGradient(0, N * 0.44, 0, N * 0.66); lake.addColorStop(0, 'rgba(226,226,222,0)'); lake.addColorStop(0.35, 'rgba(214,218,214,0.85)'); lake.addColorStop(0.75, 'rgba(176,192,182,0.8)'); lake.addColorStop(1, 'rgba(150,176,140,0)');
  g.fillStyle = lake; g.fillRect(0, N * 0.42, N, N * 0.26);
  for (let i = 0; i < 16; i++) blob(R(), 0.47 + R() * 0.15, 0.1 + R() * 0.12, R() < 0.5 ? 'rgba(255,252,240,A)' : 'rgba(120,150,120,A)', 0.28, 0.12);
  // reflections of the hills in the water
  for (let i = 0; i < 6; i++) blob(R(), 0.55 + R() * 0.06, 0.12 + R() * 0.08, 'rgba(84,120,84,A)', 0.3, 0.18);
  // foreground meadow, big leaves on the left, a few pink blooms on the right (very out of focus)
  for (let i = 0; i < 12; i++) blob(R(), 0.78 + R() * 0.22, 0.12 + R() * 0.12, R() < 0.6 ? 'rgba(78,128,52,A)' : 'rgba(132,170,80,A)', 0.7, 0.7);
  for (let i = 0; i < 9; i++) blob(R() * 0.28, 0.58 + R() * 0.3, 0.05 + R() * 0.08, 'rgba(42,92,46,A)', 0.55, 1.5);
  for (let i = 0; i < 5; i++) blob(0.78 + R() * 0.2, 0.74 + R() * 0.2, 0.03 + R() * 0.04, 'rgba(244,150,176,A)', 0.8);
  blob(0.05, 0.9, 0.05, 'rgba(208,96,52,A)', 0.6);
  // second pass of blur: shrink + enlarge (works everywhere; ctx.filter is not available on iOS Safari)
  const small = document.createElement('canvas'); small.width = small.height = 72; const sg = small.getContext('2d'); sg.imageSmoothingQuality = 'high'; sg.drawImage(c, 0, 0, 72, 72);
  const out = document.createElement('canvas'); out.width = out.height = 256; const og = out.getContext('2d'); og.imageSmoothingQuality = 'high'; og.drawImage(small, 0, 0, 256, 256);
  return out;
}

export function createBackdrop(camera, scene, { dist = 150, style = 'meadow' } = {}) {
  const tex = new THREE.CanvasTexture(style === 'cream' ? paintCream(512) : paint(512)); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  const u = { tMap: { value: tex }, uTint: { value: new THREE.Color(1, 1, 1) }, uGrey: { value: 0 }, uMist: { value: new THREE.Color(0.9, 0.88, 0.9) }, uMistAmt: { value: 0.1 }, uGain: { value: 1 }, uUV: { value: new THREE.Vector4(1, 1, 0, 0) } };
  const mat = new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, fog: false, toneMapped: false, transparent: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tMap; uniform vec3 uTint, uMist; uniform float uGrey, uMistAmt, uGain; uniform vec4 uUV; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tMap, vUv * uUV.xy + uUV.zw).rgb; float l = dot(c, vec3(.299, .587, .114));
        c = mix(c, vec3(l), uGrey); c = mix(c, uMist, uMistAmt); gl_FragColor = vec4(c * uTint * uGain, 1.0); }` });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); mesh.name = 'ScenicBackdrop'; mesh.renderOrder = -999; mesh.frustumCulled = false; mesh.position.set(0, 0, -dist);
  camera.add(mesh); if (!camera.parent) scene.add(camera);
  const night = new THREE.Color(0.1, 0.13, 0.27), day = new THREE.Color(1, 1, 1), warm = new THREE.Color(1.0, 0.82, 0.66), tmp = new THREE.Color();
  /** s: { sunUp 0..1, exposure, overcast 0..1, darken 0..1, fog 0..1, azimuth (rad) } */
  function update(s) {
    const fov = THREE.MathUtils.degToRad(camera.fov), h = 2 * dist * Math.tan(fov / 2) * 1.12, w = h * camera.aspect;
    // a shifted view (camera.setViewOffset, used by house mode) looks off-centre: grow the quad so its edges stay off screen
    const V = camera.view && camera.view.enabled ? camera.view : null, fx = V ? Math.abs(V.offsetX) / V.fullWidth : 0, fy = V ? Math.abs(V.offsetY) / V.fullHeight : 0;
    mesh.scale.set(w * (1 + 2 * fx), h * (1 + 2 * fy), 1);
    // cover-crop the square painting to the screen aspect, with a gentle parallax from the camera's azimuth
    const a = camera.aspect, par = (s.azimuth || 0) * 0.03;
    if (a < 1) u.uUV.value.set(a, 1, THREE.MathUtils.clamp((1 - a) * 0.5 + par, 0, 1 - a), 0); else u.uUV.value.set(1, 1 / a, 0, (1 - 1 / a) * 0.5);
    const sun = THREE.MathUtils.clamp(s.sunUp ?? 1, 0, 1), dusk = 1 - Math.abs(sun * 2 - 1);   // 1 near the horizon
    tmp.copy(night).lerp(day, THREE.MathUtils.smoothstep(sun, 0.05, 0.55)); tmp.lerp(warm, dusk * 0.25 * (sun < 0.6 ? 1 : 0)); u.uTint.value.copy(tmp);
    const grey = Math.min(1, Math.max(s.overcast || 0, s.darken || 0) * 0.85 + (s.fog || 0) * 0.5);
    u.uGrey.value = grey * 0.8; u.uMistAmt.value = 0.04 + grey * 0.28 + (s.fog || 0) * 0.3;
    u.uMist.value.setRGB(0.78, 0.8, 0.84).multiplyScalar(0.35 + 0.65 * THREE.MathUtils.smoothstep(sun, 0.05, 0.6));
    u.uGain.value = (s.gain ?? 1) * (1 - 0.35 * grey) / Math.pow(Math.max(0.25, s.exposure || 1), 0.85);
  }
  return { mesh, update, uniforms: u, setVisible: (v) => { mesh.visible = v; } };
}

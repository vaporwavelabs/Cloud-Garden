// Floating Island creature — "Sprout", a little green bean who lives on the island.
// ES module for three.js r170 (vendored). Imports only `three` and the vendored GLTFLoader.
//
//   import { createCreature } from './creature/creature.js';
//   const creature = createCreature(scene, islandRoot, { loader });   // islandRoot = the island glTF scene
//   await creature.ready;
//   // every frame:  creature.update(dt);
//   creature.setBehavior('auto' | 'idle' | 'wander' | 'sleep' | 'fish' | 'cheer' | 'shiver' | 'relax');
//
// Several creatures (varieties from variantFrom(seed, packet)) can share one island; see README "Varieties and planting".
//   const c = spawnFromSeed(scene, islandRoot, [x, z], { loader, variant: variantFrom('Glowcap', 'Moondew') });
//
// All motion happens in islandRoot's local space (the creature is parented to islandRoot), so when physics
// spins / tilts / jiggles the island, the creature, his shadow blob, the fishing line, bobber and bubbles move with it.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadModelAsync } from '../ui/gltf-json.js';

const HERE = new URL('./', import.meta.url);

// Clip facts from the Blender build (src/clips.json). Walk is authored in place; root speed = stride / cycle.
export const CLIP_INFO = {
  Idle: { loop: true, dur: 2.4 }, Walk: { loop: true, dur: 0.8 }, SleepDown: { loop: false, dur: 1.2 },
  SleepLoop: { loop: true, dur: 3.0 }, WakeUp: { loop: false, dur: 1.4 }, Cast: { loop: false, dur: 1.4 },
  FishIdle: { loop: true, dur: 3.0 }, Catch: { loop: false, dur: 1.0 }, Cheer: { loop: true, dur: 1.2 },
  Shiver: { loop: true, dur: 0.4 }, FloatRing: { loop: true, dur: 2.4 }, Grow: { loop: false, dur: 1.6 },
};
export const WALK_STRIDE = 0.36;          // model units travelled per Walk cycle (two steps)
export const CAST_RELEASE = 0.868;        // s into Cast when the line leaves the rod
export const BEHAVIORS = ['auto', 'idle', 'wander', 'sleep', 'fish', 'cheer', 'shiver', 'relax', 'home', 'roof', 'grill', 'water', 'clouds', 'dance', 'swim', 'dive', 'float'];
// Dec 2026 (Level 3 lagoon, opts.lagoon from zones_l3.json): swim (paddles about, sometimes dives), dive (dives at every stop),
// float (drifts in the swim ring). opts.onRipple(x, z, strength, kind) tells the page where the water was touched
// (kind: 'splash' | 'wake' | 'bubble' | 'ring') so it can ripple and splash. Without a lagoon these fall back to 'water'.
// Dec 2026: home (goes inside, peeks out of the window, sleeps there at night), roof (climbs up and sits on the ridge),
// grill (fishes a cloud fish and grills it in front of the house), water (drinks / splashes at the spring), clouds
// (hops down onto the cloud sea, explores, floats back up in the swim ring)
export const SLOTS = ['head', 'back', 'hand', 'handL'];
const SOCKET_NODES = { head: 'Socket_Head', back: 'Socket_Back', hand: 'Socket_HandR', handL: 'Socket_HandL' };

const RAINY = new Set(['drizzle', 'rain', 'heavyrain', 'thunderstorm', 'tornado', 'sleet']);
const COLD = new Set(['snow', 'sleet']);
const STORMY = new Set(['thunderstorm', 'tornado', 'windy']);
export const HOT_HEAT = 0.2;              // weatherFx extra.heat (0..1) at/above which he counts as hot (~31.6 °C with liveWeather's ramp)
export const HOT_TEMP_C = 31.5;           // or a temperature at/above this (°C)
export const WINDY_KMH = 45;              // wind at/above this sends him to shelter like the 'windy' state

// Default no-go zones (island-local x/z) for physics.html's SPH water, measured from physics.html setupFluid():
//   spring basin + clay ring: centre = emitLocal - emitDir*0.1, ring outer radius 0.2*1.25 + tube 0.035*1.25 = 0.29
//   stream bed: from emitLocal (-0.666, 1.266) along emitDir (-0.446, 0.895), channel half-width 0.11, carved to along = L+0.3 = 0.92
export const DEFAULT_AVOID_ZONES = [
  { id: 'spring-pool', type: 'circle', x: -0.621, z: 1.177, r: 0.29 },
  { id: 'stream', type: 'capsule', a: [-0.666, 1.266], b: [-1.077, 2.090], r: 0.12 },
];

function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const easeInOut = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => Math.min(1, Math.max(0, t));

// ================================================================== varieties: 5 seeds x 4 Vitamix packets = 20
// Seeds set the base colours, pattern, head prop, size and personality; packets set the glow, accent, back prop and
// temperament. All colours are sRGB hex. variantFrom(seed, packet) returns a plain object you can pass as `variant`.
export const SEEDS = {
  'Moss Pod': { key: 'moss-pod', bottom: '#4fc493', top: '#8fe14b', pattern: 'moss', patternColor: '#4f8f2a', patternAmount: 0.5, patternScale: 7,
    leafColor: null, pantsColor: null, feetColor: null, sproutColor: null, seedColor: '#7a8f3a', head: 'hat', scale: 1.0, glowAtNight: 0, glowPattern: 0.6,
    personality: { walkSpeed: 1.0, likesRain: 0.55, likesHeat: 0.35, likesCold: 0.3, nocturnal: false } },
  'Ember Bean': { key: 'ember-bean', bottom: '#e0663c', top: '#ffb653', pattern: 'stripes', patternColor: '#b9442c', patternAmount: 0.55, patternScale: 9,
    leafColor: '#c9702a', pantsColor: '#8a3b2a', feetColor: '#d4552f', sproutColor: '#ff8a3d', seedColor: '#c4532b', head: 'ember', scale: 0.96, glowAtNight: 0.1, glowPattern: 0.5,
    personality: { walkSpeed: 1.1, likesRain: 0.1, likesHeat: 0.95, likesCold: 0.05, nocturnal: false } },
  'Glowcap': { key: 'glowcap', bottom: '#3aa3b8', top: '#82e2d6', pattern: 'spots', patternColor: '#e9fbff', patternAmount: 0.85, patternScale: 8,
    leafColor: '#2f8f8a', pantsColor: '#245e7a', feetColor: '#3b8fb0', sproutColor: '#7fe8e0', seedColor: '#2f9fb0', head: 'mushroom', scale: 1.04, glowAtNight: 0.45, glowPattern: 1.0,
    personality: { walkSpeed: 0.92, likesRain: 0.8, likesHeat: 0.2, likesCold: 0.4, nocturnal: true } },
  'Petal Pearl': { key: 'petal-pearl', bottom: '#f0a6c2', top: '#fff0f4', pattern: 'freckles', patternColor: '#ff7fa6', patternAmount: 0.6, patternScale: 15,
    leafColor: '#e889ad', pantsColor: '#c76a96', feetColor: '#f08fb3', sproutColor: '#ffb3cf', seedColor: '#f5cfe0', head: 'crown', scale: 0.92, glowAtNight: 0.05, glowPattern: 0.6,
    personality: { walkSpeed: 0.9, likesRain: 0.45, likesHeat: 0.55, likesCold: 0.3, nocturnal: false } },
  'Frost Nut': { key: 'frost-nut', bottom: '#8cc3e4', top: '#eef9ff', pattern: 'frost', patternColor: '#ffffff', patternAmount: 0.7, patternScale: 10,
    leafColor: '#7fb3a8', pantsColor: '#5b7fa6', feetColor: '#7fb0d6', sproutColor: '#c9f0ff', seedColor: '#a87a4a', head: 'acorn', scale: 0.98, glowAtNight: 0.1, glowPattern: 0.7,
    personality: { walkSpeed: 0.88, likesRain: 0.4, likesHeat: 0.0, likesCold: 1.0, nocturnal: false } },
};
export const PACKETS = {
  Sunburst: { key: 'sunburst', title: 'Sunny', accent: '#ffc83d', glow: '#ffb02e', glowAtNight: 0.25, back: 'sunflower', temperament: 'cheerful',
    mods: { walkSpeed: 1.05, likesHeat: 0.2, cheer: 2.0 } },
  Moondew: { key: 'moondew', title: 'Dewy', accent: '#a9b8ff', glow: '#8fd8ff', glowAtNight: 0.8, back: 'lantern', temperament: 'dreamy',
    mods: { walkSpeed: 0.94, nocturnal: true, sleepy: 1.3 } },
  Thunder: { key: 'thunder', title: 'Zappy', accent: '#ffe14d', glow: '#7fd4ff', glowAtNight: 0.45, back: 'stormcloud', temperament: 'zippy',
    mods: { walkSpeed: 1.15, likesRain: 0.35, restless: 1.6 } },
  Rainbow: { key: 'rainbow', title: 'Prism', accent: '#ff9ff3', glow: '#ff9ff3', glowAtNight: 0.4, back: 'pinwheel', temperament: 'playful', rainbow: true,
    mods: { cheer: 1.6, relax: 1.8 } },
  Nimbus: { key: 'nimbus', title: 'Fluffy', accent: '#e8f4ff', glow: '#bfe6ff', glowAtNight: 0.35, back: 'nimbus', temperament: 'floaty',
    mods: { walkSpeed: 1.0, likesRain: 0.25, relax: 1.5, sleepy: 1.1 } },
};
export const DEFAULT_PERSONALITY = { walkSpeed: 1, likesRain: 0.55, likesHeat: 0.35, likesCold: 0.3, nocturnal: false, cheer: 1, relax: 1, sleepy: 1, restless: 1 };
const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
function findIn(table, name) { if (!name) return null; const n = normName(name); for (const k in table) if (normName(k) === n || normName(table[k].key) === n) return [k, table[k]]; return null; }
const hexOf = (c) => '#' + c.getHexString();
export function variantFrom(seed, packet = null) {
  const S = findIn(SEEDS, seed); if (!S) throw new Error(`creature: unknown seed "${seed}" (one of ${Object.keys(SEEDS).join(', ')})`);
  const Pk = packet ? findIn(PACKETS, packet) : null; if (packet && !Pk) throw new Error(`creature: unknown packet "${packet}" (one of ${Object.keys(PACKETS).join(', ')})`);
  const [sName, s] = S, [pName, p] = Pk || [null, null];
  const pers = { ...DEFAULT_PERSONALITY, ...s.personality };
  if (p) for (const [k, v] of Object.entries(p.mods)) {
    if (typeof v === 'boolean') pers[k] = v;
    else if (k === 'likesRain' || k === 'likesHeat' || k === 'likesCold') pers[k] = clamp01(pers[k] + v);
    else pers[k] = (pers[k] ?? 1) * v;
  }
  // packet accent nudges the top colour and the pattern colour (subtle, keeps the seed readable)
  const top = new THREE.Color(s.top), pat = new THREE.Color(s.patternColor);
  if (p) { const acc = new THREE.Color(p.accent); top.lerp(acc, 0.1); pat.lerp(acc, 0.3); }
  return {
    id: s.key + (p ? '/' + p.key : ''), name: p ? `${p.title} ${sName}` : sName, seed: sName, packet: pName,
    bodyColor: hexOf(top), bodyColorBottom: s.bottom, pattern: s.pattern, patternColor: hexOf(pat), patternAmount: s.patternAmount, patternScale: s.patternScale,
    rainbow: !!(p && p.rainbow), leafColor: s.leafColor, pantsColor: s.pantsColor, feetColor: s.feetColor, sproutColor: s.sproutColor, seedColor: s.seedColor,
    emissive: p ? p.glow : s.patternColor, glowAtNight: Math.min(1, s.glowAtNight + (p ? p.glowAtNight : 0)), glowPattern: s.glowPattern,
    scale: s.scale, propSlots: { head: s.head, back: p ? p.back : null }, temperament: p ? p.temperament : 'easygoing', personality: pers,
  };
}
export const VARIETIES = Object.keys(SEEDS).flatMap((s) => Object.keys(PACKETS).map((p) => variantFrom(s, p)));
const PATTERNS = { none: 0, moss: 1, stripes: 2, spots: 3, freckles: 4, frost: 5 };
const col = (c, d = null) => (c == null ? d : c instanceof THREE.Color ? c.clone() : new THREE.Color(c));
function normalizeVariant(v) {
  if (v.seed && !v.bodyColor) v = { ...variantFrom(v.seed, v.packet), ...v };
  const top = col(v.bodyColor, new THREE.Color('#8fe14b'));
  const bottom = col(v.bodyColorBottom, top.clone().offsetHSL(0.03, 0, -0.14));
  const glow = v.glowAtNight ?? (v.emissive ? 0.4 : 0);
  return {
    ...v, top, bottom, pattern: PATTERNS[v.pattern] ?? 0, patternColor: col(v.patternColor, top.clone().offsetHSL(0, 0, -0.2)), patternAmount: v.patternAmount ?? 0.5,
    patternScale: v.patternScale ?? 8, rainbow: !!v.rainbow, leafColor: col(v.leafColor), pantsColor: col(v.pantsColor), feetColor: col(v.feetColor), sproutColor: col(v.sproutColor),
    seedColor: col(v.seedColor, new THREE.Color('#8a6a3a')), emissive: col(v.emissive, new THREE.Color('#ffffff')), glowAtNight: glow, glowPattern: v.glowPattern ?? 0.6,
    scale: v.scale ?? 1, propSlots: { head: null, back: null, ...(v.propSlots || {}) }, personality: { ...DEFAULT_PERSONALITY, ...(v.personality || {}) },
  };
}

// ---- body / leaf recolouring (shader patch: gradient from the bind-pose height + a procedural pattern + night glow).
// Programs are shared per pattern (customProgramCacheKey); each creature has its own uniforms.
const GLSL_NOISE = `
varying vec3 vVarPos;
uniform vec3 uVarA, uVarB, uPatCol, uGlowCol; uniform float uPatAmt, uPatScale, uGlow, uGlowBody, uGlowPat, uRainbow;
float vHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(vHash(i), vHash(i + vec3(1, 0, 0)), f.x), mix(vHash(i + vec3(0, 1, 0)), vHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(vHash(i + vec3(0, 0, 1)), vHash(i + vec3(1, 0, 1)), f.x), mix(vHash(i + vec3(0, 1, 1)), vHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float vDots(vec3 p, float r) { vec3 i = floor(p), f = fract(p); float d = 9.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 n = vec3(x, y, z);
    vec3 o = vec3(vHash(i + n), vHash(i + n + 7.13), vHash(i + n + 3.71)) * 0.7 + 0.15; d = min(d, length(n + o - f)); }
  return 1.0 - smoothstep(r - 0.07, r, d); }
vec3 vHue(float h) { return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
float varPattern(vec3 p) {
  float face = 1.0 - smoothstep(0.1, 0.16, p.z) * (1.0 - smoothstep(0.2, 0.26, abs(p.x))) * smoothstep(0.56, 0.6, p.y) * (1.0 - smoothstep(0.85, 0.89, p.y));   // keep eyes / beak / cheeks clear
#if VAR_PATTERN == 1
  return smoothstep(0.56, 0.74, vNoise(p * uPatScale)) * smoothstep(0.45, 0.8, p.y) * face;
#elif VAR_PATTERN == 2
  float s = sin((p.y * uPatScale + vNoise(p * 5.0) * 1.3) * 6.2832);
  return smoothstep(0.45, 0.85, s) * smoothstep(0.2, -0.02, p.z) * smoothstep(0.3, 0.42, p.y) * face;
#elif VAR_PATTERN == 3
  return vDots(p * uPatScale, 0.3) * smoothstep(0.42, 0.55, p.y) * face;
#elif VAR_PATTERN == 4
  float band = smoothstep(0.05, 0.18, p.z) * smoothstep(0.56, 0.6, p.y) * (1.0 - smoothstep(0.69, 0.73, p.y)) * smoothstep(0.08, 0.12, abs(p.x));
  return clamp(vDots(p * uPatScale, 0.3) * band + vDots(p * uPatScale * 0.5 + 3.1, 0.22) * smoothstep(0.75, 0.95, p.y) * 0.8, 0.0, 1.0);   // freckles + a few petal dots on top
#elif VAR_PATTERN == 5
  return clamp(smoothstep(0.64, 0.8, vNoise(p * uPatScale)) * face + smoothstep(0.84, 0.97, p.y + (vNoise(p * 9.0) - 0.5) * 0.12), 0.0, 1.0);
#else
  return 0.0;
#endif
}
`;
function patchBodyMaterial(m, U, pattern) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.defines = sh.defines || {}; sh.defines.VAR_PATTERN = pattern;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vVarPos;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvVarPos = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + GLSL_NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = mix(uVarA, uVarB, smoothstep(0.25, 0.95, vVarPos.y));
      float varM = varPattern(vVarPos) * uPatAmt;
      vec3 varPC = uRainbow > 0.5 ? mix(uPatCol, vHue(vVarPos.y * 2.2 + vVarPos.x * 0.9), 0.85) : uPatCol;
      diffuseColor.rgb = mix(diffuseColor.rgb, varPC, varM);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += mix(uGlowCol, varPC, uRainbow * 0.6) * uGlow * (uGlowBody + varM * uGlowPat);`);
  };
  m.customProgramCacheKey = () => 'sproutBody' + pattern;
  m.needsUpdate = true;
}
function patchLeafMaterial(m, U) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLeaf = U.uLeaf;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uLeaf;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb = uLeaf * clamp(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / 0.386, 0.55, 1.5);`);
  };
  m.customProgramCacheKey = () => 'sproutLeaf';
  m.needsUpdate = true;
}

// ================================================================== procedural props (model units; socket axes = model axes: +Y up, +Z forward)
// Each returns { obj, update(ctx), glow: [{m, base}], hidesSprout, moveWhenSleeping }. Geometry/materials belong to the prop.
const stdMat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: new THREE.Color(c), roughness: 0.5, ...o });
function cylBetween(a, b, r0, r1, m, seg = 8) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B);
  const g = new THREE.CylinderGeometry(r1, r0, L, seg); const mesh = new THREE.Mesh(g, m);
  mesh.position.copy(A).add(B).multiplyScalar(0.5); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return mesh;
}
function makeProp(kind, V) {
  const obj = new THREE.Group(); obj.name = 'Prop_' + kind; const glow = []; let update = null, hidesSprout = true, moveWhenSleeping = false;
  const em = (c, base, extra = {}) => { const m = stdMat(c, { emissive: new THREE.Color(c), emissiveIntensity: base, ...extra }); glow.push({ m, base }); return m; };
  if (kind === 'mushroom') {
    const capC = V && V.top ? V.bottom.clone().offsetHSL(0.03, 0.05, -0.12) : new THREE.Color('#3d7fd0');
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.33, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), stdMat(capC, { roughness: 0.42 }));
    cap.scale.set(1, 0.58, 1); cap.position.y = 0.0;
    const gill = new THREE.Mesh(new THREE.CircleGeometry(0.33, 28), stdMat('#f3ead8', { roughness: 0.8, side: THREE.DoubleSide })); gill.rotation.x = Math.PI / 2; gill.position.y = 0.002;
    const dm = em(V ? hexOf(V.patternColor) : '#e9fbff', 0.15, { roughness: 0.3 });
    const dots = new THREE.Group();
    const dg = new THREE.SphereGeometry(0.04, 10, 6);
    for (const [th, ph, s] of [[0.3, 0.5, 1], [1.6, 0.85, 0.8], [2.6, 0.45, 1.1], [3.7, 0.8, 0.9], [4.6, 0.4, 1], [5.6, 0.75, 0.85], [0, 1.25, 0.9], [2.1, 1.2, 0.75], [4.2, 1.15, 0.8]]) {
      const n = new THREE.Vector3(Math.cos(th) * Math.cos(ph), Math.sin(ph), Math.sin(th) * Math.cos(ph));
      const d = new THREE.Mesh(dg, dm); d.position.set(n.x * 0.33, n.y * 0.33 * 0.58, n.z * 0.33); d.scale.set(s, 0.4 * s, s);
      d.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(n.x, n.y / 0.58, n.z).normalize()); dots.add(d);
    }
    obj.add(cap, gill, dots); obj.rotation.set(0.08, 0, -0.06); moveWhenSleeping = true;
  } else if (kind === 'acorn') {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.3, 26, 10, 0, Math.PI * 2, 0, Math.PI / 2), stdMat('#8a5a33', { roughness: 0.85 }));
    cap.scale.set(1, 0.5, 1);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.028, 8, 32), stdMat('#6e4526', { roughness: 0.9 })); rim.rotation.x = Math.PI / 2;
    const stem = cylBetween([0, 0.13, 0], [0.025, 0.21, -0.01], 0.022, 0.015, stdMat('#5c3b20', { roughness: 0.9 }));
    const frost = new THREE.Mesh(new THREE.SphereGeometry(0.2, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2), stdMat('#f4fbff', { roughness: 0.35 }));
    frost.scale.set(1, 0.33, 1); frost.position.y = 0.085;
    obj.add(cap, rim, stem, frost); obj.rotation.set(0.06, 0, 0.08); moveWhenSleeping = true;
  } else if (kind === 'ember') {
    const prof = (s) => { const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(new THREE.Vector2(0.075 * s * Math.sin(Math.PI * Math.pow(t, 0.62)) * Math.pow(1 - t, 0.35) + 1e-4, t * 0.24 * s)); } return pts; };
    const outer = new THREE.Mesh(new THREE.LatheGeometry(prof(1), 14), em('#ff6a2a', 0.9, { roughness: 0.4 }));
    const inner = new THREE.Mesh(new THREE.LatheGeometry(prof(0.62), 12), em('#ffd25a', 1.2, { roughness: 0.4 })); inner.position.set(0, 0.01, 0.03);
    const flame = new THREE.Group(); flame.add(outer, inner); flame.position.y = 0.06; obj.add(flame);
    update = (c) => { const t = c.t; flame.scale.set(1 + 0.04 * Math.sin(t * 13), 1 + 0.09 * Math.sin(t * 17) + 0.05 * Math.sin(t * 29), 1); flame.rotation.z = 0.08 * Math.sin(t * 5) - c.walk * 0.1; flame.rotation.x = -c.walk * 0.25; };
  } else if (kind === 'sunflower') {
    const stemM = stdMat('#5f9b3a', { roughness: 0.6 });
    obj.add(cylBetween([0.05, -0.12, -0.03], [0.1, 0.42, -0.1], 0.013, 0.011, stemM));
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), stemM); leaf.scale.set(0.05, 0.012, 0.025); leaf.position.set(0.12, 0.12, -0.07); leaf.rotation.set(0.3, 0.4, -0.5); obj.add(leaf);
    const head = new THREE.Group(); head.position.set(0.1, 0.44, -0.11);
    const disk = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.06, 0.028, 20), stdMat('#6b3f1f', { roughness: 0.9 })); disk.rotation.x = Math.PI / 2; head.add(disk);
    const pm = em('#ffc83d', 0.05, { roughness: 0.5 }); const pg = new THREE.SphereGeometry(1, 10, 6);
    for (let i = 0; i < 13; i++) { const a = i / 13 * Math.PI * 2; const p = new THREE.Mesh(pg, pm); p.scale.set(0.022, 0.06, 0.008); p.position.set(Math.sin(a) * 0.1, Math.cos(a) * 0.1, -0.004); p.rotation.z = -a; head.add(p); }
    head.rotation.set(-0.5, 0.35, 0); obj.add(head);
    update = (c) => { head.rotation.z = 0.12 * Math.sin(c.t * 2.1) + c.walk * 0.1 * Math.sin(c.t * 7.85); };
  } else if (kind === 'lantern') {
    obj.add(cylBetween([0, -0.06, -0.02], [-0.13, 0.4, -0.15], 0.01, 0.008, stdMat('#8a5a33', { roughness: 0.7 })));
    const piv = new THREE.Group(); piv.position.set(-0.13, 0.4, -0.15);
    const string = cylBetween([0, 0, 0], [0, -0.06, 0], 0.003, 0.003, stdMat('#e8e2d0'));
    const glass = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), em('#cfeeff', 0.35, { roughness: 0.15, transparent: true, opacity: 0.92 })); glass.position.y = -0.115;
    const capT = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.022, 12), stdMat('#3a4a6a', { metalness: 0.4, roughness: 0.4 })); capT.position.y = -0.065;
    const moon = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.007, 6, 14, Math.PI * 1.2), em('#fff6c8', 0.8)); moon.position.y = -0.115; moon.rotation.z = 0.6;
    piv.add(string, capT, glass, moon); obj.add(piv);
    let ang = 0, vel = 0;
    update = (c) => { const drive = -c.walk * (0.35 + 0.15 * Math.sin(c.t * 7.85)) - (c.windKmh || 0) * 0.004; vel += ((drive - ang) * 30 - vel * 3.5) * c.dt; ang += vel * c.dt; piv.rotation.x = ang; piv.rotation.z = 0.05 * Math.sin(c.t * 1.3); };
  } else if (kind === 'stormcloud') {
    const cm = stdMat('#d6deea', { roughness: 0.95 });
    const cloud = new THREE.Group(); cloud.position.set(0.16, 0.62, -0.12);
    const sg = new THREE.SphereGeometry(1, 14, 10);
    for (const [x, y, z, r] of [[0, 0, 0, 0.07], [0.07, -0.01, 0.01, 0.055], [-0.07, -0.012, 0, 0.05], [0.02, 0.04, -0.01, 0.055], [-0.03, 0.02, 0.03, 0.045]]) { const s = new THREE.Mesh(sg, cm); s.position.set(x, y, z); s.scale.setScalar(r); cloud.add(s); }
    const sh = new THREE.Shape(); sh.moveTo(0.012, 0); sh.lineTo(-0.02, -0.045); sh.lineTo(0.0, -0.045); sh.lineTo(-0.018, -0.09); sh.lineTo(0.03, -0.035); sh.lineTo(0.01, -0.035); sh.lineTo(0.03, 0); sh.closePath();
    const boltM = em('#ffe14d', 0.6);
    const bolt = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.01, bevelEnabled: false }), boltM); bolt.position.set(0, -0.05, 0); cloud.add(bolt);
    // a stalk of mist so the cloud reads as 'carried' (it hovers off his back)
    obj.add(cloud);
    let flash = 0, next = 2;
    update = (c) => { cloud.position.y = 0.62 + 0.015 * Math.sin(c.t * 1.7); cloud.rotation.y = 0.15 * Math.sin(c.t * 0.6);
      next -= c.dt; if (next <= 0) { flash = 1; next = (c.storm ? 0.8 : 2.5) + Math.random() * 3; }
      flash = Math.max(0, flash - c.dt * 5); boltM.emissiveIntensity = (0.6 + 3 * flash) * (0.5 + 0.5 * c.glow + 0.3); };
  } else if (kind === 'nimbus') {
    // a little white rain-cloud that rides along over the Sprout's shoulder (the cloud it can summon big in the Lowlands)
    const cm = em('#ffffff', 0.18, { roughness: 0.95 });
    const cloud = new THREE.Group(); cloud.position.set(0.15, 0.6, -0.12);
    const sg = new THREE.SphereGeometry(1, 14, 10);
    for (const [x, y, z, r] of [[0, 0, 0, 0.075], [0.075, -0.012, 0.01, 0.06], [-0.075, -0.014, 0, 0.055], [0.025, 0.045, -0.01, 0.06], [-0.035, 0.025, 0.03, 0.05], [0.04, 0.01, 0.045, 0.045]]) { const s = new THREE.Mesh(sg, cm); s.position.set(x, y, z); s.scale.setScalar(r); cloud.add(s); }
    const dropM = em('#9fd8ff', 0.5, { transparent: true, opacity: 0.9 }), drops = [];
    for (let i = 0; i < 3; i++) { const d = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 4), dropM); d.position.set((i - 1) * 0.04, -0.07, 0.01); d.scale.y = 1.8; cloud.add(d); drops.push(d); }
    obj.add(cloud);
    update = (c) => { cloud.position.y = 0.6 + 0.02 * Math.sin(c.t * 1.4); cloud.rotation.y = 0.2 * Math.sin(c.t * 0.5); const s = 1 + 0.04 * Math.sin(c.t * 2.3); cloud.scale.set(s, 1 / s, s);
      drops.forEach((d, i) => { const ph = (c.t * 0.9 + i * 0.33) % 1; d.position.y = -0.07 - ph * 0.12; d.visible = ph < 0.85; }); };
  } else if (kind === 'pinwheel') {
    obj.add(cylBetween([0.05, -0.08, -0.03], [0.09, 0.4, -0.07], 0.008, 0.007, stdMat('#f2efe6', { roughness: 0.6 })));
    const hub = new THREE.Group(); hub.position.set(0.09, 0.41, -0.085);
    const cols = ['#ff5a6a', '#ffc83d', '#5fd06a', '#5aa8ff'];
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.095, 0.0); s.quadraticCurveTo(0.09, 0.06, 0.0, 0.095 * 0.35); s.closePath();
      const b = new THREE.Mesh(new THREE.ShapeGeometry(s), em(cols[i], 0.08, { side: THREE.DoubleSide, roughness: 0.45 })); b.rotation.z = i * Math.PI / 2; hub.add(b);
    }
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), stdMat('#ffffff')); hub.add(pin);
    obj.add(hub); let spin = 0;
    update = (c) => { spin += (2 + (c.windKmh || 0) * 0.12 + c.walk * 7) * c.dt; hub.rotation.z = -spin; };
  } else return null;
  obj.traverse((n) => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
  return { kind, obj, update, glow, hidesSprout, moveWhenSleeping };
}
function disposeTree(obj, keep = null) {
  obj.traverse((n) => {
    if (n.geometry && !(keep && keep.has(n.geometry))) n.geometry.dispose();
    const ms = n.material ? (Array.isArray(n.material) ? n.material : [n.material]) : [];
    for (const m of ms) { for (const k in m) if (m[k] && m[k].isTexture && !(keep && keep.has(m[k]))) m[k].dispose(); m.dispose(); }
  });
}

// ================================================================== shared assets (one GLB load, refcounted) + walkmap cache
const ASSETS = new Map();     // url -> { promise, gltf, refs, shared: Set<geometry|texture|material> }
/** The animation clips of an already loaded creature model (for copies shown elsewhere, e.g. the Lowlands). */
export function loadedCreatureClips() { for (const a of ASSETS.values()) if (a.gltf && a.gltf.animations && a.gltf.animations.length) return a.gltf.animations; return []; }
function acquireAsset(url, loader) {
  let a = ASSETS.get(url);
  if (!a) {
    a = { refs: 0, gltf: null, shared: new Set(), dead: false };
    a.promise = loadModelAsync(loader || new GLTFLoader(), url).then((g) => {
      a.gltf = g;
      g.scene.traverse((n) => {
        if (n.geometry) a.shared.add(n.geometry);
        for (const m of n.material ? (Array.isArray(n.material) ? n.material : [n.material]) : []) { a.shared.add(m); for (const k in m) if (m[k] && m[k].isTexture) a.shared.add(m[k]); }
      });
      if (a.dead) freeAsset(a);
      return a;
    });
    a.promise.catch(() => { if (ASSETS.get(url) === a) ASSETS.delete(url); });
    ASSETS.set(url, a);
  }
  a.refs++; return a;
}
function freeAsset(a) { for (const r of a.shared) if (r.dispose) r.dispose(); a.shared.clear(); }
function releaseAsset(url, a) {
  if (!a || --a.refs > 0) return;
  if (ASSETS.get(url) === a) ASSETS.delete(url);
  a.dead = true; if (a.gltf) freeAsset(a);
}
/** Start loading the creature GLB early (optional). Returns a promise. */
export function preloadCreature(url = new URL('creature.gltf', HERE).href, loader = null) { const a = acquireAsset(url, loader); return a.promise.finally(() => releaseAsset(url, a)).then(() => undefined); }
const WALKMAPS = new Map();
function loadWalkmap(url) {
  if (!WALKMAPS.has(url)) WALKMAPS.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error('walkmap ' + r.status); return r.json(); }).catch((e) => { WALKMAPS.delete(url); throw e; }));
  return WALKMAPS.get(url);
}
// SkeletonUtils.clone equivalent: the clone shares geometry (and, until we swap them, materials) with the source
function parallelTraverse(a, b, cb) { cb(a, b); for (let i = 0; i < a.children.length; i++) parallelTraverse(a.children[i], b.children[i], cb); }
function cloneSkinned(src) {
  const map = new Map(), clone = src.clone();
  parallelTraverse(src, clone, (a, b) => map.set(a, b));
  clone.traverse((n) => {
    if (!n.isSkinnedMesh) return;
    let s = null; for (const [a, b] of map) if (b === n) { s = a; break; }
    n.skeleton = s.skeleton.clone(); n.bindMatrix.copy(s.bindMatrix);
    n.skeleton.bones = s.skeleton.bones.map((b) => map.get(b));
    n.bind(n.skeleton, n.bindMatrix);
  });
  return clone;
}

// ================================================================== colony: everything shared by the creatures on one island
// (walk grid, avoid zones, height field, fishing / sleeping slots and who has claimed them). One per islandRoot.
const COLONIES = new WeakMap();
function colonyFor(parent) {
  let c = COLONIES.get(parent);
  if (!c) {
    c = { members: [], nextId: 0, g: null, zones: null, avoidMargin: 0.06, mainComp: 0, fishSpots: [], spotSleep: null, spotShelter: null,
      sleepSlots: [], shelterSlots: [], HF: null, hfDone: false, claims: new Map(), AS: { g: null, came: null, stamp: null, closed: null, heap: null, hf: null, gen: 0 } };
    COLONIES.set(parent, c);
  }
  return c;
}
/** Shared state of the creatures living on `islandRoot`: members (their APIs), zones, spots and claims (read-only view). */
export function getColony(islandRoot) {
  const c = COLONIES.get(islandRoot); if (!c) return null;
  return { members: c.members.map((m) => m.api), avoidZones: (c.zones || []).map((z) => ({ ...z })), fishSpots: c.fishSpots.map((f) => ({ ...f })),
    sleepSlots: c.sleepSlots.map((s) => [...s]), shelterSlots: c.shelterSlots.map((s) => [...s]), claims: Object.fromEntries(c.claims) };
}
/** Plant a creature: creates it hidden at `at` ([x, z] island-local) and plays the seed -> Grow sequence. Returns the creature. */
export function spawnFromSeed(scene, islandRoot, at, opts = {}) {
  const c = createCreature(scene, islandRoot, { ...opts, spawn: at || true });
  return c;
}


export function createCreature(scene, islandRoot, opts = {}) {
  const o = {
    scale: 0.42, headwear: 'hat', fade: 0.35, url: new URL('creature.gltf', HERE).href,
    walkmapUrl: new URL('walkmap.json', HERE).href, walkmap: null, loader: null,
    groundNames: ['Grass_Top', 'Stepping_Stones'], castShadow: true, blobShadow: true,
    seed: (Math.random() * 1e9) | 0, isNight: null, debug: false, start: null, behavior: 'auto',
    avoidZones: DEFAULT_AVOID_ZONES, avoidMargin: 0.06,       // extra clearance (body half-width) added around every zone
    ground: 'heightfield', groundRes: 0.0125,                 // 'heightfield' (rasterised once at load) | 'raycast' (per query)
    offscreenThrottle: true,                                  // skip foot IK + run the mixer at 15 Hz while not rendered
    variant: null,                                            // variantFrom(seed, packet) or a partial variant object
    spawn: null,                                              // [x, z] (or true): start hidden and grow from a seed there
    separation: 0.4,                                          // keep-apart radius between creatures (island units at scale 0.42)
    personality: null,                                        // overrides on top of the variant's personality
    ...opts,
  };
  const V = o.variant ? normalizeVariant(o.variant) : null;
  if (V) { o.scale = (opts.scale ?? 0.42) * V.scale; if (opts.headwear == null && V.propSlots.head) o.headwear = V.propSlots.head; }
  const PERS = { ...DEFAULT_PERSONALITY, ...(V ? V.personality : {}), ...(o.personality || {}) };
  const custom = !!(V || o.personality);   // personality-driven choices only when asked for (old single creature unchanged)
  const parent = islandRoot || scene;
  const C = colonyFor(parent);
  const self = { id: ++C.nextId, api: null, pos: null, goal: null, k: o.scale / 0.42, loaded: false, walking: false, movable: false, h: 0, lie: [0, 0], onZones: null, makingWayFor: 0, requestWay: null };
  const rand = mulberry32(o.seed);
  const rr = (a, b) => a + (b - a) * rand();
  const SPEED = WALK_STRIDE / CLIP_INFO.Walk.dur * o.scale;   // island-local units / s at timeScale 1

  const root = new THREE.Group(); root.name = 'Creature';          // position + heading (island-local)
  const fx = new THREE.Group(); fx.name = 'CreatureFX';            // line, bobber, splash (island-local, not rotated)
  const api = { root, ready: null, state: {}, id: self.id, variant: V ? (o.variant.id ? o.variant : null) : null }; self.api = api;

  // ------------------------------------------------------------------ voice hooks (optional; nothing runs without a listener)
  // 'sprout:<name>' CustomEvents on api.root, plus o.voice.say() when a voice system (creature/voice.js) was passed.
  const VOICE_MOOD = { grow: 'grow', wake: 'yawn', sleep: 'sleepy', snore: 'snore', catch: 'catch', cheer: 'cheer', shiver: 'shiver', greet: 'greet' };
  let voiceOn = false, lastVoice = { catch: -9 }, nextSnore = 0, greetIn = 0;
  const hasListener = (type) => { const L = root._listeners && root._listeners[type]; return !!(L && L.length); };
  // Sprout Garden: gameplay events (catch / eat / drink / splash) for the needs + EXP layer; never throws into the brain
  function emitGame(name) { try { if (typeof o.onEvent === 'function') o.onEvent(name); } catch (e) { console.warn('sprout onEvent failed', e); } }
  function emitVoice(name, extra) {
    const type = 'sprout:' + name, mood = VOICE_MOOD[name] || name;
    if (!voiceOn && !o.onVoice && !hasListener(type)) return;   // zero cost when nobody listens
    const detail = { creature: api, id: self.id, mood, clip: clipName, ...extra };
    if (hasListener(type)) {
      const ev = new CustomEvent(type, { detail });
      Object.defineProperty(ev, 'target', { value: null, writable: true });   // three's dispatcher assigns event.target
      root.dispatchEvent(ev);
    }
    if (typeof o.onVoice === 'function') try { o.onVoice(type, detail); } catch (e) { console.warn(e); }
    if (voiceOn && o.voice.unlocked !== false) try { o.voice.say(api, mood); } catch (e) { console.warn(e); }   // never create audio before a user gesture
  }
  self.greet = () => { greetIn = 0.8 + Math.random() * 0.4; };   // a peer said hello: answer shortly
  let model, mixer, actions = {}, nodes = {}, bones = {}, grid, groundMeshes = [];
  let loaded = false, disposed = false, asset = null;

  // ------------------------------------------------------------------ state
  const pos = new THREE.Vector3(), tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
  let heading = 0, angVel = 0, desiredHeading = null, groundY = null;
  let path = null, pathIdx = 0, arriving = false, speedMul = 1;
  let desired = o.behavior, desiredToken = 0, task = null, taskName = '', clipName = '';
  let weather = 'clear', hot = false, windKmh = 0, windFromDeg = 0, wIntensity = 1, tempC = null, weatherCat = 'fair', hours = 12, simTime = 0;
  let frameNo = 0, lastSeen = -1, renderSeen = false, mixAcc = 0;
  const raycaster = new THREE.Raycaster(); raycaster.far = 20;

  // ------------------------------------------------------------------ animation (own weight blending)
  // three's crossFadeTo restarts fades from weight 1, which pops when a fade is interrupted. Here every switch
  // re-targets all actions linearly over the same duration, so the weights always sum to 1 and never jump.
  const W = new Map();   // action -> {w, from, to, t, d}
  let current = null;
  function play(name, { fade = o.fade, phase = null, timeScale = 1, restart = true } = {}) {
    const next = actions[name]; if (!next) return;
    const info = CLIP_INFO[name];
    const st = W.get(next);
    if (current === next && !restart) { next.setEffectiveTimeScale(timeScale); return; }
    if (st.w <= 1e-3 || !info.loop) { next.reset(); next.time = phase != null ? phase * info.dur : 0; }
    next.enabled = true; next.paused = false; next.setEffectiveTimeScale(timeScale); next.play();
    next.setLoop(info.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); next.clampWhenFinished = !info.loop;
    for (const [a, s] of W) { s.from = s.w; s.to = a === next ? 1 : 0; s.t = 0; s.d = Math.max(1e-3, fade); s.lw = -1; }
    const prev = clipName; current = next; clipName = name;
    if (name !== prev) {
      if (name === 'SleepDown') emitVoice('sleep');
      else if (name === 'WakeUp') emitVoice('wake');
      else if (name === 'Catch') { emitVoice('catch'); lastVoice.catch = simTime; }
      else if (name === 'Cheer' && simTime - lastVoice.catch > 1.6) emitVoice('cheer');   // not right after the catch chirp
      else if (name === 'Shiver') emitVoice('shiver');
      else if (name === 'SleepLoop') nextSnore = simTime + 6 + Math.random() * 6;
    }
  }
  const WL = [];   // [{a, s}] flat list for the per-frame loop
  function updateWeights(dt) {
    for (let k = 0; k < WL.length; k++) {
      const a = WL[k].a, s = WL[k].s;
      if (s.t < s.d) { s.t = Math.min(s.d, s.t + dt); s.w = s.from + (s.to - s.from) * (s.t / s.d); }
      if (s.w !== s.lw) { a.setEffectiveWeight(s.w); s.lw = s.w; }
      if (s.w <= 1e-4 && s.to === 0 && a.isRunning()) a.stop();
    }
  }
  const weightOf = (name) => (actions[name] ? W.get(actions[name]).w : 0);
  const finished = (name) => { const a = actions[name]; return a.time >= CLIP_INFO[name].dur - 1e-3 || (!a.isRunning() && a.paused); };
  const phaseOf = (name) => (actions[name].time % CLIP_INFO[name].dur) / CLIP_INFO[name].dur;

  // ------------------------------------------------------------------ tweens (props never pop)
  const tweens = [];
  function tween(d, fn, done) { tweens.push({ t: 0, d, fn, done }); }
  function scaleTo(obj, to, d = 0.25) {
    if (!obj) return; const from = obj.visible ? obj.scale.x : 0; obj.visible = true; obj.scale.setScalar(Math.max(1e-3, from));
    obj.userData._tw = (obj.userData._tw || 0) + 1; const id = obj.userData._tw;
    tween(d, (k) => { if (obj.userData._tw === id) obj.scale.setScalar(Math.max(1e-3, from + (to - from) * easeInOut(k))); },
      () => { if (obj.userData._tw === id && to === 0) obj.visible = false; });
  }

  // ------------------------------------------------------------------ walk grid / pathfinding
  // grid.walk/clear/h (JSON rows) are converted once to typed arrays: BASE (baked walkable), BLK (avoid zones),
  // OK = BASE && !BLK, COMP = connected component id of OK cells (so targets are always reachable).
  let NX = 0, NZ = 0, RES = 0.05, X0 = 0, Z0 = 0, BASE, BLK, OK, CLR, HGT, COMP;
  const bindGrid = () => { ({ NX, NZ, RES, X0, Z0, BASE, BLK, OK, CLR, HGT, COMP } = C.g); grid = C.grid; };
  function initGrid() {
    if (C.g) { bindGrid(); return; }
    C.grid = grid;
    NX = grid.nx; NZ = grid.nz; RES = grid.res; X0 = grid.x0; Z0 = grid.z0; const N = NX * NZ;
    BASE = new Uint8Array(N); BLK = new Uint8Array(N); OK = new Uint8Array(N); CLR = new Float32Array(N); HGT = new Float32Array(N); COMP = new Int32Array(N);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i; BASE[k] = grid.walk[j][i] === '1' ? 1 : 0; CLR[k] = grid.clear[j][i]; HGT[k] = grid.h[j][i]; }
    C.AS.g = new Float32Array(N); C.AS.came = new Int32Array(N); C.AS.stamp = new Uint32Array(N); C.AS.closed = new Uint32Array(N); C.AS.heap = new Int32Array(N * 8); C.AS.hf = new Float32Array(N * 8);
    C.g = { NX, NZ, RES, X0, Z0, BASE, BLK, OK, CLR, HGT, COMP };
  }
  const cellIdx = (x, z) => { const j = Math.round((z - Z0) / RES), i = Math.round((x - X0) / RES); return (j < 0 || i < 0 || j >= NZ || i >= NX) ? -1 : j * NX + i; };
  function cellOf(x, z) { return [Math.round((z - Z0) / RES), Math.round((x - X0) / RES)]; }
  function walkable(x, z) { const k = cellIdx(x, z); return k >= 0 && OK[k] === 1; }
  function clearance(x, z) { const k = cellIdx(x, z); return k >= 0 ? CLR[k] : 0; }
  function gridH(x, z) { const k = cellIdx(x, z); return k >= 0 ? HGT[k] : 0.7; }
  function nearestWalkable(x, z, comp = -1) {
    let best = null, bd = 1e9;
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i; if (OK[k] !== 1 || (comp >= 0 && COMP[k] !== comp)) continue;
      const cx = X0 + i * RES, cz = Z0 + j * RES, d = (cx - x) ** 2 + (cz - z) ** 2;
      if (d < bd) { bd = d; best = [cx, cz]; } }
    return best;
  }
  function lineClear(ax, az, bx, bz, peers = 0) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (RES * 0.5));
    for (let k = 0; k <= n; k++) { const t = k / Math.max(1, n), x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (!walkable(x, z)) return false;
      for (let q = 0; q < peers; q++) { const px = PEER[4 * q], pz = PEER[4 * q + 1], R = PEER[4 * q + 2] * 0.85, d = Math.hypot(x - px, z - pz);
        if (d < R && d < Math.hypot(ax - px, az - pz) - 0.02) return false; } }   // string-pulling must not cut through a peer
    return true;
  }
  // a peer's footprint: a point when standing, a short capsule (root -> head) while lying down. Writes the closest point to _cp.
  const _cp = { x: 0, z: 0 };
  function peerPoint(m, x, z) {
    const ex = m.lie ? m.lie[0] : 0, ez = m.lie ? m.lie[1] : 0, L2 = ex * ex + ez * ez;
    const t = L2 > 1e-8 ? clamp01(((x - m.pos.x) * ex + (z - m.pos.z) * ez) / L2) : 0;
    _cp.x = m.pos.x + ex * t; _cp.z = m.pos.z + ez * t; return _cp;
  }
  // ---- other creatures on the island (peers): positions as a flat list [x, z, R, ...] for A* / string-pulling
  // PEER: [x, z, soft radius, hard radius] per footprint point. Standing-still peers also get a hard radius (cells inside
  // are blocked for A*, unless he starts inside it); walking peers only a soft cost.
  const PEER = new Float32Array(4 * 8), HARD = 0.72;   // resting peers: brush past at 0.55 R (bodies ~touching) rather than give up in a narrow spot
  function gatherPeers() {
    let n = 0;
    const put = (x, z, R, hard) => { PEER[4 * n] = x; PEER[4 * n + 1] = z; PEER[4 * n + 2] = R * 1.2; const hr = HARD * R; PEER[4 * n + 3] = hard && !ignoreHard && Math.hypot(pos.x - x, pos.z - z) > hr ? hr : 0; n++; };
    for (const m of C.members) { if (m === self || !m.loaded || n >= 7) continue;
      const R = o.separation * (self.k + m.k) * 0.5;
      put(m.pos.x, m.pos.z, R, !m.walking);
      if (m.lie && Math.abs(m.lie[0]) + Math.abs(m.lie[1]) > 0.02) put(m.pos.x + m.lie[0], m.pos.z + m.lie[1], R, true); }
    return n;
  }
  function nearPeer(x, z, r) {
    for (const m of C.members) { if (m === self || !m.loaded) continue;
      if (Math.hypot(m.pos.x - x, m.pos.z - z) < r * (self.k + m.k) * 0.5) return true;
      if (m.goal && Math.hypot(m.goal[0] - x, m.goal[1] - z) < r * (self.k + m.k) * 0.5) return true; }
    return false;
  }
  // a peer stands in the way: some point of the path in the next ~0.45 comes closer than 0.85 R to its footprint (and
  // closer than he is now). Followers walking the same way don't count.
  function peerBlocking() {
    if (!path) return null;
    for (const m of C.members) {
      if (m === self || !m.loaded) continue;
      const R = o.separation * (self.k + m.k) * 0.5, Rc = (m.walking ? 0.85 : HARD) * R;
      let q = peerPoint(m, pos.x, pos.z); const d0 = Math.hypot(q.x - pos.x, q.z - pos.z);
      if (d0 > 0.45 + Rc) continue;
      if (m.walking && Math.sin(m.h) * Math.sin(heading) + Math.cos(m.h) * Math.cos(heading) > 0.5 && d0 > Rc) continue;
      let acc = 0;
      for (let k = pathIdx + 1; k < path.length && acc < 0.45; k++) {
        acc += Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]);
        if ((k - pathIdx) % 2) continue;
        q = peerPoint(m, path[k][0], path[k][1]); const d = Math.hypot(q.x - path[k][0], q.z - path[k][1]);
        if (d < Rc && d < d0 - 0.01) return m;
      }
    }
    return null;
  }
  // ---- greetings: two awake creatures meeting (closer than 0.9 after being apart > 1.3) say hello, 45 s cooldown per pair
  const AWAKE = (m) => m.loaded && !m.hidden && m.movable;
  function checkGreetings() {
    self.hidden = hidden;
    if (!AWAKE(self)) return;
    C.greets = C.greets || new Map();
    for (const m of C.members) {
      if (m === self || m.id < self.id || !m.greet) continue;   // each pair handled by the lower id
      const key = self.id + '-' + m.id, g = C.greets.get(key) || { near: true, last: -1e9 };   // start "near": no hello at spawn
      const d = Math.hypot(m.pos.x - pos.x, m.pos.z - pos.z);
      if (d > 1.3) g.near = false;
      else if (d < 0.9 && !g.near && AWAKE(m) && simTime - g.last > 45) { g.near = true; g.last = simTime; emitVoice('greet', { to: m.id }); m.greet(); }
      C.greets.set(key, g);
    }
  }
  // ---- making way: a walker whose way is shut by a standing peer asks it to step aside (out of his path, onto roomy ground)
  let wayReq = null, wayCool = 0, ignoreHard = false, waitingWalk = false;
  self.requestWay = (from, p) => {
    if (hidden || !loaded || self.walking || !self.movable || wayReq || simTime < wayCool) return false;
    // idle-ish tasks always step aside; a creature that is itself waiting to get through steps aside for a lower id (no standoffs)
    const easy = ['idle', 'wander', 'shelterIdle', 'shiver', 'cheer', 'makeWay', ''].includes(taskName) || desired !== 'auto';
    if (!easy && !(waitingWalk && from.id < self.id)) return false;
    wayReq = { from, path: p }; wayCool = simTime + 4; self.makingWayFor = from.id; desiredToken++; return true;
  };
  let wayAgreed = 0;   // simTime until which a peer has promised to step aside
  function askWay(p) {   // p: the path he'd take if resting peers weren't hard obstacles
    if (!p) return;
    for (const m of C.members) {
      if (m === self || !m.loaded || m.walking || !m.requestWay) continue;
      const R = o.separation * (self.k + m.k) * 0.5;
      for (let k = 0; k < p.length; k += 2) { const q = peerPoint(m, p[k][0], p[k][1]); if (Math.hypot(q.x - p[k][0], q.z - p[k][1]) < 0.85 * R) { if (m.requestWay(self, p) === true || m.makingWayFor === self.id) wayAgreed = simTime + 3.5; break; } }
    }
  }
  function* makeWayTask(req) {
    const tok = desiredToken, p = req.path || [];
    const pd = (x, z) => { let d = 9; for (let k = 0; k < p.length; k += 2) d = Math.min(d, Math.hypot(x - p[k][0], z - p[k][1])); return d; };
    const fr = req.from && req.from.pos, cands = [];
    for (let dj = -18; dj <= 18; dj++) for (let di = -18; di <= 18; di++) {
      const x = pos.x + di * RES, z = pos.z + dj * RES, r = Math.hypot(di, dj) * RES;
      if (r < 0.25 || r > 0.9 || !spotOK(x, z) || inZone(x, z, (C.avoidMargin || 0) + 0.04)) continue;
      const cl = clearance(x, z); if (cl < 0.12) continue;
      if (C.members.some((m) => m !== self && m.loaded && Math.hypot(m.pos.x - x, m.pos.z - z) < 0.4)) continue;
      const sc = Math.min(0.6, pd(x, z)) * 3 + Math.min(0.3, cl) - r * 0.8 + (fr ? 0.6 * Math.min(1, Math.hypot(x - fr.x, z - fr.z)) : 0);
      cands.push([sc, x, z]);
    }
    cands.sort((a, b) => b[0] - a[0]);
    let best = null;   // the best spot he can actually reach (without walking through the one he makes way for)
    for (let i = 0; i < Math.min(8, cands.length) && !best; i++) { const q = findPath(pos.x, pos.z, cands[i][1], cands[i][2]); if (q && q.length > 1) best = [cands[i][1], cands[i][2]]; }
    if (best) yield* walkTo(best[0], best[1], tok);
    if (!stopRequested(tok)) yield* idleTask(tok, rr(1.2, 2.2));
  }
  // last-resort personal space: if two creatures still end up closer than ~0.65 R (a squeeze, a re-plan through a
  // gap), the free one(s) drift apart slowly (<= 6 cm/s); planted feet re-step on their own. Sleepers/fishers never move.
  const MOVABLE = new Set(['Idle', 'Walk', 'Shiver', 'Cheer']);
  function separate(dt) {
    self.movable = !hidden && MOVABLE.has(clipName) && weightOf(clipName) > 0.9;
    if (!self.movable) return;
    for (const m of C.members) {
      if (m === self || !m.loaded) continue;
      const q = peerPoint(m, pos.x, pos.z), dx = pos.x - q.x, dz = pos.z - q.z, d = Math.hypot(dx, dz) || 1e-6, Rm = 0.85 * o.separation * (self.k + m.k) * 0.5;
      if (d >= Rm) continue;
      const share = m.movable ? 0.5 : 1, step = Math.min((Rm - d) * share, 0.06 * dt);
      const nx = pos.x + dx / d * step, nz = pos.z + dz / d * step;
      if (walkable(nx, nz)) { pos.x = nx; pos.z = nz; }
    }
  }
  // 0..1 speed factor: 1 when nobody is close ahead (along his facing), down to 0.12 at ~0.55 R
  function peerSlow() {
    const fx = Math.sin(heading), fz = Math.cos(heading); let s = 1;
    for (const m of C.members) {
      if (m === self || !m.loaded) continue;
      const q = peerPoint(m, pos.x, pos.z), dx = q.x - pos.x, dz = q.z - pos.z, d = Math.hypot(dx, dz) || 1e-6, R = o.separation * (self.k + m.k) * 0.5;
      if (d > R * 1.1 || (dx * fx + dz * fz) / d < 0.2) continue;
      s = Math.min(s, Math.max(0.12, clamp01((d - 0.55 * R) / (0.5 * R))));
    }
    return s;
  }
  // claims (fishing spots, sleeping / shelter slots): one per creature, released when the task ends
  let myClaim = null;
  function claim(key) { const c = C.claims.get(key); if (c != null && c !== self.id) return false; releaseClaim(); C.claims.set(key, self.id); myClaim = key; return true; }
  function releaseClaim() { if (myClaim != null && C.claims.get(myClaim) === self.id) C.claims.delete(myClaim); myClaim = null; }
  const claimedByOther = (key) => { const c = C.claims.get(key); return c != null && c !== self.id; };
  // ---- avoid zones (island-local x/z). {type:'circle',x,z,r} | {type:'capsule',a:[x,z],b:[x,z],r} | {type:'polygon',points:[[x,z],...]}; optional pad, id
  function zoneDist(zn, x, z) {   // signed-ish distance to the zone (<= 0 inside)
    if (zn.type === 'circle') return Math.hypot(x - zn.x, z - zn.z) - zn.r;
    if (zn.type === 'capsule') {
      const ax = zn.a[0], az = zn.a[1], dx = zn.b[0] - ax, dz = zn.b[1] - az, L2 = dx * dx + dz * dz || 1e-9;
      const t = clamp01(((x - ax) * dx + (z - az) * dz) / L2); return Math.hypot(x - ax - dx * t, z - az - dz * t) - zn.r;
    }
    if (zn.type === 'polygon') {
      const P = zn.points; let inside = false, md = 1e9;
      for (let a = 0, b = P.length - 1; a < P.length; b = a++) {
        const xa = P[a][0], za = P[a][1], xb = P[b][0], zb = P[b][1];
        if ((za > z) !== (zb > z) && x < (xb - xa) * (z - za) / (zb - za) + xa) inside = !inside;
        const dx = xb - xa, dz = zb - za, t = clamp01(((x - xa) * dx + (z - za) * dz) / (dx * dx + dz * dz || 1e-9));
        md = Math.min(md, Math.hypot(x - xa - dx * t, z - za - dz * t));
      }
      return inside ? -md : md;
    }
    return 1e9;
  }
  function validZone(zn) {
    if (!zn || typeof zn !== 'object') return false;
    if (zn.type === 'circle') return isFinite(zn.x) && isFinite(zn.z) && zn.r > 0;
    if (zn.type === 'capsule') return Array.isArray(zn.a) && Array.isArray(zn.b) && zn.r > 0 && [...zn.a, ...zn.b].every(isFinite);
    if (zn.type === 'polygon') return Array.isArray(zn.points) && zn.points.length >= 3 && zn.points.every((q) => isFinite(q[0]) && isFinite(q[1]));
    return false;
  }
  const inZone = (x, z, pad = null) => { for (const zn of C.zones) if (zoneDist(zn, x, z) <= (pad ?? zn.pad ?? C.avoidMargin)) return true; return false; };
  function ensureZones() { if (C.zones == null) { C.zones = (o.avoidZones || []).filter(validZone).map((z) => ({ ...z })); C.avoidMargin = o.avoidMargin; } }
  function rebuildBlocked() {
    if (!BASE) { if (C.g) bindGrid(); else return; }
    BLK.fill(0);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const k = j * NX + i; if (BASE[k] && C.zones.length && inZone(X0 + i * RES, Z0 + j * RES)) BLK[k] = 1; OK[k] = BASE[k] && !BLK[k] ? 1 : 0; }
    // connected components (8-neighbour with the same corner rule as A*); main = the biggest
    COMP.fill(-1); let id = 0, bestN = -1; const stack = C.AS.heap;
    for (let s0 = 0; s0 < OK.length; s0++) {
      if (OK[s0] !== 1 || COMP[s0] >= 0) continue;
      let sp = 0, n = 0; stack[sp++] = s0; COMP[s0] = id;
      while (sp) { const k = stack[--sp]; n++; const j = (k / NX) | 0, i = k - j * NX;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!dj && !di) continue; const nj = j + dj, ni = i + di;
          if (nj < 0 || ni < 0 || nj >= NZ || ni >= NX) continue; const nk = nj * NX + ni; if (OK[nk] !== 1 || COMP[nk] >= 0) continue;
          if (dj && di && (OK[j * NX + ni] !== 1 || OK[nj * NX + i] !== 1)) continue;
          COMP[nk] = id; stack[sp++] = nk; } }
      if (n > bestN) { bestN = n; C.mainComp = id; } id++;
    }
    validateSpots();
  }
  // fishing / sleeping spots must stay on reachable ground and the cast must not cross a zone
  function spotOK(x, z) { const k = cellIdx(x, z); return k >= 0 && OK[k] === 1 && COMP[k] === C.mainComp; }
  function snapSpot(x, z) { if (spotOK(x, z)) return [x, z]; return nearestWalkable(x, z, C.mainComp); }
  function validateSpots() {
    C.fishSpots = (grid.spots.fish || []).filter((f) => {
      const ax = f.x - f.dir[0] * 0.24, az = f.z - f.dir[1] * 0.24;
      if (!spotOK(f.x, f.z) || !spotOK(ax, az)) return false;
      for (let t = 0; t <= 1.0001; t += 0.05) { const px = f.x + f.dir[0] * 0.62 * t, pz = f.z + f.dir[1] * 0.62 * t; for (const zn of C.zones) if (!zn.fishable && zoneDist(zn, px, pz) <= 0) return false; }   // line over water (a fishable pond is fine)
      return true;
    });
    C.spotSleep = snapSpot(grid.spots.sleep.x, grid.spots.sleep.z);
    C.spotShelter = snapSpot(grid.spots.shelter.x, grid.spots.shelter.z);
    // Room for several creatures: one shared pool of resting slots near the tree. A lone creature still uses the
    // canonical spots; with company they use the pool, picked so that even with every slot occupied (each sleeper
    // grown by a walker's clearance) the yard stays in one piece - sleepers never wall off the west-corner passage
    // or the strip east of the spring pool.
    C.restSlots = pickRestSlots();
    C.sleepSlots = byDist(C.restSlots, C.spotSleep); C.shelterSlots = byDist(C.restSlots, C.spotShelter);
  }
  const byDist = (list, p) => (p ? [...list].sort((a, b) => Math.hypot(a[0] - p[0], a[1] - p[1]) - Math.hypot(b[0] - p[0], b[1] - p[1])) : [...list]);
  // a lying creature: a capsule from the root 0.22 along the lying direction
  const LIE = [0.97, 0.24], LIE_L = 0.22;
  function segDist(px, pz, x, z) { const t = Math.max(0, Math.min(1, ((px - x) * LIE[0] + (pz - z) * LIE[1]) / LIE_L)); return Math.hypot(px - x - LIE[0] * LIE_L * t, pz - z - LIE[1] * LIE_L * t); }
  function capDist(a, b) {
    const ex = LIE[0] * LIE_L, ez = LIE[1] * LIE_L;
    return Math.min(segDist(a[0], a[1], b[0], b[1]), segDist(a[0] + ex, a[1] + ez, b[0], b[1]), segDist(b[0], b[1], a[0], a[1]), segDist(b[0] + ex, b[1] + ez, a[0], a[1]));
  }
  function markFootprint(x, z, mark, r) {
    const bx = x + LIE[0] * LIE_L, bz = z + LIE[1] * LIE_L;
    const i0 = Math.max(0, Math.floor((Math.min(x, bx) - r - X0) / RES)), i1 = Math.min(NX - 1, Math.ceil((Math.max(x, bx) + r - X0) / RES));
    const j0 = Math.max(0, Math.floor((Math.min(z, bz) - r - Z0) / RES)), j1 = Math.min(NZ - 1, Math.ceil((Math.max(z, bz) + r - Z0) / RES));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (segDist(X0 + i * RES, Z0 + j * RES, x, z) < r) mark[j * NX + i] = 1;
  }
  // with `mark`ed cells removed: is the main component still one piece (bar a few slivers) and are the key points reachable?
  function stillConnected(mark, keys, total) {
    let seed = -1; for (const k of keys) if (k >= 0 && !mark[k]) { seed = k; break; }
    if (seed < 0) return false;
    const seen = new Uint8Array(OK.length), stack = C.AS.heap; let sp = 0, n = 0; stack[sp++] = seed; seen[seed] = 1;
    while (sp) { const k = stack[--sp]; n++; const j = (k / NX) | 0, i = k - j * NX;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!dj && !di) continue; const nj = j + dj, ni = i + di;
        if (nj < 0 || ni < 0 || nj >= NZ || ni >= NX) continue; const nk = nj * NX + ni;
        if (seen[nk] || OK[nk] !== 1 || mark[nk]) continue;
        if (dj && di && (OK[j * NX + ni] !== 1 || OK[nj * NX + i] !== 1 || mark[j * NX + ni] || mark[nj * NX + i])) continue;
        seen[nk] = 1; stack[sp++] = nk; } }
    let marked = 0; for (let k = 0; k < OK.length; k++) if (mark[k] && OK[k] === 1 && COMP[k] === C.mainComp) marked++;
    if (n < total - marked - Math.max(30, total * 0.03)) return false;   // tolerate slivers (~0.075 m²)
    return keys.every((k) => k < 0 || seen[k]);
  }
  const REST_CLEAR = 0.38, REST_GAP = 0.34, REST_MAX = 3;
  function pickRestSlots() {
    const S = C.spotSleep, H = C.spotShelter; if (!S && !H) return [];
    let total = 0; for (let k = 0; k < OK.length; k++) if (OK[k] === 1 && COMP[k] === C.mainComp) total++;
    const keys = C.fishSpots.map((f) => cellIdx(f.x - f.dir[0] * 0.24, f.z - f.dir[1] * 0.24)).filter((k) => k >= 0);
    const cands = [];
    for (let j = 0; j < NZ; j += 2) for (let i = 0; i < NX; i += 2) {
      const x = X0 + i * RES, z = Z0 + j * RES; if (!spotOK(x, z) || !spotOK(x + LIE[0] * LIE_L * 0.5, z + LIE[1] * LIE_L * 0.5)) continue;
      const d = Math.min(S ? Math.hypot(x - S[0], z - S[1]) : 9, H ? Math.hypot(x - H[0], z - H[1]) : 9);
      if (d > 1.3 || inZone(x, z, (C.avoidMargin || 0) + 0.06)) continue;
      cands.push([d, x, z]);
    }
    cands.sort((a, b) => a[0] - b[0]);
    const out = [], mark = new Uint8Array(OK.length);
    for (const [, x, z] of cands) {
      if (out.length >= REST_MAX) break;
      if (out.some((q) => capDist(q, [x, z]) < REST_GAP) || keys.some((k) => segDist(X0 + (k % NX) * RES, Z0 + ((k / NX) | 0) * RES, x, z) < REST_CLEAR)) continue;
      const trial = mark.slice(); markFootprint(x, z, trial, REST_CLEAR);
      if (!stillConnected(trial, keys, total)) continue;
      mark.set(trial); out.push([+x.toFixed(3), +z.toFixed(3)]);
    }
    return out.length ? out : [S || H];
  }
  function zonesChanged() {
    rebuildBlocked();
    for (const m of C.members) if (m.onZones) m.onZones();
    if (!C.members.includes(self)) onZonesChanged();
  }
  function onZonesChanged() {
    if (!loaded) return;
    // standing in a new zone, or the current path crosses one => re-plan (he walks out; walking out of a blocked cell is allowed)
    let bad = !walkable(pos.x, pos.z);
    if (path) for (let k = pathIdx; k < path.length && !bad; k += 2) if (!walkable(path[k][0], path[k][1])) bad = true;
    if (bad) desiredToken++;
    if (debugLine) updateDebugPath();
    if (debugZones) drawZones();
  }
  // ---- A* on typed arrays with a binary heap (no Maps, no per-node allocation)
  function findPath(ax, az, bx, bz) {
    let s0 = cellIdx(ax, az), g0 = cellIdx(bx, bz);
    if (s0 < 0 || OK[s0] !== 1) { const n = nearestWalkable(ax, az); if (!n) return null; s0 = cellIdx(n[0], n[1]); }
    const comp = COMP[s0];
    if (g0 < 0 || OK[g0] !== 1 || COMP[g0] !== comp) { const n = nearestWalkable(bx, bz, comp); if (!n) return null; g0 = cellIdx(n[0], n[1]); bx = n[0]; bz = n[1]; }
    const gen = ++C.AS.gen, G = C.AS.g, came = C.AS.came, stamp = C.AS.stamp, closed = C.AS.closed, heap = C.AS.heap, hf = C.AS.hf;
    const gj = (g0 / NX) | 0, gi = g0 - gj * NX;
    const H = (k) => { const j = (k / NX) | 0, i = k - j * NX; return Math.hypot(j - gj, i - gi); };
    let hn = 0;
    const push = (k, f) => { let c = hn++; heap[c] = k; hf[c] = f; while (c > 0) { const p = (c - 1) >> 1; if (hf[p] <= hf[c]) break; const tk = heap[p], tf = hf[p]; heap[p] = heap[c]; hf[p] = hf[c]; heap[c] = tk; hf[c] = tf; c = p; } };
    const pop = () => { const top = heap[0]; hn--; if (hn > 0) { heap[0] = heap[hn]; hf[0] = hf[hn]; let c = 0; while (true) { const l = 2 * c + 1, r = l + 1; let m = c; if (l < hn && hf[l] < hf[m]) m = l; if (r < hn && hf[r] < hf[m]) m = r; if (m === c) break; const tk = heap[m], tf = hf[m]; heap[m] = heap[c]; hf[m] = hf[c]; heap[c] = tk; hf[c] = tf; c = m; } } return top; };
    const np = gatherPeers();
    const peerCost = (nk) => { const cx = X0 + (nk % NX) * RES, cz = Z0 + ((nk / NX) | 0) * RES; let c = 0;
      for (let q = 0; q < np; q++) { const d = Math.hypot(cx - PEER[4 * q], cz - PEER[4 * q + 1]), R = PEER[4 * q + 2]; if (d < PEER[4 * q + 3]) return -1; if (d < R) c += 14 * (1 - d / R); } return c; };
    stamp[s0] = gen; G[s0] = 0; came[s0] = -1; push(s0, H(s0));
    let found = false;
    while (hn > 0 && hn < heap.length - 8) {
      const k = pop(); if (closed[k] === gen) continue; closed[k] = gen;
      if (k === g0) { found = true; break; }
      const j = (k / NX) | 0, i = k - j * NX;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!dj && !di) continue; const nj = j + dj, ni = i + di;
        if (nj < 0 || ni < 0 || nj >= NZ || ni >= NX) continue; const nk = nj * NX + ni;
        if (OK[nk] !== 1 || closed[nk] === gen) continue;
        if (dj && di && (OK[j * NX + ni] !== 1 || OK[nj * NX + i] !== 1)) continue;
        const pc = np ? peerCost(nk) : 0; if (pc < 0) continue;   // inside a resting peer
        const cost = (dj && di ? Math.SQRT2 : 1) * (1 + 0.06 / Math.max(0.05, CLR[nk])) + pc;   // prefer roomy cells, keep off peers
        const ng = G[k] + cost;
        if (stamp[nk] !== gen || ng < G[nk]) { stamp[nk] = gen; G[nk] = ng; came[nk] = k; push(nk, ng + H(nk)); }
      }
    }
    if (!found) return null;
    const cells = []; let k = g0;
    while (k !== -1) { cells.push([X0 + (k % NX) * RES, Z0 + Math.floor(k / NX) * RES]); k = came[k]; }
    cells.reverse(); cells[0] = [ax, az]; cells[cells.length - 1] = [bx, bz];
    // string-pull, then centripetal Catmull-Rom so the walk line is smooth (heading never has to snap)
    const pts = [cells[0]]; let a = 0;
    while (a < cells.length - 1) { let b = cells.length - 1; while (b > a + 1 && !lineClear(cells[a][0], cells[a][1], cells[b][0], cells[b][1], np)) b--; pts.push(cells[b]); a = b; }
    return smoothPath(pts);
  }
  function smoothPath(pts) {
    if (pts.length < 3) return densify(pts);
    const v = pts.map((p) => new THREE.Vector3(p[0], 0, p[1]));
    const curve = new THREE.CatmullRomCurve3(v, false, 'centripetal', 0.5);
    const n = Math.max(8, Math.ceil(curve.getLength() / 0.03));
    const out = curve.getSpacedPoints(n).map((p) => [p.x, p.z]);
    let k0 = 0; if (!walkable(pts[0][0], pts[0][1])) while (k0 < out.length && !walkable(out[k0][0], out[k0][1])) k0++;   // leaving a blocked cell
    for (let k = k0; k < out.length; k++) if (!walkable(out[k][0], out[k][1])) return densify(pts);   // smoothing cut a corner: keep polyline
    return out;
  }
  function densify(pts) {
    const out = [pts[0]];
    for (let k = 1; k < pts.length; k++) {
      const [ax, az] = pts[k - 1], [bx, bz] = pts[k], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.03));
      for (let s = 1; s <= n; s++) out.push([ax + (bx - ax) * s / n, az + (bz - az) * s / n]);
    }
    return out;
  }
  function myComp() { const k = cellIdx(pos.x, pos.z); if (k >= 0 && OK[k] === 1) return COMP[k]; const n = nearestWalkable(pos.x, pos.z); return n ? COMP[cellIdx(n[0], n[1])] : C.mainComp; }
  function randomWalkTarget() {
    const comp = myComp();
    for (let k = 0; k < 200; k++) {
      const j = (rand() * NZ) | 0, i = (rand() * NX) | 0, c = j * NX + i;
      if (OK[c] !== 1 || COMP[c] !== comp || CLR[c] < 0.2 || inZone(X0 + i * RES, Z0 + j * RES, (C.avoidMargin || 0) + 0.06)) continue;
      const x = X0 + i * RES, z = Z0 + j * RES, d = Math.hypot(x - pos.x, z - pos.z);
      if (d > 0.7 && d < 2.6 && (C.members.length < 2 || !nearPeer(x, z, 0.55))) return [x, z];
    }
    return nearestWalkable(pos.x + rr(-1, 1), pos.z + rr(-1, 1), comp);
  }

  // ------------------------------------------------------------------ ground
  // Default: the ground meshes (Grass_Top, Stepping_Stones) are rasterised ONCE at load into a fine height field in
  // islandRoot-local space (max height per cell, sampled bilinearly) => no per-frame raycasts. 'raycast' mode is kept.
  function buildHeightField() {
    const r = o.groundRes, x0 = X0 - RES, z0 = Z0 - RES, nx = Math.ceil((NX + 1) * RES / r) + 1, nz = Math.ceil((NZ + 1) * RES / r) + 1;
    const h = new Float32Array(nx * nz).fill(-1e9);
    parent.updateWorldMatrix(true, true);
    const inv = new THREE.Matrix4().copy(parent.matrixWorld).invert(), m = new THREE.Matrix4(), A = new THREE.Vector3(), B = new THREE.Vector3(), Cv = new THREE.Vector3();
    for (const root0 of groundMeshes) root0.traverse((mesh) => {
      if (!mesh.isMesh || !mesh.geometry.attributes.position) return;
      m.multiplyMatrices(inv, mesh.matrixWorld);
      const pa = mesh.geometry.attributes.position, idx = mesh.geometry.index, tri = idx ? idx.count / 3 : pa.count / 3;
      for (let t = 0; t < tri; t++) {
        A.fromBufferAttribute(pa, idx ? idx.getX(3 * t) : 3 * t).applyMatrix4(m); B.fromBufferAttribute(pa, idx ? idx.getX(3 * t + 1) : 3 * t + 1).applyMatrix4(m); Cv.fromBufferAttribute(pa, idx ? idx.getX(3 * t + 2) : 3 * t + 2).applyMatrix4(m);
        const det = (B.z - Cv.z) * (A.x - Cv.x) + (Cv.x - B.x) * (A.z - Cv.z); if (Math.abs(det) < 1e-12) continue;   // vertical
        const i0 = Math.max(0, Math.floor((Math.min(A.x, B.x, Cv.x) - x0) / r)), i1 = Math.min(nx - 1, Math.ceil((Math.max(A.x, B.x, Cv.x) - x0) / r));
        const j0 = Math.max(0, Math.floor((Math.min(A.z, B.z, Cv.z) - z0) / r)), j1 = Math.min(nz - 1, Math.ceil((Math.max(A.z, B.z, Cv.z) - z0) / r));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const px = x0 + i * r, pz = z0 + j * r;
          const l1 = ((B.z - Cv.z) * (px - Cv.x) + (Cv.x - B.x) * (pz - Cv.z)) / det, l2 = ((Cv.z - A.z) * (px - Cv.x) + (A.x - Cv.x) * (pz - Cv.z)) / det, l3 = 1 - l1 - l2;
          if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue;
          const y = l1 * A.y + l2 * B.y + l3 * Cv.y, k = j * nx + i; if (y > h[k]) h[k] = y;
        }
      }
    });
    let filled = 0; for (let k = 0; k < h.length; k++) if (h[k] > -1e8) filled++;
    C.HF = filled > 100 ? { x0, z0, r, nx, nz, h } : null;
  }
  function hfAt(x, z) {   // bilinear; null where there is no ground under any corner
    const fx = (x - C.HF.x0) / C.HF.r, fz = (z - C.HF.z0) / C.HF.r, i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= C.HF.nx - 1 || j >= C.HF.nz - 1) return null;
    const h = C.HF.h, k = j * C.HF.nx + i, a = h[k], b = h[k + 1], c = h[k + C.HF.nx], d = h[k + C.HF.nx + 1], u = fx - i, v = fz - j;
    if (a > -1e8 && b > -1e8 && c > -1e8 && d > -1e8) return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    let s = 0, w = 0;   // partial coverage (edge of a mesh): weighted mean of the valid corners
    if (a > -1e8) { const q = (1 - u) * (1 - v) + 1e-4; s += a * q; w += q; } if (b > -1e8) { const q = u * (1 - v) + 1e-4; s += b * q; w += q; }
    if (c > -1e8) { const q = (1 - u) * v + 1e-4; s += c * q; w += q; } if (d > -1e8) { const q = u * v + 1e-4; s += d * q; w += q; }
    return w > 0 ? s / w : null;
  }
  const DOWN = new THREE.Vector3();
  function sampleGround(x, z, strict = false) {
    if (C.HF) { const y = hfAt(x, z); return y ?? (strict ? null : gridH(x, z)); }
    if (!groundMeshes.length) return strict ? null : gridH(x, z);
    parent.updateWorldMatrix(true, false);
    const origin = tmpV.set(x, 3, z).applyMatrix4(parent.matrixWorld);
    DOWN.set(0, -1, 0).transformDirection(parent.matrixWorld);
    raycaster.set(origin, DOWN);
    const hit = raycaster.intersectObjects(groundMeshes, false)[0];
    if (!hit) return strict ? null : gridH(x, z);
    return parent.worldToLocal(tmpV2.copy(hit.point)).y;
  }

  // ------------------------------------------------------------------ locomotion (root motion tied to the clip)
  let pathRem = null;   // suffix lengths: pathRem[k] = length from point k to the end
  function setPath(p) {
    path = p; pathIdx = 0; arriving = false; pathRem = null;
    if (p) { pathRem = new Float32Array(p.length); for (let k = p.length - 2; k >= 0; k--) pathRem[k] = pathRem[k + 1] + Math.hypot(p[k + 1][0] - p[k][0], p[k + 1][1] - p[k][1]); }
    if (debugLine) updateDebugPath();
  }
  function locomotion(dt) {
    if (freeOn) {   // scripted motion (house / roof / clouds): the task moves pos itself; only the heading spring runs here
      if (desiredHeading != null) { const err = wrapAngle(desiredHeading - heading), k = 38; angVel += (k * err - 2 * Math.sqrt(k) * angVel) * dt; angVel = Math.max(-3.2, Math.min(3.2, angVel)); heading = wrapAngle(heading + angVel * dt); }
      groundY = pos.y; root.position.copy(pos); root.position.y += danceY; root.rotation.set(0, heading + danceSpin, 0); return;
    }
    const wWalk = weightOf('Walk');
    const ts = actions.Walk.getEffectiveTimeScale();
    let fwd = 0;
    if (path) {
      // pure pursuit: aim at a point a little ahead on the path, move only along the facing direction
      let best = pathIdx, bd = 1e9;
      for (let k = pathIdx; k < Math.min(path.length, pathIdx + 25); k++) { const d = (path[k][0] - pos.x) ** 2 + (path[k][1] - pos.z) ** 2; if (d < bd) { bd = d; best = k; } }
      pathIdx = best;
      let look = pathIdx, acc = 0;
      while (look < path.length - 1 && acc < 0.13) { acc += Math.hypot(path[look + 1][0] - path[look][0], path[look + 1][1] - path[look][1]); look++; }
      const tx = path[look][0] - pos.x, tz = path[look][1] - pos.z;
      if (!arriving && tx * tx + tz * tz > 1e-6) desiredHeading = Math.atan2(tx, tz);
      const err = Math.abs(wrapAngle((desiredHeading ?? heading) - heading));
      // sharp turn => slow the walk (both the clip and the travel speed, so the feet still match the ground)
      let want = clamp01((Math.cos(err) - 0.15) / 0.85) * 0.75 + 0.25;
      if (C.members.length > 1) want *= peerSlow();   // ease off when closing in on another creature (clip slows too: no foot slide)
      speedMul += (want - speedMul) * (1 - Math.exp(-dt * 6));
      if (clipName === 'Walk') actions.Walk.setEffectiveTimeScale(speedMul * walkTimeScale());
    }
    fwd = SPEED * ts * wWalk;
    // heading: critically-damped spring, rate-limited (smooth turns, never snaps)
    if (desiredHeading != null) {
      const err = wrapAngle(desiredHeading - heading), k = 38;
      const maxW = 1.3 + 1.9 * wWalk;   // slower turns when standing (planted feet)
      angVel += (k * err - 2 * Math.sqrt(k) * angVel) * dt; angVel = Math.max(-maxW, Math.min(maxW, angVel));
      heading = wrapAngle(heading + angVel * dt);
    }
    if (fwd > 0) {
      const nx = pos.x + Math.sin(heading) * fwd * dt, nz = pos.z + Math.cos(heading) * fwd * dt;
      if (walkable(nx, nz) || !walkable(pos.x, pos.z)) { pos.x = nx; pos.z = nz; }
      else if (walkable(nx, pos.z)) pos.x = nx; else if (walkable(pos.x, nz)) pos.z = nz;
    }
    if (C.members.length > 1 && dt > 0) separate(dt);
    const gy = sampleGround(pos.x, pos.z);
    groundY = groundY == null ? gy : groundY + (gy - groundY) * (1 - Math.exp(-dt * 22));
    pos.y = groundY;
    root.position.copy(pos); root.position.y += danceY; root.rotation.set(0, heading + danceSpin, 0);
  }
  const remaining = () => {
    if (!path) return 0;
    return Math.hypot(path[pathIdx][0] - pos.x, path[pathIdx][1] - pos.z) + pathRem[pathIdx];
  };
  function walkTimeScale() {
    if (!custom) return hot ? 0.82 : COLD.has(weather) ? 0.9 : 1;
    return (hot && PERS.likesHeat < 0.7 ? 0.82 : COLD.has(weather) && PERS.likesCold < 0.6 ? 0.9 : 1) * Math.min(1.25, Math.max(0.75, PERS.walkSpeed));
  }

  // ------------------------------------------------------------------ foot IK onto uneven ground (stepping stones)
  // Clips assume flat ground at the root. After the mixer runs, each foot is moved by (ground under that foot -
  // ground under the root) with an analytic two-bone solve that keeps the knee in its animated plane; the pelvis
  // drops/raises a little so the lower foot can still reach. Foot world orientation is preserved (stays flat).
  const IKV = { H: new THREE.Vector3(), K: new THREE.Vector3(), A: new THREE.Vector3(), T: new THREE.Vector3(), u: new THREE.Vector3(), w: new THREE.Vector3(),
    n: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), q: new THREE.Quaternion(), pq: new THREE.Quaternion(), fq: new THREE.Quaternion(),
    wq: new THREE.Quaternion(), A2: new THREE.Vector3(), Tc: new THREE.Vector3(), sp: new THREE.Vector3(), ss: new THREE.Vector3(), invP: new THREE.Matrix4() };
  const wpos = (obj, out) => out.setFromMatrixPosition(obj.matrixWorld);                     // matrices are refreshed once per frame
  const wquat = (obj, out) => { obj.matrixWorld.decompose(IKV.sp, out, IKV.ss); return out; };
  let pelvis = 0;
  const ikSnap = new Map();   // leg bone -> quaternion as written by the mixer
  function rotateBoneWorld(bone, from, to) {
    IKV.q.setFromUnitVectors(from.normalize(), to.normalize());
    wquat(bone.parent, IKV.pq);
    const wq = wquat(bone, IKV.wq);
    bone.quaternion.copy(IKV.pq.invert().multiply(IKV.q.multiply(wq)));
    bone.updateMatrixWorld(true);
  }
  function legIK(side, delta) {
    // delta: world-space offset for the ankle (from its animated position)
    const th = bones['thigh' + side], sh = bones['shin' + side], ft = bones['foot' + side];
    if (!th || delta.lengthSq() < 1e-8) return;
    const { H, K, A, T, u, w } = IKV;
    wpos(th, H); wpos(sh, K); wpos(ft, A);
    wquat(ft, IKV.fq);
    const a = H.distanceTo(K), b = K.distanceTo(A);
    T.copy(A).add(delta);
    // soft IK: ease the reach near full extension so the knee never snaps straight
    const L = a + b, ds = L * 0.94; let d = H.distanceTo(T);
    if (d > ds) d = ds + (L - ds) * (1 - Math.exp(-(d - ds) / (L - ds)));
    d = Math.max(Math.abs(a - b) + 1e-5, d);
    u.subVectors(T, H).normalize();
    // knee bends toward his facing direction (stable even when the leg is straight)
    w.set(Math.sin(heading), 0, Math.cos(heading)).transformDirection(parent.matrixWorld);
    w.addScaledVector(u, -w.dot(u));
    if (w.lengthSq() < 1e-8) return;
    w.normalize();
    const cosA = (a * a + d * d - b * b) / (2 * a * d), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const Kn = IKV.b.copy(H).addScaledVector(u, a * cosA).addScaledVector(w, a * sinA);
    rotateBoneWorld(th, IKV.a.subVectors(K, H), IKV.n.subVectors(Kn, H));
    wpos(sh, K); const A2 = wpos(ft, IKV.A2);
    const Tc = IKV.Tc.copy(H).addScaledVector(u, d);
    rotateBoneWorld(sh, A2.sub(K), Tc.sub(K));
    wquat(sh, IKV.pq); ft.quaternion.copy(IKV.pq.invert().multiply(IKV.fq)); ft.updateMatrixWorld(true);   // foot keeps its world orientation
  }
  // foot locking: a planted foot stays put on the ground (turns, speed changes and blends can't make it skate);
  // it releases when the clip lifts it, and the offset melts away during the swing.
  const feet = { L: { locked: false, lp: new THREE.Vector3(), off: new THREE.Vector3(), dy: 0, lift: 0, step: null }, R: { locked: false, lp: new THREE.Vector3(), off: new THREE.Vector3(), dy: 0, lift: 0, step: null } };
  const _A = new THREE.Vector3(), _T = new THREE.Vector3(), _D = new THREE.Vector3();
  const prog = (n) => actions[n].time / CLIP_INFO[n].dur, smst = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  let ikFlat = false, ikRuns = 0, ikSkips = 0, lastIKx = 1e9, lastIKz = 1e9;
  // IK only matters while walking / stepping / turning or on uneven ground. When he stands still on flat ground the
  // last solve changed nothing (offsets ~0), so skip it until something moves.
  const STEADY = new Set(['Idle', 'FishIdle', 'Shiver', 'SleepLoop']);   // clips whose feet don't move relative to the root
  function ikNeeded() {
    if (!ikFlat) return true;
    if (!STEADY.has(clipName) || weightOf(clipName) < 0.999) return true;   // any blend / one-shot (WakeUp, Cast, ...) => solve
    if (weightOf('Walk') > 0.002 || feet.L.step || feet.R.step || Math.abs(angVel) > 0.02) return true;
    if (Math.abs(pos.x - lastIKx) > 1e-4 || Math.abs(pos.z - lastIKz) > 1e-4) return true;
    return false;
  }
  // world matrices of root -> model -> rig -> hips -> legs only (the renderer refreshes everything else before drawing)
  let legChain = null;
  function refreshLegs() {
    if (!legChain) {
      const seen = new Set(); legChain = [];
      for (const f of ['footL', 'footR']) { const ch = []; for (let b = bones[f]; b && b !== root; b = b.parent) ch.push(b); ch.reverse(); for (const b of ch) if (!seen.has(b)) { seen.add(b); legChain.push(b); } }
    }
    root.updateMatrix(); root.matrixWorld.multiplyMatrices(parent.matrixWorld, root.matrix);
    for (let i = 0; i < legChain.length; i++) { const n = legChain[i]; n.updateMatrix(); n.matrixWorld.multiplyMatrices(n.parent.matrixWorld, n.matrix); }
  }
  function footIK(dt) {
    const sm = smst;
    const stand = weightOf('Walk') + weightOf('Idle') + weightOf('FishIdle') + weightOf('Cast') + weightOf('Catch') + weightOf('Shiver') + weightOf('Cheer') * 0.6 + weightOf('FloatRing') * 0.3
      + weightOf('WakeUp') * sm(0.6, 0.9, prog('WakeUp')) + weightOf('SleepDown') * (1 - sm(0.05, 0.35, prog('SleepDown')));
    const k = o.scale / 0.42, ANK = 0.05 * o.scale;
    model.position.y = 0; parent.updateWorldMatrix(true, false); refreshLegs();
    IKV.invP.copy(parent.matrixWorld).invert();
    let lo = Infinity; const walking = weightOf('Walk') > 0.3;
    for (let si = 0; si < 2; si++) {
      const sd = si ? 'R' : 'L';
      const f = bones['foot' + sd]; if (!f) return;
      const F = feet[sd]; const p = wpos(f, _A).applyMatrix4(IKV.invP);
      F.anim = F.anim || new THREE.Vector3(); F.anim.copy(p);
      const g = sampleGround(p.x + F.off.x, p.z + F.off.z, true) ?? pos.y;
      const dy = Math.max(-0.2 * k, Math.min(0.2 * k, g - pos.y)) * Math.min(1, stand);
      F.dy += (dy - F.dy) * (1 - Math.exp(-dt * 16)); lo = Math.min(lo, F.dy);
      const animSole = p.y - pos.y - ANK;
      const planted = stand > 0.6 && animSole < 0.003 * k;
      if (planted && !F.locked && !F.step) { F.locked = true; F.lp.set(p.x + F.off.x, 0, p.z + F.off.z); }
      F.lift = 0;
      if (F.locked) {
        F.off.set(F.lp.x - p.x, 0, F.lp.z - p.z);
        const other = feet[sd === 'L' ? 'R' : 'L'];
        if (!planted) F.locked = false;
        else if (F.off.length() > (walking ? 0.09 : 0.03) * k && !other.step) {
          // standing and turning: take a little procedural step back under the body (no skating)
          F.locked = false; F.step = { t: 0, from: F.off.clone() };
        }
      }
      if (!F.locked) {
        if (F.step) {
          F.step.t = Math.min(1, F.step.t + dt / 0.24); const e = F.step.t * F.step.t * (3 - 2 * F.step.t);
          F.off.copy(F.step.from).multiplyScalar(1 - e); F.lift = 0.03 * k * Math.sin(Math.PI * F.step.t);
          if (F.step.t >= 1) F.step = null;
        } else F.off.multiplyScalar(Math.exp(-dt * 12));
      }
    }
    // pelvis follows the lower foot (both feet on a stone => body rises; a foot below the root => body dips)
    pelvis += (lo - pelvis) * (1 - Math.exp(-dt * 20));
    model.position.y = pelvis; refreshLegs();
    for (let si = 0; si < 2; si++) {
      const sd = si ? 'R' : 'L';
      const F = feet[sd], f = bones['foot' + sd];
      const A = wpos(f, _A);
      _T.copy(F.anim).add(F.off); _T.y += F.dy + F.lift; _T.applyMatrix4(parent.matrixWorld);
      legIK(sd, _D.subVectors(_T, A));
    }
    const e = 4e-4 * k, L = feet.L, R = feet.R;
    ikFlat = Math.abs(pelvis) < e && Math.abs(L.dy) < e && Math.abs(R.dy) < e && L.off.lengthSq() < e * e && R.off.lengthSq() < e * e && !L.step && !R.step && !L.lift && !R.lift;
    lastIKx = pos.x; lastIKz = pos.z; ikRuns++;
  }

  // ------------------------------------------------------------------ hat / headwear
  let hatState = 'on', hatHome = null; const ONE = new THREE.Vector3(1, 1, 1);
  // ---- sockets: named attach points (empties on the head / spine / hand bones in the GLB). Axes = model axes in the rest
  // pose (+Y up, +Z forward), units = model units (he is ~1.1 tall before `scale`).
  const sockets = {}, slotObj = {};
  let headProp = null, backProp = null;                 // procedural props {kind, obj, update, glow, moveWhenSleeping}
  const glowMats = [];                                    // [{m, base}] emissive prop materials that brighten at night
  const HEAD_GLB = { hat: 1, crown: 1 };
  function addGlow(pr) { for (const g of pr.glow) glowMats.push(g); }
  function dropProp(pr) {
    if (!pr) return; if (pr.obj.parent) pr.obj.parent.remove(pr.obj);
    for (const g of pr.glow) { const i = glowMats.indexOf(g); if (i >= 0) glowMats.splice(i, 1); }
    disposeTree(pr.obj);
  }
  function initHeadwear(kind) {
    if (!HEAD_GLB[kind] && kind !== 'none') { const pr = makeProp(kind, V); if (pr) { headProp = pr; sockets.head.add(pr.obj); addGlow(pr); } else { console.warn('creature: unknown headwear', kind); kind = 'none'; } }
    o.headwear = kind;
    nodes.Hat.visible = kind === 'hat'; nodes.FlowerCrown.visible = kind === 'crown'; nodes.Sprout.visible = kind === 'crown' || kind === 'none';
  }
  // 'hat' | 'crown' | 'none' | 'mushroom' | 'acorn' | 'ember' | an Object3D (same as attach('head', obj))
  function setHeadwear(kind) {
    if (kind && typeof kind === 'object') { attach('head', kind); return; }
    kind = kind || 'none';
    if (kind === 'custom' && !slotObj.head) kind = 'none';
    if (!HEAD_GLB[kind] && kind !== 'none' && kind !== 'custom' && (!headProp || headProp.kind !== kind)) {
      const pr = makeProp(kind, V);
      if (!pr) { console.warn('creature: unknown headwear', kind); return; }
      if (headProp) dropProp(headProp);
      headProp = pr; pr.obj.visible = false; pr.obj.scale.setScalar(1e-3); sockets.head.add(pr.obj); addGlow(pr);
    }
    o.headwear = kind;
    if (hatState !== 'on') return;                        // applied when the hat comes back from the grass
    scaleTo(nodes.Hat, kind === 'hat' ? 1 : 0); scaleTo(nodes.FlowerCrown, kind === 'crown' ? 1 : 0);
    if (headProp) scaleTo(headProp.obj, headProp.kind === kind ? 1 : 0);
    if (slotObj.head) slotObj.head.visible = kind === 'custom';
    const sprout = kind === 'crown' || kind === 'none' || (kind === 'custom' && !!slotObj.head.userData.showSprout);
    scaleTo(nodes.Sprout, sprout ? 1 : 0);
  }
  function attach(slot, obj) {
    const sk = sockets[slot];
    if (!sk || !obj || !obj.isObject3D) { console.warn('creature: attach(slot, object3D) needs a slot in', SLOTS.join('|')); return null; }
    const prev = detach(slot);
    if (slot === 'back' && backProp) { dropProp(backProp); backProp = null; }
    slotObj[slot] = obj; sk.add(obj); obj.visible = true;
    if (slot === 'head') setHeadwear('custom');
    return prev;
  }
  function detach(slot) {
    const ob = slotObj[slot]; if (!ob) return null;
    if (hatHome && hatHome.obj === ob && hatState !== 'on') { hatState = 'on'; hatHome = null; }
    if (ob.parent) ob.parent.remove(ob); slotObj[slot] = null;
    if (slot === 'head' && o.headwear === 'custom') setHeadwear((V && V.propSlots.head) || 'hat');
    return ob;
  }
  // 'sunflower' | 'lantern' | 'stormcloud' | 'nimbus' | 'pinwheel' | null
  function setBackProp(kind, instant = false) {
    if (backProp) { dropProp(backProp); backProp = null; }
    if (!kind || kind === 'none' || !sockets.back) return;
    const pr = makeProp(kind, V); if (!pr) { console.warn('creature: unknown back prop', kind); return; }
    backProp = pr; sockets.back.add(pr.obj); addGlow(pr);
    if (!instant) { pr.obj.scale.setScalar(1e-3); scaleTo(pr.obj, 1, 0.3); }
  }
  // take the headwear off (hat / cap) and set it on the grass beside him (smoothly), and put it back on later
  function sleepHeadObj() {
    const k = o.headwear;
    if (k === 'hat') return nodes.Hat;
    if (headProp && headProp.kind === k && headProp.moveWhenSleeping) return headProp.obj;
    if (k === 'custom' && slotObj.head && slotObj.head.userData.moveWhenSleeping !== false) return slotObj.head;
    return null;
  }
  function hatToGround() {
    const hat = sleepHeadObj(); if (!hat || !hat.visible || hatState !== 'on') return;
    hatState = 'moving'; hatHome = { obj: hat, kind: o.headwear, parent: hat.parent, pos: hat.position.clone(), quat: hat.quaternion.clone() };
    root.attach(hat);
    const p0 = hat.position.clone(), q0 = hat.quaternion.clone();
    const side = new THREE.Vector3(0.27, 0, -0.04).multiplyScalar(o.scale / 0.42);   // root-local: to his left, a bit back (clear of his face)
    const gy = sampleGround(pos.x + Math.cos(heading) * side.x + Math.sin(heading) * side.z, pos.z - Math.sin(heading) * side.x + Math.cos(heading) * side.z) - pos.y;
    const p1 = new THREE.Vector3(side.x, gy + 0.02 * o.scale / 0.42, side.z);
    const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.12, 0.6, -0.08));
    tween(0.55, (k) => {
      if (!hatHome || hatHome.obj !== hat) return;
      const e = easeInOut(k); hat.position.lerpVectors(p0, p1, e); hat.position.y += Math.sin(Math.PI * e) * 0.06;
      hat.quaternion.slerpQuaternions(q0, q1, e);
    }, () => { if (hatHome && hatHome.obj === hat) hatState = 'ground'; });
  }
  function hatToHead(d = 0.55) {
    if (!hatHome || hatState !== 'ground') return;
    const hat = hatHome.obj, home = hatHome;
    hatState = 'moving';
    const p0 = hat.position.clone(), q0 = hat.quaternion.clone();
    const m = new THREE.Matrix4(), inv = new THREE.Matrix4(), tp = new THREE.Vector3(), tq = new THREE.Quaternion(), ts = new THREE.Vector3();
    tween(d, (k) => {
      if (hatHome !== home) return;
      // target = the hat's home transform under the head socket, expressed in root space (recomputed each frame: he is moving)
      home.parent.updateWorldMatrix(true, false); root.updateWorldMatrix(true, false);
      m.compose(home.pos, home.quat, ONE); m.premultiply(home.parent.matrixWorld); m.premultiply(inv.copy(root.matrixWorld).invert());
      m.decompose(tp, tq, ts);
      const e = easeInOut(k); hat.position.lerpVectors(p0, tp, e); hat.position.y += Math.sin(Math.PI * e) * 0.05; hat.quaternion.slerpQuaternions(q0, tq, e);
    }, () => {
      if (hatHome !== home) return;
      home.parent.attach(hat); hat.position.copy(home.pos); hat.quaternion.copy(home.quat); hatState = 'on'; hatHome = null;
      if (o.headwear !== home.kind) setHeadwear(o.headwear);   // changed while it was on the grass
    });
  }

  // ------------------------------------------------------------------ fishing line, bobber, fish, splash
  let line, bob, fish, rodTip, bobMode = 'off', bobT = 0, bobVel = new THREE.Vector3(), flyFrom = new THREE.Vector3(), cloudPt = new THREE.Vector3();
  const LINE_N = 28, tipP = new THREE.Vector3(), splash = [];
  function tipLocal(out) { rodTip.updateWorldMatrix(true, false); return fx.worldToLocal(rodTip.getWorldPosition(out)); }
  function setupFishing() {
    rodTip = nodes.RodTip;
    if (nodes.FishLine) nodes.FishLine.visible = false;
    // live bobber: a centred copy of the GLB Bobber (a Mesh or a Group of primitives), parented to fx
    const inner = nodes.Bobber.clone(true); nodes.Bobber.visible = false;
    inner.position.set(0, 0, 0); inner.quaternion.identity(); inner.scale.setScalar(1); inner.visible = true; inner.updateMatrixWorld(true);
    const c = new THREE.Box3().setFromObject(inner).getCenter(new THREE.Vector3()); inner.position.copy(c).negate();
    bob = new THREE.Group(); bob.name = 'BobberLive'; bob.add(inner); bob.visible = false; bob.scale.setScalar(o.scale);
    fx.add(bob);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LINE_N * 3), 3));
    line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xf4f6ee, transparent: true, opacity: 0.9 })); line.frustumCulled = false; line.visible = false; fx.add(line);
    // a little cloud-fish to catch
    const fm = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, roughness: 0.35, emissive: 0x4fa8ff, emissiveIntensity: 0.35 });
    fish = new THREE.Group(); fish.name = 'CloudFish';
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), fm); body.scale.set(0.022, 0.034, 0.014);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.028, 8), fm); tail.position.y = -0.04; tail.rotation.x = Math.PI;
    const eyeM = new THREE.MeshBasicMaterial({ color: 0x1b2430 });
    for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.004, 6, 4), eyeM); e.position.set(sx * 0.013, 0.014, 0.008); fish.add(e); }
    fish.add(body, tail); fish.visible = false; fish.scale.setScalar(1e-3); fx.add(fish);
    for (let k = 0; k < 8; k++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
      s.visible = false; fx.add(s); splash.push({ m: s, t: 1, a: k / 8 * Math.PI * 2 });
    }
  }
  function puff(at) { for (const s of splash) { s.t = 0; s.m.position.copy(at); s.m.visible = true; } }
  function updateFishing(dt) {
    if (!bob) return;
    if (carry && fish && fish.visible && sockets.hand) { sockets.hand.updateWorldMatrix(true, false); fx.worldToLocal(sockets.hand.getWorldPosition(fish.position)); fish.rotation.set(0, 0, Math.sin(simTime * 9) * 0.25); }
    if (bobMode === 'off') { bob.visible = line.visible = false; return; }
    tipLocal(tipP); bobT += dt;
    if (bobMode === 'fly') {
      const k = clamp01(bobT / 0.85), e = 1 - (1 - k) * (1 - k);
      bob.position.lerpVectors(flyFrom, cloudPt, e); bob.position.y += Math.sin(Math.PI * k) * 0.22;
      if (k >= 1) { bobMode = 'float'; bobT = 0; puff(cloudPt); }
    } else if (bobMode === 'float') {
      const nib = nibble > 0 ? Math.max(0, Math.sin(bobT * 18)) * 0.03 * nibble : 0;
      bob.position.copy(cloudPt); bob.position.y += 0.012 * Math.sin(bobT * 2.3) - nib;
    } else if (bobMode === 'reel' || bobMode === 'hang') {
      // damped pendulum hanging under the rod tip: swings naturally when the rod moves (follow-through)
      const L = 0.075;
      if (bobMode === 'reel') {
        tmpV.set(tipP.x, tipP.y - L, tipP.z); bob.position.lerp(tmpV, 1 - Math.exp(-dt * 11));
        if (bob.position.distanceTo(tmpV) < 0.01 || bobT > 1.0) { bobMode = 'hang'; bobVel.set(0, 0, 0); }
      }
      else {
        bobVel.y -= 3.0 * dt; bobVel.multiplyScalar(Math.exp(-dt * 1.6));
        bob.position.addScaledVector(bobVel, dt);
        tmpV.subVectors(bob.position, tipP); const d = tmpV.length();
        if (d > L) {
          tmpV.multiplyScalar(1 / d); const ex = d - L;
          bob.position.addScaledVector(tmpV, -(ex < 0.02 ? ex : ex * (1 - Math.exp(-dt * 12))));   // soft if far (no snap)
          const vr = bobVel.dot(tmpV); if (vr > 0) bobVel.addScaledVector(tmpV, -vr);
        }
      }
    }
    bob.visible = true; line.visible = true;
    // line: quadratic curve tip -> bobber with a little sag
    const a = line.geometry.attributes.position, d = tipP.distanceTo(bob.position);
    const ctrl = tmpV2.lerpVectors(tipP, bob.position, 0.5); ctrl.y -= (bobMode === 'float' ? 0.08 : 0.01) * Math.min(1, d);
    for (let k = 0; k < LINE_N; k++) {
      const t = k / (LINE_N - 1), u = 1 - t;
      a.setXYZ(k, u * u * tipP.x + 2 * u * t * ctrl.x + t * t * bob.position.x, u * u * tipP.y + 2 * u * t * ctrl.y + t * t * bob.position.y, u * u * tipP.z + 2 * u * t * ctrl.z + t * t * bob.position.z);
    }
    a.needsUpdate = true;
    if (fish.visible && !carry && !onGrill) { fish.position.copy(bob.position); fish.position.y -= 0.045; fish.rotation.z = Math.sin(simTime * 14) * 0.35; }
  }
  let nibble = 0;
  function updateSplash(dt) {
    for (const s of splash) {
      if (s.t >= 1) { s.m.visible = false; continue; }
      s.t = Math.min(1, s.t + dt / 0.9); const e = 1 - (1 - s.t) ** 2;
      s.m.position.x = cloudPt.x + Math.cos(s.a) * 0.08 * e; s.m.position.z = cloudPt.z + Math.sin(s.a) * 0.08 * e; s.m.position.y = cloudPt.y + 0.03 * Math.sin(Math.PI * s.t);
      s.m.scale.setScalar(0.012 + 0.018 * e); s.m.material.opacity = 0.8 * (1 - s.t);
    }
  }

  // ------------------------------------------------------------------ sleep bubbles (children of root: they move with him)
  const bubbles = []; let bubbleTimer = 0;
  function setupBubbles() {
    const mat = new THREE.MeshPhysicalMaterial({ color: 0xdff6ff, roughness: 0.05, transmission: 0, transparent: true, opacity: 0.55, depthWrite: false, clearcoat: 1 });
    for (let k = 0; k < 6; k++) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), mat.clone()); m.visible = false; root.add(m); bubbles.push({ m, t: 1, x0: 0 }); }
  }
  function updateBubbles(dt) {
    const sleeping = weightOf('SleepLoop') > 0.6;
    if (sleeping && (bubbleTimer -= dt) <= 0) {
      bubbleTimer = rr(0.9, 1.5);
      const b = bubbles.find((q) => q.t >= 1);
      if (b && bones.head) {
        bones.head.updateWorldMatrix(true, false); root.updateWorldMatrix(true, false);
        const p = root.worldToLocal(bones.head.getWorldPosition(tmpV)); const k = o.scale / 0.42;
        p.y += 0.07 * k; p.z += 0.13 * k;
        b.m.position.copy(p); b.x0 = p.x; b.y0 = p.y; b.z0 = p.z; b.t = 0; b.m.visible = true; b.s = rr(0.6, 1.1);
      }
    }
    for (const b of bubbles) {
      if (b.t >= 1) { b.m.visible = false; continue; }
      b.t = Math.min(1, b.t + dt / 2.6);
      b.m.position.set(b.x0 + Math.sin(b.t * 7 + b.s * 5) * 0.012, b.y0 + b.t * 0.22, b.z0);
      const pop = b.t > 0.92 ? 1 + (b.t - 0.92) * 6 : 1;
      b.m.scale.setScalar((0.008 + 0.016 * Math.sqrt(b.t)) * b.s * pop); b.m.material.opacity = 0.55 * (b.t > 0.92 ? (1 - b.t) / 0.08 : Math.min(1, b.t * 6));
    }
  }

  // ------------------------------------------------------------------ blob shadow (soft contact shadow; real shadows too if enabled)
  let blob;
  function setupBlob() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.2)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.004; blob.renderOrder = 1; blob.name = 'CreatureBlobShadow';
    root.add(blob);
  }
  function updateBlob() {
    if (!blob) return;
    const lie = weightOf('SleepDown') * 0.5 + weightOf('SleepLoop') + weightOf('WakeUp') * 0.4;
    blob.visible = !hidden && !away && !freeOn; const gs = bones.root ? bones.root.scale.x : 1; blob.material.opacity = 0.5 * Math.min(1, gs * 1.2);
    blob.scale.set(0.34 * o.scale / 0.42 * 1.05, 0.30 * o.scale / 0.42 * (1 + 1.4 * lie), 1);
    blob.position.z = 0.09 * lie * o.scale / 0.42; if (gs < 0.999) blob.scale.multiplyScalar(Math.max(0.05, gs));
  }

  // ------------------------------------------------------------------ behaviours (generators: `const dt = yield`)
  const stopRequested = (tok) => tok !== desiredToken;
  function* wait(sec, tok, until) { let t = 0; while (t < sec) { if (tok != null && stopRequested(tok)) return false; if (until && until()) return true; t += yield; } return true; }
  function* waitClip(name, tok, extra = 0) { while (!finished(name)) { yield; } if (extra) yield* wait(extra); }
  function* turnTo(h, tok, maxT = 1.2) {
    desiredHeading = h; let t = 0;
    while (Math.abs(wrapAngle(h - heading)) > 0.04 && t < maxT) { t += yield; }
  }
  // walkTo: walk there; if another creature blocks the way, stop on a passing pose, wait a moment (lower ids wait
  // less) and re-plan around it (A* keeps off peers). Gives up after 3 yields and counts as arrived.
  let nYield = 0, nGiveUp = 0, nWalks = 0;
  const emit = (type, data) => { if (o.onEvent) try { o.onEvent(type, { id: self.id, ...data }, api); } catch (e) { console.warn(e); } };
  function* walkTo(x, z, tok, opt = {}) {
    nWalks++;
    self.goal = [x, z];
    let r = true, patience = 4;
    for (let attempt = 0; attempt < 4; attempt++) {
      r = yield* walkOnce(x, z, tok, opt);
      if (r !== 'blocked') break;
      r = true; nYield++; emit('yield', { x, z, attempt, task: taskName });
      if (simTime < wayAgreed && patience-- > 0) { attempt--; waitingWalk = true; const ok = yield* wait(0.9, tok); waitingWalk = false; if (!ok) { r = false; break; } continue; }   // a peer is stepping aside
      if (attempt === 3) { r = Math.hypot(x - pos.x, z - pos.z) < 0.15 && !stopRequested(tok); nGiveUp++; emit('gaveUp', { x, z, task: taskName }); break; }   // gave up: callers skip the task
      waitingWalk = true; const ok = yield* wait(0.3 + 0.35 * rand() + 0.2 * (self.id % 3), tok); waitingWalk = false;
      if (!ok) { r = false; break; }
    }
    self.goal = null;
    return r;
  }
  function* walkOnce(x, z, tok, { finalDir = null } = {}) {
    let p;
    const plan = () => {
      if (!finalDir) return findPath(pos.x, pos.z, x, z);
      const ax = x - finalDir[0] * 0.24, az = z - finalDir[1] * 0.24, q = findPath(pos.x, pos.z, ax, az);
      return q ? q.concat(densify([[ax, az], [x, z]]).slice(1)) : null;
    };
    p = plan();
    if (!p || p.length < 2) {   // no path: already there, a resting peer blocks the way (wait + retry), or unreachable
      if (Math.hypot(x - pos.x, z - pos.z) < 0.15) return true;
      if (C.members.length > 1) { emit('noPath', { x, z, task: taskName }); ignoreHard = true; askWay(plan()); ignoreHard = false; }
      return C.members.length > 1 ? (yield* wait(0.05, tok), 'blocked') : false;
    }
    setPath(p); speedMul = 0.6;
    if (clipName !== 'Walk') play('Walk', { phase: 0.25, timeScale: walkTimeScale() * speedMul });
    // walk until close, then stop on a "passing" pose (one foot planted under him) so the fade to Idle doesn't slide
    let blocked = false, tw = 0;
    while (true) {
      const dt = yield; tw += dt;
      if (C.members.length > 1 && ((frameNo + self.id) & 3) === 0 && tw > 0.1) blocked = peerBlocking();
      const rem = remaining(), stopping = stopRequested(tok) || blocked;
      const v = SPEED * actions.Walk.getEffectiveTimeScale();
      const stopDist = v * o.fade * 0.5;            // distance covered while the Walk weight fades 1 -> 0
      if (rem < stopDist + v * 0.42 || stopping) {
        const ph = phaseOf('Walk');
        const nearPass = Math.abs(ph - 0.25) < 0.05 || Math.abs(ph - 0.75) < 0.05;
        if (nearPass || rem < stopDist * 0.6 || (blocked && speedMul < 0.4)) break;
      }
    }
    arriving = true;     // keep the current heading while the walk fades out (don't chase the end point)
    play(COLD.has(weather) && rand() < 0.5 ? 'Shiver' : 'Idle', { fade: o.fade });
    if (blocked && !blocked.walking && path) askWay(path.slice(pathIdx));   // a standing peer is in the way: ask him to step aside
    while (weightOf('Walk') > 0.01) yield;
    setPath(null);
    if (blocked && !stopRequested(tok)) return 'blocked';
    return !stopRequested(tok);
  }
  function* idleTask(tok, dur) {
    play(COLD.has(weather) ? 'Shiver' : 'Idle', { restart: false });
    desiredHeading = heading;
    // glance toward the front now and then (small, smooth heading changes)
    let t = 0;
    while (t < dur) { if (stopRequested(tok)) return; t += yield; }
  }
  function* wanderTask(tok, manual) {
    let n = manual ? Infinity : 1 + ((rand() * 3) | 0);
    while (n-- > 0) {
      const tgt = rand() < 0.75 ? randomWalkTarget() : randomWalkTarget();
      if (!(yield* walkTo(tgt[0], tgt[1], tok))) return;
      if (!(yield* wait(rr(0.8, 2.2), tok))) return;
    }
  }
  function sleepSpot(shelter) {
    const slots = shelter ? C.shelterSlots : C.sleepSlots, base = (shelter ? C.spotShelter : C.spotSleep) || [pos.x, pos.z];   // one shared pool, ordered by preference
    if (C.members.length < 2 || !slots.length) return base;
    // sleep and shelter slots overlap under the tree: one pool, checked by position against every other claim
    const taken = (x, z) => {
      for (const [key, id] of C.claims) { if (id === self.id || !key.startsWith('slot:')) continue; const c = key.slice(5).split(',');
        if (capDist([x, z], [+c[0], +c[1]]) < 0.3) return true; }
      return C.members.some((m) => m !== self && m.loaded && !m.walking && Math.hypot(m.pos.x - x, m.pos.z - z) < 0.25);
    };
    for (const sl of slots) if (!taken(sl[0], sl[1]) && claim(`slot:${sl[0].toFixed(3)},${sl[1].toFixed(3)}`)) return sl;
    return null;   // all taken
  }
  function* sleepTask(tok, manual, shelter = false) {
    const sp = sleepSpot(shelter); if (!sp) { yield* idleTask(tok, 2); return; }
    const [sx, sz] = sp;
    if (!(yield* walkTo(sx, sz, tok))) return;
    yield* turnTo(Math.atan2(1, 0.25), tok, 1.0);   // lie along +x so he is seen from the side
    play('SleepDown', { fade: 0.3 });
    yield* wait(0.15); hatToGround();
    yield* waitClip('SleepDown');
    play('SleepLoop', { fade: 0.25, phase: 0 });
    const dur = manual ? Infinity : (sleepyTime() ? rr(30, 60) : rr(12, 22)) * (RAINY.has(weather) ? 1.5 : 1) * (custom ? PERS.sleepy : 1);
    let t = 0;
    while (t < dur && !stopRequested(tok)) t += yield;
    play('WakeUp', { fade: 0.3 });
    yield* wait(0.55); hatToHead(0.6);
    yield* waitClip('WakeUp');
    play('Idle', { fade: 0.3, phase: 0 });
    yield* wait(0.4);
  }
  let fishK = 0;
  function* fishTask(tok, manual, grillAfter = false) {
    const spots = C.fishSpots; if (!spots.length) { yield* idleTask(tok, 2); return; }
    const key = (f) => `fish:${f.x.toFixed(3)},${f.z.toFixed(3)}`;
    const free = spots.filter((f) => !claimedByOther(key(f)));
    if (!free.length) { if (manual) yield* idleTask(tok, 2); else yield* wanderTask(tok, false); return; }   // every spot is taken
    const s = free[(manual ? fishK : (rand() * free.length) | 0) % free.length]; fishK++;
    claim(key(s));
    if (!(yield* walkTo(s.x, s.z, tok, { finalDir: s.dir }))) return;
    yield* turnTo(Math.atan2(s.dir[0], s.dir[1]), tok, 1.0);
    let rounds = manual ? Infinity : 1;
    while (rounds-- > 0 && !stopRequested(tok)) {
      // cast
      play('Cast', { fade: 0.3 }); scaleTo(nodes.Rod, 1, 0.3);
      bobMode = 'hang'; bobT = 0; tipLocal(tipP); bob.position.set(tipP.x, tipP.y - 0.075, tipP.z); bobVel.set(0, 0, 0);
      bob.scale.setScalar(1e-3); scaleTo(bob, o.scale, 0.35);
      yield* wait(CAST_RELEASE);
      cloudPt.set(pos.x + s.dir[0] * 0.62, s.cloud[1] + 0.01, pos.z + s.dir[1] * 0.62);
      flyFrom.copy(bob.position); bobMode = 'fly'; bobT = 0;
      yield* waitClip('Cast');
      play('FishIdle', { fade: 0.3, phase: 0 });
      // wait for a bite
      const wt = rr(6, 13); let t = 0;
      while (t < wt && !stopRequested(tok)) { t += yield; nibble = (wt - t < 1.6) ? 1 : 0; }
      nibble = 0;
      if (stopRequested(tok)) { yield* reelIn(false); return; }
      // catch + cheer
      play('Catch', { fade: 0.25 }); bobMode = 'reel'; bobT = 0;
      fish.visible = true; scaleTo(fish, 1, 0.3); puff(cloudPt); emitGame('catch');
      yield* waitClip('Catch');
      play('Cheer', { fade: 0.2, phase: 0 });
      yield* wait(CLIP_INFO.Cheer.dur * 2 - 0.1);
      if (grillAfter && !stopRequested(tok)) { carry = true; break; }   // keep this one: off to the grill
      scaleTo(fish, 0, 0.35);
      if (rounds > 0 && !stopRequested(tok)) { yield* wait(0.3); continue; }
    }
    yield* reelIn(true);
    if (carry && !stopRequested(tok)) yield* grillTask(tok);
    else if (carry) dropFish();
  }
  function* reelIn(afterCheer) {
    if (bobMode === 'float' || bobMode === 'fly') { bobMode = 'reel'; bobT = 0; }
    play('Idle', { fade: afterCheer ? 0.5 : 0.4 });
    yield* wait(0.35); scaleTo(nodes.Rod, 0, 0.3); if (!carry) scaleTo(fish, 0, 0.2); scaleTo(bob, 0, 0.3);
    yield* wait(0.32); bobMode = 'off';
  }
  function* cheerTask(tok, manual) {
    play('Cheer', { fade: 0.25, phase: 0 });
    yield* wait(CLIP_INFO.Cheer.dur * (manual ? 2 : 1) - 0.05);
    play('Idle', { fade: 0.45 });
    if (manual) { while (!stopRequested(tok)) yield; }
    else yield* wait(1);
  }
  // a little welcome dance facing the player: sway, hop, twirl, sway, big hop (about 5.5 s), then Idle
  function* danceTask(tok, manual) {
    const k = o.scale / 0.42, face = o.danceFace;
    if (face != null) { const h0 = heading, d = wrapAngle(face - h0); let t = 0; while (t < 0.45) { t += yield; heading = h0 + d * easeInOut(clamp01(t / 0.45)); } heading = face; desiredHeading = face; }
    emitVoice('greet'); play('Cheer', { fade: 0.2, phase: 0 });
    const beats = [['sway', 1.2], ['hop', 0.9], ['twirl', 1.0], ['sway', 1.0], ['bighop', 1.1]];
    for (const [m, dur] of beats) {
      let t = 0;
      while (t < dur) {
        if (stopRequested(tok)) { danceY = 0; danceSpin = 0; return; }
        t += yield; const u = clamp01(t / dur);
        if (m === 'sway') { danceSpin = 0.45 * Math.sin(u * Math.PI * 4); danceY = 0.012 * k * Math.abs(Math.sin(u * Math.PI * 4)); }
        else if (m === 'hop') { danceSpin = 0; danceY = 0.07 * k * Math.abs(Math.sin(u * Math.PI * 2)); }
        else if (m === 'twirl') { danceSpin = Math.PI * 2 * easeInOut(u); danceY = 0.04 * k * Math.sin(u * Math.PI); }
        else { danceSpin = 0; danceY = 0.14 * k * Math.sin(u * Math.PI); }
      }
      if (m === 'twirl') emitVoice('cheer');
    }
    danceY = 0; danceSpin = 0; play('Idle', { fade: 0.35 });
    if (manual) { while (!stopRequested(tok)) yield; }
  }
  function* shiverTask(tok, manual) {
    play('Shiver', { fade: 0.3 }); yield* wait(manual ? Infinity : rr(3, 6), tok); play('Idle', { fade: 0.35 }); yield* wait(0.4);
  }
  function* relaxTask(tok, manual) {
    play('FloatRing', { fade: 0.4 }); scaleTo(nodes.SwimRing, 1, 0.35); scaleTo(nodes.Duck, 1, 0.45);
    yield* wait(manual ? Infinity : rr(6, 10), tok);
    play('Idle', { fade: 0.4 }); scaleTo(nodes.SwimRing, 0, 0.3); scaleTo(nodes.Duck, 0, 0.3); yield* wait(0.45);
  }
  // setWeather('rain') or setWeather({ state, heat, temp, intensity, windKmh, windFromDeg }); weatherFx.getState()
  // ({state, intensity, windDir, windSpeed, heat}) and liveWeather's weather object ({..., temp, heat}) are accepted as-is.
  function setWeather(w) {
    const obj = w && typeof w === 'object';
    weather = (obj ? w.state : w) || 'clear';
    if (obj) {
      wIntensity = isFinite(w.intensity) ? +w.intensity : 1;
      windKmh = +(w.windKmh ?? w.windSpeed ?? 0) || 0; windFromDeg = +(w.windFromDeg ?? w.windDir ?? 0) || 0;
      const t = w.temp ?? w.tempC ?? w.temperature; tempC = isFinite(t) && t !== null ? +t : null;
      const h = w.heat; hot = weather === 'heat' || h === true || (typeof h === 'number' && h >= HOT_HEAT) || (tempC != null && tempC >= HOT_TEMP_C);
    } else { hot = weather === 'heat'; windKmh = 0; tempC = null; wIntensity = 1; }
    if (RAINY.has(weather) || COLD.has(weather)) hot = false;          // wet/cold beats hot
    const cat = shelterWeather() ? 'shelter' : COLD.has(weather) ? 'cold' : hot ? 'hot' : 'fair';
    ST.weather = weather; ST.hot = hot;
    if (cat !== weatherCat) { weatherCat = cat; if (desired === 'auto' && loaded) desiredToken++; }   // re-plan only when the category changes
  }
  function shelterWeather() {
    if (STORMY.has(weather) || windKmh >= WINDY_KMH) return true;
    if (!RAINY.has(weather)) return false;
    return !(custom && PERS.likesRain >= 0.7 && (weather === 'drizzle' || weather === 'rain'));   // rain lovers stay out in light rain
  }
  function isNight() { return o.isNight ? !!o.isNight() : (hours < 6.3 || hours > 19.6); }
  function sleepyTime() { const n = isNight(); return custom && PERS.nocturnal ? !n : n; }   // nocturnal ones nap by day
  // personality-weighted choice (variants); the classic table below is used for the plain single creature
  function pickAuto() {
    if (!custom) return pickAutoClassic();
    if (shelterWeather()) return pickAutoClassic();
    const P = PERS, w = { wander: 0.36, fish: C.fishSpots.length ? 0.24 : 0, sleep: 0.08, idle: 0.08, cheer: 0.05 * P.cheer, relax: 0.03 * P.relax, shiver: 0, shelterIdle: 0,
      home: 0.08, roof: 0.06 * Math.sqrt(P.restless), water: 0.07, clouds: C.fishSpots.length ? 0.06 * Math.sqrt(P.restless) : 0, swim: o.lagoon ? 0.13 * Math.sqrt(P.restless) : 0 };
    if (o.lagoon) { w.water *= 0.4; w.clouds *= 0.3; }   // on the lagoon the water itself is the fun
    if (sleepyTime()) { w.swim *= 0.1; w.home = 0.45 * P.sleepy; w.sleep = 0.15 * P.sleepy; w.wander = 0.25; w.idle = 0.15; w.fish *= 0.3; w.cheer *= 0.3; w.relax = 0; w.roof *= 0.3; w.clouds *= 0.2; w.water *= 0.5; }
    if (RAINY.has(weather)) { w.roof = 0; w.clouds *= 0.3; w.home += 0.1; w.swim *= 0.5; }
    if (COLD.has(weather)) w.swim *= 0.2;
    if (RAINY.has(weather)) { w.cheer += 0.12; w.wander += 0.1; w.sleep *= 0.5; w.relax += 0.05; }   // out playing in the rain
    if (COLD.has(weather)) { if (P.likesCold > 0.6) { w.cheer += 0.12; w.wander += 0.1; } else w.shiver = 0.25 * (1 - P.likesCold); }
    if (hot) { w.swim += 0.2; w.shelterIdle = 0.45 * (1 - P.likesHeat); w.relax += 0.15 * (1 - P.likesHeat * 0.5); w.sleep *= 0.4; }
    w.idle /= P.restless; w.wander *= Math.sqrt(P.restless);
    let tot = 0; for (const k in w) tot += w[k];
    let r = rand() * tot; for (const k in w) { if ((r -= w[k]) <= 0) return k; }
    return 'idle';
  }
  function pickAutoClassic() {
    if (shelterWeather()) {
      // shelter under the cherry tree; hat on; nap there sometimes
      if (!V && (o.headwear === 'crown' || o.headwear === 'none') && RAINY.has(weather)) setHeadwear('hat');   // varieties keep their own head prop (Petal Pearl keeps its crown)
      const r = rand(); return r < 0.35 ? 'sleepShelter' : r < 0.75 ? 'shelterIdle' : (COLD.has(weather) || !RAINY.has(weather) ? 'shiver' : 'shelterIdle');
    }
    const night = sleepyTime(), r = rand();
    if (night) return r < 0.5 ? 'home' : r < 0.62 ? 'sleep' : r < 0.85 ? 'wander' : 'idle';   // the house is where he sleeps
    if (o.lagoon && !COLD.has(weather) && r >= 0.36 && r < 0.5) return 'swim';
    if (r < 0.36) { const q = rand(); if (q < 0.25) return 'home'; if (q < 0.45) return 'roof'; if (q < 0.65) return 'water'; if (q < 0.85 && C.fishSpots.length) return 'clouds'; }
    if (!C.fishSpots.length && r >= 0.42 && r < 0.70) return 'wander';
    if (COLD.has(weather) && r < 0.25) return 'shiver';
    if (hot) return r < 0.4 ? 'shelterIdle' : r < 0.55 ? 'relax' : r < 0.75 ? 'fish' : r < 0.9 ? 'wander' : 'idle';   // shade, cool off in the ring
    return r < 0.42 ? 'wander' : r < 0.70 ? 'fish' : r < 0.84 ? 'sleep' : r < 0.92 ? 'idle' : r < 0.97 ? 'cheer' : 'relax';
  }
  function* shelterIdle(tok) {
    const sp = sleepSpot(true); if (!sp) { yield* idleTask(tok, rr(3, 6)); return; }
    const [sx, sz] = sp;
    if (Math.hypot(sx - pos.x, sz - pos.z) > 0.15 && !(yield* walkTo(sx, sz, tok))) return;
    yield* turnTo(Math.atan2(0.3, 1), tok, 1.0);
    yield* idleTask(tok, rr(5, 9));
  }
  // ------------------------------------------------------------------ house, roof, grill, water, clouds (Dec 2026)
  // Scripted "free" motion: tasks move pos directly (no walk grid, no foot IK) and recover() always brings him back to
  // walkable ground. House-local points come from the island's House node (door x 0.15, window x -0.35 sill 0.30,
  // walls x ±0.65 / front z 0.75, ridge y 1.74 along x = 0, eaves y 0.84 at x ±0.8).
  let freeOn = false, away = false, clipOn = false, carry = false, onGrill = false, anchor = null, modelH = 0.25 * o.scale / 0.42;
  const clipPlane = new THREE.Plane(), clipPt = new THREE.Vector3(), _cn = new THREE.Vector3(), _cw = new THREE.Vector3();
  let houseRef, cloudRef, grill = null, fishBase = null;
  const KK = () => o.scale / 0.42;
  const STOP = { stop: true }; let curTok = null;   // a behaviour change mid-glide unwinds the whole scripted task (brain catches STOP, then recover())
  function house() { if (houseRef === undefined) houseRef = parent.getObjectByName('House') || null; return houseRef; }
  function H2I(x, y, z) { const h = house(), v = new THREE.Vector3(x, y, z); if (!h) return v; return v.applyQuaternion(h.quaternion).add(h.position); }
  function yawOf(dx, dz) { const h = house(), v = new THREE.Vector3(dx, 0, dz); if (h) v.applyQuaternion(h.quaternion); return Math.atan2(v.x, v.z); }
  const groundAt = (x, z) => { const g = sampleGround(x, z); return g == null || !isFinite(g) ? pos.y : g; };
  const roofY = (x) => 0.844 + Math.max(0, 0.8 - Math.abs(x)) * 1.12;
  function setClip(on, y = 0) {
    clipOn = on; if (on) clipPt.set(pos.x, y, pos.z);
    model.traverse((n) => { if (!n.isMesh) return; for (const m of (Array.isArray(n.material) ? n.material : [n.material])) { const want = on ? [clipPlane] : null; if ((m.clippingPlanes && m.clippingPlanes.length) !== !!want) { m.clippingPlanes = want; m.needsUpdate = true; } } });
    if (on) updateClip();
  }
  function updateClip() {   // a horizontal plane at the window sill, in world space (the island moves): everything below is not drawn
    parent.updateWorldMatrix(true, false);
    _cn.set(0, 1, 0).transformDirection(parent.matrixWorld); _cw.copy(clipPt).applyMatrix4(parent.matrixWorld);
    clipPlane.setFromNormalAndCoplanarPoint(_cn, _cw);
  }
  function* glide(tx, ty, tz, { speed = SPEED * 0.8, dur = null, arc = 0, clip = 'Walk', ts = 0.85, face = true, ease = false } = {}) {
    freeOn = true; if (path) setPath(null);
    const sx = pos.x, sy = pos.y, sz = pos.z, d = Math.hypot(tx - sx, ty - sy, tz - sz), T = dur != null ? dur : Math.max(0.12, d / speed);
    if (clip) play(clip, { restart: clipName !== clip, timeScale: ts, fade: 0.25 });
    if (face && Math.hypot(tx - sx, tz - sz) > 0.02) desiredHeading = Math.atan2(tx - sx, tz - sz);
    let t = 0;
    while (t < T) { if (curTok != null && stopRequested(curTok)) throw STOP; t += yield; const k = Math.min(1, t / T), e = ease ? k * k * (3 - 2 * k) : k;
      pos.set(sx + (tx - sx) * e, sy + (ty - sy) * e + arc * Math.sin(Math.PI * k), sz + (tz - sz) * e); }
  }
  function show(v) { away = !v; if (model) model.visible = v && !hidden; }
  function resetFree() { freeOn = false; away = false; carry = false; onGrill = false; if (model && clipOn) setClip(false); if (model) model.visible = !hidden; if (grill) { grill.visible = false; grill.scale.setScalar(1e-3); } restoreFish(); }
  function restoreFish() { if (fish && fishBase) fish.traverse((n) => { if (n.isMesh && n.material.color && n.userData.c0) { n.material.color.copy(n.userData.c0); n.material.emissiveIntensity = 0.35; } }); }
  function dropFish() { carry = false; onGrill = false; if (fish) scaleTo(fish, 0, 0.3); restoreFish(); }
  function* recover() {
    curTok = null;
    if (clipOn) setClip(false);
    if (carry || onGrill) dropFish();
    if (grill && grill.visible) scaleTo(grill, 0, 0.4);
    if (!freeOn && !away) return;
    if (nodes.SwimRing && nodes.SwimRing.scale.x > 0.01 && clipName === 'FloatRing') { scaleTo(nodes.SwimRing, 0, 0.3); scaleTo(nodes.Duck, 0, 0.3); }
    if (o.lagoon && pos.y < o.lagoon.waterY - 0.02) ripple(pos.x, pos.z, 1, 'splash');
    const a = anchor && spotOK(anchor[0], anchor[1]) ? anchor : nearestWalkable(pos.x, pos.z, C.mainComp) || [pos.x, pos.z];
    if (away) { const d = H2I(0.15, 0, 1.0); pos.set(d.x, groundAt(d.x, d.z), d.z); show(true); }
    yield* glide(a[0], groundAt(a[0], a[1]), a[1], { dur: 0.7, arc: 0.12 * KK(), clip: 'Idle', ease: true });
    freeOn = false; groundY = pos.y; anchor = null; play('Idle', { fade: 0.3 });
  }
  // ---- home: in through the door, peek out of the window, sleep inside at night (zzz bubbles float out of the window)
  function* peek(tok, looks = 2) {
    if (claimedByOther('window')) { yield* wait(1.5, tok); return; }
    C.claims.set('window', self.id);
    try {
      const w = H2I(-0.31, 0, 0.75 + 0.1 * KK()), sill = house().position.y + 0.30, front = yawOf(0, 1);
      freeOn = true; pos.set(w.x, sill - modelH - 0.02, w.z); heading = front; desiredHeading = front; angVel = 0;
      setClip(true, sill); show(true); play('Idle', { fade: 0.2 });
      yield* glide(w.x, sill - modelH * 0.42, w.z, { dur: 0.7, clip: null, face: false, ease: true });
      for (let i = 0; i < looks && !stopRequested(tok); i++) { desiredHeading = front + (i % 2 ? -0.55 : 0.55); yield* wait(rr(0.9, 1.6), tok); }
      desiredHeading = front; if (!stopRequested(tok) && rand() < 0.5) { play('Cheer', { fade: 0.2, phase: 0 }); yield* wait(CLIP_INFO.Cheer.dur); play('Idle', { fade: 0.3 }); }
      yield* wait(0.6, tok);
      yield* glide(w.x, sill - modelH - 0.02, w.z, { dur: 0.55, clip: null, face: false, ease: true });
    } finally { setClip(false); show(false); if (C.claims.get('window') === self.id) C.claims.delete('window'); }
  }
  function* homeTask(tok, manual) {
    if (!house()) { yield* idleTask(tok, 2); return; }
    const out = H2I(0.15, 0, 1.3), a = nearestWalkable(out.x, out.z, C.mainComp);
    if (!a || !(yield* walkTo(a[0], a[1], tok))) return;
    anchor = a;
    const door = H2I(0.15, 0, 1.02), inside = H2I(0.15, 0, 0.45), front = yawOf(0, 1);
    yield* glide(door.x, groundAt(door.x, door.z), door.z, { speed: SPEED * 0.7 });
    desiredHeading = front + Math.PI; yield* wait(0.35);
    yield* glide(inside.x, pos.y, inside.z, { speed: SPEED * 0.6 });   // the door and walls hide him as he goes in
    show(false); play('Idle', { fade: 0.2 });
    const night = sleepyTime();
    if (night) {
      // sleep by the window: only the zzz bubbles show, drifting out through the glass
      const w = H2I(-0.35, 0, 0.82 + 0.06 * KK()); pos.set(w.x, house().position.y + 0.30 - modelH * 0.55, w.z); heading = desiredHeading = yawOf(1, 0.25);
      if (!manual || rand() < 0.5) yield* peek(tok, 2);
      if (!stopRequested(tok)) {
        pos.set(w.x, house().position.y + 0.32 - modelH * 0.3, w.z);
        play('SleepDown', { fade: 0.3 }); yield* waitClip('SleepDown'); play('SleepLoop', { fade: 0.25, phase: 0 });
        const dur = manual ? Infinity : rr(30, 60) * (custom ? PERS.sleepy : 1);
        let t = 0; while (t < dur && !stopRequested(tok)) t += yield;
        play('WakeUp', { fade: 0.3 }); yield* waitClip('WakeUp'); play('Idle', { fade: 0.3 });
        if (!stopRequested(tok)) yield* peek(tok, 1);
      }
    } else {
      yield* wait(rr(1.5, 3), tok);
      let n = manual ? Infinity : 1 + ((rand() * 2) | 0);
      while (n-- > 0 && !stopRequested(tok)) { yield* peek(tok, 2); yield* wait(rr(2, 5), tok); }
    }
    // out again
    const ins = H2I(0.15, 0, 0.45); pos.set(ins.x, groundAt(door.x, door.z), ins.z); heading = desiredHeading = front; show(true);
    yield* glide(door.x, groundAt(door.x, door.z), door.z, { speed: SPEED * 0.6 });
    yield* glide(a[0], groundAt(a[0], a[1]), a[1], { speed: SPEED * 0.7 });
    freeOn = false; groundY = pos.y; anchor = null; play('Idle', { fade: 0.35 });
  }
  // ---- roof: up the right-hand wall, onto the eave, up the slope, sit on the ridge and enjoy the view
  function* roofTask(tok, manual) {
    if (!house() || claimedByOther('roof')) { yield* wanderTask(tok, false); return; }
    C.claims.set('roof', self.id);
    try {
      const zc = 0.45, foot0 = H2I(1.08, 0, zc), a = nearestWalkable(foot0.x, foot0.z, C.mainComp);
      if (!a || !(yield* walkTo(a[0], a[1], tok))) return;
      anchor = a;
      const wall = H2I(0.9, 0, zc), toHouse = yawOf(-1, 0), front = yawOf(0, 1);
      yield* glide(wall.x, groundAt(wall.x, wall.z), wall.z, { speed: SPEED * 0.7 });
      desiredHeading = toHouse; yield* wait(0.4);
      const up = H2I(0.9, 0.93, zc); yield* glide(up.x, up.y, up.z, { speed: SPEED * 0.45, ts: 1.25, face: false });   // climbing
      const eave = H2I(0.68, roofY(0.68), zc); yield* glide(eave.x, eave.y, eave.z, { dur: 0.45, arc: 0.05, clip: 'Idle', ease: true });
      const ridge = H2I(0.05, roofY(0.05), zc); yield* glide(ridge.x, ridge.y, ridge.z, { speed: SPEED * 0.55, ts: 0.8 });
      desiredHeading = front; yield* wait(0.5);
      // sit: the lie-down clip held a third of the way in
      play('SleepDown', { fade: 0.35 }); yield* wait(0.42); if (actions.SleepDown) actions.SleepDown.paused = true;
      const dur = manual ? Infinity : rr(10, 22); let t = 0, nextLook = rr(2, 4);
      while (t < dur && !stopRequested(tok)) { const dt = yield; t += dt; if ((nextLook -= dt) <= 0) { nextLook = rr(2.5, 5); desiredHeading = front + rr(-0.7, 0.7); } }
      if (actions.SleepDown) actions.SleepDown.paused = false;
      play('Idle', { fade: 0.4 }); desiredHeading = front; yield* wait(0.5);
      if (!manual && !stopRequested(tok) && rand() < 0.4) { play('Cheer', { fade: 0.2, phase: 0 }); yield* wait(CLIP_INFO.Cheer.dur * 2); }
      // and back down
      yield* glide(eave.x, eave.y, eave.z, { speed: SPEED * 0.6, ts: 0.8 });
      const land = H2I(1.02, 0, zc); yield* glide(land.x, groundAt(land.x, land.z), land.z, { dur: 0.75, arc: 0.16, clip: 'Idle', ease: true });
      yield* glide(a[0], groundAt(a[0], a[1]), a[1], { speed: SPEED * 0.8 });
      freeOn = false; groundY = pos.y; anchor = null; play('Idle', { fade: 0.3 });
    } finally { if (actions.SleepDown) actions.SleepDown.paused = false; if (C.claims.get('roof') === self.id) C.claims.delete('roof'); }
  }
  // ---- grill: a little kettle grill in front of the house; the cloud fish sizzles, gets flipped, and is eaten
  const smoke = [];
  function makeGrill() {
    const g = new THREE.Group(); g.name = 'SproutGrill';
    const metal = new THREE.MeshStandardMaterial({ color: 0x2c2c33, roughness: 0.45, metalness: 0.5 }); ownMats.push(metal);
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.055, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), metal); bowl.position.y = 0.105; bowl.material.side = THREE.DoubleSide;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.004, 6, 24), metal); rim.rotation.x = Math.PI / 2; rim.position.y = 0.105;
    const grate = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.003, 20), new THREE.MeshStandardMaterial({ color: 0x9a9aa3, roughness: 0.35, metalness: 0.7, wireframe: true })); grate.position.y = 0.1;
    const coalM = new THREE.MeshStandardMaterial({ color: 0x3a1408, emissive: 0xff5a1a, emissiveIntensity: 1.4, roughness: 1 }); ownMats.push(coalM, grate.material);
    for (let i = 0; i < 7; i++) { const c = new THREE.Mesh(new THREE.IcosahedronGeometry(0.011, 0), coalM); const a = i / 7 * 6.28; c.position.set(Math.cos(a) * 0.025 * (i % 2 + 0.4), 0.088, Math.sin(a) * 0.025 * (i % 2 + 0.4)); g.add(c); }
    for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.08, 5), metal); const a = i / 3 * 6.28; l.position.set(Math.cos(a) * 0.035, 0.04, Math.sin(a) * 0.035); l.rotation.z = Math.cos(a) * 0.25; l.rotation.x = -Math.sin(a) * 0.25; g.add(l); }
    const glow = new THREE.PointLight(0xff7a2a, 0, 0.6, 2); glow.position.y = 0.13; g.add(glow); g.userData.glow = glow; g.userData.coal = coalM;
    g.add(bowl, rim, grate);
    const sm = new THREE.MeshBasicMaterial({ color: 0xf1f1f4, transparent: true, opacity: 0, depthWrite: false }); ownMats.push(sm);
    for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), sm.clone()); ownMats.push(m.material); m.visible = false; g.add(m); smoke.push({ m, t: 1, x: 0, z: 0 }); }
    g.visible = false; g.scale.setScalar(1e-3); g.userData.s = 1.5 * KK(); fx.add(g); return g;
  }
  let smokeOn = 0, smokeT = 0;
  function updateExtras(dt) {
    if (clipOn) updateClip();
    if (!grill || !grill.visible) return;
    const glow = grill.userData.glow; glow.intensity = 0.25 + 0.12 * Math.sin(simTime * 13) + (smokeOn ? 0.25 : 0); grill.userData.coal.emissiveIntensity = 1.2 + 0.4 * Math.sin(simTime * 7.3);
    if (smokeOn && (smokeT -= dt) <= 0) { smokeT = rr(0.18, 0.35); const s = smoke.find((q) => q.t >= 1); if (s) { s.t = 0; s.x = rr(-0.02, 0.02); s.z = rr(-0.02, 0.02); s.m.visible = true; } }
    for (const s of smoke) { if (s.t >= 1) { s.m.visible = false; continue; } s.t = Math.min(1, s.t + dt / 1.8);
      s.m.position.set(s.x + Math.sin(s.t * 5 + s.x * 90) * 0.012, 0.12 + s.t * 0.3, s.z); s.m.scale.setScalar(0.008 + 0.03 * s.t); s.m.material.opacity = 0.45 * (1 - s.t) * Math.min(1, s.t * 5); }
  }
  function* grillTask(tok) {
    if (!house() || claimedByOther('grill')) { dropFish(); return; }
    C.claims.set('grill', self.id);
    try {
      if (!grill) grill = makeGrill();
      const g = H2I(0.95, 0, 1.3), st = nearestWalkable(g.x - 0.2 * KK(), g.z, C.mainComp);
      if (!st || !(yield* walkTo(st[0], st[1], tok))) { dropFish(); return; }
      grill.position.set(g.x, groundAt(g.x, g.z), g.z); grill.rotation.y = rand() * 6;
      yield* turnTo(Math.atan2(g.x - pos.x, g.z - pos.z), tok, 1.0);
      scaleTo(grill, grill.userData.s, 0.45); yield* wait(0.5);
      // fish onto the grate
      if (!fishBase) { fishBase = true; fish.traverse((n) => { if (n.isMesh && n.material.color) n.userData.c0 = n.material.color.clone(); }); }
      carry = false; onGrill = true; const from = fish.position.clone(), to = new THREE.Vector3(g.x, grill.position.y + 0.112 * grill.userData.s, g.z);
      play('Catch', { fade: 0.2 });
      tween(0.45, (k) => { fish.position.lerpVectors(from, to, k); fish.position.y += Math.sin(Math.PI * k) * 0.05; fish.rotation.set(Math.PI / 2 * k, 0, 0); });
      yield* wait(0.5); play('Idle', { fade: 0.3 }); smokeOn = 1;
      const cooked = new THREE.Color(0xc98a46); let t = 0; const T = 6;
      while (t < T && !stopRequested(tok)) {
        const dt = yield; t += dt; const k = Math.min(1, t / T);
        fish.traverse((n) => { if (n.isMesh && n.userData.c0) { n.material.color.copy(n.userData.c0).lerp(cooked, k); n.material.emissiveIntensity = 0.35 * (1 - k); } });
        fish.position.y = to.y + Math.abs(Math.sin(t * 20)) * 0.002;   // sizzle
        if (t > T / 2 && t - dt <= T / 2) { const r0 = fish.rotation.z; tween(0.35, (q) => { fish.rotation.z = r0 + Math.PI * q; fish.position.y = to.y + Math.sin(Math.PI * q) * 0.04; }); }
      }
      smokeOn = 0;
      if (stopRequested(tok)) { dropFish(); scaleTo(grill, 0, 0.4); return; }
      // eat it
      play('Catch', { fade: 0.2 }); yield* wait(0.3); onGrill = false; carry = true;
      yield* wait(0.5); play('Idle', { fade: 0.3 });
      scaleTo(fish, 0, 0.8); yield* wait(0.85); carry = false; restoreFish(); emitGame('eat');
      play('Cheer', { fade: 0.2, phase: 0 }); yield* wait(CLIP_INFO.Cheer.dur * 2 - 0.1); play('Idle', { fade: 0.4 });
      yield* wait(1.5); scaleTo(grill, 0, 0.5);
    } finally { if (C.claims.get('grill') === self.id) C.claims.delete('grill'); }
  }
  // ---- water: drink from the spring or splash about in it
  function* waterTask(tok, manual) {
    const zn = (C.zones || []).find((z) => z.id === 'spring-pool') || DEFAULT_AVOID_ZONES[0], r = zn.r + (C.avoidMargin || 0) + 0.09;
    let best = null, bd = 1e9;
    for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2, x = zn.x + Math.cos(a) * r, z = zn.z + Math.sin(a) * r; if (!spotOK(x, z) || inZone(x, z, (C.avoidMargin || 0) * 0.5)) continue; const d = Math.hypot(x - pos.x, z - pos.z); if (d < bd) { bd = d; best = [x, z]; } }
    if (!best) { yield* idleTask(tok, 2); return; }
    if (!(yield* walkTo(best[0], best[1], tok))) return;
    yield* turnTo(Math.atan2(zn.x - pos.x, zn.z - pos.z), tok, 1.0);
    const dx = zn.x - pos.x, dz = zn.z - pos.z, dl = Math.hypot(dx, dz) || 1;
    cloudPt.set(pos.x + dx / dl * 0.13 * KK() + dx / dl * 0.05, pos.y - 0.01, pos.z + dz / dl * 0.13 * KK() + dz / dl * 0.05);
    const drink = manual ? rand() < 0.5 : rand() < 0.55;
    let rounds = manual ? Infinity : drink ? 2 + ((rand() * 2) | 0) : 1;
    while (rounds-- > 0 && !stopRequested(tok)) {
      if (drink) {   // scoop and sip
        play('Catch', { fade: 0.25 }); yield* wait(0.35); puff(cloudPt); emitGame('drink'); yield* waitClip('Catch');
        play('Idle', { fade: 0.3 }); yield* wait(rr(1, 2), tok);
      } else {       // splash about
        play('Cheer', { fade: 0.2, phase: 0 }); emitGame('splash'); let t = 0, nx = 0;
        while (t < 3.2 && !stopRequested(tok)) { const dt = yield; t += dt; if ((nx -= dt) <= 0) { nx = rr(0.3, 0.55); puff(cloudPt); } }
        play('Idle', { fade: 0.35 }); yield* wait(rr(1, 2), tok);
      }
    }
  }
  // ---- clouds: hop down onto the cloud sea, wander from puff to puff, then float back up in the swim ring
  const rc = new THREE.Raycaster(), _r0 = new THREE.Vector3(), _rd = new THREE.Vector3();
  function cloudMeshes() {
    if (cloudRef === undefined) { const top = parent.parent || parent, g = top.getObjectByName('Clouds'); cloudRef = []; if (g) g.traverse((n) => { if (n.isMesh) cloudRef.push(n); }); }
    return cloudRef;
  }
  function cloudTop(x, z) {
    const list = cloudMeshes(); if (!list.length) return null;
    parent.updateWorldMatrix(true, false); _r0.set(x, 2, z).applyMatrix4(parent.matrixWorld); _rd.set(0, -1, 0).transformDirection(parent.matrixWorld);
    rc.set(_r0, _rd); rc.far = 6; const h = rc.intersectObjects(list, false)[0]; if (!h) return null;
    return parent.worldToLocal(h.point.clone()).y;
  }
  function* cloudsTask(tok, manual) {
    const spots = C.fishSpots; if (!spots.length) { yield* wanderTask(tok, false); return; }
    const s = spots[(rand() * spots.length) | 0];
    if (!(yield* walkTo(s.x, s.z, tok, { finalDir: s.dir }))) return;
    anchor = [s.x, s.z];
    yield* turnTo(Math.atan2(s.dir[0], s.dir[1]), tok, 1.0);
    const isl = Math.hypot(s.x, s.z) + 0.25;
    let cx = s.x + s.dir[0] * 0.62, cz = s.z + s.dir[1] * 0.62, cy = cloudTop(cx, cz); if (cy == null) cy = s.cloud[1];
    play('Cheer', { fade: 0.2, phase: 0 }); yield* wait(0.5);
    yield* glide(cx, cy, cz, { dur: 1.0, arc: 0.3 * KK(), clip: 'Idle', ease: true });
    cloudPt.set(cx, cy + 0.01, cz); puff(cloudPt);
    let hops = manual ? Infinity : 3 + ((rand() * 3) | 0);
    while (hops-- > 0 && !stopRequested(tok)) {
      let nx = null, ny = 0, nz = 0;
      for (let k = 0; k < 14 && nx == null; k++) {
        const a = Math.atan2(cz, cx) + rr(-1.3, 1.3), d = rr(0.25, 0.55), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        if (Math.hypot(x, z) < isl) continue; const y = cloudTop(x, z);
        if (y == null || y > 0.05 || y < cy - 0.4 || y < -1.4) continue; nx = x; ny = y; nz = z;
      }
      if (nx == null) break;
      yield* glide(nx, ny, nz, { speed: SPEED * 0.75, ts: 0.85 });
      cx = nx; cy = ny; cz = nz;
      play('Idle', { fade: 0.3 }); yield* wait(rr(0.8, 2), tok);
      if (rand() < 0.3) { desiredHeading = heading + rr(-1.2, 1.2); yield* wait(1, tok); }
      if (rand() < 0.2) { play('Cheer', { fade: 0.2, phase: 0 }); yield* wait(CLIP_INFO.Cheer.dur); }
    }
    // float home in the swim ring
    play('FloatRing', { fade: 0.4 }); scaleTo(nodes.SwimRing, 1, 0.35); scaleTo(nodes.Duck, 1, 0.45); yield* wait(0.6);
    yield* glide(s.x, groundAt(s.x, s.z), s.z, { dur: 2.4, arc: 0.12, clip: null, face: false, ease: true });
    scaleTo(nodes.SwimRing, 0, 0.3); scaleTo(nodes.Duck, 0, 0.3); play('Idle', { fade: 0.4 });
    freeOn = false; groundY = pos.y; anchor = null; yield* wait(0.4);
  }
  // ---- lagoon: wade in from the beach, paddle about (wake ripples), dive under and pop up, or drift in the swim ring.
  // The lagoon water is opaque, so whatever is below the surface simply is not seen: half-submerged = swimming.
  const LG = o.lagoon || null;
  function swimAt(x, z) { if (!LG) return false; const i = Math.round((x - LG.x0) / LG.res), j = Math.round((z - LG.z0) / LG.res); return j >= 0 && j < LG.nz && i >= 0 && i < LG.nx && LG.swim[j].charCodeAt(i) === 49; }
  function clearSwim(ax, az, bx, bz) { const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 0.08)); for (let k = 1; k <= n; k++) if (!swimAt(ax + (bx - ax) * k / n, az + (bz - az) * k / n)) return false; return true; }
  function ripple(x, z, k = 1, kind = 'ring') { try { if (o.onRipple) o.onRipple(x, z, k * (o.scale / 0.42), kind); } catch (e) {} }
  function pickSwim(cx, cz, home, reach = 2.4) {
    for (let k = 0; k < 24; k++) { const a = rr(0, Math.PI * 2), d = rr(0.35, 1.2) * KK(), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (Math.hypot(x - home[0], z - home[1]) > reach || !clearSwim(cx, cz, x, z)) continue;
      if (C.members.some((m) => m !== self && m.pos && Math.hypot(m.pos.x - x, m.pos.z - z) < 0.35)) continue;
      return [x, z]; }
    return null;
  }
  function* swimTo(tx, tz, depth, { speed = SPEED * 0.5, clip = 'Walk', ts = 0.55, wakeEvery = 0.35, bobA = 0.012, kind = 'wake' } = {}) {
    freeOn = true; if (path) setPath(null);
    const sx = pos.x, sz = pos.z, sy = pos.y, d = Math.hypot(tx - sx, tz - sz), T = Math.max(0.25, d / speed), ty = LG.waterY - depth;
    if (clip) play(clip, { restart: clipName !== clip, timeScale: ts, fade: 0.3 });
    if (d > 0.02) desiredHeading = Math.atan2(tx - sx, tz - sz);
    let t = 0, nw = 0;
    while (t < T) { if (curTok != null && stopRequested(curTok)) throw STOP; const dt = yield; t += dt; const k = Math.min(1, t / T), e = k * k * (3 - 2 * k), ky = Math.min(1, t / 0.4);
      pos.set(sx + (tx - sx) * e, sy + (ty - sy) * ky + Math.sin(simTime * 3.1 + self.id) * bobA, sz + (tz - sz) * e);
      if ((nw -= dt) <= 0) { nw = wakeEvery; ripple(pos.x, pos.z, kind === 'bubble' ? 0.4 : 0.55, kind); } }
  }
  function* bobFor(sec, depth, tok, bobA = 0.014) {
    let t = 0, nr = 0; const y0 = LG.waterY - depth;
    while (t < sec) { if (curTok != null && stopRequested(curTok)) throw STOP; if (tok != null && stopRequested(tok)) return; const dt = yield; t += dt;
      pos.y = y0 + Math.sin(simTime * 2.4 + self.id) * bobA; if ((nr -= dt) <= 0) { nr = 1.3; ripple(pos.x, pos.z, 0.3, 'ring'); } }
  }
  function* dive(home) {
    const sx = pos.x, sz = pos.z, h = heading, fx = Math.sin(h), fz = Math.cos(h);
    play('Cheer', { fade: 0.2, phase: 0 }); yield* wait(0.35);
    yield* glide(sx + fx * 0.08, LG.waterY + 0.05 * KK(), sz + fz * 0.08, { dur: 0.3, clip: null, face: false, ease: true });   // a little hop
    yield* glide(sx + fx * 0.2, LG.waterY - modelH * 1.6, sz + fz * 0.2, { dur: 0.4, clip: null, face: false });            // head first, under
    ripple(pos.x, pos.z, 1.5, 'splash'); cloudPt.set(pos.x, LG.waterY + 0.01, pos.z); puff(cloudPt); emitGame('splash');
    const nxt = pickSwim(pos.x, pos.z, home) || [pos.x, pos.z];
    yield* swimTo(nxt[0], nxt[1], modelH * 1.6, { speed: SPEED * 0.6, clip: 'Walk', ts: 0.8, wakeEvery: 0.28, bobA: 0, kind: 'bubble' });   // a trail of bubbles
    yield* glide(pos.x, LG.waterY - modelH * 0.4, pos.z, { dur: 0.35, clip: null, face: false, ease: true });                   // pop up
    ripple(pos.x, pos.z, 1.1, 'splash'); cloudPt.set(pos.x, LG.waterY + 0.01, pos.z); puff(cloudPt);
    play('Cheer', { fade: 0.2, phase: 0 }); yield* wait(CLIP_INFO.Cheer.dur * 0.8);
  }
  function* swimTask(tok, manual, mode = null) {
    if (!LG || !LG.entries || !LG.entries.length) { yield* waterTask(tok, manual); return; }
    if (!mode) mode = rand() < 0.3 ? 'float' : 'swim';
    const ents = LG.entries.filter((e) => spotOK(e.land[0], e.land[1]));
    if (!ents.length) { yield* waterTask(tok, manual); return; }
    ents.sort((a, b) => Math.hypot(a.land[0] - pos.x, a.land[1] - pos.z) - Math.hypot(b.land[0] - pos.x, b.land[1] - pos.z));
    const e = ents[Math.min(ents.length - 1, (rand() * Math.min(3, ents.length)) | 0)], ring = mode === 'float';
    if (!(yield* walkTo(e.land[0], e.land[1], tok))) return;
    anchor = [e.land[0], e.land[1]];
    yield* turnTo(Math.atan2(e.water[0] - pos.x, e.water[1] - pos.z), tok, 1.0);
    const depth = ring ? modelH * 0.1 : modelH * 0.55;   // the ring floats at the surface
    if (ring) { play('FloatRing', { fade: 0.4 }); scaleTo(nodes.SwimRing, 1, 0.35); scaleTo(nodes.Duck, 1, 0.45); yield* wait(0.6); }
    else { play('Cheer', { fade: 0.2, phase: 0 }); yield* wait(0.45); }
    yield* glide(e.water[0], LG.waterY - depth, e.water[1], { dur: 0.8, arc: (ring ? 0.1 : 0.22) * KK(), clip: null, ease: true });   // hop in
    ripple(pos.x, pos.z, ring ? 1.0 : 1.4, 'splash'); cloudPt.set(pos.x, LG.waterY + 0.01, pos.z); puff(cloudPt); emitGame('splash');
    const trail = [[pos.x, pos.z]];
    let legs = manual ? Infinity : 3 + ((rand() * 4) | 0);
    while (legs-- > 0 && !stopRequested(tok)) {
      const nxt = pickSwim(pos.x, pos.z, e.water); if (!nxt) break;
      if (ring) yield* swimTo(nxt[0], nxt[1], depth, { speed: SPEED * 0.22, clip: 'FloatRing', ts: 1, wakeEvery: 0.8, bobA: 0.02 });
      else yield* swimTo(nxt[0], nxt[1], depth, { speed: SPEED * 0.5, clip: 'Walk', ts: 0.6 });
      trail.push([pos.x, pos.z]);
      if (!ring && (mode === 'dive' || rand() < 0.35)) { yield* dive(e.water); trail.push([pos.x, pos.z]); yield* bobFor(0.6, depth, tok); }
      else { if (!ring) play('Idle', { fade: 0.4 }); yield* bobFor(rr(1.2, 2.8), depth, tok, ring ? 0.02 : 0.014); if (ring && rand() < 0.4) desiredHeading = heading + rr(-1.5, 1.5); }
    }
    // back the way he came (the way is known to be open water), then out onto the sand
    for (let i = trail.length - 2; i >= 0; i--) yield* swimTo(trail[i][0], trail[i][1], depth, ring ? { speed: SPEED * 0.3, clip: 'FloatRing', ts: 1, wakeEvery: 0.8, bobA: 0.02 } : { speed: SPEED * 0.55, clip: 'Walk', ts: 0.6 });
    yield* glide(e.water[0], LG.waterY - depth, e.water[1], { dur: 0.3, clip: null, ease: true });
    ripple(pos.x, pos.z, 0.9, 'splash');
    yield* glide(e.land[0], groundAt(e.land[0], e.land[1]), e.land[1], { dur: 0.9, arc: 0.14 * KK(), clip: ring ? null : 'Walk', ease: true });
    if (ring) { scaleTo(nodes.SwimRing, 0, 0.3); scaleTo(nodes.Duck, 0, 0.3); }
    play('Idle', { fade: 0.4 }); freeOn = false; groundY = pos.y; anchor = null; yield* wait(0.4);
    if (!ring && rand() < 0.5) { play('Shiver', { fade: 0.2 }); yield* wait(0.8); play('Idle', { fade: 0.3 }); }   // shake off the water
  }
  // ---- planting: seed drops, wiggles, dirt puff, then the Grow clip pops him up
  let spawnReq = null, hidden = false, grownResolve = null;
  let danceY = 0, danceSpin = 0;   // Cloud Garden intro dance: extra hop + twirl on top of the normal pose
  const puffs = [], own = { seedGeo: null, puffGeo: null };
  function spawnPoint(x, z) {
    let best = null, bd = 1e9;
    const tryP = (px, pz) => {
      if (!spotOK(px, pz) || inZone(px, pz, (C.avoidMargin || 0) + 0.05) || (C.members.length > 1 && nearPeer(px, pz, 0.55))) return;
      const d = Math.hypot(px - x, pz - z); if (d < bd) { bd = d; best = [px, pz]; }
    };
    tryP(x, z);
    for (let r = 0.1; r <= 1.5 && !best; r += 0.1) for (let a = 0; a < 16; a++) tryP(x + Math.cos(a / 16 * 6.2832) * r, z + Math.sin(a / 16 * 6.2832) * r);
    return best || nearestWalkable(x, z, C.mainComp) || [x, z];
  }
  function makeSeed() {
    if (!own.seedGeo) { own.seedGeo = new THREE.SphereGeometry(1, 14, 10); own.seedGeo.scale(0.75, 1, 0.75); }
    const m = new THREE.Mesh(own.seedGeo, new THREE.MeshStandardMaterial({ color: V ? V.seedColor : new THREE.Color('#8a6a3a'), roughness: 0.35 }));
    m.castShadow = true; m.name = 'Seed'; m.scale.setScalar(0.03 * o.scale / 0.42); return m;
  }
  function puffDirt(at) {
    if (!own.puffGeo) own.puffGeo = new THREE.IcosahedronGeometry(1, 0);
    const N = 12, k = o.scale / 0.42;
    const mesh = new THREE.InstancedMesh(own.puffGeo, new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), N);
    mesh.frustumCulled = false; mesh.name = 'DirtPuff';
    const parts = [], c = new THREE.Color(), dirt = new THREE.Color('#8a6a45'), grass = new THREE.Color('#6fae3f');
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2 + rand() * 0.5, sp = (0.22 + rand() * 0.25) * k;
      parts.push({ x: at.x, y: at.y + 0.01 * k, z: at.z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: (0.35 + rand() * 0.35) * k, s: (0.009 + rand() * 0.01) * k, r: rand() * 6 });
      mesh.setColorAt(i, c.copy(i % 4 === 3 ? grass : dirt).offsetHSL(0, 0, (rand() - 0.5) * 0.12));
    }
    fx.add(mesh); puffs.push({ mesh, parts, t: 0 });
  }
  const _pm = new THREE.Matrix4(), _pq = new THREE.Quaternion(), _pe = new THREE.Euler(), _pp = new THREE.Vector3(), _ps = new THREE.Vector3();
  function updatePuffs(dt) {
    for (let j = puffs.length - 1; j >= 0; j--) {
      const P = puffs[j]; P.t += dt; const life = 0.75, f = clamp01(P.t / life);
      for (let i = 0; i < P.parts.length; i++) {
        const q = P.parts[i]; q.vy -= 2.2 * (o.scale / 0.42) * dt; q.x += q.vx * dt; q.z += q.vz * dt; q.y += q.vy * dt;
        const g = sampleGround(q.x, q.z); if (q.y < g) { q.y = g; q.vy = 0; q.vx *= 0.8; q.vz *= 0.8; }
        q.r += dt * 6; _pp.set(q.x, q.y, q.z); _pq.setFromEuler(_pe.set(q.r, q.r * 0.7, 0)); _ps.setScalar(Math.max(1e-4, q.s * (1 - f * f)));
        P.mesh.setMatrixAt(i, _pm.compose(_pp, _pq, _ps));
      }
      P.mesh.instanceMatrix.needsUpdate = true;
      if (P.t >= life) { fx.remove(P.mesh); P.mesh.material.dispose(); P.mesh.dispose(); puffs.splice(j, 1); }
    }
  }
  function* growTask(req) {
    const k = o.scale / 0.42;
    if (!hidden) {   // re-planting a grown creature: he shrinks back into the ground first
      const s0 = model.scale.x; tween(0.35, (e) => model.scale.setScalar(Math.max(1e-3, s0 * (1 - easeInOut(e)))));
      yield* wait(0.38); hidden = true; model.visible = false; model.scale.setScalar(o.scale);
    }
    resetFree();
    if (bobMode !== 'off') { bobMode = 'off'; for (const n of [nodes.Rod, bob, fish]) if (n) { n.visible = false; n.scale.setScalar(1e-3); } }
    for (const n of [nodes.SwimRing, nodes.Duck]) if (n) { n.visible = false; n.scale.setScalar(1e-3); }
    const at = req.x != null ? spawnPoint(req.x, req.z) : spawnPoint(pos.x, pos.z);
    pos.set(at[0], 0, at[1]); groundY = null; setPath(null); angVel = 0; arriving = false;
    heading = req.heading ?? rr(-0.4, 0.9); desiredHeading = heading;
    for (const F of [feet.L, feet.R]) { F.locked = false; F.step = null; F.off.set(0, 0, 0); F.lift = 0; F.dy = 0; } pelvis = 0; ikFlat = false;
    locomotion(0);
    // skipSeed: the Cloud Garden planting level already showed the seed going in, so he pops straight out of the soil
    const seed = makeSeed(), s0 = seed.scale.x; seed.position.set(pos.x, pos.y + 0.3 * k, pos.z); if (req.skipSeed) seed.visible = false; fx.add(seed);
    let t = 0;
    if (!req.skipSeed) {
    while (t < 0.42) { t += yield; const e = clamp01(t / 0.42); seed.position.y = pos.y + s0 + 0.3 * k * (1 - e * e); seed.rotation.z = e * 2.4; }
    t = 0;
    while (t < 0.22) { t += yield; const e = clamp01(t / 0.22); seed.position.y = pos.y + s0 + 0.025 * k * Math.sin(Math.PI * e); }
    t = 0;
    while (t < 0.5) { t += yield; const e = clamp01(t / 0.5); seed.rotation.z = 2.4 + 0.4 * Math.sin(t * 34) * (1 - e); seed.scale.set(s0 * (1 + 0.15 * e), s0 * (1 - 0.1 * e), s0 * (1 + 0.15 * e)); }
    }
    // pop!
    puffDirt(pos);
    play('Grow', { fade: 0.001 }); model.visible = true; hidden = false; emitVoice('grow');
    tween(0.25, (e) => { seed.scale.setScalar(Math.max(1e-4, s0 * 1.15 * (1 - e))); seed.position.y = pos.y + s0 * (1 - e); },
      () => { fx.remove(seed); seed.material.dispose(); });
    yield* waitClip('Grow');
    play('Idle', { fade: 0.3, phase: 0 });
    yield* wait(0.35);
    if (req.resolve) req.resolve(api);
  }
  function* brain() {
    while (true) {
      releaseClaim();
      if (spawnReq) { const r = spawnReq; spawnReq = null; yield* growTask(r); continue; }
      if (wayReq) { const r = wayReq; taskName = 'makeWay'; yield* makeWayTask(r); wayReq = null; self.makingWayFor = 0; continue; }
      const tok = desiredToken, manual = desired !== 'auto';
      const b = manual ? desired : pickAuto();
      taskName = b; curTok = tok;
      try {
      if (b === 'idle') yield* idleTask(tok, manual ? Infinity : rr(2, 5));
      else if (b === 'wander' || b === 'walk') yield* wanderTask(tok, manual);
      else if (b === 'sleep') yield* sleepTask(tok, manual);
      else if (b === 'sleepShelter') yield* sleepTask(tok, false, true);
      else if (b === 'shelterIdle') yield* shelterIdle(tok);
      else if (b === 'fish') yield* fishTask(tok, manual, !manual && rand() < 0.45);
      else if (b === 'grill') yield* fishTask(tok, false, true);
      else if (b === 'home') yield* homeTask(tok, manual);
      else if (b === 'roof') yield* roofTask(tok, manual);
      else if (b === 'water') yield* waterTask(tok, manual);
      else if (b === 'clouds') yield* cloudsTask(tok, manual);
      else if (b === 'swim') yield* swimTask(tok, manual, manual ? 'swim' : null);
      else if (b === 'dive') yield* swimTask(tok, manual, 'dive');
      else if (b === 'float') yield* swimTask(tok, manual, 'float');
      else if (b === 'cheer') yield* cheerTask(tok, manual);
      else if (b === 'dance') yield* danceTask(tok, manual);
      else if (b === 'shiver') yield* shiverTask(tok, manual);
      else if (b === 'relax') yield* relaxTask(tok, manual);
      else yield* idleTask(tok, 2);
      } catch (e) { if (e !== STOP) throw e; }
      curTok = null; danceY = 0; danceSpin = 0;
      if (freeOn || away || clipOn || carry || onGrill) yield* recover();   // never leave him inside, on the roof or on a cloud
      releaseClaim();
      if (!manual && !stopRequested(tok)) { taskName = 'idle'; yield* idleTask(tok, rr(1.0, 3.0) / (custom ? PERS.restless : 1)); }
      yield;
    }
  }

  // ------------------------------------------------------------------ debug overlay (path + target)
  let debugLine = null, debugDot = null;
  function setDebug(on) {
    if (on && !debugLine) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * 600), 3));
      debugLine = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xff3df0, depthTest: false, transparent: true }));
      debugLine.renderOrder = 10; debugLine.frustumCulled = false; parent.add(debugLine);
      debugDot = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe14d, depthTest: false })); debugDot.renderOrder = 11; parent.add(debugDot);
      trail = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * TRAIL_N), 3)), new THREE.LineBasicMaterial({ color: 0x35d4ff, depthTest: false, transparent: true, opacity: 0.8 }));
      trail.renderOrder = 10; trail.frustumCulled = false; parent.add(trail); trailPts = [];
      updateDebugPath(); drawZones();
    } else if (!on && debugLine) {
      for (const m of [debugLine, debugDot, trail]) { parent.remove(m); m.geometry.dispose(); m.material.dispose(); }
      debugLine = debugDot = trail = null;
      if (debugZones) { parent.remove(debugZones); debugZones.traverse((n) => { if (n.geometry) n.geometry.dispose(); if (n.material) n.material.dispose(); }); debugZones = null; }
    }
  }
  let trail = null, trailPts = []; const TRAIL_N = 400;
  let debugZones = null;   // blue outlines of the avoid zones (debug only)
  function drawZones() {
    if (debugZones) { parent.remove(debugZones); debugZones.traverse((n) => { if (n.geometry) n.geometry.dispose(); }); }
    debugZones = new THREE.Group(); debugZones.name = 'CreatureAvoidZones'; parent.add(debugZones);
    const mat = new THREE.LineBasicMaterial({ color: 0x2f7dff, depthTest: false, transparent: true });
    for (const zn of C.zones) {
      let pts = [];
      if (zn.type === 'circle') for (let a = 0; a <= 32; a++) pts.push([zn.x + Math.cos(a / 32 * 6.2832) * zn.r, zn.z + Math.sin(a / 32 * 6.2832) * zn.r]);
      else if (zn.type === 'capsule') { const dx = zn.b[0] - zn.a[0], dz = zn.b[1] - zn.a[1], an = Math.atan2(dz, dx);
        for (let a = 0; a <= 16; a++) { const t = an + Math.PI / 2 + a / 16 * Math.PI; pts.push([zn.a[0] + Math.cos(t) * zn.r, zn.a[1] + Math.sin(t) * zn.r]); }
        for (let a = 0; a <= 16; a++) { const t = an - Math.PI / 2 + a / 16 * Math.PI; pts.push([zn.b[0] + Math.cos(t) * zn.r, zn.b[1] + Math.sin(t) * zn.r]); }
        pts.push(pts[0]); }
      else pts = [...zn.points, zn.points[0]];
      const g = new THREE.BufferGeometry().setFromPoints(pts.map((q) => new THREE.Vector3(q[0], sampleGround(q[0], q[1]) + 0.02, q[1])));
      const l = new THREE.Line(g, mat); l.renderOrder = 10; l.frustumCulled = false; debugZones.add(l);
    }
  }
  function updateDebugPath() {
    if (!debugLine) return;
    const a = debugLine.geometry.attributes.position; const n = path ? Math.min(600, path.length) : 0;
    for (let k = 0; k < n; k++) { const x = path[k][0], z = path[k][1]; a.setXYZ(k, x, sampleGround(x, z) + 0.02, z); }
    a.needsUpdate = true; debugLine.geometry.setDrawRange(0, n); debugLine.visible = n > 1;
    if (n) { const p = path[n - 1]; debugDot.position.set(p[0], sampleGround(p[0], p[1]) + 0.03, p[1]); debugDot.visible = true; } else debugDot.visible = false;
  }
  function updateTrail() {
    if (!trail) return;
    const last = trailPts[trailPts.length - 1];
    if (!last || Math.hypot(last[0] - pos.x, last[2] - pos.z) > 0.01) { trailPts.push([pos.x, pos.y + 0.01, pos.z]); if (trailPts.length > TRAIL_N) trailPts.shift(); }
    const a = trail.geometry.attributes.position; trailPts.forEach((p, k) => a.setXYZ(k, p[0], p[1], p[2])); a.needsUpdate = true; trail.geometry.setDrawRange(0, trailPts.length);
  }

  // ------------------------------------------------------------------ load
  let U = null, ownMats = [];
  function applyVariant() {
    if (!V) return;
    U = { uVarA: { value: V.bottom }, uVarB: { value: V.top }, uPatCol: { value: V.patternColor }, uGlowCol: { value: V.emissive },
      uPatAmt: { value: V.patternAmount }, uPatScale: { value: V.patternScale }, uGlow: { value: 0 }, uGlowBody: { value: 0.05 + 0.2 * (1 - V.glowPattern) },
      uGlowPat: { value: 1.6 * V.glowPattern }, uRainbow: { value: V.rainbow ? 1 : 0 }, uLeaf: { value: V.leafColor || new THREE.Color(1, 1, 1) } };
    for (const m of ownMats) {
      if (m.name === 'Body') patchBodyMaterial(m, U, V.pattern);
      else if (m.name === 'Leaves' && V.leafColor) patchLeafMaterial(m, U);
      else if (m.name === 'Pants' && V.pantsColor) { m.color.copy(V.pantsColor); m.vertexColors = false; m.needsUpdate = true; }
      else if (m.name === 'Feet' && V.feetColor) m.color.copy(V.feetColor);
      else if (m.name === 'Sprout' && V.sproutColor) m.color.copy(V.sproutColor);
    }
  }
  // night factor 0..1 (smooth around dawn / dusk), drives the variant glow and the glowing props
  let night01 = null, lastGlow = -1;
  function updateGlow(dt) {
    const tgt = o.isNight ? (isNight() ? 1 : 0) : 1 - (hours > 5.8 && hours < 20.1 ? Math.min(easeInOut(clamp01((hours - 5.8) / 1.0)), 1 - easeInOut(clamp01((hours - 19.1) / 1.0))) : 0);
    night01 = night01 == null ? tgt : night01 + (tgt - night01) * (1 - Math.exp(-dt * 1.5));
    if (Math.abs(night01 - lastGlow) < 1e-3) return;
    lastGlow = night01;
    if (U) U.uGlow.value = V.glowAtNight * night01;
    for (let i = 0; i < glowMats.length; i++) glowMats[i].m.emissiveIntensity = glowMats[i].base * (0.5 + 2.0 * night01);
  }
  api.ready = (async () => {
    asset = acquireAsset(o.url, o.loader);
    const [A, wm] = await Promise.all([asset.promise, o.walkmap ? Promise.resolve(o.walkmap) : C.grid ? Promise.resolve(C.grid) : loadWalkmap(o.walkmapUrl)]);
    if (disposed) { releaseAsset(o.url, asset); asset = null; return api; }
    grid = wm; initGrid();
    ensureZones(); if (!C.built) { C.built = true; rebuildBlocked(); }
    // own skeleton + own materials (variant tints); geometry, textures and clips stay shared with the cached GLB
    model = cloneSkinned(A.gltf.scene); model.name = 'CreatureModel'; model.scale.setScalar(o.scale);
    const matMap = new Map(), own1 = (m) => { let c = matMap.get(m); if (!c) { c = m.clone(); matMap.set(m, c); } return c; };
    model.traverse((n) => {
      if (n.isBone) bones[n.name] = n; else if (n.name) nodes[n.name] = n;
      if (n.isMesh) {
        n.material = Array.isArray(n.material) ? n.material.map(own1) : own1(n.material);
        n.castShadow = o.castShadow; n.receiveShadow = true;
        if (n.isSkinnedMesh) n.frustumCulled = false;
        const ms = Array.isArray(n.material) ? n.material : [n.material];
        for (const m of ms) { if (m.map) m.map.anisotropy = 4; }
      }
    });
    ownMats = [...matMap.values()]; applyVariant();
    try { model.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(model); if (isFinite(bb.max.y - bb.min.y) && bb.max.y > bb.min.y) modelH = bb.max.y - bb.min.y; } catch (e) {}
    for (const [slot, nm] of Object.entries(SOCKET_NODES)) {
      let sk = nodes[nm];
      if (!sk) {   // older GLB without sockets: approximate ones on the bones
        const bn = { head: 'head', back: 'spine', hand: 'handR', handL: 'handL' }[slot]; sk = new THREE.Object3D(); sk.name = nm;
        if (bones[bn]) bones[bn].add(sk); nodes[nm] = sk;
      }
      sockets[slot] = sk;
    }
    root.add(model); parent.add(root); parent.add(fx);
    mixer = new THREE.AnimationMixer(model);
    for (const clip of A.gltf.animations) {
      const a = mixer.clipAction(clip); actions[clip.name] = a; const st = { w: 0, from: 0, to: 0, t: 1, d: 1, lw: -1 }; W.set(a, st); WL.push({ a, s: st });
    }
    for (const n of ['Rod', 'SwimRing', 'Duck']) if (nodes[n]) { nodes[n].visible = false; nodes[n].scale.setScalar(1e-3); }
    initHeadwear(o.headwear);
    if (V && V.propSlots.back) setBackProp(V.propSlots.back, true);
    for (const nm of o.groundNames) { const m = islandRoot && islandRoot.getObjectByName(nm); if (m) groundMeshes.push(m); }
    if (o.ground === 'heightfield' && !C.hfDone) { C.hfDone = true; try { buildHeightField(); } catch (e) { console.warn('creature: heightfield failed, using raycasts', e); C.HF = null; } }
    setupFishing(); setupBubbles(); if (o.blobShadow) setupBlob(); setupVisProxy();
    for (const sd of ['L', 'R']) for (const p of ['thigh', 'shin', 'foot']) if (bones[p + sd]) { const q = bones[p + sd].quaternion.clone(); ikSnap.set(p + sd, q); ikList.push({ bone: bones[p + sd], q }); }
    // start somewhere roomy in front of the cottage (away from other creatures)
    const st = Array.isArray(o.spawn) ? o.spawn : o.start || [0.25, 1.1];
    const s0 = C.members.length ? spawnPoint(st[0], st[1]) : spotOK(st[0], st[1]) ? st : nearestWalkable(st[0], st[1], C.mainComp);
    pos.set(s0[0], 0, s0[1]); heading = o.startHeading ?? 0.35; desiredHeading = heading;
    play('Idle', { fade: 0.01 }); updateWeights(1);
    locomotion(0); mixer.update(0);
    if (o.spawn) { hidden = true; model.visible = false; spawnReq = { x: s0[0], z: s0[1], heading: o.startHeading, resolve: grownResolve, skipSeed: !!o.spawnSkipSeed }; }
    else if (grownResolve) grownResolve(api);
    task = brain(); task.next();
    setDebug(o.debug);
    self.pos = pos; self.loaded = true; self.onZones = onZonesChanged; C.members.push(self);
    loaded = true;
    if (o.voice) {   // voice.js is only loaded when a voice system is passed
      const params = o.voiceParams || (await import('./voice.js')).voiceFromVariant(V ? { seed: o.variant.seed, packet: o.variant.packet, scale: o.variant.scale, personality: o.variant.personality } : { seed: 'moss', vita: 'sun' });
      if (!disposed) { o.voice.register(api, params, { auto: false }); voiceOn = true; }
    }
    return api;
  })();
  api.ready.catch(() => {});
  api.grown = new Promise((res) => { grownResolve = res; });

  // ------------------------------------------------------------------ offscreen detection
  // A tiny invisible, frustum-culled proxy around him: three only calls onBeforeRender when it is inside a camera
  // frustum that is actually rendered. Until the first render is seen (e.g. headless stepping), he counts as visible.
  let visProxy = null;
  function setupVisProxy() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    const k = o.scale / 0.42; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.22 * k, 0), 0.5 * k); g.boundingBox = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(0, 0.22 * k, 0), new THREE.Vector3(k, k, k));
    visProxy = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false }));
    visProxy.name = 'CreatureVisProxy'; visProxy.castShadow = visProxy.receiveShadow = false; visProxy.renderOrder = -1;
    visProxy.onBeforeRender = () => { lastSeen = frameNo; renderSeen = true; };
    root.add(visProxy);
  }
  const isOffscreen = () => o.offscreenThrottle && renderSeen && frameNo - lastSeen > 3;

  // ------------------------------------------------------------------ per-frame
  const ikList = [];   // [{bone, q}] (array: no Map-iterator allocation per frame)
  const ST = api.state;
  function update(dt) {
    if (!loaded || disposed) return;
    dt = Math.min(dt, 0.1); simTime += dt; frameNo++;
    if (greetIn > 0 && (greetIn -= dt) <= 0) emitVoice('greet', { reply: true });
    if (clipName === 'SleepLoop' && simTime > nextSnore && nextSnore) { nextSnore = simTime + 14 + Math.random() * 12; emitVoice('snore'); }
    if (((frameNo + self.id * 7) % 30) === 0 && C.members.length > 1) checkGreetings();
    const off = isOffscreen();
    task.next(dt);
    updateWeights(dt);
    // offscreen: animate at 15 Hz (accumulated dt, so timing is unchanged) and skip IK / cosmetic updates
    mixAcc += dt;
    if (hidden) mixAcc = 0;
    else if (!off || mixAcc >= 1 / 15) {
      // PropertyMixer only writes a bone when its animated value changed since the last write, so undo last frame's
      // IK edits first; otherwise they would accumulate on held poses.
      for (let k = 0; k < ikList.length; k++) ikList[k].bone.quaternion.copy(ikList[k].q);
      mixer.update(mixAcc); mixAcc = 0;
      for (let k = 0; k < ikList.length; k++) ikList[k].q.copy(ikList[k].bone.quaternion);
    }
    locomotion(dt);
    for (let k = tweens.length - 1; k >= 0; k--) { const t = tweens[k]; t.t = Math.min(t.d, t.t + dt); t.fn(t.t / t.d); if (t.t >= t.d) { tweens.splice(k, 1); t.done && t.done(); } }
    if (o.footIK === false || hidden || freeOn || away || weightOf('Grow') > 0.02) { model.position.y = 0; if (hidden || weightOf('Grow') > 0.02) ikFlat = false; }
    else if (!off && ikNeeded()) footIK(dt);
    else { ikSkips++; if (off && ikFlat !== null) { ikFlat = false; for (const F of [feet.L, feet.R]) { F.locked = false; F.step = null; F.off.set(0, 0, 0); F.lift = 0; } } }   // re-solve fresh when visible again
    updateFishing(dt); updateSplash(dt); updateExtras(dt);
    if (!off) { updateBubbles(dt); updateBlob(); }
    if (puffs.length) updatePuffs(dt);
    updateGlow(dt);
    if (!off && !hidden && (headProp || backProp)) {
      PC.dt = dt; PC.t = simTime; PC.walk = weightOf('Walk'); PC.glow = night01 || 0; PC.windKmh = windKmh; PC.storm = STORMY.has(weather);
      if (headProp && headProp.update && headProp.obj.visible) headProp.update(PC);
      if (backProp && backProp.update) backProp.update(PC);
    }
    self.walking = !!path; self.h = heading;
    { const lie = clamp01(weightOf('SleepLoop') + 0.6 * weightOf('SleepDown') + 0.6 * weightOf('WakeUp')), L = 0.22 * (o.scale / 0.42) * lie;
      self.lie[0] = Math.sin(heading) * L; self.lie[1] = Math.cos(heading) * L; }
    updateTrail();
    ST.behavior = desired; ST.task = taskName; ST.clip = clipName; ST.x = pos.x; ST.y = pos.y; ST.z = pos.z; ST.heading = heading;
    ST.hat = hatState; ST.weather = weather; ST.hot = hot; ST.night = isNight(); ST.offscreen = off;
    ST.id = self.id; ST.hidden = hidden; ST.away = away; ST.free = freeOn; ST.carry = carry; ST.growing = weightOf('Grow') > 0.02; ST.headwear = o.headwear; ST.variant = V ? V.id || V.name || 'custom' : null;
  }
  const PC = { dt: 0, t: 0, walk: 0, glow: 0, windKmh: 0, storm: false };   // prop update context (reused)
  function setBehavior(name) {
    if (!BEHAVIORS.includes(name) && name !== 'walk') { console.warn('creature: unknown behavior', name); return; }
    if (name === desired) return;
    desired = name; desiredToken++;
  }
  // frees everything this creature created. Geometry / textures of the cached GLB are freed with the last creature.
  // Objects you attach()ed are detached and handed back untouched (not disposed).
  function dispose() {
    if (disposed) return;
    disposed = true; setDebug(false);
    if (voiceOn) { try { o.voice.unregister(api); } catch (e) {} voiceOn = false; }
    releaseClaim(); const mi = C.members.indexOf(self); if (mi >= 0) C.members.splice(mi, 1); self.loaded = false;
    for (const sl of SLOTS) if (slotObj[sl]) { const ob = slotObj[sl]; if (ob.parent) ob.parent.remove(ob); slotObj[sl] = null; }
    parent.remove(root); parent.remove(fx);
    const keep = asset ? asset.shared : null, seen = new Set();
    for (const g of [root, fx]) g.traverse((n) => {
      if (n.geometry && !seen.has(n.geometry)) { seen.add(n.geometry); if (!(keep && keep.has(n.geometry))) n.geometry.dispose(); }
      if (n.isInstancedMesh) n.dispose();
      if (n.isSkinnedMesh && n.skeleton && !seen.has(n.skeleton)) { seen.add(n.skeleton); n.skeleton.dispose(); }   // bone texture
      const ms = n.material ? (Array.isArray(n.material) ? n.material : [n.material]) : [];
      for (const m of ms) if (!seen.has(m)) { seen.add(m); for (const k in m) if (m[k] && m[k].isTexture && !(keep && keep.has(m[k]))) m[k].dispose(); m.dispose(); }
    });
    for (const m of ownMats) m.dispose();
    for (const g of [own.seedGeo, own.puffGeo]) if (g) g.dispose();
    puffs.length = 0; tweens.length = 0; glowMats.length = 0;
    if (mixer) { mixer.stopAllAction(); mixer.uncacheRoot(model); }
    if (asset) { releaseAsset(o.url, asset); asset = null; }
  }
  // plant (or re-plant) him from a seed at [x, z] (island-local); resolves when the Grow clip has finished
  function spawnFromSeedM(at = null, opt = {}) {
    const a = Array.isArray(at) ? at : at && typeof at === 'object' ? [at.x, at.z] : null;
    return new Promise((resolve) => { spawnReq = { x: a ? a[0] : null, z: a ? a[1] : null, heading: opt.heading, resolve }; if (loaded) desiredToken++; });
  }
  Object.assign(api, {
    update, setBehavior, dispose, setDebug, setHeadwear, dance: (faceAngle = null) => { o.danceFace = faceAngle; if (desired === 'dance') desiredToken++; else setBehavior('dance'); }, setFootIK: (on) => { o.footIK = !!on; },
    spawnFromSeed: spawnFromSeedM, attach, detach, setBackProp,
    getSocket: (slot) => sockets[slot] || null, getAttached: (slot) => slotObj[slot] || null,
    getVariant: () => (V ? { ...o.variant } : null), get personality() { return { ...PERS }; },
    getBehavior: () => desired,
    setTimeOfDay: (h) => { hours = ((h % 24) + 24) % 24; },
    isNight: (fn) => { if (typeof fn === 'function') o.isNight = fn; return isNight(); },
    setWeather,
    getState: () => ({ ...ST }),   // snapshot (the live object is api.state)
    // avoid zones (island-local, shared by every creature on the island): addAvoidZones([...]) appends, setAvoidZones([...]) replaces, clearAvoidZones() removes all,
    // removeAvoidZone(id). Returns the number of zones accepted.
    addAvoidZones: (list) => { ensureZones(); const ok = (Array.isArray(list) ? list : [list]).filter(validZone).map((z) => ({ ...z })); C.zones.push(...ok); zonesChanged(); return ok.length; },
    setAvoidZones: (list) => { ensureZones(); C.zones = (Array.isArray(list) ? list : [list]).filter(validZone).map((z) => ({ ...z })); zonesChanged(); return C.zones.length; },
    clearAvoidZones: () => { ensureZones(); C.zones = []; zonesChanged(); },
    removeAvoidZone: (id) => { ensureZones(); const n = C.zones.length; C.zones = C.zones.filter((z) => z.id !== id); if (C.zones.length !== n) zonesChanged(); return n - C.zones.length; },
    getAvoidZones: () => (C.zones || []).map((z) => ({ ...z })),
    getPeers: () => C.members.filter((m) => m !== self).map((m) => m.api),
    getFishSpots: () => C.fishSpots.map((f) => ({ ...f })),
    isWalkable: (x, z) => !!grid && walkable(x, z),
    groundHeight: (x, z) => sampleGround(x, z),
    perfStats: () => ({ ikRuns, ikSkips, heightfield: !!C.HF, offscreen: isOffscreen(), walks: nWalks, yields: nYield, gaveUp: nGiveUp }),
    getPath: () => path,
    _ik: () => ({ pelvis, L: { ...feet.L, off: feet.L.off.toArray(), anim: feet.L.anim && feet.L.anim.toArray() }, R: { ...feet.R, off: feet.R.off.toArray(), anim: feet.R.anim && feet.R.anim.toArray() } }),
    weights: () => Object.fromEntries(Object.entries(actions).map(([k, a]) => [k, +W.get(a).w.toFixed(3)])),
    get mixer() { return mixer; }, get actions() { return actions; }, get bones() { return bones; }, get nodes() { return nodes; }, get model() { return model; },
    get fx() { return fx; },
  });
  return api;
}

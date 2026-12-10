// Floating Island – weather effects layer (three.js r170). Works on top of lighting/dayNight.js.
// createWeatherFx(scene, lighting, { quality }) -> { setState(state, intensity, windDir, windSpeed, extra), update(dt), attachModel(root), setChimney('auto'|'on'|'off'), isChimneyLit(), ... }
import * as THREE from 'three';

export const STATES = ['clear', 'partly', 'overcast', 'fog', 'drizzle', 'rain', 'heavyrain', 'sleet', 'snow', 'thunderstorm', 'tornado', 'windy', 'heat'];

// per-state targets (scaled by intensity). rain/snow = particle density 0..1, wet/snowCover = surface tint, clouds = storm-cloud coverage
const PRESETS = {
  clear:        { overcast: 0,    darken: 0,    fog: 0,    rain: 0,    snow: 0,   wet: 0,   snowCover: 0,   clouds: 0,    cloudDark: 0,   lightning: 0,   tornado: 0, heat: 0, windBoost: 0 },
  partly:       { overcast: 0.22, darken: 0,    fog: 0,    rain: 0,    snow: 0,   wet: 0,   snowCover: 0,   clouds: 0.45, cloudDark: 0,   lightning: 0,   tornado: 0, heat: 0, windBoost: 0 },
  overcast:     { overcast: 0.8,  darken: 0.2,  fog: 0.05, rain: 0,    snow: 0,   wet: 0,   snowCover: 0,   clouds: 0.85, cloudDark: 0.3, lightning: 0,   tornado: 0, heat: 0, windBoost: 0 },
  fog:          { overcast: 0.55, darken: 0.1,  fog: 1,    rain: 0,    snow: 0,   wet: 0.2, snowCover: 0,   clouds: 0.2,  cloudDark: 0.1, lightning: 0,   tornado: 0, heat: 0, windBoost: 0 },
  drizzle:      { overcast: 0.7,  darken: 0.2,  fog: 0.15, rain: 0.25, snow: 0,   wet: 0.5, snowCover: 0,   clouds: 0.75, cloudDark: 0.35, lightning: 0,  tornado: 0, heat: 0, windBoost: 0 },
  rain:         { overcast: 0.85, darken: 0.35, fog: 0.15, rain: 0.6,  snow: 0,   wet: 0.85, snowCover: 0,  clouds: 0.9,  cloudDark: 0.55, lightning: 0,  tornado: 0, heat: 0, windBoost: 10 },
  heavyrain:    { overcast: 1,    darken: 0.55, fog: 0.25, rain: 1,    snow: 0,   wet: 1,   snowCover: 0,   clouds: 1,    cloudDark: 0.75, lightning: 0,  tornado: 0, heat: 0, windBoost: 20 },
  sleet:        { overcast: 0.85, darken: 0.35, fog: 0.15, rain: 0.45, snow: 0.4, wet: 0.7, snowCover: 0.3, clouds: 0.9,  cloudDark: 0.5, lightning: 0,   tornado: 0, heat: 0, windBoost: 8 },
  snow:         { overcast: 0.7,  darken: 0.1,  fog: 0.15, rain: 0,    snow: 0.8, wet: 0,   snowCover: 0.9, clouds: 0.8,  cloudDark: 0.15, lightning: 0,  tornado: 0, heat: 0, windBoost: 0 },
  thunderstorm: { overcast: 1,    darken: 0.75, fog: 0.15, rain: 0.9,  snow: 0,   wet: 1,   snowCover: 0,   clouds: 1,    cloudDark: 0.9, lightning: 1,   tornado: 0, heat: 0, windBoost: 25 },
  tornado:      { overcast: 1,    darken: 0.85, fog: 0.2,  rain: 0.55, snow: 0,   wet: 1,   snowCover: 0,   clouds: 1,    cloudDark: 1,   lightning: 0.7, tornado: 1, heat: 0, windBoost: 60 },
  windy:        { overcast: 0.15, darken: 0,    fog: 0,    rain: 0,    snow: 0,   wet: 0,   snowCover: 0,   clouds: 0.4,  cloudDark: 0,   lightning: 0,   tornado: 0, heat: 0, windBoost: 35 },
  heat:         { overcast: 0,    darken: 0,    fog: 0,    rain: 0,    snow: 0,   wet: 0,   snowCover: 0,   clouds: 0,    cloudDark: 0,   lightning: 0,   tornado: 0, heat: 1, windBoost: 0 },
};
const KEYS = Object.keys(PRESETS.clear);
const RATES = { snowCover: 0.25, wet: 0.5, clouds: 0.5, tornado: 0.6 }; // slow accumulation; others ~1.5/s

export const FX_QUALITY = {
  low:  { rain: 2500,  snow: 1500, splash: false, petals: 150, debris: 250 },
  med:  { rain: 6000,  snow: 3500, splash: true,  petals: 350, debris: 600 },
  high: { rain: 12000, snow: 7000, splash: true,  petals: 700, debris: 1000 },
};
const MAX = FX_QUALITY.high;

// ---------------------------------------------------------------- precipitation shader (instanced quads, fully GPU-animated)
const PRECIP_VERT = /* glsl */`
uniform float uTime, uSpeed, uIntensity, uSize, uLen, uSplash;
uniform vec3 uCenter, uBox; uniform vec2 uWind;
uniform sampler2D tHeight; uniform vec4 uHB; uniform float uHTop, uHRange, uHasH;
attribute vec4 aSeed;
varying vec2 vUv; varying float vA; varying float vKind;
float surf(vec2 xz){
  if (uHasH < 0.5) return -1e3;
  vec2 huv = vec2((xz.x - uHB.x) / uHB.z, (uHB.y - xz.y) / uHB.w);
  if (huv.x < 0.0 || huv.y < 0.0 || huv.x > 1.0 || huv.y > 1.0) return -1e3;
  float d = texture2D(tHeight, huv).r;
  return d > 0.9999 ? -1e3 : uHTop - d * uHRange;
}
void main(){
  vUv = uv; vA = 0.0; vKind = 0.0;
  if (aSeed.w > uIntensity) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; }
  float fall = uBox.y / uSpeed;
  float ph = fract(uTime / fall + aSeed.y);
  float t = ph * fall;
  vec3 p = uCenter + vec3((aSeed.x - 0.5) * uBox.x, uBox.y * 0.5 - ph * uBox.y, (aSeed.z - 0.5) * uBox.z);
#ifdef SNOW
  p.x += sin(uTime * 0.9 + aSeed.w * 40.0) * 0.25; p.z += cos(uTime * 0.7 + aSeed.x * 30.0) * 0.25;
#endif
  p.xz += uWind * t;
  p.xz = uCenter.xz + mod(p.xz - uCenter.xz + uBox.xz * 0.5, uBox.xz) - uBox.xz * 0.5;
  float hs = surf(p.xz);
  vec3 vel = normalize(vec3(uWind.x, -uSpeed, uWind.y));
  vec3 toCam = normalize(cameraPosition - p);
  vec3 wp;
  if (p.y < hs) {                                      // hit the island / house: splash (rain) or settle (snow)
    float since = (hs - p.y) / uSpeed;
    if (since > SPLASH_LIFE || uSplash < 0.5) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; }
    float k = since / SPLASH_LIFE; vKind = 1.0; vA = 1.0 - k;
    vec2 q = (uv - 0.5) * SPLASH_SIZE * (0.4 + 0.8 * k);
    wp = vec3(p.x + q.x, hs + 0.012, p.z + q.y);
  } else {
#ifdef SNOW
    vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), toCam)); vec3 up = cross(toCam, side);
    wp = p + side * (uv.x - 0.5) * uSize + up * (uv.y - 0.5) * uSize;
#else
    vec3 side = normalize(cross(vel, toCam));
    wp = p + side * (uv.x - 0.5) * uSize + vel * (uv.y - 0.5) * uLen;
#endif
    vA = smoothstep(0.0, 0.06, ph);
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
const PRECIP_FRAG = /* glsl */`
uniform vec3 uColor; uniform float uOpacity;
varying vec2 vUv; varying float vA; varying float vKind;
void main(){
  float a, r = length(vUv - 0.5) * 2.0;
  if (vKind > 0.5) {
#ifdef SNOW
    a = smoothstep(1.0, 0.3, r) * vA;
#else
    a = smoothstep(1.0, 0.8, r) * smoothstep(0.45, 0.75, r) * vA * 1.5;
#endif
  } else {
#ifdef SNOW
    a = smoothstep(1.0, 0.15, r) * vA;
#else
    a = smoothstep(0.0, 0.6, 1.0 - abs(vUv.x - 0.5) * 2.0) * smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.7, vUv.y) * vA;
#endif
  }
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a * uOpacity);
}`;

// ---------------------------------------------------------------- wind petals / streaks and tornado debris (points)
const POINTS_VERT = /* glsl */`
uniform float uTime, uAmount, uPx, uSize; uniform vec3 uCenter, uBox; uniform vec2 uWind; uniform vec4 uTw; // tornado: base xz, height, radius
attribute vec4 aSeed; varying float vA; varying float vSeed;
void main(){
  vSeed = aSeed.w; vA = 0.0;
  if (aSeed.w > uAmount) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; }
  vec3 p;
#ifdef TORNADO
  float h = fract(aSeed.y + uTime * (0.12 + 0.1 * aSeed.z));
  float ang = aSeed.x * 6.2831 + uTime * (3.0 + aSeed.z * 3.0) + h * 5.0;
  float rad = mix(0.25, uTw.w, pow(h, 1.5)) * (0.75 + aSeed.z * 0.7);
  vec2 wob = vec2(sin(h * 3.0 + uTime * 1.3), cos(h * 2.5 + uTime)) * 0.6 * h;
  p = vec3(uTw.x + wob.x + cos(ang) * rad, uCenter.y + h * uTw.z, uTw.y + wob.y + sin(ang) * rad);
  vA = smoothstep(0.0, 0.05, h) * smoothstep(1.0, 0.85, h);
#else
  p = uCenter + (aSeed.xyz - 0.5) * uBox;
  p.xz += uWind * uTime * (0.8 + 0.4 * aSeed.w);
  p.y += sin(uTime * 2.0 + aSeed.x * 50.0) * 0.3;
  p.xz = uCenter.xz + mod(p.xz - uCenter.xz + uBox.xz * 0.5, uBox.xz) - uBox.xz * 0.5;
  vec2 e = abs(p.xz - uCenter.xz) / (uBox.xz * 0.5);
  vA = smoothstep(1.0, 0.75, max(e.x, e.y));
#endif
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uPx * uSize * (0.6 + 0.8 * fract(aSeed.w * 7.0)) / -mv.z;
}`;
const POINTS_FRAG = /* glsl */`
uniform vec3 uColor, uColor2; uniform float uOpacity; varying float vA; varying float vSeed;
void main(){
  vec2 c = gl_PointCoord - 0.5;
#ifdef TORNADO
  float a = smoothstep(0.5, 0.2, length(c));
#else
  float s = sin(vSeed * 40.0), co = cos(vSeed * 40.0); c = mat2(co, -s, s, co) * c; c.x *= 2.2; // petal ellipse
  float a = smoothstep(0.5, 0.3, length(c));
#endif
  if (a * vA < 0.01) discard;
  gl_FragColor = vec4(mix(uColor, uColor2, fract(vSeed * 13.0)), a * vA * uOpacity);
}`;

const FUNNEL_VERT = /* glsl */`
uniform float uTime, uH, uR; varying float vH; varying float vAng; varying vec3 vN; varying vec3 vV;
void main(){
  vec3 p = position; float h = clamp(p.y / uH + 0.5, 0.0, 1.0); vH = h;
  float ang = atan(p.z, p.x); vAng = ang;
  float r = mix(0.12, uR, pow(h, 1.7)) * (1.0 + 0.08 * sin(ang * 3.0 + uTime * 6.0 + h * 12.0));
  vec2 wob = vec2(sin(h * 3.0 + uTime * 1.3), cos(h * 2.5 + uTime)) * 0.6 * h;
  vec3 q = vec3(cos(ang) * r + wob.x, p.y, sin(ang) * r + wob.y);
  vec4 wp = modelMatrix * vec4(q, 1.0);
  vN = normalize(mat3(modelMatrix) * vec3(cos(ang), 0.15, sin(ang))); vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FUNNEL_FRAG = /* glsl */`
uniform float uTime, uAmount; uniform vec3 uColor, uFlash; varying float vH; varying float vAng; varying vec3 vN; varying vec3 vV;
float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main(){
  vec2 uv = vec2(vAng * 1.5 - uTime * 4.0 + vH * 9.0, vH * 14.0 - uTime * 1.5);
  float n = n2(uv) * 0.6 + n2(uv * 2.3) * 0.4;
  float edge = 1.0 - abs(dot(vN, vV));
  float a = min(1.0, (0.4 + 0.6 * n) * (0.6 + 0.9 * edge)) * smoothstep(0.0, 0.06, vH) * smoothstep(1.0, 0.8, vH) * uAmount;
  gl_FragColor = vec4(uColor * (0.7 + 0.5 * n) + uFlash, a);
}`;

// ---------------------------------------------------------------- material injection: wet / snow cover / wind sway
const SURF = { uWet: { value: 0 }, uSnow: { value: 0 }, uTime: { value: 0 }, uSway: { value: 0 }, uWindDir: { value: new THREE.Vector2(1, 0) },
  uSwayBase: { value: 1.0 }, uSwayHeight: { value: 3.0 } };
function inject(mat, { surface, sway }) {
  if (mat.userData.wxInjected) return;
  mat.userData.wxInjected = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, SURF);
    if (sway) {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime, uSway, uSwayBase, uSwayHeight; uniform vec2 uWindDir;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
  { vec4 wpS = modelMatrix * vec4(transformed, 1.0);
    float hS = clamp((wpS.y - uSwayBase) / uSwayHeight, 0.0, 1.0);
    float gS = sin(uTime * 1.7 + wpS.x * 0.8 + wpS.z * 0.6) * 0.55 + sin(uTime * 3.3 + wpS.y * 2.0) * 0.2 + 0.65;
    vec3 offW = vec3(uWindDir.x, 0.0, uWindDir.y) * uSway * hS * hS * gS;
    transformed += inverse(mat3(modelMatrix)) * offW; }`);
    }
    if (surface) {
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWet, uSnow;')
        .replace('#include <lights_physical_fragment>', `
  { vec3 wN = inverseTransformDirection(normal, viewMatrix);
    float upF = smoothstep(0.3, 0.8, wN.y);
    diffuseColor.rgb *= 1.0 - 0.38 * uWet * (0.6 + 0.4 * upF);
    roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.3, uWet * upF);
    float sn = clamp(uSnow * 1.25 * upF - 0.1 * (1.0 - uSnow), 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 1.0), sn);
    roughnessFactor = mix(roughnessFactor, 0.85, sn); }
#include <lights_physical_fragment>`);
    }
  };
  const key = 'wx' + (surface ? 's' : '') + (sway ? 'w' : '');
  const prevKey = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => prevKey() + key;
  mat.needsUpdate = true;
}

function seeds(n) { const a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random(); return new THREE.InstancedBufferAttribute(a, 4); }
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

/** wind FROM direction (meteorological degrees, 0 = from north) -> scene unit vector the wind blows TOWARD (north = +z, east = -x) */
export function windVector(fromDeg, out = new THREE.Vector2()) { const t = fromDeg * Math.PI / 180; return out.set(Math.sin(t), -Math.cos(t)); }

export function createWeatherFx(scene, lighting, opts = {}) {
  // swayPattern: RegExp tested against "meshName parentName" (default canopy, bush, petals); swayPetals:false drops Petal_ from the default.
  // autoRebake: false | true | { interval = 0.5 s, watch = attached root (Object3D), posEpsilon = 0.05 (world units),
  //              rotEpsilon = 0.05 (radians), scaleEpsilon = 0.02, onlyWhenPrecip = true }
  //   (a legacy `epsilon` sets posEpsilon and rotEpsilon together)
  const o = { quality: 'med', center: new THREE.Vector3(0, 3, 0), box: new THREE.Vector3(16, 14, 16), swayPattern: null, swayPetals: true, autoRebake: false, ...opts };
  const swayRegex = (x) => x.swayPattern instanceof RegExp ? x.swayPattern : (typeof x.swayPattern === 'string' ? new RegExp(x.swayPattern) : (x.swayPetals === false ? /Tree_Canopy|Bush/ : /Tree_Canopy|Bush|Petal_/));
  let bakeRoot = null, bakeRenderer = null, bakeT = 0;
  const bakeP = new THREE.Vector3(), bakeQ = new THREE.Quaternion(), bakeS = new THREE.Vector3(1, 1, 1);
  const _wp = new THREE.Vector3(), _wq = new THREE.Quaternion(), _ws = new THREE.Vector3();
  const watchObj = () => (o.autoRebake && o.autoRebake.watch) || bakeRoot;
  function captureBaseline() { const w = watchObj(); if (!w) return; w.updateWorldMatrix(true, false); w.matrixWorld.decompose(bakeP, bakeQ, bakeS); }
  const group = new THREE.Group(); group.name = 'WeatherFx'; scene.add(group);
  const renderer = lighting.passes ? null : null; // not needed; heightmap uses the renderer passed to attachModel
  const tgt = { ...PRESETS.clear }, cur = { ...PRESETS.clear };
  let state = 'clear', intensity = 1, windFrom = 270, windKmh = 5, extraHeat = 0, time = 0, qName = o.quality;
  const windDir = windVector(windFrom);

  // ---- chimney smoke (replaces the baked GLB 'Smoke' mesh; only visible while the fireplace is in use)
  // auto: lit when cold (<14 °C, hysteresis off at 16), in snow/sleet, on evening/night or rain/drizzle when <18 °C
  //       (hysteresis off at 19.5), and off in heat or on warm clear days. Fade is a few seconds, never abrupt.
  let chimneyMode = 'auto', autoLit = false, chimneyLit = 0, wxTemp = null;
  let bakedSmoke = null, bakedSmokeWasVisible = true, chimneyAnchor = null;
  const _chPos = new THREE.Vector3();
  const EVENING = 17.5, MORNING = 7, COLD_ON = 14, COLD_OFF = 16, MILD_ON = 18, MILD_OFF = 19.5;
  const FREEZING = new Set(['snow', 'sleet']);
  const WET = new Set(['drizzle', 'rain', 'heavyrain', 'thunderstorm']);
  function isNightHours(h) { h = ((h % 24) + 24) % 24; return h >= EVENING || h < MORNING; }
  function chimneyDesired() {
    if (chimneyMode === 'on') return true;
    if (chimneyMode === 'off') return false;
    const heat = state === 'heat' || extraHeat >= 0.5 || (wxTemp != null && wxTemp >= 32);
    if (heat) { autoLit = false; return false; }
    if (FREEZING.has(state)) { autoLit = true; return true; }
    const night = isNightHours(lighting.getHours()), wet = WET.has(state);
    if (wxTemp != null) {
      autoLit = wxTemp < (autoLit ? COLD_OFF : COLD_ON) || ((night || wet) && wxTemp < (autoLit ? MILD_OFF : MILD_ON));
    } else {
      autoLit = night || wet;   // no temp yet: light at night and in rain; stay off on a clear day
    }
    return autoLit;
  }

  // ---- precipitation
  const heightUniforms = { tHeight: { value: null }, uHB: { value: new THREE.Vector4() }, uHTop: { value: 0 }, uHRange: { value: 1 }, uHasH: { value: 0 } };
  function makePrecip(snow) {
    const g = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1);
    g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
    g.setAttribute('aSeed', seeds(snow ? MAX.snow : MAX.rain));
    g.boundingSphere = new THREE.Sphere(o.center.clone(), o.box.length() * 0.5);
    const m = new THREE.ShaderMaterial({
      vertexShader: PRECIP_VERT, fragmentShader: PRECIP_FRAG, transparent: true, depthWrite: false,
      defines: snow ? { SNOW: 1, SPLASH_LIFE: '2.5', SPLASH_SIZE: '0.09' } : { SPLASH_LIFE: '0.035', SPLASH_SIZE: '0.16' },
      uniforms: { uTime: { value: 0 }, uSpeed: { value: snow ? 1.1 : 10 }, uIntensity: { value: 0 }, uSize: { value: snow ? 0.06 : 0.012 },
        uLen: { value: 0.42 }, uSplash: { value: 1 }, uCenter: { value: o.center }, uBox: { value: o.box }, uWind: { value: new THREE.Vector2() },
        uColor: { value: new THREE.Color() }, uOpacity: { value: snow ? 0.9 : 0.4 }, ...heightUniforms },
    });
    const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 5; mesh.visible = false; mesh.name = snow ? 'Snow' : 'Rain';
    group.add(mesh); return mesh;
  }
  const rain = makePrecip(false), snow = makePrecip(true);

  // ---- wind petals + tornado debris (points)
  function makePoints(n, tornado) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const s = seeds(n); g.setAttribute('aSeed', new THREE.BufferAttribute(s.array, 4));
    g.boundingSphere = new THREE.Sphere(o.center.clone(), 30);
    const m = new THREE.ShaderMaterial({
      vertexShader: POINTS_VERT, fragmentShader: POINTS_FRAG, transparent: true, depthWrite: false, defines: tornado ? { TORNADO: 1 } : {},
      uniforms: { uTime: { value: 0 }, uAmount: { value: 0 }, uPx: { value: 600 }, uSize: { value: tornado ? 0.07 : 0.09 },
        uCenter: { value: tornado ? new THREE.Vector3(0, -2.5, 0) : o.center }, uBox: { value: new THREE.Vector3(14, 7, 14) }, uWind: { value: new THREE.Vector2() },
        uTw: { value: new THREE.Vector4(-5, -4, 10, 2.2) }, uColor: { value: tornado ? new THREE.Color(0.25, 0.22, 0.2) : new THREE.Color('#f7b8cf') },
        uColor2: { value: tornado ? new THREE.Color(0.45, 0.38, 0.3) : new THREE.Color('#ffe3ec') }, uOpacity: { value: 0.95 } },
    });
    const p = new THREE.Points(g, m); p.renderOrder = 6; p.visible = false; group.add(p); return p;
  }
  const petals = makePoints(MAX.petals, false), debris = makePoints(MAX.debris, true);

  // ---- storm clouds (instanced clay puffs gathering above / behind the island)
  const PUFFS = 7, CLUSTERS = 10;
  const puffMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, emissive: 0x000000 });
  const puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 3), puffMat, PUFFS * CLUSTERS);
  puffs.frustumCulled = false; puffs.castShadow = false; puffs.receiveShadow = false; puffs.name = 'StormClouds';
  const clusterData = [];
  for (let c = 0; c < CLUSTERS; c++) {
    const ang = Math.PI * (1.1 + 0.8 * (c / (CLUSTERS - 1))) + (Math.random() - 0.5) * 0.2; // mostly behind (-z) and to the sides
    const radius = 7 + Math.random() * 3.5, y = 3.6 + Math.random() * 1.6, thr = c / CLUSTERS * 0.85;
    const parts = [];
    for (let i = 0; i < PUFFS; i++) parts.push({ off: new THREE.Vector3((i - PUFFS / 2) * 0.7 + (Math.random() - 0.5) * 0.4, Math.sin(i / (PUFFS - 1) * Math.PI) * 0.5 + Math.random() * 0.3, (Math.random() - 0.5) * 0.8), s: 0.75 + Math.sin(i / (PUFFS - 1) * Math.PI) * 0.6 + Math.random() * 0.2 });
    clusterData.push({ ang, radius, y, thr, parts, grow: 0 });
  }
  group.add(puffs);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();

  // ---- tornado funnel
  const funnelMat = new THREE.ShaderMaterial({ vertexShader: FUNNEL_VERT, fragmentShader: FUNNEL_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uH: { value: 10 }, uR: { value: 2.2 }, uAmount: { value: 0 }, uColor: { value: new THREE.Color(0.32, 0.31, 0.33) }, uFlash: { value: new THREE.Color(0, 0, 0) } } });
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 10, 48, 40, true), funnelMat);
  funnel.position.set(4.6, 1, -4); funnel.renderOrder = 4; funnel.visible = false; funnel.frustumCulled = false; funnel.name = 'Tornado';
  group.add(funnel);

  // ---- lightning
  const flashLight = new THREE.DirectionalLight(0xc8d4ff, 0); flashLight.position.set(-4, 12, -8); group.add(flashLight);
  const boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 6.5, 9), transparent: true, depthWrite: false, fog: false });
  let bolt = null, nextStrike = 2, flashT = -1, flashPattern = [], cloudPulse = 0;
  function makeBolt() {
    if (bolt) { group.remove(bolt); bolt.geometry.dispose(); bolt = null; }
    const ang = Math.PI * (1.15 + 0.7 * Math.random()), r = 9 + Math.random() * 5;
    let p = new THREE.Vector3(Math.cos(ang) * r, 9, Math.sin(ang) * r);
    const geos = [];
    const branch = (start, len, steps, thick) => {
      const pts = [start.clone()]; let q = start.clone();
      for (let i = 0; i < steps; i++) { q = q.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.1, -len / steps, (Math.random() - 0.5) * 1.1)); pts.push(q); }
      const path = new THREE.CurvePath(); for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
      geos.push(new THREE.TubeGeometry(path, steps * 2, thick, 4, false));
      return pts;
    };
    const main = branch(p, 12, 14, 0.045);
    for (let b = 0; b < 3; b++) branch(main[2 + Math.floor(Math.random() * 8)], 3 + Math.random() * 3, 5, 0.02);
    const merged = mergeGeos(geos); geos.forEach(g => g.dispose());
    bolt = new THREE.Mesh(merged, boltMat); bolt.frustumCulled = false; bolt.renderOrder = 7; group.add(bolt);
    flashLight.position.set(p.x, 12, p.z);
  }

  // ---- chimney smoke: instanced clay puffs that rise from the flue and bend with the wind
  const SMOKE_N = 28;
  const smokeMat = new THREE.MeshStandardMaterial({
    color: 0xf7efe4, roughness: 0.9, metalness: 0, transparent: true, opacity: 0,
    depthWrite: false, emissive: 0xffe6c4, emissiveIntensity: 0.12,
  });
  const smokeMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), smokeMat, SMOKE_N);
  smokeMesh.name = 'ChimneySmoke'; smokeMesh.frustumCulled = false; smokeMesh.castShadow = false;
  smokeMesh.receiveShadow = false; smokeMesh.renderOrder = 4; smokeMesh.visible = false;
  // dummy first pose so nothing flashes at the origin before attachModel
  _m.compose(_p.set(0, -99, 0), _q.identity(), _s.set(0, 0, 0));
  for (let i = 0; i < SMOKE_N; i++) smokeMesh.setMatrixAt(i, _m);
  group.add(smokeMesh);
  const smokeParts = Array.from({ length: SMOKE_N }, (_, i) => ({
    t: i / SMOKE_N,
    life: 2.6 + (i * 17 % 10) / 10 * 1.2,
    speed: 0.7 + (i * 13 % 10) / 10 * 0.3,
    size: 0.16 + (i * 11 % 10) / 10 * 0.08,
    wob: (i * 2.399) % (Math.PI * 2),
    ox: ((i * 7) % 10) / 10 * 0.04 - 0.02,
    oz: ((i * 5) % 10) / 10 * 0.04 - 0.02,
  }));
  function updateChimneySmoke(dt) {
    const wanted = chimneyDesired();
    if (dt > 0) chimneyLit += ((wanted ? 1 : 0) - chimneyLit) * (1 - Math.exp(-dt * 0.7));
    smokeMat.opacity = 0.62 * chimneyLit;
    smokeMat.emissiveIntensity = 0.12 * chimneyLit;
    smokeMesh.visible = chimneyLit > 0.01 && !!chimneyAnchor;
    if (!smokeMesh.visible) return;
    chimneyAnchor.updateWorldMatrix(true, false);
    chimneyAnchor.getWorldPosition(_chPos);
    const windTotal = windKmh + cur.windBoost, windMs = windTotal / 3.6;
    const wx = windDir.x * Math.min(windMs * 0.16, 1.35);
    const wz = windDir.y * Math.min(windMs * 0.16, 1.35);
    for (let i = 0; i < SMOKE_N; i++) {
      const p = smokeParts[i];
      const age = (time * p.speed / p.life + p.t) % 1;
      const rise = age * 1.05;
      const bend = age * age * age;          // stays on the flue at first, then the wind takes it
      const wobx = Math.sin(time * 0.85 + p.wob) * 0.05 * age;
      const wobz = Math.cos(time * 0.65 + p.wob * 1.3) * 0.05 * age;
      const fade = smooth(0, 0.06, age) * (1 - smooth(0.55, 1, age));
      const sc = p.size * (0.75 + 1.05 * age) * fade;
      _p.set(_chPos.x + p.ox + wx * bend * 1.5 + wobx, _chPos.y + rise, _chPos.z + p.oz + wz * bend * 1.5 + wobz);
      _m.compose(_p, _q.identity(), _s.set(sc * 1.1, sc * 0.9, sc * 1.1));
      smokeMesh.setMatrixAt(i, _m);
    }
    smokeMesh.instanceMatrix.needsUpdate = true;
  }

  // ---- surfaces (filled by attachModel)
  const cloudMats = []; const heightRT = { rt: null };

  function setQuality(name) {
    qName = name; const q = FX_QUALITY[name];
    rain.geometry.instanceCount = q.rain; snow.geometry.instanceCount = q.snow;
    rain.material.uniforms.uSplash.value = q.splash ? 1 : 0; snow.material.uniforms.uSplash.value = q.splash ? 1 : 0;
    petals.geometry.setDrawRange(0, q.petals); debris.geometry.setDrawRange(0, q.debris);
  }

  function setTargets() {
    const P = PRESETS[state] || PRESETS.clear, k = intensity;
    for (const key of KEYS) tgt[key] = P[key] * (['overcast', 'clouds', 'lightning', 'tornado'].includes(key) ? Math.min(1, 0.4 + 0.6 * k) : k);
    tgt.heat = Math.max(tgt.heat, extraHeat);
  }

  const api = {
    group, STATES, PRESETS, current: cur, target: tgt, rain, snow, petals, debris, puffs, funnel, smoke: smokeMesh,
    /** state: one of STATES; intensity 0..1; windDir = meteorological FROM degrees; windSpeed km/h; extra { heat: 0..1 } */
    setState(s, k = 1, wDir = windFrom, wKmh = windKmh, extra = {}) {
      if (!PRESETS[s]) throw new Error('unknown weather state ' + s);
      state = s; intensity = Math.max(0, Math.min(1, k)); windFrom = wDir; windKmh = wKmh; extraHeat = extra.heat || 0;
      if (extra.temp != null) wxTemp = extra.temp;
      windVector(windFrom, windDir); setTargets();
    },
    getState() { return { state, intensity, windDir: windFrom, windSpeed: windKmh, heat: extraHeat, temp: wxTemp }; },
    /** jump straight to the targets (no transition) – for screenshots / initial load */
    snap() { Object.assign(cur, tgt); chimneyLit = chimneyDesired() ? 1 : 0; api.update(0); },
    /** 'auto' (default) follows weather + time, 'on'/'off' force the fireplace. Smoke fades over ~3–4 s. */
    setChimney(mode) {
      if (mode !== 'auto' && mode !== 'on' && mode !== 'off') throw new Error("setChimney expects 'auto'|'on'|'off'");
      chimneyMode = mode;
    },
    /** true when the fireplace is in use (the logical state, not the fade). */
    isChimneyLit() { return chimneyDesired(); },
    getChimney() { return { mode: chimneyMode, lit: chimneyDesired(), fade: chimneyLit }; },
    setQuality, getQuality() { return qName; },
    /** trigger a lightning strike now (bolt + triple flash) */
    strike() { makeBolt(); flashPattern = [[0, 0.07, 1], [0.11, 0.16, 0.55], [0.22, 0.32, 0.9]]; flashT = 0; },
    /**
     * attachModel(root, renderer): wet/snow surface tint + wind sway shader hooks on the GLB materials (runtime only, files untouched),
     * cloud-base darkening, and a top-down height map so rain/snow stop (and splash) on the roof, grass and stones.
     */
    attachModel(root, renderer, aopts = {}) {
      root.updateMatrixWorld(true);
      const sw = { canopy: null }, swayRe = swayRegex({ swayPattern: aopts.swayPattern ?? o.swayPattern, swayPetals: aopts.swayPetals ?? o.swayPetals });
      if (aopts.autoRebake !== undefined) { o.autoRebake = aopts.autoRebake; bakeT = 0; }   // baseline is captured by the bake below
      root.traverse((m) => {
        if (!m.isMesh) return;
        const nm = m.name + ' ' + (m.parent ? m.parent.name : '');
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        if (/Cloud_/.test(nm)) { mats.forEach(mt => mt && mt.color && !cloudMats.some(c => c.mat === mt) && cloudMats.push({ mat: mt, base: mt.color.clone() })); return; }
        if (m.name === 'Smoke') {
          bakedSmoke = m; bakedSmokeWasVisible = m.visible;
          m.updateWorldMatrix(true, false);
          const box = new THREE.Box3().setFromObject(m);
          const flue = new THREE.Vector3(); box.getCenter(flue); flue.y = box.min.y + 0.06;
          const par = m.parent || root;
          let loc = par.getObjectByName('ChimneyAnchor');
          if (!loc) { loc = new THREE.Object3D(); loc.name = 'ChimneyAnchor'; par.add(loc); }
          par.updateWorldMatrix(true, false); par.worldToLocal(flue); loc.position.copy(flue);
          chimneyAnchor = loc;
          m.visible = false;
        }
        if (/Lantern_|Bird_|Smoke/.test(nm)) return;
        const sway = swayRe.test(nm);
        const surface = !/Waterfall/.test(nm);
        mats.forEach(mt => mt && mt.isMeshStandardMaterial && inject(mt, { surface, sway }));
        if (/Tree_Canopy/.test(m.name)) sw.canopy = m;
      });
      if (sw.canopy) { const b = new THREE.Box3().setFromObject(sw.canopy); SURF.uSwayBase.value = b.min.y - 0.6; SURF.uSwayHeight.value = Math.max(0.5, b.max.y - b.min.y + 0.6); }
      if (renderer) { bakeRoot = root; bakeRenderer = renderer; bakeHeight(root, renderer); }
      if (!chimneyAnchor) {
        const house = root.getObjectByName('House');
        if (house && house.geometry && house.geometry.attributes.position) {
          house.updateWorldMatrix(true, false);
          const pos = house.geometry.attributes.position, v = new THREE.Vector3(), acc = new THREE.Vector3();
          let maxY = -Infinity, n = 0;
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(house.matrixWorld);
            if (v.y > maxY + 0.03) { maxY = v.y; acc.copy(v); n = 1; }
            else if (v.y >= maxY - 0.05) { acc.add(v); n++; if (v.y > maxY) maxY = v.y; }
          }
          if (n) {
            acc.multiplyScalar(1 / n);
            const loc = new THREE.Object3D(); loc.name = 'ChimneyAnchor';
            const par = house.parent || root; par.add(loc); par.updateWorldMatrix(true, false);
            par.worldToLocal(acc); loc.position.copy(acc); chimneyAnchor = loc;
          }
        }
      }
      return { cloudMaterials: cloudMats.length, heightMap: !!heightRT.rt, chimney: !!chimneyAnchor, bakedSmoke: !!bakedSmoke };
    },
    /** re-bake the rain/snow top-down height map now (after the island moved/rotated). Uses the root/renderer from attachModel. */
    rebakeHeightMap(root = bakeRoot, renderer = bakeRenderer) {
      if (!root || !renderer) return false;
      bakeRoot = root; bakeRenderer = renderer; bakeHeight(root, renderer); return true;
    },
    /** enable/disable/reconfigure auto-rebake at any time (e.g. once the moving node exists); resets the baseline to the watch object's current pose */
    setAutoRebake(v) { o.autoRebake = v; bakeT = 0; captureBaseline(); },
    update(dt = 0) {
      time += dt;
      if (o.autoRebake && bakeRoot && bakeRenderer) {   // rebake only when the watched object's world matrix changed
        const ar = o.autoRebake === true ? {} : o.autoRebake;
        bakeT += dt;
        if (bakeT >= (ar.interval ?? 0.5) && (ar.onlyWhenPrecip === false || cur.rain > 0.01 || cur.snow > 0.01 || tgt.rain > 0.01 || tgt.snow > 0.01)) {
          bakeT = 0;
          const w = ar.watch || bakeRoot; w.updateWorldMatrix(true, false); w.matrixWorld.decompose(_wp, _wq, _ws);
          const pe = ar.posEpsilon ?? ar.epsilon ?? 0.05, re = ar.rotEpsilon ?? ar.epsilon ?? 0.05, se = ar.scaleEpsilon ?? 0.02;
          const moved = _wp.distanceTo(bakeP) > pe || _wq.angleTo(bakeQ) > re || Math.abs(_ws.x - bakeS.x) + Math.abs(_ws.y - bakeS.y) + Math.abs(_ws.z - bakeS.z) > se;
          if (moved) bakeHeight(bakeRoot, bakeRenderer);
        }
      }
      for (const key of KEYS) { const r = RATES[key] || 1.5; cur[key] += (tgt[key] - cur[key]) * (dt > 0 ? 1 - Math.exp(-dt * r) : 0); }
      const st = lighting.state, dayK = 0.25 + 0.75 * (st.sunUp ?? 1);
      const windTotal = windKmh + cur.windBoost;                 // km/h
      const windMs = windTotal / 3.6, windAmt = smooth(8, 55, windTotal);
      // lightning
      let flash = 0;
      if (cur.lightning > 0.3) {
        nextStrike -= dt;
        if (nextStrike <= 0) {
          nextStrike = (1.5 + Math.random() * 6) / (0.4 + cur.lightning);
          if (Math.random() < 0.65) { makeBolt(); flashPattern = [[0, 0.07, 1], [0.11, 0.16, 0.55], [0.22, 0.32, 0.9]]; }
          else { flashPattern = [[0, 0.12, 0.35], [0.2, 0.3, 0.25]]; } // in-cloud thunder pulse, no bolt
          flashT = 0;
        }
      }
      if (flashT >= 0) {
        flashT += dt;
        for (const [a, b, v] of flashPattern) if (flashT >= a && flashT <= b) flash = Math.max(flash, v);
        if (flashT > 0.45) { flashT = -1; if (bolt) bolt.visible = false; }
        else if (bolt) bolt.visible = flash > 0.5;
      }
      api.lastFlash = flash;
      cloudPulse = Math.max(flash, cloudPulse - dt * 3);
      lighting.setWeatherMods({ overcast: cur.overcast, darken: cur.darken, fog: cur.fog, heat: cur.heat, flash: flash * cur.lightning, hearth: chimneyLit });
      flashLight.intensity = flash * 5 * cur.lightning;
      // precipitation
      const wv = _p.set(windDir.x, 0, windDir.y).multiplyScalar(Math.min(windMs * 0.35, 6));
      const q = FX_QUALITY[qName];
      const rainCol = _c.copy(st.hor || _c.set(1, 1, 1)).lerp(_c2.set(0.85, 0.9, 1), 0.6).multiplyScalar(0.6 * dayK + 0.9 * flash * cur.lightning);
      for (const [mesh, amt] of [[rain, cur.rain], [snow, cur.snow]]) {
        const u = mesh.material.uniforms; mesh.visible = amt > 0.01;
        u.uTime.value = time; u.uIntensity.value = amt; u.uWind.value.set(wv.x, wv.z);
        u.uColor.value.copy(mesh === rain ? rainCol : _c2.set(0.95, 0.97, 1).multiplyScalar(0.45 + 0.6 * dayK + flash));
      }
      // wind petals
      petals.visible = windAmt > 0.05 && q.petals > 0 && cur.snow < 0.5 && cur.rain < 0.7;
      const pu = petals.material.uniforms; pu.uTime.value = time; pu.uAmount.value = windAmt; pu.uWind.value.set(wv.x, wv.z).multiplyScalar(1.4);
      pu.uPx.value = window.innerHeight * 0.9; pu.uOpacity.value = 0.4 + 0.6 * dayK;
      // sway + surfaces
      SURF.uTime.value = time; SURF.uSway.value = 0.02 + 0.22 * windAmt; SURF.uWindDir.value.copy(windDir);
      SURF.uWet.value = cur.wet; SURF.uSnow.value = cur.snowCover;
      // cloud base darkening
      for (const c of cloudMats) {
        const l = c.base.r * 0.2126 + c.base.g * 0.7152 + c.base.b * 0.0722;
        c.mat.color.copy(c.base).lerp(_c.setRGB(l, l, l * 1.08), 0.7 * cur.overcast).multiplyScalar(1 - 0.55 * cur.cloudDark);
      }
      // storm clouds gather
      const pc = _c.setRGB(0.95, 0.94, 0.97).lerp(_c2.setRGB(0.32, 0.33, 0.4), cur.cloudDark);
      puffMat.color.copy(pc); puffMat.emissive.setRGB(0.5, 0.55, 0.8).multiplyScalar(cloudPulse * cur.lightning * 0.8);
      let idx = 0; puffs.visible = cur.clouds > 0.01;
      for (const c of clusterData) {
        const g = smooth(c.thr, c.thr + 0.25, cur.clouds);
        const a = c.ang + time * 0.01 * (1 + windAmt * 3);
        for (const part of c.parts) {
          _p.set(Math.cos(a) * c.radius, c.y, Math.sin(a) * c.radius);
          const off = part.off.clone().applyAxisAngle(_up, -a + Math.PI / 2);
          _p.add(off.multiplyScalar(0.6 + 0.4 * g)).add(_e2.set(0, (1 - g) * 1.2, 0));
          const sc = part.s * g * (1 + 0.04 * Math.sin(time * 0.8 + idx));
          _m.compose(_p, _q.identity(), _s.set(sc * 1.15, sc * 0.85, sc)); puffs.setMatrixAt(idx++, _m);
        }
      }
      puffs.instanceMatrix.needsUpdate = true;
      // tornado
      const tor = cur.tornado; funnel.visible = tor > 0.02; debris.visible = tor > 0.02;
      funnelMat.uniforms.uTime.value = time; funnelMat.uniforms.uAmount.value = tor;
      funnelMat.uniforms.uColor.value.setRGB(0.16, 0.15, 0.17).multiplyScalar(0.4 + 0.6 * dayK);
      funnelMat.uniforms.uFlash.value.setRGB(0.1, 0.12, 0.18).multiplyScalar(flash * cur.lightning);
      const tx = 4.6 + Math.sin(time * 0.07) * 1.2, tz = -4.0 + Math.cos(time * 0.05) * 1.0;
      funnel.position.set(tx, 1.5, tz); funnel.scale.setScalar(0.5 + 0.5 * tor);
      const du = debris.material.uniforms; du.uTime.value = time; du.uAmount.value = tor; du.uTw.value.set(tx, tz, 10 * (0.5 + 0.5 * tor), 2.2 * (0.5 + 0.5 * tor));
      du.uCenter.value.y = 1.5 - 5 * (0.5 + 0.5 * tor); du.uPx.value = window.innerHeight * 0.9;
      updateChimneySmoke(dt);
    },
    dispose() {
      scene.remove(group);
      [rain, snow, petals, debris, funnel, smokeMesh].forEach(m => { m.geometry.dispose(); m.material.dispose(); });
      puffs.geometry.dispose(); puffMat.dispose(); boltMat.dispose(); if (bolt) bolt.geometry.dispose();
      if (heightRT.rt) { heightRT.rt.depthTexture.dispose(); heightRT.rt.dispose(); }
      for (const c of cloudMats) c.mat.color.copy(c.base);
      if (bakedSmoke) bakedSmoke.visible = bakedSmokeWasVisible;
      SURF.uWet.value = 0; SURF.uSnow.value = 0; SURF.uSway.value = 0;
      lighting.setWeatherMods({ overcast: 0, darken: 0, fog: 0, heat: 0, flash: 0, hearth: 0 });
    },
  };

  function bakeHeight(root, renderer) {
    const box = new THREE.Box3();
    root.traverse(m => { if (m.isMesh && !/Lantern_|Bird_|Petal_|Smoke/.test(m.name + ' ' + (m.parent ? m.parent.name : ''))) box.expandByObject(m); });
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const top = box.max.y + 1, range = size.y + 2, res = 512;
    const cam = new THREE.OrthographicCamera(-size.x / 2, size.x / 2, size.z / 2, -size.z / 2, 0, range);
    cam.position.set(c.x, top, c.z); cam.up.set(0, 0, -1); cam.lookAt(c.x, top - 1, c.z); cam.updateMatrixWorld();
    const dt = new THREE.DepthTexture(res, res); dt.type = THREE.FloatType;
    const rt = new THREE.WebGLRenderTarget(res, res, { depthTexture: dt, depthBuffer: true });
    const hidden = [];
    root.updateMatrixWorld(true);
    scene.traverse(m => { if (m.visible && (m.isPoints || m.isSprite || m.isLine || (m.isMesh && (/Lantern_|Bird_|Petal_|Smoke|ChimneySmoke|DayNightSky/.test(m.name + ' ' + (m.parent ? m.parent.name : '')) || m.parent === group || m === puffs)))) { hidden.push(m); m.visible = false; } });
    const ov = scene.overrideMaterial, bg = scene.background; scene.overrideMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); scene.background = null;
    const prevRT = renderer.getRenderTarget(), prevTM = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(prevRT);
    renderer.shadowMap.autoUpdate = prevTM;
    scene.overrideMaterial.dispose(); scene.overrideMaterial = ov; scene.background = bg; hidden.forEach(m => m.visible = true);
    if (heightRT.rt) { heightRT.rt.depthTexture.dispose(); heightRT.rt.dispose(); }
    heightRT.rt = rt; api.bakeCount = (api.bakeCount || 0) + 1;
    captureBaseline();
    heightUniforms.tHeight.value = dt; heightUniforms.uHB.value.set(box.min.x, box.max.z, size.x, size.z);
    heightUniforms.uHTop.value = top; heightUniforms.uHRange.value = range; heightUniforms.uHasH.value = 1;
    // note: uHB.y is max z because the ortho camera's screen-up is world -z
  }

  setQuality(o.quality); setTargets(); api.update(0);
  return api;
}
const _c = new THREE.Color(), _c2 = new THREE.Color(), _up = new THREE.Vector3(0, 1, 0), _e2 = new THREE.Vector3();

function mergeGeos(geos) {
  let nv = 0, ni = 0; geos.forEach(g => { nv += g.attributes.position.count; ni += g.index.count; });
  const pos = new Float32Array(nv * 3), idx = new Uint32Array(ni); let vo = 0, io = 0;
  for (const g of geos) { pos.set(g.attributes.position.array, vo * 3); const ia = g.index.array; for (let i = 0; i < ia.length; i++) idx[io + i] = ia[i] + vo; vo += g.attributes.position.count; io += ia.length; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setIndex(new THREE.BufferAttribute(idx, 1)); return out;
}

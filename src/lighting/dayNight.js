// Floating Island – day/night volumetric lighting module (three.js r170, WebGL2)
// Web equivalents of the UE5 look: key light + sky + env (GI-ish) + SSAO + height fog + screen-space god rays
// + bloom + ACES tone mapping with time-driven exposure. Standalone: imports only 'three' and vendored addons.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ---------------------------------------------------------------- quality presets
export const QUALITY = {
  //            god-ray samples / res,  SSAO samples / on,  shadow map, MSAA, env refresh step (hours)
  low:  { rays: 16, raysScale: 0.25, ao: 0,  shadow: 1024, msaa: 0, envStep: 1.0 },
  med:  { rays: 40, raysScale: 0.25, ao: 8,  shadow: 2048, msaa: 0, envStep: 0.25 },
  high: { rays: 64, raysScale: 0.5,  ao: 16, shadow: 2048, msaa: 4, envStep: 0.1 },
};

// ---------------------------------------------------------------- time-of-day keyframes (hours, sRGB hex)
// sun = key light colour (sun by day, moon by night). Intensities are linear multipliers.
export const KEYFRAMES = [
  { h: 0.0,  sun: '#9fb2ff', zen: '#0a0f2e', hor: '#2b2f5e', bel: '#1b1d45', fog: '#2a2f5a', hs: '#4a5ca0', hg: '#2c2650', exp: 1.4,  env: 0.18, hemi: 0.75, rim: 0.25, fogD: 0.06, rays: 0.45, tint: [0.86, 0.93, 1.16], sat: 0.78, stars: 1.0, glow: 1.0, bloom: 0.55, thr: 0.85 },
  { h: 4.6,  sun: '#a7b4ff', zen: '#141d4a', hor: '#5d5288', bel: '#383563', fog: '#4f4b80', hs: '#5a62a8', hg: '#2a2140', exp: 1.3,  env: 0.18, hemi: 0.55, rim: 0.3,  fogD: 0.07, rays: 0.35, tint: [0.9, 0.93, 1.12],  sat: 0.82, stars: 0.6, glow: 0.9, bloom: 0.5, thr: 0.85 },
  { h: 5.9,  sun: '#ff9c6e', zen: '#5a6aa6', hor: '#f3a98c', bel: '#c897b0', fog: '#e2adb2', hs: '#9aa6dc', hg: '#7a5a6a', exp: 1.2,  env: 0.24, hemi: 0.6,  rim: 0.9,  fogD: 0.11, rays: 1.1,  tint: [1.06, 0.97, 0.95], sat: 1.05, stars: 0.06, glow: 0.45, bloom: 0.38, thr: 1.5 },
  { h: 7.2,  sun: '#ffd0a6', zen: '#8db1e6', hor: '#f6d0c4', bel: '#e6c2d0', fog: '#efcfd4', hs: '#bcd0f2', hg: '#9a7a80', exp: 1.08, env: 0.3,  hemi: 0.6,  rim: 0.8,  fogD: 0.045, rays: 0.8, tint: [1.03, 0.99, 0.97], sat: 1.08, stars: 0.0, glow: 0.0, bloom: 0.26, thr: 1.6 },
  { h: 12.0, sun: '#fff3e4', zen: '#a6c4f0', hor: '#f0d6e4', bel: '#e8d0dc', fog: '#ecd5e1', hs: '#cfdcf6', hg: '#a88a90', exp: 1.06, env: 0.33, hemi: 0.55, rim: 0.6,  fogD: 0.02, rays: 0.5,  tint: [1.0, 1.0, 1.0],    sat: 1.1,  stars: 0.0, glow: 0.0, bloom: 0.22, thr: 1.6 },
  { h: 16.0, sun: '#ffe2bf', zen: '#a0b8ea', hor: '#f4d2d6', bel: '#eccad2', fog: '#f0d0d4', hs: '#cad6f2', hg: '#ab8a88', exp: 1.02, env: 0.32, hemi: 0.55, rim: 0.8,  fogD: 0.025, rays: 0.7, tint: [1.03, 0.99, 0.96], sat: 1.1, stars: 0.0, glow: 0.0, bloom: 0.24, thr: 1.6 },
  { h: 17.4, sun: '#ffaf6c', zen: '#98a6da', hor: '#ffc79a', bel: '#f0b6a8', fog: '#f5c3a8', hs: '#b8b8e0', hg: '#9a6a62', exp: 1.08, env: 0.3,  hemi: 0.55, rim: 1.4,  fogD: 0.055, rays: 1.25, tint: [1.08, 0.99, 0.9], sat: 1.12, stars: 0.0, glow: 0.15, bloom: 0.32, thr: 1.5 },
  { h: 18.25,sun: '#ff7c52', zen: '#6a6eae', hor: '#ff9078', bel: '#d68aa2', fog: '#e69b9c', hs: '#8e8ccc', hg: '#6a4252', exp: 1.18, env: 0.24, hemi: 0.55, rim: 1.3,  fogD: 0.07, rays: 1.35, tint: [1.08, 0.96, 0.94], sat: 1.1,  stars: 0.08, glow: 0.5, bloom: 0.4, thr: 1.3 },
  { h: 19.1, sun: '#8090ff', zen: '#26347a', hor: '#8576b6', bel: '#575698', fog: '#66659e', hs: '#6a76c0', hg: '#2e2448', exp: 1.3,  env: 0.18, hemi: 0.55, rim: 0.5,  fogD: 0.07, rays: 0.4,  tint: [0.9, 0.95, 1.12],  sat: 0.88, stars: 0.4, glow: 0.9, bloom: 0.5, thr: 0.85 },
  { h: 20.6, sun: '#9fb2ff', zen: '#0a0f2e', hor: '#2b2f5e', bel: '#1b1d45', fog: '#2a2f5a', hs: '#4a5ca0', hg: '#2c2650', exp: 1.4,  env: 0.18, hemi: 0.75, rim: 0.25, fogD: 0.06, rays: 0.45, tint: [0.86, 0.93, 1.16], sat: 0.78, stars: 1.0, glow: 1.0, bloom: 0.55, thr: 0.85 },
];
const COLOR_KEYS = ['sun', 'zen', 'hor', 'bel', 'fog', 'hs', 'hg'];
const NUM_KEYS = ['exp', 'env', 'hemi', 'rim', 'fogD', 'rays', 'sat', 'stars', 'glow', 'bloom', 'thr'];

function prepKeys(keys) {
  return keys.map(k => {
    const o = { ...k };
    for (const c of COLOR_KEYS) o[c] = new THREE.Color(k[c]); // hex -> linear (ColorManagement)
    o.tint = new THREE.Vector3(...k.tint);
    return o;
  }).sort((a, b) => a.h - b.h);
}

function sampleKeys(keys, hours, out) {
  const n = keys.length;
  let i = n - 1;
  for (let k = 0; k < n; k++) if (keys[k].h <= hours) i = k;
  const a = keys[i], b = keys[(i + 1) % n];
  const span = ((b.h - a.h) + 24) % 24 || 24;
  let t = (((hours - a.h) + 24) % 24) / span;
  t = t * t * (3 - 2 * t); // smoothstep between keys
  for (const c of COLOR_KEYS) (out[c] ||= new THREE.Color()).copy(a[c]).lerp(b[c], t);
  for (const c of NUM_KEYS) out[c] = a[c] + (b[c] - a[c]) * t;
  (out.tint ||= new THREE.Vector3()).copy(a.tint).lerp(b.tint, t);
  return out;
}

const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- shaders
const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`;
const SKY_FRAG = /* glsl */`
uniform vec3 uZen, uHor, uBel, uSunDir, uSunColor, uMoonDir, uMoonColor;
uniform float uStars, uTime, uDisc, uSunVis, uMoonAmt;
varying vec3 vDir;
float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main(){
  vec3 d = normalize(vDir); float y = d.y;
  vec3 col = y > 0.0 ? mix(uHor, uZen, pow(smoothstep(0.0, 1.0, y), 0.55))
                     : mix(uHor, uBel, pow(smoothstep(0.0, 1.0, -y), 0.45));
  float mu = max(dot(d, uSunDir), 0.0);
  col += uSunColor * (pow(mu, 5.0) * 0.22 + pow(mu, 48.0) * 0.5) * uSunVis;              // mie glow
  col += uSunColor * 0.18 * exp(-abs(y) * 7.0) * pow(dot(d, uSunDir) * 0.5 + 0.5, 3.0) * uSunVis; // horizon band
  col += uSunColor * smoothstep(0.99955, 0.99975, mu) * 16.0 * uDisc * uSunVis;            // sun disc (HDR, blooms)
  float mm = max(dot(d, uMoonDir), 0.0);
  col += uMoonColor * (smoothstep(0.99965, 0.9998, mm) * 3.0 * uDisc + pow(mm, 180.0) * 0.35 + pow(mm, 8.0) * 0.06) * uMoonAmt;
  if (uStars > 0.001) {
    vec3 p = d * 210.0; vec3 c = floor(p); float h = hash(c);
    if (h > 0.982) {
      vec3 o = vec3(hash(c + 1.37), hash(c + 7.11), hash(c + 3.73)) - 0.5;
      float s = smoothstep(0.16, 0.0, length(fract(p) - 0.5 - o * 0.6)) * (h - 0.982) / 0.018;
      float tw = 0.65 + 0.35 * sin(uTime * (1.5 + 3.0 * hash(c + 9.1)) + h * 60.0);
      vec3 sc = mix(vec3(0.75, 0.82, 1.0), vec3(1.0, 0.86, 0.75), hash(c + 4.2));
      col += sc * s * tw * uStars * 2.2 * mix(0.35, 1.0, smoothstep(-0.2, 0.3, y));
    }
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const QUAD_VERT = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const VIEWPOS_GLSL = /* glsl */`
uniform mat4 uInvProj;
vec3 viewPos(vec2 uv, float depth){ vec4 v = uInvProj * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0); return v.xyz / v.w; }`;

const AO_FRAG = /* glsl */`
uniform sampler2D tDepth; uniform mat4 uProj; uniform vec3 uKernel[SAMPLES]; uniform float uRadius, uBias;
varying vec2 vUv;
${VIEWPOS_GLSL}
float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  float d = texture2D(tDepth, vUv).x;
  if (d >= 0.99999) { gl_FragColor = vec4(1.0); return; }
  vec3 P = viewPos(vUv, d);
  vec3 N = normalize(cross(dFdx(P), dFdy(P)));
  float a = rnd(gl_FragCoord.xy) * 6.2831853;
  vec3 r = vec3(cos(a), sin(a), 0.0);
  vec3 T = normalize(r - N * dot(r, N)); vec3 B = cross(N, T); mat3 TBN = mat3(T, B, N);
  float occ = 0.0;
  for (int i = 0; i < SAMPLES; i++) {
    vec3 S = P + TBN * uKernel[i] * uRadius;
    vec4 c = uProj * vec4(S, 1.0); vec2 suv = c.xy / c.w * 0.5 + 0.5;
    if (suv.x < 0.0 || suv.y < 0.0 || suv.x > 1.0 || suv.y > 1.0) continue;
    float sz = viewPos(suv, texture2D(tDepth, suv).x).z;
    float range = smoothstep(0.0, 1.0, uRadius / abs(P.z - sz));
    occ += (sz >= S.z + uBias ? 1.0 : 0.0) * range;
  }
  gl_FragColor = vec4(vec3(1.0 - occ / float(SAMPLES)), 1.0);
}`;

const RAYS_FRAG = /* glsl */`
uniform sampler2D tDepth; uniform mat4 uCamWorld; uniform vec2 uLightUv; uniform vec3 uLightDir;
uniform float uDensity, uDecay, uWeight, uPow;
varying vec2 vUv;
${VIEWPOS_GLSL}
float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float src(vec2 uv){
  if (texture2D(tDepth, uv).x < 0.99999) return 0.0;                // occluder
  vec3 dir = normalize(mat3(uCamWorld) * viewPos(uv, 1.0));
  float mu = max(dot(dir, uLightDir), 0.0);
  return pow(mu, uPow) + smoothstep(0.9993, 0.9997, mu) * 2.0;
}
void main(){
  vec2 delta = (vUv - uLightUv) * (uDensity / float(SAMPLES));
  vec2 uv = vUv - delta * rnd(gl_FragCoord.xy);
  float illum = 1.0, sum = 0.0;
  for (int i = 0; i < SAMPLES; i++) {
    uv -= delta;
    if (uv.x >= 0.0 && uv.y >= 0.0 && uv.x <= 1.0 && uv.y <= 1.0) sum += src(uv) * illum;
    illum *= uDecay;
  }
  gl_FragColor = vec4(vec3(sum * uWeight), 1.0);
}`;

const COMPOSITE_FRAG = /* glsl */`
uniform sampler2D tScene, tDepth, tAO, tRays;
uniform mat4 uCamWorld; uniform vec3 uCamPos, uLightDir, uLightColor, uFogColor, uTint;
uniform vec2 uAOTexel;
uniform float uAO, uRays, uFogDensity, uFogFalloff, uFogBase, uFogStart, uScatter, uSat, uVignette, uHeat, uTime, uFlash;
varying vec2 vUv;
${VIEWPOS_GLSL}
void main(){
  vec2 uv = vUv;
  if (uHeat > 0.0) {                                   // heat shimmer: wobble strongest low in the frame
    float m = uHeat * (0.35 + 0.65 * smoothstep(0.85, 0.1, vUv.y));
    uv += vec2(sin(vUv.y * 90.0 + uTime * 5.0) + sin(vUv.y * 37.0 - uTime * 3.1), cos(vUv.x * 70.0 + uTime * 4.3)) * 0.0011 * m;
  }
  vec3 col = texture2D(tScene, uv).rgb;
  float d = texture2D(tDepth, uv).x;
  if (d < 0.99999) {
    vec3 vp = viewPos(uv, d);
    if (uAO > 0.0) {                                   // depth-aware 3x3 blur of half-res AO
      float s = 0.0, w = 0.0;
      for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
        vec2 o = vec2(float(x), float(y)) * uAOTexel;
        float dz = abs(viewPos(vUv + o, texture2D(tDepth, vUv + o).x).z - vp.z);
        float ww = 1.0 / (1.0 + dz * 8.0);
        s += texture2D(tAO, vUv + o).r * ww; w += ww;
      }
      col *= mix(1.0, s / w, uAO);
    }
    vec3 wp = (uCamWorld * vec4(vp, 1.0)).xyz;
    vec3 rd = wp - uCamPos; float dist = length(rd);
    float fd = max(dist - uFogStart, 0.0);
    float dy = rd.y;
    float h0 = exp(-uFogFalloff * (uCamPos.y - uFogBase));
    float k = abs(dy) > 1e-3 ? (1.0 - exp(-uFogFalloff * dy)) / (uFogFalloff * dy) : 1.0;
    float fog = 1.0 - exp(-uFogDensity * h0 * k * fd);
    float sc = pow(max(dot(rd / dist, uLightDir), 0.0), 8.0) * uScatter;
    vec3 fc = uFogColor + uLightColor * sc;            // aerial in-scatter toward the light
    col = mix(col, fc, clamp(fog, 0.0, 1.0));
  }
  col += texture2D(tRays, vUv).rgb * uLightColor * uRays;
  col += vec3(0.75, 0.82, 1.0) * uFlash * 0.12 * (0.5 + 0.5 * col);   // lightning wash
  col *= uTint;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = max(mix(vec3(l), col, uSat), 0.0);
  float v = smoothstep(0.95, 0.25, length(vUv - 0.5));
  col *= mix(1.0, v, uVignette);
  gl_FragColor = vec4(col, 1.0);
}`;

function aoKernel(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    // fibonacci hemisphere, scaled toward centre
    const y = 1 - (i + 0.5) / n, r = Math.sqrt(1 - y * y), phi = i * 2.399963;
    const v = new THREE.Vector3(Math.cos(phi) * r, Math.sin(phi) * r, Math.max(y, 0.15)).normalize();
    let s = (i + 1) / n; s = 0.15 + 0.85 * s * s;
    out.push(v.multiplyScalar(s));
  }
  return out;
}

// ---------------------------------------------------------------- post pass (scene + AO + rays + fog/grade)
class AtmospherePass extends Pass {
  constructor(L) {
    super();
    this.L = L; this.needsSwap = true;
    const mk = (opts) => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, ...opts });
    this.depthTex = new THREE.DepthTexture(1, 1); this.depthTex.type = THREE.UnsignedIntType;
    this.sceneRT = mk({ depthTexture: this.depthTex, samples: 0 });
    this.aoRT = mk({ depthBuffer: false, type: THREE.UnsignedByteType });
    this.raysRT = mk({ depthBuffer: false });
    this.quad = new FullScreenQuad(null);
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); this.white.needsUpdate = true;
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true;
    const invProj = { value: new THREE.Matrix4() };
    this.common = { uInvProj: invProj };
    this.aoMat = new THREE.ShaderMaterial({
      defines: { SAMPLES: 8 }, vertexShader: QUAD_VERT, fragmentShader: AO_FRAG,
      uniforms: { tDepth: { value: this.depthTex }, uInvProj: invProj, uProj: { value: new THREE.Matrix4() },
        uKernel: { value: aoKernel(8) }, uRadius: { value: 0.35 }, uBias: { value: 0.02 } },
    });
    this.raysMat = new THREE.ShaderMaterial({
      defines: { SAMPLES: 40 }, vertexShader: QUAD_VERT, fragmentShader: RAYS_FRAG,
      uniforms: { tDepth: { value: this.depthTex }, uInvProj: invProj, uCamWorld: { value: new THREE.Matrix4() },
        uLightUv: { value: new THREE.Vector2() }, uLightDir: { value: new THREE.Vector3() },
        uDensity: { value: 0.9 }, uDecay: { value: 0.97 }, uWeight: { value: 0.035 }, uPow: { value: 60 } },
    });
    this.compMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT, fragmentShader: COMPOSITE_FRAG,
      uniforms: { tScene: { value: null }, tDepth: { value: this.depthTex }, tAO: { value: this.white }, tRays: { value: this.black },
        uInvProj: invProj, uCamWorld: { value: new THREE.Matrix4() }, uCamPos: { value: new THREE.Vector3() },
        uLightDir: { value: new THREE.Vector3() }, uLightColor: { value: new THREE.Color() }, uFogColor: { value: new THREE.Color() },
        uTint: { value: new THREE.Vector3(1, 1, 1) }, uAOTexel: { value: new THREE.Vector2() },
        uAO: { value: 0.65 }, uRays: { value: 0 }, uFogDensity: { value: 0.04 }, uFogFalloff: { value: 0.45 }, uFogBase: { value: -2.0 },
        uFogStart: { value: 4.0 }, uScatter: { value: 0.6 }, uSat: { value: 1 }, uVignette: { value: 0.22 },
        uHeat: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 } },
    });
    this.size = new THREE.Vector2(1, 1);
  }
  setQuality(q) {
    this.q = q;
    this.sceneRT.samples = q.msaa;
    if (q.ao && this.aoMat.defines.SAMPLES !== q.ao) { this.aoMat.defines.SAMPLES = q.ao; this.aoMat.uniforms.uKernel.value = aoKernel(q.ao); this.aoMat.needsUpdate = true; }
    if (q.rays && this.raysMat.defines.SAMPLES !== q.rays) { this.raysMat.defines.SAMPLES = q.rays; this.raysMat.needsUpdate = true; }
    this.sceneRT.dispose(); // re-allocate with new MSAA count
    this.setSize(this.size.x, this.size.y);
  }
  setSize(w, h) {
    this.size.set(w, h);
    this.sceneRT.setSize(w, h);
    this.aoRT.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    const rs = this.q ? this.q.raysScale : 0.25;
    this.raysRT.setSize(Math.max(1, Math.round(w * rs)), Math.max(1, Math.round(h * rs)));
    this.compMat.uniforms.uAOTexel.value.set(2 / w, 2 / h);
  }
  render(renderer, writeBuffer /*, readBuffer */) {
    const L = this.L, cam = L.camera, q = this.q, st = L.state;
    cam.updateMatrixWorld();
    const cu = this.compMat.uniforms;  // composite + fogUniforms: update before the scene render so applyFogTo() materials see this frame
    cu.uCamWorld.value.copy(cam.matrixWorld); cu.uCamPos.value.copy(cam.getWorldPosition(_v1));
    cu.uLightDir.value.copy(st.lightDir); cu.uLightColor.value.copy(st.lightColor);
    cu.uFogColor.value.copy(st.fog); cu.uFogDensity.value = st.fogD * L.params.fogStrength;
    cu.uTint.value.copy(st.tint); cu.uSat.value = st.sat; cu.uHeat.value = L.weather.heat; cu.uTime.value = L.clock(); cu.uFlash.value = L.weather.flash * (1 - 0.6 * (st.sunUp || 0));
    cu.uVignette.value = 0.22 + 0.2 * L.weather.darken; cu.uScatter.value = 0.35 * (st.sunUp > 0.5 ? 1 : 0.4);
    this.common.uInvProj.value.copy(cam.projectionMatrixInverse);
    // 1. scene -> HDR target with depth
    L._skyMesh.position.copy(cam.getWorldPosition(_v1));
    L._skyMesh.scale.setScalar(cam.far * 0.9);
    renderer.setRenderTarget(this.sceneRT); renderer.clear(); renderer.render(L.scene, cam);
    // 2. SSAO (half res)
    if (q.ao) {
      this.aoMat.uniforms.uProj.value.copy(cam.projectionMatrix);
      this.quad.material = this.aoMat; renderer.setRenderTarget(this.aoRT); this.quad.render(renderer);
      cu.tAO.value = this.aoRT.texture; cu.uAO.value = L.params.aoStrength;
    } else { cu.tAO.value = this.white; cu.uAO.value = 0; }
    // 3. god rays from the active light (sun by day, moon by night)
    const lightDir = st.lightDir;
    _v2.copy(cam.getWorldPosition(_v1)).addScaledVector(lightDir, 1000).project(cam); // NDC
    const fwd = cam.getWorldDirection(_v3);
    const facing = smooth(-0.15, 0.45, fwd.dot(lightDir));
    const raysAmt = st.rays * facing * L.params.raysStrength;
    if (q.rays && raysAmt > 0.002) {
      const ru = this.raysMat.uniforms;
      ru.uCamWorld.value.copy(cam.matrixWorld); ru.uLightDir.value.copy(lightDir);
      ru.uLightUv.value.set(_v2.x * 0.5 + 0.5, _v2.y * 0.5 + 0.5);
      ru.uPow.value = st.sunUp > 0.5 ? 60 : 160; // moon shafts are tighter
      this.quad.material = this.raysMat; renderer.setRenderTarget(this.raysRT); this.quad.render(renderer);
      cu.tRays.value = this.raysRT.texture; cu.uRays.value = raysAmt;
    } else { cu.tRays.value = this.black; cu.uRays.value = 0; }
    // 4. composite: AO, height fog + in-scatter, rays, grade
    cu.tScene.value = this.sceneRT.texture;
    this.quad.material = this.compMat;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  dispose() {
    this.sceneRT.dispose(); this.aoRT.dispose(); this.raysRT.dispose(); this.depthTex.dispose();
    this.aoMat.dispose(); this.raysMat.dispose(); this.compMat.dispose(); this.quad.dispose();
    this.white.dispose(); this.black.dispose();
  }
}
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _c1 = new THREE.Color();

// ---------------------------------------------------------------- fog helper for materials outside the post-fog (transparent water etc.)
const FOG_GLSL = /* glsl */`
uniform vec3 atmoFogColor, atmoLightDir, atmoLightColor, atmoCamPos;
uniform float atmoFogDensity, atmoFogFalloff, atmoFogBase, atmoFogStart, atmoScatter;
vec3 atmoFog(vec3 col, vec3 worldPos){
  vec3 rd = worldPos - atmoCamPos; float dist = length(rd); if (dist < 1e-4) return col;
  float fd = max(dist - atmoFogStart, 0.0), dy = rd.y;
  float h0 = exp(-atmoFogFalloff * (atmoCamPos.y - atmoFogBase));
  float k = abs(dy) > 1e-3 ? (1.0 - exp(-atmoFogFalloff * dy)) / (atmoFogFalloff * dy) : 1.0;
  float fog = clamp(1.0 - exp(-atmoFogDensity * h0 * k * fd), 0.0, 1.0);
  vec3 fc = atmoFogColor + atmoLightColor * pow(max(dot(rd / dist, atmoLightDir), 0.0), 8.0) * atmoScatter;
  return mix(col, fc, fog);
}`;
function applyFog(mat, U) {
  if (mat.userData.atmoFog) return mat;
  mat.userData.atmoFog = true;
  if (mat.isShaderMaterial) {
    Object.assign(mat.uniforms, U);
    mat.fragmentShader = FOG_GLSL + '\n' + mat.fragmentShader;
    mat.needsUpdate = true; return mat;
  }
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAtmoWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  { vec4 aw = vec4(transformed, 1.0);\n  #ifdef USE_INSTANCING\n  aw = instanceMatrix * aw;\n  #endif\n  vAtmoWorld = (modelMatrix * aw).xyz; }');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAtmoWorld;\n' + FOG_GLSL)
      .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = atmoFog(gl_FragColor.rgb, vAtmoWorld);\n#include <tonemapping_fragment>');
  };
  const pk = mat.customProgramCacheKey.bind(mat); mat.customProgramCacheKey = () => pk() + 'atmoFog';
  mat.needsUpdate = true; return mat;
}

// ---------------------------------------------------------------- public API
/**
 * createLighting(renderer, scene, camera, opts)
 * opts: { sun?: DirectionalLight to adopt as key light, sky?: bool (default true), quality?: 'low'|'med'|'high',
 *         hours?: start hour (default 16), dayLength?: seconds per 24h (default 180), playing?: bool,
 *         target?: Vector3 island centre (default 0,0.5,0), radius?: shadow half-extent (default 7),
 *         keyIntensity?: noon sun intensity (default 2.6), moonIntensity?: (default 0.5), keyframes?: custom KEYFRAMES,
 *         toneMapping?: THREE tone-mapping constant (default ACESFilmicToneMapping) }
 */
export function createLighting(renderer, scene, camera, opts = {}) {
  const o = { sky: true, quality: 'med', hours: 16, dayLength: 180, playing: false, target: new THREE.Vector3(0, 0.5, 0),
    radius: 7, keyIntensity: 2.6, moonIntensity: 0.75, keyframes: KEYFRAMES, toneMapping: THREE.ACESFilmicToneMapping, ...opts };
  const keys = prepKeys(o.keyframes);
  const saved = { toneMapping: renderer.toneMapping, exposure: renderer.toneMappingExposure, background: scene.background,
    environment: scene.environment, envI: scene.environmentIntensity, shadow: renderer.shadowMap.enabled, shadowType: renderer.shadowMap.type };
  renderer.toneMapping = o.toneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const added = [];
  const add = (obj) => { scene.add(obj); added.push(obj); return obj; };

  // key light (sun by day, moon by night: one shadow caster -> no shader recompiles at the hand-over)
  const ownsKey = !o.sun;
  const key = o.sun || add(new THREE.DirectionalLight(0xffffff, 1));
  key.castShadow = true;
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; key.shadow.radius = 4;
  Object.assign(key.shadow.camera, { left: -o.radius, right: o.radius, top: o.radius, bottom: -o.radius, near: 0.5, far: 50 });
  key.shadow.camera.updateProjectionMatrix();
  if (!key.target.parent) add(key.target);
  key.target.position.copy(o.target);
  const rim = add(new THREE.DirectionalLight(0xffffff, 0)); // sky-coloured back light, strong at golden hour
  if (!rim.target.parent) add(rim.target); rim.target.position.copy(o.target);
  const hemi = add(new THREE.HemisphereLight(0xffffff, 0x444444, 0.5));

  // sky dome
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uBel: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3() }, uSunColor: { value: new THREE.Color() }, uMoonDir: { value: new THREE.Vector3() },
      uMoonColor: { value: new THREE.Color(0.75, 0.82, 1.0) }, uStars: { value: 0 }, uTime: { value: 0 }, uDisc: { value: 1 },
      uSunVis: { value: 1 }, uMoonAmt: { value: 0 } },
  });
  const skyGeo = new THREE.SphereGeometry(1, 48, 24);
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false; skyMesh.renderOrder = -1000; skyMesh.name = 'DayNightSky';
  skyMesh.visible = o.sky;
  add(skyMesh);
  if (o.sky) scene.background = null;
  const envScene = new THREE.Scene();
  const envSky = new THREE.Mesh(skyGeo, skyMat); envSky.scale.setScalar(50); envSky.frustumCulled = false; envScene.add(envSky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null, envHours = 0, envDirty = true, envOvercast = 0, envRefreshCount = 0;

  // composer: [atmosphere (scene+AO+rays+fog+grade)] -> bloom -> output (tone map + sRGB)
  const composer = new EffectComposer(renderer);
  const weather = { overcast: 0, darken: 0, fog: 0, heat: 0, flash: 0, wet: 0, hearth: 0 };
  const L = { renderer, scene, camera, state: {}, params: { aoStrength: 0.6, raysStrength: 1, fogStrength: 1, bloomScale: 1 }, _skyMesh: skyMesh,
    weather, clock: () => clock };
  const atmo = new AtmospherePass(L);
  const cu0 = atmo.compMat.uniforms;
  const fogUniforms = { atmoFogColor: cu0.uFogColor, atmoFogDensity: cu0.uFogDensity, atmoFogFalloff: cu0.uFogFalloff, atmoFogBase: cu0.uFogBase,
    atmoFogStart: cu0.uFogStart, atmoScatter: cu0.uScatter, atmoLightDir: cu0.uLightDir, atmoLightColor: cu0.uLightColor, atmoCamPos: cu0.uCamPos };
  const size = renderer.getSize(new THREE.Vector2());
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.25, 0.5, 1.0);
  const output = new OutputPass();
  composer.addPass(atmo); composer.addPass(bloom); composer.addPass(output);

  // emissive (cottage windows / lanterns) + optional warm window light, filled by attachModel()
  const glowMats = []; let windowLight = null;

  let hours = ((o.hours % 24) + 24) % 24, playing = o.playing, dayLength = o.dayLength, clock = 0, qName = null;
  const st = L.state;
  st.lightDir = new THREE.Vector3(); st.lightColor = new THREE.Color(); st.sunDir = new THREE.Vector3(); st.moonDir = new THREE.Vector3();

  let celOverride = null; // { sunDir: Vector3, moonDir: Vector3, moonLight: 0..1 } from real astronomy
  function celestial(h) {
    if (celOverride) { st.sunDir.copy(celOverride.sunDir); st.moonDir.copy(celOverride.moonDir); return; }
    const th = (h / 24 - 0.25) * Math.PI * 2;              // 0 at 6h, PI/2 at noon, PI at 18h
    st.sunDir.set(-Math.cos(th), Math.sin(th) * 1.7, -2.2).normalize();   // rises left-back, sets right-back (key from the right, like the original) and stays near the home view so shafts show
    st.moonDir.set(Math.cos(th) * 0.8, -Math.sin(th) * 1.4, -1.5).normalize(); // opposite, slightly different plane
  }

  function apply() {
    celestial(hours);
    sampleKeys(keys, hours, st);
    const sunY = st.sunDir.y, moonY = st.moonDir.y;
    st.sunUp = smooth(-0.06, 0.12, sunY);
    const sunI = o.keyIntensity * smooth(-0.02, 0.3, sunY) * (0.55 + 0.45 * smooth(0.1, 0.6, sunY));
    const moonPhase = celOverride && celOverride.moonLight != null ? 0.25 + 0.75 * celOverride.moonLight : 1;
    const moonI = o.moonIntensity * moonPhase * smooth(0.0, 0.25, moonY) * (1 - st.sunUp);
    const useSun = sunY > -0.04;
    st.lightDir.copy(useSun ? st.sunDir : st.moonDir);
    st.lightColor.copy(st.sun);
    key.position.copy(o.target).addScaledVector(st.lightDir, 20);
    key.color.copy(st.sun); key.intensity = useSun ? sunI : moonI;
    rim.position.set(o.target.x + st.lightDir.x * 20, o.target.y + 6, o.target.z - 20); // behind the island, light's side
    rim.color.copy(st.hor).lerp(st.sun, 0.5); rim.intensity = st.rim;
    hemi.color.copy(st.hs); hemi.groundColor.copy(st.hg); hemi.intensity = st.hemi;
    // ---- weather layer (driven by weatherFx through setWeatherMods)
    const W = weather, oc = W.overcast;
    if (oc > 0 || W.fog > 0 || W.darken > 0 || W.heat > 0) {
      const grey = (c, k, dark) => { const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722; c.lerp(_c1.setRGB(l, l, l * 1.06), k).multiplyScalar(1 - dark); };
      key.intensity *= 1 - 0.85 * oc; rim.intensity *= 1 - 0.75 * oc;
      grey(st.zen, 0.75 * oc, 0.6 * W.darken); grey(st.hor, 0.65 * oc, 0.5 * W.darken); grey(st.bel, 0.6 * oc, 0.5 * W.darken);
      grey(st.fog, 0.6 * oc, 0.5 * W.darken); grey(hemi.color, 0.6 * oc, 0.25 * W.darken); grey(hemi.groundColor, 0.4 * oc, 0.2 * W.darken);
      { const fl = 0.85 * (0.12 + 0.88 * st.sunUp); st.fog.lerp(_c1.setRGB(fl, fl, fl * 1.04), W.fog * 0.6); }
      st.fogD += oc * 0.012 + W.fog * 0.35;
      st.sat *= 1 - 0.35 * oc; st.stars *= 1 - oc; st.rays *= 1 - 0.85 * oc;
      st.exp *= 1 - 0.3 * W.darken; st.env *= 1 - 0.25 * oc;
      if (W.heat > 0) { st.tint.x *= 1 + 0.08 * W.heat; st.tint.z *= 1 - 0.1 * W.heat; st.fog.lerp(_c1.set(1.0, 0.85, 0.68), 0.4 * W.heat); st.fogD += 0.04 * W.heat; }
    }
    if (W.flash > 0) { const fk = W.flash * (1 - 0.6 * st.sunUp); hemi.intensity += 1.5 * fk; st.exp *= 1 + 0.35 * fk; }
    renderer.toneMappingExposure = st.exp;
    scene.environmentIntensity = st.env;
    const su = skyMat.uniforms;
    su.uZen.value.copy(st.zen); su.uHor.value.copy(st.hor); su.uBel.value.copy(st.bel);
    su.uSunDir.value.copy(st.sunDir);
    if (useSun) su.uSunColor.value.copy(st.sun); else su.uSunColor.value.set(0, 0, 0);
    su.uSunVis.value = smooth(-0.2, 0.05, sunY) * (1 - 0.9 * weather.overcast);
    su.uMoonDir.value.copy(st.moonDir); su.uMoonAmt.value = (1 - st.sunUp) * smooth(-0.1, 0.1, moonY) * (1 - 0.85 * weather.overcast);
    su.uStars.value = st.stars;
    bloom.strength = st.bloom * L.params.bloomScale; bloom.threshold = st.thr;
    for (const g of glowMats) g.mat.emissiveIntensity = g.base * (1 + 3.0 * st.glow + 1.4 * (W.hearth || 0));
    if (windowLight) windowLight.intensity = 6 * st.glow + 2.2 * (W.hearth || 0);
    // environment (sky -> PMREM) refresh, throttled
    // dh = circular distance (0..12 h) between now and the last refresh, so midnight wraparound and big setTimeOfDay jumps both count.
    // (Before Dec 1 this tested `12 - dh >= step`, which was true almost always -> a PMREM rebuild every frame.)
    const step = QUALITY[qName].envStep;
    const dh = Math.abs((((hours - envHours) % 24) + 36) % 24 - 12);
    const dW = Math.abs(weather.overcast - envOvercast);           // sky greys with weather -> refresh the env too
    if (o.sky && (envDirty || envRT === null || dh >= step || dW >= 0.08)) refreshEnv();
  }

  function refreshEnv() {
    skyMat.uniforms.uDisc.value = 0.15; // keep the HDR disc out of the env so reflections stay soft
    const rt = pmrem.fromScene(envScene, 0.02, 0.1, 100);
    skyMat.uniforms.uDisc.value = 1;
    scene.environment = rt.texture;
    if (envRT && envRT !== rt) envRT.dispose();                     // no leak: only the live env target survives
    envRT = rt; envHours = hours; envOvercast = weather.overcast; envDirty = false; envRefreshCount++;
  }

  function setQuality(name) {
    if (!QUALITY[name]) throw new Error('quality must be low|med|high');
    qName = name; const q = QUALITY[name];
    if (key.shadow.mapSize.x !== q.shadow) {
      key.shadow.mapSize.set(q.shadow, q.shadow);
      if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
    }
    atmo.setQuality(q);
    envDirty = true;
  }

  const api = {
    composer, passes: { atmosphere: atmo, bloom, output }, keyLight: key, rimLight: rim, hemiLight: hemi, sky: skyMesh,
    state: st, params: L.params, QUALITY,
    /** advance the cycle (if playing) and push all time-driven values; call once per frame */
    update(dt = 0) {
      clock += dt; skyMat.uniforms.uTime.value = clock;
      if (playing && dayLength > 0) hours = (hours + dt * 24 / dayLength) % 24;
      apply();
    },
    /** 0..1 = fraction of the day (0 = midnight, 0.5 = noon); values > 1 are hours (0..24) */
    setTimeOfDay(t) { api.setHours(t <= 1 ? t * 24 : t); },
    setHours(h) { hours = ((h % 24) + 24) % 24; apply(); },
    getHours() { return hours; },
    getTimeOfDay() { return hours / 24; },
    setPlaying(p) { playing = !!p; }, isPlaying() { return playing; },
    setDayLength(sec) { dayLength = sec; }, getDayLength() { return dayLength; },
    setQuality, getQuality() { return qName; },
    /** number of sky->env (PMREM) rebuilds so far – for perf tests */
    getEnvRefreshCount() { return envRefreshCount; },
    /** force an env rebuild on the next update (e.g. after changing keyframes) */
    invalidateEnv() { envDirty = true; },
    /** live uniform objects of the atmosphere fog (same objects the post pass uses; values refresh every frame) */
    fogUniforms,
    /** GLSL: vec3 atmoFog(vec3 col, vec3 worldPos) – same height fog + light in-scatter as the post pass */
    fogGLSL: FOG_GLSL,
    /**
     * applyFogTo(material): make a material that is NOT fogged by the post pass (transparent / depthWrite:false, e.g. SPH water)
     * pick up the atmosphere fog. ShaderMaterial: uniforms merged + atmoFog() prepended (call it yourself, or define
     * ATMO_FOG_AUTO and write gl_FragColor before the end). Built-in materials: injected before tonemapping_fragment.
     * Don't use it on opaque depth-writing materials – the post pass already fogs those (it would double).
     */
    applyFogTo(material) { return applyFog(material, fogUniforms); },
    /** weather layer: { overcast, darken, fog, heat, flash } each 0..1 (weatherFx drives this) */
    weather, setWeatherMods(m) { Object.assign(weather, m); },
    /** real astronomy: sunDir/moonDir world-space unit vectors (see weather/sunCalc.js toSceneDir), moonLight = illuminated fraction; null = stylized orbit */
    setCelestial(c) { celOverride = c; apply(); },
    setSize(w, h) { composer.setSize(w, h); },
    /** render the whole lit frame (scene + post) to the screen */
    render() { composer.render(); },
    /**
     * attachModel(root): shadow flags by name (clouds/lanterns/birds don't cast), night glow for emissive materials
     * (B_House windows, B_LanternMesh – any material with an emissiveMap or name matching /window|lantern|lamp/i),
     * and one warm point light at the cottage if a mesh named /House/ exists.
     * The window light is parented under `windowLightParent`: default = `root` (so it moves with the model);
     * 'houseParent' = the House mesh's parent (follows a spinning sub-node such as 'Island'); 'scene' = old behaviour;
     * or any Object3D.
     */
    attachModel(root, { shadows = true, windowGlow = true, windowLightParent = root } = {}) {
      root.updateMatrixWorld(true);
      root.traverse((m) => {
        if (!m.isMesh) return;
        const nm = m.name + ' ' + (m.parent ? m.parent.name : '');
        if (shadows) {
          const isCloud = /Cloud_/.test(nm), isSky = /Lantern_|Bird_/.test(nm);
          m.castShadow = !isCloud && !isSky; m.receiveShadow = !isSky;
        }
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
          if (!mat || !('emissiveIntensity' in mat)) continue;
          if ((mat.emissiveMap || /window|lantern|lamp/i.test(mat.name)) && !glowMats.some(g => g.mat === mat))
            glowMats.push({ mat, base: mat.emissiveIntensity });
        }
        if (windowGlow && !windowLight && /^House$/.test(m.name)) {
          const box = new THREE.Box3().setFromObject(m); const c = box.getCenter(new THREE.Vector3()); const s = box.getSize(new THREE.Vector3());
          windowLight = new THREE.PointLight(0xffb36b, 0, Math.max(s.x, s.z) * 2.5, 2);
          windowLight.position.set(c.x, box.min.y + s.y * 0.4, box.max.z + s.z * 0.15); // world pos, just in front of the cottage
          windowLight.name = 'DayNightWindowLight';
          const par = windowLightParent === 'scene' ? scene : windowLightParent === 'houseParent' ? (m.parent || root) : (windowLightParent || root);
          par.updateMatrixWorld(true); par.worldToLocal(windowLight.position); par.add(windowLight);
        }
      });
      apply();
      return { glowMaterials: glowMats.length, windowLight: !!windowLight };
    },
    dispose() {
      composer.passes.forEach(p => p.dispose && p.dispose());
      composer.renderTarget1.dispose(); composer.renderTarget2.dispose();
      for (const obj of added) { if (obj !== key || ownsKey) scene.remove(obj); }
      for (const g of glowMats) g.mat.emissiveIntensity = g.base;
      if (windowLight) { windowLight.removeFromParent(); windowLight.dispose(); windowLight = null; }
      skyGeo.dispose(); skyMat.dispose(); pmrem.dispose(); if (envRT) envRT.dispose();
      if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
      renderer.toneMapping = saved.toneMapping; renderer.toneMappingExposure = saved.exposure;
      renderer.shadowMap.enabled = saved.shadow; renderer.shadowMap.type = saved.shadowType;
      scene.background = saved.background; scene.environment = saved.environment; scene.environmentIntensity = saved.envI;
    },
  };
  setQuality(o.quality);
  composer.setSize(size.x, size.y);
  apply();
  return api;
}

// ---------------------------------------------------------------- "Nanite" note / helper
// 212k triangles is cheap for WebGL2 (one draw per mesh, ~110 meshes). Frustum culling is on by default in three.js.
// If many islands are ever instanced, wrap each in THREE.LOD with a decimated copy; not needed for one island.
export function sceneStats(root) {
  let tris = 0, meshes = 0;
  root.traverse(m => { if (m.isMesh) { meshes++; tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; } });
  return { meshes, tris: Math.round(tris) };
}

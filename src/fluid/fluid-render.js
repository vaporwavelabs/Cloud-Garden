// Screen-space fluid surface rendering for the particle fluid (depth splats -> bilateral blur -> normals -> shading).
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const SPRITE_VS = /* glsl */`
  uniform float uRadius; uniform float uPointScale;
  attribute float aFoam; attribute float aLife; attribute float aSpeed;
  varying vec3 vView; varying float vR; varying float vFoam;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vR = uRadius * mix(0.35, 1.0, aLife) * (1.0 - 0.3 * aFoam) * (1.0 + min(aSpeed * 0.09, 0.6));   // stretch-fill: fast thin streams get fatter splats
    vView = mv.xyz; vFoam = aFoam;
    gl_Position = projectionMatrix * mv;
    gl_PointSize = max(1.0, 2.0 * vR * uPointScale / -mv.z);
  }`;
const SCENE_DEPTH = /* glsl */`
  uniform sampler2D tSceneDepth; uniform vec2 uRes; uniform float uNear; uniform float uFar;
  float sceneViewZ(vec2 uv) { float d = texture2D(tSceneDepth, uv).x; float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }`;
const DEPTH_FS = /* glsl */`
  ${SCENE_DEPTH}
  uniform mat4 uProj;
  varying vec3 vView; varying float vR; varying float vFoam;
  void main() {
    vec2 c = gl_PointCoord * 2.0 - 1.0; float r2 = dot(c, c); if (r2 > 1.0) discard;
    float nz = sqrt(1.0 - r2);
    vec3 p = vView + vec3(c.x, -c.y, nz) * vR;
    float dist = -p.z;
    if (dist > sceneViewZ(gl_FragCoord.xy / uRes) + 0.01) discard;
    vec4 clip = uProj * vec4(p, 1.0); gl_FragDepth = clip.z / clip.w * 0.5 + 0.5;
    gl_FragColor = vec4(dist, vFoam, 0.0, 1.0);
  }`;
const THICK_FS = /* glsl */`
  ${SCENE_DEPTH}
  varying vec3 vView; varying float vR; varying float vFoam;
  void main() {
    vec2 c = gl_PointCoord * 2.0 - 1.0; float r2 = dot(c, c); if (r2 > 1.0) discard;
    float nz = sqrt(1.0 - r2);
    if (-vView.z - nz * vR > sceneViewZ(gl_FragCoord.xy / uRes) + 0.01) discard;
    float t = 2.0 * nz * vR;
    gl_FragColor = vec4(t, t * vFoam, 0.0, 1.0);
  }`;
const QUAD_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const BLUR_FS = /* glsl */`
  uniform sampler2D tDepth; uniform vec2 uDir; uniform float uWorldR; uniform float uPointScale;
  varying vec2 vUv;
  void main() {
    vec4 c0 = texture2D(tDepth, vUv); float d0 = c0.r;
    if (d0 <= 0.0) { gl_FragColor = c0; return; }
    // filter radius scales with projected particle size
    float rad = clamp(uWorldR * uPointScale / d0 * 2.2, 3.0, 14.0);
    float sum = 0.0, wsum = 0.0, fsum = 0.0; float sig = rad * 0.5; float rs = uWorldR * 1.5;
    for (int i = -14; i <= 14; i++) { float fi = float(i); if (abs(fi) > rad) continue;
      vec4 s = texture2D(tDepth, vUv + uDir * fi); float d = s.r; if (d <= 0.0) continue;
      float w = exp(-fi * fi / (2.0 * sig * sig)); float dz = (d - d0) / rs; w *= exp(-dz * dz);
      sum += d * w; fsum += s.g * w; wsum += w; }
    gl_FragColor = vec4(sum / wsum, fsum / wsum, 0.0, 1.0);
  }`;
const COMP_FS = /* glsl */`
  uniform sampler2D tScene; uniform sampler2D tDepth; uniform sampler2D tThick; uniform vec2 uTexel; uniform vec2 uTan;
  uniform vec3 uTint; uniform vec3 uDeep; uniform float uLight; uniform vec3 uSkyTop; uniform vec3 uSkyHor; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uOpacity;
  uniform mat4 uViewInv;
  varying vec2 vUv;
  vec3 viewPos(vec2 uv, float d) { return vec3((uv * 2.0 - 1.0) * uTan, -1.0) * d; }
  void main() {
    vec4 scene = texture2D(tScene, vUv);
    float d = texture2D(tDepth, vUv).r;
    vec2 th = texture2D(tThick, vUv).rg;
    if (d <= 0.0 || th.r <= 0.0) { gl_FragColor = scene; return; }
    vec3 P = viewPos(vUv, d);
    float dxp = texture2D(tDepth, vUv + vec2(uTexel.x, 0.0)).r, dxn = texture2D(tDepth, vUv - vec2(uTexel.x, 0.0)).r;
    float dyp = texture2D(tDepth, vUv + vec2(0.0, uTexel.y)).r, dyn = texture2D(tDepth, vUv - vec2(0.0, uTexel.y)).r;
    vec3 ddx = dxp > 0.0 ? viewPos(vUv + vec2(uTexel.x, 0.0), dxp) - P : vec3(0.0);
    vec3 ddx2 = dxn > 0.0 ? P - viewPos(vUv - vec2(uTexel.x, 0.0), dxn) : vec3(0.0);
    if (dxp <= 0.0 || (dxn > 0.0 && abs(ddx2.z) < abs(ddx.z))) ddx = ddx2;
    vec3 ddy = dyp > 0.0 ? viewPos(vUv + vec2(0.0, uTexel.y), dyp) - P : vec3(0.0);
    vec3 ddy2 = dyn > 0.0 ? P - viewPos(vUv - vec2(0.0, uTexel.y), dyn) : vec3(0.0);
    if (dyp <= 0.0 || (dyn > 0.0 && abs(ddy2.z) < abs(ddy.z))) ddy = ddy2;
    vec3 N = normalize(cross(ddx, ddy)); if (length(cross(ddx, ddy)) < 1e-9) N = vec3(0.0, 0.0, 1.0);
    vec3 V = normalize(-P);
    float t = th.r; float foam = clamp(th.g / max(t, 1e-4), 0.0, 1.0);
    // refraction of what's behind + absorption tint
    vec2 ruv = vUv + N.xy * 0.02 * min(t * 6.0, 1.0);
    vec3 behind = texture2D(tScene, ruv).rgb;
    float absorb = 1.0 - exp(-t * 9.0);
    vec3 body = mix(behind * uTint, uDeep * uLight, absorb * 0.75);
    // soft clay-ish lighting: wrap diffuse + fresnel sky reflection + sun glint
    vec3 Nw = normalize((uViewInv * vec4(N, 0.0)).xyz);
    float wrap = clamp(dot(N, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
    vec3 sky = mix(uSkyHor, uSkyTop, clamp(Nw.y * 0.5 + 0.5, 0.0, 1.0));
    float F = 0.04 + 0.96 * pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
    vec3 col = mix(body, sky, F * 0.8) + body * wrap * 0.18;
    vec3 H = normalize(uSunDir + V); col += uSunCol * pow(max(dot(N, H), 0.0), 90.0) * 0.9;
    col = mix(col, vec3(0.96, 0.97, 1.0) * (0.8 + 0.25 * wrap) * uLight, foam * 0.85);
  #ifdef ATMO_FOG
    col = atmoFog(col, (uViewInv * vec4(P, 1.0)).xyz);   // same height fog as lighting's post pass (the water isn't in sceneRT)
  #endif
    float cover = smoothstep(0.0, 0.04, t) * uOpacity;
    gl_FragColor = vec4(mix(scene.rgb, col, cover), scene.a);
  }`;

export class FluidRenderer {
  constructor(maxParticles, radius) {
    this.max = maxParticles; this.radius = radius;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(maxParticles * 3); this.foam = new Float32Array(maxParticles); this.life = new Float32Array(maxParticles); this.speed = new Float32Array(maxParticles);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aFoam', new THREE.BufferAttribute(this.foam, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aLife', new THREE.BufferAttribute(this.life, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSpeed', new THREE.BufferAttribute(this.speed, 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4); this.geometry = g;
    const common = { uRadius: { value: radius }, uPointScale: { value: 1 }, tSceneDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.05 }, uFar: { value: 400 }, uProj: { value: new THREE.Matrix4() } };
    this.depthMat = new THREE.ShaderMaterial({ uniforms: common, vertexShader: SPRITE_VS, fragmentShader: DEPTH_FS, depthTest: true, depthWrite: true });
    this.thickMat = new THREE.ShaderMaterial({ uniforms: common, vertexShader: SPRITE_VS, fragmentShader: THICK_FS, depthTest: false, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.common = common;
    this.points = new THREE.Points(g, this.depthMat); this.points.frustumCulled = false;
    this.pscene = new THREE.Scene(); this.pscene.add(this.points);
    this.count = 0;
  }
  update(sim) {   // copy live particles into the draw buffer
    let n = 0; const { pos, foam, life, speed } = this;
    for (let i = 0; i < sim.max; i++) { if (!sim.state[i]) continue; pos[n * 3] = sim.px[i]; pos[n * 3 + 1] = sim.py[i]; pos[n * 3 + 2] = sim.pz[i]; foam[n] = sim.foam[i]; life[n] = sim.life[i]; speed[n] = Math.hypot(sim.vx[i], sim.vy[i], sim.vz[i]); n++; }
    this.count = n; this.geometry.setDrawRange(0, n);
    for (const k of ['position', 'aFoam', 'aLife', 'aSpeed']) { const a = this.geometry.attributes[k]; a.needsUpdate = true; a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); }
  }
}

export class FluidPass extends Pass {
  constructor(fr, camera, opts = {}) {
    super(); this.fr = fr; this.camera = camera; this.depthSource = opts.depthSource || null; this.scale = opts.scale ?? 0.5; this.needsSwap = true; this.enabledFluid = true;
    const rtOpts = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.rtDepth = new THREE.WebGLRenderTarget(1, 1, { ...rtOpts, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.rtThick = new THREE.WebGLRenderTarget(1, 1, rtOpts);
    this.rtBlurA = new THREE.WebGLRenderTarget(1, 1, rtOpts);
    this.rtBlurB = new THREE.WebGLRenderTarget(1, 1, { ...rtOpts, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.blurMat = new THREE.ShaderMaterial({ uniforms: { tDepth: { value: null }, uDir: { value: new THREE.Vector2() }, uWorldR: { value: fr.radius }, uPointScale: { value: 1 } }, vertexShader: QUAD_VS, fragmentShader: BLUR_FS, depthTest: false, depthWrite: false });
    const lin = (r, g, b) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
    this.compMat = new THREE.ShaderMaterial({ uniforms: {
        tScene: { value: null }, tDepth: { value: null }, tThick: { value: null }, uTexel: { value: new THREE.Vector2() }, uTan: { value: new THREE.Vector2() },
        uTint: { value: lin(196, 220, 248) }, uDeep: { value: lin(140, 178, 228) }, uSkyTop: { value: lin(214, 196, 232) }, uSkyHor: { value: lin(252, 226, 214) },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: lin(255, 240, 220) }, uOpacity: { value: 1 }, uLight: { value: 1 }, uViewInv: { value: new THREE.Matrix4() } },
      vertexShader: QUAD_VS, fragmentShader: COMP_FS, depthTest: false, depthWrite: false });
    this.quad = new FullScreenQuad(null); this.sunWorld = new THREE.Vector3(0.85, 0.42, -0.25).normalize();
    this.w = 1; this.h = 1;
  }
  setSize(w, h) { this.w = w; this.h = h; const sw = Math.max(1, Math.round(w * this.scale)), sh = Math.max(1, Math.round(h * this.scale));
    for (const rt of [this.rtDepth, this.rtThick, this.rtBlurA, this.rtBlurB]) rt.setSize(sw, sh); }
  setScale(s) { this.scale = s; this.setSize(this.w, this.h); }
  /** fog the water surface with lighting/dayNight.js's atmosphere fog (lighting.applyFogTo on the composite ShaderMaterial) */
  useAtmosphereFog(lighting) { if (!lighting || !lighting.applyFogTo) return false; lighting.applyFogTo(this.compMat); this.compMat.defines = { ...(this.compMat.defines || {}), ATMO_FOG: '' }; this.compMat.needsUpdate = true; return true; }
  render(renderer, writeBuffer, readBuffer) {
    const fr = this.fr, cam = this.camera;
    const copyThrough = () => { this.compMat.uniforms.tScene.value = readBuffer.texture; this.compMat.uniforms.tDepth.value = null;
      this.quad.material = this.compMat; this.compMat.uniforms.uOpacity.value = 0; this.compMat.uniforms.tDepth.value = this.rtBlurB.texture; };
    const sw = this.rtDepth.width, sh = this.rtDepth.height;
    const ps = cam.projectionMatrix.elements[5] * sh * 0.5;
    const c = fr.common; c.uPointScale.value = ps; c.tSceneDepth.value = this.depthSource ? this.depthSource() : readBuffer.depthTexture; c.uRes.value.set(sw, sh); c.uNear.value = cam.near; c.uFar.value = cam.far; c.uProj.value.copy(cam.projectionMatrix);
    const oldClear = renderer.getClearColor(new THREE.Color()), oldAlpha = renderer.getClearAlpha(), oldAuto = renderer.autoClear;
    renderer.setClearColor(0x000000, 0); renderer.autoClear = true;
    const has = this.enabledFluid && fr.count > 0;
    if (has) {
      fr.points.material = fr.depthMat; renderer.setRenderTarget(this.rtDepth); renderer.render(fr.pscene, cam);
      fr.points.material = fr.thickMat; renderer.setRenderTarget(this.rtThick); renderer.render(fr.pscene, cam);
      // bilateral blur (H then V), twice for smoother clay-like surfaces
      this.quad.material = this.blurMat; const bu = this.blurMat.uniforms; bu.uPointScale.value = ps;
      let src = this.rtDepth.texture;
      for (let it = 0; it < 3; it++) {
        bu.tDepth.value = src; bu.uDir.value.set(1 / sw, 0); renderer.setRenderTarget(this.rtBlurA); this.quad.render(renderer);
        bu.tDepth.value = this.rtBlurA.texture; bu.uDir.value.set(0, 1 / sh); renderer.setRenderTarget(this.rtBlurB); this.quad.render(renderer);
        src = this.rtBlurB.texture;
      }
    }
    renderer.setClearColor(oldClear, oldAlpha); renderer.autoClear = oldAuto;
    const u = this.compMat.uniforms; u.tScene.value = readBuffer.texture; u.tDepth.value = this.rtBlurB.texture; u.tThick.value = this.rtThick.texture;
    u.uTexel.value.set(1.6 / sw, 1.6 / sh); const tanY = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)); u.uTan.value.set(tanY * cam.aspect, tanY);
    u.uSunDir.value.copy(this.sunWorld).transformDirection(cam.matrixWorldInverse); u.uViewInv.value.copy(cam.matrixWorld); u.uOpacity.value = has ? 1 : 0;
    this.quad.material = this.compMat;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.quad.render(renderer);
  }
  dispose() { for (const rt of [this.rtDepth, this.rtThick, this.rtBlurA, this.rtBlurB]) rt.dispose(); this.quad.dispose(); }
}

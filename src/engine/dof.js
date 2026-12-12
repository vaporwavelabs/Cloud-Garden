// Depth of field for close views: the reference renders are soft beyond (and before) the focus, like a tilt-shift photo.
// One full-screen pass after the atmosphere pass, reading its depth texture: a 24-tap golden-angle disc blur whose
// radius grows with distance from the focus plane. Focus follows the orbit target (or the Sprout in POV).
import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const DofShader = {
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uFocus: { value: 10 }, uDepthK: { value: 0.9 },
    uMaxR: { value: 6 }, uRes: { value: new THREE.Vector2(1, 1) }, uAmount: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse, tDepth; uniform mat4 uInvProj; uniform float uFocus, uDepthK, uMaxR, uAmount; uniform vec2 uRes; varying vec2 vUv;
    float viewZ(vec2 uv){ float d = texture2D(tDepth, uv).x; if (d >= 0.99999) return 1e4; vec4 v = uInvProj * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return -v.z / v.w; }
    float coc(vec2 uv){ float z = viewZ(uv); float rel = abs(z - uFocus) / uFocus; return clamp((rel - 0.3) / uDepthK, 0.0, 1.0) * uMaxR * uAmount; }
    void main(){
      float c0 = coc(vUv); vec4 base = texture2D(tDiffuse, vUv);
      if (c0 < 0.4) { gl_FragColor = base; return; }
      vec3 acc = base.rgb; float wsum = 1.0;
      for (int i = 1; i < 24; i++) { float fi = float(i); float r = sqrt(fi / 24.0) * c0; float a = fi * 2.39996;
        vec2 o = vec2(cos(a), sin(a)) * r / uRes; float cs = coc(vUv + o);
        float w = cs >= r * 0.6 ? 1.0 : 0.15;   // a sharp neighbour does not smear over a blurred pixel
        acc += texture2D(tDiffuse, vUv + o).rgb * w; wsum += w; }
      gl_FragColor = vec4(acc / wsum, base.a); }`,
};

export function createDof(lighting, renderer, camera, { maxR = 6 } = {}) {
  const pass = new ShaderPass(DofShader); pass.uniforms.tDepth.value = lighting.passes.atmosphere.depthTex; pass.uniforms.uMaxR.value = maxR;
  const list = lighting.composer.passes, at = list.indexOf(lighting.passes.atmosphere); lighting.composer.insertPass(pass, at + 1);
  const v = new THREE.Vector3(), sz = new THREE.Vector2();
  return { pass,
    /** focus: world point to keep sharp; amount 0..1 */
    update(focus, amount = 1) { pass.uniforms.uInvProj.value.copy(camera.projectionMatrixInverse); renderer.getDrawingBufferSize(sz); pass.uniforms.uRes.value.copy(sz);
      v.copy(focus).applyMatrix4(camera.matrixWorldInverse); pass.uniforms.uFocus.value = Math.max(0.5, -v.z); pass.uniforms.uAmount.value = amount; pass.enabled = amount > 0.01; } };
}

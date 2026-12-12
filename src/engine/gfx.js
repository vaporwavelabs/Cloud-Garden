// Cloud Garden graphics engine: one place that manages textures and rendering for every island level and device.
//
//  - Device profile: GPU limits, memory, screen and touch decide a tier (low / mid / high) and a first-run quality.
//  - Texture manager: every texture in a loaded model is registered with a role (ground, bark, foliage, water, ...),
//    gets the right colour space, wrapping, filtering and anisotropy for the current quality, is shrunk to fit the
//    device's texture budget, and is uploaded to the GPU before the first frame (no hitch when it first comes into view).
//  - Level looks: per-level material tuning (Level 2's pond water, foliage and bark), so the game code stays generic.
//  - Adaptive resolution: watches the frame rate and lowers or restores the render scale smoothly, within the quality's range.
//  - Stats: texture count and estimated GPU memory for the debug panel (window.__gfx.report()).
import * as THREE from 'three';

const TIERS = {
  //       max texture side, anisotropy, render scale range (x device pixel ratio cap), target fps
  low:  { maxTex: 1024, aniso: 2, scaleMin: 0.75, scaleMax: 1.0, fps: 28 },
  mid:  { maxTex: 2048, aniso: 4, scaleMin: 0.7, scaleMax: 1.0, fps: 40 },
  high: { maxTex: 4096, aniso: 8, scaleMin: 0.8, scaleMax: 1.0, fps: 50 },
};

// texture roles from mesh / material names (glTF names from the island models)
const ROLE_RULES = [
  [/pond|water|waterfall/i, 'water'],
  [/foliage|canopy|pine|leaves|bush|flower|petal/i, 'foliage'],
  [/trunk|redwood|log|bark|dock|fence/i, 'wood'],
  [/grass|stone|base|path|dirt/i, 'ground'],
  [/cloud/i, 'cloud'],
  [/house|roof|smoke|lantern/i, 'prop'],
];
const roleOf = (name) => { for (const [re, r] of ROLE_RULES) if (re.test(name || '')) return r; return 'misc'; };

export function profileDevice(renderer) {
  const gl = renderer.getContext(), caps = renderer.capabilities;
  let gpu = '';
  try { const ext = gl.getExtension('WEBGL_debug_renderer_info'); if (ext) gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || ''); } catch (e) {}
  const mem = navigator.deviceMemory || 0, cores = navigator.hardwareConcurrency || 0;
  const touch = matchMedia('(pointer: coarse)').matches, dpr = devicePixelRatio || 1;
  const soft = /swiftshader|llvmpipe|software|basic render/i.test(gpu);
  const weakGpu = /mali-[gt]?[0-7]\d|adreno \(tm\) [3-5]\d\d|powervr|intel\(r\) (hd|uhd) graphics [2-6]\d{2}\b/i.test(gpu);
  let score = 0;
  if (caps.maxTextureSize >= 8192) score++; if (caps.maxTextureSize >= 16384) score++;
  if (mem >= 6 || (!mem && !touch)) score++; if (cores >= 6) score++;
  if (!touch) score++;
  if (soft) score = -9; else if (weakGpu) score -= 2;
  if (mem && mem <= 2) score -= 2;
  const tier = score >= 4 ? 'high' : score >= 2 ? 'mid' : 'low';
  return { tier, gpu: gpu.slice(0, 120), soft, mem, cores, touch, dpr, maxTextureSize: caps.maxTextureSize, maxAniso: caps.getMaxAnisotropy(), webgl2: caps.isWebGL2 !== false };
}

export function createGfx(renderer, { getQuality = () => 'high', getPixelCap = () => 2, onScale = null } = {}) {
  const device = profileDevice(renderer);
  const T = TIERS[device.tier];
  const textures = new Map();   // texture -> { role, owners:Set<string>, w, h, shrunk }
  let scale = 1, slowT = 0, fastT = 0, adaptive = true, uploaded = 0;

  const isLow = () => getQuality() === 'low';
  const anisoFor = (role) => { if (isLow()) return 1; const a = role === 'ground' || role === 'wood' ? T.aniso : Math.min(4, T.aniso); return Math.min(a, device.maxAniso); };
  const maxSideFor = () => (isLow() ? Math.min(1024, T.maxTex) : T.maxTex);

  function shrink(tex, max) {   // redraw an oversized image smaller (keeps the GPU budget on small devices)
    const img = tex.image; if (!img || !img.width || !img.height) return false;
    const big = Math.max(img.width, img.height); if (big <= max) return false;
    const k = max / big, w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
    try {
      const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
      const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h);
      if (img.close) try { img.close(); } catch (e) {}
      tex.image = c; tex.needsUpdate = true; return true;
    } catch (e) { return false; }
  }

  function tune(tex, info) {
    tex.anisotropy = anisoFor(info.role);
    if (info.role === 'water' || info.role === 'ground' || info.role === 'wood') { tex.wrapS = tex.wrapT = info.role === 'water' ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping; }
    if (tex.minFilter === THREE.LinearFilter || tex.minFilter === THREE.NearestFilter) tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true; tex.needsUpdate = true;
  }

  const MAP_SLOTS = ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap', 'bumpMap'];
  // only image textures from loaded models: canvas, data, video and render-target textures are owned by their own modules
  const managed = (t) => !!(t && t.isTexture && !t.isCanvasTexture && !t.isDataTexture && !t.isVideoTexture && !t.isCompressedTexture && !t.isRenderTargetTexture && !t.isFramebufferTexture
    && t.image && t.image.width && (typeof ImageBitmap !== 'undefined' && t.image instanceof ImageBitmap || typeof HTMLImageElement !== 'undefined' && t.image instanceof HTMLImageElement));
  /** register every texture under root, tune it for this device + quality, and upload it now */
  function adopt(root, { level = 1 } = {}) {
    const fresh = [];
    root.traverse((o) => {
      if (!o.isMesh) return; const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) { if (!m) continue;
        for (const slot of MAP_SLOTS) { const t = m[slot]; if (!managed(t)) continue;
          let info = textures.get(t);
          if (!info) { info = { role: roleOf(o.name + ' ' + (m.name || '')), owners: new Set(), shrunk: false }; textures.set(t, info); fresh.push(t); }
          info.owners.add(o.name);
          if (slot === 'map' || slot === 'emissiveMap') t.colorSpace = THREE.SRGBColorSpace;
        } }
    });
    const max = maxSideFor();
    for (const t of fresh) { const info = textures.get(t); info.shrunk = shrink(t, max); const im = t.image || {}; info.w = im.width || 0; info.h = im.height || 0; tune(t, info); }
    lookForLevel(root, level);
    for (const t of fresh) { try { renderer.initTexture(t); uploaded++; } catch (e) {} }   // upload now, not on first view
    return fresh.length;
  }

  /** per-level material looks (kept out of the game code) */
  function lookForLevel(root, level) {
    if (level !== 2) return;
    root.traverse((o) => {
      if (!o.isMesh || !o.material) return; const m = o.material;
      if (/Pond_Water/.test(o.name)) { o.material = m.clone(); Object.assign(o.material, { transparent: true, opacity: 0.9, roughness: 0.12, metalness: 0.05 }); o.renderOrder = 1; o.material.depthWrite = false; }
      else if (/Redwood_Foliage|Pines/.test(o.name)) { m.roughness = Math.max(m.roughness ?? 1, 0.85); }
      else if (/Redwood_Trunks|Fallen_Logs|Dock/.test(o.name)) { m.roughness = Math.max(m.roughness ?? 1, 0.9); }
      else if (/Lily_Pads/.test(o.name)) { m.roughness = 0.55; }
    });
  }

  /** quality changed: re-tune filtering (sizes stay; a smaller budget applies to textures loaded after) */
  function applyQuality() { for (const [t, info] of textures) tune(t, info); scale = 1; pushScale(); }

  function pushScale() { const pr = Math.min(devicePixelRatio || 1, getPixelCap()) * scale; renderer.setPixelRatio(pr); if (onScale) onScale(pr); }

  /** call once per frame with the smoothed fps: lowers the render scale when slow, restores it when there is headroom */
  function frame(dt, fps) {
    if (!adaptive || !(fps > 0) || document.hidden) return;
    const lo = TIERS[device.tier].scaleMin, target = T.fps;
    if (fps < target * 0.8) { slowT += dt; fastT = 0; } else if (fps > target * 1.15) { fastT += dt; slowT = 0; } else { slowT = fastT = 0; }
    if (slowT > 2.5 && scale > lo + 0.001) { scale = Math.max(lo, +(scale - 0.1).toFixed(2)); slowT = 0; pushScale(); }
    else if (fastT > 6 && scale < T.scaleMax - 0.001) { scale = Math.min(T.scaleMax, +(scale + 0.1).toFixed(2)); fastT = 0; pushScale(); }
  }

  function report() {
    let bytes = 0; const roles = {};
    for (const [, info] of textures) { bytes += info.w * info.h * 4 * 1.33; roles[info.role] = (roles[info.role] || 0) + 1; }
    return { tier: device.tier, gpu: device.gpu, quality: getQuality(), textures: textures.size, gpuMB: +(bytes / 1048576).toFixed(1), roles, scale, pixelRatio: +renderer.getPixelRatio().toFixed(2), maxTex: maxSideFor(), uploaded };
  }

  /** suggested first-run quality for this device */
  const suggestQuality = () => (device.tier === 'low' ? 'low' : 'high');

  return { device, adopt, applyQuality, frame, report, suggestQuality, setAdaptive(on) { adaptive = !!on; if (!on) { scale = 1; pushScale(); } }, get scale() { return scale; } };
}

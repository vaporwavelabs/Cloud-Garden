// Cloud Garden asset manager: only the area on screen keeps its graphics in GPU memory.
//
// The game is split into zones (the island, the Lowlands, ...). Each zone says which scene objects belong to it.
// assets.only('lowlands') frees the GPU copies (textures and geometry) of every other zone; the decoded images stay
// in the page, so a zone comes back without a download: three.js uploads it again the next time it is drawn, and
// warm() does that upload up front so the first frame back does not stutter.
//
// Zones that build and destroy themselves (the Lowlands scene has its own renderer and drops it on close) register
// with info() only, so stats() can still report them.
import * as THREE from 'three';

const texBytes = (t) => { const i = t.image; if (!i) return 0; const w = i.width || i.videoWidth || 0, h = i.height || i.videoHeight || 0; return w * h * 4 * (t.generateMipmaps || (t.mipmaps && t.mipmaps.length > 1) ? 1.33 : 1); };
const geoBytes = (g) => { let n = g.index ? g.index.array.byteLength : 0; for (const k in g.attributes) { const a = g.attributes[k]; n += (a.data ? a.data.array : a.array).byteLength || 0; } return n; };

/** every texture and geometry used under the roots (render targets and video are left alone) */
export function collect(roots) {
  const tex = new Set(), geo = new Set();
  const addTex = (v) => { if (v && v.isTexture && !v.isRenderTargetTexture && !v.isVideoTexture && v.image) tex.add(v); };
  for (const root of roots) if (root) root.traverse((n) => {
    if (n.geometry && n.geometry.isBufferGeometry) geo.add(n.geometry);
    const ms = n.material ? (Array.isArray(n.material) ? n.material : [n.material]) : [];
    for (const m of ms) { for (const k in m) addTex(m[k]); if (m.uniforms) for (const k in m.uniforms) addTex(m.uniforms[k] && m.uniforms[k].value); }
  });
  let bytes = 0; for (const t of tex) bytes += texBytes(t); for (const g of geo) bytes += geoBytes(g);
  return { tex, geo, bytes };
}

export function createAssets({ renderer, onChange = () => {} } = {}) {
  const zones = new Map();   // name -> { label, roots(), info(), loaded, bytes, textures, geometries, freedAt }
  const log = [];
  const note = (s) => { log.push({ t: Date.now(), s }); if (log.length > 40) log.shift(); };

  /** a zone: roots() returns its scene objects (managed here), or info() reports a zone that manages itself */
  function define(name, { label = name, roots = null, info = null, loaded = true } = {}) { zones.set(name, { name, label, roots, info, loaded, bytes: 0, textures: 0, geometries: 0 }); return api; }

  function unload(name) {
    const z = zones.get(name); if (!z || !z.roots || !z.loaded) return 0;
    const c = collect(z.roots()); for (const t of c.tex) t.dispose(); for (const g of c.geo) g.dispose();
    try { renderer.renderLists.dispose(); } catch (e) {}
    z.loaded = false; z.bytes = c.bytes; z.textures = c.tex.size; z.geometries = c.geo.size; z.freedAt = Date.now();
    note(`unloaded ${name}: ${c.tex.size} textures, ${c.geo.size} meshes, ~${(c.bytes / 1048576).toFixed(0)} MB`); onChange(name, false); return c.bytes;
  }
  /** mark a zone as needed again and upload its textures now (in small batches, so the frame does not hang) */
  function load(name, { warm = true } = {}) {
    const z = zones.get(name); if (!z || !z.roots || z.loaded) return;
    z.loaded = true; note(`loaded ${name}`); onChange(name, true);
    if (warm) { const list = [...collect(z.roots()).tex]; let i = 0; const step = () => { if (!z.loaded) return; const t0 = performance.now(); while (i < list.length && performance.now() - t0 < 8) { try { renderer.initTexture(list[i]); } catch (e) {} i++; } if (i < list.length) requestAnimationFrame(step); }; step(); }
  }
  /** keep only these zones in GPU memory */
  function only(...names) { for (const z of zones.values()) if (z.roots) { if (names.includes(z.name)) load(z.name); else unload(z.name); } }

  function stats() {
    const out = { gpu: { textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries }, zones: {}, log: log.slice(-8).map((l) => l.s) };
    for (const z of zones.values()) {
      if (z.info) { const i = z.info(); out.zones[z.name] = { label: z.label, loaded: !!i, ...(i || {}) }; continue; }
      if (z.loaded) { const c = collect(z.roots()); z.bytes = c.bytes; z.textures = c.tex.size; z.geometries = c.geo.size; }
      out.zones[z.name] = { label: z.label, loaded: z.loaded, textures: z.textures, geometries: z.geometries, mb: +(z.bytes / 1048576).toFixed(1) };
    }
    return out;
  }
  /** one line for the menu */
  function summary() { const s = stats(); return Object.values(s.zones).map((z) => z.loaded ? `${z.label}: loaded${z.mb != null ? ` (${z.textures} textures, ~${Math.round(z.mb)} MB)` : ''}` : `${z.label}: unloaded${z.mb ? ` (freed ~${Math.round(z.mb)} MB)` : ''}`).join(' · '); }

  const api = { define, load, unload, only, stats, summary, isLoaded: (n) => !!(zones.get(n) && zones.get(n).loaded) };
  return api;
}

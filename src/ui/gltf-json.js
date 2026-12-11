// Model loading built for weak connections.
//
// Every model file goes through the boot loader's fetchAsset (index.html) when it is there: it retries with backoff,
// resumes a cut-off download where the server allows it, waits out an offline spell, reports progress to the launcher
// and keeps the file in the Cache API so the next visit loads without the network. Without the boot loader (a test
// page that imports main.js on its own) a plain fetch is used.
//
// The .gltf is read here and its buffers are handed to GLTFLoader as blob: URLs, so GLTFLoader itself never fetches.
// That also covers the Claude artifact preview, whose security policy blocks fetch() of data: URIs: there the models
// ship as ".json" glTF files whose buffer is either an embedded base64 data: URI or split into base64 text parts
// (extras.cgParts), since the preview cannot serve .bin files.
import { MeshoptDecoder } from '../vendor/meshopt/meshopt_decoder.module.js';
export { MeshoptDecoder };

async function plainFetch(url, opts) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const buf = await res.arrayBuffer();
  if (opts && opts.onProgress) opts.onProgress(buf.byteLength, buf.byteLength);
  return buf;
}
const getBytes = (url, opts) => (window.__boot && window.__boot.fetchAsset ? window.__boot.fetchAsset(url, opts) : plainFetch(url, opts));

function b64ToBytes(b64) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(b64.replace(/\s+/g, ''));
  const s = atob(b64.replace(/\s+/g, '')); const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function loadModel(loader, url, onLoad, onProgress, onError) {
  if (loader.setMeshoptDecoder && !loader.meshoptDecoder) loader.setMeshoptDecoder(MeshoptDecoder);
  (async () => {
    const abs = new URL(url, location.href);
    const base = new URL('.', abs).href;
    const j = JSON.parse(new TextDecoder().decode(await getBytes(abs.href, { label: 'model' })));
    const parts = (j.extras && j.extras.cgParts) || null;      // [[...part urls of buffer 0], ...]
    // total bytes to download, for one smooth progress bar across every buffer and part
    const sizes = (j.buffers || []).map((b, i) => (parts && parts[i] ? Math.ceil(b.byteLength * 4 / 3) : (b.uri && !b.uri.startsWith('data:') ? b.byteLength : 0)));
    const total = sizes.reduce((a, b) => a + b, 0) || 1;
    let before = 0;
    const report = (got) => { if (onProgress) onProgress({ lengthComputable: true, loaded: Math.min(total, before + got), total }); };
    for (let i = 0; i < (j.buffers || []).length; i++) {
      const b = j.buffers[i];
      let bytes;
      if (parts && parts[i]) {
        const chunks = []; let partBase = 0;
        for (const p of parts[i]) {
          const raw = await getBytes(new URL(p, base).href, { onProgress: (got) => report(partBase + got), label: 'model' });
          partBase += raw.byteLength; chunks.push(b64ToBytes(new TextDecoder().decode(raw)));
        }
        bytes = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0)); let o = 0;
        for (const c of chunks) { bytes.set(c, o); o += c.length; }
      } else if (typeof b.uri === 'string' && b.uri.startsWith('data:')) {
        bytes = b64ToBytes(b.uri.slice(b.uri.indexOf(',') + 1));
      } else if (typeof b.uri === 'string') {
        bytes = new Uint8Array(await getBytes(new URL(b.uri, base).href, { onProgress: (got) => report(got), size: b.byteLength, label: 'model' }));
      } else continue;
      before += sizes[i]; report(0);
      b.uri = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    }
    if (j.extras) delete j.extras.cgParts;
    loader.parse(JSON.stringify(j), base, onLoad, onError);
  })().catch((e) => { if (onError) onError(e); else console.error(e); });
}
export const loadModelAsync = (loader, url, onProgress) => new Promise((res, rej) => loadModel(loader, url, res, onProgress, rej));

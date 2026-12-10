// Load a glTF model. A plain .gltf / .glb goes straight to GLTFLoader. A ".json" model is a glTF whose buffers are
// embedded as base64 data: URIs (how the Claude artifact preview ships it, since it cannot serve .bin / .glb files).
// That page's security policy blocks fetch() of data: URIs, which is how GLTFLoader reads them, so here the buffers are
// decoded in the page and handed to the loader as blob: URLs instead (blob: is allowed).
export function loadModel(loader, url, onLoad, onProgress, onError) {
  if (!/\.json(\?|#|$)/i.test(url)) { loader.load(url, onLoad, onProgress, onError); return; }
  (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    const total = +res.headers.get('content-length') || 0;
    let text;
    if (res.body && res.body.getReader) {   // stream it so the launcher's progress bar moves
      const rd = res.body.getReader(), parts = []; let got = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length;
        if (onProgress) onProgress({ lengthComputable: !!total, loaded: got, total }); }
      const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
      text = new TextDecoder().decode(all);
    } else text = await res.text();
    const j = JSON.parse(text);
    for (const b of j.buffers || []) {
      if (typeof b.uri !== 'string' || !b.uri.startsWith('data:')) continue;
      const b64 = b.uri.slice(b.uri.indexOf(',') + 1);
      let bytes;
      if (Uint8Array.fromBase64) bytes = Uint8Array.fromBase64(b64);
      else { const s = atob(b64); bytes = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i); }
      b.uri = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    }
    const base = new URL('.', new URL(url, location.href)).href;
    loader.parse(JSON.stringify(j), base, onLoad, onError);
  })().catch((e) => { if (onError) onError(e); else console.error(e); });
}
export const loadModelAsync = (loader, url, onProgress) => new Promise((res, rej) => loadModel(loader, url, res, onProgress, rej));

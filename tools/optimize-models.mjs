// Shrink the 3D models for weak connections:   cd tools && npm install && node optimize-models.mjs
// Reads the full-quality originals in models-src/ and writes into src/:
//   floating_island.gltf/.bin        textures as WebP at most 1024 px, geometry meshopt-compressed  (14.5 MB -> 4.4 MB)
//   floating_island_lite.gltf/.bin   512 px textures and a simplified mesh, for slow links           (2.7 MB)
//   floating_island_l2*.gltf/.bin    Level 2 (made by level2/gen.mjs from the blueprint), full and light
//   creature/creature.gltf/.bin      the Sprout                                                       (1.0 MB -> 0.3 MB)
// Positions stay float (the game reads island geometry for physics and weather), so they use meshopt's exponential
// filter, which glTF Transform only applies to animation by default: the patch below turns it on for POSITION.
// The game sets MeshoptDecoder on GLTFLoader (src/ui/gltf-json.js). Run node build.mjs afterwards for a new build id.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
{
  const require = createRequire(import.meta.url);
  const dir = dirname(require.resolve('@gltf-transform/extensions'));
  for (const f of ['index.js', 'index.cjs']) {
    const p = join(dir, f); let t; try { t = readFileSync(p, 'utf8'); } catch (e) { continue; }
    const from = 'if (refKey === "POSITION") return { filter: "NONE" };';
    if (t.includes(from)) writeFileSync(p, t.replace(from, 'if (refKey === "POSITION") return accessor.getComponentType() === 5126 && !isDelta ? { filter: "EXPONENTIAL", bits: 15 } : { filter: "NONE" };'));
  }
}
const { NodeIO } = await import('@gltf-transform/core');
const { ALL_EXTENSIONS, EXTMeshoptCompression } = await import('@gltf-transform/extensions');
const { textureCompress, quantize, reorder, simplify, weld } = await import('@gltf-transform/functions');
const { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } = await import('meshoptimizer');
const sharp = (await import('sharp')).default;
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
async function optimize(inp, out, maxSize, quality, bufName, LITE) {
  const doc = await io.read(inp);
  const S = maxSize;
  if (LITE) { await MeshoptSimplifier.ready; await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.45, error: 0.0015 })); }
  await doc.transform(
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [S, S], quality, effort: 80 }),
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({ pattern: /^(TEXCOORD_\d+)$/, quantizeTexcoord: 14 }),
  );
  // one buffer
  const bufs = doc.getRoot().listBuffers(); const keep = bufs[0];
  for (const acc of doc.getRoot().listAccessors()) acc.setBuffer(keep);
  for (const b of bufs.slice(1)) b.dispose();
  keep.setURI(bufName);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const { json, resources } = await io.writeJSON(doc, { format: 'gltf' });
  // pack every resource (the buffer and the images) into one .bin so images load from bufferViews, not URLs
  const parts = []; let off = 0;
  const add = (bytes) => { const pad = (4 - (off % 4)) % 4; if (pad) { parts.push(new Uint8Array(pad)); off += pad; } const o = off; parts.push(bytes); off += bytes.byteLength; return o; };
  const bin0 = resources[json.buffers[0].uri]; add(new Uint8Array(bin0));
  json.bufferViews = json.bufferViews || [];
  for (const img of json.images || []) {
    if (!img.uri) continue;
    const bytes = resources[img.uri]; const o = add(new Uint8Array(bytes));
    json.bufferViews.push({ buffer: 0, byteOffset: o, byteLength: bytes.byteLength });
    img.bufferView = json.bufferViews.length - 1; img.mimeType = img.mimeType || (img.uri.endsWith('.webp') ? 'image/webp' : 'image/png'); delete img.uri;
  }
  const total = new Uint8Array(off); let p = 0; for (const x of parts) { total.set(x, p); p += x.byteLength; }
  json.buffers = [{ uri: bufName, byteLength: off }];
  writeFileSync(out, JSON.stringify(json)); writeFileSync(join(dirname(out), bufName), total);
  console.log('wrote', out, 'bin', off);
}
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const M = join(ROOT, 'models-src'), S = join(ROOT, 'src');
// node optimize-models.mjs [l1|l2|l3|creature]: only that set (default: all)
const only = process.argv[2] || '';
const JOBS = [
  ['l1', join(M, 'floating_island.gltf'), join(S, 'floating_island.gltf'), 1024, 80, 'floating_island.bin', false],
  ['l1', join(M, 'floating_island.gltf'), join(S, 'floating_island_lite.gltf'), 512, 72, 'floating_island_lite.bin', true],
  ['l2', join(M, 'l2/floating_island_l2.gltf'), join(S, 'floating_island_l2.gltf'), 1024, 80, 'floating_island_l2.bin', false],
  ['l2', join(M, 'l2/floating_island_l2.gltf'), join(S, 'floating_island_l2_lite.gltf'), 512, 72, 'floating_island_l2_lite.bin', true],
  ['l3', join(M, 'l3/floating_island_l3.gltf'), join(S, 'floating_island_l3.gltf'), 1024, 80, 'floating_island_l3.bin', false],
  ['l3', join(M, 'l3/floating_island_l3.gltf'), join(S, 'floating_island_l3_lite.gltf'), 512, 72, 'floating_island_l3_lite.bin', true],
  ['creature', join(M, 'creature/creature.glb'), join(S, 'creature/creature.gltf'), 1024, 82, 'creature.bin', false],
];
for (const [k, ...a] of JOBS) if (!only || only === k) await optimize(...a);

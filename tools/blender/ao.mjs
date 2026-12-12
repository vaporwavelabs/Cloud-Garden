// Level 2 baked ambient occlusion (soft clay-style contact shadows, like the reference renders).
//   node blender/ao.mjs      (after level2/gen.mjs; needs Blender's Python module: BLENDER_PY=/path/to/python with bpy)
// 1. writes every static island mesh in world space to a scratch file, 2. Blender (blender/ao_bake.py) ray-traces
// occlusion per vertex with its BVH, 3. stores it as COLOR_0 on each primitive (three.js multiplies vertex colours in).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..', '..');
const FILE = join(ROOT, 'models-src/l2/floating_island_l2.gltf'), TMP = '/tmp/l2ao';
const PY = process.env.BLENDER_PY || '/home/user/bpyenv/bin/python';
const SKIP = /^(Cloud|CauliCloud|Lantern|Pond_Water|Lily|Smoke|Bird|Petal|Flowers_|Flower_Leaves)/;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(FILE), root = doc.getRoot();
const uses = new Map(); for (const n of root.listNodes()) { const m = n.getMesh(); if (m) uses.set(m, (uses.get(m) || 0) + 1); }
const jobs = [], occl = []; let vtot = 0;
for (const n of root.listNodes()) { const m = n.getMesh(); if (!m) continue; const mat = n.getWorldMatrix();
  const tx = (v) => [mat[0] * v[0] + mat[4] * v[1] + mat[8] * v[2] + mat[12], mat[1] * v[0] + mat[5] * v[1] + mat[9] * v[2] + mat[13], mat[2] * v[0] + mat[6] * v[1] + mat[10] * v[2] + mat[14]];
  const nx = (v) => { const r = [mat[0] * v[0] + mat[4] * v[1] + mat[8] * v[2], mat[1] * v[0] + mat[5] * v[1] + mat[9] * v[2], mat[2] * v[0] + mat[6] * v[1] + mat[10] * v[2]]; const l = Math.hypot(...r) || 1; return r.map((x) => x / l); };
  const bake = uses.get(m) === 1 && !SKIP.test(n.getName()) && !SKIP.test(m.getName() || '');
  for (const p of m.listPrimitives()) { const pa = p.getAttribute('POSITION'), na = p.getAttribute('NORMAL'), ix = p.getIndices(); if (!pa) continue;
    const N = pa.getCount(), P = new Float32Array(N * 3), Nn = new Float32Array(N * 3), v = [0, 0, 0];
    for (let i = 0; i < N; i++) { pa.getElement(i, v); P.set(tx(v), i * 3); if (na) { na.getElement(i, v); Nn.set(nx(v), i * 3); } }
    const I = ix ? Uint32Array.from(ix.getArray()) : Uint32Array.from({ length: N }, (_, i) => i);
    if (!/^(Cloud|CauliCloud)/.test(n.getName())) occl.push({ P, I });   // clouds sit under the rim: they must not shade the grass
    if (bake && na) { jobs.push({ p, N, P, Nn, name: n.getName() }); vtot += N; } } }
// scratch: occluder triangles, then query points + normals
const tris = occl.reduce((a, o) => a + o.I.length / 3, 0), T = new Float32Array(tris * 9); let t = 0;
for (const o of occl) for (let k = 0; k < o.I.length; k++) { const j = o.I[k]; T[t++] = o.P[j * 3]; T[t++] = o.P[j * 3 + 1]; T[t++] = o.P[j * 3 + 2]; }
const Q = new Float32Array(vtot * 6); let q = 0; for (const j of jobs) for (let i = 0; i < j.N; i++) { Q.set(j.P.subarray(i * 3, i * 3 + 3), q); Q.set(j.Nn.subarray(i * 3, i * 3 + 3), q + 3); q += 6; }
writeFileSync(TMP + '.tris', Buffer.from(T.buffer)); writeFileSync(TMP + '.query', Buffer.from(Q.buffer));
console.log('ao: occluder triangles', tris, 'query vertices', vtot, 'meshes', jobs.length);
execFileSync(PY, [join(HERE, 'ao_bake.py'), TMP], { stdio: 'inherit' });
const A = new Float32Array(readFileSync(TMP + '.ao').buffer.slice(0)); let a = 0;
for (const j of jobs) { const c = new Float32Array(j.N * 4); for (let i = 0; i < j.N; i++) { const k = /^House$/.test(j.name) ? 0.3 : /^(Tree_Canopy|Redwood_Foliage)$/.test(j.name) ? 0.5 : 1, o = 1 - k * (1 - A[a++]); /* baked art (house) already has its own shading */ c[i * 4] = c[i * 4 + 1] = c[i * 4 + 2] = o; c[i * 4 + 3] = 1; }
  { let s = 0; for (let i = 0; i < j.N; i++) s += c[i * 4]; console.log('  ', j.name, j.N, (s / j.N).toFixed(2)); }
  j.p.setAttribute('COLOR_0', doc.createAccessor().setArray(c).setType('VEC4').setBuffer(root.listBuffers()[0])); }
await io.write(FILE, doc); console.log('ao: baked into', jobs.length, 'primitives');

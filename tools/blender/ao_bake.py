# Blender side of the Level 2 ambient-occlusion bake (see ao.mjs): Blender's BVH ray-traces a cosine-weighted
# hemisphere at every vertex. Clay renders have soft, short-range contact shadows, so rays reach 0.55 world units.
import sys, numpy as np
import bpy  # noqa: F401  (loads Blender; mathutils comes with it)
from mathutils import Vector
from mathutils.bvhtree import BVHTree
base = sys.argv[-1]
T = np.fromfile(base + '.tris', np.float32).reshape(-1, 3)
Q = np.fromfile(base + '.query', np.float32).reshape(-1, 6)
verts = [tuple(v) for v in T]; polys = [(i, i + 1, i + 2) for i in range(0, len(verts), 3)]
bvh = BVHTree.FromPolygons(verts, polys, all_triangles=True, epsilon=0.0)
S, DIST = 20, 0.55
rng = np.random.default_rng(3); u1, u2 = rng.random(S), rng.random(S)            # cosine-weighted directions (local z-up)
loc = np.stack([np.sqrt(u1) * np.cos(6.2832 * u2), np.sqrt(u1) * np.sin(6.2832 * u2), np.sqrt(1 - u1)], 1)
out = np.empty(len(Q), np.float32)
for i, row in enumerate(Q):
    p, n = row[:3], row[3:]; l = np.linalg.norm(n); n = n / l if l > 1e-6 else np.array([0, 1, 0], np.float32)
    a = np.array([1, 0, 0], np.float32) if abs(n[0]) < 0.9 else np.array([0, 1, 0], np.float32)
    tx = np.cross(n, a); tx /= np.linalg.norm(tx); ty = np.cross(n, tx)
    o = Vector(p + n * 0.004); hit = 0.0
    for d in loc @ np.stack([tx, ty, n]):
        loc_, _, _, dist = bvh.ray_cast(o, Vector(d), DIST)
        if loc_ is not None: hit += 1.0 - (dist / DIST) ** 2 * 0.5               # near hits darken more
    occ = hit / S
    out[i] = 1.0 - 0.7 * occ ** 1.3                                                     # keep some light in deep creases (fill)
    if i % 50000 == 0: print('ao', i, '/', len(Q), flush=True)
out.tofile(base + '.ao'); print('ao done', float(out.mean()))

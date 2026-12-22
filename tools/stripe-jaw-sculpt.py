# Stripe Jaw sculpt: organic parts as smooth-blended distance fields, meshed, then cleaned and exported with Blender (bpy).
# Coordinates are the game's part frames (x right, y up, z forward), the same ones boss.js animates.
import sys, numpy as np, bpy
from skimage import measure
OUT = sys.argv[-1]
HW, HH, HL, HZ = 1.8, 1.95, 1.65, 0.6

def ell(p, c, r):
    q = (p - np.array(c)) / np.array(r); k = np.linalg.norm(q, axis=-1); return (k - 1.0) * min(r)
def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b + (a - b) * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def union(ds, k):
    d = ds[0]
    for e in ds[1:]: d = smin(d, e, k)
    return d
def rim(p, c, rx, rz, tube):   # a ring lying flat (in xz) round an ellipse
    x, y, z = p[..., 0] - c[0], p[..., 1] - c[1], p[..., 2] - c[2]; a = np.arctan2(x, z); ex, ez = np.sin(a) * rx, np.cos(a) * rz
    return np.sqrt((x - ex) ** 2 + (z - ez) ** 2 + y ** 2) - tube
def noise(p, f, seed=0):
    x, y, z = p[..., 0] * f, p[..., 1] * f, p[..., 2] * f
    return (np.sin(x * 1.7 + seed) * np.cos(y * 2.3 + seed * 1.3) + np.sin(z * 1.9 + x * 0.7 + seed * 2.1) + np.cos(y * 1.3 - z * 2.1 + seed)) / 3

def body(p):
    x = np.abs(p[..., 0]); q = np.stack([x, p[..., 1], p[..., 2]], -1)
    core = union([ell(q, (0, 0, 0), (2.1, 1.85, 2.3)), ell(q, (0, 0.5, 0.55), (1.9, 1.75, 1.7)), ell(q, (0, -0.35, -1.2), (1.95, 1.5, 1.5)), ell(q, (0, 0.55, 1.3), (1.95, 1.7, 1.2))], 0.6)
    rolls = union([ell(q, (1.33, -0.45, 1.15), (1.0, 1.15, 1.05)), ell(q, (1.37, -0.2, -1.2), (1.25, 1.3, 1.45))], 0.2)
    chest = union([ell(q, (0, -0.55 - k * 0.3, 1.75 - k * 0.3), (1.7 - k * 0.1, 0.38, 1.0 - k * 0.08)) for k in range(4)], 0.1)
    side = union([ell(q, (1.25 + k * 0.22, -0.55 - k * 0.1, 1.5 - k * 0.42), (0.34, 0.9 - k * 0.12, 0.38)) for k in range(3)], 0.1)
    d = smin(smin(smin(core, rolls, 0.16), chest, 0.14), side, 0.12)
    # skin folds: long soft creases round the body, deeper low on the flanks and chest
    w = np.clip(0.55 - p[..., 1] * 0.3, 0.15, 1.0)
    d += 0.035 * w * np.sin(p[..., 2] * 7.0 + 1.6 * noise(p, 0.9, 1) + p[..., 1] * 1.5) + 0.02 * noise(p, 3.0, 4)
    return d
def head(p):
    c = (0, 0, HZ); x = np.abs(p[..., 0]); q = np.stack([x, p[..., 1], p[..., 2]], -1); y = p[..., 1]
    outer = ell(q, c, (HW, HH, HL)); outer = smin(outer, ell(q, (1.42, 1.22, 0.95), (0.42, 0.26, 0.62)), 0.18)   # brow ridge over each eye
    outer = smin(outer, ell(q, (1.55, 0.3, 0.1), (0.4, 0.42, 0.75)), 0.2)                                          # cheek roll behind the mouth corner
    lipc = 0.12 * np.clip((p[..., 2] - HZ) / HL, -1, 1) ** 2                                                         # the lip line dips a little at the sides
    solid = smax(outer, -(y - lipc + 0.02), 0.1)
    solid = smin(solid, rim(p, (0, 0.06, HZ), HW * 0.97, HL * 0.97, 0.17) + 0 * y, 0.14)                            # thick rolled upper lip
    solid = np.where(p[..., 2] < HZ - 0.95, np.minimum(solid, smax(outer, -(y + 0.02), 0.1)), solid)
    cav = ell(q, (0, -0.1, HZ), (HW * 0.84, HH * 0.86, HL * 0.84)); d = smax(solid, -cav, 0.1)
    d = smax(d, -ell(q, (1.5, 0.85, 0.85), (0.33, 0.33, 0.33)), 0.06)                                               # eye socket
    d += 0.02 * np.sin(q[..., 0] * 0 + np.arccos(np.clip(q[..., 0] / (np.linalg.norm(q - np.array(c), axis=-1) + 1e-6), -1, 1)) * 16 + noise(p, 1.2, 2)) * (cav > 0.15) + 0.012 * noise(p, 3.5, 7)
    return d, cav
def jaw(p):
    c = (0, 0, HZ + 0.2); x = np.abs(p[..., 0]); q = np.stack([x, p[..., 1], p[..., 2]], -1); y = p[..., 1]
    outer = ell(q, c, (HW * 0.97, 1.2, HL * 0.97)); outer = smin(outer, ell(q, (0, -0.75, 0.3), (1.5, 0.75, 1.0)), 0.3)
    solid = smax(outer, y - 0.02, 0.1); solid = smin(solid, rim(p, (0, -0.05, HZ + 0.2), HW * 0.94, HL * 0.94, 0.16), 0.14)
    cav = ell(q, (0, 0.08, HZ + 0.2), (HW * 0.82, 1.02, HL * 0.82)); d = smax(solid, -cav, 0.1)
    d += 0.03 * np.sin(y * 11 + 1.5 * noise(p, 1.0, 3)) * (cav > 0.2) * np.clip(-y * 2, 0, 1) + 0.012 * noise(p, 3.5, 9)
    return d, cav
def leg(p):
    y = p[..., 1]
    rolls = union([ell(p, (0, 0.0, 0), (0.92, 0.5, 0.92)), ell(p, (0, -0.42, 0.02), (0.9, 0.36, 0.92)), ell(p, (0, -0.78, 0.05), (0.88, 0.32, 0.92))], 0.09)
    paw = ell(p, (0, -1.2, 0.2), (0.95, 0.36, 1.1)); toes = union([ell(p, (k * 0.37, -1.22, 1.02), (0.25, 0.27, 0.36)) for k in (-1.5, -0.5, 0.5, 1.5)], 0.06)
    return smin(smin(rolls, paw, 0.1), toes, 0.08) + 0.01 * noise(p, 4, 5)

# ---- small parts, each shaped inside the unit box of the simple shape it replaces in boss.js (a cone 1 wide and 1 tall with its
# tip up, or a ball of radius 1), so the game can drop them in with the same position, turn and stretch ----
def horn(p, bend, power, ribs=0.0, tipr=0.03):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; t = np.clip(y + 0.5, 0, 1); r = (1 - t) ** power * 0.95 + tipr; a = np.arctan2(x, z - bend * t * t)
    d = np.sqrt(x ** 2 + (z + bend * t * t) ** 2) - r * (1 + ribs * np.cos(a * 7)); return smax(smax(d, -(y + 0.5), 0.04), y - 0.52, 0.05) * 0.6
def tooth(p): return horn(p, 0.28, 0.85)
def claw(p): return horn(p, 0.45, 0.7)
def spike(p): return horn(p, 0.7, 0.75, 0.07)
def tailfin(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; t = np.clip(y + 0.5, 0, 1); w = 0.25 + 0.75 * np.sin(np.clip(t, 0, 1) * 2.6) ** 0.8; a = np.arctan2(z, t + 0.25)
    d = np.sqrt((x / (0.7 + 0.3 * np.cos(a * 11))) ** 2 + (z / w) ** 2 * 0 + 0) - 1.0; d = np.maximum(d * 0.5, (np.abs(z) - w) * 0.6); return smax(smax(d, -(y + 0.5), 0.04), y - 0.5, 0.06)
def earfin(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; w = np.clip(1 - z * z, 0, 1) ** 0.75 * (0.72 + 0.28 * z) + 1e-3; rib = 0.62 + 0.38 * np.cos(x / w * 9.5)
    return (np.sqrt((x / w) ** 2 + (y / rib) ** 2 * 0.9 + 1e-9) - 1.0) * 0.35 + np.clip(np.abs(z) - 0.98, 0, 1)
def cheekfin(p):
    x, y, z = p[..., 0], p[..., 1], p[..., 2]; t = np.clip((1 - y) / 2, 0, 1); w = np.sin(np.clip(t, 0, 1) * 2.75) ** 0.7 * 0.98 + 1e-3; a = np.arctan2(z, 1.25 - y); rib = 0.6 + 0.4 * np.cos(a * 17)
    return (np.sqrt((z / w) ** 2 + (x / rib) ** 2 * 0.9 + 1e-9) - 1.0) * 0.35 + np.clip(np.abs(y) - 0.98, 0, 1)
def tailseg(p):
    d = ell(p, (0, 0, 0), (1, 1, 1)); return d + 0.035 * np.sin(p[..., 2] * 9 + np.arctan2(p[..., 0], p[..., 1]) * 0 + 1.2 * noise(p, 1.5, 6)) + 0.015 * noise(p, 4, 8)

def mesh(fn, lo, hi, h):
    ax = [np.arange(lo[i], hi[i] + h, h) for i in range(3)]; P = np.stack(np.meshgrid(*ax, indexing='ij'), -1).astype(np.float32); r = fn(P); d = r[0] if isinstance(r, tuple) else r
    v, f, n, _ = measure.marching_cubes(d, 0.0, spacing=(h, h, h)); return v + np.array(lo), f

def to_blender(name, v, f, target):
    me = bpy.data.meshes.new(name); me.from_pydata(v.tolist(), [], f.tolist()); me.update(); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    m = ob.modifiers.new('sm', 'SMOOTH'); m.iterations = 2; m.factor = 0.5
    if len(f) > target: m2 = ob.modifiers.new('dec', 'DECIMATE'); m2.ratio = target / len(f)
    dg = bpy.context.evaluated_depsgraph_get(); me2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); ob.modifiers.clear(); ob.data = me2
    for p in me2.polygons: p.use_smooth = True
    return ob

# stripe phase and what-it-is for the small parts: 2 tooth, 3 fin (phase = rib pattern), 4 back spike, 5 claw, 0 striped hide
SMALL = { 'tooth': lambda x, y, z: (0.0, 2.0), 'claw': lambda x, y, z: (0.0, 5.0), 'spike': lambda x, y, z: (np.arctan2(x, z) * 7 / 6.2832, 4.0), 'tailfin': lambda x, y, z: (np.arctan2(z, y + 0.75) * 11 / 6.2832, 3.0),
          'earfin': lambda x, y, z: (x / (np.clip(1 - z * z, 0, 1) ** 0.75 * (0.72 + 0.28 * z) + 1e-3) * 9.5 / 6.2832, 3.0), 'cheekfin': lambda x, y, z: (np.arctan2(z, 1.25 - y) * 17 / 6.2832, 3.0), 'tailseg': lambda x, y, z: (z * 0.5 + 0.2 + 0.05 * np.sin(np.arctan2(x, y) * 2), 0.0) }
def paint(ob, kind):
    me = ob.data; v = np.array([p.co[:] for p in me.vertices]); n = np.array([p.normal[:] for p in me.vertices]); x, y, z = v[:, 0], v[:, 1], v[:, 2]
    if kind == 'body':
        ang = np.arctan2(x, y); phi = z * 0.8 + 0.12 * np.sin(ang * 2 + z * 1.3) + 0.05 * np.sin(ang * 5 + z) - 0.07 * np.abs(x)
        pale = np.clip((-n[:, 1] - 0.45) / 0.3, 0, 1) * np.clip((-y - 0.3) / 0.4, 0, 1); pale = np.maximum(pale, np.clip((z - 1.35) / 0.4, 0, 1) * np.clip((0.15 - y) / 0.4, 0, 1) * np.clip((1.7 - np.abs(x)) / 0.3, 0, 1)); reg = 0.5 * pale
    elif kind == 'head':
        c = np.array([0, 0, HZ]); q = (v - c) / np.array([HW, HH, HL]); th = np.arccos(np.clip(np.abs(q[:, 0]) / (np.linalg.norm(q, axis=1) + 1e-6), -1, 1)); phi = th * 3.1 + 0.07 * np.sin(np.arctan2(q[:, 1], q[:, 2]) * 3) + 0.3
        _, cav = head(v); inside = np.clip((0.1 - cav) / 0.1, 0, 1); lipz = np.clip((0.2 - y) / 0.14, 0, 1) * (cav > 0.02); reg = np.maximum(0.5 * lipz, 0.5 + 0.5 * inside) * (inside > 0) + 0.5 * lipz * (inside <= 0)
        eye = np.linalg.norm(np.stack([np.abs(x), y, z], 1) - np.array([1.5, 0.85, 0.85]), axis=1); reg = np.where(eye < 0.5, np.minimum(reg, 0.0) - np.clip((0.5 - eye) / 0.12, 0, 1) * 0.5, reg)   # negative: the dark eye socket
    elif kind == 'jaw':
        _, cav = jaw(v); inside = np.clip((0.1 - cav) / 0.1, 0, 1); phi = np.zeros(len(v)); reg = 0.5 + 0.5 * inside
    elif kind in SMALL:
        phi, r0 = SMALL[kind](x, y, z); reg = np.full(len(v), r0) if np.isscalar(r0) else r0; phi = np.zeros(len(v)) + phi
    else:
        ang = np.arctan2(x, z); phi = y * 1.25 + 0.07 * np.sin(ang * 2 + y * 3); reg = 0.5 * np.clip((-y - 0.98) / 0.12, 0, 1)
    uv = me.uv_layers.new(name='UVMap'); li = np.array([l.vertex_index for l in me.loops]); d = np.stack([phi[li], reg[li]], 1).astype(np.float32).ravel(); uv.data.foreach_set('uv', d)

bpy.ops.wm.read_factory_settings(use_empty=True)
specs = [('body', body, (-2.6, -2.2, -3.0), (2.6, 2.6, 3.0), 0.055, 26000), ('head', head, (-2.4, -0.5, -1.4), (2.4, 2.3, 2.6), 0.04, 18000), ('jaw', jaw, (-2.2, -1.9, -1.3), (2.2, 0.5, 2.7), 0.04, 12000), ('leg', leg, (-1.3, -1.8, -1.3), (1.3, 0.7, 1.7), 0.04, 4500),
         ('tooth', tooth, (-1.2, -0.7, -1.4), (1.2, 0.7, 1.2), 0.035, 260), ('claw', claw, (-1.2, -0.7, -1.6), (1.2, 0.7, 1.2), 0.035, 200), ('spike', spike, (-1.3, -0.7, -1.9), (1.3, 0.7, 1.3), 0.035, 420), ('tailfin', tailfin, (-1.3, -0.7, -1.3), (1.3, 0.7, 1.3), 0.03, 700),
         ('earfin', earfin, (-1.2, -1.2, -1.2), (1.2, 1.2, 1.2), 0.03, 1400), ('cheekfin', cheekfin, (-1.2, -1.2, -1.2), (1.2, 1.2, 1.2), 0.03, 1400), ('tailseg', tailseg, (-1.3, -1.3, -1.3), (1.3, 1.3, 1.3), 0.04, 1400)]
for name, fn, lo, hi, h, target in specs:
    v, f = mesh(fn, lo, hi, h); ob = to_blender(name, v, f, target); paint(ob, name); print(name, 'raw tris', len(f), 'kept', len(ob.data.polygons), 'verts', len(ob.data.vertices), flush=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=False, export_apply=True, export_materials='NONE', export_normals=True, export_texcoords=True)
import os; print('glb', os.path.getsize(OUT) // 1024, 'KB')

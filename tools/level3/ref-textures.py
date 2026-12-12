# Level 3 "Lagoon Isles" texture maps cut from Thalrex's reference image (models-src/l3/ref-lagoon.jpg), made seamless,
# plus normal maps from each crop's shading; and a palm-frond card (leaflets on a midrib, alpha cut-out) in the reference's greens.
#   python3 tools/level3/ref-textures.py      -> models-src/l3tex/<name>.jpg, <name>_n.jpg, frond.png
import os, sys, numpy as np
from PIL import Image, ImageFilter, ImageDraw
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'level2'))
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'models-src', 'l3tex'); os.makedirs(OUT, exist_ok=True)
REF = Image.open(os.path.join(ROOT, 'models-src', 'l3', 'ref-lagoon.jpg')).convert('RGB')

def seamless(a):
    h, w = a.shape[:2]; u = (np.arange(w) + 0.5) / w; v = (np.arange(h) + 0.5) / h
    acc = np.zeros_like(a); tot = np.zeros((h, w, 1), np.float32)
    for sy in (0, h // 2):
        for sx in (0, w // 2):
            c = np.roll(np.roll(a, sy, 0), sx, 1); uu = (u - sx / w) % 1; vv = (v - sy / h) % 1
            wt = (np.sin(np.pi * vv)[:, None] * np.sin(np.pi * uu)[None, :]) ** 2
            acc += c * wt[..., None]; tot += wt[..., None]
    return acc / np.maximum(tot, 1e-6)

def normal_map(rgb, strength):
    g = rgb.mean(axis=2) / 255.0
    g = np.array(Image.fromarray((g * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32) / 255.0
    dx = (np.roll(g, -1, 1) - np.roll(g, 1, 1)) * strength; dy = (np.roll(g, -1, 0) - np.roll(g, 1, 0)) * strength
    n = np.dstack([-dx, dy, np.ones_like(g)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    return ((n * 0.5 + 0.5) * 255).astype(np.uint8)

# name: (crop box in the 1080x1920 reference, output size, normal strength, seamless, rotate)
CROPS = {
    'water':  ((760, 430, 888, 558),   (256, 256), 0.9, True, 0),
    'sand':   ((830, 1450, 935, 1555), (256, 256), 1.6, True, 0),
    'bush':   ((195, 1165, 320, 1290), (256, 256), 2.6, True, 0),
    'thatch': ((525, 885, 640, 965),   (256, 256), 2.4, True, 0),
}
for name, (box, size, k, seam, rot) in CROPS.items():
    a = np.asarray(REF.crop(box).resize(size, Image.LANCZOS)).astype(np.float32)
    if seam: a = seamless(a)
    a = a * {'bush': 1.28, 'thatch': 1.22, 'water': 1.04}.get(name, 1.0)
    a8 = np.clip(a, 0, 255).astype(np.uint8)
    Image.fromarray(a8).save(os.path.join(OUT, name + '.jpg'), quality=90)
    Image.fromarray(normal_map(a8.astype(np.float32), k)).save(os.path.join(OUT, name + '_n.jpg'), quality=92)

# hand-made maps in colours sampled from the reference (its crops of these are too small or lit at an angle to tile)
def sample(box): return np.asarray(REF.crop(box)).reshape(-1, 3).astype(np.float32)
def save(name, a, k):
    a8 = np.clip(a, 0, 255).astype(np.uint8); Image.fromarray(a8).save(os.path.join(OUT, name + '.jpg'), quality=90)
    Image.fromarray(normal_map(a8.astype(np.float32), k)).save(os.path.join(OUT, name + '_n.jpg'), quality=92)
rng0 = np.random.default_rng(3)
def fnoise(h, w, sc):   # smooth value noise
    g = rng0.random((h // sc + 2, w // sc + 2)).astype(np.float32)
    return np.asarray(Image.fromarray((g * 255).astype(np.uint8)).resize((w + sc * 2, h + sc * 2), Image.BICUBIC)).astype(np.float32)[sc:sc + h, sc:sc + w] / 255
def planks(name, base, n=6, k=1.8):   # vertical boards with grain, gaps and per-board tone
    H = W = 256; a = np.zeros((H, W, 3), np.float32); bw = W / n
    grain = fnoise(H, W, 3) * 0.5 + fnoise(H, W, 9) * 0.5
    for b in range(n):
        x0, x1 = int(b * bw), int((b + 1) * bw); tone = rng0.uniform(0.86, 1.12)
        a[:, x0:x1] = np.array(base) * tone
    a *= (0.82 + 0.3 * np.repeat(np.asarray(Image.fromarray((grain * 255).astype(np.uint8)).resize((W // 8, H), Image.BICUBIC).resize((W, H))).astype(np.float32)[..., None] / 255, 3, 2))
    for b in range(n + 1): x = int(b * bw) % W; a[:, max(0, x - 2):x + 2] *= 0.55
    save(name, seamless(a), k)
wall = sample((470, 1040, 560, 1120)); wall = wall[wall.mean(1) > 90].mean(0)
planks('planks', wall * 1.05, 6, 2.0)
boat = sample((945, 1625, 1000, 1690)); boat = boat[boat.mean(1) > 110].mean(0)
planks('boat', boat, 5, 1.6)
rock = sample((360, 1405, 440, 1455)); lo, hi = np.percentile(rock, 20, 0), np.percentile(rock, 92, 0)
n = fnoise(256, 256, 24) * 0.6 + fnoise(256, 256, 7) * 0.3 + fnoise(256, 256, 2) * 0.1
save('rock', seamless(lo[None, None] + (hi - lo)[None, None] * n[..., None] ** 0.8) * 1.12, 2.2)
tr = sample((618, 790, 640, 900)); tr = tr[tr.mean(1) > 60]; tdark, tlite = np.percentile(tr, 15, 0), np.percentile(tr, 85, 0)
H, W = 256, 128; yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
ring = ((yy / H * 10 + 0.35 * np.abs(np.sin(xx / W * np.pi * 3))) % 1)            # stacked chevron leaf-scars
t = np.clip(ring * 1.6, 0, 1) * (0.75 + 0.25 * fnoise(H, W, 4))
save('trunk', tdark[None, None] + (tlite - tdark)[None, None] * t[..., None], 3.0)

# palm frond card: u across (0..1, midrib at 0.5), v along the frond (0 = stem, 1 = tip). Leaflets angle toward the tip.
W, H = 256, 512; img = Image.new('RGBA', (W, H), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
crown = np.asarray(REF.crop((540, 610, 690, 720))).reshape(-1, 3).astype(np.float32)
lum = crown.mean(1); greens = crown[(crown[:, 1] > crown[:, 0]) & (lum > 70)]
dark, mid, lite = [tuple(int(min(255, v * 1.12)) for v in np.percentile(greens, p, axis=0)) for p in (35, 65, 92)]   # the sunlit greens of the crowns
def sat(c, k=1.45):   # the crowns read greener than the crop's average: push saturation
    m = sum(c) / 3; return tuple(int(max(0, min(255, m + (v - m) * k))) for v in c)
dark, mid, lite = sat(dark), sat(mid), sat(lite, 1.2)
rng = np.random.default_rng(7)
N = 64
for i in range(N):
    t = 0.04 + i / N * 0.94; y = t * H
    reach = 0.47 * W * (np.sin(np.pi * min(1, t * 1.08)) ** 0.55) * (1 - 0.25 * t) * rng.uniform(0.85, 1.05)
    for side in (-1, 1):
        x0 = W / 2; x1 = W / 2 + side * reach; y1 = y + (0.35 + 0.25 * t) * reach + rng.uniform(-4, 4)
        col = [dark, mid, mid, lite][(i * 2 + (side > 0)) % 4]
        mx, my = (x0 + x1) / 2, (y + y1) / 2 - 6
        d.line([(x0, y), (mx, my), (x1, y1)], fill=dark + (255,), width=5, joint='curve')
        d.line([(x0, y), (mx, my), (x1, y1)], fill=col + (255,), width=3, joint='curve')
d.line([(W / 2, 0), (W / 2, H)], fill=(170, 165, 95, 255), width=5)
img = img.filter(ImageFilter.SMOOTH)
# transparent texels carry the leaf green, so filtering and mipmaps don't bleed black into the thin leaflets
arr = np.asarray(img).copy(); al = arr[..., 3]; arr[al < 128, :3] = mid; img = Image.fromarray(arr)
img.save(os.path.join(OUT, 'frond.png'))
print('wrote', len(CROPS), 'texture sets + frond.png to', OUT, 'greens', dark, mid, lite)

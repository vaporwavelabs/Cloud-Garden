# Level 2 texture maps cut from Thalrex's reference images (models-src/l2/ref-*.jpg), made seamless, plus normal maps
# derived from each crop's shading so the clay relief (bark grooves, grass tufts, stone edges) catches the light.
#   python3 tools/level2/ref-textures.py      -> models-src/l2tex/ref/<name>.jpg and <name>_n.jpg
import os, numpy as np
from PIL import Image, ImageFilter, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SRC = os.path.join(ROOT, 'models-src', 'l2')
OUT = os.path.join(ROOT, 'models-src', 'l2tex', 'ref'); os.makedirs(OUT, exist_ok=True)
TREE = Image.open(os.path.join(SRC, 'ref-closeup-tree.jpg')).convert('RGB')
HOUSE = Image.open(os.path.join(SRC, 'ref-closeup-house.jpg')).convert('RGB')
ISL = Image.open(os.path.join(SRC, 'ref-island-phone.jpg')).convert('RGB')

# name: (image, crop box, output size, normal strength, seamless)
CROPS = {   # output size = the crop's shape in the world (ground crops are un-foreshortened), so UVs in world units map it true
    'grass':   (TREE,  (820, 1480, 1300, 1716), (512, 512), 2.0, True),    # ~0.9 x 0.9 world units
    'bark':    (TREE,  (725, 155, 1095, 700),   (352, 512), 3.5, True),    # ~0.8 x 1.1
    'stump':   (TREE,  (170, 760, 450, 950),    (384, 256), 3.0, True),    # ~0.5 x 0.34
    'fence':   (TREE,  (185, 1240, 285, 1540),  (128, 384), 1.5, True),    # one picket ~0.12 x 0.36
    'split':   (TREE,  (185, 1240, 285, 1540),  (128, 384), 1.5, True),
    'pine':    (TREE,  (0, 140, 280, 480),      (256, 312), 1.5, True),
    'leaves':  (HOUSE, (1600, 5, 1780, 80),     (384, 160), 2.5, True),    # olive broccoli clumps (in focus)
    'cherry':  (ISL,   (300, 232, 520, 380),    (384, 256), 2.5, True),
    'stone':   (ISL,   (812, 1350, 905, 1402),  (256, 256), 2.0, False),   # one whole stepping stone (disc UVs sit inside it)
    'footing': (HOUSE, (900, 640, 1150, 700),   (256, 64),  2.5, False),
    'water':   (ISL,   (560, 1000, 800, 1030),  (256, 128), 0.8, True),
    'cloud':   (ISL,   (360, 1440, 640, 1600),  (256, 256), 2.5, True),
    'dirt':    (ISL,   (130, 1262, 250, 1318),  (256, 128), 2.0, True),
}

ALBEDO = {  # lit colour sampled from the sunny side of each surface in the references (sRGB); the game's light and
    # tone curve then shade it (the flat "measured mean" colours tested worse: dull grass, white stones)
    'grass': (150, 162, 72), 'water': (92, 192, 196), 'pine': (78, 110, 62),
    'bark': (122, 82, 58), 'stump': (112, 72, 46), 'fence': (136, 90, 54),
    'footing': (156, 150, 144), 'dirt': (152, 108, 86), 'cherry': (226, 152, 162), 'split': (206, 166, 122), 'stone': (198, 180, 152),
}

def seamless(a, f=0.2):
    """tileable texture without ghosting: the last f of each axis is cross-faded into the first f and then dropped,
    so the detail stays sharp everywhere and only one soft band carries the wrap (the old four-copy blend doubled patterns)"""
    h, w = a.shape[:2]; m = max(2, int(w * f))
    t = np.linspace(0, 1, m, dtype=np.float32)[None, :, None]
    out = a[:, :w - m].copy(); out[:, :m] = a[:, w - m:] * (1 - t) + a[:, :m] * t
    h, w = out.shape[:2]; m = max(2, int(h * f)); t = np.linspace(0, 1, m, dtype=np.float32)[:, None, None]
    out2 = out[:h - m].copy(); out2[:m] = out[h - m:] * (1 - t) + out[:m] * t
    return out2

def normal_map(rgb, strength):
    g = rgb.mean(axis=2) / 255.0
    g = np.array(Image.fromarray((g * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32) / 255.0
    dx = (np.roll(g, -1, 1) - np.roll(g, 1, 1)) * strength
    dy = (np.roll(g, -1, 0) - np.roll(g, 1, 0)) * strength
    n = np.dstack([-dx, dy, np.ones_like(g)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    return ((n * 0.5 + 0.5) * 255).astype(np.uint8)

for name, (im, box, size, k, seam) in CROPS.items():
    a = np.asarray(im.crop(box)).astype(np.float32)
    if seam: a = seamless(a)
    a = np.asarray(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).resize(size, Image.LANCZOS)).astype(np.float32)
    # the crops carry the reference render's light and shadow; shift each to the lit albedo seen in the image
    if name in ALBEDO:
        t = np.array(ALBEDO[name], np.float32); m = a.reshape(-1, 3).mean(0)
        a = (a - m) * 0.85 + t
    a8 = np.clip(a, 0, 255).astype(np.uint8)
    Image.fromarray(a8).save(os.path.join(OUT, name + '.jpg'), quality=90)
    Image.fromarray(normal_map(a8.astype(np.float32), k)).save(os.path.join(OUT, name + '_n.jpg'), quality=92)

# stump top: concentric rings in the stump's colours (the reference shows a ringed cut face)
S = 256; img = Image.new('RGB', (S, S), (122, 78, 52)); d = ImageDraw.Draw(img)
for i, r in enumerate(range(S // 2, 4, -9)):
    c = (150, 100, 66) if i % 2 else (118, 74, 48)
    d.ellipse((S / 2 - r + (i % 3), S / 2 - r, S / 2 + r, S / 2 + r - (i % 2)), fill=c)
img = img.filter(ImageFilter.GaussianBlur(1.5)); img.save(os.path.join(OUT, 'rings.jpg'), quality=90)
Image.fromarray(normal_map(np.asarray(img).astype(np.float32), 3)).save(os.path.join(OUT, 'rings_n.jpg'), quality=92)
# cloud: the reference clouds are cauliflower clusters (packed little domes, shaded in the creases). Built procedurally
# as a tileable height field of overlapping domes at three sizes, then lit colour (creases darker) + strong normals.
def cauliflower(S=512, seed=5):
    rng = np.random.default_rng(seed); h = np.zeros((S, S), np.float32)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    for count, rmin, rmax, amp in ((60, 34, 52, 1.0), (260, 14, 24, 0.55), (900, 6, 10, 0.25)):
        for _ in range(count):
            cx, cy, r = rng.uniform(0, S), rng.uniform(0, S), rng.uniform(rmin, rmax)
            dx = np.abs(xx - cx); dx = np.minimum(dx, S - dx); dy = np.abs(yy - cy); dy = np.minimum(dy, S - dy)
            d2 = (dx * dx + dy * dy) / (r * r); m = d2 < 1
            h[m] = np.maximum(h[m], np.sqrt(1 - d2[m]) * amp + (h[m] * 0.6))
    h = (h - h.min()) / (h.max() - h.min()); return h
h = cauliflower()
ao = np.clip(h * 1.4, 0, 1) ** 0.6
base = np.array([244, 236, 236], np.float32); crease = np.array([196, 178, 182], np.float32)
col = crease[None, None] + (base - crease)[None, None] * ao[..., None]
Image.fromarray(col.astype(np.uint8)).save(os.path.join(OUT, 'cloud.jpg'), quality=90)
hh = (h * 255).astype(np.uint8); hrgb = np.dstack([hh, hh, hh]).astype(np.float32)
Image.fromarray(normal_map(hrgb, 6.0)).save(os.path.join(OUT, 'cloud_n.jpg'), quality=92)

# redwood leaves: the references show olive "broccoli" clumps (small knobbly balls, lit tips, dark gaps); no in-focus patch is big
# enough to cut, so build it like the clouds from packed domes, coloured from the reference crowns
h = cauliflower(512, seed=9)
ao = np.clip(h * 1.3, 0, 1) ** 0.8
tip = np.array([186, 184, 104], np.float32); gap = np.array([84, 86, 44], np.float32)
col = gap[None, None] + (tip - gap)[None, None] * ao[..., None]
Image.fromarray(col.astype(np.uint8)).save(os.path.join(OUT, 'leaves.jpg'), quality=90)
hh = (h * 255).astype(np.uint8); Image.fromarray(normal_map(np.dstack([hh, hh, hh]).astype(np.float32), 5.0)).save(os.path.join(OUT, 'leaves_n.jpg'), quality=92)

print('wrote', len(CROPS) + 1, 'texture sets to', OUT)

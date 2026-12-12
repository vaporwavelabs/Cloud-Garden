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
CROPS = {
    'grass':   (TREE,  (820, 1480, 1300, 1720), (512, 256), 2.0, True),
    'bark':    (TREE,  (720, 150, 1100, 700),   (256, 512), 3.5, True),
    'stump':   (TREE,  (170, 760, 450, 950),    (256, 256), 3.0, True),
    'fence':   (TREE,  (185, 1240, 285, 1540),  (128, 256), 1.5, True),
    'pine':    (TREE,  (0, 140, 280, 480),      (256, 256), 1.5, True),
    'leaves':  (HOUSE, (1592, 135, 1660, 245),  (256, 256), 2.5, True),
    'cherry':  (ISL,   (300, 232, 520, 380),    (256, 256), 2.5, True),
    'stone':   (HOUSE, (1225, 880, 1278, 906),  (128, 128), 2.0, True),
    'footing': (HOUSE, (900, 640, 1150, 700),   (256, 64),  2.5, False),
    'split':   (TREE,  (185, 1240, 285, 1540),  (128, 256), 1.5, True),
    'water':   (ISL,   (560, 1000, 800, 1030),  (256, 64),  0.8, True),
    'cloud':   (ISL,   (360, 1440, 640, 1600),  (256, 256), 2.5, True),
    'dirt':    (ISL,   (130, 1262, 250, 1318),  (256, 128), 2.0, True),
}

ALBEDO = {  # lit colour sampled from the sunny side of each surface in the references (sRGB)
    'grass': (150, 162, 72), 'stone': (214, 192, 156), 'water': (92, 192, 196), 'pine': (78, 110, 62),
    'bark': (122, 82, 58), 'stump': (112, 72, 46), 'fence': (136, 90, 54), 'leaves': (126, 136, 64),
    'footing': (156, 150, 144), 'cloud': (238, 228, 228), 'dirt': (152, 108, 86), 'cherry': (226, 152, 162), 'split': (206, 166, 122),
}

def seamless(a):
    """tileable texture: four copies (as is, shifted half across, half down, both) blended with weights that fall to
    zero on each copy's own borders, so every seam is covered by a copy that is smooth there"""
    h, w = a.shape[:2]
    u = (np.arange(w) + 0.5) / w; v = (np.arange(h) + 0.5) / h
    acc = np.zeros_like(a); tot = np.zeros((h, w, 1), np.float32)
    for sy in (0, h // 2):
        for sx in (0, w // 2):
            c = np.roll(np.roll(a, sy, 0), sx, 1)
            uu = (u - sx / w) % 1; vv = (v - sy / h) % 1
            wt = (np.sin(np.pi * vv)[:, None] * np.sin(np.pi * uu)[None, :]) ** 2
            acc += c * wt[..., None]; tot += wt[..., None]
    return acc / np.maximum(tot, 1e-6)

def normal_map(rgb, strength):
    g = rgb.mean(axis=2) / 255.0
    g = np.array(Image.fromarray((g * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32) / 255.0
    dx = (np.roll(g, -1, 1) - np.roll(g, 1, 1)) * strength
    dy = (np.roll(g, -1, 0) - np.roll(g, 1, 0)) * strength
    n = np.dstack([-dx, dy, np.ones_like(g)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
    return ((n * 0.5 + 0.5) * 255).astype(np.uint8)

for name, (im, box, size, k, seam) in CROPS.items():
    a = np.asarray(im.crop(box).resize(size, Image.LANCZOS)).astype(np.float32)
    if seam: a = seamless(a)
    # the crops carry the reference render's light and shadow; shift each to the lit albedo seen in the image
    if name in ALBEDO:
        t = np.array(ALBEDO[name], np.float32); m = a.reshape(-1, 3).mean(0)
        a = (a - m) * (0.5 if name == 'stone' else 0.85) + t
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

print('wrote', len(CROPS) + 1, 'texture sets to', OUT)

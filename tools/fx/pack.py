"""Builds public/textures/fx: one 1024x7168 strip (7 layers) as colour + opacity pictures, motion vectors and the decal.

layers: 0 fire A, 1 fire B (Unity Labs Paris, CC0), 2 smoke, 3 snow, 4 billow (own volumes, billow.py; light and view from sim.py), 5 sprites, 6 flame
usage: pack.py <folder with the unpacked Unity flipbooks> <folder with the sim .npy files> <public/textures/fx>
"""
import os, sys
import numpy as np
import cv2
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import exr, sprites

SRC, SIM, OUT = sys.argv[1:4]
N, FR = 1024, 256
F = np.float32


def frames(name, grid, cols=None):
    a = exr.read(f'{SRC}/x_{name.split("/")[0]}/{name.split("/")[1]}.exr')
    img = np.stack([np.maximum(np.nan_to_num(a[k]), 0) if k in a else np.zeros_like(a['R']) for k in 'RGBA'], -1)
    gx, gy = grid; h, w = img.shape[:2]; fh, fw = h / gy, w / gx
    out = []
    for j in range(gy):
        for i in range(gx):
            y0, x0 = int(round(j * fh)), int(round(i * fw)); out.append(img[y0:y0 + int(fh), x0:x0 + int(fw)])
    return out


def crop(fr, box, res):
    """box = centre x, centre y, half size in frame units"""
    h, w = fr.shape[:2]; cx, cy, r = box[0] * w, box[1] * h, box[2] * w
    M = np.array([[res / (2 * r), 0, res / 2 - cx * res / (2 * r)], [0, res / (2 * r), res / 2 - cy * res / (2 * r)]], F)
    k = 2 * r / res
    if k > 1: fr = cv2.GaussianBlur(fr, (0, 0), 0.4 * k)
    return cv2.warpAffine(fr, M, (res, res), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT)


def edge(a, px=10):
    """fades the outermost pixels so that no quad edge can ever show"""
    n = a.shape[0]; r = np.minimum(np.arange(n), np.arange(n)[::-1]) / px; r = np.clip(r, 0, 1); r = r * r * (3 - 2 * r)
    return a * r[:, None] * r[None, :]


def flow(a, b, blur=5):
    """dense motion from frame a to b in frame widths"""
    d = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    q = [np.clip(x * 255, 0, 255).astype('uint8') for x in (a, b)]
    f = d.calc(q[0], q[1], None); return cv2.GaussianBlur(f, (0, 0), blur) / a.shape[0]


def tile(fs):
    s = fs[0].shape[0]; g = np.zeros((s * 4, s * 4) + fs[0].shape[2:], F)
    for i, f in enumerate(fs): g[(i // 4) * s:(i // 4) * s + s, (i % 4) * s:(i % 4) * s + s] = f
    return g


def pick(fs, idx):
    """fractional frame numbers: motion compensated in-between frames"""
    out = []
    for t in idx:
        i = int(t); k = t - i
        if k < .02 or i + 1 >= len(fs): out.append(fs[i]); continue
        a, b = fs[i], fs[i + 1]; g = lambda q: np.clip(q[..., 3] * .5 + .5 * q[..., 0] / (q[..., 0] + .5), 0, 1)
        fl = flow(g(a), g(b), 3) * a.shape[0]; h, w = a.shape[:2]; X, Y = np.meshgrid(np.arange(w, dtype=F), np.arange(h, dtype=F))
        w = lambda im, s: cv2.remap(im, (X + fl[..., 0] * s).astype(F), (Y + fl[..., 1] * s).astype(F), cv2.INTER_LINEAR); A = w(a, -k); B = w(b, 1 - k)
        out.append(A * (1 - k) + B * k)
    return out


def heat(r): return np.log2(1 + r / .16) / 7


def fire_layer(fs, soot, box, idx):
    """fs: colour with fire, soot: how the smoke is lit (None = guess from the dark parts)"""
    fs = pick(fs, idx); so = pick(soot, idx) if soot else [None] * 16
    img = []; al = []; key = []
    for f, s in zip(fs, so):
        f = np.maximum(crop(f, box, FR), 0); a = np.clip(f[..., 3], 0, 1); un = f[..., :3] / np.maximum(a, .04)[..., None]
        em = np.maximum(un[..., 0] - np.minimum(un[..., 2] * 1.0, .5) - .02, 0)
        em = np.maximum(em, np.where(un[..., 0] > 2.5, un[..., 0], 0))
        if s is not None:
            s = np.maximum(crop(s, box, FR), 0); l = s[..., 1] / np.maximum(s[..., 3], .05); li = np.clip(l / .46, 0, 1) ** 1.1
            em = np.maximum(un[..., 0] - l * 1.03 - .02, 0)
        else:
            l = un[..., 1]; li = np.clip(l / .035, 0, 1) * np.exp(-em * .8) + .5 * (1 - np.exp(-em * .8))
        sm = cv2.GaussianBlur(li, (0, 0), 5)
        img.append(np.stack([np.clip(heat(em), 0, 1), np.clip(li, 0, 1), np.clip(sm, 0, 1)], -1)); al.append(edge(a)); key.append(np.clip(.4 * a + .6 * heat(em), 0, 1))
    return img, al, key


def lit_layer(kind):
    f = np.load(f'{SIM}/{kind}.npy').astype(F); img = []; al = []; mv = []
    for q in f:
        q = cv2.resize(q, (FR, FR), interpolation=cv2.INTER_AREA); a = edge(np.clip(q[..., 3], 0, 1))
        # spread the colour outwards so that filtering never picks up black
        w = np.clip(q[..., 3], 0, 1); c = q[..., :3]
        for s in (2, 6, 18):
            bw = cv2.GaussianBlur(w, (0, 0), s) + 1e-4; bc = cv2.GaussianBlur(c * w[..., None], (0, 0), s) / bw[..., None]; m = np.clip(w * 12, 0, 1)[..., None]; c = c * m + bc * (1 - m); w = np.maximum(w, bw * .5)
        img.append(np.clip(c, 0, 1)); al.append(a)
        m = cv2.GaussianBlur(q[..., 4:] * q[..., 3:4], (0, 0), 4) / (cv2.GaussianBlur(q[..., 3], (0, 0), 4)[..., None] + 1e-3); mv.append(m)
    return img, al, mv


rgb = np.zeros((N * 7, N, 3), F); A = np.zeros((N * 7, N), F); M = np.zeros((256 * 7, 256, 2), F)


def put(l, img, al, mv):
    rgb[l * N:(l + 1) * N] = tile(img); A[l * N:(l + 1) * N] = tile(al)
    M[l * 256:(l + 1) * 256] = tile([cv2.resize(m, (64, 64), interpolation=cv2.INTER_AREA) for m in mv])


def flows(key): return [flow(key[i], key[min(i + 1, 15)]) for i in range(16)]


# hero fireball: white-hot ball that breaks up into dark folds
a = frames('Explosion02HD/Explosion02HD_5x5', (5, 5))
img, al, key = fire_layer(a, None, (.5, .5, .49), np.array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9.5, 11, 12.5, 14, 16, 19, 23]))
put(0, img, al, flows(key))
b = frames('Explosion01-light/Explosion01-light_5x5', (5, 5)); s = frames('Explosion01-light-nofire/Explosion01-light-nofire_5x5', (5, 5))
img, al, key = fire_layer(b, s, (.5, .5, .49), np.array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10.5, 12, 14, 16, 18.5, 21]))
put(1, img, al, flows(key))
for l, k in ((2, 'smoke'), (3, 'snow'), (4, 'billow')):
    if os.path.exists(f'{SIM}/{k}.npy'): put(l, *lit_layer(k))
    else: put(l, *lit_layer('smoke'))
r, q = sprites.sheet(); rgb[5 * N:6 * N] = r; A[5 * N:6 * N] = q
# licking flame, loops: temperature of a burning ball
f = frames('FireBall04/FireBall04-temperature_8x8', (8, 8)); idx = np.linspace(0, 60, 16).astype(int); im = []; al = []
idx = np.arange(20, 52, 2)
for i in idx:
    t = np.clip(crop(f[i], (.5, .5, .5), FR)[..., 0] / 1.9, 0, 1); t = edge(t, 24); t = np.clip((t - .10) / .8, 0, 1)
    im.append(np.stack([t ** .8 * .86, t * 0 + .3, t * 0 + .3], -1)); al.append(np.clip(t * 1.6, 0, 1))
put(6, im, al, flows([x[..., 0] for x in im]))

os.makedirs(OUT, exist_ok=True)
sv = lambda a, n, q: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('uint8')).convert('RGB').save(f'{OUT}/{n}.webp', quality=q, method=6)
sv(rgb, 'fx_rgb', 90); sv(A, 'fx_a', 88)
# motion is stored as 0.5 + m * 2 (range +-0.25 frame widths per key frame)
m3 = np.concatenate([M * 2 + .50196, np.zeros((256 * 7, 256, 1), F)], -1)
Image.fromarray((np.clip(m3, 0, 1) * 255 + .5).astype('uint8')).save(f'{OUT}/fx_mv.webp', lossless=True, method=6)
c, d = sprites.decal(); sv(c, 'decal_rgb', 92); sv(d, 'decal_a', 92)
for f in os.listdir(OUT): print(f, os.path.getsize(f'{OUT}/{f}') // 1024, 'KB')

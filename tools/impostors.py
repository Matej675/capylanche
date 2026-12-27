"""Packs the strips of tools/impostors.cjs into public/textures/props/impostor_{d,a,n}.webp. usage: python impostors.py <dir>
d = albedo with bled edges, a = coverage (red) and snow (green), n = object normal. 8 columns (views) x 5 rows (trees)."""
import sys, os
import numpy as np
from PIL import Image
from scipy import ndimage as nd
D, OUT = sys.argv[1], os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'textures', 'props')
CW, CH = 160, 256
def load(n, i):
    im = np.asarray(Image.open(f'{D}/{n}_{i}.png').convert('RGBA'), np.float32) / 255
    a = im[..., 3:]; return im[..., :3], a[..., 0]
def down(x, w, h):
    H, W = x.shape[:2]; return x.reshape(h, H // h, w, W // w, -1).mean((1, 3))
rows = {k: [] for k in 'dan'}
for n in ['pine_a', 'pine_b', 'pine_c', 'pine_small', 'pine_dead']:
    d, a = load(n, 0); nn, _ = load(n, 1); s, _ = load(n, 2)
    a = (a > .5).astype(np.float32); w, h = CW * 8, CH; c = down(a[..., None], w, h)
    def av(x): return down(x * a[..., None], w, h) / np.maximum(c, 1e-4)
    d, nn, s = av(d), av(nn), av(s[..., :1]); empty = c[..., 0] < .02
    idx = nd.distance_transform_edt(empty, return_distances=False, return_indices=True)       # bleed colours outwards so that mip levels stay clean
    d, nn, s = (x[idx[0], idx[1]] for x in (d, nn, s))
    cov = np.clip(c * 1.15, 0, 1)
    rows['d'].append(d); rows['n'].append(nn); rows['a'].append(np.concatenate([cov, s, cov * 0], -1))
for k, v in rows.items():
    im = Image.fromarray((np.clip(np.concatenate(v), 0, 1) * 255 + .5).astype(np.uint8)); im.save(f'{OUT}/impostor_{k}.webp', quality=90, method=6); print(k, im.size, os.path.getsize(f'{OUT}/impostor_{k}.webp'))

"""Tileable cloth textures: knit_n (stocking-stitch normals, 8 x 8 stitches), knit (R height, G fibre, B occlusion), details (R suede grain, G webbing, B citrus peel)."""
import os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

OUT = os.path.join(os.path.abspath(os.path.join(os.path.dirname(__file__), '../..')), 'public/textures/capybara'); N = 512; T = 8
rng = np.random.default_rng(3)
def noise(s): a = gaussian_filter(rng.normal(size=(N, N)), s, mode='wrap'); return a / a.std()

v, u = np.meshgrid((np.arange(N) + .5) / N * T, (np.arange(N) + .5) / N * T, indexing='ij')
# each stitch is a V of two plump yarn legs; the top of a leg dives under the next row
H = np.full((N, N), -1.0); FIB = np.zeros((N, N)); jx, jy = rng.normal(0, .028, (T, T)), rng.normal(0, .030, (T, T)); jr = 1 + rng.normal(0, .05, (T, T)); fu = u + .012 * noise(9); fv = v + .012 * noise(9)
for j in range(-2, T + 2):
    for i in range(-1, T + 1):
        cx, cy = i + .5 + jx[j % T, i % T], j + jy[j % T, i % T]
        for s in (-1, 1):
            a = np.array([cx + s * .125, cy - .22]); b = np.array([cx + s * .385, cy + .98]); d = b - a; L = np.hypot(*d); d /= L
            x, y = fu - a[0], fv - a[1]; t = (x * d[0] + y * d[1]) / L; w = x * d[1] - y * d[0] + s * .035 * np.sin(np.clip(t, 0, 1) * np.pi); r = .205 * jr[j % T, i % T] * (.80 + .20 * np.sin(np.clip(t * 1.1, 0, 1) * np.pi))
            m = (t > -.2) & (t < 1.2); e = np.where(t < .12, (t - .12) * L / r * .8, np.where(t > .9, (t - .9) * L / r * .8, 0)); q = 1 - (w / r)**2 - e**2; ok = m & (q > 0); h = np.sqrt(np.maximum(q, 0)) * .62 + .34 * (1 - t); hit = ok & (h > H)
            # two-ply twist and loose fibres
            ply = .5 + .5 * np.cos((t * L * 3.1 - s * w / r * .55) * 2 * np.pi); H = np.where(hit, h, H); FIB = np.where(hit, ply, FIB)
H = np.maximum(H, -.05); fine = noise(.8) * .5 + noise(2) * .5; H2 = gaussian_filter(H + .055 * FIB + .030 * fine, .8, mode='wrap')
gy, gx = np.gradient(np.pad(H2, 4, 'wrap')); k = N / T * .30; gx, gy = gx[4:-4, 4:-4] * k, gy[4:-4, 4:-4] * k; n = np.stack([-gx, -gy, np.ones_like(gx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
save = lambda name, a, q: (Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(os.path.join(OUT, name + '.webp'), quality=q, method=6), print(name, os.path.getsize(os.path.join(OUT, name + '.webp')) // 1024, 'KB'))
save('knit_n', n * .5 + .5, 90)
hn = np.clip((H + .05) / 1.0, 0, 1); ao = np.clip(.5 + 1.6 * (H - gaussian_filter(H, 14, mode='wrap')) + .28, 0, 1); save('knit', np.stack([hn, np.clip(.5 + .22 * fine + .25 * (FIB - .5), 0, 1), ao], -1), 90)
# suede: short nap with soft creases; webbing: 2/2 twill; peel: round pores
sue = np.clip(.5 + .13 * noise(1.1) + .10 * noise(3) + .10 * noise(14), 0, 1)
w = 24; a, b = np.meshgrid((np.arange(N) + .5) / N * w, (np.arange(N) + .5) / N * w); c, r = np.floor(a).astype(int), np.floor(b).astype(int); over = ((c + r) % 4) < 2; f1, f2 = a % 1 - .5, b % 1 - .5; web = np.where(over, np.cos(f1 * np.pi)**.6 * (.72 + .28 * np.cos(f2 * np.pi)), .72 * np.cos(f2 * np.pi)**.6 * (.72 + .28 * np.cos(f1 * np.pi))) * (.92 + .05 * noise(.9))
P = rng.random((900, 2)) * N
for _ in range(12):                                                                              # relax to even spacing
    Q = np.concatenate([P + [i * N, j * N] for i in (-1, 0, 1) for j in (-1, 0, 1)]); t = cKDTree(Q); dd, ix = t.query(P, k=7); dv = P[:, None] - Q[ix[:, 1:]]; P = (P + (dv / np.maximum(dd[:, 1:, None], 1e-6) * np.maximum(18 - dd[:, 1:, None], 0) * .12).sum(1)) % N
Q = np.concatenate([P + [i * N, j * N] for i in (-1, 0, 1) for j in (-1, 0, 1)]); g = np.stack(np.meshgrid(np.arange(N) + .5, np.arange(N) + .5), -1).reshape(-1, 2); dd, ix = cKDTree(Q).query(g); size = rng.uniform(3.2, 6.0, len(P))[ix % len(P)]; pore = np.exp(-(dd / size)**2).reshape(N, N); peel = np.clip(.80 - .55 * pore + .05 * noise(6) + .03 * noise(20), 0, 1)
save('details', np.stack([sue, np.clip(web, 0, 1), peel], -1), 90)

"""Tileable water texture for tub and hot spring: r = caustic web, g/b = ripple slope, a = cloudy noise. numpy + pillow only."""
import os, numpy as np
from PIL import Image
S = 256; rng = np.random.RandomState(5); ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
yy, xx = np.mgrid[0:S, 0:S] / S
def fbm(beta, lo, hi, seed):
    f = np.fft.fftfreq(S) * S; r = np.hypot(*np.meshgrid(f, f)); a = np.where((r >= lo) & (r <= hi), 1 / np.maximum(r, 1) ** beta, 0)
    n = np.fft.ifft2(np.fft.fft2(np.random.RandomState(seed).randn(S, S)) * a).real; return (n - n.mean()) / n.std()
def worley(n, seed, wx, wy):
    p = np.random.RandomState(seed).rand(n, 2); d = []
    for ox in (-1, 0, 1):
        for oy in (-1, 0, 1):
            for q in p: d.append(np.hypot(xx + wx - q[0] - ox, yy + wy - q[1] - oy))
    d = np.sort(np.array(d), 0); return d[0], d[1]
wx, wy = fbm(1.6, 2, 10, 1) * .018, fbm(1.6, 2, 10, 2) * .018
a, b = worley(26, 3, wx, wy); web = np.exp(-(b - a) * 26) ; web = np.clip(web * (0.75 + .25 * fbm(1.2, 2, 20, 9)), 0, 1)
h = fbm(1.5, 3, 26, 7); gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)); gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)); k = .16 / max(gx.std(), gy.std())
c = np.clip(.5 + fbm(1.35, 2, 40, 8) * .19, 0, 1)
im = np.stack([web, .5 + gx * k, .5 + gy * k, c], -1); out = ROOT + '/public/textures/sleds/water.png'
Image.fromarray((np.clip(im, 0, 1) * 255).astype(np.uint8), 'RGBA').save(out, optimize=True); print(out, os.path.getsize(out))

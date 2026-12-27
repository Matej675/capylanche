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

# ---- ice crate: r = cracks, g = bubbles, b = paw print as a distance field, a = frost
S2 = 512; yy, xx = np.mgrid[0:S2, 0:S2] / S2; S = S2; xx_, yy_ = xx, yy
def lines(seed, n, steps, step, fork, width):
    """Branching fracture lines on a torus."""
    from PIL import ImageDraw
    r = np.random.RandomState(seed); K = 2; im = Image.new('L', (S * K * 3, S * K * 3), 0); d = ImageDraw.Draw(im); todo = []
    for _ in range(n): todo.append((*r.rand(2), r.rand() * 6.283, steps, width))
    while todo:
        x, y, a, left, w = todo.pop()
        while left > 0:
            a += r.randn() * .16; nx, ny = x + np.cos(a) * step, y + np.sin(a) * step; f = min(1, left / 14)
            for ox in (0, 1, 2):
                for oy in (0, 1, 2): d.line([((x + ox) * S * K, (y + oy) * S * K), ((nx + ox) * S * K, (ny + oy) * S * K)], fill=int(90 + 165 * f), width=max(1, int(w * f * K)))
            if r.rand() < fork: todo.append((x, y, a + r.choice([-1, 1]) * r.uniform(.5, 1.1), int(left * r.uniform(.3, .7)), w * .7))
            x, y, left = nx, ny, left - 1
    a = np.asarray(im.crop((S * K, S * K, 2 * S * K, 2 * S * K)).resize((S, S), Image.LANCZOS), float) / 255; return a
from scipy.ndimage import gaussian_filter
crk = lines(3, 5, 34, .016, .10, 2.0); veil = gaussian_filter(lines(8, 4, 30, .02, .12, 3.0), 7, mode='wrap')
wx, wy = fbm(1.5, 2, 12, 21) * .02, fbm(1.5, 2, 12, 22) * .02; xx, yy = xx_, yy_
a, b = worley(9, 31, wx, wy); sheet = np.exp(-(b - a) * 55) * np.clip(.5 + .6 * fbm(1.4, 2, 14, 33), 0, 1)
cracks = np.clip(crk * .95 + veil * 1.5 + sheet * .55, 0, 1)
bub = np.zeros((S, S)); r = np.random.RandomState(12)
for i in range(330):
    x, y = r.rand(2); rad = r.uniform(1.2, 3.2) if i > 26 else r.uniform(4, 8.5)
    if i % 3: x = (x * .5 + .25); 
    dx = (xx_ - x + .5) % 1 - .5; dy = ((yy_ - y + .5) % 1 - .5) * (1 if i % 4 else .55); q = np.hypot(dx, dy) * S / rad; bub = np.maximum(bub, np.exp(-((q - .8) / .22) ** 2) * .9 + (q < .8) * .22 + np.exp(-(np.hypot(dx * S + rad * .35, dy * S - rad * .35) / (rad * .3)) ** 2))
paw = np.full((S, S), -9.0); X, Y = xx_ - .5, .5 - yy_
def ell(cx, cy, rx, ry, rot=0):
    c, s = np.cos(rot), np.sin(rot); u = (X - cx) * c + (Y - cy) * s; v = -(X - cx) * s + (Y - cy) * c; k = np.hypot(u / rx, v / ry); return (1 - k) * min(rx, ry)
def smax(a, b, k=.03): h = np.clip(.5 + .5 * (a - b) / k, 0, 1); return b + (a - b) * h + k * h * (1 - h)
pad = smax(smax(ell(0, -.10, .115, .10), ell(-.075, -.135, .075, .075), .05), ell(.075, -.135, .075, .075), .05); paw = np.maximum(paw, pad)
for cx, cy, rot in ((-.185, .005, .45), (-.072, .115, .14), (.072, .115, -.14), (.185, .005, -.45)): paw = np.maximum(paw, ell(cx, cy, .052, .078, rot))
pawd = np.clip(.5 + paw * 5.5, 0, 1); pawd = np.where(paw < 0, np.clip(.5 * np.exp(paw * 11), 0, 1), pawd)
fr = np.clip(.42 + .20 * fbm(.9, 3, 90, 41) + .14 * fbm(.4, 40, 200, 42), 0, 1); fr = np.clip(fr + lines(17, 26, 12, .018, .5, 1.3) * .35, 0, 1)
im = np.stack([cracks, np.clip(bub, 0, 1), pawd, fr], -1); out = ROOT + '/public/textures/sleds/ice_crate.png'
Image.fromarray((np.clip(im, 0, 1) * 255).astype(np.uint8), 'RGBA').save(out, optimize=True); print(out, os.path.getsize(out))

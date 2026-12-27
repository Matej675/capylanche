"""Builds the tileable texture-array strips shared by every solid prop.
Output: public/textures/props/solid_d.webp (albedo), solid_n.webp (normal.x, normal.y, roughness), solid_h.webp (height, ao)
Each strip is N square tiles stacked vertically. Layer order must match LAYERS in src/render/props/PropLibrary.ts and prop_common.py.
usage: python prop_textures.py <folder with downloaded CC0 textures>
"""
import sys, os, numpy as np
from PIL import Image
from scipy import ndimage as ndi
DL = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), '../../public/textures/props')
S = 512
os.makedirs(OUT, exist_ok=True)

def load(p, mode='RGB'):
    im = Image.open(p)
    if mode == 'L':
        if im.mode in ('I;16', 'I'): im = Image.fromarray((np.asarray(im).astype(np.float32) / 257).astype(np.uint8))
        im = im.convert('L')
    else: im = im.convert('RGB')
    return np.asarray(im.resize((S, S), Image.LANCZOS)).astype(np.float32) / 255
def lin(c): return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def srgb(c):
    c = np.clip(c, 0, 1); return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)
def lum(c): return c @ np.array([.2126, .7152, .0722], np.float32)
def ph(n):
    p = f'{DL}/tex/{n}_'
    return [lin(load(p + 'd.jpg')), load(p + 'n.jpg'), load(p + 'r.jpg', 'L'), load(p + 'h.jpg', 'L'), load(p + 'a.jpg', 'L') if os.path.exists(p + 'a.jpg') else np.ones((S, S), np.float32)]
def acg(n):
    p = f'{DL}/acg/{n}/{n}_1K-JPG_'
    ao = p + 'AmbientOcclusion.jpg'
    return [lin(load(p + 'Color.jpg')), load(p + 'NormalGL.jpg'), load(p + 'Roughness.jpg', 'L'), load(p + 'Displacement.jpg', 'L'), load(ao, 'L') if os.path.exists(ao) else np.ones((S, S), np.float32)]
def grade(t, sat=1., tint=(1, 1, 1), mean=None, contrast=1., flat=0.):
    """flat removes large blotches that would reveal the tiling; mean sets the average linear luminance."""
    d = t[0]; l = lum(d)[..., None]
    d = l + (d - l) * sat
    if flat:
        low = ndi.gaussian_filter(d, (S / 7, S / 7, 0), mode='wrap'); d = d * (1 - flat + flat * low.mean((0, 1)) / np.maximum(low, 1e-3))
    m = lum(d).mean()
    d = m * (np.maximum(d, 1e-4) / m) ** contrast
    d = d * np.array(tint, np.float32)
    if mean: d = d * (mean / lum(d).mean())
    t[0] = np.clip(d, 0, .95); return t
def nrm_from_h(h, k):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k
    n = np.dstack([-gx, gy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=2, keepdims=True); return n * .5 + .5
def noise(sig, seed):
    r = np.random.default_rng(seed).normal(size=(S, S)); r = ndi.gaussian_filter(r, sig, mode='wrap'); return ((r - r.min()) / (r.max() - r.min())).astype(np.float32)
def fbm(s0, seed, o=5):
    a = sum(noise(s0 / 2 ** i, seed + i) * .55 ** i for i in range(o)); return (a - a.min()) / (a.max() - a.min())
yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S

def make_logend():
    dx, dy = xx - .5, yy - .5; r = np.hypot(dx, dy); a = np.arctan2(dy, dx)
    w = r + .018 * np.sin(a * 2 + 1) + .01 * np.sin(a * 5) + (fbm(40, 5) - .5) * .03
    ring = .5 + .5 * np.sin(w * 2 * np.pi * 26 + 2 * np.sin(w * 30)); ring = ring ** 1.6
    base = np.array([.40, .25, .125]); dark = np.array([.22, .115, .05])
    c = dark + (base - dark) * (ring * .65 + .35 * fbm(3, 9))[..., None]
    crack = np.zeros((S, S), np.float32)
    for k, aa in enumerate([.4, 2.1, 3.9, 5.2]):
        d = np.abs(np.angle(np.exp(1j * (a - aa - .15 * np.sin(r * 14 + k))))) * r; crack = np.maximum(crack, np.clip(1 - d / (.004 + .012 * r), 0, 1) * (r > .04 + .05 * k))
    c *= (1 - .75 * crack)[..., None]
    bark = np.clip((w - .455) / .012, 0, 1); c = c * (1 - bark[..., None]) + np.array([.055, .035, .022]) * bark[..., None] * (.5 + fbm(4, 3)[..., None])
    h = ring * .12 - crack * .8 - .1 * bark
    return [c.astype(np.float32), nrm_from_h(ndi.gaussian_filter(h, .8), 2.2), np.full((S, S), .82, np.float32), np.clip(.6 + h * .4, 0, 1), np.clip(1 - crack, .3, 1)]
def make_rope():
    # Three-strand twist: strands run diagonally, V is along the rope.
    p = (xx * 2 + yy * 3) % 1; h = np.sqrt(np.clip(1 - (p * 2 - 1) ** 2, 0, 1)); f = .5 + .5 * np.sin((xx * 2 - yy * 9 + p * 1.3) * 2 * np.pi * 5)
    fb = noise(1.1, 4)
    c = np.array([.42, .30, .16]) * (.25 + .75 * h[..., None]) * (.8 + .25 * f[..., None]) * (.75 + .5 * fb[..., None])
    return [c.astype(np.float32), nrm_from_h(h * .9 + f * .06 + fb * .1, 5), np.full((S, S), .93, np.float32), h.astype(np.float32), (.4 + .6 * h).astype(np.float32)]
def make_plaster():
    h = fbm(22, 20, 6) * .6 + fbm(5, 30, 4) * .4
    c = np.array([.66, .60, .50]) * (.80 + .3 * fbm(60, 41)[..., None]) * (.9 + .16 * h[..., None])
    return [c.astype(np.float32), nrm_from_h(h, 5), np.full((S, S), .92, np.float32), h.astype(np.float32), np.ones((S, S), np.float32)]
def make_glow():
    """2x2 lit window interiors: curtains, warm lamp falloff, a hint of a room. Used as albedo and as emission."""
    c = np.zeros((S, S, 3), np.float32); H = S // 2
    for k in range(4):
        r = np.random.default_rng(90 + k); y, x = np.mgrid[0:H, 0:H].astype(np.float32) / H
        lx, ly = r.uniform(.3, .7), r.uniform(.25, .45)
        g = np.exp(-(((x - lx) * 1.3) ** 2 + (y - ly) ** 2) * 5)
        t = np.array([1., .50, .16]) * (.38 + .5 * g[..., None]) + np.array([1., .80, .42]) * (g[..., None] ** 5) * .7
        # furniture silhouettes along the bottom
        sil = np.zeros((H, H), np.float32)
        for _ in range(3):
            cx, w, hh = r.uniform(.1, .9), r.uniform(.08, .2), r.uniform(.12, .32); sil = np.maximum(sil, ((np.abs(x - cx) < w) & (y > 1 - hh)).astype(np.float32))
        sil = ndi.gaussian_filter(sil, 3); t *= (1 - .55 * sil)[..., None]
        fold = .72 + .28 * np.sin(x * 2 * np.pi * 9 + np.sin(y * 5) * .6)
        width = .2 + .07 * np.sin(np.pi * np.clip(y, 0, 1)) - .06 * np.cos(y * 6)
        cur = ndi.gaussian_filter(((x < width) | (x > 1 - width)).astype(np.float32), 1.2)
        cc = np.array([[.95, .42, .16], [.95, .60, .28], [.85, .30, .14], [.95, .66, .38]][k]) * (fold * (.45 + .5 * g))[..., None]
        t = t * (1 - cur[..., None]) + cc * cur[..., None]
        oy, ox = divmod(k, 2); c[oy * H:oy * H + H, ox * H:ox * H + H] = t
    return [np.clip(c, 0, 1), np.dstack([np.full((S, S), .5), np.full((S, S), .5), np.ones((S, S))]).astype(np.float32), np.full((S, S), .18, np.float32), np.full((S, S), .5, np.float32), np.ones((S, S), np.float32)]
def make_hay():
    t = ph('reed_roof_03'); out = []
    for a in t:
        # keep only the straw part and close the seam with a cross blend
        q = a[int(S * .30):]; h = q.shape[0]; b = 60; m = q[:h - b].copy(); w = np.linspace(0, 1, b).reshape((-1, 1) + (1,) * (q.ndim - 2)).astype(np.float32)
        m[:b] = m[:b] * w + q[h - b:] * (1 - w)
        im = [np.asarray(Image.fromarray((m[..., i] * 255).astype(np.uint8)).resize((S, S), Image.LANCZOS)).astype(np.float32) / 255 for i in range(3)] if q.ndim == 3 else [np.asarray(Image.fromarray((m * 255).astype(np.uint8)).resize((S, S), Image.LANCZOS)).astype(np.float32) / 255]
        out.append(np.dstack(im) if q.ndim == 3 else im[0])
    return out

L = [
 ('snow', grade(acg('Snow010A'), .35, (.955, .985, 1.03), .80, .8, .7)),
 ('rock', grade(ph('rock_boulder_dry'), .35, (.94, 1., 1.09), .20, 1.25, .5)),
 ('cliff', grade(ph('marble_cliff_06'), .30, (.95, 1., 1.08), .165, 1.05, .6)),
 ('bark', grade(ph('pine_bark'), .55, (1.02, 1, .97), .075, 1., .4)),
 ('plank', grade(ph('weathered_brown_planks'), .95, (1.05, 1, .93), .135, 1.1, .4)),
 ('siding', grade(ph('weathered_plank_siding'), 1.25, (1.12, 1, .84), .085, 1.1, .3)),
 ('timber', grade(ph('rough_wood'), 1.3, (1.22, 1, .76), .135, 1.15, .5)),
 ('logend', make_logend()),
 ('stone', grade(ph('castle_wall_slates'), .5, (.98, 1, 1.03), .20, 1.1, .4)),
 ('plaster', make_plaster()),
 ('shingle', grade(ph('roof_slates_02'), .8, (1.02, 1, .97), .13, 1.15, .4)),
 ('rust', grade(ph('rusty_metal_04'), .85, (1, 1, 1), .10, 1., .3)),
 ('metal', grade(ph('green_metal_rust'), .05, (1, 1, 1), .55, 1.2, .3)),
 ('cloth', grade(ph('rough_linen'), .05, (1, 1, 1), .62, 1.3, .2)),
 ('rope', make_rope()),
 ('hay', grade(make_hay(), .95, (1.12, 1, .72), .30, 1.0, .5)),
 ('ice', grade(acg('Ice003'), .8, (.72, 1., 1.25), .30, 1., .2)),
 ('glow', make_glow()),
 ('cedar', grade(ph('japanese_cedar_planks'), .72, (1, 1.04, 1.1), .24, 1.1, .5)),
 ('paint', grade(ph('white_planks_clean'), .1, (1, 1, 1), .60, 1.3, .2)),
]
n = len(L); D = np.zeros((S * n, S, 3), np.uint8); N = D.copy(); Hh = D.copy()
for i, (name, t) in enumerate(L):
    d, nn, r, h, ao = t
    d = d * (.45 + .55 * ao[..., None]); h = (h - h.min()) / max(1e-4, np.ptp(h))
    r = np.clip(r, .12, 1)
    s = slice(i * S, i * S + S)
    D[s] = (srgb(d) * 255 + .5).astype(np.uint8); N[s] = (np.dstack([nn[..., 0], nn[..., 1], r]) * 255 + .5).clip(0, 255).astype(np.uint8); Hh[s] = (np.dstack([h, ao, h]) * 255).clip(0, 255).astype(np.uint8)
    print(i, name, 'mean lin lum %.3f' % lum(d).mean(), 'rough %.2f' % r.mean())
Image.fromarray(D).save(f'{OUT}/solid_d.webp', quality=88, method=5); Image.fromarray(N).save(f'{OUT}/solid_n.webp', quality=90, method=5); Image.fromarray(Hh).save(f'{OUT}/solid_h.webp', quality=80, method=5)
prev = Image.new('RGB', (S // 2 * 10, S // 2 * ((n + 9) // 10) * 2))
for i in range(n): prev.paste(Image.fromarray(D[i * S:i * S + S]).resize((S // 2, S // 2)), (i % 10 * S // 2, i // 10 * S)); prev.paste(Image.fromarray(N[i * S:i * S + S]).resize((S // 2, S // 2)), (i % 10 * S // 2, i // 10 * S + S // 2))
prev.save(f'{DL}/../work/solid_prev.png'); print(os.popen(f'ls -la {OUT}').read())

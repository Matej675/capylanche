"""Assembles the snow-laden conifers from the foliage atlas: drooping tent-shaped boughs, hanging curtains, dark core, trunk.
usage: python prop_trees.py            -> public/models/props/trees.glb (LOD0, LOD1; LOD2 is the runtime impostor)
"""
import sys
from prop_common import *

def tile_uv(i, u, v):
    """u, v in 0..1 with v up. Atlas is 4 x 2 with row 0 on top."""
    y, x = divmod(i, 4); m = .006; u = m + (1 - 2 * m) * np.asarray(u, float); v = m + (1 - 2 * m) * np.asarray(v, float); return np.stack([(x + u) / 4, 1 - (y + 1 - v) / 2], -1)
def fgeo(PG, UVG, C, wind, Nr, flip=False):
    """Card grid with custom normals. C (n, m) occlusion, wind (n, m) flutter weight, Nr (n, m, 3) normals."""
    n, m, _ = PG.shape; i = np.arange((n - 1) * m).reshape(n - 1, m)[:, :-1].ravel(); F = np.vstack([np.column_stack([i, i + 1, i + m + 1]), np.column_stack([i, i + m + 1, i + m])])
    if flip: F = F[:, ::-1]
    c = np.ones((n * m, 4)); c[:, :3] = np.asarray(C).reshape(n * m, -1); D = np.zeros((n * m, 4)); D[:, 2] = np.clip(np.asarray(wind).ravel(), 0, 255)
    return Geo(PG.reshape(-1, 3), F, nz(Nr.reshape(-1, 3)), UVG.reshape(-1, 2), c, D)

def bough(p0, az, L, W, pitch, droop, tile, na=4, nu=4, fold=.62, tip=.35, height=1., seedv=0., occ=1., axis_r=0.):
    """One bough: starts at p0, heads out along azimuth az, first at pitch, then droops. Cross-section is a soft tent so the side view shows a snow ridge above a needle fringe."""
    out = np.array([math.sin(az), 0, math.cos(az)]); side = np.array([math.cos(az), 0, -math.sin(az)]); up = np.array([0, 1., 0]); pts = [np.array(p0, float)]; dirs = []; a = pitch
    for i in range(na):
        t = (i + .5) / na; ang = pitch - droop * (t ** 1.15) + tip * max(0, t - .7) / .3 * .5; d = out * math.cos(ang) + up * math.sin(ang); dirs.append(d); pts.append(pts[-1] + d * L / na)
    PG, UVG, N, C, Wd = [], [], [], [], []
    for i in range(na + 1):
        t = i / na; d = nz(dirs[min(i, na - 1)] + dirs[max(i - 1, 0)]); nrm = nz(np.cross(d, side)); nrm = nrm if nrm[1] > 0 else -nrm; row, uv, no, co, wi = [], [], [], [], []
        for j in range(nu + 1):
            u = j / nu * 2 - 1; au = abs(u); drop = fold * (au ** 1.45) * (.75 + .5 * t); sp = math.sqrt(max(.2, 1 - .42 * fold ** 2 * au)); p = pts[i] + side * u * W / 2 * sp - nrm * drop * W / 2 * (.55) - up * drop * W / 2 * .55
            row.append(p); uv.append([(u + 1) / 2, .01 + .985 * t]); nn = nz(nrm * (1 - .45 * au) + side * u * .75 + out * .55 * t + up * .15); no.append(nn)
            co.append(np.clip((.34 + .66 * t ** .7) * (1 - .10 * au) * occ, 0, 1)); wi.append(255 * (.15 + .85 * t) * t * min(1, L / 2.2))
        PG.append(row); UVG.append(uv); N.append(no); C.append(co); Wd.append(wi)
    uv = np.array(UVG); return fgeo(np.array(PG), tile_uv(tile, uv[..., 0], uv[..., 1]), np.array(C)[..., None] * np.array([1, 1, 1.]), np.array(Wd), np.array(N), flip=True)
def curtain(c, az, W, H, occ=.6, tilt=.12, bend=.10, nu=2):
    """Hanging twigs around the trunk, facing outwards."""
    out = np.array([math.sin(az), 0, math.cos(az)]); side = np.array([math.cos(az), 0, -math.sin(az)]); PG, UVG, N, C, Wd = [], [], [], [], []
    for i, v in enumerate((0, 1.)):
        PG.append([c + side * u * W / 2 + np.array([0, v * H, 0]) - out * (bend * W * u * u) + out * tilt * H * (1 - v) for u in np.linspace(-1, 1, nu + 1)]); UVG.append([[(u + 1) / 2, .08 + v * .84] for u in np.linspace(-1, 1, nu + 1)]); N.append([nz(out + side * u * .5 + [0, .35, 0]) for u in np.linspace(-1, 1, nu + 1)]); C.append([occ * (.75 + .25 * (1 - v))] * (nu + 1)); Wd.append([60 * (1 - v)] * (nu + 1))
    uv = np.array(UVG); return fgeo(np.array(PG), tile_uv(3, uv[..., 0], uv[..., 1]), np.array(C)[..., None] * np.ones(3), np.array(Wd), np.array(N))
def core(H, y0, R, seg=7, rows=5, seed=0):
    """Ragged dark cone inside the crown: gaps between boughs show deep shade, not sky. Uses needle texels from the curtain tile."""
    r = np.random.default_rng(seed); PG, UVG, N = [], [], []
    for i in range(rows + 1):
        t = i / rows; row, uv, nn = [], [], []
        for j in range(seg + 1):
            a = j / seg * 2 * np.pi; rr = R(y0 + (H - y0) * t) * (.50 + .12 * (((i + j) % 2) - .5)); row.append([math.sin(a) * rr, y0 + (H * .96 - y0) * t, math.cos(a) * rr]); uv.append([.15 + .7 * ((j % 2)), .55 + .25 * (i % 2)]); nn.append([math.sin(a), .45, math.cos(a)])
        PG.append(row); UVG.append(uv); N.append(nn)
    uv = np.array(UVG); PG = np.array(PG); g = fgeo(PG, tile_uv(3, uv[..., 0], uv[..., 1]), np.full(PG.shape[:2] + (1,), .33) * np.ones(3), np.zeros(PG.shape[:2]), np.array(N)); g.D[:, 3] = 1; return g
def trunk(H, r0, seg=7, top=.9, rows=5, seed=0, flare=1.35):
    r = np.random.default_rng(seed); ys = np.linspace(-.35, H * top, rows + 1); ph = r.uniform(0, 6); path = np.column_stack([.012 * H * np.sin(ys / H * 4 + ph), ys, .012 * H * np.cos(ys / H * 3 + ph)]); path[:2, [0, 2]] *= .3
    rad = r0 * (1 - np.clip(ys / H, 0, 1)) ** .85 + .012; rad[0] *= flare * 1.1; rad[1] *= 1.05; g = tube(path, rad, seg, 'bark', (1.05, 1, .95), snow=.55, wob=.08, up=(0, 0, 1)); g.C[:, :3] *= np.clip(.55 + .45 * (1 - g.P[:, 1:2] / H * 1.5), .35, 1); return g

def pine(H, R0, seed, tiles, y0=.9, step=.55, per=(7, 4), pitch=(-.18, .42), droop=(.50, .75), fat=.62, taper=.92, lod=0, bulge=.0, fold=.62, r0=None, lean=0., small=False):
    r = np.random.default_rng(seed); fol, sol = Geo(), Geo()
    rad = lambda y: R0 * np.clip(1 - (y - y0) / (H - y0), .0, 1) ** taper * (1 + bulge * math.sin(math.pi * np.clip((y - y0) / (H - y0), 0, 1))) + .10
    if lod == 0:
        y, az = y0, r.uniform(0, 6); k = 0
        while y < H * .90:
            q = (y - y0) / (H - y0); Rr = rad(y); n = max(4, int(round(per[0] + (per[1] - per[0]) * q)))
            for i in range(n):
                a = az + (i + r.uniform(-.22, .22)) / n * 2 * np.pi; big = r.uniform(.80, 1.14); L = Rr * big / math.cos(.35); p = np.array([math.sin(a), 0, math.cos(a)]) * .04 + [0, y + r.uniform(-.3, .3) * step, 0]
                pi_ = pitch[0] + (pitch[1] - pitch[0]) * q ** 1.4 + r.uniform(-.08, .08); dr = droop[0] + (droop[1] - droop[0]) * q + r.uniform(-.1, .15); W = max(.42, L * fat * r.uniform(.88, 1.15) * (1 + .35 * q)); fine = L > 1.15
                fol.add(bough(p, a, L, W, pi_, dr, tiles[r.integers(len(tiles))], 4 if fine else 3, 4 if L > .8 else 2, fold * r.uniform(.85, 1.15), occ=1. - .22 * (1 - q)))
            az += 2.4; y += step * (1.08 - .46 * q); k += 1
        yy = y0 + .1
        while yy < H * .72:
            Rr = rad(yy) * .62; n = 5 if Rr > .5 else 4; a0 = r.uniform(0, 6)
            for i in range(n): a = a0 + i / n * 2 * np.pi; fol.add(curtain(np.array([math.sin(a) * Rr, yy - .55 * step, math.cos(a) * Rr]), a, Rr * 1.75, step * 1.9, .62, nu=1))
            yy += step * 1.45
        fol.add(core(H, y0 - .1, rad, 7, 5, seed)); sol.add(trunk(H, r0 or H * .021, 7, .9, 4, seed)); sp = 4
    else:
        y, az = y0, r.uniform(0, 6); st = step * 1.95
        while y < H * .88:
            q = (y - y0) / (H - y0); Rr = rad(y); n = 6 if q < .45 else (5 if q < .7 else 4)
            for i in range(n):
                a = az + (i + r.uniform(-.15, .15)) / n * 2 * np.pi; L = Rr * r.uniform(.92, 1.1) / math.cos(.35); W = L * fat * 1.75 * (1 + .1 * q)
                fol.add(bough([0, y + r.uniform(-.25, .25) * st, 0], a, L, W, pitch[0] + (pitch[1] - pitch[0]) * q ** 1.4, droop[0] + (droop[1] - droop[0]) * q, tiles[r.integers(len(tiles))], 2, 2, fold * 1.1, occ=1. - .22 * (1 - q)))
            az += .62; y += st * (1.05 - .42 * q)
        fol.add(core(H, y0 - .1, lambda y: rad(y) * 1.12, 6, 3, seed)); sol.add(trunk(H, r0 or H * .021, 5, .75, 2, seed)); sp = 3
    # top spire: crossed upright cards
    hs = min(2.3, H * .20); ws = hs * .80
    for i in range(sp):
        a = i * np.pi / sp + .3; s = np.array([math.cos(a), 0, -math.sin(a)]); f = np.array([math.sin(a), 0, math.cos(a)]); y1 = H - hs; PG = np.array([[s * u * ws / 2 + [0, y1 + v * hs, 0] for u in (-1, 0, 1)] for v in (0, 1)]); uv = np.array([[[(u + 1) / 2, v] for u in (-1, 0, 1)] for v in (0, 1)]); N = np.array([[nz(s * u * .9 + f * .5 + [0, .6, 0]) for u in (-1, 0, 1)] for v in (0, 1)])
        fol.add(fgeo(PG, tile_uv(4, uv[..., 0], uv[..., 1]), np.full((2, 3, 1), .92) * np.ones(3), np.full((2, 3), 20.), N))
    if lean:
        for g in (fol, sol): g.P[:, 0] += lean * (np.clip(g.P[:, 1], 0, None) / H) ** 2 * H
    return {'foliage': fol, 'solid': sol}
def dead(H, seed, lod):
    r = np.random.default_rng(seed); sol, fol = Geo(), Geo(); n = 9 if lod == 0 else 4; ys = np.linspace(-.3, H, n + 1); ph = r.uniform(0, 6); path = np.column_stack([.03 * H * np.sin(ys / H * 5 + ph) * ys / H, ys, .02 * H * np.cos(ys / H * 4) * ys / H]); rad = .021 * H * (1 - np.clip(ys / H, 0, 1)) ** .75 + .02; rad[0] *= 1.4
    sol.add(tube(path, rad, 9 if lod == 0 else 5, 'bark', (1.25, 1.2, 1.15), caps=True, wob=.12, up=(0, 0, 1), snow=.8, endlayer='timber'))
    c = lambda y: np.array([np.interp(y, ys, path[:, k]) for k in range(3)])
    for i in range(22 if lod == 0 else 9):
        y = H * (.22 + .74 * (i + r.uniform(0, .8)) / (22 if lod == 0 else 9)); a = i * 2.4 + r.uniform(-.4, .4); L = H * .19 * (1.25 - y / H) * r.uniform(.5, 1.25); o = np.array([math.sin(a), 0, math.cos(a)]); p0 = c(y); k = 4 if lod == 0 else 2; t = np.linspace(0, 1, k)[:, None]; pp = p0 + o * L * t + np.array([0, 1, 0]) * L * (.15 * t - .55 * t * t)
        rr = (.007 * H * (1.1 - y / H) + .012) * (1 - .8 * t[:, 0]); sol.add(tube(pp, rr, 5 if lod == 0 else 3, 'bark', (1.2, 1.15, 1.1), snow=1.))
        if lod == 0:
            # snow lying along the upper side of the limb
            sn = tube(pp[:-1] * .5 + pp[1:] * .5 + [0, rr.mean() * .9, 0], [rr[0] * 1.15, rr[0] * 1.3, rr[0] * .4], 5, 'snow'); sol.add(sn)
        s = np.array([o[2], 0, -o[0]]); w = L * .95; base = p0 + o * L * .22; tipd = nz(pp[-1] - p0); PG = np.array([[base + s * u * w / 2 + tipd * L * 1.05 * v for u in (-1, 1)] for v in (0, 1)]); uv = np.array([[[(u + 1) / 2, v] for u in (-1, 1)] for v in (0, 1)]); fol.add(fgeo(PG, tile_uv(5, uv[..., 0], uv[..., 1]), np.ones((2, 2, 3)), np.array([[0, 0], [90, 90]]), np.tile(nz(np.array([0, 1, .1]) + o * .4), (2, 2, 1))))
    return {'solid': sol, 'foliage': fol}

SPEC = {
 'pine_a': dict(H=12.2, R0=2.65, seed=5, tiles=(0, 1, 2), y0=.95, step=.70, per=(7, 4)),
 'pine_b': dict(H=9.2, R0=2.35, seed=12, tiles=(1, 0), y0=.75, step=.62, per=(7, 4), bulge=.12, fat=.68),
 'pine_c': dict(H=14.0, R0=2.35, seed=31, tiles=(0, 2, 1), y0=1.7, step=.78, per=(7, 4), taper=.80, fat=.66),
 'pine_small': dict(H=3.4, R0=1.15, seed=44, tiles=(7, 1), y0=.28, step=.36, per=(6, 4), fat=.74),
}
if __name__ == '__main__':
    props = {}
    for n, s in SPEC.items():
        props[n] = dict(lods=[pine(**s, lod=0), pine(**s, lod=1)], extra=dict(impostor=True))
    props['pine_dead'] = dict(lods=[dead(8.2, 3, 0), dead(8.2, 3, 1)], extra=dict(impostor=True))
    pack(props, f'{OUT_MODELS}/trees.glb')

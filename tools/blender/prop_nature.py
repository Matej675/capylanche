"""Rocks and cliffs from CC0 photogrammetry shapes (decimated, re-shaped, real snow caps), ice pieces and cave crystals.
usage: python prop_nature.py <folder with the Poly Haven gltf downloads>  -> nature.glb
"""
import sys
from prop_common import *
MOD = sys.argv[1]
def lap_noise(P, amp, freq, seed): return P + np.stack([noise3.fbm(P * freq + seed * 7.1 + k * 31, 3) for k in range(3)], 1) * amp
def normals_from(P, HP, HN):
    from scipy.spatial import cKDTree
    d, i = cKDTree(HP).query(P, k=6); return nz(HN[i].mean(1))
def rock_geo(P, F, tris, layer, HP, HN, tint=(1, 1, 1), hn=.65):
    p, f = decimate(P, F, tris); n = nz(vnormals(p, f) * (1 - hn) + normals_from(p, HP, HN) * hn); return Geo(p, f, n, np.zeros((len(p), 2)), layer=layer, color=tint)
def bottom_cut(P, F, y=-.35):
    keep = (P[F][:, :, 1] > y).any(1); F = F[keep]; u = np.unique(F); r = -np.ones(len(P), int); r[u] = np.arange(len(u)); return P[u], r[F]
def rock(name, size, sink, R=None, squash=(1, 1, 1), seed=0, tris=(1100, 260), thick=.16, layer='rock', edge=None, tint=(1, 1, 1), slope=.60):
    P, F = load_gltf(f'{MOD}/{name}.gltf'); P, F = weld(P, F, 1e-5); P = P - (P.min(0) + P.max(0)) / 2; P = P / np.ptp(P, axis=0).max() * size
    if R is not None: P = P @ np.asarray(R).T
    P = P * np.array(squash); P[:, 1] -= P[:, 1].min() + sink; P, F = decimate(P, F, 14000); P, F = bottom_cut(P, F, -.3); HN = vnormals(P, F); lods = []; cell = max(.05, size / 42)
    body = Geo(P, F, HN, np.zeros((len(P), 2)), layer=layer)
    cap = snow_field([body], cell, thick, edge or size * .11, slope, target=2600, sink=.02 + size * .006, noise=.45, seed=seed, minarea=(size * .16) ** 2, smooth=1.4, ymin=.02, nscale=2.2 / size)
    for k, t in enumerate(tris):
        g = rock_geo(P, F, int(t * .62), layer, P, HN, tint)
        c = cap.copy()
        if c.tris: p, f = decimate(c.P, c.F, int(t * .38)); c = Geo(p, f, nz(vnormals(p, f) * .5 + normals_from(p, cap.P, cap.N) * .5), np.zeros((len(p), 2)), layer='snow')
        if k == 0: bake_ao([g, c], rays=24, dist=size * .7, floor=.35); ref = (np.vstack([g.P, c.P]), np.vstack([g.C, c.C]))
        else: transfer([g, c], ref)
        lods.append({'rock': Geo().add(g, c)})
    return dict(lods=lods)
def transfer(gs, ref):
    from scipy.spatial import cKDTree
    t = cKDTree(ref[0])
    for g in gs:
        if g.tris: d, i = t.query(g.P, k=3); g.C = ref[1][i].mean(1)
def cliff(name, height, width=None, depth=None, seed=0, tris=(3000, 620), thick=.55, R=None, base=.8, layer='cliff', mirror=False, edge=1.0, extra=None):
    """Scanned rock face, scaled to a trackside wall. Faces +Z. The back is closed by a snowy slope so it never looks like a film set."""
    P, F = load_gltf(f'{MOD}/{name}.gltf'); P, F = weld(P, F, 1e-5)
    if R is not None: P = P @ np.asarray(R).T
    P = P - (P.min(0) + P.max(0)) / 2; e = np.ptp(P, axis=0); s = height / e[1]; P = P * [(width / e[0]) if width else s, s, (depth / e[2]) if depth else s]
    if mirror: P[:, 0] *= -1; F = F[:, ::-1]
    P, F = decimate(P, F, 60000); lo, hi = P.min(0), P.max(0); P[:, 1] -= lo[1] + base; P[:, 2] -= hi[2] * .55; HN = vnormals(P, F)
    H = P[:, 1].max(); W = np.ptp(P[:, 0]); D = np.ptp(P[:, 2])
    # back slope: a rounded snow bank from the top edge down behind
    nx, nz_ = 15, 6; xs = np.linspace(P[:, 0].min(), P[:, 0].max(), nx); top = []
    for x in xs:
        m = np.abs(P[:, 0] - x) < W / nx; q = P[m]; k = np.argsort(q[:, 1])[-max(6, len(q) // 60):]; top.append([x, np.median(q[k, 1]), np.median(q[k, 2])])
    top = np.array(top); bank = np.zeros((nz_, nx, 3))
    for j in range(nz_):
        t = j / (nz_ - 1); bank[j] = top + np.array([0, 0, 1]) * (-(D * .25 + H * .55) * t)[..., None] if False else np.column_stack([top[:, 0] * (1 - .25 * t * t), top[:, 1] * (1 - t ** 1.6) - .4 - .6 * t + (.35 if 0 < j < nz_ - 1 else 0), top[:, 2] - (D * .3 + H * .5) * t])
    bank[0, :, 1] -= .3; bank[0, :, 2] += .5
    body = Geo(P, F, HN, np.zeros((len(P), 2)), layer=layer); bk = grid(bank, 'snow', flip=False); bk = bk if bk.N[:, 1].mean() > 0 else grid(bank, 'snow', flip=True)
    cap = snow_field([body, bk], max(.16, W / 110), thick, edge, .52, target=5200, sink=.10, noise=.5, seed=seed, minarea=.5, smooth=1.3, ymin=.3, jump=.55, nscale=.35); lods = []
    for k, t in enumerate(tris):
        g = rock_geo(P, F, int(t * .62), layer, P, HN); p, f = decimate(cap.P, cap.F, int(t * .34)); c = Geo(p, f, nz(vnormals(p, f) * .5 + normals_from(p, cap.P, cap.N) * .5), np.zeros((len(p), 2)), layer='snow'); b = bk.copy()
        if k == 0: bake_ao([g, c, b], rays=24, dist=5., floor=.34); ref = (np.vstack([g.P, c.P, b.P]), np.vstack([g.C, c.C, b.C]))
        else: transfer([g, c, b], ref)
        lods.append({'rock': Geo().add(g, c, b)})
    return dict(lods=lods, extra=dict(cull=1100))

def crystal(p, d, L, r, sides=6, seed=0, layer='ice', emit=0, tip=.28, tint=(1, 1, 1)):
    """Six-sided prism with a pointed, slightly skewed end."""
    rr = np.random.default_rng(seed); fr = frame(d); a = np.sort(np.arange(sides) / sides * 2 * np.pi + rr.uniform(-.18, .18, sides)); k = rr.uniform(.82, 1.12, sides); g = Geo(); rings = []
    for t, q in ((0, .82), (.12, 1), (1 - tip, .94)): rings.append([p + fr[:, 2] * (L * t + (rr.uniform(-.06, .06) * L if t > .5 else 0)) + (fr[:, 0] * math.cos(x) + fr[:, 1] * math.sin(x)) * r * q * w for x, w in zip(a, k)])
    apex = p + fr[:, 2] * L + fr[:, 0] * r * rr.uniform(-.3, .3) + fr[:, 1] * r * rr.uniform(-.3, .3); P, F = [], []
    for i in range(2):
        for j in range(sides): q = len(P); P += [rings[i][j], rings[i][(j + 1) % sides], rings[i + 1][(j + 1) % sides], rings[i + 1][j]]; F += [[q, q + 1, q + 2], [q, q + 2, q + 3]]
    for j in range(sides): q = len(P); P += [rings[2][j], rings[2][(j + 1) % sides], apex]; F.append([q, q + 1, q + 2])
    g = Geo(P, F, np.zeros((len(P), 3)), np.zeros((len(P), 2)), layer=layer, emit=emit, color=tint).smooth(18); return g
def spire(H, r, seed, n=1, tris=(1100, 260), sub=()):
    """Melted and refrozen ice pinnacle."""
    rr = np.random.default_rng(seed); cols = [(0, 0, H, r)] + [(x, z, h, q) for x, z, h, q in sub]; pieces = []
    for x, z, h, q in cols:
        ys = np.linspace(-.4, h, 26); t = np.clip(ys / h, 0, 1); rad = q * ((1 - t) ** .72 * (1 + .18 * np.sin(t * 13 + seed)) + .015); path = np.column_stack([x + .10 * h * np.sin(t * 2.6 + seed) * t, ys, z + .08 * h * np.cos(t * 2 + seed) * t]); pieces.append(tube(path, rad, 14, 'ice', caps=True, up=(0, 0, 1)))
    P = np.vstack([g.P for g in pieces]); F = []; o = 0
    for g in pieces: F.append(g.F + o); o += len(g.P)
    P, F = weld(P, np.vstack(F), 1e-4); P, F = remesh(P, F, r * .10); a = np.arctan2(P[:, 0], P[:, 2]); N = vnormals(P, F); fl = np.abs(np.sin(a * 5 + noise3(P * .8) * 3)) ** 1.5; P = P + N * (fl[:, None] - .5) * r * .16 + N * noise3.fbm(P * [2.2, .8, 2.2] / r, 3)[:, None] * r * .14
    P, F = bottom_cut(P, F, -.3); HN = vnormals(P, F); body = Geo(P, F, HN, np.zeros((len(P), 2)), layer='ice'); cap = snow_field([body], r * .11, .10, .22, .5, target=500, sink=.03, seed=seed, minarea=.05, ymin=.05); lods = []
    for k, t in enumerate(tris):
        g = rock_geo(P, F, int(t * .75), 'ice', P, HN, hn=.75); g.C[:, 3] = 1; c = cap.copy()
        if c.tris: p, f = decimate(c.P, c.F, int(t * .25)); c = Geo(p, f, vnormals(p, f), np.zeros((len(p), 2)), layer='snow')
        if k == 0: bake_ao([g, c], rays=20, dist=1.5, floor=.55); ref = (np.vstack([g.P, c.P]), np.vstack([g.C, c.C]))
        else: transfer([g, c], ref)
        lods.append({'ice': Geo().add(g, c)})
    return dict(lods=lods)
def icicle_cluster(W, n, lmax, seed, tris2=True):
    """Hangs down from y = 0 (attach the origin to an edge or ceiling). Runs along X."""
    out = []
    for seg in (7, 4):
        rr = np.random.default_rng(seed); g = Geo(); rows = n if seg == 7 else n
        for i in range(rows):
            x = (i + rr.uniform(.1, .9)) / n * W - W / 2; big = rr.beta(1.2, 2.4) * (1 - .6 * abs(2 * x / W) ** 2); L = lmax * (.18 + .82 * big); r = .028 + .085 * L / lmax * lmax ** .5; z = rr.uniform(-.12, .12); t = np.linspace(0, 1, 6 if seg == 7 else 3); w = rr.uniform(-.03, .03) * L
            rad = r * (1 - t) ** .75 * (1 + .12 * np.sin(t * 17 + i)) + .002; g.add(tube(np.column_stack([x + w * t ** 2, .12 - (L + .12) * t, z + 0 * t]), rad, seg, 'ice', snow=0))
        # frozen root that ties the cluster together
        xs = np.linspace(-W / 2, W / 2, 13 if seg == 7 else 6); g.add(tube(np.column_stack([xs, .06 + .03 * np.sin(xs * 5), 0 * xs]), .13 * (1 - (2 * xs / W) ** 4) + .02, 6 if seg == 7 else 4, 'ice', snow=.8)); g.C[:, :3] *= np.clip(1 + g.P[:, 1:2] / lmax * .15, .7, 1); out.append({'ice': g})
    return dict(lods=out, extra=dict(cull=170))
def crystals(seed, n, H, spread, col=(1, 1, 1)):
    lods = []
    for l in range(2):
        rr = np.random.default_rng(seed); g = Geo()
        for i in range(n):
            a = i * 2.4 + rr.uniform(-.3, .3); d = spread * math.sqrt(i / n); L = H * (1 - .62 * (i / n)) * rr.uniform(.75, 1.1); r = L * rr.uniform(.10, .15); o = np.array([math.sin(a) * d, -.12, math.cos(a) * d]); dr = nz(np.array([math.sin(a) * (.2 + .9 * i / n), 1, math.cos(a) * (.2 + .9 * i / n)])); small = l == 1 and i > n * .55
            if not small: g.add(crystal(o, dr, L, r, 6 if l == 0 else 4, seed + i, emit=150, tint=col))
        y = np.clip(g.P[:, 1] / H, 0, 1); g.C[:, :3] *= (.55 + .6 * y)[:, None]; g.D[:, 1] = np.clip(70 + 170 * (1 - y), 0, 255); lods.append({'ice': g.set(snow=0)})
    return dict(lods=lods, extra=dict(cull=260))

if __name__ == '__main__':
    pr = {}; only = sys.argv[2].split(',') if len(sys.argv) > 2 else None
    S = {
     'rock_a': lambda: rock('namaqualand_boulder_06', 1.25, .16, seed=1, tris=(620, 170), thick=.13),
     'rock_b': lambda: rock('namaqualand_boulder_04', 2.3, .30, seed=2, tris=(900, 220), thick=.20),
     'rock_c': lambda: rock('boulder_01', 3.1, .45, R=rotY(.6), squash=(1, 1.1, 1), seed=3, tris=(1300, 300), thick=.24),
     'rock_d': lambda: rock('namaqualand_boulder_03', 4.2, .55, R=rotY(1.2), squash=(1, 1.15, 1), seed=4, tris=(1400, 320), thick=.30),
     'rock_e': lambda: rock('moon_rock_03', 5.4, .60, squash=(1, 1.05, 1), seed=5, tris=(1500, 340), thick=.34),
     'cliff_a': lambda: cliff('namaqualand_cliff_02', 15., 26., 9., seed=6, base=1.2),
     'cliff_b': lambda: cliff('mountainside', 24., 22., 10., seed=7, base=1.6, thick=.6),
     'cliff_c': lambda: cliff('namaqualand_cliff_01', 19., 28., 10., seed=8, base=1.4, thick=.6),
     'ice_spire_a': lambda: spire(5.2, .85, 2, sub=((1.0, .35, 2.7, .55), (-.75, .7, 1.7, .45))),
     'ice_spire_b': lambda: spire(3.1, .75, 5, sub=((-.8, -.3, 2.2, .5), (.55, .75, 1.2, .4), (1.2, -.2, .8, .35)), tris=(900, 220)),
     'ice_boulder': lambda: ice_boulder(),
     'icicles_a': lambda: icicle_cluster(3.0, 17, 1.5, 3), 'icicles_b': lambda: icicle_cluster(4.2, 15, 3.1, 8),
     'cave_crystal_a': lambda: crystals(3, 11, 1.9, .62), 'cave_crystal_b': lambda: crystals(9, 16, 3.2, 1.15, (.92, 1, 1.08)),
    }
    def ice_boulder():
        d = rock('namaqualand_boulder_05', 2.4, .3, seed=9, tris=(900, 220), thick=.18, layer='ice'); return dict(lods=[{'ice': l['rock']} for l in d['lods']])
    for k, f in S.items():
        if only and k not in only: continue
        pr[k] = f(); print(k, flush=True)
    pack(pr, f'{OUT_MODELS}/nature{"_test" if only else ""}.glb')

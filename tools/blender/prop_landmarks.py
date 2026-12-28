"""Two places nobody forgets: a hollow giant of a tree lying over the road, and an old ship frozen into the lake.
  python tools/blender/prop_landmarks.py <display font .ttf>      -> public/models/props/landmarks.glb
"""
import sys
from prop_track import *
from prop_village import lantern, pane
from prop_common import _bpy
from mathutils import Vector as _V
ORANGE, CREAM, RED, TEAL, GOLD = (1.45, .62, .18), (1.40, 1.26, .98), (1.10, .13, .07), (.12, .62, .66), (1.5, .95, .25)
wood, bark, pale = (1.30, .86, .50), (1.02, .86, .70), (1.62, 1.18, .74)

def n1(*a, seed=0): return float(noise3(np.array([a[0], a[1] if len(a) > 1 else 0., seed * 3.17 + (a[2] if len(a) > 2 else 0.)])))
def curve(path, rr, k):
    """Catmull-Rom through the points: roots bend, they never have a corner."""
    p = np.column_stack([np.array(path, float), rr]); q = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]); out = []
    for i in range(1, len(q) - 2):
        for t in np.arange(k) / k: a, b, c, d = q[i - 1:i + 3]; out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out = np.array(out + [p[-1]]); return out[:, :3], np.maximum(out[:, 3], .02)
def sm(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def skirt(sn, under):
    """The broken edge of a snow cap: from its border down into the wood, so that nobody sees it float."""
    from prop_common import bvh_of
    from collections import Counter
    b = bvh_of(under); E = Counter(); O_ = {}
    for t in sn.F:
        for i in range(3): p, q = int(t[i]), int(t[(i + 1) % 3]); E[frozenset((p, q))] += 1; O_[frozenset((p, q))] = (p, q)
    V, F, N, UV = [], [], [], []
    def foot(p):
        for up in (.05, .6):
            h = b.ray_cast(_V((p[0], p[1] + up, p[2])), _V((0, -1, 0)), 2.2)
            if h[0] is not None: return min(h[0].y - .12, p[1] - .10)
        return p[1] - .55
    for k, c in E.items():
        if c != 1: continue
        p, q = O_[k]; a, d = sn.P[p], sn.P[q]; e = d - a; n = np.array([-e[2], 0, e[0]]); n = n / max(np.linalg.norm(n), 1e-6); m = sn.P[[t for t in sn.F if p in t and q in t][0]].mean(0); n = n if n @ (a - m) > 0 else -n
        ya, yd = foot(a), foot(d); w = len(V); inn = n * -.12
        V += [a, d, [d[0] + inn[0], yd, d[2] + inn[2]], [a[0] + inn[0], ya, a[2] + inn[2]]]; N += [nz(n + [0, .7, 0])] * 2 + [nz(n + [0, -.1, 0])] * 2; T = TILE['snow']; L = np.linalg.norm(e); u0 = a[0] + a[2]
        UV += [[u0 / T, a[1] / T], [(u0 + L) / T, d[1] / T], [(u0 + L) / T, yd / T], [u0 / T, ya / T]]
        f = [[w, w + 1, w + 2], [w, w + 2, w + 3]]; fn = np.cross(np.array(V[w + 1]) - V[w], np.array(V[w + 2]) - V[w]); F += f if fn @ n > 0 else [t[::-1] for t in f]
    return Geo(np.array(V, float), np.array(F), np.array(N), np.array(UV), layer='snow', snow=1.)

# ---------------------------------------------------------------- hollow giant
CY, RI, RO, HALF = 2.6, 8.55, 9.75, 15.0
def trunk(lod):
    """Lies along Z, the road runs through it. Roots at -Z where the racers go in, broken off at +Z."""
    reseed(401); hi = lod == 0; nu, nv = (52, 66) if hi else (17, 28); A0, A1 = math.radians(-34), math.radians(214); r = np.random.default_rng(12); g, ice = Geo(), Geo()
    jag = [r.uniform(0, 1) for _ in range(23)]
    def z_end(a, inner):
        k = (a - A0) / (A1 - A0) * 22; i = int(k); f = k - i; s = jag[i % 23] * (1 - abs(2 * f - 1)) ** .8 * 2.6; return HALF - .6 + s + 1.0 * n1(a * 1.3, seed=5) - (.7 if inner else 0)
    def z_beg(a, inner): return -HALF - .5 + .7 * n1(a * 1.7, seed=8) + (.5 if inner else 0)
    Pn = []
    for inner in (False, True):
        G = np.zeros((nu, nv, 3))
        for i in range(nu):
            for j in range(nv):
                a = A0 + (A1 - A0) * j / (nv - 1); lipn = 6 if hi else 2; u = max(0, i - lipn) / (nu - 1 - lipn); z = z_beg(a, inner) + (z_end(a, inner) - z_beg(a, inner)) * u; fl = sm(-7.5, -16.2, z) ** 1.5
                lobe = .5 + .5 * math.cos(8 * a + 1.1 + .5 * n1(a * 2, seed=3))
                if inner:
                    R = RI + .30 * n1(a * 3.1, z * .16, seed=1) + .16 * n1(a * 9, z * .5, seed=2) + fl * .9
                    x, y = math.cos(a) * R, CY + math.sin(a) * R
                    if y < 3.4: x = math.copysign(max(abs(x), 8.12), x)
                else:
                    ridge = 1 - abs(n1(a * 7.0 + .6 * n1(a * 2, z * .12, seed=4), z * .10, seed=6)); R = RO + .42 * n1(a * 1.7, z * .07, seed=7) + .55 * (ridge ** 2 - .45) + fl * (1.1 + 2.6 * lobe ** 1.4); th = sm(HALF - 5.5, HALF + .8, z); R = R * (1 - th) + (RI + .42 + .12 * n1(a * 9, seed=16)) * th; x, y = math.cos(a) * R, CY + math.sin(a) * R
                if i < lipn:   # the way in is a thick rolled lip and no cut edge: from the inner skin round to the outer one
                    ph = i / lipn * math.pi * .5; ri = RI + .30 * n1(a * 3.1, z * .16, seed=1) + fl * .9; ro = math.hypot(x, y - CY)
                    if not inner: q_ = ri + (ro - ri) * math.sin(ph) ** .8; x, y = math.cos(a) * q_, CY + math.sin(a) * q_; z -= math.cos(ph) * 1.15 * (1 + .25 * n1(a * 5, seed=15)) - .0
                    if inner: z -= math.cos(ph) * 1.0
                    if y < 3.4 and inner: x = math.copysign(max(abs(x), 8.12), x)
                G[i, j] = x, y, z
        Pn.append(G)
    O, I = Pn; ln = 6 if hi else 2
    for i in range(ln): k = i / ln; I[i] = O[0] * (1 - k) + I[ln] * k
    keep = np.ones((nu - 1, nv - 1), bool)
    holes = ((-3.4, 58, 3.6, 19), (6.4, 121, 2.9, 15), (9.6, 74, 1.5, 7))        # places where the wood has rotted through: light falls in
    for i in range(nu - 1):
        for j in range(nv - 1):
            c = O[i:i + 2, j:j + 2].reshape(-1, 3).mean(0); a = math.degrees(A0 + (A1 - A0) * (j + .5) / (nv - 1))
            for hz, ha, sz, sa in holes:
                if ((c[2] - hz) / sz) ** 2 + ((a - ha) / sa) ** 2 < 1 + .45 * n1(c[2] * .7, a * .09, seed=9): keep[i, j] = False
    T = TILE['bark'] * 3.2
    def sheet(G, layer, color, flip, tile, snow):
        F = []
        for i in range(nu - 1):
            for j in range(nv - 1):
                if keep[i, j]: q = i * nv + j; f = [[q, q + 1, q + nv + 1], [q, q + nv + 1, q + nv]]; F += [t[::-1] for t in f] if flip else f
        jj, ii = np.meshgrid(np.arange(nv), np.arange(nu)); uv = np.stack([jj / (nv - 1) * (A1 - A0) * RO / tile, np.concatenate([np.zeros((1, nv)), np.cumsum(np.linalg.norm(np.diff(G, axis=0), axis=2), 0)]) / tile], 2).reshape(-1, 2)
        return Geo(G.reshape(-1, 3), F, np.zeros((nu * nv, 3)), uv, layer=layer, color=color, snow=snow).smooth(80)
    def outward(m, s):   # turn the faces so that they look away from (s = 1) or towards (s = -1) the axis
        fn = m.fn(); c = m.P[m.F].mean(1) - np.array([0, CY, 0]); c[:, 2] = 0
        if ((fn * c).sum() < 0) == (s > 0): m.F = m.F[:, ::-1]; m.N *= -1
        return m
    o = outward(sheet(O, 'bark', bark, False, T, .9), 1); w_ = outward(sheet(I, 'timber', wood, False, TILE['timber'] * 3.4, 0.), -1)
    # old wood: darker streaks and pale sapwood
    k = np.array([n1(p[2] * .10, math.atan2(p[1] - CY, p[0]) * 6, seed=11) for p in w_.P]); w_.C[:, :3] *= (.86 + .34 * k)[:, None]; g.add(o, w_)
    # broken edges: at both ends and all around the holes, bright splintered wood
    B = Geo(); vs, fs, uvs = [], [], []
    def rim(p, q, a, b):
        n = len(vs); vs.extend([p, q, b, a]); L = np.linalg.norm(q - p); uvs.extend([[0, 0], [L / 2, 0], [L / 2, .6], [0, .6]]); fs.extend([[n, n + 1, n + 2], [n, n + 2, n + 3], [n, n + 2, n + 1], [n, n + 3, n + 2]])
    for i in range(nu):
        for j in range(nv - 1):
            up, dn = i > 0 and keep[i - 1, j], i < nu - 1 and keep[i, j]
            if up != dn and i > 0: rim(O[i, j], O[i, j + 1], I[i, j], I[i, j + 1])
    for i in range(nu - 1):
        for j in range(1, nv - 1):
            if keep[i, j - 1] != keep[i, j]: rim(O[i, j], O[i + 1, j], I[i, j], I[i + 1, j])
    B = Geo(np.array(vs), np.array(fs), np.zeros((len(vs), 3)), np.array(uvs), layer='timber', color=pale, snow=.3); f = B.F[::2] if False else B.F; B.F = f; B.N = np.zeros_like(B.P)
    for t in B.F[np.arange(len(B.F)) % 4 < 2]: nn = nz(np.cross(B.P[t[1]] - B.P[t[0]], B.P[t[2]] - B.P[t[0]])); c = B.P[t].mean(0); nn = nn if nn @ np.array([0, 0, np.sign(c[2]) if abs(c[2]) > 13 else 0]) + nn[1] * .2 >= 0 else -nn; B.N[t] = nn
    e = B.P[:, 2] < -13; B.D[e, 0] = LI['bark']; B.C[e, :3] = (.74, .60, .47); B.UV[e] = np.column_stack([B.P[e, 0], B.P[e, 1]]) / T      # the way in is overgrown with bark, only the broken end shows fresh wood
    h_ = np.abs(B.P[:, 2]) < 11.5; B.D[h_, 2] = 0; B.C[h_, :3] = np.array(wood)[:3] * .8; B.C[h_, 3] = 0                                         # round the holes: dark old wood
    for q in np.nonzero(h_)[0]:                                             # their light comes from the middle of the hole, not from single crooked faces
        p = B.P[q]; best = min(((p[2] - hz) ** 2 + (math.hypot(p[0], p[1] - CY) * (math.atan2(p[1] - CY, p[0]) - math.radians(ha))) ** 2, hz, ha) for hz, ha, sz, sa in holes); a = math.radians(best[2])
        B.N[q] = nz(np.array([math.cos(a) * RI, CY + math.sin(a) * RI, best[1]]) - p)
    g.add(B)
    # splinters standing out of the broken end
    def splinter(a, R, z, L, w, lean=(0, 0, 1.)):
        c = np.array([math.cos(a) * R, CY + math.sin(a) * R, z]); d = nz(np.array(lean, float)); t_ = np.array([-math.sin(a), math.cos(a), 0.]); o_ = np.array([math.cos(a), math.sin(a), 0.])
        P = np.array([c - t_ * w - o_ * w * .45, c + t_ * w - o_ * w * .35, c + o_ * w * .55, c + d * L * .62 - t_ * w * .55 + o_ * r.normal(0, .06), c + d * L * .55 + t_ * w * .45, c + d * L * .58 + o_ * w * .4, c + d * L + t_ * r.normal(0, w * .7) + o_ * r.normal(0, .12)])
        F = np.array([[0, 1, 4], [0, 4, 3], [1, 2, 5], [1, 5, 4], [2, 0, 3], [2, 3, 5], [3, 4, 6], [4, 5, 6], [5, 3, 6]]); m = P.mean(0); 
        F = np.array([f if np.cross(P[f[1]] - P[f[0]], P[f[2]] - P[f[0]]) @ (P[f].mean(0) - (c + d * L * .4)) > 0 else f[::-1] for f in F])
        return Geo(P, F, np.zeros((7, 3)), np.stack([P[:, 0] * .5 + P[:, 1] * .5, P @ d * .45], 1), layer='timber', color=np.array(pale) * r.uniform(.72, 1.05), snow=.25).smooth(35)
    def end_z(a): j = (a - A0) / (A1 - A0) * (nv - 1); j0 = min(int(j), nv - 2); f = j - j0; return O[-1, j0, 2] * (1 - f) + O[-1, j0 + 1, 2] * f
    m_ = 120 if hi else 26
    for q in range(m_):
        a = A0 + (A1 - A0) * (q + r.uniform(.1, .9)) / m_; k_ = r.uniform(0, 1); R = RI + .10 + .40 * k_; L = r.uniform(.9, 2.3) + (1.4 if q % 9 == 0 else 0); g.add(splinter(a, R, end_z(a) - .75, L, r.uniform(.16, .34) * (1 if hi else 2.2), (math.cos(a) * .06, math.sin(a) * .06, 1)))
    # the same round the holes, pointing into them
    if hi:
        for hz, ha, sz, sa in holes:
            m2 = int(19 * sz ** .5)
            for q in range(m2):
                t0 = 6.2832 * (q + r.uniform(0, .6)) / m2; a = math.radians(ha + sa * 1.22 * math.sin(t0)); z = hz + sz * 1.22 * math.cos(t0); tg = np.array([-math.sin(a), math.cos(a), 0]) * -math.sin(t0) * .8 + np.array([0, 0, -math.cos(t0) * 1.3]) + np.array([math.cos(a), math.sin(a), 0]) * r.uniform(-.25, .1); g.add(splinter(a, r.uniform(RI + .02, RI + .5), z, r.uniform(1.1, 2.1), r.uniform(.20, .38), tg))
    # roots: a crown around the way in, never in the way
    for k_, deg in enumerate(np.linspace(-14, 194, 15 if hi else 11)):
        a = math.radians(deg + r.uniform(-4, 4)); L = r.uniform(4.2, 7.2) * (1.15 if 30 < deg < 150 else 1.); R0 = RO + r.uniform(1.0, 1.9); d = np.array([math.cos(a), math.sin(a), 0]); c = np.array([0, CY, -14.6]) + d * R0 * .96; side = r.uniform(-.35, .35); t_ = np.array([-d[1], d[0], 0]) * side
        path = [c + d * .55 + [0, 0, 2.6], c + d * .25, c + d * L * .22 + [0, 0, -1.6] + t_ * L * .2, c + d * L * .52 + [0, -.10 * L * abs(d[0]), -2.7] + t_ * L * .6, c + d * L * .82 + [0, -.34 * L * (abs(d[0]) + .2), -2.6] + t_ * L * 1.1, c + d * L * .95 + [0, -.62 * L * (abs(d[0]) + .25), -2.0] + t_ * L * 1.4]; rr = np.array([1.05, 1.22, .86, .50, .24, .03]) * r.uniform(.85, 1.15)
        for q in range(2, 5): path[q] = path[q] + r.normal(0, .22, 3)
        cp, cr = curve(path, rr, 3 if hi else 1); m = tube(cp, cr, 9 if hi else 5, 'bark', bark, snow=1., wob=.09, vscale=1 / T, urep=2); g.add(m.smooth(75))
        if hi:
            for q in range(2): b = np.array(path[2 + q]); e = nz(np.array([d[0] + r.normal(0, .7), d[1] + r.normal(0, .5), -r.uniform(.1, .9)])); l = r.uniform(1.3, 2.6); g.add(tube([b, b + e * l * .5, b + e * l + [0, -.5 * l * .5, 0]], [.30 - .08 * q, .17, .02], 5, 'bark', bark, snow=.9))
    # thin rootlets and ice hang from the upper edge of the way in
    if hi:
        for _ in range(16): a = math.radians(r.uniform(48, 132)); c = np.array([math.cos(a) * (RI + 1.1), CY + math.sin(a) * (RI + 1.1), -15.5 + r.uniform(-.3, .5)]); L = r.uniform(.6, 2.1); g.add(tube([c + [0, .3, 0], c + [r.normal(0, .12), -L * .5, r.normal(0, .1)], c + [r.normal(0, .25), -L, r.normal(0, .15)]], [.07, .045, .01], 4, 'bark', (.8, .66, .5), snow=0))
    for zz, m in ((-15.0, 15), (14.2, 13)):
        for i in range(m if hi else 5): a = math.radians(r.uniform(38, 142)); c = np.array([math.cos(a) * (RI + .15), CY + math.sin(a) * (RI + .15), zz + r.uniform(-.2, .4)]); L = r.uniform(.5, 1.7); w = .05 + .07 * L; ice.add(lathe([(w, .3), (w * .8, 0), (w * .42, -L * .55), (.008, -L)], 6 if hi else 4, 'ice', (1, 1.03, 1.06), snow=0, angle=70).move(*c))
    # shelf mushrooms, the size of a sled
    for i in range(17 if hi else 7):
        side = 1 if i % 2 else -1; a = math.radians(r.uniform(12, 52)); a = a if side > 0 else math.pi - a; z = r.uniform(-10, 9); inside = False; R = (RI - .05) if inside else RO + .1; w = r.uniform(.55, 1.15); c = np.array([math.cos(a) * R, CY + math.sin(a) * R, z]); q = lathe([(.02, -.10), (w * .75, .02), (w, .16), (w * .96, .25), (w * .6, .36), (0, .42)], 12 if hi else 7, 'paint', ORANGE, snow=.7, angle=60); q.C[q.P[:, 1] < .10, :3] = CREAM; q.scale(1, .85, 1.15); g.add(q.rz(-.18 * side * (1 if not inside else -1)).move(*c))
    # hanging lanterns light the inside
    LAMPS = [(-9.0, -1.4), (0.5, 1.5), (9.0, -1.2)]
    for z, x in LAMPS: top = CY + RI - .2; y = 7.6; g.add(tube([(x, top, z), (x, y, z)], .025, 4, 'rope', (.7, .55, .4), snow=0)); g.add(lantern(lod).scale(1.9).move(x, y, z))
    bake_ao([g], rays=26 if hi else 12, dist=7.5, floor=.34, strength=.8)
    for z, x in LAMPS:                                                    # their light on the wood
        d2 = ((g.P - np.array([x, 7.0, z])) ** 2).sum(1); ins = np.hypot(g.P[:, 0], g.P[:, 1] - CY) < RI + .7; g.C[:, :3] *= 1 + (ins * 1.15 / (1 + d2 / 16))[:, None] * np.array([1.0, .62, .26])
    # thick snow on its back, thinner on the roots
    cell = .55 if hi else 1.3; sn = snow_field([o], cell=cell, thick=.95, edge=1.7, slope=.70, ymin=6.0, target=1500 if hi else 260, jump=cell * 1.4, noise=.4, smooth=1.4, seed=6, nscale=.35); g.add(sn, skirt(sn, o))
    return dict(solid=g, ice=ice)

# ---------------------------------------------------------------- frozen ship
def ship(lod):
    """An old trading ship that wintered here and never left. Bow towards +Z, waterline at y = 0."""
    reseed(402); hi = lod == 0; r = np.random.default_rng(5); g, ice = Geo(), Geo(); dark, trim, deckc = (.72, .46, .30), (1.35, .80, .30), (1.25, .98, .70); H = Geo()
    L0, L1 = -12.5, 12.5; nu, nv = (40, 13) if hi else (15, 7)
    def beam_(u): return 3.95 * (1 - max(0, u) ** 2.7) ** .72 * (1 - .22 * max(0, -u) ** 2.2) + .10
    def rail(u): return 3.5 + 1.5 * max(0, u) ** 2 + 2.0 * sm(-.42, -.52, u) + .5 * u * u
    def keel(u): return -2.6 + 3.0 * max(0, u) ** 3.2 + 1.2 * max(0, -u) ** 4
    def hull(u, t, s, inset=0.): z = L0 + (L1 - L0) * (u + 1) / 2 + 1.9 * max(0, u) ** 2 * t; y = keel(u) + (rail(u) - keel(u)) * t; b = beam_(u) * (np.sin(np.clip(t * 1.25, 0, 1) * np.pi / 2) ** .62) * (1 - .10 * max(0, t - .7) / .3) - inset; return np.array([s * max(b, .02), y, z])
    us, ts = np.linspace(-1, 1, nu), np.linspace(.0, 1, nv)
    for s in (-1, 1):
        P = np.array([[hull(u, t, s) for t in ts] for u in us]); m = grid(P, 'plank', dark, uv=np.stack([P[:, :, 1] / 1.5, P[:, :, 2] / 1.5], 2), snow=.7, angle=50, flip=s > 0); c = m.P - np.array([0, 1, 0]); 
        if (m.N[:, 0] * s).mean() < 0: m.F = m.F[:, ::-1]; m.N *= -1
        y = m.P[:, 1]; H.add(m)
        q = np.array([[hull(u, t, s, .16) for t in (.70, 1.0)] for u in us]); m = grid(q, 'plank', deckc, snow=.5, angle=50); m = m if (m.N[:, 0] * s).mean() < 0 else grid(q, 'plank', deckc, snow=.5, angle=50, flip=True); H.add(m)
        for t, w, col in ((1.0, .15, trim), (.80, .11, trim), (.62, .09, (.95, .62, .38))): H.add(tube([hull(u, t, s) + [s * .03, 0, 0] for u in us[::1 if hi else 2]], w, 6 if hi else 4, 'timber', col, snow=1.))
        # a painted band with small round windows
        P = np.array([[hull(u, t, s) + [s * .025, 0, 0] for t in (.65, .77)] for u in us]); m = grid(P, 'paint', TEAL, snow=.4, angle=60, flip=s > 0); 
        if (m.N[:, 0] * s).mean() < 0: m.F = m.F[:, ::-1]; m.N *= -1
        H.add(m)
        for u in np.linspace(-.62, .55, 7):
            p = hull(u, .71, s); H.add(lathe([(.0, .05), (.17, .05)], 8 if hi else 5, 'glow', (1.3, 1.0, .62), emit=200, snow=0).rz(-s * np.pi / 2).move(p[0] + s * .05, p[1], p[2])); H.add(lathe([(.17, 0), (.27, .02), (.26, .09), (.17, .09)], 10 if hi else 5, 'paint', GOLD, snow=.3).rz(-s * np.pi / 2).move(p[0] + s * .02, p[1], p[2]))
    # decks
    for u0, u1, h in ((-.44, 1.0, -.95), (-1, -.44, -.75)):
        n = 14 if hi else 6; q = np.array([[(hull(u, 1, -1, .1)[0], rail(max(u, -.40) if u0 > -.9 else min(u, -.54)) + h, hull(u, 1, 1)[2]), (hull(u, 1, 1, .1)[0], rail(max(u, -.40) if u0 > -.9 else min(u, -.54)) + h, hull(u, 1, 1)[2])] for u in np.linspace(u0, u1 * .985, n)]); m = grid(q, 'plank', deckc, snow=1.); H.add(m if m.N[:, 1].mean() > 0 else grid(q, 'plank', deckc, snow=1., flip=True))
    # front wall of the stern cabin with a door, and the stern itself with its lit windows
    z = hull(-.46, 1, 1)[2]; H.add(box(6.9, 2.3, .16, .02, 'plank', (1.1, .8, .52)).move(0, rail(-.40) + .15, z)); H.add(box(1.0, 1.8, .10, .02, 'paint', RED).move(-.9, rail(-.40) - .1, z + .12)); H.add(pane(.8, .8, 0, 255, (1.35, 1.0, .6)).move(1.1, rail(-.40) + .35, z + .12))
    q = np.array([[hull(-1, t, s) + [0, 0, -.55 * t] for s in (-1, 1)] for t in np.linspace(.12, 1, 8)]); m = grid(q, 'plank', dark, snow=.5); H.add(m if m.N[:, 2].mean() < 0 else grid(q, 'plank', dark, snow=.5, flip=True)); yt = rail(-1)
    for i, x in enumerate((-1.75, -.6, .6, 1.75)): H.add(pane(.86, 1.05, i, 255, (1.45, 1.05, .60)).ry(np.pi).move(x, yt - 1.55, L0 - .62)); H.add(box(1.08, .12, .16, .02, 'paint', GOLD).move(x, yt - .95, L0 - .62), box(1.08, .12, .16, .02, 'paint', GOLD).move(x, yt - 2.15, L0 - .56))
    H.add(tube([hull(-1, 1, s) + [0, .05, -.55] for s in (-1, 1)], .2, 6, 'timber', trim)); H.add(lantern(lod).scale(2.6).move(0, yt + 1.75, L0 - .9)); H.add(tube([(0, yt, L0 - .4), (0, yt + 1.9, L0 - .55), (0, yt + 1.85, L0 - .9)], .06, 5, 'metal', (.3, .3, .32), flags=FLAG_METAL, snow=.4))
    # bowsprit
    tip = np.array([0, 9.4, 21.5]); base = np.array([0, rail(1) - .3, 12.2]); H.add(tube([base, (base + tip) / 2, tip], [.30, .22, .10], 8 if hi else 5, 'timber', trim, snow=1.))
    # masts, yards, sails
    masts = ((1.2, 19.5, .34, (8.6, 13.6), (5.6, 4.2)), (8.0, 15.5, .28, (8.2, 12.2), (4.4, 3.2)), (-7.6, 14.2, .25, (10.4,), (3.6,)))
    for i, (z, h, w, yards, half) in enumerate(masts):
        H.add(tube([(0, 1.5, z), (0, h * .6, z - .1), (.05, h, z - .25)], [w, w * .8, w * .42], 9 if hi else 5, 'timber', (1.12, .80, .50), snow=.6))
        for k, (y, b) in enumerate(zip(yards, half)):
            sag = [(x, y - .05 * x * x / b + (.35 if (i == 0 and k == 0) else .1) * x / b, z + .32) for x in np.linspace(-b, b, 7)]; H.add(tube(sag, [.07, .11, .14, .16, .14, .11, .07], 6 if hi else 4, 'timber', trim, snow=1.))
            if i == 0 and k == 0:      # the big sail still hangs, torn: broad stripes in red and cream
                n, m = (13, 9) if hi else (7, 5); PG = np.zeros((n, m, 3)); C = np.zeros((n, m, 3)); W = np.zeros((n, m))
                for a in range(n):
                    for c in range(m): x = -b * .92 + 1.84 * b * a / (n - 1); t = c / (m - 1); ln = 5.0 + .5 * n1(a * .9, seed=21) - 2.3 * max(0, n1(a * .55, seed=22)) - (2.6 if a in (n - 3, n - 2) else 0); PG[a, c] = x * (1 - .05 * t), y - .1 - t * ln + .35 * x / b, z + .45 + 1.15 * math.sin(math.pi * min(1, t * 1.1)) * (1 - (x / b) ** 2 * .6); C[a, c] = RED if (a // (2 if hi else 1)) % 2 == 0 else CREAM; W[a, c] = t * .55
                H.add(cloth(PG, np.stack([PG[:, :, 0] / .9, PG[:, :, 1] / .9], 2), C, W))
            else:                      # the others are furled, bumpy under their ropes, snow on top
                n = 15 if hi else 7; H.add(tube([(x, y + .10 - .05 * x * x / b + .1 * x / b, z + .36) for x in np.linspace(-b * .9, b * .9, n)], [.12 + .20 * abs(math.sin(a * 1.57 + .4)) * (1 if 0 < a < n - 1 else .3) for a in range(n)], 8 if hi else 5, 'cloth', CREAM, snow=1., wob=.12))
        # shrouds
        for s in (-1, 1):
            u = np.clip((z - L0) / (L1 - L0) * 2 - 1, -.98, .98); foot = [hull(np.clip(u + o, -.97, .9), 1, s) for o in (-.12, -.04, .04)]; top = np.array([0, h * .80, z - .15])
            for f in foot[:3 if hi else 2]: H.add(tube([f, top], .035 if hi else .05, 4 if hi else 3, 'rope', (.75, .6, .45), snow=.6))
            if hi:
                for t in np.linspace(.08, .8, 9): H.add(tube([foot[0] + (top - foot[0]) * t, foot[2] + (top - foot[2]) * t], .022, 3, 'rope', (.75, .6, .45), snow=.4))
    H.add(lathe([(.55, 0), (.75, .12), (.85, .95), (.78, .95), (.7, .16), (0, .14)], 12 if hi else 7, 'plank', trim, snow=.9, angle=50).move(0, 15.3, 1.0))                                                                    # crow's nest
    for a, b in ((tip, (0, 15.0, 7.8)), ((0, 15.2, 7.8), (0, 19.2, 1.0)), ((0, 19.2, 1.0), (0, 13.9, -7.7)), ((0, 13.8, -7.8), (0, yt + .1, L0 - .4)), ((tip + base) / 2, (0, 12.5, 7.9)))[:5 if hi else 3]:
        a, b = np.array(a, float), np.array(b, float); H.add(tube([a, (a + b) / 2 - [0, .35, 0], b], .035 if hi else .05, 4 if hi else 3, 'rope', (.75, .6, .45), snow=.6))
        if hi and a[1] > 14:           # a string of little flags between the masts
            for t in np.linspace(.12, .88, 9): p = a + (b - a) * t - [0, .7 * (1 - (2 * t - 1) ** 2) * .5, 0]; e = nz(b - a) * .24; col = (RED, CREAM, TEAL, GOLD)[int(t * 9) % 4]; H.add(quads([(p - e, p + [0, -.62, 0], p + [0, -.62, 0], p + e)], lambda i: col, lambda q: .5 if q[1] < p[1] - .3 else 0.))
    for x, y, z, col in ((.05, 19.4, .95, RED), (.03, 15.4, 7.75, TEAL), (.03, 14.1, -7.8, GOLD)):  # long pennants
        n = 9 if hi else 5; H.add(cloth(np.array([[(x, y - .1 - .42 * (1 - a / (n - 1)) * c - .08 * a / n, z - .1 - a * 3.4 / (n - 1)) for c in (0, 1)] for a in range(n)]), np.array([[(a * .5, c * .5) for c in (0, 1)] for a in range(n)]), col, np.array([[a / (n - 1)] * 2 for a in range(n)])))
    # an anchor chain that ran out long ago
    H.add(tube([hull(.86, .8, 1) + [.1, 0, 0], np.array([1.9, 1.6, 12.2]), np.array([2.6, -.4, 12.6])], .07, 5, 'metal', (.25, .25, .27), flags=FLAG_METAL, snow=.4))
    H.rx(-.075).rz(.17).move(.3, .15, 0); g.add(H)
    bake_ao([g], rays=22 if hi else 10, dist=3.2, floor=.36)
    # the ice has squeezed it: broken slabs pushed up all around the hull, snow drifted against one side
    for i in range(46 if hi else 16):
        u = r.uniform(-1.04, 1.02); s = r.choice([-1, 1]); b = beam_(np.clip(u, -1, 1)) * .93; x = s * (b + r.uniform(.1, 1.3)) - .1; z = L0 + (L1 - L0) * (u + 1) / 2; k = r.uniform(.6, 1.7); m = box(k * 1.7, k * .42, k * 1.2, .06 * k, 'ice', (.95, 1.0, 1.05), snow=1., jitter=.12 * k); ice.add(m.ry(r.uniform(0, 6)).rz(-s * r.uniform(.35, 1.0)).move(x, r.uniform(.0, .45) * k, z))
    for x, z, w, d, h in ((-3.9, -6, 3.2, 4.4, 1.7), (-4.1, -1, 3.0, 4.2, 1.3), (-3.7, 5, 2.8, 4.6, 1.1), (3.7, -9, 3.0, 3.8, 1.0), (3.6, 2, 2.2, 3.6, .6), (.4, 13.0, 2.6, 3.0, .9), (-1.5, -13.2, 3.0, 2.2, .8)): g.add(mound(w * 1.35, d * 1.2, h, int(abs(x * 7 + z)) + 3, 20 if hi else 9, 5 if hi else 2).move(x, -.10, z))
    # snow on the decks
    if hi: g.add(snow_field([H], cell=.34, thick=.28, edge=.6, slope=.72, ymin=1.6, target=700, noise=.4, seed=9, minarea=1.4))
    return dict(solid=g, ice=ice)

if __name__ == '__main__':
    pack(dict(hollow_log=dict(lods=[trunk(0), trunk(1)], extra=dict(cull=900)), frozen_ship=dict(lods=[ship(0), ship(1)], extra=dict(cull=900))), f'{OUT_MODELS}/landmarks.glb')

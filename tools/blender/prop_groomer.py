"""The piste machine ("Capycat") that crawls down the road, plus nothing else. Origin on the ground, forward +Z, 4.7 m wide, 8.6 m long.
  $S/bvenv/bin/python tools/blender/prop_groomer.py      -> public/models/props/groomer.glb
"""
from prop_track import *

RED, DARKRED, CREAM, BLACK, STEEL, YEL = (1.15, .10, .055), (.55, .05, .035), (1.45, 1.28, .95), (.045, .048, .055), (.42, .46, .52), (1.45, .82, .05)
GLASS = (.10, .16, .24)

def side(poly, w, x, layer='paint', color=(1, 1, 1), bevel=.03, **k):
    """Side view (z, y) pulled out sideways: centred on x, w wide."""
    p = np.asarray(poly, float); g = shape(np.column_stack([-p[:, 0], p[:, 1]]), w, layer, color, bevel=bevel, **k); g.move(0, 0, -w / 2).ry(np.pi / 2); return g.move(x, 0, 0)

def track_path(n):
    """Closed side view of a crawler track: flat below, raised at both ends."""
    pts = [(-1.75, .10), (1.75, .10), (2.35, .55), (2.22, .92), (1.75, 1.02), (-1.75, 1.02), (-2.25, .92), (-2.38, .55)]
    pts = np.array(pts); P = []
    for i in range(len(pts)):
        a, b, c, d = (pts[(i + k) % len(pts)] for k in (-1, 0, 1, 2))
        for t in np.arange(0, 1, 1 / 14): P.append(.5 * ((2 * b) + (c - a) * t * .7 + (2 * a - 5 * b + 4 * c - d) * t * t * .7 + (3 * b - a - 3 * c + d) * t ** 3 * .7 + (b * 0)) if 0 else b + (c - b) * t)
    P = np.array(P); 
    for _ in range(6): P = (np.roll(P, 1, 0) + 2 * P + np.roll(P, -1, 0)) / 4
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.vstack([P, P[:1]]), axis=0), axis=1))]; s = np.linspace(0, L[-1], n, endpoint=False); Q = np.vstack([P, P[:1]])
    return np.column_stack([np.interp(s, L, Q[:, 0]), np.interp(s, L, Q[:, 1])])

def groomer(lod):
    reseed(90); g, hi = Geo(), lod == 0; b = .02 if hi else 0; r = np.random.default_rng(90); M = FLAG_METAL
    # --- crawler tracks
    for s in (-1, 1):
        x, w = s * 1.52, 1.02; Q = track_path(64 if hi else 22); n = len(Q); c = Q.mean(0)
        t = nz(np.roll(Q, -1, 0) - np.roll(Q, 1, 0)); nn = np.column_stack([t[:, 1], -t[:, 0]])
        if ((Q - c) * nn).sum() < 0: nn = -nn
        ring = np.vstack([Q, Q[:1]]); inner = np.vstack([Q - nn * .07, (Q - nn * .07)[:1]])
        out = np.stack([np.column_stack([np.full(n + 1, x + e * w / 2), ring[:, 1], ring[:, 0]]) for e in (-1, 1)], 1); g.add(grid(out, 'cloth', (.10, .10, .11), snow=0, double=True, angle=50))
        for e in (-1, 1): g.add(grid(np.stack([np.column_stack([np.full(n + 1, x + e * w / 2), q[:, 1], q[:, 0]]) for q in (ring, inner)], 1), 'cloth', (.09, .09, .10), snow=0, double=True, angle=50))
        m = 40 if hi else 14; k = (np.arange(m) * n / m).astype(int)
        for i in k:   # steel bars with teeth
            p, q = Q[i] + nn[i] * .035, nn[i]; a = math.atan2(q[0], q[1]); g.add(box(w + .1, .075, .07 if hi else .11, 0, 'metal', (.52, .55, .60), 0, snow=.2, flags=M).rx(a).move(x, p[1], p[0]))
        wheel = [(.0, -.17), (.20, -.17), (.24, -.15), (.36, -.14), (.40, -.10), (.40, .10), (.36, .14), (.24, .15), (.20, .17), (0, .17)]
        for z in (-1.5, -.75, 0, .75, 1.5): g.add(lathe(wheel, 14 if hi else 8, 'rust', BLACK, snow=0, angle=30).rz(np.pi / 2).move(x, .52, z)); g.add(lathe([(0, .175), (.17, .17), (.19, .14)], 10 if hi else 6, 'paint', YEL, snow=0, angle=30).rz(-np.pi / 2 * s).move(x, .52, z))
        g.add(side([(-2.2, 1.12), (2.15, 1.12), (2.55, .92), (2.62, .97), (2.2, 1.2), (-2.25, 1.2), (-2.65, .95), (-2.55, .90)], w + .16, x, 'paint', RED, 0, snow=.4))       # mudguard
        g.add(snow_pillow(w + .02, 1.5, .16, 11 + s, 6, 9 if hi else 5).move(x, 1.19, -1.3))
        for z in (-2.05, 2.05): g.add(side([(z - .22, 1.205), (z + .22, 1.205), (z + .22, 1.225), (z - .22, 1.225)], w, x, 'paint', YEL, 0, snow=0, back=False))
    # --- body between the tracks
    g.add(side([(-2.35, .42), (2.2, .42), (2.5, .75), (2.45, 1.25), (-2.45, 1.25), (-2.55, .8)], 1.86, 0, 'paint', DARKRED, .04 if hi else 0, snow=0))
    g.add(side([(-2.5, 1.2), (.05, 1.2), (.05, 2.05), (-.1, 2.12), (-2.25, 1.98), (-2.5, 1.8)], 2.5, 0, 'paint', RED, .05 if hi else 0, snow=.6))                                 # engine bay
    if hi:
        for s in (-1, 1):
            for i in range(6): g.add(box(.03, .05, .95, .008, 'paint', BLACK, 2, snow=0).rz(s * .3).move(s * 1.262, 1.42 + i * .085, -1.62))
            t = text('CAPYCAT', .36, .02, .003, FT, 'paint', CREAM, 2); g.add(t.ry(s * np.pi / 2).move(s * 1.27, 1.36, -.55))
            g.add(side([(-2.46, 1.24), (.02, 1.24), (.02, 1.31), (-2.46, 1.31)], .012, s * 1.262, 'paint', CREAM, 0, snow=0))
        for i in range(5): g.add(box(1.5, .05, .03, .008, 'paint', BLACK, 0, snow=0).move(0, 1.38 + i * .1, -2.515))
    g.add(snow_pillow(2.3, 1.9, .24, 3, 10 if hi else 5, 9 if hi else 5).move(0, 2.0, -1.28))
    g.add(tube([(.85, 1.9, -.55), (.85, 2.75, -.55), (.85, 2.9, -.70)], .075, 9 if hi else 5, 'metal', (.30, .30, .32), caps=True, flags=M, snow=0)); g.add(tube([(.85, 2.1, -.55), (.85, 2.6, -.55)], .12, 9 if hi else 5, 'metal', (.62, .64, .68), caps=True, flags=M, snow=0))
    # --- cab: dark glass all round, painted posts, roof with a lip
    prof = [(.0, 1.2), (2.12, 1.2), (2.42, 1.5), (1.95, 2.72), (.1, 2.80)]; W = 2.06
    g.add(side([(z * .985 + .015, y - (.02 if y > 2 else 0)) for z, y in prof], W - .1, 0, 'metal', GLASS, 0, snow=0, flags=M))
    for s in (-1, 1):
        x = s * (W / 2 - .04); P = lambda z, y: (x, y, z); e = .085
        for a, c in (((2.42, 1.5), (1.95, 2.72)), ((.05, 1.3), (.1, 2.76)), ((1.22, 1.55), (1.1, 2.76)), ((.05, 1.55), (2.42, 1.55))): g.add(beam(P(*a), P(*c), e, e, .015 if hi else 0, 'paint', RED, up=(1, 0, 0), snow=0))
        g.add(side([(.0, 1.2), (2.14, 1.2), (2.44, 1.5), (2.40, 1.58), (.0, 1.58)], .10, s * (W / 2 - .02), 'paint', RED, .02 if hi else 0, snow=0))
        if hi: g.add(box(.05, .05, .22, .015, 'metal', (.75, .78, .82), 2, flags=M, snow=0).move(s * (W / 2 + .06), 1.72, .95)); g.add(tube([(s * .95, 2.62, 1.95), (s * 1.42, 2.66, 2.12), (s * 1.46, 2.40, 2.14)], .02, 5, 'metal', BLACK, flags=M)); g.add(box(.26, .42, .06, .02, 'paint', BLACK, 1, snow=0).move(s * 1.46, 2.22, 2.14))
    g.add(side([(2.12, 1.2), (2.42, 1.5), (2.38, 1.58), (2.02, 1.58), (1.9, 1.2)], W, 0, 'paint', RED, .02 if hi else 0, snow=0))
    g.add(side([(-.12, 2.76), (2.18, 2.66), (2.26, 2.72), (2.2, 2.84), (-.05, 2.96), (-.16, 2.9)], W + .22, 0, 'paint', RED, .04 if hi else 0, snow=.5))
    g.add(snow_pillow(1.9, 1.75, .26, 5, 9 if hi else 5, 9 if hi else 5).move(0, 2.86, .98))
    if hi:
        for s in (-.5, .45): g.add(beam((s - .28, 1.62, 2.415), (s + .1, 2.2, 2.20), .02, .03, 0, 'metal', BLACK, flags=M, snow=0))
        for s in (-1, 1): g.add(tube([(s * .3, 1.25, 2.55), (s * 1.0, 1.25, 2.55)], .03, 5, 'metal', STEEL, flags=M))
    # --- lights: a bar on the roof, two below, the turning beacon
    g.add(beam((-1.0, 2.99, 2.02), (1.0, 2.99, 2.02), .07, .07, .01 if hi else 0, 'metal', BLACK, flags=M, snow=.3))
    for x, y, z, q in [(-.82, 3.08, 2.07, .125), (-.3, 3.08, 2.07, .125), (.3, 3.08, 2.07, .125), (.82, 3.08, 2.07, .125), (-.72, 1.34, 2.36, .12), (.72, 1.34, 2.36, .12)]:
        g.add(lathe([(0, -.14), (q * .7, -.13), (q * 1.12, 0), (q * 1.12, .04), (q, .04)], 12 if hi else 7, 'metal', BLACK, snow=0, angle=30).rx(np.pi / 2).move(x, y, z)); l = lathe([(q, 0), (q * .6, .03), (0, .04)], 12 if hi else 7, 'glow', (1.9, 1.7, 1.25), snow=0, emit=255).rx(np.pi / 2).move(x, y, z + .03); l.UV[:] = [.25, .16]; g.add(l)
    for s in (-1, 1): l = box(.22, .10, .03, 0, 'glow', (1.9, .10, .05), 0, snow=0); l.D[:, 1] = 200; l.UV[:] = [.25, .16]; g.add(l.move(s * 1.05, 1.72, -2.52))
    g.add(lathe([(.13, 0), (.13, .06), (0, .06)], 10 if hi else 6, 'metal', BLACK, snow=0).move(-.55, 3.0, .35)); l = lathe([(.10, .06), (.105, .22), (.07, .29), (0, .31)], 10 if hi else 6, 'glow', (1.9, .75, .05), snow=0, emit=255).move(-.55, 3.0, .35); l.UV[:] = [.25, .16]; g.add(l)
    # a little flag, so it can be seen behind a crest
    g.add(tube([(.7, 2.85, .2), (.7, 4.3, .1)], .018, 5 if hi else 3, 'metal', (.9, .9, .92), flags=M)); PG = [[(.7, 4.28 - .32 * j / 2, .1 - .6 * i / 5) for j in range(3)] for i in range(6)]; f = grid(np.array(PG), 'cloth', (1.5, .72, .04), double=True, snow=0, flags=FLAG_WAVE); f.D[:, 2] = np.clip((.1 - f.P[:, 2]) * 400, 0, 255); g.add(f)
    # --- blade in front: curved, with worn edge, wings and hazard stripes
    m, h, Wb = (16, 7, 4.7) if hi else (6, 4, 4.7); PG = []
    for j in range(h + 1):
        a = -.55 + 1.45 * j / h; row = []
        for i in range(m + 1):
            u = 2 * i / m - 1; bend = .0 if abs(u) < .72 else (abs(u) - .72) / .28 * .42; row.append((u * Wb / 2, .10 + 1.18 * j / h, 3.75 - .42 * math.cos(a) + .30 * abs(math.sin(a)) ** 2 + bend))
        PG.append(row)
    g.add(grid(np.array(PG), 'paint', YEL, double=True, snow=.3, angle=50)); g.add(beam((-Wb / 2 * .72, .10, 3.47), (Wb / 2 * .72, .10, 3.47), .09, .16, 0, 'metal', (.62, .66, .72), flags=M, snow=0))
    top = np.array(PG[-1]); g.add(tube([tuple(p) for p in top[::max(1, m // 8)]], .045, 6 if hi else 4, 'paint', BLACK, caps=True, snow=.4))
    if hi:
        for i in range(10):
            u0, u1 = -.72 + 1.44 * i / 10, -.72 + 1.44 * (i + .5) / 10; q = [(j, 0) for j in (h - 2, h - 1, h)]; S_ = np.array([[(np.interp(u + .05 * (j - h + 2), np.linspace(-1, 1, m + 1), np.array(PG[j])[:, 0]), PG[j][m // 2][1], PG[j][m // 2][2] + .012) for u in (u0, u1)] for j in (h - 2, h - 1, h)]); g.add(grid(S_, 'paint', BLACK, snow=0, angle=50))
    # the snow it pushes: a crumbling heap of lumps, higher in the middle, spilling over at both ends of the blade
    q = np.random.default_rng(9); nx, nz_ = (84, 26) if hi else (26, 9); xs, zs = np.linspace(-2.65, 2.65, nx), np.linspace(3.50, 5.05, nz_); XX, ZZ = np.meshgrid(xs, zs)
    crest = 3.88 + .10 * np.sin(XX * 2.1) + .10 * np.abs(XX) ** 1.4 * .5; base = lambda x, z, c: (.74 - .05 * x * x) * np.exp(-((z - c) / np.where(z > c, .46, .30)) ** 2)
    H = base(XX, ZZ, crest)
    for _ in range(210 if hi else 60):
        x, z = q.uniform(-2.6, 2.6), 3.62 + abs(q.normal(0, .48)); r0 = q.uniform(.07, .24) * (1 if z < 4.5 else .7) * (1 if hi else 1.5); c = 3.88 + .10 * np.sin(x * 2.1) + .05 * abs(x) ** 1.4; y = float(base(x, z, c)) * .92 + r0 * q.uniform(-.25, .35)
        d2 = r0 * r0 - ((XX - x) ** 2 * q.uniform(.7, 1.5) + (ZZ - z) ** 2 * q.uniform(.7, 1.5)); H = np.where(d2 > 0, np.maximum(H, y + np.sqrt(np.maximum(d2, 0)) * .85), H)
    edge = np.minimum(1, np.minimum((2.65 - np.abs(XX)) / .30, (5.05 - ZZ) / .35)); H = H * np.clip(edge, 0, 1) - .03
    g.add(grid(np.stack([XX, H, ZZ], 2), 'snow', (1.10, 1.08, 1.04), angle=70, flip=True))
    for s in (-1, 1): g.add(beam((s * .62, .62, 2.3), (s * .85, .55, 3.42), .17, .20, b, 'metal', STEEL, flags=M, snow=.3)); g.add(tube([(s * .3, 1.05, 2.4), (s * .7, .95, 3.4)], .055, 7 if hi else 4, 'metal', (.8, .84, .9), flags=M, snow=0))
    # --- tiller behind: cutter drum under a hood and the comb that leaves the corduroy
    for s in (-1, 1): g.add(beam((s * .55, .95, -2.4), (s * .7, .72, -3.35), .15, .16, b, 'metal', STEEL, flags=M, snow=.3))
    g.add(side([(-3.05, .30), (-3.15, .72), (-3.5, .86), (-3.95, .66), (-4.02, .34)], 4.5, 0, 'paint', RED, .04 if hi else 0, snow=.8)); g.add(tube([(-2.22, .28, -3.5), (2.22, .28, -3.5)], .22, 10 if hi else 6, 'rust', BLACK, snow=0))
    comb = np.array([[(x, .36 - .32 * j / 2, -3.98 - .34 * j / 2) for x in np.linspace(-2.25, 2.25, 9)] for j in range(3)]); g.add(grid(comb, 'cloth', (.12, .12, .13), double=True, snow=.2)); g.add(snow_pillow(4.1, .55, .13, 12, 10 if hi else 6, 5).move(0, .78, -3.6))
    # sit in the snow a little: a low bow wave at the blade, crumbs at the tracks
    if hi:
        for i in range(16): k_ = r.uniform(.06, .15); g.add(mound(k_ * 2, k_ * 2, k_ * 1.3, 20 + i, 6, 2).move(r.uniform(-2.9, 2.9), 0, r.uniform(4.6, 5.5)))
    # worn paint (flag 32): the shader wants the height above the ground, in 1/50 m
    old = (g.D[:, 0] == LI['paint']) & (g.D[:, 1] == 0); g.D[old, 3] = 32; g.D[old, 2] = np.clip(g.P[old, 1] * 50, 0, 255)
    return finish(g, dist=1.3, floor=.3)

if __name__ == '__main__':
    pack(dict(groomer=dict(lods=[groomer(0), groomer(1)], extra=dict(cull=900))), f'{OUT_MODELS}/groomer.glb')

"""Trackside props: flags, arches, fences, signs, ski lift, bridge.   -> track.glb
usage: python prop_track.py <display font .ttf> [only,these]"""
import sys
import prop_village as V
from prop_village import *
FT = sys.argv[1] if len(sys.argv) > 1 else sys.exit('needs the display font (Rammetto One, .ttf): without it the gates get plain letters')
TIM = (.95, .76, .56); DARK = (.55, .42, .30)

def cloth(PG, uvs, color, w, double=True, layer='cloth'):
    """Two-sided cloth from a point grid in (roughly) the XY plane. w = wave weight 0..1 per point. color = one tint or (n, m, 3)."""
    PG = np.asarray(PG, float); n, m, _ = PG.shape; g = grid(PG, layer, uv=np.asarray(uvs, float), flags=FLAG_WAVE)
    c = np.broadcast_to(np.asarray(color, float), (n, m, 3)).reshape(-1, 3); g.C[:, :3] = c; g.D[:, 2] = np.clip(np.asarray(w, float).reshape(-1) * 255, 0, 255); g.C[:, 3] = 0
    if double: b = g.copy(); b.F = b.F[:, ::-1]; b.N *= -1; g.add(b)
    return g
def quads(cells, color_of, w_of, layer='cloth'):
    """Cloth cut into separately coloured quads (crisp chequers without a texture). cells: iterable of 4 corner points."""
    g = Geo()
    for i, q in enumerate(cells):
        q = np.array(q); g.add(Geo(q, [[0, 1, 2], [0, 2, 3]], np.tile([0, 0, 1.], (4, 1)), q[:, :2] / .6, layer=layer, color=color_of(i), flags=FLAG_WAVE, snow=0)); g.D[-4:, 2] = [np.clip(w_of(p), 0, 1) * 255 for p in q]
    b = g.copy(); b.F = b.F[:, ::-1]; b.N *= -1; return g.add(b)
def open_c(t, which):
    """The C of the display font is nearly closed and reads as a G from the start line: opens the mouth of the letters with these numbers."""
    from scipy.sparse import coo_matrix; from scipy.sparse.csgraph import connected_components
    _, v = np.unique(np.round(t.P, 4), axis=0, return_inverse=True); v = v.ravel(); a = v[t.F].reshape(-1, 3); n = v.max() + 1
    _, c = connected_components(coo_matrix((np.ones(len(a) * 2), (np.r_[a[:, 0], a[:, 1]], np.r_[a[:, 1], a[:, 2]])), (n, n)), directed=False); c = c[v]
    order = sorted(set(c), key=lambda k: t.P[c == k, 0].min())
    for w in which:
        m = c == order[w]; P = t.P[m]; lo, hi = P.min(0), P.max(0); px = 29 + 198 * (P[:, 0] - lo[0]) / (hi[0] - lo[0]); k = (hi[1] - lo[1]) / 246; py = 363 - (P[:, 1] - lo[1]) / k
        r = np.clip((px - 158) / 60, 0, 1); r = r * r * (3 - 2 * r); d = py - 229; P[:, 1] -= k * r * np.where(d > 0, 42 * np.clip(1 - (d - 26) / 100, 0, 1), -30 * np.clip(1 - (-d - 30) / 82, 0, 1)); t.P[m] = P
def post(p0, p1, r=.09, lod=0, c=TIM, cap=True, seed=0, r1=None):
    g = tube(np.linspace(p0, p1, 4 if lod == 0 else 2), np.linspace(r, r1 or r * .88, 4 if lod == 0 else 2), 8 if lod == 0 else 5, 'timber', c, caps=True, up=(0, 0, 1), wob=.05, endlayer='logend')
    if cap: g.add(snow_pillow(r * 2.5, r * 2.5, r * 1.7, seed, 6, 6).move(*(np.asarray(p1) - [0, .01, 0])))
    return g
def flag_a(lod):
    """5.6 m pole with a long triangular pennant and two small ones. Cloth takes the instance tint; default is warm red."""
    reseed(20); g = Geo(); g.add(tube([(0, -.4, 0), (0, 2.8, 0), (0, 5.6, 0)], [.055, .045, .032], 7 if lod == 0 else 4, 'timber', (1.2, 1., .78), up=(0, 0, 1), caps=True)); g.add(lathe([(0, -.05), (.06, -.02), (.075, .04), (.05, .10), (0, .13)], 8 if lod == 0 else 5, 'metal', (.95, .62, .15), flags=FLAG_METAL).move(0, 5.62, 0))
    def pen(y, L, H, c, n):
        xs = np.linspace(0, 1, n); PG = [[[.04 + x * L, y + s * H / 2 * (1 - x) - .10 * L * x * x, .02 * math.sin(x * 9)] for x in xs] for s in (-1, 0, 1)]; uv = [[[x * L / .6, -s * H * .5 / .6] for x in xs] for s in (-1, 0, 1)]; k = [[np.array(c) * (1.15 if abs(s) else .9) for x in xs] for s in (-1, 0, 1)]; return cloth(PG, uv, k, [[x for x in xs] for s in (-1, 0, 1)])
    g.add(pen(4.95, 2.1, .95, (1.0, .10, .06), 9 if lod == 0 else 5)); g.add(pen(3.85, 1.25, .60, (1.0, .72, .12), 7 if lod == 0 else 4), pen(3.10, 1.0, .50, (.95, .92, .85), 6 if lod == 0 else 3)); g.add(mound(.5, .5, .24, 2, 10 if lod == 0 else 6, 3 if lod == 0 else 2)); return finish(g, dist=.8)
def prayer_flags(lod):
    """6 m string of cloth squares, both ends at y = 0, sag 0.55."""
    reseed(21); g = Geo(); f = lambda x: -.55 * (1 - (x / 3) ** 2); xs = np.linspace(-3, 3, 13 if lod == 0 else 7); r = tube(np.column_stack([xs, f(xs), 0 * xs]), .012, 4 if lod == 0 else 3, 'rope', flags=FLAG_WAVE, vscale=4); r.D[:, 2] = 0; g.add(r); cols = [(.09, .25, .75), (1.0, .98, .92), (.85, .08, .05), (.08, .42, .14), (1.0, .66, .06)]; n = 14; w = 6 / n * .86; m = 4 if lod == 0 else 2
    for i in range(n):
        x = -3 + 6 * (i + .5) / n; h = .40; PG = [[[x + u * w / 2, f(x + u * w / 2) - v * h, 0] for u in (-1, 0, 1)] for v in np.linspace(0, 1, m)]; uv = [[[u * .4, v * .7] for u in (-1, 0, 1)] for v in np.linspace(0, 1, m)]; g.add(cloth(PG, uv, np.array(cols[i % 5]) * rng.uniform(.85, 1.05), [[v * .55] * 3 for v in np.linspace(0, 1, m)]))
    return {'solid': g}
def shield_mountain(s=1.):
    """Small carved emblem: peaks in a circle, used on arches."""
    g = shape(circle(.62 * s, 24), .10, 'timber', DARK, bevel=.02); g.add(shape(circle(.52 * s, 24), .13, 'paint', (.10, .30, .62), back=False)); g.add(shape(np.array([(-.46, -.22), (.46, -.22), (.16, .30), (.04, .12), (-.12, .36)]) * s, .16, 'paint', (1.5, 1.55, 1.6), back=False)); return g
def arch(lod, finish_):
    """Gate across the track, 22 m between the inner faces of the towers, 7.2 m clearance. Readable from both sides."""
    reseed(22 + finish_); g = Geo(); ice = Geo(); X = 12.0; H = 9.2; seg = 9 if lod == 0 else 5
    for s in (-1, 1):
        # towers: four leaning log legs with cross bracing
        for dx in (-1, 1):
            for dz in (-1, 1): g.add(tube([(s * X + dx * 1.05, -.8, dz * 1.05), (s * X + dx * .85, H * .5, dz * .85), (s * X + dx * .72, H + .5, dz * .72)], [.24, .215, .19], seg, 'timber', TIM, caps=True, up=(0, 0, 1), wob=.04, endlayer='logend')); g.add(snow_pillow(.52, .52, .32, dx + dz * 3 + 9, 6, 6).move(s * X + dx * .72, H + .49, dz * .72))
        for y0, y1 in ((.7, 3.6), (3.9, 6.6)):
            for dz in (-1, 1):
                if lod == 0 or y0 < 1: a = 1.05 - .035 * y0 * 1.0; b = 1.05 - .035 * y1; g.add(beam((s * X - a, y0, dz * a), (s * X + b, y1, dz * b), .16, .16, .02 if lod == 0 else 0, 'timber', DARK), beam((s * X + a, y0, dz * a * 1.04), (s * X - b, y1, dz * b * 1.04), .16, .16, .02 if lod == 0 else 0, 'timber', DARK))
            for dx in (-1, 1) if lod == 0 else (): a = 1.05 - .035 * y0; b = 1.05 - .035 * y1; g.add(beam((s * X + dx * a, y0, -a), (s * X + dx * b, y1, b), .15, .15, .02, 'timber', DARK))
        for y in (.55, 3.75, 6.75):
            for dz in (-1, 1): g.add(box(2.5, .20, .20, .025 if lod == 0 else 0, 'timber', TIM, 0).move(s * X, y, dz * (1.05 - .035 * y)), snow_pillow(2.2, .2, .09, int(y) + dz, 7, 6).move(s * X, y + .09, dz * (1.05 - .035 * y)) if lod == 0 else None)
        # little roof on each tower
        r, i = gable_roof(1.65, 1.15, 3.1, 0, .34, 5 + s, lod, .08, ice=True); r.move(s * X, H + 1.75, 0); i.move(s * X, H + 1.75, 0); g.add(r); ice.add(i)
        g.add(gable_wall(1.2, .84, 0, 1.0, 'plank', (.9, .72, .55)).move(s * X, H + .82, 0)); g.add(box(2.0, .16, 2.0, .02, 'timber', DARK).move(s * X, H + .72, 0))
        for dz in (-1, 1): g.add(lantern(lod).scale(1.7).move(s * (X - 1.55), 6.35, dz * .95)); g.add(beam((s * (X - .7), 6.45, dz * .95), (s * (X - 1.65), 6.45, dz * .95), .10, .10, .01, 'timber', DARK))
        g.add(mound(2.6, 2.5, .75, 4 + s, 16 if lod == 0 else 8, 4 if lod == 0 else 2).move(s * X, 0, 0))
        # tall side banners hang down the inner face
        for dz in (-1, 1):
            c1, c2 = ((.85, .07, .05), (1.0, .95, .85)) if not finish_ else ((.05, .05, .06), (1.3, 1.3, 1.25)); w, h, y0 = 1.5, 4.2, 6.55; n, m = (7, 3) if lod == 0 else (4, 2); xs = np.linspace(-w / 2, w / 2, m); vs = np.linspace(0, 1, n)
            if not finish_:
                PG = [[[s * X + x, y0 - h * v - (.45 * (1 - abs(2 * x / w)) if v == 1 else 0) , dz * 1.30] for x in xs] for v in vs]; g.add(cloth(PG, [[[x / .6, v * h / .6] for x in xs] for v in vs], c1, [[v * .4] * m for v in vs])); g.add(shield_mountain(.95).rot(rotY(0 if dz > 0 else np.pi)).move(s * X, 5.2, dz * 1.42))
            else:
                k, q = 4, 10; cells = [[(s * X - w / 2 + w * (a + u) / k, y0 - h * (b + v) / q, dz * 1.30) for u, v in ((0, 1), (1, 1), (1, 0), (0, 0))] for b in range(q) for a in range(k)]; g.add(quads(cells, lambda i: c2 if (i % k + i // k) % 2 else c1, lambda p: (y0 - p[1]) / h * .4))
    # cross beams and the board
    by, bh = 7.25, 2.05
    for y in (by - .02, by + bh + .12):
        for dz in (-1, 1): g.add(tube([(x, y - .0 + .10 * math.sin(x * .9 + dz) * .3, dz * .62) for x in np.linspace(-X - .9, X + .9, 7 if lod == 0 else 3)], .17, seg, 'timber', TIM, caps=True, wob=.05, endlayer='logend'))
    g.add(snow_pillow(2 * X - 2.6, 1.5, .42, 3, 22 if lod == 0 else 8, 8 if lod == 0 else 5, .06).move(0, by + bh + .24, 0))
    m = 19 if lod == 0 else 7; bw = 2 * X - 2.9
    for dz in (-1, 1):
        rows = 5 if lod == 0 else 1
        for i in range(rows): hh = bh / rows; g.add(box(bw, hh - (.02 if rows > 1 else 0), .10, .015 if lod == 0 else 0, 'plank' if not finish_ else 'plank', np.array((.88, .66, .47)) * rng.uniform(.85, 1.12), 0).move(0, by + .14 + hh * (i + .5) - .02, dz * .52))
        for x in np.linspace(-bw / 2 + .2, bw / 2 - .2, 7 if lod == 0 else 3): g.add(box(.22, bh + .1, .10, .015 if lod == 0 else 0, 'timber', DARK, 1).move(x, by + .10 + bh / 2, dz * .60)) if abs(x) > bw / 2 - .3 else None
        t = text('CAPYLANCHE' if not finish_ else 'CAPYLANCHE', 1.70 if not finish_ else 1.30, .30, .035, FT, 'paint', (1.55, 1.50, 1.38) if not finish_ else (1.55, 1.50, 1.38), 2 if lod == 0 else 1, 1.04, sidecolor=(.60, .16, .06)); open_c(t, (0, 7)); t.D[:, 1] = 64; lo, hi = t.bounds(); L = hi[0] - lo[0]; tw = (17.2 if not finish_ else 13.0); t.scale(tw / L, 1.34, 1.); lo, hi = t.bounds(); t.move(-(lo[0] + hi[0]) / 2, by + .12 + bh / 2 - (lo[1] + hi[1]) / 2, 0)
        if lod == 0:
            cap = snow_field([t], .045, .10, .09, .55, target=1500, sink=.01, noise=.5, seed=2, minarea=.01, smooth=.7, ymin=by, jump=.09); t.add(cap)
        t.move(0, 0, .57)
        if finish_:
            e = 3.05; k, q = 6, 5
            for s in (-1, 1): cells = [[(s * (bw / 2 - .28 - e / 2) - e / 2 + e * (a + u) / k, by + .22 + (bh - .24) * (b + v) / q, .60) for u, v in ((0, 0), (1, 0), (1, 1), (0, 1))] for b in range(q) for a in range(k)]; c = quads(cells, lambda i: (1.4, 1.38, 1.3) if (i % k + i // k) % 2 else (.03, .03, .035), lambda p: 0, 'paint'); c.D[:, 3] = 0; t.add(c)
        g.add(t.rot(rotY(0 if dz > 0 else np.pi)))
    # bunting under the board; chequered cloth on the finish gate
    if finish_:
        k = 44 if lod == 0 else 22; q = 3 if lod == 0 else 2; W = 2 * X - 3.4; hh = .30 * (3 / q)
        cells = [[(-W / 2 + W * (a + u) / k, by - .16 - hh * (b + v), 0) for u, v in ((0, 1), (1, 1), (1, 0), (0, 0))] for b in range(q) for a in range(k)]; g.add(quads(cells, lambda i: (1.4, 1.38, 1.3) if (i % k + i // k) % 2 else (.03, .03, .035), lambda p: (by - .16 - p[1]) * .55))
    else:
        n = 30 if lod == 0 else 15; W = 2 * X - 3.4; cols = [(.95, .08, .05), (1.2, 1.15, 1.0), (.08, .30, .75), (1.1, .68, .10)]
        for i in range(n): x = -W / 2 + W * (i + .5) / n; w = W / n * .92; g.add(cloth([[[x - w / 2, by - .16, 0], [x + w / 2, by - .16, 0]], [[x - .02, by - .95, 0], [x + .02, by - .95, 0]]], [[[0, 0], [1, 0]], [[.5, 1], [.5, 1]]], cols[i % 4], [[0, 0], [.5, .5]]))
    ice.add(*[icicles((-X + 1.7, by - .10, dz * .64), (X - 1.7, by - .10, dz * .64), 26 if lod == 0 else 12, .1, .55, .03, 5 if lod == 0 else 3, 9 + dz) for dz in (-1, 1)])
    for dz in (-1, 1) if lod == 0 else (): [g.add(string_seg((x0, by - .16, dz * .80), (x1, by - .16, dz * .80), .95, 11)) for x0, x1 in ((-X + .45, 0), (0, X - .45))]   # tied to the lower beam at both ends and in the middle
    return finish(g, ice, rays=18, dist=2.6)
def string_seg(p0, p1, sag, n):
    p0, p1 = np.array(p0), np.array(p1); g = Geo(); f = lambda t: p0 + (p1 - p0) * t - np.array([0, sag * 4 * t * (1 - t), 0]); g.add(tube([f(t) for t in np.linspace(0, 1, 15)], .016, 3, 'cloth', (.06, .07, .06)))
    for i in range(n): b = lathe([(0, -.25), (.05, -.19), (.045, -.12), (.02, -.05)], 5, 'glow', [(1.5, .85, .35), (1.7, .5, .22), (1.4, 1., .55)][i % 3], snow=0, emit=255); b.UV[:] = [.25, .16]; g.add(b.move(*f((i + .5) / n)))
    return g
def fence(lod):
    """3 m of weathered snow fence, along X."""
    reseed(24); g = Geo(); c = lambda: np.array((1.15, .98, .82)) * rng.uniform(.8, 1.15)
    for x in (-1.42, 1.42) if lod else (-1.42, 0, 1.42): g.add(post((x, -.4, -.06), (x + .02, 1.42, -.05), .062, lod, c(), True, int(x * 3) + 5))
    for y, r in ((.42, .015), (.78, -.02), (1.14, .012)):
        g.add(box(3.05, .17, .045, .008 if lod == 0 else 0, 'timber', c(), 0, jitter=.008).rz(r).move(0, y, .02)); q = snow_pillow(2.9 if y > 1 else 2.7, .10, .075 if y > 1 else .04, int(y * 9), 12 if lod == 0 else 5, 6); g.add(q.rz(r).move(0, y + .08, .02)) if y > 1 or lod == 0 else None
    G = np.array([[[x, h * (.8 + .5 * float(noise3(np.array([x * .8, z, 2.])))), z] for x in np.linspace(-1.55, 1.55, 9 if lod == 0 else 4)] for z, h in ((-.75, -.12), (-.35, .16), (0, .30), (.30, .20), (.70, -.12))]); uv = G[:, :, [0, 2]] / 2.4; q = grid(G, 'snow', uv=uv); g.add(q if q.N[:, 1].mean() > 0 else grid(G, 'snow', uv=uv, flip=True)); return finish(g, dist=.9)
def net_fence(lod):
    """4 m of orange safety netting between poles, along X."""
    from prop_trees import tile_uv
    reseed(25); g, f = Geo(), Geo()
    for x in (-1.98, 0, 1.98): g.add(tube([(x, -.4, 0), (x, 1.62, 0)], .028, 7 if lod == 0 else 4, 'paint', (1.0, .72, .06), caps=True), snow_pillow(.085, .085, .06, int(x) + 4, 6, 6).move(x, 1.61, 0) if lod == 0 else None); g.add(tube([(x, .5, 0), (x, .8, 0)], .0295, 7 if lod == 0 else 4, 'paint', (1.4, 1.35, 1.3)), tube([(x, 1.1, 0), (x, 1.35, 0)], .0295, 7 if lod == 0 else 4, 'paint', (1.4, 1.35, 1.3))) if lod == 0 else None
    n = 4 if lod == 0 else 2
    for i in range(4):
        for half in (0, 1):
            xs = np.linspace(0, 1, n + 1); x0 = -2 + i; ys = ((.95, 1.50), (.05, .95))[half]; vs = ((.45, 1.), (0., .9))[half]; sag = lambda x: .06 * math.cos((x0 + x) * np.pi * .5 * 2) * .5 + .03
            PG = np.array([[[x0 + x, y + (sag(x) * -1 if y > 1.4 else 0), .05 * math.sin((x0 + x) * 3.1 + y * 2)] for x in xs] for y in ys]); uv = np.array([[[x, v] for x in xs] for v in vs]); U = tile_uv(6, uv[..., 0], uv[..., 1]); m = Geo(PG.reshape(-1, 3), [[a, a + 1, a + n + 2] for a in range(n)] + [[a, a + n + 2, a + n + 1] for a in range(n)], np.tile([0, .25, .97], (2 * n + 2, 1)), U.reshape(-1, 2), layer=0, snow=0, color=(1., 1., 1.)); m.D[:] = 0; f.add(m)
    G = np.array([[[x, h * (.8 + .5 * float(noise3(np.array([x * .8, z, 7.])))), z] for x in np.linspace(-2.05, 2.05, 9 if lod == 0 else 4)] for z, h in ((-.6, -.12), (-.25, .14), (0, .24), (.25, .15), (.55, -.12))]); uv = G[:, :, [0, 2]] / 2.4; q = grid(G, 'snow', uv=uv); g.add(q if q.N[:, 1].mean() > 0 else grid(G, 'snow', uv=uv, flip=True)); return {'solid': g, 'foliage': f}
# ---------------------------------------------------------------- signs: everything is cut from board, so edges stay crisp at any distance
YEL, WHT, INK = (1.35, .78, .05), (1.5, 1.46, 1.35), (.045, .04, .045); SBLUE, SRED, SGRN, SVIO = (.05, .28, .85), (1.0, .07, .04), (.06, .42, .20), (.34, .14, .55)
def disk(x, y, r, n=16): return circle(r, n, x, y)
def pictogram(kind):
    """List of (polygon, colour, holes) in a -.5...5 square, plus board colour and shape."""
    A = lambda *p: np.array(p, float)
    if kind == 'jump': return YEL, 'diamond', [(A((-.40, -.24), (.06, -.24), (.16, .02), (-.02, -.10)), INK, ()), (A((-.02, .10), (.17, .27), (.13, .12), (.38, .23), (.21, .05), (.10, .07), (.04, .00)), INK, ()), (A((-.20, .02), (.02, .22), (.05, .17), (-.14, -.01)), INK, ())]
    if kind == 'ice':
        fl = []
        for k in range(6):
            a = k * np.pi / 3; R = np.array([[math.cos(a), -math.sin(a)], [math.sin(a), math.cos(a)]]); 
            for q in (A((-.035, 0), (.035, 0), (.03, .40), (-.03, .40)), A((0, .20), (.035, .165), (.15, .28), (.115, .32)), A((0, .20), (-.115, .32), (-.15, .28), (-.035, .165))): fl.append((q @ R.T, WHT, ()))
        return SBLUE, 'square', fl
    if kind == 'mine': return SRED, 'square', [((A((-.36, -.14), (.36, -.14), (.27, -.02 - .02), (-.27, -.02 - .02)) + A((0, -.06))), WHT, ()), (A((-.34, .24), (.34, .24), (.24, -.08), (-.24, -.08)), WHT, ()), (disk(-.19, -.24, .095, 14), WHT, (disk(-.19, -.24, .04, 10),)), (disk(.19, -.24, .095, 14), WHT, (disk(.19, -.24, .04, 10),)), (A((-.26, .24), (-.12, .36), (.0, .28), (.12, .40), (.26, .24)), YEL, ())]
    if kind == 'lift': return SGRN, 'square', [(A((-.44, .30), (.44, .42), (.44, .37), (-.44, .25)), WHT, ()), (A((-.03, .36), (.03, .36), (.03, .06), (-.03, .06)), WHT, ()), (A((-.26, .08), (-.19, .08), (-.19, -.18), (.22, -.18), (.22, -.12 + .02), (.28, -.10), (.28, -.25), (-.26, -.25)), WHT, ()), (A((-.19, .08), (.12, .08), (.12, .02), (-.19, .02)), WHT, ()), (A((.02, -.24), (.08, -.24), (.08, -.40), (.02, -.40)), WHT, ()), (A((-.12, -.36), (.26, -.36), (.26, -.42), (-.12, -.42)), WHT, ())]
    if kind == 'bridge': return YEL, 'diamond', [(A((-.38, .06), (-.10, -.02), (-.07, -.10), (-.14, -.13), (-.38, -.05)), INK, ()), (A((.38, .06), (.13, -.02), (.05, -.08), (.12, -.13), (.38, -.05)), INK, ()), (A((-.30, .22), (-.24, .22), (-.24, -.24), (-.30, -.24)), INK, ()), (A((.24, .22), (.30, .22), (.30, -.24), (.24, -.24)), INK, ()), (A((-.27, .20), (-.24, .24), (-.05, .06), (-.08, .03)), INK, ()), (A((.27, .20), (.24, .24), (.06, .08), (.09, .05)), INK, ())]
    if kind == 'lake':
        w = []
        for y in (-.06, -.20, -.34):
            xs = np.linspace(-.36, .36, 13); up = np.column_stack([xs, y + .035 * np.sin(xs * 17)]); w.append((np.vstack([up + [0, .032], (up - [0, .032])[::-1]]), WHT, ()))
        return SBLUE, 'square', w + [(A((-.10, .40), (.02, .22), (-.05, .19), (.10, .02), (.06, .17), (.14, .21), (.03, .40)), WHT, ())]
    raise KeyError(kind)
def tris_flat(p, color, z, holes=()): return shape(p, z, 'paint', color, holes=holes, back=False)
def sign(kind, lod):
    """Front faces +Z: turn that side towards the oncoming racers."""
    reseed(30 + len(kind)); g = Geo(); 
    if kind in ('left', 'right'):
        s = 1 if kind == 'right' else -1; W, H = 2.5, 1.12
        for x in (-.72, .72): g.add(post((x, -2.4, -.10), (x, 2.75, -.10), .085, lod, TIM, True, int(x * 5) + 8))
        b = np.array([(-W / 2, -H / 2), (W * .30, -H / 2), (W / 2 + .12, 0), (W * .30, H / 2), (-W / 2, H / 2), (-W / 2 + .26, 0)]) * [s, 1]; Y = 2.05; back = shape(b * 1.0, .10, 'cedar', (.78, .58, .42), bevel=.02 if lod == 0 else 0); fr = shape(b * [.93, .86], .135, 'paint', SRED, back=False, bevel=.012 if lod == 0 else 0); g.add(back.move(0, Y, 0), fr.move(0, Y, 0))
        for i in (-1, 0, 1):
            c = np.array([(-.30, -.36), (-.02, -.36), (.30, 0), (-.02, .36), (-.30, .36), (.02, 0)]) * [s, 1] + [s * (i * .62 - .02), 0]; g.add(tris_flat(c, WHT, .165).move(0, Y, 0))
        top = b[np.argsort(b[:, 1])[-2:]]; x0, x1 = sorted((top[0][0], top[1][0])); g.add(snow_pillow(x1 - x0 + .02, .24, .19, 3, 12 if lod == 0 else 5, 6).move((x0 + x1) / 2, Y + H / 2 - .015, .03))
    else:
        col, sh, items = pictogram(kind); S = 1.5; Y = 2.15; 
        for x in ((-.42, .42) if sh == 'square' else (0,)): g.add(post((x, -1.8, -.09), (x, 2.95 if sh == 'square' else 2.4, -.09), .075 if sh == 'square' else .10, lod, TIM, sh == 'square', int(x * 5) + 8))
        ol = roundrect(S, S, .14, 4 if lod == 0 else 1); 
        if sh == 'diamond': ol = ol @ rotZ(np.pi / 4)[:2, :2].T
        g.add(shape(ol, .10, 'cedar', (.78, .58, .42), bevel=.02 if lod == 0 else 0).move(0, Y, 0), shape(ol * .92, .13, 'paint', col, back=False, bevel=.012 if lod == 0 else 0).move(0, Y, 0))
        k = 1.36 if sh == 'square' else 1.52
        for p, c, h in items: g.add(tris_flat(np.asarray(p) * k, c, .16, [np.asarray(q) * k for q in h]).move(0, Y, 0))
        if sh == 'square': g.add(snow_pillow(S - .06, .25, .20, 5, 9 if lod == 0 else 5, 6).move(0, Y + S / 2 - .015, .02))
        else:
            q = snow_field([shape(ol, .16, 'cedar')], .05, .16, .12, .4, target=90 if lod == 0 else 30, sink=.01, jump=.2, minarea=.001, smooth=.8); q.move(0, Y, -.01); g.add(q)
    # two posts often stand on a slope: long enough to reach the ground on both sides, and no heap of snow that would hang in the air there
    if kind not in ('left', 'right'): g.add(mound(.75, .55, .26, 3, 12 if lod == 0 else 7, 3 if lod == 0 else 2))
    return finish(g, dist=1.)
# ---------------------------------------------------------------- ski lift
def lift_tower(lod):
    """Steel mast 11 m, cross arm with sheave trains. Cable passes along Z at x = +-2.4, y = 11.05."""
    reseed(40); g = Geo(); st = (.42, .52, .60); g.add(tube([(0, -.6, 0), (0, 5, 0), (0, 10.4, 0)], [.42, .34, .26], 14 if lod == 0 else 7, 'metal', st, caps=True, up=(0, 0, 1), flags=FLAG_METAL)); g.add(lathe([(.95, -.6), (.95, .35), (.85, .45), (0, .45)], 14 if lod == 0 else 7, 'stone', (1.2, 1.18, 1.15))); g.add(box(5.6, .32, .42, .03 if lod == 0 else 0, 'metal', st, 0, flags=FLAG_METAL).move(0, 10.45, 0), box(.5, .9, .6, .04 if lod == 0 else 0, 'metal', st, flags=FLAG_METAL).move(0, 10.35, 0))
    for s in (-1, 1):
        g.add(beam((s * .2, 9.2, 0), (s * 1.9, 10.32, 0), .16, .18, .02 if lod == 0 else 0, 'metal', st, flags=FLAG_METAL)); g.add(box(.14, .5, .3, .02, 'metal', (.8, .16, .06), flags=FLAG_METAL).move(s * 2.4, 10.75, 0), box(.10, .16, 2.3, .02 if lod == 0 else 0, 'metal', (.8, .16, .06), 2, flags=FLAG_METAL).move(s * 2.4 + s * .16, 10.86, 0)); g.add(snow_pillow(1.6, .44, .15, s + 3, 7, 6).move(s * 1.6, 10.60, 0))
        for i in range(6 if lod == 0 else 3): z = (i - 2.5) * .42 if lod == 0 else (i - 1) * .9; g.add(lathe([(.0, -.05), (.17, -.05), (.17, -.03), (.13, 0), (.17, .03), (.17, .05), (0, .05)], 12 if lod == 0 else 6, 'metal', (.12, .12, .13), angle=30).rz(np.pi / 2).move(s * 2.4, 10.86, z))
        g.add(box(.06, .06, 2.6, 0, 'metal', st, 2, flags=FLAG_METAL).move(s * 2.95, 10.62, 0)); g.add(box(.9, .03, 2.4, 0, 'metal', (.6, .62, .62), 2, flags=FLAG_METAL).move(s * 2.75, 10.30, 0)) if lod == 0 else None
    if lod == 0:
        for i in range(24): g.add(box(.34, .03, .03, 0, 'metal', st, 0, flags=FLAG_METAL).move(0, .8 + i * .4, .46 - i * .0055))
        for sx in (-.17, .17): g.add(tube([(sx, .5, .47), (sx, 10.1, .33)], .018, 4, 'metal', st, flags=FLAG_METAL))
    g.add(shape(roundrect(.62, .62, .08, 3), .04, 'paint', (1.35, .78, .05)).move(0, 3.2, .38), text('7', .5, .02, .002, FT, 'paint', INK, 2).move(0, 3.03, .42) if lod == 0 else None); g.add(mound(1.7, 1.7, .55, 6, 14 if lod == 0 else 8, 3 if lod == 0 else 2)); g.add(snow_pillow(.7, .7, .2, 2, 6, 6).move(0, 10.6 + .18, 0)); return finish(g, dist=1.8)
def lift_chair(lod):
    """Double chair. Origin at the cable grip; seat hangs about 3 m below, passengers face +Z."""
    reseed(41); g = Geo(); st = (.55, .60, .65); r = .038; sg = 7 if lod == 0 else 4; g.add(box(.16, .22, .42, .03, 'metal', (.8, .16, .06), 2, flags=FLAG_METAL).move(0, .0, 0)); g.add(tube([(0, -.05, 0), (0, -.25, -.02), (0, -.7, -.32), (0, -1.6, -.52), (0, -1.95, -.50)], .045, sg, 'metal', st, flags=FLAG_METAL)); W = .72
    g.add(tube([(-W, -3.02, .28), (-W, -3.05, -.10), (-W, -2.95, -.36), (-W, -2.25, -.52), (-W * .75, -2.0, -.52), (0, -1.95, -.50), (W * .75, -2.0, -.52), (W, -2.25, -.52), (W, -2.95, -.36), (W, -3.05, -.10), (W, -3.02, .28)], r, sg, 'metal', st, flags=FLAG_METAL))
    for i in range(4): g.add(box(2 * W - .06, .035, .125, .01 if lod == 0 else 0, 'cedar', (1.2, .95, .7), 0).move(0, -3.0 + (.0 if i else .0), .24 - i * .14))
    for i in range(3): g.add(box(2 * W - .06, .125, .035, .01 if lod == 0 else 0, 'cedar', (1.2, .95, .7), 0).rx(-.2).move(0, -2.78 + i * .17, -.36 - i * .038))
    g.add(tube([(-W, -2.55, -.45), (-W - .02, -2.62, .32), (0, -2.62, .36), (W + .02, -2.62, .32), (W, -2.55, -.45)], .022, sg, 'metal', (.8, .16, .06), flags=FLAG_METAL)); g.add(snow_pillow(1.3, .42, .13, 3, 8, 7).move(0, -2.985, .0)); s = snow_pillow(1.35, .09, .07, 5, 8, 6).move(0, -1.97, -.51); g.add(s); g.set(flags=None); return finish(g, dist=.8, ground=False)
def lift_station(lod):
    """Open valley station with a big bull wheel, 9 x 7 m, cable leaves along +Z at x = +-2.4, y = 4.6."""
    reseed(42); g, ice = Geo(), Geo(); W, D = 8.6, 8.; 
    for sx in (-1, 1):
        for z in (-3.4, 0, 3.4): g.add(box(.34, 5.2, .34, .03 if lod == 0 else 0, 'timber', DARK).move(sx * 3.9, 2.3, z), box(.7, .9, .7, .05 if lod == 0 else 0, 'stone', (1.15, 1.1, 1.05)).move(sx * 3.9, .1, z)); g.add(beam((sx * 3.9, 3.7, z), (sx * 2.9, 4.85, z), .2, .2, .02 if lod == 0 else 0, 'timber', DARK)) 
        g.add(box(.34, .4, D + .6, .03 if lod == 0 else 0, 'timber', DARK, 2).move(sx * 3.9, 5.0, 0))
    for z in (-3.4, 0, 3.4): g.add(box(W, .36, .3, .03 if lod == 0 else 0, 'timber', DARK, 0).move(0, 5.05, z))
    r, i = gable_roof(5.4, 2.7, D + 2.4, 7.75, .55, 31, lod, .12); g.add(r); ice.add(i); g.add(gable_wall(4.4, 2.2, 5.25, D / 2 - .3, 'plank', (.95, .74, .54)))
    # back wall, control hut
    g.add(walls(3.0, 2.6, -.4, 3.4, 'siding', (1.6, 1.3, 1.05), lod == 0).move(-2.3, 0, -2.4), box(3.3, .16, 2.9, .02, 'timber', DARK).move(-2.3, 3.45, -2.4), snow_pillow(3.3, 2.9, .16, 8, 7, 7).move(-2.3, 3.5, -2.4)); g.add(window(1.7, 1.1, 1, lod, muntin=(2, 0)).move(-2.3, 1.95, -1.1), window(1.4, 1.1, 2, lod).ry(np.pi / 2).move(-.8, 1.95, -2.4)); g.add(door(.95, 2.05, (.5, .28, .15), lod).ry(-np.pi / 2).move(-3.8, 0, -2.6))
    # bull wheel lying flat
    n = 26 if lod == 0 else 12; wh = lathe([(2.2, -.14), (2.42, -.12), (2.34, 0), (2.42, .12), (2.2, .14), (2.2, -.14)], n, 'metal', (.8, .16, .06), angle=30, flags=FLAG_METAL); g.add(wh.move(0, 4.6, 0)); [g.add(beam((0, 4.6, 0), (2.25 * math.sin(a), 4.6, 2.25 * math.cos(a)), .16, .14, .01 if lod == 0 else 0, 'metal', (.8, .16, .06), flags=FLAG_METAL)) for a in np.arange(6) * np.pi / 3]; g.add(lathe([(.42, -.4), (.42, .5), (0, .5)], 12 if lod == 0 else 6, 'metal', (.45, .5, .55), flags=FLAG_METAL).move(0, 4.6, 0), box(1.5, .75, 1.8, .05, 'metal', (.35, .45, .52), flags=FLAG_METAL).move(0, 5.45, 0), tube([(0, -.4, 0), (0, 4.4, 0)], .3, 10 if lod == 0 else 6, 'metal', (.45, .5, .55), flags=FLAG_METAL))
    for sx in (-1, 1): g.add(lantern(lod).scale(1.6).move(sx * 2.9, 4.75, 3.75)); 
    bd = box(4.6, .95, .12, .02, 'cedar', (.75, .55, .4), 0).move(0, 5.85, D / 2 - .15); g.add(bd); t = shape(roundrect(4.3, .72, .1, 3), .03, 'paint', SGRN, back=False).move(0, 5.85, D / 2 - .09); g.add(t); 
    for p, c, h in pictogram('lift')[2]: g.add(tris_flat(np.asarray(p) * .75, c, .06, h).move(0, 5.85, D / 2 - .09)); 
    for sx in (-1, 1):
        for k in range(3): g.add(tris_flat(np.array([(-.12, -.10), (0, .10), (.12, -.10), (.12, -.22), (0, -.02), (-.12, -.22)]) * 1.1, WHT, .06).move(sx * (.85 + k * .42), 5.9, D / 2 - .09))
    g.add(box(W + .6, .24, D + .8, .03, 'plank', (1.05, .9, .75), 0).move(0, .02, 0)); G = snow_pillow(3.4, 6.4, .10, 4, 8, 8).move(1.9, .13, .4); g.add(G); g.add(ground_drifts(W + .6, D + .8, .32, 7, lod)); return finish(g, ice, dist=3.)
# ---------------------------------------------------------------- bridge
def bridge(lod):
    """3 m module along Z, 8 m wide. Deck top at y = 0. Chain modules every 3 m."""
    reseed(50); g = Geo(); r = np.random.default_rng(50); n = 9 if lod == 0 else 4; L = 3.
    for x in (-3.3, -1.1, 1.1, 3.3): g.add(box(.28, .34, L, .03 if lod == 0 else 0, 'timber', (.75, .6, .46), 2, flags=0).move(x, -.30, 0))
    for i in range(n):
        z = -L / 2 + L * (i + .5) / n; w = L / n - .035; c = np.array((1.1, .95, .78)) * r.uniform(.72, 1.18); dx = r.uniform(-.14, .14) if lod == 0 else 0; g.add(box(8.0 + r.uniform(-.2, .15), .11, w, .014 if lod == 0 else 0, 'timber', c, 0, jitter=.012 if lod == 0 else 0).ry(r.uniform(-.012, .012)).move(dx, -.055 + r.uniform(-.012, .008), z))
        if lod == 0 and i % 2 == 0: k = r.uniform(.8, 2.); g.add(snow_pillow(k, w * .85, .045, i, 6, 6).move(r.uniform(-2.8, 2.8), -.002, z))
    for s in (-1, 1):
        x = s * 3.95; g.add(post((x, -.75, 0), (x + s * .03, 1.18, 0), .095, lod, (.9, .75, .58), True, s + 4)); g.add(beam((x - s * .15, -.32, 0), (x + s * .02, -.32, 0), .5, .16, 0, 'timber', DARK, up=(0, 1, 0)))
        for y, sg in ((1.02, .16), (.55, .12)): zs = np.linspace(-L / 2, L / 2, 9 if lod == 0 else 5); pts = [(x + s * .02, y - sg * (1 - abs(2 * z / L)) * 0 - sg * 4 * (abs(z) / L) * (1 - abs(z) / L) , z) for z in zs]; g.add(tube(pts, .034, 6 if lod == 0 else 4, 'rope', vscale=2.4)); 
        if lod == 0:
            g.add(tube([(x + s * .02 + .11 * math.sin(a), 1.02, .11 * math.cos(a)) for a in np.linspace(0, 2 * np.pi, 8)], .03, 5, 'rope', vscale=2.4)); 
            for z in (-1.0, -.5, .5, 1.0): yt = 1.02 - .16 * 4 * (abs(z) / L) * (1 - abs(z) / L); g.add(tube([(x + s * .02, yt, z), (x + s * .01, -.04, z)], .016, 4, 'rope', vscale=3))
        g.add(snow_pillow(.35, L * .98, .13, s + 9, 6, 8 if lod == 0 else 5).move(s * 3.62, -.005, 0))
    ic = Geo().add(*[icicles((s * 4.0, -.12, -L / 2 + .1), (s * 4.0, -.12, L / 2 - .1), 8 if lod == 0 else 4, .12, .6, .03, 5 if lod == 0 else 3, 60 + s) for s in (-1, 1)]); return finish(g, ic, dist=1.2, ground=False)
def bridge_broken(lod):
    """Ragged end: attaches to a module at z = 0, splinters towards +Z over about 2.4 m."""
    reseed(51); g = Geo(); r = np.random.default_rng(51)
    for x, l in ((-3.3, 1.9), (-1.1, 1.2), (1.1, 1.6), (3.3, .9)):
        g.add(box(.28, .34, l, .03, 'timber', (.75, .6, .46), 2).move(x, -.30, l / 2)); 
        for k in range(4 if lod == 0 else 1): g.add(tube([(x + r.uniform(-.09, .09), -.30 + r.uniform(-.1, .1), l - .05), (x + r.uniform(-.1, .1), -.3 + r.uniform(-.12, .12), l + r.uniform(.15, .45))], [.07, .004], 4, 'timber', (1.5, 1.25, .85)))
    n = 7 if lod == 0 else 4
    for i in range(n):
        z = .17 + i * 2.4 / n; t = i / n; w = 2.4 / n - .04; c = np.array((1.1, .95, .78)) * r.uniform(.72, 1.18); gap0, gap1 = -4 + r.uniform(0, .5 + 4.5 * t), 4 - r.uniform(0, .5 + 3.5 * t); 
        if gap1 - gap0 < .8: continue
        cut = r.uniform(gap0 + .5, gap1 - .5) if t > .3 else None; segs = [(gap0, gap1)] if cut is None else [(gap0, cut - r.uniform(.1, .7 * t + .2)), (cut + r.uniform(.1, .7 * t + .2), gap1)]
        for a, b in segs:
            if b - a < .35: continue
            dr = r.uniform(-.10, .02) * t * 3; g.add(box(b - a, .11, w, .014 if lod == 0 else 0, 'timber', c, 0, jitter=.012).rz(r.uniform(-.09, .09) * t).ry(r.uniform(-.12, .12) * t).move((a + b) / 2, -.055 + dr, z))
            for e, sg in ((a, -1), (b, 1)):
                for k in range(3 if lod == 0 else 1): zz = z + r.uniform(-w, w) * .35; g.add(tube([(e - sg * .04, -.055 + dr, zz), (e + sg * r.uniform(.12, .42), -.055 + dr + r.uniform(-.05, .05), zz + r.uniform(-.04, .04))], [.05, .003], 4, 'timber', (1.6, 1.3, .9)))
    for s in (-1, 1): x = s * 3.95; g.add(post((x, -.75, .1), (x + s * .12, 1.15, .22), .095, lod, (.9, .75, .58), True, s + 4)); g.add(tube([(x + s * .1, 1.0, .2), (x + s * .12, .72, .7), (x + s * .05, .1, 1.0), (x + s * .1, -.7, 1.12), (x + s * .02, -1.4, 1.05)], .034, 6 if lod == 0 else 4, 'rope', vscale=2.4), tube([(x + s * .06, .5, .16), (x + s * .1, .2, .5), (x + s * .02, -.5, .62)], .03, 5 if lod == 0 else 4, 'rope', vscale=2.4))
    for i in range(3): g.add(snow_pillow(r.uniform(.8, 1.6), .28, .05, i, 6, 6).move((i - 1) * 2.3, -.004, .2 + .3 * i))
    ic = icicles((-4, -.12, .3), (4, -.12, .5), 14 if lod == 0 else 7, .15, .8, .035, 5 if lod == 0 else 3, 63); return finish(g, ic, dist=1.2, ground=False)

if __name__ == '__main__':
    only = sys.argv[2].split(',') if len(sys.argv) > 2 else None; from functools import partial
    S = dict(flag_a=flag_a, prayer_flags=prayer_flags, banner_arch_start=lambda l: arch(l, 0), banner_arch_finish=lambda l: arch(l, 1), fence=fence, net_fence=net_fence, sign_arrow_left=lambda l: sign('left', l), sign_arrow_right=lambda l: sign('right', l), sign_jump=lambda l: sign('jump', l), sign_ice=lambda l: sign('ice', l), sign_mine=lambda l: sign('mine', l), sign_lift=lambda l: sign('lift', l), sign_bridge=lambda l: sign('bridge', l), sign_lake=lambda l: sign('lake', l), lift_tower=lift_tower, lift_chair=lift_chair, lift_station=lift_station, bridge_plank_section=bridge, bridge_broken_end=bridge_broken)
    X = dict(banner_arch_start=dict(cull=1100, clearWidth=21., clearHeight=6.2), banner_arch_finish=dict(cull=1100, clearWidth=21., clearHeight=6.2), prayer_flags=dict(cull=280, attach=[[-3, 0, 0], [3, 0, 0]], sag=.55), lift_tower=dict(cull=900, cable=[[-2.4, 11.05, 0], [2.4, 11.05, 0]]), lift_chair=dict(cull=500, seat=[0, -2.97, .05]), lift_station=dict(cull=1000, cable=[[-2.4, 4.6, 0], [2.4, 4.6, 0]], wheelRadius=2.4), flag_a=dict(cull=420), fence=dict(cull=240, length=3), net_fence=dict(cull=260, length=4), bridge_plank_section=dict(length=3, width=8, cull=500), bridge_broken_end=dict(length=2.4, width=8, cull=500), **{k: dict(cull=420) for k in S if k.startswith('sign')}); pr = {}
    for k, f in S.items():
        if only and k not in only: continue
        pr[k] = dict(lods=[f(0), f(1)], extra=X.get(k)); print(k, flush=True)
    pack(pr, f'{OUT_MODELS}/track{"_test" if only else ""}.glb')

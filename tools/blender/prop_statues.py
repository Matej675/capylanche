"""Landmarks for the big bends, made from the capybara's own sculpted shape (capy_sculpt.py): a giant snow capybara with hat and scarf,
a capybara cut from blue ice that balances a yuzu, a carved totem pole of three sleepy heads, and a weather station with a tall mast.
usage: python prop_statues.py   -> public/models/props/statues.glb
"""
import sys
from prop_common import *
import capy_sculpt as cs
from scipy.ndimage import gaussian_filter
from skimage.measure import marching_cubes
from prop_village import mound, noise3

H = cs.HEAD
RED, CREAM, TEAL, GOLD, INK = (1.05, .10, .08), (1.35, 1.2, .95), (.10, .62, .66), (1.35, .72, .08), (.10, .12, .18)


def surface(fn, lo, hi, h, target, blur=.8):
    ax = [np.arange(lo[i], hi[i] + h, h, dtype=np.float32) for i in range(3)]; p = np.meshgrid(*ax, indexing='ij'); d = gaussian_filter(fn(p), blur)
    V, F, _, _ = marching_cubes(d, 0., spacing=(h,) * 3); V = V + np.array(lo); return decimate(V, F, target)
def at_head(fn, s=1., c=H): return lambda p: fn([(p[i] - c[i]) / s for i in range(3)]) * s
def skin(P, F, layer, color, grain, snow=1., jitter=0.):
    """Mesh to Geo: smooth normals, and a texture that runs along `grain` without a seam."""
    N = vnormals(P, F)
    if (np.einsum('ij,ij->i', N, P - P.mean(0)) > 0).mean() < .5: F = F[:, ::-1]; N = -N
    T = TILE[layer]; uv = np.stack([P[:, 0] * .8 + P[:, 2] * .6, P[:, 1]], 1) / T if grain == 'y' else np.stack([P[:, 0] + P[:, 1] * .45, P[:, 2] + P[:, 1] * .45], 1) / T
    g = Geo(P, F, N, uv, layer=layer, color=color, snow=snow); return g
def ball(c, r, layer, color, seg=10, snow=1., flags=0):
    n = max(4, seg // 2 + 1); a = np.linspace(-np.pi / 2, np.pi / 2, n); r = np.broadcast_to(np.asarray(r, float), 3); g = lathe([(math.cos(t), math.sin(t)) for t in a], seg, layer, color, snow=snow, flags=flags, angle=180); g.P = g.P * r + np.asarray(c, float); g.N = nz(g.N / r); return g
def hollow(p, k): return k * (np.sin(p[0] * 9.1 + p[1] * 4.3) * np.sin(p[1] * 8.7 + 1.3) * np.sin(p[2] * 9.9 + p[0] * 3.1 + 2.) + .5 * np.sin(p[0] * 21. + 1.) * np.sin(p[1] * 19. + p[2] * 7.) * np.sin(p[2] * 23.))


def snow_capy(lod):
    """A snowman, as capybaras build them. About 6.6 m tall."""
    hi = lod == 0; K = 4.9; g = Geo()
    def body(p):
        d = cs.ell(p, (0, .30, 0), (.47, .37, .45)); d = cs.smin(d, cs.ell(p, (0, .745, .0), (.335, .27, .325)), .045)
        q = [np.abs(p[0]), p[1], p[2]]
        d = cs.smin(d, cs.ell(q, (.22, .05, .37), (.13, .085, .19)), .05)                                               # two round feet
        h = np.minimum(at_head(cs.head_sdf)(p), 9.); h = cs.smin(h, at_head(cs.ear_sdf)(p), .03); h = cs.smin(h, cs.ell(q, H + cs.EYE + np.array([-.012, .026, -.004]), (.052, .026, .050)), .02)   # heavy lids
        return cs.smin(d, h, .05) + hollow(p, .010)
    P, F = surface(body, (-.60, -.12, -.56), (.60, 1.42, .62), .0125, 5200 if hi else 900, 1.); g.add(skin(P * K, F, 'snow', (1.0, 1.02, 1.05), 'y'))
    for s in (1, -1):
        e = (H + (cs.EYE + cs.EYE_DIR * .006) * [1, 1, 1]) * [s, 1, 1]; g.add(ball((e + np.array([0, -.004, 0])) * K, .040 * K, 'rock', (.12, .12, .13), 9 if hi else 6, snow=0.))
        n = (H + np.array([.072, .066, .452])) * [s, 1, 1]; g.add(ball(n * K, np.array([.024, .019, .020]) * K, 'rock', (.13, .13, .14), 7 if hi else 5, snow=0.))
        # arms: branches somebody found
        a = np.array([s * .27, .80, .08]) * K; b = np.array([s * .60, .93 if s > 0 else .70, .26]) * K; m = (a + b) / 2 + [0, -.12, .1]
        g.add(tube([a, m, b], [.085, .07, .035], 6 if hi else 4, 'bark', (1.1, 1., .9), snow=1., wob=.1))
        if hi:
            for t, dx, dy in ((.62, .5, .55), (.8, .1, .7), (.86, .55, -.25)): q = m + (b - m) * (t - .5) * 2; g.add(tube([q, q + np.array([s * dx * .8, dy * .8, .25])], [.035, .012], 4, 'bark', (1.1, 1., .9), snow=1.))
    for i, (y, z) in enumerate(((.80, .335), (.655, .335), (.42, .455), (.25, .455))): g.add(ball((np.array([.0 + .012 * (i % 2), y, z])) * K, np.array([.030, .030, .020]) * K, 'rock', (.16, .16, .17), 7 if hi else 5, snow=0.))
    # scarf: a thick knitted roll around the neck and two ends down the side
    n = 26 if hi else 12; ring = [np.array([.292 * math.sin(a), .845 - .055 * math.cos(a) + .010 * math.sin(3 * a), .020 + (.292 + .022 * max(0, math.cos(a))) * math.cos(a)]) * K for a in np.linspace(.48, .48 + 2 * np.pi, n)]
    g.add(tube(ring, .064 * K, 9 if hi else 6, 'cloth', RED, snow=.7, vscale=1.))
    g.add(ball(ring[0] + [0, -.02 * K, .02 * K], np.array([.085, .078, .060]) * K, 'cloth', RED, 11 if hi else 7, snow=.6))   # the knot
    for k, (x, l) in enumerate(((.13, .40), (.21, .31))):
        m_ = 8 if hi else 4; row = []
        for i in range(m_):
            t = i / (m_ - 1); y = .80 - l * t; zz = .345 + .075 * math.sin(min(1., t * 1.6) * 1.9) + .03 * k; row.append([np.array([x + u * .055 + .05 * t * (k * 2 - 1) * .5, y, zz - abs(u) * .012]) * K for u in (-1, 0, 1)])
        g.add(grid(row, 'cloth', RED if k == 0 else (.92, .09, .07), snow=.5, double=True, wind=0))
        if hi:
            for i in (2, 4, 6): r_ = row[i]; g.add(tube([np.array(r_[0]) + [0, 0, .02], np.array(r_[1]) + [0, 0, .035], np.array(r_[2]) + [0, 0, .02]], .05, 5, 'cloth', CREAM, snow=.4))
    # a knitted hat in stripes with a bobble as big as a real capybara
    T = Geo(); prof = [(.232, .0), (.246, .035), (.236, .075)]; T.add(lathe(prof, 20 if hi else 10, 'cloth', CREAM, snow=.8, angle=70)); y, col = .07, (GOLD, TEAL)
    st = 6 if hi else 3
    for i in range(st):
        t0, t1 = i / st, (i + 1) / st; f = lambda t: (.228 * math.cos(t * np.pi / 2) ** .8 + .004, .07 + .245 * math.sin(t * np.pi / 2)); T.add(lathe([f(t0), f((t0 + t1) / 2), f(t1)], 20 if hi else 10, 'cloth', col[i % 2], snow=1., angle=70))
    T.add(ball((0, .345, 0), .072, 'cloth', CREAM, 12 if hi else 7, snow=1.)); T.P = T.P * K; T.P *= [1.06, 1., 1.06]; T.rx(-.10).rz(.10); T.move(*(np.array([.0, 1.118, -.028]) * K)); g.add(T)
    bake_ao([g], rays=22 if hi else 10, dist=2.6, floor=.42); g.add(mound(3.6, 3.4, .7, 3, 16 if hi else 9)); return dict(solid=g)


def ice_capy(lod):
    """Cut from one block of glacier ice: it sits on a stepped plinth, eyes shut, a yuzu on its head."""
    hi = lod == 0; K = 3.9; ice, g = Geo(), Geo(); Y = 1.5
    G, d, _ = cs.build(.011); V, F, _, _ = marching_cubes(gaussian_filter(d, .6), 0., spacing=(G.h,) * 3); V = V + G.lo; P, F = decimate(V, F, 6200 if hi else 1000); Q = skin(P * K, F, 'ice', (.96, 1.0, 1.05), 'y', snow=.55); Q.move(0, Y, 0); ice.add(Q)
    for w, y0, h in ((4.6, -.5, 1.15), (3.7, .62, .55), (3.0, 1.14, .42)): b = box(w, h, w * 1.05, .10, 'ice', (.90, .98, 1.06), snow=1.); b.move(0, y0 + h / 2, .35); ice.add(b)
    top = np.array([0, 1.215 * K + Y, .0]); g.add(ball(top + [0, .30, 0], (.52, .47, .52), 'paint', (1.5, .74, .06), 16 if hi else 8, snow=.8))
    if hi:
        g.add(tube([top + [0, .74, 0], top + [.05, .95, .02]], .035, 5, 'bark', (.8, .9, .5))); a = top + np.array([.04, .86, .02])
        g.add(grid([[a + np.array([t * .62, .16 * math.sin(t * 2.6) , u * .17 * math.sin(math.pi * min(1, t * .92 + .06))]) for u in (-1, 0, 1)] for t in np.linspace(0, 1, 6)], 'paint', (.16, .62, .14), double=True, snow=.4))
    P0 = np.vstack([Q.P]); F0 = Q.F
    if hi: g.add(snow_field([ice], cell=.14, thick=.16, edge=.30, slope=.72, ymin=.3, target=900, noise=.35, seed=4, minarea=.12))
    for x, z, w, dd, h in ((-2.3, .6, 1.9, 2.6, .8), (2.4, 1.0, 1.8, 2.4, .65), (.2, 2.9, 2.6, 1.5, .55), (0, -2.0, 2.8, 1.5, .7)): g.add(mound(w, dd, h, int(abs(x * 5 + z)) + 2, 11 if hi else 7).move(x, 0, z))
    return dict(solid=g, ice=ice)


def totem(lod):
    """Three sleepy heads carved from one trunk, wings below the top one, painted long ago."""
    hi = lod == 0; g = Geo(); K = 5.4; hs = 2.02; y = .55
    g.add(lathe([(1.25, -.6), (1.18, .3), (1.02, .55)], 12 if hi else 7, 'cedar', (.72, .62, .55), snow=.6, angle=60))
    tone = ((1.05, .82, .62), (.92, .70, .52), (1.12, .90, .70)); paint = (TEAL, RED, GOLD)
    for i in range(3):
        c = np.zeros(3)
        def head(p, i=i):
            q = [np.abs(p[0]), p[1], p[2]]; z = [p[0], p[1], np.where(p[2] > .13, .13 + (p[2] - .13) * 1.55, p[2])]          # shorter snout: it is carved from a trunk
            d = cs.head_sdf(z) * .8; d = cs.smin(d, cs.ear_sdf(p), .02); d = cs.smin(d, np.maximum(np.hypot(p[0], p[2] + .02) - .198, np.abs(p[1]) - .186), .03)
            return cs.smin(d, cs.ell(q, cs.EYE + np.array([-.010, .020, -.004]), (.050, .030, .050)), .015)
        P, F = surface(head, (-.30, -.30, -.30), (.30, .34, .42), .0105, 2300 if hi else 420, .7); N = skin(P * K, F, 'cedar', tone[i], 'y', snow=.9)
        # paint in the old places: a band over the snout, round the eyes, the ears
        L = P; col = np.array(paint[i]) * .62; m = np.zeros(len(P)); x, yy, zz = np.abs(P[:, 0]), P[:, 1], P[:, 2]
        m = np.maximum(m, np.clip(1 - np.abs(yy - .118 + .05 * (zz - .1)) / .016, 0, 1) * (zz > .02)); m = np.maximum(m, np.clip((.075 - np.linalg.norm(np.stack([x, yy, zz], 1) - cs.EYE, axis=1)) / .02, 0, 1)); m = np.maximum(m, np.clip((yy - .235) / .03, 0, 1) * (x > .08))
        dark = np.clip((.034 - np.linalg.norm(np.stack([x, yy, zz], 1) - np.array([.074, .066, .325]), axis=1)) / .012, 0, 1); N.C[:, :3] = N.C[:, :3] * (1 - m[:, None]) + col * m[:, None]; N.C[:, :3] *= (1 - .85 * dark)[:, None]
        N.ry((-.05, .06, -.03)[i]).move(0, y + .29 * K * .72 + .2, 0); g.add(N)
        for s in (1, -1):   # shut eyes: a carved line
            e = [np.array([s * (cs.EYE[0] + .030 - .03 * t * t), cs.EYE[1] - .012 - .012 * (1 - t * t), cs.EYE[2] + .042 * t + .012]) * K for t in np.linspace(-1, 1, 5 if hi else 3)]; w = tube(e, .035, 4, 'cedar', INK, snow=0.); w.ry((-.05, .06, -.03)[i]).move(0, y + .29 * K * .72 + .2, 0); g.add(w)
        y += hs
        if i < 2: g.add(lathe([(1.16, y - .18), (1.24, y - .06), (1.24, y + .10), (1.14, y + .2)], 14 if hi else 8, 'paint', paint[(i + 1) % 3], snow=.9, angle=50))
        if i == 1:
            for s in (1, -1):   # wings of three broad boards
                for k, (l, dy) in enumerate(((3.1, .0), (2.7, -.52), (2.2, -1.02))):
                    b = box(l, .46, .16, .05, 'plank', ((1.0, .95, .9), TEAL, CREAM)[k], grain=0, snow=1.); b.rz(s * .16).move(s * (l / 2 + .75), y + .62 + dy + .16 * l / 2, -.15 - .03 * k); g.add(b)
    g.add(lathe([(.95, y - .1), (1.02, y + .02), (.92, y + .16), (0, y + .30)], 12 if hi else 7, 'cedar', (.8, .66, .5), snow=1., angle=60))
    g.add(lathe([(1.02, 6.72), (1.0, 6.98), (.80, 7.18), (.42, 7.30), (0, 7.34)], 14 if hi else 8, 'snow', (1, 1, 1), angle=180).move(.02, 0, -.12))
    bake_ao([g], rays=22 if hi else 10, dist=2.2, floor=.36); g.add(mound(2.7, 2.6, .75, 5, 14 if hi else 8)); return dict(solid=g)


def station(lod):
    """Weather station: a small hut on posts, a lattice mast with red and white bands, dish, cups, a windsock."""
    hi = lod == 0; g = Geo(); W, L = 3.0, 3.8
    for x in (-1, 1):
        for z in (-1, 1): g.add(beam((x * W * .42, -1.0, z * L * .42), (x * W * .42, 1.0, z * L * .42), .22, layer='timber', color=(.8, .7, .6)))
    g.add(box(W + .5, .16, L + .9, .03, 'plank', (.9, .8, .7)).move(0, 1.02, .1)); g.add(box(W, 2.3, L, .04, 'siding', (1.25, .28, .20), snow=.5).move(0, 2.25, 0))
    for s in (1, -1):
        r = box(W * .74, .13, L + .8, .03, 'plank', (.62, .55, .5), snow=1.); r.rz(-s * .62).move(s * W * .30, 3.86, 0); g.add(r)
    tri = np.array([[-W / 2, 3.38], [W / 2, 3.38], [0, 4.44]])
    for z in (-L / 2, L / 2): q = shape(tri, .06, 'siding', (1.25, .28, .20)); q.move(0, 0, z); g.add(q)
    g.add(box(.86, 1.75, .08, .02, 'plank', (1.3, 1.25, 1.1)).move(-.55, 1.98, L / 2 + .03))
    for x, z, ry in ((.75, L / 2 + .02, 0), (W / 2 + .02, .3, math.pi / 2)): w = box(.80, .74, .05, .01, 'glow', (1.6, 1.1, .5), snow=0.); w.D[:, 1] = 120; w.ry(ry).move(x, 2.5, z); g.add(w); f = Geo(); [f.add(box(*b, .01, 'plank', (1.35, 1.3, 1.2)).move(*o)) for b, o in (((.96, .09, .09), (0, .40, 0)), ((.96, .09, .09), (0, -.40, 0)), ((.09, .9, .09), (.44, 0, 0)), ((.09, .9, .09), (-.44, 0, 0)), ((.05, .8, .07), (0, 0, 0)))]; f.ry(ry).move(x, 2.5, z); g.add(f)
    # the mast
    mx, mz, HM, n = 3.1, -.6, 17.0, 11 if hi else 6; wid = lambda y: .62 * (1 - y / HM) + .16
    for i in range(n):
        y0, y1 = i / n * HM, (i + 1) / n * HM; c = (1.25, .16, .10) if i % 2 == 0 else (1.4, 1.35, 1.25); A = [np.array([mx + a * wid(y0), y0 - (.6 if i == 0 else 0), mz + b * wid(y0)]) for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1))]; B = [np.array([mx + a * wid(y1), y1, mz + b * wid(y1)]) for a, b in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
        for k in range(4):
            g.add(beam(A[k], B[k], .11, layer='metal', color=c, flags=FLAG_METAL, snow=.4))
            if hi: g.add(beam(A[k], B[(k + 1) % 4], .055, layer='metal', color=c, flags=FLAG_METAL, snow=.5)); g.add(beam(B[k], B[(k + 1) % 4], .07, layer='metal', color=c, flags=FLAG_METAL, snow=1.))
    g.add(tube([(mx, HM - .1, mz), (mx, HM + 2.2, mz)], .05, 5, 'metal', (1.3, 1.3, 1.25), flags=FLAG_METAL)); b = ball((mx, HM + 2.25, mz), .17, 'glow', (2., .2, .1), 8, snow=0.); b.D[:, 1] = 255; g.add(b)
    # cups, vane, dish, windsock
    for k in range(3 if hi else 0): a = k * 2.094; e = np.array([mx + .75 * math.cos(a), HM + .9, mz + .75 * math.sin(a)]); g.add(tube([(mx, HM + .9, mz), e], .025, 4, 'metal', (1.2, 1.2, 1.2), flags=FLAG_METAL)); g.add(ball(e, .15, 'paint', (.10, .12, .18), 7))
    D = lathe([(0, .0), (.45, .06), (.85, .24), (1.12, .50), (1.08, .52), (.80, .28), (.42, .10), (0, .04)], 16 if hi else 9, 'paint', (1.35, 1.32, 1.25), snow=.8, angle=50); D.rx(1.05).ry(.5).move(mx + .55, 9.2, mz + .62); g.add(D)
    if hi: g.add(tube([(mx + .55, 9.25, mz + .65), (mx + .86, 9.75, mz + 1.35)], .03, 4, 'metal', (.6, .6, .6), flags=FLAG_METAL))
    n = 9 if hi else 5; g.add(tube([(mx - .05, 13.0, mz + .5)] + [(mx - .05 - .05 * i, 13.0 - .012 * i * i, mz + .9 + i * .42) for i in range(n)], [.04] + [.42 - .24 * i / (n - 1) for i in range(n)], 9 if hi else 6, 'cloth', (1.5, .45, .06), snow=.3))
    for i in (1, 3, 5) if hi else (): g.add(tube([(mx - .05 - .05 * i, 13.0 - .012 * i * i, mz + .9 + i * .42), (mx - .05 - .05 * (i + 1), 13.0 - .012 * (i + 1) ** 2, mz + .9 + (i + 1) * .42)], [.425 - .24 * i / (n - 1), .425 - .24 * (i + 1) / (n - 1)], 9, 'cloth', CREAM, snow=.3))
    # guy ropes
    for a in (1.35, 2.9, 4.4): g.add(tube([(mx, 11.5, mz), (mx + 7.6 * math.sin(a), -3.2, mz + 7.6 * math.cos(a))], .03 if hi else .045, 4 if hi else 3, 'metal', (.5, .5, .55), flags=FLAG_METAL, snow=.2))
    if hi: g.add(snow_field([g], cell=.16, thick=.22, edge=.35, slope=.62, ymin=.9, target=700, noise=.35, seed=8, minarea=.3))
    bake_ao([g], rays=22 if hi else 10, dist=2.2, floor=.36); g.add(mound(3.4, 3.6, .8, 7, 14 if hi else 8).move(0, 0, 0)); g.add(mound(1.8, 1.8, .7, 9, 10 if hi else 7).move(mx, 0, mz)); return dict(solid=g)


if __name__ == '__main__':
    X = dict(cull=900); pack({n: dict(lods=[f(0), f(1)], extra=X) for n, f in (('snow_capy', snow_capy), ('ice_capy', ice_capy), ('totem', totem), ('station', station))}, f'{OUT_MODELS}/statues.glb')

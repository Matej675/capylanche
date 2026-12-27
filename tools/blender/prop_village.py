"""Village props: cabins, chalet, church, lanterns, light strings, hot spring, grandstand, podium.   -> village.glb"""
import sys
from prop_common import *

WARM = (1., .62, .26); RED, GREEN, BLUE, MUST, CREAM = (.42, .045, .035), (.045, .16, .10), (.05, .14, .32), (.62, .33, .05), (.78, .68, .50)
def snow_slab(hw, rise, L, T, seed=0, nx=9, nz_=8, bulge=.08, ridge=.35, sag=.10, cut=None, eave_drop=.06):
    """Thick snow blanket over a gable roof whose ridge runs along Z at y = 0 and whose eaves are at x = +-hw, y = -rise."""
    n2 = noise3; k = rise / hw; th = math.atan(k)
    # cross-section parameters: distance from the eave (inwards) and lift 0..1
    half = [(0, -.02), (-bulge * .9, .30), (-bulge * .55, .72), (.10, .97)] + [(hw * q, 1.) for q in np.linspace(.16, .86, max(2, nx // 2 - 1))]
    prof = [(-1, d, f) for d, f in half] + [(0, hw, 1.)] + [(1, d, f) for d, f in half[::-1]]
    ends = [(0, -.02), (-bulge, .32), (-bulge * .6, .74), (.10, .98)]; zs = [(-L / 2 + d, f) for d, f in ends] + [(z, 1.) for z in np.linspace(-L / 2 + .35, L / 2 - .35, nz_)] + [(L / 2 - d, f) for d, f in ends[::-1]]
    G = np.zeros((len(zs), len(prof), 3))
    for i, (z, fz) in enumerate(zs):
        for j, (s, d, fx) in enumerate(prof):
            x = s * (hw - d) if s else 0.; xc = min(abs(x), hw); y0 = -k * (xc if s else 0); r = math.sqrt(xc * xc + ridge * ridge * .3) - ridge * .55; ys = -k * max(0, r) if xc < hw * .5 else y0
            nn = 1 + .20 * float(n2(np.array([x * .55, z * .55, seed * 9.1]))) + .10 * float(n2(np.array([x * 1.7, z * 1.7, seed * 5.3]))); f = fx * fz if min(fx, fz) >= 0 else min(fx, fz); lift = T * f * nn * (1 + .18 * (xc / hw) ** 2)
            G[i, j] = [x + (s * math.sin(th) * lift * .35 if s else 0), (y0 if f < .5 else ys * .7 + y0 * .3) + lift * math.cos(th) - (eave_drop if abs(x) > hw * .98 else 0), z]
    uv = G[:, :, [0, 2]] / TILE['snow']; g = grid(G, 'snow', uv=uv); return g if g.N[:, 1].mean() > 0 else grid(G, 'snow', uv=uv, flip=True)
def mound(rx, rz, h, seed=0, seg=14, rings=4, y=0.):
    """Drift that hides the seam between a prop and the terrain."""
    P, F = [[0, h, 0]], []; r0 = np.random.default_rng(seed)
    for i in range(1, rings + 1):
        t = i / rings
        for j in range(seg):
            a = j / seg * 2 * np.pi; w = 1 + .16 * float(noise3(np.array([math.cos(a) * 1.3, math.sin(a) * 1.3, seed * 3.1]))) * t; P.append([math.cos(a) * rx * t * w, h * (math.cos(t * np.pi) * .5 + .5) - (.12 if i == rings else 0), math.sin(a) * rz * t * w])
    for j in range(seg): F.append([0, 1 + (j + 1) % seg, 1 + j])
    for i in range(rings - 1):
        for j in range(seg): a, b = 1 + i * seg + j, 1 + i * seg + (j + 1) % seg; F += [[a, b, b + seg], [a, b + seg, a + seg]]
    P = np.array(P); P[:, 1] += y; g = Geo(P, F, np.zeros_like(P), P[:, [0, 2]] / TILE['snow'], layer='snow'); return g.smooth()
def snow_pillow(sx, sz, h, seed=0, nx=6, nz_=5, bulge=.03):
    """Rounded cushion of snow, bottom centre at the origin, for posts, sills, rails, boxes."""
    ex = [(0, 0), (-bulge, .4), (sx * .06, .86)]; ez = [(0, 0), (-bulge, .4), (sz * .06, .86)]
    xs = [(-sx / 2 + d, f) for d, f in ex] + [(x, 1) for x in np.linspace(-sx * .32, sx * .32, max(1, nx - 5))] + [(sx / 2 - d, f) for d, f in ex[::-1]]; zs = [(-sz / 2 + d, f) for d, f in ez] + [(z, 1) for z in (np.linspace(-sz * .3, sz * .3, max(1, nz_ - 5)))] + [(sz / 2 - d, f) for d, f in ez[::-1]]
    G = np.array([[[x, h * min(fx, fz) * (1 + .22 * float(noise3(np.array([x * 2.5, z * 2.5, seed * 4.7])))) - (.015 if min(fx, fz) == 0 else 0), z] for x, fx in xs] for z, fz in zs]); uv = G[:, :, [0, 2]] / TILE['snow'] + seed * .13; return grid(G, 'snow', uv=uv, flip=True)
def drape(rock, th, seed=0, seg=22, rings=7, reach=.80):
    """Round cap of snow that lies on a boulder: follows its top, thick in the middle, with a soft lip that rolls over the edge."""
    b = bvh_of(rock); lo, hi = rock.P.min(0), rock.P.max(0); c = (lo + hi) / 2; hx, hz = (hi[0] - lo[0]) / 2 * reach, (hi[2] - lo[2]) / 2 * reach; P, F = [], []
    prof = [(i / (rings - 2) * .93, None) for i in range(1, rings - 1)] + [(1.0, .42), (.97, -.10)]
    def top(x, z):
        k = 1.
        while k > .2:
            h = b.ray_cast(Vector((c[0] + x * k, hi[1] + 1, c[2] + z * k)), Vector((0, -1, 0)))
            if h[0] is not None: return h[0].y
            k -= .08
        return hi[1]
    P.append([c[0], top(0, 0) + th, c[2]])
    for t, f in prof:
        for j in range(seg):
            a = j / seg * 2 * np.pi; w = 1 + .20 * float(noise3(np.array([math.cos(a) * 1.4, math.sin(a) * 1.4, seed * 3.7]))); x, z = math.cos(a) * hx * t * w, math.sin(a) * hz * t * w
            n = 1 + .28 * float(noise3(np.array([x * 5, z * 5, seed * 1.9]))); P.append([c[0] + x, top(x, z) + th * n * (math.sqrt(max(0, 1 - (t * .92) ** 2)) + .12 if f is None else f), c[2] + z])
    for j in range(seg): F.append([0, 1 + (j + 1) % seg, 1 + j])
    for i in range(len(prof) - 1):
        for j in range(seg): p, q = 1 + i * seg + j, 1 + i * seg + (j + 1) % seg; F += [[p, q, q + seg], [p, q + seg, p + seg]]
    P = np.array(P); return Geo(P, F, np.zeros_like(P), P[:, [0, 2]] / TILE['snow'], layer='snow').smooth()
def pane(w, h, k=0, emit=255, tint=(1, 1, 1)):
    oy, ox = divmod(k % 4, 2); P = np.array([[-w / 2, -h / 2, 0], [w / 2, -h / 2, 0], [w / 2, h / 2, 0], [-w / 2, h / 2, 0]]); UV = np.array([[0, 1], [1, 1], [1, 0], [0, 0.]]) * .485 + .0075 + np.array([ox, oy]) * .5
    return Geo(P, [[0, 1, 2], [0, 2, 3]], np.tile([0, 0, 1.], (4, 1)), UV, layer='glow', emit=emit, color=tint, snow=0)
def window(w, h, k=0, lod=0, frame_c=(.85, .8, .72), shutter=None, layer='paint', sill=True, t=.09, box_=None, muntin=(1, 1)):
    """Faces +Z, centred on the wall plane."""
    g = pane(w, h, k).move(0, 0, .03); b = .012 if lod == 0 else 0
    for s in (-1, 1): g.add(box(t, h + 2 * t, .12, b, layer, frame_c).move(s * (w / 2 + t / 2), 0, .05), box(w + (.10 if s > 0 else 0), t, .13, b, layer, frame_c).move(0, s * (h / 2 + t / 2), .05))
    if lod == 0:
        for i in range(muntin[0]): g.add(box(.035, h, .05, 0, layer, frame_c).move((i + 1) / (muntin[0] + 1) * w - w / 2, 0, .045))
        for i in range(muntin[1]): g.add(box(w, .035, .05, 0, layer, frame_c).move(0, (i + 1) / (muntin[1] + 1) * h - h / 2, .045))
        if sill: g.add(box(w + .34, .06, .22, .012, layer, frame_c).move(0, -h / 2 - t - .02, .11), snow_pillow(w + .32, .21, .085, k + 1).move(0, -h / 2 - t + .01, .11))
    if shutter:
        for s in (-1, 1): g.add(box(w * .52, h + .1, .045, b, 'paint', shutter).move(s * (w / 2 + t + w * .27), 0, .05))
        if lod == 0:
            for s in (-1, 1):
                for y in (-.3, .3): g.add(box(w * .46, .055, .03, 0, 'paint', tuple(np.array(shutter) * .7)).move(s * (w / 2 + t + w * .27), y * h, .085))
    if box_ and lod == 0: g.add(box(w + .2, .18, .22, .015, 'timber', (.9, .75, .6)).move(0, -h / 2 - .24, .16), snow_pillow(w + .2, .24, .13, k + 7).move(0, -h / 2 - .155, .16))
    return g
def door(w=1., h=2.05, c=(.5, .28, .14), lod=0):
    g = box(w, h, .08, .01, 'cedar', c).move(0, h / 2, .05); fr = (.62, .5, .38)
    for s in (-1, 1): g.add(box(.12, h + .1, .16, .015, 'timber', fr).move(s * (w / 2 + .06), h / 2 + .05, .06))
    g.add(box(w + .4, .15, .18, .015, 'timber', fr).move(0, h + .08, .07))
    if lod == 0:
        for y in (.35, 1.05, 1.7): g.add(box(w * .92, .10, .03, .006, 'timber', (.55, .42, .3)).move(0, y, .10))
        g.add(pane(.34, .34, 1, 220).move(0, 1.62, .125)); g.add(lathe([(0, 0), (.035, .01), (.03, .05), (0, .06)], 8, 'rust').rx(np.pi / 2).move(w * .36, 1., .11))
    return g
def gable_roof(hw, rise, L, y, T=.42, seed=0, lod=0, over_t=.10, layer='shingle', rafters=True, barge=(.75, .6, .45), ice=True):
    """Roof boards, rafters, barge boards, snow, icicles. Ridge along Z at height y."""
    g, ice_g = Geo(), Geo(); k = rise / hw; sl = math.hypot(hw, rise); a = math.atan(k)
    for s in (-1, 1):
        n = np.array([s * math.sin(a), math.cos(a), 0]); P = lambda u, z, t: np.array([s * hw * u, -rise * u, z]) + n * t
        G = np.array([[P(u, z, 0) for z in (-L / 2, L / 2)] for u in (0, 1)]); T2 = TILE[layer]; uv = np.array([[[z / T2, u * sl / T2] for z in (-L / 2, L / 2)] for u in (0, 1)]); q = grid(G, layer, uv=uv); g.add(q if q.N[:, 1].mean() > 0 else grid(G, layer, uv=uv, flip=True))
        G = np.array([[P(u, z, -over_t) for z in (-L / 2, L / 2)] for u in (0, .5, 1)]); T3 = TILE['plank']; uv = np.array([[[z / T3, u * sl / T3] for z in (-L / 2, L / 2)] for u in (0, .5, 1)]); q = grid(G, 'plank', (.75, .68, .6), uv=uv); g.add(q if q.N[:, 1].mean() < 0 else grid(G, 'plank', (.75, .68, .6), uv=uv, flip=True))
        # eave fascia and barge boards
        e = P(1, 0, -over_t / 2); g.add(box(.06, over_t + .07, L, 0 if lod else .012, 'timber', barge, 2).rz(-s * a * .0).move(*e))
        for z in (-L / 2, L / 2): g.add(beam(P(-.0, z, -over_t * .6), P(1.015, z, -over_t * .6), .07, .24, .0 if lod else .015, 'timber', barge, up=(0, 1, 0)))
        if rafters and lod == 0:
            m = max(3, int(L / .85))
            for i in range(m): z = -L / 2 + .25 + (L - .5) * i / (m - 1); g.add(beam(P(.55, z, -over_t - .05), P(.985, z, -over_t - .05), .09, .11, 0, 'timber', (.7, .55, .42)))
        if ice: ice_g.add(icicles(P(1.0, -L / 2 + .2, -over_t - .02) + [s * .03, 0, 0], P(1.0, L / 2 - .2, -over_t - .02) + [s * .03, 0, 0], int(L * (2.6 if lod == 0 else 1.2)), .12, .62, .03 if lod == 0 else .045, 5 if lod == 0 else 3, seed + (s > 0)))
    g.add(snow_slab(hw + .03, rise, L + .06, T, seed, 9 if lod == 0 else 5, 8 if lod == 0 else 3))
    for q in (g, ice_g): q.move(0, y, 0)
    return g, ice_g
def gable_wall(hw, rise, y, z, layer, color=(1, 1, 1), t=None):
    """Triangles closing a gable at +z and -z."""
    g = Geo(); T = TILE[layer]
    for s in (-1, 1): P = np.array([[-hw, y, s * z], [hw, y, s * z], [0, y + rise, s * z]]); g.add(Geo(P, [[0, 1, 2]] if s > 0 else [[0, 2, 1]], np.tile([0, 0, s], (3, 1)), np.column_stack([P[:, 0], -P[:, 1]]) / T, layer=layer, color=color))
    return g
def walls(w, d, y0, y1, layer, color=(1, 1, 1), sub=1):
    g = Geo(); T = TILE[layer]
    for ax, s in ((0, 1), (0, -1), (1, 1), (1, -1)):
        L = d if ax == 0 else w; nx = max(1, int(L / 1.2)) if sub else 1; ny = max(1, int((y1 - y0) / .9)) if sub else 1; us = np.linspace(-L / 2, L / 2, nx + 1); ys = np.linspace(y0, y1, ny + 1)
        G = np.array([[[s * w / 2, y, -u * s] if ax == 0 else [u * s, y, s * d / 2] for u in us] for y in ys]); uv = np.array([[[u / T, -y / T] for u in us] for y in ys]); g.add(grid(G, layer, color, uv=uv))
    return g
def log_walls(w, d, y0, n, r=.15, color=(1.5, 1.35, 1.15), ext=.28, seg=8):
    g = Geo(); st = r * 1.72
    for i in range(n):
        for s in (-1, 1):
            c = np.array(color) * rng.uniform(.82, 1.12); y = y0 + r + i * st; g.add(log((-w / 2 - ext, y, s * d / 2), (w / 2 + ext, y, s * d / 2), r, r, seg, 'bark' if False else 'timber', c, n=3, wob=.04)); y += st / 2; g.add(log((s * w / 2, y, -d / 2 - ext), (s * w / 2, y, d / 2 + ext), r, r, seg, 'timber', c, n=3, wob=.04))
    return g
def firewood(L, h, depth=.42, lod=0, seed=0):
    """Split logs stacked against a wall (along X, ends towards +Z)."""
    r = np.random.default_rng(seed); g = Geo(); q = .075; ny = int(h / (q * 1.75)); nx = int(L / (q * 2.05))
    if lod: T = TILE['logend']; G = np.array([[[x, y, depth / 2] for x in (-L / 2, L / 2)] for y in (0, h)]); g.add(grid(G, 'logend', uv=np.array([[[x / .30, -y / .30] for x in (-L / 2, L / 2)] for y in (0, h)]))); g.add(snow_pillow(L + .06, depth + .1, .14, seed).move(0, h, 0)); return g
    for j in range(ny):
        for i in range(nx - (j % 2)):
            x = -L / 2 + q * 1.02 + (i + .5 * (j % 2)) * q * 2.05; rr = q * r.uniform(.82, 1.08); z = r.uniform(-.03, .03); t_ = log((x, q + j * q * 1.72, -depth / 2 * (1 if i in (0, nx - 1 - j % 2) or j == ny - 1 else .2) + z), (x, q + j * q * 1.72, depth / 2 + z), rr, rr, 6, 'bark', np.ones(3) * r.uniform(1.1, 1.8), wob=.12); t_.F = t_.F[(t_.P[t_.F][:, :, 2] > depth / 2 - .01).any(1)]; g.add(t_)
    for s in (-1, 1): g.add(box(.08, h + .15, .10, .01, 'timber', (.8, .65, .5)).move(s * (L / 2 + .06), (h + .15) / 2, 0))
    g.add(snow_pillow(L + .08, depth + .1, .15, seed).move(0, h - .02, 0)); return g
def chimney(w, h, lod=0, seed=0):
    g = Geo().add(walls(w, w, -h, 0, 'stone', (1.05, 1, .95), 0)); g.add(box(w + .14, .10, w + .14, .02 if lod == 0 else 0, 'stone', (1.1, 1.05, 1)).move(0, .02, 0)); g.add(snow_pillow(w + .16, w + .16, .16, seed).move(0, .06, 0)); return g
def ground_drifts(w, d, h=.38, seed=0, lod=0):
    """Snow banked against the four walls."""
    g = Geo(); n = 12 if lod == 0 else 5
    for ax, s in ((0, 1), (0, -1), (1, 1), (1, -1)):
        L = (d if ax == 0 else w) + .9; o = (w if ax == 0 else d) / 2; G = np.zeros((4, n + 1, 3))
        for j in range(n + 1):
            u = (j / n - .5) * L; hh = h * (.65 + .5 * float(noise3(np.array([u * .7, s * 3. + ax * 7, seed * 5.])))); hh *= .5 + .5 * min(1, (L / 2 - abs(u)) / .5); out = .9 + .35 * float(noise3(np.array([u * .5, ax * 9. + s, seed])))
            for i, (dd, hy) in enumerate(((-.12, 1.05), (.22, .82), (.55 * out, .30), (out, -.12))): G[i, j] = [s * (o + dd), hh * hy, u] if ax == 0 else [u, hh * hy, s * (o + dd)]
        uv = G[:, :, [0, 2]] / TILE['snow']; q = grid(G, 'snow', uv=uv); g.add(q if q.N[:, 1].mean() > 0 else grid(G, 'snow', uv=uv, flip=True))
    return g
def lantern(lod=0, emit=255, hang=True):
    """Iron lantern, origin at its hanging ring."""
    g = Geo(); s = .13; h = .30; dark = (.55, .50, .46)
    g.add(lathe([(.012, -.12), (.02, -.10), (.17, -.20), (.175, -.225), (.05, -.225)], 4 if lod else 8, 'rust', dark, angle=30).ry(np.pi / 4)); T = Geo()
    for i in range(4): p = pane(.215, h, 2, emit, (1.25, .95, .60)); T.add(p.move(0, -.225 - h / 2, .108).ry(i * np.pi / 2))
    g.add(T)
    if lod == 0:
        for i in range(4): g.add(box(.022, h + .02, .022, 0, 'rust', dark).move(.112, -.225 - h / 2, .112).ry(i * np.pi / 2)); g.add(box(.22, .016, .016, 0, 'rust', dark).move(0, -.225 - h / 2, .116).ry(i * np.pi / 2))
        g.add(tube([(0, -.11, 0), (.03, -.06, 0), (0, -.01, 0), (-.03, -.06, 0), (0, -.11, 0)], .008, 4, 'rust', dark))
    g.add(box(.27, .035, .27, .008 if lod == 0 else 0, 'rust', dark).move(0, -.24 - h, 0)); sn = snow_pillow(.26, .26, .10, 3); sn.P[:, 1] -= np.hypot(sn.P[:, 0], sn.P[:, 2]) * .45; g.add(sn.move(0, -.105, 0)); return g
def finish(solid, ice=None, occ=(), rays=24, dist=2.2, floor=.28, **k):
    gs = [solid] + ([ice] if ice is not None and ice.tris else []); bake_ao(gs[:1], occ, rays=rays, dist=dist, floor=floor, **k); r = {'solid': solid}
    if ice is not None and ice.tris: r['ice'] = ice
    return r

# ---------------------------------------------------------------- buildings (front = +Z)
def cabin_a(lod):
    reseed(1); g, ice = Geo(), Geo(); w, d, h = 6.0, 5.0, 2.65
    g.add(walls(w + .3, d + .3, -.6, .32, 'stone', sub=lod == 0)); n = 9
    if lod == 0: g.add(log_walls(w, d, .3, n))
    else: g.add(walls(w + .15, d + .15, .3, h + .1, 'siding', (1.6, 1.4, 1.2), 0))
    rw, rise, L = w / 2 + .95, 2.35, d + 1.7; yr = h + .15 + rise * (w / 2 + .1) / rw
    r, i = gable_roof(rw, rise, L, yr + .12, .50, 3, lod); g.add(r); ice.add(i); g.add(gable_wall(w / 2 + .1, rise * (w / 2 + .1) / rw, h + .15, d / 2 + .08, 'plank', (1.25, 1.05, .85)))
    z = d / 2 + .15; g.add(door(1.0, 2.0, (.55, .30, .15), lod).move(-1.25, .32, z)); g.add(window(1.05, .95, 0, lod, shutter=RED).move(1.25, 1.55, z)); g.add(window(.8, .8, 1, lod, shutter=None).move(0, 3.55, d / 2 + .06))
    for s, k in ((-1, 2), (1, 3)): g.add(window(1.0, .9, k, lod, shutter=RED).ry(s * np.pi / 2).move(s * (w / 2 + .15), 1.55, .2))
    g.add(window(1.0, .9, 1, lod).ry(np.pi).move(0, 1.55, -z)); c = chimney(.75, 2.6, lod, 4).move(1.6, yr + .65, -1.1); g.add(c)
    # porch: step, posts, small lantern, firewood
    g.add(box(2.2, .16, 1.1, .02, 'plank', (1.1, 1, .9), 0).move(-1.25, .22, z + .5), box(1.5, .14, .5, .02, 'plank', (1.1, 1, .9), 0).move(-1.25, .07, z + 1.25)); g.add(snow_pillow(.8, .9, .10, 5).move(-2.0, .30, z + .5)); g.add(lantern(lod).move(-.48, 2.25, z + .16)); g.add(firewood(1.7, 1.05, .42, lod, 5).move(2.05, .30, z + .22) if False else firewood(2.4, 1.15, .42, lod, 5).ry(np.pi / 2).move(w / 2 + .42, .05, -1.35) if False else firewood(1.5, 1.0, .42, lod, 5).ry(-np.pi / 2).move(-w / 2 - .42, .02, -1.5)); g.add(ground_drifts(w + .3, d + .3, .34, 2, lod))
    return finish(g, ice)
def cabin_b(lod):
    """Taller, narrow two-storey house: stone ground floor, plank upper floor, steep roof."""
    reseed(2); g, ice = Geo(), Geo(); w, d = 5.4, 6.4; g.add(walls(w, d, -.6, 2.55, 'stone', (1.15, 1.1, 1.02), lod == 0)); y1 = 2.55; h2 = 4.75; W2, D2 = w + .5, d + .5
    g.add(walls(W2, D2, y1, h2, 'plank', (1.05, .85, .66), lod == 0)); G = box(W2 + .06, .22, D2 + .06, .02, 'timber', (.62, .5, .38)).move(0, y1, 0); g.add(G)
    if lod == 0:
        for x in np.linspace(-W2 / 2 + .3, W2 / 2 - .3, 7): g.add(box(.16, .16, .55, .015, 'timber', (.62, .5, .38), 2).move(x, y1 - .16, D2 / 2 + .02))
        for sx in (-1, 1):
            for sz in (-1, 1): g.add(box(.2, h2 - y1, .2, .02, 'timber', (.62, .5, .38)).move(sx * W2 / 2, (y1 + h2) / 2, sz * D2 / 2))
    rw, rise, L = W2 / 2 + .75, 3.2, D2 + 1.4; r, i = gable_roof(rw, rise, L, h2 + rise * (W2 / 2) / rw + .1, .46, 8, lod); g.add(r); ice.add(i); g.add(gable_wall(W2 / 2, rise * (W2 / 2) / rw, h2, D2 / 2, 'plank', (1.05, .85, .66)))
    z, z2 = d / 2, D2 / 2; g.add(door(1.1, 2.05, (.18, .30, .26), lod).move(.95, 0, z)); g.add(window(1.0, 1.0, 3, lod, shutter=GREEN).move(-1.2, 1.35, z))
    for x, k in ((-1.45, 0), (0, 1), (1.45, 2)): g.add(window(.78, 1.0, k, lod, shutter=GREEN if False else None, box_=1).move(x, 3.65, z2))
    g.add(window(.75, .95, 2, lod).move(0, 5.75, z2))
    for s in (-1, 1):
        for zz, k in ((-1.7, 0), (1.2, 3)): g.add(window(.9, 1.0, k + (s > 0), lod, shutter=GREEN).ry(s * np.pi / 2).move(s * W2 / 2, 3.65, zz)); g.add(window(.8, .8, k + 1, lod).ry(s * np.pi / 2).move(s * w / 2, 1.4, zz))
    g.add(window(.9, 1.0, 1, lod).ry(np.pi).move(0, 3.65, -z2)); g.add(chimney(.8, 3.0, lod, 6).move(-1.35, h2 + rise + .25, -1.4)); g.add(box(1.7, .18, 1.0, .03, 'stone', (1.2, 1.1, 1), 0).move(.95, .06, z + .45)); g.add(lantern(lod).move(.15, 2.42, z + .32)); g.add(firewood(2.0, 1.2, .42, lod, 9).ry(np.pi / 2).move(w / 2 + .26, .02, -.4)); g.add(ground_drifts(w, d, .42, 5, lod)); return finish(g, ice)
def chalet(lod):
    """The big inn: stone base, plaster, dark timber upper floors, carved balcony, wide roof."""
    reseed(3); g, ice = Geo(), Geo(); w, d = 11.0, 9.0; g.add(walls(w + .2, d + .2, -.8, .75, 'stone', (1.1, 1.05, 1), lod == 0)); g.add(walls(w, d, .75, 3.2, 'plaster', (1.05, 1., .93), lod == 0)); W2, D2 = w + .3, d + .3; y1, h2 = 3.2, 6.1; g.add(walls(W2, D2, y1, h2, 'siding', (1.5, 1.2, .95), lod == 0)); tim = (.55, .40, .28); g.add(box(W2 + .1, .28, D2 + .1, .03, 'timber', tim).move(0, y1, 0))
    rw, rise, L = W2 / 2 + 1.5, 3.7, D2 + 3.0; k = rise / rw; yr = h2 + k * W2 / 2 + .12; r, i = gable_roof(rw, rise, L, yr, .62, 12, lod, .14); g.add(r); ice.add(i); g.add(gable_wall(W2 / 2, k * W2 / 2, h2, D2 / 2, 'siding', (1.5, 1.2, .95))); z, z2 = d / 2, D2 / 2
    for x in (-W2 / 2 + .1, 0, W2 / 2 - .1) if lod == 0 else (): # purlin heads carrying the roof
        yy = yr - k * abs(x) - .32
        for s in (-1, 1): g.add(box(.24, .28, 1.5, .03, 'timber', tim, 2).move(x, yy, s * (z2 + .6)), beam((x, yy - 1.0, s * z2), (x, yy - .1, s * (z2 + .95)), .16, .18, .02, 'timber', tim))
    # balcony across the front
    by, bd = 3.32, 1.45; g.add(box(W2 + .2, .12, bd, .015, 'plank', (.95, .8, .65), 0).move(0, by, z2 + bd / 2)); pz = z2 + bd - .08
    for x in np.linspace(-W2 / 2 + .1, W2 / 2 - .1, 7 if lod == 0 else 4):
        g.add(box(.15, 1.12, .15, .02 if lod == 0 else 0, 'timber', tim).move(x, by + .55, pz)); g.add(beam((x, by - .95, z2), (x, by - .08, z2 + bd - .25), .13, .15, .015 if lod == 0 else 0, 'timber', tim))
    g.add(box(W2 + .3, .10, .18, .02, 'timber', tim, 0).move(0, by + 1.08, pz), box(W2 + .1, .09, .09, 0, 'timber', tim, 0).move(0, by + .22, pz)); g.add(snow_pillow(W2 + .28, .22, .13, 4, 16).move(0, by + 1.125, pz)); g.add(snow_pillow(W2, .5, .16, 9, 12).move(0, by + .05, pz - .34))
    m = 34 if lod == 0 else 0
    for q in range(m):
        x = -W2 / 2 + .28 + (W2 - .56) * q / (m - 1); s = shape(np.array([(-.10, 0), (.10, 0), (.10, .22), (.055, .30), (.10, .42), (.10, .74), (-.10, .74), (-.10, .42), (-.055, .30), (-.10, .22)]), .035, 'cedar', (.80, .55, .40)); g.add(s.move(x, by + .25, pz - .02))
    if lod: g.add(box(W2, .74, .04, 0, 'cedar', (.80, .55, .40), 1).move(0, by + .62, pz))
    for x, kk in ((-4.2, 0), (-2.1, 1), (2.1, 2), (4.2, 3)): g.add(window(1.1, 1.45, kk, lod, shutter=RED, muntin=(1, 2)).move(x, 4.75, z2))
    g.add(door(1.2, 2.1, (.5, .28, .15), lod).move(0, by + .05, z2)); pass
    g.add(window(1.3, 1.25, 1, lod, shutter=RED, box_=1).move(0, 7.7, z2)); g.add(door(1.7, 2.35, (.45, .24, .12), lod).move(0, .75 - .05, z)); 
    for x, kk in ((-3.6, 2), (3.6, 0)): g.add(window(1.7, 1.35, kk, lod, frame_c=(.55, .4, .28), layer='timber', muntin=(2, 1), box_=1).move(x, 2.05, z))
    for s in (-1, 1):
        for zz, kk in ((-2.8, 0), (0, 1), (2.8, 2)): g.add(window(1.0, 1.3, kk + (s > 0), lod, shutter=RED).ry(s * np.pi / 2).move(s * W2 / 2, 4.75, zz)); g.add(window(1.1, 1.1, kk + 1, lod, frame_c=(.55, .4, .28), layer='timber').ry(s * np.pi / 2).move(s * w / 2, 2.05, zz))
    for x, kk in ((-3, 3), (3, 1)): g.add(window(1.1, 1.3, kk, lod).ry(np.pi).move(x, 4.75, -z2), window(1.1, 1.1, kk + 1, lod).ry(np.pi).move(x, 2.05, -z))
    for i_, (sw, yy) in enumerate(((3.2, .60), (3.5, .40), (3.8, .20))): g.add(box(sw, .2, .38, .03, 'stone', (1.25, 1.2, 1.12), 0).move(0, yy, z + .3 + .38 * i_))
    for x in (-1.25, 1.25): g.add(lantern(lod).scale(1.25).move(x, 3.0, z + .5))
    g.add(chimney(1.0, 3.2, lod, 2).move(3.0, yr + .75, -1.8), chimney(.85, 3.2, lod, 3).move(-2.6, yr + .7, 1.6)); g.add(firewood(3.0, 1.35, .45, lod, 3).ry(np.pi / 2).move(w / 2 + .4, -.05, -2.4)); g.add(ground_drifts(w + .2, d + .2, .55, 9, lod)); return finish(g, ice, dist=3.)
def church(lod):
    """Village landmark: plaster nave, stone bell tower with a needle roof, 21 m to the top. Tower at the front (+Z)."""
    reseed(4); g, ice = Geo(), Geo(); w, d = 7., 11.; zc = -4.6; pl = (1.12, 1.08, 1.0); n = Geo(); n.add(walls(w + .2, d + .2, -.8, .8, 'stone', sub=lod == 0), walls(w, d, .8, 4.6, 'plaster', pl, lod == 0)); rw, rise, L = w / 2 + .6, 4.2, d + .8; k = rise / rw; r, i = gable_roof(rw, rise, L, 4.6 + k * w / 2 + .1, .5, 21, lod, rafters=False); n.add(r, gable_wall(w / 2, k * w / 2, 4.6, d / 2, 'plaster', pl))
    def arch_window(W, H, k_, lod=lod):
        a = np.vstack([[(-W / 2, -H / 2), (W / 2, -H / 2)], circle(W / 2, 7 if lod == 0 else 4, 0, H / 2 - W / 2, 0, np.pi)]); q = shape(a, .03, 'glow', (1.1, .95, .8), snow=0, back=False, emit=255); oy, ox = divmod(k_ % 4, 2); q.UV = np.column_stack([(q.P[:, 0] / W + .5) * .47 + .015 + ox * .5, (.5 - q.P[:, 1] / H) * .47 + .015 + oy * .5]); out = np.vstack([[(-W / 2 - .16, -H / 2 - .12), (W / 2 + .16, -H / 2 - .12)], circle(W / 2 + .16, 7 if lod == 0 else 4, 0, H / 2 - W / 2, 0, np.pi)]); q.add(shape(out, .10, 'stone', (1.35, 1.3, 1.2), holes=[a], back=False))
        if lod == 0: q.add(box(.05, H, .05, 0, 'timber', (.4, .3, .25)).move(0, 0, .06)); [q.add(box(W, .04, .05, 0, 'timber', (.4, .3, .25)).move(0, y, .06)) for y in (-H * .2, H * .12)]; q.add(snow_pillow(W + .3, .2, .1, k_).move(0, -H / 2 - .02, .12))
        return q
    for s in (-1, 1):
        for j, zz in enumerate((-3.6, -.9, 1.8)): n.add(arch_window(.95, 2.3, j + (s > 0)).ry(s * np.pi / 2).move(s * w / 2, 2.9, zz))
        if lod == 0:
            for zz in (-5.1, -2.25, .45, 3.2): n.add(box(.7, 3.2, .55, .04, 'stone', (1.15, 1.1, 1.05), 1).move(s * (w / 2 + .25), 1.5, zz), snow_pillow(.75, .6, .16, int(zz * 3) + 20).move(s * (w / 2 + .25), 3.09, zz))
    n.move(0, 0, zc); i.move(0, 0, zc); g.add(n); ice.add(i); tw = 4.2; tz = 2.2; T = Geo().add(walls(tw + .3, tw + .3, -.8, 1.4, 'stone', sub=lod == 0), walls(tw, tw, 1.4, 11.2, 'plaster', pl, lod == 0))
    for y in (6.2, 11.2): T.add(box(tw + .35, .28, tw + .35, .04, 'stone', (1.3, 1.25, 1.15)).move(0, y, 0)); 
    for sx in (-1, 1):
        for sz in (-1, 1):
            if lod == 0: [T.add(box(.5 if q % 2 else .72, .42, .72 if q % 2 else .5, .025, 'stone', (1.3, 1.25, 1.18)).move(sx * (tw / 2 - .16 if q % 2 else tw / 2 - .27), 1.65 + q * .46, sz * (tw / 2 - .27 if q % 2 else tw / 2 - .16))) for q in range(20)]
    # belfry with open arches and a bronze bell
    b0, b1 = 11.3, 13.8
    for sx in (-1, 1):
        for sz in (-1, 1): T.add(box(.8, b1 - b0, .8, .04, 'stone', (1.25, 1.2, 1.12), 1).move(sx * (tw / 2 - .35), (b0 + b1) / 2, sz * (tw / 2 - .35)))
    T.add(box(tw + .1, .5, tw + .1, .04, 'stone', (1.25, 1.2, 1.12)).move(0, b1 + .1, 0)); T.add(lathe([(.72, 0), (.62, .12), (.48, .45), (.40, .85), (.22, 1.02), (0, 1.05)], 14 if lod == 0 else 7, 'metal', (.75, .42, .12), flags=FLAG_METAL).move(0, 11.75, 0)); T.add(box(tw - .6, .16, .16, 0, 'timber', (.6, .5, .4), 0).move(0, 12.95, 0)); T.add(snow_pillow(tw + .2, tw + .2, .12, 4).move(0, 11.32, 0))
    # needle roof: concave four-sided spire with snow lying on it
    prof = [(3.35, 0), (2.45, .75), (1.7, 2.1), (.95, 4.6), (.12, 8.0)]; sp = lathe([(r_, y) for r_, y in prof], 4, 'shingle', (1.0, .95, .9), angle=20).ry(np.pi / 4); T.add(sp.move(0, b1 + .3, 0)); T.add(box(tw + .55, .1, tw + .55, 0, 'plank', (.6, .5, .4)).move(0, b1 + .36, 0))
    sn = [(3.42, -.02), (3.50, .16), (3.36, .34), (2.52, 1.02), (1.80, 2.32), (1.08, 4.7), (.62, 6.1), (.40, 6.75), (.18, 7.0)]; q = lathe(sn, 8 if lod == 0 else 4, 'snow', angle=80); a = np.arctan2(q.P[:, 0], q.P[:, 2]); f = 1 / np.maximum(np.abs(np.cos(a)), np.abs(np.sin(a))) if lod == 0 else 1; q = q.ry(np.pi / 4 if lod else 0); 
    if lod == 0: q.P[:, 0] *= f * .7071; q.P[:, 2] *= f * .7071; nn = noise3(q.P * 1.1); q.P[:, 1] += nn * .12; q.smooth(70)
    T.add(q.move(0, b1 + .3, 0)); T.add(lathe([(.09, 0), (.16, .12), (.09, .26), (.03, .3), (.03, 1.5)], 8, 'metal', (.9, .6, .15), flags=FLAG_METAL).move(0, b1 + 8.2, 0)); 
    if lod == 0: T.add(shape([(0, -.14), (.62, 0), (0, .14), (-.35, .1), (-.2, 0), (-.35, -.1)], .03, 'metal', (.9, .6, .15), flags=FLAG_METAL).move(0, b1 + 9.45, -.015))
    # clock faces
    for q in range(4 if lod == 0 else 2):
        a = q * (np.pi / 2 if lod == 0 else np.pi); c = shape(circle(.95, 24 if lod == 0 else 10), .10, 'timber', (.5, .36, .25), back=False).add(shape(circle(.80, 24 if lod == 0 else 10), .13, 'paint', (1.3, 1.22, 1.0), back=False, emit=60))
        if lod == 0:
            for hh in range(12): c.add(box(.05, .16, .02, 0, 'paint', (.03, .03, .04)).move(0, .66, .14).rz(hh * np.pi / 6))
            c.add(box(.07, .46, .02, 0, 'paint', (.03, .03, .04)).move(0, .20, .15).rz(-1.05), box(.05, .66, .02, 0, 'paint', (.03, .03, .04)).move(0, .28, .16).rz(.35))
        T.add(c.move(0, 9.2, tw / 2).ry(a))
    T.add(arch_window(.9, 1.9, 1).move(0, 5., tw / 2)); [T.add(arch_window(.7, 1.5, 2).ry(s * np.pi / 2).move(s * tw / 2, 7.6, 0)) for s in (-1, 1)]; 
    dr = np.vstack([[(-.85, 0), (.85, 0)], circle(.85, 9 if lod == 0 else 5, 0, 1.9, 0, np.pi)]); do = np.vstack([[(-1.15, 0), (1.15, 0)], circle(1.15, 9 if lod == 0 else 5, 0, 1.9, 0, np.pi)]); T.add(shape(dr, .05, 'cedar', (.5, .28, .16), back=False).move(0, .1, tw / 2 + .12), shape(do, .26, 'stone', (1.35, 1.3, 1.2), holes=[dr], back=False).move(0, .1, tw / 2 + .1)); T.add(box(2.8, .2, .9, .03, 'stone', (1.25, 1.2, 1.1), 0).move(0, 0, tw / 2 + .7)); T.add(*[lantern(lod).scale(1.2).move(x, 2.9, tw / 2 + .42) for x in (-1.6, 1.6)]); T.move(0, 0, tz); g.add(T)
    dg = ground_drifts(w + .2, d + .2, .5, 13, lod).move(0, 0, zc); g.add(dg, ground_drifts(tw + .3, tw + .3, .4, 14, lod).move(0, 0, tz)); return finish(g, ice, dist=3.)
def lantern_post(lod):
    reseed(5); g = Geo(); g.add(tube([(0, -.4, 0), (.01, .8, 0), (-.01, 1.9, .01), (0, 2.95, 0)], [.115, .10, .09, .082], 8 if lod == 0 else 5, 'timber', (1.0, .85, .68), caps=True, up=(0, 0, 1), wob=.06, endlayer='logend')); g.add(beam((0, 2.58, -.18), (0, 2.68, .78), .085, .10, .012 if lod == 0 else 0, 'timber', (.95, .8, .62)), beam((0, 2.05, .03), (0, 2.60, .50), .06, .07, 0, 'timber', (.95, .8, .62)))
    g.add(lantern(lod).scale(1.55).move(0, 2.62, .66)); g.add(snow_pillow(.26, .26, .20, 1).move(0, 2.94, 0)); s = snow_pillow(.13, .62, .09, 2, 5, 7); s.P[:, 1] += s.P[:, 2] * .10; g.add(s.move(0, 2.70, .40)); g.add(mound(.62, .58, .30, 3, 12 if lod == 0 else 7, 4 if lod == 0 else 2))
    if lod == 0:
        for y in (1.0, 1.06, 1.12): g.add(tube([(.108 * math.sin(a), y, .108 * math.cos(a)) for a in np.linspace(0, 2 * np.pi, 9)], .022, 4, 'rope', vscale=4))
    return finish(g, dist=1.2)
def string_lights(lod):
    """6 m light string along X. Both ends sit at y = 0 (the attachment height), lowest point y = -0.75."""
    g = Geo(); n = 13; f = lambda x: -.75 * (1 - (x / 3) ** 2); xs = np.linspace(-3, 3, 17 if lod == 0 else 9); w = lambda x: 255 * (1 - (x / 3) ** 2); c = tube(np.column_stack([xs, f(xs), 0 * xs]), .014, 4 if lod == 0 else 3, 'cloth', (.06, .07, .06), flags=FLAG_SWING); g.add(c); cols = [(1.5, .85, .35), (1.7, .5, .22), (1.4, 1.0, .55), (1.6, .72, .28)]
    for i in range(n):
        x = -3 + 6 * (i + .5) / n; y = f(x); 
        if lod == 0: g.add(lathe([(.028, -.09), (.03, -.02), (.012, 0)], 6, 'cloth', (.05, .06, .05), flags=FLAG_SWING).move(x, y, 0)); b = lathe([(0, -.225), (.034, -.21), (.052, -.165), (.040, -.11), (.024, -.085)], 7, 'glow', cols[i % 4], snow=0, emit=255, flags=FLAG_SWING)
        else: b = lathe([(0, -.225), (.055, -.16), (0, -.08)], 4, 'glow', cols[i % 4], snow=0, emit=255, flags=FLAG_SWING)
        b.UV[:] = [.25, .16]; g.add(b.move(x, y, 0))
    g.D[:, 2] = np.clip(w(g.P[:, 0]), 0, 255); return {'solid': g}
def barrel_g(lod, r=.32, h=.92, c=(1., .82, .62)):
    n = 14 if lod == 0 else 8; pr = [(r * .84, 0), (r * .96, h * .22), (r, h * .5), (r * .96, h * .78), (r * .84, h)] if lod == 0 else [(r * .84, 0), (r, h * .5), (r * .84, h)]; g = lathe(pr, n, 'plank', c, angle=60); g.UV = np.column_stack([g.P[:, 1] / 1.8, np.tile(np.linspace(0, 1, n + 1), len(pr)) * 1.0]); g.add(shape(circle(r * .80, n), .02, 'plank', c, back=False).rx(-np.pi / 2).move(0, h - .035, 0))
    for y in (h * .10, h * .30, h * .70, h * .90) if lod == 0 else (): rr = np.interp(y, [0, h * .22, h * .5, h * .78, h], [r * .84, r * .96, r, r * .96, r * .84]) + .008; g.add(lathe([(rr - .02, -.028), (rr, -.026), (rr, .026), (rr - .02, .028)], n, 'rust', (.8, .75, .72), angle=30).move(0, y, 0))
    return g
def hay_bale(lod, alone=True):
    reseed(7); w, h, d = 1.15, .62, .68; n = 7 if lod == 0 else 2; g = Geo(); b = box(w, h, d, .05, 'hay', (1.25, 1.1, .8), 0)
    if lod == 0:
        ob = to_obj(b.P, b.F); m = ob.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = .06; P, F = eval_mesh(ob); N = vnormals(P, F); P = P + N * (noise3(P * 7)[:, None] * .035 - .02); 
        for x in (-.3, .3): P[:, [1, 2]] *= 1 - .09 * np.exp(-((P[:, :1] - x) / .05) ** 2)
        P, F = decimate(P, F, 620); N = vnormals(P, F); ax = np.argmax(np.abs(N), 1); uv = np.where((ax == 0)[:, None], P[:, [2, 1]], np.where((ax == 1)[:, None], P[:, [2, 0]], P[:, [1, 0]])) / TILE['hay']; b = Geo(P, F, N, uv, layer='hay', color=(1.25, 1.1, .8))
        for x in (-.3, .3): b.add(tube([(x, y * (h / 2 - .005), z * (d / 2 - .005)) for y, z in ((1, 0), (1, .9), (.9, 1), (0, 1), (-.9, 1), (-1, .9), (-1, 0), (-1, -.9), (-.9, -1), (0, -1), (.9, -1), (1, -.9), (1, 0))], .012, 4, 'rope', (1.2, .7, .5), vscale=4))
    g.add(b.move(0, h / 2 - .02, 0)); g.add(snow_pillow(w * .98, d * .98, .17, 5, 9, 8).move(0, h - .035, 0))
    if not alone: return g
    g.add(mound(.85, .62, .14, 5, 12 if lod == 0 else 6, 3 if lod == 0 else 2)); return finish(g, dist=.9)
def hay_stack(lod):
    """Two bales with a third one on top, the soft obstacle in the village street."""
    g = Geo()
    for x, y, z, a in ((-.70, 0, 0, .06), (.69, 0, .03, -.09), (.05, .68, .02, .16)): g.add(hay_bale(lod, False).scale(1.12).ry(a).move(x, y, z))
    g.add(mound(1.75, .95, .20, 9, 20 if lod == 0 else 8, 3 if lod == 0 else 2)); return finish(g, dist=1.2)
def hot_spring(lod):
    """Village onsen, about 10 m: boulder rim, milky turquoise water, wooden deck on the back (-Z) half for the crowd, bamboo spout, lanterns."""
    reseed(8); g, wat = Geo(), Geo(); R = 3.6; nst = 26 if lod == 0 else 14; r = np.random.default_rng(8)
    ys = .42; rr_ = lambda a: R * (1 + .10 * math.sin(a * 2 + .5) + .05 * math.sin(a * 3 + 1.)); P, F, UV = [[0, ys, 0]], [], []; seg, rings = 28 if lod == 0 else 14, 4
    for i in range(1, rings + 1):
        for j in range(seg): a = j / seg * 2 * np.pi; q = rr_(a) * 1.02 * i / rings; P.append([math.sin(a) * q, ys, math.cos(a) * q])
    for j in range(seg): F.append([0, 1 + j, 1 + (j + 1) % seg])
    for i in range(rings - 1):
        for j in range(seg): a, b = 1 + i * seg + j, 1 + i * seg + (j + 1) % seg; F += [[a, a + seg, b + seg], [a, b + seg, b]]
    P = np.array(P); wat = Geo(P, F, np.tile([0, 1., 0], (len(P), 1)), P[:, [0, 2]] / 3., layer='ice', snow=0); rad = np.hypot(P[:, 0], P[:, 2]) / R; wat.C[:, :3] = np.clip(1.05 - .35 * rad, .5, 1.2)[:, None]
    for j in range(nst):
        a = (j + r.uniform(-.2, .2)) / nst * 2 * np.pi; q = rr_(a) + r.uniform(.05, .28); s = r.uniform(.42, .72); back = math.cos(a) < -.35; ico = lathe([(0, -.5), (.38, -.42), (.54, -.1), (.50, .22), (.42, .36), (.30, .42), (0, .5)] if lod else [(0, -.5), (.20, -.48), (.38, -.42), (.49, -.28), (.54, -.1), (.54, .07), (.50, .22), (.42, .33), (.30, .42), (.15, .48), (0, .5)], 5 if lod else 18, 'rock', (1.15, 1.12, 1.1), angle=180); ico.P += ico.N * noise3(ico.P * 2.3 + j * 5)[:, None] * .16; ico.UV = np.column_stack([ico.UV[:, 0], ico.UV[:, 1]]) * .8; ico.scale(s * r.uniform(1.0, 1.4), s * r.uniform(.8, 1.05), s).smooth().ry(r.uniform(0, 6)); ico.set(snow=1.); ico.move(math.sin(a) * q, .34, math.cos(a) * q); g.add(ico)
        if not back and j % 3 != 1: g.add(drape(ico, .15 * (.8 + .5 * s), j, 12 if lod else 24, 4 if lod else 8))
    # deck in planks around the back half
    a0, a1 = np.pi * .62, np.pi * 1.38; m = 46 if lod == 0 else 14
    for j in range(m):
        a = a0 + (a1 - a0) * (j + .5) / m; ri, ro = rr_(a) + .32, rr_(a) + 1.9; wd = (a1 - a0) / m * (R + 1.1) * .94; c = np.ones(3) * r.uniform(.95, 1.35); b = box(wd, .07, ro - ri, .008 if lod == 0 else 0, 'cedar', c, 2).move(0, .60 + r.uniform(-.006, .006), (ri + ro) / 2).ry(a); g.add(b)
    for j in range(9 if lod == 0 else 5):
        a = a0 + (a1 - a0) * j / (8 if lod == 0 else 4); q = rr_(a) + 1.8; g.add(box(.14, 1.75, .14, .02, 'timber', (.9, .72, .55)).move(math.sin(a) * q, .70, math.cos(a) * q), snow_pillow(.17, .17, .12, j).move(math.sin(a) * q, 1.57, math.cos(a) * q))
        if j:
            b_ = a0 + (a1 - a0) * (j - 1) / (8 if lod == 0 else 4); q2 = rr_(b_) + 1.8
            for y in (1.0, 1.42): g.add(beam((math.sin(b_) * q2, y, math.cos(b_) * q2), (math.sin(a) * q, y, math.cos(a) * q), .07, .09, 0, 'timber', (.95, .78, .6)))
    for a in (a0 - .02, a1 + .02): q = rr_(a) + 1.1; g.add(lantern(lod).scale(1.5).move(math.sin(a) * q, 2.45, math.cos(a) * q)); g.add(box(.13, 2.7, .13, .02, 'timber', (.9, .72, .55)).move(math.sin(a) * (q + .42), 1.2, math.cos(a) * (q + .42)), beam((math.sin(a) * (q + .55), 2.48, math.cos(a) * (q + .55)), (math.sin(a) * (q - .15), 2.48, math.cos(a) * (q - .15)), .08, .09, 0, 'timber', (.9, .72, .55)))
    # bamboo spout
    g.add(tube([(2.9, 1.25, -2.6), (1.7, 1.02, -1.75)], .075, 8, 'cedar', (1.0, 1.15, .6), caps=True), tube([(2.5, .1, -2.3), (2.5, 1.2, -2.3)], .06, 7, 'cedar', (1.0, 1.15, .6))); st = tube([(1.72, 1.0, -1.76), (1.55, .86, -1.64), (1.48, .40, -1.58)], [.035, .04, .06], 6, 'ice', snow=0); wat.add(st)
    # snowy apron
    G = []; 
    for q, y in ((.25, .12), (.75, .20), (1.35, .02), (1.9, -.16)):
        G.append([[math.sin(a) * (rr_(a) + q + .1 * math.sin(a * 5)), y, math.cos(a) * (rr_(a) + q + .1 * math.sin(a * 5))] for a in np.linspace(-np.pi * .66, np.pi * .66, 25 if lod == 0 else 11)])
    G = np.array(G); u = grid(G, 'snow', uv=G[:, :, [0, 2]] / 2.4); g.add(u if u.N[:, 1].mean() > 0 else grid(G, 'snow', uv=G[:, :, [0, 2]] / 2.4, flip=True))
    out = finish(g, dist=1.6); out['water'] = wat; return out
def grandstand(lod):
    """Small wooden stand, 7 m wide, four rows, faces +Z."""
    reseed(9); g = Geo(); W = 7.; tim = (.9, .72, .54); rows = 4; r = np.random.default_rng(3)
    for i in range(rows):
        y, z = .45 + i * .48, 1.5 - i * .85; [g.add(box(W, .06, .19, .008 if lod == 0 else 0, 'cedar', np.ones(3) * r.uniform(.95, 1.3), 0).move(0, y, z + (k - .5) * .21)) for k in range(2)]; g.add(box(W, .05, .42, 0, 'plank', (1.1, .95, .8), 0).move(0, y - .42, z - .42 + .85 * .5)); g.add(snow_pillow(1.6, .40, .10, i, 6, 6).move((-1) ** i * 2.4, y + .025, z))
    for x in np.linspace(-W / 2 + .15, W / 2 - .15, 5 if lod == 0 else 3):
        g.add(beam((x, .02, 1.95), (x, 1.95, -1.25), .12, .16, .015 if lod == 0 else 0, 'timber', tim), box(.14, 2.3, .14, .015 if lod == 0 else 0, 'timber', tim).move(x, 1.0, -1.3)); [g.add(box(.10, .5 + i * .48, .10, 0, 'timber', tim).move(x, (.5 + i * .48) / 2 - .05, 1.5 - i * .85)) for i in range(rows)] if lod == 0 else None
    for x in np.linspace(-W / 2 + .1, W / 2 - .1, 4): g.add(box(.12, 3.6, .12, .015, 'timber', tim).move(x, 1.75, -1.55))
    for y in (2.35, 2.75): g.add(box(W, .09, .05, 0, 'timber', tim, 0).move(0, y, -1.5))
    G = np.array([[[x, 3.55 - .12 * (z + 1.55) + .0, z] for x in np.linspace(-W / 2 - .2, W / 2 + .2, 6)] for z in (-2.0, 0.1)]); g.add(box(W + .4, .07, 2.3, .01, 'plank', (1, .85, .7), 0).rx(.18).move(0, 3.55, -.75)); sl = snow_slab(1.17, .0001, W + .42, .28, 4, 5, 9 if lod == 0 else 4, ridge=.0).ry(np.pi / 2).rx(.18).move(0, 3.585, -.75); g.add(sl)
    # cloth bunting along the roof edge
    for i in range(18 if lod == 0 else 9):
        n = 18 if lod == 0 else 9; x = -W / 2 + W * (i + .5) / n; c = [RED, CREAM, BLUE, MUST][i % 4]; w = W / n * .9; tri = Geo([[x - w / 2, 0, 0], [x + w / 2, 0, 0], [x, -.42, 0]], [[0, 2, 1]], np.tile([0, 0, 1.], (3, 1)), np.array([[0, 0], [.5, 0], [.25, .7]]), layer='cloth', color=c, flags=FLAG_WAVE); tri.D[2, 2] = 150; b = tri.copy(); b.F = b.F[:, ::-1]; b.N *= -1; tri.F = tri.F[:, ::-1] if tri.fn()[0, 2] < 0 else tri.F; b.F = b.F[:, ::-1] if b.fn()[0, 2] > 0 else b.F; g.add(tri.move(0, 3.30, .43), b.move(0, 3.30, .425))
    g.add(mound(4.2, 2.3, .22, 6, 16, 3)); return finish(g, dist=1.6)
def podium(lod):
    """1-2-3 steps: ice blocks with wooden tops. Heights 1.05, .75, .5 m. Standing points: x = 0, +1.75 (2nd, left of winner as seen from the crowd is -X), -1.75 (3rd)."""
    reseed(10); g, ice = Geo(), Geo(); specs = [(0, 1.05, '1', (1.15, .75, .16)), (-1.75, .75, '2', (.75, .8, .88)), (1.75, .50, '3', (1.15, .56, .26))]; W, D = 1.68, 1.7
    for x, h, n, c in specs:
        b = box(W, h - .1, D, .07, 'ice', (1, 1, 1), 0, snow=0).move(x, (h - .1) / 2, 0); ice.add(b)
        for i in range(6): g.add(box(W + .10, .10, (D + .1) / 6 - .012, .012 if lod == 0 else 0, 'cedar', np.ones(3) * rng.uniform(1., 1.35), 0).move(x, h - .05, (i - 2.5) * (D + .1) / 6))
        for sx in (-1, 1): g.add(box(.13, h - .1, .13, .015, 'timber', (.95, .75, .55)).move(x + sx * (W / 2 - .02), (h - .1) / 2, D / 2), box(.13, h - .1, .13, .015, 'timber', (.95, .75, .55)).move(x + sx * (W / 2 - .02), (h - .1) / 2, -D / 2))
        disc = shape(circle(min(.34, h * .36), 24 if lod == 0 else 12), .07, 'paint', (.055, .10, .20), bevel=.015, back=False).move(x, (h - .1) / 2 + .01, D / 2 + .02); g.add(disc, text(n, min(.5, h * .55), .05, .008, FONTF, 'metal', c, 3).set(flags=FLAG_METAL).move(x, (h - .1) / 2 - min(.5, h * .55) * .25, D / 2 + .085))
        s = snow_pillow(.42, .3, .10, int(h * 10), 6, 6); g.add(s.move(x + W * .30 * (1 if x <= 0 else -1), h, -D * .36), snow_pillow(W * .5, .22, .09, int(h * 7), 6, 6).move(x - .3, h - .01, -D / 2 + .05))
    g.add(mound(3.4, 1.7, .16, 4, 18, 3)); out = finish(g, dist=1.2); bake_ao([ice], [g], rays=16, dist=1., floor=.6, sky=False); out['ice'] = ice; return out
FONTF = None
if __name__ == '__main__':
    import glob
    FONTF = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] != '-' else None; only = sys.argv[2].split(',') if len(sys.argv) > 2 else None
    S = dict(cabin_a=cabin_a, cabin_b=cabin_b, chalet=chalet, church=church, lantern_post=lantern_post, string_lights=string_lights, hay_bale=hay_bale, hay_stack=hay_stack, hot_spring_pool=hot_spring, grandstand=grandstand, podium=podium); X = dict(string_lights=dict(cull=260, attach=[[-3, 0, 0], [3, 0, 0]], sag=.75), hot_spring_pool=dict(water=.42, deck=.635, radius=3.6, vents=[[0, .5, 0], [1.6, .5, 1.1], [-1.5, .5, .8], [-.6, .5, -1.6], [1.2, .5, -1.4]]), podium=dict(stands=[[0, 1.05, 0], [-1.75, .75, 0], [1.75, .5, 0]]), grandstand=dict(rows=[[.48, 1.5], [.96, .65], [1.44, -.2], [1.92, -1.05]], width=6.4), lantern_post=dict(light=[0, 2.03, .66], cull=330), cabin_a=dict(cull=1000), cabin_b=dict(cull=1000), chalet=dict(cull=1100), church=dict(cull=1100, bell=[0, 12.3, 2.2]))
    pr = {}
    for k, f in S.items():
        if only and k not in only: continue
        pr[k] = dict(lods=[f(0), f(1)], extra=X.get(k)); print(k, flush=True)
    pack(pr, f'{OUT_MODELS}/village{"_test" if only else ""}.glb')

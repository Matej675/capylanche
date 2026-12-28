"""Things that cross over the road: the ore railway of the mine on its timber trestle, an arch of rock, and the gate that carries the wheel at the end of the ski lift.
  $S/bvenv/bin/python tools/blender/prop_spans.py <folder with the Poly Haven gltf downloads> <display font .ttf>      -> public/models/props/spans.glb
"""
import sys
from prop_track import *
import prop_mine as M
ROCK = (1.5, 1.32, 1.08)      # the walls beside the road are warmer than the bare rock texture

def trestle(lod, W=37., H=9.7, X=8.6):
    """Spans the road along X, both ends disappear in the rock. H = height of the rails above the road, X = distance of the bents from the middle."""
    reseed(83); hi = lod == 0; r = np.random.default_rng(83); g, ice, deck = Geo(), Geo(), Geo(); seg = 9 if hi else 5; b = .025 if hi else 0
    def bent(x, foot, top):
        s = 1 if x > 0 else -1; z = lambda y: .95 + (top - y) * .20
        for k in (-1, 1): g.add(tube([(x + s * .25, foot - 1.5, k * z(foot - 1.5)), (x + s * .1, (foot + top) / 2, k * z((foot + top) / 2)), (x, top, k * z(top))], [.33, .30, .27], seg, 'timber', TIM, caps=True, up=(1, 0, 0), wob=.05, endlayer='logend'))
        g.add(tube([(x, top + .12, -1.75), (x, top + .12, 1.75)], .27, seg, 'timber', TIM, caps=True, up=(1, 0, 0), wob=.04, endlayer='logend'))
        n = 2 if top - foot > 5 else 1; ys = np.linspace(foot + .7, top - .5, n + 1)
        for i in range(n):
            y0, y1 = ys[i], ys[i + 1]
            for k in (-1, 1): g.add(beam((x + k * .27, y0, -k * z(y0)), (x + k * .27, y1, k * z(y1)), .20, .12, b, 'timber', DARK))
            g.add(beam((x + .3 * s, y0, -z(y0) - .3), (x + .3 * s, y0, z(y0) + .3), .22, .16, b, 'timber', DARK))
    top = H - 1.25
    for s in (-1, 1):
        bent(s * X, 0, top); bent(s * (X + 6.4), 5.2, top)
        for z in (-.98, .98):                                            # long knee braces: they frame the road like a gate
            g.add(beam((s * X, top - 3.4, z * 1.55), (s * (X - 3.9), top + .32, z), .26, .26, b, 'timber', DARK)); g.add(beam((s * X, top - 3.4, z * 1.55), (s * (X + 3.4), top + .32, z), .22, .22, b, 'timber', DARK))
        g.add(mound(1.5, 3.2, .75, 6 + s, 14 if hi else 7, 3 if hi else 2).move(s * (X + .2), -.1, 0))
    for z in (-.98, .98): x = np.linspace(-W / 2, W / 2, 10 if hi else 4); g.add(tube(np.column_stack([x, top + .58 + .02 * np.sin(x * 1.1 + z), 0 * x + z]), .30, seg, 'timber', TIM, up=(0, 1, 0), wob=.05))
    g.add(beam((-X + 3.9, top + .30, -.98), (-X + 3.9, top + .30, .98), .2, .2, b, 'timber', DARK)); g.add(beam((X - 3.9, top + .30, -.98), (X - 3.9, top + .30, .98), .2, .2, b, 'timber', DARK))
    n = int(W / (.74 if hi else 1.6))                                    # sleepers and rails
    for i in range(n): deck.add(box(.30 if hi else .5, .17, 3.1 + r.uniform(-.18, .18), b * .7, 'timber', np.array(M.OLD2) * r.uniform(.85, 1.25), 2, jitter=.01 if hi else 0).ry(r.uniform(-.03, .03)).move(-W / 2 + (i + .5) * W / n, H - .30, r.uniform(-.05, .05)))
    for s in (-1, 1): deck.add(beam((-W / 2, H - .12, s * M.GAUGE / 2), (W / 2, H - .12, s * M.GAUGE / 2), .08, .17, 0, 'rust', (.95, .8, .72)))
    # a hand rail on both sides, one post leaning, the top rail sagging a little
    for z in (-1.48, 1.48):
        xs = np.linspace(-W / 2 + 1, W / 2 - 1, 11 if hi else 6)
        for i, x in enumerate(xs): g.add(beam((x, H - .3, z), (x + (.16 if i == 3 else 0), H + .85, z * (1.07 if i == 7 else 1.0)), .12, .12, b * .6, 'timber', TIM))
        for y in (.42, .84): g.add(tube([(x, H + y - .04 * (i % 2) + r.uniform(-.02, .02), z) for i, x in enumerate(xs)], .058, 6 if hi else 4, 'timber', TIM, wob=.04))
    # a short train that has stood here since the last snowfall
    for i, x in enumerate((-.4, 1.62, 3.64)): c = M.minecart(lod); [g.add(q.scale(1.22, 1.22, 1.22).ry(np.pi / 2 + .01 * i).move(x * 1.22, H - .42, 0)) for k, q in c.items() if len(q.P)]
    cap = snow_field([deck], .16 if hi else .34, .30, .32, .5, target=1500 if hi else 320, sink=.05, seed=8, minarea=.2, noise=.45, nscale=.7); g.add(deck, cap)
    for s in (-1, 1): g.add(snow_pillow(W * .97, .34, .17, 3 + s, 44 if hi else 14, 5 if hi else 3).move(0, top + .82, s * 1.02))
    for x in (-4.6, 4.6): g.add(tube([(x, top + .3, 0), (x, top - .55, 0)], .025, 4, 'rust')); g.add(lantern(lod).scale(2.1).move(x, top - .55, 0))
    for z, sd in ((1.32, 5), (-1.32, 6)): ice.add(icicles((-X + 1, top + .36, z), (X - 1, top + .36, z), 30 if hi else 11, .25, 1.35, .055, 5 if hi else 3, sd))
    return finish(g, ice, dist=2.4, ground=False)

def rock_arch(lod, W=35., H=12.2):
    """A window the water cut through the ridge, with a thick cushion of snow on its back."""
    reseed(41); hi = lod == 0; nu, nv = (76, 26) if hi else (26, 10); r = np.random.default_rng(12); us, vs = np.linspace(0, 1, nu), np.linspace(0, 2 * np.pi, nv); PG = np.zeros((nu, nv, 3)); C = np.zeros((nu, 3))
    for i, u in enumerate(us):
        th = np.pi * (1 - u); e = abs(u - .5) * 2; c = np.array([np.cos(th) * W / 2, max(-3., np.sin(th) ** .62 * H - 1.2 + .8 * np.sin(u * 4.2 + .4)), 1.5 * np.sin(u * 4 + .6)]); C[i] = c
        ry, rz = 1.75 + 2.7 * e ** 2.4 + .35 * np.sin(u * 17), 2.5 + 2.6 * e ** 2 + .4 * np.sin(u * 11 + 1); out = nz(np.array([np.cos(th) * .85, .5 + .5 * np.sin(th), 0]))
        for j, v in enumerate(vs[:-1]):
            cv, sv = np.cos(v), np.sin(v); q = c + out * np.sign(cv) * abs(cv) ** .78 * ry + np.array([0, 0, 1.]) * np.sign(sv) * abs(sv) ** .78 * rz; f = q * np.array([.30, .42, .30])
            n = np.array([float(noise3.fbm(f + k, 4)) for k in (13.1, 57.3, 91.7)]); lay = round(q[1] / 1.25 + .35 * float(noise3(q * .22))) * 1.25 - q[1]
            PG[i, j] = q + n * 1.15 + np.array([0, lay * .34, 0]) + (q - c) / np.linalg.norm(q - c) * .30 * abs(float(noise3(q * 1.1)))
        PG[i, -1] = PG[i, 0]
    uv = np.zeros((nu, nv, 2)); rk = grid(PG, 'cliff', ROCK, angle=52 if hi else 180, uv=uv)
    near = C[np.linalg.norm(rk.P[:, None] - C[None], axis=2).argmin(1)]
    if (rk.N * (rk.P - near)).sum(1).mean() < 0: rk = grid(PG, 'cliff', ROCK, angle=52 if hi else 180, uv=uv, flip=True)
    # the cushion of snow: one smooth, rounded body that follows the ridge and bulges a little over both edges
    m, q = (54, 11) if hi else (18, 6); uu, ww = np.linspace(.17, .83, m), np.linspace(-1, 1, q); T = np.zeros((m, q, 3))
    for i, u in enumerate(uu):
        a = min(nu - 2, int(u * (nu - 1))); f = u * (nu - 1) - a; row = PG[a] * (1 - f) + PG[a + 1] * f; mid = C[a] * (1 - f) + C[a + 1] * f; up = row[row[:, 1] > mid[1] - .2]; up = up[up[:, 2].argsort()]
        z0, z1 = up[0, 2] + .1, up[-1, 2] - .1
        for j, w in enumerate(ww): z = (z0 + z1) / 2 + w * (z1 - z0) / 2 * 1.04; T[i, j] = (mid[0], np.interp(z, up[:, 2], np.maximum.accumulate(up[:, 1]) * .5 + np.maximum.accumulate(up[::-1, 1])[::-1] * .5), z)
    k = np.exp(-.5 * (np.arange(-4, 5) / (2.0 if hi else .7)) ** 2); k /= k.sum(); pad = np.pad(T, ((4, 4), (0, 0), (0, 0)), mode='edge')
    T = np.array([[sum(k[o] * pad[i + o, j] for o in range(9)) for j in range(q)] for i in range(m)])
    for i, u in enumerate(uu):
        fade = min(1, min(u - .17, .83 - u) / .12); fade = fade * fade * (3 - 2 * fade)
        for j, w in enumerate(ww): h = max(0, 1 - abs(w) ** 3.2) ** .55; T[i, j, 1] += -.45 + (1.35 + .25 * math.sin(u * 23) * math.cos(w * 2)) * h * (.25 + .75 * fade)
    for q in rk.P:                                                       # no splinter of rock pokes through the cushion
        i = int(np.abs(T[:, 5 if hi else 2, 0] - q[0]).argmin()); z = T[i, :, 2]; o = max(0, z.min() - q[2], q[2] - z.max())
        if o < 1.4 and abs(q[0]) < T[:, :, 0].max() + .5 and q[1] > C[:, 1].max() * .2: q[1] = min(q[1], np.interp(q[2], z, T[i, :, 1]) - .30 + .25 * o)
    cap = grid(T, 'snow', snow=1.); cap = cap if cap.fn()[:, 1].mean() > 0 else grid(T, 'snow', snow=1., flip=True); ice = Geo()
    for k in range(40 if hi else 14):
        u = r.uniform(.14, .86); row = PG[int(u * (nu - 1))]; low = row[row[:, 1].argmin()]; L = r.uniform(.5, 2.3) * (1.05 - .9 * abs(u - .5)); w = .06 + .08 * L
        ice.add(lathe([(w, .5), (w * .82, 0), (w * .45, -L * .5), (.012, -L)], 6 if hi else 4, 'ice', (1, 1.03, 1.06), snow=0, angle=70).move(low[0] + r.normal(0, .35), low[1] + .22, low[2] + r.normal(0, .35)))
    bake_ao([rk, cap], [], rays=20 if hi else 12, dist=4., floor=.36, ground=False)
    return {'rock': Geo().add(rk, cap), 'ice': ice}

def bull_wheel(lod, R=2.4):
    """The big red wheel a lift rope turns around, lying flat. Origin = middle, at the height of the rope; it hangs from a post 1.3 m tall."""
    reseed(91); hi = lod == 0; g = Geo(); n = 34 if hi else 14; RED, DK = (.8, .16, .06), (.30, .31, .34)
    g.add(lathe([(R - .24, -.15), (R + .03, -.13), (R - .06, 0), (R + .03, .13), (R - .24, .15), (R - .24, -.15)], n, 'metal', RED, angle=30, flags=FLAG_METAL))
    for k in range(6): a = k * np.pi / 3; g.add(beam((.18 * np.cos(a), 0, .18 * np.sin(a)), ((R - .18) * np.cos(a), 0, (R - .18) * np.sin(a)), .19, .15, .012 if hi else 0, 'metal', RED))
    g.add(lathe([(.012, -.42), (.30, -.40), (.36, -.30), (.36, .26), (.22, .34), (.22, 1.3), (.012, 1.3)], 14 if hi else 7, 'metal', DK, angle=40, flags=FLAG_METAL))
    for k in range(4): a = k * np.pi / 2 + np.pi / 4; g.add(beam((.2 * np.cos(a), .55, .2 * np.sin(a)), (.85 * np.cos(a), 1.3, .85 * np.sin(a)), .11, .11, .01 if hi else 0, 'metal', DK))
    return finish(g, Geo(), dist=1.5, ground=False)

def lift_portal(lod, X=13.2, H=9.4):
    """A gate of round timber standing on both ice walls. It carries the wheel at the lower end of the ski lift. H = underside of the beams above the road."""
    reseed(92); hi = lod == 0; g, ice = Geo(), Geo(); seg = 9 if hi else 5; b = .025 if hi else 0
    for s in (-1, 1):
        for k in (-1, 1): g.add(tube([(s * (X + .7), .4, k * 1.9), (s * (X + .3), 5, k * 1.45), (s * X, H, k * 1.0)], [.40, .36, .32], seg, 'timber', TIM, caps=True, up=(1, 0, 0), wob=.05, endlayer='logend'))
        for y in (4.1, 6.6): z = 1.0 + (H - y) * .1; g.add(beam((s * (X + .35), y, -z - .35), (s * (X + .35), y, z + .35), .24, .18, b, 'timber', DARK))
        for k in (-1, 1):
            g.add(beam((s * (X + .32), 4.2, -k * 1.45), (s * (X + .1), H - .5, k * 1.05), .20, .13, b, 'timber', DARK)); g.add(beam((s * (X - .1), H - 3.6, k * 1.2), (s * (X - 4.2), H + .15, k * 1.0), .28, .28, b, 'timber', DARK))
        g.add(box(.9, .5, 4.4, .05 if hi else 0, 'stone', (1.15, 1.1, 1.05)).move(s * (X + .65), 2.4, 0), mound(1.7, 3.4, .8, 16 + s, 14 if hi else 7, 3 if hi else 2).move(s * (X + .6), 2.2, 0))
        g.add(tube([(s * (X - 4.8), H, 0), (s * (X - 4.8), H - .9, 0)], .025, 4, 'rust')); g.add(lantern(lod).scale(2.1).move(s * (X - 4.8), H - .9, 0))
    for k in (-1, 1):
        x = np.linspace(-X - 1.1, X + 1.1, 12 if hi else 4); g.add(tube(np.column_stack([x, H + .33 + .03 * np.sin(x * .8 + k), 0 * x + k * 1.0]), .33, seg, 'timber', TIM, up=(0, 1, 0), wob=.05, caps=True, endlayer='logend'))
        g.add(snow_pillow((X + .8) * 2, .52, .22, 13 + k, 40 if hi else 12, 5 if hi else 3).move(0, H + .60, k * 1.0))
    for x in np.linspace(-X + 1, X - 1, 13 if hi else 7): g.add(beam((x, H + .33, -1.25), (x, H + .33, 1.25), .20, .22, b, 'timber', DARK))
    for z, sd in ((1.22, 15), (-1.22, 16)): ice.add(icicles((-X + 1, H + .10, z), (X - 1, H + .10, z), 34 if hi else 12, .25, 1.2, .055, 5 if hi else 3, sd))
    return finish(g, ice, dist=2.4, ground=False)

if __name__ == '__main__':
    pack(dict(mine_trestle=dict(lods=[trestle(0), trestle(1)], extra=dict(cull=900)), rock_arch=dict(lods=[rock_arch(0), rock_arch(1)], extra=dict(cull=900)), bull_wheel=dict(lods=[bull_wheel(0), bull_wheel(1)], extra=dict(cull=700)), lift_portal=dict(lods=[lift_portal(0), lift_portal(1)], extra=dict(cull=900))), f'{OUT_MODELS}/spans.glb')

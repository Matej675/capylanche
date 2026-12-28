"""One bay of the wooden avalanche gallery (snow shed) the road runs through in the avalanche section. Bays repeat every 5.5 m along Z.
  $S/bvenv/bin/python tools/blender/prop_shed.py      -> public/models/props/shed.glb
"""
import sys
from prop_track import *

L, X, LOW, HIGH = 5.5, 10.6, 6.1, 8.7          # bay length, post distance from the middle, roof height above the road left and right
Y = lambda x: LOW + (HIGH - LOW) * (x + X) / (2 * X)

def shed_bay(lod, end=False):
    reseed(71 + end); r = np.random.default_rng(71 + end); g, ice = Geo(), Geo(); seg = 9 if lod == 0 else 5; b = .025 if lod == 0 else 0
    for s in (-1, 1):
        x = s * X; h = Y(x)
        g.add(tube([(x + s * .22, -1.6, 0), (x + s * .06, h * .5, .02), (x, h + .1, 0)], [.36, .33, .3], seg, 'timber', TIM, caps=True, up=(0, 0, 1), wob=.05, endlayer='logend'))
        # knee braces along the road and towards the beam
        g.add(beam((x, h - 2.3, 0), (x - s * 2.5, Y(x - s * 2.5) - .1, 0), .24, .24, b, 'timber', DARK))
        for dz in (-1, 1): g.add(beam((x, h - 1.7, 0), (x, h - .05, dz * 1.7), .2, .2, b, 'timber', DARK))
        # rail between the posts, on the outside
        for y, o in ((.65, .30), (1.35, .30)):   # logs lap past each other between the posts, so nothing gapes where the road bends
            g.add(tube([(x + s * (o - .1), y - .04, -L / 2 - .75), (x + s * (o + .1), y + .04, L / 2 + .75)], .1, 6 if lod == 0 else 4, 'timber', TIM, caps=True, wob=.05, endlayer='logend'))
        g.add(snow_pillow(.22, L * .90, .09, s + 4, 5, 8 if lod == 0 else 4).move(x + s * .3, 1.43, 0))
        # long plate on the posts
        g.add(tube([(x, h + .16, -L / 2), (x, h + .16, L / 2)], .24, seg, 'timber', TIM, wob=.03))
        g.add(mound(2.0, 1.8, .62, 6 + s, 12 if lod == 0 else 7, 3 if lod == 0 else 2).move(x + s * .2, -.05, 0))
    # the big cross beam, doubled, with an iron strap in the middle
    for dz in (-.24, .24): g.add(tube([(-X - .9, Y(-X - .9) - .12, dz), (0, Y(0) - .2, dz), (X + .9, Y(X + .9) - .12, dz)], .23, seg, 'timber', TIM, caps=True, up=(0, 0, 1), wob=.04, endlayer='logend'))
    # purlins
    for k in range(1, 6): x = -X + 2 * X * k / 6; g.add(beam((x, Y(x) + .16, -L / 2), (x, Y(x) + .16, L / 2), .22, .26, b, 'timber', DARK))
    # roof boards run across the road: strong light and shade underneath, small gaps let the light in
    n = 11 if lod == 0 else 4; w = L / n; a = math.atan2(HIGH - LOW, 2 * X); W = (2 * X + 2.6) / math.cos(a)
    for i in range(n):
        c = np.array((1.05, .86, .68)) * r.uniform(.72, 1.16); g.add(box(W + r.uniform(-.25, .25), .11, w - (.05 if lod == 0 else .02), .014 if lod == 0 else 0, 'plank', c, 0, snow=.4, jitter=.02 if lod == 0 else 0).rz(a + r.uniform(-.002, .002)).move(r.uniform(-.08, .08), Y(0) + .36 + r.uniform(-.02, .02), -L / 2 + w * (i + .5)))
    # a thick blanket of snow on the roof with a rounded lip that hangs over the low side
    m, q = (26, 6) if lod == 0 else (9, 3); PG = []
    for j in range(q + 1):
        z = -L / 2 + L * j / q; row = []
        for i in range(m + 1):
            u = i / m; x = -X - 1.75 + (2 * X + 3.2) * u; edge = min(u, 1 - u) * m / 2.2; t = .95 * (1 - math.exp(-edge * 1.4)) * (.86 + .16 * math.sin(x * .55 + 1.3) * math.cos(z * 2 * math.pi / L)); row.append((x, Y(x) + .42 + t - (.28 if i == 0 else 0), z))
        PG.append(row)
    g.add(grid(PG, 'snow', snow=1.))
    lip = [[(-X - 1.75 + d, Y(-X - 1.75) + e, -L / 2 + L * j / q) for d, e in ((0, .14), (-.12, .02), (.02, -.12), (.4, .1))] for j in range(q + 1)]; g.add(grid(lip, 'snow', double=True))
    lip = [[(X + 1.45 + d, Y(X + 1.45) + e, -L / 2 + L * j / q) for d, e in ((0, .42), (.1, .2), (0, .05), (-.3, .2))] for j in range(q + 1)]; g.add(grid(lip, 'snow', double=True))
    if lod == 0: g.add(lantern(0).scale(1.5).move(-2.6, Y(-2.6) - .55, 0)); g.add(lantern(0).scale(1.5).move(3.4, Y(3.4) - .55, 0))
    ice.add(icicles((-X - 1.6, Y(-X - 1.6) - .02, -L / 2 + .1), (-X - 1.6, Y(-X - 1.6) - .02, L / 2 - .1), 15 if lod == 0 else 6, .25, 1.3, .06, 5 if lod == 0 else 3, 70))
    ice.add(icicles((-X + .4, Y(-X) - .3, .3), (X - .4, Y(X) - .3, .3), 17 if lod == 0 else 6, .12, .7, .045, 5 if lod == 0 else 3, 71))
    return finish(g, ice, dist=2.6, ground=False)

if __name__ == '__main__':
    pack(dict(shed_bay=dict(lods=[shed_bay(0), shed_bay(1)], extra=dict(cull=700))), f'{OUT_MODELS}/shed.glb')

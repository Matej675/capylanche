"""The gate with three big signs in front of the split.
  $S/bvenv/bin/python tools/blender/prop_gate.py <folder with the source textures>      -> public/models/props/gate.glb
"""
from prop_track import *

def split_gate(lod):
    """Timber gate before the split, 20.4 m between the posts, 6 m clearance. Three big boards, each hangs over the side it stands for. Front faces +Z. Seen from there, left is -X."""
    reseed(36); g = Geo(); X = 10.2; seg = 9 if lod == 0 else 5; Y = 6.55; S = 3.0; b0 = .02 if lod == 0 else 0
    for s in (-1, 1):
        g.add(tube([(s * (X + .25), -1.6, 0), (s * (X + .08), 4.5, 0), (s * X, 9.75, 0)], [.30, .26, .22], seg, 'timber', TIM, caps=True, up=(0, 0, 1), wob=.05, endlayer='logend')); g.add(snow_pillow(.62, .62, .34, s + 4, 6, 6).move(s * X, 9.74, 0))
        g.add(tube([(s * (X + .2), -1.4, -2.1), (s * (X + .02), 6.4, -.15)], [.17, .14], seg, 'timber', DARK, caps=True, up=(0, 0, 1), wob=.04, endlayer='logend')); g.add(beam((s * (X + .05), 7.0, 0), (s * (X - 2.0), 9.0, 0), .20, .20, b0, 'timber', DARK))
        g.add(mound(1.7, 1.6, .55, 5 + s, 14 if lod == 0 else 8, 3 if lod == 0 else 2).move(s * (X + .2), 0, 0)); g.add(lantern(lod).scale(1.6).move(s * (X - .75), 5.6, .1)); g.add(beam((s * (X + .1), 5.72, .1), (s * (X - .85), 5.72, .1), .10, .10, b0 / 2, 'timber', DARK))
    n = 9 if lod == 0 else 4; g.add(tube([(x, 9.18 + .04 * math.sin(x * .8), 0) for x in np.linspace(-X - 1.1, X + 1.1, n)], .23, seg, 'timber', TIM, caps=True, wob=.05, endlayer='logend')); g.add(snow_pillow(2 * X + 1.4, .46, .26, 8, 26 if lod == 0 else 9, 6, .05).move(0, 9.36, 0))
    # seen by the racers from left to right: mine, ice cave, the gully straight on
    for k, x, col in (('mine', -6.6, SRED), ('ice', -1.7, SBLUE), ('gully', 4.6, SGRN)):
        w = S if k != 'gully' else 4.6; ol = roundrect(w, S, .26, 5 if lod == 0 else 1); cy = Y + S / 2 - .55
        for dx in (-w * .34, w * .34): g.add(tube([(x + dx, cy + S / 2 - .1, 0), (x + dx, 9.05, 0)], .045, 5 if lod == 0 else 4, 'rope', (.85, .8, .72), vscale=2.4), tube([(x + dx + .27 * math.sin(a), 9.18, .27 * math.cos(a)) for a in np.linspace(0, 2 * np.pi, 9 if lod == 0 else 5)], .045, 4, 'rope', (.85, .8, .72), vscale=2.4))
        g.add(shape(ol, .20, 'cedar', (.78, .58, .42), bevel=b0 * 1.5).move(x, cy, 0), shape(ol * [.94, .92], .25, 'paint', col, back=False, bevel=b0).move(x, cy, 0)); g.add(snow_pillow(w - .15, .34, .26, int(x * 3) + 6, 14 if lod == 0 else 6, 6).move(x, cy + S / 2 - .02, .02))
        if k == 'gully':
            A = lambda *q: np.array(q, float); items = [(A((-2.0, -1.05), (-2.0, .25), (-1.62, .92), (-1.36, .42), (-1.18, .60), (-.55, -1.05)), WHT, ()), (A((2.0, -1.05), (.55, -1.05), (1.05, .30), (1.26, .12), (1.70, .98), (2.0, .50)), WHT, ()), (A((-.20, -1.05), (.20, -1.05), (.20, .10), (.62, .10), (0, .98), (-.62, .10), (-.20, .10)), YEL, ())]; m = 1.
        else: items = pictogram(k)[2]; m = 2.72
        for q, c, h in items: g.add(tris_flat(np.asarray(q) * m, c, .29, [np.asarray(o) * m for o in h]).move(x, cy, 0))
        # an arrow under the board points the way: far left, left
        if k != 'gully':
            d = 1.0 if k == 'mine' else .55; a = np.array([(-.26, -.40), (.26, -.40), (.26, .02), (.62, .02), (0, .62), (-.62, .02), (-.26, .02)]) @ rotZ(d)[:2, :2].T; g.add(shape(a * 1.18, .12, 'cedar', (.78, .58, .42), bevel=b0 / 2).move(x, cy - S / 2 - .52, .02), shape(a * .92, .16, 'paint', YEL, back=False).move(x, cy - S / 2 - .52, .02))
    return finish(g, dist=1.8)


if __name__ == '__main__':
    pack(dict(split_gate=dict(lods=[split_gate(0), split_gate(1)], extra=dict(cull=700))), f'{OUT_MODELS}/gate.glb')

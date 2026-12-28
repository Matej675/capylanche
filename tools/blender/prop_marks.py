"""Things to remember a place by: a little bush plane that did not make it over the pass, and an arch of ice over the track.
  python tools/blender/prop_marks.py <display font .ttf>      -> public/models/props/marks.glb
"""
import sys
from prop_track import *
RED, CREAM, BLACK, STEEL, YEL = (1.10, .13, .07), (1.40, 1.26, .98), (.05, .052, .06), (.45, .48, .54), (1.4, .80, .06)
GLASS = (.10, .17, .25)

def foil(span, chord, thick, n, lod, color, taper=.72, sweep=.12, end=None):
    """Half a wing along +X from the root, front towards +Z, with a rounded tip."""
    m = 9 if lod == 0 else 5; t = np.linspace(0, 1, m); prof = np.r_[[(1 - 2 * k, thick * .62 * np.sqrt(k) * (1 - k * .82) * 2.0) for k in t], [(-1 + 2 * k, -thick * .30 * np.sqrt(1 - k) * (.25 + .75 * k) * 2.0) for k in t[1:]]]
    us = np.r_[np.linspace(0, .88, n - (4 if lod == 0 else 1)), [.93, .97, .99, 1] if lod == 0 else [1]]; PG = []
    for u in us:
        c = chord * (1 - (1 - taper) * u) * (np.sqrt(max(0, 1 - ((u - .90) / .102) ** 2)) if u > .90 else 1); c = max(c, chord * .12); PG.append([(u * span, y * c + .0, z * c / 2 - sweep * u * chord) for z, y in prof])
    return grid(np.array(PG), 'paint', color, snow=.9, angle=55, flip=True)

def plane(lod):
    reseed(77); hi = lod == 0; g = Geo(); seg = 16 if hi else 8; M = FLAG_METAL if 'FLAG_METAL' in globals() else 2
    # fuselage, built level: +Z forwards, y up
    st = [(-3.7, .10, .15, .55), (-3.0, .20, .26, .50), (-1.9, .36, .46, .34), (-.8, .50, .66, .16), (.3, .56, .74, .08), (1.3, .55, .66, .02), (2.1, .50, .54, .0), (2.45, .40, .42, .0)]
    ring = []
    for z, w, h, y in st: a = np.linspace(0, 2 * np.pi, seg + 1); ring.append(np.column_stack([w * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .8, y + h * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .8, np.full(seg + 1, z)]))
    f = grid(np.array(ring), 'paint', RED, snow=.8, angle=60); y = f.P[:, 1] - np.interp(f.P[:, 2], [q[0] for q in st], [q[3] for q in st]); band = (y > -.18) & (y < .10); f.C[band, :3] = CREAM; f.C[(f.P[:, 2] > 2.0), :3] = CREAM; g.add(f)
    g.add(lathe([(0, .30), (.12, .24), (.17, .08), (.18, 0)], seg, 'paint', RED, snow=0, angle=50).rx(np.pi / 2).move(0, 0, 2.46)); g.add(lathe([(.41, 0), (.44, .03), (.40, .06), (.17, .055)], seg, 'metal', STEEL, snow=0, angle=30, flags=M).rx(np.pi / 2).move(0, 0, 2.40))
    # cabin windows, frames
    for s in (-1, 1):
        for z0, z1 in ((-.35, .28), (.36, 1.02)): g.add(side_glass(s, z0, z1))
    g.add(grid(np.array([[(-.46, .34, 1.52), (.46, .34, 1.52)], [(-.42, .72, 1.02), (.42, .72, 1.02)]]), 'metal', GLASS, snow=0, double=True, flags=M))
    # wings on top; the left one is snapped off and lies in the snow
    r_ = foil(4.6, 1.35, .17, 11 if hi else 5, lod, CREAM); st_ = r_.P[:, 0] > 3.5; r_.C[st_, :3] = RED; g.add(r_.move(.05, .80, .50))
    b = foil(4.6, 1.35, .17, 11 if hi else 5, lod, CREAM); cut = np.clip((b.P[:, 0]) / .55, 0, 1); b.P[:, 1] *= .25 + .75 * cut; b.P[:, 0] = np.where(b.P[:, 0] < 1.3, 1.3 - (1.3 - b.P[:, 0]) * .25 + .14 * np.sin(b.P[:, 2] * 9), b.P[:, 0]); stub = foil(1.1, 1.35, .17, 4, lod, CREAM, taper=.93); stub.P[:, 0] *= -1; stub.P[:, 0] += .10 * np.sin(stub.P[:, 2] * 11) * (stub.P[:, 0] < -.9); stub.F = stub.F[:, ::-1]; stub.N[:, 0] *= -1; g.add(stub.move(-.05, .80, .50))
    for z in (.95, .20): g.add(tube([(.5, -.25, z * .6 + .1), (2.3, .82, z)], .035, 6 if hi else 4, 'metal', STEEL, flags=M, snow=.2))
    # tail
    for s in (-1, 1): t = foil(1.45, .85, .09, 6 if hi else 4, lod, CREAM); t.P[:, 0] *= s; t.N[:, 0] *= s; t.F = t.F if s > 0 else t.F[:, ::-1]; g.add(t.move(0, .66, -3.25))
    v = foil(1.35, 1.05, .10, 7 if hi else 4, lod, RED, taper=.6, sweep=.45); P = v.P.copy(); v.P[:, 0], v.P[:, 1] = P[:, 1], P[:, 0]; N = v.N.copy(); v.N[:, 0], v.N[:, 1] = N[:, 1], N[:, 0]; v.F = v.F[:, ::-1]; g.add(v.move(0, .62, -3.20))
    if hi:
        for s in (-1, 1): q = text('C-APY', .42, .01, .002, FT, 'paint', BLACK, 1); g.add(q.ry(s * np.pi / 2).move(s * .47, .06, -1.35))
    # propeller with one bent blade, skis under the belly
    for a, bend in ((.5, .0), (.5 + np.pi, .55)): g.add(tube([(math.cos(a) * d, math.sin(a) * d, 2.62 - bend * d * d) for d in (.08, .45, .95)], [.05, .075, .045], 6 if hi else 4, 'metal', BLACK, caps=True, flags=M, snow=.2))
    for s in (-1, 1): g.add(tube([(s * .35, -.4, .7), (s * .85, -.95, .8)], .04, 5, 'metal', STEEL, flags=M, snow=0)); g.add(tube([(s * .85, -1.0, -.4), (s * .85, -1.02, 1.3), (s * .85, -.84, 1.75)], .075, 6 if hi else 4, 'timber', (.9, .62, .40), caps=True, snow=.4))
    g.scale(1.55, 1.55, 1.55).rz(-.20).rx(.52).move(0, 2.05, 0)
    b.C[b.P[:, 0] > 3.5, :3] = RED; g.add(b.scale(1.55, 1.55, 1.55).rz(.10).ry(2.2).move(-3.6, .28, 2.2))
    # what it ploughed up: a wave of snow round the nose, and a long furrow behind
    g.add(mound(4.4, 3.4, 1.15, 5, 20 if hi else 9, 5 if hi else 3).move(.2, -.05, 3.6)); r = np.random.default_rng(4)
    for i in range(18 if hi else 6): k = r.uniform(.18, .55); g.add(mound(k * 2, k * 2, k * 1.2, 30 + i, 7, 2).move(r.uniform(-3, 3), 0, r.uniform(2.6, 5.4)))
    if hi:
        for i, (x, z) in enumerate(((2.6, 1.2), (3.2, 1.9), (-1.9, 4.6))): g.add(box(.7, .5, .5, .03, 'cedar', (.85, .62, .42), 0).ry(i * 1.1).rz(.15 * i).move(x, .22, z))
    return finish(g, dist=2.0)

def side_glass(s, z0, z1): return grid(np.array([[(s * .565, .22, z0), (s * .565, .22, z1)], [(s * .47, .60, z0 + .05), (s * .47, .60, z1 - .08)]]), 'metal', GLASS, snow=0, double=True, flags=2)

def arch(lod, W=30., H=9.2):
    """Left standing when the glacier moved on: spans the track along X, feet deep in both walls."""
    reseed(31); hi = lod == 0; nu, nv = (64, 22) if hi else (22, 9); r = np.random.default_rng(8); g = Geo(); waves = [(r.uniform(-1, 1, 3) * f, r.uniform(0, 6), a) for f, a in ((.45, .55), (.9, .30), (1.7, .17), (3.1, .09)) for _ in range(4)]
    us, vs = np.linspace(0, 1, nu), np.linspace(0, 2 * np.pi, nv); PG = np.zeros((nu, nv, 3))
    for i, u in enumerate(us):
        th = np.pi * (1 - u); c = np.array([np.cos(th) * W / 2, max(-2.5, np.sin(th) ** .72 * H - 1.2), 1.1 * np.sin(u * 5 + 1)]); e = abs(u - .5) * 2; ry, rz = 1.0 + 1.9 * e ** 2.2, 1.7 + 2.6 * e ** 2; out = np.array([np.cos(th) * .8, .55 + .45 * np.sin(th), 0]); out /= np.linalg.norm(out)
        for j, v in enumerate(vs):
            q = c + out * np.cos(v) * ry + np.array([0, 0, 1.]) * np.sin(v) * rz; d = sum(a * np.sin(q @ k + f) for k, f, a in waves); PG[i, j] = q + (q - c) / np.linalg.norm(q - c) * d * .55
    b = grid(PG, 'ice', (.92, .98, 1.04), angle=62, snow=1.0); g.add(b if (b.N * (b.P - np.array([0, 2, 0]))).sum(1).mean() > 0 else grid(PG, 'ice', (.92, .98, 1.04), angle=62, snow=1.0, flip=True))
    n = 46 if hi else 16
    for k in range(n):                                                     # icicles along its underside, long ones where the arch is thin
        u = r.uniform(.17, .83); i = int(u * (nu - 1)); row = PG[i]; low = row[row[:, 1].argmin()]; L = r.uniform(.5, 2.0) * (1 - 1.1 * abs(u - .5)) * (1 if hi else 1.2); z = low[2] + r.normal(0, .55); w = .07 + .09 * L
        g.add(lathe([(w, .35), (w * .82, 0), (w * .45, -L * .5), (.012, -L)], 6 if hi else 4, 'ice', (1, 1.03, 1.06), snow=0, angle=70).move(low[0] + r.normal(0, .3), low[1] + .12, z))
    bake_ao([g], rays=24 if hi else 12, dist=4., floor=.45)
    return dict(ice=g)

if __name__ == '__main__':
    pack(dict(plane_wreck=dict(lods=[plane(0), plane(1)], extra=dict(cull=700)), ice_arch=dict(lods=[arch(0), arch(1)], extra=dict(cull=900))), f'{OUT_MODELS}/marks.glb')

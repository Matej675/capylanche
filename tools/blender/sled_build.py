"""Builds the six sleds. Usage: python sled_build.py <id|all> [--preview] [--draft] [--spp N]"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from sled_lib import *

OUT = ROOT + '/public/models/sleds'

def classic():
    M = Model('classic')
    m_wood('slat', 'Wood063', .7, (1.0, .80, .50), 1.45, 1.15, varnish=.9, wear=.45, vary=.4, snow_=.28)
    m_wood('bent', 'Wood052', .6, (1.0, .82, .55), 1.0, .95, varnish=.95, wear=.45, vary=.2, snow_=.4)
    m_steel('steel', 'Metal059C', .4, polish=.9, rust=.2); m_brass(); m_rope(); m_lash(); m_snow()
    m_leather('cushion', 'Leather026', (1, 1, 1), 1.0, .4, wear=.35, rough=.42)
    X = .43
    # curled bentwood runners, steel shod
    run = [(-1.16, .135), (-1.05, .085), (-.9, .062), (-.5, .056), (0, .055), (.45, .058), (.72, .085), (.93, .175), (1.07, .33), (1.11, .52), (1.04, .69), (.90, .77), (.76, .73), (.70, .61), (.76, .51), (.86, .52), (.885, .59)]
    path = curve_adapt([(X, y, z) for z, y in run], 30, 1.4)
    M.sym(sweep(path, rect(.058, .072, .012), 'bent', side=(1, 0, 0), eb=.012, split=3, scale=lambda t: 1 - .38 * smooth(.72, 1, t)), name='runner')
    shoe = curve_adapt([(X, y, z) for z, y in run[:10]], 18, 1.2); T, S, U = frames(shoe, (1, 0, 0))
    M.sym(sweep(shoe - U * .042, rect(.046, .014, .004), 'steel', side=(1, 0, 0), eb=.004, split=2, scale=lambda t: (1, 1)), name='shoe', density=.8)
    for z in (-.95, .82): 
        i = int(np.argmin(abs(shoe[:, 2] - z) + (shoe[:, 1] > .5)))
        M.sym(sweep([shoe[i] + T[i] * d for d in (-.022, .022)], rect(.07, .094, .012), 'steel', side=(1, 0, 0), eb=.004))
    # posts, bolsters and bentwood braces
    ztop = .43
    for k, z in enumerate((-.78, -.08, .58)):
        yb = .09 if k < 2 else .10
        M.sym(sweep(curve([(X, yb, z), (X - .012, .25, z), (X - .04, ztop, z)], 5), rect(.046, .062, .01), 'bent', side=(1, 0, 0), eb=.004, scale=lambda t: 1 + .12 * math.sin(t * 3.14) * -1))
        arch = curve([(.415, .17, z), (.40, .27, z), (.30, .352, z), (.12, .385, z), (0, .392, z), (-.12, .385, z), (-.30, .352, z), (-.40, .27, z), (-.415, .17, z)], 13)
        M.add(sweep(arch, rect(.024, .042, .007), 'bent', side=(0, 0, 1), eb=.004))
        M.add(sweep([(x, ztop + .012 + .012 * math.cos(x * 3), z) for x in np.linspace(-.53, .53, 5)], rect(.07, .052, .012), 'bent', side=(0, 0, 1), eb=.012))
        M.sym(coil((X - .035, ztop - .035, z), (0, 1, 0), (.028, .036), .062, 4, 'lash'))
        M.sym(coil((X, .125, z), (0, 1, 0), (.029, .037), .05, 3, 'lash'))
        M.sym(bolt((X + .024, .30, z), (1, 0, 0), .014, .008, 'brass'))
    M.sym(beam((X - .02, .13, -.74), (X - .035, .405, -.12), rect(.016, .03, .004), 'steel'))
    M.sym(beam((X - .02, .13, .54), (X - .035, .405, -.04), rect(.016, .03, .004), 'steel'))
    # side rails tie into the curls
    rail = curve([(.46, .474, -1.10), (.46, .474, -.6), (.46, .474, 0), (.46, .478, .5), (.458, .505, .80), (.45, .56, .98)], 9)
    M.sym(sweep(rail, rect(.05, .046, .012), 'bent', side=(1, 0, 0), eb=.012, split=2))
    M.sym(coil((.445, .535, 1.0), (0, .5, 1), (.055, .042), .07, 4, 'lash'))
    # slats: slightly bowed, rounded fronts, brass screws
    xs = (-.345, -.207, -.069, .069, .207, .345)
    for i, x in enumerate(xs):
        z1 = .84 + .05 * math.cos(x * 4); z0 = -1.09 - .02 * math.cos(x * 5)
        P = [(x, .468 + (.05 * smooth(.45, .95, z) if z > .4 else 0) + .004 * math.sin(i * 2.1 + z * 3), z) for z in np.linspace(z0, z1, 7)]
        M.add(sweep(P, rect(.122, .028, .008), 'slat', side=(1, 0, 0), eb=.012, split=2, scale=lambda t: (1 - .10 * smooth(.93, 1, t), 1)), density=1.15)
    pts = [(x + d, .4835, z) for z in (-.78, -.08, .58) for x in xs for d in ((-.035, .035) if abs(x) > .3 else (0,))]
    pts = [(x, y + (.012 if z > .4 else 0), z) for x, y, z in pts]
    M.add(bolts(pts, (0, 1, 0), .011, .004, 'brass'))
    # low curved backrest
    M.sym(sweep(curve([(.40, .47, -.93), (.405, .62, -1.0), (.40, .80, -1.10)], 6), rect(.036, .05, .01), 'bent', side=(1, 0, 0), eb=.012))
    for y, z, h in ((.63, -1.0, .085), (.765, -1.075, .10)):
        c = [(x, y + .035 * math.cos(x * 3.4) * (1 if y > .7 else .3), z - .075 * math.cos(x * 3.6)) for x in np.linspace(-.44, .44, 9)]
        M.add(sweep(c, rect(h, .024, .009), 'slat', side=(0, .93, -.37), eb=.012), density=1.35)
        M.sym(bolt((.402, y + .01, z - .033), (0, .37, -.93), .014, .008, 'brass'))
    # quilted cushion
    def pad(V):
        x, y, z = V.T; r = np.maximum(abs(x) / .33, abs(z) / .30); return np.stack([x, y - .028 * smooth(.72, 1.0, r) * (y > .02), z], 1)
    xs2 = np.linspace(-.33, .33, 9); zs = np.linspace(-.30, .30, 8)
    top = [[(x, .075 * (1 - max(abs(x) / .33, abs(z) / .30) ** 6) + .012 * abs(math.sin(x * 14.3)) * abs(math.sin(z * 10.5 + 1.57)) + .012, z) for x in xs2] for z in zs]
    q = grid(np.array(top), 'cushion', loop_u=False); q.sharp = 180; M.add(q.xf(None, (0, .482, -.42)), density=1.1)
    edge = [(x, .012, z) for x, z in [(-.33, -.30), (0, -.31), (.33, -.30), (.34, 0), (.33, .30), (0, .31), (-.33, .30), (-.34, 0)]]
    M.add(sweep(curve(edge, 20, True), circ(.013, 5), 'cushion', closed=True).xf(None, (0, .488, -.42)))
    # rope from the curls to the paws
    hl = (.30, .92, .20)
    rp = curve([(X, .72, .93), (.42, .80, .80), (.36, .80, .5), (.31, .90, .26), hl, (.24, .86, .19), (.12, .76, .24), (0, .73, .27), (-.12, .76, .24), (-.24, .86, .19), (-.30, .92, .20), (-.31, .90, .26), (-.36, .80, .5), (-.42, .80, .80), (-X, .72, .93)], 44)
    M.add(rope(rp, .017, 6, caps=False, split=3), grp='steer', density=.8)
    M.sym(coil((X, .745, .93), (0, .25, 1), (.03, .028), .06, 3, 'lash'))
    # packed snow
    for s, (x, y, z, a, b, c) in enumerate([(.43, .455, -.98, .05, .035, .09), (.40, .10, -.70, .05, .05, .11), (.40, .10, .02, .045, .045, .12), (.43, .10, .64, .06, .05, .12), (-.42, .10, -.86, .05, .05, .12), (-.40, .10, -.16, .05, .05, .13), (-.43, .11, .66, .05, .045, .10), (.2, .49, .70, .13, .025, .10), (-.27, .49, .72, .10, .022, .09), (-.33, .482, -1.02, .10, .03, .07)]):
        M.add(snow((x, y, z), (a, b, c), s, sub=1))
    M.pivots['steer'] = (0, .72, .93)
    M.empty('seat', 0, .56, -.42); M.empty('handL', .30, .92, .20); M.empty('handR', -.30, .92, .20)
    M.empty('runnerL', X, 0, -1.12); M.empty('runnerR', -X, 0, -1.12); M.empty('boosterL', .62, .40, -.50); M.empty('boosterR', -.62, .40, -.50)
    return M

def decal_number(path, text, ring=(20, 32, 74), fill=(246, 243, 234), ink=(20, 32, 74), disc=True):
    from PIL import Image, ImageDraw, ImageFont
    S = 512; im = Image.new('RGBA', (S, S), (*fill, 0)); d = ImageDraw.Draw(im); f = ImageFont.truetype('/usr/share/fonts/truetype/freefont/FreeSansBoldOblique.ttf', int(S * .74))
    if disc: d.ellipse((8, 8, S - 8, S - 8), fill=(*ring, 255)); d.ellipse((34, 34, S - 34, S - 34), fill=(*fill, 255))
    d.text((S / 2 - 8, S / 2 + 4), text, font=f, fill=(*ink, 255), anchor='mm', stroke_width=6, stroke_fill=(*ink, 255)); im.save(path); return path

def decal_paw(path, color=(250, 240, 224)):
    from PIL import Image, ImageDraw
    S = 512; im = Image.new('RGBA', (S, S), (*color, 0)); d = ImageDraw.Draw(im); c = (*color, 255)
    d.ellipse((136, 250, 376, 450), fill=c); d.ellipse((120, 300, 250, 440), fill=c); d.ellipse((262, 300, 392, 440), fill=c)
    for x, y, r, h in ((92, 220, 46, 62), (196, 128, 50, 72), (316, 128, 50, 72), (420, 220, 46, 62)): d.ellipse((x - r, y - h, x + r, y + h), fill=c)
    im.save(path); return path

def bob():
    M = Model('bob'); RED, NAVY, CREAM = (.56, .012, .016), (.012, .022, .085), (.86, .82, .72)
    dn = decal_number(BAKE + '/dec_num.png', '7')
    g = G('hull'); x, y, z = g.xyz(); ax = g.math('ABSOLUTE', x)
    def band(v, a, b, e=.0015): return g.mul(g.ramp(v, a - e, a + e), g.inv(g.ramp(v, b - e, b + e)))
    c = g.mix(0.0, RED, RED)
    lo = g.add(.245, g.mul(g.ramp(z, -.2, 1.0), .11))  # sweep line rising to the nose
    c = g.mix(g.ramp(g.sub(lo, y), -.0015, .0015), c, NAVY); c = g.mix(band(g.sub(y, lo), .006, .030), c, CREAM)
    top = g.ramp(y, .36, .365)
    c = g.mix(g.mul(top, g.inv(g.ramp(ax, .092, .095))), c, NAVY); c = g.mix(g.mul(top, g.inv(g.ramp(ax, .073, .076))), c, CREAM)
    for (u, cx) in ((z, .20),):
        col, a = g.decal(dn, g.mul(u, g.mixf(g.ramp(x, -.01, .01), 1.0, -1.0)), y, 0, .43, .27, .27)
    zz = g.mixf(g.ramp(x, -.01, .01), g.sub(z, .10), g.sub(.10, z)); col, a = g.decal(dn, zz, y, 0, .435, .25, .25); c = g.mix(g.mul(a, g.ramp(ax, .3, .31)), c, col)
    paint_layers(g, c, chip=.32, rough=.12, snow_=.22, scratch=.45, bev=0)
    g = G('tail'); x, y, z = g.xyz(); c = g.mix(0.0, NAVY, NAVY); col, a = g.decal(dn, g.mul(x, -1), y, 0, .375, .30, .30); c = g.mix(a, c, col)
    paint_layers(g, c, chip=.34, rough=.16, snow_=.25, scratch=.5)
    g = G('finp'); x, y, z = g.xyz(); c = g.mix(g.ramp(y, .775, .778), CREAM, RED); c = g.mix(g.mul(g.ramp(y, .755, .758), g.inv(g.ramp(y, .775, .778))), c, NAVY)
    paint_layers(g, c, chip=.5, rough=.18, snow_=.25)
    m_steel('steel', 'Metal059C', .4, bright=1.25, polish=1.0, rust=.1, rough=(.2, .5)); m_steel('darksteel', 'Metal046B', .4, bright=.9, polish=.7, rust=.15)
    m_leather('pad', 'Leather026', (1, 1, 1), 1.0, .35, wear=.45, rough=.4); m_rubber('grip', (.03, .03, .032)); m_snow()
    def W(z): return float(np.interp(z, [-1.08, -.9, -.5, 0, .4, .7, .9, 1.02, 1.10], [.405, .43, .445, .445, .41, .335, .255, .18, .10]))
    def Tp(z): return float(np.interp(z, [-1.08, -.95, -.5, 0, .3, .55, .8, 1.0, 1.10], [.60, .595, .56, .575, .625, .585, .475, .375, .325]))
    def Bt(z): return float(np.interp(z, [-1.08, -.9, .3, .8, 1.0, 1.10], [.20, .155, .145, .17, .205, .245]))
    def Gp(z):
        if z > .36: return 0.0
        return float(.335 * math.sqrt(max(0, 1 - ((z - .06) / .30) ** 2))) if z > .06 else float(np.interp(z, [-1.08, -.8, .06], [.33, .345, .335]))
    def sec(z, k=1.0):
        w, t, b, o = W(z), Tp(z), Bt(z), Gp(z); h = t - b
        crown = .045 * (1 if o == 0 else 0)
        half = [(0, b), (.45 * w, b + .004), (.78 * w, b + .02 * h / .4), (.955 * w, b + .13 * h), (w, b + .33 * h), (.995 * w, b + .56 * h), (.955 * w, b + .78 * h), (.86 * w, b + .93 * h)]
        top = [(lerp(.86 * w, o, q), b + .93 * h + (t - b - .93 * h) * math.sin(q * math.pi / 2) + (.07 * h * 0)) for q in (.33, .66, 1.0)]
        R = half + top; L = [(-px, py) for px, py in R[::-1]]
        return [(px, py, z) for px, py in L[:-1]] + [(px, py, z) for px, py in R]
    zs = [-1.08, -1.0, -.8, -.55, -.3, -.05, .06, .15, .22, .28, .32, .345, .36, .48, .6, .72, .84, .94, 1.02, 1.07, 1.10]
    M.add(grid(np.array([sec(z) for z in zs]), 'hull', loop_u=False, split=2), sharp=60, density=1.25)
    n0 = np.array(sec(1.10)); c0 = n0.mean(0); M.add(grid(np.array([n0, c0 + (n0 - c0) * [.72, .72, 1] + [0, 0, .035], c0 + (n0 - c0) * [.3, .3, 1] + [0, 0, .05]]), 'hull', loop_u=False), sharp=80)
    # inner tub, floor and bulkhead
    def ins(z):
        w, t, b, o = W(z), Tp(z), Bt(z), max(Gp(z), .30); return [(-o + .012, t - .006, z), (-w + .06, t - .12, z), (-w + .07, b + .10, z), (-.24, b + .045, z), (0, b + .04, z), (.24, b + .045, z), (w - .07, b + .10, z), (w - .06, t - .12, z), (o - .012, t - .006, z)]
    M.add(grid(np.array([ins(z) for z in (.34, .1, -.3, -.7, -1.05)]), 'pad', loop_u=False), density=.8, sharp=70)
    M.add(plate([(-.38, .2), (.38, .2), (.36, .56), (-.36, .56)], .02, 'darksteel', None, (0, 0, .35)), density=.5)
    # padded coaming around the cockpit
    edge = [(Gp(z), Tp(z) + .004, z) for z in (-1.06, -.8, -.5, -.2, .06, .18, .27, .33)] + [(0, Tp(.36) + .004, .362)]
    edge = [(-a, b, c_) for a, b, c_ in edge] + [(a, b, c_) for a, b, c_ in edge[::-1][1:]]
    M.add(sweep(curve_adapt(edge, 40, .6), circ(.030, 7), 'pad', eb=.012, split=3), density=1.0)
    # tail board with number, bumper bar, tow hooks
    tb = [(-.40, .235), (-.33, .20), (.33, .20), (.40, .235), (.425, .36), (.405, .53), (.35, .575), (-.35, .575), (-.405, .53), (-.425, .36)]
    M.add(plate(tb, .035, 'tail', None, (0, 0, -1.085), .012), density=1.7)
    bb = curve([(-.44, .30, -.93), (-.46, .27, -1.07), (-.34, .235, -1.16), (0, .23, -1.18), (.34, .235, -1.16), (.46, .27, -1.07), (.44, .30, -.93)], 21)
    M.add(sweep(bb, circ(.024, 8), 'steel', eb=.006))
    for x in (-.2, .2): M.add(beam((x, .232, -1.17), (x, .25, -1.05), circ(.016, 6), 'steel', eb=.003))
    M.add(bolts([(px, py, -1.103) for px, py in ((-.35, .27), (.35, .27), (-.365, .50), (.365, .50), (-.12, .545), (.12, .545), (-.2, .222), (.2, .222))], (0, 0, -1), .014, .008, 'steel'))
    # rear fins
    fin = [(-.02, 0), (.46, 0), (.30, .06), (.12, .27), (.04, .325), (-.045, .33), (-.05, .26)]
    R = euler(0, 90, 0); F = plate([(a, b) for a, b in fin], .028, 'finp', None, (0, 0, 0), .009)
    F.V = np.stack([F.V[:, 2], F.V[:, 1], F.V[:, 0]], 1); F.F = [f[::-1] for f in F.F]; F.UV = [q[::-1] for q in F.UV]; F.AUV = [q[::-1] for q in F.AUV]
    M.sym(F.xf(euler(0, 0, -17), (.385, .545, -1.05)), density=1.6)
    # runners: long polished blades on hangers
    def blade(x, z0, z1, h, grp='body'):
        L = z1 - z0; P = [(x, h + .05, z0 - .02), (x, h - .005, z0 + .05), (x, h, z0 + .14), (x, h, z1 - .2), (x, h + .012, z1 - .10), (x, h + .055, z1 - .02), (x, h + .12, z1 + .025)]
        q = [M.sym(sweep(curve_adapt(P, 14, 1.2), rect(.030, .056, .010), 'steel', side=(1, 0, 0), eb=.008), grp=grp)]
        for z in (z0 + .22 * L, z1 - .30 * L):
            q.append(M.sym(sweep([(x, h + .02, z), (x - .01, .135, z), (x - .02, .20, z)], rect(.034, .085, .008), 'darksteel', side=(1, 0, 0), eb=.004, scale=lambda t: (1, 1.25 - .5 * t)), grp=grp))
            M.sym(bolts([(x + .018, h + .045, z - .018), (x + .018, h + .045, z + .018)], (1, 0, 0), .011, .007, 'steel'), grp=grp)
    blade(.40, -1.05, -.22, .028); M.add(beam((-.41, .165, -.63), (.41, .165, -.63), circ(.026, 8), 'darksteel', side=(0, 0, 1)))
    blade(.36, .34, 1.06, .028, 'steer'); M.add(beam((-.37, .175, .68), (.37, .175, .68), circ(.026, 8), 'darksteel', side=(0, 0, 1)), grp='steer')
    M.add(lathe([(.055, 0), (.06, .01), (.06, .05), (.04, .06), (.0, .06)], 10, 'darksteel', None, (0, .13, .68)), grp='steer')
    # brake rake
    M.add(plate([(-.13, 0), (-.105, -.05), (-.08, 0), (-.05, -.05), (-.025, 0), (0, -.05), (.025, 0), (.05, -.05), (.08, 0), (.105, -.05), (.13, 0), (.13, .035), (-.13, .035)], .014, 'steel', euler(20), (0, .11, -.98), .003))
    M.sym(beam((.10, .13, -.97), (.10, .19, -.88), rect(.02, .02, .004), 'darksteel'))
    # D-ring steering handles on cords, seat pad, dash
    for s in (1,):
        ring = [(.22 + .055 * math.sin(a), .60 + .055 * math.cos(a), .165) for a in np.arange(12) / 12 * 6.283]
        M.sym(sweep(ring, circ(.014, 6), 'grip', closed=True)); M.sym(beam((.22, .545, .165), (.17, .47, .34), circ(.008, 5), 'darksteel'))
    p = grid(np.array([[(px, .20 + .05 * (1 - (abs(px) / .29) ** 5) * (1 - (abs(pz) / .27) ** 6), -.50 + pz) for px in np.linspace(-.29, .29, 7)] for pz in np.linspace(-.27, .27, 7)]), 'pad', loop_u=False); p.sharp = 180; M.add(p)
    for s, a in enumerate([((.43, .215, -1.02), (.05, .035, .08)), ((-.35, .245, -1.16), (.09, .025, .03)), ((.12, .24, -1.17), (.12, .022, .028)), ((-.405, .10, -.45), (.035, .03, .10)), ((.405, .10, -.85), (.035, .03, .09)), ((.36, .10, .86), (.03, .03, .08)), ((-.36, .10, .55), (.03, .03, .08)), ((.10, .475, .83), (.10, .025, .11)), ((-.20, .57, .50), (.09, .02, .08))]): M.add(snow(a[0], a[1], s, sub=1))
    M.pivots['steer'] = (0, .15, .68)
    M.empty('seat', 0, .25, -.48); M.empty('handL', .22, .64, .165); M.empty('handR', -.22, .64, .165)
    M.empty('runnerL', .40, 0, -1.06); M.empty('runnerR', -.40, 0, -1.06); M.empty('boosterL', .59, .42, -.52); M.empty('boosterR', -.59, .42, -.52)
    return M

def ring():
    M = Model('ring'); PINK, TEAL, CREAM = (.66, .022, .13), (.006, .165, .20), (.87, .80, .66); paw = decal_paw(BAKE + '/dec_paw.png'); N = 10
    A, B, r, cy = .375, .56, .272, .262
    g = G('tube'); u, v = g.uvw(); x, y, z = g.xyz(); t = g.tex('Fabric062', .16)
    gore = g.math('MODULO', g.math('FLOOR', v), 2.0); fr = g.math('FRACT', v); d = g.min(fr, g.inv(fr))  # v = gore index, u = 0..1 around
    c = g.mix(g.ramp(gore, .4, .6), PINK, TEAL); c = g.mix(1.0, c, g.mix(.55, (1, 1, 1), g.hsv(t['col'], .5, 0, 1.35)), 'MULTIPLY')
    # printed paw on the rear gore, facing the camera behind
    col, a = g.decal(paw, g.mul(x, 1), y, 0, .36, .22, .22); c = g.mix(g.mul(a, g.mul(g.ramp(z, -.55, -.56), .95)), c, CREAM)
    rub = g.ramp(y, .118, .112); st = g.mul(g.ramp(y, .112, .118), g.ramp(y, .134, .128)); c = g.mix(st, c, CREAM)
    n1 = g.noise(7, 6, .65); c = g.mix(rub, c, g.mix(n1, (.02, .021, .024), (.055, .056, .062)))
    pip = g.ramp(d, .020, .013); c = g.mix(g.mul(pip, g.inv(rub)), c, CREAM)
    wr = g.noise(1, 3, .55, vec=g.comb(g.mul(u, 60), g.mul(v, 2.2)), dist=.4); wm = g.ramp(d, .24, .03)
    dirt = g.ramp(g.add(g.sub(.30, y), g.mul(g.sub(n1, .5), .35)), .05, .28); c = g.mix(g.mul(dirt, .45), c, g.mix(.6, c, (.30, .27, .25)))
    c = grime(g, c, .7, (.03, .02, .03)); ro = g.mixf(rub, g.add(.40, g.mul(n1, .25)), .6); ro = g.mixf(pip, ro, .55)
    c, ro, me = snowcap(g, c, ro, 0.0, .34); h = g.add(g.mul(g.mul(wr, wm), 1.0), g.mul(pip, .55))
    stitch = g.mul(g.ramp(g.math('ABSOLUTE', g.sub(d, .036)), .006, .003), g.ramp(g.math('SINE', g.mul(u, 520)), -.2, .2)); h = g.sub(h, g.mul(stitch, .25)); c = g.mix(g.mul(stitch, .6), c, CREAM)
    g.out(c, ro, me, g.bump(h, .012, g.nmap(t['nor'], .5)), bevel=0)
    m_leather('strap', 'Leather026', (1, 1, 1), 1.0, .35, wear=.4, rough=.55); m_rubber('rubber'); m_brass(); m_steel('steel', 'Metal059C', .4, bright=1.2, polish=1, rust=.05); m_snow()
    g = G('seatf'); t = g.tex('Fabric062', .12); x, y, z = g.xyz(); rr = g.math('SQRT', g.add(g.pow(g.math('DIVIDE', x, .30), 2.0), g.pow(g.math('DIVIDE', g.add(z, .0), .46), 2.0)))
    c = g.mix(1.0, g.mix(0.0, TEAL, TEAL), g.mix(.5, (1, 1, 1), g.hsv(t['col'], .5, 0, 1.35)), 'MULTIPLY'); seam = g.ramp(g.math('ABSOLUTE', g.sub(rr, .62)), .022, .014); c = g.mix(seam, c, CREAM); c = grime(g, c, .9, (.01, .02, .03)); c, ro, me = snowcap(g, c, .55, 0.0, .30)
    g.out(c, ro, me, g.bump(g.add(g.mul(seam, .6), g.mul(g.noise(9, 4), .8)), .012, g.nmap(t['nor'], .5)), bevel=0)
    # inflated body: puffs between the seams, squashed where it sits on the snow
    K = 6; mm = N * K; n = 20; rings = []; frac = [0, .06, .22, .5, .78, .94]
    for i in range(mm):
        gi, k = divmod(i, K); th = (gi + frac[k] + .5) / N * 2 * math.pi; f = frac[k]; puff = 1 - .055 * (1 - math.sin(math.pi * f) ** .55)
        cx, cz = A * math.sin(th), B * math.cos(th); nx, nz = nrm(np.array([math.sin(th) / A, math.cos(th) / B])); q = []
        for a in np.arange(n) / n * 2 * math.pi + math.pi / 2:
            rr = r * puff; o, yy = math.cos(a) * rr, math.sin(a) * rr; yy = cy + yy
            if yy < .055: o *= 1 + .16 * smooth(.055, -.01, yy); yy = .003 + max(0, yy + .01) * .75
            q.append((cx + nx * o, yy, cz + nz * o))
        rings.append(q)
    P = np.array(rings); p = grid(P, 'tube', loop_v=True, split=4)
    for f, q, fi in zip(p.F, p.UV, range(len(p.F))):
        i, j = divmod(fi, n); gi, k = divmod(i, K); v0 = gi + frac[k]; v1 = gi + (frac[k + 1] if k + 1 < K else 1)
        q[:] = [(j / n, v0), ((j + 1) / n, v0), ((j + 1) / n, v1), (j / n, v1)]
    M.add(p, sharp=180, weighted=False, density=1.0)
    # sling seat over the hole
    sr = []
    for k in (0.02, .3, .55, .62, .69, .9, 1.0):
        sr.append([(.30 * k * math.sin(a), .335 + .075 * k ** 3 + (.012 if k == .62 else 0) - .05 * math.exp(-((k * math.cos(a) * .46 + .16) ** 2) * 14) * (1 - k ** 4), .46 * k * math.cos(a)) for a in np.arange(20) / 20 * 6.283])
    M.add(grid(np.array(sr), 'seatf'), sharp=180, weighted=False, density=.9)
    # webbing straps over the tube with buckles, handles
    def over(th, wd, lift=.006, a0=-.35, a1=3.3, k=13):
        cx, cz = A * math.sin(th), B * math.cos(th); nx, nz = nrm(np.array([math.sin(th) / A, math.cos(th) / B])); P_, S_ = [], []
        for a in np.linspace(a0, a1, k): o = math.cos(a) * (r + lift); P_.append((cx + nx * o, cy + math.sin(a) * (r + lift), cz + nz * o)); S_.append((nz, 0, -nx))
        return np.array(P_), np.array(S_)
    for th in (1.18, 2.52):
        P_, S_ = over(th, .06); q = sweep(P_, rect(.062, .010, .003), 'strap', side=-S_, eb=.002); M.sym(q, density=.9)
    th = 1.18; cx, cz = A * math.sin(th), B * math.cos(th); nx, nz = nrm(np.array([math.sin(th) / A, math.cos(th) / B]))
    def on(th, a, h): 
        cx, cz = A * math.sin(th), B * math.cos(th); nx, nz = nrm(np.array([math.sin(th) / A, math.cos(th) / B])); o = math.cos(a) * (r + h); return np.array([cx + nx * o, cy + math.sin(a) * (r + h), cz + nz * o])
    hp = curve([on(1.18, .55, .0), on(1.18, .72, .055), on(1.18, 1.0, .095), on(1.18, 1.45, .105), on(1.18, 1.85, .085), on(1.18, 2.05, .045), on(1.18, 2.15, .0)], 15)
    M.sym(sweep(hp, rect(.034, .014, .004), 'strap', side=(nz, 0, -nx))); M.sym(sweep(hp[4:11], circ(.024, 8), 'rubber', eb=.008))
    for a in (.60, 2.12): c0 = on(1.18, a, .012); M.sym(box((.075, .016, .05), c0, 'steel', align(c0 - on(1.18, a, -.1), (nz, 0, -nx)), .005, 'x'))
    # brass valve and tow ring at the back
    vb = on(2.2, .75, -.004); va = vb - on(2.2, .75, -.1)
    M.add(lathe([(.055, 0), (.055, .006), (.03, .012), (.028, .03), (.020, .034), (.020, .060), (.026, .062), (.027, .088), (.020, .096), (0, .098)], 10, 'brass', align(va), vb), sharp=40, density=1.6)
    tb = on(math.pi, .10, .006); rg = [tb + np.array([.05 * math.sin(a), -.045 + .05 * math.cos(a), -.03 - .012 * math.cos(a)]) for a in np.arange(14) / 14 * 6.283]
    M.add(sweep(rg, circ(.0095, 6), 'steel', closed=True)); P_, S_ = over(math.pi, .05, .006, -.25, .42, 5); M.add(sweep(P_, rect(.06, .014, .004), 'strap', side=-S_, eb=.003))
    # front tow rope loop
    m_rope(); f1 = on(.42, .35, .01); f2 = on(-.42, .35, .01); M.add(rope(curve([f1, f1 + [0, -.03, .10], (0.0, .20, 1.02), f2 + [0, -.03, .10], f2], 15), .016, 6))
    for th in (.42, -.42): c0 = on(th, .35, .0); M.add(lathe([(.045, 0), (.045, .012), (.03, .022), (0, .024)], 10, 'steel', align(c0 - on(th, .35, -.1)), c0))
    for s, (th, a, sz) in enumerate([(2.75, 1.25, (.13, .035, .10)), (-1.9, 1.75, (.09, .03, .12)), (.3, 1.3, (.12, .03, .10)), (-.9, 1.9, (.08, .025, .10)), (1.75, 1.9, (.07, .025, .10))]): c0 = on(th, a, -.006); M.add(snow(c0, sz, s, align(c0 - on(th, a, -.1)), sub=1))
    M.empty('seat', 0, .375, -.20); h = on(1.18, 1.45, .105); M.empty('handL', *h); M.empty('handR', -h[0], h[1], h[2])
    M.empty('runnerL', .40, 0, -.62); M.empty('runnerR', -.40, 0, -.62); M.empty('boosterL', .72, .42, -.28); M.empty('boosterR', -.72, .42, -.28)
    return M

def skeleton():
    M = Model('skeleton'); OR, BL = (.86, .16, .008), (.012, .085, .42)
    m_steel('weld', 'Metal055B', .35, bright=1.35, polish=.8, rust=.12, rough=(.22, .5)); m_steel('blade', 'Metal059C', .4, bright=1.5, polish=1.0, rust=.05, rough=(.15, .4))
    m_paint('orange', OR, chip=.55, rough=.2, primer=(.55, .5, .45), edge_d=.01, scratch=.7); m_paint('blue', BL, chip=.5, rough=.2, edge_d=.01, scratch=.7)
    m_leather('pad', 'Leather026', (1, 1, 1), 1.0, .3, wear=.4, rough=.45); m_leather('padb', 'Leather026', (.9, 1.0, 1), 1.0, .3, wear=.4); m_rubber('grip', (.80, .13, .008), .2, .5); m_rubber('black'); m_snow()
    g = G('bluepad'); t = g.tex('Leather026', .3); u, v = g.uvw(); x, y, z = g.xyz(); c = g.mix(0.0, (.015, .10, .42), (.015, .10, .42)); st = g.ramp(g.math('ABSOLUTE', x), .047, .044); c = g.mix(st, c, OR); w = g.mul(g.ramp(g.add(g.edge(.03), g.mul(g.sub(g.noise(12, 5), .5), 1)), .5, 1), .5); c = g.mix(w, c, (.25, .3, .4)); c = grime(g, c, .9); c, ro, me = snowcap(g, c, .42, 0.0, .2); g.out(c, ro, me, g.nmap(t['nor'], 1.2), bevel=0)
    R = .026
    # runners: spring steel bars bowed up at both ends
    X = .43; rn = [(X - .09, .335, -1.00), (X - .03, .30, -1.10), (X, .20, -1.13), (X, .08, -1.06), (X, .022, -.90), (X, .017, -.5), (X, .017, .55), (X, .03, .80), (X, .10, .98), (X, .23, 1.07), (X - .03, .345, 1.03), (X - .10, .375, .92)]
    M.sym(sweep(curve_adapt(rn, 36, 1.3), rect(.026, .034, .008), 'blade', side=(1, 0, 0) if 0 else None, eb=.004, split=3))
    # main rails + front bumper hoop
    H = .335; rl = [(.335, H, -1.02), (.34, H, -.6), (.34, H, 0), (.335, H + .005, .55), (.30, H + .02, .84), (.18, H + .035, 1.00), (0, H + .04, 1.04), (-.18, H + .035, 1.00), (-.30, H + .02, .84), (-.335, H + .005, .55), (-.34, H, 0), (-.34, H, -.6), (-.335, H, -1.02)]
    M.add(sweep(curve_adapt(rl, 46, 1.2), circ(R, 9), 'orange', split=4))
    # rear roll hoop
    rh = [(.335, H, -1.0), (.36, .46, -1.02), (.365, .62, -1.045), (.31, .725, -1.06), (.16, .75, -1.065), (0, .752, -1.066), (-.16, .75, -1.065), (-.31, .725, -1.06), (-.365, .62, -1.045), (-.36, .46, -1.02), (-.335, H, -1.0)]
    M.add(sweep(curve_adapt(rh, 30, 1), circ(R, 9), 'orange', split=2)); M.sym(beam((.36, .60, -1.04), (.34, H, -.66), circ(.018, 7), 'weld', side=(1, 0, 0), eb=.0)); 
    M.add(sweep(curve([(-.16, .752, -1.065), (0, .754, -1.066), (.16, .752, -1.065)], 3), circ(.040, 9), 'black', eb=.012))
    # cross tubes, X brace, struts to the runners
    for z in (-1.0, -.62, -.10, .40, .78): w = .335 if z < .7 else .31; M.add(beam((-w, H + (.012 if z > .7 else 0), z), (w, H + (.012 if z > .7 else 0), z), circ(.021, 8), 'weld', side=(0, 0, 1), eb=0))
    M.add(beam((-.33, H - .012, -.10), (.33, H - .012, .40), circ(.015, 6), 'weld', side=(0, 1, 0), eb=0)); M.add(beam((.33, H - .012, -.10), (-.33, H - .012, .40), circ(.015, 6), 'weld', side=(0, 1, 0), eb=0))
    M.add(beam((-.33, H - .02, -1.0), (.33, H - .02, -.62), circ(.014, 6), 'weld', side=(0, 1, 0), eb=0)); M.add(beam((.33, H - .02, -1.0), (-.33, H - .02, -.62), circ(.014, 6), 'weld', side=(0, 1, 0), eb=0))
    for z, d in ((-.62, -.13), (-.10, .0), (.40, .13)):
        M.sym(beam((.345, H - .01, z), (X, .03, z + d), circ(.019, 7), 'blue', side=(0, 0, 1), eb=0)); M.sym(box((.05, .035, .085), (X, .038, z + d), 'weld', None, .006))
        M.sym(lathe([(.030, -.012), (.036, 0), (.030, .012)], 9, 'weld', align((.085, -.3, d)), (.348, H - .015, z)), density=.7)
    for z in (-1.0, -.62, -.10, .40): M.sym(lathe([(.0225, -.022), (.031, -.012), (.031, 0)], 8, 'weld', align((1, 0, 0)), (.335 - R * .75, H, z)), density=.7)
    # perforated saddle plate and thin pad
    M.add(plate([(-.25, -.27), (.25, -.27), (.29, -.20), (.29, .22), (.24, .30), (-.24, .30), (-.29, .22), (-.29, -.20)], .012, 'weld', euler(-90), (0, H + .034, -.40), .004))
    M.add(bolts([(px, H + .041, pz) for px, pz in ((-.255, -.63), (.255, -.63), (-.255, -.17), (.255, -.17), (0, -.655))], (0, 1, 0), .015, .009, 'blade'))
    pd = grid(np.array([[(px, H + .042 + .045 * (1 - (abs(px) / .235) ** 5) * (1 - (abs(pz) / .225) ** 6) + .0, -.40 + pz) for px in np.linspace(-.235, .235, 9)] for pz in np.linspace(-.225, .225, 8)]), 'bluepad', loop_u=False); pd.sharp = 180; M.add(pd, density=1.3)
    M.add(sweep(curve([(-.235, H + .046, -.625), (0, H + .046, -.63), (.235, H + .046, -.625), (.24, H + .046, -.4), (.235, H + .046, -.175), (0, H + .046, -.17), (-.235, H + .046, -.175), (-.24, H + .046, -.4)], 20, True), circ(.012, 5), 'pad', closed=True))
    # handlebar tubes with rubber grips
    hb = curve([(.325, H + .01, .50), (.345, .47, .50), (.36, .58, .47), (.355, .645, .40), (.33, .66, .30)], 10)
    M.sym(sweep(hb, circ(.020, 8), 'blue', eb=.004)); M.sym(sweep(hb[-4:] + [0, 0, 0], circ(.029, 8), 'grip', eb=.007, caps=(True, True)), density=1.2)
    M.sym(lathe([(.022, -.02), (.034, -.008), (.034, .008), (.022, .02)], 9, 'weld', align((0, 1, 0)), (.327, H + .02, .50)))
    # foot pegs, front bumper sleeve, tail reflector plate, brake claw
    M.sym(sweep([(.27, H + .015, .78), (.27, H + .05, .80), (.27, H + .115, .82)], circ(.016, 6), 'weld')); M.sym(beam((.20, H + .115, .82), (.335, H + .115, .82), circ(.024, 7), 'grip', side=(0, 0, 1), eb=.006))
    M.add(sweep(curve([(-.15, H + .037, 1.012), (0, H + .04, 1.04), (.15, H + .037, 1.012)], 7), circ(.042, 9), 'black', eb=.012))
    m_steel('refl', 'Metal059C', .3, bright=1.2, polish=.8, rust=0)
    dn = decal_number(BAKE + '/dec_num3.png', '3', (214, 92, 14), (244, 240, 230), (16, 38, 110), True); g = G('platep'); x, y, z = g.xyz(); c = g.mix(0.0, BL, BL); col, a = g.decal(dn, g.mul(x, -1), y, 0, .535, .22, .22); c = g.mix(a, c, col); paint_layers(g, c, chip=.45, rough=.22, snow_=.2)
    M.add(plate([(-.15, .415), (.15, .415), (.175, .45), (.175, .62), (.14, .655), (-.14, .655), (-.175, .62), (-.175, .45)], .014, 'platep', euler(4), (0, .0, -1.078), .004), density=1.7)
    for x in (-.10, .10): M.add(beam((x, .64, -1.045), (x, .74, -1.062), circ(.010, 5), 'weld', eb=0)); M.add(beam((x, .43, -1.05), (x, H, -1.005), circ(.010, 5), 'weld', eb=0))
    M.add(bolts([(x, y, -1.085 - (y - .5) * -.0 - .0 * y) for x, y in ((-.14, .44), (.14, .44), (-.14, .63), (.14, .63))], (0, 0, -1), .011, .007, 'blade'))
    for s, (p, sz) in enumerate([((.34, H + .02, -.80), (.035, .025, .09)), ((-.34, H + .02, .12), (.035, .025, .10)), ((.1, H + .015, -.62), (.10, .025, .03)), ((-.12, H + .05, .78), (.10, .022, .03)), ((X, .055, -.30), (.03, .025, .09)), ((-X, .055, .30), (.03, .025, .09)), ((-.14, H + .012, -1.0), (.09, .024, .03))]): M.add(snow(p, sz, s, sub=1))
    M.empty('seat', 0, H + .085, -.40); M.empty('handL', .345, .655, .35); M.empty('handR', -.345, .655, .35)
    M.empty('runnerL', X, 0, -1.02); M.empty('runnerR', -X, 0, -1.02); M.empty('boosterL', .58, .46, -.42); M.empty('boosterR', -.58, .46, -.42)
    return M

def log():
    M = Model('log'); C = .60; Ro = .47; CUT = .75
    g = G('bark'); t = g.tex('pine_bark', (.75, 1.0)); x, y, z = g.xyz(); n1 = g.noise(5, 6, .65); n2 = g.noise(30, 5, .7)
    c = g.mix(1.0, g.hsv(t['col'], .5, 1.25, 2.0), (1.0, .82, .66), 'MULTIPLY'); ms = g.tex('Moss002', .35)
    mk = g.mul(g.ramp(g.add(g.add(g.mul(g.sub(n1, .5), 1.7), g.mul(g.sub(n2, .5), .7)), g.mul(g.ramp(y, .35, .75), .55)), .36, .52), 1.0); c = g.mix(mk, c, g.mix(1.0, g.hsv(ms['col'], .49, 1.1, 1.5), (.85, .95, .6), 'MULTIPLY'))
    c = grime(g, c, .5); c, ro, me = snowcap(g, c, g.mixf(mk, .85, .95), 0.0, .42); hh = g.add(g.mul(t['h'], 1.0), g.mul(mk, g.add(.35, g.mul(ms['h'], .4))))
    g.out(c, ro, me, g.bump(hh, .035, g.nmap(t['nor'], .8)), bevel=0)
    g = G('cut'); x, y, z = g.xyz(); im = TEX + '/TreeEnd003/'
    a = g.add(g.math('DIVIDE', x, 1.16), .505); b = g.add(g.math('DIVIDE', g.sub(y, C + .03), 1.16), .50); uv = g.comb(a, b); col = g.img(im + 'color.jpg', uv, True, 'EXTEND'); h = g.bw(g.img(im + 'displacement.jpg', uv, False, 'EXTEND'))
    n = g.noise(2.2, 3, .5); rr = g.math('SQRT', g.add(g.pow(x, 2.0), g.pow(g.sub(y, C + .03), 2.0))); rg = g.math('SINE', g.mul(g.add(rr, g.mul(n, .055)), 300)); rg2 = g.math('SINE', g.mul(g.add(rr, g.mul(n, .055)), 117)); fine = g.noise(170, 3, .7)
    c = g.mix(1.0, g.hsv(col, .5, 1.1, 1.35), (1, .86, .66), 'MULTIPLY'); c = g.mix(g.mul(g.ramp(g.add(g.mul(rg, .6), g.mul(rg2, .5)), -.1, .9), .42), c, (.30, .14, .05)); ang = g.math('ARCTAN2', x, g.sub(y, C + .03))
    crk = g.mul(g.ramp(g.noise(1, 2, .5, vec=g.comb(g.mul(ang, 3.1), g.mul(rr, .8))), .66, .70), g.ramp(rr, .03, .2)); c = g.mix(g.mul(crk, .85), c, (.06, .03, .012)); c = g.mix(g.ramp(rr, .395, .43), c, (.20, .10, .05)); c = grime(g, c, .5); c, ro, me = snowcap(g, c, .72, 0.0, .25)
    g.out(c, ro, me, g.bump(g.sub(g.add(g.mul(rg, .12), g.mul(fine, .25)), crk), .008), bevel=.006)
    g = G('hewn'); t = g.tex('Wood046', .8, 90); vo = g.voro(1, vec=g.map(g.obj(), (13, 5.5, 9)), feature='SMOOTH_F1'); c = g.mix(1.0, g.hsv(t['col'], .5, 1.25, 1.02), (1.0, .76, .48), 'MULTIPLY'); c = g.mix(g.mul(g.ramp(vo, .25, .75), .45), c, (.26, .13, .055)); n1 = g.noise(14, 5, .65); c = g.mix(g.mul(g.ramp(n1, .5, .75), .35), c, (.16, .085, .04)); c = grime(g, c, .8); c, ro, me = snowcap(g, c, .7, 0.0, .34)
    g.out(c, ro, me, g.bump(vo, .02, g.nmap(t['nor'], .8)), bevel=.012)
    m_steel('iron', 'Metal062C', .35, bright=.62, polish=.55, rust=.5, rough=(.35, .7)); m_wood('beam', 'Wood060', .6, (1.0, .84, .66), 1.5, .9, varnish=.15, wear=.6, snow_=.45); m_rope(); m_lash(); m_snow()
    m_wood('handle', 'Wood063', .5, (1, .82, .6), 1.25, 1, varnish=.4, wear=.5); g = G('antler'); n1 = g.noise(18, 5, .6); u, v = g.uvw(); gr = g.noise(1, 3, .6, vec=g.comb(g.mul(u, 90), g.mul(v, 6))); c = g.mix(g.ramp(gr, .3, .7), (.24, .13, .065), (.62, .46, .30)); x, y, z = g.xyz(); c = g.mix(g.ramp(y, 1.05, 1.32), c, (.80, .70, .54)); c = grime(g, c, .8); c, ro, me = snowcap(g, c, .55, 0.0, .3); g.out(c, ro, me, g.bump(gr, .006), bevel=0)
    m_wood('mush', 'Wood053', .3, (1, 1, 1), 1); 
    g = G('mosslump'); ms = g.tex('Moss002', .25, proj='BOX'); c = g.mix(1.0, g.hsv(ms['col'], .49, 1.1, 1.6), (.9, .97, .6), 'MULTIPLY'); c, ro, me = snowcap(g, c, .95, 0.0, .45); g.out(c, ro, me, g.bump(ms['h'], .02), bevel=0)
    # bark shell with lumps; angle measured from straight down
    th = math.acos((C - CUT) / Ro); nA = 24; zs = np.linspace(-1.04, 1.0, 14)
    def rad(a, z): p = np.array([math.sin(a) * 2.2, math.cos(a) * 2.2, z * 1.6 + 5]); return Ro * (1 + .035 * float(vnoise(p)) + .02 * float(vnoise(p * 2.7))) * (1 - .05 * smooth(.3, 1.0, z)) 
    def rim(a, z):
        r_ = rad(a, z); x_, y_ = math.sin(a) * r_, C - math.cos(a) * r_; y_ += .20 * smooth(.35, 1.0, z) * (1 - smooth(C - .1, CUT, y_)); return x_, min(y_, CUT + .02)
    ang = np.linspace(-th, th, nA); shell = np.array([[(*rim(a, z), z) for a in ang] for z in zs]); M.add(grid(shell, 'bark', loop_u=False, split=2), sharp=180, weighted=False, density=1.05)
    # sawn rear face (rings) and axe-cut nose
    def face(z, mat, dz, rev):
        o = np.array([(*rim(a, z), z) for a in ang]); c0 = np.array([0, C + .02, z]); inner = [c0 + (o - c0) * [k, k, 1] + [0, 0, dz * f] for k, f in ((1, 0), (.965, 1), (.6, 1), (.25, 1), (0.02, 1))]
        P_ = np.array(inner); P_[:, :, 1] = np.minimum(P_[:, :, 1], CUT); p = grid(P_ if rev else P_[:, ::-1], mat, loop_u=True); return p
    M.add(face(zs[0], 'cut', -.018, True), sharp=70, density=1.5); M.add(face(zs[-1], 'cut', .02, False), sharp=70, density=.7)
    # rims + trough: one hewn surface from rim to rim
    def tr(z):
        dp = .34 * smooth(-.93, -.86, z) * (1 - smooth(.70, .84, z)); seat = .20 * (1 - smooth(-.32, -.24, z)); dp = max(0, dp - (seat if z > -.93 else 0)); w = .355
        o = rim(-th, z); e = rim(th, z); yb = CUT - dp; j = .006 * float(vnoise(np.array([z * 9, 1.0, 2.0])))
        return [(o[0], o[1], z), (o[0] + .012, CUT + .008 + j, z), (-w - .02, CUT + .008, z), (-w, CUT - .012 if dp > .02 else CUT + .006, z), (-w * .97, yb + min(dp, .10), z), (-w * .72, yb + .012, z), (0, yb, z), (w * .72, yb + .012, z), (w * .97, yb + min(dp, .10), z), (w, CUT - .012 if dp > .02 else CUT + .006, z), (w + .02, CUT + .008, z), (e[0] - .012, CUT + .008 - j, z), (e[0], e[1], z)]
    tz = [-1.055, -.94, -.92, -.875, -.85, -.6, -.35, -.31, -.25, -.22, 0, .3, .6, .70, .76, .84, .87, 1.015]
    M.add(grid(np.array([tr(z) for z in tz])[:, ::-1], 'hewn', loop_u=False, split=2), sharp=40, density=1.0)
    # iron bands folded over the rims
    for z in (-.66, .42):
        o = [(*rim(a, z), z) for a in np.linspace(-th * .985, th * .985, 23)]; o = [np.array(q) + np.append(nrm(np.array(q[:2]) - [0, C]), 0) * .010 for q in o]
        q = [np.array([-.37, CUT + .020, z]), np.array([o[0][0] + .02, CUT + .022, z])] + o + [np.array([o[-1][0] - .02, CUT + .022, z]), np.array([.37, CUT + .020, z])]
        M.add(sweep(q, rect(.085, .016, .005), 'iron', side=(0, 0, -1), eb=.004, split=2)); M.sym(bolt((.415, CUT + .028, z), (0, 1, 0), .024, .016, 'iron'))
        M.sym(bolt(o[-5] + nrm(np.append(o[-5][:2] - [0, C], 0)) * .008, np.append(o[-5][:2] - [0, C], 0), .024, .016, 'iron')); M.sym(bolt(o[-9] + nrm(np.append(o[-9][:2] - [0, C], 0)) * .008, np.append(o[-9][:2] - [0, C], 0), .024, .016, 'iron'))
    # hewn timber runners, saddles, lashings
    X = .37; run = [(-1.14, .105), (-1.0, .085), (-.5, .08), (0, .08), (.45, .083), (.72, .12), (.93, .23), (1.07, .40), (1.13, .56)]; path = curve_adapt([(X, y, z) for z, y in run], 18, 1.2)
    M.sym(sweep(path, rect(.115, .125, .022), 'beam', side=(1, 0, 0), eb=.018, split=2, scale=lambda t: (1, 1 - .25 * smooth(.7, 1, t)))); T, S, U = frames(path, (1, 0, 0)); M.sym(sweep((path - U * .066)[:-2], rect(.085, .016, .005), 'iron', side=(1, 0, 0), eb=.004, split=2))
    for z in (-.66, .42):
        M.add(sweep(curve([(-.47, .185, z), (-.25, .165, z), (0, .150, z), (.25, .165, z), (.47, .185, z)], 7), rect(.13, .10, .02), 'beam', side=(0, 0, 1), eb=.016))
        M.sym(plate([(-.10, 0), (.12, 0), (.12, .17), (.05, .20), (-.10, .035)], .10, 'beam', None, (.365, .20, z), .014)); M.sym(coil((X, .13, z), (0, 0, 1), (.07, .085), .10, 4, 'lash', .011, 10))
    # antlers for handles
    an = curve([(.20, CUT - .02, .80), (.27, .86, .79), (.38, .95, .70), (.455, 1.04, .55), (.46, 1.17, .42), (.40, 1.32, .37)], 14); M.sym(sweep(an, circ(.034, 8), 'antler', scale=lambda t: 1.15 - .85 * t ** 1.6))
    for i, d, L in ((4, (.35, .75, .55), .24), (8, (.75, .55, .35), .26), (10, (-.25, .55, .75), .20)):
        p0 = an[i]; d = nrm(d); M.sym(sweep(curve([p0, p0 + d * L * .5 + [0, -.015, 0], p0 + d * L + [0, .05, -.01]], 6), circ(.024, 7), 'antler', scale=lambda t: 1.1 - .92 * t))
    M.sym(lathe([(.075, 0), (.075, .015), (.055, .035), (.045, .055)], 10, 'iron', None, (.205, CUT + .002, .80))); M.sym(coil(tuple(an[1]), tuple(an[2] - an[1]), (.036, .036), .06, 4, 'lash'))
    # hatchet stuck in the rear rim
    hd = [(-.035, -.03), (.03, -.028), (.095, -.065), (.105, 0), (.10, .055), (.03, .03), (-.035, .032)]; Rm = euler(0, 0, 0)
    p = plate(hd, .032, 'iron', None, (0, 0, 0), .008); p.V[:, 2] *= np.where(p.V[:, 0] > .06, .25, 1.0); hR = euler(0, 62, -78); hp0 = np.array([-.435, CUT + .075, -.86]); M.add(p.xf(hR, hp0), density=1.3)
    M.add(sweep(curve([(0, -.03, 0), (.004, .05, 0), (-.012, .20, 0), (.004, .36, 0), (.02, .40, 0)], 9), circ(.013, 7, .019), 'handle', side=(0, 0, 1), eb=.006, scale=lambda t: 1 + .25 * smooth(.85, 1, t)).xf(hR, hp0), density=1.2)
    # bracket fungi, moss, snow
    for i, (a, z, s) in enumerate(((1.25, -.30, 1.0), (1.05, -.22, .75), (1.42, -.18, .6))):
        q = np.array([*rim(a, z), z]); M.add(ball(1, 'mush', sub=2, scale=(.085 * s, .022 * s, .10 * s), R=euler(0, 0, -8), pos=q + [.01, 0, 0]), density=1.2)
    for s, (p, sz) in enumerate([((.43, CUT + .005, -.15), (.055, .03, .20)), ((-.43, CUT + .005, .05), (.05, .028, .16)), ((.10, CUT + .005, .93), (.20, .035, .07)), ((-.30, CUT, -.98), (.12, .03, .055))]): M.add(ball(1, 'mosslump', sub=2, scale=sz, noise=.35, freq=2.2, seed=s, flat=-.2, pos=p))
    for s, (p, sz) in enumerate([((.43, CUT + .018, -.98), (.07, .035, .08)), ((-.44, CUT + .016, -.40), (.05, .035, .16)), ((.43, CUT + .012, .22), (.055, .04, .16)), ((-.12, CUT + .02, .92), (.16, .045, .10)), ((-.43, CUT + .012, .70), (.055, .035, .13)), ((.37, .15, -.95), (.06, .045, .12)), ((-.37, .15, -.35), (.055, .045, .13)), ((-.37, .15, .15), (.055, .045, .12)), ((.37, .155, .62), (.055, .045, .08)), ((.43, .245, -.66), (.05, .03, .05))]): M.add(snow(p, sz, s, sub=2 if s < 5 else 1))
    M.empty('seat', 0, CUT - .13, -.52); M.empty('handL', .455, 1.06, .53); M.empty('handR', -.455, 1.06, .53)
    M.empty('runnerL', X, 0, -1.08); M.empty('runnerR', -X, 0, -1.08); M.empty('boosterL', .64, .52, -.40); M.empty('boosterR', -.64, .52, -.40)
    return M

def tub():
    M = Model('tub'); R0, R1, Y0, Y1, YW = .555, .625, .27, .87, .765
    m_wood('stave', 'Wood052', .55, (1.0, .74, .50), .86, 1.02, varnish=.35, wear=.5, vary=.55, snow_=.3, raw=(.50, .30, .17)); m_wood('beam', 'Wood066', .7, (1.0, .9, .8), 2.0, .9, varnish=.4, wear=.55, snow_=.45, raw=(.42, .26, .15))
    m_brass(snow_=.3); m_steel('iron', 'Metal046B', .4, bright=.8, polish=.6, rust=.3); m_snow(); m_wood('deck', 'Wood063', .6, (1, .84, .6), 1.15, 1, varnish=.3, wear=.6, vary=.5, snow_=.5)
    g = G('yuzu'); n = g.noise(60, 2, .5); c = g.mix(g.noise(9, 4), (.80, .42, .012), (.95, .66, .03)); x, y, z = g.xyz(); g.out(c, .38, 0.0, g.bump(n, .006), bevel=0)
    N = 22
    for i in range(N):
        a = (i + .5) / N * 2 * math.pi; top = Y1 + .012 * math.sin(i * 2.7) + (.01 if i % 5 == 0 else 0); w0, w1 = 2 * R0 * math.tan(math.pi / N) * .985, 2 * R1 * math.tan(math.pi / N) * .985
        d = np.array([math.sin(a), 0, math.cos(a)]); p0 = d * (R0 - .02) + [0, Y0, 0]; p1 = d * (R1 - .02) + [0, top, 0]
        M.add(sweep([lerp(p0, p1, t) for t in (0, 1)], rect(w0, .044, .008), 'stave', side=(math.cos(a), 0, -math.sin(a)), eb=.009, scale=lambda t: (lerp(1, w1 / w0, t), 1)), density=1.15 if abs(a - math.pi) < 1.8 else .85)
    M.add(lathe([(R0 - .02, 0), (0, .0)][::-1], 16, 'beam', None, (0, Y0 + .03, 0)), density=.4); M.add(lathe([(0, 0), (R0 - .02, .0)][::-1], 16, 'beam', None, (0, Y0 + .012, 0)), density=.3)
    M.add(lathe([(R0 - .02, .03), (R1 - .05, YW - Y0 + .04)][::-1], 22, 'stave', None, (0, Y0, 0)), density=.5)  # inside lining
    for y, w in ((.345, .05), (.60, .045), (.79, .045)):
        r_ = lerp(R0, R1, (y - Y0) / (Y1 - Y0)) + .006; n_ = 44; pr = [(-w / 2, 0), (-w / 2 + .004, .007), (w / 2 - .004, .007), (w / 2, 0)]; sl = (R1 - R0) / (Y1 - Y0)
        P_ = np.array([[((r_ + b_ + a_ * sl) * math.sin(t), y + a_, (r_ + b_ + a_ * sl) * math.cos(t)) for a_, b_ in pr] for t in np.arange(n_) / n_ * 2 * math.pi]); M.add(grid(P_[:, ::-1], 'brass', loop_u=False, loop_v=True, split=4), sharp=70)
        a = math.pi + .42; d = np.array([math.sin(a), 0, math.cos(a)]); M.add(box((.10, w * 1.15, .02), d * (r_ + .010) + [0, y, 0], 'brass', euler(0, math.degrees(a)), .005, 'x')); s_ = np.array([math.cos(a), 0, -math.sin(a)]); M.add(bolts([d * (r_ + .021) + [0, y, 0] + s_ * q for q in (-.03, .03)], d, .012, .008, 'brass'))
    # heavy timber runners with big scrolls
    X = .43; run = [(-1.15, .11), (-1.0, .092), (-.5, .086), (0, .086), (.45, .09), (.74, .13), (.96, .25), (1.09, .43), (1.09, .61), (.97, .70), (.85, .65), (.84, .55), (.91, .52)]; path = curve_adapt([(X, y, z) for z, y in run], 26, 1.4)
    M.sym(sweep(path, rect(.10, .125, .02), 'beam', side=(1, 0, 0), eb=.018, split=3, scale=lambda t: (1, 1 - .45 * smooth(.62, 1, t)))); T, S, U = frames(path, (1, 0, 0)); k = int(np.argmax(path[:, 1] > .5)); M.sym(sweep((path - U * .068)[:k], rect(.075, .016, .005), 'iron', side=(1, 0, 0), eb=.004, split=2))
    for z in (-.72, -.36, .36, .72):
        q = .53; M.add(sweep([(x, .195 + .012 * math.cos(x * 3), z) for x in np.linspace(-q, q, 3)], rect(.105, .10, .016), 'beam', side=(0, 0, 1), eb=.014)); M.sym(bolt((X, .247, z), (0, 1, 0), .022, .014, 'iron')); M.sym(box((.125, .10, .055), (X, .105, z), 'iron', None, .008), density=.8)
    # rear step and front duckboard
    for z0, zs in ((-1, (-1.02, -.905, -.79)), (1, (.72, .83))):
        for z in zs: M.add(box((.98 if z < 0 else .80, .035, .10), (0, .268, z), 'deck', euler(0, .6 * math.sin(z * 40)), .009, 'x'), density=1.1); M.add(bolts([(x, .287, z + d) for x in (-X, X) for d in (0,)], (0, 1, 0), .013, .006, 'iron'))
    M.sym(beam((.43, .235, -.72), (.43, .235, -1.09), rect(.06, .035, .008), 'beam'))
    # stove with chimney on the step, brass tap
    sx, sz = -.30, -.87; M.add(lathe([(0, 0), (.135, 0), (.14, .012), (.14, .05), (.128, .06), (.128, .30), (.14, .31), (.14, .335), (.10, .365), (.062, .375), (.058, .42)], 16, 'iron', None, (sx, .287, sz)), sharp=45, density=1.25)
    ch = curve([(sx, .68, sz), (sx, .95, sz), (sx, 1.30, sz)], 3); M.add(sweep(ch, circ(.055, 12), 'iron', caps=(False, False)), density=1.0)
    for y in (.72, .98, 1.24): M.add(lathe([(.056, -.016), (.066, -.010), (.066, .010), (.056, .016)], 12, 'brass', None, (sx, y, sz)))
    M.add(lathe([(.058, 1.285), (.050, 1.285), (.050, 1.20)], 12, 'iron', None, (sx, 0, sz)), density=.3); M.add(lathe([(.115, 0), (.118, .008), (.06, .055), (.012, .085), (0, .088)], 14, 'iron', None, (sx, 1.345, sz)), sharp=60); M.add(lathe([(0, .01), (.115, 0)][::1], 14, 'iron', None, (sx, 1.345, sz)), density=.3)
    for a in (0.5, 2.6, 4.7): d = np.array([math.sin(a), 0, math.cos(a)]) * .056; M.add(beam(np.array([sx, 1.27, sz]) + d, np.array([sx, 1.36, sz]) + d * 1.35, rect(.014, .005, .001), 'iron', eb=0))
    M.add(beam((sx, .80, sz + .05), (sx * .82, .80, -.60), circ(.016, 6), 'iron')); 
    M.add(plate([(-.075, -.055), (.075, -.055), (.075, .035), (.045, .075), (-.045, .075), (-.075, .035)], .022, 'iron', None, (sx, .46, sz - .125), .006), density=1.2)
    for k_ in (-.045, -.015, .015, .045): M.add(box((.012, .085, .012), (sx + k_, .455, sz - .142), 'iron', None, .003, 'y'))
    M.add(sweep(curve([(sx - .055, .535, sz - .135), (sx - .02, .54, sz - .165), (sx + .02, .54, sz - .165), (sx + .055, .535, sz - .135)], 5), circ(.007, 5), 'brass'))
    tz = -.605; M.add(lathe([(.05, 0), (.05, .01), (.026, .016), (.024, .09), (.032, .095), (.032, .135), (.02, .14), (0, .14)], 10, 'brass', align((0, 0, -1)), (.12, .47, tz + .01)), sharp=45, density=1.4); M.add(sweep(curve([(.12, .47, tz - .10), (.12, .46, tz - .15), (.12, .425, tz - .165), (.12, .39, tz - .165)], 6), circ(.018, 8), 'brass', eb=.003), density=1.3)
    M.add(lathe([(.012, 0), (.012, .055), (.02, .06), (0, .062)], 8, 'brass', None, (.12, .50, tz - .11))); M.add(sweep([(.075, .56, tz - .11), (.12, .565, tz - .11), (.165, .56, tz - .11)], rect(.018, .014, .005), 'brass', side=(0, 0, 1), eb=.004))
    # little bucket and ladle on the step
    M.add(lathe([(0, 0), (.095, 0), (.115, .17), (.105, .17), (.09, .03), (0, .03)], 12, 'deck', None, (.30, .287, -.90)), sharp=50, density=1.1)
    for y, r_ in ((.04, .1015), (.135, .1125)): M.add(lathe([(r_, -.011), (r_ + .004, -.009), (r_ + .004, .009), (r_ + .001, .011)], 12, 'brass', None, (.30, .287 + y, -.90)))
    M.add(sweep(curve([(.19, .45, -.90), (.20, .56, -.90), (.30, .605, -.90), (.40, .56, -.90), (.41, .45, -.90)], 9), circ(.007, 5), 'iron'))
    # floating yuzu
    for i, (x, z, r_) in enumerate(((-.36, .30, .052), (-.44, -.12, .046), (.40, -.28, .050), (.14, .47, .055), (.43, .10, .043), (-.02, -.49, .048), (-.24, -.42, .044))): M.add(ball(r_, 'yuzu', (x, YW + .012, z), 1 if i else 2, (1, .92, 1), noise=.05, seed=i), grp='float', sharp=180, weighted=False, density=1.2)
    for s, (p, sz_) in enumerate([((.30, Y1 + .012, .52), (.09, .03, .035)), ((-.56, Y1 + .012, -.18), (.03, .03, .09)), ((.36, .285, -1.02), (.12, .035, .05)), ((-.10, .285, -.98), (.12, .03, .07)), ((.05, .285, .80), (.20, .04, .08)), ((X, .16, -1.02), (.05, .04, .10)), ((-X, .16, -.12), (.05, .045, .14)), ((X, .16, .10), (.05, .045, .14)), ((-X, .165, .55), (.05, .04, .08)), ((sx, 1.40, sz), (.07, .035, .07)), ((.50, .245, .36), (.05, .03, .045))]): M.add(snow(p, sz_, s, sub=1))
    M.pivots['float'] = (0, YW, 0)
    M.extra_objs = lambda: [disc_obj('water', R1 - .045, YW, 0, 'water', 32, (0, .45, .8, 1)), mesh_obj('ember', [(sx - .06, .41, sz - .1365), (sx + .06, .41, sz - .1365), (sx + .06, .50, sz - .1365), (sx - .06, .50, sz - .1365)], [(1, 0, 3, 2)], [(0, 0), (1, 0), (1, 1), (0, 1)], 'ember')]
    M.empty('seat', 0, .43, -.16); M.empty('handL', .50, Y1 + .03, .30); M.empty('handR', -.50, Y1 + .03, .30)
    M.empty('runnerL', X, 0, -1.08); M.empty('runnerR', -X, 0, -1.08); M.empty('boosterL', .74, .50, -.18); M.empty('boosterR', -.74, .50, -.18); M.empty('chimney', sx, 1.45, sz); M.empty('steam', 0, YW, 0)
    return M

ALL = dict(classic=classic, bob=bob, ring=ring, skeleton=skeleton, log=log, tub=tub)

if __name__ == '__main__':
    a = sys.argv[1:]; ids = list(ALL) if not a or a[0] == 'all' else a[0].split(','); spp = int(a[a.index('--spp') + 1]) if '--spp' in a else 2
    for i in ids:
        reset(); RNG.seed(hash_ := sum(map(ord, i))); M = ALL[i]()
        if '--preview' in a or '--draft' in a:
            build(M, draft=True); S = SCRATCH + '/shots/'
            preview(S + i + '_a.png', res=(720, 480), spp=12); 
            if '--draft' not in a: preview(S + i + '_b.png', (0, 2.2, -5.2), (0, .5, 0), 60, res=(720, 480), spp=12)
        else: build(M, spp=spp, ss=int(a[a.index('--ss') + 1]) if '--ss' in a else 2, out=f'{OUT}/{i}.glb')

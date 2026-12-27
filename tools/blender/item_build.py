"""Builds the item models. Usage: python item_build.py <id|all> [--preview|--icon] [--spp N]"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import sled_lib as L
from sled_lib import *

OUT = ROOT + '/public/models/items'
OLIVE = (.075, .082, .026); YEL = (.80, .50, .03)

def decal_text(path, lines, color=(236, 196, 70), size=120, W=1024, H=256, stencil=True):
    from PIL import Image, ImageDraw, ImageFont
    im = Image.new('RGBA', (W, H), (*color, 0)); d = ImageDraw.Draw(im); f = ImageFont.truetype('/usr/share/fonts/truetype/freefont/FreeSansBold.ttf', size); n = len(lines)
    for i, t in enumerate(lines): d.text((W / 2, H * (i + .5) / n), t, font=f, fill=(*color, 255), anchor='mm')
    if stencil:  # thin vertical bridges like a cut stencil
        for x in range(40, W, 97): d.rectangle((x, 0, x + 7, H), fill=(*color, 0))
    im.save(path); return path

def common():
    m_steel('steel', 'Metal059C', .3, bright=1.15, polish=.95, rust=.12, ground=False, snow_=0, rough=(.25, .55))
    m_steel('dark', 'Metal046B', .3, bright=.75, polish=.75, rust=.12, ground=False, snow_=0, rough=(.3, .55))
    m_wood('walnut', 'Wood066', .32, (1.0, .80, .58), 2.1, 1.0, varnish=.75, wear=.55, snow_=0, vary=.1, raw=(.42, .25, .13)); m_brass(snow_=0)
    m_leather('strap', 'Leather033C', (1, .9, .8), 1.15, .3, snow_=0); m_rubber('rubber', snow_=0); m_rope(); m_lash()

def rpg():
    M = Model('rpg'); common(); H = 0.0
    dt = decal_text(BAKE + '/dec_rpg.png', ['CAPY-7   85 MM', 'KEEP CLEAR BEHIND'], size=92)
    g = G('olive'); x, y, z = g.xyz(); c = g.mix(0.0, OLIVE, OLIVE); col, a = g.decal(dt, g.mul(z, -1), y, -.42, .018, .30, .055); c = g.mix(g.mul(a, g.ramp(x, 0, .01)), c, col)
    paint_layers(g, c, chip=.62, rough=.42, snow_=0, under=(.36, .35, .33), primer=(.05, .05, .045), edge_d=.012, scratch=.55, tile=.4, sheen=.2, dirt=.8)
    g = G('warhead'); x, y, z = g.xyz(); zz = z; c = g.mix(0.0, (.055, .070, .020), (.055, .070, .020))
    b = lambda lo, hi: g.mul(g.ramp(zz, lo - .001, lo + .001), g.inv(g.ramp(zz, hi - .001, hi + .001)))
    c = g.mix(b(.945, .985), c, YEL); c = g.mix(b(1.075, 1.095), c, (.42, .02, .012))
    paint_layers(g, c, chip=.55, rough=.38, snow_=0, under=(.36, .35, .33), primer=(.05, .05, .045), edge_d=.012, scratch=.5, tile=.4, sheen=.2, dirt=.7)
    n = 16
    # launch tube, collars, rear chamber and blast cone
    M.add(zlathe([(.046, .60), (.058, .605), (.064, .61), (.064, .655), (.058, .66), (.050, .66), (.047, .60)], n, 'dark'), sharp=45)
    M.add(zlathe([(.055, -.60), (.055, .61)], n, 'olive', split=2), density=1.2)
    M.add(zlathe([(.055, -.62), (.066, -.60), (.080, -.545), (.082, -.47), (.070, -.40), (.056, -.36)], n, 'olive'), density=1.1)
    M.add(zlathe([(.045, -.74), (.118, -.905), (.124, -.915), (.134, -.910), (.136, -.895), (.128, -.880), (.062, -.70), (.056, -.60)], n, 'dark'), sharp=50, density=1.1)
    M.add(zlathe([(.02, -.60), (.046, -.74)], n, 'dark'), density=.4)
    for z in (-.60, -.36, .30): M.add(zlathe([(.057, z - .014), (.068, z - .010), (.068, z + .010), (.057, z + .014)], n, 'dark'), sharp=50)
    # wooden heat shield: two half shells with steel hoops
    M.add(zlathe([(.056, -.31), (.074, -.302), (.083, -.27), (.085, -.10), (.085, .10), (.081, .22), (.072, .252), (.056, .26)], n, 'walnut', split=2), density=1.3)
    for z in (-.235, -.02, .185): M.add(zlathe([(.083, z - .014), (.0895, z - .012), (.0895, z + .012), (.083, z + .014)], n, 'steel'), sharp=50); M.add(bolt((.089, 0, z), (1, 0, 0), .009, .006, 'steel')); M.add(box((.022, .018, .026), (0, -.095, z), 'steel', None, .004))
    # pistol grip, trigger, guard, rear support grip
    def grip(z, k=1.0):
        P = [(0, -.05, z), (0, -.10, z - .008), (0, -.17, z - .035), (0, -.225 * k, z - .060)]
        return sweep(curve(P, 6), rect(.040, .062, .015), 'walnut', side=(1, 0, 0), eb=.010, scale=lambda t: (1 + .10 * math.sin(t * 9), 1 + .10 * math.cos(t * 6)))
    M.add(box((.046, .036, .16), (0, -.068, .385), 'dark', None, .007)); M.add(grip(.36), density=1.2); M.add(grip(-.115, .95), density=1.1); M.add(box((.046, .03, .085), (0, -.094, -.112), 'dark', None, .006))
    M.add(sweep(curve([(0, -.082, .455), (0, -.135, .450), (0, -.150, .405), (0, -.138, .355)], 8), rect(.018, .006, .002), 'dark', side=(1, 0, 0))); M.add(sweep(curve([(0, -.084, .410), (0, -.112, .414), (0, -.128, .405)], 5), rect(.012, .010, .003), 'steel', side=(1, 0, 0)))
    M.add(plate([(-.012, 0), (.012, 0), (.020, .035), (.006, .040)], .014, 'dark', euler(0, 90), (0, -.062, .300), .003))
    # iron sights and a chunky optical sight on the left rail
    M.add(plate([(-.018, 0), (.018, 0), (.010, .072), (-.010, .072)], .010, 'dark', euler(0, 90), (0, .055, .50), .002)); M.add(zlathe([(.018, -.006), (.024, -.006), (.024, .006), (.018, .006)], 10, 'dark', (0, .142, .50)), sharp=50)
    M.add(plate([(-.016, 0), (.016, 0), (.016, .058), (-.016, .058)], .012, 'dark', None, (0, .080, .02), .003)); M.add(box((.034, .012, .012), (0, .142, .02), 'dark', None, .003))
    M.add(box((.020, .040, .13), (.090, .045, .06), 'dark', None, .005)); M.add(box((.030, .070, .040), (.103, .090, .06), 'dark', None, .006))
    S = (.108, .148, .06); M.add(zlathe([(.0, -.150), (.026, -.150), (.034, -.148), (.036, -.10), (.028, -.090), (.028, .055), (.040, .085), (.043, .150), (.036, .152), (.034, .128), (0, .126)], 14, 'olive', S), sharp=45, density=1.2)
    M.add(zlathe([(.0305, -.02), (.033, -.018), (.033, .018), (.0305, .02)], 12, 'dark', S), sharp=50); M.add(lathe([(.014, 0), (.014, .018), (0, .019)], 8, 'dark', None, (S[0], S[1] + .028, S[2]))); M.add(lathe([(.014, 0), (.014, .018), (0, .019)], 8, 'dark', align((1, 0, 0)), (S[0] + .028, S[1], S[2])))
    # sling
    sl = curve([(-.058, -.015, .56), (-.085, -.10, .50), (-.10, -.20, .28), (-.10, -.235, .0), (-.10, -.19, -.28), (-.088, -.09, -.46), (-.075, -.01, -.52)], 14); M.add(sweep(sl, rect(.030, .006, .002), 'strap', side=(0, .3, 1) if 0 else (-1, 0, 0)), density=.9)
    for p in ((-.060, -.008, .56), (-.080, -.005, -.52)): M.add(sweep([np.array(p) + [.0, -.020 * math.cos(a) - .012, .020 * math.sin(a)] for a in np.arange(8) / 8 * 6.283], circ(.004, 5), 'steel', closed=True))
    # warhead (loaded) + the parts that only the flying rocket shows
    w = [zlathe([(.030, .655), (.034, .70), (.036, .735), (.052, .765), (.083, .835), (.094, .885), (.096, .93), (.0985, .935), (.0985, .995), (.096, 1.0), (.088, 1.06), (.066, 1.13), (.042, 1.175), (.036, 1.18)], n, 'warhead'), zlathe([(.036, 1.178), (.036, 1.20), (.028, 1.205), (.025, 1.235), (.012, 1.255), (0, 1.258)], 10, 'steel'), zlathe([(.036, .728), (.043, .732), (.043, .748), (.036, .752)], 12, 'steel')]
    Z = moved(0, 0, -.72)
    for p in w: M.add(p, grp='loaded', density=1.3, also={'rocket': Z}, sharp=45)
    r_ = [zlathe([(.0, .15), (.030, .155), (.034, .175), (.030, .20), (.026, .205), (.026, .52), (.030, .53), (.030, .66)], 12, 'steel'), zlathe([(.012, .17), (.028, .148), (.026, .155)], 10, 'dark')]
    for p in r_: M.add(p, grp='tail', density=.9, also={'rocket': Z}, sharp=45)
    fin = plate([(0, 0), (.115, -.045), (.115, .012), (0, .115)], .007, 'olive', None, (0, 0, 0), .002)
    fin.V = np.stack([fin.V[:, 0] + .024, fin.V[:, 2], fin.V[:, 1] + .215], 1); fin.F = [f[::-1] for f in fin.F]; fin.UV = [q[::-1] for q in fin.UV]; fin.AUV = [q[::-1] for q in fin.AUV]
    fin.copies = [moved(R=euler(0, 0, a)) for a in (90, 180, 270)]; M.add(fin, grp='tail', also={'rocket': Z}, density=1.0)
    M.empty('muzzle', 0, 0, .66); M.empty('exhaust', 0, 0, -.92); M.empty('grip', 0, -.15, .33); M.empty('grip2', 0, -.15, -.13); M.empty('rocket_exhaust', 0, 0, .15 - .72); M.drop = ['tail']
    return M

def grenade():
    M = Model('grenade'); common(); R, CY = .098, .118
    g = G('body'); x, y, z = g.xyz(); u, v = g.uvw(); c = g.mix(0.0, (.070, .082, .022), (.070, .082, .022)); c = g.mix(g.mul(g.ramp(y, .2215, .2225), g.inv(g.ramp(y, .2375, .2385))), c, YEL)
    paint_layers(g, c, chip=.60, rough=.42, snow_=0, under=(.33, .32, .30), primer=(.045, .045, .04), edge_d=.010, scratch=.5, tile=.25, sheen=.2, dirt=1.1)
    # cast body: 5 rows x 8 columns of raised blocks
    rows, cols = 5, 8; rings = []
    def prof(t): a = lerp(-1.18, 1.16, t); return R * math.cos(a) ** .82 * 1.0 + .004, CY + math.sin(a) * R * 1.22
    for r in range(rows):
        for q, k in ((0, 0), (.16, 1), (.84, 1)): rings.append(((r + q) / rows, k))
    rings.append((1, 0)); P = []
    for t, k in rings:
        rr, yy = prof(t); ring = []
        for c_ in range(cols):
            for q, kk in ((0, 0), (.13, 1), (.5, 1), (.87, 1)):
                a = (c_ + q) / cols * 2 * math.pi; e = .0105 * (k * kk) - .002; ring.append(((rr + e) * math.sin(a), yy, (rr + e) * math.cos(a)))
        P.append(ring)
    M.add(grid(np.array(P), 'body', caps=(True, False)), sharp=75, density=1.2)
    t0 = prof(1); M.add(lathe([(t0[0] + .002, t0[1] - .002), (.048, .238), (.043, .243), (.043, .256)], 16, 'body'), sharp=60); M.add(lathe([(t0[0] - .002, prof(0)[1] + .001), (.030, prof(0)[1] - .004), (0, prof(0)[1] - .004)][::-1], 14, 'body'), density=.6)
    # fuse head
    M.add(lathe([(.040, .254), (.046, .258), (.046, .272), (.038, .276), (.036, .300), (.026, .304)], 12, 'steel'), sharp=45, density=1.3); M.add(box((.040, .040, .066), (0, .318, .002), 'steel', None, .007), density=1.3); M.add(beam((-.028, .322, .0), (.028, .322, .0), circ(.008, 8), 'dark', eb=.003))
    # spoon lever: hugs the body down the front (+z)
    lv = curve([(0, .343, -.022), (0, .346, .012), (0, .338, .048), (0, .305, .084), (0, .245, .110), (0, .170, .124), (0, .105, .122), (0, .065, .108), (0, .050, .102)], 15); lp = [(-.021, -.006), (.021, -.006), (.021, .001), (.016, .004), (-.016, .004), (-.021, .001)]
    M.add(sweep(lv, lp, 'steel', side=(1, 0, 0), eb=.002, scale=lambda t: (.85 + .25 * smooth(.2, .5, t) - .2 * smooth(.92, 1, t), 1)), density=1.4, sharp=60)
    # pull ring and pin
    M.add(beam((-.060, .322, -.012), (.036, .322, -.012), circ(.0045, 6), 'steel', eb=.001)); c0 = np.array([-.094, .300, -.014]); rg = [c0 + np.array([.040 * math.sin(a) * .86, .040 * math.cos(a), .016 * math.sin(a)]) for a in np.arange(18) / 18 * 6.283]
    M.add(sweep(rg, circ(.0058, 7), 'steel', closed=True), density=1.2)
    # beeper housing on the back of the fuse with the lamp socket
    M.add(box((.034, .030, .022), (0, .286, -.042), 'dark', None, .005)); M.add(lathe([(.0125, 0), (.0125, .006), (.010, .008), (.0088, .004)], 10, 'steel', align((0, .5, -1)), (0, .294, -.051)))
    ax = align((0, .5, -1)); 
    def led():
        pr = [(.0092, 0), (.0088, .006), (.0055, .0105), (0, .012)]; P_ = []; F_ = []; n = 10
        for r_, h in pr:
            for a in np.arange(n) / n * 2 * np.pi: P_.append(tuple(ax @ np.array([r_ * math.sin(a), h, r_ * math.cos(a)]) * 1.35 + [0, .295, -.054]))
        for i in range(3):
            for j in range(n): F_.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
        return mesh_obj('led', P_, F_, [(.5, .5)] * len(P_), 'led')
    M.extra_objs = lambda: [led()]; M.empty('led_point', 0, .30, -.066); return M

def boosters():
    M = Model('boosters'); common(); m_paint('red', (.60, .016, .012), chip=.55, rough=.2, snow_=0, edge_d=.012, scratch=.6); m_steel('shell', 'Metal049B', .5, bright=.80, polish=.7, rust=.05, ground=False, snow_=0, rough=(.22, .48)); R = .115
    g = G('haz'); x, y, z = g.xyz(); u, v = g.uvw(); s = g.ramp(g.math('SINE', g.mul(g.add(g.mul(g.math('ARCTAN2', x, y), .115), z), 95)), -.03, .03); c = g.mix(s, (.02, .02, .022), YEL); paint_layers(g, c, chip=.5, rough=.3, snow_=0, scratch=.6)
    M.add(zlathe([(R, -.36), (R, .33)], 18, 'shell', split=2), density=1.1); M.add(zlathe([(R + .004, .325), (R + .006, .335), (R + .003, .37), (R * .90, .45), (R * .66, .54), (R * .34, .60), (.018, .618), (0, .62)], 18, 'red'), sharp=60, density=1.2)
    for z in (-.345, .315): M.add(zlathe([(R, z - .016), (R + .010, z - .012), (R + .010, z + .012), (R, z + .016)], 18, 'dark'), sharp=50)
    M.add(zlathe([(R + .001, -.32), (R + .0015, -.315), (R + .0015, -.255), (R + .001, -.25)], 18, 'haz'), sharp=60)
    M.add(zlathe([(R - .004, -.36), (R * .80, -.395), (R * .55, -.415)][::-1], 18, 'dark')); M.add(zlathe([(.030, -.42), (.088, -.585), (.094, -.592), (.103, -.588), (.104, -.575), (.066, -.46), (.052, -.42), (.050, -.40)], 16, 'dark'), sharp=50, density=1.2); M.add(zlathe([(0, -.44), (.030, -.44)][::1], 10, 'dark'), density=.3)
    for z in (-.17, .17):
        a0 = [(math.sin(a) * (R + .006), math.cos(a) * (R + .006), z) for a in np.arange(18) / 18 * 6.283]; M.add(sweep(a0, rect(.052, .010, .003), 'strap', side=(0, 0, 1), closed=True), density=1.1)
        M.add(box((.012, .052, .070), (R + .014, .030, z), 'brass', euler(0, 0, 14), .004)); M.add(box((.010, .012, .056), (R + .022, .030, z), 'steel', euler(0, 0, 14), .003)); M.add(bolts([(0, R + .011, z - .014), (0, R + .011, z + .014)], (0, 1, 0), .007, .005, 'brass'))
    f = plate([(0, 0), (.095, -.05), (.10, .03), (0, .17)], .012, 'red', None, (0, 0, 0), .004); f.V = np.stack([f.V[:, 0] + R - .006, f.V[:, 2], f.V[:, 1] - .32], 1); f.F = [q[::-1] for q in f.F]; f.UV = [q[::-1] for q in f.UV]; f.AUV = [q[::-1] for q in f.AUV]
    f.xf(euler(0, 0, 90)); f.copies = [moved(R=euler(0, 0, a)) for a in (120, 240)]; M.add(f); M.add(bolts([(math.sin(a) * R, math.cos(a) * R, .28) for a in (.5, 1.5, 2.6, 3.7, 4.8, 5.8)][:1], (math.sin(.5), math.cos(.5), 0), .010, .006, 'steel'))
    M.empty('nozzle', 0, 0, -.59); return M

def hook_parts(Z=0.0):
    """Barbed harpoon head on a steel shaft with a rope ring. Tip at z=+.46, ring at z=-.42."""
    q = [zlathe([(.0, -.40), (.017, -.398), (.017, .22)], 9, 'steel'), zlathe([(.018, .20), (.032, .21), (.036, .235), (.030, .30), (.020, .40), (.006, .475), (0, .48)], 9, 'bright'), zlathe([(.017, -.18), (.024, -.175), (.024, -.12), (.017, -.115)], 9, 'brass')]
    b = plate([(0, .06), (.052, -.075), (.085, -.150), (.080, -.075), (.030, .13), (0, .19)], .016, 'bright', None, (0, 0, 0), .005); b.V = np.stack([b.V[:, 0] + .014, b.V[:, 2], b.V[:, 1] + .235], 1); b.F = [f[::-1] for f in b.F]; b.UV = [f[::-1] for f in b.UV]; b.AUV = [f[::-1] for f in b.AUV]
    b.copies = [moved(R=euler(0, 0, a)) for a in (90, 180, 270)]; q.append(b)
    q.append(sweep([(0, .036 * math.sin(a), -.425 + .036 * math.cos(a)) for a in np.arange(14) / 14 * 6.283], circ(.0085, 6), 'steel', closed=True)); q.append(coil((0, 0, -.33), (0, 0, 1), (.017, .017), .075, 4, 'lash', .008, 8))
    return q

def harpoon():
    M = Model('harpoon'); common(); m_steel('bright', 'Metal059C', .3, bright=1.7, polish=1.0, rust=.05, ground=False, snow_=0, rough=(.16, .4)); m_paint('blue', (.018, .10, .20), chip=.6, rough=.35, snow_=0, scratch=.6)
    M.add(zlathe([(.034, -.24), (.040, -.23), (.040, .44), (.050, .45), (.052, .50), (.046, .51), (.032, .51), (.030, .44)], 14, 'dark', split=1), sharp=45, density=1.1)
    for z in (-.10, .12, .34): M.add(zlathe([(.040, z - .016), (.048, z - .012), (.048, z + .012), (.040, z + .016)], 14, 'brass'), sharp=50)
    M.add(box((.075, .105, .24), (0, -.018, -.29), 'blue', None, .014)); M.add(zlathe([(.0, -.44), (.036, -.44), (.042, -.43), (.042, -.40)], 12, 'brass', (0, .01, 0)), sharp=50)
    # stock and grip
    st = curve([(0, -.03, -.38), (0, -.055, -.50), (0, -.085, -.63), (0, -.105, -.74)], 7); M.add(sweep(st, rect(.050, .085, .018), 'walnut', side=(1, 0, 0), eb=.010, scale=lambda t: (1, .85 + .75 * t * t)), density=1.1); M.add(box((.054, .152, .022), (0, -.108, -.752), 'rubber', euler(-10), .007))
    M.add(sweep(curve([(0, -.06, -.27), (0, -.12, -.285), (0, -.185, -.32)], 5), rect(.042, .060, .015), 'walnut', side=(1, 0, 0), eb=.010), density=1.2); M.add(sweep(curve([(0, -.068, -.150), (0, -.120, -.152), (0, -.135, -.20), (0, -.125, -.25)], 7), rect(.016, .006, .002), 'dark', side=(1, 0, 0))); M.add(sweep(curve([(0, -.066, -.205), (0, -.095, -.198), (0, -.112, -.205)], 4), rect(.010, .010, .003), 'steel', side=(1, 0, 0)))
    M.add(sweep(curve([(0, -.045, -.12), (0, -.056, .05), (0, -.050, .30), (0, -.038, .36)], 8), rect(.058, .052, .016), 'walnut', side=(1, 0, 0), eb=.012), density=1.1)
    # rope reel hanging under the barrel, crank on the left
    c0 = (0, -.155, .10); A = align((1, 0, 0)); M.add(lathe([(.0, -.052), (.088, -.052), (.093, -.048), (.093, -.040), (.060, -.038), (.060, .038), (.093, .040), (.093, .048), (.088, .052), (0, .052)], 16, 'blue', A, c0), sharp=45, density=1.0)
    M.add(lathe([(.060, -.037), (.082, -.030), (.078, -.018), (.084, -.006), (.079, .006), (.084, .018), (.078, .030), (.060, .037)], 16, 'lash', A, c0), sharp=80)
    for x in (-.060, .060): M.add(plate([(-.022, -.11), (.022, -.11), (.030, .035), (-.030, .035)], .010, 'dark', euler(0, 90), (x, -.055, .10), .003))
    M.add(beam((-.072, c0[1], c0[2]), (.10, c0[1], c0[2]), circ(.012, 8), 'steel')); M.add(plate([(-.012, -.01), (.012, -.01), (.010, .080), (-.010, .080)], .008, 'steel', euler(0, 90) @ euler(0, 0, 35), (.100, c0[1], c0[2]), .002)); hk = euler(0, 90) @ euler(0, 0, 35) @ np.array([0, .072, 0]) + np.array([.100, c0[1], c0[2]]); M.add(beam(hk, hk + [.055, 0, 0], circ(.014, 8), 'walnut', eb=.004))
    M.add(rope(curve([(0, -.085, .15), (0, -.10, .26), (0, -.075, .40), (.0, -.045, .52), (0, -.02, .56)], 12), .0095, 6)); M.add(sweep([(0, -.062 + .018 * math.cos(a), .43 + .018 * math.sin(a) * .3) for a in np.arange(8) / 8 * 6.283], circ(.005, 5), 'steel', closed=True))
    M.add(plate([(-.012, 0), (.012, 0), (.007, .042), (-.007, .042)], .008, 'dark', euler(0, 90), (0, .046, .42), .002)); M.add(box((.036, .024, .012), (0, .052, -.20), 'dark', None, .003))
    for p in hook_parts(): M.add(p, grp='hook', density=1.2, sharp=45)
    for p in M.parts:
        if p.grp == 'hook': p.also = {'loaded': moved(0, 0, .44)}
    M.empty('muzzle', 0, 0, .52); M.empty('grip', 0, -.13, -.29); M.empty('grip2', 0, -.07, .22); M.empty('hook_ring', 0, 0, -.45); return M

def yuzu():
    M = Model('yuzu'); common(); R = .16
    g = G('peel'); n1 = g.noise(5, 4); d = g.voro(85, feature='SMOOTH_F1'); d2 = g.noise(42, 3); x, y, z = g.xyz(); c = g.mix(n1, (.78, .37, .008), (.96, .62, .018)); c = g.mix(g.mul(g.ramp(y, .10, .165), .55), c, (.42, .42, .03)); c = g.mix(g.mul(g.ramp(d, .32, .08), .35), c, (.62, .30, .01)); c = g.mix(g.mul(g.ramp(g.noise(30, 5), .66, .72), .5), c, (.35, .22, .05)); c = grime(g, c, .5, (.25, .13, .01), .05)
    g.out(c, g.add(.30, g.mul(n1, .14)), 0.0, g.bump(g.add(g.ramp(d, .0, .45), g.mul(d2, 1.2)), .0075), bevel=0)
    rings = []
    for t in np.linspace(.02, 1, 13):
        a = t * math.pi; r_ = R * math.sin(a) ** .92; h = -R * .86 * math.cos(a)
        if t > .86: h -= .022 * smooth(.86, 1.0, t)
        rings.append([((r_ * (1 + .035 * math.sin(5 * q + 1) * math.sin(a) + .02 * math.sin(3 * q))) * math.sin(q), h, (r_ * (1 + .035 * math.sin(5 * q + 1) * math.sin(a) + .02 * math.sin(3 * q))) * math.cos(q)) for q in np.arange(20) / 20 * 6.283])
    M.add(grid(np.array(rings), 'peel', caps=(True, False)), sharp=180, weighted=False)
    g = G('leaf'); u, v = g.uvw(); a = g.n('ShaderNodeAttribute', attribute_name='rnd').outputs['Fac']; U = g.uv('atlasless') if 0 else None; x, y, z = g.xyz(); n1 = g.noise(20, 4); c = g.mix(n1, (.030, .115, .014), (.085, .22, .022)); g.out(c, .34, 0.0, g.bump(g.noise(45, 4), .004), bevel=0)
    g = G('stem'); n1 = g.noise(60, 4); g.out(g.mix(n1, (.09, .10, .03), (.24, .20, .08)), .7, 0.0, g.bump(n1, .004), bevel=0)
    M.add(sweep(curve([(0, .100, 0), (.004, .150, .003), (.018, .195, .008)], 5), circ(.0085, 6), 'stem', eb=.002, scale=lambda t: 1.5 - .7 * smooth(0, .4, t)))
    def leaf(L_, w, yaw, pitch):
        P_ = []; 
        for t in np.linspace(0, 1, 7):
            ww = w * math.sin(math.pi * min(1, t * .94 + .03)) ** .8; zc = t * L_; yc = .035 * math.sin(t * 2.6) - .05 * t * t; P_.append([(-ww, yc + .30 * ww, zc), (-ww * .5, yc + .09 * ww, zc), (0, yc - .004, zc), (ww * .5, yc + .09 * ww, zc), (ww, yc + .30 * ww, zc)])
        A_ = np.array(P_); top = grid(A_[:, ::-1], 'leaf', loop_u=False); bot = grid(A_ + [0, -.003, 0], 'leaf', loop_u=False); R_ = euler(pitch, yaw)
        return [q.xf(R_, (.004, .135, 0)).set(sharp=180, weighted=False) for q in (top, bot)]
    M.add(leaf(.22, .062, 65, -10)); M.add(leaf(.15, .046, -120, -22)); return M

def mate():
    M = Model('mate'); common(); m_steel('silver', 'Metal052C', .2, bright=1.9, polish=1.0, rust=0, ground=False, snow_=0, rough=(.12, .32)); m_leather('wrap', 'Leather033C', (1.0, .62, .42), 1.5, .25, snow_=0, wear=.6)
    g = G('gourd'); x, y, z = g.xyz(); u, v = g.uvw(); n1 = g.noise(14, 6, .65); n2 = g.noise(3.2, 3); c = g.mix(n1, (.20, .072, .018), (.42, .17, .042)); c = g.mix(g.mul(g.ramp(n2, .4, .7), .6), c, (.115, .036, .012)); ang = g.math('ARCTAN2', x, z)
    # burnt-in carving: a ring of mountains between two lines
    tri = g.math('PINGPONG', g.mul(ang, 5 / math.pi), 0.5); hh = g.add(.150, g.mul(tri, .062)); l1 = g.ramp(g.math('ABSOLUTE', g.sub(y, hh)), .0034, .0018); l2 = g.ramp(g.math('ABSOLUTE', g.sub(y, .143)), .0026, .0014); l3 = g.ramp(g.math('ABSOLUTE', g.sub(y, .194)), .0026, .0014); ln = g.max(l1, g.max(l2, l3)); c = g.mix(g.mul(ln, .9), c, (.018, .008, .004)); c = g.mix(g.mul(g.ramp(g.sub(hh, y), .0, .02), g.mul(g.ramp(y, .143, .145), .55)), c, (.06, .02, .008)); c = grime(g, c, .6)
    g.out(c, g.add(.24, g.mul(n1, .2)), 0.0, g.bump(g.sub(g.mul(n1, .3), ln), .004), bevel=0)
    n = 24; pr = [(.030, .012), (.062, .020), (.096, .050), (.113, .095), (.112, .140), (.096, .185), (.078, .220), (.074, .245)]; M.add(lathe(pr, n, 'gourd'), sharp=180, weighted=False, density=1.2)
    M.add(lathe([(.0735, .238), (.082, .240), (.085, .250), (.084, .285), (.080, .293), (.073, .293), (.069, .284), (.068, .255)], n, 'silver'), sharp=60, density=1.2); M.add(lathe([(.083, .262), (.0885, .266), (.083, .270)], n, 'silver'), sharp=40)
    # leather foot with stitches and silver feet
    M.add(lathe([(.050, .004), (.074, .012), (.103, .044), (.119, .090), (.119, .104), (.113, .106)], n, 'wrap'), sharp=60); M.add(lathe([(.0, .0), (.055, .0), (.060, .004), (.060, .012), (.052, .014)], n, 'silver'), sharp=50)
    for y_, r_ in ((.098, .1195),): M.add(sweep([(r_ * math.sin(a), y_, r_ * math.cos(a)) for a in np.arange(24) / 24 * 6.283], circ(.0045, 5), 'lash', closed=True))
    # yerba: a damp green heap
    g = G('yerba'); v1 = g.voro(120, feature='F1', out='Color'); vv = g.bw(v1); n1 = g.noise(150, 3); c = g.mix(vv, (.045, .085, .012), (.24, .30, .055)); c = g.mix(g.ramp(n1, .62, .7), c, (.42, .40, .18)); g.out(c, .75, 0.0, g.bump(g.add(vv, n1), .006), bevel=0)
    rr = [(.070, .262), (.055, .272), (.030, .280), (.0, .276)]; y_ = lathe(rr, 16, 'yerba'); y_.V[:, 1] += .010 * np.sin(y_.V[:, 0] * 30 + 1) + .02 * np.clip(-y_.V[:, 0], 0, 1) * 5 * .3; M.add(y_, sharp=180, weighted=False)
    # bombilla
    bp = curve([(.018, .255, .010), (.050, .335, .010), (.082, .415, .008), (.112, .462, .004), (.150, .486, .0), (.178, .490, -.002)], 14); M.add(sweep(bp, circ(.0088, 9), 'silver', eb=.0, scale=lambda t: (1.0 + .35 * smooth(.84, .92, t), 1.0 - .25 * smooth(.84, .95, t))), density=1.5)
    for i in (5, 6): q = bp[i]; d = nrm(bp[i + 1] - bp[i - 1]); M.add(lathe([(.009, -.006), (.0145, -.004), (.0145, .004), (.009, .006)], 10, 'brass', align(d), q + d * .006 * (1 if i == 6 else -1)), sharp=50, density=1.4)
    M.empty('steam', 0, .30, 0); M.empty('straw', *bp[-1]); return M

def horn():
    M = Model('horn'); common(); m_steel('silver', 'Metal052C', .2, bright=1.7, polish=1.0, rust=0, ground=False, snow_=0, rough=(.15, .36))
    P = curve([(-.36, .16, .0), (-.27, .055, .0), (-.13, -.02, .0), (.03, -.035, .0), (.19, .025, .0), (.32, .15, .0), (.385, .30, .0)], 22); seg = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); T_ = seg / seg[-1]; Lh = seg[-1]
    rad = lambda t: .020 + .088 * t ** 1.55
    g = G('hornm'); u, v = g.uvw(); at = g.n('ShaderNodeAttribute', attribute_name='aux'); x, y, z = g.xyz(); n1 = g.noise(7, 5, .6); st = g.noise(1, 5, .65, vec=g.comb(g.mul(u, 120), g.mul(v, 5))); tt = g.math('DIVIDE', v, Lh)
    c = g.mix(g.ramp(g.add(tt, g.mul(g.sub(n1, .5), .5)), .12, .85), (.030, .017, .010), (.60, .42, .23)); c = g.mix(g.mul(g.ramp(st, .35, .7), .5), c, g.mix(g.ramp(tt, .2, .7), (.10, .06, .035), (.86, .70, .46)))
    # carved bands: rings, zigzag and dots
    au = g.n('ShaderNodeUVMap', uv_map='src').outputs[0]
    def bandm(a, b): return g.mul(g.ramp(tt, a - .002, a + .002), g.inv(g.ramp(tt, b - .002, b + .002)))
    ln = 0.0
    for a in (.44, .475, .595, .63, .78, .81): ln = g.max(ln, bandm(a - .004, a + .004))
    zz = g.math('PINGPONG', g.mul(u, 24), .5); ln = g.max(ln, g.mul(bandm(.485, .585), g.ramp(g.math('ABSOLUTE', g.sub(g.math('DIVIDE', g.sub(tt, .485), .10), g.mul(zz, 2))), .16, .10)))
    dots = g.math('SQRT', g.add(g.pow(g.mul(g.sub(g.math('FRACT', g.mul(u, 30)), .5), 1.0), 2.0), g.pow(g.mul(g.sub(tt, .705), 22), 2.0))); ln = g.max(ln, g.ramp(dots, .32, .24)); c = g.mix(g.mul(ln, .92), c, (.022, .012, .007)); c = grime(g, c, .6)
    g.out(c, g.add(.26, g.mul(st, .22)), 0.0, g.bump(g.sub(g.mul(st, .18), ln), .006), bevel=0)
    tw = lambda t: 0; body = sweep(P, circ(1, 18), 'hornm', side=(0, 0, 1), caps=(False, False), scale=lambda t: (rad(t) * (1 + .02 * math.sin(t * 60) * (1 - t)), rad(t) * .94), split=2)
    for f, q in zip(body.F, body.UV):
        for k, vi in enumerate(f): i = vi // 18; j = vi % 18; jj = 18 if (j == 0 and any(o % 18 == 17 for o in f)) else j; q[k] = (jj / 18 * .42, seg[i])
    M.add(body, sharp=180, weighted=False, density=1.25)
    e = P[-1]; d = nrm(P[-1] - P[-2]); A = align(d, (0, 0, 1)); r1 = rad(1)
    M.add(lathe([(r1 * .985, -.045), (r1 * 1.05, -.043), (r1 * 1.07, -.010), (r1 * 1.13, .004), (r1 * 1.12, .014), (r1 * .98, .014), (r1 * .90, .0)], 18, 'silver', A, e), sharp=50, density=1.2); M.add(lathe([(r1 * .92, .002), (r1 * .70, -.14), (0, -.20)], 14, 'dark', A, e), density=.6)
    d0 = nrm(P[0] - P[1]); M.add(lathe([(.020, -.03), (.026, -.028), (.026, -.004), (.018, .004), (.016, .022), (.027, .040), (.029, .046), (.020, .046), (.010, .030), (0, .028)], 12, 'silver', align(d0, (0, 0, 1)), P[0]), sharp=45, density=1.4)
    for t in (.36, .885): i = int(np.argmin(abs(T_ - t))); dd = nrm(P[min(i + 1, 21)] - P[i - 1]); rr = rad(T_[i]); M.add(lathe([(rr * .97, -.022), (rr + .006, -.020), (rr + .006, .020), (rr * 1.0, .022)], 18, 'strap', align(dd, (0, 0, 1)), P[i]), sharp=50); M.add(sweep([P[i] + np.array([0, -(rr + .018), 0]) * 1.0 + np.array([.016 * math.sin(a), .016 * math.cos(a), 0]) for a in np.arange(10) / 10 * 6.283], circ(.0036, 5), 'silver', closed=True))
    i, j = int(np.argmin(abs(T_ - .36))), int(np.argmin(abs(T_ - .885))); a, b = P[i] + [0, -(rad(T_[i]) + .034), 0], P[j] + [0, -(rad(T_[j]) + .034), 0]; M.add(rope(curve([a, a + [.03, -.10, .03], lerp(a, b, .5) + [0, -.24, .04], b + [-.02, -.16, .03], b], 18), .0085, 6))
    M.empty('mouth', *P[0]); M.empty('bell', *P[-1]); return M

def hotspring():
    M = Model('hotspring'); m_snow(); W_ = 1.5
    g = G('rock'); t = g.tex('rock_face_03', .8, proj='BOX'); x, y, z = g.xyz(); n1 = g.noise(6, 5, .6); c = g.hsv(t['col'], .5, .7, 1.25); rr = g.math('SQRT', g.add(g.pow(x, 2.0), g.pow(z, 2.0)))
    wet = g.sat(g.add(g.mul(g.ramp(rr, 1.42, 1.25), 1.0), g.ramp(y, .07, .02))); ms = g.tex('Moss002', .4, proj='BOX'); mk = g.mul(g.ramp(g.add(g.mul(g.up(), .4), g.mul(g.sub(n1, .5), 1.8)), .34, .5), g.inv(g.mul(wet, .7))); c = g.mix(mk, c, g.mix(1.0, g.hsv(ms['col'], .49, 1, 1.5), (.85, .95, .6), 'MULTIPLY')); mn = g.mul(g.ramp(y, .10, .03), g.ramp(rr, 1.40, 1.30)); c = g.mix(g.mul(mn, .65), c, (.62, .34, .10)); c = g.mix(g.mul(wet, .5), c, (.03, .035, .035)); ro = g.mixf(wet, .85, .22); c, ro, me = snowcap(g, c, ro, 0.0, .62); g.out(c, ro, me, g.nmap(t['nor'], 0.0) if 0 else g.bump(t['h'], .05), bevel=.02)
    g = G('slush'); x, y, z = g.xyz(); rr = g.math('SQRT', g.add(g.pow(x, 2.0), g.pow(z, 2.0))); n1 = g.noise(9, 6, .65); n2 = g.noise(45, 4, .7); q = g.add(rr, g.mul(g.sub(n1, .5), .35)); c = g.mix(g.ramp(q, 1.28, 1.52), (.20, .46, .50), (.62, .80, .90)); c = g.mix(g.ramp(q, 1.50, 1.70), c, (.86, .91, .97)); c = g.mix(g.ramp(q, 1.34, 1.22), c, (.10, .20, .18)); g.out(c, g.mixf(g.ramp(q, 1.45, 1.70), .12, .8), 0.0, g.bump(g.add(n1, g.mul(n2, .3)), .05), bevel=0)
    rs = np.random.RandomState(4); n = 40; prof = [(1.10, -.02), (1.26, .012), (1.40, .035), (1.54, .040), (1.68, .024), (1.84, .002)]; rg = []
    for r_, h in prof: rg.append([(math.sin(a) * r_ * (1 + .05 * float(vnoise(np.array([math.sin(a) * 2, r_, math.cos(a) * 2 + 9.3]))) * (r_ > 1.3)), h + .014 * float(vnoise(np.array([math.sin(a) * 5, r_ * 3, math.cos(a) * 5]))) * (h > .01), math.cos(a) * r_ * (1 + .05 * float(vnoise(np.array([math.sin(a) * 2, r_, math.cos(a) * 2 + 9.3]))) * (r_ > 1.3))) for a in np.arange(n) / n * 6.283])
    M.add(grid(np.array(rg)[:, ::-1][::-1][:, ::-1] if 0 else np.array(rg)[::-1], 'slush', split=2), sharp=180, weighted=False, density=.55)
    a = .1; k = 0
    while a < 6.283 - .12:
        s = rs.uniform(.12, .215) * (1.15 if k % 4 == 0 else 1); r_ = 1.42 + rs.uniform(-.05, .06); da = s * 1.75 / r_
        p = ball(1, 'rock', sub=2, scale=(s * rs.uniform(.9, 1.15), s * rs.uniform(.55, .85), s * rs.uniform(.8, 1.0)), noise=.42, freq=1.15, seed=k + 3, flat=-.45, R=euler(rs.uniform(-8, 8), math.degrees(a) + rs.uniform(-30, 30), rs.uniform(-8, 8)), pos=(math.sin(a + da / 2) * r_, s * .20, math.cos(a + da / 2) * r_)); M.add(p, sharp=55, density=.8); a += da * rs.uniform(1.0, 1.22); k += 1
    for i in range(7): b = rs.uniform(0, 6.283); s = rs.uniform(.05, .09); r_ = rs.choice([1.18, 1.62]); M.add(ball(1, 'rock', sub=1, scale=(s, s * .7, s * .9), noise=.4, freq=1.3, seed=i + 40, flat=-.4, pos=(math.sin(b) * r_, .03, math.cos(b) * r_)), sharp=55)
    M.extra_objs = lambda: [disc_obj('water', 1.42, .030, 0, 'water', 40, (0, .35, .7, .9, 1))]; return M

ALL = dict(rpg=rpg, grenade=grenade, boosters=boosters, harpoon=harpoon, yuzu=yuzu, mate=mate, horn=horn, hotspring=hotspring)
SPEC = dict(rpg=(1024, 900), grenade=(512, 420), boosters=(512, 420), harpoon=(1024, 900), yuzu=(256, 160), mate=(512, 420), horn=(512, 360), hotspring=(1024, 700))
CAM = dict(rpg=((1.7, .75, 1.55), (0, .0, .12)), grenade=((.55, .52, -.75), (0, .17, 0)), boosters=((1.0, .6, -1.1), (0, 0, 0)), harpoon=((1.7, .5, 1.3), (0, -.04, .0)), yuzu=((.6, .45, .8), (0, .03, 0)), mate=((.45, .62, .85), (.02, .24, 0)), horn=((.5, .55, 1.7), (0, .05, 0)), hotspring=((2.6, 2.6, 3.6), (0, 0, 0)))

def crate():
    """Ice block: a bevelled cube with fracture facets split off its edges. Geometry only, the shader does the rest."""
    reset(); H = .65; bm = bmesh.new(); bmesh.ops.create_cube(bm, size=2 * H); rs = np.random.RandomState(11)
    for i in range(15):
        e = rs.choice([-1, 1], 3).astype(float); e[rs.randint(3)] = rs.uniform(-.75, .75) if i > 3 else rs.choice([-1, 1]); n = nrm(np.where(np.abs(e) >= 1, e, 0) + rs.randn(3) * .20); c = e * H; d = float(np.dot(c, n)) - rs.uniform(.035, .10 if i > 3 else .13)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * d, plane_no=n, clear_outer=True); b = [q for q in bm.edges if q.is_boundary]; bmesh.ops.contextual_create(bm, geom=b)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bmesh.ops.bevel(bm, geom=[q for q in bm.edges], offset=.030, segments=1, profile=.6, affect='EDGES', clamp_overlap=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.004); me = bpy.data.meshes.new('crate'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('crate_LOD0', me); bpy.context.collection.objects.link(o)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); w = o.modifiers.new('w', 'WEIGHTED_NORMAL'); w.keep_sharp = False; w.weight = 90; sel(o); bpy.ops.object.modifier_apply(modifier='w'); print('crate tris', tris(o)); export([o], OUT + '/crate.glb')

if __name__ == '__main__':
    a = sys.argv[1:]; ids = list(ALL) if not a or a[0] == 'all' else a[0].split(','); spp = int(a[a.index('--spp') + 1]) if '--spp' in a else 2
    for i in ids + (['crate'] if a and a[0] == 'all' else []):
        if i == 'crate': crate(); continue
        reset(); RNG.seed(sum(map(ord, i))); M = ALL[i]()
        if '--preview' in a: build(M, draft=True, ground=i in ('hotspring',)); c, t = CAM[i]; preview(SCRATCH + f'/shots/i_{i}.png', c, t, 60, res=(720, 480), spp=16)
        else: r, l1 = SPEC[i]; build(M, res=r, spp=spp, ss=int(a[a.index('--ss') + 1]) if '--ss' in a else 2, out=f'{OUT}/{i}.glb', lod1=l1, ao_scale=.55 if i != 'hotspring' else 1.2, ground=i in ('hotspring',))

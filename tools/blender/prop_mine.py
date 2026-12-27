"""Mine props: entrance, tunnel frame, rails, minecart, barrel, crate, lamp.   -> mine.glb
usage: python prop_mine.py <folder with the Poly Haven gltf downloads> <font.ttf> [only]"""
import sys
from prop_track import *
MOD = sys.argv[1]; FT = sys.argv[2]
import prop_track; prop_track.FT = FT
OLD = (.80, .62, .45); OLD2 = (.60, .46, .34)
GAUGE = 1.10; RAIL_H = .15; RAIL_TOP = .24

def frame_set(z, lod, r=.24, sag=0., snow=False, seed=0, W=7., H=5.):
    """One timber set: two leaning props and a cap log. Clear opening W x H."""
    g = Geo(); s6 = 9 if lod == 0 else 5
    for s in (-1, 1):
        g.add(tube([(s * (W / 2 + r + .25), -.5, z), (s * (W / 2 + r + .10), H * .5, z + .02 * s), (s * (W / 2 + r - .02), H + .06, z)], [r * 1.08, r, r * .96], s6, 'timber', OLD, caps=True, up=(0, 0, 1), wob=.06, endlayer='logend'))
        g.add(beam((s * (W / 2 + .14), H - 1.15, z), (s * (W / 2 - .95), H + .08, z), .22, .24, .025 if lod == 0 else 0, 'timber', OLD2))
    x = np.linspace(-W / 2 - .85, W / 2 + .85, 6 if lod == 0 else 3); g.add(tube(np.column_stack([x, H + r + .02 - sag * (1 - (x / (W / 2 + .85)) ** 2) * 0 + .03 * np.sin(x * 1.3 + seed), 0 * x + z]), r * 1.12, s6, 'timber', OLD, caps=True, wob=.05, endlayer='logend'))
    return g
def mine_frame(lod):
    """Tunnel support, clear opening 7 x 5 m, 0.6 m deep, with lagging boards that run on to the next frame."""
    reseed(60); g = frame_set(0, lod, .25); r = np.random.default_rng(60); L = 8.9
    # frames stand 8 m apart: the boards meet halfway, and a slim post with a cross pole covers the joints
    n = 9 if lod == 0 else 5
    for i in range(n):
        x = -3.95 + 7.9 * (i + .5) / n; g.add(box(7.9 / n * r.uniform(.86, .97), .07, L, .01 if lod == 0 else 0, 'timber', np.array(OLD2) * r.uniform(.62, 1.1), 2).move(x, 5.60 + r.uniform(-.015, .03), 0))
    n = 6 if lod == 0 else 3
    for s in (-1, 1):
        for i in range(n): g.add(box(.07, 3.0 / n * r.uniform(.88, .98), L, .01 if lod == 0 else 0, 'timber', np.array(OLD2) * r.uniform(.62, 1.1), 2).move(s * (4.02 + r.uniform(0, .035)), .16 + (i + .5) * 3.0 / n, 0))
        for i in range(2): g.add(box(.07, .34 * r.uniform(.8, 1.1), L, .01 if lod == 0 else 0, 'timber', np.array(OLD2) * r.uniform(.62, 1.1), 2).move(s * 4.03, 3.75 + i * .95, 0))
        g.add(tube([(s * 3.88, -.3, 4.), (s * 3.90, 2.6, 4.), (s * 3.88, 5.50, 4.)], .115, 7 if lod == 0 else 5, 'timber', np.array(OLD2) * r.uniform(.8, 1.0), vscale=1.2))
    g.add(tube([(-4.0, 5.47, 4.), (0, 5.45, 4.), (4.0, 5.47, 4.)], .105, 7 if lod == 0 else 5, 'timber', np.array(OLD2) * .9, vscale=1.2))
    if lod == 0:
        for s in (-1, 1):
            for y in (4.95, 5.25): g.add(tube([(s * 3.72 + .27 * math.sin(a), y, .27 * math.cos(a)) for a in np.linspace(0, 2 * np.pi, 9)], .028, 4, 'rope', (.8, .75, .7), vscale=2.4))
            g.add(box(.52, .10, .56, .01, 'rust').move(s * 3.72, 5.02, 0))
    return finish(g.set(snow=0), dist=1.6, ground=False)
def mine_entrance(lod):
    """Portal: 7 x 5 m opening framed in timber, set into a rock face about 17 m wide and 11 m high. Tunnel runs towards -Z, forward +Z looks out of the mine."""
    reseed(61); g = Geo().add(*[frame_set(z, lod, .27 if z > -1 else .23, seed=int(-z)) for z in ((.35, -1.9, -4.2) if lod == 0 else (.35, -3.))]); r = np.random.default_rng(61)
    # rock shell: arch-shaped grid around the opening, displaced; inner tube continues 5 m
    nu, nv = (41, 13) if lod == 0 else (19, 7); hi_u, hi_v = nu, nv; PG = np.zeros((nv, nu, 3)); 
    def ring(t, k): # t along the arch from the left foot over the top to the right foot; k outwards 0..1
        a = np.pi * (1 - t); ex = 1.5; cx, cy = math.copysign(abs(math.cos(a)) ** (1 / 1.6), math.cos(a)), abs(math.sin(a)) ** (1 / 1.6); ix, iy = cx * 4.15, cy * 5.75 - .3; ox, oy = cx * 9.8 * (1 + .12 * math.sin(t * 7)), cy * (11.2 + 1.6 * math.sin(t * 5 + 1)) - .8; return ix + (ox - ix) * k, iy + (oy - iy) * k
    for j in range(nv):
        for i in range(nu):
            t = i / (nu - 1); v = j / (nv - 1)
            if v < .28: q = v / .28; x, y = ring(t, 0); z = -5.4 + 5.6 * q; amp = .22
            else: q = (v - .28) / .72; x, y = ring(t, q ** .9); z = .2 + .9 * math.sin(min(1, q * 2.2) * np.pi / 2) - 5.2 * max(0, q - .45) ** 1.35 * 1.6; amp = .30 + 1.0 * min(1, q * 1.8)
            p = np.array([x, y, z]); f = p * np.array([.42, .55, .42]); n = np.array([float(noise3.fbm(f + 13.1, 4)), float(noise3.fbm(f + 57.3, 4)), float(noise3.fbm(f + 91.7, 4))]); st = round(y / .95 + .4 * float(noise3(p * .3))) * .95 - y; p = p + n * amp * [.8, .5, 1.]; p[1] += st * .30 * min(1, amp); PG[j, i] = p
    PG[:, 0, 1] = np.minimum(PG[:, 0, 1], -.8); PG[:, -1, 1] = np.minimum(PG[:, -1, 1], -.8); T = 1.; rk = grid(PG, 'cliff', angle=60 if lod == 0 else 180, uv=np.zeros((nv, nu, 2))); ce = rk.P - np.array([0, 2.5, -2]); 
    if np.einsum('ij,ij->i', rk.N[:], np.tile([0, .3, 1.], (len(rk.P), 1))).mean() < 0: rk = grid(PG, 'cliff', angle=60 if lod == 0 else 180, uv=np.zeros((nv, nu, 2)), flip=True)
    # dark plug at the far end is left to the game; the last ring just stays black-ish
    d = np.clip((rk.P[:, 2] + 5.6) / 5.2, .10, 1); rk.C[:, :3] *= d[:, None]; cap = snow_field([rk], .22, .42, .7, .55, target=900 if lod == 0 else 260, sink=.06, seed=5, minarea=.4, ymin=.6, jump=.6, noise=.5, nscale=.5); cap.P[:, 1] += .02
    bn = snow_slab(1.0, .5, 9.2, .30, 3, 7, 8 if lod == 0 else 4).ry(np.pi / 2).rx(.12).move(0, 6.30, .78); g.add(bn); brd = box(9.6, .08, 1.7, .01, 'plank', (.8, .62, .46), 0).rx(.42).move(0, 6.0, .95); g.add(brd); [g.add(beam((s * 4.2, 5.2, .4), (s * 4.2, 5.75, 1.6), .16, .16, .02 if lod == 0 else 0, 'timber', OLD2)) for s in (-1, 0, 1)]
    sg = box(3.3, .82, .10, .015, 'cedar', (.62, .45, .32), 0, jitter=.01).rz(-.045).move(.1, 4.70, .72); g.add(sg); 
    if lod == 0: t = text('MINE', .62, .07, .012, FT, 'paint', (1.45, 1.32, .95), 2, 1.1).rz(-.045).move(.08, 4.50, .77); g.add(t); [g.add(tube([(x, 5.1, .72), (x + .02, 5.45, .62)], .018, 4, 'rust')) for x in (-1.2, 1.4)]
    for s in (-1, 1): g.add(V.lantern(lod).scale(1.8).move(s * 3.05, 4.35, .85))
    for s, x, z in ((-1, -4.9, 1.7), (1, 5.2, 1.6)): g.add(barrel_g(lod).move(x, 0, z), snow_pillow(.52, .52, .14, s + 3, 6, 6).move(x, .92, z))
    bake_ao([g], [rk, cap], rays=22, dist=2.2, floor=.25); bake_ao([rk, cap], [g], rays=18, dist=3., floor=.35, ground=False); ic = icicles((-4.4, 5.72, 1.72), (4.4, 5.72, 1.72), 20 if lod == 0 else 10, .15, .9, .04, 5 if lod == 0 else 3, 77); return {'solid': g, 'rock': Geo().add(rk, cap), 'ice': ic}
def rail_profile():
    """Flat-bottom rail cross-section (x across, y up from the sleeper top), metres."""
    return np.array([(-.055, 0), (.055, 0), (.055, .014), (.012, .030), (.012, .105), (.032, .118), (.032, .15), (-.032, .15), (-.032, .118), (-.012, .105), (-.012, .030), (-.055, .014)])
def rail(lod):
    """3 m straight along Z. Sleepers every 0.6 m, rail top at y = 0.24, gauge 1.10 m between rail centres."""
    reseed(62); g = Geo(); L = 3.; r = np.random.default_rng(62); pr = rail_profile() if lod == 0 else np.array([(-.04, 0), (.04, 0), (.032, .15), (-.032, .15)])
    for s in (-1, 1):
        n = len(pr); c = (1.05, .95, .9)
        for i in range(n):
            a, b = pr[i], pr[(i + 1) % n]; 
            if a[1] < .001 and b[1] < .001: continue
            nn = nz(np.array([b[1] - a[1], -(b[0] - a[0]), 0.])); top = a[1] > .14 and b[1] > .14; x0 = s * GAUGE / 2; P = [[x0 + a[0], .09 + a[1], -L / 2], [x0 + b[0], .09 + b[1], -L / 2], [x0 + b[0], .09 + b[1], L / 2], [x0 + a[0], .09 + a[1], L / 2]]; q = Geo(P, [[0, 2, 1], [0, 3, 2]], np.tile(nn, (4, 1)), [[a[1] * 2, 0], [b[1] * 2, 0], [b[1] * 2, 1.5], [a[1] * 2, 1.5]], layer='metal' if top else 'rust', color=(.17, .165, .165) if top else c, flags=FLAG_METAL, snow=0 if top else .5); f = q.fn(); q.F = q.F if (f @ nn)[0] > 0 else q.F[:, ::-1]; g.add(q)
    for i in range(5):
        z = -L / 2 + .3 + i * .6; g.add(box(1.9 + r.uniform(-.1, .1), .13, .22, .02 if lod == 0 else 0, 'timber', np.array(OLD2) * r.uniform(.8, 1.2), 0, jitter=.01 if lod == 0 else 0).ry(r.uniform(-.03, .03)).move(r.uniform(-.03, .03), .03, z))
        if lod == 0: [g.add(box(.17, .02, .15, 0, 'rust').move(s * GAUGE / 2, .10, z), box(.035, .035, .05, 0, 'rust').move(s * GAUGE / 2 + e * .07, .12, z)) for s in (-1, 1) for e in (-1, 1)]
    # bed of crushed rock: the sleepers lie in it, only their tops look out. No snow falls down here
    X = [-1.75, -1.35, -1.12, -.8, -.4, 0, .4, .8, 1.12, 1.35, 1.75] if lod == 0 else [-1.7, -1.12, 0, 1.12, 1.7]; nz_ = 16 if lod == 0 else 2; B = np.zeros((nz_, len(X), 3))
    for j in range(nz_):
        for i, x in enumerate(X):
            e = min(1, max(0, (1.75 - abs(x)) / .6)); z = -L / 2 + L * j / (nz_ - 1); k = 0 if j in (0, nz_ - 1) else 1; B[j, i] = (x, -.16 + .215 * e + k * e * r.uniform(-.022, .022), z)
    bed = grid(B, 'rock', (.50, .40, .33), snow=0, flip=True); bed = bed if bed.fn()[:, 1].mean() > 0 else grid(B, 'rock', (.50, .40, .33), snow=0); g.add(bed)
    return finish(g.set(snow=0), dist=.5)
def minecart(lod):
    """Ore cart on the rails: wheels sit on y = 0.24 (rail top) so it can share the origin of rail_segment. 1.5 m long."""
    reseed(63); g = Geo(); T = RAIL_TOP; st = (.95, .85, .8); y0, y1 = T + .42, T + 1.18; b, t = (.36, .58), (.56, .84); 
    def quad(p): g.add(grid(np.array(p), 'rust', st, uv=np.array([[[0, 0], [.7, 0]], [[0, .45], [.7, .45]]]), flags=FLAG_METAL))
    for sx, sz in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        for inn in (0, 1):
            o = -.035 * inn; 
            if sz: p = [[[-(t[0] + o), y1, sz * (t[1] + o)], [(t[0] + o), y1, sz * (t[1] + o)]], [[-(b[0] + o), y0 + .03 * inn, sz * (b[1] + o)], [(b[0] + o), y0 + .03 * inn, sz * (b[1] + o)]]]
            else: p = [[[sx * (t[0] + o), y1, -(t[1] + o)], [sx * (t[0] + o), y1, (t[1] + o)]], [[sx * (b[0] + o), y0 + .03 * inn, -(b[1] + o)], [sx * (b[0] + o), y0 + .03 * inn, (b[1] + o)]]]
            p = np.array(p); q = grid(p, 'rust', st, uv=np.array([[[0, 0], [.7, 0]], [[0, .45], [.7, .45]]]), flags=FLAG_METAL); want = np.array([sx, 0, sz]) * (-1 if inn else 1); g.add(q if (q.N.mean(0) @ want) > 0 else grid(p, 'rust', st, uv=np.array([[[0, 0], [.7, 0]], [[0, .45], [.7, .45]]]), flags=FLAG_METAL, flip=True))
    rim = [(-t[0], y1, -t[1]), (t[0], y1, -t[1]), (t[0], y1, t[1]), (-t[0], y1, t[1])]
    for i in range(4): g.add(beam(rim[i], rim[(i + 1) % 4], .07, .06, .015 if lod == 0 else 0, 'rust', (.8, .75, .72), ext=.03, flags=FLAG_METAL))
    for sz in (-.36, .36):
        for sx in (-1, 1): g.add(beam((sx * (b[0] + .02), y0, sz), (sx * (t[0] + .02), y1, sz), .07, .025, 0, 'rust', (.7, .65, .62), up=(0, 0, 1), flags=FLAG_METAL))
    g.add(box(.7, .10, 1.42, .02 if lod == 0 else 0, 'timber', OLD, 2).move(0, y0 - .06, 0)); [g.add(box(.09, .16, 1.5, .02 if lod == 0 else 0, 'rust', (.75, .7, .68), 2, flags=FLAG_METAL).move(s * .40, y0 - .15, 0)) for s in (-1, 1)]
    for z in (-.42, .42):
        g.add(tube([(-.62, T + .19, z), (.62, T + .19, z)], .035, 6 if lod == 0 else 4, 'rust', flags=FLAG_METAL))
        for s in (-1, 1): w = lathe([(0, -.045), (.19, -.045), (.19, .02), (.235, .025), (.235, .045), (0, .045)], 16 if lod == 0 else 8, 'rust', (.7, .68, .68), angle=30, flags=FLAG_METAL).rz(np.pi / 2 * s).move(s * (GAUGE / 2 - .015), T + .19, z); g.add(w)
    for sz in (-1, 1): g.add(tube([(0, y0 - .12, sz * .72), (0, y0 - .12, sz * .86)], .05, 6 if lod == 0 else 4, 'rust', flags=FLAG_METAL, caps=True))
    # snow and a few ore lumps inside
    s = snow_pillow(.98, 1.52, .24, 4, 8, 8).move(0, y1 - .16, 0); g.add(s); r = np.random.default_rng(2)
    for i in range(6 if lod == 0 else 3): o = lathe([(0, -.5), (.40, -.35), (.5, 0), (.36, .34), (0, .5)], 6, 'rock', (.75, .75, .8) if i % 3 else (2, 1.25, .35), angle=50); o.P += noise3(o.P * 3 + i * 9)[:, None] * .22; o.smooth(40); g.add(o.scale(r.uniform(.2, .34)).ry(i).move(r.uniform(-.3, .3), y1 + .03, r.uniform(-.55, .55)))
    return finish(g, dist=.9)
def barrel(lod):
    reseed(64); g = barrel_g(lod, .34, .95).add(snow_pillow(.54, .54, .16, 3, 7, 7).move(0, .925, 0), mound(.56, .54, .12, 4, 10 if lod == 0 else 6, 3 if lod == 0 else 2)); return finish(g, dist=.6)
def crate(lod):
    reseed(65); g = Geo(); S = .92; r = np.random.default_rng(65); 
    if lod == 0:
        for f in range(4):
            for i in range(4): g.add(box(S - .06, S / 4 - .012, .035, .008, 'plank', np.array((1.35, 1.1, .85)) * r.uniform(.8, 1.15), 0).move(0, S / 8 + i * S / 4, S / 2 - .04).ry(f * np.pi / 2))
            g.add(box(.11, S, .05, .012, 'timber', (1.15, .92, .7), 1).move(-S / 2 + .055, S / 2, S / 2).ry(f * np.pi / 2), box(S - .1, .11, .05, .012, 'timber', (1.15, .92, .7), 0).move(0.0, .055, S / 2).ry(f * np.pi / 2), box(S - .1, .11, .05, .012, 'timber', (1.15, .92, .7), 0).move(0., S - .055, S / 2).ry(f * np.pi / 2)); g.add(beam((-S / 2 + .12, .12, S / 2 - .005), (S / 2 - .06, S - .12, S / 2 - .005), .10, .04, .01, 'timber', (1.1, .88, .66), up=(0, 0, 1)).ry(f * np.pi / 2))
        g.add(box(S, .04, S, .01, 'plank', (1.3, 1.05, .82), 0).move(0, S - .01, 0))
    else: g.add(box(S + .04, S, S + .04, 0, 'plank', (1.2, .98, .76), 0).move(0, S / 2, 0))
    g.add(snow_pillow(S + .03, S + .03, .17, 6, 9 if lod == 0 else 6, 9 if lod == 0 else 6).move(0, S + .005, 0), mound(.80, .80, .13, 5, 12 if lod == 0 else 6, 3 if lod == 0 else 2)); return finish(g, dist=.7)
def mine_lamp(lod):
    """Hanging tunnel lamp. Origin at the ceiling hook, bulb about 0.8 m below."""
    reseed(66); g = Geo(); g.add(tube([(0, .05, 0), (0, -.45, 0)], .012, 4, 'rust', flags=FLAG_SWING)); g.add(lathe([(.03, -.45), (.05, -.50), (.07, -.56), (.24, -.66), (.25, -.68), (.225, -.675), (.05, -.60)], 12 if lod == 0 else 7, 'metal', (.10, .22, .17), flags=FLAG_METAL + FLAG_SWING, angle=35)); b = lathe([(0, -.90), (.05, -.88), (.085, -.80), (.075, -.70), (.045, -.62)], 9 if lod == 0 else 5, 'glow', (1.6, 1.0, .5), snow=0, emit=255, flags=FLAG_SWING); b.UV[:] = [.25, .16]; g.add(b)
    if lod == 0:
        for i in range(4): a = i * np.pi / 2; g.add(tube([(.085 * math.sin(a), -.66, .085 * math.cos(a)), (.11 * math.sin(a), -.80, .11 * math.cos(a)), (.05 * math.sin(a), -.93, .05 * math.cos(a)), (0, -.945, 0)], .007, 3, 'rust', flags=FLAG_SWING))
        g.add(tube([(.108 * math.sin(a), -.80, .108 * math.cos(a)) for a in np.linspace(0, 2 * np.pi, 9)], .007, 3, 'rust', flags=FLAG_SWING))
    g.D[:, 2] = np.clip(-g.P[:, 1] * 120, 0, 255); return {'solid': g.set(snow=0)}
if __name__ == '__main__':
    only = sys.argv[3].split(',') if len(sys.argv) > 3 else None
    S = dict(mine_entrance=mine_entrance, mine_frame=mine_frame, rail_segment=rail, minecart=minecart, barrel=barrel, crate_wood=crate, mine_lamp=mine_lamp)
    X = dict(mine_entrance=dict(opening=[7, 5], cull=1000), mine_frame=dict(opening=[7, 5], spacing=3, cull=160), rail_segment=dict(length=3, gauge=GAUGE, railTop=RAIL_TOP, sleeper=dict(spacing=.6, width=1.9, height=.13, depth=.22, y=.03), profile=(rail_profile() + [0, .09]).round(4).tolist(), cull=170), minecart=dict(railTop=RAIL_TOP, cull=220), mine_lamp=dict(light=[0, -.8, 0], cull=200), barrel=dict(cull=170), crate_wood=dict(cull=170)); pr = {}
    for k, f in S.items():
        if only and k not in only: continue
        pr[k] = dict(lods=[f(0), f(1)], extra=X.get(k)); print(k, flush=True)
    pack(pr, f'{OUT_MODELS}/mine{"_test" if only else ""}.glb')

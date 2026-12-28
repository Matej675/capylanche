"""Builds the yeti: python yeti.py <repo root>. Sculpted as distance fields, meshed with surface nets, reduced in Blender,
dressed in curved fur locks. Output: public/models/yeti/{yeti.glb,fur.webp}. Units metres, +Z forward, +X = its left."""
import sys, os
import numpy as np, bpy
from scipy.spatial import cKDTree
from PIL import Image, ImageDraw, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from capy_glb import Glb

ROOT = sys.argv[1] if len(sys.argv) > 1 else '.'
OUT = os.path.join(ROOT, 'public/models/yeti'); os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(11)
A = lambda *v: np.array(v, float)
mir = lambda p: A(-p[0], p[1], p[2])

# ---------------------------------------------------------------- skeleton
HC, HS = A(0, 4.00, .58), 1.28                      # centre and size of the head
hp = lambda x, y, z: HC + HS * A(x, y, z)
J = dict(hips=A(0, 1.62, -.02), spine=A(0, 2.05, .0), chest=A(0, 2.65, .02), neck=A(0, 3.45, .18), head=A(0, 3.80, .36), jaw=hp(0, -.16, .0),
         upperL=A(1.02, 3.36, .04), foreL=A(1.62, 2.42, -.04), handL=A(1.98, 1.42, .22), thighL=A(.46, 1.50, .02), shinL=A(.58, .86, .16), footL=A(.58, .26, -.02))
D = J['handL'] - J['foreL']; D /= np.linalg.norm(D)           # finger direction
W = A(0, 0, 1) - D * D[2]; W /= np.linalg.norm(W)               # across the palm, thumb side
N = np.cross(W, D); N *= np.sign(-N[0])                         # out of the palm, towards the thigh
hl = lambda d, w, n: J['handL'] + D * d + W * w + N * n
J['fingL'] = hl(.40, 0, 0); J['tipL'] = hl(.62, 0, .02); J['thumbL'] = hl(.14, .17, .03)
PAR = dict(hips=None, spine='hips', chest='spine', neck='chest', head='neck', jaw='head', upperL='chest', foreL='upperL', handL='foreL', fingL='handL', tipL='fingL', thumbL='handL', thighL='hips', shinL='thighL', footL='shinL')
R = lambda n: n[:-1] + 'R' if n and n.endswith('L') else n
for n in [k for k in J if k.endswith('L')]: J[R(n)] = mir(J[n]); PAR[R(n)] = R(PAR[n])
ORDER = ['hips', 'spine', 'chest', 'neck', 'head', 'jaw'] + [b + s for s in 'LR' for b in ('upper', 'fore', 'hand', 'fing', 'tip', 'thumb', 'thigh', 'shin', 'foot')]
BI = {n: i for i, n in enumerate(ORDER)}

# ---------------------------------------------------------------- distance fields
def ell(c, r, rot=None):
    c, r = np.array(c, float), np.array(r, float)
    def f(p):
        q = p - c
        if rot is not None: q = q @ rot
        k0 = np.linalg.norm(q / r, axis=1); k1 = np.linalg.norm(q / r ** 2, axis=1); return k0 * (k0 - 1) / np.maximum(k1, 1e-9)
    return f
def cap(a, b, ra, rb=None):
    a, b = np.array(a, float), np.array(b, float); rb = ra if rb is None else rb; ab = b - a; L = max(ab @ ab, 1e-9)
    def f(p):
        t = np.clip((p - a) @ ab / L, 0, 1); return np.linalg.norm(p - a - t[:, None] * ab, axis=1) - (ra + (rb - ra) * t)
    return f
def smin(a, b, k): h = np.clip(k - np.abs(a - b), 0, None) / k; return np.minimum(a, b) - h * h * k * .25
def smax(a, b, k): return -smin(-a, -b, k)

class Part:
    def __init__(s): s.ops = []
    def add(s, f, bone, k=.08): s.ops.append((1, f, bone, k)); return s
    def cut(s, f, k=.03): s.ops.append((-1, f, None, k)); return s
    def __call__(s, p):
        d = None
        for sg, f, _, k in s.ops:
            v = f(p); d = v if d is None else smin(d, v, k) if sg > 0 else smax(d, -v, k)
        return d
    def weights(s, p, soft):
        w = np.zeros((len(p), len(ORDER))); best = {}
        for sg, f, b, _ in s.ops:
            if sg > 0: best[b] = np.minimum(best[b], f(p)) if b in best else f(p)
        m = np.min(list(best.values()), 0)
        for b, v in best.items(): w[:, BI[b]] = np.exp(-((v - m) / soft) ** 1.5)
        return w / w.sum(1, keepdims=True)

def grad(f, p, e=.004):
    g = np.stack([f(p + e * np.eye(3)[i]) - f(p - e * np.eye(3)[i]) for i in range(3)], 1); return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)

def nets(f, lo, hi, h):
    lo = np.array(lo, float); n = np.ceil((np.array(hi) - lo) / h).astype(int) + 1
    P = np.stack(np.meshgrid(*[lo[i] + h * np.arange(n[i]) for i in range(3)], indexing='ij'), -1).reshape(-1, 3)
    V = np.concatenate([f(c) for c in np.array_split(P, max(1, len(P) // 200000))]).reshape(n); S = V < 0
    c = [np.s_[a:n[0] - 1 + a, b:n[1] - 1 + b, d:n[2] - 1 + d] for a in (0, 1) for b in (0, 1) for d in (0, 1)]
    cnt = sum(S[k].astype(int) for k in c); act = (cnt > 0) & (cnt < 8); idx = -np.ones(act.shape, int); idx[act] = np.arange(act.sum())
    pos = np.zeros((act.sum(), 3)); num = np.zeros(act.sum()); off = [A(a, b, d) for a in (0, 1) for b in (0, 1) for d in (0, 1)]
    for i in range(8):
        for j in range(i + 1, 8):
            if np.abs(off[i] - off[j]).sum() != 1: continue
            a, b = V[c[i]][act], V[c[j]][act]; m = (a < 0) != (b < 0); t = np.where(m, a / np.where(m, a - b, 1), 0)
            pos += m[:, None] * (off[i] + t[:, None] * (off[j] - off[i])); num += m
    pos = lo + h * (np.argwhere(act) + pos / num[:, None]); quads = []
    for ax in range(3):
        u, v = (ax + 1) % 3, (ax + 2) % 3; sl = [slice(1, -1)] * 3; sl[ax] = slice(0, -1); s2 = list(sl); s2[ax] = slice(1, None)
        a, b = S[tuple(sl)], S[tuple(s2)]; e = np.argwhere(a != b); base = e.copy(); base[:, u] += 1; base[:, v] += 1; ins = a[a != b]
        def cell(du, dv): q = base.copy(); q[:, u] -= du; q[:, v] -= dv; return idx[tuple(q.T)]
        q = np.stack([cell(1, 1), cell(0, 1), cell(0, 0), cell(1, 0)], 1); q[~ins] = q[~ins][:, ::-1]; quads.append(q)
    q = np.concatenate(quads)
    for _ in range(3): pos -= grad(f, pos) * f(pos)[:, None] * .8
    return pos, np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])

def reduce(v, t, target):
    if len(t) <= target: return v, t
    me = bpy.data.meshes.new('m'); me.from_pydata(v.tolist(), [], t.tolist()); o = bpy.data.objects.new('m', me); bpy.context.collection.objects.link(o)
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = target / len(t); m.use_collapse_triangulate = True
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); e.calc_loop_triangles()
    vv = np.empty(len(e.vertices) * 3); e.vertices.foreach_get('co', vv); tt = np.empty(len(e.loop_triangles) * 3, int); e.loop_triangles.foreach_get('vertices', tt)
    bpy.data.objects.remove(o); return vv.reshape(-1, 3), tt.reshape(-1, 3)

lin = lambda h: np.array([((c / 255 + .055) / 1.055) ** 2.4 if c / 255 > .04045 else c / 255 / 12.92 for c in bytes.fromhex(h)])
def noise(p, s, seed=0):
    r = np.random.default_rng(seed); o = np.zeros(len(p))
    for i in range(6): k = r.normal(size=3); k *= s * (1 + .5 * i) / np.linalg.norm(k); o += np.sin(p @ k + r.uniform(0, 6.28)) / (1 + .35 * i)
    return o / 3
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

# ---------------------------------------------------------------- body
body = Part()
body.add(ell((0, 1.62, .0), (.74, .48, .56)), 'hips').add(ell((0, 2.12, .14), (.86, .66, .72)), 'spine', .35)
body.add(ell((0, 2.98, .04), (1.12, .74, .74)), 'chest', .35).add(ell((0, 3.40, -.12), (.92, .44, .56)), 'chest', .25)
body.add(cap((.40, 2.95, .52), (.52, 3.05, .46), .34), 'chest', .2).add(cap((-.40, 2.95, .52), (-.52, 3.05, .46), .34), 'chest', .2)
body.add(cap(J['neck'] + A(0, .0, -.05), J['head'] + A(0, .02, -.05), .46, .42), 'neck', .3)
for m in (lambda p: p, mir):
    s = 'L' if m is not mir else 'R'
    body.add(ell(m(J['upperL'] + A(.03, .04, 0)), (.46, .50, .46)), 'upper' + s, .22).add(cap(m(J['upperL']), m(J['foreL']), .36, .27), 'upper' + s, .15)
    body.add(cap(m(J['foreL']), m(J['handL'] - D * .02), .30, .19), 'fore' + s, .12).add(ell(m(J['foreL'] + (J['handL'] - J['foreL']) * .3), (.33, .40, .33)), 'fore' + s, .15)
    body.add(cap(m(J['thighL']), m(J['shinL']), .46, .33), 'thigh' + s, .2).add(cap(m(J['shinL']), m(J['footL'] + A(0, .02, .02)), .32, .25), 'shin' + s, .15)

# ---------------------------------------------------------------- head
def H(c, r): return ell(hp(*c), A(*r) * HS)
def HCp(a, b, ra, rb=None): return cap(hp(*a), hp(*b), ra * HS, None if rb is None else rb * HS)
head = Part()
k = HS * .06
head.add(H((0, .12, -.08), (.37, .40, .40)), 'head').add(H((0, .36, -.10), (.19, .22, .28)), 'head', .2).add(H((0, -.12, .02), (.36, .26, .32)), 'head', .2)
for x in (-1, 1):
    head.add(H((x * .225, -.045, .20), (.13, .11, .13)), 'head', k * 1.6)
head.add(HCp((0, .10, .30), (0, -.05, .36), .075, .06), 'head', k)
head.add(H((0, -.185, .245), (.245, .125, .215)), 'head', k * 1.4)
for x in (-1, 1): head.cut(H((x * .135, .025, .405), (.080, .066, .075)), .05)
for x in (-1, 1):
    head.add(HCp((x * .27, .105, .22), (x * .16, .125, .325), .052, .058), 'head', k).add(HCp((x * .16, .125, .325), (x * .035, .075, .375), .058, .050), 'head', k * .7)
EYE = hp(.135, .028, .315); ER = .064 * HS
def lid(x, up):
    c = A(x * EYE[0], EYE[1], EYE[2]); sph = ell(c, [ER * 1.17] * 3); n = A(x * -.20, 1, .10 if up else -.05); n /= np.linalg.norm(n)
    return lambda p: smax(sph(p), (-(p - c) @ n + ER * .10) if up else ((p - c) @ n + ER * .52), .010)
for x in (-1, 1):
    head.add(lid(x, True), 'head', .018).add(lid(x, False), 'head', .018)
    head.add(H((x * .140, -.052, .325), (.068, .022, .040)), 'head', .03)                     # tired bags
    head.cut(HCp((x * .075, -.085, .385), (x * .215, -.100, .335), .010), .035)
head.add(HCp((0, .02, .37), (0, -.07, .435), .050, .062), 'head', k * .8).add(H((0, -.085, .445), (.088, .058, .062)), 'head', .05)
for x in (-1, 1): head.add(H((x * .082, -.098, .415), (.050, .042, .052)), 'head', .035)
for x in (-1, 1): head.cut(H((x * .046, -.115, .490), (.026, .020, .034)), .02)
head.cut(HCp((0, -.150, .475), (0, -.205, .478), .012), .03)
for x in (-1, 1): head.cut(HCp((x * .118, -.10, .41), (x * .215, -.245, .30), .012), .05).cut(HCp((x * .035, .17, .345), (x * .020, .105, .385), .010), .03)
head.add(HCp((-.13, -.262, .385), (.13, -.262, .385), .034), 'head', .05).add(HCp((0, -.245, .43), (.15, -.268, .375), .032), 'head', .04).add(HCp((0, -.245, .43), (-.15, -.268, .375), .032), 'head', .04)
head.cut(H((0, -.335, .20), (.200, .085, .215)), .02)

jaw = Part(); JF = 'jaw'
jaw.add(H((0, -.375, .235), (.255, .105, .235)), JF).add(H((0, -.405, .385), (.150, .080, .100)), JF, .08)
arc = [(-.235, -.275, .17), (-.205, -.283, .33), (-.115, -.290, .445), (0, -.288, .480), (.115, -.290, .445), (.205, -.283, .33), (.235, -.275, .17)]
for a, b in zip(arc[:-1], arc[1:]): jaw.add(HCp(a, b, .036), JF, .045)
jaw.cut(H((0, -.262, .20), (.180, .075, .215)), .03).cut(HCp((-.10, -.350, .475), (.10, -.350, .475), .010), .035)

# ---------------------------------------------------------------- hand, foot
hand = Part()
hand.add(cap(J['handL'] - D * .12, hl(.12, 0, 0), .165, .15), 'handL').add(ell(hl(.24, .0, -.005), (.21, .21, .21), np.stack([D, W, N], 1) @ np.eye(3)), 'handL', .1)
hand.ops[-1] = (1, ell(hl(.23, 0, 0), (.24, .215, .105), np.stack([D, W, N], 1)), 'handL', .12)
FW = [-.158, -.052, .056, .160]; FL = [.86, 1, 1.02, .93]; NAIL = []
for w, L in zip(FW, FL):
    a, b, c = hl(.36, w * .95, 0), hl(.36 + .24 * L, w * 1.12, .012), hl(.36 + .42 * L, w * 1.18, .045)
    hand.add(cap(a, b, .066, .058), 'fingL', .04).add(cap(b, c, .060, .050), 'tipL', .025); hand.add(ell(b - N * .02, (.062,) * 3), 'tipL', .03); hand.add(ell(b + (a - b) * .5 + N * .025, (.055,) * 3), 'fingL', .04)
    NAIL.append((c + (c - b) / np.linalg.norm(c - b) * .035 - N * .020, (c - b) / np.linalg.norm(c - b), 'tipL'))
ta, tb, tc = hl(.10, .12, .03), hl(.24, .27, .06), hl(.38, .335, .095)
hand.add(cap(ta, tb, .085, .070), 'thumbL', .08).add(cap(tb, tc, .068, .055), 'thumbL', .03).add(ell(hl(.13, .10, .06), (.10, .10, .10)), 'thumbL', .08)
hand.add(ell(hl(.32, 0, .055), (.05, .05, .05)), 'handL', .1).cut(cap(hl(.12, .05, .115), hl(.30, .13, .125), .010), .05).cut(cap(hl(.27, -.16, .115), hl(.25, .06, .125), .010), .05)
NAIL.append((tc + (tc - tb) / np.linalg.norm(tc - tb) * .038 - N * .02, (tc - tb) / np.linalg.norm(tc - tb), 'thumbL'))
foot = Part(); F = J['footL']; fx = F[0]
foot.add(cap(F + A(0, .06, 0), F + A(0, -.06, .06), .21, .20), 'footL').add(ell((fx, .13, .16), (.22, .13, .46)), 'footL', .12).add(ell((fx + .02, .12, .42), (.29, .115, .20)), 'footL', .1)
TOE = [(-.215, .10, .62), (-.075, .075, .665), (.045, .07, .655), (.150, .065, .61), (.240, .06, .54)]
for x, r, z in TOE: foot.add(cap((fx + x * .92, r * .95, z - .14), (fx + x, r * .98, z), r, r * .92), 'footL', .035); NAIL.append((A(fx + x, r * 1.35, z + r * .72), A(0, -.25, 1) / 1.03, 'footL'))
foot.cut(lambda p: p[:, 1] - .012, .02)

# ---------------------------------------------------------------- colour, occlusion
SKIN, SKIN_D, LIP, NOSE, PALM, BAG = map(lin, ('73869d', '4f6078', '43516a', '333e52', '8b9bae', '5c5f80'))
ROOTC, UNDER, TIP, WARM, SHADE = map(lin, ('71839b', '66768f', 'fbf7ec', 'e6d9bc', 'b9cadd'))
ALL = lambda p: np.minimum(np.minimum(body(p), head(p)), jaw(p))
def ao(f, p, n, ds=(.02, .05, .11), w=(.4, .35, .25)): return np.clip(sum(k * np.clip(f(p + n * d) / d, 0, 1) for d, k in zip(ds, w)), .15, 1)
hloc = lambda p: (p - HC) / HS
def paint_head(p, n, f):
    q = hloc(p); c = np.tile(SKIN, (len(p), 1)); mix = lambda c, col, w: c + (col - c) * np.clip(w, 0, 1)[:, None]; x = np.abs(q[:, 0])
    e = np.sqrt(((x - .137) / .115) ** 2 + ((q[:, 1] - .01) / .090) ** 2); c = mix(c, BAG, .75 * (1 - ss(.6, 1.35, e)) * (q[:, 2] > .15)); c = mix(c, SKIN_D, .5 * ss(.08, .16, q[:, 1]))
    c = mix(c, NOSE, .9 * (1 - ss(.7, 1.35, np.sqrt((q[:, 0] / .105) ** 2 + ((q[:, 1] + .095) / .058) ** 2))) * (q[:, 2] > .34)); c = mix(c, PALM, .45 * (1 - ss(.5, 1.2, np.sqrt((x / .2) ** 2 + ((q[:, 1] + .19) / .07) ** 2))) * (q[:, 2] > .3))
    lip = (1 - ss(.018, .040, np.abs(q[:, 1] + .270))) * (q[:, 2] > .12); c = mix(c, LIP, .85 * lip); inner = ((x < .19) & (q[:, 2] < .40) & (q[:, 1] < -.262) & (f is head)) | ((f is jaw) & (q[:, 1] > -.345) & (np.sqrt((x / .185) ** 2 + ((q[:, 2] - .20) / .215) ** 2) < 1))
    c = mix(c, lin('4a1420'), inner * 1.); c *= (1 + .10 * noise(p, 30, 3) + .08 * noise(p, 90, 4))[:, None]
    fur = furmask_head(p); return mix(c, UNDER, fur) * ao(f if f is head else (lambda p: np.minimum(jaw(p), head(p))), p, n)[:, None] ** .9
def furmask_head(p):
    q = hloc(p); x = np.abs(q[:, 0]); up = np.sqrt((x / .285) ** 2 + ((q[:, 1] + .03) / np.where(q[:, 1] > -.03, .195, .40)) ** 2); m = ss(.94, 1.10, up); return np.maximum(m, 1 - ss(.02, .14, q[:, 2]))
def paint_limb(p, n, f):
    pal = ss(.0, .7, n @ N) if f is hand else ss(.2, .7, -n[:, 1]); c = SKIN_D * 1.05 + (PALM - SKIN_D) * pal[:, None]; c = c * (1 + .12 * noise(p, 35, 5) + .06 * noise(p, 110, 6))[:, None]; return c * ao(f, p, n, (.015, .04, .08))[:, None] ** .9

# ---------------------------------------------------------------- fur texture: four locks side by side, root at v = 0
def fur_texture(S=2, W_=1024, H_=512, n=4):
    im = Image.new('L', (W_ * S, H_ * S), 0); lum = Image.new('L', (W_ * S, H_ * S), 118); da, dl = ImageDraw.Draw(im), ImageDraw.Draw(lum); cw = W_ * S / n; r = np.random.default_rng(5)
    for i in range(n):
        # shaggy, not feathery: three or four thin tufts that part early, sway a little and end in long points, with loose hairs in between
        x0 = (i + .5) * cw; m = 3 + i % 2; tips = [(-.34 + .68 * (q + .5) / m + r.uniform(-.05, .05), r.uniform(.62, .985), r.uniform(-.055, .055), r.uniform(0, 6)) for q in range(m)]
        for j in range(900):
            q = tips[r.integers(m)]; u = np.clip(q[0] + r.normal(0, .13), -.47, .47); free = r.random() < .10; L = q[1] * (1 - .6 * r.random() ** 2.6) * (1 - .9 * abs(u - q[0])); sh = int(np.clip(r.normal(196, 30), 110, 255)); w0 = r.uniform(3, 6.5) * S; wav = r.uniform(-.02, .02); ph = r.uniform(0, 6)
            pts = []
            for s in np.linspace(0, 1, 30): y = s * L; k = ss(.08, .85, y) * (.35 if free else 1); pts.append((x0 + cw * np.clip(u + (q[0] - u) * k * .97 + q[2] * np.sin(5 * y + q[3]) * y + wav * np.sin(6 * s + ph), -.485, .485), y * H_ * S))
            for a, b, s in zip(pts[:-1], pts[1:], np.linspace(0, 1, 29)):
                w = max(1, int(w0 * (1 - s) ** .7 + .7 * S)); da.line([a, b], fill=255, width=w); dl.line([a, b], fill=int(sh * (.74 + .26 * s)), width=w)
    im = im.resize((W_, H_), Image.LANCZOS); lum = lum.resize((W_, H_), Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.0, 35, 0)); a = np.asarray(im).astype(float); l = np.asarray(lum).astype(float)
    l = l / l[a > 128].mean() * 212; Image.fromarray(np.dstack([np.clip(l, 0, 255)] * 3 + [a]).astype(np.uint8), 'RGBA').save(os.path.join(OUT, 'fur.webp'), quality=88, method=6, exact=True)

# ---------------------------------------------------------------- fur locks
class Soup:
    def __init__(s): s.p, s.n, s.uv, s.c, s.w, s.t, s.k = [], [], [], [], [], [], 0
    def add(s, p, n, uv, c, w, t): s.p.append(p); s.n.append(n); s.uv.append(uv); s.c.append(c); s.w.append(w); s.t.append(np.asarray(t) + s.k); s.k += len(p)
    def done(s): return [np.concatenate(x) for x in (s.p, s.n, s.uv, s.c, s.w, s.t)]

def scatter(v, t, dens, count, seed):
    """Evenly spread points: many random ones, then keep those far from their denser neighbours."""
    r = np.random.default_rng(seed); a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]; ar = np.linalg.norm(np.cross(b - a, c - a), axis=1) * dens((a + b + c) / 3); n = count * 9
    i = r.choice(len(t), n, p=ar / ar.sum()); u, w = r.random(n), r.random(n); m = u + w > 1; u[m], w[m] = 1 - u[m], 1 - w[m]; p = a[i] + (b - a)[i] * u[:, None] + (c - a)[i] * w[:, None]
    de = np.maximum(dens(p), 1e-3); lo, hi = .001, 1.
    for _ in range(14):
        rad = np.sqrt(lo * hi); alive = np.ones(n, bool); tr = cKDTree(p); nb = tr.query_ball_point(p, rad / np.sqrt(de)); keep = []
        for j in range(n):
            if alive[j]:
                keep.append(j); alive[nb[j]] = False
        if len(keep) > count: lo = rad
        else: hi = rad
        if abs(len(keep) - count) < count * .02: break
    return p[keep]

def flow_len(p, n, part):
    """Which way the coat lies, how long it is (m), how far it stands off."""
    down = np.tile(A(0, -1, 0), (len(p), 1)); L = np.full(len(p), .50); lift = np.full(len(p), .30); x = np.abs(p[:, 0]); sx = np.sign(p[:, 0])
    if part == 'body':
        side = np.stack([sx * .5, -np.ones(len(p)), -.10 * np.ones(len(p))], 1); down = side
        w = body.weights(p, .12); arm = w[:, [BI['upperL'], BI['upperR']]].sum(1); fore = w[:, [BI['foreL'], BI['foreR']]].sum(1); leg = w[:, [BI['thighL'], BI['thighR'], BI['shinL'], BI['shinR']]].sum(1)
        ad = J['foreL'] - J['upperL']; ad = ad / np.linalg.norm(ad); fd = D * 1.0
        for ww, d in ((arm, ad), (fore, fd)): dd = np.stack([sx * d[0], np.full(len(p), d[1]), np.full(len(p), d[2])], 1); down = down * (1 - ww[:, None]) + dd * ww[:, None] + ww[:, None] * A(0, -.25, -.12)
        L *= 1; L = .50 + .12 * arm + .10 * fore - .06 * leg; L += .10 * ss(3.2, 3.6, p[:, 1]); lift = lift + .12 * arm + .10 * fore
        up = ss(.45, .9, grad(body, p, .02)[:, 1]); lift = lift * (1 - .75 * up); L *= 1 - .15 * up; L *= 1 - .45 * leg * (1 - ss(.45, .8, p[:, 1])); L *= 1 - .25 * ss(.3, .7, p[:, 2]) * ss(2.4, 2.9, p[:, 1])
        L = np.minimum(L, np.maximum(.16, (p[:, 1] - .05) * .9))
    else:
        q = hloc(p); ax = np.abs(q[:, 0]); front = ss(.0, .25, q[:, 2])
        d1 = np.stack([sx * (.35 + .75 * front), -1.0 + .55 * front, -.55 * front - .15], 1)                 # cheeks: outwards and back
        crown = ss(.14, .32, q[:, 1]); d2 = np.stack([q[:, 0] * 2.2, np.full(len(p), .30), np.full(len(p), -1.)], 1); beard = ss(-.28, -.36, q[:, 1]) if part == 'jaw' else np.zeros(len(p))
        down = d1 * (1 - crown[:, None]) + d2 * crown[:, None]; down = down * (1 - beard[:, None]) + np.stack([q[:, 0] * 1.4, np.full(len(p), -1.), .25 * np.ones(len(p))], 1) * beard[:, None]
        L = .30 + .14 * front * (1 - crown) + .10 * crown + .14 * beard; lift = .34 + .22 * crown + .15 * front
    f = down - n * np.sum(down * n, 1, keepdims=True); f += 1e-3; return f / np.linalg.norm(f, axis=1, keepdims=True), L, lift

def locks(so, part, sdf, p, bone_w, width, segs, r, lmul=1.0, dirs=None):
    n = grad(sdf, p, .012); f, L, lift = flow_len(p, n, part) if dirs is None else dirs(p, n); occ = ao(ALL, p, n, (.06, .16, .34), (.3, .35, .35))
    for i in range(len(p)):
        nn, d, l = n[i], f[i], L[i] * lmul * r.uniform(.85, 1.55); a = r.normal(0, .26); s = np.cross(nn, d); d = d * np.cos(a) + s * np.sin(a); s = np.cross(nn, d); lf = lift[i] * r.uniform(.6, 1.5); wd = width * r.uniform(.8, 1.25) * (.7 + .6 * l)
        tw = r.normal(0, .42); s0 = s * np.cos(tw) + nn * np.sin(tw); pt, dr = p[i] - nn * .035 - d * .05, d * np.cos(lf * 1.6) + nn * np.sin(lf * 1.6); P, Q, U, C = [], [], [], []; cell = r.integers(4); flip = r.random() < .5; curl = r.normal(0, .18)
        tint = SHADE + (TIP - SHADE) * np.clip(.62 + .55 * noise(p[i:i + 1], 2.3, 8)[0] + r.normal(0, .20), 0, 1); tint = tint + (WARM - tint) * np.clip(.38 * noise(p[i:i + 1], 1.7, 9)[0] + .12 + r.normal(0, .12), 0, .55)
        if part == 'body':                                                  # silver back, darker forearms and shins: reads against snow
            y_, x_ = p[i][1], abs(p[i][0]); g_ = max(ss(.25, -.45, nn[2]) * ss(1.5, 2.3, y_) * (1 - ss(1.0, 1.4, x_)) * .62, ss(2.5, 1.7, y_) * ss(1.15, 1.45, x_) * .45, ss(1.2, .6, y_) * .45); tint = tint + (lin('8296b2') - tint) * g_
        for k in range(segs + 1):
            t = k / segs; ww = wd * (.86 + .30 * t - .32 * t * t); c = ROOTC + (tint - ROOTC) * ss(-.35, .50, t); c = c * (.45 + .55 * occ[i] ** .8 + (1 - occ[i]) * .25 * t) * (.86 + .14 * t)
            nr = nn * (.98 - .12 * t) + dr * .10 + s * (.12 * np.sin(tw)); 
            for sg in (-1, 1): P.append(pt + s0 * ww * .5 * sg); m = nr + s * sg * .14; Q.append(m / np.linalg.norm(m)); U.append(((cell + .5 + .485 * sg * (-1 if flip else 1)) / 4, t * .985 + .004)); C.append(c)
            dr = dr - nn * (lf * 1.9 / segs) + A(0, -.55, 0) / segs * (1 - .4 * lf) + s * curl / segs; dr /= np.linalg.norm(dr); pt = pt + dr * l / segs
            h = sdf(pt[None])[0]                                        # keep the lock outside the body
            if h < .02 + .03 * t: g = grad(sdf, pt[None], .012)[0]; pt = pt + g * (.02 + .03 * t - h)
            if pt[1] < .03: pt[1] = .03
        T = [];
        for k in range(segs): a0 = 2 * k; T += [(a0, a0 + 1, a0 + 3), (a0, a0 + 3, a0 + 2)]
        so.add(np.array(P), np.array(Q), np.array(U), np.array(C), np.repeat(bone_w[i:i + 1], len(P), 0), T)

def tube(path, rad, sides, col0, col1, bone, so):
    path = np.array(path, float); P, Nn, C, T = [], [], [], []; m = len(path)
    for i, q in enumerate(path):
        d = path[min(i + 1, m - 1)] - path[max(i - 1, 0)]; d /= np.linalg.norm(d); u = np.cross(d, A(.3, .1, 1)); u /= np.linalg.norm(u); v = np.cross(d, u); r_ = rad[i]
        for j in range(sides): a = 2 * np.pi * j / sides; e = u * np.cos(a) + v * np.sin(a); P.append(q + e * r_); nn = e * .95 + d * (.35 if i < m - 1 else 1.4); Nn.append(nn / np.linalg.norm(nn)); C.append(col0 + (col1 - col0) * i / (m - 1))
    for i in range(m - 1):
        for j in range(sides): a, b = i * sides + j, i * sides + (j + 1) % sides; T += [(a, b, b + sides), (a, b + sides, a + sides)]
    for j in range(1, sides - 1): T.append(((m - 1) * sides, (m - 1) * sides + j, (m - 1) * sides + j + 1))
    w = np.zeros((len(P), len(ORDER))); w[:, BI[bone]] = 1; so.add(np.array(P), np.array(Nn), np.zeros((len(P), 2)), np.array(C), w, T)
def ball(c, r, axis, rings, sides, colf, bone, so):
    axis = np.array(axis, float) / np.linalg.norm(axis); u = np.cross(A(0, 1, 0), axis); u /= np.linalg.norm(u); v = np.cross(axis, u); P, Nn, C, T = [], [], [], []; r = np.array(r) * np.ones(3)
    for th in rings:
        for j in range(sides): a = 2 * np.pi * j / sides; e = axis * np.cos(th) + (u * np.cos(a) + v * np.sin(a)) * np.sin(th); P.append(c + u * (e @ u) * r[0] + v * (e @ v) * r[1] + axis * (e @ axis) * r[2]); Nn.append(e); C.append(colf(th, a))
    for i in range(len(rings) - 1):
        for j in range(sides): a, b = i * sides + j, i * sides + (j + 1) % sides; T += [(a, a + sides, b + sides), (a, b + sides, b)]
    w = np.zeros((len(P), len(ORDER))); w[:, BI[bone]] = 1; so.add(np.array(P), np.array(Nn), np.zeros((len(P), 2)), np.array(C), w, T)

def mirror_part(v, n, c, w, t):
    w2 = np.zeros_like(w)
    for b, i in BI.items():
        if not b.endswith('R'): w2[:, BI[R(b)]] = w[:, i]
    return np.concatenate([v, v * A(-1, 1, 1)]), np.concatenate([n, n * A(-1, 1, 1)]), np.concatenate([c, c]), np.concatenate([w, w2]), np.concatenate([t, t[:, ::-1] + len(v)])

def four(w):
    j = np.argsort(-w, 1)[:, :4]; q = np.take_along_axis(w, j, 1); q[q < .02] = 0; return q / q.sum(1, keepdims=True), j

raw = {}
raw['body'] = nets(body, (-2.6, -.1, -1.2), (2.6, 4.5, 1.3), .05)
lo, hi = HC - HS * A(.55, .62, .60), HC + HS * A(.55, .75, .65)
raw['head'] = nets(head, lo, hi, .0165); raw['jaw'] = nets(jaw, lo, hi, .0165)
raw['hand'] = nets(hand, J['handL'] - A(.40, 1.05, .45), J['handL'] + A(.75, .45, .80), .0165); raw['foot'] = nets(foot, (fx - .45, -.05, -.4), (fx + .5, .6, .95), .022)
print({k: len(v[1]) for k, v in raw.items()}, flush=True)
fur_texture()
glb = Glb(); glb.skeleton([(n, PAR[n], J[n]) for n in ORDER])
SPEC = [dict(body=1500, head=4300, jaw=1300, hand=1650, foot=700, fb=2500, fh=640, fj=170, segs=3, wb=.250, wh=.140, sides=8, eye=14), dict(body=560, head=1150, jaw=330, hand=430, foot=170, fb=800, fh=240, fj=56, segs=2, wb=.50, wh=.26, sides=5, eye=8)]
for lod, S in enumerate(SPEC):
    if lod: UNDER = UNDER + (SHADE * .8 - UNDER) * .75                       # fewer locks: the coat below must look like fur too
    sk = Soup()
    for nm, f in (('body', body), ('head', head), ('jaw', jaw), ('hand', hand), ('foot', foot)):
        v, t = reduce(*raw[nm], S[nm])
        n = grad(f, v, .006 if nm != 'body' else .02); w = f.weights(v, .12 if nm == 'body' else .03)
        c = np.tile(UNDER, (len(v), 1)) * ao(ALL, v, n, (.08, .2, .4))[:, None] if nm == 'body' else paint_head(v, n, f) if nm in ('head', 'jaw') else paint_limb(v, n, f)
        if nm in ('hand', 'foot'): v, n, c, w, t = mirror_part(v, n, c, w, t)
        sk.add(v, n, np.zeros((len(v), 2)), c, w, t)
    gl = Soup(); IV, IVD, HORN = lin('efe2c0'), lin('a88f5c'), lin('3a3f49'); sd = S['sides']; er = np.array([0, .25, .29, .52, .60, 1.0, 1.55, 2.2]) if lod == 0 else np.array([0, .25, .30, .56, 1.3, 2.1])
    for x in (-1, 1):
        c = A(x * EYE[0], EYE[1], EYE[2]); col = lambda th, a: lin('050406') if th < .27 else (lin('b07a35') * (1.25 - 1.1 * abs(th - .40)) if th < .53 else lin('3a2a22') if th < .59 else lin('d8c9b4'))
        ball(c, ER, (x * .04, -.05, 1), er, S['eye'], col, 'head', gl)
        a, b, c2, d = hp(x * .150, -.300, .400), hp(x * .172, -.225, .452), hp(x * .182, -.150, .462), hp(x * .172, -.085, .438); tube([a, b, c2, d], [.043 * HS, .037 * HS, .026 * HS, .004 * HS], sd, IVD, IV, 'jaw', gl)
        a, b, c2 = hp(x * .135, -.225, .345), hp(x * .138, -.285, .355), hp(x * .136, -.325, .350); tube([a, b, c2], [.026 * HS, .022 * HS, .004 * HS], max(4, sd - 2), IVD, IV, 'head', gl)
        for q in (.035, .092): ball(hp(x * q, -.258 + q * .1, .445 - q * q * 3), A(.024, .034, .014) * HS, (0, .1, 1), [.2, 1.0, 1.7] if lod else [.15, .7, 1.2, 1.8], sd, lambda th, a: IV * .9, 'jaw', gl); ball(hp(x * q, -.268, .375 - q * q * 3), A(.024, .030, .014) * HS, (0, -.1, 1), [.2, 1.0, 1.7] if lod else [.15, .7, 1.2, 1.8], sd, lambda th, a: IV * .85, 'head', gl)
    ball(hp(0, -.310, .22), A(.105, .028, .16) * HS, (0, .15, 1), [.1, .7, 1.4, 2.2], sd, lambda th, a: lin('8f3d4c'), 'jaw', gl)
    if lod == 0:
        for (p, d, b) in NAIL:
            for x in (1, -1): q = p * A(x, 1, 1); ball(q, A(.030, .016, .042) if b != 'footL' else A(.042, .022, .055), d * A(x, 1, 1), [.12, .8, 1.5, 2.2], 6, lambda th, a: HORN * (1.5 - .4 * th), R(b) if x < 0 else b, gl)
    fu = Soup(); r = np.random.default_rng(3); wj = np.zeros((1, len(ORDER))); wj[0, BI['jaw']] = 1; wh = np.zeros((1, len(ORDER))); wh[0, BI['head']] = 1
    def db(p): return 1 + 1.0 * ss(2.6, 3.4, p[:, 1]) * ss(.2, -.5, p[:, 2]) + .8 * ss(1.1, 1.5, np.abs(p[:, 0])) + 1.1 * ss(3.2, 3.6, p[:, 1]) * ss(.9, .6, np.abs(p[:, 0]))
    p = scatter(*raw['body'], db, S['fb'], 1); locks(fu, 'body', body, p, body.weights(p, .12), S['wb'], S['segs'], r)
    p = scatter(*raw['head'], lambda p: ss(.55, .9, furmask_head(p)) * (1 + 1.4 * ss(-.05, .2, hloc(p)[:, 2])) * (hloc(p)[:, 1] > -.34) + 1e-6, S['fh'], 2); locks(fu, 'head', head, p, np.repeat(wh, len(p), 0), S['wh'], S['segs'], r)
    p = scatter(*raw['jaw'], lambda p: ss(-.36, -.40, hloc(p)[:, 1]) + ss(.19, .24, np.abs(hloc(p)[:, 0])) * (hloc(p)[:, 1] < -.30) + 1e-6, S['fj'], 3); locks(fu, 'jaw', jaw, p, np.repeat(wj, len(p), 0), S['wh'] * .95, S['segs'], r)
    # bushy brows that droop over the eyes
    bn = 9 if lod == 0 else 5; bp = np.concatenate([np.stack([hp(x * (.06 + .23 * u), .150 + .03 * np.sin(u * 3) - .015 * u, .375 - .13 * u ** 1.6) for u in np.linspace(0, 1, bn)]) for x in (-1, 1)]); bp -= grad(head, bp) * head(bp)[:, None]
    def bd(p, n): sx = np.sign(p[:, 0]); d = np.stack([sx * 1.0, np.full(len(p), .10), np.zeros(len(p))], 1); d -= n * np.sum(d * n, 1, keepdims=True); return d / np.linalg.norm(d, axis=1, keepdims=True), np.full(len(p), .20), np.full(len(p), .42)
    locks(fu, 'head', head, bp, np.repeat(wh, len(bp), 0), S['wh'] * (.62 if lod == 0 else .7), S['segs'], r, 1.0, bd)
    tot = 0
    for nm, so in (('skin', sk), ('gloss', gl), ('fur', fu)):
        p, n, uv, c, w, t = so.done(); w, j = four(w); col = np.concatenate([np.clip(c, 0, 1), np.ones((len(c), 1))], 1); col = np.round(np.sqrt(col) * 255).astype(np.uint8)   # square root: 8 bits are enough for dark tones, the shader squares it
        glb.mesh(f'{nm}_LOD{lod}', p, n, uv if nm == 'fur' else None, t, w, j, dict(_COL=col)); tot += len(t); print(lod, nm, len(p), len(t))
    print('LOD', lod, 'triangles', tot, flush=True)
glb.save(os.path.join(OUT, 'yeti.glb')); print(os.path.getsize(os.path.join(OUT, 'yeti.glb')) // 1024, 'KB')

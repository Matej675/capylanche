"""Capybara sculpt as a signed-distance field on a voxel grid (metres, Y up, +Z forward, +X = the animal's left).

Everything downstream (mesh, UV bake, hats, scarves) reads this field, so the hats can be shrink-wrapped to the
real head and the bake gets exact normals. Origin = seat point (bottom of the pelvis), bind pose = sitting.
"""
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter

# ---- joints (bind pose). Left side only, right is mirrored. ----
HEAD = np.array([0.0, 1.000, 0.010])           # head pivot = middle of the skull
J = {
    'pelvis': (0, .22, -.05), 'spine': (0, .42, -.05), 'chest': (0, .66, -.03), 'belly': (0, .36, .12),
    'neck': (0, .86, -.02), 'head': (0, .97, -.03),
    'clavL': (.10, .74, .00), 'armL': (.245, .70, .03), 'foreL': (.325, .52, .215), 'handL': (.285, .455, .455), 'fingL': (.279, .438, .548),
    'thighL': (.17, .165, .06), 'shinL': (.265, .185, .37), 'footL': (.262, .085, .610), 'toeL': (.285, .165, .700),
}
J = {k: np.array(v, float) for k, v in J.items()}
EYE = np.array([.1520, .112, .128])            # head space
EYE_R = .0345
EYE_DIR = np.array([.86, .10, .50]); EYE_DIR = EYE_DIR / np.linalg.norm(EYE_DIR)
EYE = EYE - EYE_DIR * .0205                     # sunk so that only the front of the ball shows
EAR = np.array([.136, .180, -.090])            # base of the ear, head space
EAR_UP = np.array([.42, .89, -.18]); EAR_UP /= np.linalg.norm(EAR_UP)
EAR_OUT = np.array([.72, -.10, .68]); EAR_OUT -= EAR_UP * EAR_OUT.dot(EAR_UP); EAR_OUT /= np.linalg.norm(EAR_OUT)


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * .25


def smax(a, b, k):
    return -smin(-a, -b, k)


def frame(z, up=(0, 1, 0)):
    z = np.asarray(z, float); z = z / np.linalg.norm(z)
    x = np.cross(up, z); x /= np.linalg.norm(x)
    return np.stack([x, np.cross(z, x), z])     # rows = local axes


def ell(p, c, r, R=None):
    q = [p[i] - c[i] for i in range(3)]
    if R is not None:
        q = [R[i][0] * q[0] + R[i][1] * q[1] + R[i][2] * q[2] for i in range(3)]
    a = np.sqrt((q[0] / r[0])**2 + (q[1] / r[1])**2 + (q[2] / r[2])**2)
    b = np.sqrt((q[0] / r[0]**2)**2 + (q[1] / r[1]**2)**2 + (q[2] / r[2]**2)**2)
    return a * (a - 1) / np.maximum(b, 1e-6)


def cap(p, a, b, ra, rb, flat=None):
    """Tapered capsule. flat=(axis, factor) squashes it along an axis."""
    a = np.asarray(a, float); b = np.asarray(b, float); ba = b - a
    d = [p[i] - a[i] for i in range(3)]
    t = np.clip((d[0] * ba[0] + d[1] * ba[1] + d[2] * ba[2]) / ba.dot(ba), 0, 1)
    d = [d[i] - t * ba[i] for i in range(3)]
    if flat is not None:
        ax, f = flat; ax = np.asarray(ax, float) / np.linalg.norm(ax)
        s = (d[0] * ax[0] + d[1] * ax[1] + d[2] * ax[2]) * (f - 1)
        d = [d[i] + s * ax[i] for i in range(3)]
    return np.sqrt(d[0]**2 + d[1]**2 + d[2]**2) - (ra + (rb - ra) * t)


def chain(p, pts, rs, k=0.0, **kw):
    out = None
    for i in range(len(pts) - 1):
        d = cap(p, pts[i], pts[i + 1], rs[i], rs[i + 1], **kw)
        out = d if out is None else (np.minimum(out, d) if k == 0 else smin(out, d, k))
    return out


def crom(xs, ys, x):
    """Smooth monotone-ish spline through control points (PCHIP)."""
    from scipy.interpolate import PchipInterpolator
    f = PchipInterpolator(xs, ys, extrapolate=False)
    g = f(np.clip(x, xs[0], xs[-1]))
    return g.astype(np.float32)


# side silhouette of the head: z, top, bottom, half width, taper (upper part narrower than lower), corner exponent
PROFILE = np.array([
    [-.240, .140, -.200, .150, .10, 2.2],
    [-.150, .188, -.218, .184, .15, 2.3],
    [-.060, .211, -.220, .200, .18, 2.4],
    [.040, .213, -.212, .196, .17, 2.5],
    [.130, .201, -.198, .175, .12, 2.6],
    [.220, .183, -.184, .150, .06, 2.8],
    [.310, .163, -.174, .134, .02, 2.75],
    [.400, .142, -.168, .129, .00, 2.8],
    [.480, .122, -.162, .128, .00, 2.8],
])
Z_FRONT, Z_BACK = .468, -.235


def head_loft(p):
    x, y, z = p
    P = PROFILE
    def f(col):
        return crom(P[:, 0], P[:, col], z)
    top, bot, w, tap, n = f(1), f(2), f(3), f(4), f(5)
    # blunt front: the section shrinks quickly over the last centimetres; the lip slopes back a little
    zf = Z_FRONT - .040 * np.clip((.02 - y) / .19, 0, 1.3)**1.5 - .030 * np.clip((y - .04) / .09, 0, 1.3)**2
    e = np.clip((z - (zf - .125)) / .125, 0, 1.6)
    fr = np.maximum(1 - e**2.15, 0)**(1 / 2.15)
    e2 = np.clip(((Z_BACK + .16) - z) / .16, 0, 1.6)
    bk = np.maximum(1 - e2**2.0, 0)**(1 / 2.0)
    s = np.maximum(fr * bk, .05)
    yc = (top + bot) * .5; h = (top - bot) * .5
    v = (y - yc) / (h * s)
    ww = w * s * (1 - tap * np.clip(v, -1.2, 1.2))
    u = np.abs(x) / ww
    a = (u**n + np.abs(v)**n)**(1 / n)
    d = (a - 1) * np.minimum(ww, h * s) * .92
    return smax(d, np.maximum(z - zf, Z_BACK - z), .03)


def head_sdf(p):
    x, y, z = p
    ax = np.abs(x); q = [ax, y, z]
    d = head_loft(p)
    # jowls and cheeks: heavy, hang low behind the mouth
    d = smin(d, ell(q, (.112, -.085, .035), (.095, .135, .150)), .07)
    d = smin(d, ell(q, (.098, -.060, .190), (.055, .080, .090)), .06)
    # skull bulge and the bony shelf over the eye
    d = smin(d, ell(q, (.060, .118, -.040), (.120, .100, .140)), .06)
    d = smin(d, ell(q, (.128, .150, .108), (.040, .026, .070), frame((-.25, -.05, 1))), .045)
    # zygomatic ridge under the eye
    d = smin(d, ell(q, (.138, .048, .125), (.034, .030, .085), frame((-.30, -.12, 1))), .05)
    # two big upper-lip pads, flat in front
    d = smin(d, ell(q, (.058, -.066, .392), (.068, .092, .060)), .055)
    # nostril wings
    d = smin(d, ell(q, (.074, .062, .416), (.044, .046, .044)), .032)
    # lower jaw, set back
    d = smin(d, ell(q, (.0, -.152, .305), (.088, .052, .095)), .035)
    # eye socket, shallow and almond shaped
    R = frame(EYE_DIR)
    d = smax(d, -ell(q, EYE + EYE_DIR * .030, (.0365, .0205, .026), R), .011)
    # philtrum: from between the nostrils down to the mouth
    d = smax(d, -cap(q, (0, .060, .484), (0, -.030, .482), .010, .013), .018)
    d = smax(d, -cap(q, (0, -.030, .480), (0, -.185, .440), .013, .015), .024)
    # nostrils: big, wide apart, comma shaped
    Rn = frame((.42, .10, .90))
    d = smax(d, -ell(q, (.072, .068, .462), (.0225, .0185, .040), Rn), .010)
    d = smax(d, -cap(q, (.087, .070, .450), (.107, .044, .430), .0090, .003), .010)
    # mouth line under the lip pads, running back and slightly up at the corner
    m = [(0, -.146, .430), (.055, -.152, .405), (.098, -.142, .350), (.120, -.125, .288), (.132, -.103, .236)]
    d = smax(d, -chain(q, m, [.0075, .0075, .007, .006, .003]), .012)
    return d


def ear_sdf(p):
    q = [np.abs(p[0]), p[1], p[2]]
    R = np.stack([np.cross(EAR_UP, EAR_OUT), EAR_UP, EAR_OUT])
    c = EAR + EAR_UP * .040
    d = ell(q, c, (.052, .058, .024), R)
    d = smax(d, -ell(q, c + EAR_OUT * .021 + EAR_UP * .006, (.038, .045, .024), R), .010)
    # thicker rolled root
    return smin(d, ell(q, EAR + EAR_UP * .000, (.036, .028, .026), R), .022)


def torso_sdf(p):
    x, y, z = p; q = [np.abs(x), y, z]
    d = ell(p, (0, .250, -.075), (.360, .262, .325))
    d = smin(d, ell(p, (0, .360, .015), (.390, .315, .345)), .12)
    d = smin(d, ell(p, (0, .620, -.030), (.320, .270, .265)), .14)
    d = smin(d, ell(q, (.185, .700, -.010), (.135, .120, .150)), .10)      # shoulders
    d = smin(d, cap(p, (0, .74, -.030), (0, .98, -.020), .235, .190), .12)  # thick neck
    # flat seat
    d = smax(d, .004 - y, .05)
    return d


def limb_dirs(a, b):
    v = np.asarray(b, float) - np.asarray(a, float); return v / np.linalg.norm(v)


HAND_TOES = [(-.044, .054, -.34), (-.016, .072, -.11), (.016, .070, .11), (.043, .052, .34)]


def arm_sdf(p):
    s, e, h, f = J['armL'], J['foreL'], J['handL'], J['fingL']
    d = chain(p, [s, e, h], [.120, .092, .060], .05)
    d = smin(d, ell(p, s + (e - s) * .45, (.090, .105, .100)), .05)
    fw = limb_dirs(h, f); R = frame(fw)                                     # paw: x side, y up, z forward
    pal = h + fw * .040
    d = smin(d, ell(p, pal, (.062, .036, .062), R), .030)
    toes = None
    for i, (sx, ln, sp) in enumerate(HAND_TOES):
        a = pal + R[0] * sx * .85 + fw * .030 - R[1] * .004
        dr = fw * np.cos(sp) + R[0] * np.sin(sp) - R[1] * .28; dr /= np.linalg.norm(dr)
        m = a + dr * ln * .55; b = m + (dr - R[1] * .55) / np.linalg.norm(dr - R[1] * .55) * ln * .48
        t = chain(p, [a, m, b], [.0215, .0215, .0180], .01)
        toes = t if toes is None else smin(toes, t, .020)                   # generous blend = webbing
    return smin(d, toes, .018)


def hand_claws(p):
    h, f = J['handL'], J['fingL']; fw = limb_dirs(h, f); R = frame(fw); pal = h + fw * .040; out = None
    for (sx, ln, sp) in HAND_TOES:
        a = pal + R[0] * sx * .85 + fw * .030 - R[1] * .004
        dr = fw * np.cos(sp) + R[0] * np.sin(sp) - R[1] * .28; dr /= np.linalg.norm(dr)
        m = a + dr * ln * .55; d2 = (dr - R[1] * .55); d2 /= np.linalg.norm(d2); b = m + d2 * ln * .48
        t = cap(p, b + R[1] * .007, b + d2 * .022 + R[1] * .001, .0105, .0062)
        out = t if out is None else np.minimum(out, t)
    return out


FOOT_TOES = [(-.044, .070, -.26), (.0, .088, 0.0), (.044, .068, .26)]


def foot_frame():
    fw = limb_dirs(J['footL'], J['toeL']); return fw, frame(fw, (0, 0, -1))  # y axis = top of the foot (faces back towards the knee)


def leg_sdf(p):
    h, k, a, t = J['thighL'], J['shinL'], J['footL'], J['toeL']
    d = chain(p, [h, k], [.165, .112])
    d = smin(d, cap(p, k, a, .106, .066), .07)
    d = smin(d, ell(p, h + (k - h) * .35 + np.array([.01, .0, 0]), (.140, .135, .180)), .06)
    fw, R = foot_frame()
    d = smin(d, cap(p, a - fw * .040, a + fw * .085, .062, .060, flat=(R[1], 1.45)), .035)
    toes = None
    for sx, ln, sp in FOOT_TOES:
        s = a + fw * .080 + R[0] * sx * .85
        dr = fw * np.cos(sp) + R[0] * np.sin(sp)
        c = cap(p, s, s + dr * ln, .0320, .0265, flat=(R[1], 1.12))
        toes = c if toes is None else smin(toes, c, .030)
    return smin(d, toes, .024)


def foot_claws(p):
    a = J['footL']; fw, R = foot_frame(); out = None
    for sx, ln, sp in FOOT_TOES:
        s = a + fw * .080 + R[0] * sx * .85; dr = fw * np.cos(sp) + R[0] * np.sin(sp)
        b = s + dr * (ln + .012) + R[1] * .010
        t = cap(p, b, b + dr * .024 + R[1] * .001, .0145, .0085)
        out = t if out is None else np.minimum(out, t)
    return out


class Grid:
    """Dense field over the whole animal; sample() is trilinear, grad() central differences."""
    def __init__(self, h=.004, lo=(-.56, -.07, -.48), hi=(.56, 1.42, .94)):
        self.h = h; self.lo = np.array(lo, np.float32)
        self.n = [int(round((hi[i] - lo[i]) / h)) + 1 for i in range(3)]
        self.ax = [np.float32(lo[i]) + np.arange(self.n[i], dtype=np.float32) * np.float32(h) for i in range(3)]

    def full(self):
        return np.full(self.n, 1.0, np.float32)

    def block(self, lo, hi):
        s = [slice(max(0, int((lo[i] - self.lo[i]) / self.h)), min(self.n[i], int((hi[i] - self.lo[i]) / self.h) + 2)) for i in range(3)]
        g = np.meshgrid(*[self.ax[i][s[i]] for i in range(3)], indexing='ij', sparse=False)
        return tuple(s), g

    def eval(self, fn, lo, hi, chunks=6):
        out = self.full(); s, g = self.block(lo, hi)
        nz = g[0].shape[2]; step = max(1, nz // chunks)
        res = np.empty(g[0].shape, np.float32)
        for z in range(0, nz, step):
            res[:, :, z:z + step] = fn([a[:, :, z:z + step] for a in g])
        # outside of the block: at least the distance to it (good enough for blends that never reach there)
        out[s] = res
        return out

    def sample(self, f, pts, order=1):
        c = [(pts[:, i] - self.lo[i]) / self.h for i in range(3)]
        return map_coordinates(f, c, order=order, mode='nearest', prefilter=False)

    def grad(self, f, pts, e=None):
        e = e or self.h; g = np.empty((len(pts), 3), np.float32)
        for i in range(3):
            d = np.zeros(3, np.float32); d[i] = e
            g[:, i] = self.sample(f, pts + d) - self.sample(f, pts - d)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def in_head(fn):
    return lambda p: fn([p[0] - HEAD[0], p[1] - HEAD[1], p[2] - HEAD[2]])


def build(h=.004):
    """Returns the grid, the union field and the separate part fields (used for weights and masks)."""
    G = Grid(h)
    head = G.eval(in_head(head_sdf), (-.30, .70, -.32), (.30, 1.32, .52))
    ears = G.eval(in_head(ear_sdf), (-.24, 1.10, -.22), (.24, 1.36, .06))
    torso = G.eval(torso_sdf, (-.50, -.07, -.48), (.50, 1.20, .45))
    armL = G.eval(arm_sdf, (.03, .30, -.20), (.52, .92, .70))
    legL = G.eval(leg_sdf, (-.06, -.07, -.22), (.54, .46, .92))
    armR, legR = armL[::-1], legL[::-1]
    d = smin(torso, head, .120)
    for a in (armL, armR):
        d = smin(d, a, .055)
    for l in (legL, legR):
        d = smin(d, l, .075)
    d = smin(d, ears, .022)
    d = gaussian_filter(d, .7)
    cl = G.eval(hand_claws, (.1, .30, .40), (.45, .60, .75)); cf = G.eval(foot_claws, (.1, .0, .55), (.48, .40, .92))
    claws = np.minimum(np.minimum(cl, cl[::-1]), np.minimum(cf, cf[::-1]))
    d = np.minimum(d, claws)
    parts = dict(head=head, ears=ears, torso=torso, armL=armL, armR=armR, legL=legL, legR=legR, claws=claws)
    return G, d, parts


def preview(G, d, view, size=520, center=None, scale=1.55, light=(-.5, .7, .55), extra=None):
    """Quick orthographic clay render by sphere tracing the grid. view = direction from the object to the camera."""
    v = np.asarray(view, float); v /= np.linalg.norm(v)
    r = np.cross((0, 1, 0), v); r /= np.linalg.norm(r); u = np.cross(v, r)
    c = np.array([0, .64, .15] if center is None else center)
    s = (np.arange(size) + .5) / size - .5
    X, Y = np.meshgrid(s * scale, -s * scale)
    o = c + X[..., None] * r + Y[..., None] * u + v * 1.2
    o = o.reshape(-1, 3).astype(np.float32); t = np.zeros(len(o), np.float32); alive = np.ones(len(o), bool); hit = np.zeros(len(o), bool)
    vf = v.astype(np.float32)
    for _ in range(140):
        idx = np.nonzero(alive)[0]
        if not len(idx): break
        q = o[idx] - vf * t[idx, None]
        inside = np.all((q > G.lo) & (q < G.lo + (np.array(G.n) - 1) * G.h), axis=1)
        ds = np.where(inside, G.sample(d, q), .03)
        t[idx] += np.clip(ds * .8, .0008, .05)
        hh = inside & (ds < .0012); hit[idx[hh]] = True
        alive[idx[hh | (t[idx] > 2.6)]] = False
    q = o - vf * t[:, None]
    n = np.zeros_like(q); n[hit] = G.grad(d, q[hit], G.h * 1.0)
    L = np.asarray(light, float); L /= np.linalg.norm(L)
    ao = np.ones(len(q), np.float32)
    for k, e in enumerate((.02, .05, .10)):
        ao[hit] -= np.clip(e - G.sample(d, q[hit] + n[hit] * e), 0, 1) / e * .28
    dif = np.clip(n @ L, 0, 1) * .75 + (n[:, 1] * .5 + .5) * .30 + .05
    col = np.where(hit[:, None], np.clip(dif * ao, 0, 1)[:, None] * np.array([.86, .66, .50]), np.array([.80, .84, .90]))
    img = (np.clip(col, 0, 1)**(1 / 2.0) * 255).astype(np.uint8).reshape(size, size, 3)
    return img


if __name__ == '__main__':
    import sys, time
    from PIL import Image
    t0 = time.time()
    G, d, parts = build(.005 if len(sys.argv) < 3 else float(sys.argv[2]))
    print('field', G.n, round(time.time() - t0, 1), 's')
    views = [((1, .0, .0), None, 1.6), ((0, .0, 1), None, 1.6), ((.75, .25, .8), None, 1.6), ((-.25, .4, -1), None, 1.6)]
    hc = HEAD + np.array([0, 0, .10])
    views += [((1, 0, 0), hc, .85), ((0, 0, 1), hc, .85), ((.7, .15, .9), hc, .85), ((.5, .9, .6), hc, .85)]
    ims = [preview(G, d, v, 440, c, s) for v, c, s in views]
    out = np.concatenate([np.concatenate(ims[:4], 1), np.concatenate(ims[4:], 1)], 0)
    Image.fromarray(out).save(sys.argv[1]); print(round(time.time() - t0, 1), 's')

"""Hats and scarves, shrink-wrapped onto the head and neck of the sculpt. Writes public/models/capybara/outfit.glb.
   python capy_outfit.py <cache dir>
Each mesh is skinned to the capybara's own skeleton. Attribute _PART = material id, pattern id, ambient occlusion, spare.
UVs of knitted parts count stitches / 8 (the knit texture holds 8 x 8 stitches)."""
import sys, os, pickle
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
import capy_sculpt as S
import capy_rig as Rg
from capy_glb import Glb

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
KNIT, RIB, FUR, SUEDE, LENS, STRAP, PEEL, LEAF, PLASTIC, YARN = range(10)
STITCH = .0105                                   # width of one stitch, metres
ex, ey, ez = np.eye(3); H = S.HEAD
Nrm = lambda v: np.asarray(v, float) / np.linalg.norm(v)
ss = Rg.ss


class Part:
    """Collects grids of points into one mesh."""
    def __init__(self): self.V, self.N, self.UV, self.F, self.W, self.P, self.X = [], [], [], [], [], [], []; self.n = 0
    def add(self, P, uv, mat, pat=0, ao=None, w='head', closed_u=False, flip=False, N=None, ext=None):
        """P: (rows, cols, 3). closed_u: first and last column coincide."""
        r, c = P.shape[:2]; V = P.reshape(-1, 3); a = np.arange(r * c).reshape(r, c)
        F = np.concatenate([np.stack([a[:-1, :-1], a[:-1, 1:], a[1:, :-1]], -1).reshape(-1, 3), np.stack([a[:-1, 1:], a[1:, 1:], a[1:, :-1]], -1).reshape(-1, 3)])
        if N is None:
            du = np.empty_like(P); du[:, 1:-1] = P[:, 2:] - P[:, :-2]
            if closed_u: du[:, 0] = du[:, -1] = P[:, 1] - P[:, -2]
            else: du[:, 0] = P[:, 1] - P[:, 0]; du[:, -1] = P[:, -1] - P[:, -2]
            dv = np.gradient(P, axis=0); N = np.cross(du, dv); l = np.linalg.norm(N, axis=2, keepdims=True); bad = l[..., 0] < 1e-9
            N = N / np.maximum(l, 1e-9)
            for i, j in zip(*np.nonzero(bad)):
                ii = min(max(i, 1), r - 2); N[i, j] = Nrm(N[ii].mean(0) + 1e-9)
            if flip: N = -N
        t = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1) > 1e-10; F = F[t]
        g = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); nn = N.reshape(-1, 3)
        if (g * nn[F].mean(1)).sum() < 0: F = F[:, ::-1]
        self.V.append(V); self.N.append(nn); self.UV.append(np.asarray(uv, float).reshape(-1, 2)); self.F.append(F + self.n)
        wt = np.zeros((len(V), len(Rg.NAMES)), np.float32)
        if isinstance(w, str): wt[:, Rg.IDX[w]] = 1
        else: wt[:] = w.reshape(len(V), -1)
        self.W.append(wt); p = np.zeros((len(V), 4), np.uint8); p[:, 0] = mat; p[:, 1] = pat; p[:, 2] = 255 if ao is None else np.clip(np.asarray(ao).reshape(-1) * 255, 0, 255); self.P.append(p)
        e = np.zeros((len(V), 4), np.int8)
        if ext is not None: q = ext.reshape(-1, 4); e[:, :3] = np.round(np.clip(q[:, :3], -1, 1) * 127); e[:, 3] = np.round(np.clip(q[:, 3] / .06, 0, 1) * 127)
        self.X.append(e); self.n += len(V)
    def emit(self, g, name, extras=None):
        V, N, UV, F, W, P, X = [np.concatenate(a) for a in (self.V, self.N, self.UV, self.F, self.W, self.P, self.X)]; w, j = Rg.top4(W)
        g.mesh(name, V, N, UV, F, w, j, {'_PART': P, '_FLOW': X}, extras); print(f'  {name:22s} {len(F):5d} tris {len(V):5d} verts'); return V, W


class Fit:
    def __init__(self, cache):
        vox, d, parts = pickle.load(open(os.path.join(cache, 'field.pkl'), 'rb')); self.G = S.Grid(vox); self.parts = parts
        f = S.smin(parts['torso'], parts['head'], .12); lo = self.G.ax[1] < 1.10; f[:, lo] = d[:, lo]; self.f = f      # the real skin, but without the ears
        self.full = d
    def ray(self, o, dirs, off=0.0, far=.6, inner=.02):
        """Distance along each direction where the field first reaches `off` (going outwards)."""
        sh = dirs.shape[:-1]; D = dirs.reshape(-1, 3); o = np.broadcast_to(o, D.shape) if np.ndim(o) == 1 else o.reshape(-1, 3)
        t = np.arange(inner, far, .004); v = np.stack([self.G.sample(self.f, (o + D * k).astype(np.float32)) for k in t], 0) - off
        up = (v[1:] >= 0) & (v[:-1] < 0); i = np.where(up.any(0), up.argmax(0), len(t) - 2); j = np.arange(len(D)); a, b = v[i, j], v[i + 1, j]
        return (t[i] + .004 * np.clip(-a / np.where(np.abs(b - a) < 1e-9, 1, b - a), 0, 1)).reshape(sh)
    def d(self, P): return self.G.sample(self.f, P.reshape(-1, 3).astype(np.float32)).reshape(P.shape[:-1])
    def g(self, P): return self.G.grad(self.f, P.reshape(-1, 3).astype(np.float32), .008).reshape(P.shape)
    def push(self, P, off, it=4):
        """Moves points outwards until they are at least `off` above the skin."""
        for _ in range(it):
            d = self.d(P); P = P + self.g(P) * np.clip(off - d, 0, .03)[..., None]
        return P
    def neckw(self, P):
        """Weights of the skin right below a point, so that cloth moves with it."""
        q = P.reshape(-1, 3).astype(np.float32).copy()
        for _ in range(3): q -= self.G.grad(self.f, q, .008) * self.G.sample(self.f, q)[:, None]
        W = Rg.weights(q, self.G, self.parts); keep = np.zeros(W.shape[1], bool); keep[[Rg.IDX[k] for k in ('chest', 'neck', 'head', 'spine')]] = True
        W = W * keep; W[W.sum(1) < .05, Rg.IDX['neck']] = 1; return (W / W.sum(1, keepdims=True)).reshape(*P.shape[:-1], -1)


# ---- the ring every hat sits on: over the forehead between eyes and ears, below the ears, round the nape
RA, RB = np.array([0, .212, .058]), np.array([0, .010, -.222])
RN = Nrm(np.cross(ex, RB - RA)); RN = RN if RN[1] > 0 else -RN
RD = float(RN @ RA); RF = Nrm(RA - RB); RO = np.array([0, .108, -.078])      # ring centre (head space), RF = forward in the ring plane
def ring_dir(a, th):
    """a: angle round the head, 0 = forehead, + to the left; th: elevation above the ring plane."""
    a, th = np.broadcast_arrays(a, th); return (np.cos(th) * np.cos(a))[..., None] * RF + (np.cos(th) * np.sin(a))[..., None] * ex + np.sin(th)[..., None] * RN


def band(fit, s0, s1, na, prof, uvw, off):
    """Closed belt round the head between heights s0..s1 above the ring plane. prof(k 0..1) -> (height 0..1, thickness) of the cross-section."""
    a = np.linspace(0, 2 * np.pi, na + 1) + np.pi; ks = np.linspace(0, 1, len(prof)); P = np.empty((len(prof), na + 1, 3)); uv = np.empty((len(prof), na + 1, 2))
    circ = 0
    for r, (h, th) in enumerate(prof):
        s = s0 + (s1 - s0) * h; o = H + RO + RN * (s - (RN @ RO - RD)); d = ring_dir(a, np.zeros_like(a)); t = fit.ray(o, d, off); 
        t = np.convolve(np.concatenate([t[-5:-1], t, t[1:5]]), np.ones(5) / 5, 'same')[4:-4]; t = np.maximum(t, fit.ray(o, d, off * .55))
        P[r] = o + d * (t + th)[:, None]
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P[len(prof) // 2], axis=0), axis=1))]); n = round(L[-1] / STITCH / 8) * 8; acc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))])
    uv[..., 0] = L / L[-1] * n / 8; uv[..., 1] = (acc / (STITCH * .82) / 8)[:, None]
    return P, uv, n


def round_prof(th, n=5, inner=-.004):
    """Cross-section of a soft belt: inside edge -> round top -> outside -> round bottom, open towards the head."""
    a = np.linspace(-np.pi / 2, np.pi / 2, n * 2 + 1); return [(.5 + .5 * np.sin(q) * 1.0, inner + (th - inner) * np.cos(q)**.55) for q in a][::1]


def torus(c, ax, up, ra, rb, r, nu=20, nv=8):
    ax = Nrm(ax); up = Nrm(up - ax * np.dot(up, ax)); sd = np.cross(ax, up); u = np.linspace(0, 2 * np.pi, nu + 1); v = np.linspace(0, 2 * np.pi, nv + 1)
    c0 = np.cos(u)[:, None] * sd * ra + np.sin(u)[:, None] * up * rb; o = Nrm2(np.cos(u)[:, None] * sd / ra + np.sin(u)[:, None] * up / rb)
    P = c + c0[None] + (np.cos(v)[:, None, None] * o[None] + np.sin(v)[:, None, None] * ax) * r; L = 2 * np.pi * (ra + rb) / 2
    uv = np.stack(np.broadcast_arrays((u / (2 * np.pi) * round(L / STITCH) / 8)[None], (v / (2 * np.pi) * 6 / 8)[:, None]), -1); return P, uv
def Nrm2(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def ball(c, r, nu, nv, squash=(1, 1, 1), bump=None):
    u = np.linspace(0, 2 * np.pi, nu + 1); v = np.linspace(0, np.pi, nv + 1); d = np.stack([np.sin(v)[:, None] * np.sin(u), np.repeat(np.cos(v)[:, None], nu + 1, 1), np.sin(v)[:, None] * np.cos(u)], -1)
    rr = r if bump is None else r * bump(d); rr = rr[..., None] if np.ndim(rr) else rr
    return c + d * rr * np.array(squash), d, np.stack(np.broadcast_arrays(u / (2 * np.pi), (v / np.pi)[:, None]), -1)


def fur_ext(d, N, L, comb=(0, -1, 0), k=.35):
    """Fur direction and length for faux fur: outwards with a little comb."""
    f = Nrm2(np.asarray(comb, float) * k + N * .2); f = f - N * (f * N).sum(-1, keepdims=True); f = Nrm2(f); return np.concatenate([f, np.broadcast_to(np.asarray(L, float)[..., None] if np.ndim(L) else L, f.shape[:-1] + (1,))], -1)


# ------------------------------------------------------------------ hats
def crown(fit, na, nt, off, height, top_r, th0, slouch=0.0, puff=1.0):
    """Dome over the skull from elevation th0 to the top; never closer than `off` to the skin."""
    a = np.linspace(0, 2 * np.pi, na + 1) + np.pi; th = th0 + (np.pi / 2 - th0) * np.linspace(0, 1, nt + 1)**.92; A, Th = np.meshgrid(a, th); d = ring_dir(A, Th); o = H + RO
    r = fit.ray(o, d, off); ring = fit.ray(o, ring_dir(a, np.zeros_like(a)), off)[None]
    dome = 1 / np.sqrt((np.cos(Th) / (ring * puff))**2 + (np.sin(Th) / height)**2)                     # ellipsoid over the ring
    k = 40.0; R = np.log(np.exp(k * np.minimum(r, 1)) + np.exp(k * dome)) / k - np.log(2) / k * .5; R = np.maximum(R, r)
    P = o + d * R[..., None]; P = P - ez * (slouch * np.clip(Th / (np.pi / 2), 0, 1)**2)[..., None]
    P[-1] = P[-1].mean(0); return P, A, Th


def hat_bobble(fit, g, lod):
    q = 1 if lod == 0 else .62; na = int(44 * q); M = Part(); W = Part()
    P, uv, n = band(fit, -.040, .030, na, round_prof(.021, 5 if lod == 0 else 3), 0, .007); M.add(P, uv, RIB, 0, ao=ss(-.1, .35, np.linspace(0, 1, len(P)))[:, None] * np.ones(P.shape[1]) * .35 + .65, closed_u=True)
    C, A, Th = crown(fit, na, int(13 * q), .010, .180, 0, .08, slouch=.014, puff=.985); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C[:, na // 4], axis=0), axis=1))])
    cu = np.stack(np.broadcast_arrays((np.linspace(0, 1, na + 1) * n / 8)[None], (L / (STITCH * .82) / 8)[:, None]), -1); ao = ss(0, .05, L)[:, None] * .4 + .6; M.add(C, cu, KNIT, 1, ao=ao * np.ones(C.shape[1]), closed_u=True)
    # crocheted rims where the ears come through
    for sd in (1, -1):
        e = S.EAR * [sd, 1, 1]; up = S.EAR_UP * [sd, 1, 1]; out = S.EAR_OUT * [sd, 1, 1]; k = np.arange(0, .12, .002); ln = H + e + up * k[:, None]
        # height along the ear where the hat surface is: nearest crown point
        D = np.linalg.norm(C.reshape(-1, 3)[None] - ln[:, None], axis=2).min(1); h = k[D.argmin()]; c = H + e + up * h + out * .002
        T, tu = torus(c, up, out, .055, .036, .0095, int(20 * q), 6 if lod == 0 else 5); M.add(T, tu, RIB, 0, closed_u=True)
    top = C[-1, 0]; pc = top + RN * .040 - ez * .004; Bp, d, bu = ball(pc, .050, int(16 * q), int(9 * q))
    W.add(Bp, bu * [2.2, 1.1], YARN, 0, w='topper', closed_u=True, N=d, ext=fur_ext(Bp, d, .034, -RN, .25))
    M.emit(g, f'hat_bobble{lod}', dict(top=(pc - H).tolist())); W.emit(g, f'hat_bobble_fur{lod}')


def hat_headband(fit, g, lod):
    q = 1 if lod == 0 else .62; M = Part(); P, uv, n = band(fit, -.052, .024, int(48 * q), round_prof(.017, 5 if lod == 0 else 3), 0, .007)
    v = uv[..., 1]; uv[..., 1] = v - v[len(v) // 2, 0]; M.add(P, uv, KNIT, 2, closed_u=True, ao=np.ones(P.shape[:2]))
    M.emit(g, f'hat_headband{lod}')


def hat_earmuffs(fit, g, lod):
    q = 1 if lod == 0 else .62; M = Part(); W = Part(); cs = []
    for sd in (1, -1):
        c = H + np.array([.176 * sd, .188, -.082]); o = Nrm([.80 * sd, .52, -.02]); u = Nrm(np.cross(o, ez)); f = np.cross(u, o); cs.append((c, o))
        Bp, d, bu = ball(np.zeros(3), 1, int(20 * q), int(11 * q)); R = np.stack([u, o, f]); K = d * [.070, .046, .070]; Bp = c + K @ R; nn = Nrm2((d / [.070, .046, .070]) @ R)
        W.add(Bp, bu * [3.0, 1.6], FUR, 1, closed_u=True, N=nn, ext=fur_ext(Bp, nn, .026, (0, -1, -.4), .5))
        # moulded cap on the outside
        u2 = np.linspace(0, 2 * np.pi, int(20 * q) + 1); v2 = np.linspace(0, 1, 5); rr = .034 * np.sin(np.minimum(v2 * 1.9, np.pi / 2)); hh = .066 + .010 * np.array([1, .96, .75, .3, -.6])
        rr = np.array([0.0005, .020, .031, .035, .034]); D = c + (np.cos(u2)[None, :, None] * u + np.sin(u2)[None, :, None] * f) * rr[:, None, None] + o * hh[:, None, None]; M.add(D, np.zeros(D.shape[:2] + (2,)), PLASTIC, 1, closed_u=True)
    # sprung head band over the crown
    na = int(26 * q); a = np.linspace(-1, 1, na + 1); z0 = -.070; ang = a * 1.02; d = np.sin(ang)[:, None] * ex + np.cos(ang)[:, None] * ey; o = H + np.array([0, .02, z0]); t = fit.ray(o, d, .015); t = np.convolve(np.pad(t, 3, 'edge'), np.ones(7) / 7, 'valid'); t = np.maximum(t, fit.ray(o, d, .010)); t = t + .010 * np.abs(a)**3
    pr = [(-1, 0), (-1, .5), (-.75, 1), (0, 1.15), (.75, 1), (1, .5), (1, 0)]; B = np.stack([o + d * (t + .013 * h - .001)[:, None] + ez * .0165 * w for w, h in pr]); L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(B[3], axis=0), axis=1))])
    M.add(B, np.stack(np.broadcast_arrays((L / STITCH / 8)[None], (np.linspace(0, 5, 7) / 8)[:, None]), -1), RIB, 3)
    M.emit(g, f'hat_earmuffs{lod}'); W.emit(g, f'hat_earmuffs_fur{lod}')


def hat_goggles(fit, g, lod):
    q = 1 if lod == 0 else .62; M = Part(); P, uv, n = band(fit, -.018, .020, int(48 * q), round_prof(.0085, 4 if lod == 0 else 3), 0, .005); M.add(P, uv * [1, 1], STRAP, 4, closed_u=True)
    up = Nrm([0, .70, .71]); fw = Nrm(np.cross(ex, up)); fw = fw if fw[2] > 0 else -fw                    # lens looks up and forward, lying on the forehead
    c = H + np.array([0, .135, .066]); nu, nr = int(36 * q), 9
    def outline(a, k):
        x = np.cos(a); y = np.sin(a); s = (np.abs(x)**3.2 + np.abs(y)**3.2)**(-1 / 3.2); X = x * s * .128 * k; Y = y * s * .052 * k
        return X, Y - .012 * np.exp(-(X / .030)**2) * (Y < 0) * k * -1.0                                   # little nose notch at the lower edge
    a = np.linspace(0, 2 * np.pi, nu + 1)
    def surf(X, Y, off, bow=0.0):
        o = c + X[..., None] * ex + Y[..., None] * fw - up * .06; t = fit.ray(o, np.broadcast_to(up, o.shape), .004, far=.4); return o + up * (t + off)[..., None]
    X, Y = outline(a, 1.0); rim = surf(X, Y, 0); lift = .45 * (rim @ up).max() + .55 * (rim @ up)                 # rim is nearly flat but follows the skull at the sides
    rim = rim + up * (lift - rim @ up)[:, None]
    # soft padding down to the skin, frame, lens
    X2, Y2 = outline(a, .93); base = surf(X2, Y2, -.004); X3, Y3 = outline(a, 1.03); mid = rim + up * .012 + (X3 - X)[:, None] * ex + (Y3 - Y)[:, None] * fw; top = rim + up * .024; X4, Y4 = outline(a, .90); inn = rim + up * .027 + (X4 - X)[:, None] * ex + (Y4 - Y)[:, None] * fw
    fr = np.stack([base, base * .4 + (rim + up * .004) * .6, rim + up * .006, mid + up * .004, mid + up * .012, top + up * .002, inn, inn - up * .004]); M.add(fr[:3], np.stack(np.broadcast_arrays((a * 1.5)[None], np.linspace(0, .5, 3)[:, None]), -1), SUEDE, 2, closed_u=True, ao=np.full(fr[:3].shape[:2], .6)); M.add(fr[2:], np.zeros(fr[2:].shape[:2] + (2,)), PLASTIC, 0, closed_u=True)
    ks = np.linspace(1, 0, nr); ce = inn.mean(0); L = np.stack([ce + (inn - up * .003 - ce) * k + up * (.021 * (1 - k**2.2)) for k in ks]); L += up * 0; M.add(L, np.stack(np.broadcast_arrays((ks[:, None] * np.cos(a) * .5 + .5), (ks[:, None] * np.sin(a) * .5 + .5)), -1), LENS, 0, closed_u=True)
    # strap clips left and right, slider at the back
    for sd in (1, -1):
        p0 = rim[np.argmax(X * sd)] + up * .010; e = P[len(P) // 2]; j = np.argmin(np.linalg.norm(e - (p0 + np.array([.03 * sd, -.02, -.02])), axis=1)); p1 = e[j]; t = np.linspace(0, 1, 5)[:, None]; ln = p0 * (1 - t) + p1 * t; ln = fit.push(ln, .014); dr = Nrm2(np.gradient(ln, axis=0)); nr2 = fit.g(ln); sd2 = Nrm2(np.cross(dr, nr2))
        sec = [(-1, -.2), (-1, .6), (0, 1), (1, .6), (1, -.2)]; K = np.stack([ln + sd2 * .017 * u + nr2 * .009 * h for u, h in sec], 0); M.add(K, np.zeros(K.shape[:2] + (2,)), PLASTIC, 0)
    M.emit(g, f'hat_goggles{lod}')


def hat_yuzu(fit, g, lod):
    q = 1 if lod == 0 else .62; M = Part(); r = .072; y0 = fit.ray(H + np.array([0, .05, -.030]), ey[None], .006)[0]; c = H + np.array([0, .05 + y0 + r * .90, -.030])
    lob = lambda d: 1 + .012 * np.cos(np.arctan2(d[..., 0], d[..., 2]) * 9) * (1 - np.abs(d[..., 1]))**.5 + .016 * np.sin(d[..., 0] * 5 + 1) * np.sin(d[..., 2] * 4) - .13 * np.exp(-((1 - d[..., 1]) / .035)) - .05 * np.exp(-((1 + d[..., 1]) / .05))
    B, d, uv = ball(c, r, int(28 * q), int(18 * q), (1, .90, 1), lob); M.add(B, uv * [3, 1.5], PEEL, 0, w='topper', closed_u=True)
    top = c + ey * r * .90 * .88; t = np.linspace(0, 1, 5); u = np.linspace(0, 2 * np.pi, 8); st = np.stack([top + ey * (.026 * k) + ex * .008 * k * k + (np.cos(u)[:, None] * ex + np.sin(u)[:, None] * ez) * (.0058 - .0018 * k + .004 * (k == 0)) for k in t]); M.add(st, np.zeros(st.shape[:2] + (2,)), LEAF, 1, w='topper', closed_u=True)
    # one glossy leaf, folded along the midrib, both sides
    n = int(10 * q) + 2; s = np.linspace(0, 1, n); w = .027 * np.sin(np.pi * s**.80)**.9 + .0006; dr = Nrm([.75, 0, -.45]); sd = np.cross(dr, ey); cen = top + ey * (.018 + .030 * np.sin(s * 2.2))[:, None] + dr * (s * .092)[:, None]
    for top_side in (1, -1):
        Lf = np.stack([cen + sd * (w * k)[:, None] + ey * (.42 * w * abs(k))[:, None] + ey * .0006 * top_side for k in np.linspace(-1, 1, 5)]); M.add(Lf, np.stack(np.broadcast_arrays(s[None], np.linspace(0, 1, 5)[:, None]), -1), LEAF, 0, w='topper', flip=False, N=Nrm2(np.broadcast_to(ey * top_side, Lf.shape) + sd * top_side * -.5 * np.linspace(-1, 1, 5)[:, None, None]))
    M.emit(g, f'hat_yuzu{lod}')


def hat_ushanka(fit, g, lod):
    q = 1 if lod == 0 else .62; na = int(44 * q); M = Part(); W = Part()
    C, A, Th = crown(fit, na, int(12 * q), .032, .205, 0, .16, puff=1.04); seam = np.minimum(np.abs(((A / (np.pi / 2)) % 1) - .5) * 2, 1)
    C = C - fit.g(C) * (.006 * (1 - ss(0, .12, 1 - seam)) * np.cos(Th))[..., None]                       # stitched panels
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C[:, na // 4], axis=0), axis=1))]); M.add(C, np.stack(np.broadcast_arrays((np.linspace(0, 1, na + 1) * 6)[None], (L * 5.2)[:, None]), -1), SUEDE, 0, closed_u=True, ao=(ss(0, .08, L) * .5 + .5)[:, None] * np.ones(na + 1))
    # turned-up fur brim, higher at the front
    P, uv, n = band(fit, -.030, .058, na, round_prof(.036, 5 if lod == 0 else 3), 0, .010); a = np.linspace(0, 2 * np.pi, na + 1) + np.pi; front = np.clip(np.cos(a), 0, 1)**2; h = np.linspace(0, 1, len(P))[:, None]
    P = P + RN * (h * front * .040)[..., None] + RF * (h * front * .010)[..., None]; du = np.gradient(P, axis=1); du[:, 0] = du[:, -1] = P[:, 1] - P[:, -2]; N = Nrm2(np.cross(du, np.gradient(P, axis=0))); ce = H + RO
    if ((P - ce) * N).sum() < 0: N = -N
    W.add(P, np.stack(np.broadcast_arrays((np.linspace(0, 1, na + 1) * 11)[None], np.linspace(0, 2.0, len(P))[:, None]), -1), FUR, 1, closed_u=True, N=N, ext=fur_ext(P, N, .030, -RN, .7), ao=.55 + .45 * ss(0, .3, h) * np.ones(na + 1))
    # ear flaps: suede outside, thick fur border and lining
    for sd, bone in ((1, 'flapL'), (-1, 'flapR')):
        nu, nv = int(10 * q) + 2, int(12 * q) + 2; U, V = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 1, nv)); half = (.098 - .030 * V**2) * (1 - .55 * ss(.72, 1, V)); z = -.055 + U * half - .012 * V; y = .070 - .225 * V + .022 * V * U**2 * -1
        o = H + np.stack([np.zeros_like(z), y, z], -1); t = fit.ray(o, np.broadcast_to(ex * sd, o.shape), .012); t = np.maximum(t, np.maximum.accumulate(t * .985, axis=0)); I = o + ex * sd * t[..., None]
        edge = 1 - np.maximum(np.abs(U)**3, ss(.70, 1, V)**1.5); thick = .010 + .026 * np.sqrt(np.clip(edge, 0, 1)); O = I + ex * sd * thick[..., None]; w = 1 - ss(0, .30, V); WT = np.zeros(V.shape + (len(Rg.NAMES),), np.float32); WT[..., Rg.IDX['head']] = w; WT[..., Rg.IDX[bone]] = 1 - w
        no = Nrm2(np.cross(np.gradient(O, axis=1), np.gradient(O, axis=0))); no = no * np.sign((no * ex * sd).sum(-1, keepdims=True) + 1e-9); fringe = np.clip(1.25 - 1.7 * edge, .0, 1)
        k = edge > .30 if lod == 0 else edge > .25
        M.add(O + ex * sd * .003, np.stack([U * .55, V * 1.2], -1), SUEDE, 0, w=WT, N=no)
        # border: a fur strip that runs round the free edge
        path = np.concatenate([np.stack([np.zeros(nv - 1), np.arange(nv - 1)], 1), np.stack([np.arange(nu), np.full(nu, nv - 1)], 1), np.stack([np.full(nv - 1, nu - 1), np.arange(nv - 2, -1, -1)], 1)]).astype(int); pi, pj = path[:, 1], path[:, 0]; cen = (I[pi, pj] + O[pi, pj]) / 2 + ex * sd * .009; tn = Nrm2(np.gradient(cen, axis=0)); out = Nrm2(np.cross(tn, ex * sd)); mid = (I + O).mean((0, 1)) / 2; out = out * np.sign(((cen - mid) * out).sum(-1, keepdims=True).sum() + 1e-9)
        b = np.linspace(0, 2 * np.pi, 9 if lod == 0 else 7); R = np.stack([cen + out * (.019 * np.cos(x)) + ex * sd * (.021 * np.sin(x)) for x in b]); NN = np.stack([Nrm2(out * np.cos(x) + ex * sd * np.sin(x)) for x in b]); L2 = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(cen, axis=0), axis=1))])
        W.add(R, np.stack(np.broadcast_arrays((L2 * 9)[None], np.linspace(0, 1.1, len(b))[:, None]), -1), FUR, 1, w=np.broadcast_to(WT[pi, pj][None], (len(b),) + WT[pi, pj].shape).copy(), N=NN, ext=fur_ext(R, NN, .026, (0, -1, 0), .7))
        # lining seen from the front and below
        M.add(I - ex * sd * -.001, np.stack([U * .55, V * 1.2], -1), SUEDE, 1, w=WT, N=-no)
        # cord with a small tassel
        e0 = O[-1, nu // 2] - ex * sd * .010; t = np.linspace(0, 1, 6); u = np.linspace(0, 2 * np.pi, 7); rr = np.array([.005, .005, .005, .011, .013, .004]); cd = np.stack([e0 - ey * (.085 * k) + (np.cos(u)[:, None] * ex + np.sin(u)[:, None] * ez) * r for k, r in zip(t, rr)]); M.add(cd, np.stack(np.broadcast_arrays((u * .1)[None], t[:, None]), -1), YARN, 0, w=bone, closed_u=True)
    M.emit(g, f'hat_ushanka{lod}'); W.emit(g, f'hat_ushanka_fur{lod}')


# ------------------------------------------------------------------ scarves
SC = np.array([0, .842, -.015]); SF = Nrm([0, -.285, .958]); SN = Nrm(np.cross(SF, ex)); SN = SN if SN[1] > 0 else -SN       # ring under the chin, higher at the nape
KN = Rg.KNOT

def wrap(fit, M, na, nb, half, thick, lift, twist, phase, mat, pat, stitch, wob=.006, r0=.008):
    """One turn of cloth round the neck: a flattened tube with soft folds, resting on the coat."""
    a = np.linspace(0, 2 * np.pi, na + 1) + np.pi; d = np.cos(a)[:, None] * SF + np.sin(a)[:, None] * ex; o = SC + SN * (lift + twist * np.sin(a + phase))[:, None]
    rs = np.stack([fit.ray(o + SN * h, d, r0) for h in np.linspace(-half * .8, half * .8, 5)]); t = np.convolve(np.concatenate([rs.max(0)[-7:-1], rs.max(0), rs.max(0)[1:7]]), np.ones(7) / 7, 'same')[6:-6]; t = .22 * t + .78 * rs.min(0)
    b = np.linspace(0, 2 * np.pi, nb + 1); P = np.empty((nb + 1, na + 1, 3)); 
    for i, x in enumerate(b):
        h, w = np.sin(x), -np.cos(x); h2 = np.sign(h) * abs(h)**.8 * half * (1 + .07 * np.sin(3 * a + phase)); w2 = (w * .5 + .5) * thick * (1 + .16 * np.sin(2 * a + 1.3 + phase))
        fold = wob * np.sin(x * 3 + 2.0 * np.sin(a * 2 + phase)) * (w > -.2); s = o + SN * h2[:, None] if np.ndim(h2) else o + SN * h2
        tr = fit.ray(s, d, .004); P[i] = s + d * np.maximum(t + w2 + fold, tr + .010 + (w * .5 + .5) * thick * .75)[:, None]
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P[nb // 2], axis=0), axis=1))]); cr = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))]); n = round(cr[-1] / stitch); uv = np.empty((nb + 1, na + 1, 2)); uv[..., 0] = (cr / cr[-1] * n / 8)[:, None]; uv[..., 1] = L / (stitch * .82) / 8
    ao = .60 + .40 * (np.sin(b) * .35 + .65 - .35 * np.cos(b) * 0)[:, None] * np.ones(na + 1); ao = np.where((-np.cos(b) < -.3)[:, None], .4, ao); M.add(P, uv, mat, pat, w=fit.neckw(P), closed_u=True, ao=ao); return P


def tail(M, side, nodes, half, thick, nb, rows, stitch, mat, pat, fringe, frl, x0=0.0, root=True):
    """Hanging end, bound to `nodes` chain bones (TAIL_N nodes 9 cm apart in the bind pose)."""
    name = 'A' if side == 0 else 'B'; pos = np.stack([Rg.JOINTS[Rg.IDX[f'tail{name}{i}']][2] for i in range(8)])[:nodes]; ln = .09 * (nodes - 1); vs = np.linspace(0, 1, rows + 1); b = np.linspace(0, 2 * np.pi, nb + 1); P = np.empty((rows + 1, nb + 1, 3)); WT = np.zeros((rows + 1, nb + 1, len(Rg.NAMES)), np.float32)
    def wts(y):
        f = np.clip(y * (nodes - 1), 0, nodes - 1.0001); i = int(f); w = np.zeros(len(Rg.NAMES), np.float32); fr = f - i; w[Rg.IDX[f'tail{name}{i}']] = 1 - fr; w[Rg.IDX[f'tail{name}{min(i + 1, nodes - 1)}']] += fr; return w
    for r, v in enumerate(vs):
        c = pos[0] + np.array([0, -ln * v, 0]); gather = .60 + .40 * ss(0, .22, v); wd = half * gather; tk = thick * (1.35 - .35 * ss(0, .2, v)); cup = .010 * np.sin(b * 2)
        P[r] = c + np.stack([np.cos(b) * wd, np.zeros_like(b), np.sin(b) * tk * .5 * (1 + .0 * cup)], -1) + np.stack([0 * b, 0 * b, .006 * np.cos(np.cos(b) * 3.0 + r * .5)], -1); WT[r] = wts(v)
    L = vs * ln; n = round(4 * half / stitch); uv = np.empty((rows + 1, nb + 1, 2)); uv[..., 0] = b / (2 * np.pi) * n / 8; uv[..., 1] = (L - ln)[:, None] / (stitch * .82) / 8       # rows count from the free end, so end patterns sit right
    M.add(P, uv, mat, pat, w=WT, closed_u=True, ao=np.ones(P.shape[:2]))
    if fringe:
        we = wts(1.0); end = pos[0] + np.array([0, -ln, 0]); rng = np.random.default_rng(side)
        for i in range(fringe):
            x = (i / (fringe - 1) * 2 - 1) * half * .90; t = np.linspace(0, 1, 5); u = np.linspace(0, 2 * np.pi, 6); rr = np.array([.0062, .0078, .0052, .0062, .0030]) * (stitch / STITCH)**.5; sw = rng.normal(0, .006, 2)
            F = np.stack([end + np.array([x + sw[0] * k, .006 - frl * k, sw[1] * k]) + (np.cos(u)[:, None] * ex + np.sin(u)[:, None] * ez) * q for k, q in zip(t, rr)]); M.add(F, np.stack(np.broadcast_arrays((u * .12)[None], (t * .9)[:, None]), -1), YARN, 1, w=np.broadcast_to(we, F.shape[:2] + we.shape).copy(), closed_u=True)


def knot(fit, M, c, r, stitch, mat, pat):
    B, d, uv = ball(np.zeros(3), 1, 14, 9); K = d * r; K[..., 0] *= 1 + .12 * np.sin(d[..., 1] * 5); B = c + K; W = np.zeros(B.shape[:2] + (len(Rg.NAMES),), np.float32); w = fit.neckw(np.broadcast_to(c, (1, 1, 3)).copy())[0, 0]; W[:] = w; M.add(B, uv * [round(2 * np.pi * r[0] / stitch) / 8, 2 * r[1] * 1.5 / stitch / 8], mat, pat, w=W, closed_u=True)


def scarf_short(fit, g, lod):
    q = 1 if lod == 0 else .62; M = Part(); wrap(fit, M, int(40 * q), int(12 * q), .046, .034, .0, .004, .3, KNIT, 5, STITCH); knot(fit, M, KN + [-.012, .004, -.006], (.047, .040, .034), STITCH, KNIT, 0)
    for s in (0, 1): tail(M, s, 5, .047, .020, int(10 * q), int(9 * q) + 1, STITCH, KNIT, 6, 6 if lod == 0 else 4, .055)
    M.emit(g, f'scarf_short{lod}')


def scarf_long(fit, g, lod):
    q = 1 if lod == 0 else .62; M = Part(); wrap(fit, M, int(40 * q), int(12 * q), .050, .032, -.006, .010, .3, KNIT, 7, STITCH); wrap(fit, M, int(40 * q), int(10 * q), .032, .030, .034, -.016, 2.0, KNIT, 7, STITCH, r0=.026); knot(fit, M, KN + [-.012, .004, -.010], (.050, .042, .038), STITCH, KNIT, 0)
    for s in (0, 1): tail(M, s, 8, .056, .020, int(10 * q), int(18 * q), STITCH, KNIT, 7, 7 if lod == 0 else 4, .070)
    M.emit(g, f'scarf_long{lod}')


def scarf_chunky(fit, g, lod):
    q = 1 if lod == 0 else .62; M = Part(); st = STITCH * 2.1; wrap(fit, M, int(40 * q), int(14 * q), .062, .070, -.018, .012, .3, KNIT, 0, st, .010); wrap(fit, M, int(40 * q), int(12 * q), .046, .058, .046, -.020, 2.4, KNIT, 0, st, .008, r0=.024); knot(fit, M, KN + [-.012, .0, -.030], (.066, .056, .050), st, KNIT, 0)
    tail(M, 0, 6, .070, .046, int(10 * q), int(12 * q), st, KNIT, 8, 6 if lod == 0 else 4, .085); tail(M, 1, 5, .064, .044, int(10 * q), int(10 * q), st, KNIT, 8, 6 if lod == 0 else 4, .085)
    M.emit(g, f'scarf_chunky{lod}')


def main():
    fit = Fit(sys.argv[1]); g = Glb(); g.skeleton(Rg.JOINTS)
    for lod in (0, 1):
        print('LOD', lod)
        for f in (hat_bobble, hat_headband, hat_earmuffs, hat_goggles, hat_yuzu, hat_ushanka, scarf_short, scarf_long, scarf_chunky): f(fit, g, lod)
    p = os.path.join(ROOT, 'public/models/capybara/outfit.glb'); g.save(p); print('ring plane', RN.round(4).tolist(), round(RD + float(RN @ H), 4), os.path.getsize(p) // 1024, 'KB')


if __name__ == '__main__': main()

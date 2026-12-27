"""Bakes the fur textures from the sculpt: tens of thousands of tapered strands laid over the surface along the fur direction,
looked up per texel in 3D (so chart borders do not show). Writes public/textures/capybara/{fur,normal,region,marks}.webp
   python capy_bake.py <cache dir> [size]"""
import sys, os, time, pickle
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import distance_transform_edt, gaussian_filter
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
import capy_sculpt as S
import capy_rig as Rg

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..')); OUT = os.path.join(ROOT, 'public/textures/capybara')
T0 = time.time()
def log(*a): print(f'[{time.time()-T0:6.1f}]', *a, flush=True)


def raster(uv, F, size):
    """Triangle id and barycentrics for every covered texel."""
    tid = -np.ones((size, size), np.int32); bc = np.zeros((size, size, 3), np.float32); P = uv * size - .5
    for t, f in enumerate(F):
        a, b, c = P[f]; lo = np.floor(np.minimum(np.minimum(a, b), c)).astype(int); hi = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
        lo = np.maximum(lo, 0); hi = np.minimum(hi, size - 1)
        if (hi < lo).any(): continue
        x, y = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1)); den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9: continue
        w0 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den; w1 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den; w2 = 1 - w0 - w1
        m = np.minimum(np.minimum(w0, w1), w2) > -.02
        yy, xx = y[m], x[m]; tid[yy, xx] = t; bc[yy, xx] = np.stack([w0[m], w1[m], w2[m]], 1)
    return tid, bc


def strands(G, d, parts, rng):
    """Roots, spread evenly over the surface with density following the hair size. Returns sample points along each hair."""
    from skimage.measure import marching_cubes
    st = 1; V, F, _, _ = marching_cubes(d[::2, ::2, ::2], 0.0, spacing=(G.h * 2,) * 3); V = V + G.lo
    ar = np.linalg.norm(np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]), axis=1) / 2; c = V[F].mean(1)
    nm = G.grad(d, c); L = Rg.fur_length(c, nm, G, parts)
    ln = np.clip(L * .95, .0065, .040); wd = np.clip(ln * .085, .0009, .0030)            # hair clump length and half width on the skin
    dens = 3.6 / (ln * wd * 2); k = rng.poisson(ar * dens); ti = np.repeat(np.arange(len(F)), k); n = len(ti)
    a, b = rng.random((2, n)); s = a + b > 1; a[s], b[s] = 1 - a[s], 1 - b[s]
    p = V[F[ti, 0]] * (1 - a - b)[:, None] + V[F[ti, 1]] * a[:, None] + V[F[ti, 2]] * b[:, None]
    ln = ln[ti] * rng.uniform(.65, 1.3, n); wd = wd[ti] * rng.uniform(.6, 1.35, n); K = 6; pts = np.empty((n, K, 3), np.float32); dirs = np.empty((n, K, 3), np.float32)
    jit = rng.normal(0, .16, (n, 3))
    for i in range(K):
        nn = G.grad(d, p); p = p - nn * G.sample(d, p)[:, None]; pts[:, i] = p
        f = Rg.flow(p, nn, G, parts, .34) + jit; f -= nn * (f * nn).sum(1, keepdims=True); f /= np.linalg.norm(f, axis=1, keepdims=True); dirs[:, i] = f
        p = p + f * (ln / K)[:, None]
    return pts.astype(np.float32), dirs.astype(np.float32), ln.astype(np.float32), wd.astype(np.float32)


def main():
    cache = sys.argv[1]; size = int(sys.argv[2]) if len(sys.argv) > 2 else 2048
    vox, d, parts = pickle.load(open(os.path.join(cache, 'field.pkl'), 'rb')); G = S.Grid(vox); M = np.load(os.path.join(cache, 'mesh.npz')); V, N, F, uv, kind = (M[k] for k in ('V', 'N', 'F', 'uv', 'kind'))
    tid, bc = raster(uv, F, size); m = tid >= 0; log('raster', size, 'coverage', round(m.mean(), 3))
    f = F[tid[m]]; b = bc[m]; P = (V[f] * b[..., None]).sum(1).astype(np.float32); NI = (N[f] * b[..., None]).sum(1); NI /= np.linalg.norm(NI, axis=1, keepdims=True)
    kd = kind[f[:, 0]]; skin = kd == 0; Q = P.copy()
    for _ in range(3): nn = G.grad(d, Q); Q -= nn * np.clip(G.sample(d, Q), -.012, .012)[:, None]
    Q = np.where(skin[:, None], Q, P); NS = np.where(skin[:, None], G.grad(d, Q, .0055), NI); log('projected', len(Q))
    # ---- ambient occlusion from the field
    ao = np.zeros(len(Q), np.float32); rng = np.random.default_rng(5); dirs = rng.normal(size=(14, 3)); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
    for r in dirs:
        w = NS + r * .85; w /= np.linalg.norm(w, axis=1, keepdims=True); o = np.ones(len(Q), np.float32)
        for t in (.018, .045, .10, .20): o = np.minimum(o, np.clip(G.sample(d, Q + w * t + NS * .004) / (t * .55) + .12, 0, 1))
        ao += o / len(dirs)
    ao = np.where(kd == 0, ao, .85); log('ao', round(float(ao.mean()), 2))
    # ---- hair
    pts, hd, ln, wd = strands(G, d, parts, rng); n, K = pts.shape[:2]; log('strands', n)
    tree = cKDTree(pts.reshape(-1, 3)); hr = rng.random((n, 4)).astype(np.float32)
    H = np.zeros(len(Q), np.float32); lum = np.zeros(len(Q), np.float32); hue = np.zeros(len(Q), np.float32); best = np.full(len(Q), -1.0, np.float32)
    for c0 in range(0, len(Q), 400000):
        q = Q[c0:c0 + 400000]; _, ix = tree.query(q, k=22, workers=4); ix = ix.astype(np.int64)
        bb = np.full(len(q), -1.0, np.float32); hh = np.zeros(len(q), np.float32); ll = np.full(len(q), .30, np.float32); uu = np.full(len(q), .5, np.float32)
        for k in range(ix.shape[1]):
            i, s = ix[:, k] // K, ix[:, k] % K; e = q - pts[i, s]; dr = hd[i, s]; al = (e * dr).sum(1); t = (s + al / (ln[i] / K)) / K
            la = np.sqrt(np.maximum((e * e).sum(1) - al * al, 0)); tw = wd[i] * np.clip(1.15 - t, 0, 1)**.6 * np.clip(t * 6 + .4, 0, 1)
            ok = (la < tw) & (t > 0) & (t < 1) & (np.abs(al) < ln[i] / K * .75)
            rd = np.sqrt(np.maximum(1 - (la / np.maximum(tw, 1e-6))**2, 0)); pr = hr[i, 0] * .75 + t * .55
            bt = ok & (pr > bb); bb = np.where(bt, pr, bb); hh = np.where(bt, pr * .55 + rd * .45, hh)
            # dark root, banded middle, light tip: the agouti look of real guard hair
            lu = (.50 + .42 * np.clip(t * 1.5, 0, 1) + .22 * np.clip(t * 3 - 2, 0, 1)) * (.72 + .56 * hr[i, 1]) * (.70 + .30 * rd); ll = np.where(bt, lu, ll); uu = np.where(bt, hr[i, 2], uu)
        H[c0:c0 + 400000] = hh; lum[c0:c0 + 400000] = ll; hue[c0:c0 + 400000] = uu; best[c0:c0 + 400000] = bb
    log('hair looked up; uncovered', round(float((best < 0).mean()), 3))
    L = Rg.fur_length(Q, NS, G, parts); bare = Rg.ss(.0062, .0025, L); bare = np.where(skin, bare, 1); hue2 = np.clip(hue + .18 * Rg.vnoise(Q, 11, 8), 0, 1)
    lumS = .78 + .10 * Rg.vnoise(Q, 160, 9) + .08 * Rg.vnoise(Q, 330, 11); lum = lum * (1 - bare * .8) + lumS * bare * .8
    # wrinkles and pores on bare skin, hair relief elsewhere (metres)
    amp = np.clip(L * .10, .0005, .0032) * (1 - bare * .8)
    relief = (H - .5) * amp + bare * (.00035 * Rg.vnoise(Q, 160, 9) + .00025 * Rg.vnoise(Q, 330, 11))
    # ---- tangent space normal, same convention as three's derivative tangents (gradients of u and v)
    HF = np.zeros((size, size), np.float32); HF[m] = relief; ii = distance_transform_edt(~m, return_distances=False, return_indices=True); HF = HF[ii[0], ii[1]]; HF = gaussian_filter(HF, .55)
    gy, gx = np.gradient(HF); gx, gy = gx[m] * size, gy[m] * size                 # d height / d uv
    A, B, C = V[f[:, 0]], V[f[:, 1]], V[f[:, 2]]; e1, e2 = B - A, C - A; u1, u2 = uv[f[:, 1]] - uv[f[:, 0]], uv[f[:, 2]] - uv[f[:, 0]]
    FN = np.cross(e1, e2); ar = np.maximum((FN * FN).sum(1, keepdims=True), 1e-18); det = u1[:, 0] * u2[:, 1] - u1[:, 1] * u2[:, 0]; det = np.where(np.abs(det) < 1e-14, 1e-14, det)
    g1, g2 = np.cross(e2, FN) / ar, np.cross(FN, e1) / ar; gu = g1 * u1[:, :1] + g2 * u2[:, :1]; gv = g1 * u1[:, 1:] + g2 * u2[:, 1:]          # surface gradients of u, v
    nw = NS - (gu * gx[:, None] + gv * gy[:, None]); nw /= np.linalg.norm(nw, axis=1, keepdims=True); nw = np.where((kd == 2)[:, None], NI, nw)
    sc = 1 / np.sqrt(np.maximum((gu * gu).sum(1), (gv * gv).sum(1)))[:, None]; Tm = np.stack([gu * sc, gv * sc, NI], 2)       # columns
    tn = np.linalg.solve(Tm + np.eye(3) * 1e-7, nw[..., None])[..., 0]; tn[:, 2] = np.maximum(tn[:, 2], .15); tn /= np.linalg.norm(tn, axis=1, keepdims=True); log('normals')
    rg, gl = Rg.masks(Q, NS, G, parts, ao); mk = Rg.marks(Q, NS, G, parts)
    rg[kd == 1] = (0, .55, .30); rg[kd == 2] = 0; gl[kd > 0] = .5; mk[kd > 0] = 0
    os.makedirs(OUT, exist_ok=True)
    def save(name, arr, sz, q, lossless=False):
        im = np.zeros((size, size, 3), np.float32); im[m] = arr; im = im[ii[0], ii[1]]
        im = Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8))
        if sz != size: im = im.resize((sz, sz), Image.LANCZOS)
        p = os.path.join(OUT, name + '.webp'); im.save(p, quality=q, method=6, lossless=lossless); log(name, sz, os.path.getsize(p) // 1024, 'KB')
    # strand contrast fades in the region map edges too, so colour borders look like overlapping hair
    save('fur', np.stack([lum * .72, hue2, ao], 1), size, 90)
    save('normal', tn * .5 + .5, size, 90)
    save('region', rg, size // 2, 92); save('marks', np.stack([mk[:, 0], mk[:, 1], mk[:, 2]], 1), size // 2, 92)
    # gloss is packed with the bare-skin amount
    save('skin', np.stack([gl, bare, np.zeros(len(gl))], 1), size // 4, 88)


if __name__ == '__main__': main()

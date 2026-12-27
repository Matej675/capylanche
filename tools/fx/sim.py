"""Small 3D smoke solver + volume renderer (numba) for the lit flipbooks: smoke puff, powder snow burst, dense billow.

Every frame stores how the cloud looks when lit from three tilted directions (RGB) plus its opacity (A), so the game can
relight it with the real sun direction. The density weighted screen velocity is kept as motion vectors for smooth
blending between frames.

usage: sim.py <smoke|snow|billow> <outdir> [grid]
"""
import sys, time
import numpy as np
import scipy.fft as sf
from numba import njit, prange, set_num_threads

set_num_threads(2)
F = np.float32


@njit(parallel=True, fastmath=True, cache=True)
def advect(q, u, v, w, dt, out):
    n0, n1, n2 = q.shape
    for i in prange(n0):
        for j in range(n1):
            for k in range(n2):
                x = min(max(i - dt * u[i, j, k], 0.0), n0 - 1.001); y = min(max(j - dt * v[i, j, k], 0.0), n1 - 1.001); z = min(max(k - dt * w[i, j, k], 0.0), n2 - 1.001)
                a = int(x); b = int(y); c = int(z); fx = x - a; fy = y - b; fz = z - c
                out[i, j, k] = (((q[a, b, c] * (1 - fz) + q[a, b, c + 1] * fz) * (1 - fy) + (q[a, b + 1, c] * (1 - fz) + q[a, b + 1, c + 1] * fz) * fy) * (1 - fx)
                                + ((q[a + 1, b, c] * (1 - fz) + q[a + 1, b, c + 1] * fz) * (1 - fy) + (q[a + 1, b + 1, c] * (1 - fz) + q[a + 1, b + 1, c + 1] * fz) * fy) * fx)


@njit(parallel=True, fastmath=True, cache=True)
def correct(q, fwd, bwd, u, v, w, dt, out):
    """MacCormack step with clamping to the source cell: keeps the small curls that plain advection blurs away."""
    n0, n1, n2 = q.shape
    for i in prange(n0):
        for j in range(n1):
            for k in range(n2):
                r = fwd[i, j, k] + 0.5 * (q[i, j, k] - bwd[i, j, k])
                x = min(max(i - dt * u[i, j, k], 0.0), n0 - 1.001); y = min(max(j - dt * v[i, j, k], 0.0), n1 - 1.001); z = min(max(k - dt * w[i, j, k], 0.0), n2 - 1.001)
                a = int(x); b = int(y); c = int(z)
                lo = 1e9; hi = -1e9
                for p in range(2):
                    for s in range(2):
                        for t in range(2):
                            m = q[a + p, b + s, c + t]
                            if m < lo: lo = m
                            if m > hi: hi = m
                out[i, j, k] = min(max(r, lo), hi)


def mac(q, u, v, w, dt):
    a = np.empty_like(q); b = np.empty_like(q); o = np.empty_like(q)
    advect(q, u, v, w, dt, a); advect(a, u, v, w, -dt, b); correct(q, a, b, u, v, w, dt, o)
    return o


@njit(parallel=True, fastmath=True, cache=True)
def divergence(u, v, w, out):
    n0, n1, n2 = u.shape
    for i in prange(n0):
        for j in range(n1):
            for k in range(n2):
                out[i, j, k] = 0.5 * (u[min(i + 1, n0 - 1), j, k] - u[max(i - 1, 0), j, k] + v[i, min(j + 1, n1 - 1), k] - v[i, max(j - 1, 0), k] + w[i, j, min(k + 1, n2 - 1)] - w[i, j, max(k - 1, 0)])


@njit(parallel=True, fastmath=True, cache=True)
def subgrad(p, u, v, w):
    n0, n1, n2 = u.shape
    for i in prange(n0):
        for j in range(n1):
            for k in range(n2):
                u[i, j, k] -= 0.5 * (p[min(i + 1, n0 - 1), j, k] - p[max(i - 1, 0), j, k])
                v[i, j, k] -= 0.5 * (p[i, min(j + 1, n1 - 1), k] - p[i, max(j - 1, 0), k])
                w[i, j, k] -= 0.5 * (p[i, j, min(k + 1, n2 - 1)] - p[i, j, max(k - 1, 0)])


@njit(parallel=True, fastmath=True, cache=True)
def vorticity(u, v, w, eps):
    n0, n1, n2 = u.shape
    ox = np.zeros_like(u); oy = np.zeros_like(u); oz = np.zeros_like(u); m = np.zeros_like(u)
    for i in prange(1, n0 - 1):
        for j in range(1, n1 - 1):
            for k in range(1, n2 - 1):
                a = 0.5 * (w[i, j + 1, k] - w[i, j - 1, k] - v[i, j, k + 1] + v[i, j, k - 1])
                b = 0.5 * (u[i, j, k + 1] - u[i, j, k - 1] - w[i + 1, j, k] + w[i - 1, j, k])
                c = 0.5 * (v[i + 1, j, k] - v[i - 1, j, k] - u[i, j + 1, k] + u[i, j - 1, k])
                ox[i, j, k] = a; oy[i, j, k] = b; oz[i, j, k] = c; m[i, j, k] = np.sqrt(a * a + b * b + c * c)
    for i in prange(2, n0 - 2):
        for j in range(2, n1 - 2):
            for k in range(2, n2 - 2):
                gx = m[i + 1, j, k] - m[i - 1, j, k]; gy = m[i, j + 1, k] - m[i, j - 1, k]; gz = m[i, j, k + 1] - m[i, j, k - 1]
                l = 1.0 / (np.sqrt(gx * gx + gy * gy + gz * gz) + 1e-5); gx *= l; gy *= l; gz *= l
                u[i, j, k] += eps * (gy * oz[i, j, k] - gz * oy[i, j, k]); v[i, j, k] += eps * (gz * ox[i, j, k] - gx * oz[i, j, k]); w[i, j, k] += eps * (gx * oy[i, j, k] - gy * ox[i, j, k])


@njit(parallel=True, fastmath=True, cache=True)
def smooth(q, a, out):
    """Removes the odd-even pattern that central differences cannot see."""
    n0, n1, n2 = q.shape
    for i in prange(n0):
        for j in range(n1):
            for k in range(n2):
                if i == 0 or j == 0 or k == 0 or i == n0 - 1 or j == n1 - 1 or k == n2 - 1: out[i, j, k] = q[i, j, k] * .9
                else: out[i, j, k] = q[i, j, k] * (1 - a) + a / 6 * (q[i - 1, j, k] + q[i + 1, j, k] + q[i, j - 1, k] + q[i, j + 1, k] + q[i, j, k - 1] + q[i, j, k + 1])


def noise3(n, beta, rng, lo=0):
    """Gaussian random field with a power-law spectrum."""
    k = np.fft.fftfreq(n) * n; kz = np.fft.rfftfreq(n) * n
    kk = np.sqrt(k[:, None, None] ** 2 + k[None, :, None] ** 2 + kz[None, None, :] ** 2); kk[0, 0, 0] = 1
    a = kk ** (-beta / 2); a[kk < lo] = 0; a[0, 0, 0] = 0
    f = sf.rfftn(rng.standard_normal((n, n, n)).astype(F), workers=2) * a
    q = sf.irfftn(f, s=(n, n, n), workers=2).astype(F)
    return q / q.std()


@njit(parallel=True, fastmath=True, cache=True)
def sweep(d, dx, dy, ds, od):
    """Optical depth towards a light in front (+z), sheared plane by plane."""
    n0, n1, n2 = d.shape
    od[:, :, n2 - 1] = d[:, :, n2 - 1] * ds
    for k in range(n2 - 2, -1, -1):
        for i in prange(n0):
            for j in range(n1):
                x = i + dx; y = j + dy
                if x < 0 or y < 0 or x > n0 - 1.01 or y > n1 - 1.01: s = 0.0
                else:
                    a = int(x); b = int(y); fx = x - a; fy = y - b
                    s = (od[a, b, k + 1] * (1 - fx) + od[a + 1, b, k + 1] * fx) * (1 - fy) + (od[a, b + 1, k + 1] * (1 - fx) + od[a + 1, b + 1, k + 1] * fx) * fy
                od[i, j, k] = s + d[i, j, k] * ds


@njit(parallel=True, fastmath=True, cache=True)
def view(d, l0, l1, l2, u, v, half, sig, res):
    """Orthographic view along -z, front to back. Returns res x res x (L0,L1,L2,alpha,mvx,mvy)."""
    n0, n1, n2 = d.shape; out = np.zeros((res, res, 6), np.float32)
    cx = n0 / 2; cy = n1 / 2; st = 0.5
    for py in prange(res):
        for px in range(res):
            x = cx + ((px + 0.5) / res * 2 - 1) * half; y = cy + (1 - (py + 0.5) / res * 2) * half
            if x < 0 or y < 0 or x > n0 - 1.01 or y > n1 - 1.01: continue
            a = int(x); b = int(y); fx = x - a; fy = y - b
            w00 = (1 - fx) * (1 - fy); w10 = fx * (1 - fy); w01 = (1 - fx) * fy; w11 = fx * fy
            T = 1.0; c0 = 0.0; c1 = 0.0; c2 = 0.0; mu = 0.0; mv = 0.0
            z = n2 - 1.02
            while z > 0 and T > 0.004:
                c = int(z); fz = z - c
                def_ = 0.0
                q = (d[a, b, c] * w00 + d[a + 1, b, c] * w10 + d[a, b + 1, c] * w01 + d[a + 1, b + 1, c] * w11) * (1 - fz) + (d[a, b, c + 1] * w00 + d[a + 1, b, c + 1] * w10 + d[a, b + 1, c + 1] * w01 + d[a + 1, b + 1, c + 1] * w11) * fz
                if q > 1e-4:
                    al = 1 - np.exp(-sig * q * st); wt = T * al
                    c0 += wt * (l0[a, b, c] * w00 + l0[a + 1, b, c] * w10 + l0[a, b + 1, c] * w01 + l0[a + 1, b + 1, c] * w11)
                    c1 += wt * (l1[a, b, c] * w00 + l1[a + 1, b, c] * w10 + l1[a, b + 1, c] * w01 + l1[a + 1, b + 1, c] * w11)
                    c2 += wt * (l2[a, b, c] * w00 + l2[a + 1, b, c] * w10 + l2[a, b + 1, c] * w01 + l2[a + 1, b + 1, c] * w11)
                    mu += wt * u[a, b, c]; mv += wt * v[a, b, c]; T *= 1 - al
                z -= st
            al = 1 - T; inv = 1 / max(al, 1e-5)
            out[py, px, 0] = c0 * inv; out[py, px, 1] = c1 * inv; out[py, px, 2] = c2 * inv; out[py, px, 3] = al
            out[py, px, 4] = mu * inv; out[py, px, 5] = -mv * inv
    return out


# light directions in the picture plane basis: right-up, left-up, down, all tilted towards the viewer
B = np.array([[0.7071, 0.4082, 0.5774], [-0.7071, 0.4082, 0.5774], [0.0, -0.8165, 0.5774]])


def shade(d, sig):
    out = []
    for b in B:
        od = np.zeros_like(d); sweep(d, b[0] / b[2], b[1] / b[2], 1 / b[2], od)
        od *= sig
        # three scattering octaves: light creeps into snow and smoke instead of stopping at the surface
        out.append(0.55 * np.exp(-od) + 0.28 * np.exp(-0.33 * od) + 0.17 * np.exp(-0.09 * od))
    return out


def run(kind, outdir, n):
    rng = np.random.default_rng({'smoke': 5, 'snow': 11, 'billow': 21}[kind])
    ax = (np.arange(n) - n / 2 + 0.5) / n
    X, Y, Z = np.meshgrid(ax, ax, ax, indexing='ij'); X = X.astype(F); Y = Y.astype(F); Z = Z.astype(F)
    R = np.sqrt(X * X + Y * Y + Z * Z)
    n1 = noise3(n, 3.4, rng, 2); n2 = noise3(n, 3.0, rng, 5)
    cfg = {'smoke': dict(r=.14, burst=3.2, turb=2.6, buoy=.02, vort=.16, steps=96, first=6, sig=.42, half=.47, dens=1.0),
           'snow': dict(r=.12, burst=4.2, turb=3.2, buoy=0, vort=.22, steps=72, first=5, sig=.34, half=.48, dens=1.0),
           'billow': dict(r=.21, burst=2.0, turb=2.2, buoy=.03, vort=.12, steps=80, first=10, sig=.75, half=.46, dens=1.0)}[kind]
    r = cfg['r']
    # many small overlapping blobs: gives lobes from the very first frame
    d = np.zeros((n, n, n), F)
    blobs = {'smoke': 26, 'snow': 46, 'billow': 34}[kind]
    for _ in range(blobs):
        p = rng.normal(size=3); p /= np.linalg.norm(p); p *= r * rng.uniform(.25, 1.05); rr = r * rng.uniform(.3, .62)
        q = np.sqrt((X - p[0]) ** 2 + (Y - p[1]) ** 2 + (Z - p[2]) ** 2) + n2 * rr * .10
        d = np.maximum(d, np.clip((rr - q) / (rr * .25), 0, 1))
    if kind == 'snow': d *= np.clip(.55 + .6 * n2, 0, 1.6)
    scale = n / 128
    pot = [noise3(n, 3.8, rng, 2) for _ in range(3)]
    u = np.gradient(pot[2], axis=1) - np.gradient(pot[1], axis=2); v = np.gradient(pot[0], axis=2) - np.gradient(pot[2], axis=0); w = np.gradient(pot[1], axis=0) - np.gradient(pot[0], axis=1)
    s = np.sqrt((u * u + v * v + w * w).mean()); env = np.exp(-(R / (r * 1.7)) ** 2)
    u = (u / s * cfg['turb'] * env * scale).astype(F); v = (v / s * cfg['turb'] * env * scale).astype(F); w = (w / s * cfg['turb'] * env * scale).astype(F)
    # expansion of the burst comes from a divergence source, so it stays physically plausible
    k1 = np.pi * np.arange(n) / n
    # eigenvalues of the wide central-difference laplacian used by divergence()/subgrad()
    e = -np.sin(k1) ** 2
    E3 = (e[:, None, None] + e[None, :, None] + e[None, None, :]).astype(F); E3[np.abs(E3) < 2e-3] = -1e9; E3 = np.minimum(E3, -0.0) - .06 * (np.sin(k1 / 2) ** 8)[:, None, None].astype(F) - .06 * (np.sin(k1 / 2) ** 8)[None, :, None].astype(F) - .06 * (np.sin(k1 / 2) ** 8)[None, None, :].astype(F)
    src = np.exp(-(R / r) ** 2).astype(F) * np.clip(1 + .8 * n1, 0, 3)
    frames = []; T = cfg['steps']; pick = np.linspace(cfg['first'], T, 16)
    pick = cfg['first'] + (T - cfg['first']) * (np.linspace(0, 1, 16) ** 1.25)
    ip = 0; div = np.empty_like(d); prev_t = None; t0 = time.time()
    for it in range(T + 1):
        while ip < 16 and it >= pick[ip] - .5:
            dd = d * cfg['dens']
            # crisp folds for snow and billow: sharpen density
            if kind == 'billow': dd = np.clip((dd - .12) / .5, 0, 1) ** 1.2
            if kind == 'snow': dd = np.clip(dd - .02, 0, 2) ** 1.15 * 1.25
            sig = cfg['sig'] * 128 / n
            L = shade(dd, sig * (.55 if kind != 'billow' else .6))
            gap = (pick[min(ip + 1, 15)] - pick[ip]) if ip < 15 else (pick[15] - pick[14])
            half = cfg['half'] * n
            f = view(dd, L[0], L[1], L[2], u, v, half, sig, 512)
            f[..., 4:] *= gap / (2 * half)      # in frame widths until the next key frame
            frames.append(f); ip += 1
        q = np.exp(-(it / (T * .13)) ** 2) * cfg['burst'] / (r * 40) * .35
        if cfg['buoy']: v += (cfg['buoy'] * d * scale).astype(F)
        vorticity(u, v, w, cfg['vort'] * (.35 + .65 * np.exp(-it / 60)))
        divergence(u, v, w, div)
        rhs = div - (q * src).astype(F)
        p = sf.idctn(sf.dctn(rhs, type=2, workers=2) / E3, type=2, workers=2).astype(F)
        subgrad(p, u, v, w)
        drag = np.float32(1 - (.012 if kind != 'snow' else .03)); 
        u2 = mac(u, u, v, w, 1.) * drag; v2 = mac(v, u, v, w, 1.) * drag; w2 = mac(w, u, v, w, 1.) * drag
        d = mac(d, u, v, w, 1.)
        smooth(u2, .10, u); smooth(v2, .10, v); smooth(w2, .10, w)
        d *= np.float32({'smoke': .992, 'snow': .985, 'billow': .998}[kind])
        if it % 20 == 0: print(kind, it, f'{time.time() - t0:.0f}s max|u|={np.abs(u).max():.2f} d={d.sum() / n**3:.4f}', flush=True)
    np.save(f'{outdir}/{kind}.npy', np.array(frames, np.float16))


if __name__ == '__main__':
    run(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 160)

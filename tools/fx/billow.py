"""Clouds: dense rolling powder for the avalanche, softer smoke and torn-up snow spray, built directly as a volume instead of simulated: lobes on lobes on lobes that swell, turn over and fray.
Same output as sim.py (16 frames: light from three sides, opacity, motion), so pack.py takes them as its layers.
usage: billow.py <billow|smoke|snow> <outdir> [grid]"""
import sys, math, numpy as np
from numba import njit, prange
from sim import shade, view
F = np.float32

@njit(fastmath=True, cache=True)
def h(i, j, k):
    q = (i * 374761393 + j * 668265263 + k * 2147483647) & 0xffffffff; q = ((q ^ (q >> 13)) * 1274126177) & 0xffffffff; q = q ^ (q >> 16); return q
@njit(fastmath=True, cache=True)
def gr(q, x, y, z):
    a = (q & 1023) / 1023 * 6.2831853; b = ((q >> 10) & 1023) / 1023 * 2 - 1; s = math.sqrt(1 - b * b); return s * math.cos(a) * x + s * math.sin(a) * y + b * z
@njit(fastmath=True, cache=True)
def perlin(x, y, z):
    i = math.floor(x); j = math.floor(y); k = math.floor(z); x -= i; y -= j; z -= k; i = int(i) + 4096; j = int(j) + 4096; k = int(k) + 4096
    u = x * x * x * (x * (x * 6 - 15) + 10); v = y * y * y * (y * (y * 6 - 15) + 10); w = z * z * z * (z * (z * 6 - 15) + 10); r = 0.0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): r += (u if a else 1 - u) * (v if b else 1 - v) * (w if c else 1 - w) * gr(h(i + a, j + b, k + c), x - a, y - b, z - c)
    return r * 1.5

@njit(parallel=True, fastmath=True, cache=True)
def field(n, C, R, t, soft, fold, freq, out):
    for i in prange(n):
        for j in range(n):
            for k in range(n):
                x = (i + .5) / n - .5; y = (j + .5) / n - .5; z = (k + .5) / n - .5; D = 9.0
                for m in range(len(C)):   # rounded union of the lobes
                    d = math.sqrt((x - C[m, 0]) ** 2 + (y - C[m, 1]) ** 2 + (z - C[m, 2]) ** 2) - C[m, 3]; q = max(.06 * R / .4 - abs(d - D), 0.0) / (.06 * R / .4); D = min(d, D) - q * q * .015 * R / .4
                if D > .16: out[i, j, k] = 0; continue
                px = x / R; py = y / R; pz = z / R; f = freq; a = fold * R; dd = 0.0; T = t * .55
                for o in range(5):        # folded noise pushes round heads outwards and leaves sharp creases
                    nn = abs(perlin(px * f + 3.7 * o, py * f - T, pz * f + T * .6 + 11 * o)); dd += a * (min(nn * 2.0, 1.0) - .32)
                    px, py, pz = .36 * px + .48 * py - .8 * pz, -.8 * px + .6 * py, .48 * px + .64 * py + .6 * pz; f *= 2.05; a *= .55; T *= 1.4
                q = (dd - D) / soft; out[i, j, k] = 0 if q <= 0 else (1 if q >= 1 else q * q * (3 - 2 * q))

KIND = {  # seed, fold strength, size of the folds, edge at birth and at the end, density, how much it thins out
    'billow': (4, .155, 1.9, .034, .085, .55, .35), 'smoke': (9, .175, 1.75, .045, .16, .30, .55),
    'snow': (15, .30, 2.9, .035, .13, .34, .62)}

def run(kind, outdir, n=176):
    seed, fold, freq, s0, s1, dens, thin = KIND[kind]; rng = np.random.default_rng(seed); K = 18; q = np.arange(K) + .5; ph = np.arccos(1 - 2 * q / K); th = np.pi * (1 + 5 ** .5) * q
    dirs = np.column_stack([np.sin(ph) * np.cos(th), np.cos(ph), np.sin(ph) * np.sin(th)]) + rng.normal(size=(K, 3)) * .22; dirs /= np.linalg.norm(dirs, axis=1)[:, None]; dist = rng.uniform(.46, .70, K); rad = rng.uniform(.30, .50, K); frames = []; d = np.zeros((n, n, n), F)
    rr = lambda q: .215 + .17 * (1 - math.exp(-2.2 * q)) / (1 - math.exp(-2.2)); half = .5 * n
    ax = (np.arange(n) - n / 2 + .5).astype(F); X = np.broadcast_to(ax[:, None, None], (n, n, n)); Y = np.broadcast_to(ax[None, :, None], (n, n, n))
    for f in range(16):
        t = f / 15; R = rr(t); C = np.zeros((K + 1, 4)); C[0, 3] = R * .62
        for m in range(K): C[m + 1, :3] = dirs[m] * dist[m] * R * (.94 + .08 * math.sin(m * 2.3 + t * 2)); C[m + 1, 3] = rad[m] * R * (.94 + .10 * math.cos(m * 1.7 + t * 2.6))
        field(n, C.astype(np.float64), R, t * 2.2, s0 + (s1 - s0) * t, fold, freq, d); dd = d * F(1.0 - thin * t); sig = dens * 128 / n; L = shade(dd, sig * .5); g = rr(min(1, t + 1 / 15)) / R - 1
        q = view(dd, L[0], L[1], L[2], (X * F(g)).copy(), (Y * F(g)).copy(), half, sig, 512); q[..., 4:] /= 2 * half; frames.append(q)
        e = np.concatenate([q[:4, :, 3].ravel(), q[-4:, :, 3].ravel(), q[:, :4, 3].ravel(), q[:, -4:, 3].ravel()]).max(); print(kind, f, f'R {R:.3f} cover {q[..., 3].mean():.2f} at the border {e:.2f}', flush=True)
    np.save(f'{outdir}/{kind}.npy', np.array(frames, np.float16))

if __name__ == '__main__': run(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 176)

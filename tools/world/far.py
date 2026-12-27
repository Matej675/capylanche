# Distant mountains: eroded height field -> height image, normal + snow image, baked sun shadow + ambient occlusion.
# usage: far.py <erode binary> <work dir> <name> <seed> <sunYaw deg> <sunEl deg> [peak metres]
import sys, subprocess, numpy as np, os
from PIL import Image
from scipy.ndimage import zoom, gaussian_filter, map_coordinates
ERO, W, NAME, SEED, YAW, EL = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), float(sys.argv[5]), float(sys.argv[6]); PEAK = float(sys.argv[7]) if len(sys.argv) > 7 else 1750
SIZE = 20000.0; OUT = os.path.join(os.path.dirname(__file__), '../../public/textures/world'); rng = np.random.default_rng(SEED)
def noise(n, cells, octaves=5, gain=0.5):
    out = np.zeros((n, n), np.float32); a = 1
    for o in range(octaves):
        c = min(cells * 2 ** o, n); g = rng.standard_normal((c + 3, c + 3)).astype(np.float32); y, x = np.mgrid[0:n, 0:n] / n * c + 1
        out += a * map_coordinates(g, [y, x], order=3, mode='nearest'); a *= gain
    return out
def run(h, u, it, n):
    h.astype(np.float32).tofile(f'{W}/h.f32'); u.astype(np.float32).tofile(f'{W}/u.f32'); subprocess.run([ERO, str(n), f'{W}/h.f32', f'{W}/o.f32', str(it), str(SIZE / n), f'{W}/u.f32'], check=True, timeout=900); return np.fromfile(f'{W}/o.f32', np.float32).reshape(n, n)
n = 256; y, x = np.mgrid[0:n, 0:n] / n - 0.5; r = np.hypot(x, y * 0.86); corridor = np.exp(-(x / 0.05) ** 2) * (y > 0)
belt = noise(n, 5, 3, 0.6); belt = np.clip((belt - belt.min()) / np.ptp(belt), 0, 1)
u = (0.18 + belt ** 1.6 * 2.2) * (1 - 0.9 * corridor) * np.clip((r - 0.06) / 0.10, 0.02, 1) * np.clip((0.56 - np.maximum(abs(x), abs(y))) / 0.08, 0, 1); u *= 0.0011
h = np.maximum(0, noise(n, 14, 5) * 130 + 120) * np.clip((r - 0.05) / 0.1, 0, 1)
h = run(h, u, 700, 256)
for m, it in ((512, 90), (1024, 24)):
    h = zoom(h, 2, order=1) + noise(m, 48, 4) * 5; u = zoom(u, 2, order=1)
    if m == 1024:                                                   # alpine buttresses: sharp ribs on every steep flank, before the last erosion pass
        k = np.percentile(h, 99.9) / PEAK; gy, gx = np.gradient(gaussian_filter(h, 5), SIZE / m); flank = np.clip(np.hypot(gx, gy) / k / 0.45, 0, 1) * np.clip(h / k / 260, 0, 1)
        a = noise(m, 34, 2); b = noise(m, 78, 2); rib = lambda q, w: 1 - np.minimum(1, np.abs(q) / (w * q.std()))
        h += k * flank * (150 * rib(a, 1.1) + 70 * rib(b, 1.1))
    h = run(h, u, it, m)
n = 1024; h -= np.percentile(h, 1); h *= PEAK / np.percentile(h, 99.9)
h += 0.8 * np.clip(h - gaussian_filter(h, 4), 0, 70) * np.clip(h / 300, 0, 1)      # crests come to an edge
print('height', h.min(), np.median(h), h.max())
# geometry
g = h; q = np.clip(g / 2600 * 65535, 0, 65535).astype(np.uint16)
Image.fromarray(np.dstack([q >> 8, q & 255, np.zeros_like(q)]).astype(np.uint8)).save(f'{OUT}/far_{NAME}_h.png', optimize=True)
# detail at 2048 with fine ribs that follow the slope
H = zoom(h, 2, order=3); d = SIZE / 2048; fy, fx = np.gradient(gaussian_filter(H, 4), d); crag = np.clip((np.hypot(fx, fy) - 0.35) / 0.5, 0, 1)
q = noise(2048, 150, 4, 0.6); H += noise(2048, 256, 4, 0.55) * 2.6 + crag * (1 - np.minimum(1, np.abs(q) / (1.2 * q.std()))) * 26      # broken rock on the steep flanks
gy, gx = np.gradient(H, d); inv = 1 / np.sqrt(1 + gx * gx + gy * gy); nx, nz = -gx * inv, -gy * inv
smy, smx = np.gradient(gaussian_filter(H, 3), d); steep = np.hypot(smx, smy) + np.hypot(gx, gy) * 0.35
rel = gaussian_filter(H, 5) - gaussian_filter(H, 26); T = np.clip(gaussian_filter(steep, 60) * 1.04, np.percentile(steep, 30), np.percentile(steep, 62)); print('steep', np.percentile(steep, (10, 30, 50, 62, 80)).round(2));   # every range shows rock on its own steepest faces
snow = 1 - np.clip((steep - T - 0.16 * noise(2048, 90, 5, 0.6) - np.clip(-rel / 60, -0.25, 0.4)) / (0.22 * T), 0, 1); snow = np.maximum(snow, np.clip((60 - H) / 120, 0, 1))
Image.fromarray((np.dstack([nx * 0.5 + 0.5, nz * 0.5 + 0.5, snow]) * 255 + 0.5).astype(np.uint8)).resize((1536, 1536), Image.LANCZOS).save(f'{OUT}/far_{NAME}_n.webp', quality=88, method=6)
# sun shadow by marching towards the sun, ambient occlusion from relative height
sx, sz, te = np.sin(np.radians(YAW)), np.cos(np.radians(YAW)), np.tan(np.radians(EL)); L = h.copy(); yy, xx = np.mgrid[0:n, 0:n].astype(np.float32); sh = np.ones((n, n), np.float32); px = SIZE / n
for k in range(1, 200):
    t = k * (1 + k * 0.012); s = map_coordinates(h, [yy + sz * t, xx + sx * t], order=1, mode='nearest') - te * t * px; sh = np.minimum(sh, np.clip(1 - (s - h - 4) / (6 + t * 0.6), 0, 1))
ao = np.clip(1 + np.minimum(0, gaussian_filter(h, 2) - gaussian_filter(h, 14)) / 260, 0.35, 1) * np.clip(1 + np.minimum(0, gaussian_filter(h, 1) - gaussian_filter(h, 4)) / 60, 0.5, 1)
Image.fromarray((np.dstack([gaussian_filter(sh, 0.7), ao, np.zeros_like(ao)]) * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/far_{NAME}_s.webp', quality=86, method=6)
# quick look
light = np.clip(nx * sx * np.cos(np.radians(EL)) + inv * np.sin(np.radians(EL)) + nz * sz * np.cos(np.radians(EL)), 0, 1) * zoom(sh, 2, order=1)
Image.fromarray((np.clip((0.25 + light) * (0.45 + 0.55 * snow), 0, 1) * 255).astype(np.uint8)).resize((1024, 1024)).save(f'{W}/look.png')

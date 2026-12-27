# Repaints the four "snow grains" cells of the finished effect sheet: fine broken crumbs with a little dust instead of round beads.
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
B = 'public/textures/fx/'; rgb = np.array(Image.open(B + 'fx_rgb.webp').convert('RGB')); a = np.array(Image.open(B + 'fx_a.webp').convert('RGB'))
C, K, Y0 = 128, 4, 1024 * 5; N = C * K; rng = np.random.default_rng(11); yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
for i, (count, big, spread) in enumerate([(150, 2.5, .21), (190, 1.7, .25), (120, 3.0, .18), (230, 1.4, .27)]):
    h = np.zeros((N, N), np.float32)
    for _ in range(count):
        r = K * (0.55 + big * rng.random() ** 3.2); x, y = N / 2 + rng.normal(0, spread * N, 2) * 0.72
        if abs(x - N / 2) > N * .45 or abs(y - N / 2) > N * .45: continue
        x0, x1, y0, y1 = int(max(0, x - r * 2)), int(min(N, x + r * 2 + 1)), int(max(0, y - r * 2)), int(min(N, y + r * 2 + 1)); X, Y = xx[y0:y1, x0:x1] - x, yy[y0:y1, x0:x1] - y
        t = np.arctan2(Y, X); p = rng.random(3) * 6.28; e = r * (1 + .32 * np.sin(2 * t + p[0]) + .22 * np.sin(3 * t + p[1]) + .16 * np.sin(5 * t + p[2])); d = np.hypot(X, Y) / e
        h[y0:y1, x0:x1] = np.maximum(h[y0:y1, x0:x1], np.clip((1.12 - d) * 2.2, 0, 1) * (0.55 + 0.45 * r / (K * 3)))
    cov = np.clip(h * 2.2, 0, 1); n = gaussian_filter(rng.normal(0, 1, (N, N)), 18); n = n / n.std(); dust = np.clip(.5 + .35 * n, 0, 1) * np.exp(-((xx - N / 2) ** 2 + (yy - N / 2) ** 2) / (2 * (.17 * N) ** 2)) * .42
    al = np.clip(np.maximum(cov, dust), 0, 1); edge = np.clip((N / 2 - np.maximum(abs(xx - N / 2), abs(yy - N / 2))) / (N * .06), 0, 1); al *= edge
    g = gaussian_filter(h, 2.0); gx, gy = np.gradient(g, axis=1) * 26, np.gradient(g, axis=0) * 26; l = np.sqrt(gx * gx + gy * gy + 1)
    old = rgb[Y0:Y0 + C, C * (4 + i):C * (5 + i)]; bg = old[2, 2].astype(np.float32); out = np.stack([bg[0] - gx / l * 88, bg[1] + gy / l * 88, np.full_like(gx, bg[2]) * (.92 + .08 * h)], -1)
    down = lambda m: m.reshape(C, K, C, K, -1).mean((1, 3)); rgb[Y0:Y0 + C, C * (4 + i):C * (5 + i)] = np.clip(down(out), 0, 255); a[Y0:Y0 + C, C * (4 + i):C * (5 + i)] = np.clip(down(al[..., None]) * 255, 0, 255)
Image.fromarray(rgb).save(B + 'fx_rgb.webp', quality=92, method=6); Image.fromarray(a).save(B + 'fx_a.webp', quality=92, method=6)

"""Small still pictures (8x8 cells of 128 px) and the crater decal, drawn with numpy."""
import numpy as np
import cv2
F = np.float32
S = 256                                      # drawn at double size, then reduced
ax = (np.arange(S) + .5) / S * 2 - 1
X, Y = np.meshgrid(ax, -ax); X = X.astype(F); Y = Y.astype(F); R = np.sqrt(X * X + Y * Y); T = np.arctan2(Y, X)
B = np.array([[0.7071, 0.4082, 0.5774], [-0.7071, 0.4082, 0.5774], [0.0, -0.8165, 0.5774]], F)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def fbm(n, rng, base=4, octs=5, gain=.55):
    o = np.zeros((n, n), F); a = 1; k = base
    for _ in range(octs):
        g = rng.random((k + 1, k + 1)).astype(F); g[-1] = g[0]; g[:, -1] = g[:, 0]; o += a * (cv2.resize(g, (n, n), interpolation=cv2.INTER_CUBIC) - .5); a *= gain; k *= 2
    return o / o.std()


def basis(nx, ny, nz, wrap=.35):
    """light arriving from the three basis directions on a surface"""
    return np.stack([np.clip((nx * b[0] + ny * b[1] + nz * b[2] + wrap) / (1 + wrap), 0, 1) ** 1.2 for b in B], -1)


def grains(rng, n, smax, spread):
    """a pinch of snow grains and tiny clumps: many specks for the price of one quad"""
    c = np.full((S, S, 3), .8, F); a = np.zeros((S, S), F)
    for i in range(n):
        r = smax * rng.random() ** 2.6 + .010; d = spread * rng.random() ** .62 * (1 - r); t = rng.random() * 6.283; x, y = d * np.cos(t), d * np.sin(t)
        q = np.sqrt((X - x) ** 2 + (Y - y) ** 2) / r
        if r > .05: q = q * (1 + .22 * np.sin(T * 3 + i) * .6)
        m = 1 - sm(.55, 1.0, q); nx, ny = np.clip((X - x) / r, -1, 1), np.clip((Y - y) / r, -1, 1); nz = np.sqrt(np.clip(1 - nx * nx - ny * ny, 0.05, 1))
        l = basis(nx, ny, nz, .6); m *= (.55 + .45 * rng.random()); c = c * (1 - m[..., None]) + l * m[..., None]; a = a + m * (1 - a)
    halo = np.exp(-(R / (spread * .62)) ** 2) * .16; a = a + halo * (1 - a)
    return c, a


def poly(rng, x, y, r, elong, k, flat):
    """angular chip or stone: rotated convex polygon with facets"""
    ang = np.sort(rng.random(k) * 6.283); t = rng.random() * 6.283; ca, sa = np.cos(t), np.sin(t)
    px = np.cos(ang) * r * elong; py = np.sin(ang) * r; P = np.stack([x + px * ca - py * sa, y + px * sa + py * ca], 1)
    pts = np.stack([(P[:, 0] + 1) / 2 * S, (1 - P[:, 1]) / 2 * S], 1)
    m = np.zeros((S, S), F); cv2.fillConvexPoly(m, cv2.convexHull((pts * 16).astype(np.int32)), 1., cv2.LINE_AA, 4)
    c = np.zeros((S, S, 3), F); n = np.zeros((S, S, 3), F); cx, cy = pts.mean(0)
    h = cv2.convexHull(pts.astype(F))[:, 0]
    for i in range(len(h)):
        a, b = h[i], h[(i + 1) % len(h)]; tri = np.array([a, b, [cx + rng.normal() * 3, cy + rng.normal() * 3]]); e = np.array([(a[0] + b[0]) / 2 - cx, -((a[1] + b[1]) / 2 - cy)]); e /= np.linalg.norm(e) + 1e-6
        nz = flat + rng.random() * .5; v = np.array([e[0], e[1], nz]); v /= np.linalg.norm(v)
        l = np.clip(B @ v * .8 + .2, 0, 1); cv2.fillConvexPoly(c, (tri * 16).astype(np.int32), tuple(float(q) for q in l), cv2.LINE_AA, 4)
    return c, m


def chips(rng, n, ice):
    c = np.full((S, S, 3), .7, F); a = np.zeros((S, S), F)
    for i in range(n):
        r = rng.uniform(.05, .2) if i else rng.uniform(.18, .27); d = rng.random() ** .6 * (.95 - r * 2); t = rng.random() * 6.283
        q, m = poly(rng, d * np.cos(t), d * np.sin(t), r, rng.uniform(1.2, 2.6) if ice else rng.uniform(1, 1.5), int(rng.integers(5, 9)), .35 if ice else .6)
        if ice: q = q ** 1.6 * 1.25; al = m * np.clip(.45 + q.mean(-1), 0, 1)
        else: q = q * (.8 + .12 * fbm(S, rng, 16, 3))[..., None]; al = m
        c = c * (1 - m[..., None]) + np.clip(q, 0, 1) * m[..., None]; a = a * (1 - al) + al
    return c, a


def white(a): return np.repeat(np.clip(a, 0, 1)[..., None], 3, -1).astype(F), np.clip(a, 0, 1).astype(F)


def bolt(rng, n):
    im = np.zeros((S, S), F)
    for k in range(n):
        t = rng.random() * 6.283; p = np.array([rng.normal() * .1, rng.normal() * .1]); d = np.array([np.cos(t), np.sin(t)]); pts = [p]; w = 1.
        for i in range(9):
            t += rng.normal() * .75; d = .6 * d + .5 * np.array([np.cos(t), np.sin(t)]); p = p + d * .105; pts.append(p)
        P = np.array(pts); P = P / max(1, np.abs(P).max() / .86); q = np.stack([(P[:, 0] + 1) / 2 * S, (1 - P[:, 1]) / 2 * S], 1)
        for i in range(9): cv2.line(im, tuple((q[i] * 16).astype(int).tolist()), tuple((q[i + 1] * 16).astype(int).tolist()), 1. - i * .08, 4 if i < 4 else 3, cv2.LINE_AA, 4)
    return np.clip(im + 1.2 * cv2.GaussianBlur(im, (0, 0), 5) + 1.2 * cv2.GaussianBlur(im, (0, 0), 14), 0, 1) * (1 - sm(.8, 1, R))


def sheet():
    rng = np.random.default_rng(3); cells = {}
    cells[0] = white(np.clip(np.exp(-(R * 2.1) ** 2) * .8 + .2 * np.exp(-(R * 5) ** 2), 0, 1) * (1 - sm(.7, 1, R)))
    w = .17 * (1 - np.abs(Y) ** 2.2); cells[1] = white(np.exp(-(X / np.maximum(w, .01)) ** 2) * (1 - sm(.55, 1, np.abs(Y))) * (.35 + .65 * sm(-1, .7, Y)))
    st = lambda p, q: np.exp(-(np.abs(X * np.cos(p) + Y * np.sin(p)) * q) ** 1.0) * np.exp(-(R * 2.6) ** 1.3)
    cells[2] = white((st(0, 26) + st(np.pi / 2, 26) + .5 * st(np.pi / 4, 40) + .5 * st(-np.pi / 4, 40) + np.exp(-(R * 7) ** 2)) * (1 - sm(.75, 1, R)))
    cells[3] = white(np.exp(-((R - .78) / .07) ** 2) + .35 * np.exp(-((R - .66) / .16) ** 2) * (R < .78))
    for i in range(4): cells[4 + i] = grains(rng, [70, 110, 46, 150][i], [.10, .07, .14, .05][i], [.8, .9, .72, .94][i])
    for i in range(4): cells[8 + i] = chips(rng, [5, 7, 4, 9][i], True)
    for i in range(4): cells[12 + i] = chips(rng, [6, 9, 4, 12][i], False)
    for i in range(2):
        c = np.zeros((S, S, 3), F) + .6; a = np.zeros((S, S), F)
        for k in range(34):
            r = .015 + .075 * rng.random() ** 2.5; d = .85 * rng.random() ** .6; t = rng.random() * 6.283; q = np.sqrt((X - d * np.cos(t)) ** 2 + (Y - d * np.sin(t)) ** 2) / r; m = 1 - sm(.8, 1, q)
            rim = .35 + .65 * sm(.3, 1, q) + 1.2 * np.exp(-(((X - d * np.cos(t)) / r + .3) ** 2 + ((Y - d * np.sin(t)) / r - .35) ** 2) * 14); a = a + m * .85 * (1 - a); c = c * (1 - m[..., None]) + np.clip(rim, 0, 1)[..., None] * m[..., None]
        cells[16 + i] = (c, a)
    n = fbm(S, rng, 5, 4); q = sm(0, .25, 1 - R + n * .06) * sm(-1, .2, Y + .3 * n) * (.5 + .3 * n); cells[18] = white(np.clip(q, 0, 1))
    cells[19] = white(np.exp(-(R * 3.2) ** 2) * .9 + .5 * np.exp(-(R * 1.9) ** 4) * (.6 + .4 * np.cos(T * 6) ** 2))
    for i in range(4): cells[20 + i] = white(bolt(rng, [3, 4, 2, 5][i]))
    cells[24] = white(1 - sm(.55, .6, np.maximum(np.abs(X), np.abs(Y) * 1.4))); cells[25] = white(1 - sm(.88, .93, np.maximum(np.abs(X) * 3.4, np.abs(Y))))
    for i in range(2):
        p = np.zeros((S, S), F)
        for k in range(7 + i * 2): t = k * 6.283 / (7 + i * 2) + rng.normal() * .14; l = rng.uniform(.55, .95); d = np.abs(np.angle(np.exp(1j * (T - t)))); p = np.maximum(p, (1 - sm(0, .32, d * (.4 + R))) * (1 - sm(l * .35, l, R)))
        cells[26 + i] = white(p + np.exp(-(R * 3.6) ** 2))
    cells[28] = white(np.exp(-(np.abs(Y) * 24) ** 1.1) * np.exp(-(X * 2.1) ** 2) * (1 - sm(.8, 1, np.abs(X))) + .3 * np.exp(-(R * 5) ** 2))
    for i in range(3):
        n1 = fbm(S, rng, 5, 5); r = .66 + .07 * n1 * .8; m = 1 - sm(.9, 1.02, R / r); z = np.sqrt(np.clip(1 - (R / r) ** 2, .02, 1)); h = z + .10 * fbm(S, rng, 9, 4); gy, gx = np.gradient(cv2.GaussianBlur(h, (0, 0), 2)); nx, ny = -gx * S * .28, gy * S * .28; l = np.sqrt(nx * nx + ny * ny + 1); cells[30 + i] = (basis(nx / l, ny / l, 1 / l, .5).astype(F), m.astype(F))
    cells[36] = white(np.exp(-(X * 3.2) ** 2) * (1 - sm(.1, 1, np.abs(Y))) ** 1.4)
    rgb = np.zeros((1024, 1024, 3), F); al = np.zeros((1024, 1024), F)
    for k, (c, a) in cells.items():
        y, x = (k // 8) * 128, (k % 8) * 128; e = np.clip(np.minimum(np.arange(S), np.arange(S)[::-1]) / 8, 0, 1); a = a * e[:, None] * e[None, :]
        al[y:y + 128, x:x + 128] = cv2.resize(a.astype(F), (128, 128), interpolation=cv2.INTER_AREA); rgb[y:y + 128, x:x + 128] = cv2.resize(c.astype(F), (128, 128), interpolation=cv2.INTER_AREA)
    return rgb, al


def decal(n=512):
    """R soot, G height (crater, rim, rays), B + A normal. Unit square, crater radius about 0.33."""
    rng = np.random.default_rng(8); a = (np.arange(n) + .5) / n * 2 - 1; X, Y = np.meshgrid(a, -a); R = np.sqrt(X * X + Y * Y); T = np.arctan2(Y, X)
    n1 = fbm(n, rng, 4, 6); n2 = fbm(n, rng, 12, 5)
    ray = np.zeros((n, n), F)
    for k in range(46):
        t = rng.random() * 6.283; w = rng.uniform(.02, .075); l = rng.uniform(.5, .98); d = np.abs(np.angle(np.exp(1j * (T - t)))); ray = np.maximum(ray, (1 - sm(0, 1, d / w)) * (1 - sm(l * .5, l, R)) * rng.uniform(.4, 1))
    rr = np.maximum(R + n1 * .028, 0); soot = np.exp(-(rr / .40) ** 3.2) * .95 + .62 * ray * np.exp(-(R / .75) ** 4) * (.65 + .3 * n2) + .30 * np.exp(-(rr / .62) ** 4) * (.75 + .35 * n1)
    soot = np.clip(soot * (.88 + .16 * n2), 0, 1) * (1 - sm(.88, 1, R))
    h = -np.exp(-(rr / .27) ** 2.6) * .16 + np.exp(-((rr - .37) / .075) ** 2) * .055 * (1 + .45 * n1) + .012 * n2 * np.exp(-(R / .62) ** 4) + .02 * ray * (1 - sm(.5, .9, R)); h *= 1 - sm(.8, 1, R)
    gy, gx = np.gradient(cv2.GaussianBlur(h.astype(F), (0, 0), 1.2)); nx, ny = -gx * n / 2, gy * n / 2
    return np.stack([soot, np.clip(h * 3 + .55, 0, 1), np.clip(nx * .5 + .5, 0, 1)], -1), np.clip(ny * .5 + .5, 0, 1)

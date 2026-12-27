"""Renders every part of the phone controller. Usage: python controller_parts.py [part ...]   (RES=0.5 SAMPLES=32 for a preview)"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from controller_kit import *

OUT = os.path.join(REPO, 'public', 'controller')

# ------------------------------------------------------------------ icons: coverage masks drawn in a -1..1 box

def stroke(d, to, k, pts, w):
    p = [to(q) for q in pts]
    d.line(p, fill=255, width=int(w * k), joint='curve')
    r = w * k / 2
    for x, y in p: d.ellipse((x - r, y - r, x + r, y + r), fill=255)

def poly(d, to, k, pts, r=0.0):
    p = [to(q) for q in pts]
    d.polygon(p, fill=255)
    if r: stroke(d, to, k, pts + [pts[0]], r * 2)

def arc_pts(cx, cy, r, a0, a1, n=60):
    t = np.radians(np.linspace(a0, a1, n))
    return [(cx + r * math.cos(a), cy + r * math.sin(a)) for a in t]

def icon_drift(d, to, k):
    """Sled swinging round: a fat curved arrow with two skid marks."""
    cx, cy = -0.52, 0.30
    stroke(d, to, k, arc_pts(cx, cy, 0.98, -112, -6, 90), 0.34)
    poly(d, to, k, [(0.04, 0.20), (0.90, 0.20), (0.47, 0.84)], 0.07)
    stroke(d, to, k, arc_pts(cx, cy, 0.52, -118, -48, 40), 0.17)
    stroke(d, to, k, arc_pts(cx, cy, 1.42, -74, -30, 40), 0.17)

def icon_confirm(d, to, k): stroke(d, to, k, [(-0.66, -0.02), (-0.20, -0.48), (0.70, 0.52)], 0.36)

def icon_back(d, to, k):
    poly(d, to, k, [(-0.84, 0.20), (-0.24, 0.72), (-0.24, -0.32)], 0.08)
    stroke(d, to, k, [(-0.34, 0.20), (0.24, 0.20)] + arc_pts(0.24, -0.19, 0.39, 90, -90, 40) + [(-0.22, -0.58)], 0.27)

def icon_brake(d, to, k):
    """Stop sign with a mitten, palm out."""
    t = math.pi / 8
    poly(d, to, k, [(0.80 * math.cos(t + i * math.pi / 4), 0.80 * math.sin(t + i * math.pi / 4)) for i in range(8)], 0.05)
    body = [(-0.33, -0.50), (-0.33, 0.24)] + arc_pts(-0.04, 0.24, 0.29, 180, 0, 40) + [(0.25, -0.50)]
    d.polygon([to(q) for q in body], fill=0)
    p = [to((0.17, -0.20)), to((0.44, 0.07))]
    d.line(p, fill=0, width=int(0.23 * k))
    for x, y in p: d.ellipse((x - 0.115 * k, y - 0.115 * k, x + 0.115 * k, y + 0.115 * k), fill=0)

def icon_pause(d, to, k):
    for x in (-0.34, 0.34): stroke(d, to, k, [(x, -0.46), (x, 0.46)], 0.34)

def icon_play(d, to, k): poly(d, to, k, [(-0.40, 0.56), (-0.40, -0.56), (0.60, 0.0)], 0.14)

ICONS = {'drift': icon_drift, 'confirm': icon_confirm, 'back': icon_back, 'brake': icon_brake, 'pause': icon_pause, 'play': icon_play}

# ------------------------------------------------------------------ snow

def snow_arc(g, r_in, r_out, a0, a1, seed, lumps=26):
    """Silhouette of snow lying on the top edge of a round thing, sagging a little between a0 and a1 (degrees)."""
    rng = np.random.default_rng(seed)
    m = np.zeros_like(g.X, bool)
    mid, half = (a0 + a1) / 2, (a1 - a0) / 2
    for t in np.linspace(-1, 1, lumps):
        a = math.radians(mid + half * (t + rng.uniform(-0.03, 0.03)))
        fat = max(0.0, 1 - abs(t) ** 2.4)                  # thick in the middle, thin at the ends
        rad = (r_out - r_in) * (0.26 + 0.40 * fat) * rng.uniform(0.86, 1.14)
        rr = (r_in + r_out) / 2 + (r_out - r_in) * (0.10 * fat - 0.06) + rng.uniform(-0.012, 0.012)
        m |= np.hypot(g.X - rr * math.cos(a), g.Y - rr * math.sin(a)) < rad
        if rng.random() < 0.35 * fat:                      # tongues hanging down over the edge
            b = a + rng.uniform(-0.04, 0.04)
            r2 = r_in + (r_out - r_in) * rng.uniform(-0.10, 0.12)
            m |= np.hypot(g.X - r2 * math.cos(b), g.Y - r2 * math.sin(b)) < rad * rng.uniform(0.45, 0.7)
    s = g.blur(m.astype(float), 0.026)                     # melt the circles together
    return s > 0.5

def dusting(g, seed):
    """Fine frost: soft clouds broken up by grain, never solid patches."""
    grain = 0.5 + 0.5 * noise(g, 46, seed, 2)
    return np.clip(0.62 * smooth(-0.5, 0.7, noise(g, 4, seed + 1, 3)) * (0.35 + 0.9 * grain), 0, 0.72)

def add_snow(g, mask, base, height, seed):
    z = inflate(g, mask) * height * (1 + 0.10 * noise(g, 7, seed))
    mesh('snow', g, base + z - 0.004, mask, snow())

# ------------------------------------------------------------------ parts

def button(name, px, icon=None, down=False, icon_size=0.5, collar=0.20, window=False, seed=1, snow_fat=1.0, with_cord=True):
    """Turned wooden collar, wool cord in the groove, domed ice cap with a carved-in inlay, snow on top. Outer radius 1."""
    reset(); lights(); half = 1.28; camera(half); shadow_catcher()
    g = Grid(half, res=1000)
    R, A = g.R, g.A

    # Collar: round-shouldered ring, slightly uneven like hand-turned wood, with one decorative bead line.
    wob = 0.006 * noise(g, 2.2, seed + 10)
    outer, inner = 1.0 + wob, 1.0 - collar
    d_out, d_in = outer - R, R - inner
    z = 0.42 * np.minimum(round_edge(d_out, 0.13), round_edge(d_in + 0.02, 0.07))
    line = np.exp(-((R - (1.0 - collar * 0.36)) / 0.011) ** 2)
    z = z - 0.035 * line + 0.010 * noise(g, 5, seed + 11)
    floor = 0.10                                          # the well the cap sits in
    z = np.where(R < inner, floor, z)
    dark = np.clip(line * 0.9 + smooth(0.05, -0.02, d_in) + 0.65 * smooth(0.05, 0.0, d_out), 0, 1)
    worn = np.exp(-((d_out - 0.085) / 0.03) ** 2) * (0.5 + 0.5 * noise(g, 6, seed + 12))
    frost = dusting(g, seed + 13) * smooth(0.45, 1.0, np.sin(A)) * smooth(0.0, 0.05, d_out)
    mesh('collar', g, z, R < outer, wood(loc=(0.13 * seed, 0.31 * seed, 0), gain=1.15), dark=dark, worn=np.clip(worn, 0, 1), frost=frost)

    sink = 0.20 if down else 0.0
    cap_r = inner - (0.075 if with_cord else 0.03)
    if with_cord: cord('cord', inner - 0.040, 0.040, 0.35 - sink * 0.3, wool())

    # Ice cap: soft dome with a clear bevel.
    r_uneven = cap_r + 0.008 * noise(g, 3, seed + 20)
    dc = r_uneven - R
    zc = 0.12 + 0.40 * round_edge(dc, 0.20) + 0.07 * (1 - (R / cap_r) ** 2) - sink
    zc = zc + 0.006 * noise(g, 4, seed + 21)
    frost = np.clip(0.75 * smooth(0.13, 0.0, dc) + 0.45 * smooth(0.05, 0.75, noise(g, 5, seed + 22, 5)) * smooth(0.5, 0.0, dc), 0, 0.9)
    dk = np.zeros_like(R)
    if window:                                            # recessed pane that will hold the item picture
        dw = cap_r * 0.80 - R
        zc = zc - 0.10 * smooth(-0.03, 0.05, dw)
        dk = 0.80 * smooth(-0.02, 0.10, dw)
        frost = frost * smooth(0.06, -0.04, dw)
    if icon:
        fn = ICONS[icon]
        cov = g.raster(lambda d, to, k: fn(d, lambda p: to((p[0] * icon_size, p[1] * icon_size)), k * icon_size))
        di = g.sdf(cov > 0.5)
        di = g.blur(di, 0.004)
        gap = 0.030
        recess = smooth(-gap - 0.016, -gap + 0.010, di)
        zi = zc + 0.050 * round_edge(di, 0.045) - 0.030
        zc = zc - 0.085 * recess
        dk = np.maximum(dk, recess * 0.94)
        frost = frost * (1 - recess)
        mesh('icon', g, zi, di > -0.012, enamel())
    mesh('cap', g, zc, dc > 0, ice(seed=seed * 1.37, cracks=0.35 if window else 1.0), frost=frost, dark=dk)

    # Snow on the top edge; when pressed, half of it has been shaken off.
    if down: m = snow_arc(g, 1.0 - collar * 0.55, 1.0 + 0.085 * snow_fat, 66, 124, seed + 31, 15)
    else: m = snow_arc(g, 1.0 - collar * 0.72, 1.0 + 0.13 * snow_fat, 44, 137, seed + 30, 24)
    add_snow(g, m, 0.40, 0.90, seed + 32)

    a, mk = fade_border(render(name, px)), render_mask(name, px)
    if SCALE == 1:
        save_webp(a, f'{OUT}/{name}.webp')
        save_webp(tint_sheet(a, mk), f'{OUT}/{name}_tint.webp', 82)


def stick_base(name='stick_base', px=860):
    reset(); lights(); half = 1.22; camera(half); shadow_catcher()
    g = Grid(half, res=1150)
    R, A = g.R, g.A
    # Turned bowl: rolled lip, a shelf with the arrows, ring grooves, and a dished centre for the knob to live in.
    lip = 0.30 * np.minimum(round_edge(0.905 - R, 0.07), round_edge(R - 0.735, 0.07))
    shelf = 0.135 + 0.05 * smooth(0.40, 0.74, R)
    z = np.maximum(shelf, lip)
    z = z - 0.045 * smooth(0.44, 0.40, R) - 0.03 * smooth(0.40, 0.0, R)
    groove = sum(w * np.exp(-((R - r) / 0.0095) ** 2) for r, w in ((0.700, 1.0), (0.470, 1.0), (0.505, 0.7), (0.31, 0.55), (0.20, 0.45), (0.822, 0.6)))
    z = z - 0.026 * np.clip(groove, 0, 1)
    # Carved arrows left and right, small notches all round.
    def arrows(d, to, k):
        for s in (-1, 1):
            stroke(d, to, k, [(s * 0.555, 0.098), (s * 0.640, 0.0), (s * 0.555, -0.098)], 0.044)
    da = g.blur(g.sdf(g.raster(arrows) > 0.5), 0.003)
    arrow = smooth(-0.010, 0.016, da)
    z = z - 0.045 * arrow
    notch = np.zeros_like(R)
    for i in range(48):
        a = i * math.pi / 24
        if min(abs(math.sin(a)), 1) < 0.30: continue       # leave room for the arrows
        u, v = g.X * math.cos(a) + g.Y * math.sin(a), -g.X * math.sin(a) + g.Y * math.cos(a)
        ln = 0.060 if i % 4 == 0 else 0.030
        notch = np.maximum(notch, np.exp(-(v / 0.0075) ** 2) * smooth(ln, ln - 0.02, np.abs(u - 0.605)))
    z = z - 0.018 * notch
    z = z + 0.006 * noise(g, 5, 3)
    ao = 0.55 * smooth(0.10, 0.0, np.abs(R - 0.725)) * (R < 0.735)
    dark = np.clip(0.95 * arrow + 0.8 * np.clip(groove, 0, 1) + 0.75 * notch + ao + 0.35 * smooth(0.45, 0.1, R), 0, 1)
    worn = np.exp(-((R - 0.845) / 0.035) ** 2) * (0.55 + 0.45 * noise(g, 6, 5))
    frost = dusting(g, 8) * smooth(0.66, 0.90, R + 0.05 * noise(g, 6, 9)) * smooth(-1.3, 1.0, np.sin(A))
    mesh('bowl', g, z, R < 0.96, wood(loc=(0.55, 0.30, 0), tile=2.9, gain=1.12), dark=dark, worn=np.clip(worn, 0, 1), frost=frost)

    # Icy rim: a fat uneven ring, chipped here and there.
    u = noise(g, 4.5, 21, 3)
    rm, rw = 0.965 + 0.010 * u, 0.082 + 0.010 * noise(g, 7, 22)
    dr = rw - np.abs(R - rm)
    chips = noise(g, 11, 23, 3)
    zr = 0.05 + 0.33 * round_edge(dr, 0.075) - 0.05 * smooth(0.35, 0.75, chips) + 0.012 * chips
    fr = np.clip(0.55 * smooth(0.0, 0.8, noise(g, 8, 24, 4)) + 0.5 * smooth(0.03, 0.0, dr), 0, 0.85)
    mesh('rim', g, zr, dr > 0, ice('rim', deep=(0.07, 0.34, 0.62), pale=(0.55, 0.83, 0.97), seed=4.2, scale=1.4), frost=fr, dark=0.0)

    m = snow_arc(g, 0.875, 1.10, 40, 146, 77, 40)
    add_snow(g, m, 0.36, 0.95, 78)
    m = snow_arc(g, 0.90, 1.015, 200, 222, 79, 9)           # a small patch that caught on the lower left
    add_snow(g, m, 0.34, 0.8, 80)
    a = fade_border(render(name, px))
    if SCALE == 1: save_webp(a, f'{OUT}/{name}.webp', 88)


def stick_knob(name='stick_knob', px=440):
    reset(); lights(); half = 1.30; camera(half); shadow_catcher(z=-0.18)
    g = Grid(half, res=900)
    R = g.R
    cr = 0.90
    cord('cord', 0.915, 0.072, 0.17, wool())
    dc = cr + 0.006 * noise(g, 3, 41) - R
    # Domed ball of frosted ice with a shallow thumb dish.
    z = 0.10 + 0.62 * round_edge(dc, 0.46) - 0.10 * np.exp(-(R / 0.36) ** 2) + 0.007 * noise(g, 4, 42)
    ring = np.exp(-((R - 0.50) / 0.014) ** 2)
    z = z - 0.012 * ring
    fr = np.clip(0.75 * smooth(0.30, 0.0, dc) + 0.40 * smooth(0.0, 0.8, noise(g, 4, 43, 5)) + 0.25 * ring, 0, 0.92)
    mesh('ball', g, z, dc > 0, ice('knob', deep=(0.16, 0.47, 0.74), pale=(0.70, 0.89, 0.98), seed=2.3, scale=1.1), frost=fr, dark=0.0)
    a, mk = fade_border(render(name, px)), render_mask(name, px)
    if SCALE == 1:
        save_webp(a, f'{OUT}/{name}.webp', 88)
        save_webp(tint_sheet(a, mk), f'{OUT}/{name}_tint.webp', 82)


def both(name, px, **k):
    button(name, px, **k)
    button(name + '_down', px, down=True, **k)

PARTS = {
    'stick_base': stick_base,
    'stick_knob': stick_knob,
    'btn_drift': lambda: both('btn_drift', 620, icon='drift', icon_size=0.50, seed=1),
    'btn_confirm': lambda: both('btn_confirm', 620, icon='confirm', icon_size=0.52, seed=1),
    'btn_item': lambda: both('btn_item', 460, window=True, seed=2, collar=0.19),
    'btn_back': lambda: both('btn_back', 460, icon='back', icon_size=0.52, seed=2, collar=0.19),
    'btn_brake': lambda: both('btn_brake', 340, icon='brake', icon_size=0.54, seed=3, collar=0.20),
    'btn_pause': lambda: both('btn_pause', 200, icon='pause', icon_size=0.62, seed=4, collar=0.17, with_cord=False),
    'btn_play': lambda: both('btn_play', 200, icon='play', icon_size=0.62, seed=4, collar=0.17, with_cord=False),
}

if __name__ == '__main__':
    for p in sys.argv[1:] or PARTS: PARTS[p]()

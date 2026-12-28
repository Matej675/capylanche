"""UI textures in the controller's materials: 9-slice panels and buttons for the tablet menus, plus the phone's backdrop
and "turn your phone" picture. Usage: python controller_ui.py [part ...]   (RES=0.5 SAMPLES=32 for a preview)
Here 1 unit = 100 px."""
from clean_shadow import clean
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from controller_kit import *
from controller_parts import dusting, stroke, poly, arc_pts
import mathutils

UI = os.path.join(REPO, 'public', 'ui')
PAD = os.path.join(REPO, 'public', 'controller')


def even_light(key=1.0, sky=1.0):
    """Sun instead of lamps: the same light everywhere, so slices can be stretched without visible steps."""
    lights(key=0.0, fill=sky)
    for n in ('key', 'soft', 'rim'): bpy.data.objects.remove(bpy.data.objects[n])
    for name, d, col, e, ang in (('sun', (-0.62, 0.80, 0.95), (1.0, 0.87, 0.72), 3.1 * key, 14), ('soft', (-0.1, 0.5, 1.0), (0.82, 0.9, 1.0), 0.9 * key, 60), ('rim', (0.8, -0.6, 0.5), (0.45, 0.68, 1.0), 0.6 * key, 25)):
        L = bpy.data.lights.new(name, 'SUN')
        L.color, L.energy, L.angle = col, e, math.radians(ang)
        o = bpy.data.objects.new(name, L)
        o.rotation_euler = mathutils.Vector(d).to_track_quat('Z', 'Y').to_euler()
        bpy.context.collection.objects.link(o)


def box_d(g, hw, hh, r):
    """Distance inwards from the edge of a rounded rectangle (positive inside)."""
    qx, qy = np.abs(g.X) - (hw - r), np.abs(g.Y) - (hh - r)
    return r - (np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0))


def frame(w, h, margin=0.0, res=None):
    """Scene for a w x h px picture; returns the grid. Parts must stay `margin` units inside."""
    reset(); even_light()
    camera(w / 200, h / 200)
    return Grid(w / 200, h / 200, res=res or min(1400, int(w * 1.15)))


def done(name, w, h, folder=UI, q=88, fade=0.0):
    a = render(name, w, h)
    if name.startswith(('button_', 'board_', 'sign', 'snow_cap')): a = clean(a)
    if fade: a = fade_border(a, fade)
    if SCALE == 1: save_webp(a, f'{folder}/{name}.webp', q)


def wood_panel():
    w, h = 960, 720
    g = frame(w, h)
    hw, hh = w / 200 - 0.05, h / 200 - 0.05
    d = box_d(g, hw, hh, 0.34)
    fw = 0.62
    X, Y = g.X, g.Y
    rail = np.abs(Y) > hh - fw
    inner = d - fw
    wob = 0.008 * noise(g, 1.2, 3)
    z = 0.42 * np.minimum(round_edge(d + wob, 0.16), round_edge(-inner + wob, 0.11))
    bead = np.exp(-((d - 0.42) / 0.018) ** 2)
    joint = np.exp(-((np.abs(Y) - (hh - fw)) / 0.012) ** 2) * (np.abs(X) > hw - fw)
    z = z - 0.05 * bead - 0.03 * joint
    # Dowels in the corners.
    r = np.hypot(np.abs(X) - (hw - 0.27), np.abs(Y) - (hh - 0.27))
    peg = smooth(0.105, 0.085, r)
    z = z + 0.05 * peg * round_edge(0.105 - r, 0.05) - 0.05 * np.exp(-((r - 0.115) / 0.014) ** 2)
    dark = np.clip(0.9 * bead + 0.95 * joint + 0.7 * smooth(0.06, 0.0, d) + 0.7 * smooth(-0.07, 0.0, inner) + 0.85 * np.exp(-((r - 0.115) / 0.016) ** 2) + 0.25 * peg, 0, 1)
    worn = np.clip(np.exp(-((d - 0.12) / 0.04) ** 2) * (0.35 + 0.35 * noise(g, 3, 5)), 0, 1)
    frost = dusting(g, 21) * smooth(0.12, 0.0, d) * 0.35
    on = d > 0
    mesh('rails', g, z, on & rail, wood('rails', tile=6.2, loc=(0.1, 0.33, 0)), dark=dark, worn=worn, frost=frost)
    mesh('stiles', g, z, on & ~ndimage.binary_erosion(rail, iterations=2) & (inner < 0.05), wood('stiles', tile=6.2, loc=(0.4, 0.1, 0), rot=math.pi / 2), dark=dark, worn=worn, frost=frost)
    # Recessed planks, dark enough for light text.
    ph = (2 * (hh - fw)) / 5
    v = (Y + (hh - fw)) / ph
    seam = np.abs(v - np.round(v)) * ph
    zp = 0.02 + 0.05 * round_edge(seam, 0.05)
    shade = smooth(0.55, 0.0, inner)                       # the frame's shadow, all round
    dk = np.clip(0.66 + 0.30 * np.exp(-(seam / 0.022) ** 2) + 0.14 * shade, 0, 1)
    mesh('planks', g, zp, inner > -0.03, wood('planks', tile=6.2, loc=(0.7, 0.55, 0), sat=0.75, coat=0.12, bump=0.35), dark=dk, worn=0.0, frost=0.0)
    done('wood_panel', w, h)


def ice_panel():
    w, h = 800, 600
    g = frame(w, h)
    d = box_d(g, w / 200 - 0.05, h / 200 - 0.05, 0.42) + 0.010 * noise(g, 1.6, 4)
    z = 0.34 * round_edge(d, 0.20) - 0.09 * smooth(0.30, 0.42, d) + 0.004 * noise(g, 2, 5)
    edge = smooth(0.46, 0.30, d)
    frost = np.clip(0.80 - 0.62 * edge + 0.10 * noise(g, 1.4, 6, 4) + 0.55 * smooth(0.06, 0.0, d), 0, 0.93)
    dark = 0.16 * np.exp(-((d - 0.36) / 0.05) ** 2)
    mesh('ice', g, z, d > 0, ice('ice', deep=(0.14, 0.44, 0.70), pale=(0.55, 0.82, 0.96), seed=7.7, scale=0.75, frosting=0.5), frost=frost, dark=dark)
    done('ice_panel', w, h)


def plank_button(name, kind):
    w, h = 640, 200
    g = frame(w, h)
    hw, hh = w / 200 - 0.15, h / 200 - 0.16
    d = box_d(g, hw, hh, 0.36) + 0.012 * noise(g, 1.5, 11)
    if kind == 'ice':
        z = 0.42 * round_edge(d, 0.22) + 0.03 * smooth(0.2, 0.7, d) + 0.008 * noise(g, 2, 12)
        frost = np.clip(0.42 + 0.14 * noise(g, 1.5, 13, 4) + 0.5 * smooth(0.10, 0.0, d), 0, 0.9)
        mesh('b', g, z, d > 0, ice('ice', deep=(0.12, 0.42, 0.70), seed=3.1, scale=0.8, frosting=0.6), frost=frost, dark=0.0)
    else:
        on = kind == 'active'
        line = np.exp(-((d - 0.25) / 0.016) ** 2)
        z = 0.44 * round_edge(d, 0.20) - 0.045 * line + 0.010 * noise(g, 2.5, 14)
        dark = np.clip(0.9 * line + 0.7 * smooth(0.05, 0.0, d), 0, 1)
        worn = np.clip(np.exp(-((d - 0.13) / 0.045) ** 2) * (0.6 + 0.4 * noise(g, 4, 15)) + (0.42 if on else 0), 0, 1)
        frost = dusting(g, 16) * smooth(0.12, 0.0, d) * (0.3 if on else 0.45)
        mesh('b', g, z, d > 0, wood(tile=5.2, loc=(0.2, 0.62, 0), gain=1.55 if on else 1.18, sat=0.95 if on else 0.88), dark=dark, worn=worn, frost=frost)
        if on:                                             # selected: a rim of clear ice all round
            dr = 0.075 - np.abs(d - 0.0)
            mesh('rim', g, 0.12 + 0.20 * round_edge(dr, 0.07), dr > 0, ice('rim', deep=(0.2, 0.6, 0.9), pale=(0.75, 0.93, 1.0), seed=1.1), frost=np.clip(0.25 + 0.3 * noise(g, 4, 18), 0, 1), dark=0.0)
    shadow_catcher(size=20)
    done(name, w, h, fade=0.022)


def slot():
    w = h = 400
    g = frame(w, h, res=700)
    d = box_d(g, 1.90, 1.90, 0.46) + 0.012 * noise(g, 2.4, 31)
    dr = np.minimum(d, 0.27 - d)                           # icy rim
    chips = noise(g, 7, 32)
    zr = 0.05 + 0.32 * round_edge(dr, 0.12) + 0.014 * chips
    fr = np.clip(0.40 * smooth(0, 0.8, noise(g, 4, 33, 4)) + 0.5 * smooth(0.03, 0, dr), 0, 0.85)
    mesh('rim', g, zr, dr > 0, ice('rim', deep=(0.07, 0.34, 0.62), pale=(0.55, 0.83, 0.97), seed=4.2), frost=fr, dark=0.0)
    di = d - 0.25
    dk = np.clip(0.62 + 0.34 * smooth(0.22, 0.0, di), 0, 1)
    mesh('pane', g, 0.0 + 0.05 * smooth(0.25, 0.0, di), di > -0.05, wood('pane', tile=4.5, loc=(0.3, 0.1, 0), coat=0.15), dark=dk, worn=0.0, frost=dusting(g, 34) * smooth(0.12, 0.0, di) * 0.5)
    done('slot', w, h)


def snow_strip(g, rng, x0, x1, y0, top, sag, n):
    """Silhouette of a drift: rounded top, lumpy underside, ends tapering off."""
    m = np.zeros_like(g.X, bool)
    for i in range(n):
        t = (i + rng.uniform(-0.2, 0.2)) / (n - 1)
        x = x0 + (x1 - x0) * np.clip(t, 0, 1)
        e = min(1.0, min(x - x0, x1 - x) / 0.9 + 0.10) ** 0.6
        r = top * e * rng.uniform(0.80, 1.05)
        m |= np.hypot(g.X - x, (g.Y - y0)) < r
        if rng.random() < 0.55:
            r2 = sag * e * rng.uniform(0.5, 1.0)
            m |= np.hypot((g.X - x) / 1.5, g.Y - (y0 - top * 0.55 * e)) < r2
    return g.blur(m.astype(float), 0.035) > 0.5


def snow_cap():
    w, h = 1200, 140
    g = frame(w, h, res=1300)
    m = snow_strip(g, np.random.default_rng(5), -5.80, 5.80, 0.10, 0.40, 0.34, 58)
    mesh('snow', g, 0.05 + inflate(g, m) * 1.05 * (1 + 0.06 * noise(g, 3, 6)), m, snow())
    shadow_catcher(size=20, z=-0.02)
    done('snow_cap', w, h)


def sign():
    w, h = 960, 260
    g = frame(w, h)
    Y = g.Y + 0.26
    hw, hh = 4.62, 0.92
    qx, qy = np.abs(g.X) - (hw - 0.22), np.abs(Y) - (hh - 0.22)
    d = 0.22 - (np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0))
    d = d + 0.035 * noise(g, 1.3, 41, 4) * smooth(3.4, 4.6, np.abs(g.X)) + 0.012 * noise(g, 2.2, 42)
    line = np.exp(-((d - 0.17) / 0.014) ** 2)
    hole = np.hypot(np.abs(g.X) - 4.12, Y - 0.56)
    z = 0.34 * round_edge(d, 0.13) - 0.035 * line + 0.012 * noise(g, 2.4, 43)
    dark = np.clip(0.8 * line + 0.7 * smooth(0.05, 0, d) + 0.95 * smooth(0.17, 0.12, hole), 0, 1)
    worn = np.clip(np.exp(-((d - 0.09) / 0.03) ** 2) * (0.6 + 0.4 * noise(g, 4, 44)), 0, 1)
    mesh('plank', g, z - 0.12 * smooth(0.16, 0.12, hole), d > 0, wood(tile=5.6, loc=(0.35, 0.20, 0), gain=1.15), dark=dark, worn=worn, frost=dusting(g, 45) * smooth(0.55, 1.0, Y / hh) * 0.35)
    # Two ropes going up out of the picture.
    m = Mat('rope')
    n = m.add('TexNoise', Vector=m.coords(), Scale=60.0, Detail=3.0).outputs[0]
    m.set(Base_Color=(0.52, 0.36, 0.19, 1), Roughness=0.95, Normal=m.bump(n, 0.5, 0.01))
    for sx in (-1, 1):
        t = np.linspace(0, 1, 240)
        for s in range(2):
            ph = t * 2 * np.pi * 4.5 + s * np.pi
            y = 0.24 + t * 1.3
            cu = bpy.data.curves.new('rope', 'CURVE')
            cu.dimensions, cu.bevel_depth, cu.bevel_resolution = '3D', 0.052, 4
            sp = cu.splines.new('POLY')
            sp.points.add(len(t) - 1)
            lift = 0.10 + 0.34 * np.clip((t - 0.02) / 0.10, 0, 1)
            sp.points.foreach_set('co', np.stack([sx * 4.12 + np.cos(ph) * 0.044, y, lift + np.sin(ph) * 0.044, np.ones(len(t))], 1).ravel())
            cu.materials.append(m.m)
            bpy.context.collection.objects.link(bpy.data.objects.new('rope', cu))
    shadow_catcher(size=20)
    done('sign', w, h, fade=0.0)


def backdrop():
    """The phone's background: night-blue planks with frost creeping in from the corners. Calm in the middle."""
    w, h = 1700, 860
    reset()
    lights(key=0.0, fill=0.55)
    for n in ('key', 'soft', 'rim'): bpy.data.objects.remove(bpy.data.objects[n])
    camera(w / 200, h / 200)
    g = Grid(w / 200, h / 200, res=int(max(1500, 2400 / SCALE) if SCALE < 1.6 else 2400 / SCALE))
    for loc, col, e, sz in (((-9.5, 8.0, 8), (0.62, 0.77, 1.0), 1150, 6), ((6, 5, 10), (0.38, 0.52, 0.95), 620, 8)):
        L = bpy.data.lights.new('l', 'AREA')
        L.color, L.energy, L.size, L.shape = col, e, sz, 'DISK'
        o = bpy.data.objects.new('l', L)
        o.location = loc
        o.rotation_euler = (-mathutils.Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.collection.objects.link(o)
    ph = 8.6 / 6
    v = (g.Y + 4.3) / ph + 0.006 * noise(g, 0.35, 51)
    row = np.floor(v)
    seam = np.minimum(v - row, row + 1 - v) * ph
    z = 0.12 * round_edge(seam, 0.09) + 0.03 * np.sin(row * 12.9) + 0.025 * noise(g, 0.9, 52, 4)
    corner = np.clip((np.abs(g.X) / 8.5) ** 2.2 + (np.abs(g.Y) / 4.3) ** 3.0 - 0.55, 0, 1.4)
    cloud, grain = 0.5 + 0.5 * noise(g, 1.1, 53, 4), 0.5 + 0.5 * noise(g, 26, 54, 3)
    frost = np.clip(corner * (0.35 + 0.65 * cloud) * (0.75 + 0.25 * grain) * 0.42, 0, 0.45)
    dark = np.clip(0.25 + 0.75 * np.exp(-(seam / 0.045) ** 2), 0, 1)
    mesh('planks', g, z, np.ones_like(z, bool), wood('night', tex='dark_wooden_planks', tile=10.5, loc=(0.2, 0.31, 0), tint=(0.42, 0.62, 1.05), sat=0.5, gain=1.0, coat=0.10, bump=0.8), dark=dark, worn=0.0, frost=frost)
    bpy.context.scene.render.film_transparent = False
    a = render('bg', w, h)
    if SCALE >= 1:
        im = Image.fromarray((a[..., :3] * 255).astype(np.uint8), 'RGB')
        im.save(f'{PAD}/bg.webp', 'WEBP', quality=80, method=6)
        print(' -> bg', os.path.getsize(f'{PAD}/bg.webp') // 1024, 'KB')


def drift():
    """Snow drift along the bottom of the phone's screen: soft humps in moonlight, combed by the wind, with a bright lip. Shaded directly from its heights."""
    from scipy.ndimage import gaussian_filter as blur
    W, H = 2550, 315; r = np.random.default_rng(61); y, x = np.mgrid[0:H, 0:W].astype(float)
    def cloud(sx, sy, seed): n = blur(np.random.default_rng(seed).normal(size=(H + 200, W + 200)), (sy, sx))[100:-100, 100:-100]; return n / n.std()
    line = lambda sx, seed: blur(np.random.default_rng(seed).normal(size=W + 800), sx)[400:-400]
    top = sum(a * line(s, k) / line(s, k).std() for a, s, k in ((20, 150, 3), (6, 45, 4), (1.6, 9, 5))); u = np.linspace(-1, 1, W); top = 165 + top - 42 * u ** 2
    d = y - top[None]; alpha = np.clip(d / 1.6 + 0.5, 0, 1); q = np.maximum(d, 0)
    z = 34 * smooth(0, 1, 0.5 + 0.5 * np.clip(q / 85, 0, 1)) * 2 - 34 + 14 * np.sqrt(1 - (1 - np.clip(q / 16, 0, 1)) ** 2)                                                              # rounded lip
    z += smooth(0, 80, q) * (10 * cloud(130, 40, 7) + 1.5 * cloud(34, 12, 8)) + smooth(0, 30, q) * 0.34 * cloud(4.5, 2.8, 9)
    z += smooth(10, 70, q) * 0.8 * np.maximum(np.sin((x * 0.30 + y * 1.0 + 26 * cloud(140, 40, 10)) / 5.4), -0.4) * np.clip(0.5 + 0.6 * cloud(120, 30, 12), 0, 1)   # ripples here and there
    gy, gx = np.gradient(z); n = np.dstack([-gx, -gy, np.ones_like(z)]); n /= np.linalg.norm(n, axis=2, keepdims=True); l = np.array([-0.55, -0.66, 0.52]); l /= np.linalg.norm(l)
    lam = np.clip((n @ l + 0.25) / 1.25, 0, 1); hollow = np.clip((blur(z, 22) - z) / 14, -0.5, 1); v = np.clip(0.10 + 0.95 * lam - 0.22 * hollow, 0, 1) * (1.04 - 0.34 * np.clip(q / 190, 0, 1))
    v += (r.random((H, W)) > 0.9985) * 0.25 * lam + 0.012 * r.normal(size=(H, W))                                        # glitter and grain
    ramp = np.array([[0.11, 0.18, 0.36], [0.20, 0.31, 0.54], [0.36, 0.49, 0.72], [0.58, 0.69, 0.86], [0.80, 0.87, 0.97]]); t = np.clip(v, 0, 1) * 4; i = np.minimum(t.astype(int), 3); f = (t - i)[..., None]
    a = np.dstack([ramp[i] * (1 - f) + ramp[i + 1] * f, alpha]); save_webp(a, f'{PAD}/drift.webp', 82)


def turn():
    """A little wooden phone with an icy screen showing the controls."""
    w = h = 560
    g = frame(w, h, res=800)
    d = box_d(g, 2.45, 1.22, 0.36) + 0.006 * noise(g, 2, 71)
    bez = 0.23
    z = 0.44 * np.minimum(round_edge(d, 0.13), round_edge(bez - d + 0.0, 0.07))
    dark = np.clip(0.7 * smooth(0.05, 0, d) + 0.6 * smooth(bez - 0.05, bez, d), 0, 1)
    worn = np.clip(np.exp(-((d - 0.10) / 0.03) ** 2) * (0.6 + 0.4 * noise(g, 4, 72)), 0, 1)
    mesh('body', g, z, (d > 0) & (d < bez + 0.02), wood(tile=4.4, loc=(0.2, 0.3, 0), gain=1.2), dark=dark, worn=worn, frost=0.0)
    ds = d - bez
    mesh('screen', g, 0.10 + 0.05 * round_edge(ds, 0.08), ds > -0.02, ice('screen', deep=(0.05, 0.22, 0.45), pale=(0.25, 0.55, 0.80), seed=5.0), frost=np.clip(0.5 * smooth(0.10, 0, ds), 0, 1), dark=0.0)
    def disc(cx, cy, r, mat, zz, **k):
        dd = r - np.hypot(g.X - cx, g.Y - cy)
        mesh('disc', g, zz + 0.22 * round_edge(dd, r * 0.45), dd > 0, mat, **k)
    W, I = wood('w2', tile=2.2, gain=1.3), ice('i2', seed=2.0)
    disc(-1.25, -0.10, 0.60, W, 0.10, dark=np.clip(np.exp(-((np.hypot(g.X + 1.25, g.Y + 0.10) - 0.46) / 0.02) ** 2), 0, 1), worn=0.3, frost=0.0)
    disc(-1.25, -0.10, 0.28, I, 0.30, frost=0.5, dark=0.0)
    disc(1.42, -0.26, 0.44, I, 0.12, frost=0.35, dark=0.0)
    disc(1.36, 0.50, 0.25, W, 0.10, dark=0.0, worn=0.3, frost=0.0)
    disc(0.62, -0.52, 0.18, W, 0.10, dark=0.0, worn=0.3, frost=0.0)
    m = snow_strip(g, np.random.default_rng(9), -2.0, 1.7, 1.20, 0.26, 0.2, 22)
    mesh('snow', g, 0.36 + inflate(g, m) * 1.0, m, snow())
    done('turn', w, h, PAD, 86)


def logo():
    """CAPYLANCHE: fat ice letters tumbling slightly, snow lying on every top edge, on a carved wooden board cut to their shape."""
    from PIL import ImageFont
    font_file = os.path.join(CACHE, '..', 'RammettoOne.ttf')
    if not os.path.exists(font_file):
        urllib.request.urlretrieve('https://raw.githubusercontent.com/google/fonts/main/ofl/rammettoone/RammettoOne-Regular.ttf', font_file)
    w, h = 1640, 500
    g = frame(w, h, res=2300)
    rng = np.random.default_rng(12)
    text = 'CAPYLANCHE'
    ss = 2
    k = ss / g.step
    font = ImageFont.truetype(font_file, int(1.52 * k))
    adv = [font.getlength(c) / k * 1.015 for c in text]
    total = sum(adv)
    im = Image.new('L', (g.nx * ss, g.ny * ss), 0)
    x = -total / 2
    for i, c in enumerate(text):
        t = (x + adv[i] / 2) / (total / 2)
        cx, cy = x + adv[i] / 2, -0.30 + 0.62 * (1 - t * t) - 0.06 * (i % 2)      # riding over a hill
        lay = Image.new('L', im.size, 0)
        px = ((cx + g.hw) * k, (g.hh - cy) * k)
        ImageDraw.Draw(lay).text(px, c, font=font, fill=255, anchor='mm')
        lay = lay.rotate(-t * 9 + rng.uniform(-2.5, 2.5), center=px, resample=Image.BICUBIC)
        im = Image.fromarray(np.maximum(np.asarray(im), np.asarray(lay)))
        x += adv[i]
    cov = np.asarray(im.resize((g.nx, g.ny), Image.LANCZOS), float)[::-1] / 255
    d = g.blur(g.sdf(cov > 0.5), 0.012)

    # Board: a rounded outline around the whole word, carved from one plank.
    solid = ndimage.binary_closing(np.pad(d > -0.02, 60), iterations=int(0.20 / g.step))[60:-60, 60:-60]
    db = g.blur(g.sdf(ndimage.binary_fill_holes(solid)), 0.05) + 0.27 + 0.012 * noise(g, 1.8, 91)
    line = np.exp(-((db - 0.12) / 0.013) ** 2)
    zb = 0.34 * round_edge(db, 0.13) - 0.035 * line + 0.012 * noise(g, 2.2, 92)
    under = smooth(-0.13, 0.0, d)                          # soot-dark bed around the letters makes them pop
    dark = np.clip(0.8 * line + 0.7 * smooth(0.05, 0, db) + 0.72 * under + 0.12, 0, 1)
    worn = np.clip(np.exp(-((db - 0.075) / 0.025) ** 2) * (0.7 + 0.4 * noise(g, 4, 93)), 0, 1)
    mesh('board', g, zb, db > 0, wood(tile=5.8, loc=(0.3, 0.42, 0), gain=1.25), dark=dark, worn=worn, frost=0.0)

    zl = 0.30 + 0.46 * round_edge(d, 0.17) + 0.02 * noise(g, 2.2, 94)
    frost = np.clip(0.50 * smooth(0.07, 0.0, d) + 0.30 * smooth(-0.1, 0.7, noise(g, 2.4, 95, 4)) + 0.35 * smooth(-0.9, 0.9, g.Y), 0, 0.85)
    mesh('letters', g, zl, d > 0, ice('ice', deep=(0.05, 0.34, 0.68), pale=(0.42, 0.78, 0.97), seed=6.6, scale=1.1, cracks=0.8), frost=frost, dark=0.0)

    # Snow: whatever part of a letter has open air right above it.
    M = d > 0.0
    drop = int(0.19 / g.step)
    below = np.zeros_like(M)
    below[:-drop] = M[drop:]                               # letter material still above this point
    top = M & ~below
    lumps = g.blur(top.astype(float), 0.05) * (1 + 0.22 * noise(g, 5, 96, 2))
    m = lumps > 0.32
    lab, n = ndimage.label(m)
    size = ndimage.sum(m, lab, range(1, n + 1)) * g.step ** 2
    m = np.isin(lab, 1 + np.nonzero(size > 0.035)[0])
    mesh('snow', g, 0.70 + inflate(g, m) * 1.15 * (1 + 0.08 * noise(g, 5, 97)), m, snow())
    shadow_catcher(size=20)
    done('logo', w, h, fade=0.03, q=92)


PARTS = {f.__name__: f for f in (wood_panel, ice_panel, slot, snow_cap, sign, backdrop, drift, turn, logo)}
PARTS['button_wide'] = lambda: plank_button('button_wide', 'wood')
PARTS['button_wide_active'] = lambda: plank_button('button_wide_active', 'active')
PARTS['button_ice'] = lambda: plank_button('button_ice', 'ice')

if __name__ == '__main__':
    for p in sys.argv[1:] or PARTS: PARTS[p]()

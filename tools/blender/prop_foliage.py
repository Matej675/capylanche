"""Renders the needle/branch cards of the pines from real modelled twigs (Cycles, orthographic), adds snow in image space and packs the foliage atlas.
Output: foliage_d.png-like webp (needle albedo + alpha) and foliage_n.webp (normal.xy, snow height). 4 x 2 tiles of 512 px.
Tiles: 0 bough A, 1 bough B, 2 bough C, 3 hanging curtain | 4 spire, 5 dead twig, 6 safety net, 7 sapling bough
"""
import sys, numpy as np, math, os
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
from PIL import Image
from prop_common import *
WORK = sys.argv[1]; S = 512; SS = 2
bpy = bpy_()

def curve(p0, d, L, n, bend=(0, 0, 0), jit=0., r=None):
    p = np.zeros((n + 1, 3)); p[0] = p0; d = nz(d)
    for i in range(n): d = nz(d + np.asarray(bend) / n + (r.normal(0, jit, 3) if jit else 0)); p[i + 1] = p[i] + d * L / n
    return p
class Twigs:
    def __init__(s, seed): s.r = np.random.default_rng(seed); s.tw = []; s.P = []; s.F = []; s.C = []; s.o = 0; s.skel = []
    def twig(s, pts, rad, needle, dens, cone=.9, tipcol=1., snow=0., bare=.0):
        """A woody twig with needles all around, pointing forward."""
        r = s.r; seg = np.linalg.norm(np.diff(pts, axis=0), axis=1); cum = np.r_[0, np.cumsum(seg)]; L = cum[-1]; d = nz(np.gradient(pts, axis=0))
        # wood
        n = len(pts); fr = [frame(x) for x in d]
        for i in range(n):
            for k in range(4): a = k * np.pi / 2; s.P.append(pts[i] + (fr[i][:, 0] * math.cos(a) + fr[i][:, 1] * math.sin(a)) * rad * (1 - .75 * cum[i] / L)); s.C.append([.085, .050, .030])
        for i in range(n - 1):
            for k in range(4): a, b = s.o + i * 4 + k, s.o + i * 4 + (k + 1) % 4; s.F += [[a, b, b + 4], [a, b + 4, a + 4]]
        s.o += 4 * n
        m = int(L * dens)
        if m and needle:
            t = np.sort(r.uniform(bare, 1, m)) * L; pos = np.stack([np.interp(t, cum, pts[:, k]) for k in range(3)], 1); dd = nz(np.stack([np.interp(t, cum, d[:, k]) for k in range(3)], 1)); a = r.uniform(0, 2 * np.pi, m)
            u = nz(np.cross(dd, r.normal(size=(m, 3)))); v = np.cross(dd, u); side = u * np.cos(a)[:, None] + v * np.sin(a)[:, None]; op = cone * r.uniform(.6, 1.15, m); ndir = nz(dd + side * op[:, None])
            ln = needle * r.uniform(.7, 1.15, m) * (1 - .35 * (t / L) ** 4); w = needle * .085; b0 = nz(np.cross(ndir, side)); b1 = np.cross(ndir, b0)
            base = pos; tip = pos + ndir * ln[:, None]; mid = pos + ndir * ln[:, None] * .45
            tt = (t / L)[:, None]; g = np.array([.022, .062, .048]) * (1 - tt) + np.array([.050, .120, .068]) * tt * tipcol; g = g * r.uniform(.7, 1.35, (m, 1)); g[:, 0] *= r.uniform(.85, 1.4, m)
            for q, c in ((base + b0 * w * .5, .55), (mid + b0 * w, 1), (mid + b1 * w, 1), (mid - b0 * w, 1), (mid - b1 * w, 1), (tip, 1.5)): s.P += list(q); s.C += list(g * c)
            I = np.arange(m) + s.o; q = lambda k: I + k * m
            for f in ((0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 1), (1, 5, 2), (2, 5, 3), (3, 5, 4), (4, 5, 1)): s.F += np.column_stack([q(f[0]), q(f[1]), q(f[2])]).tolist()
            s.o += 6 * m
        if snow:
            k = max(2, int(L / .005)); t = np.linspace(.02, 1, k) * L; pos = np.stack([np.interp(t, cum, pts[:, j]) for j in range(3)], 1)
            s.skel.append(np.column_stack([pos[:, :2], snow * np.clip(1.08 - (t / L) ** 1.7, 0, 1) * r.uniform(.75, 1.2) * np.ones(k), pos[:, 2]]))
def render(tw, name, cx=.5, cy=.5, span=1.):
    sc = bpy.context.scene
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    ob = to_obj(np.array(tw.P), tw.F, name); me = ob.data; at = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', np.column_stack([np.array(tw.C), np.ones(len(tw.C))]).ravel()); me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool))
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = span; co = bpy.data.objects.new('c', cam); co.location = (cx, cy, 5); sc.collection.objects.link(co); sc.camera = co
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 12; sc.cycles.use_denoising = False; sc.cycles.pixel_filter_type = 'BOX'; sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = S * SS; sc.render.threads_mode = 'FIXED'; sc.render.threads = 3
    sc.view_settings.view_transform = 'Raw'; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '16'; sc.cycles.max_bounces = 0
    out = []
    for mode in ('col', 'nrm', 'ao'):
        m = bpy.data.materials.new(mode); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); e = nt.nodes.new('ShaderNodeEmission'); o = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0], o.inputs[0])
        if mode == 'col': a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'c'; nt.links.new(a.outputs[0], e.inputs[0])
        elif mode == 'nrm':
            g = nt.nodes.new('ShaderNodeNewGeometry'); v = nt.nodes.new('ShaderNodeVectorMath'); v.operation = 'MULTIPLY_ADD'; v.inputs[1].default_value = (.5,) * 3; v.inputs[2].default_value = (.5,) * 3; nt.links.new(g.outputs['Normal'], v.inputs[0]); nt.links.new(v.outputs[0], e.inputs[0])
        else:
            a = nt.nodes.new('ShaderNodeAmbientOcclusion'); a.inputs['Distance'].default_value = .09; a.samples = 6; nt.links.new(a.outputs['AO'], e.inputs[0])
        me.materials.clear(); me.materials.append(m); p = f'{WORK}/fol_{name}_{mode}.png'; sc.render.filepath = p; bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(p); im.colorspace_settings.name = 'Non-Color'; im.alpha_mode = 'STRAIGHT'; a = np.array(im.pixels[:], np.float32).reshape(S * SS, S * SS, 4)[::-1]; bpy.data.images.remove(im); out.append(a)
    al = out[0][..., 3:]; ds = lambda a: a.reshape(S, SS, S, SS, -1).mean((1, 3)); A = ds(al)[..., 0]; w = np.maximum(ds(al), 1e-4)
    col, nrm, ao = [ds(o[..., :3] * al) / w for o in out]
    return A, col, nrm * 2 - 1, ao[..., 0]
def snowmap(tw, seed, rscale=1., cx=.5, cy=.5, span=1.):
    """Soft union of round clumps along the twigs, seen from the camera."""
    if not tw.skel: return np.zeros((S, S)), np.full((S, S), -1.)
    sk = np.vstack(tw.skel); sk = sk[sk[:, 2] * rscale > .0075]; t = cKDTree(sk[:, :2]); yy, xx = np.mgrid[0:S, 0:S]; px = np.column_stack([(xx.ravel() + .5) / S * span + cx - span / 2, (S - yy.ravel() - .5) / S * span + cy - span / 2])
    n1 = noise3.fbm(np.column_stack([px * 6, np.full(len(px), seed * 1.7)]), 3); n2 = noise3.fbm(np.column_stack([px * 26, np.full(len(px), seed * 2.3)]), 2)
    d, i = t.query(px, k=28); rr = sk[i, 2] * rscale * np.clip(1 + .75 * n1 + .22 * n2, .05, 2)[:, None]
    f = np.clip(1.25 - (d / np.maximum(rr, 1e-4)) ** 2, -1.5, 2); k = 6.; F = np.log(np.exp(k * f).mean(1)) / k + .10
    F = F.reshape(S, S); H = np.sqrt(np.clip(F, 0, None)) * sk[:, 2].mean() * rscale
    return H, F
def finish(A, col, nrm, ao, H, F, dark=1.):
    snow = np.clip(.5 + F * .9, 0, 1); hs = ndi.gaussian_filter(H, 1.6); gx = (np.roll(hs, -1, 1) - np.roll(hs, 1, 1)) * S / 2; gy = (np.roll(hs, -1, 0) - np.roll(hs, 1, 0)) * S / 2
    k = 1.15; sn = nz(np.dstack([-gx * k, gy * k, np.ones_like(H)]))
    m = ndi.gaussian_filter(np.clip((snow - .5) * 5, 0, 1), .7)[..., None]
    # needle colour: occlusion inside the bough, then bleed outwards so mips and back faces never show black
    c = col * (.35 + .65 * np.clip(ao, 0, 1))[..., None] * dark; w = (A > .35).astype(float); fill = c * w[..., None]; fw = w.copy(); fin = c.copy(); have = w > 0
    for sg in (2, 5, 12, 40):
        b = ndi.gaussian_filter(fill, (sg, sg, 0)) / np.maximum(ndi.gaussian_filter(fw, sg), 1e-5)[..., None]; ok = ndi.gaussian_filter(fw, sg) > 1e-3; fin = np.where((~have & ok)[..., None], b, fin); have |= ok
    n = nz(nrm * np.array([.8, .8, 1]) * (1 - m) + sn * m); n[A + m[..., 0] < .02] = [0, 0, 1]
    al = np.clip(np.maximum(A, m[..., 0]), 0, 1)
    return np.dstack([fin, al]), np.dstack([n[..., 0] * .5 + .5, n[..., 1] * .5 + .5, snow])

def bough(seed, width=.50, ntw=17, needle=.036, dens=540, snow=.030, sweep=.95, droop=0.):
    t = Twigs(seed); r = t.r; stem = curve((.5, .012, 0), (0, 1, 0), .93, 14, (r.uniform(-.12, .12), 0, 0), .012, r); t.twig(stem, .010, needle * 1.05, dens * .8, .8, snow=snow * 1.9)
    for sd in (-1, 1):
        for i in range(ntw):
            q = (i + .35 + r.uniform(-.25, .25)) / ntw * .93 + .02; p = np.array([np.interp(q, np.linspace(0, 1, 15), stem[:, k]) for k in range(3)])
            prof = (.42 + 1.15 * q) if q < .33 else (1.0 - ((q - .33) / .67) ** 1.35) * .80 + .10; L = width * prof * r.uniform(.82, 1.12); ang = math.radians(58 - 22 * q + r.uniform(-6, 6))
            z = r.uniform(-.03, .02); d = np.array([sd * math.sin(ang), math.cos(ang), z]); c = curve(p, d, L, 7, (-sd * .15, .42 * sweep, -.12 + droop), .03, r); t.twig(c, .0055, needle, dens, .85, snow=snow)
            if L > .10:
                k = max(2, int(L / .042))
                for j in range(k):
                    u = (j + .6) / k * .92; pp = np.array([np.interp(u, np.linspace(0, 1, 8), c[:, m]) for m in range(3)]); dd = nz(np.interp(u, [0, 1], [0, 1]) * (c[-1] - c[-2]) + (c[1] - c[0])); s2 = 1 if j % 2 else -1; pr = np.array([-dd[1], dd[0], 0]) * s2
                    L2 = L * .36 * (1 - .65 * u) * r.uniform(.7, 1.2) + .018; t.twig(curve(pp, dd * .75 + pr * .8 + [0, 0, r.uniform(-.35, .15)], L2, 3, dd * .4, .05, r), .003, needle * .92, dens * .95, .85, snow=snow * .72)
    return t
def curtain(seed):
    """Dark hanging twigs seen from the side; the stem runs along the top edge of the tile."""
    t = Twigs(seed); r = t.r; t.twig(curve((.02, .93, 0), (1, 0, 0), .96, 10, (0, -.05, 0), .02, r), .011, .034, 420, .9)
    for i in range(46):
        x = .03 + .94 * (i + r.uniform(.1, .9)) / 46; L = r.uniform(.45, .90) * (.75 + .25 * math.sin(x * 9 + seed)); c = curve((x, .93, r.uniform(-.05, .05)), (r.uniform(-.25, .25), -1, 0), L, 8, (0, -.4, 0), .05, r); t.twig(c, .005, .034, 560, .75, tipcol=1.05)
        for j in range(5):
            u = r.uniform(.1, .8); pp = np.array([np.interp(u, np.linspace(0, 1, 9), c[:, m]) for m in range(3)]); t.twig(curve(pp, (r.choice([-1, 1]) * r.uniform(.4, .9), -1, 0), L * .22, 3, (0, -.4, 0), .05, r), .003, .031, 520, .75)
    return t
def spire(seed):
    t = Twigs(seed); r = t.r; t.twig(curve((.5, .01, 0), (0, 1, 0), .95, 10, (0, 0, 0), .01, r), .012, .034, 600, .7, snow=.030)
    for w in range(9):
        y = .04 + w * .098; L = .46 * (1 - w / 9.6) ** .9 + .03
        for k in range(7):
            sd = -1 if k % 2 else 1; f = r.uniform(.45, 1); c = curve((.5, y + r.uniform(-.02, .02), r.uniform(0, .05)), (sd * f, .35 - .30 * (1 - w / 9), 0), L * f, 7, (0, -.75 + .5 * w / 9, 0), .03, r); t.twig(c, .005, .035, 560, .85, snow=.030)
            for j in range(4): u = .2 + j * .2; pp = np.array([np.interp(u, np.linspace(0, 1, 8), c[:, m]) for m in range(3)]); t.twig(curve(pp + [0, 0, .01], (sd * .7, -.6, 0), L * .22, 3, (0, -.4, 0), .05, r), .003, .031, 520, .8, snow=.006)
    return t
def deadtwig(seed):
    t = Twigs(seed); r = t.r; stem = curve((.5, .01, 0), (0, 1, 0), .95, 12, (.1, 0, 0), .05, r); t.twig(stem, .014, 0, 0, snow=.022)
    def rec(c, L, lvl):
        for i in range(7 if lvl == 0 else 4):
            u = r.uniform(.12, .92); pp = np.array([np.interp(u, np.linspace(0, 1, len(c)), c[:, m]) for m in range(3)]); dd = nz(c[-1] - c[0]); sd = r.choice([-1, 1]); pr = np.array([-dd[1], dd[0], 0]) * sd; q = curve(pp, dd * .7 + pr, L * (1.1 - .6 * u) * r.uniform(.6, 1.1), 6, dd * .5, .12, r); t.twig(q, .0075 / (lvl + 1), 0, 0, snow=.015 / (lvl + 1))
            if lvl < 2: rec(q, L * .45, lvl + 1)
    rec(stem, .42, 0); return t
def net():
    """Woven orange safety net, exactly 1 m per tile (repeats at the tile borders)."""
    yy, xx = np.mgrid[0:S * 2, 0:S * 2].astype(float) / (S * 2); n = 9; u, v = (xx + yy) * n / 2 * 1.0, (xx - yy) * n / 2 * 1.0
    # square mesh keeps exact tiling
    u, v = xx * n, yy * n; du = np.abs(u - np.round(u) + .02 * np.sin(yy * 2 * np.pi * 4)); dv = np.abs(v - np.round(v) + .02 * np.sin(xx * 2 * np.pi * 4)); w = .135; h = np.maximum(np.sqrt(np.clip(1 - (du / w) ** 2, 0, 1)) * (.85 + .15 * np.sin(yy * 2 * np.pi * 70)), np.sqrt(np.clip(1 - (dv / w) ** 2, 0, 1)) * (.85 + .15 * np.sin(xx * 2 * np.pi * 70))); kn = np.clip(1.15 - np.hypot(du, dv) / .2, 0, 1); h = np.maximum(h, np.sqrt(kn))
    a = (h > .05).astype(float); c = np.array([.80, .135, .015]) * (.45 + .6 * h)[..., None]; nr = nrm(h * .012, S * 2)
    f = lambda q: q.reshape(S, 2, S, 2, -1).mean((1, 3)); A = f(a)[..., 0]; return np.dstack([np.where(A[..., None] > .02, f(c * a[..., None]) / np.maximum(f(a), 1e-3), [.45, .08, .01]), A]), np.dstack([f(nr)[..., :2] * .5 + .5, np.zeros((S, S))])
def nrm(h, n): gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * n / 2; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * n / 2; return nz(np.dstack([-gx, gy, np.ones_like(h)]))

T = {}
for i, (tw, rs) in enumerate([(bough(11), 1.), (bough(23, .53, 15, snow=.035), 1.), (bough(37, .47, 19, snow=.021), 1.), (curtain(5), 1.), (spire(8), 1.), (deadtwig(4), 1.), (None, 0), (bough(51, .52, 12, .05, 440, .034), 1.)]):
    if tw is None: T[i] = net(); continue
    A, c, n, ao = render(tw, f't{i}'); H, F = snowmap(tw, i, rs); T[i] = finish(A, c, n, ao, H, F, 1.0); print('tile', i, len(tw.F), 'tris, cover', round(float((T[i][0][..., 3] > .5).mean()), 3), flush=True)
D = np.zeros((S * 2, S * 4, 4), np.float32); N = np.zeros((S * 2, S * 4, 3), np.float32)
for i, (d, n) in T.items():
    if i != 6: d[:5, :, 3] = d[:, :5, 3] = d[:, -5:, 3] = 0  # nothing may touch a tile border, or mips draw a line there
for i, (d, n) in T.items(): y, x = divmod(i, 4); D[y * S:y * S + S, x * S:x * S + S] = d; N[y * S:y * S + S, x * S:x * S + S] = n
srgb = lambda c: np.where(np.clip(c, 0, 1) <= .0031308, np.clip(c, 0, 1) * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - .055)
d8 = (np.dstack([srgb(D[..., :3]), D[..., 3]]) * 255 + .5).astype(np.uint8); n8 = (np.clip(N, 0, 1) * 255 + .5).astype(np.uint8)
Image.fromarray(d8[..., :3]).save(f'{OUT_TEX}/foliage_d.webp', quality=86, method=5)
Image.fromarray(np.dstack([d8[..., 3]] * 3)).save(f'{OUT_TEX}/foliage_a.webp', quality=92, method=5)
Image.fromarray(n8).save(f'{OUT_TEX}/foliage_n.webp', quality=90, method=5)
# preview: snow over needles on grey
s = np.clip((N[..., 2:3] - .35) / .3, 0, 1); li = nz(np.array([-.5, .6, .6])); nn = N[..., :2] * 2 - 1; nn = np.dstack([nn, np.sqrt(np.clip(1 - (nn ** 2).sum(2), 0, 1))]); sh = np.clip(nn @ li, 0, 1)[..., None]
c = D[..., :3] * (1 - s) + np.array([.82, .87, .95]) * s; c = c * (sh * 1.1 + np.array([.25, .32, .45])); c = c * D[..., 3:] + (1 - D[..., 3:]) * np.array([.30, .42, .6]); Image.fromarray((srgb(c) * 255).astype(np.uint8)).save(f'{WORK}/foliage_prev.png')

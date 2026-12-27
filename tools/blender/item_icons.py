"""Hero pictures for the HUD, the phone and the menus. Usage: python item_icons.py <item ids|sleds|all> [--icon] [--spp N]"""
import sys, os, math
if '--icon' not in sys.argv: sys.argv.append('--icon')  # live occlusion instead of baked masks
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import item_build as I, sled_build as SB
from sled_lib import *
from PIL import Image, ImageFilter, ImageChops, ImageDraw
from scipy.ndimage import gaussian_filter

OUT = ROOT + '/public/icons'; TMP = SCRATCH + '/icons'; os.makedirs(TMP, exist_ok=True); os.makedirs(OUT + '/items', exist_ok=True); os.makedirs(OUT + '/sleds', exist_ok=True)

def finish(src, dst, sizes, under=None, over=None, outline=1.0, sat=1.12, shadow_tint=False):
    """Punch, soft dark outline + drop shadow so the picture holds on wood, ice or snow, then downsample."""
    im = Image.open(src).convert('RGBA'); W, H = im.size; a = np.asarray(im, float) / 255; rgb, al = a[..., :3], a[..., 3]
    l = rgb @ [.3, .59, .11]; rgb = np.clip(l[..., None] + (rgb - l[..., None]) * sat, 0, 1); k = W / 512
    lay = np.zeros((H, W, 4))
    def comp(c, m):  # premultiplied "over"
        lay[..., :3] = c * m[..., None] + lay[..., :3] * (1 - m[..., None]); lay[..., 3] = m + lay[..., 3] * (1 - m)
    d = np.clip(gaussian_filter(al, 7 * k) * 1.9, 0, 1) * .62 * outline; s = np.roll(gaussian_filter(al, 12 * k), (int(9 * k), int(3 * k)), (0, 1)) * .5 * outline
    comp(np.array([.035, .055, .10]), np.clip(np.maximum(d, s), 0, 1))
    if under is not None: comp(under[..., :3], under[..., 3])
    lay[..., :3] = rgb * al[..., None] + lay[..., :3] * (1 - al[..., None]); lay[..., 3] = al + lay[..., 3] * (1 - al)
    if over is not None: comp(over[..., :3], over[..., 3])
    o = lay.copy(); o[..., :3] = np.where(o[..., 3:] > 1e-4, o[..., :3] / np.maximum(o[..., 3:], 1e-4), 0); big = Image.fromarray((np.clip(o, 0, 1) * 255 + .5).astype(np.uint8), 'RGBA')
    for (w, h), suf in sizes:
        q = big.convert('RGBa').resize((w, h), Image.LANCZOS).convert('RGBA').filter(ImageFilter.UnsharpMask(.7, 60, 0)); q.save(f'{dst}{suf}.webp', quality=90, method=6)
    return big

ITEM_SIZES = [((256, 256), ''), ((128, 128), '_128')]

def fbm2(S, seed, beta=1.6, lo=2, hi=60):
    f = np.fft.fftfreq(S) * S; r = np.hypot(*np.meshgrid(f, f)); a = np.where((r >= lo) & (r <= hi), 1 / np.maximum(r, 1) ** beta, 0); n = np.fft.ifft2(np.fft.fft2(np.random.RandomState(seed).randn(S, S)) * a).real; return (n - n.mean()) / n.std()

def steam(S, curls, col=(.93, .97, 1.0), alpha=.85, width=.026, seed=1):
    """Soft rising wisps drawn as thick wavy strokes that fade out at both ends."""
    m = np.zeros((S, S)); yy, xx = np.mgrid[0:S, 0:S] / S; n = fbm2(S, seed)
    for x0, y0, y1, amp, ph, w in curls:
        t = np.clip((y0 - yy) / (y0 - y1), 0, 1); cx = x0 + amp * np.sin(t * 6.0 + ph) * (0.35 + t); ww = width * w * (.55 + .8 * np.sin(np.clip(t, 0, 1) * math.pi) ** .8); d = np.abs(xx - cx) / ww
        k = np.exp(-d ** 2.6) * np.sin(np.clip(t, 0, 1) * math.pi) ** .55 * (yy < y0) * (yy > y1); m = np.maximum(m, k * (.85 + .15 * n))
    m = gaussian_filter(m, S / 330); o = np.zeros((S, S, 4)); o[..., :3] = col; o[..., 3] = np.clip(m, 0, 1) * alpha; return o

def puff(S, blobs, seed=3, col=(.80, .93, 1.0), alpha=.95):
    yy, xx = np.mgrid[0:S, 0:S] / S; n = fbm2(S, seed); n2 = fbm2(S, seed + 1, 1.2, 6, 90); m = np.zeros((S, S)); sh = np.zeros((S, S))
    for x, y, r, a in blobs: d = np.hypot(xx - x, yy - y) / r + n * .13 + n2 * .06; k = np.clip(1.15 - d, 0, 1); m = np.maximum(m, np.clip(k * 2.4, 0, 1) * a); sh = np.maximum(sh, np.clip((1 - d) * 1.2 - (yy - y) / r * .45, 0, 1) * a)
    o = np.zeros((S, S, 4)); base = np.array(col); o[..., :3] = base * (.62 + .45 * np.clip(sh, 0, 1)[..., None]); o[..., :3] = np.clip(o[..., :3], 0, 1); o[..., 3] = gaussian_filter(m, S / 300) * alpha; return o

def glow(S, col, r=.46, p=2.2, a=.8, cx=.5, cy=.5):
    yy, xx = np.mgrid[0:S, 0:S] / S; d = np.hypot(xx - cx, yy - cy) / r; o = np.zeros((S, S, 4)); o[..., :3] = col; o[..., 3] = np.clip(1 - d, 0, 1) ** p * a; return o

def flame_mesh(z0, L, r, name='flame'):
    """Rocket flame for the boosters picture: nested emissive teardrops."""
    out = []
    for k, (l, w, col, st) in enumerate(((1, 1, (1, .16, .01), 3.2), (.74, .72, (1, .42, .03), 7), (.48, .45, (1, .85, .45), 16))):
        pr = [(.0, 0)] + [(r * w * math.sin(min(1, t * 1.25 + .12) * math.pi) ** .7 * (1 - t) ** .35, t * l * L) for t in np.linspace(.02, 1, 12)]; n = 20; P, F = [], []
        for rr, z in pr:
            for a in np.arange(n) / n * 6.283: P.append((rr * math.sin(a), rr * math.cos(a), z0 - z))
        for i in range(len(pr) - 1):
            for j in range(n): F.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j))
        o = mesh_obj(name + str(k), P, F, [(0, 0)] * len(P), name + str(k)); o.data.materials.clear(); m = bpy.data.materials.new('fl' + str(k)); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); e = t.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (*col, 1); e.inputs[1].default_value = st
        tr = t.nodes.new('ShaderNodeBsdfTransparent'); lw = t.nodes.new('ShaderNodeLayerWeight'); lw.inputs[0].default_value = .35; mx = t.nodes.new('ShaderNodeMixShader'); t.links.new(lw.outputs['Facing'], mx.inputs[0]); t.links.new(e.outputs[0], mx.inputs[1]); t.links.new(tr.outputs[0], mx.inputs[2]); q = t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(mx.outputs[0], q.inputs[0]); o.data.materials.append(m); out.append(o)
    return out

def water_mat():
    g = G('w_icon'); x, y, z = g.xyz(); rr = g.math('SQRT', g.add(g.pow(x, 2.0), g.pow(z, 2.0))); n = g.noise(3.2, 3, .5); n2 = g.noise(9, 3, .5); v = g.voro(3.2, vec=g.map(g.obj(), (1, 1, 1)), feature='DISTANCE_TO_EDGE')
    q = g.add(g.math('DIVIDE', rr, WR[0]), g.mul(g.sub(n, .5), .4)); c = g.mix(g.ramp(q, .25, 1.0), (.0, .16, .15), (.05, .62, .50)); c = g.mix(g.mul(g.ramp(v, .07, .0), .55), c, (.45, 1, .85)); c = g.mix(g.ramp(q, .93, 1.02), c, (.8, .97, .94)); m = g.out(c, .06, 0.0, g.bump(g.add(g.mul(n2, .6), g.math('SINE', g.mul(rr, 26 / WR[0]))), .012 * WR[0]), bevel=0)
    g.p.inputs['Emission Color'].default_value = (0, .5, .4, 1); g.p.inputs['Emission Strength'].default_value = .18; return m
WR = [1.4]

def ready(M):
    build(M, draft=True, ground=False); ex = getattr(M, 'extra_objs', lambda: [])()
    for o in ex:
        o.data.materials.clear()
        if o.name == 'water': WR[0] = max(o.dimensions) / 2; o.data.materials.append(water_mat())
        elif o.name == 'led': o.data.materials.append(emissive('led_i', (1, .03, .01), 14))
        elif o.name == 'ember': o.data.materials.append(emissive('ember_i', (1, .22, .02), 9))
    return ex

def start(seed): reset(); RNG.seed(sum(map(ord, seed)))
def duplicate_all(M):
    """Second copy of everything in the scene, moved by matrix M (game space)."""
    C = np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1.0]]); B = C @ M @ C.T
    for o in list(bpy.data.objects): q = o.copy(); bpy.context.collection.objects.link(q); q.matrix_world = Matrix(B.tolist()) @ o.matrix_world

def icon(i, spp):
    p = f'{TMP}/{i}.png'; d = f'{OUT}/items/{i}'; S = 512; under = over = None
    if i == 'rpg':
        start(i); M = I.rpg(); M.parts = [q for q in M.parts if q.grp != 'tail']; ready(M); hero(p, (1.0, .42, .62), roll=-24, spp=spp, fill=.96)
    elif i == 'grenade':
        start(i); ready(I.grenade()); hero(p, (-.75, .42, .85), roll=9, spp=spp, fill=.90)
    elif i == 'boosters':
        start(i); ready(I.boosters()); flame_mesh(-.55, .62, .105); duplicate_all(moved(.30, .0, .10)); hero(p, (.95, .55, .42), roll=-38, spp=spp, fill=.97)
    elif i == 'harpoon':
        start(i); M = I.harpoon(); hk = [q for q in M.parts if q.grp == 'hook']; [q.xf(None, (0, 0, .44)) for q in hk]; ready(M); hero(p, (1.0, .40, .55), roll=-26, spp=spp, fill=.97)
    elif i == 'hotspring':
        start(i); ready(I.hotspring()); hero(p, (.25, .72, 1.0), spp=spp, fill=.95); over = steam(S, [(.32, .56, .10, .035, .3, 1.25), (.50, .60, .03, .042, 1.6, 1.5), (.68, .56, .12, .035, 3.0, 1.25)], alpha=.92, width=.030)
        im = Image.open(p); w = Image.new('RGBA', im.size, (0, 0, 0, 0)); w.paste(im, (0, int(im.size[1] * .13))); w.save(p)
    elif i == 'yuzu':
        start(i); ready(I.yuzu()); hero(p, (.45, .42, 1.0), roll=8, spp=spp, fill=.80); under = glow(S, (1.0, .72, .18), .50, 1.5, .85)
    elif i == 'mate':
        start(i); ready(I.mate()); hero(p, (.35, .42, 1.0), roll=4, spp=spp, fill=.84); im = Image.open(p); w = Image.new('RGBA', im.size, (0, 0, 0, 0)); w.paste(im, (-int(im.size[0] * .02), int(im.size[1] * .075))); w.save(p)
        under = steam(S, [(.34, .50, .04, .035, .2, 1.2), (.50, .46, .0, .04, 2.2, 1.35)], alpha=.9, width=.028)
    elif i == 'yeti':
        start(i); ready(I.horn()); hero(p, (.15, .30, 1.0), roll=10, spp=spp, fill=.86); im = Image.open(p); w = Image.new('RGBA', im.size, (0, 0, 0, 0)); w.paste(im, (-int(im.size[0] * .065), int(im.size[1] * .07))); w.save(p)
        a = np.asarray(im)[..., 3]; under = puff(S, [(.80, .20, .15, 1), (.90, .32, .11, .95), (.68, .12, .11, .9), (.93, .15, .10, .8), (.80, .05, .07, .6), (.56, .07, .06, .5)])
    elif i == 'question':
        start(i); cu = bpy.data.curves.new('q', 'FONT'); cu.body = '?'; cu.font = bpy.data.fonts.load('/usr/share/fonts/truetype/freefont/FreeSansBold.ttf'); cu.extrude = .11; cu.bevel_depth = .045; cu.bevel_resolution = 4; cu.offset = .012; o = bpy.data.objects.new('q', cu); o.rotation_euler = (math.pi / 2, 0, 0); bpy.context.collection.objects.link(o)
        g = G('qm'); n = g.noise(6, 5, .6); x, y, z = g.xyz(); c = g.mix(g.ramp(y, 0, .7), (.95, .30, .02), (1.0, .66, .08)); c = g.mix(g.mul(g.ramp(n, .5, .75), .25), c, (.7, .16, .01)); c, ro, me = snowcap(g, c, .22, 0.0, .55); cu.materials.append(g.out(c, ro, me, g.bump(n, .02), bevel=.01)); g.p.inputs['Emission Color'].default_value = (1, .35, .02, 1); g.p.inputs['Emission Strength'].default_value = .16
        hero(p, (.42, .18, 1.0), roll=6, spp=spp, fill=.80); under = glow(S, (.45, .85, 1.0), .50, 1.7, .55)
    elif i == 'none':
        SB.decal_paw(TMP + '/paw.png', (205, 226, 244)); im = Image.open(TMP + '/paw.png').resize((330, 330), Image.LANCZOS); w = Image.new('RGBA', (S, S), (205, 226, 244, 0)); w.paste(im, (91, 84)); a = np.asarray(w, float) / 255; m = a[..., 3]; ins = np.clip(m - np.roll(gaussian_filter(m, 5), (6, 4), (0, 1)), 0, 1); o = np.zeros((S, S, 4)); o[..., :3] = np.array([.80, .89, .96]) * (1 - ins[..., None] * .55); o[..., 3] = m * .34 + ins * .22; big = Image.fromarray((np.clip(o, 0, 1) * 255).astype(np.uint8), 'RGBA')
        for (w_, h_), suf in ITEM_SIZES: big.resize((w_, h_), Image.LANCZOS).save(f'{d}{suf}.webp', quality=90, method=6)
        return
    finish(p, d, ITEM_SIZES, under, over); print('icon', i, flush=True)

def sled_icon(i, spp):
    start(i); M = SB.ALL[i](); ready(M); p = f'{TMP}/sled_{i}.png'; hero(p, (1.05, .50, 1.05), (384, 256), spp=spp, fill=.93, shadow=True, lens=70, key=1.1); finish(p, f'{OUT}/sleds/{i}', [((384, 256), '')], outline=.55, sat=1.08); print('sled icon', i, flush=True)

if __name__ == '__main__':
    a = [q for q in sys.argv[1:] if not q.startswith('--') and not q.isdigit()]; spp = int(sys.argv[sys.argv.index('--spp') + 1]) if '--spp' in sys.argv else 48
    IT = ['rpg', 'grenade', 'boosters', 'harpoon', 'hotspring', 'yuzu', 'mate', 'yeti', 'question', 'none']
    for q in (IT + ['sleds'] if not a or a[0] == 'all' else a[0].split(',')):
        if q == 'sleds': [sled_icon(s, spp) for s in SB.ALL]
        elif q in SB.ALL: sled_icon(q, spp)
        else: icon(q, spp)

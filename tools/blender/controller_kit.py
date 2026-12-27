"""Shared kit for the phone controller and the UI textures: carved wood, frosted ice, snow, wool cord.

Everything is modelled as dense sculpted height fields (one vertex per ~pixel) seen straight from the front:
x = right, y = up (gravity is -y, so snow rests on top edges), z = towards the viewer.
Light always comes from the top left. Used by controller_parts.py and controller_ui.py.
"""
import math, os, sys, time, urllib.request
import bpy
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage, sparse
from scipy.sparse.linalg import cg

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CACHE = os.environ.get('CAPY_TEX', '/tmp/claude-0/s/516623735224/scratchpad/controller/tex')
WORK = os.environ.get('CAPY_OUT', '/tmp/claude-0/s/516623735224/scratchpad/controller/out')
SAMPLES = int(os.environ.get('SAMPLES', '96'))
SCALE = float(os.environ.get('RES', '1'))        # 0.5 = quick preview
os.makedirs(WORK, exist_ok=True)
os.makedirs(CACHE, exist_ok=True)


def texture(name, kind):
    """Poly Haven scan (CC0), downloaded once. kind: diff, rough, disp."""
    path = os.path.join(CACHE, f'{name}_{kind}_2k.jpg')
    if not os.path.exists(path):
        url = f'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/{name}/{name}_{kind}_2k.jpg'
        urllib.request.urlretrieve(url, path)
    return bpy.data.images.load(path, check_existing=True)


# ------------------------------------------------------------------ shapes (all in units, on a square grid)

class Grid:
    """Sampling grid covering [-half_w, half_w] x [-half_h, half_h]."""
    def __init__(self, half_w, half_h=None, res=900):
        half_h = half_h or half_w
        self.hw, self.hh = half_w, half_h
        n = max(64, int(res * SCALE))
        self.step = 2 * half_w / n
        self.nx, self.ny = n + 1, int(round(2 * half_h / self.step)) + 1
        self.x = np.linspace(-half_w, half_w, self.nx)
        self.y = np.linspace(-half_h, half_h, self.ny)
        self.X, self.Y = np.meshgrid(self.x, self.y)
        self.R = np.hypot(self.X, self.Y)
        self.A = np.arctan2(self.Y, self.X)

    def sdf(self, mask):
        """Signed distance to the edge of a boolean mask, positive inside, in units."""
        inside = ndimage.distance_transform_edt(mask)
        outside = ndimage.distance_transform_edt(~mask)
        return (inside - outside) * self.step

    def raster(self, draw, ss=3):
        """draw(ImageDraw, to_px, px_per_unit) on a supersampled mask -> float coverage 0..1 on the grid."""
        w, h = self.nx * ss, self.ny * ss
        im = Image.new('L', (w, h), 0)
        k = ss / self.step
        draw(ImageDraw.Draw(im), lambda p: ((p[0] + self.hw) * k, (self.hh - p[1]) * k), k)
        a = np.asarray(im.resize((self.nx, self.ny), Image.LANCZOS), dtype=np.float64)[::-1] / 255
        return a

    def blur(self, a, units): return ndimage.gaussian_filter(a, units / self.step)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def round_edge(d, r):
    """Quarter-circle bevel: 0 at the edge (d=0), 1 once d >= r."""
    t = np.clip(d / r, 0, 1)
    return np.sqrt(np.clip(1 - (1 - t) ** 2, 0, 1))


def noise(g, freq, seed, octaves=3):
    """Smooth value noise in about -1..1, `freq` cells per unit."""
    rng = np.random.default_rng(seed)
    out = np.zeros_like(g.X)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        f = freq * 2 ** o
        nx, ny = int(2 * g.hw * f) + 4, int(2 * g.hh * f) + 4
        t = rng.uniform(-1, 1, (ny, nx))
        c = [((g.Y + g.hh) * f + 1).ravel(), ((g.X + g.hw) * f + 1).ravel()]
        out += amp * ndimage.map_coordinates(t, c, order=3, mode='nearest').reshape(g.X.shape)
        tot += amp
        amp *= 0.5
    return out / tot


def inflate(g, mask, power=0.5):
    """Balloon shape: solves a soap film over the mask, so there are no creases. Peak is about the local half width."""
    f = 3                                                   # solve coarse, then scale up
    m = mask[::f, ::f]
    idx = -np.ones(m.shape, int)
    idx[m] = np.arange(m.sum())
    n = int(m.sum())
    rows, cols, vals = [np.arange(n)], [np.arange(n)], [np.full(n, 4.0)]
    ys, xs = np.nonzero(m)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
        yy, xx = np.clip(ys + dy, 0, m.shape[0] - 1), np.clip(xs + dx, 0, m.shape[1] - 1)
        j = idx[yy, xx]
        ok = j >= 0
        rows.append(np.nonzero(ok)[0]); cols.append(j[ok]); vals.append(np.full(ok.sum(), -1.0))
    L = sparse.csr_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), (n, n))
    u, _ = cg(L, np.full(n, (g.step * f) ** 2), rtol=1e-4, maxiter=3000)
    z = np.zeros(m.shape)
    z[m] = np.clip(u, 0, None) * 2
    big = ndimage.zoom(z, f, order=1)[:g.ny, :g.nx]
    big = np.pad(big, ((0, g.ny - big.shape[0]), (0, g.nx - big.shape[1])))
    big = np.clip(ndimage.gaussian_filter(big, f * 0.8), 0, None) ** power
    return np.where(mask, big, 0)


# ------------------------------------------------------------------ Blender helpers

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = SAMPLES
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = 0.02
    s.cycles.use_denoising = True
    s.cycles.denoiser = 'OPENIMAGEDENOISE'
    s.cycles.max_bounces = 6
    s.cycles.transparent_max_bounces = 8
    s.cycles.caustics_reflective = s.cycles.caustics_refractive = False
    s.render.film_transparent = True
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGBA'
    s.render.image_settings.color_depth = '16'
    s.view_settings.view_transform = 'Khronos PBR Neutral'
    s.view_settings.look = 'None'
    s.render.threads_mode = 'FIXED'
    s.render.threads = int(os.environ.get('THREADS', '3'))
    return s


def lights(key=1.0, fill=1.0, size=1.0):
    """Low warm sun from the top left, big cool sky, a faint cold rim from the lower right."""
    w = bpy.data.worlds.new('sky')
    bpy.context.scene.world = w
    w.use_nodes = True
    n, l = w.node_tree.nodes, w.node_tree.links
    n.clear()
    geo = n.new('ShaderNodeNewGeometry')
    sep = n.new('ShaderNodeSeparateXYZ')
    ramp = n.new('ShaderNodeValToRGB')
    bg = n.new('ShaderNodeBackground')
    out = n.new('ShaderNodeOutputWorld')
    mapr = n.new('ShaderNodeMapRange')
    l.new(geo.outputs['Incoming'], sep.inputs[0])
    mapr.inputs['From Min'].default_value, mapr.inputs['From Max'].default_value = 1, -1     # incoming points back at us
    l.new(sep.outputs['Y'], mapr.inputs['Value'])
    l.new(mapr.outputs[0], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.15, (0.035, 0.06, 0.13, 1)
    e[1].position, e[1].color = 0.95, (0.42, 0.62, 1.0, 1)
    l.new(ramp.outputs[0], bg.inputs[0])
    bg.inputs[1].default_value = 0.75 * fill
    l.new(bg.outputs[0], out.inputs[0])

    def area(name, loc, col, power, sz):
        d = bpy.data.lights.new(name, 'AREA')
        d.color, d.energy, d.size, d.shape = col, power, sz, 'DISK'
        o = bpy.data.objects.new(name, d)
        o.location = loc
        import mathutils
        o.rotation_euler = (mathutils.Vector((0, 0, 0)) - mathutils.Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.collection.objects.link(o)
        return o
    k = size
    area('key', (-3.4 * k, 4.4 * k, 4.2 * k), (1.0, 0.86, 0.70), 560 * key * k * k, 1.6 * k)
    area('soft', (-1.0 * k, 3.0 * k, 6.5 * k), (0.85, 0.92, 1.0), 150 * key * k * k, 4.0 * k)
    area('rim', (4.5 * k, -3.2 * k, 2.2 * k), (0.45, 0.68, 1.0), 120 * key * k * k, 2.0 * k)


def camera(half_w, half_h=None):
    half_h = half_h or half_w
    c = bpy.data.cameras.new('cam')
    c.type = 'ORTHO'
    c.ortho_scale = 2 * max(half_w, half_h)
    o = bpy.data.objects.new('cam', c)
    o.location = (0, 0, 20)
    bpy.context.collection.objects.link(o)
    bpy.context.scene.camera = o


def mesh(name, g, Z, mask, mat, **attrs):
    """Height field -> smooth mesh. attrs become per-vertex float attributes usable in materials."""
    ny, nx = Z.shape
    ok = mask[:-1, :-1] & mask[1:, :-1] & mask[:-1, 1:] & mask[1:, 1:]
    a = np.arange(nx * ny).reshape(ny, nx)
    quads = np.stack([a[:-1, :-1][ok], a[:-1, 1:][ok], a[1:, 1:][ok], a[1:, :-1][ok]], 1)
    used, inv = np.unique(quads, return_inverse=True)
    quads = inv.reshape(-1, 4)
    co = np.stack([g.X.ravel()[used], g.Y.ravel()[used], Z.ravel()[used]], 1)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(co)); me.vertices.foreach_set('co', co.ravel().astype(np.float32))
    me.loops.add(quads.size); me.loops.foreach_set('vertex_index', quads.ravel().astype(np.int32))
    me.polygons.add(len(quads))
    me.polygons.foreach_set('loop_start', np.arange(0, quads.size, 4, dtype=np.int32))
    me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth', np.ones(len(quads), bool))
    for k, v in attrs.items():
        at = me.attributes.new(k, 'FLOAT', 'POINT')
        at.data.foreach_set('value', np.broadcast_to(v, Z.shape).ravel()[used].astype(np.float32))
    me.materials.append(mat)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    return o


def cord(name, radius, thick, z, mat, turns=None, strands=2, path=None):
    """Twisted wool cord laid in a circle (or along `path`, a closed list of xyz)."""
    n = 1400
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    turns = turns or int(round(2 * np.pi * radius / (thick * 3.6)))
    for s in range(strands):
        ph = t * turns + 2 * np.pi * s / strands
        off, up = np.cos(ph) * thick * 0.52, np.sin(ph) * thick * 0.52
        x, y = np.cos(t) * (radius + off), np.sin(t) * (radius + off)
        cu = bpy.data.curves.new(f'{name}{s}', 'CURVE')
        cu.dimensions = '3D'
        cu.bevel_depth, cu.bevel_resolution = thick * 0.62, 5
        sp = cu.splines.new('POLY')
        sp.points.add(n - 1)
        sp.points.foreach_set('co', np.stack([x, y, z + up, np.ones(n)], 1).ravel())
        sp.use_cyclic_u = True
        cu.materials.append(mat)
        o = bpy.data.objects.new(f'{name}{s}', cu)
        for p in sp.id_data.splines: p.use_smooth = True
        bpy.context.collection.objects.link(o)


# ------------------------------------------------------------------ materials

class Mat:
    """Tiny wrapper to keep node code short."""
    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.n, self.l = self.m.node_tree.nodes, self.m.node_tree.links
        self.n.clear()
        self.out = self.n.new('ShaderNodeOutputMaterial')
        self.p = self.n.new('ShaderNodeBsdfPrincipled')
        self.l.new(self.p.outputs[0], self.out.inputs[0])

    def add(self, kind, **inputs):
        node = self.n.new('ShaderNode' + kind)
        for k, v in inputs.items(): self.put(node, k, v)
        return node

    def put(self, node, key, v):
        sock = node.inputs[key.replace('_', ' ') if isinstance(key, str) and key.replace('_', ' ') in node.inputs else key]
        if hasattr(v, 'links') and hasattr(v, 'node'): self.l.new(v, sock)
        else: sock.default_value = v

    def set(self, **k):
        for a, v in k.items(): self.put(self.p, a, v)
        return self

    def attr(self, name):
        a = self.n.new('ShaderNodeAttribute')
        a.attribute_name = name
        return a.outputs['Fac']

    def mix(self, fac, a, b, mode='MIX'):
        x = self.n.new('ShaderNodeMix')
        x.data_type, x.blend_type = 'RGBA', mode
        for s, v in ((x.inputs[0], fac), (x.inputs[6], a), (x.inputs[7], b)):
            if hasattr(v, 'links') and hasattr(v, 'node'): self.l.new(v, s)
            else: s.default_value = v
        return x.outputs[2]

    def math(self, op, a, b=0.0, c=0.0, clamp=False):
        x = self.n.new('ShaderNodeMath')
        x.operation, x.use_clamp = op, clamp
        for s, v in zip(x.inputs, (a, b, c)):
            if hasattr(v, 'links') and hasattr(v, 'node'): self.l.new(v, s)
            else: s.default_value = v
        return x.outputs[0]

    def ramp(self, v, stops):
        r = self.n.new('ShaderNodeValToRGB')
        e = r.color_ramp.elements
        while len(e) < len(stops): e.new(0.5)
        for el, (pos, col) in zip(e, stops): el.position, el.color = pos, (*col, 1)
        self.l.new(v, r.inputs[0])
        return r.outputs[0]

    def coords(self, scale=(1, 1, 1), loc=(0, 0, 0), rot=0.0):
        t = self.n.new('ShaderNodeTexCoord')
        m = self.n.new('ShaderNodeMapping')
        m.inputs['Location'].default_value = loc
        m.inputs['Scale'].default_value = scale
        m.inputs['Rotation'].default_value = (0, 0, rot)
        self.l.new(t.outputs['Object'], m.inputs[0])
        return m.outputs[0]

    def image(self, img, vec, data=False):
        t = self.n.new('ShaderNodeTexImage')
        t.image = img
        if data: img.colorspace_settings.name = 'Non-Color'
        self.l.new(vec, t.inputs[0])
        return t.outputs[0]

    def bump(self, h, strength, dist=0.02, normal=None):
        b = self.n.new('ShaderNodeBump')
        b.inputs['Strength'].default_value, b.inputs['Distance'].default_value = strength, dist
        self.l.new(h, b.inputs['Height'])
        if normal is not None: self.l.new(normal, b.inputs['Normal'])
        return b.outputs[0]


def wood(name='wood', tex='coated_pine', tile=2.6, loc=(0.1, 0.2, 0), rot=0.0, tint=(1.25, 1.12, 1.0), gain=1.0, sat=0.88, coat=0.3, bump=0.55):
    """Oiled, carved wood. Attributes: dark = burnt/dirty grooves 0..1, worn = light rubbed edges, frost = white dusting."""
    m = Mat(name)
    v = m.coords((1 / tile, 1 / tile, 1), loc, rot)
    col = m.image(texture(tex, 'diff'), v)
    hs = m.add('HueSaturation', Saturation=sat, Value=gain, Color=col)
    c = m.mix(1.0, hs.outputs[0], (*tint, 1), 'MULTIPLY')
    c = m.mix(m.math('MULTIPLY', m.attr('worn'), 0.55, clamp=True), c, (0.72, 0.43, 0.2, 1), 'MIX')
    c = m.mix(m.math('MULTIPLY', m.attr('dark'), 0.86, clamp=True), c, (0.035, 0.016, 0.009, 1))
    c = m.mix(m.attr('frost'), c, (0.8, 0.9, 1.0, 1))
    rough = m.image(texture(tex, 'rough'), v, True)
    r = m.math('ADD', m.math('MULTIPLY', rough, 0.5), m.math('MULTIPLY', m.attr('dark'), 0.3))
    r = m.math('ADD', r, m.math('ADD', 0.2, m.math('MULTIPLY', m.attr('frost'), 0.3)), clamp=True)
    b = m.bump(m.image(texture(tex, 'disp'), v, True), bump, 0.03)
    m.set(Base_Color=c, Roughness=r, Normal=b, Coat_Weight=coat, Coat_Roughness=0.28)
    return m.m


def ice(name='ice', deep=(0.10, 0.36, 0.62), pale=(0.62, 0.85, 0.97), seed=0.0, cracks=1.0, rough=0.2, scale=1.0, frosting=1.0):
    """Frosted ice: blue depth, white cloudy frost, hairline cracks, wet clear coat. Attributes: frost, dark (carved recess)."""
    m = Mat(name)
    v = m.coords((scale, scale, scale), (seed, seed * 1.7, seed * 0.3))
    clouds = m.add('TexNoise', Vector=v, Scale=2.6, Detail=8.0, Roughness=0.62, Distortion=0.6).outputs[0]
    fine = m.add('TexNoise', Vector=v, Scale=34.0, Detail=4.0, Roughness=0.7).outputs[0]
    vor = m.n.new('ShaderNodeTexVoronoi')
    vor.feature = 'DISTANCE_TO_EDGE'
    warp = m.add('TexNoise', Vector=v, Scale=3.0, Detail=3.0).outputs[1]
    m.l.new(m.mix(0.22, v, warp, 'LINEAR_LIGHT'), vor.inputs['Vector'])
    vor.inputs['Scale'].default_value = 1.7
    line = m.math('SUBTRACT', 1.0, m.math('MULTIPLY', vor.outputs[0], 34.0, clamp=True), clamp=True)
    halo = m.math('SUBTRACT', 1.0, m.math('MULTIPLY', vor.outputs[0], 5.5, clamp=True), clamp=True)
    # Cracks fade in and out instead of forming a full net, with a faint milky halo around them.
    fade = m.math('MULTIPLY', m.math('SUBTRACT', m.add('TexNoise', Vector=v, Scale=1.3, Detail=2.0).outputs[0], 0.43, clamp=True), 7.0 * cracks, clamp=True)
    line = m.math('MULTIPLY', m.math('ADD', line, m.math('MULTIPLY', halo, 0.22), clamp=True), fade)
    # Trapped air bubbles: small bright dots.
    dots = m.n.new('ShaderNodeTexVoronoi')
    m.l.new(v, dots.inputs['Vector'])
    dots.inputs['Scale'].default_value = 9.0
    bub = m.math('SUBTRACT', 1.0, m.math('MULTIPLY', dots.outputs['Distance'], 9.0, clamp=True), clamp=True)
    bub = m.math('MULTIPLY', bub, m.math('MULTIPLY', m.math('SUBTRACT', 0.50, clouds, clamp=True), 9.0, clamp=True))
    c = m.mix(m.ramp(clouds, [(0.30, (0, 0, 0)), (0.72, (1, 1, 1))]), (*deep, 1), (*pale, 1))
    c = m.mix(m.math('MULTIPLY', line, 0.85), c, (0.93, 0.98, 1, 1))
    c = m.mix(m.math('MULTIPLY', bub, 0.6), c, (0.93, 0.98, 1, 1))
    speck = m.math('MULTIPLY', m.math('SUBTRACT', fine, 0.56, clamp=True), 2.2 * frosting, clamp=True)
    fr = m.math('ADD', m.attr('frost'), m.math('MULTIPLY', speck, 0.55), clamp=True)
    c = m.mix(fr, c, (0.88, 0.95, 1.0, 1))
    c = m.mix(m.attr('dark'), c, (0.012, 0.045, 0.10, 1))
    r = m.math('ADD', rough, m.math('MULTIPLY', fr, 0.45), clamp=True)
    b = m.bump(fine, 0.12 * frosting, 0.02, m.bump(clouds, 0.25, 0.05))
    m.set(Base_Color=c, Roughness=r, Normal=b, Coat_Weight=0.85, Coat_Roughness=0.07, IOR=1.31)
    m.set(Subsurface_Weight=0.35, Subsurface_Radius=(0.25, 0.55, 0.9), Subsurface_Scale=0.12)
    return m.m


def snow(name='snow', grain=1.0):
    m = Mat(name)
    v = m.coords()
    n1 = m.add('TexNoise', Vector=v, Scale=9.0, Detail=5.0, Roughness=0.6).outputs[0]
    n2 = m.add('TexNoise', Vector=v, Scale=95.0, Detail=2.0, Roughness=0.7).outputs[0]
    b = m.bump(n2, 0.16 * grain, 0.012, m.bump(n1, 0.35, 0.03))
    c = m.mix(m.math('MULTIPLY', m.math('SUBTRACT', n1, 0.35, clamp=True), 1.6, clamp=True), (0.80, 0.89, 1.0, 1), (0.97, 0.985, 1.0, 1))
    m.set(Base_Color=c, Roughness=0.72, Normal=b, Sheen_Weight=0.25, Sheen_Roughness=0.4)
    m.set(Subsurface_Weight=0.6, Subsurface_Radius=(0.35, 0.6, 1.0), Subsurface_Scale=0.06)
    return m.m


def wool(name='tint_wool'):
    m = Mat(name)
    v = m.coords()
    n = m.add('TexNoise', Vector=v, Scale=120.0, Detail=3.0, Roughness=0.8).outputs[0]
    m.set(Base_Color=(0.78, 0.78, 0.78, 1), Roughness=0.95, Normal=m.bump(n, 0.5, 0.012), Sheen_Weight=0.6, Sheen_Roughness=0.5)
    return m.m


def enamel(name='tint_enamel'):
    """Neutral inlay that is coloured on the phone. Name must start with tint_."""
    m = Mat(name)
    v = m.coords()
    n = m.add('TexNoise', Vector=v, Scale=7.0, Detail=3.0).outputs[0]
    m.set(Base_Color=(0.78, 0.78, 0.78, 1), Roughness=0.34, Normal=m.bump(n, 0.12, 0.03), Coat_Weight=0.5, Coat_Roughness=0.12)
    return m.m


def shadow_catcher(size=6, z=0.0):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, z))
    o = bpy.context.object
    o.is_shadow_catcher = True
    o.name = 'catcher'
    return o


# ------------------------------------------------------------------ rendering

def _render(path, w, h):
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y = int(w), int(h)
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return np.asarray(Image.open(path).convert('RGBA'), dtype=np.float32) / 255


def fade_border(a, frac=0.05):
    """Soft shadows must reach zero before the picture ends."""
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w]
    d = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)) / (frac * w)
    a = a.copy()
    a[..., 3] *= smooth(0, 1, d)
    return a


def render(name, w, h=None):
    """Beauty pass -> WORK/name.png (RGBA float array returned)."""
    t = time.time()
    h = h or w
    a = _render(os.path.join(WORK, f'{name}.png'), w * SCALE, h * SCALE)
    print(f'[{name}] {time.time() - t:.0f}s', flush=True)
    return a


def render_mask(name, w, h=None):
    """Coverage of everything whose material name starts with tint_."""
    s = bpy.context.scene
    h = h or w
    keep = s.cycles.samples, s.cycles.use_denoising, s.view_settings.view_transform
    s.cycles.samples, s.cycles.use_denoising, s.view_settings.view_transform = 24, False, 'Raw'
    swapped = []
    white, black = bpy.data.materials.new('w'), bpy.data.materials.new('b')
    for m, kind in ((white, 'ShaderNodeEmission'), (black, 'ShaderNodeHoldout')):
        m.use_nodes = True
        n = m.node_tree.nodes
        n.clear()
        m.node_tree.links.new(n.new(kind).outputs[0], n.new('ShaderNodeOutputMaterial').inputs[0])
    for o in bpy.data.objects:
        if o.type not in ('MESH', 'CURVE'): continue
        if o.is_shadow_catcher: o.hide_render = True; continue
        for i, m in enumerate(o.data.materials):
            swapped.append((o.data, i, m))
            o.data.materials[i] = white if m.name.startswith('tint_') else black
    a = _render(os.path.join(WORK, f'{name}_mask.png'), w * SCALE, h * SCALE)[..., 3]
    for d, i, m in swapped: d.materials[i] = m
    for o in bpy.data.objects: o.hide_render = False
    s.cycles.samples, s.cycles.use_denoising, s.view_settings.view_transform = keep
    return a


def save_webp(a, path, quality=86):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')
    im.save(path, 'WEBP', quality=quality, method=6, alpha_quality=92)
    print(' ->', os.path.relpath(path, REPO), im.size, os.path.getsize(path) // 1024, 'KB', flush=True)


def tint_sheet(beauty, mask, ref=0.80):
    """Two pictures side by side for colouring at run time:
    left = shading to multiply with the accent colour, right = highlights to lay on top (white with alpha)."""
    lum = beauty[..., :3] @ np.array([0.3, 0.55, 0.15], dtype=np.float32)
    shade = np.clip(lum / ref, 0, 1)
    spec = np.clip((lum - ref) / (1 - ref), 0, 1) * 0.75 * mask
    left = np.dstack([shade, shade, shade, mask])
    right = np.dstack([np.ones_like(spec)] * 3 + [spec])
    return np.concatenate([left, right], 1)

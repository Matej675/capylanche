"""Shared mesh toolkit for the CAPYLANCHE props (numpy + bpy/mathutils helpers + a small GLB writer).
Everything is authored directly in game space: Y up, forward +Z, metres, origin at the ground centre.
"""
import json, math, os, struct, sys
import numpy as np
import bpy  # must come first: it provides mathutils
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import tessellate_polygon

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_MODELS = os.path.join(HERE, '../../public/models/props')
OUT_TEX = os.path.join(HERE, '../../public/textures/props')
LAYERS = ['snow', 'rock', 'cliff', 'bark', 'plank', 'siding', 'timber', 'logend', 'stone', 'plaster', 'shingle', 'rust', 'metal', 'cloth', 'rope', 'hay', 'ice', 'glow', 'cedar', 'paint']
LI = {n: i for i, n in enumerate(LAYERS)}
# Metres covered by one texture tile.
TILE = dict(snow=2.4, rock=2.6, cliff=5., bark=1.1, plank=1.8, siding=2.2, timber=1.1, logend=1., stone=2.3, plaster=3., shingle=2.8, rust=2., metal=2., cloth=.6, rope=.25, hay=1.2, ice=3., glow=1., cedar=1.7, paint=1.5)
FLAG_MACRO, FLAG_METAL, FLAG_WAVE, FLAG_SWING, FLAG_NOSNOW = 1, 2, 4, 8, 16

rng = np.random.default_rng(7)
def reseed(s):
    global rng; rng = np.random.default_rng(s); return rng
def nz(v): v = np.asarray(v, float); return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def rotY(a): c, s = math.cos(a), math.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def rotX(a): c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def rotZ(a): c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
def frame(d, up=(0, 1, 0)):
    """Columns x, y, z where z follows d and y is as close to up as possible."""
    z = nz(d); up = np.asarray(up, float)
    if abs(z @ up) > .98: up = np.array([0, 0, 1.]) if abs(z[2]) < .9 else np.array([1., 0, 0])
    x = nz(np.cross(up, z)); return np.stack([x, np.cross(z, x), z], 1)

class Geo:
    """Indexed triangles with the vertex layout the runtime expects: position, normal, uv, tint rgb + snow receptivity, data (layer, emission, wind, flags)."""
    def __init__(s, P=None, F=None, N=None, UV=None, C=None, D=None, layer='timber', color=(1, 1, 1), snow=1., emit=0, wind=0, flags=0):
        n = 0 if P is None else len(P)
        s.P = np.zeros((0, 3)) if P is None else np.asarray(P, float).reshape(-1, 3)
        s.F = np.zeros((0, 3), int) if F is None else np.asarray(F, int).reshape(-1, 3)
        s.N = np.zeros((n, 3)) if N is None else np.asarray(N, float)
        s.UV = np.zeros((n, 2)) if UV is None else np.asarray(UV, float)
        s.C = np.ones((n, 4)) if C is None else np.asarray(C, float)
        if C is None and n: s.C[:, :3] = color; s.C[:, 3] = snow
        if D is None: s.D = np.zeros((n, 4)); s.D[:] = [LI[layer] if isinstance(layer, str) else layer, emit, wind, flags]
        else: s.D = np.asarray(D, float)
        if N is None and n: s.smooth(30)
    def copy(s): return Geo(s.P.copy(), s.F.copy(), s.N.copy(), s.UV.copy(), s.C.copy(), s.D.copy())
    @property
    def tris(s): return len(s.F)
    def add(s, *gs):
        for g in gs:
            if g is None: continue
            if isinstance(g, (list, tuple)): s.add(*g); continue
            s.F = np.vstack([s.F, g.F + len(s.P)]); s.P = np.vstack([s.P, g.P]); s.N = np.vstack([s.N, g.N]); s.UV = np.vstack([s.UV, g.UV]); s.C = np.vstack([s.C, g.C]); s.D = np.vstack([s.D, g.D])
        return s
    def move(s, x=0, y=0, z=0): s.P = s.P + np.array([x, y, z], float); return s
    def rot(s, R): s.P = s.P @ R.T; s.N = s.N @ R.T; return s
    def ry(s, a): return s.rot(rotY(a))
    def rx(s, a): return s.rot(rotX(a))
    def rz(s, a): return s.rot(rotZ(a))
    def scale(s, x, y=None, z=None):
        v = np.array([x, x if y is None else y, x if z is None else z], float); s.P = s.P * v; s.N = nz(s.N / v)
        if np.prod(v) < 0: s.F = s.F[:, ::-1]
        return s
    def color(s, c): s.C[:, :3] *= np.asarray(c, float); return s
    def set(s, layer=None, snow=None, emit=None, wind=None, flags=None):
        if layer is not None: s.D[:, 0] = LI[layer]
        if snow is not None: s.C[:, 3] = snow
        if emit is not None: s.D[:, 1] = emit
        if wind is not None: s.D[:, 2] = wind
        if flags is not None: s.D[:, 3] = flags
        return s
    def fn(s):
        a, b, c = s.P[s.F[:, 0]], s.P[s.F[:, 1]], s.P[s.F[:, 2]]; return np.cross(b - a, c - a)
    def smooth(s, angle=180):
        """Recompute normals: faces around a position are averaged when they meet at less than angle degrees. Splits vertices where needed."""
        if not len(s.F): return s
        fn = s.fn(); area = np.linalg.norm(fn, axis=1); un = fn / np.maximum(area, 1e-12)[:, None]
        _, w = np.unique(np.round(s.P, 4), axis=0, return_inverse=True); w = w.ravel()
        if angle >= 179:
            acc = np.zeros((w.max() + 1, 3))
            for k in range(3): np.add.at(acc, w[s.F[:, k]], fn)
            s.N = nz(acc)[w]; return s
        cf = np.repeat(np.arange(len(s.F)), 3); cv = s.F.ravel(); cw = w[cv]
        order = np.argsort(cw, kind='stable'); sw = cw[order]; st = np.flatnonzero(np.r_[True, sw[1:] != sw[:-1]]); en = np.r_[st[1:], len(sw)]
        CN = np.zeros((len(cv), 3)); ca = math.cos(math.radians(angle))
        for a, b in zip(st, en):
            idx = order[a:b]; f = cf[idx]; m = (un[f] @ un[f].T) > ca; CN[idx] = m @ fn[f]
        CN = nz(CN)
        key = np.column_stack([cv, np.round(CN * 40).astype(int)]); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
        src = cv[first]; s.P, s.UV, s.C, s.D = s.P[src], s.UV[src], s.C[src], s.D[src]; s.N = CN[first]; s.F = inv.reshape(-1, 3); return s
    def bounds(s): return s.P.min(0), s.P.max(0)

# ---------------------------------------------------------------- primitives
def box(sx, sy, sz, bevel=.02, layer='timber', color=(1, 1, 1), grain=None, snow=1., jitter=0., flags=0, faces=None):
    """Chamfered box centred at the origin (24 vertices, 44 triangles, shaded as if rounded). grain = axis index the texture V follows."""
    h = np.array([sx, sy, sz]) / 2; b = min(bevel, *(h * .9)); T = TILE[layer]; P, N, UV, F = [], [], [], []; idx = {}
    grain = int(np.argmax(h)) if grain is None else grain
    off = rng.uniform(0, 1, 2)
    jit = rng.uniform(-jitter, jitter, (2, 2, 2, 3)) if jitter else np.zeros((2, 2, 2, 3))
    for ax in range(3):
        o = [i for i in range(3) if i != ax]; v = grain if grain != ax else o[1]; u = [i for i in o if i != v][0]
        for s in (0, 1):
            for i in (0, 1):
                for j in (0, 1):
                    c = [0, 0, 0]; c[ax] = s; c[o[0]] = i; c[o[1]] = j
                    p = np.array([(1 if q else -1) * h[k] for k, q in enumerate(c)]); p[o[0]] -= (1 if i else -1) * b; p[o[1]] -= (1 if j else -1) * b
                    n = np.zeros(3); n[ax] = 1 if s else -1
                    idx[(ax, *c)] = len(P); P.append(p + jit[c[0], c[1], c[2]]); N.append(n); UV.append([p[u] / T + off[0] + ax * .37, p[v] / T + off[1] + s * .31])
            q = lambda i, j: idx[tuple([ax] + [s if k == ax else (i if k == o[0] else j) for k in range(3)])]
            if faces is None or (ax, s) in faces: F += [[q(0, 0), q(1, 0), q(1, 1)], [q(0, 0), q(1, 1), q(0, 1)]]
    if bevel > 0 and faces is None:
        for ax in range(3):
            o = [i for i in range(3) if i != ax]
            for i in (0, 1):
                for j in (0, 1):
                    def c(e): v = [0, 0, 0]; v[ax] = e; v[o[0]] = i; v[o[1]] = j; return tuple(v)
                    a0, a1, b0, b1 = idx[(o[0], *c(0))], idx[(o[0], *c(1))], idx[(o[1], *c(0))], idx[(o[1], *c(1))]; F += [[a0, a1, b1], [a0, b1, b0]]
        for i in (0, 1):
            for j in (0, 1):
                for k in (0, 1): F.append([idx[(0, i, j, k)], idx[(1, i, j, k)], idx[(2, i, j, k)]])
    g = Geo(P, F, N, UV, layer=layer, color=color, snow=snow, flags=flags)
    fn = g.fn(); flip = np.einsum('ij,ij->i', fn, g.N[g.F].sum(1)) < 0; g.F[flip] = g.F[flip][:, ::-1]
    return g
def beam(p0, p1, w, h=None, bevel=None, layer='timber', color=(1, 1, 1), up=(0, 1, 0), roll=0., ext=0., snow=1., jitter=0., flags=0):
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float); d = p1 - p0; L = np.linalg.norm(d) + 2 * ext; h = w if h is None else h
    g = box(w, h, L, min(w, h) * .12 if bevel is None else bevel, layer, color, 2, snow, jitter, flags); g.rot(rotZ(roll)).rot(frame(d, up)); return g.move(*((p0 + p1) / 2))
def tube(path, r, seg=8, layer='rope', color=(1, 1, 1), caps=False, up=(0, 1, 0), snow=1., vscale=None, urep=None, flags=0, wind=0, emit=0, endlayer=None, wob=0.):
    """Round sweep along a path. r may be a number or one radius per path point."""
    p = np.asarray(path, float); n = len(p); r = np.broadcast_to(np.asarray(r, float), (n,)); t = nz(np.gradient(p, axis=0)); T = TILE[layer]
    fr = [frame(t[0], up)]
    for i in range(1, n):
        z = t[i]; x = nz(fr[-1][:, 0] - z * (fr[-1][:, 0] @ z)); fr.append(np.stack([x, np.cross(z, x), z], 1))
    a = np.linspace(0, 2 * np.pi, seg + 1); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    urep = max(1, round(2 * np.pi * r.mean() / T)) if urep is None else urep; vs = vscale or 1 / T; P, N, UV, F = [], [], [], []; o = rng.uniform(0, 1)
    rw = 1 + wob * rng.uniform(-1, 1, (n, seg)) if wob else np.ones((n, seg))
    for i in range(n):
        for j in range(seg + 1):
            d = fr[i][:, 0] * math.cos(a[j]) + fr[i][:, 1] * math.sin(a[j]); P.append(p[i] + d * r[i] * rw[i, j % seg]); N.append(d); UV.append([j / seg * urep, L[i] * vs + o])
    for i in range(n - 1):
        for j in range(seg):
            q = i * (seg + 1) + j; F += [[q, q + 1, q + seg + 2], [q, q + seg + 2, q + seg + 1]]
    g = Geo(P, F, N, UV, layer=layer, color=color, snow=snow, flags=flags, wind=wind, emit=emit)
    if caps:
        for e, sgn in ((0, -1), (n - 1, 1)):
            if r[e] < 1e-3: continue
            nn = fr[e][:, 2] * sgn; c = [p[e] + nn * r[e] * .03]; uv = [[.5, .5]]
            for j in range(seg): c.append(P[e * (seg + 1) + j]); uv.append([.5 + .455 * math.cos(a[j]), .5 + .455 * math.sin(a[j])])
            f = [[0, 1 + j, 1 + (j + 1) % seg] if sgn > 0 else [0, 1 + (j + 1) % seg, 1 + j] for j in range(seg)]
            g.add(Geo(c, f, np.tile(nn, (seg + 1, 1)), uv, layer=endlayer or layer, color=color if not endlayer else (1, 1, 1), snow=snow, flags=flags, wind=wind, emit=emit))
    return g
def log(p0, p1, r0, r1=None, seg=8, layer='bark', color=(1, 1, 1), caps=True, snow=1., wob=.05, n=2, bend=0., endlayer='logend'):
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float); r1 = r0 if r1 is None else r1; t = np.linspace(0, 1, n)[:, None]; path = p0 + (p1 - p0) * t
    if bend: path = path + frame(p1 - p0)[:, 0] * np.sin(t * np.pi) * bend
    return tube(path, r0 + (r1 - r0) * t[:, 0], seg, layer, color, caps, snow=snow, endlayer=endlayer, wob=wob)
def lathe(prof, seg=12, layer='metal', color=(1, 1, 1), snow=1., arc=2 * np.pi, flags=0, emit=0, angle=40, wind=0):
    """prof = [(r, y)...] from bottom to top, outside facing out."""
    T = TILE[layer]; P, UV, F = [], [], []; prof = np.asarray(prof, float); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))]; ur = max(1, round(prof[:, 0].max() * arc / T))
    for i, (r, y) in enumerate(prof):
        for j in range(seg + 1): a = j / seg * arc; P.append([r * math.sin(a), y, r * math.cos(a)]); UV.append([j / seg * ur, L[i] / T])
    for i in range(len(prof) - 1):
        for j in range(seg):
            q = i * (seg + 1) + j
            if prof[i, 0] > 1e-5: F.append([q, q + 1, q + seg + 2])
            if prof[i + 1, 0] > 1e-5: F.append([q, q + seg + 2, q + seg + 1])
    return Geo(P, F, np.zeros((len(P), 3)), UV, layer=layer, color=color, snow=snow, flags=flags, emit=emit, wind=wind).smooth(angle)
def grid(PG, layer='snow', color=(1, 1, 1), uv=None, snow=1., flip=False, angle=180, flags=0, wind=0, emit=0, double=False):
    """(n, m, 3) point grid to triangles. The outside is du x dv unless flip."""
    PG = np.asarray(PG, float); n, m, _ = PG.shape; T = TILE[layer]
    if uv is None:
        du = np.r_[0, np.cumsum(np.linalg.norm(np.diff(PG, axis=1), axis=2).mean(0))] / T; dv = np.r_[0, np.cumsum(np.linalg.norm(np.diff(PG, axis=0), axis=2).mean(1))] / T; uv = np.stack(np.meshgrid(du, dv), 2)
    i = np.arange((n - 1) * m).reshape(n - 1, m)[:, :-1].ravel(); F = np.vstack([np.column_stack([i, i + 1, i + m + 1]), np.column_stack([i, i + m + 1, i + m])])
    if flip: F = F[:, ::-1]
    mk = lambda F: Geo(PG.reshape(-1, 3), F, np.zeros((n * m, 3)), np.asarray(uv).reshape(-1, 2), layer=layer, color=color, snow=snow, flags=flags, wind=wind, emit=emit).smooth(angle)
    g = mk(F)
    if double: g.add(mk(F[:, ::-1]))
    return g
def shape(poly, depth=.05, layer='paint', color=(1, 1, 1), holes=(), snow=1., bevel=0., back=True, uvs=None, flags=0, emit=0):
    """Extruded 2D polygon in the XY plane, front towards +Z, front face at z = depth."""
    loops = [np.asarray(poly, float)] + [np.asarray(h, float) for h in holes]
    def ar(p): x, y = p.T; return .5 * np.sum(x * np.roll(y, -1) - y * np.roll(x, -1))
    loops = [p if (ar(p) > 0) == (i == 0) else p[::-1] for i, p in enumerate(loops)]
    T = uvs or TILE[layer]; allp = np.vstack(loops); inner = []
    for p in loops:
        if bevel:
            d0 = nz(p - np.roll(p, 1, 0)); d1 = nz(np.roll(p, -1, 0) - p); nn = nz(np.stack([-(d0 + d1)[:, 1], (d0 + d1)[:, 0]], 1)); k = np.clip(1 / np.maximum(np.einsum('ij,ij->i', nn, np.stack([-d0[:, 1], d0[:, 0]], 1)), .5), 1, 2)[:, None]; inner.append(p + nn * bevel * k)
        else: inner.append(p)
    ip = np.vstack(inner); tri = np.array(tessellate_polygon([[Vector((*q, 0)) for q in l] for l in inner]), int).reshape(-1, 3)
    a, b, c = ip[tri[:, 0]], ip[tri[:, 1]], ip[tri[:, 2]]; cr = (b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0]; tri[cr < 0] = tri[cr < 0][:, ::-1]; tri = tri[np.abs(cr) > 1e-9]
    o = rng.uniform(0, 1, 2); n = len(ip); kw = dict(layer=layer, color=color, snow=snow, flags=flags, emit=emit)
    g = Geo(np.column_stack([ip, np.full(n, depth)]), tri, np.tile([0, 0, 1.], (n, 1)), ip / T + o, **kw)
    if back: g.add(Geo(np.column_stack([allp, np.zeros(n)]), tri[:, ::-1], np.tile([0, 0, -1.], (n, 1)), allp / T + o, **kw))
    for p, q in zip(loops, inner):
        m = len(p); L = np.r_[0, np.cumsum(np.linalg.norm(np.roll(p, -1, 0) - p, axis=1))]
        for i in range(m):
            j = (i + 1) % m; d = nz(p[j] - p[i]); nn = np.array([d[1], -d[0], 0]); zt = depth - bevel
            g.add(Geo([[*p[i], 0], [*p[j], 0], [*p[j], zt], [*p[i], zt]], [[0, 1, 2], [0, 2, 3]], np.tile(nn, (4, 1)), np.array([[0, L[i]], [0, L[i + 1]], [zt, L[i + 1]], [zt, L[i]]]) / T, **kw))
            if bevel:
                n2 = nz(nn + [0, 0, 1.]); g.add(Geo([[*p[i], zt], [*p[j], zt], [*q[j], depth], [*q[i], depth]], [[0, 1, 2], [0, 2, 3]], [nn * .6 + n2 * .4, nn * .6 + n2 * .4, [0, 0, 1.], [0, 0, 1.]], np.array([[0, L[i]], [0, L[i + 1]], [.03, L[i + 1]], [.03, L[i]]]) / T, **kw))
    return g
def circle(r, n=16, cx=0, cy=0, a0=0., a1=2 * np.pi):
    a = np.linspace(a0, a1, n, endpoint=abs(a1 - a0) < 6.28); return np.column_stack([cx + r * np.cos(a), cy + r * np.sin(a)])
def roundrect(w, h, r, n=4, cx=0, cy=0):
    return np.vstack([circle(r, n + 1, cx + sx * (w / 2 - r), cy + sy * (h / 2 - r), a, a + np.pi / 2 - 1e-6) for sx, sy, a in ((1, 1, 0), (-1, 1, np.pi / 2), (-1, -1, np.pi), (1, -1, 1.5 * np.pi))])

# ---------------------------------------------------------------- noise
class Noise3:
    def __init__(s, seed): r = np.random.default_rng(seed); s.g = nz(r.normal(size=(4096, 3))); s.p = r.permutation(4096)
    def __call__(s, p):
        p = np.asarray(p, float); i = np.floor(p).astype(int); f = p - i; u = f * f * f * (f * (f * 6 - 15) + 10); out = 0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    h = s.p[(i[..., 0] + dx + s.p[(i[..., 1] + dy + s.p[(i[..., 2] + dz) & 4095]) & 4095]) & 4095]
                    d = f - [dx, dy, dz]; w = (u[..., 0] if dx else 1 - u[..., 0]) * (u[..., 1] if dy else 1 - u[..., 1]) * (u[..., 2] if dz else 1 - u[..., 2]); out = out + w * np.einsum('...i,...i->...', s.g[h], d)
        return out * 1.6
    def fbm(s, p, o=4, lac=2.03, gain=.5):
        a, t = 1, 0; p = np.asarray(p, float)
        for _ in range(o): t = t + a * s(p); p = p * lac + 11.7; a *= gain
        return t
noise3 = Noise3(3)

# ---------------------------------------------------------------- Blender helpers
_bpy = None
def bpy_():
    global _bpy
    if _bpy is None:
        import bpy; bpy.ops.wm.read_factory_settings(use_empty=True); _bpy = bpy
    return _bpy
def to_obj(P, F, name='m'):
    bpy = bpy_(); me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in P], [], [tuple(int(i) for i in f) for f in F]); me.update(); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob
def eval_mesh(ob, remove=True):
    bpy = bpy_(); dg = bpy.context.evaluated_depsgraph_get(); e = ob.evaluated_get(dg); me = e.to_mesh(); me.calc_loop_triangles()
    P = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', P); F = np.zeros(len(me.loop_triangles) * 3, int); me.loop_triangles.foreach_get('vertices', F); e.to_mesh_clear()
    if remove:
        m = ob.data; bpy.data.objects.remove(ob)
        if m.users == 0: (bpy.data.meshes if isinstance(m, bpy.types.Mesh) else bpy.data.curves).remove(m)
    return P.reshape(-1, 3), F.reshape(-1, 3)
def decimate(P, F, target, sym=False):
    if len(F) <= target: return P, F
    ob = to_obj(P, F); m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = target / len(F); return eval_mesh(ob)
def remesh(P, F, voxel, smooth=0):
    ob = to_obj(P, F); m = ob.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = voxel
    if smooth: s = ob.modifiers.new('s', 'SMOOTH'); s.factor = .5; s.iterations = smooth
    return eval_mesh(ob)
def weld(P, F, eps=1e-4):
    _, i, inv = np.unique(np.round(P / eps).astype(np.int64), axis=0, return_index=True, return_inverse=True); F = inv.ravel()[F]; ok = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2]); return P[i], F[ok]
def vnormals(P, F):
    fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); a = np.zeros_like(P)
    for k in range(3): np.add.at(a, F[:, k], fn)
    return nz(a)
FONT = None
def text(s, size=1., depth=.12, bevel=.015, font=None, layer='cedar', color=(1, 1, 1), res=3, spacing=1.05, sidecolor=None):
    """Extruded text, centred, front towards +Z, back at z = 0."""
    bpy = bpy_(); cu = bpy.data.curves.new('t', 'FONT'); cu.body = s; cu.size = size; cu.extrude = depth / 2 - bevel; cu.bevel_depth = bevel; cu.bevel_resolution = 0; cu.resolution_u = res; cu.space_character = spacing; cu.align_x = 'CENTER'
    if font: cu.font = bpy.data.fonts.load(font)
    ob = bpy.data.objects.new('t', cu); bpy.context.scene.collection.objects.link(ob); P, F = eval_mesh(ob); P = P + [0, 0, depth / 2]
    T = TILE[layer]; g = Geo(P, F, np.zeros_like(P), P[:, :2] / T + P[:, 2:] / T, layer=layer, color=color).smooth(35)
    if sidecolor is not None: g.C[g.N[:, 2] < .5, :3] = sidecolor
    return g

# ---------------------------------------------------------------- ambient occlusion and snow
def bvh_of(*gs):
    P = np.vstack([g.P for g in gs]); F = []; o = 0
    for g in gs: F.append(g.F + o); o += len(g.P)
    F = np.vstack(F); return BVHTree.FromPolygons([tuple(v) for v in P], [tuple(int(i) for i in f) for f in F])
def fib(n):
    i = np.arange(n) + .5; y = 1 - i / n; a = np.pi * (1 + 5 ** .5) * i; r = np.sqrt(1 - y * y); return np.column_stack([r * np.cos(a), y, r * np.sin(a)])
def bake_ao(gs, occ=(), rays=28, dist=2.5, strength=.85, ground=True, sky=True, floor=.25, tint=(.86, .93, 1.0)):
    """Darkens vertex tints by ray-cast occlusion and lowers snow receptivity where something is overhead."""
    gs = [g for g in gs if g is not None and len(g.F)]; b = bvh_of(*gs, *occ); H = fib(rays)
    for g in gs:
        _, first, inv = np.unique(np.round(np.column_stack([g.P * 200, g.N * 8])).astype(int), axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); ao = np.zeros(len(first)); sk = np.zeros(len(first))
        for k, i in enumerate(first):
            n = nz(g.N[i] + 1e-6); M = frame(n)[:, [0, 2, 1]]; M[:, 1] = n; o = Vector(g.P[i] + n * .012); h = 0
            D = H @ M.T
            for d in D:
                if ground and d[1] < -.02 and o.y > 0 and o.y / -d[1] < dist * .7: h += .55; continue
                hit = b.ray_cast(o, Vector(d), dist)
                if hit[0] is not None: h += 1 - .5 * hit[3] / dist
            ao[k] = 1 - h / rays
            if sky:
                c = 0
                for d in ((0, 1, 0), (.35, 1, .2), (-.35, 1, .2), (.1, 1, -.4)):
                    if b.ray_cast(Vector(g.P[i] + n * .02 + [0, .01, 0]), Vector(nz(d)), 12)[0] is not None: c += 1
                sk[k] = 1 - c / 4
        ao = np.clip(ao[inv], 0, 1); e = g.D[:, 1] > 0; f = np.clip(floor + (1 - floor) * ao ** strength, 0, 1)
        t = np.asarray(tint)[None] ** (3 * (1 - f))[:, None]; m = f[:, None] * t; m[e] = 1
        g.C[:, :3] *= m
        if sky: g.C[:, 3] *= sk[inv]
    return gs
def snow_field(gs, cell=.08, thick=.12, edge=.25, slope=.62, ymin=-1e9, target=400, jump=None, sink=.03, noise=.35, smooth=1.2, seed=0, minarea=.03, bounds=None, overhang=0., nscale=1.):
    """Real snow caps: rains rays on the given pieces, keeps upward areas, and builds a pillow with round edges that sink into the surface."""
    from scipy import ndimage as ndi
    b = bvh_of(*gs); P = np.vstack([g.P for g in gs]); lo, hi = P.min(0), P.max(0)
    if bounds: lo[[0, 2]], hi[[0, 2]] = bounds
    nx, nzz = int((hi[0] - lo[0]) / cell) + 5, int((hi[2] - lo[2]) / cell) + 5; X = lo[0] - 2 * cell + np.arange(nx) * cell; Z = lo[2] - 2 * cell + np.arange(nzz) * cell
    Y = np.full((nzz, nx), -1e6); NY = np.zeros((nzz, nx)); dn = Vector((0, -1, 0))
    for j in range(nzz):
        for i in range(nx):
            h = b.ray_cast(Vector((X[i], hi[1] + 1, Z[j])), dn)
            if h[0] is not None: Y[j, i] = h[0].y; NY[j, i] = abs(h[1].y)
    mask = (Y > ymin) & (ndi.uniform_filter(NY, 3) > slope); jump = jump or cell * 1.5
    # A neighbour that is much lower means a rim here.
    rim = ~mask
    for ax in (0, 1):
        for s in (1, -1):
            d = np.roll(Y, s, ax); rim |= mask & (Y - d > jump)
    lab, k = ndi.label(mask & ~rim)
    for c in range(1, k + 1):
        m = lab == c
        if m.sum() * cell * cell < minarea: mask[m] = False; rim |= m
    d = ndi.distance_transform_edt(~rim) * cell
    # do not connect across steps
    t = np.clip(d / edge, 0, 1); prof = np.sqrt(np.clip(1 - (1 - t) ** 2, 0, 1))
    pts = np.stack(np.meshgrid(X, Z), 2); nn = noise3(np.dstack([pts[..., 0] * 1.3 * nscale, pts[..., 1] * 1.3 * nscale, np.full(pts.shape[:2], seed * 3.7)])) + .5 * noise3(np.dstack([pts[..., 0] * 3.1 * nscale, pts[..., 1] * 3.1 * nscale, np.full(pts.shape[:2], seed * 3.7 + 9)]))
    th = thick * prof * (1 + noise * nn)
    ys = np.where(mask, Y, 0); w = mask.astype(float); base = ndi.gaussian_filter(ys, smooth) / np.maximum(ndi.gaussian_filter(w, smooth), 1e-3); steep = np.abs(base - Y) > jump * 2; base = np.where(steep, Y, np.maximum(base, Y - .3 * thick * prof))
    top = np.where(d > 0, base + th, Y - sink); top = np.where(rim & mask, Y - sink, top)
    keep = mask
    P, idx = [], -np.ones((nzz, nx), int)
    for j in range(nzz):
        for i in range(nx):
            if keep[j, i]: idx[j, i] = len(P); P.append([X[i], top[j, i], Z[j]])
    F = []
    for j in range(nzz - 1):
        for i in range(nx - 1):
            q = idx[j, i], idx[j, i + 1], idx[j + 1, i + 1], idx[j + 1, i]
            if min(q) < 0: continue
            y = [top[j, i], top[j, i + 1], top[j + 1, i + 1], top[j + 1, i]]
            if max(y) - min(y) > jump * 2.2 + sink: continue
            F += [[q[0], q[2], q[1]], [q[0], q[3], q[2]]]
    if not F: return Geo()
    P, F = np.array(P), np.array(F); u = np.unique(F); r = -np.ones(len(P), int); r[u] = np.arange(len(u)); P, F = P[u], r[F]
    P, F = decimate(P, F, target); N = vnormals(P, F); T = TILE['snow']
    return Geo(P, F, N, np.column_stack([P[:, 0], P[:, 2]]) / T, layer='snow', snow=1.)
def snow_shell(P, F, thick=.15, slope=.55, width=.28, seed=0, blur=6, noise=.16, nscale=1., ymin=-1e9, extra=None, minarea=.05, close=0):
    """Snow that grows out of a surface: thickness follows how much a spot looks at the sky and runs smoothly through zero, so the edge is the line where snow and stone meet."""
    from scipy import sparse as sp
    from scipy.sparse import csgraph
    n = len(P); N = vnormals(P, F); e = np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); e = np.vstack([e, e[:, ::-1]])
    A = sp.csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)); A.data[:] = 1; A = A + sp.eye(n); A = sp.diags(1 / np.asarray(A.sum(1)).ravel()) @ A
    b = BVHTree.FromPolygons(P.tolist(), F.tolist()); up = Vector((0, 1, 0)); size = np.ptp(P, axis=0).max()
    sky = np.array([0. if b.ray_cast(Vector(p) + Vector(q) * (.004 * size) + up * (.012 * size), up)[0] is not None else 1. for p, q in zip(P, N)])
    f = N[:, 1] * sky - .35 * (1 - sky)
    for _ in range(blur): f = A @ f
    f = f + noise * np.array([noise3(P * nscale * 1.4 + seed * 3.7), noise3(P * nscale * 3.6 + seed * 9.1) * .6]).sum(0); f[P[:, 1] < ymin] -= .5
    # snow bridges small dents: grow the high values into them, then shrink back
    a_, b_ = e[:, 0], e[:, 1]
    for _ in range(close): g = f.copy(); np.maximum.at(g, a_, f[b_]); f = g
    for _ in range(close): g = f.copy(); np.minimum.at(g, a_, f[b_]); f = g
    for _ in range(2): f = A @ f
    t = np.clip((f - slope) / width, -1, 1); th = np.where(t > 0, thick * np.sqrt(np.clip(1 - (1 - t) ** 2, 0, 1)), thick * .9 * t)
    d = N
    for _ in range(blur): d = nz(A @ d)
    d = nz(d * .55 + np.array([0, .45, 0])); base = P.copy(); lift = np.clip(t, 0, 1)[:, None]
    soft = P.copy()
    for _ in range(blur): soft = A @ soft
    Q = base * (1 - lift * .8) + np.maximum(soft, base * [0, 1, 0] + soft * [1, 0, 1]) * lift * .8 + d * th[:, None]
    keep = (t[F] > -.55).any(1); G = F[keep]
    if not len(G): return Geo()
    k, lab = csgraph.connected_components(sp.csr_matrix((np.ones(len(G) * 2), (np.r_[G[:, 0], G[:, 1]], np.r_[G[:, 1], G[:, 2]])), (n, n)), directed=False)
    ar = np.linalg.norm(np.cross(Q[G[:, 1]] - Q[G[:, 0]], Q[G[:, 2]] - Q[G[:, 0]]), axis=1) / 2 * (t[G].max(1) > 0); big = np.bincount(lab[G[:, 0]], ar, k); G = G[big[lab[G[:, 0]]] > minarea]
    if not len(G): return Geo()
    u = np.unique(G); r = -np.ones(n, int); r[u] = np.arange(len(u)); Q, G = Q[u], r[G]
    return Geo(Q, G, vnormals(Q, G), np.zeros((len(Q), 2)), layer='snow', snow=1.)
def icicles(p0, p1, n, lmin=.12, lmax=.5, r=.03, seg=5, seed=1, jitter=.03):
    """Row of tapering icicles hanging from a line. Returned as ice-layer geometry."""
    rr = np.random.default_rng(seed); p0, p1 = np.asarray(p0, float), np.asarray(p1, float); g = Geo()
    for i in range(n):
        t = np.clip((i + rr.uniform(.1, .9)) / n, 0, 1); p = p0 + (p1 - p0) * t + rr.uniform(-jitter, jitter, 3) * [1, 0, 1]; L = lmin + (lmax - lmin) * rr.beta(1.3, 2.2); k = r * (.6 + .9 * L / lmax)
        g.add(tube([p + [0, .02, 0], p - [0, L * .35, 0], p - [rr.uniform(-.01, .01), L * .72, 0], p - [0, L, 0]], [k, k * .72, k * .36, .001], seg, 'ice', snow=0, urep=1, vscale=.6))
    return g

# ---------------------------------------------------------------- output
def pack(props, path):
    """props: {name: {'lods': [{material: Geo}], 'extra': {...}}} -> one GLB with nodes  name|lod|material."""
    bin_, views, acc, meshes, nodes = bytearray(), [], [], [], []; mats = []; report = {}
    def view(b, target, stride=None):
        while len(bin_) % 4: bin_.append(0)
        v = {'buffer': 0, 'byteOffset': len(bin_), 'byteLength': len(b), 'target': target}
        if stride: v['byteStride'] = stride
        bin_.extend(b); views.append(v); return len(views) - 1
    for name, pr in props.items():
        report[name] = []
        for l, parts in enumerate(pr['lods']):
            t = {}
            for mk, g in parts.items():
                if g is None or not len(g.F): continue
                if mk not in mats: mats.append(mk)
                used = np.unique(g.F); r = -np.ones(len(g.P), int); r[used] = np.arange(len(used)); F = r[g.F]; n = len(used)
                P = g.P[used].astype('<f4'); N = np.zeros((n, 4), 'i1'); N[:, :3] = np.round(nz(g.N[used]) * 127); UV = g.UV[used].astype('<f4'); C = np.clip(np.round(g.C[used] * 255), 0, 255).astype('u1'); D = np.clip(np.round(g.D[used]), 0, 255).astype('u1')
                # Tints are linear and may reach 2: stored as sqrt(c / 2), the shader squares them.
                C[:, :3] = np.clip(np.round(np.sqrt(np.clip(g.C[used][:, :3], 0, 2) * .5) * 255), 0, 255)
                a = {}
                def A(key, b, ct, typ, stride=None, norm=False, mm=None):
                    x = {'bufferView': view(b.tobytes(), 34962, stride), 'componentType': ct, 'count': n, 'type': typ}
                    if norm: x['normalized'] = True
                    if mm: x['min'], x['max'] = mm
                    acc.append(x); a[key] = len(acc) - 1
                A('POSITION', P, 5126, 'VEC3', mm=(P.min(0).tolist(), P.max(0).tolist())); A('NORMAL', N, 5120, 'VEC3', 4, True); A('TEXCOORD_0', UV, 5126, 'VEC2'); A('COLOR_0', C, 5121, 'VEC4', None, True); A('_DATA', D, 5121, 'VEC4')
                it = '<u2' if n < 65535 else '<u4'; acc.append({'bufferView': view(F.astype(it).tobytes(), 34963), 'componentType': 5123 if n < 65535 else 5125, 'count': int(F.size), 'type': 'SCALAR'})
                meshes.append({'name': f'{name}|{l}|{mk}', 'primitives': [{'attributes': a, 'indices': len(acc) - 1, 'material': mats.index(mk)}]}); nodes.append({'name': f'{name}|{l}|{mk}', 'mesh': len(meshes) - 1}); t[mk] = len(F)
            report[name].append(t)
        if pr.get('extra'): nodes.append({'name': f'{name}|extra', 'extras': pr['extra']})
    while len(bin_) % 4: bin_.append(0)
    j = {'asset': {'version': '2.0', 'generator': 'capylanche props'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'materials': [{'name': m} for m in mats], 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(bin_)}]}
    js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f: f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(bin_)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bin_), 0x004E4942) + bytes(bin_))
    print('wrote', path, len(bin_) // 1024, 'KB')
    for k, v in report.items(): print(f'  {k:22s}', ' | '.join(' '.join(f'{m}:{c}' for m, c in t.items()) for t in v))
    rp = os.path.join(HERE, '../../public/models/props/report.json'); old = json.load(open(rp)) if os.path.exists(rp) else {}; old.update({k: v for k, v in report.items()}); json.dump(old, open(rp, 'w'), indent=0)
def load_gltf(path):
    g = json.load(open(path)); d = os.path.dirname(path); B = [open(os.path.join(d, b['uri']), 'rb').read() for b in g['buffers']]; Ps, Fs, o = [], [], 0
    def acc(i):
        a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; ct = {5126: '<f4', 5123: '<u2', 5125: '<u4', 5121: 'u1'}[a['componentType']]; k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]; off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(B[v['buffer']], ct, a['count'] * k, off).reshape(-1, k)
    for n in g['nodes']:
        if 'mesh' not in n: continue
        for p in g['meshes'][n['mesh']]['primitives']:
            P = acc(p['attributes']['POSITION']).astype(float) * np.array(n.get('scale', [1, 1, 1])); q = n.get('rotation')
            if q: x, y, z, w = q; P = P @ np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]).T
            P = P + np.array(n.get('translation', [0, 0, 0])); F = acc(p['indices']).reshape(-1, 3).astype(int); Ps.append(P); Fs.append(F + o); o += len(P)
    return np.vstack(Ps), np.vstack(Fs)

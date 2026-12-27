"""Shared toolkit for the sled and item models (bpy 5.x, no UI).

Everything is written in GAME space: x = left, y = up, z = forward, metres. Conversion to Blender happens once, in
`Model.build`. A model is a list of parts; each part has two UV sets: `src` in metres (drives the CC0 source textures,
v along the grain) and `atlas` (packed, what the game sees). All layered materials are baked into one 1024 px atlas
(colour, occlusion/roughness/metalness, normal), so a whole sled is one material and one draw call.
"""
import bpy, bmesh, copy, math, os, random, sys
import numpy as np
from mathutils import Matrix, Vector

SCRATCH = '/tmp/claude-0/s/516623735224/scratchpad/sleds'
TEX = os.environ.get('SLED_TEX', SCRATCH + '/src')
BAKE = os.environ.get('SLED_BAKE', SCRATCH + '/bake')
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
RNG = random.Random(7)

# ------------------------------------------------------------------ small maths

def v3(*a): return np.array(a, dtype=float)
def nrm(v):
    v = np.asarray(v, float); l = np.linalg.norm(v, axis=-1, keepdims=True); return v / np.maximum(l, 1e-9)
def lerp(a, b, t): return a + (b - a) * t
def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)

def curve(pts, n, closed=False):
    """Centripetal-ish Catmull-Rom through pts, resampled to n evenly spaced points."""
    p = np.array(pts, float)
    ext = np.vstack([p[-1], p, p[0], p[1]]) if closed else np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    segs = len(p) if closed else len(p) - 1
    for i in range(segs):
        a, b, c, d = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
        for t in np.linspace(0, 1, 24, endpoint=False):
            out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    out.append(p[0] if closed else p[-1])
    out = np.array(out)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(out, axis=0), axis=1))])
    q = np.linspace(0, s[-1], n + 1 if closed else n)
    r = np.stack([np.interp(q, s, out[:, k]) for k in range(3)], 1)
    return r[:-1] if closed else r

def curve_adapt(pts, n, k=2.0):
    """Like curve(), but puts more points where the path bends."""
    d = curve(pts, 400)
    t = nrm(np.gradient(d, axis=0)); bend = np.linalg.norm(np.gradient(t, axis=0), axis=1)
    w = 1 + k * bend / max(bend.mean(), 1e-9); s = np.concatenate([[0], np.cumsum((w[1:] + w[:-1]) / 2)])
    q = np.linspace(0, s[-1], n)
    return np.stack([np.interp(q, s, d[:, i]) for i in range(3)], 1)

def euler(rx=0, ry=0, rz=0):
    a, b, c = map(math.radians, (rx, ry, rz))
    X = np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])
    Y = np.array([[math.cos(b), 0, math.sin(b)], [0, 1, 0], [-math.sin(b), 0, math.cos(b)]])
    Z = np.array([[math.cos(c), -math.sin(c), 0], [math.sin(c), math.cos(c), 0], [0, 0, 1]])
    return Y @ X @ Z

def align(axis, up=(0, 1, 0)):
    """Rotation whose local +y points along axis."""
    y = nrm(axis); h = np.array(up, float)
    if abs(np.dot(y, h)) > 0.95: h = np.array([0, 0, 1.0])
    x = nrm(np.cross(y, h)); z = np.cross(x, y)
    return np.stack([x, y, z], 1)

# value noise, good enough for lumps
_P = np.random.RandomState(3).rand(64, 64, 64)
def vnoise(p):
    p = np.asarray(p, float); i = np.floor(p).astype(int); f = p - i; f = f * f * (3 - 2 * f)
    r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[..., 0] if dx else 1 - f[..., 0]) * (f[..., 1] if dy else 1 - f[..., 1]) * (f[..., 2] if dz else 1 - f[..., 2])
                r = r + w * _P[(i[..., 0] + dx) % 64, (i[..., 1] + dy) % 64, (i[..., 2] + dz) % 64]
    return r * 2 - 1

# ------------------------------------------------------------------ profiles (a = side, b = up), counter-clockwise

def rect(w, h, b=0.006):
    x, y = w / 2, h / 2; b = min(b, x * .9, y * .9)
    return np.array([(x, -y + b), (x, y - b), (x - b, y), (-x + b, y), (-x, y - b), (-x, -y + b), (-x + b, -y), (x - b, -y)])
def circ(r, n=8, ry=None, ph=0.0):
    a = np.arange(n) / n * 2 * np.pi + ph
    return np.stack([np.cos(a) * r, np.sin(a) * (ry or r)], 1)

# ------------------------------------------------------------------ parts

class Part:
    def __init__(s, V, F, UV, mat, AUV=None):
        s.V = np.array(V, float); s.F = F; s.UV = UV; s.AUV = AUV or UV; s.mat = mat
        s.grp = 'body'; s.density = 1.0; s.lod1 = True; s.sharp = 50; s.copies = []; s.rnd = RNG.random(); s.name = mat
        s.weighted = True; s.also = {}
    def set(s, **k):
        for a, b in k.items(): setattr(s, a, b)
        return s
    def xf(s, R=None, t=(0, 0, 0)):
        if R is not None: s.V = s.V @ np.asarray(R).T
        s.V = s.V + np.array(t, float); return s
    def deform(s, f): s.V = np.array(f(s.V)); return s

def moved(x=0, y=0, z=0, R=None):
    m = np.eye(4); m[:3, 3] = (x, y, z)
    if R is not None: m[:3, :3] = R
    return m

def zlathe(prof, n, mat, pos=(0, 0, 0), **k):
    """Lathe around the z axis; prof = [(radius, z)...] with z increasing on the outside."""
    return lathe(prof, n, mat, align((0, 0, 1)), pos, **k)

class Model:
    def __init__(s, name): s.name = name; s.parts = []; s.empties = {}; s.pivots = {}
    def add(s, *ps, **k):
        for p in ps:
            if isinstance(p, (list, tuple)): s.add(*p, **k)
            else: p.set(**k); s.parts.append(p)
        return ps[0] if len(ps) == 1 else ps
    def sym(s, p, **k):
        """Add a part plus its mirror image (shares atlas space)."""
        for q in (p if isinstance(p, (list, tuple)) else [p]):
            s.add(q, **k); q.copies = list(q.copies) + [np.diag([-1, 1, 1, 1.0]) @ c for c in [np.eye(4)] + list(q.copies)]
        return p
    def empty(s, name, x, y, z): s.empties[name] = (x, y, z)

def grid(P, mat, loop_u=True, loop_v=False, caps=(False, False), eb=None, split=1, uoff=None):
    """P[m][n][3]: m rings of n points. u runs along n, v along m."""
    P = np.asarray(P, float); m, n = P.shape[:2]
    du = np.linalg.norm(np.diff(np.concatenate([P, P[:, :1]], 1), axis=1), axis=2)
    U = np.concatenate([[0], np.cumsum(du.max(0))])
    dv = np.linalg.norm(np.diff(np.concatenate([P, P[:1]], 0), axis=0), axis=2)
    Vv = np.concatenate([[0], np.cumsum(dv.mean(1))])
    ou, ov = RNG.random() * 5, RNG.random() * 5
    V = P.reshape(-1, 3); F, UV, AUV = [], [], []
    mm = m if loop_v else m - 1; nn = n if loop_u else n - 1
    for i in range(mm):
        k = int(i * split / mm)
        for j in range(nn):
            i2, j2 = (i + 1) % m, (j + 1) % n
            q = [(i * n + j, U[j], Vv[i]), (i * n + j2, U[j + 1], Vv[i]), (i2 * n + j2, U[j + 1], Vv[i + 1]), (i2 * n + j, U[j], Vv[i + 1])]
            r = []
            for c in q:
                if not any(np.allclose(V[c[0]], V[d[0]], atol=1e-6) for d in r): r.append(c)
            if len(r) < 3: continue
            F.append(tuple(c[0] for c in r)); UV.append([(c[1] + ou, c[2] + ov) for c in r])
            AUV.append([(c[1] + k * 20, c[2]) for c in r])
    for e, on in enumerate(caps):
        if not on: continue
        idx = [((m - 1) * n if e else 0) + j for j in range(n)]
        if not e: idx = idx[::-1]
        c = V[idx].mean(0); a = nrm(V[idx[0]] - c)
        N = nrm(np.cross(V[idx[1]] - V[idx[0]], V[idx[2]] - V[idx[1]]) + 1e-12); b = np.cross(N, a)
        uv = [(float(np.dot(V[q] - c, a)), float(np.dot(V[q] - c, b))) for q in idx]
        F.append(tuple(idx)); UV.append([(u + ou, w + ov) for u, w in uv]); AUV.append([(u - 40 - 5 * e, w) for u, w in uv])
    return Part(V, F, UV, mat, AUV)

def frames(P, side=None, closed=False):
    P = np.asarray(P, float)
    if closed: T = nrm(np.roll(P, -1, 0) - np.roll(P, 1, 0))
    else: T = nrm(np.gradient(P, axis=0))
    if side is not None:
        S0 = np.tile(np.asarray(side, float), (len(P), 1)) if np.ndim(side) == 1 else np.asarray(side, float)
        U = nrm(np.cross(T, S0)); S = np.cross(U, T); return T, S, U
    h = np.array([1.0, 0, 0]) if abs(T[0][0]) < 0.8 else np.array([0, 1.0, 0])
    s = nrm(h - T[0] * np.dot(h, T[0])); S = [s]
    for i in range(1, len(P)):
        s = S[-1] - T[i] * np.dot(S[-1], T[i]); S.append(nrm(s))
    S = np.array(S); return T, S, np.cross(T, S)

def sweep(path, prof, mat, side=None, eb=0.0, caps=(True, True), scale=None, closed=False, split=1, twist=None):
    """Sweep a profile along a path. eb = bevel at both ends. scale = f(t) -> s or (sa, sb)."""
    P = np.array(path, float); prof = np.asarray(prof, float); T, S, U = frames(P, side, closed); m = len(P)
    rings = []
    seg = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); tt = seg / seg[-1]
    for i in range(m):
        sc = scale(tt[i]) if scale else 1.0
        sa, sb = sc if isinstance(sc, (tuple, list)) else (sc, sc)
        q = prof * [sa, sb]
        if twist: a = twist(tt[i]); q = q @ np.array([[math.cos(a), math.sin(a)], [-math.sin(a), math.cos(a)]])
        rings.append(P[i] + q[:, :1] * S[i] + q[:, 1:] * U[i])
    if eb and not closed:
        hx = np.abs(prof).max(0); f = np.maximum(0.05, 1 - eb / hx)
        def inset(i, sgn):
            c = P[i]; return c + (rings[i] - c) @ (np.outer(S[i], S[i]) * f[0] + np.outer(U[i], U[i]) * f[1])
        a, b = inset(0, -1), inset(m - 1, 1)
        rings[0] = rings[0] + T[0] * eb; rings[-1] = rings[-1] - T[-1] * eb
        rings = [a] + rings + [b]
    return grid(np.array(rings), mat, loop_v=closed, caps=(False, False) if closed else caps, split=split)

def box(size, pos, mat, rot=None, b=0.008, grain='z', segs=1):
    """Chamfered box. grain = axis the wood grain follows (local)."""
    w, h, d = size
    if grain == 'z': A, B, L, ax, sd = w, h, d, (0, 0, 1), (1, 0, 0)
    elif grain == 'x': A, B, L, ax, sd = d, h, w, (1, 0, 0), (0, 0, -1)
    else: A, B, L, ax, sd = w, d, h, (0, 1, 0), (1, 0, 0)
    ax = np.array(ax, float); path = [ax * t for t in np.linspace(-L / 2, L / 2, segs + 1)]
    p = sweep(path, rect(A, B, b), mat, side=sd, eb=b)
    return p.xf(rot, pos)

def beam(a, b, prof, mat, side=(1, 0, 0), eb=0.006, segs=1):
    a, b = np.array(a, float), np.array(b, float)
    return sweep([lerp(a, b, t) for t in np.linspace(0, 1, segs + 1)], prof, mat, side=side, eb=eb)

def lathe(prof, n, mat, R=None, pos=(0, 0, 0), split=1, arc=2 * np.pi):
    """prof = [(radius, y)...] bottom to top on the outside; closed surface of revolution about local y."""
    full = arc > 6.28; k = n if full else n + 1
    a = np.arange(k) / n * arc
    P = np.array([[(r * math.sin(t), y, r * math.cos(t)) for t in a] for r, y in prof])
    return grid(P, mat, loop_u=full, split=split).xf(R, pos)

def bolt(pos, normal, r=0.014, h=0.008, mat='steel', n=6):
    P = [(r, 0), (r, h * .55), (r * .62, h), (0, h * 1.08)]
    p = lathe(P, n, mat, align(normal), pos); p.lod1 = False; p.density = 1.5; p.sharp = 70; return p

def bolts(pts, normal, r=0.014, h=0.008, mat='steel', n=6):
    """Many identical bolts sharing the same atlas space."""
    p = bolt(pts[0], normal, r, h, mat, n)
    p.copies = [np.block([[np.eye(3), (np.array(q, float) - np.array(pts[0], float))[:, None]], [np.zeros((1, 3)), np.ones((1, 1))]]) for q in pts[1:]]
    return p

def plate(poly, th, mat, R=None, pos=(0, 0, 0), b=.005):
    """Bevelled plate: 2D outline (counter-clockwise, local x/y) extruded along local z."""
    q = np.array(poly, float); n = len(q); e = nrm(np.roll(q, -1, 0) - q); nn = np.stack([e[:, 1], -e[:, 0]], 1); a = nrm(nn + np.roll(nn, 1, 0))
    k = 1 / np.maximum(.4, (a * nn).sum(1, keepdims=True)); ins = q - a * k * b
    def r(p, z): return [(x, y, z) for x, y in p]
    return grid(np.array([r(ins, -th / 2), r(q, -th / 2 + b), r(q, th / 2 - b), r(ins, th / 2)]), mat, caps=(True, True)).xf(R, pos)

def coil(center, axis, half, width, turns, mat='rope', bump=0.007, n=10, round_=.35):
    """Rope lashing: a band of `turns` turns around a box of half extents `half` = (a, b) across the axis."""
    ax = nrm(axis); h = np.array([0, 1.0, 0]) if abs(ax[1]) < .9 else np.array([0, 0, 1.0])
    s = nrm(np.cross(h, ax)); u = np.cross(ax, s)
    ang = np.arange(n) / n * 2 * np.pi + np.pi / n
    def ring(off, t):
        r = []
        for a in ang:
            c, d = math.cos(a), math.sin(a); k = 1 / max(abs(c), abs(d)); q = lerp(1.0, k, 1 - round_)
            r.append(np.array(center, float) + ax * t + s * c * q * (half[0] + off) * (1.12) + u * d * q * (half[1] + off) * 1.12)
        return r
    R = []; k = turns * 2
    for i in range(k + 1):
        t = (i / k - .5) * width; R.append(ring(bump * (1.6 if i % 2 else .75) if 0 < i < k else -0.002, t))
    p = grid(np.array(R), mat, loop_u=True); p.sharp = 80; p.density = 1.1
    # src v counts turns so the material can draw one rope strand per turn
    for f, q in zip(p.F, p.UV):
        for a, vi in enumerate(f): q[a] = (q[a][0], (vi // n) / 2)
    return p

def rope(path, r, n=7, mat='rope', caps=True, **k):
    p = sweep(path, circ(r, n), mat, caps=(caps, caps), eb=r * .5 if caps else 0, **k); p.aux = 2 * math.pi * r; return p

def ball(r, mat, pos=(0, 0, 0), sub=2, scale=(1, 1, 1), noise=0, freq=3, seed=0, flat=None, R=None):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1)
    V = np.array([v.co[:] for v in bm.verts]); F = [tuple(v.index for v in f.verts) for f in bm.faces]; bm.free()
    if noise: V = V * (1 + noise * vnoise(V * freq + seed * 7.31 + 11)[:, None])
    if flat is not None:  # drop the hidden underside
        F = [f for f in F if V[list(f)][:, 1].mean() > flat]; used = sorted({i for f in F for i in f}); mp = {a: b for b, a in enumerate(used)}
        V = V[used]; F = [tuple(mp[i] for i in f) for f in F]; V[:, 1] = np.maximum(V[:, 1], flat)
    V = V * r * np.array(scale)
    p = Part(V, F, None, mat); planar(p); return p.xf(R, pos)

def planar(p, axis=1):
    """Top-down octahedral-like UVs for blobs."""
    c = p.V.mean(0); d = p.V - c; r = np.linalg.norm(d, axis=1); a = np.arctan2(d[:, 0], d[:, 2]); h = np.arccos(np.clip(d[:, axis] / np.maximum(r, 1e-6), -1, 1))
    uv = np.stack([np.sin(a) * h, np.cos(a) * h], 1) * r.mean()
    o = RNG.random() * 5
    p.UV = [[(uv[i][0] + o, uv[i][1] + o) for i in f] for f in p.F]; p.AUV = [[tuple(uv[i]) for i in f] for f in p.F]

def mesh_obj(name, P, F, uv, mat):
    """Plain Blender object in game space (used for water, embers: things with their own material)."""
    me = bpy.data.meshes.new(name); me.from_pydata([(x, -z, y) for x, y, z in P], [], F); l = me.uv_layers.new(name='uv')
    vi = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', vi); l.data.foreach_set('uv', np.array(uv, float)[vi].ravel())
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.update()
    m = bpy.data.materials.get(mat) or bpy.data.materials.new(mat); m.use_nodes = True; me.materials.append(m)
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); return o

def disc_obj(name, r, y, z, mat, n=32, rings=(0, .5, .85, 1), sx=1, sz=1):
    P, F, U = [(0, y, z)], [], [(.5, .5)]
    for k in rings[1:]:
        for a in np.arange(n) / n * 2 * np.pi: P.append((math.sin(a) * r * k * sx, y, z + math.cos(a) * r * k * sz)); U.append((.5 + .5 * k * math.sin(a), .5 + .5 * k * math.cos(a)))
    for j in range(n): F.append((0, 1 + j, 1 + (j + 1) % n))
    for i in range(len(rings) - 2):
        for j in range(n): a, b = 1 + i * n + j, 1 + i * n + (j + 1) % n; F.append((a, a + n, b + n, b))
    return mesh_obj(name, P, F, U, mat)

def snow(pos, size, seed=0, R=None, sub=2, mat='snow'):
    """A lump of snow lying on something: flattened noisy dome."""
    p = ball(1, mat, (0, 0, 0), sub, size, noise=.32, freq=1.7, seed=seed, flat=-.12)
    p.density = .7; p.sharp = 180; p.weighted = False; p.name = 'snowlump'; return p.xf(R, pos)

def snow_strip(path, w, h, seed=0, n=5, side=(1, 0, 0), mat='snow'):
    """Snow packed along an edge: half-round ribbon with varying width and ragged ends."""
    P = np.array(path, float); T, S, U = frames(P, side); rings = []
    seg = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); tt = seg / seg[-1]
    for i, t in enumerate(tt):
        k = max(0.02, math.sin(math.pi * min(1, max(0, t))) ** .35) * (1 + .45 * float(vnoise(P[i] * 9 + seed * 3.7)))
        a = np.linspace(0, math.pi, n)
        rings.append([P[i] + S[i] * math.cos(x) * w / 2 * k * (1 + .2 * float(vnoise(P[i] * 14 + seed + j))) + U[i] * (math.sin(x) * h * k - .004) for j, x in enumerate(a)])
    p = grid(np.array(rings), mat, loop_u=False); p.sharp = 180; p.density = .6; p.weighted = False; p.name = 'snowlump'; return p

# ------------------------------------------------------------------ node graphs

class G:
    """Tiny helper for writing shader graphs as expressions."""
    def __init__(s, name):
        m = bpy.data.materials.new(name); m.use_nodes = True; s.m = m; s.t = m.node_tree; s.t.nodes.clear(); s.c = {}
    def n(s, typ, **k):
        d = s.t.nodes.new(typ)
        for a, b in k.items(): setattr(d, a, b)
        return d
    def put(s, sock, v):
        if isinstance(v, bpy.types.NodeSocket): s.t.links.new(v, sock)
        elif v is not None:
            if isinstance(v, (tuple, list)) and sock.type == 'RGBA' and len(v) == 3: v = (*v, 1)
            sock.default_value = v
    def math(s, op, a, b=None, c=None, clamp=False):
        d = s.n('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b, c)):
            if v is not None: s.put(d.inputs[i], v)
        return d.outputs[0]
    def mul(s, a, b): return s.math('MULTIPLY', a, b)
    def add(s, a, b): return s.math('ADD', a, b)
    def sub(s, a, b): return s.math('SUBTRACT', a, b)
    def inv(s, a): return s.math('SUBTRACT', 1.0, a)
    def sat(s, a): return s.math('ADD', a, 0.0, clamp=True)
    def max(s, a, b): return s.math('MAXIMUM', a, b)
    def min(s, a, b): return s.math('MINIMUM', a, b)
    def pow(s, a, b): return s.math('POWER', a, b)
    def ramp(s, x, lo, hi, a=0.0, b=1.0):
        d = s.n('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP'); s.put(d.inputs[0], x)
        for i, v in enumerate((lo, hi, a, b)): d.inputs[i + 1].default_value = v
        return d.outputs[0]
    def mix(s, f, a, b, mode='MIX'):
        d = s.n('ShaderNodeMix', data_type='RGBA', blend_type=mode); s.put(d.inputs[0], f); s.put(d.inputs[6], a); s.put(d.inputs[7], b); return d.outputs[2]
    def mixf(s, f, a, b):
        d = s.n('ShaderNodeMix', data_type='FLOAT'); s.put(d.inputs[0], f); s.put(d.inputs[2], a); s.put(d.inputs[3], b); return d.outputs[0]
    def hsv(s, c, h=.5, sa=1.0, v=1.0):
        d = s.n('ShaderNodeHueSaturation'); s.put(d.inputs['Color'], c); s.put(d.inputs['Hue'], h); s.put(d.inputs['Saturation'], sa); s.put(d.inputs['Value'], v); return d.outputs[0]
    def bw(s, c): d = s.n('ShaderNodeRGBToBW'); s.put(d.inputs[0], c); return d.outputs[0]
    def uv(s, name='src'):
        if ('uv', name) not in s.c: s.c['uv', name] = s.n('ShaderNodeUVMap', uv_map=name).outputs[0]
        return s.c['uv', name]
    def obj(s):
        if 'obj' not in s.c: s.c['obj'] = s.n('ShaderNodeNewGeometry').outputs['Position']
        return s.c['obj']
    def xyz(s):
        """Game-space position as three sockets."""
        if 'xyz' not in s.c:
            d = s.n('ShaderNodeSeparateXYZ'); s.put(d.inputs[0], s.obj()); s.c['xyz'] = (d.outputs[0], d.outputs[2], s.math('MULTIPLY', d.outputs[1], -1.0))
        return s.c['xyz']
    def uvw(s, name='src'):
        d = s.n('ShaderNodeSeparateXYZ'); s.put(d.inputs[0], s.uv(name)); return d.outputs[0], d.outputs[1]
    def comb(s, x, y, z=0.0):
        d = s.n('ShaderNodeCombineXYZ'); s.put(d.inputs[0], x); s.put(d.inputs[1], y); s.put(d.inputs[2], z); return d.outputs[0]
    def rnd(s): return s.n('ShaderNodeAttribute', attribute_name='rnd').outputs['Fac']
    def map(s, vec, scale=(1, 1, 1), rot=(0, 0, 0), loc=(0, 0, 0)):
        d = s.n('ShaderNodeMapping'); s.put(d.inputs[0], vec); d.inputs['Scale'].default_value = scale; d.inputs['Rotation'].default_value = [math.radians(r) for r in rot]; d.inputs['Location'].default_value = loc
        return d.outputs[0]
    def img(s, path, vec, srgb=True, ext='REPEAT', proj='FLAT', interp='Cubic'):
        im = bpy.data.images.load(path, check_existing=True); im.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'
        d = s.n('ShaderNodeTexImage', image=im, extension=ext, projection=proj, interpolation=interp); s.put(d.inputs[0], vec)
        if proj == 'BOX': d.projection_blend = .3
        return d.outputs[0]
    def decal(s, path, u, v, cx, cy, w, h):
        """Image placed once, centred on (cx, cy) in the plane given by sockets u, v. Returns colour, alpha."""
        im = bpy.data.images.load(path, check_existing=True); im.colorspace_settings.name = 'sRGB'
        a = s.add(s.math('DIVIDE', s.sub(u, cx), w), .5); b = s.add(s.math('DIVIDE', s.sub(v, cy), h), .5)
        d = s.n('ShaderNodeTexImage', image=im, extension='CLIP', interpolation='Cubic'); s.put(d.inputs[0], s.comb(a, b)); return d.outputs[0], d.outputs[1]
    def tex(s, name, tile, rot=0, vec=None, proj='FLAT'):
        """PBR set -> dict of sockets. tile = metres covered by one repeat (number or (u, v))."""
        tu, tv = tile if isinstance(tile, (tuple, list)) else (tile, tile)
        sc = (1 / tu, 1 / tv, 1 / tu) if proj == 'FLAT' else (1 / tu,) * 3
        v = vec if vec is not None else (s.uv() if proj == 'FLAT' else s.obj())
        v = s.map(s.map(v, sc), (1, 1, 1), (0, 0, rot))
        o = {}; d = f'{TEX}/{name}'
        for k, f, c in (('col', 'color', True), ('rough', 'roughness', False), ('nor', 'normalgl', False), ('metal', 'metalness', False), ('h', 'displacement', False), ('op', 'opacity', False)):
            if os.path.exists(f'{d}/{f}.jpg'): o[k] = (f'{d}/{f}.jpg', v, c, proj)
        class L(dict):
            def __getitem__(q, k):
                p, v, c, pr = dict.__getitem__(q, k); r = s.img(p, v, c, proj=pr)
                return r if k in ('col', 'nor') else s.bw(r)
        return L(o)
    def nmap(s, col, strength=1.0, uv='src'):
        d = s.n('ShaderNodeNormalMap', uv_map=uv); s.put(d.inputs[1], col); d.inputs[0].default_value = strength; return d.outputs[0]
    def bump(s, h, dist, normal=None, strength=1.0, invert=False):
        d = s.n('ShaderNodeBump', invert=invert); s.put(d.inputs['Height'], h); d.inputs['Distance'].default_value = dist; s.put(d.inputs['Strength'], strength)
        if normal is not None: s.put(d.inputs['Normal'], normal)
        return d.outputs[0]
    def noise(s, scale, detail=4, rough=.55, vec=None, dist=0.0):
        d = s.n('ShaderNodeTexNoise'); s.put(d.inputs['Vector'], vec if vec is not None else s.obj()); d.inputs['Scale'].default_value = scale; d.inputs['Detail'].default_value = detail; d.inputs['Roughness'].default_value = rough; d.inputs['Distortion'].default_value = dist
        return d.outputs[0]
    def voro(s, scale, vec=None, feature='F1', out='Distance'):
        d = s.n('ShaderNodeTexVoronoi', feature=feature); s.put(d.inputs['Vector'], vec if vec is not None else s.obj()); d.inputs['Scale'].default_value = scale; return d.outputs[out]
    def ao(s, dist, inside=False, local=False, samples=8):
        # while baking, occlusion comes from one shared mask pass (r = convex edges, g = cavities, b = broad occlusion)
        if not LIVE_AO:
            if 'mask' not in s.c:
                im = bpy.data.images.get('mask') or bpy.data.images.new('mask', MASK_RES, MASK_RES, float_buffer=True, alpha=False); im.colorspace_settings.name = 'Non-Color'
                t = s.n('ShaderNodeTexImage', image=im, interpolation='Linear'); s.put(t.inputs[0], s.uv('atlas')); q = s.n('ShaderNodeSeparateColor'); s.put(q.inputs[0], t.outputs[0]); s.c['mask'] = q.outputs
            return s.c['mask'][0 if inside else (2 if dist > .3 else 1)]
        k = ('ao', dist, inside, local)
        if k not in s.c:
            d = s.n('ShaderNodeAmbientOcclusion', inside=inside, only_local=local, samples=samples); d.inputs['Distance'].default_value = dist; s.c[k] = d.outputs['AO']
        return s.c[k]
    def edge(s, dist=.02): return s.inv(s.ao(dist, True, True))
    def cav(s, dist=.09): return s.inv(s.ao(dist))
    def up(s):
        if 'up' not in s.c:
            d = s.n('ShaderNodeSeparateXYZ'); s.put(d.inputs[0], s.n('ShaderNodeNewGeometry').outputs['Normal']); s.c['up'] = d.outputs[2]
        return s.c['up']
    def out(s, col, rough, metal, normal=None, bevel=.003, emit=None):
        """Remember the final sockets; the baker wires them to the output."""
        if bevel:
            d = s.n('ShaderNodeBevel', samples=4); d.inputs[0].default_value = bevel
            if normal is not None: s.put(d.inputs[1], normal)
            normal = d.outputs[0]
        p = s.n('ShaderNodeBsdfPrincipled'); s.put(p.inputs['Base Color'], col); s.put(p.inputs['Roughness'], rough); s.put(p.inputs['Metallic'], metal)
        if normal is not None: s.put(p.inputs['Normal'], normal)
        e = s.n('ShaderNodeEmission'); s.put(e.inputs[0], col)
        c = s.n('ShaderNodeCombineColor'); s.put(c.inputs[0], s.ao(.5, samples=16)); s.put(c.inputs[1], rough); s.put(c.inputs[2], metal)
        e2 = s.n('ShaderNodeEmission'); s.put(e2.inputs[0], c.outputs[0])
        o = s.n('ShaderNodeOutputMaterial'); s.t.links.new(p.outputs[0], o.inputs[0])
        s.m['_'] = 1; s.p, s.e, s.e2, s.o = p, e, e2, o
        REG[s.m.name] = s
        return s.m
    def wire(s, what):
        src = {'bsdf': s.p, 'col': s.e, 'orm': s.e2}[what]; s.t.links.new(src.outputs[0], s.o.inputs[0])

REG = {}
LIVE_AO = '--preview' in sys.argv or '--icon' in sys.argv
MASK_RES = 1024

def bake_masks(o, scale=1.0, spp=3):
    """One slow ray-traced pass; everything after it is only texture lookups."""
    global LIVE_AO
    LIVE_AO = True; g = G('maskmat'); c = g.n('ShaderNodeCombineColor')
    for i, a in enumerate((g.ao(.018 * scale, True, True, 12), g.ao(.08 * scale, samples=10), g.ao(.5 * scale, samples=14))): g.put(c.inputs[i], a)
    e = g.n('ShaderNodeEmission'); g.put(e.inputs[0], c.outputs[0]); q = g.n('ShaderNodeOutputMaterial'); g.t.links.new(e.outputs[0], q.inputs[0]); LIVE_AO = False
    im = bpy.data.images['mask']; t = g.n('ShaderNodeTexImage', image=im); g.t.nodes.active = t
    old = [s.material for s in o.material_slots]
    for s in o.material_slots: s.material = g.m
    bpy.context.scene.cycles.samples = spp; o.data.uv_layers.active = o.data.uv_layers['atlas']; o.data.uv_layers['atlas'].active_render = True; sel(o)
    bpy.ops.object.bake(type='EMIT', use_clear=True, margin=10, margin_type='EXTEND')
    for s, m in zip(o.material_slots, old): s.material = m
    # light blur removes the ray noise without losing the edges
    R = im.size[0]; a = np.empty(R * R * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(R, R, 4)
    from scipy.ndimage import gaussian_filter
    for k, sg in enumerate((.7, 1.0, 1.6)): a[..., k] = gaussian_filter(a[..., k], sg)
    im.pixels.foreach_set(a.ravel()); im.update()

def snowcap(g, col, rough, metal, amount=.5, normal=None):
    """Snow dust caught in corners that face up."""
    if amount <= 0: return col, rough, metal
    n = g.noise(13, 5, .62); n2 = g.noise(70, 3, .7)
    m = g.add(g.add(g.mul(g.ramp(g.up(), .15, .85), .55), g.mul(g.cav(.07), .95)), g.add(g.mul(g.sub(n, .5), 1.5), g.mul(g.sub(n2, .5), .5)))
    m = g.mul(g.ramp(m, 1.22 - amount * .62, 1.38 - amount * .5), g.ramp(g.up(), -.1, .35))
    return g.mix(m, col, (.84, .89, .97)), g.mixf(m, rough, .82), g.mixf(m, metal, 0.0)

def grime(g, col, amount=.6, tint=(.05, .035, .025), dist=.09):
    m = g.mul(g.pow(g.cav(dist), 1.4), amount * 1.3); return g.mix(g.sat(g.mul(m, g.ramp(g.noise(9, 4), .25, .6, .55, 1))), col, tint)

# ------------------------------------------------------------------ material library. Each returns bpy material by name

def m_wood(name, tex='Wood063', tile=.62, tint=(1, 1, 1), bright=1.0, sat=1.0, varnish=.8, wear=.5, snow_=.4, raw=(.52, .38, .24), rot=90, bumpy=.6, dirt=.6, vary=.35):
    g = G(name); t = g.tex(tex, tile, rot); r = g.rnd()
    c = g.mix(1.0, g.hsv(t['col'], g.mixf(r, .488, .512), sat, g.mixf(r, bright * (1 - vary * .5), bright * (1 + vary * .5))), tint, 'MULTIPLY')
    grain = g.bw(t['col'])
    n1 = g.noise(7, 6, .65); n2 = g.noise(45, 4, .7); sc = g.tex('Scratches005', .5)['op']
    e = g.edge(.022)
    w = g.ramp(g.add(g.add(g.mul(e, 1.15), g.mul(g.sub(n1, .5), .9)), g.mul(g.sub(n2, .5), .6)), .95 - wear * .6, 1.12 - wear * .5)
    w = g.max(w, g.mul(sc, .5 * wear))
    rawc = g.mix(.55, raw, g.hsv(t['col'], .5, .55, 1.25))
    c = g.mix(g.mul(w, .85), c, rawc)
    rough = g.mixf(varnish, g.mixf(.5, t['rough'], .72), g.add(.2, g.mul(g.ramp(n1, .3, .75), .22)))
    rough = g.mixf(w, rough, .78)
    c = grime(g, c, dirt); c, rough, me = snowcap(g, c, rough, 0.0, snow_)
    nn = g.nmap(t['nor'], bumpy); nn = g.bump(w, .0009, nn, 1.0, True)
    return g.out(c, rough, me, nn)

def m_steel(name, tex='Metal059C', tile=.4, tint=(1, 1, 1), bright=1.0, polish=.7, snow_=.35, rust=.25, rough=(.28, .62), ground=True):
    """Forged/rolled steel: dark patina, bright rubbed edges, polished where it touches the snow, a little rust in corners."""
    g = G(name); t = g.tex(tex, tile); n1 = g.noise(16, 6, .65); n2 = g.noise(60, 4, .7)
    c = g.mix(1.0, g.hsv(t['col'], .5, .6, bright), tint, 'MULTIPLY')
    e = g.ramp(g.add(g.mul(g.edge(.014), 1.2), g.mul(g.sub(n2, .5), .5)), .55, .95)
    if ground: _, y, _ = g.xyz(); e = g.max(e, g.mul(g.ramp(y, .03, .004), g.ramp(n1, .2, .5, .7, 1)))
    e = g.mul(e, polish)
    ro = g.add(rough[0], g.mul(t['rough'], rough[1] - rough[0])); ro = g.mixf(e, ro, .2)
    c = g.mix(e, c, (.72, .74, .77)); me = 1.0
    if rust:
        ru = g.mul(g.ramp(g.add(g.mul(g.cav(.05), .9), g.mul(g.sub(n1, .5), 1.5)), .75 - rust * .6, 1.05 - rust * .4), g.inv(e)); ru = g.mul(ru, .9)
        c = g.mix(ru, c, g.mix(n2, (.16, .05, .02), (.36, .14, .05))); ro = g.mixf(ru, ro, .85); me = g.mixf(ru, 1.0, .15)
    c = grime(g, c, .5, (.03, .03, .035), .06); c, ro, me = snowcap(g, c, ro, me, snow_)
    return g.out(c, ro, me, g.bump(n2, .0004, g.nmap(t['nor'], .6)))

def m_brass(name='brass', snow_=.25, tint=(.93, .62, .24)):
    g = G(name); t = g.tex('Metal048C', .35); n1 = g.noise(20, 6, .65); n2 = g.noise(90, 3, .6)
    c = g.mix(.65, t['col'], tint); e = g.ramp(g.add(g.mul(g.edge(.014), 1.2), g.mul(g.sub(n2, .5), .4)), .5, .95)
    tar = g.mul(g.ramp(g.add(g.cav(.05), g.mul(g.sub(n1, .5), 1.3)), .15, .75), g.inv(e))
    c = g.mix(g.mul(tar, .75), c, (.17, .085, .03)); c = g.mix(g.mul(e, .7), c, (1, .8, .42)); ro = g.mixf(tar, .24, .5)
    c, ro, me = snowcap(g, c, ro, 1.0, snow_)
    return g.out(c, ro, me, g.bump(n2, .0005, g.nmap(t['nor'], .7)))

def paint_layers(g, base, chip=.4, rough=.2, snow_=.3, under=(.42, .42, .43), primer=None, normal=None, tile=.5, scratch=.6, bev=.004, edge_d=.016, sheen=.12, dirt=.5):
    """Gloss paint over metal: base colour socket in, chips on the edges, fine scratches, grime in corners."""
    n1 = g.noise(9, 7, .7); n2 = g.noise(55, 5, .7)
    k = g.add(g.add(g.mul(g.edge(edge_d), 1.1), g.mul(g.sub(n1, .5), .8)), g.mul(g.sub(n2, .5), .9))
    ch = g.ramp(k, 1.05 - chip * .6, 1.09 - chip * .6); pr = g.ramp(k, .99 - chip * .6, 1.03 - chip * .6)
    s = g.tex('Scratches003', tile * 1.3)['op']; s2 = g.tex('Scratches005', tile, 40)['op']; sc = g.mul(g.max(s, s2), scratch)
    c = g.mix(g.mul(sc, .45), base, g.mix(.6, base, (.8, .8, .8)))
    c = g.mix(1.0, c, g.mix(g.noise(3, 3), (.88, .88, .88), (1.06, 1.06, 1.06)), 'MULTIPLY')
    c = g.mix(pr, c, primer or g.mix(.65, base, (.75, .75, .75))); c = g.mix(ch, c, under)
    ro = g.add(rough, g.add(g.mul(g.ramp(n1, .35, .75), sheen), g.mul(sc, .25))); ro = g.mixf(pr, ro, .6); ro = g.mixf(ch, ro, .36); me = g.mul(ch, .9)
    c = grime(g, c, dirt, (.03, .03, .035)); c, ro, me = snowcap(g, c, ro, me, snow_)
    nn = g.bump(pr, .0008, normal, 1.0, True)
    return g.out(c, ro, me, nn, bevel=bev)

def m_paint(name, color, **k):
    g = G(name); return paint_layers(g, g.mix(0.0, color, color), **k)

def m_rope(name='rope', tint=(1, .86, .62), bright=1.0, twist=1):
    """u = around the rope, v = along. Works for swept ropes: twisted strands from a tilted wave."""
    g = G(name); u, v = g.uvw();
    a = g.n('ShaderNodeAttribute', attribute_name='aux').outputs['Fac']  # aux = perimeter
    ph = g.add(g.math('DIVIDE', u, g.max(a, .01)), g.mul(g.math('DIVIDE', v, g.max(a, .01)), .62 * twist))
    s = g.math('ABSOLUTE', g.math('SINE', g.mul(ph, math.pi * 3))); h = g.pow(s, .6)
    f = g.math('SINE', g.mul(g.add(g.mul(ph, 3), g.math('DIVIDE', v, g.max(a, .01))), 45)); fz = g.noise(260, 3, .7)
    c = g.mix(h, (.13, .075, .035), g.mix(fz, (.50, .34, .17), (.78, .60, .36))); c = g.mix(1.0, c, [t * bright for t in tint], 'MULTIPLY')
    c = grime(g, c, .6); c, ro, me = snowcap(g, c, .88, 0.0, .3)
    hh = g.add(h, g.mul(f, .06)); hh = g.add(hh, g.mul(fz, .15))
    return g.out(c, ro, me, g.bump(hh, .0045), bevel=0)

def m_lash(name='lash', c1=(.50, .34, .17), c2=(.80, .62, .38)):
    """Rope lashing: u = around (metres), v = turns."""
    g = G(name); u, v = g.uvw()
    y = g.math('FRACT', v)  # v already counts turns
    s = g.math('SINE', g.mul(y, math.pi)); h = g.pow(s, .5)
    tw = g.math('ABSOLUTE', g.math('SINE', g.add(g.mul(u, 170), g.mul(y, 3)))); fz = g.noise(260, 3, .7)
    c = g.mix(g.mul(h, g.add(.45, g.mul(tw, .55))), (.10, .055, .025), g.mix(fz, c1, c2))
    c = grime(g, c, .6); c, ro, me = snowcap(g, c, .9, 0.0, .45)
    return g.out(c, ro, me, g.bump(g.add(g.mul(h, g.add(.75, g.mul(tw, .35))), g.mul(fz, .12)), .006), bevel=0)

def m_leather(name, tex='Leather033C', tint=(1, 1, 1), bright=1.0, tile=.45, snow_=.2, wear=.5, rough=.45, stitch=False):
    g = G(name); t = g.tex(tex, tile); n1 = g.noise(12, 5, .65)
    c = g.mix(1.0, g.hsv(t['col'], .5, 1, bright), tint, 'MULTIPLY'); w = g.mul(g.ramp(g.add(g.edge(.03), g.mul(g.sub(n1, .5), 1.0)), .45, .95), wear)
    c = g.mix(w, c, g.mix(.5, g.hsv(c, .5, .75, 2.2), (.45, .3, .18))); ro = g.add(rough, g.mul(g.sub(t['rough'], .5), .4)); ro = g.mixf(w, ro, .62)
    c = grime(g, c, .7); c, ro, me = snowcap(g, c, ro, 0.0, snow_)
    return g.out(c, ro, me, g.bump(n1, .002, g.nmap(t['nor'], 1.0)))

def m_snow(name='snow'):
    g = G(name); t = g.tex('snow_02', .5, 0, proj='BOX'); n = g.noise(24, 6, .7); f = g.noise(230, 3, .7)
    c = g.mix(g.ramp(g.cav(.12), .1, .9), (.88, .92, .985), (.62, .74, .92)); c = g.mix(g.mul(g.ramp(f, .55, .75), .5), c, (.97, .98, 1))
    return g.out(c, g.sub(.86, g.mul(g.ramp(f, .6, .72), .35)), 0.0, g.bump(f, .0012, g.bump(n, .009)), bevel=.008)

def m_rubber(name='rubber', color=(.035, .036, .04), snow_=.35, rough=.62):
    g = G(name); t = g.tex('Rubber004', .5); n1 = g.noise(8, 6, .65)
    c = g.mix(g.ramp(n1, .3, .8), color, [k * 1.9 + .012 for k in color]); w = g.ramp(g.add(g.edge(.02), g.mul(g.sub(n1, .5), .9)), .5, .95)
    c = g.mix(g.mul(w, .5), c, (.17, .17, .18)); c, ro, me = snowcap(g, c, g.add(rough - .1, g.mul(n1, .22)), 0.0, snow_)
    return g.out(c, ro, me, g.nmap(t['nor'], .8))

# ------------------------------------------------------------------ build, bake, export

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); REG.clear()
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.render.threads_mode = 'FIXED'; sc.render.threads = int(os.environ.get('SLED_THREADS', '3'))
    sc.world = bpy.data.worlds.new('w'); return sc

def to_obj(name, parts, copies):
    """Join parts (or their copies) into one object with both UV sets, weighted normals, per-part random value."""
    objs = []
    for p in parts:
        mats = p.copies if copies else [np.eye(4)]
        for M in mats:
            V = p.V @ M[:3, :3].T + M[:3, 3]; flip = np.linalg.det(M[:3, :3]) < 0
            me = bpy.data.meshes.new(p.name); W = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1)
            me.from_pydata(W.tolist(), [], [f[::-1] if flip else f for f in p.F])
            for lay, uvs in (('src', p.UV), ('atlas', p.AUV)):
                l = me.uv_layers.new(name=lay); flat = []
                for q in uvs: flat += (q[::-1] if flip else q)
                k = p.density if lay == 'atlas' else 1.0
                l.data.foreach_set('uv', (np.array(flat) * k).ravel())
            for nm, val in (('rnd', p.rnd), ('aux', getattr(p, 'aux', 0.0)), ('pid', getattr(p, 'idx', 0))):
                a = me.attributes.new(nm, 'FLOAT', 'POINT'); a.data.foreach_set('value', np.full(len(V), val))
            me.materials.append(bpy.data.materials[p.mat]); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.update()
            me.set_sharp_from_angle(angle=math.radians(p.sharp))
            o = bpy.data.objects.new(p.name, me); bpy.context.collection.objects.link(o)
            if p.weighted:
                w = o.modifiers.new('w', 'WEIGHTED_NORMAL'); w.keep_sharp = True; w.weight = 80
                sel(o); bpy.ops.object.modifier_apply(modifier='w')
            objs.append(o)
    if not objs: return None
    sel(*objs)
    if len(objs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = name; return o

def sel(*os_):
    bpy.ops.object.select_all(action='DESELECT')
    for o in os_: o.select_set(True)
    bpy.context.view_layer.objects.active = os_[0]

def pack(o, margin=.004):
    """Pack only the atlas layer, keeping relative island sizes."""
    me = o.data; me.uv_layers.active = me.uv_layers['atlas']; sel(o)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(udim_source='CLOSEST_UDIM', rotate=True, rotate_method='CARDINAL', scale=True, margin_method='FRACTION', margin=margin, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = np.zeros(len(me.loops) * 2); me.uv_layers['atlas'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    a = 0
    for p in me.polygons:
        q = uv[p.loop_start:p.loop_start + p.loop_total]; x, y = q[:, 0], q[:, 1]; a += abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1))) / 2
    return a, uv.min(0), uv.max(0)

def tris(o): return sum(p.loop_total - 2 for p in o.data.polygons)

def bake(o, name, res=1024, ss=2, spp=8):
    """Bake the three atlas maps at res*ss, box-filter down. Returns paths."""
    sc = bpy.context.scene; sc.cycles.samples = spp; sc.cycles.use_denoising = False
    R = res * ss; im = bpy.data.images.new(name + '_bk', R, R, float_buffer=True, alpha=False); im.colorspace_settings.name = 'Non-Color'
    used = {s.material.name for s in o.material_slots}; nodes = []
    for m in used:
        t = bpy.data.materials[m].node_tree; d = t.nodes.new('ShaderNodeTexImage'); d.image = im; t.nodes.active = d; d.select = True; nodes.append((t, d))
    me = o.data; me.uv_layers.active = me.uv_layers['atlas']; me.uv_layers['atlas'].active_render = True
    out = {}
    for what in ('col', 'orm', 'nor'):
        for m in used: REG[m].wire('bsdf' if what == 'nor' else what)
        sel(o); sc.render.bake.margin = 12 * ss; sc.render.bake.margin_type = 'EXTEND'
        bpy.ops.object.bake(type='NORMAL' if what == 'nor' else 'EMIT', use_clear=True, margin=12 * ss)
        a = np.empty(R * R * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(R, R, 4)[..., :3]
        a = a.reshape(res, ss, res, ss, 3).mean((1, 3)); out[what] = np.flipud(a)
    for t, d in nodes: t.nodes.remove(d)
    for m in used: REG[m].wire('bsdf')
    bpy.data.images.remove(im)
    return out

def srgb(a): a = np.clip(a, 0, 1); return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)

def save_maps(maps, name, ao_in_color=.45, q=(90, 88, 92)):
    from PIL import Image
    os.makedirs(BAKE, exist_ok=True); col = maps['col'].copy(); ao = maps['orm'][..., :1]
    col = col * (1 - ao_in_color + ao_in_color * np.clip(ao * 1.1, 0, 1))
    n = maps['nor'] * 2 - 1; n = n / np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-6)
    P = {}
    for k, a, qq in (('col', srgb(col), q[0]), ('orm', np.clip(maps['orm'], 0, 1), q[1]), ('nor', n * .5 + .5, q[2])):
        P[k] = f'{BAKE}/{name}_{k}.jpg'; Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(P[k], quality=qq, subsampling=0 if k != 'orm' else 2)
    return P

def game_material(name, P, extra=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear()
    b = t.nodes.new('ShaderNodeBsdfPrincipled'); o = t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(b.outputs[0], o.inputs[0])
    def im(k, srgb_):
        d = t.nodes.new('ShaderNodeTexImage'); d.image = bpy.data.images.load(P[k]); d.image.colorspace_settings.name = 'sRGB' if srgb_ else 'Non-Color'; d.image.name = f'{name}_{k}'; return d.outputs[0]
    t.links.new(im('col', True), b.inputs['Base Color']); s = t.nodes.new('ShaderNodeSeparateColor'); t.links.new(im('orm', False), s.inputs[0])
    t.links.new(s.outputs[1], b.inputs['Roughness']); t.links.new(s.outputs[2], b.inputs['Metallic'])
    n = t.nodes.new('ShaderNodeNormalMap'); t.links.new(im('nor', False), n.inputs[1]); t.links.new(n.outputs[0], b.inputs['Normal'])
    gr = bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
    if not len(gr.interface.items_tree): gr.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    q = t.nodes.new('ShaderNodeGroup'); q.node_tree = gr; t.links.new(s.outputs[0], q.inputs['Occlusion'])
    if 'emit' in P:
        t.links.new(im('emit', True), b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = 1.0
    return m

def decimate(o, target, name):
    d = o.copy(); d.data = o.data.copy(); d.name = name; bpy.context.collection.objects.link(d); sel(d)
    a = d.data.attributes.get('custom_normal')
    if a: d.data.attributes.remove(a)
    for e in d.data.edges: e.use_edge_sharp = False
    # weld loose seams so the collapse does not tear holes
    m = d.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, target / max(1, tris(d))); m.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d')
    d.data.set_sharp_from_angle(angle=math.radians(62)); return d

def build(model, res=1024, ss=2, spp=8, out=None, lod1=1200, ground=True, draft=False, margin=.004, ao_in_color=.45, ao_scale=1.0):
    """Parts -> joined object -> pack -> bake -> game material -> LODs -> GLB."""
    import time; t0 = time.time()
    groups = {}
    for p in model.parts: groups.setdefault(p.grp, []).append(p)
    # one object with everything that owns atlas space, one with the copies (they only cast occlusion while baking)
    allp = [p for ps in groups.values() for p in ps]
    for i, p in enumerate(allp): p.idx = i
    main = to_obj('main', allp, False); area, mn, mx = pack(main, margin)
    # read packed uvs back to the parts so groups/copies can be rebuilt with them
    uv = np.zeros(len(main.data.loops) * 2); main.data.uv_layers['atlas'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    pid = np.zeros(len(main.data.vertices)); main.data.attributes['pid'].data.foreach_get('value', pid)
    lv = np.zeros(len(main.data.loops), int); main.data.loops.foreach_get('vertex_index', lv); owner = np.round(pid[lv]).astype(int)
    for p in allp:
        k = int(np.argmax(owner == p.idx)); p.AUV = []
        for f in p.F: p.AUV.append([tuple(x) for x in uv[k:k + len(f)]]); k += len(f)
        p.density = 1.0
    dup = to_obj('dups', [p for p in allp if p.copies], True) if any(p.copies for p in allp) else None
    if ground:
        bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, 0)); gp = bpy.context.active_object
    print(f'[{model.name}] tris {tris(main) + (tris(dup) if dup else 0)} atlas fill {area:.2f} {mn} {mx} t={time.time() - t0:.0f}s', flush=True)
    if draft: return main, dup
    bake_masks(main, ao_scale); print(f'  masks t={time.time() - t0:.0f}s', flush=True)
    P = save_maps(bake(main, model.name, res, ss, spp), model.name, ao_in_color); print(f'  baked t={time.time() - t0:.0f}s', flush=True)
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    gm = game_material(model.name, P); objs = []; info = {}
    names = list(groups) + sorted({g for p in allp for g in p.also} - set(groups))
    for g in names:
        for lod in (0, 1):
            use = [p for p in groups.get(g, []) if lod == 0 or p.lod1]
            for p in allp:
                if g in p.also and (lod == 0 or p.lod1):
                    q = copy.copy(p); M_ = np.asarray(p.also[g]); q.V = p.V @ M_[:3, :3].T + M_[:3, 3]
                    q.copies = [M_ @ c @ np.linalg.inv(M_) for c in p.copies]; use.append(q)
            if not use: continue
            a = to_obj('a', use, False); c = [p for p in use if p.copies]
            if c: b = to_obj('b', c, True); sel(a, b); bpy.ops.object.join(); a = bpy.context.view_layer.objects.active
            a.name = f'{g}_LOD{lod}'; a.data.name = a.name
            a.data.materials.clear(); a.data.materials.append(gm); a.data.polygons.foreach_set('material_index', [0] * len(a.data.polygons))
            if lod:
                share = max(24, lod1 if g not in groups else lod1 * info[f'{g}_LOD0'] / sum(v for q, v in info.items() if q.endswith('LOD0')))
                d = decimate(a, share, 'tmp'); bpy.data.objects.remove(a); a = d; a.name = f'{g}_LOD1'; a.data.name = a.name
            for l in [l.name for l in a.data.uv_layers if l.name != 'atlas']: a.data.uv_layers.remove(a.data.uv_layers[l])
            for l in ('rnd', 'aux', 'pid'):
                if l in a.data.attributes: a.data.attributes.remove(a.data.attributes[l])
            if g in model.pivots:
                x, y, z = model.pivots[g]; a.data.transform(Matrix.Translation((-x, z, -y))); a.location = (x, -z, y)
            info[a.name] = tris(a); objs.append(a)
    for n, (x, y, z) in model.empties.items():
        e = bpy.data.objects.new(n, None); e.location = (x, -z, y); bpy.context.collection.objects.link(e); objs.append(e)
    objs += getattr(model, 'extra_objs', lambda: [])()
    if out: export(objs, out)
    print(f'  {info} -> {out} t={time.time() - t0:.0f}s', flush=True)
    return info

def export(objs, out):
    os.makedirs(os.path.dirname(out), exist_ok=True); sel(*objs)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_apply=False, export_normals=True, export_tangents=False, export_texcoords=True,
                              export_materials='EXPORT', export_image_format='AUTO', export_jpeg_quality=90, export_yup=True, export_animations=False, export_extras=True, export_attributes=True, export_vertex_color='NONE')

def preview(path, cam=(2.6, 1.9, -4.2), at=(0, .5, 0), lens=45, res=(900, 600), spp=24, studio=True):
    """Quick Cycles look at the unbaked model."""
    sc = bpy.context.scene; sc.cycles.samples = spp; sc.cycles.use_denoising = True
    c = bpy.data.cameras.new('c'); c.lens = lens; o = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(o); sc.camera = o
    p = Vector((cam[0], -cam[2], cam[1])); t = Vector((at[0], -at[2], at[1])); o.location = p; o.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler()
    if studio and 'sun' not in bpy.data.objects:
        l = bpy.data.lights.new('sun', 'SUN'); l.energy = 4; l.angle = .03; l.color = (1, .85, .68); s = bpy.data.objects.new('sun', l); s.rotation_euler = (math.radians(55), 0, math.radians(-130 + 180)); bpy.context.collection.objects.link(s)
        sc.world.use_nodes = True; bg = sc.world.node_tree.nodes.get('Background') or sc.world.node_tree.nodes.new('ShaderNodeBackground'); bg.inputs[0].default_value = (.45, .62, .95, 1); bg.inputs[1].default_value = .7
        if not sc.world.node_tree.nodes.get('World Output'): w = sc.world.node_tree.nodes.new('ShaderNodeOutputWorld'); sc.world.node_tree.links.new(bg.outputs[0], w.inputs[0])
    sc.view_settings.view_transform = 'AgX'; sc.render.resolution_x, sc.render.resolution_y = res; sc.render.filepath = path; bpy.ops.render.render(write_still=True)

# ------------------------------------------------------------------ hero pictures (Cycles, transparent)

def emissive(name, col, strength):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); e = t.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value = (*col, 1); e.inputs[1].default_value = strength
    o = t.nodes.new('ShaderNodeOutputMaterial'); t.links.new(e.outputs[0], o.inputs[0]); return m

def hero(path, view, size=(256, 256), roll=0, lens=75, fill=.92, spp=64, ss=2, shadow=False, exposure=0.0, extra_pts=None, floor_y=0.0, key=1.0, look='AgX - Medium High Contrast'):
    """Three-quarter product shot: warm key, strong cool rims, dark gradient reflections. view = direction from target to camera (game space)."""
    sc = bpy.context.scene; sc.cycles.samples = spp; sc.cycles.use_denoising = True; sc.render.film_transparent = True; sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'; sc.render.image_settings.color_depth = '8'
    sc.view_settings.view_transform = 'AgX'
    try: sc.view_settings.look = look
    except TypeError: pass
    sc.view_settings.exposure = exposure
    V = []
    dg = bpy.context.evaluated_depsgraph_get()
    for o in bpy.data.objects:
        if o.type in ('MESH', 'FONT') and not o.get('nofit'):
            me = o.evaluated_get(dg).to_mesh(); a = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get('co', a); V.append(a.reshape(-1, 3) @ np.array(o.matrix_world)[:3, :3].T + np.array(o.matrix_world)[:3, 3])
    V = np.vstack(V); d = nrm(np.array([view[0], -view[2], view[1]])); R_ = np.linalg.norm(V.max(0) - V.min(0)) / 2; c = (V.max(0) + V.min(0)) / 2
    f = -d; r = nrm(np.cross(f, [0, 0, 1])); u = np.cross(r, f); a = math.radians(roll); r, u = r * math.cos(a) + u * math.sin(a), u * math.cos(a) - r * math.sin(a)
    asp = size[0] / size[1]; half = 18 / lens; hx, hy = (half, half / asp) if asp >= 1 else (half * asp, half); D = R_ * 4
    for _ in range(12):
        P = V - (c + d * D); z = P @ f; x = (P @ r) / z; y = (P @ u) / z; cx, cy = (x.max() + x.min()) / 2, (y.max() + y.min()) / 2
        c = c + r * cx * D + u * cy * D; k = max((x.max() - x.min()) / 2 / hx, (y.max() - y.min()) / 2 / hy) / fill; D *= k ** .8
    cam = bpy.data.cameras.new('hero'); cam.lens = lens; cam.sensor_width = 36; co = bpy.data.objects.new('hero', cam); bpy.context.collection.objects.link(co)
    co.matrix_world = Matrix(np.vstack([np.column_stack([r, u, -f, c + d * D]), [0, 0, 0, 1]]).tolist()); sc.camera = co
    def area(dirv, dist, sz, power, col):
        l = bpy.data.lights.new('a', 'AREA'); l.size = sz * R_; l.energy = power * R_ * R_; l.color = col; o = bpy.data.objects.new('a', l); p = c + (r * dirv[0] + u * dirv[1] + d * dirv[2]) * dist * R_; o.location = p.tolist(); o.rotation_euler = Vector((c - p).tolist()).to_track_quat('-Z', 'Y').to_euler(); bpy.context.collection.objects.link(o); o['nofit'] = 1
    area((-.75, .95, .75), 3.2, 1.3, 260 * key, (1, .86, .68)); area((1.2, .55, -.9), 3.0, 1.6, 420, (.50, .74, 1)); area((-1.25, .2, -.95), 3.0, 1.2, 260, (.62, .80, 1)); area((.9, -.35, 1.2), 3.6, 2.6, 46, (.72, .84, 1)); area((.0, 1.5, -.1), 3.0, 1.8, 90, (1, .95, .9))
    w = sc.world; w.use_nodes = True; t = w.node_tree; t.nodes.clear(); tc = t.nodes.new('ShaderNodeTexCoord'); sp = t.nodes.new('ShaderNodeSeparateXYZ'); t.links.new(tc.outputs['Generated'], sp.inputs[0]); mr = t.nodes.new('ShaderNodeValToRGB'); mr.color_ramp.elements[0].position = .30; mr.color_ramp.elements[0].color = (.035, .05, .085, 1); mr.color_ramp.elements[1].position = .85; mr.color_ramp.elements[1].color = (.42, .60, .95, 1)
    ma = t.nodes.new('ShaderNodeMapRange'); ma.inputs[1].default_value = -1; ma.inputs[2].default_value = 1; t.links.new(sp.outputs[2], ma.inputs[0]); t.links.new(ma.outputs[0], mr.inputs[0]); bg = t.nodes.new('ShaderNodeBackground'); bg.inputs[1].default_value = .55; t.links.new(mr.outputs[0], bg.inputs[0]); o = t.nodes.new('ShaderNodeOutputWorld'); t.links.new(bg.outputs[0], o.inputs[0])
    if shadow:
        bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, floor_y)); g_ = bpy.context.active_object; g_.is_shadow_catcher = True; g_['nofit'] = 1
    sc.render.resolution_x, sc.render.resolution_y = size[0] * ss, size[1] * ss; sc.render.filepath = path; bpy.ops.render.render(write_still=True); return path

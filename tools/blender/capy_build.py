"""Builds public/models/capybara/capybara.glb (LOD0 + LOD1, one rig) from the sculpt. Run with the bpy venv:
   PYTHONPATH=<xatlas + scikit-image> python capy_build.py <cache dir> [voxel size]
The bake (capy_bake.py) reads the cache this script leaves behind."""
import sys, os, time, pickle
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
import capy_sculpt as S
import capy_rig as Rg
from capy_glb import Glb

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
CACHE = sys.argv[1]; VOX = float(sys.argv[2]) if len(sys.argv) > 2 else .004
TARGET0, TARGET1 = 9600, 2700
T0 = time.time()
def log(*a): print(f'[{time.time()-T0:6.1f}]', *a, flush=True)


def to_mesh(name, V, F, uv=None):
    import bpy
    me = bpy.data.meshes.new(name); me.vertices.add(len(V)); me.vertices.foreach_set('co', V.astype(np.float32).ravel())
    me.loops.add(len(F) * 3); me.loops.foreach_set('vertex_index', F.astype(np.int32).ravel())
    me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, len(F) * 3, 3, dtype=np.int32))
    if uv is not None:
        l = me.uv_layers.new(name='uv'); l.data.foreach_set('uv', uv.astype(np.float32).ravel())
    me.update(calc_edges=True); me.validate()
    return me


def decimate(V, F, target, weight=None, factor=1.0, uv=None, sym=True):
    import bpy
    me = to_mesh('t', V, F, uv); ob = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(ob)
    m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = target / len(F); m.use_collapse_triangulate = True
    if weight is not None:
        g = ob.vertex_groups.new(name='w'); q = np.round(weight * 20).astype(int)
        for lv in np.unique(q): g.add(np.nonzero(q == lv)[0].tolist(), lv / 20, 'REPLACE')
        m.vertex_group = 'w'; m.vertex_group_factor = factor
    if sym: m.use_symmetry = True; m.symmetry_axis = 'X'
    dg = bpy.context.evaluated_depsgraph_get(); e = ob.evaluated_get(dg).to_mesh(); e.calc_loop_triangles()
    v = np.empty(len(e.vertices) * 3, np.float32); e.vertices.foreach_get('co', v)
    f = np.empty(len(e.loop_triangles) * 3, np.int32); e.loop_triangles.foreach_get('vertices', f)
    ou = None
    if uv is not None:
        li = np.empty(len(e.loop_triangles) * 3, np.int32); e.loop_triangles.foreach_get('loops', li)
        u = np.empty(len(e.loops) * 2, np.float32); e.uv_layers[0].data.foreach_get('uv', u); ou = u.reshape(-1, 2)[li].reshape(-1, 3, 2)
    bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)
    return v.reshape(-1, 3), f.reshape(-1, 3), ou


def project(G, d, V, it=3):
    for _ in range(it):
        n = G.grad(d, V); V = V - n * np.clip(G.sample(d, V), -.01, .01)[:, None]
    return V


def eye_parts(sg, seg=1.0):
    """Eyeball + upper and lower lid as (V, N, F, joint, kind, radial). Lid edges are half circles through the eye corners, so a pure rotation closes them."""
    R = S.frame(S.EYE_DIR); c = S.HEAD + S.EYE; r = S.EYE_R; out = []
    def add(fn, nu, nv, joint, kind, rad=None, flip=False):
        P = np.array([[fn(i / nu, j / nv) for i in range(nu + 1)] for j in range(nv + 1)]).reshape(-1, 3)
        F = []
        for j in range(nv):
            for i in range(nu):
                a = j * (nu + 1) + i; b = a + 1; d = a + nu + 1; e = d + 1
                F += [(a, b, d), (b, e, d)]
        F = np.array(F); W = P @ R
        N = W / np.maximum(np.linalg.norm(W, axis=1, keepdims=True), 1e-9)
        t = np.linalg.norm(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]), axis=1) > 1e-10; F = F[t]
        g = np.cross(W[F[:, 1]] - W[F[:, 0]], W[F[:, 2]] - W[F[:, 0]]); m = (g * N[F].mean(1)).sum(1).mean() < 0
        if m: F = F[:, ::-1]
        V = W + c; ra = np.zeros(len(V)) if rad is None else np.array([[rad(i / nu, j / nv) for i in range(nu + 1)] for j in range(nv + 1)]).ravel()
        if sg < 0: V = V * [-1, 1, 1]; N = N * [-1, 1, 1]; F = F[:, ::-1]
        out.append((V, N, F, joint + ('L' if sg > 0 else 'R'), kind, ra))
    D = np.pi / 180
    def ball(u, v):
        th = 112 * D * v; a = 2 * np.pi * u; bulge = 1 + .05 * np.exp(-(th / .5)**2)
        return np.array([np.sin(th) * np.cos(a), np.sin(th) * np.sin(a), np.cos(th)]) * r * bulge
    add(ball, int(14 * seg), int(7 * seg), 'eye', 2, lambda u, v: v)
    def lid(e0, e1, n, sgn, thick):
        prof = [(e0 + sgn * 1.0, 1.005), (e0 - sgn * 1.5, 1.055), (e0 + sgn * 5, thick)] + [(e0 + (e1 - e0) * k / n, thick + .012 * np.sin(np.pi * k / n)) for k in range(1, n + 1)]
        prof[3:] = [p for p in prof[3:]]
        def f(u, v):
            k = min(int(round(v * (len(prof) - 1))), len(prof) - 1); ph, rr = prof[k]; ph *= D
            la = (u * 2 - 1) * 86 * D; cl = np.cos(la)
            rr = rr if abs(u * 2 - 1) < .99 else 1.02
            return np.array([np.sin(la) * 1.03, cl * np.sin(ph), cl * np.cos(ph)]) * r * rr
        return f, len(prof) - 1
    f, n = lid(40, 150, 4, 1, 1.085); add(f, int(12 * seg), n, 'lidU', 1)
    f, n = lid(-40, -140, 3, -1, 1.075); add(f, int(10 * seg), n, 'lidD', 1)
    return out


def uv_scale_warp(V):
    """Enlarges the head and paws for the UV layout so they get more texels."""
    s = 1 + .55 * Rg.ss(-.10, .06, Rg.neck_s(V)); return S.HEAD + (V - S.HEAD) * s[:, None]


def split_uv(F, uv):
    """Per-corner uv -> unique vertices."""
    key = np.round(np.concatenate([F.reshape(-1, 1), uv.reshape(-1, 2) * 16384], 1)).astype(np.int64)
    k, i, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return k[:, 0], uv.reshape(-1, 2)[i], inv.reshape(-1, 3)


def attributes(V, N, G, parts, kind, rad):
    fl = Rg.flow(V, N, G, parts); L = Rg.fur_length(V, N, G, parts); L = np.where(kind > 0, 0, L)
    a = np.zeros((len(V), 4), np.int8); a[:, :3] = np.round(fl * 127); a[:, 3] = np.round(np.clip(L / .06, 0, 1) * 127)
    b = np.zeros((len(V), 4), np.uint8); b[:, 0] = kind * 127; b[:, 1] = np.round(rad * 255)
    return a, b


def finish(V, N, F, kind, fixed, G, parts):
    """fixed: joint index per vertex or -1."""
    W = Rg.weights(V, G, parts); lock = fixed >= 0; W[lock] = 0; W[lock, fixed[lock]] = 1
    # weld for smoothing across uv seams
    key = np.round(V * 1e5).astype(np.int64); _, i, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    Ws = Rg.smooth_weights(W[i], inv[F], len(i), 5, .5, lock[i], V[i]); W = np.where(lock[:, None], W, Ws[inv])
    return Rg.top4(W)


def main():
    from skimage.measure import marching_cubes
    os.makedirs(CACHE, exist_ok=True)
    G, d, parts = S.build(VOX); log('field', G.n)
    V, F, _, _ = marching_cubes(d, 0.0, spacing=(VOX,) * 3); V = V + G.lo; F = F[:, ::-1] if True else F
    a = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); n = G.grad(d, V[F].mean(1))
    if (a * n).sum(1).mean() < 0: F = F[:, ::-1]
    log('marching cubes', len(F), 'tris, area', round(float(np.linalg.norm(a, axis=1).sum() / 2), 2))
    # keep only the largest piece
    import scipy.sparse as sp
    from scipy.sparse.csgraph import connected_components
    nc, lab = connected_components(sp.csr_matrix((np.ones(len(F) * 2), (F[:, [0, 1]].ravel(), F[:, [1, 2]].ravel())), (len(V), len(V))), directed=False)
    if nc > 1:
        big = np.bincount(lab).argmax(); keep = lab == big; mp = np.cumsum(keep) - 1; F = mp[F[keep[F[:, 0]]]]; V = V[keep]; log('dropped', nc - 1, 'islands')
    # stage 1: uniform reduction, stage 2: weighted so that the face and paws keep detail
    V, F, _ = decimate(V, F, 90000); log('stage 1', len(F))
    V = project(G, d, V)
    h = V - S.HEAD; face = Rg.ss(.0, .20, h[:, 2]) * (np.abs(h[:, 0]) < .24) * Rg.ss(-.30, -.20, h[:, 1])
    eye = np.exp(-(Rg.eye_dist(h) / .055)**2); ears = G.sample(parts['ears'], V) < .012
    paws = np.maximum.reduce([np.exp(-(np.linalg.norm(np.abs(V * [1, 0, 0]) + V * [0, 1, 1] - (S.J[k] + o), axis=1) / .075)**4) for k, o in (('fingL', np.array([0, 0, .0])), ('toeL', np.array([0, .0, .01])))])
    mouth = np.exp(-(np.abs(h[:, 1] - Rg.mouth_y(h[:, 2])) / .02)**2) * Rg.ss(.2, .27, h[:, 2])
    keep = np.clip(np.maximum.reduce([.62 * face, .95 * eye, .55 * ears, .45 * paws, .9 * mouth]), 0, .97)
    # a little relief on flat areas stops the collapse from leaving long thin triangles on the back; it is projected away below
    V = V + G.grad(d, V) * ((.0036 * Rg.vnoise(V, 30, 21) + .0016 * Rg.vnoise(V, 55, 22)) * (1 - np.clip(keep * 1.4, 0, 1)))[:, None]
    V, F, _ = decimate(V, F, TARGET0, 1 - np.maximum(keep * .92, .06), 9e-5); el = np.linalg.norm(V[F[:, 0]] - V[F[:, 1]], axis=1); log('stage 2', len(F), 'edges: median', round(float(np.median(el)), 3), 'max', round(float(el.max()), 3))
    V = project(G, d, V, 4); N = G.grad(d, V, .006)
    kind = np.zeros(len(V), int); fixed = -np.ones(len(V), int); rad = np.zeros(len(V))
    def with_eyes(V, N, F, kind, fixed, rad, seg):
        for sg in (1, -1):
            for v, n, f, jn, kd, ra in eye_parts(sg, seg):
                F = np.concatenate([F, f + len(V)]); V = np.concatenate([V, v]); N = np.concatenate([N, n])
                kind = np.concatenate([kind, np.full(len(v), kd)]); fixed = np.concatenate([fixed, np.full(len(v), Rg.IDX[jn])]); rad = np.concatenate([rad, ra])
        return V, N, F, kind, fixed, rad
    nb = len(V); V, N, F, kind, fixed, rad = with_eyes(V, N, F, kind, fixed, rad, 1.0)
    # ---- UV
    import xatlas
    at = xatlas.Atlas(); at.add_mesh(uv_scale_warp(V).astype(np.float32), F.astype(np.uint32), N.astype(np.float32))
    co = xatlas.ChartOptions(); co.max_cost = 6.0; co.normal_deviation_weight = 1.2; co.roundness_weight = .02; co.straightness_weight = 3.0; co.normal_seam_weight = 1.0; co.max_iterations = 3
    po = xatlas.PackOptions(); po.resolution = 2048; po.padding = 7; po.bilinear = True; po.bruteForce = False; po.create_image = False
    at.generate(co, po); vm, F2, uv = at[0]; log('uv charts', at.chart_count, 'fill', round(at.utilization, 3), at.width, at.height)
    V, N, kind, fixed, rad = V[vm], N[vm], kind[vm], fixed[vm], rad[vm]; F = F2.astype(np.int64)
    w, j = finish(V, N, F, kind, fixed, G, parts); fl, mi = attributes(V, N, G, parts, kind, rad)
    # ---- LOD1 from LOD0, keeping the uv layout (body only; eyes are rebuilt coarser)
    key = np.round(V * 1e5).astype(np.int64); _, wi, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    body = kind[F[:, 0]] == 0; Fb = inv[F[body]]; h = V[wi] - S.HEAD
    k1 = np.clip(np.maximum.reduce([.45 * Rg.ss(.05, .25, h[:, 2]) * (np.abs(h[:, 1]) < .3), .75 * np.exp(-(Rg.eye_dist(h) / .05)**2), .35 * (h[:, 1] > .2)]), 0, .95)
    k1 = np.maximum(k1, .30 * (np.abs(h[:, 2] + .25) < .30) * (h[:, 1] > -.80))            # the back is what the player sees
    v1, f1, u1 = decimate(V[wi], Fb, TARGET1, 1 - np.maximum(k1, .06), 1.6e-3, uv=uv[F[body]].reshape(-1, 2), sym=False)
    vi, uu, f1 = split_uv(f1, u1); v1 = v1[vi]; n1 = G.grad(d, project(G, d, v1.copy()), .010)
    kd1 = np.zeros(len(v1), int); fx1 = -np.ones(len(v1), int); r1 = np.zeros(len(v1))
    e = kind > 0; em = -np.ones(len(V), int); em[e] = np.arange(e.sum()) + len(v1)          # reuse the LOD0 eyes with every second lid row kept: they are tiny
    f1 = np.concatenate([f1, em[F[~body]]]); uu = np.concatenate([uu, uv[e]])
    v1 = np.concatenate([v1, V[e]]); n1 = np.concatenate([n1, N[e]]); kd1 = np.concatenate([kd1, kind[e]]); fx1 = np.concatenate([fx1, fixed[e]]); r1 = np.concatenate([r1, rad[e]])
    w1, j1 = finish(v1, n1, f1, kd1, fx1, G, parts); fl1, mi1 = attributes(v1, n1, G, parts, kd1, r1)
    log('LOD0', len(F), 'tris', len(V), 'verts; LOD1', len(f1), 'tris', len(v1), 'verts')
    g = Glb(); g.skeleton(Rg.JOINTS)
    flipv = lambda u: np.stack([u[:, 0], u[:, 1]], 1)
    g.mesh('body0', V, N, flipv(uv), F, w, j, {'_FLOW': fl, '_MISC': mi}); g.mesh('body1', v1, n1, flipv(uu), f1, w1, j1, {'_FLOW': fl1, '_MISC': mi1})
    out = os.path.join(ROOT, 'public/models/capybara'); os.makedirs(out, exist_ok=True); g.save(os.path.join(out, 'capybara.glb'))
    np.savez(os.path.join(CACHE, 'mesh.npz'), V=V, N=N, F=F, uv=uv, kind=kind, rad=rad, w=w, j=j)
    with open(os.path.join(CACHE, 'field.pkl'), 'wb') as f: pickle.dump((VOX, d, parts), f, protocol=4)
    log('saved', os.path.getsize(os.path.join(out, 'capybara.glb')) // 1024, 'KB')


if __name__ == '__main__': main()

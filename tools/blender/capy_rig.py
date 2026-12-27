"""Joints, skin weights, fur direction, fur length and colour masks as functions of a bind-pose position."""
import numpy as np
from capy_sculpt import J, HEAD, EYE, EYE_DIR, EYE_R, EAR, EAR_UP, EAR_OUT, frame


def mir(v): return np.array([-v[0], v[1], v[2]])


H = lambda *v: HEAD + np.array(v)
JOINTS = [('pelvis', None, J['pelvis']), ('belly', 'pelvis', J['belly']), ('spine', 'pelvis', J['spine']), ('chest', 'spine', J['chest']),
          ('neck', 'chest', J['neck']), ('head', 'neck', J['head']), ('jaw', 'head', H(0, -.095, .16)), ('nose', 'head', H(0, .06, .40))]
for s, m in (('L', lambda v: np.array(v, float)), ('R', lambda v: mir(np.array(v, float)))):
    JOINTS += [('brow' + s, 'head', m(H(.135, .150, .110))), ('cheek' + s, 'head', m(H(.120, -.080, .200))),
               ('eye' + s, 'head', m(HEAD + EYE)), ('lidU' + s, 'head', m(HEAD + EYE)), ('lidD' + s, 'head', m(HEAD + EYE)),
               ('ear' + s, 'head', m(HEAD + EAR)),
               ('clav' + s, 'chest', m(J['clavL'])), ('arm' + s, 'clav' + s, m(J['armL'])), ('fore' + s, 'arm' + s, m(J['foreL'])),
               ('hand' + s, 'fore' + s, m(J['handL'])), ('fing' + s, 'hand' + s, m(J['fingL'])),
               ('thigh' + s, 'pelvis', m(J['thighL'])), ('shin' + s, 'thigh' + s, m(J['shinL'])), ('foot' + s, 'shin' + s, m(J['footL'])), ('toe' + s, 'foot' + s, m(J['toeL']))]
# accessories live in the same skeleton: two scarf tails, pompom/yuzu, ushanka flaps
KNOT = np.array([.105, .845, -.262])
for t, x in (('A', .02), ('B', -.045)):
    for i in range(8):
        JOINTS.append((f'tail{t}{i}', 'chest' if i == 0 else f'tail{t}{i-1}', KNOT + np.array([x, -.09 * i, -.012])))
JOINTS += [('topper', 'head', H(0, .235, -.045)), ('flapL', 'head', H(.205, .02, -.03)), ('flapR', 'head', H(-.205, .02, -.03))]
NAMES = [j[0] for j in JOINTS]; IDX = {n: i for i, n in enumerate(NAMES)}


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


def gauss(p, c, s):
    d = (p - c) / s; return np.exp(-(d**2).sum(1) * .5)


def mouth_y(z):
    """Height of the mouth line in head space along z."""
    return np.interp(z, [.10, .236, .288, .350, .405, .43], [-.085, -.103, -.125, -.142, -.152, -.146])


def neck_s(p):
    return (p[:, 1] - .905) + .38 * (p[:, 2] + .015)


def weights(p, G, parts):
    """p: n x 3 bind positions -> n x len(JOINTS)."""
    n = len(p); W = np.zeros((n, len(JOINTS)), np.float32); x, y, z = p.T; h = p - HEAD
    dt = G.sample(parts['torso'], p)
    ts, tc = ss(.18, .46, y), ss(.42, .72, y); s = neck_s(p); tn, th = ss(-.26, -.07, s), ss(-.085, .075, s)
    pel = 1 - ts; spi = ts * (1 - tc); che = ts * tc * (1 - tn); nec = tn * (1 - th) * ts * tc; hd = th * tn
    tot = pel + spi + che + nec + hd; T = np.stack([pel, spi, che, nec, hd], 1) / tot[:, None]
    rest = np.ones(n, np.float32)
    for sd, sg in (('L', 1), ('R', -1)):
        M = lambda v: np.array([v[0] * sg, v[1], v[2]])
        S, E, Hn, F = [M(J[k]) for k in ('armL', 'foreL', 'handL', 'fingL')]
        da = G.sample(parts['arm' + sd], p)
        m = ss(-.35, 1.0, (dt - da) / .055) * (sg * x > 0) * (1 - hd)
        u = (E - S) / np.linalg.norm(E - S); f = (Hn - E) / np.linalg.norm(Hn - E); g = (F - Hn) / np.linalg.norm(F - Hn)
        b = lambda A, B: (A + B) / np.linalg.norm(A + B)
        w_arm = ss(-.10, .06, (p - S) @ u); w_f = ss(-.055, .055, (p - E) @ b(u, f)); w_h = ss(-.035, .035, (p - Hn) @ b(f, g)); w_g = ss(-.022, .030, (p - F) @ g)
        # a hand is always 100% arm, however close it is to the body
        m = np.maximum(m, ss(.0, .06, dt) * (da < .012))
        for nm, w in (('clav', 1 - w_arm), ('arm', w_arm * (1 - w_f)), ('fore', w_f * (1 - w_h)), ('hand', w_h * (1 - w_g)), ('fing', w_g * w_h)):
            W[:, IDX[nm + sd]] = m * w
        rest -= m
        A, K, Fo, To = [M(J[k]) for k in ('thighL', 'shinL', 'footL', 'toeL')]
        dl = G.sample(parts['leg' + sd], p)
        m = ss(-.45, 1.0, (dt - dl) / .075) * (sg * x > 0) * ss(-.02, .10, z) * (1 - hd) * ss(.60, .45, y)
        m = np.maximum(m, ss(.0, .08, dt) * (dl < .02) * (dl < da))
        m = np.minimum(m, np.maximum(rest, 0))
        u = (K - A) / np.linalg.norm(K - A); f = (Fo - K) / np.linalg.norm(Fo - K); g = (To - Fo) / np.linalg.norm(To - Fo)
        w_k = ss(-.075, .075, (p - K) @ b(u, f)); w_h = ss(-.035, .040, (p - Fo) @ b(f, g)); w_g = ss(-.02, .035, (p - To) @ g)
        for nm, w in (('thigh', 1 - w_k), ('shin', w_k * (1 - w_h)), ('foot', w_h * (1 - w_g)), ('toe', w_h * w_g)):
            W[:, IDX[nm + sd]] = m * w
        rest -= m
    rest = np.clip(rest, 0, 1)
    be = .62 * np.exp(-((x / .24)**2 + ((y - .33) / .17)**2) * .9) * ss(.02, .30, z) * rest
    for i, nm in enumerate(('pelvis', 'spine', 'chest', 'neck', 'head')):
        W[:, IDX[nm]] = T[:, i] * (rest - be)
    W[:, IDX['belly']] = be
    # face
    hw = W[:, IDX['head']].copy()
    hx, hy, hz = h.T; front = ss(.17, .27, hz)
    soft = .045 * (1 - front) + .0045
    jaw = ss(-soft, soft, mouth_y(hz) - hy) * ss(.06, .24, hz) * ss(-.30, -.20, -np.abs(hx) - .0)
    face = {'jaw': jaw, 'nose': .75 * gauss(h, np.array([0, .055, .45]), np.array([.10, .055, .055])) * (1 - jaw)}
    ear = np.zeros(n)
    for sd, sg in (('L', 1), ('R', -1)):
        M = lambda v: np.array([v[0] * sg, v[1], v[2]])
        e = ss(-.012, .022, (h - M(EAR)) @ M(EAR_UP)) * (G.sample(parts['ears'], p) < .012) * (sg * hx > 0) * (np.linalg.norm(h - M(EAR), axis=1) < .16)
        face['ear' + sd] = e; ear += e
        face['brow' + sd] = .85 * gauss(h, M((.138, .158, .118)), np.array([.045, .030, .055])) * (sg * hx > 0)
        face['cheek' + sd] = .80 * gauss(h, M((.128, -.070, .215)), np.array([.055, .055, .070])) * (sg * hx > 0) * (1 - .6 * jaw)
    tot = np.zeros(n)
    for k in face:
        if not k.startswith('ear'): face[k] = face[k] * (1 - np.clip(ear, 0, 1))
        tot += face[k]
    k2 = 1 / np.maximum(tot, 1)
    for k, v in face.items(): W[:, IDX[k]] = hw * v * k2
    W[:, IDX['head']] = hw * (1 - np.minimum(tot, 1))
    return W


def smooth_weights(W, F, n, it=6, lam=.5, lock=None, P=None):
    import scipy.sparse as sp
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]); e = np.concatenate([e, e[:, ::-1]])
    A = sp.csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)); A.data[:] = 1
    if P is not None:                                          # long edges must not carry weights across the body
        c = A.tocoo(); c.data = np.exp(-(((P[c.row] - P[c.col])**2).sum(1)) / .030**2) + 1e-6; A = c.tocsr()
    A = sp.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), .5 if P is not None else 1)) @ A
    for _ in range(it):
        N = W + lam * (A @ W - W * np.asarray(A.sum(1)).reshape(-1, 1)); W = N if lock is None else np.where(lock[:, None], W, N)
    return W


def top4(W):
    o = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, o, 1); w[w < .01] = 0; w /= w.sum(1, keepdims=True)
    return w.astype(np.float32), np.where(w > 0, o, 0)


def part_mix(p, G, parts, k=.022):
    ks = ('head', 'ears', 'torso', 'armL', 'armR', 'legL', 'legR')
    e = np.stack([np.exp(-np.maximum(G.sample(parts[q], p), 0) / k) for q in ks], 1)
    # deep inside another part means we belong to the smaller one
    return dict(zip(ks, (e / np.maximum(e.sum(1, keepdims=True), 1e-9)).T))


def vnoise(p, f, seed=0):
    """Cheap smooth value noise in 3D, -1..1."""
    r = np.random.default_rng(seed).random((32, 32, 32)).astype(np.float32) * 2 - 1
    from scipy.ndimage import map_coordinates
    return map_coordinates(r, (p * f + 7.3).T % 31.999, order=1, mode='grid-wrap', prefilter=False)


def flow(p, nrm, G, parts, swirl=.30):
    """Unit fur direction in the tangent plane: nose -> back of the head -> rump, down the limbs."""
    m = part_mix(p, G, parts, .035); h = p - HEAD; f = np.zeros_like(p)
    c = h - np.array([0, .10, .50]); hd = c / np.linalg.norm(c, axis=1, keepdims=True)
    hd = hd * np.array([1.0, 1.1, 1.0]) + np.array([0, -.35, -.35]) * ss(.25, -.10, h[:, 2])[:, None]
    f += m['head'][:, None] * hd
    td = np.stack([p[:, 0] * .25, -np.ones(len(p)), -.10 - .1 * p[:, 2]], 1)
    f += m['torso'][:, None] * td
    f += m['ears'][:, None] * EAR_UP * np.stack([np.sign(p[:, 0]), np.ones(len(p)), np.ones(len(p))], 1)
    for s, sg in (('L', 1), ('R', -1)):
        M = lambda v: np.array([v[0] * sg, v[1], v[2]])
        for part, ks in (('arm', ('armL', 'foreL', 'handL', 'fingL')), ('leg', ('thighL', 'shinL', 'footL', 'toeL'))):
            a, b, c2, d = [M(J[k]) for k in ks]
            u, v, w = [(q / np.linalg.norm(q)) for q in (b - a, c2 - b, d - c2)]
            t1 = ss(-.08, .08, (p - b) @ v)[:, None]; t2 = ss(-.04, .04, (p - c2) @ w)[:, None]
            dr = u * (1 - t1) + v * t1; dr = dr * (1 - t2) + w * t2 + np.array([0, -.30, 0])
            f += m[part + s][:, None] * dr
    if swirl:
        for i in range(3): f[:, i] += swirl * (vnoise(p, 9, 10 + i) + .6 * vnoise(p, 26, 20 + i))
    f -= nrm * (f * nrm).sum(1, keepdims=True)
    return f / np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-6)


def eye_dist(h):
    q = np.stack([np.abs(h[:, 0]), h[:, 1], h[:, 2]], 1) - EYE; R = frame(EYE_DIR); l = q @ R.T
    return np.sqrt((l[:, 0] / 1.35)**2 + l[:, 1]**2 + (l[:, 2] * .55)**2)


def fur_length(p, nrm, G, parts):
    """Shell fur length in metres."""
    m = part_mix(p, G, parts, .02); h = p - HEAD; hx, hy, hz = h.T
    head = np.interp(hz, [-.22, -.05, .06, .16, .28, .38, .44], [.036, .030, .022, .016, .010, .0055, .003])
    low = ss(.06, -.10, hy)                                    # cheeks and jowls are shaggier than the bridge
    head = head * (1 + .75 * low * ss(.34, .10, hz))
    L = m['head'] * head + m['torso'] * (.042 + .006 * ss(0, -.3, p[:, 2])) + m['ears'] * .0075
    for s, sg in (('L', 1), ('R', -1)):
        M = lambda v: np.array([v[0] * sg, v[1], v[2]])
        dh = np.linalg.norm(p - M(J['handL']), axis=1); t = ss(.02, .30, (M(J['handL']) - p) @ ((M(J['handL']) - M(J['foreL'])) / .27))
        L += m['arm' + s] * (.0055 + .027 * t)
        t = ss(-.02, .30, (M(J['footL']) - p) @ ((M(J['footL']) - M(J['shinL'])) / .26))
        L += m['leg' + s] * (.004 + .032 * t)
    e = eye_dist(h); L *= ss(EYE_R * .75, EYE_R * 2.1, e) * .9 + .1
    L *= 1 - .9 * (np.abs(G.sample(parts['claws'], p)) < .006)
    # lips, nostrils, soles: bare
    L *= 1 - ss(.40, .455, hz) * .85
    return L


def masks(p, nrm, G, parts, ao):
    """Colour regions 0..1: belly, snout, dark (skin/ears/paws), gloss."""
    m = part_mix(p, G, parts, .02); h = p - HEAD; hx, hy, hz = h.T; x, y, z = p.T; n1 = vnoise(p, 14, 3) * .5 + vnoise(p, 40, 4) * .25
    ax = np.abs(hx)
    belly = m['torso'] * ss(.30, .75, nrm[:, 2] - .25 * np.abs(nrm[:, 0]) + .10 * n1) * ss(.26, .14, np.abs(x) + .03 * n1) * ss(.90, .78, y)
    belly = np.maximum(belly, m['head'] * ss(-.03, -.17, hy + .02 * n1) * ss(.36, .22, hz) * .85)                 # throat and lower cheeks
    for s in 'LR': belly = np.maximum(belly, .55 * (m['arm' + s] + m['leg' + s]) * ss(.0, -.8, nrm[:, 1]))
    snout = m['head'] * np.clip(ss(.20, .40, hz + .03 * n1) * (.75 + .25 * ss(-.05, .08, hy)) + .75 * ss(.02, .30, hz + .02 * n1) * ss(.10, .16, hy) * ss(.12, .05, ax), 0, 1)
    lip = m['head'] * ss(-.055, -.12, hy) * ss(.33, .40, hz) * .35                                               # paler lips
    snout = np.clip(snout - lip, 0, 1)
    dark = np.zeros(len(p))
    ein = (G.sample(parts['ears'], p) < .010) * (hy > .16); out = (h * np.stack([np.sign(hx), np.ones(len(p)), np.ones(len(p))], 1) - EAR) @ EAR_UP
    dark = np.maximum(dark, ein * (.45 + .45 * ss(.03, .09, out)))
    for s, sg in (('L', 1), ('R', -1)):
        M = lambda v: np.array([v[0] * sg, v[1], v[2]])
        f = (M(J['fingL']) - M(J['handL'])); f /= np.linalg.norm(f)
        dark = np.maximum(dark, m['arm' + s] * ss(-.17, .02, (p - M(J['handL'])) @ f + .02 * n1) * .9)
        f = (M(J['footL']) - M(J['shinL'])); f /= np.linalg.norm(f); g = (M(J['toeL']) - M(J['footL'])); g /= np.linalg.norm(g)
        dark = np.maximum(dark, m['leg' + s] * np.maximum(ss(-.10, .01, (p - M(J['footL'])) @ f + .02 * n1), ss(-.03, .03, (p - M(J['footL'])) @ g)) * .9)
    e = eye_dist(h); dark = np.maximum(dark, .90 * ss(EYE_R * 1.22, EYE_R * .92, e))
    # nostrils and the bare strip around them, mouth line
    q = np.stack([ax, hy, hz], 1); no = np.linalg.norm((q - np.array([.078, .064, .455])) / np.array([.040, .030, .05]), axis=1)
    dark = np.maximum(dark, m['head'] * ss(1.25, .75, no)); 
    phil = m['head'] * ss(.012, .003, ax) * ss(.40, .43, hz) * .6; dark = np.maximum(dark, phil)
    mo = np.abs(hy - mouth_y(hz)); dark = np.maximum(dark, m['head'] * ss(.010, .003, mo) * ss(.235, .27, hz) * .85)
    cl = G.sample(parts['claws'], p) < .003; dark = np.where(cl, 1, dark)
    gloss = np.clip(m['head'] * ss(1.15, .8, no) * .8 + cl * .7 + .35 * m['head'] * ss(.435, .455, hz) + .6 * ss(EYE_R * 1.3, EYE_R * 1.02, e), 0, 1)
    return np.stack([np.clip(belly, 0, 1) * (1 - snout), snout, np.clip(dark, 0, 1)], 1), gloss


def marks(p, nrm, G, parts):
    """Unique marks: R grey age (Olga), G bandit mask (Pepper), B freckles (Pipa)."""
    h = p - HEAD; hx, hy, hz = h.T; ax = np.abs(hx); hd = part_mix(p, G, parts, .02)['head']; n1 = vnoise(p, 30, 5) * .5 + vnoise(p, 70, 6) * .4
    q = np.stack([ax, hy, hz], 1)
    brow = np.exp(-(((q - np.array([.128, .175, .125])) / np.array([.034, .020, .042]))**2).sum(1) * 1.1)
    grey = np.maximum(ss(.27, .41, hz + .03 * n1) * ss(.10, -.02, hy + .03 * n1), brow * 1.1)
    grey = np.maximum(grey, .75 * ss(.02, -.12, hy) * ss(.05, .30, hz)) * hd
    e = np.sqrt(((ax - .150) / .075)**2 + ((hy - .105 + (hz - .13) * .35) / .050)**2 + ((hz - .10) / .150)**2)
    mask = np.maximum(ss(1.25, .85, e + .15 * n1), ss(.16, .24, hz) * ss(.085, .13, hy)) * hd
    rng = np.random.default_rng(12); fr = np.zeros(len(p))
    for i in range(46):
        s = rng.choice([-1, 1]); c = np.array([s * rng.uniform(.01, .118), 0, rng.uniform(.17, .335)]); r = rng.uniform(.0038, .0072)
        d = np.sqrt((hx - c[0])**2 + (hz - c[2])**2)
        fr = np.maximum(fr, ss(r * 1.35, r * .7, d) * (hy > .05))
    return np.stack([np.clip(grey, 0, 1), np.clip(mask, 0, 1), fr * hd], 1)

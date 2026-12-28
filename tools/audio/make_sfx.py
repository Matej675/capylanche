"""Builds every sound effect, loop, voice and reverb impulse into WORK/out/{ui,race}/NAME.IDX.ogg (then pack.py).
Usage: make_sfx.py [name ...]   without names: everything."""
import sys, os, glob, zlib, traceback
from orch import *
import dsp

OUT = WORK + '/out/'
FSD = WORK + '/fs/'
USED = set()
R = {}          # name -> (bank, kind, fn)

def F(i, a=0, b=None, ch='mono'): USED.add(str(i)); return read(f'{FSD}{i}.ogg', a, b, ch)
def sfx(name, n=1, cls='std', bank=None, q=3):
    def w(f): R[name] = (bank or ('ui' if cls == 'ui' or name.startswith(('vo_', 'vs_')) else 'race'), 'one', f, n, cls, q); return f
    return w
def lp(name, lev=-20, q=3):
    def w(f): R['lp_' + name] = ('race', 'loop', f, 1, lev, q); return f
    return w
CLS = {'std': (-13, -1.5), 'big': (-8.5, -1.2), 'ui': (-15, -2), 'voice': (-13, -1.5), 'soft': (-17, -2)}

def u(a, b): return float(dsp.rng.uniform(a, b))
def pick(l, i): return l[i % len(l)]
def events(x, thr=-24, gap=.06, lo=.04, hi=1.5, hpf=0, pre=.008, post=.03):
    """Cuts a recording into its separate events, strongest first."""
    y = eq(x, ('hp', hpf)) if hpf else x
    e = follow(y, .002, .03); on = e > e.max() * db(thr); idx = np.flatnonzero(np.diff(np.concatenate([[0], on.astype(int), [0]])))
    seg = [[a, b] for a, b in zip(idx[::2], idx[1::2])]; m = []
    for s in seg:
        if m and s[0] - m[-1][1] < gap * SR: m[-1][1] = s[1]
        else: m.append(list(s))
    m = [s for s in m if lo * SR < s[1] - s[0]]
    r = [x[max(0, s[0] - n_(pre)): min(s[1] + n_(post), s[0] + n_(hi))] for s in m]
    return sorted(r, key=lambda k: -peak(k))
_ev = {}
def EV(i, a=0, b=None, **k):
    key = (i, a, b, tuple(k.items()))
    if key not in _ev: _ev[key] = events(F(i, a, b), **k)
    USED.add(str(i)); return _ev[key]
def nt(inst, note, dur, v=.8, **k): return I(inst).note(midi(note) if isinstance(note, str) else note, dur, v, **k)
def mn(*a, **k): return mono(nt(*a, **k))
def hit(inst, v=.8, dur=.5, p=0): return mono(I(inst).note(p, dur, v))
def sub(dur, f1=110, f2=36, t=.12, dec=None):
    """Falling low thump."""
    n = n_(dur); tt = np.arange(n) / SR; return np.sin(2 * np.pi * np.cumsum(f2 + (f1 - f2) * np.exp(-tt / t)) / SR) * decay(n, dec or dur * .9, .002)
def whoosh(dur, f0_, f1_, f2_, pk=.45, q=1.1, col=-2, a=2.0):
    """Air movement: noise through a moving band, with flutter."""
    n = n_(dur); x = colored(dur, col); t = np.linspace(0, 1, n)
    f = np.interp(t, [0, pk, 1], [f0_, f1_, f2_]); e = np.where(t < pk, (t / pk) ** a, (1 - (t - pk) / (1 - pk)) ** a)
    return norm(sweep(x, f, q, 'bp') * e * (1 + .25 * slow(n, 14, -1, 1)), -1)
def sparkle(notes, step=.05, inst='glock', v=.6, dur=.7, spread=0.0): return mix([(nt(inst, k, dur, v * u(.85, 1)), i * step + u(0, .006), 0, u(-spread, spread)) for i, k in enumerate(notes)])
def fit(x, n, xf=1.0):
    """A recording as a seamless loop of exactly n samples."""
    if len(x) >= n + n_(xf): return loopify(x[: n + n_(xf)], xf)
    g = grains(x, n / SR + 1e-6, 5, (.6, min(1.6, len(x) / SR * .8)), (.97, 1.03), (-2, 0), ch=x.ndim); return g[:n]
_eq, LOOP, INSIDE = eq, False, False
def eq(x, *c):
    """While a loop is being built every filter runs around the loop, so that it leaves no step at the edge."""
    return circ(lambda y: _eq(y, *c), x) if LOOP and not INSIDE and len(x) > 2 * SR else _eq(x, *c)
def circ(f, x):
    global INSIDE
    was, INSIDE, n = INSIDE, True, len(x)
    try: return f(np.concatenate([x, x, x]))[n:2 * n]
    finally: INSIDE = was
def texture(srcs, dur, rate=9, gl=(.25, .6), pitch=(.94, 1.06), ch=1, gain=(-4, 0)):
    """Seamless bed: overlapping slices from the loud parts of recordings, wrapped round the loop end."""
    parts = []
    for s, w in srcs:
        s = eq(s, ('hp', 50)); e = follow(s, .03, .15); keep = e > np.percentile(e, 45); s = s[keep] if keep.sum() > SR else s
        s = shape(s, 1 / np.maximum(follow(s, .08, .25), rms(s) * .3)); parts.append(grains(s, dur, rate, gl, pitch, gain, ch) * db(w) / 1)
    m = max(len(p) for p in parts); return circ(lambda y: flatten(y, .35, .8), sum(parts))
def ring(x, fs, q=60, g=1.0): return sum(eq(x, ('bp', f, q)) for f in fs) * g
def tail(x, t=.5, wet=-14, bright=5000): return conv(x, ir_room(t, .008, bright), wet)
def snowp(i, g=1): return pick(EV(613849, thr=-20, lo=.1, hi=.45), i)

# ================================================================== loops
@lp('snow')
def _(i):
    x = texture([(F(394003, .5, 17), 0), (F(588618, 0, 5.5), -4), (F(450847), -3)], 5.0)
    return circ(lambda y: eq(y, ('hp', 90), ('ls', 220, 3), ('pk', 2800, .8, -2), ('lp', 13000)), x) + eq(circ(lambda y: eq(y, ('lp', 170)), colored(5, -5)), ('hp', 40)) * .5 * slow(n_(5), 5, .5, 1, True)
@lp('powder')
def _(i):
    x = texture([(F(450847), 0), (F(567839, 20, 60), -4), (F(775012, 0, 14), -8)], 5.0, gl=(.35, .8), pitch=(.6, .8))
    return circ(lambda y: eq(y, ('hp', 70), ('ls', 250, 2), ('lp', 6500), ('pk', 1200, .7, 2)), x)
@lp('ice')
def _(i):
    x = texture([(F(593623), 0), (F(655958, 0, 4.3), -4), (F(450718, 5, 19), -2)], 5.0)
    y = circ(lambda y: eq(y, ('hp', 260), ('pk', 5200, .8, 3)), x)
    r = circ(lambda y: ring(y, (2130, 3390, 4870), 45), x); r *= slow(len(r), 3, .3, 1, True)
    return y + norm(r, -1) * peak(y) * .16
@lp('rock')
def _(i):
    x = texture([(F(738784), 0), (F(383794, 1, 14), -7), (F(802692), -3)], 5.0, gl=(.15, .5), pitch=(.85, 1.1))
    k = grains(F(179365, 0, 14), 5, 7, (.05, .16), (.7, 1.1), (-10, 0))
    return circ(lambda y: eq(y, ('hp', 80), ('pk', 380, .8, 3), ('hs', 7000, -4)), x + k / max(rms(k), 1e-6) * rms(x) * .35)
@lp('wood')
def _(i):
    x = texture([(F(653110, 2, 34), -3), (F(480042, 3, 40), 0)], 4.8, rate=7, gl=(.3, .7))
    pl = [pick(EV(480042, 3, 40, thr=-14, lo=.03, hi=.16), k) for k in range(8)]; n = n_(4.8); y = np.zeros(n)
    for k in range(24):   # planks passing under the runners
        p = int((k + u(-.12, .12)) * n / 24) % n; h = fade(norm(pl[k % 8], -3), .002, .05); idx = (p + np.arange(len(h))) % n; y[idx] += h * u(.5, 1)
    return circ(lambda y: eq(y, ('hp', 70), ('pk', 240, 1, 3), ('lp', 9000)), norm(x, -8) + y * .55)
@lp('rail')
def _(i):
    x = texture([(F(435711), 0), (F(438768, 5, 45), -2), (F(538758), -4)], 4.8, gl=(.4, .9))
    r = circ(lambda y: ring(y, (742, 1490, 2310, 3170), 50), x); y = norm(x, -4) + norm(r, -1) * .22 * slow(len(r), 4, .4, 1, True)
    return circ(lambda y: eq(y, ('hp', 80), ('pk', 1900, 1, 3)), y)
@lp('grind')
def _(i):
    x = texture([(F(196403, 1.5, 8), 0), (F(196403, 10.5, 15), 0), (F(383794, 3, 12), -9)], 4.8)
    r = circ(lambda y: ring(y, (415, 833, 1660, 2490, 4100), 70), x)
    return circ(lambda y: eq(y, ('hp', 150), ('hs', 5000, 2)), norm(x, -4) + norm(r, -1) * .4 * slow(len(r), 5, .5, 1, True))
@lp('sledClassic')
def _(i):
    x = grains(F(873248), 4.8, 9, (.04, .12), (.5, .8), (-10, 0)); c = grains(F(589866), 4.8, 6, (.05, .14), (.6, .9), (-10, 0))
    return circ(lambda y: eq(y, ('hp', 120), ('pk', 420, 1.2, 5), ('lp', 4200)), x + norm(c, -1) * peak(x) * .8)
@lp('sledBob')
def _(i):
    x = colored(4.8, -3); y = circ(lambda y: ring(y, (92, 184, 277), 9) + ring(y, (610, 1230), 14) * .25, x)
    return y * slow(len(y), 6, .55, 1, True)
@lp('sledRing')
def _(i):
    n = n_(4.8); x = circ(lambda y: eq(y, ('lp', 420), ('hp', 60)), colored(4.8, -3)); t = np.arange(n) / SR
    f = .5 + .5 * np.sin(2 * np.pi * (80 / 4.8) * t + 2 * np.sin(2 * np.pi * t * 5 / 4.8)); y = norm(x * (.35 + f ** 3), -2)
    s = grains(F(468444), 4.8, .9, (.08, .16), (.28, .4), (-6, 0)); return y + norm(eq(s, ('lp', 1500)), -22)
@lp('sledSkeleton')
def _(i):
    x = texture([(F(593623), 0)], 4.8); y = circ(lambda y: ring(y, (1810, 2870, 4310, 6070), 30) + eq(y, ('hp', 4000)) * .12, x)
    return y * slow(len(y), 5, .5, 1, True)
@lp('sledLog')
def _(i):
    x = texture([(F(480042, 3, 40), 0), (F(653110, 2, 34), 0)], 4.8, gl=(.3, .7), pitch=(.5, .65))
    return circ(lambda y: eq(y, ('hp', 45), ('lp', 900), ('pk', 130, 1, 4)), x)
@lp('sledTub')
def _(i):
    x = grains(F(577880), 4.8, 8, (.3, .7), (1.0, 1.5), (-6, 0)); b = grains(F(181907), 4.8, 3, (.05, .12), (.5, .9), (-12, -2)); w = texture([(F(480042, 3, 40), 0)], 4.8, pitch=(.6, .8))
    n = len(x); sl = .4 + .6 * (.5 + .5 * np.sin(2 * np.pi * np.arange(n) / n * 6)) ** 2
    return circ(lambda y: eq(y, ('hp', 70), ('pk', 600, .8, 5), ('lp', 5500)), norm(x, -3) * sl + norm(b, -6) * sl + norm(eq(w, ('lp', 1200)), -12))
@lp('wind')
def _(i):
    x = loopify(F(521820, 2, 13, 'stereo'), 2.5); n = len(x); g = fit(F(877968, 5, 16, 'stereo'), n, 2)
    x = circ(lambda y: flatten(y, .8, .6), x[:n]); return circ(lambda y: eq(y, ('hp', 110), ('pk', 700, .7, 3)), norm(x, -3) + norm(g[:n], -13))
@lp('drift')
def _(i):
    x = texture([(F(593623), 0), (F(394003, .5, 17), -2), (F(450718, 5, 19), -5)], 4.0, rate=14, gl=(.12, .3), pitch=(1.1, 1.4))
    return circ(lambda y: eq(y, ('hp', 420), ('pk', 2600, .8, 4)), x)
@lp('brake')
def _(i):   # feet dug into the snow: low, coarse and juddering, nothing like the hiss of a drift
    x = texture([(F(593623), 0), (F(480042, 3, 40), -3)], 3.0, rate=16, gl=(.10, .24), pitch=(.42, .62)); n = len(x)
    c = grains(F(589866), 3.0, 22, (.03, .09), (.45, .75), (-9, 0)); j = .62 + .38 * np.sin(2 * np.pi * 54 * np.arange(n) / n + 1.4 * np.sin(2 * np.pi * 5 * np.arange(n) / n))
    return circ(lambda y: eq(sat(y, 5), ('hp', 85), ('pk', 310, .9, 5), ('pk', 1500, .8, 2), ('lp', 5200)), norm(x, -3) * j + norm(c, -1) * peak(x) * .5)
@lp('charge')
def _(i):
    n = n_(4); t = np.arange(n) / SR; y = np.zeros((n, 2))
    for k, note in enumerate(['D5', 'A5', 'D6', 'F#6']):
        g = loopify(st(nt('glass', note, 5, .8))[n_(.5):n_(4.5) + n_(.5)], .5)[:n]; 
        y += norm(g, -8) * (.6 + .4 * np.sin(2 * np.pi * (4 + 2 * k) * t / 4 + k))[:, None] * (1, .9, .6, .4)[k]
    s = grains(F(264420), 4, 26, (.02, .06), (1.6, 2.4), (-16, -4), ch=2); return mono(circ(lambda y: eq(y, ('hp', 350)), y + eq(norm(s, -10), ('hp', 3000)))) 
@lp('boost')
def _(i):
    x = texture([(F(563138), 0), (F(490166, 2, 10), -3), (F(387924, 1, 19), -4)], 4.0); w = circ(lambda y: eq(y, ('bp', 1700, .6)), colored(4, -2))
    return circ(lambda y: eq(sat(y, 5), ('hp', 60), ('ls', 160, 3)), norm(x, -4) + norm(w, -14))
@lp('boosters', -17)
def _(i):
    x = loopify(F(237974, .3, 7), 1.2); m = len(x); f = pad(texture([(F(563138), 0), (F(387924, 1, 19), 0)], m / SR + .01), m)
    return circ(lambda y: eq(sat(y, 7), ('hp', 38), ('pk', 2600, .7, 4), ('hs', 5000, 3)), norm(x, -3) + norm(f, -7))
@lp('rocketFly', -17)
def _(i):
    x = texture([(F(237974, .3, 7), 0), (F(739475, 5.9, 7.6), -3)], 3.0, pitch=(1.3, 1.6), gl=(.2, .5)); n = len(x)
    w = circ(lambda y: ring(y, (880, 1320, 1765), 26), colored(3, -1)); return circ(lambda y: eq(sat(y, 6), ('hp', 120), ('pk', 3200, .8, 4)), norm(x, -3) + norm(w, -9))
@lp('harpoonReel')
def _(i):
    x = loopify(F(507099, 1, 6), .8); c = grains(F(95564, 5.6, 7.4), len(x) / SR, 10, (.1, .3), (.8, 1), (-6, 0)); return circ(lambda y: eq(y, ('hp', 200), ('pk', 2200, 1, 3)), norm(x, -5) + norm(pad(c, len(x)), -7))
@lp('steam')
def _(i):
    x = circ(lambda y: flatten(y, .5), loopify(F(365071, 1.2, 7), 1.2)); b = fit(F(370217, 1, 8), len(x), .8); return circ(lambda y: eq(y, ('hp', 200), ('hs', 6000, -5)), norm(x, -8) + norm(b, -8))
@lp('shieldHum')
def _(i):
    n = n_(4); t = np.arange(n) / SR; y = np.zeros(n)
    for k, note in enumerate(['A3', 'D4', 'F#4', 'A4', 'E5']):
        f = round(hz(midi(note)) * 4) / 4; y += (np.sin(2 * np.pi * f * t) + .35 * np.sin(4 * np.pi * f * t + 1) + .5 * np.sin(2 * np.pi * (f + .5) * t)) * (.6 + .4 * np.sin(2 * np.pi * (k + 2) * t / 4 + k)) * .8 ** k
    s = mono(fit(st(nt('glass', 'A5', 5.2, .8))[n_(.6):], n, .5)); return norm(y, -4) + norm(s, -14) + norm(circ(lambda y: eq(y, ('bp', 2400, 2)), colored(4, -2)), -26)
@lp('rescueWinch')
def _(i):
    x = loopify(F(187681, .2, 4.6), .4); c = grains(F(376195), len(x) / SR, 11, (.04, .09), (.7, .9), (-5, 0)); return circ(lambda y: eq(y, ('hp', 90), ('lp', 7000)), norm(x, -5) + norm(pad(c, len(x)), -6))
@lp('groomer', -18)
def _(i):   # a big lazy diesel: uneven firing strokes through the exhaust, clatter of the injectors, links of the crawler track
    n = n_(4.0); t = np.arange(n) / SR; x = np.zeros(n); k = np.zeros(n); fire = 4 * 62; amp = (1, .72, .9, .66, .95, .78)
    for q in range(fire):
        a = int((q + .10 * math.sin(q * 2.4)) * n / fire) % n; g = amp[q % 6] * u(.86, 1.1); m = min(n_(.05), n); e = np.exp(-np.arange(m) / SR / .011) * np.sin(2 * np.pi * 92 * np.arange(m) / SR + .5) * g; c = np.exp(-np.arange(n_(.006)) / SR / .0014) * white(.006) * g
        x[(a + np.arange(m)) % n] += e; k[(a + 90 + np.arange(len(c))) % n] += c
    r = circ(lambda y: eq(sat(y, 7), ('hp', 40), ('pk', 118, 1.1, 5), ('pk', 410, 1.4, 5), ('pk', 980, 1.2, 3), ('lp', 2600)), norm(x, -3)); r = r * (1 + .10 * np.sin(2 * np.pi * 2 * t / 4 * 3))
    clat = circ(lambda y: eq(y, ('hp', 1500), ('pk', 3100, 1.5, 6), ('lp', 7500)), norm(k, -3)); links = grains(F(376195), 4.0, 9, (.05, .12), (.45, .7), (-8, 0)); snow_ = texture([(F(593623), 0), (F(480042, 3, 40), -2)], 4.0, rate=8, gl=(.3, .7), pitch=(.4, .55))
    return circ(lambda y: eq(y, ('hp', 38), ('lp', 7800)), norm(r, -3) + norm(clat, -19) + norm(eq(links[:n], ('hp', 250)), -13) + norm(snow_[:n], -11))
@lp('avalanche', -15, 3)
def _(i):
    D = 9.0; a = fit(F(438683, 3, 14, 'stereo'), n_(D), 2); b = texture([(F(810962, 1, 9), 0), (F(810962, 13, 18), 0), (F(162674, .5, 4), -4)], D, rate=8, gl=(.5, 1.4), pitch=(.55, .9), ch=2)
    l = loopify(F(184313, 2, 2 + D + 2), 2)[:n_(D)]; h = texture([(F(457528), 0), (F(167076), 0)], D, rate=12, gl=(.3, .8), pitch=(.6, 1), ch=2)
    x = norm(a, -5) + norm(b, -4) + st(norm(l, -4)) + norm(eq(h, ('hp', 900)), -13)
    return circ(lambda y: comp(eq(sat(y, 5), ('hp', 28), ('ls', 90, 3), ('pk', 320, .7, -2)), -16, 2.5, .02, .3), x)
@lp('crowd', -20, 3)
def _(i):
    a = loopify(F(397435, 3, 14, 'stereo'), 2.5); n = len(a); b = fit(F(264377, 1, 12, 'stereo'), n, 2.5)
    g = grains(F(583078, 5, 40), n / SR, 7, (.12, .4), (.55, .85), (-12, 0), ch=2); return circ(lambda y: eq(y, ('hp', 150), ('hs', 7000, -3)), norm(a, -4) + norm(b, -8) + norm(eq(g, ('hp', 400)), -11))
@lp('startWind', -22)
def _(i):
    x = loopify(F(521820, 20, 31, 'stereo'), 2.5); n = len(x); fl = np.zeros((n, 2))
    for k in range(46):   # flags snapping in the wind
        d = u(.03, .09); b = fade(whoosh(d, 500, u(900, 1800), 400, .25), .002, .02) * u(.2, 1); p = int(u(0, n)); pan = u(-.8, .8); idx = (p + np.arange(len(b))) % n; fl[idx] += panned(b, pan)
    return norm(x, -3) + norm(fl, -13)
@lp('cave', -24)
def _(i):
    a = loopify(F(177958, 2, 16, 'stereo'), 1.5); b = fit(F(553080, 2, 18, 'stereo'), len(a), 2); return circ(lambda y: eq(y, ('hp', 50)), norm(a, -5) + norm(eq(b, ('lp', 900)), -9))
@lp('mine', -24)
def _(i):
    a = loopify(F(476318, 2, 15, 'stereo'), 2); n = len(a); c = grains(F(861827) if os.path.exists(FSD + '861827.ogg') else F(873248), n / SR, .5, (.3, .7), (.4, .6), (-10, 0), ch=2)
    return circ(lambda y: eq(y, ('hp', 45), ('lp', 7000)), norm(a, -5) + norm(c, -15) + norm(circ(lambda y: eq(y, ('lp', 200)), colored(n / SR + .01, -5, 2)[:n]), -14))
@lp('forest', -24)
def _(i):
    x = circ(lambda y: eq(y, ('hp', 250), ('lp', 3800), ('pk', 900, .6, 3)), colored(9, -4, 2)); x = x * slow(len(x), .7, .35, 1, True)[:, None]
    s = fit(F(116136, 20, 31, 'stereo'), len(x), 1.5); return norm(x, -6) + norm(eq(s, ('hp', 200)), -10)
@lp('village', -23)
def _(i):
    a = loopify(F(517468, 3, 17, 'stereo'), 2); n = len(a); b = fit(F(264377, 1, 12, 'stereo'), n, 2)
    return circ(lambda y: eq(y, ('hp', 160)), norm(eq(a, ('hp', 500)), -5) + norm(eq(b, ('lp', 1600)), -14))
@lp('hotSpring', -21)
def _(i):
    a = loopify(F(370217, 1, 9), 1); n = len(a); b = fit(F(577880, 1, 10), n, 1); s = fit(F(365071, 1.5, 7), n, 1); return circ(lambda y: eq(y, ('hp', 90), ('hs', 6000, -4)), norm(a, -5) + norm(b, -8) + norm(s, -16))

# ================================================================== handling
@sfx('driftStart', 4)
def _(i):
    e = pick(EV(593623, thr=-18, lo=.3, hi=.5), i); return mix([(fade(e[n_(.05):], .004, .2), .02, -4), (norm(resamp(snowp(i), 1.2), -4), 0, -2), (sub(.12, 160, 70, .03), 0, -10)])
def _lvl(notes, w, z):
    s = sparkle(notes, .045, 'glock', .7, .8) ; c = sparkle(notes, .045, 'chime', .6, .7); n = whoosh(.35, 2500, 8500, 5000, .3, .9, 0)
    x = mix([(mono(norm(s, -4)), .02, 0), (mono(norm(c, -6)), .02, -3), (n, 0, w), (norm(pick(EV(264420, thr=-20, lo=.03, hi=.2), z), -3), 0, -7), (norm(pick(EV(262635, lo=.005), z), -4), 0, -8)]); return fade(tail(x, .5, -20, 9000), .001, .25)
@sfx('driftLevel1', 3)
def _(i): return mono(_lvl((['A5', 'D6'], ['F#5', 'D6'], ['A5', 'E6'])[i], -12, i))
@sfx('driftLevel2', 3)
def _(i): return mono(_lvl((['A5', 'D6', 'F#6'], ['F#5', 'A5', 'F#6'], ['B5', 'E6', 'F#6'])[i], -9, 1 + i))
@sfx('driftLevel3', 3)
def _(i): return mono(mix([(_lvl((['D6', 'F#6', 'A6', 'D7'], ['A5', 'D6', 'F#6', 'D7'], ['E6', 'F#6', 'B6', 'D7'])[i], -6, 2 + i), 0, 0), (fade(F(739487, 0, .8), .01, .3), 0, -9), (sub(.3, 180, 60, .08), 0, -8)]))
def _boost(i, big):
    fire = [F(260555, .05, 2.2), F(244926, .1, 2.6), F(739487, 0, 1.2)][i % 3]; d = (.7, 1.0, 1.5)[big]
    x = mix([(fade(norm(fire[:n_(d)], -2), .002, d * .5), 0, (-8, -4, -2)[big]), (whoosh(d, 350, (2200, 3000, 3800)[big], 500, .22), 0, -5), (fade(norm(pick(EV(187541, lo=.2, hi=.8), i), -2), .002, .2), 0, -7), (sub(d * .7, (120, 150, 170)[big], 38, .09), 0, (-9, -5, -2)[big])])
    return fade(comp(eq(sat(x, 4), ('hp', 35)), -14, 3, .008, .1), .001, .15)
for _n, _b in (('boostSmall', 0), ('boostMedium', 1), ('boostBig', 2)): sfx(_n, 3)(lambda i, b=_b: _boost(i, b))
@sfx('startBoost', 2)
def _(i): return mono(mix([(_boost(i, 2), 0, 0), (mono(sparkle(['D5', 'F#5', 'A5', 'D6'], .05, 'marimba', .9)), .03, -6), (mono(sparkle(['D6', 'A6'], .1, 'glock', .7)), .12, -9)]))
@sfx('slipstream', 2)
def _(i): return mix([(whoosh(1.0, 300, 2600 + 300 * i, 1500, .7, 1.6), 0, 0), (whoosh(.9, 900, 5200, 3000, .75, 1), .05, -10)])
@sfx('sling', 2)
def _(i): return mix([(mn('strumstick', 'D3', .5, .9, bend=[(0, 7), (.12, -3), (.5, -5)]), 0, -3), (whoosh(.7, 500, 3500, 800, .3), .03, -3), (norm(pick(EV(802697, lo=.05, hi=.5), i), -2), 0, -4)])
@sfx('hop', 3, 'soft')
def _(i): return mix([(norm(resamp(snowp(i + 2), 1.25), -3), 0, 0), (whoosh(.16, 400, 1300, 700, .4), 0, -9), (sub(.09, 190, 90, .02), 0, -8)])
@sfx('jump', 3)
def _(i): return mix([(norm(F((167080, 167081, 167076)[i], 0, .7), -2), 0, -4), (whoosh(.6, 300, 1900 + 200 * i, 900, .35), .02, -2), (sub(.2, 90, 170, .06), 0, -10)])
@sfx('trick', 4)
def _(i):
    s = [whoosh(.22, 500, 2600 + 300 * ((i + k) % 3), 900, .45, 1.3) for k in range(3)]; b = mono(pick([z.get() for z in I('belltree').z], i)[: n_(.8)])
    return fade(mix([(s[0], 0, -1), (s[1], .15, -3), (s[2], .3, -1), (fade(norm(b, -3), .003, .5), .12, -13), (norm(F(719638, 1.1, 1.75), -3), 0, -10)]), .002, .3)
@sfx('landSoft', 4)
def _(i): return mix([(norm(snowp(i), -2), 0, 0), (norm(resamp(snowp(i + 4), .7), -3), .015, -5), (sub(.18, 100, 48, .04), 0, -5)])
@sfx('landHard', 4)
def _(i):
    b = pick(EV(675895, thr=-16, lo=.12, hi=.9), i); w = pick(EV(589866, thr=-15, lo=.05, hi=.3), i)
    return comp(mix([(norm(b, -1), 0, 0), (norm(F((167081, 167080)[i % 2], 0, .8), -2), .005, -5), (sub(.34, 125, 40, .06), 0, -2), (fade(norm(w, -3), .001, .1), .03, -13)]), -14, 3, .005, .08)
@sfx('wobble', 3)
def _(i):
    f = mono(pick([z.get() for z in Inst(I_flex()).z], i))[: n_(.75)]; return mix([(fade(norm(f, -4), .003, .3), 0, -6)] + [(norm(pick(EV(589866, thr=-15, lo=.05, hi=.2), i + k), -3), .07 + k * .11 + u(-.01, .01), -5 - k * 2) for k in range(4)])
def I_flex(): return [Zone(p, 60, 0) for p in sorted(glob.glob(DL + SI + 'Flexatone/flexatone[12_]*.wav')) if 'extralong' not in p]
@sfx('nearMiss', 3, 'soft')
def _(i): return whoosh(.45, 1700, 2600, 500, .4, 1.4, -1, 1.6)

# ================================================================== contact
@sfx('bumpWood', 4)
def _(i): return mix([(norm(pick(EV(589866, thr=-14, lo=.05, hi=.35), i), -1), 0, -2), (norm(F(438322, .43, .7), -2), 0, -5), (hit('cajon', .9, .3), 0, -4), (sub(.16, 140, 60, .03), 0, -4)])
@sfx('bumpMetal', 4)
def _(i): return fade(mix([(norm([F(336000, .02, .45), F(406562, 0, .6), F(201094, 0, .8), F(667282, .02, .3)][i], -2), 0, -2), (hit('anvil', .7, .4, -5), 0, -12), (sub(.14, 150, 70, .03), 0, -5), (norm(snowp(i), -4), 0, -8)]), .001, .15)
@sfx('bumpRubber', 4)
def _(i):
    b = [F(505628, .03, .25), F(319785, 0, .4), pick(EV(88498, lo=.03, hi=.3), 0), pick(EV(88498, lo=.03, hi=.3), 1)][i]; q = pick(EV(468444, lo=.05, hi=.3), i)
    return mix([(norm(resamp(b, .8), -1), 0, 0), (fade(norm(resamp(q, .55), -3), .004, .06), .03, -13), (sub(.2, 90, 150, .05), .01, -9)])
@sfx('bumpHeavy', 4)
def _(i): return comp(mix([(norm(F(721601, .74, 1.4), -1), 0, -1), (norm(pick(EV(675895, thr=-16, lo=.12, hi=.6), i), -2), 0, -3), (hit('cajon', 1, .3, -5), 0, -4), (sub(.35, 110, 36, .06), 0, -1)]), -12, 3)
@sfx('wallHit', 4)
def _(i): return mix([(norm(F((167080, 167081)[i % 2], 0, .7), -1), 0, -1), (norm(pick(EV(377484, lo=.05, hi=.5), i), -2), .01, -6), (sub(.26, 130, 45, .05), 0, -3), (hit('cajon', .8, .2, -4), 0, -8)])
@sfx('wallScrape', 3)
def _(i): return mix([(fade(norm(pick(EV(738784, lo=.3, hi=.6), i), -2), .02, .25), 0, 0), (fade(norm(pick(EV(593623, thr=-18, lo=.3, hi=.6), i), -2), .02, .25), 0, -4)])
@sfx('tumble', 3)
def _(i): return mix([(norm(pick(EV(675895, thr=-16, lo=.1, hi=.6), i + k), -2), t, g) for k, (t, g) in enumerate(((0, 0), (.24, -3), (.46, -5), (.7, -8)))] + [(sub(.2, 120, 50, .04), t, -7) for t in (0, .24, .46)] + [(fade(norm(F(167076, 0, 1), -4), .1, .4), .5, -7)])

# ================================================================== crates and items
@sfx('cratePickup', 4)
def _(i):
    a = ((0, 1.1), (3.9, 5.0), (7.75, 8.8), (10.5, 11.8))[i]; k = ['D6', 'F#6', 'A6', 'D7'] if i % 2 else ['A5', 'D6', 'F#6', 'A6']
    return fade(mono(mix([(fade(norm(F(264420, *a), -1), .001, .5), 0, 0), (norm(F(719973, .02, .6), -2), 0, -3), (sparkle(k, .04, 'glock', .6), .05, -9), (sub(.12, 180, 80, .03), 0, -8)])), .001, .3)
@sfx('rouletteTick', 4, 'ui')
def _(i): return fade(mix([(norm(pad(F((500926, 500928, 500926, 500928)[i]), n_(.09)), -2), 0, 0), (norm(pick(EV(376195, lo=.004, hi=.04), i), -3), 0, -9), (mn('xylo', ('A5', 'B5', 'D6', 'E6')[i], .08, .6), 0, -10)]), .0005, .03)
@sfx('itemReady', 1, 'ui')
def _(i): return fade(tail(mix([(nt('chime', 'A5', .5, .8), 0, -3), (nt('chime', 'D6', .8, .9), .09, 0), (nt('glock', 'D7', .6, .6), .09, -8), (norm(pad(F(500926), n_(.08)), -3), 0, -8), (norm(pad(F(500928), n_(.08)), -3), .09, -6)]), .6, -20), .001, .3)
@sfx('rpgLaunch', 3, 'big')
def _(i):
    a = ((0, 1.9), (3.88, 5.9), (7.8, 9.8))[i]; return fade(comp(mix([(norm(F(249298, *a), -1), 0, 0), (norm(F(163458), -2), 0, -7), (fade(norm(F(182794, 7.3, 9.3), -2), .001, 1), .01, -5), (whoosh(1.3, 3000, 1400, 350, .06, .9), .03, -4), (sub(.4, 140, 38, .07), 0, -1)]), -12, 4, .004, .12), .0005, .7)
@sfx('rocketWarning', 1, 'ui')
def _(i):   # two sour reeds, like a very small angry lorry
    b = mix([(nt('harmonica', 'A5', .085, 1), 0, 0), (nt('harmonica', 'D#6', .085, 1), 0, -1), (nt('accordion', 'A5', .085, 1), 0, -4)]); b = sat(norm(b, -3), 9); return eq(mix([(b, 0, 0), (b, .13, 0), (hit('woodblock', .8, .1), 0, -9), (hit('woodblock', .8, .1), .13, -9)]), ('hp', 500), ('pk', 2600, 1, 3))
EXB = ((235968, .4, 4.2), (587193, .05, 3.1), (587194, .02, 2.8), (182429, 0, 2), (398283, 0, 2.9))
@sfx('explosion', 5, 'big', q=4)
def _(i):
    a, b, c = pick(EXB, i), pick(EXB, i + 2), pick(EXB, i + 3); cr = norm(eq(F(702245, .04, .5), ('hp', 900)), -1)
    deb = [F(132929, 2.7, 5.4), F(711657, .1, 2.2), F(554148, 4, 6.4)][i % 3]
    x = mix([(norm(F(*a), -1), 0, 0), (resamp(norm(F(*b), -1), .8), 0, -4), (eq(norm(F(*c), -1), ('hp', 500)), .004, -6), (cr, 0, -2), (sub(.95, 95 + 8 * i, 31, .13), .004, 1), (sub(.09, 260, 90, .02), 0, -3), (norm(deb, -2), .35, -14)])
    x = fade(x, .0005, 1.3)[: n_(3.4)]; x = eq(x, ('hp', 26), ('ls', 80, 3), ('pk', 420, .8, -3), ('hs', 6000, 1)); return fade(comp(sat(x, 6), -14, 3, .012, .22), .0005, .9)
@sfx('explosionFar', 4)
def _(i):
    x = (F(324277, 0, 4.5), F(275196, .02, 4.5), F(160798, 0, 4.5), resamp(F(182429, 0, 2), .55))[i]; return fade(eq(mix([(norm(x, -1), 0, 0), (sub(1.2, 60, 28, .2), 0, -5)]), ('lp', 1100), ('hp', 28)), .008, 1.6)
@sfx('explosionEcho', 3, 'soft')
def _(i):
    x = eq(norm(F(*pick(EXB, i)), -1)[: n_(1.2)], ('lp', 1300), ('hp', 45)); w = ir_room(3.2, .02, 1100, early=[(u(.0, .1) + d, g * 9, p) for d, g, p in ((.05, 1, -.7), (.38, .75, .8), (.83, .5, -.4), (1.35, .32, .5), (2.0, .2, -.8))])
    return fade(mono(conv(fade(x, .03, .4), w, -20, -90))[: n_(4)], .03, 2)
@sfx('grenadeThrow', 3)
def _(i): return mix([(whoosh(.34, 500, 1900 + 250 * i, 800, .4, 1.3), 0, 0), (norm(pick(EV(876008, lo=.01, hi=.2, hpf=800), i), -2), 0, -6), (norm(F(259553, .14, .26), -3), .02, -11)])
@sfx('grenadeBounce', 5)
def _(i): return mix([(resamp(norm(F(259553, *((.14, .3), (.42, .62), (.44, .7))[i % 3]), -2), u(.65, .95)), 0, -4), (hit('anvil', .5, .12, 4 + i), 0, -16), (norm(snowp(i), -2), 0, -2), (sub(.1, 200, 90, .02), 0, -5)])
@sfx('grenadeBeep', 1)
def _(i): b = norm(F(536421, .63, .73), -2); return fade(mix([(b, 0, 0), (norm(pad(F(500926), n_(.05)), -3), 0, -8)]), .001, .03)
@sfx('boosterIgnite', 2, 'big')
def _(i): return fade(comp(mix([(norm(F(739487, 0, 1.2), -1), 0, 0), (norm(F(182794, 7.3, 9), -1), .04, -3), (norm(F(256799, .03, .6), -2), 0, -5), (sub(.7, 60 + 20 * i, 130, .2), .02, -4), (whoosh(1.5, 300, 3000, 1800, .3), 0, -6)]), -13, 4, .006, .12), .001, .7)
@sfx('boosterEnd', 2)
def _(i): return fade(mix([(fade(norm(F(457294, 0, 1.6), -2), .01, .8), 0, -3)] + [(norm(F(256799, .03, .2), -2), .1 + k * .13 + u(-.02, .02), -5 - k * 3) for k in range(4)] + [(whoosh(.8, 1800, 700, 200, .1), 0, -4)]), .002, .5)
@sfx('harpoonFire', 3)
def _(i): return mix([(norm(F(384906, .08, .5), -1), 0, 0), (norm(F(384919, 0, .5), -2), 0, -4), (whoosh(.6, 2500, 1700, 600, .1, 1.4), .02, -4), (norm(pick(EV(802697, lo=.05, hi=.6), i), -2), .05, -7), (sub(.15, 170, 60, .03), 0, -4)])
@sfx('harpoonHit', 3)
def _(i): return mix([(norm((F(667282, .02, .3), F(406562, 0, .4), F(336000, .02, .4))[i], -1), 0, -2), (norm(F(384919, .73, 1), -1), 0, -1), (norm(pick(EV(589866, thr=-14, lo=.05, hi=.3), i), -2), 0, -5), (sub(.18, 140, 55, .04), 0, -4)])
@sfx('harpoonSnap', 2)
def _(i): return mix([(norm(F(138098, .2, .3), -1), 0, -1), (mn('strumstick', 'A2', .6, 1, bend=[(0, 12), (.1, 2), (.6, -7)]), 0, -4), (norm(pick(EV(802697, lo=.05, hi=.5), i), -2), .02, -3)])
@sfx('harpoonMiss', 2, 'soft')
def _(i): return mix([(whoosh(.35, 1500, 900, 400, .2), 0, 0), (norm(snowp(i), -2), .22, -3), (resamp(norm(F(259553, .42, .7), -2), .8), .22, -10)])
@sfx('springPlop', 3)
def _(i): return mix([(resamp(norm(pick(EV(181907, lo=.02, hi=.25), i), -1), .55), 0, 0), (norm(pick(EV(499772, lo=.02, hi=.25), i), -1), .1, -5), (resamp(norm(pick(EV(181907, lo=.02, hi=.25), i + 2), -1), .8), .19, -7), (fade(norm(F(365071, .4, 1.6), -3), .05, .8), .06, -10), (sub(.18, 90, 190, .06), 0, -6)])
@sfx('splash', 3)
def _(i):
    w = grains(F(577880), 1.1, 40, (.05, .2), (1.4, 2.6), (-10, 0)); w = w * env([(0, 0), (.02, 1), (.3, .5), (1.1, 0)], len(w)); return mix([(norm(w, -1), 0, 0), (whoosh(.9, 1200, 3800, 900, .08, .6, -1), 0, -4), (norm(F(591152, 0, .5), -2), 0, -6), (sub(.3, 130, 45, .06), 0, -4)] + [(norm(pick(EV(499772, lo=.02, hi=.25), i + k), -2), .35 + .13 * k, -10) for k in range(4)])
@sfx('shieldOn', 2)
def _(i): return fade(mono(mix([(sparkle(['A4', 'D5', 'F#5', 'A5', 'D6'], .045, 'kalimba', .8), 0, 0), (sparkle(['D6', 'A6', 'D7'], .07, 'glock', .5), .1, -8), (whoosh(.6, 400, 2500, 1500, .5), 0, -9), (resamp(norm(pick(EV(181907, lo=.02, hi=.25), i), -2), .7), 0, -6)])), .001, .35)
@sfx('shieldBlock', 2)
def _(i): return fade(mono(mix([(nt('tubular', 'D5', .9, .9), 0, -4), (nt('chime', 'A5', .6, .9), 0, -5), (norm(F(167081, 0, .5), -2), 0, -5), (resamp(norm(pick(EV(181907, lo=.02, hi=.25), i + 1), -1), .45), 0, -2), (sub(.3, 170, 50, .06), 0, -3), (whoosh(.5, 3000, 5000, 1500, .1), 0, -10)])), .0008, .4)
@sfx('shieldThrow', 2)
def _(i): return mono(mix([(whoosh(.45, 500, 2400, 900, .35, 1.5), 0, 0), (sparkle(['D6', 'A5', 'F#5'], .06, 'kalimba', .7), .02, -5)]))
@sfx('mateSlurp', 3)
def _(i): return fade(norm(eq((F(418858, .12, .76), F(166158, .08, .62), F(418858, .12, .76))[i], ('hp', 250), ('pk', 1500, 1, 3)), -2) if i == 0 else comp(norm(resamp(eq(F(418858, .02, .7), ('hp', 250), ('pk', 1200, 1, 3)), .86), -2), -18, 3) if i == 1 else resamp(norm(eq(F(418858, .25, 1.1), ('hp', 250)), -2), 1.15), .01, .06)
@sfx('mateSigh', 3, 'voice')
def _(i): return fade(eq(resamp((F(334061, .1, 1.5), F(265249, .4, 1.2), F(215380, .08, 1.1))[i], 1.22), ('hp', 140), ('lp', 7500)), .02, .3)
@sfx('yetiHorn', 1, 'big')
def _(i):
    h = F(856540, 29.6, 32.6); h = resamp(h[: len(h)], .84); x = mix([(norm(h, -2), 0, 0), (mn('alphorn', 'D3', 2.8, .9), .02, -5), (mn('tuba', 'D2', 2.8, .9), .02, -6)]); return fade(mono(conv(fade(x, .03, .5), ir_room(2.8, .06, 2500), -15))[: n_(5)], .02, 1.6)
@sfx('yetiRoar', 3, 'big')
def _(i):
    a = (F(398908, 1.4, 4.0), F(347410, .3, 3.0), F(204912, .2, 2.4))[i]; b = (F(479825, .3, 1.9), F(479825, 3.2, 5.6), F(479825, 6.9, 8.4))[i]; x = mix([(resamp(norm(a, -1), .8), 0, 0), (resamp(norm(b, -1), .62), .02, -3), (resamp(norm(F(204912, .2, 2.4), -1), .7), .05, -7)])
    return fade(mono(conv(comp(eq(sat(x, 7), ('hp', 45), ('pk', 1800, .8, 3)), -15, 3), ir_room(1.6, .03, 3000), -18))[: n_(3.6)], .02, 1.2)
@sfx('yetiStep', 4)
def _(i): return mix([(resamp(norm(pick(EV(675895, thr=-16, lo=.12, hi=.6), i), -1), .62), 0, 0), (norm(F(721601, .74, 1.4), -1), 0, -5), (sub(.45, 85, 30, .08), 0, 0)])
@sfx('yetiSwat', 2, 'big')
def _(i): return comp(mix([(whoosh(.5, 250, 1500, 400, .75, 1.2, -4), 0, 0), (norm(F((167081, 167080)[i], 0, .9), -1), .33, 0), (norm(F(721601, .74, 1.4), -1), .33, -2), (sub(.5, 150, 34, .08), .33, 1), (hit('claps', 1, .2), .33, -6)]), -12, 3)

# ================================================================== mountain
@sfx('iceCrackSmall', 6)
def _(i): return tail(norm(pick(EV((342546, 369982, 342546)[i % 3], thr=-22, gap=.09, lo=.03, hi=.6), i), -2), .5, -19)
@sfx('iceCrackBig', 4)
def _(i):
    a = ((8.0, 10.2), (11, 13), (16.9, 18.8), (22.9, 24.9))[i]; return fade(mono(mix([(norm(F(737896, *a), -1), 0, 0), (norm(pick(EV(613571, 0, 60, lo=.05, hi=1.2), i), -1), 0, -3), (norm(F(262635, .13, .6), -1), 0, -4), (sub(.5, 120, 34, .1), 0, -3)])), .001, .6)
@sfx('iceShatter', 3, 'big')
def _(i):
    g = ((0, 1.9), (3.9, 6.2), (10.5, 13))[i]; r = pick(EV(377484, lo=.1, hi=1), i)
    return fade(comp(mix([(norm(F(737896, 22.9, 25), -1), 0, 0), (norm(F(264420, *g), -1), .02, -2), (norm(F(719973, .02, .7), -1), 0, -2), (norm(r, -2), .25, -5), (norm(F(711657, .05, 2), -2), .08, -7), (sub(.7, 110, 32, .12), 0, -1), (grains(F(264420), 1.6, 28, (.03, .1), (.8, 1.6), (-16, -4)) * env([(0, .3), (.5, 1), (1.6, 0)], n_(1.6)), .3, 2)]), -13, 3), .0005, .8)
@sfx('bridgeCollapse', 2, 'big')
def _(i): return fade(comp(mix([(norm(F(873248, .5 + 2 * i, 2.2 + 2 * i), -2), 0, -3), (norm(F(257752, 0, 3), -1), .35, 0), (norm(F(705629, .2, 4.2), -1), .5, -4), (sub(.9, 90, 30, .15), .4, -2)] + [(norm(pick(EV(589866, thr=-14, lo=.05, hi=.6), k + i), -2), .9 + k * .27 + u(-.05, .05), -4 - k) for k in range(8)]), -13, 3), .002, 1.3)[: n_(4.4)]
@sfx('snowSlab', 2, 'big')
def _(i): return fade(comp(eq(mix([(resamp(norm(F(167076, 0, 1.3), -1), .45), 0, 0), (norm(F(162674, .3, 4), -1), .05, -2), (norm(F(810962, *((1.5, 5.5), (13.5, 17))[i]), -1), .1, -4), (sub(1.0, 80, 28, .16), .05, 1), (norm(F(457528, .6, 2.2), -1), .2, -4)]), ('hp', 28)), -13, 3), .002, 1.4)[: n_(3.8)]
@sfx('icicleFall', 4)
def _(i): return tail(mix([(whoosh(.25, 2600, 1800, 900, .5, 2), 0, -10), (resamp(norm(pick(EV(677719, lo=.03, hi=.6), i), -1), 1.15), .16, 0), (resamp(norm(F(264420, 3.9 + i, 4.6 + i), -2), 1.5), .17, -7)]), .7, -17, 8000)
@sfx('avalancheStart', 1, 'big')
def _(i):
    n = n_(6); a = F(438683, 1, 7); b = F(184313, 3, 9); e = env([(0, .15), (.4, .5), (3.6, 1), (4.4, .9), (6, 0)], n)
    return mix([(norm(F(613571, 34.8, 37), -1), 0, 2), (norm(F(275196, .02, 3), -1), 0, 0), (sub(1.4, 90, 26, .22), .02, 2), (norm(F(737896, 22.9, 25), -1), 0, -5), (pad(norm(a, -1), n) * e, 0, -2), (pad(norm(b, -1), n) * e, 0, -2)], 6)
@sfx('avalancheHit', 1, 'big')
def _(i): return fade(comp(mix([(resamp(norm(F(167076, 0, 1.3), -1), .55), 0, 0), (norm(F(810962, 2, 4.5), -1), .02, -2), (norm(F(162674, .8, 3), -1), .02, -3), (sub(.9, 100, 28, .14), 0, 1)]), -12, 3), .001, 1.1)

# ================================================================== village and race
@sfx('crowdBurst', 3)
def _(i):
    x = (F(182571, .3, 3.1), F(182572, 0, 2.8), F(139973, .2, 3.4))[i]; g = grains(F(583078, 5, 40), 2.2, 12, (.12, .35), (.55, .9), (-10, 0)) * env([(0, .2), (.3, 1), (2.2, 0)], n_(2.2)); return fade(mix([(norm(x, -1), 0, 0), (norm(F(397434, 1.5, 4.3), -1), 0, -5), (norm(g, -2), .1, -8)]), .04, 1.2)
@sfx('villageBell', 2)
def _(i): return fade((F(341866, 2.05, 4.1) if i == 0 else F(57197, .1, 1.4)), .002, .9)
@sfx('fireworkLaunch', 3, 'soft')
def _(i): return fade(norm(eq((F(336008, 0, 1.12), F(335983, .3, 1.42), F(456316, 3.7, 5))[i], ('hp', 500)), -2), .05, .15)
@sfx('fireworkBurst', 5)
def _(i):
    b = (F(336008, 1.14, 2.4), F(335983, 1.48, 3.4), resamp(F(182429, 0, 1.5), 1.2), F(336008, 1.14, 2.4), F(580040, 0, 1.2))[i]; c = grains(F(505264, 0, 40), 1.7, 60, (.008, .03), (1, 2), (-18, 0)) * env([(0, 0), (.25, 1), (1.7, 0)], n_(1.7))
    return fade(mix([(resamp(norm(b, -1), u(.85, 1.1)), 0, 0), (norm(eq(c, ('hp', 1800)), -2), .12, (-7, -10, -5, -4, -8)[i]), (sub(.4, 100, 40, .08), 0, -4)]), .0008, .9)
@sfx('rescueWhistle', 2)
def _(i): w = F(538422, .03, .42); return mix([(norm(w, -2), 0, 0), (norm(resamp(w, 1.06), -2), .3, -1)] if i else [(norm(F(218318, .15, .75), -2), 0, 0)])
@sfx('rescueDrop', 2)
def _(i): return mix([(norm(F((167080, 167081)[i], 0, .8), -1), 0, 0), (resamp(norm(snowp(i), -1), .6), .01, -2), (resamp(norm(pick(EV(468444, lo=.05, hi=.3), i), -2), .5), .05, -12), (sub(.2, 110, 50, .05), 0, -4)])
@sfx('count', 1, 'ui', q=4)
def _(i): return fade(tail(mix([(hit('taiko', 1, .7), 0, 0), (hit('woodblock', 1, .15), 0, -8), (nt('marimba', 'A4', .5, .9), 0, -3), (nt('alphorn', 'A3', .34, .9), 0, -4), (nt('chime', 'A5', .5, .7), 0, -8)]), .7, -17), .0008, .3)
@sfx('go', 1, 'ui', q=4)
def _(i):
    br = [(nt('trumpet', k, .5, 1), .004, -5, p) for k, p in (('D5', -.2), ('F#5', .2), ('A5', 0))] + [(nt('tbn', k, .55, 1), 0, -5, p) for k, p in (('D3', .3), ('A3', -.3))] + [(nt('alphorn', 'D4', .7, 1), 0, -4)]
    return fade(tail(mix(br + [(hit('taiko', 1, 1), 0, 1), (nt('crash', 0, 1.6, .9), 0, -8), (nt('glock', 'D7', .8, .8), 0, -10), (nt('tubular', 'D5', 1.2, .8), 0, -9), (hit('snare', 1, .3), 0, -6)]), 1.1, -16), .0008, .7)
def _tune(l, step, inst, g=0, v=.8, dur=.4): return mix([(nt(inst, k, dur, v), j * step, g) for j, k in enumerate(l)])
@sfx('placeUp', 2, 'ui')
def _(i): return fade(tail(mix([(_tune((['A4', 'D5'], ['B4', 'E5'])[i], .075, 'marimba'), 0, 0), (_tune((['A5', 'D6'], ['B5', 'E6'])[i], .075, 'chime', v=.6), 0, -9)]), .4, -20), .001, .2)
@sfx('placeDown', 2, 'ui')
def _(i): return fade(tail(_tune((['E4', 'B3'], ['D4', 'A3'])[i], .09, 'marimba', v=.6), .4, -20, 2500), .001, .2)
@sfx('finalCue', 1, 'ui', q=4)
def _(i):
    a = [(nt('alphorn', k, d, 1), t, -2) for k, t, d in (('A3', 0, .16), ('A3', .18, .16), ('D4', .36, .16), ('F#4', .54, .7))] + [(nt('trumpet', k, d, .9), t, -6) for k, t, d in (('A4', 0, .14), ('A4', .18, .14), ('D5', .36, .14), ('F#5', .54, .6))]
    return fade(tail(mix(a + [(hit('cowbell', .9, .3, p), j * .09, -8 - (j % 2) * 3, (-.4, .4)[j % 2]) for j, p in enumerate([0, 2] * 7)] + [(hit('taiko', 1, .8), t, -2) for t in (0, .36, .54)]), 1, -17), .001, .5)

# ================================================================== menus (wood + ice)
def wd(i): return norm(pad(F((500926, 500928, 840321, 321083)[i % 4]), n_(.1)), -2)
@sfx('uiMove', 4, 'ui')
def _(i): return fade(mix([(wd(i % 2), 0, 0), (mn('marimba', ('D5', 'E5', 'D5', 'F#5')[i], .15, .4), 0, -8), (norm(pick(EV(264420, thr=-20, lo=.03, hi=.08), i), -3), 0, -14)]), .0005, .06)
@sfx('uiConfirm', 2, 'ui')
def _(i): return fade(tail(mix([(wd(0), 0, 0), (_tune(['D5', 'A5'], .07, 'marimba'), 0, -3), (_tune(['D6', 'A6'], .07, 'glock', v=.5), 0, -11), (norm(snowp(i), -3), 0, -12)]), .4, -20), .0005, .2)
@sfx('uiBack', 2, 'ui')
def _(i): return fade(mix([(wd(1), 0, 0), (_tune(['A4', 'E4'], .07, 'marimba', v=.6), 0, -4), (whoosh(.18, 900, 600, 300, .3), 0, -14)]), .0005, .12)
@sfx('uiError', 1, 'ui')
def _(i): return fade(mix([(wd(1), 0, 0), (wd(0), .1, 0), (mn('marimba', 'D3', .2, .8), 0, -2), (mn('marimba', 'Eb3', .2, .8), .1, -2), (mn('bsn_st', 'D3', .15, .8), .1, -8)]), .0005, .12)
@sfx('uiReady', 1, 'ui', q=4)
def _(i): return fade(tail(mix([(hit('taiko', .9, .7), 0, -1), (sparkle(['D4', 'F#4', 'A4', 'D5'], .03, 'uke', .9, .9), 0, -1), (sparkle(['D5', 'A5', 'D6'], .05, 'chime', .7, .9), .05, -6), (norm(F(264420, 3.9, 4.8), -2), 0, -12), (hit('tamb_hit', .8, .3), 0, -11)]), .8, -17), .0008, .5)
@sfx('uiUnlock', 1, 'ui', q=4)
def _(i):
    m = [('D5', 0, .1), ('F#5', .12, .1), ('A5', .24, .2), ('G#5', .48, .1), ('A5', .6, .1), ('D6', .72, .9)]
    return fade(tail(mix([(nt('trumpet', k, d, .85), t, -5, -.2) for k, t, d in m] + [(nt('glock', k, .8, .7), t, -8, .3) for k, t, d in m] + [(nt('accordion', k, .9, .8), .72, -9) for k in ('D5', 'F#5', 'A5')] + [(nt('belltree', 0, 1.6, .8), .5, -12), (nt('crash', 0, 1.6, .7), .72, -13), (hit('taiko', 1, .9), .72, -3)]), 1.2, -16), .001, .8)
@sfx('uiPaired', 1, 'ui', q=4)
def _(i):
    m = [('D5', 0), ('F#5', .13), ('A5', .26), ('D6', .44)]; sq = resamp(F(435748, .85, 1.12), .66)
    return fade(tail(mix([(nt('uke', k, .6, .9), t, 0, -.2) for k, t in m] + [(nt('chime', k, .7, .7), t, -8, .3) for k, t in m] + [(hit('cajon', .7, .2), 0, -6), (hit('cajon', .9, .2), .44, -4), (norm(eq(sq, ('hp', 350)), -2), .62, -7)]), .7, -18), .001, .5)
@sfx('uiPoof', 3, 'ui')
def _(i): return fade(mix([(norm(snowp(i), -2), 0, 0), (whoosh(.3, 500, 1700, 600, .3), 0, -3), (norm(F(167080, 0, .4), -3), 0, -8)]), .002, .12)
@sfx('uiSwipe', 2, 'ui')
def _(i): return whoosh(.38, 350, 1900 + 300 * i, 500, .45, .9)
@sfx('uiPause', 1, 'ui')
def _(i): return fade(tail(mix([(wd(0), 0, 0), (_tune(['A5', 'F#5', 'D5'], .06, 'marimba', v=.7), 0, -2)]), .5, -18), .0005, .25)
@sfx('uiResume', 1, 'ui')
def _(i): return fade(tail(mix([(wd(1), 0, 0), (_tune(['D5', 'F#5', 'A5'], .06, 'marimba', v=.7), 0, -2)]), .5, -18), .0005, .25)
@sfx('uiTick', 3, 'ui')
def _(i): return fade(mix([(wd(i % 2), 0, 0), (mn('xylo', 'D6', .05, .4), 0, -12)]), .0005, .04)
@sfx('uiScore', 1, 'ui')
def _(i): return fade(mix([(mn('glock', 'A6', .25, .6), 0, 0), (wd(0), 0, -5)]), .0005, .12)

# ================================================================== capybaras: guinea pigs, rabbit and marmot, slowed to capybara size
def cln(x): return eq(denoise(x, x[np.argsort(follow(x, .02, .05))[: max(4096, len(x) // 6)]] if len(x) > 30000 else x[: 2048], 1.0, -18), ('hp', 180), ('hs', 8000, -3))
def wheek(i, r=.66): x = pick([F(435748, .05, .36), F(435748, .43, .76), F(435748, .82, 1.13), F(580283, 3.45, 3.92), F(580283, 4.55, 4.95)], i); return norm(eq(resamp(fade(x, .008, .04), r), ('hp', 260)), -2)
def purr(i, r=.8): x = (F(583077, .3, 1.25), F(583077, 2.3, 3.4), F(583077, 8.9, 10.2))[i % 3]; return norm(eq(resamp(fade(x, .02, .1), r), ('hp', 160), ('pk', 700, 1, 3)), -2)
def oink(i, r=.62): return norm(eq(resamp(fade(pick(EV(372075, 20, 38, thr=-20, lo=.05, hi=.4, hpf=300), i), .006, .04), r), ('hp', 150)), -2)
def bendr(x, pts):
    """Glide the pitch of a recording."""
    n = len(x); r = 2 ** (np.interp(np.linspace(0, 1, n), [p[0] for p in pts], [p[1] for p in pts]) / 12); p = np.cumsum(r); p = p[p < n - 1]; return np.interp(p, np.arange(n), x)
@sfx('vo_happy', 4, 'voice')
def _(i): return mix([(wheek(i, .62 + .04 * i), 0, 0), (wheek(i + 1, .7), .3 + .02 * i, -2)] if i % 2 else [(purr(i, .95)[: n_(.4)], 0, -3), (wheek(i + 2, .68), .32, 0)])
@sfx('vo_hit', 3, 'voice')
def _(i): return mix([(bendr(wheek(i + 2, .9), [(0, 3), (.3, 0), (1, -9)]), 0, 0), (oink(i, .5), .12, -4)])
@sfx('vo_surprised', 3, 'voice')
def _(i): return bendr(wheek(i, .74), [(0, -3), (.6, 1), (1, 6)])
@sfx('vo_smug', 3, 'voice')
def _(i): p = purr(i, .7); n = n_(.6); return fade(p[:n] * (.45 + .55 * (np.sin(2 * np.pi * 6.5 * np.arange(min(n, len(p))) / SR) > -.2)), .02, .12)
@sfx('vo_grunt', 3, 'voice')
def _(i): return mix([(oink(i, .55), 0, 0), (oink(i + 3, .5), .16, -4)])
@sfx('vo_trick', 3, 'voice')
def _(i): m = eq(F(822939, *((3.0, 3.75), (1.45, 1.95), (5.2, 5.9))[i]), ('hp', 800)); return mix([(norm(bendr(fade(resamp(m, .72), .02, .08), [(0, -7), (.35, 0), (.7, 5), (1, 3)]), -2), 0, 0), (wheek(i, .7), .5, -5)])
@sfx('vo_sleepy', 2, 'voice')
def _(i): return fade(mix([(purr(i + 1, .6)[: n_(1.1)], 0, 0), (norm(resamp(F(446930, .55, 1.3), .8), -4), .8, -6)]), .08, .35)
@sfx('vo_cheer', 3, 'voice')
def _(i): return mix([(wheek(i, .64), 0, 0), (wheek(i + 1, .78), .1, -2), (wheek(i + 2, .58), .22, -1), (wheek(i + 3, .72), .38, -2)])

# Everybody has a way of their own to say "well": three takes each, already at their own pitch
def hum(notes, step, r, i=0, glide=.18):
    """A purr that hums a tune: the recording is retuned note by note, with a little slide between them. notes = semitones."""
    n = n_(step); out = []
    for k, m in enumerate(notes):
        x = purr(1, r * 2 ** (m / 12))[n_(.30 / r / 2 ** (m / 12)):]; L = n_(step * (1.7 if k == len(notes) - 1 else .96)); x = np.pad(x, (0, max(0, L - len(x))))[:L]; prev = notes[k - 1] - m if k else 0
        out.append((fade(eq(bendr(x, [(0, prev * .8), (glide, 0), (1, 0)]), ('pk', 330 * 2 ** (m / 12), 3, 7)), .03, .07), k * step, 0))
    return mix(out)
@sfx('vs_miso', 3, 'voice')     # one long, deeply contented purr that sinks at the end
def _(i): x = purr(i, .74); return fade(bendr(x[: n_(1.0)], [(0, -1), (.25, 1 + .4 * i), (1, -3)]), .05, .4)
@sfx('vs_bruno', 3, 'voice')    # a chest like a barrel: two or three slow, low grunts
def _(i): a, b = [(0, 3), (1, 3), (5, 4)][i]; return eq(mix([(oink(a, .40), 0, 0), (oink(b, .37), .24, -1), (purr(i, .46)[: n_(.55)], .10, -5)] + ([(oink(i + 4, .34), .52, -2)] if i == 1 else [])), ('pk', 210, 1, 4), ('hs', 4200, -4))
@sfx('vs_pipa', 3, 'voice')     # a volley of tiny quick squeaks, going up
def _(i): return fade(mix([(wheek(i + k, .98 + .07 * k)[: n_(.13)] * np.linspace(1, .2, len(wheek(i + k, .98 + .07 * k)[: n_(.13)])), .105 * k, -k % 2) for k in range(3 + i % 2)]), .002, .05)
@sfx('vs_yuki', 3, 'voice')     # hardly more than a breath with one soft note in it
def _(i): x = bendr(wheek(i + 1, .60), [(0, 2), (.5, 0), (1, -2)]); a = norm(eq(fade(purr(i, 1.25)[: n_(.5)], .1, .3), ('hp', 900), ('lp', 5200)), -9); return mix([(fade(eq(x, ('lp', 2600)), .09, .16), .06, -2), (a, 0, 0)])
@sfx('vs_tango', 3, 'voice')    # a swinging slide: up, over the top and down again
def _(i): return bendr(np.concatenate([w := wheek(i, .60), w[::-1][: len(w) // 2] * np.linspace(1, 0, len(w) // 2)]), [(0, -6), (.32, 5 + i), (.5, 2), (.68, 5), (1, -5)])
@sfx('vs_olga', 3, 'voice')     # hums a bar of an old song
def _(i): return hum([[0, 4, 7, 5], [7, 5, 4, 0], [0, 0, 5, 4]][i], .21, .62, i)
@sfx('vs_pepper', 3, 'voice')   # dry teeth, then one short, exact chirp
def _(i):
    c = norm(eq(oink(i, 1.25)[: n_(.045)], ('hp', 900)), -4); return mix([(fade(c, .001, .02), .062 * k, -2 * (k % 2)) for k in range(3 + i % 2)] + [(bendr(wheek(i + 2, .88)[: n_(.2)], [(0, 4), (1, 9)]), .30, -1)])
@sfx('vs_sunny', 3, 'voice')    # a giggle that tumbles down
def _(i): return mix([(fade(wheek(i + k, .84 - .07 * k)[: n_(.15)], .006, .05), .125 * k + .02 * (k > 2), -1.5 * k) for k in range(4 + i % 2)])

# ================================================================== reverb rooms
def irx(name, f): R['ir_' + name] = ('race', 'ir', f, 1, None, 3)
irx('cave', lambda i: fade(F(537631, .02, 2.8, 'stereo'), .0005, 1.2))
irx('mine', lambda i: ir_room(1.1, .012, 3800, early=((.017, 6, -.6), (.031, 5, .6), (.052, 4, -.2), (.083, 3, .4)), s=1.3))
irx('forest', lambda i: ir_room(.7, .02, 3200, early=((.024, 5, -.7), (.047, 4, .7), (.081, 3, -.3)), s=.9))
irx('open', lambda i: ir_room(1.9, .11, 1700, early=((.17, 9, -.8), (.33, 7, .8), (.61, 5, -.4), (.98, 3, .5)), s=2.2))

def build(name):
    global LOOP
    bank, kind, f, cnt, cls, q = R[name]; res = []; LOOP = kind == 'loop'
    for i in range(cnt):
        seed(zlib.crc32(name.encode()) + i); x = f(i)
        if kind == 'ir': x = norm(x, -3)
        elif kind == 'loop':
            x = x - x.mean(0); x = eqc(x); x = x * db(cls - lufs(np.concatenate([x, x])))
            if truepeak(x) > -1.6: x = circ(lambda y: limit(y, -1.8), x)
            m = n_(.05); lv = lufs(np.concatenate([x, x])); x = np.concatenate([x[-m:], x, x[:m]])   # overlap for the player (LOOP_PAD)
        else:
            t, c = CLS['voice' if name.startswith(('vo_', 'vs_')) else cls]; x = eq(x, ('hp', 25)); x = x[max(0, np.flatnonzero(follow(x, .001, .01) > follow(x, .001, .01).max() * .06)[0] - 200):] if name.startswith(('vo_', 'vs_')) else x; x = trim(x, -52, .001, .03); x = x * db(t - loudmax(x)); x = limit(x, c - .3); x = fade(x, .0005, .015)
        write_ogg(f'{OUT}{bank}/{name}.{i}.ogg', x, q); res.append((len(x) / SR, truepeak(x), lufs(x) if kind == 'loop' else loudmax(x)))
    return res
def eqc(x): return circ(lambda y: eq(y, ('hp', 24)), x)

if __name__ == '__main__':
    import json
    names = sys.argv[1:] or list(R); bad = 0
    for k in names:
        try: r = build(k); print(k, ' '.join('%.2fs/%.1f/%.1f' % a for a in r), flush=True)
        except Exception as e: bad += 1; print('FAIL', k, repr(e), traceback.format_exc().splitlines()[-3].strip(), flush=True)
    if not sys.argv[1:]: json.dump(sorted(USED), open(OUT + 'used.json', 'w'))
    print('done, failed:', bad)

"""Sample player for the music and the tonal effects. Every zone's real pitch is measured, so mixed sample sets stay in tune."""
import os, re, glob, json, math, hashlib
import numpy as np, soundfile as sf
from numba import njit
from dsp import *

WORK = os.environ.get('AUDIO_WORK', '/tmp/claude-0/s/516623735224/scratchpad/audio')
DL = WORK + '/dl/'
CACHE = WORK + '/cache/'
os.makedirs(CACHE, exist_ok=True)
NOTE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}

def midi(s):
    """'F#4' -> 66, 'Bb3' -> 58."""
    m = re.fullmatch(r'([A-Ga-g])([#b]?)(-?\d)', s)
    return NOTE[m[1].upper()] + {'#': 1, 'b': -1, '': 0}[m[2]] + 12 * (int(m[3]) + 1)
def hz(m): return 440 * 2 ** ((m - 69) / 12)

def f0(x, near=None, lo=25, hi=4200):
    """Pitch by normalised autocorrelation on the steady part; `near` = expected midi number (any octave)."""
    n = min(len(x), n_(1.2)); s = min(n_(.12), max(0, len(x) - n_(.3))); y = x[s:s + n]
    y = y[: n_(.5)] * np.hanning(len(y[: n_(.5)]))
    F = np.abs(np.fft.rfft(y, 1 << 17)); f = np.fft.rfftfreq(1 << 17, 1 / SR)
    if near is None:
        r = np.fft.irfft(F ** 2)[: SR // lo]; r /= r[0]; a = int(SR / hi)
        k = a + int(np.argmax(r[a:])); return SR / k
    best, bs = None, -1
    for o in range(-3, 4):
        c = hz(near + 12 * o)
        if not lo < c < hi: continue
        for d in np.linspace(-1.2, 1.2, 97):
            g = c * 2 ** (d / 12); s_ = 0; w_ = 0
            for h in range(1, 7):
                if g * h > 9000: break
                w = 1 / h ** .5; s_ += w * np.log1p(F[int(round(g * h / f[1]))] / (F.max() * .01)); w_ += w
            # penalise when the energy sits between the harmonics (octave too low)
            odd = sum(np.log1p(F[int(round(g * (h + .5) / f[1]))] / (F.max() * .01)) for h in range(0, 4)) / 4
            v = s_ / w_ - odd * .9
            if v > bs: best, bs = g, v
    return best

@njit(cache=True)
def _read(x, pos0, inc, n):
    """Cubic interpolation of one channel."""
    out = np.zeros(n); L = len(x)
    p = pos0
    for i in range(n):
        k = int(p); f = p - k
        if k + 2 >= L: break
        a = x[k - 1] if k > 0 else x[0]; b = x[k]; c = x[k + 1]; d = x[k + 2]
        out[i] = b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
        p += inc[i] if len(inc) > 1 else inc[0]
    return out

class Zone:
    __slots__ = ('path', 'root', 'lay', 'data', 'gain', 'loop')
    def __init__(s, path, root, lay): s.path, s.root, s.lay, s.data, s.gain, s.loop = path, root, lay, None, 1.0, None
    def get(s):
        if s.data is None:
            x, sr = sf.read(s.path, always_2d=True)
            if x.shape[1] == 1: x = np.repeat(x, 2, 1)
            x = x[:, :2].astype(float)
            if sr != SR: x = resamp(x, sr / SR)
            e = np.abs(x).max(1); i = np.flatnonzero(e > max(e.max() * .015, 1e-4))
            if len(i): x = x[max(0, i[0] - n_(.004)):]
            m = min(len(x), n_(.003)); x[:m] *= np.linspace(0, 1, m)[:, None]
            s.data = x
        return s.data

class Inst:
    """gain in dB, pan -1..1, att/rel in s, tune in cents, width 0..1, sustain: loops the steady part for long notes."""
    def __init__(s, zones, gain=0, att=0.0, rel=.12, vel=.8, tune=0, sustain=False, width=1.0, start=0.0, dark=0.0, level=True, roots=None, pitched=True, maxlen=None):
        s.z = zones; s.gain, s.att, s.rel, s.vel, s.tune, s.sustain, s.width, s.start, s.dark, s.pitched, s.maxlen = gain, att, rel, vel, tune, sustain, width, start, dark, pitched, maxlen
        s.rr = {}; s.lays = sorted({z.lay for z in zones})
        if level: s.level()
    def level(s):
        """Bring all zones of one layer to a similar loudness; keeps natural differences between layers small and controlled by velocity."""
        for z in s.z:
            x = z.get(); w = x[: n_(1.0)]
            e = np.sqrt((np.convolve((w ** 2).sum(1), np.ones(n_(.05)) / n_(.05), 'same')).max())
            z.gain = .16 / max(e, 1e-5)

    def pick(s, m, v):
        li = s.lays[min(len(s.lays) - 1, int(v * len(s.lays) * .999))]
        c = [z for z in s.z if z.lay == li] or s.z
        d = min(abs(z.root - m) for z in c); near = [z for z in c if abs(z.root - m) < d + .8]
        k = (round(near[0].root), li); i = s.rr.get(k, -1) + 1; s.rr[k] = i
        return near[i % len(near)]

    def note(s, m, dur, v=.8, bend=None, vib=None, r=None):
        """One note as stereo audio. bend: [(t, semitones)...], vib: (depth semis, rate Hz, delay s)."""
        z = s.pick(m, v); x = z.get()
        base = 2 ** ((m - z.root + s.tune / 100) / 12) if s.pitched else 2 ** ((m or 0) / 12)
        n = n_(dur + s.rel); inc = np.array([base])
        if bend or vib:
            t = np.arange(n) / SR; sm = np.zeros(n)
            if bend: sm += np.interp(t, [b[0] for b in bend], [b[1] for b in bend])
            if vib: sm += vib[0] * np.sin(2 * np.pi * vib[1] * t + rng.uniform(0, 1)) * np.clip((t - vib[2]) / .25, 0, 1)
            inc = base * 2 ** (sm / 12)
        st0 = s.start * SR
        src = x
        need = st0 + n * base * 1.1
        if s.sustain and need > len(x) * .85: src = _extend(z, x, int(need) + SR)
        y = np.stack([_read(src[:, 0], st0, inc, n), _read(src[:, 1], st0, inc, n)], 1)
        a = n_(max(s.att, .0008)); y[:a] *= (np.sin(np.linspace(0, np.pi / 2, a)) ** 2)[:, None]
        rl = n_(s.rel); y[-rl:] *= (np.cos(np.linspace(0, np.pi / 2, rl)) ** 2)[:, None]
        if s.width < 1: mm = y.mean(1, keepdims=True); y = mm + (y - mm) * s.width
        if s.dark: y = eq(y, ('lp', 1200 + (18000 - 1200) * (v ** s.dark)))
        return y * z.gain * db(s.gain + 20 * math.log10(max(v, .02)) * .9)

def _extend(z, x, n):
    """Long notes: repeat the steady middle with wide crossfades."""
    if z.loop is None or len(z.loop) < n:
        e = follow(x, .02, .2); pk = e.max(); L = len(x)
        a = int(L * .25); ok = np.flatnonzero(e > pk * .35); b = min(ok[-1] if len(ok) else L, int(L * .82))
        a = min(a, int(b * .5)); xf = int((b - a) * .4); out = [x[:b]]; tot = b
        w = np.linspace(0, np.pi / 2, xf)[:, None]; cur = x[:b].copy()
        while len(cur) < n:
            seg = x[a:b].copy(); cur[-xf:] = cur[-xf:] * np.cos(w) + seg[:xf] * np.sin(w); cur = np.concatenate([cur, seg[xf:]])
        z.loop = cur
    return z.loop

# ------------------------------------------------------------------ building instruments from folders
_pc = CACHE + 'pitch.json'
_pitch = json.load(open(_pc)) if os.path.exists(_pc) else {}
def save_pitch(): json.dump(_pitch, open(_pc, 'w'))

def rootof(path, name):
    k = path[len(DL):] if path.startswith(DL) else path
    if k not in _pitch:
        x, sr = sf.read(path, always_2d=True); x = x.mean(1)
        x = resamp(x, sr / SR) if sr != SR else x
        x = trim(x, -30); _pitch[k] = 69 + 12 * math.log2(f0(x, midi(name) if name else None) / 440)
    return _pitch[k]

def pitched(pattern, rx, lay=None, **kw):
    """rx must have a named group n (note) and may have v (layer)."""
    zs = []; nom = []
    for p in sorted(glob.glob(DL + pattern)):
        m = re.search(rx, os.path.basename(p))
        if not m: continue
        g = m.groupdict(); v = g.get('v'); v = (lay or {}).get(v, v) if v is not None else 0
        try: v = int(v)
        except (TypeError, ValueError): v = 0
        zs.append(Zone(p, rootof(p, g['n']), v)); nom.append(midi(g['n']))
    if not zs: raise SystemExit('no samples: ' + pattern)
    # sets name their octaves differently; the majority offset is right, a lone outlier is a misread pitch
    off = [round(z.root - k) for z, k in zip(zs, nom)]; o = max(set(off), key=off.count)
    for z, k, f in zip(zs, nom, off):
        if f != o or abs(z.root - k - o) > .45: z.root = float(k + o)
    save_pitch(); return Inst(zs, **kw)

def hits(pattern, rx=None, **kw):
    """Unpitched: every file is a round robin, group v = layer."""
    zs = []
    for p in sorted(glob.glob(DL + pattern)):
        m = re.search(rx, os.path.basename(p)) if rx else None
        if rx and not m: continue
        v = int(m.groupdict().get('v') or 0) if m else 0
        zs.append(Zone(p, 60, v))
    if max((z.lay for z in zs), default=0) > 9:   # dozens of layers: three neighbours take turns
        for z in zs: z.lay = (z.lay - 1) // 3 + 1
    if not zs: raise SystemExit('no samples: ' + pattern)
    kw.setdefault('rel', .05); return Inst(zs, pitched=False, **kw)

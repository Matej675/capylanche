"""Small audio toolbox used by all build scripts. Arrays are float64, mono (n,) or stereo (n,2), at 48 kHz."""
import os, subprocess, math
import numpy as np
import soundfile as sf
from scipy import signal
from numba import njit

SR = 48000
rng = np.random.default_rng(7)

def seed(s):
    global rng
    rng = np.random.default_rng(s)

# ------------------------------------------------------------------ basics
def db(x): return 10 ** (x / 20)
def todb(x): return 20 * np.log10(max(x, 1e-9))
def n_(s): return int(round(s * SR))
def st(x): return x if x.ndim == 2 else np.stack([x, x], 1)
def mono(x): return x if x.ndim == 1 else x.mean(1)
def silence(s, ch=1): return np.zeros(n_(s)) if ch == 1 else np.zeros((n_(s), 2))
def peak(x): return float(np.abs(x).max()) if len(x) else 0.0
def rms(x): return float(np.sqrt(np.mean(x ** 2))) if len(x) else 0.0

def read(path, t0=0.0, t1=None, chan='mono'):
    x, sr = sf.read(path, always_2d=True)
    x = x[int(t0 * sr): None if t1 is None else int(t1 * sr)]
    x = x.mean(1) if chan == 'mono' else (x if x.shape[1] == 2 else np.repeat(x[:, :1], 2, 1))
    return resamp(x, sr / SR) if sr != SR else x.astype(float)

def resamp(x, ratio):
    """Varispeed: ratio 2 = twice as fast and an octave up. Band-limited."""
    if abs(ratio - 1) < 1e-6: return x.copy()
    from fractions import Fraction
    f = Fraction(1 / ratio).limit_denominator(480)
    return signal.resample_poly(x, f.numerator, f.denominator, axis=0)

def stretch(x, factor=1.0, semis=0.0):
    """Change length and/or pitch independently (factor 2 = twice as short)."""
    import pedalboard
    y = pedalboard.time_stretch(st(x).T.astype(np.float32), SR, stretch_factor=factor, pitch_shift_in_semitones=semis, high_quality=True)
    y = y.T.astype(float)
    return y.mean(1) if x.ndim == 1 else y

def shape(x, e): return x * (e if x.ndim == 1 else e[:, None])

def fade(x, i=0.003, o=0.02, curve=1.0):
    x = x.copy(); n = len(x); a, b = min(n, n_(i)), min(n, n_(o))
    if a > 0: x[:a] = shape(x[:a], np.sin(np.linspace(0, np.pi / 2, a)) ** (2 * curve))
    if b > 0: x[-b:] = shape(x[-b:], np.cos(np.linspace(0, np.pi / 2, b)) ** (2 * curve))
    return x

def env(points, n):
    """Piecewise linear envelope from [(time s, value), ...]."""
    t = np.arange(n) / SR
    return np.interp(t, [p[0] for p in points], [p[1] for p in points])

def decay(n, t60, a=0.001):
    t = np.arange(n) / SR
    return np.exp(-6.91 * t / t60) * np.minimum(1, t / max(a, 1e-5))

def trim(x, thr=-45, pre=0.002, post=0.02):
    e = np.abs(mono(x)); p = e.max() * db(thr)
    i = np.flatnonzero(e > p)
    if not len(i): return x
    return x[max(0, i[0] - n_(pre)): i[-1] + n_(post)]

def pad(x, n):
    if len(x) >= n: return x[:n]
    return np.concatenate([x, np.zeros((n - len(x),) + x.shape[1:])])

def norm(x, level=-1.0): return x * (db(level) / max(peak(x), 1e-9))

def mix(parts, length=None):
    """parts: (signal, start s, gain dB[, pan -1..1]). Stereo if any part is stereo or panned."""
    stereo = any(p[0].ndim == 2 or (len(p) > 3 and p[3]) for p in parts)
    n = max(n_(p[1]) + len(p[0]) for p in parts) if length is None else n_(length)
    out = np.zeros((n, 2)) if stereo else np.zeros(n)
    for p in parts:
        x, t, g = p[0], n_(p[1]), db(p[2])
        if stereo: x = panned(x, p[3] if len(p) > 3 else 0)
        x = x[max(0, -t):]; t = max(0, t); m = min(len(x), n - t)
        if m > 0: out[t:t + m] += x[:m] * g
    return out

def panned(x, p):
    if x.ndim == 2:
        if not p: return x
        l, r = math.cos((p + 1) * math.pi / 4) * 2 ** .5, math.sin((p + 1) * math.pi / 4) * 2 ** .5
        return x * np.array([min(l, 1.2), min(r, 1.2)])
    return np.stack([x * math.cos((p + 1) * math.pi / 4), x * math.sin((p + 1) * math.pi / 4)], 1) * 2 ** .5

# ------------------------------------------------------------------ filters (RBJ biquads)
def _bq(kind, f, q=0.707, g=0.0):
    w = 2 * np.pi * min(f, SR * 0.49) / SR; A = 10 ** (g / 40); c, s = np.cos(w), np.sin(w); al = s / (2 * q)
    if kind == 'lp': b, a = [(1 - c) / 2, 1 - c, (1 - c) / 2], [1 + al, -2 * c, 1 - al]
    elif kind == 'hp': b, a = [(1 + c) / 2, -(1 + c), (1 + c) / 2], [1 + al, -2 * c, 1 - al]
    elif kind == 'bp': b, a = [al, 0, -al], [1 + al, -2 * c, 1 - al]
    elif kind == 'pk': b, a = [1 + al * A, -2 * c, 1 - al * A], [1 + al / A, -2 * c, 1 - al / A]
    elif kind == 'ls':
        r = 2 * np.sqrt(A) * al
        b, a = [A * ((A + 1) - (A - 1) * c + r), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - r)], [(A + 1) + (A - 1) * c + r, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - r]
    elif kind == 'hs':
        r = 2 * np.sqrt(A) * al
        b, a = [A * ((A + 1) + (A - 1) * c + r), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - r)], [(A + 1) - (A - 1) * c + r, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - r]
    b, a = np.array(b) / a[0], np.array(a) / a[0]
    return np.concatenate([b, a])

def eq(x, *bands):
    """bands: ('hp',80), ('lp',9000), ('pk',300,q,gain), ('ls',120,gain), ('hs',6000,gain); add a trailing 2 to hp/lp for 24 dB/oct."""
    sos = []
    for b in bands:
        k = b[0]
        if k in ('hp', 'lp'):
            if len(b) > 2 and b[2] == 2: sos += [_bq(k, b[1], .541), _bq(k, b[1], 1.307)]
            else: sos.append(_bq(k, b[1], b[2] if len(b) > 2 else .707))
        elif k == 'bp': sos.append(_bq('bp', b[1], b[2]))
        elif k == 'pk': sos.append(_bq('pk', b[1], b[2], b[3]))
        else: sos.append(_bq(k, b[1], .707, b[2]))
    return signal.sosfilt(np.array(sos), x, axis=0)

@njit(cache=True)
def _svf(x, f, q, mode, sr):
    ic1 = 0.0; ic2 = 0.0; out = np.empty_like(x)
    for i in range(len(x)):
        g = math.tan(math.pi * min(f[i], sr * .45) / sr); k = 1 / q[i]
        a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2
        v3 = x[i] - ic2; v1 = a1 * ic1 + a2 * v3; v2 = ic2 + a2 * ic1 + a3 * v3
        ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2
        out[i] = v2 if mode == 0 else (x[i] - k * v1 - v2 if mode == 1 else v1 * k)
    return out

def sweep(x, f, q=0.8, mode='lp'):
    """Time-varying filter. f, q: arrays or numbers."""
    n = len(x); f = np.broadcast_to(np.asarray(f, float), n).copy(); q = np.broadcast_to(np.asarray(q, float), n).copy()
    m = {'lp': 0, 'hp': 1, 'bp': 2}[mode]
    if x.ndim == 2: return np.stack([_svf(x[:, 0].copy(), f, q, m, SR), _svf(x[:, 1].copy(), f, q, m, SR)], 1)
    return _svf(x.astype(float).copy(), f, q, m, SR)

# ------------------------------------------------------------------ dynamics
@njit(cache=True)
def _comp(lev, thr, ratio, att, rel, knee):
    g = np.empty(len(lev)); e = 0.0
    for i in range(len(lev)):
        o = lev[i] - thr
        if o <= -knee / 2: t = 0.0
        elif o < knee / 2: t = (1 - 1 / ratio) * (o + knee / 2) ** 2 / (2 * knee)
        else: t = (1 - 1 / ratio) * o
        c = att if t > e else rel
        e = c * e + (1 - c) * t
        g[i] = e
    return g

def comp(x, thr=-18, ratio=3, att=0.01, rel=0.12, knee=6, makeup=0.0, key=None, wet=1.0, hpkey=0):
    k = mono(x if key is None else key)
    if hpkey: k = eq(k, ('hp', hpkey))
    lev = 20 * np.log10(np.abs(k) + 1e-6)
    g = _comp(lev, thr, ratio, math.exp(-1 / (att * SR)), math.exp(-1 / (rel * SR)), knee)
    y = shape(x, 10 ** ((-g + makeup) / 20))
    return y if wet >= 1 else x * (1 - wet) + y * wet

def limit(x, ceil=-1.0, rel=0.08, look=0.003):
    """Look-ahead limiter working on 4x oversampled peaks, so the true peak stays under the ceiling."""
    m = np.abs(st(x)).max(1)
    up = np.abs(signal.resample_poly(st(x), 4, 1, axis=0)).max(1)
    up = up[: len(m) * 4].reshape(-1, 4).max(1); m = np.maximum(m, up)
    c = db(ceil); need = np.minimum(1, c / np.maximum(m, 1e-9))
    L = max(1, n_(look))
    from scipy.ndimage import minimum_filter1d, uniform_filter1d
    g = minimum_filter1d(need, 2 * L + 1)
    g = _release(g, math.exp(-1 / (rel * SR)))
    g = uniform_filter1d(g, L)
    return shape(x, g)

@njit(cache=True)
def _release(g, c):
    out = np.empty_like(g); e = 1.0
    for i in range(len(g)):
        e = g[i] if g[i] < e else c * e + (1 - c) * g[i]
        out[i] = e
    return out

def sat(x, drive=6, asym=0.0):
    """Soft saturation, level compensated, 2x oversampled."""
    k = db(drive); u = signal.resample_poly(x, 2, 1, axis=0) * k
    y = np.tanh(u + asym) - np.tanh(asym)
    y = signal.resample_poly(y, 1, 2, axis=0)[: len(x)]
    return y / max(np.tanh(k * max(peak(x), 1e-6)) / max(peak(x), 1e-6), 1e-9) if peak(x) > 0 else y

def transient(x, attack=6.0, sustain=0.0):
    """Transient shaper: dB of boost for attack and sustain."""
    e = np.abs(mono(x))
    f = lambda a, r: _follow(e, math.exp(-1 / (a * SR)), math.exp(-1 / (r * SR)))
    fast, slow = f(.0008, .04), f(.02, .04)
    d = np.clip(20 * np.log10((fast + 1e-5) / (slow + 1e-5)) / 12, 0, 1)
    s1, s2 = f(.0008, .02), f(.0008, .3)
    s = np.clip(20 * np.log10((s2 + 1e-5) / (s1 + 1e-5)) / 12, 0, 1)
    return shape(x, 10 ** ((attack * d + sustain * s) / 20))

@njit(cache=True)
def _follow(x, a, r):
    e = 0.0; out = np.empty_like(x)
    for i in range(len(x)):
        c = a if x[i] > e else r
        e = c * e + (1 - c) * x[i]; out[i] = e
    return out

def follow(x, a=.005, r=.05): return _follow(np.abs(mono(x)), math.exp(-1 / (a * SR)), math.exp(-1 / (r * SR)))

# ------------------------------------------------------------------ noise, synthesis
def white(s, ch=1): return rng.standard_normal(n_(s) if ch == 1 else (n_(s), 2)) * .3
def colored(s, slope=-3.0, ch=1):
    """slope in dB per octave: -3 pink, -6 brown."""
    x = white(s, ch); n = len(x); F = np.fft.rfft(x, axis=0); f = np.maximum(np.fft.rfftfreq(n, 1 / SR), 20)
    w = (f / 1000) ** (slope / 6.02); F = F * (w if ch == 1 else w[:, None])
    y = np.fft.irfft(F, n, axis=0); return y / y.std() * .2

def tone(f, n, ph=0.0):
    """Sine with a frequency array or number."""
    f = np.broadcast_to(np.asarray(f, float), n)
    return np.sin(2 * np.pi * np.cumsum(f) / SR + ph)

def modes(n, parts, hit=0.0008):
    """Struck resonant body: parts = (freq, gain, t60)."""
    t = np.arange(n) / SR; y = np.zeros(n)
    for f, g, d in parts:
        if f < SR * .45: y += g * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28)) * np.exp(-6.91 * t / d)
    return y * np.minimum(1, t / hit)

def slow(n, hz, lo=0.0, hi=1.0, wrap=False):
    """Smooth random curve between lo and hi."""
    k = max(4, int(n / SR * hz) + 3); p = rng.uniform(0, 1, k)
    if wrap: p[-1] = p[0]
    from scipy.interpolate import PchipInterpolator
    y = PchipInterpolator(np.linspace(0, n, k), p)(np.arange(n))
    return lo + (hi - lo) * y

def grains(src, dur, rate, gl=(.02, .08), pitch=(.8, 1.25), gain=(-12, 0), ch=1, dens=None):
    """Granular texture from a recording: random slices, windowed, scattered."""
    n = n_(dur); out = np.zeros(n) if ch == 1 else np.zeros((n, 2)); src = mono(src)
    for _ in range(int(dur * rate)):
        t = rng.uniform(0, 1)
        if dens is not None and rng.uniform() > dens(t): continue
        r = rng.uniform(*pitch); L = n_(rng.uniform(*gl)); need = int(L * r) + 2
        if len(src) <= need: continue
        s = rng.integers(0, len(src) - need); g = np.interp(np.arange(L) * r, np.arange(need), src[s:s + need]) * np.hanning(L) * db(rng.uniform(*gain))
        p = int(t * n)
        idx = (p + np.arange(L)) % n
        if ch == 1: out[idx] += g
        else:
            a = rng.uniform(0, np.pi / 2); out[idx, 0] += g * np.cos(a); out[idx, 1] += g * np.sin(a)
    return out

# ------------------------------------------------------------------ space
def ir_room(t60=1.2, pre=0.01, bright=6000, dens=1.0, width=1.0, early=(), low=1.0, s=None):
    """Stereo reverb tail: decorrelated noise with frequency-dependent decay plus early reflections."""
    n = n_(s or t60 * 1.1); out = np.zeros((n, 2)); t = np.arange(n) / SR
    bands = [(0, 250, t60 * 1.15 * low), (250, 1000, t60), (1000, 4000, t60 * .75), (4000, 20000, t60 * .42)]
    for c in range(2):
        w = rng.standard_normal(n)
        F = np.fft.rfft(w); f = np.fft.rfftfreq(n, 1 / SR)
        for lo, hi, d in bands:
            m = 1 / (1 + (np.maximum(f, 1) / max(hi, 1)) ** 8) * (1 if lo == 0 else 1 / (1 + (lo / np.maximum(f, 1)) ** 8))
            out[:, c] += np.fft.irfft(F * m, n) * np.exp(-6.91 * t / d)
    out = eq(out, ('lp', bright)); out *= np.minimum(1, t / .012)[:, None]
    p = n_(pre); out = np.concatenate([np.zeros((p, 2)), out])[:n]
    if width < 1: m = out.mean(1, keepdims=True); out = m + (out - m) * width
    out /= np.sqrt((out ** 2).sum(0)).mean()
    for d, g, pan in early:
        i = n_(d)
        if i < n: out[i] += g * np.array([math.cos((pan + 1) * math.pi / 4), math.sin((pan + 1) * math.pi / 4)])
    return out

def conv(x, ir, wet=-12.0, dry=0.0, tail=True):
    y = signal.fftconvolve(st(x), st(ir), axes=0)
    d = pad(st(x), len(y)); o = d * db(dry) + y * db(wet)
    return o if tail else o[: len(x)]

def widen(x, ms=11.0, amt=.5):
    """Mono to gentle stereo without phase trouble in mono: mid/side with a delayed side."""
    m = mono(x); d = n_(ms / 1000); s = np.concatenate([np.zeros(d), m[:-d]]) if d < len(m) else m * 0
    s = eq(s, ('hp', 300)) * amt
    return np.stack([m + s, m - s], 1) / (1 + amt * .3)

# ------------------------------------------------------------------ loops and cleaning
def loopify(x, xf=0.4):
    """Fold the end over the start with an equal-power crossfade. Result is len - xf long and has no seam."""
    f = min(n_(xf), len(x) // 3); n = len(x) - f
    y = x[:n].copy(); a = np.linspace(0, np.pi / 2, f)
    y[:f] = shape(x[:f], np.sin(a)) + shape(x[n:n + f], np.cos(a))
    return y

def flatten(x, win=.25, amt=1.0):
    """Even out slow loudness changes so a loop does not pump."""
    e = np.sqrt(np.maximum(signal.fftconvolve(mono(x) ** 2, np.hanning(n_(win)) / np.hanning(n_(win)).sum(), 'same'), 1e-10))
    return shape(x, (np.median(e) / np.maximum(e, np.median(e) * .15)) ** amt)

def denoise(x, noise, strength=1.4, floor=-22):
    """Spectral gate against a noise sample from the same recording."""
    nf = 1024; f, t, N = signal.stft(noise, SR, nperseg=nf); mu = np.abs(N).mean(1, keepdims=True); sd = np.abs(N).std(1, keepdims=True)
    f, t, X = signal.stft(x, SR, nperseg=nf); mag = np.abs(X)
    g = np.clip((mag - strength * (mu + sd)) / np.maximum(mag, 1e-9), 0, 1)
    from scipy.ndimage import uniform_filter
    g = np.maximum(uniform_filter(g, (3, 3)), db(floor))
    _, y = signal.istft(X * g, SR, nperseg=nf); return pad(y, len(x))

def onsets(x, thr=-26, gap=.12):
    e = follow(x, .001, .03); p = e.max() * db(thr); out = []; last = -9
    for i in range(1, len(e), 48):
        if e[i] > p and e[max(0, i - 480)] < e[i] * .35 and i / SR - last > gap: out.append(i / SR); last = i / SR
    return out

# ------------------------------------------------------------------ measuring and writing
def truepeak(x): return todb(np.abs(signal.resample_poly(x, 4, 1, axis=0)).max())
def lufs(x):
    import pyloudnorm, warnings
    x = st(x)
    if len(x) < SR * .45: x = np.concatenate([x, np.zeros((n_(.45) - len(x), 2))])
    with warnings.catch_warnings():
        warnings.simplefilter('ignore'); return float(pyloudnorm.Meter(SR).integrated_loudness(x))
def loudmax(x):
    """Loudest 100 ms, K-weighted: how loud a short effect feels."""
    y = eq(st(x), ('hs', 1500, 4.0), ('hp', 38)); e = (y ** 2).sum(1); w = min(len(e), n_(.1))
    return -0.69 + 10 * math.log10(max(np.convolve(e, np.ones(w) / n_(.1), 'valid').max(), 1e-12))

def write_ogg(path, x, q=4):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    x = np.asarray(x, np.float32); ch = 1 if x.ndim == 1 else 2
    p = subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-c:a', 'libvorbis', '-q:a', str(q), '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', path], input=x.tobytes(), capture_output=True)
    if p.returncode: raise RuntimeError(p.stderr.decode())

def write_wav(path, x): os.makedirs(os.path.dirname(path), exist_ok=True); sf.write(path, x, SR, subtype='FLOAT')

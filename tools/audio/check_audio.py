"""Checks everything in public/audio against src/audio/bank.gen.ts and sounds.ts: exit code 1 if anything is off.
Peak, clipping, DC, loudness per kind, silence at the start, loop seams, equal stem lengths, all names present, total size, a simulated busy race mix.
Usage: python check_audio.py [-v]"""
import re, sys, io, os, math, warnings
import numpy as np, soundfile as sf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dsp import SR, st, mono, eq, lufs, loudmax, truepeak, todb, db, follow
warnings.filterwarnings('ignore')
ROOT = os.path.abspath(os.path.dirname(__file__) + '/../..'); PUB = ROOT + '/public/audio/'; bad = []; V = '-v' in sys.argv
def fail(m): bad.append(m); print('  FAIL', m)
def dec(b):
    x, sr = sf.read(io.BytesIO(b), always_2d=True); assert sr == SR, f'sample rate {sr}'; return x[:, 0] if x.shape[1] == 1 else x
def seam(x, w=.02):
    """Seam of a loop: the jump over the edge against the jumps inside, and the level just before and after."""
    m = mono(x); d = np.abs(np.diff(m)); j = abs(m[0] - m[-1]) / max(np.percentile(d, 99.9), 1e-9); k = int(.1 * SR); c = lambda v: 20 * math.log10(np.sqrt((v ** 2).mean()) + 1e-7)
    blocks = [c(m[i:i + k]) for i in range(0, len(m) - k, k)]; step = abs(c(m[:k]) - c(m[-k:])); inside = np.abs(np.diff(blocks)).max(); return j, step, max(inside, 1.5)

src = open(ROOT + '/src/audio/bank.gen.ts').read(); snd = open(ROOT + '/src/audio/sounds.ts').read(); clips = {}
for bank in ('ui', 'race'):
    m = re.search(bank + r": \{ file: '([^']+)', bytes: (\d+), clips: \[(.*?)\n  \] \}", src, re.S); data = open(PUB + m[1], 'rb').read()
    if len(data) != int(m[2]): fail(f'{m[1]}: {len(data)} bytes, index says {m[2]}')
    for n, i, o, l in re.findall(r"\['(\w+)',(\d+),(\d+),(\d+)\]", m[3]): clips.setdefault(n, []).append(dec(data[int(o):int(o) + int(l)]))
def names(block): return re.findall(r'(\w+): *\w+\(', re.search(r'export const ' + block + r' = \{(.*?)\n\}', snd, re.S)[1])
S_, L_ = names('SFX'), names('LOOPS'); need = S_ + ['lp_' + n for n in L_] + ['vs_' + c for c in 'miso bruno pipa yuki tango olga pepper sunny'.split()] + ['vo_' + m for m in 'happy hit surprised smug grunt trick sleepy cheer'.split()] + ['st_' + m for m in 'countdown win finish record'.split()] + ['ir_' + m for m in 'open forest cave mine'.split()]
print(f'{len(S_)} effects, {len(L_)} loops, {sum(len(v) for v in clips.values())} clips, {sum(len(v) for k, v in clips.items() if k[:3] in ("vo_", "vs_"))} voices')
for n in need:
    if n not in clips: fail('missing ' + n)
RANGE = {'sfx': (-22, -7), 'vo_': (-16, -10), 'vs_': (-16, -10), 'st_': (-13, -9)}
for n, vs in sorted(clips.items()):
    for i, x in enumerate(vs):
        k = n[:3]; tag = f'{n}.{i}'; tp = truepeak(x); dc = np.abs(np.atleast_1d(x.mean(0))).max()
        if tp > -.5: fail(f'{tag}: true peak {tp:.1f} dB')
        if (np.abs(x) > .999).sum() > 2: fail(f'{tag}: clipped')
        if dc > .004: fail(f'{tag}: DC {dc:.4f}')
        if k == 'lp_':
            x = x[int(.05 * SR): -int(.05 * SR)]   # LOOP_PAD
            l = lufs(np.concatenate([x, x])); j, step, ins = seam(x)
            if not -26 <= l <= -13: fail(f'{tag}: loop loudness {l:.1f} LUFS')
            if j > 2.5 and abs(np.diff(mono(x)[[0, -1]])[0]) > .004: fail(f'{tag}: click at the loop point ({j:.1f} x normal)')
            if step > ins + 2.5: fail(f'{tag}: level jumps {step:.1f} dB at the loop point (usual {ins:.1f})')
            if V: print(f'{tag:20s} {len(x) / SR:5.2f}s {l:6.1f} LUFS peak {tp:5.1f} seam {j:.2f} step {step:.1f}/{ins:.1f}')
        elif k != 'ir_':
            l = loudmax(x); lo, hi = RANGE.get(k, RANGE['sfx']); e = follow(x, .001, .01); on = np.flatnonzero(e > e.max() * .05)[0] / SR; end = np.abs(x[-48:]).max()
            if not lo <= l <= hi: fail(f'{tag}: loudness {l:.1f}, wanted {lo}..{hi}')
            if on > .12 and n not in ('crowdBurst', 'explosionFar', 'explosionEcho', 'yetiSwat', 'avalancheStart', 'icicleFall', 'slipstream', 'bridgeCollapse'): fail(f'{tag}: starts {on * 1000:.0f} ms late')
            if end > .02: fail(f'{tag}: cut off at the end')
            if V: print(f'{tag:20s} {len(x) / SR:5.2f}s loud {l:6.1f} peak {tp:5.1f} onset {on * 1000:.0f} ms')
total = sum(os.path.getsize(os.path.join(d, f)) for d, _, fs in os.walk(PUB) for f in fs); peak_mix = None
for k, body in re.findall(r"^  (\w+): \{ bpm: .*?seconds: ([\d.]+), stems: .*$", src, re.M): pass
for line in re.findall(r"^  \w+: \{ bpm: .*$", src, re.M):
    k = line.split(':')[0].strip(); sec = float(re.search(r'seconds: ([\d.]+)', line)[1]); files = re.findall(r"(\w+): \{ file: '([^']+)'", line)
    if not files: fail(f'{k}: no music'); continue
    if k in ('aurora', 'smoking') and files[0][1].startswith('music/peak'): print(f'music {k}: uses the Thunder Peak music'); continue
    x = {n: dec(open(PUB + f, 'rb').read()) for n, f in files}; ls = {len(v) for v in x.values()}
    if len(ls) > 1 or abs(ls.copy().pop() / SR - sec) > .001: fail(f'{k}: stem lengths {ls}, index says {sec}')
    for n, v in x.items():
        j, step, ins = seam(v); tp = truepeak(v); l = lufs(v); print(f'music {k:8s} {n:10s} {len(v) / SR:6.2f}s {l:6.1f} LUFS peak {tp:5.1f} seam {j:.2f} step {step:.1f}/{ins:.1f}')
        if tp > -.3: fail(f'{k} {n}: true peak {tp:.1f}')
        if j > 2.5 or step > ins + 3: fail(f'{k} {n}: audible seam')
    if 'lead2' in x:   # the other set of tunes: the same balance
        y = sum(x[n] for n in ('base', 'lead2', 'intense')); l = lufs(y); tp = truepeak(y); print(f'music {k:8s} with the second tunes {l:6.1f} LUFS peak {tp:5.1f}')
        if not -19 <= l <= -13.5 or tp > .5: fail(f'{k}: mix with the second tunes at {l:.1f} LUFS, peak {tp:.1f}')
    full = sum(v for n, v in x.items() if n not in ('avalanche', 'ice', 'village', 'lead2')); l = lufs(full); tp = truepeak(full); print(f'music {k:8s} together            {l:6.1f} LUFS peak {tp:5.1f}')
    if not -19 <= l <= -13.5: fail(f'{k}: mix at {l:.1f} LUFS')
    if tp > 0: fail(f'{k}: mix clips ({tp:.1f})')
    if k == 'peak':
        peak_mix = full
        for nm, mix in (('in the ice cave', .5 * x['base'] + .55 * x['lead'] + x['ice']), ('on the glacier', x['base'] + x['lead'] + .5 * x['ice']), ('in the village', full + x['village'])):
            l = lufs(mix); tp = truepeak(mix); print(f'music {k:8s} {nm:18s}  {l:6.1f} LUFS peak {tp:5.1f}')
            if not -19 <= l <= -12.5 or tp > 1.5: fail(f'{k} {nm}: mix at {l:.1f} LUFS, peak {tp:.1f}')
if peak_mix is not None:
    # a wild moment: leading player drifting on snow with wind, two explosions, rocket, voices; volumes as in the engine's tables
    n = 12 * SR; y = st(peak_mix[20 * SR:20 * SR + n]) * db(-6); r = np.random.default_rng(1)
    def put(name, t, g):
        global y
        x = st(clips[name][0]); p = int(t * SR); m = min(len(x), n - p); y[p:p + m] += x[:m] * db(g)
    for nm, g in (('lp_snow', -3), ('lp_wind', -5), ('lp_drift', -4), ('lp_boost', -5)): x = st(clips[nm][0]); y += np.tile(x, (n // len(x) + 1, 1))[:n] * db(g)
    for t in np.arange(.5, 11, .9): put(['explosion', 'rpgLaunch', 'landHard', 'boostBig', 'bumpWood', 'vo_hit'][int(r.integers(6))], t, -3)
    print(f'busy race mix before the master limiter: {lufs(y):.1f} LUFS, peak {truepeak(y):.1f} dB')
    if truepeak(y) > 9: fail('race mix needs more than 9 dB of limiting')
print(f'total {total / 1e6:.2f} MB')
if total > 19e6: fail('public/audio is larger than 19 MB')
print('OK' if not bad else f'{len(bad)} problems'); sys.exit(bool(bad))

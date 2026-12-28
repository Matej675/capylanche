"""Composes, plays and mixes all music. Original tunes; the instruments are CC0 sample sets (docs/credits/audio.md).
Usage: make_music.py [menu|podium|results|peak|peak2|places|stingers ...]   without names: everything."""
import sys, json, zlib, time
from orch import *
import dsp
OUT = WORK + '/out/'
CH = {'': (0, 4, 7), 'm': (0, 3, 7), '7': (0, 4, 7, 10), 'm7': (0, 3, 7, 10), 'M7': (0, 4, 7, 11), '6': (0, 4, 7, 9), 'sus': (0, 5, 7), '9': (0, 4, 7, 14)}
def ch(name):
    r = name[:2] if len(name) > 1 and name[1] in '#b' else name[:1]; return midi(r + '3') % 12, CH[name[len(r):]]
def voice(name, lo, n=3):
    """n chord tones upwards from lo, nearest position."""
    r, q = ch(name); pcs = {(r + k) % 12 for k in q}; out = []; m = lo
    while len(out) < n:
        if m % 12 in pcs: out.append(m)
        m += 1
    return out
def root(name, lo): r = ch(name)[0]; return lo + (r - lo) % 12
def below(m, name, gap=3):
    pcs = {(ch(name)[0] + k) % 12 for k in ch(name)[1]}; m -= gap
    while m % 12 not in pcs: m -= 1
    return m
def parse(s):
    """'D5:.5 F#5 r:2' -> [(beat, midi, beats)]; '|' is ignored."""
    b = 0.0; r = []
    for tok in s.replace('|', ' ').split():
        k, _, d = tok.partition(':'); d = float(d or 1)
        if k != 'r': r.append((b, midi(k), d))
        b += d
    return r

DRUM = {'kick', 'snare', 'rim', 'xstick', 'ghost', 'hat', 'hat_half', 'hat_open', 'crash', 'ride', 'ride_bell', 'tomh', 'toml', 'taiko', 'taiko_stk', 'gran', 'tomfl', 'frame', 'cowbell', 'claps', 'tamb', 'tamb_hit', 'sleigh', 'shaker', 'triangle', 'woodblock', 'cabasa', 'belltree', 'suscym', 'gong', 'anvil', 'cajon'}
_cal = {}
def cal(inst):
    """Gain that brings an instrument to the same felt loudness, so that part gains mean something."""
    if inst not in _cal:
        i = I(inst)
        if inst in DRUM: ms = [0]
        else: r = sorted(z.root for z in i.z); ms = [round(r[int(len(r) * q)]) for q in (.3, .5, .7)]
        _cal[inst] = -18 - np.median([loudmax(i.note(m, 5 if inst in ('belltree', 'suscym') else .4, .8)) for m in ms])
    return _cal[inst]

class Song:
    def __init__(s, bpm, bars, beats=4, swing=.5, tail=4.0, loop=True, name='x'):
        s.spb = 60 / bpm; s.bpm = bpm; s.bars = bars; s.beats = beats; s.swing = swing; s.loop = loop
        s.L = n_(bars * beats * s.spb) // 3 * 3; s.N = s.L + n_(tail); s.bus = {}; s.count = 0; seed(zlib.crc32(name.encode()))
    def t(s, bar, beat=0):
        b = bar * s.beats + beat; w = math.floor(b); f = b - w
        f = f / .5 * s.swing if f <= .5 else s.swing + (f - .5) / .5 * (1 - s.swing); return (w + f) * s.spb
    def play(s, bus, inst, bar, beat, m, dur=1, v=.8, g=0, pan=0, hum=.006, **kw):
        t0 = s.t(bar, beat); d = max(.03, s.t(bar, beat + dur) - t0); r = dsp.rng
        x = st(I(inst).note(m, d, float(np.clip(v * (1 + r.normal(0, .05)), .05, 1)), **kw)) * db(g + cal(inst))
        if pan: x = panned(x, pan)
        p = max(0, n_(t0 + r.normal(0, hum))); B = s.bus.setdefault(bus, np.zeros((s.N, 2))); e = min(len(x), s.N - p)
        if e > 0: B[p:p + e] += x[:e]
        s.count += 1
    def tune(s, bus, inst, bar, notes, v=.8, g=0, pan=0, tr=0, leg=.95, harm=None, **kw):
        for b, m, d in (parse(notes) if isinstance(notes, str) else notes):
            m += tr; m = below(m, harm[int(b // s.beats) % len(harm)]) if harm else m
            acc = 1.06 if b % 2 == 0 else .97; s.play(bus, inst, bar, b, m, d * leg if d > .5 else d * min(leg, .85), v * acc, g, pan, **kw)
    def wrap(s, x):
        if not s.loop: return x
        y = x[:s.L].copy(); r = x[s.L:]; y[:len(r)] += r; return y
    def finish(s, bus, lev, chain=(), rev=None, ir=None, cmp=None):
        """Bus treatment: EQ, compression, room, loop wrap, then set to a loudness."""
        x = s.bus[bus]
        if chain: x = eq(x, *chain)
        if cmp: x = comp(x, *cmp)
        if rev is not None: x = x + eq(signal.fftconvolve(x, ir, axes=0)[: s.N], ('hp', 220)) * db(rev)
        x = s.wrap(x); return x * db(lev - lufs(x))

def master(stems, target, ceil=-1.6):
    """One gain curve from the full mix for all stems: they stay in balance and add up cleanly."""
    stems = {k: eq(np.concatenate([v[-SR:], v]), ('pk', 3500, .6, 1.5), ('hs', 6500, 3.5))[SR:] for k, v in stems.items()}   # air
    full = sum(stems.values()); g = db(target - lufs(full)); full = full * g; n = len(full)
    F3 = np.concatenate([full, full]); a = follow(eq(F3, ('hp', 60)), .01, .18); lv = 20 * np.log10(a + 1e-6); gr = np.where(lv > -13, (lv + 13) * -.4, 0)
    y = F3 * db(gr)[:, None]; z = limit(y, ceil); m = np.abs(y).max(1); lim = np.where(m > 1e-4, np.minimum(1, np.abs(z).max(1) / np.maximum(m, 1e-9)), 1)
    from scipy.ndimage import minimum_filter1d, uniform_filter1d
    lim = uniform_filter1d(minimum_filter1d(lim, 384), 256); k = (db(gr) * lim)[n:]
    out = {a_: b * g * k[:, None] for a_, b in stems.items()}
    return {a_: b if truepeak(b) < -1 else limit(np.concatenate([b, b]), -1.3)[n:] for a_, b in out.items()}

# ------------------------------------------------------------------ tunes (all original)
A = 'D5:.5 F#5:.5 A5 G#5:.5 A5:.5 F#5 | B5:1.5 A5:.5 F#5 D5 | E5:.5 F#5:.5 A5 F#5:.5 E5:.5 D5 | E5:2 r:.5 A4:.5 A5:.5 r:.5 | ' \
    'D5:.5 F#5:.5 A5 G#5:.5 A5:.5 F#5 | B5:1.5 D6:.5 C#6:.5 B5:.5 A5 | A5:.5 F#5:.5 G5:.5 A5:.5 F#5:.5 E5:.5 C#5 | D5:2 r:.5 A4:.5 A5:.5 r:.5'
Ac = ['D', 'G', 'D', 'A', 'D', 'G', 'A7', 'D']
B = 'F#5:1.5 D5:.5 B4 F#5 | G5:1.5 F#5:.5 D5:2 | A5:1.5 F#5:.5 D5 A5 | C#6:1.5 B5:.5 A5:2 | D6:1.5 B5:.5 F#5 D6 | B5:1.5 A5:.5 G5 B5 | G5:.5 A5:.5 B5 D6 B5 | C#6 A5 E5 A5'
Bc = ['Bm', 'G', 'D', 'A', 'Bm', 'G', 'Em7', 'A']
Yc = ['D', 'D', 'G', 'D', 'D', 'Bm', 'E7', 'A']
YA = 'A3:.5 D4:.5 F#4 A4:2 | r:4 | B3:.5 D4:.5 G4 B4:2 | r:4 | A3:.5 D4:.5 F#4 A4:2 | r:4 | B3:.5 E4:.5 G#4 B4:2 | r:4'
YB = 'r:4 | F#5:.5 D6:.5 A5:.5 F#5:.5 A5 D5 | r:4 | A5:.5 F#6:.5 D6:.5 A5:.5 F#5 D5 | r:4 | F#5:.5 D6:.5 B5:.5 F#5:.5 B5 D5 | r:4 | A5:.5 E6:.5 C#6:.5 A5:.5 E5 A5'
Cc = ['F', 'Dm', 'Bb', 'C', 'F', 'Dm', 'Bb', 'C', 'Bb', 'C', 'Dm', 'Dm', 'G', 'G', 'A', 'A7']
C = 'C5:2 F5:2 | A5:1.5 G5:.5 F5:2 | D5:1.5 F5:.5 Bb5:2 | G5:3 C5 | C5 F5 A5 C6 | A5:1.5 F5:.5 D5:2 | Bb5:1.5 A5:.5 G5 F5 | G5:3 r | ' \
    'D5:2 F5 Bb5 | C6:1.5 Bb5:.5 G5:2 | A5:2 F5 D5 | A5:3 r | B5:2 G5 D5 | B5:1.5 C6:.5 D6:2 | C#6:2 A5 E5 | A5:3.5 r:.5'
IR = {}
def ir(k):
    if k not in IR:
        seed(5); IR[k] = {'hall': lambda: ir_room(1.7, .022, 5200, early=((.021, 5, -.5), (.034, 4, .5), (.055, 3, 0))), 'room': lambda: ir_room(.75, .008, 6500, early=((.009, 6, -.5), (.017, 5, .5)))}[k](); IR[k] /= np.sqrt((IR[k] ** 2).sum(0).mean())
    return IR[k]

def fill(s, bar, kind=0, bus='drums', v=.9):
    if kind == 0:
        for k in range(8): s.play(bus, 'snare', bar, 2 + k * .25, 0, .25, v * (.45 + .07 * k), -1)
    elif kind == 1:
        for k, d in enumerate(['snare', 'snare', 'tomh', 'tomh', 'toml', 'toml', 'tomfl', 'kick']): s.play(bus, d, bar, 2 + k * .25, 0, .4, v * (.7 + .03 * k), 0, (-.3, -.3, -.1, -.1, .2, .2, .35, 0)[k])
    else:
        for b, d in ((2, 'snare'), (2.75, 'snare'), (3, 'tomh'), (3.5, 'toml'), (3.75, 'snare')): s.play(bus, d, bar, b, 0, .4, v)

def beat(s, bar, n, lvl=2, top='hat', fillk=None):
    for i in range(n):
        b = bar + i; f = fillk is not None and i == n - 1
        kicks = {0: (0, 2), 1: (0, 2, 2.5), 2: (0, 1.5, 2, 2.5), 3: (0, .5, 1.5, 2, 2.5, 3.5)}[lvl]
        for k in kicks:
            if not (f and k >= 2): s.play('drums', 'kick', b, k, 0, .4, .95 if k in (0, 2) else .75, 1)
        for k in (1, 3):
            if not (f and k >= 2): s.play('drums', 'snare' if lvl else 'rim', b, k, 0, .4, .92, 0)
        if lvl > 1 and i % 2 and not f:
            for k in (1.75, 3.75): s.play('drums', 'ghost', b, k, 0, .2, .5, -9)
        for k in range(8):
            if f and k >= 4: break
            s.play('drums', top if k % 2 == 0 or top == 'hat' else 'hat', b, k / 2, 0, .3, .8 if k % 2 == 0 else .55, -9 if top == 'hat' else -10, .25)
        if f: fill(s, b, fillk)

def peak():
    s = Song(160, 72, name='peak'); P = s.play
    secs = [('in', 0, ['D', 'D', 'G', 'A'], 1), ('A1', 4, Ac, 1), ('A2', 12, Ac, 2), ('B', 20, Bc, 2), ('Y', 28, Yc, 1), ('C', 36, Cc, 3), ('Q', 52, Ac, 0), ('A4', 60, Ac, 3), ('T', 68, ['Bm', 'G', 'Em7', 'A7'], 2)]
    for nm, b0, cs, en in secs:
        beat(s, b0, len(cs), en, 'ride' if nm in ('B', 'C') else 'hat', {'in': 0, 'A1': 2, 'A2': 1, 'B': 0, 'Y': 0, 'C': 1, 'Q': 0, 'A4': 2, 'T': 1}[nm])
        if nm not in ('Q',): P('drums', 'crash', b0, 0, 0, 3, .85, -5, -.35)
        if nm == 'C': P('drums', 'crash', b0 + 8, 0, 0, 3, .8, -6, .35)
        for i, c in enumerate(cs):
            b = b0 + i; r = root(c, 28); fifth = r + 7 if r + 7 <= 43 else r - 5
            # bass: bouncing octaves in the light parts, driving eighths in the big ones
            if en <= 1:
                for k, (bt, m) in enumerate(((0, r), (1, r + 12), (2, fifth), (3, r + 12))): P('bass', 'bass_pick', b, bt, m, .7, .85 if k % 2 == 0 else .7)
                P('bass', 'bass_pick', b, 3.5, fifth, .4, .6)
            else:
                for k in range(8): P('bass', 'bass_pick', b, k / 2, r if k not in (3, 6) else (r + 12 if k == 3 else fifth), .45, .9 if k % 2 == 0 else .72)
            for bt, m in ((0, r + 12), (2, fifth + 12 if fifth < 31 else fifth)): P('bass', 'tuba_st', b, bt, m if m >= 34 else m + 12, .55, .8, -5)
            # Alpine off-beats: accordion, ukulele
            v = voice(c, 57, 3)
            for bt in (.5, 1.5, 2.5, 3.5) if en < 3 else (1, 3):
                for j, m in enumerate(v): P('comp', 'accordion', b, bt, m, .28, .62, -4, -.35)
            u4 = voice(c, 64, 4)
            for bt, q in ((0, .8), (1, .6), (1.5, .75), (2.5, .7), (3, .6), (3.5, .75)):
                for j, m in enumerate(u4 if bt % 1 == 0 else u4[::-1]): P('comp', 'uke', b, bt + j * .035, m, .45, q, -6, .4, hum=.003)
            if en >= 2:
                g = root(c, 40)
                for bt, d in ((0, .9), (1, .4), (1.5, .9), (2.5, .4), (3, .9)) if en == 2 else ((0, 1.9), (2, 1.4), (3.5, .45)):
                    for m in (g, g + 7): P('gtr', 'gtr_dist', b, bt, m, d, .8, 0, -.55); P('gtr', 'gtr_dist', b, bt, m, d, .75, 0, .55, hum=.011)
            if nm in ('A2', 'B', 'C', 'A4', 'T'):
                pv = voice(c, 55, 3)
                for m, ins, pn in zip(pv, ('vc_sus', 'vla_sus', 'vln_sus'), (.35, .1, -.35)): P('pad', ins, b, 0, m if ins != 'vc_sus' else m - 12, 3.95, .6, 0, pn)
            # --- intense: sixteenth shaker, claps, cowbell, spiccato runs, brass stabs
            for k in range(16): P('int_p', 'shaker', b, k / 4, 0, .2, (.85, .45, .62, .45)[k % 4], -9, .3)
            for bt in (1, 3): P('int_p', 'claps', b, bt, 0, .3, .9, -4, -.15); P('int_p', 'tamb_hit', b, bt, 0, .3, .8, -9, .35)
            for bt in range(4): P('int_p', 'cowbell', b, bt, 0, .2, .7 if bt % 2 else .85, -13, -.4)
            sv = voice(c, 69, 4); pat = (0, 1, 2, 1, 3, 1, 2, 1) if i % 2 == 0 else (3, 2, 1, 2, 0, 2, 1, 2)
            for k in range(16): P('int_t', 'vln_spic', b, k / 4, sv[pat[k % 8]], .22, .85 if k % 4 == 0 else .6, 0, -.4, hum=.004)
            for bt in ((0, 1.5, 3) if i % 2 == 0 else (0, .75, 1.5, 2.5)):
                for m, ins, pn in zip(voice(c, 57, 3), ('tbn_st', 'horn_st', 'trumpet_st'), (.4, .2, -.2)): P('int_t', ins, b, bt, m + (12 if ins == 'trumpet_st' else 0), .3, .85, -3, pn)
            # --- avalanche: taikos, timpani, growling low brass, trembling strings with the sour b6
            for k, bt in enumerate((0, .75, 1.5, 2, 2.75, 3.5)): P('av_p', 'taiko', b, bt, (0, -3, 0, -5, -3, 0)[k], .8, (1, .7, .85, .95, .7, .85)[k], 0, (-.3, .3)[k % 2])
            P('av_p', 'gran', b, 0, 0, 1.5, .9, -2)
            tr = root(c, 38)
            for k in range(8): P('av_p', 'timp', b, 2 + k / 4, tr if k < 4 else tr + (7 if tr + 7 < 55 else -5), .3, .45 + .06 * k, -4)
            lb = root(c, 34)
            for bt, d, m in ((0, 1.4, lb), (1.5, .45, lb + 1), (2, 1.4, lb), (3.5, .45, lb - 1)):
                P('av_t', 'tuba', b, bt, m, d, .9, 0, .15); P('av_t', 'tbn', b, bt, m + 12, d, .95, 0, .4); P('av_t', 'cb_spic', b, bt, m if m >= 30 else m + 12, .4, .9, -2)
            f5 = root(c, 60) + 7
            for bt, m in ((0, f5), (2, f5 + 1), (3, f5)): P('av_t', 'vln_trem', b, bt, m + 12, 1.0 if bt else 2, .7, -4, -.4); P('av_t', 'vla_trem', b, bt, m, 1.0 if bt else 2, .7, -4, .1)
        if en and nm != 'in': P('int_p', 'crash', b0, 0, 0, 2, .7, -10, .4)
    # intro call and turnaround
    T = s.tune
    T('lead', 'alphorn', 0, 'A3:.5 D4:.5 F#4 A4:2 | r:4 | B3:.5 D4:.5 G4 B4:2 | r:2 A3:.5 C#4:.5 E4:1', .95, 0, .1)
    T('lead', 'trumpet_st', 1, 'r:2 A4:.5 A4:.5 D5:1 | r:4 | r:2 A4:.5 C#5:.5 E5:1', .85, -4, -.2); T('lead', 'xylo', 1, 'A5:.5 F#5:.5 D5:.5 F#5:.5', .8, -6, .3)
    # A1: fiddle and accordion
    T('lead', 'fiddle', 4, A, .88, 0, -.12); T('lead', 'accordion', 4, A, .75, -5, .25); T('lead', 'xylo', 4, A, .6, -13, .35)
    T('ctr', 'alphorn', 7, 'r:2 A3 E4', .8, -3, .3); T('ctr', 'alphorn', 11, 'r:2 A3 D4', .8, -3, .3)
    # A2: trumpets with harmony, picc sparkle, low answer
    T('lead', 'trumpet', 12, A, .9, 0, -.15); T('lead', 'trumpet', 12, A, .8, -4.5, .2, harm=Ac); T('lead', 'fiddle', 12, A, .8, -4, 0, tr=0); T('lead', 'picc', 12, A, .6, -12, .3, tr=12)
    T('ctr', 'horn', 12, 'A3:2 D4:2 | B3:2 G3:2 | A3:2 F#3:2 | C#4:3 r | A3:2 D4:2 | B3:2 D4:2 | C#4:2 E4:2 | D4:3 r', .8, -4, .3)
    # B: strings sing, horn below
    for ins, g, p in (('vln_sus', 0, -.3), ('fiddle', -3, .05)): T('lead', ins, 20, B, .88, g, p, leg=1.02)
    T('lead', 'vla_sus', 20, B, .8, -4, .3, tr=-12, leg=1.02); T('lead', 'horn', 20, B, .85, -2, .2, tr=-12, leg=1)
    T('ctr', 'flute_st', 20, ' | '.join('r:2 ' + ' '.join(k + ':.5' for k in q) for q in (('B5', 'F#5', 'D5', 'F#5'), ('D6', 'B5', 'G5', 'B5'), ('A5', 'F#5', 'D5', 'F#5'), ('E6', 'C#6', 'A5', 'C#6')) * 2), .75, -4, .4)
    # Y: alphorn calls, ocarina yodels back with grace leaps
    T('lead', 'alphorn', 28, YA, .95, 0, .15); T('lead', 'horn', 28, YA, .8, -7, .3)
    for b, m, d in parse(YB): P('lead', 'ocarina', 28, b, m, d * .85, .85, 0, -.2, bend=[(0, -4 if d <= .5 else -1), (.045, 0)]); P('lead', 'recorder', 28, b, m, d * .8, .7, -7, .25)
    for i, c in enumerate(Yc):
        for k, m in enumerate(voice(c, 62, 4) * 2): P('ctr', 'marimba', 28 + i, k / 2, m, .4, .6, -6, .3)
    # C: wide brass theme, the key a minor third up, strings running above
    T('lead', 'trumpet_vib', 36, C, .92, 0, -.2, leg=1); T('lead', 'horn', 36, C, .9, -1, .25, tr=-12, leg=1); T('lead', 'tbn', 36, C, .85, -4, .35, tr=-12, leg=.98); T('lead', 'trumpet', 36, C, .8, -6, .1, harm=Cc, leg=.98)
    for i, c in enumerate(Cc):
        q = voice(c, 74, 4)
        for k in range(8): P('ctr', 'fiddle_spic', 36 + i, k / 2, q[(0, 1, 2, 3, 2, 3, 2, 1)[k]], .4, .75, -4, -.35)
    P('ctr', 'timp', 51, 2, midi('A2'), .4, .9, 0)
    for k in range(4): P('ctr', 'timp', 51, 3 + k / 4, midi('A2'), .3, .7 + .08 * k, 0)
    # Q: tiptoe in the snow: pizzicato, marimba, bassoon hiccups
    T('lead', 'marimba', 52, A, .75, 0, -.2); T('lead', 'vln_pizz', 52, A, .75, -3, .25); T('lead', 'clar_st', 56, A.split('|')[4] + '|' + A.split('|')[5] + '|' + A.split('|')[6] + '| D5:2', .7, -5, 0)
    for i in range(8): P('ctr', 'bsn_st', 52 + i, 2.5, root(Ac[i], 45), .3, .8, -3, .2); P('ctr', 'triangle', 52 + i, 0, 0, 1, .6, -12, .4)
    P('ctr', 'suscym', 58, 0, 0, 7.5, .8, -6)
    # A4: everybody
    T('lead', 'trumpet', 60, A, .95, 0, -.15); T('lead', 'trumpet', 60, A, .85, -4, .2, harm=Ac); T('lead', 'fiddle', 60, A, .9, -2, 0, tr=12); T('lead', 'accordion', 60, A, .8, -5, .3); T('lead', 'picc', 60, A, .6, -13, .35, tr=12); T('lead', 'glock', 60, A, .6, -13, -.35, tr=12)
    T('ctr', 'alphorn', 60, 'A3:2 D4:2 | B3:2 D4:2 | F#4:2 D4:2 | E4:3 r | F#4:2 D4:2 | D4:2 B3:2 | C#4:2 E4:2 | D4:3 r', .9, -2, .3)
    # T: turn back to the start
    T('lead', 'trumpet', 68, 'D5:.5 F#5:.5 B5 A5:.5 F#5:.5 D5 | G5:.5 B5:.5 D6 B5:.5 G5:.5 D5 | E5:.5 G5:.5 B5 G5:.5 B5:.5 E5 | A5:1.5 G5:.5 E5:.5 C#5:.5 A4:1', .9, 0, -.1); T('lead', 'fiddle', 68, 'D5:.5 F#5:.5 B5 A5:.5 F#5:.5 D5 | G5:.5 B5:.5 D6 B5:.5 G5:.5 D5 | E5:.5 G5:.5 B5 G5:.5 B5:.5 E5 | A5:1.5 G5:.5 E5:.5 C#5:.5 A4:1', .85, -4, .2)
    print('peak notes', s.count, flush=True); H, R_ = ir('hall'), ir('room'); F = s.finish
    drums = F('drums', -18.5, (('hp', 32), ('pk', 380, .9, -3), ('hs', 8000, 1.5)), -21, R_, (-20, 3, .012, .1))
    bass = F('bass', -21, (('hp', 36), ('pk', 95, .8, 2), ('pk', 900, .8, 1.5), ('lp', 5000)), None, None, (-22, 3, .01, .12))
    key = follow(mono(drums), .004, .09); duck = np.clip(1 - key * 1.4, .7, 1)[:, None]; bass = bass * duck
    comp_ = F('comp', -25.5, (('hp', 200), ('pk', 2600, .8, -2)), -17, R_); gtr = F('gtr', -26, (('hp', 110), ('pk', 450, .8, -2), ('pk', 2500, .7, -4), ('lp', 6500)), -20, R_); pad_ = F('pad', -27, (('hp', 160), ('pk', 2500, .7, -2)), -14, H)
    lead = F('lead', -18.5, (('hp', 170), ('pk', 2300, .7, 1.5), ('hs', 9000, 1)), -17, H, (-20, 2.5, .01, .15)); ctr = F('ctr', -25, (('hp', 150),), -14, H)
    ip = F('int_p', -25, (('hp', 220),), -20, R_); it = F('int_t', -24.5, (('hp', 180), ('pk', 2000, .8, -2)), -16, H)
    ap = F('av_p', -20.5, (('hp', 34), ('pk', 300, .8, -2)), -17, H, (-20, 2.5, .02, .15)); at = F('av_t', -20.5, (('hp', 45), ('lp', 7000)), -15, H, (-20, 2.5, .02, .15))
    m = master({'base': drums + bass + comp_ + gtr + pad_, 'lead': lead + ctr, 'intense': ip + it}, -14.5)
    av = (ap + at) * db(-14.5 - lufs(drums + bass + comp_ + gtr + pad_ + lead + ctr + ip + it) + 1); m['avalanche'] = limit(np.concatenate([av, av]), -2)[len(av):]
    return s, m, {'base': 3, 'lead': 3, 'intense': 2, 'avalanche': 1.5}

# second set of tunes over the same chords: every other race has its own melody
A2_ = 'A5:.5 F#5:.5 D5:.5 F#5:.5 A5:.5 B5:.5 A5 | G5:.5 B5:.5 D6 B5:.5 G5:.5 D5 | F#5:.5 A5:.5 D6:.5 A5:.5 F#5 D5 | E5:.5 F#5:.5 E5:.5 C#5:.5 A4:1.5 r:.5 | ' \
      'A5:.5 F#5:.5 D5:.5 F#5:.5 A5:.5 B5:.5 A5 | B5:.5 C#6:.5 D6 B5:.5 G5:.5 B5 | A5:.5 G5:.5 E5:.5 G5:.5 C#5:.5 E5:.5 A5 | F#5 D5 D6:1.5 r:.5'
B2_ = 'D5:3 C#5:.5 D5:.5 | B4:2 D5:2 | F#5:3 E5:.5 F#5:.5 | E5:2 C#5:2 | D5:1.5 E5:.5 F#5 B5 | A5:1.5 G5:.5 D5:2 | G5:1.5 F#5:.5 E5 D5 | C#5 E5 A5:2'
Y2a = 'D4:.5 F#4:.5 A4 A4:.5 B4:.5 A4 | r:4 | D4:.5 G4:.5 B4 B4:.5 C5:.5 B4 | r:4 | D4:.5 F#4:.5 A4 D5:.5 A4:.5 F#4 | r:4 | E4:.5 G#4:.5 B4 E5:.5 D5:.5 B4 | r:4'
Y2b = 'r:4 | A5:.25 B5:.25 A5:.5 F#5 D6:.5 A5:.5 F#5 | r:4 | D6:.25 E6:.25 D6:.5 A5 F#5:.5 A5:.5 D5 | r:4 | F#5:.25 G5:.25 F#5:.5 D5 B5:.5 F#5:.5 D5 | r:4 | C#6:.25 D6:.25 C#6:.5 A5 E6:.5 C#6:.5 A5'
C2_ = 'A5:1.5 C6:.5 A5 F5 | D5:1.5 F5:.5 A5:2 | Bb5:1.5 A5:.5 G5 F5 | G5:2 E5:2 | F5:.5 G5:.5 A5 C6:2 | D6:1.5 C6:.5 A5 F5 | G5:1.5 F5:.5 D5 Bb4 | C5 E5 G5:2 | ' \
      'F5:2 D5 F5 | E5:1.5 G5:.5 C6:2 | A5:1.5 G5:.5 F5 D5 | A5 D6:2.5 r:.5 | B5:1.5 D6:.5 B5 G5 | D5 G5 B5:2 | C#6:1.5 B5:.5 A5 E5 | G5:.5 A5:.5 G5:.5 E5:.5 C#5 A4'
Q2_ = 'D4 r F#4:.5 A4:.5 r | G4 r B4:.5 G4:.5 r | F#4 r A4:.5 D5:.5 r | C#5:.5 A4:.5 E4 r:2 | D4 r F#4:.5 A4:.5 r | G4:.5 B4:.5 D5 B4 r | A4:.5 C#5:.5 E5 C#5 G4 | F#4 D4 D5 r'

def peak2():
    """Another band plays the same race: harmonica, clarinet, strumstick and low strings with tunes of their own. Only the 'lead2' layer; drums, bass and the rest stay."""
    s = Song(160, 72, name='peak2'); P, T = s.play, s.tune
    # intro: harmonica call, clarinet answers
    T('lead', 'harmonica', 0, 'D5:.5 A4:.5 D5 F#5:2 | r:4 | D5:.5 G4:.5 D5 G5:2 | r:2 A4:.5 E5:.5 C#5:1', .95, 0, .1); T('lead', 'clar', 1, 'r:1 A4:.5 D5:.5 F#5:.5 D5:.5 A5:1', .85, -2, -.25)
    # A1: harmonica and strumstick
    T('lead', 'harmonica', 4, A2_, .9, 0, -.1); T('lead', 'strumstick', 4, A2_, .8, -4, .3); T('ctr', 'vc_spic', 4, ' | '.join('%s:.5 r:.5 %s:.5 r:.5 %s:.5 r:.5 %s:.5 r:.5' % q for q in (('D3', 'A3', 'F#3', 'A3'), ('G3', 'D3', 'B3', 'D3'), ('D3', 'A3', 'F#3', 'A3'), ('A3', 'E3', 'C#4', 'E3')) * 2), .75, -4, .35)
    # A2: clarinets in two voices, fiddle on top, trumpets punch the ends of the phrases
    T('lead', 'clar', 12, A2_, .9, 0, -.2); T('lead', 'clar', 12, A2_, .8, -4, .25, harm=Ac); T('lead', 'fiddle_spic', 12, A2_, .85, -3, 0); T('lead', 'xylo', 12, A2_, .6, -11, .35)
    for b in (15, 19): T('ctr', 'trumpet_st', b, 'r:2 E5:.5 A5:.5 C#6' if b == 15 else 'r:2 F#5:.5 A5:.5 D6', .9, -1, .15); T('ctr', 'tbn_st', b, 'r:2 C#4:.5 E4:.5 A4' if b == 15 else 'r:2 D4:.5 F#4:.5 A4', .85, -3, -.2)
    # B: cello and horn sing low, harp-like ukulele runs, flute above from the fifth bar on
    T('lead', 'vc_sus', 20, B2_, .92, 0, -.1, tr=-12, leg=1.03); T('lead', 'horn', 20, B2_, .85, -2, .25, tr=-12, leg=1.02); T('lead', 'vln_sus', 24, B2_.split('|')[4] + '|' + B2_.split('|')[5] + '|' + B2_.split('|')[6] + '|' + B2_.split('|')[7], .88, -1, -.3, leg=1.02); T('lead', 'flute', 24, B2_.split('|')[4] + '|' + B2_.split('|')[5] + '|' + B2_.split('|')[6] + '|' + B2_.split('|')[7], .8, -5, .2, tr=12)
    for i, c in enumerate(Bc):
        q = voice(c, 66, 5)
        for k in range(8): P('ctr', 'harp', 20 + i, k / 2, q[(0, 2, 1, 3, 2, 4, 3, 1)[k]], .8, .7, -2, .35 if k % 2 else -.35)
    # Y: alphorn plays the call, xylophone and psaltery tumble back
    T('lead', 'alphorn', 28, Y2a, .92, 0, .15); T('lead', 'tbn', 28, Y2a, .7, -8, -.1); T('lead', 'xylo', 28, Y2b, .85, -2, -.25); T('lead', 'psaltery', 28, Y2b, .8, -2, .25); T('lead', 'clar_st', 28, Y2b, .8, -5, 0)
    for i, c in enumerate(Yc):
        for bt in (.5, 1.5, 2.5, 3.5):
            for m in voice(c, 55, 3): P('ctr', 'strumstick', 28 + i, bt, m, .35, .65, -4, -.3)
    # C: the wide theme, horns and low brass first, trumpets take over in the second half
    T('lead', 'horn', 36, C2_, .95, 0, -.2, tr=0, leg=1); T('lead', 'tbn', 36, C2_, .88, -2, .25, tr=-12, leg=1); T('lead', 'vln_sus', 36, C2_, .85, -4, -.35, leg=1.02)
    half = '|'.join(C2_.split('|')[8:]); T('lead', 'trumpet_vib', 44, half, .92, -1, .1, leg=1); T('lead', 'trumpet', 44, half, .8, -6, .3, harm=Cc[8:], leg=.98)
    for i, c in enumerate(Cc):
        q = voice(c, 72, 4)
        for k in range(12): P('ctr', 'vln_spic', 36 + i, k / 3, q[(0, 1, 2, 3, 2, 1)[k % 6]], .3, .8 if k % 3 == 0 else .6, -3, .35)      # triplets push against the eighths
    for k in range(6): P('ctr', 'timp', 51, 2 + k / 3, midi('A2'), .3, .65 + .06 * k, 0)
    # Q: kalimba and plucked cello on tiptoe, a lazy harmonica far away
    T('lead', 'kalimba', 52, Q2_, .85, 0, -.2, tr=12); T('lead', 'vc_pizz', 52, Q2_, .85, 0, .2, tr=-12); T('ctr', 'harmonica', 56, 'A4:3 r | B4:2 D5:2 | C#5:2 E5:2 | D5:3 r', .7, -4, .35)
    for i in range(8): P('ctr', 'woodblock', 52 + i, 1.5, 0, .3, .7, -8, .4); P('ctr', 'woodblock', 52 + i, 3.5, 0, .3, .55, -9, -.4)
    P('ctr', 'suscym', 58, 0, 0, 7.5, .8, -6)
    # A4: everybody, with the first tune of the other band as answer in the low brass
    T('lead', 'trumpet', 60, A2_, .95, 0, -.15); T('lead', 'clar', 60, A2_, .85, -3, .2, harm=Ac); T('lead', 'harmonica', 60, A2_, .9, -1, .05); T('lead', 'fiddle', 60, A2_, .85, -3, -.3, tr=12); T('lead', 'glock', 60, A2_, .6, -13, .35, tr=12)
    T('ctr', 'horn', 60, 'D4:2 A4:2 | B4:2 G4:2 | A4:2 F#4:2 | E4:3 r | D4:2 A4:2 | D5:2 B4:2 | C#5:2 E5:2 | D5:3 r', .92, -1, .3); T('ctr', 'tbn', 60, 'D3:2 A3:2 | B3:2 G3:2 | A3:2 F#3:2 | E3:3 r | D3:2 A3:2 | D4:2 B3:2 | C#4:2 E4:2 | D4:3 r', .85, -4, -.25)
    # T: back to the start
    t = 'F#5:.5 D5:.5 B4:.5 D5:.5 F#5 B5 | D5:.5 B4:.5 G4:.5 B4:.5 D5 G5 | B5:.5 G5:.5 E5:.5 G5:.5 B5 D6 | C#6:.5 A5:.5 G5:.5 E5:.5 C#5 A4'; T('lead', 'clar', 68, t, .9, 0, -.15); T('lead', 'harmonica', 68, t, .85, -2, .2); T('lead', 'trumpet', 70, '|'.join(t.split('|')[2:]), .85, -4, 0)
    print('peak2 notes', s.count, flush=True); H = ir('hall'); F = s.finish
    x = F('lead', -18.5, (('hp', 170), ('pk', 2300, .7, 1.5), ('hs', 9000, 1)), -17, H, (-20, 2.5, .01, .15)) + F('ctr', -25, (('hp', 130),), -14, H)
    x = eq(np.concatenate([x[-SR:], x]), ('pk', 3500, .6, 1.5), ('hs', 6500, 3.5))[SR:]
    import soundfile as sf
    old = np.asarray(sf.read(f'{OUT}music/peak_lead.ogg')[0]); base = np.asarray(sf.read(f'{OUT}music/peak_base.ogg')[0]); n = min(len(old), len(base), len(x)); x = x * db(lufs(old) - lufs(x))
    full = np.concatenate([(x[:n] + base[:n])] * 2); g = np.minimum(1, np.abs(limit(full, -1.6)).max(1) / np.maximum(np.abs(full).max(1), 1e-9))[n:]                # where both together would get too loud, the tune gives way
    from scipy.ndimage import minimum_filter1d, uniform_filter1d
    x[:n] *= uniform_filter1d(minimum_filter1d(g, 384), 256)[:, None]; return s, {'lead2': limit(np.concatenate([x, x]), -1.6)[len(x):]}, {'lead2': 3}

def places():
    """Two more layers for the race theme, bar by bar over the same chords: 'ice' for the glacier and the caves (glass, bells, harp), 'village' for the last street
    (sleigh bells, church bell, claps, accordion). Rendered on their own, so the other layers stay as they are."""
    s = Song(160, 72, tail=5, name='places'); P, T = s.play, s.tune
    secs = [('in', 0, ['D', 'D', 'G', 'A']), ('A', 4, Ac), ('A', 12, Ac), ('B', 20, Bc), ('Y', 28, Yc), ('C', 36, Cc), ('A', 52, Ac), ('A', 60, Ac), ('T', 68, ['Bm', 'G', 'Em7', 'A7'])]
    for nm, b0, cs in secs:
        for i, c in enumerate(cs):
            b = b0 + i; v = voice(c, 74, 5); up = (0, 2, 1, 3, 2, 4, 3, 2) if i % 2 == 0 else (4, 2, 3, 1, 2, 0, 1, 2)
            # ice: a harp and glockenspiel ripple that wanders left and right, bowed glasses, a slow bell tune, drops of water
            for k in range(8):
                pn = .55 * math.sin((b * 8 + k) * .39); P('ice_b', 'harp', b, k / 2, v[up[k]] - 12, .9, .75 if k % 2 == 0 else .55, 0, pn)
                if k % 2 == 0: P('ice_b', 'glock', b, k / 2, v[up[k]] + (12 if v[up[k]] < 84 else 0), .9, .5 if k else .7, -5, -pn)
                P('ice_b', 'vibes', b, k / 2 + .25, v[up[(k + 3) % 8]] - 12, .45, .42, -9, -pn)
            if i % 2 == 0:
                for m, pn in zip(voice(c, 62, 3), (-.5, .5, 0)): P('ice_p', 'glass', b, 0, m, 7.6, .7, 0, pn)
            for m, ins, pn in zip(voice(c, 55, 2), ('vc_trem', 'vla_sus'), (.4, -.4)): P('ice_p', ins, b, 0, m, 3.95, .5, -6, pn)
            P('ice_b', 'chime', b, 0, v[0], 3, .8, -1, .2); P('ice_b', 'chime', b, 2.5, v[2], 1.5, .55, -5, -.35)
            if i % 4 == 3: P('ice_b', 'triangle', b, 3, 0, 1, .6, -10, .5)
            if i % 8 == 7: P('ice_b', 'belltree', b, 1, 0, 4, .6, -13, -.3)
            P('ice_d', 'taiko', b, 0, 0, 1.5, .7, 0); P('ice_d', 'taiko', b, 2.5, 0, 1, .45, -3)
            for k in range(8): P('ice_d', 'cabasa', b, k / 2, 0, .2, .6 if k % 2 else .35, -12, .35 if k % 2 else -.35)
            # village: sleigh bells on every eighth, claps, a church bell, hearty accordion and tuba, the crowd stamping along
            for k in range(8): P('vil_d', 'sleigh', b, k / 2, 0, .4, (.95, .5, .75, .5)[k % 4], -2, .25 if k % 2 else -.25)
            for bt in (1, 3): P('vil_d', 'claps', b, bt, 0, .3, .95, -1, -.3); P('vil_d', 'claps', b, bt, 0, .3, .85, -3, .35); P('vil_d', 'tamb_hit', b, bt, 0, .3, .8, -8, .4)
            for bt in (0, 2): P('vil_d', 'frame', b, bt, 0, .5, .9, -2)
            if i % 2 == 0: P('vil_b', 'tubular', b, 0, root(c, 62), 6, .85, 0, .15)
            for bt in (.5, 1.5, 2.5, 3.5):
                for m in voice(c, 62, 3): P('vil_t', 'accordion', b, bt, m, .3, .8, -4, .3)
            r = root(c, 38)
            for bt, m in ((0, r), (2, r + 7 if r + 7 < 50 else r - 5)): P('vil_t', 'tuba_st', b, bt, m, .6, .9, -1)
    # the tune once more: bells for the ice, glockenspiel, fiddle and recorder for the village
    slow = lambda t: [(b, m, max(d, 1.4)) for b, m, d in parse(t) if b % 1 == 0]
    for b0, t in ((4, A), (12, A), (20, B), (36, C), (52, A), (60, A)):
        T('ice_b', 'chime', b0, slow(t), .7, -3, -.1); T('vil_t', 'glock', b0, t, .7, -6, -.35, tr=12); T('vil_t', 'recorder', b0, t, .75, -4, .2, tr=12 if t is not B else 0); T('vil_t', 'fiddle_spic', b0, t, .8, -4, -.2)
    print('places notes', s.count, flush=True); H, R_ = ir('hall'), ir('room'); F = s.finish
    ice = F('ice_b', -20, (('hp', 240), ('hs', 7000, 2)), -7, H) + F('ice_p', -25, (('hp', 150), ('pk', 2600, .8, -2)), -8, H) + F('ice_d', -29, (('hp', 50),), -8, H)
    vil = F('vil_d', -22, (('hp', 90), ('hs', 9000, 1)), -17, R_) + F('vil_b', -27, (('hp', 170),), -9, H) + F('vil_t', -23, (('hp', 70), ('pk', 2600, .8, -1)), -16, R_)
    m = {}
    for k, x, l in (('ice', ice, -18.5), ('village', vil, -21)): x = x * db(l - lufs(x)); m[k] = limit(np.concatenate([x, x]), -3)[len(x):]
    return s, m, {'ice': 2, 'village': 1.5}

def tr(notes, k): return [(b, m + k, d) for b, m, d in parse(notes)]
def menu():
    s = Song(98, 40, swing=.6, name='menu'); P = s.play; T = s.tune
    G = ['G', 'C', 'G', 'D7', 'G', 'C', 'D7', 'G']; E = ['Em', 'C', 'G', 'D', 'Em', 'C', 'Am7', 'D7']
    M = tr(A, -7); BB = tr(B, 5 - 12 + 0)
    secs = [('in', 0, ['G', 'C', 'G', 'D7'], 0), ('A', 4, G, 1), ('A2', 12, G, 2), ('B', 20, E, 1), ('A3', 28, G, 3), ('out', 36, ['C', 'G', 'Am7', 'D7'], 1)]
    for nm, b0, cs, en in secs:
        for i, c in enumerate(cs):
            b = b0 + i; r = root(c, 31); f = r + 7 if r + 7 < 46 else r - 5; u4 = voice(c, 62, 4)
            for bt, m in ((0, r), (2, f)): P('bass', 'cb_pizz', b, bt, m, 1.4, .85); P('bass', 'bass_fing', b, bt, m if m <= 40 else m - 12, 1.2, .6, -5)
            if i % 2: P('bass', 'cb_pizz', b, 3.5, f + (2 if i % 4 == 1 else -1), .4, .6)
            if nm != 'B':
                for bt, q, up in ((0, .55, 0), (1, .85, 0), (1.5, .6, 1), (2.5, .6, 1), (3, .85, 0), (3.5, .6, 1)):
                    for j, m in enumerate(u4[::-1] if up else u4): P('uke', 'uke', b, bt + j * .03, m, .55 if bt % 1 == 0 else .4, q, 0, -.3, hum=.004)
            else:
                for k, m in enumerate((voice(c, 50, 6) + voice(c, 50, 6)[4:2:-1])): P('uke', 'harp', b, k / 2, m, 1.6, .7 if k % 4 == 0 else .55, 0, -.3)
            for k in range(8): P('perc', 'shaker', b, k / 2, 0, .3, .7 if k % 2 else .45, -7, .35)
            if en:
                P('perc', 'cajon', b, 0, -4, .4, .75, -1); P('perc', 'cajon', b, 2.5, -4, .4, .55, -3)
                for bt in (1, 3): P('perc', 'xstick' if en < 3 else 'rim', b, bt, 0, .3, .65, -4, .1)
                if en >= 2:
                    for bt in (1, 3): P('perc', 'tamb_hit', b, bt, 0, .3, .6, -11, .3); P('perc', 'claps', b, bt, 0, .3, .6, -10, -.2)
            if i % 4 == 3: P('spark', 'glock', b, 2.5, voice(c, 79, 1)[0], .5, .5, 0, .4); P('spark', 'glock', b, 3, voice(c, 86, 1)[0], 1, .5, 0, .4)
            if en >= 2 or nm == 'B':
                for m, ins, pn in zip(voice(c, 55, 3), ('vc_sus', 'vla_sus', 'vln_sus'), (.35, .1, -.35)): P('pad', ins, b, 0, m, 3.95, .5, 0, pn)
    T('spark', 'kalimba', 0, 'r:2 D5:.5 G5:.5 B5 | r:2 E5:.5 G5:.5 C6 | r:2 D5:.5 G5:.5 B5 | A5 F#5 D5:2', .7, 5, .2)
    # A: a capybara whistling in the bath
    for b, m, d in M: P('lead', 'ocarina', 4, b, m + 12 if m < 67 else m, d * .92, .8, 0, 0, bend=[(0, -.8), (.05, 0)], vib=(.18, 5.2, .28)); P('lead', 'recorder', 4, b, m + 12 if m < 67 else m, d * .9, .6, -9, .2)
    # A2: accordion and marimba, clarinet answers
    T('lead', 'accordion', 12, M, .75, 0, -.1); T('lead', 'marimba', 12, M, .7, -4, .25); T('lead', 'clar', 12, M, .65, -6, .1, harm=G)
    T('lead', 'clar', 15, 'r:2 D4:.5 D5:.5 r', .7, -3, .3); T('lead', 'bsn_st', 19, 'r:2 D3:.5 D4:.5 r', .8, -3, .3)
    # B: steam over the hot spring
    for b, m, d in BB: P('lead', 'clar', 20, b, m, d * 1.0, .75, 0, -.1); P('lead', 'flute', 24, b - 16, m + 12, d, .6, -6, .3) if b >= 16 else None
    for i, c in enumerate(E): P('spark', 'vibes', 20 + i, 1, voice(c, 74, 1)[0], 2.5, .5, 0, .3); P('spark', 'vibes', 20 + i, 2.5, voice(c, 77, 1)[0], 1.5, .45, 0, .3)
    # A3: the whole village
    T('lead', 'fiddle', 28, M, .8, 0, -.2); T('lead', 'accordion', 28, M, .7, -4, .25); T('lead', 'ocarina', 28, [(b, m + 12, d) for b, m, d in M], .7, -7, .1); T('lead', 'alto', 28, M, .65, -9, 0, harm=G)
    T('pad', 'horn', 28, 'D4:2 B3:2 | C4:2 E4:2 | D4:2 B3:2 | A3:3 r | D4:2 B3:2 | C4:2 E4:2 | C4:2 A3:2 | B3:3 r', .6, 2, .3)
    T('lead', 'accordion', 36, 'E5:1.5 D5:.5 C5 E5 | D5:1.5 B4:.5 G4:2 | C5:.5 E5:.5 A5 G5:.5 E5:.5 C5 | D5:2 r:2', .7, -1, -.1); T('lead', 'ocarina', 39, 'r:1.5 D5:.5 D6:.5 r:1.5', .7, 0, .1)
    print('menu notes', s.count, flush=True); H, R_ = ir('hall'), ir('room'); F = s.finish
    m = master({'full': F('uke', -22.5, (('hp', 140), ('pk', 2500, .8, -1)), -15, R_) + F('bass', -22, (('hp', 40), ('pk', 110, .8, 2), ('lp', 5000)), None, None, (-22, 2.5, .01, .15)) + F('perc', -24.5, (('hp', 60),), -16, R_)
        + F('lead', -18.5, (('hp', 170),), -14, H, (-20, 2, .015, .2)) + F('spark', -28, (('hp', 300),), -11, H) + F('pad', -28, (('hp', 150),), -12, H)}, -16.5)
    return s, m, {'full': 3}

def podium():
    s = Song(138, 24, name='podium'); P = s.play; T = s.tune; D2 = ['G', 'D', 'A7', 'D', 'G', 'D', 'E7', 'A7']
    for b0, cs, en in ((0, Ac, 0), (8, D2, 1), (16, Ac, 1)):
        for i, c in enumerate(cs):
            b = b0 + i; r = root(c, 34); f = r + 7 if r + 7 < 48 else r - 5
            for bt, m in ((0, r), (2, f)): P('bass', 'tuba_st', b, bt, m, .8, .9); P('bass', 'bass_pick', b, bt, m if m <= 40 else m - 12, .8, .7, -3); P('drums', 'kick', b, bt, 0, .4, .9, 0)
            for bt in (1, 3):
                for m in voice(c, 60, 3): P('comp', 'accordion', b, bt, m, .4, .7, 0, -.3); P('comp', 'horn_st', b, bt, m, .35, .55, -7, .3)
                P('drums', 'snare', b, bt, 0, .3, .8, -2); P('drums', 'claps', b, bt, 0, .3, .85, -3 if en else -8, .2)
            for k in range(8): P('drums', 'tamb' if False else 'shaker', b, k / 2, 0, .2, .7 if k % 2 == 0 else .5, -10, .3)
            for bt in (.5, 1.5, 2.5, 3.5): P('comp', 'uke', b, bt, voice(c, 67, 1)[0], .3, .7, -4, .35)
            for bt in (0, 1, 2, 3): P('drums', 'cowbell', b, bt, 0, .2, .6, -15, -.4)
        P('drums', 'crash', b0, 0, 0, 3, .8, -6); fill(s, b0 + 7, 0 if en else 2, v=.75)
    T('lead', 'trumpet', 0, A, .85, 0, -.15); T('lead', 'trumpet', 0, A, .8, -4, .2, harm=Ac); T('lead', 'clar', 0, A, .7, -7, .3)
    M2 = 'B5 D6:.5 B5:.5 G5 B5 | A5:1.5 F#5:.5 D5:2 | C#5:.5 E5:.5 A5 G5:.5 E5:.5 C#5 | F#5:1.5 E5:.5 D5:2 | B5 D6:.5 B5:.5 G5 B5 | A5 D6:.5 A5:.5 F#5 A5 | G#5:.5 B5:.5 E6 D6:.5 B5:.5 G#5 | A5:2 r:.5 A4:.5 A5:.5 r:.5'
    T('lead', 'fiddle', 8, M2, .85, 0, 0); T('lead', 'accordion', 8, M2, .75, -4, -.25); T('lead', 'xylo', 8, M2, .6, -10, .35); T('ctr', 'tbn', 8, 'B3:2 D4:2 | A3:3 r | E4:2 C#4:2 | D4:3 r | B3:2 D4:2 | F#4:3 r | E4:2 D4:2 | C#4:3 r', .75, 0, .3)
    T('lead', 'trumpet', 16, A, .9, 0, -.15); T('lead', 'trumpet', 16, A, .8, -4, .2, harm=Ac); T('lead', 'fiddle', 16, A, .85, -2, 0, tr=12); T('lead', 'picc', 16, A, .55, -12, .3, tr=12); T('ctr', 'alphorn', 16, 'A3:2 D4:2 | B3:2 D4:2 | F#4:2 D4:2 | E4:3 r | F#4:2 D4:2 | D4:2 B3:2 | C#4:2 E4:2 | D4:3 r', .9, 1, .3)
    H, R_ = ir('hall'), ir('room'); F = s.finish
    m = master({'full': F('drums', -21, (('hp', 34), ('pk', 380, .9, -3)), -18, R_, (-20, 2.5, .012, .1)) + F('bass', -21.5, (('hp', 40), ('lp', 5000)), -22, R_) + F('comp', -24, (('hp', 200),), -15, R_) + F('lead', -18.5, (('hp', 170), ('pk', 2300, .7, 1)), -15, H, (-20, 2.5, .01, .15)) + F('ctr', -25, (('hp', 130),), -13, H)}, -15.5)
    return s, m, {'full': 3}

def results():
    s = Song(92, 16, swing=.58, name='results'); P = s.play; T = s.tune; cs = ['GM7', 'Em7', 'CM7', 'D7', 'GM7', 'Em7', 'Am7', 'D7', 'CM7', 'Bm7', 'Em7', 'Am7', 'CM7', 'Bm7', 'Am7', 'D7']
    for b, c in enumerate(cs):
        r = root(c, 31); f = r + 7 if r + 7 < 46 else r - 5
        for bt, m, d in ((0, r, 1.4), (1.5, r + 12, .4), (2, f, 1.4)): P('bass', 'bass_fing', b, bt, m if m <= 41 else m - 12, d, .75); P('bass', 'cb_pizz', b, bt, m, d, .6, -4)
        v = voice(c, 57, 4)
        for k, j in enumerate((0, 2, 1, 3, 2, 3, 1, 2)): P('comp', 'kalimba', b, k / 2, v[j], .9, .7 if k % 4 == 0 else .55, 0, -.25)
        for bt in (1, 3): 
            for m in v[1:]: P('comp', 'uke', b, bt, m, .5, .55, -4, .3)
            P('perc', 'xstick', b, bt, 0, .3, .55, -3)
        P('perc', 'cajon', b, 0, -4, .4, .65, 0); P('perc', 'cajon', b, 2.5, -4, .4, .5, -2)
        for k in range(8): P('perc', 'shaker', b, k / 2, 0, .3, .65 if k % 2 else .4, -6, .35)
        for m, ins, pn in zip(v[1:], ('vc_sus', 'vla_sus', 'vln_sus'), (.35, .1, -.35)): P('pad', ins, b, 0, m, 3.95, .5, 0, pn)
    T('lead', 'clar', 0, 'B4:1.5 D5:.5 F#5 D5 | E5:1.5 D5:.5 B4:2 | G4:.5 B4:.5 E5 D5:.5 B4:.5 G4 | A4:2.5 D4:.5 D5:.5 r:.5 | B4:1.5 D5:.5 F#5 A5 | G5:1.5 E5:.5 B4:2 | C5:.5 E5:.5 A5 G5:.5 E5:.5 C5 | D5:3 r', .75, 0, -.1)
    T('lead', 'flute', 8, 'G5:1.5 E5:.5 B4 G5 | F#5:1.5 D5:.5 B4:2 | G5:.5 B5:.5 E5 G5:.5 F#5:.5 E5 | C5:3 r | G5:1.5 E5:.5 B4 G5 | A5:1.5 F#5:.5 D5:2 | C5:.5 E5:.5 G5 E5:.5 C5:.5 A4 | A4:2.5 D5:.5 D6:.5 r:.5', .7, 0, .1)
    T('lead', 'harmonica', 8, 'E4:3 r | D4:3 r | B3:2 E4:2 | E4:3 r | E4:3 r | D4:2 F#4:2 | E4:2 C4:2 | F#4:3 r', .5, -8, -.3)
    H, R_ = ir('hall'), ir('room'); F = s.finish
    m = master({'full': F('perc', -25.5, (('hp', 50),), -15, R_) + F('bass', -22, (('hp', 38), ('lp', 5000)), None, None, (-22, 2.5, .01, .15)) + F('comp', -22, (('hp', 170),), -14, R_) + F('lead', -19.5, (('hp', 170),), -12, H, (-20, 2, .015, .2)) + F('pad', -27, (('hp', 150),), -12, H)}, -17.5)
    return s, m, {'full': 2.5}

def one(name, s, buses, lev, dur):
    H = ir('hall'); x = 0
    for b, (g, r) in buses.items(): y = s.bus[b]; x = x + eq(y + eq(signal.fftconvolve(y, H, axes=0)[: s.N], ('hp', 200)) * db(r), ('hp', 34)) * db(g)
    x = comp(x, -20, 2, .015, .15); x = x[: n_(dur)]; x = fade(x, .0005, min(1.2, dur * .35)); x = x * db(lev - loudmax(x)); x = limit(x, -1.5); write_ogg(f'{OUT}race/{name}.0.ogg', x, 4); print(name, round(len(x) / SR, 2), 'peak', round(truepeak(x), 1), 'loud', round(loudmax(x), 1), flush=True)
def stingers():
    # countdown: one hit per second at 60 BPM, the sound grows with every number
    s = Song(60, 2, loop=False, name='cd'); P = s.play
    for k in range(3):
        for i, g in (('taiko', 0), ('gran', -3), ('cowbell', -14)): P('d', i, 0, k, 0, .8, .85 + .05 * k, g, hum=0)
        for m, i in ((38, 'tbn_st'), (45, 'tbn_st'), (57, 'horn_st'), (62, 'trumpet_st'))[: 2 + k]: P('t', i, 0, k, m, .3, .85, -3, hum=0)
        P('t', 'alphorn', 0, k, 57, .42, .9, -1, hum=0); P('t', 'chime', 0, k, 81, .6, .7, -10, hum=0)
        if k == 2:
            for j in range(8): P('d', 'snare', 0, 2 + j / 8, 0, .1, .3 + .07 * j, -5)
    for i, g in (('taiko', 1), ('gran', 0), ('crash', -3), ('snare', -4)): P('d', i, 0, 3, 0, 1.5, 1, g, hum=0)
    for m, i, p in ((38, 'tbn', .3), (45, 'tbn', .4), (62, 'horn', .2), (66, 'trumpet', -.2), (69, 'trumpet', .1), (74, 'trumpet', 0)): P('t', i, 0, 3, m, .9, 1, -3, p, hum=0)
    P('t', 'alphorn', 0, 3, 62, 1.0, 1, 0, hum=0); P('t', 'tubular', 0, 3, 74, 1.5, .8, -8, hum=0); one('st_countdown', s, {'d': (0, -14), 't': (0, -11)}, -11, 4.9)
    # win: the first line of the tune as a fanfare
    s = Song(150, 6, loop=False, name='win'); T = s.tune; P = s.play; W = 'D5:.5 F#5:.5 A5 G#5:.5 A5:.5 D6 | B5:.5 D6:.5 C#6:.5 E6:.5 D6:3.5'; hc = ['D', 'A', 'D', 'D']
    T('t', 'trumpet', 0, W, .95, 0, -.15, leg=.95); T('t', 'trumpet', 0, W, .9, -3, .2, harm=hc); T('t', 'fiddle', 0, W, .85, -5); T('t', 'horn', 0, W, .9, -3, .3, tr=-12); T('t', 'glock', 0, W, .7, -11, .3, tr=12)
    for b, c in ((0, 'D'), (2, 'E'), (4, 'G'), (5, 'A'), (6, 'D')):
        P('t', 'tuba', 0, b, root(c, 34), 1.7 if b < 4 else .9 if b < 6 else 3, .9, -2)
        for m in voice(c, 50, 3): P('t', 'tbn', 0, b, m, 1.6 if b < 4 else .8 if b < 6 else 3, .85, -6, .3)
        P('d', 'taiko', 0, b, 0, 1, .95, 0); P('d', 'kick', 0, b, 0, .4, .9, -1)
    for k in range(16): P('d', 'snare', 0, k * .25 + 2, 0, .2, .35 + .035 * k, -4)
    P('d', 'crash', 0, 0, 0, 3, .8, -5); P('d', 'crash', 0, 6, 0, 5, 1, -2); P('d', 'belltree', 0, 6, 0, 4, .8, -9)
    for m in (74, 78, 81, 86): P('t', 'tubular', 0, 6, m, 3, .8, -8)
    one('st_win', s, {'d': (-1, -14), 't': (0, -10)}, -10.5, 5.2)
    # finish line: friendly for every place
    s = Song(150, 4, loop=False, name='fin'); T = s.tune; P = s.play; W = 'A4:.5 D5:.5 F#5:.5 A5:.5 G#5:.5 A5:.5 D6:2.5'
    T('t', 'trumpet', 0, W, .85, 0, -.1); T('t', 'accordion', 0, W, .8, -4, .2); T('t', 'xylo', 0, W, .7, -8, -.3)
    for m in voice('D', 50, 4): P('t', 'horn', 0, 3, m, 2.2, .8, -5, .3)
    for b in (0, 1, 2, 3): P('d', 'kick', 0, b, 0, .3, .85, -1); P('d', 'claps', 0, b + .5, 0, .3, .8, -5)
    P('d', 'crash', 0, 3, 0, 3, .9, -4); P('t', 'tuba', 0, 3, 38, 2, .9, -2); one('st_finish', s, {'d': (-1, -14), 't': (0, -10)}, -11, 3.2)
    # new record: rising bells over a held chord
    s = Song(132, 4, loop=False, name='rec'); P = s.play
    for k, m in enumerate((69, 74, 78, 81, 86, 90)): P('t', 'chime', 0, k * .25, m, 1.5, .8, -2, (-.3, .3)[k % 2]); P('t', 'glock', 0, k * .25, m + 12, 1, .65, -7, (.3, -.3)[k % 2]); P('t', 'harp', 0, k * .25, m - 12, 1.5, .8, -4)
    s.tune('t', 'trumpet', 0, 'r:1.5 A5:.25 A5:.25 B5 C#6 D6:2.5', .9, -1); s.tune('t', 'horn', 0, 'r:1.5 F#4:.25 F#4:.25 G4 A4 F#4:2.5', .85, -4, .3)
    for m in voice('D', 50, 3): P('t', 'vla_sus', 0, 1.5, m + 12, 5, .7, -6)
    P('d', 'belltree', 0, 0, 0, 3, .8, -6); P('d', 'crash', 0, 4, 0, 4, .9, -4); P('d', 'taiko', 0, 4, 0, 1, .9, 0); one('st_record', s, {'d': (-2, -14), 't': (0, -9)}, -11.5, 4.0)

if __name__ == '__main__':
    os.makedirs(OUT + 'music', exist_ok=True); names = sys.argv[1:] or ['stingers', 'menu', 'podium', 'results', 'peak', 'peak2', 'places']
    for k in names:
        t0 = time.time()
        if k == 'stingers': stingers(); continue
        s, stems, q = globals()[k]()
        if k in ('places', 'peak2'):   # joins the stems of the race theme
            for n, x in stems.items(): write_ogg(f'{OUT}music/peak_{n}.ogg', x, q[n]); print(k, n, 'lufs %.1f peak %.1f' % (lufs(x), truepeak(x)), flush=True)
            j = json.load(open(f'{OUT}music_peak.json')); assert abs(j['seconds'] - s.L / SR) < 1e-6; j['stems'] = [n for n in j['stems'] if n not in stems] + list(stems); json.dump(j, open(f'{OUT}music_peak.json', 'w')); continue
        for n, x in stems.items(): write_ogg(f'{OUT}music/{k}_{n}.ogg', x, q[n]); print(k, n, 'lufs %.1f peak %.1f' % (lufs(x), truepeak(x)), flush=True)
        json.dump(dict(bpm=s.bpm, beats=s.beats, seconds=s.L / SR, stems=list(stems)), open(f'{OUT}music_{k}.json', 'w')); full = sum(v for a, v in stems.items() if a != 'avalanche')
        X = np.abs(np.fft.rfft(mono(full))) ** 2; f = np.fft.rfftfreq(len(full), 1 / SR); tot = X.sum(); bands = [round(10 * math.log10(X[(f >= a) & (f < b)].sum() / tot), 1) for a, b in ((20, 80), (80, 250), (250, 800), (800, 2500), (2500, 6000), (6000, 16000))]
        print(k, 'MIX %.1fs lufs %.1f peak %.1f bands(<80,250,800,2.5k,6k,16k) %s, %.0fs' % (s.L / SR, lufs(full), truepeak(full), bands, time.time() - t0), flush=True)

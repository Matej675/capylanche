"""The orchestra: named instruments built from the CC0 sample sets (see docs/credits/audio.md)."""
import os, glob, re
import numpy as np, soundfile as sf
from dsp import *
from instruments import *
from instruments import _pitch

VS, VC, FP, KIT, FS = 'vsco/', 'vcsl/', 'fp/', 'virt/Samples/', '../fs/'
N = r'(?P<n>[A-G]#?-?\d)'
SI, SM = VC + 'Idiophones/Struck Idiophones/', VC + 'Membranophones/Struck Membranophones/'
EB = VC + 'Aerophones/Edge-blown Aerophones/'

def _kit(piece, pat, out, mics):
    """Blend the time-aligned microphones of the Virtuosity kit into single files (cached)."""
    d = CACHE + 'kit_' + out + '/'
    if not os.path.isdir(d):
        final, d = d, f'{CACHE}tmp{os.getpid()}_{out}/'; os.makedirs(d)
        ref = next(iter(mics))
        for p in sorted(glob.glob(f'{DL}{KIT}{ref}/{piece}/{ref}_{pat}*')):
            tail = os.path.basename(p)[len(ref):]; acc = None
            for m, g in mics.items():
                q = f'{DL}{KIT}{m}/{piece}/{m}{tail}'
                if not os.path.exists(q): continue
                x, sr = sf.read(q, always_2d=True)
                x = np.repeat(x[:, :1], 2, 1) if x.shape[1] == 1 else x[:, :2]
                x = x * db(g) / (.0001 + 1); x = x if sr == SR else resamp(x, sr / SR)
                if acc is None: acc = x.copy()
                else:
                    n = max(len(acc), len(x)); acc = pad(acc, n) + pad(x, n)
            sf.write(d + tail[1:].rsplit('.', 1)[0] + '.wav', acc, SR, subtype='FLOAT')
        os.path.isdir(final) or os.rename(d, final)   # whole or not at all: several scripts may run at once
    return '../cache/kit_' + out + '/*'

VL = r'_vl(?P<v>\d+)(_rr|\.)'
def drum(piece, pat, out, mics, **kw): return hits(_kit(piece, pat, out, mics), VL, **kw)

SPEC = {
    # strings
    'vln_spic': lambda: pitched(VS + 'Strings/Violin Section/Spic/*', N + r'_v(?P<v>\d)', rel=.18),
    'vln_sus': lambda: pitched(VS + 'Strings/Violin Section/susVib/*', N + r'_v(?P<v>\d)', rel=.3, att=.05, sustain=True, dark=.5),
    'vln_trem': lambda: pitched(VS + 'Strings/Violin Section/Trem/*', N + r'(_v(?P<v>\d))?', rel=.3, att=.05, sustain=True),
    'vln_pizz': lambda: pitched(VS + 'Strings/Violin Section/Pizz/*', N + r'_v(?P<v>\d)', rel=.4),
    'vla_spic': lambda: pitched(VS + 'Strings/Viola Section/spic/*', N + r'_v(?P<v>\d)', rel=.18),
    'vla_sus': lambda: pitched(VS + 'Strings/Viola Section/susvib/*', N + r'_v(?P<v>\d)', rel=.3, att=.05, sustain=True, dark=.5),
    'vla_trem': lambda: pitched(VS + 'Strings/Viola Section/trem/*', N + r'(_v(?P<v>\d))?', rel=.3, att=.05, sustain=True),
    'vc_spic': lambda: pitched(VS + 'Strings/Cello Section/spic/*', N + r'_v(?P<v>\d)', rel=.18),
    'vc_sus': lambda: pitched(VS + 'Strings/Cello Section/susvib/*', N + r'_v(?P<v>\d)', rel=.3, att=.05, sustain=True, dark=.5),
    'vc_trem': lambda: pitched(VS + 'Strings/Cello Section/trem/*', N + r'(_v(?P<v>\d))?', rel=.3, att=.05, sustain=True),
    'vc_pizz': lambda: pitched(VS + 'Strings/Cello Section/pizzT/*', N + r'_v(?P<v>\d)', rel=.4),
    'cb_pizz': lambda: pitched(VS + 'Strings/Solo Contrabass/Pizz/*', N + r'_v(?P<v>\d)', rel=.2, width=.3),
    'cb_spic': lambda: pitched(VS + 'Strings/Solo Contrabass/Spic/*', N + r'_v(?P<v>\d)', rel=.15, width=.3),
    'cb_sus': lambda: pitched(VS + 'Strings/Solo Contrabass/SusVib/*', N + r'_v(?P<v>\d)', rel=.3, att=.04, sustain=True, width=.3),
    'fiddle': lambda: pitched(VS + 'Strings/Solo Violin/Arco Vib/*', N + r'_(?P<v>[pf])', {'p': 0, 'f': 1}, rel=.09, att=.012, sustain=True, start=.03, width=.6),
    'fiddle_spic': lambda: pitched(VS + 'Strings/Solo Violin/spic/*', N + r'_v(?P<v>\d)', rel=.12, width=.6),
    # brass
    'horn': lambda: pitched(VS + 'Brass/F Horn/sus/*', N + r'_v(?P<v>\d)', rel=.2, att=.015, sustain=True, dark=.35),
    'horn_st': lambda: pitched(VS + 'Brass/F Horn/stac/*', N + r'_v(?P<v>\d)', rel=.15),
    'trumpet': lambda: pitched(VS + 'Brass/Trumpet/sus/*', N + r'_v(?P<v>\d)', rel=.12, att=.01, sustain=True),
    'trumpet_vib': lambda: pitched(VS + 'Brass/Trumpet/susvib/*', N + r'_v(?P<v>\d)', rel=.12, att=.01, sustain=True),
    'trumpet_st': lambda: pitched(VS + 'Brass/Trumpet/stac/*', N + r'_v(?P<v>\d)', rel=.12),
    'tbn': lambda: pitched(VS + 'Brass/Tenor Trombone/sus/*', N + r'_v(?P<v>\d)', rel=.15, att=.01, sustain=True, dark=.3),
    'tbn_st': lambda: pitched(VS + 'Brass/Tenor Trombone/stac/*', N + r'_v(?P<v>\d)', rel=.12),
    'tuba': lambda: pitched(VS + 'Brass/Tuba/sus/*', N + r'_v(?P<v>\d)', rel=.15, att=.01, sustain=True, width=.4),
    'tuba_st': lambda: pitched(VS + 'Brass/Tuba/stac/*', N + r'_v(?P<v>\d)', rel=.12, width=.4),
    'alphorn': lambda: alphorn(),
    # winds
    'flute': lambda: pitched(VS + 'Woodwinds/Flute/susvib/*', N, rel=.15, att=.02, sustain=True, width=.6),
    'flute_st': lambda: pitched(VS + 'Woodwinds/Flute/stac/*', N + r'_v(?P<v>\d)', rel=.15, width=.6),
    'picc': lambda: pitched(VS + 'Woodwinds/Piccolo/Sus/*', N, rel=.12, att=.01, sustain=True, width=.6),
    'clar': lambda: pitched(VS + 'Woodwinds/Clarinet/susLong/*', N + r'_v(?P<v>\d)', rel=.12, att=.015, sustain=True, width=.6),
    'clar_st': lambda: pitched(VS + 'Woodwinds/Clarinet/stac/*', N + r'_v(?P<v>\d)', rel=.12, width=.6),
    'bsn_st': lambda: pitched(VS + 'Woodwinds/Bassoon/stac/*', N + r'_v(?P<v>\d)', rel=.12, width=.6),
    'ocarina': lambda: pitched(EB + 'Ocarina, Typical/Sustains/SusVib/*', N, rel=.14, att=.012, sustain=True, width=.5),
    'ocarina_st': lambda: pitched(EB + 'Ocarina, Small/Staccato/*', N, rel=.12, width=.5),
    'recorder': lambda: pitched(EB + 'Baroque Soprano Recorder/Sustain/*', N, rel=.1, att=.008, sustain=True, width=.5),
    'alto': lambda: pitched(EB + 'Baroque Alto Recorder/SusVib/*', N, rel=.12, att=.01, sustain=True, width=.5),
    'harmonica': lambda: pitched(VC + 'Aerophones/Free Aerophones/Harmonica-Hohner-Special20-F/Sustains/Accented/*', N, rel=.08, att=.006, sustain=True, width=.6),
    'accordion': lambda: pitched(FP + 'x_ButtonAccordionHN/*/Button Accordion HN *.flac', r'HN ' + N + r'\.flac', rel=.09, att=.004, sustain=True, width=.8),
    # plucked, mallets, bells
    'uke': lambda: pitched(FP + 'x_Ukulele/*/samples/*.flac', r'^' + N + r'\.flac', rel=.18, width=.8),
    'strumstick': lambda: pitched(VC + 'Chordophones/Composite Chordophones/Strumstick/Finger/*', N + r'_vl(?P<v>\d)', rel=.2, width=.7),
    'harp': lambda: pitched(VC + 'Chordophones/Composite Chordophones/Folk Harp/*', r'Normal_' + N + r'_v(?P<v>\d)', rel=.8),
    'bass_pick': lambda: bass('Picked', 'pick'),
    'bass_fing': lambda: bass('Finger', 'finger'),
    'gtr_dist': lambda: pitched(FP + 'x_EGuitarFSBS-dist1/*/samples/bridge/*', N + r'_s\d_0', rel=.05, sustain=False, width=1),
    'gtr_clean': lambda: pitched(FP + 'x_EGuitarFSBS-direct/*/samples/bridge/*', N + r'_s\d_0', rel=.08, sustain=False, width=1),
    'marimba': lambda: pitched(SI + 'Marimba/*', N + r'_(?P<v>soft|med|loud)', {'soft': 0, 'med': 1, 'loud': 2}, rel=.35),
    'xylo': lambda: pitched(SI + 'Xylophone/Medium Mallets/*', N + r'_(?P<v>pp|ff)', {'pp': 0, 'ff': 1}, rel=.35),
    'glock': lambda: pitched(SI + 'Glockenspiel/*', r'(?P<v>medium|loud)_' + N, {'medium': 0, 'loud': 1}, rel=.8),
    'vibes': lambda: pitched(SI + 'Vibraphone/Soft Mallets/*', N + r'_v(?P<v>\d)', rel=.6),
    'chime': lambda: pitched(SI + 'Hand Chimes/*', N, rel=.8),
    'tubular': lambda: pitched(SI + 'Tubular Bells 1/*', N + r'_(?P<v>pp|p|f|ff)_', {'pp': 0, 'p': 0, 'f': 1, 'ff': 1}, rel=1.2),
    'kalimba': lambda: pitched(VC + 'Idiophones/Plucked Idiophones/Kalimba, Kenya/*', N + r'_k', rel=.4),
    'glass': lambda: pitched(VC + 'Idiophones/Friction Idiophones/Wine Glasses/Sustains/Slow/*', N, rel=.8, att=.2, sustain=True),
    'psaltery': lambda: pitched(VC + 'Chordophones/Zithers/Psaltery, Bowed and Plucked/LongBow/*', N, rel=.5, att=.05, sustain=True),
    # timpani and big drums
    'timp': lambda: timp(),
    'taiko': lambda: hits(VS + 'VSCO 1 Percussion/drums/other/ethnic/giant/mallet/*', r'_(?P<x>mf|f|ff)_', gain=2, rel=.3),
    'taiko_stk': lambda: hits(VS + 'VSCO 1 Percussion/drums/other/ethnic/giant/sticks/*', r'_(?P<x>mf|f|ff|fff)_', rel=.2),
    'gran': lambda: hits(SM + 'Bass Drum 1/*', r'_v(?P<v>\d)', rel=.3),
    'tomfl': lambda: hits(SM + 'Tom 2/Mallet/*', r'HitM_v(?P<v>\d)', rel=.2),
    'frame': lambda: hits(SM + 'Frame Drum/*', r'_Hit_v(?P<v>\d)', rel=.2),
    # small percussion
    'cowbell': lambda: hits(SI + 'Cowbells/*', r'Hit_v(?P<v>\d)', rel=.1, width=.6),
    'claps': lambda: hits(SI + 'Claps/*', r'Clap_rr', rel=.05),
    'tamb': lambda: hits(SI + 'Tambourine 1/*', r'(Hit_v|Shake_rr)', rel=.05),
    'tamb_hit': lambda: hits(SI + 'Tambourine 1/*', r'Hit_v', rel=.05),
    'sleigh': lambda: hits(SI + 'Sleigh Bells/*', r'(Hit_rr|hit)', rel=.1),
    'shaker': lambda: hits(KIT + 'perc/close/shaker/*', None, rel=.03, width=.8),
    'triangle': lambda: hits(SI + 'Triangles/Triangle1_Hit_*', r'_v(?P<v>\d)_', rel=.3),
    'woodblock': lambda: hits(SI + 'Woodblock/*', None, rel=.05, width=.6),
    'cabasa': lambda: hits(KIT + 'perc/close/cabasa/*', None, rel=.03),
    'belltree': lambda: hits(SI + 'Bell Tree/Stroke/*', None, rel=.8, level=False),
    'suscym': lambda: hits(SI + 'Suspended Cymbal 1/*', r'cresc_(2|4)s', rel=.3, level=False),
    'gong': lambda: hits(SI + 'Gong 1/*', None, rel=.8),
    'anvil': lambda: hits(SI + 'Anvil/*', None, rel=.2),
    'cajon': lambda: hits(SI + 'Cajon/*', None, rel=.08),
    # drum kit
    'kick': lambda: drum('kick', 'kick_snoff', 'kick', dict(kickmic=0, mid=-6, oh=-14, room=-10), rel=.1, width=.4),
    'snare': lambda: drum('snare', 'snare_center', 'snare', dict(snaremic=0, mid=-4, oh=-7, room=-5), rel=.12, width=.7),
    'rim': lambda: drum('snare', 'snare_rimshot', 'rim', dict(snaremic=0, mid=-4, oh=-7, room=-5), rel=.12, width=.7),
    'xstick': lambda: drum('snare', 'snare_crossstick', 'xstick', dict(snaremic=0, mid=-4, oh=-8, room=-8), rel=.1, width=.7),
    'ghost': lambda: drum('snare', 'snare_offcenter', 'ghost', dict(snaremic=0, mid=-4, oh=-8, room=-10), rel=.1, width=.7),
    'hat': lambda: drum('hh', 'hh_closed', 'hat', dict(oh=0, mid=-6), rel=.04, width=.7),
    'hat_half': lambda: drum('hh', 'hh_half', 'hat_half', dict(oh=0, mid=-6), rel=.05, width=.7),
    'hat_open': lambda: drum('hh', 'hh_open', 'hat_open', dict(oh=0, mid=-6), rel=.05, width=.7),
    'crash': lambda: drum('crash', 'crash_crash', 'crash', dict(oh=0, mid=-6, room=-6), rel=.6),
    'ride': lambda: drum('ride', 'ride_ride', 'ride', dict(oh=0, mid=-6), rel=.3),
    'ride_bell': lambda: drum('ride', 'ride_bell', 'ride_bell', dict(oh=0, mid=-6), rel=.3),
    'tomh': lambda: drum('htom', 'htom_center', 'tomh', dict(mid=0, oh=-4, room=-6), rel=.15, width=.8),
    'toml': lambda: drum('ltom', 'ltom_center', 'toml', dict(mid=0, oh=-4, room=-6), rel=.15, width=.8),
}

def alphorn():
    """Two real alphorn recordings (freesound 507468 and 784885)."""
    zs = []
    for i, (t0, t1) in {'507468': (.1, 3.05), '784885': (7.3, 17.3)}.items():
        p = CACHE + f'alp_{i}.wav'
        if not os.path.exists(p): write_wav(p, fade(read(f'{DL}{FS}{i}.ogg', t0, t1, 'stereo'), .01, .15))
        zs.append(Zone(p, rootof(p, None), 0))
    save_pitch(); return Inst(zs, rel=.35, att=.02, sustain=True, width=.4)

def bass(kind, d):
    """Yamaha bass, one sample per semitone from E1."""
    zs = []
    for p in sorted(glob.glob(f'{DL}{FP}x_{kind}BassYR/*/samples/{d}/*.flac')):
        n = os.path.basename(p)[:-5]; k = 40 if n == 'E2' else 28 + (NOTE[n[0]] + ('#' in n) - 4) % 12
        zs.append(Zone(p, float(k), 0))
    return Inst(zs, rel=.05, width=.2)

def timp():
    """Timpani: the strongest partial between 55 and 190 Hz is the note."""
    zs = []
    for p in sorted(glob.glob(DL + SM + 'Timpani 2/Hit/*main*')):
        m = re.search(r'Timpani(\d[A-Z])_hit_v(\d)', os.path.basename(p))
        if not m or int(m[2]) < 3: continue
        k = 'timp:' + os.path.basename(p)
        if k not in _pitch:
            x = read(p, 0, 1.6); y = x[n_(.15):n_(1.2)]; F_ = np.abs(np.fft.rfft(y * np.hanning(len(y)), 1 << 18)); f = np.fft.rfftfreq(1 << 18, 1 / SR); w = (f > 55) & (f < 190)
            _pitch[k] = 69 + 12 * float(np.log2(f[w][F_[w].argmax()] / 440))
        zs.append(Zone(p, _pitch[k], int(m[2])))
    save_pitch(); return Inst(zs, rel=.5)

_c = {}
def I(name):
    if name not in _c: _c[name] = SPEC[name]()
    return _c[name]

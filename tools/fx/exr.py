"""Minimal reader for uncompressed scanline OpenEXR files (the Unity Labs flipbooks), numpy only."""
import struct
import numpy as np


def read(path):
    b = open(path, 'rb').read(); assert b[:4] == b'\x76\x2f\x31\x01'
    p = 8; h = {}
    def cstr():
        nonlocal p
        e = b.index(b'\0', p); s = b[p:e].decode('latin1'); p = e + 1; return s
    while b[p] != 0:
        n = cstr(); t = cstr(); l = struct.unpack_from('<i', b, p)[0]; p += 4
        if t == 'chlist':       # these files state a wrong size for the channel list, so walk it instead
            q = p
            while b[q] != 0: q = b.index(b'\0', q) + 17
            l = q + 1 - p
        h[n] = (t, b[p:p + l]); p += l
    p += 1
    ch = []; c = h['channels'][1]; q = 0
    while c[q] != 0:
        e = c.index(b'\0', q); ch.append((c[q:e].decode(), struct.unpack_from('<i', c, e + 1)[0])); q = e + 17
    assert h['compression'][1][0] == 0, 'only uncompressed'
    x0, y0, x1, y1 = struct.unpack('<4i', h['dataWindow'][1]); w = x1 - x0 + 1; n = y1 - y0 + 1
    off = np.frombuffer(b, '<u8', n, p); out = {k: np.empty((n, w), np.float32) for k, _ in ch}
    for o in off:
        o = int(o); y, _ = struct.unpack_from('<ii', b, o); o += 8
        for k, t in ch:
            dt = {0: '<u4', 1: '<f2', 2: '<f4'}[t]; out[k][y - y0] = np.frombuffer(b, dt, w, o); o += w * np.dtype(dt).itemsize
    return out

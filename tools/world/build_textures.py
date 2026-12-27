# Downloads CC0 sources (Poly Haven, ambientCG) and packs them into the few textures the world shaders use.
import json, io, os, sys, zipfile, urllib.request
import numpy as np
from PIL import Image
C = '/tmp/claude-0/s/516623735224/scratchpad/world/src'; OUT = '/home/user/capylanche/public/textures/world'
os.makedirs(C, exist_ok=True); os.makedirs(OUT, exist_ok=True)
def get(url, name):
    p = f'{C}/{name}'
    if not os.path.exists(p):
        r = urllib.request.Request(url, headers={'User-Agent': 'asset-fetch/1.0'})
        with urllib.request.urlopen(r, timeout=120) as f, open(p, 'wb') as o: o.write(f.read())
    return p
def ph(asset, key, res='2k', fmt='jpg'):
    j = json.load(open(get(f'https://api.polyhaven.com/files/{asset}', f'{asset}.json')))
    return get(j[key][res][fmt]['url'], f'{asset}_{key}_{res}.{fmt}')
def img(p, size, mode='RGB'): return np.asarray(Image.open(p).convert(mode).resize((size, size), Image.LANCZOS)).astype(np.float32) / 255
def acg(asset, res='2K'):
    z = zipfile.ZipFile(get(f'https://ambientcg.com/get?file={asset}_{res}-JPG.zip', f'{asset}_{res}.zip')); d = {}
    for n in z.namelist():
        for k in ('Color', 'NormalGL', 'Displacement', 'Roughness'):
            if k in n: d[k] = io.BytesIO(z.read(n))
    return d
def save(a, name, q=88):
    Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/{name}.webp', quality=q, method=6); print(name, os.path.getsize(f'{OUT}/{name}.webp') // 1024, 'KB')
def norm01(h): lo, hi = np.percentile(h, 1), np.percentile(h, 99); return np.clip((h - lo) / (hi - lo + 1e-6), 0, 1)
S = 1024
# snow: RG normal, B height
n = img(ph('snow_02', 'nor_gl'), S); h = norm01(img(ph('snow_02', 'Displacement'), S, 'L'))
save(np.dstack([n[..., 0], n[..., 1], h]), 'snow', 90)
a = acg('Snow013'); n = img(a['NormalGL'], S); h = norm01(img(a['Displacement'], S, 'L'))
save(np.dstack([n[..., 0], n[..., 1], h]), 'groomed', 90)
# rock: colour with height in alpha is wasteful in webp, so: rock_d = colour, rock_n = RG normal, B height
c = img(ph('marble_cliff_05', 'Diffuse'), S); n = img(ph('marble_cliff_05', 'nor_gl'), S); h = norm01(img(ph('marble_cliff_05', 'Displacement'), S, 'L'))
g = c.mean(axis=2, keepdims=True); c = g + (c - g) * 0.75
save(c, 'rock_d', 85); save(np.dstack([n[..., 0], n[..., 1], h]), 'rock_n', 88)
# ice: R = cracks/brightness of the surface, G = deep layer (other pattern), B = frost
i1 = acg('Ice003'); i2 = acg('Ice001'); s1 = acg('Snow006')
r = norm01(img(i1['Color'], S, 'L')); g = norm01(img(i2['Color'], S, 'L')); b = norm01(img(s1['Displacement'], S, 'L'))
save(np.dstack([r, g, b]), 'ice', 90)
n1 = img(acg('Ice003')['NormalGL'], S); n2 = img(acg('Ice001')['NormalGL'], S)
save(np.dstack([np.clip(0.5 + (n1[..., 0] - 0.5) * 1.6, 0, 1), np.clip(0.5 + (n1[..., 1] - 0.5) * 1.6, 0, 1), n2[..., 0]]), 'ice_n', 90)
# glints: random unit normals and a noise channel
rng = np.random.default_rng(4); q = rng.normal(size=(256, 256, 3)); q[..., 2] = np.abs(q[..., 2]) + 0.35; q /= np.linalg.norm(q, axis=2, keepdims=True)
Image.fromarray((np.clip(q * 0.5 + 0.5, 0, 1) * 255).astype(np.uint8)).save(f'{OUT}/glint.png')

# ---------------------------------------------------------------- skies
def read_hdr(p):
    f = open(p, 'rb').read(); i = f.index(b'\n\n') + 2; j = f.index(b'\n', i); d = f[i:j].split(); H, W = int(d[1]), int(d[3]); p = j + 1
    out = np.zeros((H, W, 4), np.uint8); b = np.frombuffer(f, np.uint8)
    for y in range(H):
        assert b[p] == 2 and b[p + 1] == 2; p += 4
        for c in range(4):
            x = 0
            while x < W:
                n = int(b[p]); p += 1
                if n > 128: out[y, x:x + n - 128, c] = b[p]; p += 1; x += n - 128
                else: out[y, x:x + n, c] = b[p:p + n]; p += n; x += n
    e = out[..., 3].astype(np.int32); m = np.where(e > 0, np.exp2((e - 136).astype(np.float32)), 0)
    return out[..., :3].astype(np.float32) * m[..., None]
def write_hdr(p, a):
    m = a.max(axis=2); e = np.where(m > 1e-32, np.ceil(np.log2(np.maximum(m, 1e-32))), -128); k = np.exp2(-e) * 255.99
    o = np.dstack([np.clip(a * k[..., None], 0, 255), np.clip(e + 128, 0, 255)]).astype(np.uint8); H, W = m.shape
    with open(p, 'wb') as f:
        f.write(b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n' + f'-Y {H} +X {W}\n'.encode())
        for y in range(H):
            f.write(bytes([2, 2, W >> 8, W & 255]))
            for c in range(4):
                r = o[y, :, c].tobytes(); x = 0
                while x < W:
                    n = min(128, W - x); f.write(bytes([n]) + r[x:x + n]); x += n
def area(a, w, h): return a.reshape(h, a.shape[0] // h, w, a.shape[1] // w, 3).mean(axis=(1, 3))
SKIES = json.loads(os.environ.get('SKIES', '{"peak":"table_mountain_1_puresky","menu":"kloppenheim_06_puresky","smoking":"belfast_sunset_puresky"}'))
meta = {}
for name, asset in SKIES.items():
    a = read_hdr(ph(asset, 'hdri', '4k', 'hdr')); H, W, _ = a.shape
    l = a @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    top = l[:H // 2 + 20].copy(); y, x = np.unravel_index(np.argmax(area(np.repeat(top[: H // 2 // 8 * 8, :, None], 3, 2), W // 8, H // 2 // 8)[..., 0]), (H // 2 // 8, W // 8)); y, x = y * 8 + 4, x * 8 + 4
    el = 90 - (y + 0.5) / H * 180; az = (x + 0.5) / W * 360
    med = float(np.median(l[: H // 2])); a = a / med * 0.35            # normalise: median sky = 0.35
    clipv = 6.0
    sky = np.minimum(a[: H // 2 + 64], clipv)                          # a little below the horizon as well
    enc = (sky / clipv) ** (1 / 2.6)
    Image.fromarray((enc * 255 + 0.5).astype(np.uint8)).resize((4096, 1024 + 64), Image.LANCZOS).save(f'{OUT}/sky_{name}.webp', quality=90, method=6)
    # environment for reflections and ambient: no sun disc, snow below the horizon
    e = area(np.minimum(a, 5.0), 256, 128); hz = e[56:63].mean(axis=0, keepdims=True)
    upm = e[:62].mean(axis=(0, 1)); snow = upm * 0.62 + np.array([0.02, 0.05, 0.10])
    for k in range(64, 128): t = min(1, (k - 63) / 14); e[k] = hz[0] * (1 - t) * 0.8 + snow * t + hz[0] * 0 
    write_hdr(f'{OUT}/env_{name}.hdr', e)
    meta[name] = {'elevation': round(float(el), 2), 'azimuth': round(float(az), 2), 'horizon': [round(float(v), 3) for v in e[58:63].mean(axis=(0, 1))], 'zenith': [round(float(v), 3) for v in e[2:14].mean(axis=(0, 1))], 'clip': clipv, 'gamma': 2.6}
    print(name, asset, meta[name], os.path.getsize(f'{OUT}/sky_{name}.webp') // 1024, 'KB')
json.dump(meta, open(f'{OUT}/sky.json', 'w'), indent=1)

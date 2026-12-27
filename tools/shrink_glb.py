"""Lists or shrinks the pictures inside GLB files.  python tools/shrink_glb.py list|shrink|small files...
shrink: normal and roughness/metal/occlusion maps to half size, colour maps stay as they are. small: all maps."""
import sys, json, struct, io
from PIL import Image
mode, files = sys.argv[1], sys.argv[2:]; total = 0
for f in files:
    d = open(f, 'rb').read(); n = struct.unpack('<I', d[12:16])[0]; j = json.loads(d[20:20 + n]); b = d[28 + n:]
    use = {}
    for m in j.get('materials', []):
        p = m.get('pbrMetallicRoughness', {})
        for k, t in (('color', p.get('baseColorTexture')), ('orm', p.get('metallicRoughnessTexture')), ('normal', m.get('normalTexture')), ('orm', m.get('occlusionTexture')), ('emissive', m.get('emissiveTexture'))):
            if t: tx = j['textures'][t['index']]; use.setdefault(tx.get('extensions', {}).get('EXT_texture_webp', tx).get('source'), set()).add(k)
    new = {}
    for i, im in enumerate(j.get('images', [])):
        v = j['bufferViews'][im['bufferView']]; o = v.get('byteOffset', 0); raw = b[o:o + v['byteLength']]; p = Image.open(io.BytesIO(raw)); mb = p.size[0] * p.size[1] * 4 * 4 / 3 / 1048576; total += mb
        if mode == 'list': print(f.split('models/')[-1], i, p.size, p.mode, sorted(use.get(i, [])), f'{mb:.1f} MB', im.get('mimeType'))
        elif p.size[0] >= 1024 and (mode == 'small' or not use.get(i, {'color'}) & {'color', 'emissive'}):
            q = p.resize((p.size[0] // 2, p.size[1] // 2), Image.LANCZOS); w = io.BytesIO(); q.save(w, {'webp': 'WEBP', 'jpeg': 'JPEG'}.get(im['mimeType'].split('/')[1], 'PNG'), quality=93); new[im['bufferView']] = w.getvalue()
    if new:
        out = b''
        for i, v in enumerate(j['bufferViews']):
            raw = new.get(i, b[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]); out += b'\0' * (-len(out) % 4); v['byteOffset'] = len(out); v['byteLength'] = len(raw); out += raw
        out += b'\0' * (-len(out) % 4); j['buffers'][0]['byteLength'] = len(out); t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4)
        open(f, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(t) + len(out)) + struct.pack('<II', len(t), 0x4E4F534A) + t + struct.pack('<II', len(out), 0x004E4942) + out); print(f.split('models/')[-1], len(new), 'maps halved')
print(f'{total:.0f} MB in all')

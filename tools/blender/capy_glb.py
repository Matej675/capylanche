"""Tiny GLB writer: several skinned meshes that share one skeleton of translation-only joints, with custom vertex attributes."""
import json, struct
import numpy as np

CT = {np.dtype('float32'): 5126, np.dtype('uint16'): 5123, np.dtype('uint32'): 5125, np.dtype('uint8'): 5121, np.dtype('int8'): 5120, np.dtype('int16'): 5122}
TY = {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4'}


class Glb:
    def __init__(self):
        self.bin = bytearray(); self.j = dict(asset=dict(version='2.0', generator='capylanche capy tools'), scene=0, scenes=[dict(nodes=[])],
                                              nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[dict(name='mat')])

    def acc(self, a, target=None, norm=False, minmax=False):
        a = np.ascontiguousarray(a); n = 1 if a.ndim == 1 else a.shape[1]
        size = a.dtype.itemsize * n
        if target == 34962 and size % 4:                       # vertex attributes must be 4-byte aligned
            pad = (4 - size % 4) // a.dtype.itemsize; b = np.zeros((len(a), n + pad), a.dtype); b[:, :n] = a.reshape(len(a), n); raw, stride = b.tobytes(), size + pad * a.dtype.itemsize
        else:
            raw, stride = a.tobytes(), None
        while len(self.bin) % 4: self.bin.append(0)
        bv = dict(buffer=0, byteOffset=len(self.bin), byteLength=len(raw))
        if target: bv['target'] = target
        if stride: bv['byteStride'] = stride
        self.bin += raw; self.j['bufferViews'].append(bv)
        ac = dict(bufferView=len(self.j['bufferViews']) - 1, componentType=CT[a.dtype], count=len(a), type=TY[n])
        if norm: ac['normalized'] = True
        if minmax: ac['min'] = a.min(0).tolist(); ac['max'] = a.max(0).tolist()
        self.j['accessors'].append(ac); return len(self.j['accessors']) - 1

    def skeleton(self, joints):
        """joints: list of (name, parent or None, bind position)."""
        base = len(self.j['nodes']); names = [n for n, _, _ in joints]; pos = {n: np.array(p, float) for n, _, p in joints}
        for n, par, p in joints:
            t = pos[n] - (pos[par] if par else 0)
            self.j['nodes'].append(dict(name=n, translation=[round(float(v), 6) for v in t]))
        for i, (n, par, p) in enumerate(joints):
            if par: self.j['nodes'][base + names.index(par)].setdefault('children', []).append(base + i)
            else: self.j['scenes'][0]['nodes'].append(base + i)
        ibm = np.tile(np.eye(4, dtype=np.float32), (len(joints), 1, 1))
        for i, (n, _, p) in enumerate(joints): ibm[i, 3, :3] = -np.array(p, np.float32)
        self.j['skins'] = [dict(joints=[base + i for i in range(len(joints))], inverseBindMatrices=self.acc(ibm.reshape(-1, 16)))]

    def mesh(self, name, pos, nrm, uv, idx, weights=None, joints=None, extra=None, extras=None):
        at = dict(POSITION=self.acc(pos.astype(np.float32), 34962, minmax=True))
        q = np.clip(np.round(nrm * 32767), -32767, 32767).astype(np.int16); at['NORMAL'] = self.acc(q, 34962, norm=True)
        if uv is not None: at['TEXCOORD_0'] = self.acc(uv.astype(np.float32), 34962)
        if weights is not None:
            w = np.round(weights * 255).astype(int); w[np.arange(len(w)), w.argmax(1)] += 255 - w.sum(1)
            at['WEIGHTS_0'] = self.acc(w.astype(np.uint8), 34962, norm=True); at['JOINTS_0'] = self.acc(joints.astype(np.uint8), 34962)
        for k, v in (extra or {}).items():
            at[k] = self.acc(v, 34962, norm=v.dtype != np.float32)
        it = np.uint16 if len(pos) < 65536 else np.uint32
        prim = dict(attributes=at, indices=self.acc(idx.reshape(-1).astype(it), 34963), material=0)
        m = dict(name=name, primitives=[prim])
        if extras: m['extras'] = extras
        self.j['meshes'].append(m); node = dict(name=name, mesh=len(self.j['meshes']) - 1)
        if weights is not None: node['skin'] = 0
        self.j['nodes'].append(node); self.j['scenes'][0]['nodes'].append(len(self.j['nodes']) - 1)

    def save(self, path):
        while len(self.bin) % 4: self.bin.append(0)
        self.j['buffers'] = [dict(byteLength=len(self.bin))]
        js = json.dumps(self.j, separators=(',', ':')).encode()
        js += b' ' * (-len(js) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(self.bin)))
            f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
            f.write(struct.pack('<II', len(self.bin), 0x004E4942)); f.write(self.bin)

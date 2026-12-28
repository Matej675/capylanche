import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { shadeOnly } from '../shadows';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { lighter, simplifierReady } from './simplify';
import { impostorDims, propDepthMaterial, propMaterial, propUniforms, setPropTextures, LAYERS, type MatKey, type PropTextures } from './propMaterials';

export { propUniforms, propMaterial, type MatKey } from './propMaterials';

/** GLB packs in public/models/props. Node names are  prop|lod|material. */
const PACKS = ['trees', 'nature', 'village', 'track', 'mine', 'shed', 'gate', 'groomer', 'marks', 'landmarks', 'spans', 'statues'];
/** Big things that stand far away in numbers get a third, very light version made from the second one. */
const FAR = ['chalet', 'cabin_a', 'cabin_b', 'church', 'grandstand', 'shed_bay'];
const IMPOSTOR_ROWS = ['pine_a', 'pine_b', 'pine_c', 'pine_small', 'pine_dead'];

export interface PropItem { name: string; x: number; y: number; z: number; yaw: number; scale: number; tilt?: number; tint?: number }
interface Part { key: MatKey; geo: THREE.BufferGeometry }
interface PropDef { name: string; lods: Part[][]; near: Part[] | null; radius: number; height: number; impostor: number; extra: Record<string, unknown> }

/** Loads every prop pack and texture. base is import.meta.env.BASE_URL. */
export async function loadProps(base: string, onProgress?: (f: number) => void): Promise<PropLibrary> {
  const root = base.endsWith('/') ? base : `${base}/`; const total = PACKS.length + 9; let done = 0;
  const tick = <T>(v: T): T => { onProgress?.(++done / total); return v; };
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const T = (n: string, optional = false): Promise<ImageData | null> => pixels(`${root}textures/props/${n}.webp`).then(tick, (e) => { if (!optional) throw e; tick(0); return null; });
  const [sd, sn, sh, fd, fa, fn, id, ia, inr] = await Promise.all([T('solid_d'), T('solid_n'), T('solid_h'), T('foliage_d'), T('foliage_a'), T('foliage_n'), T('impostor_d', true), T('impostor_a', true), T('impostor_n', true)]);
  // Albedo + height, normal.xy + roughness + occlusion: packed here so that lossy WebP never has to carry an alpha channel.
  const tex: PropTextures = {
    solidD: arrayTexture(merge(sd!, sh!, 0), THREE.SRGBColorSpace), solidN: arrayTexture(merge(sn!, sh!, 1), THREE.NoColorSpace),
    foliageD: flatTexture(merge(fd!, fa!, 0), THREE.SRGBColorSpace), foliageN: flatTexture(fn!, THREE.NoColorSpace),
    impostorD: id && ia ? flatTexture(merge(id, ia, 0), THREE.SRGBColorSpace) : null, impostorN: inr && ia ? flatTexture(merge(inr, ia, 1), THREE.NoColorSpace) : null,
  };
  setPropTextures(tex); await simplifierReady;
  const packs = await Promise.all(PACKS.map((p) => loader.loadAsync(`${root}models/props/${p}.glb`).then(tick, (e) => { console.warn(`props: pack ${p} missing`, e); return tick(null); })));
  return new PropLibrary(packs.filter((p) => p !== null).map((p) => p.scene), tex);
}

async function pixels(url: string): Promise<ImageData> {
  const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const type = r.headers.get('content-type') ?? ''; if (type.includes('text/html')) throw new Error(`${url} not found`);
  const bmp = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(bmp, 0, 0); bmp.close();
  const d = g.getImageData(0, 0, c.width, c.height); c.width = c.height = 0; return d;
}
/** Writes one channel of b into the alpha of a. */
function merge(a: ImageData, b: ImageData, ch: number): ImageData { const p = a.data, q = b.data; for (let i = 0; i < p.length; i += 4) p[i + 3] = q[i + ch]!; return a; }
function common<T extends THREE.Texture>(t: T, cs: THREE.ColorSpace): T {
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = cs; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
function arrayTexture(d: ImageData, cs: THREE.ColorSpace): THREE.DataArrayTexture {
  const n = Math.round(d.height / d.width); if (n !== LAYERS.length) console.warn(`props: ${n} texture layers, expected ${LAYERS.length}`);
  const t = common(new THREE.DataArrayTexture(new Uint8Array(d.data.buffer), d.width, d.width, n), cs); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
function flatTexture(d: ImageData, cs: THREE.ColorSpace): THREE.DataTexture { return common(new THREE.DataTexture(new Uint8Array(d.data.buffer), d.width, d.height), cs); }

export class PropLibrary {
  private defs = new Map<string, PropDef>();
  private quad: THREE.BufferGeometry;
  readonly hasImpostors: boolean;
  constructor(scenes: THREE.Object3D[], readonly textures: PropTextures) {
    this.hasImpostors = textures.impostorD !== null;
    for (const s of scenes) s.traverse((o) => {
      const [name, lod, key] = (o.userData.name as string ?? o.name).split('|'); if (!name || lod === undefined) return;
      let d = this.defs.get(name); if (!d) { d = { name, lods: [], near: null, radius: 0, height: 0, impostor: -1, extra: {} }; this.defs.set(name, d); }
      if (lod === 'extra') { d.extra = { ...o.userData }; return; }
      if (!(o as THREE.Mesh).isMesh) return;
      const src = (o as THREE.Mesh).geometry; const geo = new THREE.BufferGeometry(); geo.setIndex(src.index);
      for (const [a, b] of [['position', 'position'], ['normal', 'normal'], ['uv', 'uv'], ['color', 'color'], ['_data', 'aData']] as const) { const at = src.getAttribute(a); if (at) geo.setAttribute(b, at); }
      if (!src.boundingBox) src.computeBoundingBox(); geo.boundingBox = src.boundingBox!.clone(); geo.computeBoundingSphere();
      const l = Number(lod); (d.lods[l] ??= []).push({ key: key as MatKey, geo });
      if (l === 0) { const bb = geo.boundingBox!; d.height = Math.max(d.height, bb.max.y); d.radius = Math.max(d.radius, Math.hypot(Math.max(-bb.min.x, bb.max.x), Math.max(-bb.min.z, bb.max.z))); }
    });
    // trees come with a third version for close up: snow as solid pillows
    for (const d of this.defs.values()) if (d.extra.impostor === true && d.lods[2]) { d.near = d.lods[2]; d.lods.length = 2; }
    for (const n of FAR) { const d = this.defs.get(n), l = d?.lods[1]; if (d && l && !d.lods[2]) d.lods[2] = l.map(p => ({ key: p.key, geo: lighter(p.geo, 0.2) })); }
    if (this.hasImpostors) IMPOSTOR_ROWS.forEach((n, i) => { const d = this.defs.get(n); if (d) { d.impostor = i; const s = impostorSize(d); impostorDims[i]!.set(s.w, s.h, i, IMPOSTOR_ROWS.length); } });
    this.quad = new THREE.BufferGeometry(); this.quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0]), 3)); this.quad.setIndex([0, 1, 2, 0, 2, 3]);
  }
  names(): string[] { return [...this.defs.keys()]; }
  has(name: string): boolean { return this.defs.has(name); }
  bounds(name: string): { radius: number; height: number } { const d = this.get(name); return { radius: d.radius, height: d.height }; }
  /** Extra data written by the modelling scripts, e.g. rail cross-section sizes or cable attachment points. */
  extra(name: string): Record<string, unknown> { return this.get(name).extra; }
  lodCount(name: string): number { return this.get(name).lods.length; }
  triangles(name: string): number[] { return this.get(name).lods.map((l) => l.reduce((a, p) => a + (p.geo.index?.count ?? 0) / 3, 0)); }
  /** Raw geometry, for effects that need it (debris, menus). */
  parts(name: string, lod = 0): readonly { key: MatKey; geo: THREE.BufferGeometry }[] { const d = this.get(name); return d.lods[Math.min(lod, d.lods.length - 1)]!; }
  private get(name: string): PropDef { const d = this.defs.get(name); if (!d) throw new Error(`unknown prop "${name}"`); return d; }

  /** A single object. Geometry and materials are shared, so cloning is cheap. */
  make(name: string, lod = 0, bake?: 1 | 2 | 3): THREE.Object3D {
    const g = new THREE.Group(); g.name = name;
    for (const p of this.parts(name, lod)) { const m = new THREE.Mesh(p.geo, propMaterial({ key: p.key, inst: false, bake })); m.castShadow = m.receiveShadow = true; m.customDepthMaterial = propDepthMaterial(p.key, false); g.add(m); }
    return g;
  }
  createField(items: PropItem[], opts: { chunk?: number; shadow?: boolean; shadowFar?: boolean } = {}): PropField { return new PropField(items, opts, (n) => this.get(n), this.hasImpostors ? this.quad : null); }
  /** time in seconds, strength 0 (calm) .. 1 (storm). */
  updateWind(time: number, strength: number): void { propUniforms.uTime.value = time % 3600; propUniforms.uWind.value = strength; }
}

/** Size of the billboard for a tree: shared by the baking page and the runtime. */
export function impostorSize(d: { radius: number; height: number }): { w: number; h: number } { return { w: d.radius * 2.06, h: d.height * 1.03 }; }

const F = 8; // floats per instance
/** One growable-free instance list with its meshes (one mesh per material, all sharing the buffer). */
class Batch {
  readonly data: Float32Array; readonly buf: THREE.InstancedInterleavedBuffer; readonly geos: THREE.InstancedBufferGeometry[] = []; readonly meshes: THREE.Mesh[] = [];
  n = 0; private range = { start: 0, count: 0 };
  constructor(cap: number, parts: readonly Part[], root: THREE.Object3D, shadowOnly: boolean, receive: boolean, label: string, farToo = false) {
    this.data = new Float32Array(cap * F); this.buf = new THREE.InstancedInterleavedBuffer(this.data, F, 1); this.buf.setUsage(THREE.DynamicDrawUsage);
    const a = new THREE.InterleavedBufferAttribute(this.buf, 4, 0), b = new THREE.InterleavedBufferAttribute(this.buf, 4, 4);
    for (const p of parts) {
      const g = new THREE.InstancedBufferGeometry(); g.index = p.geo.index; for (const k in p.geo.attributes) g.setAttribute(k, p.geo.attributes[k]!); g.setAttribute('iA', a); g.setAttribute('iB', b); g.instanceCount = 0;
      const m = new THREE.Mesh(g, propMaterial({ key: p.key, inst: true })); m.name = label; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.receiveShadow = receive; m.castShadow = shadowOnly;
      if (shadowOnly) {
        // Drawn into the sharp shadow map only: the camera does not see this layer.
        m.customDepthMaterial = propDepthMaterial(p.key, true); shadeOnly(m, true, farToo);
      }
      root.add(m); this.geos.push(g); this.meshes.push(m);
    }
  }
  flush(): void {
    const v = this.n > 0; for (let i = 0; i < this.meshes.length; i++) { this.meshes[i]!.visible = v; this.geos[i]!.instanceCount = this.n; }
    if (v) { this.range.start = 0; this.range.count = this.n * F; const r = this.buf.updateRanges; r.length = 0; r.push(this.range); this.buf.needsUpdate = true; }
  }
  dispose(): void { /* Shared vertex buffers stay alive, only the instance buffer goes. */ for (const g of this.geos) { for (const k of Object.keys(g.attributes)) if (k !== 'iA' && k !== 'iB') g.deleteAttribute(k); g.index = null; g.dispose(); } }
}
interface Kind { def: PropDef; lods: Batch[]; shadow: Batch | null; imp: Batch | null; near: Batch | null; impRow: number; d0: number; d1: number; cull: number; size: number; tree: boolean; thin: boolean }
interface Chunk { x: number; y: number; z: number; r: number; groups: Int32Array /* kind, start, end */; maxCull: number }

const LOD_Q = [0.62, 0.82, 1.0] as const;
const SHADOW_Q = [26, 42, 60] as const;
const VEIL = [0.3, 0.5, 0.25] as const; // what is left of a tree right in front of the camera: steps the samples can show
const smooth = (t: number): number => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
const NEAR_TREE = 21; // metres: closer than this, snow lies on the boughs as solid pillows
const BAND = 0.14; // width of the dithered cross-fade, as a fraction of the switch distance

/**
 * Thousands of static props. Per frame it only walks the visible chunks and copies 32 bytes per visible instance into
 * preallocated buffers: one draw call per prop, LOD and material, and a single one for all distant trees.
 */
export class PropField {
  readonly object = new THREE.Group();
  /** Filled by update(): useful for the debug overlay. */
  readonly stats = { instances: 0, triangles: 0, drawCalls: 0, shadowInstances: 0 };
  private src: Float32Array; private kinds: Kind[] = []; private chunks: Chunk[] = []; private imp: Batch | null = null;
  private frustum = new THREE.Frustum(); private m4 = new THREE.Matrix4(); private sphere = new THREE.Sphere(); private hasShadow: boolean;
  constructor(items: PropItem[], opts: { chunk?: number; shadow?: boolean; shadowFar?: boolean }, get: (n: string) => PropDef, quad: THREE.BufferGeometry | null) {
    const cs = opts.chunk ?? 40; this.hasShadow = opts.shadow !== false; this.object.name = 'propField'; this.object.matrixAutoUpdate = false;
    const kindOf = new Map<string, number>(); const counts: number[] = []; const defs: PropDef[] = [];
    const rows = items.map((it) => {
      let k = kindOf.get(it.name); if (k === undefined) { k = defs.length; kindOf.set(it.name, k); defs.push(get(it.name)); counts.push(0); } counts[k]!++;
      return { it, k, cx: Math.floor(it.x / cs), cz: Math.floor(it.z / cs) };
    });
    rows.sort((a, b) => a.cx - b.cx || a.cz - b.cz || a.k - b.k);
    let trees = 0;
    defs.forEach((d, k) => {
      const n = counts[k]!; const size = Math.hypot(d.radius, d.height * .5); const imp = d.impostor >= 0 && quad ? d.impostor : -1; if (imp >= 0) trees += n;
      const near = Math.min(n, 1200); const tree = d.impostor >= 0 || d.extra.impostor === true;
      const cull = tree ? 1100 : (d.name === 'fence' ? 135 : d.name === 'chalet' ? 360 : d.extra.cull as number | undefined) ?? Math.min(1100, 55 + size * 75); const d0 = tree ? 26 + d.height * 1.7 : (size > 6 ? 9 + size * 2.5 : 14 + size * 5.5);
      const lods = d.lods.map((p, l) => new Batch(l === 0 ? near : n, p, this.object, false, l === 0 || !tree, `${d.name}.${l}`));
      const sp = d.lods[Math.min(1, d.lods.length - 1)]!.filter((p) => p.key !== 'water');
      this.kinds.push({ def: d, lods, shadow: this.hasShadow && d.extra.noShadow !== true ? new Batch(Math.min(n, 900), sp, this.object, true, false, `${d.name}.shadow`, opts.shadowFar === true) : null, imp: null, near: d.near ? new Batch(Math.min(n, 160), d.near, this.object, false, true, `${d.name}.near`) : null, impRow: imp, d0, d1: tree ? 58 + d.height * 4.2 : Infinity, cull, size, tree, thin: d.name === 'flag_a' || d.name.startsWith('sign_') || d.name === 'pine_dead' });
      if (!tree && lods[2]) { const K = this.kinds[this.kinds.length - 1]!; K.imp = lods[2]; K.d1 = 62 + size * 4; }
    });
    if (trees && quad) { this.imp = new Batch(trees, [{ key: 'impostor', geo: quad }], this.object, false, false, 'impostors'); for (const k of this.kinds) if (k.impRow >= 0) k.imp = this.imp; }
    this.src = new Float32Array(rows.length * F); let i = 0;
    while (i < rows.length) {
      const a = rows[i]!; let j = i; const g: number[] = []; const bb = new THREE.Box3(); let mc = 0;
      while (j < rows.length && rows[j]!.cx === a.cx && rows[j]!.cz === a.cz) {
        const k = rows[j]!.k, s = j; while (j < rows.length && rows[j]!.cx === a.cx && rows[j]!.cz === a.cz && rows[j]!.k === k) {
          const t = rows[j]!.it, o = j * F; const kd = this.kinds[k]!, r = kd.def.radius * t.scale, h = kd.def.height * t.scale; const q = this.src;
          q[o] = t.x; q[o + 1] = t.y; q[o + 2] = t.z; q[o + 3] = t.scale; q[o + 4] = t.yaw; q[o + 5] = t.tilt ?? 0; q[o + 6] = t.tint ?? 0xffffff; q[o + 7] = 1;
          bb.expandByPoint(new THREE.Vector3(t.x - r, t.y - h * .1, t.z - r)); bb.expandByPoint(new THREE.Vector3(t.x + r, t.y + h, t.z + r)); mc = Math.max(mc, kd.cull * Math.max(1, t.scale)); j++;
        }
        g.push(k, s, j);
      }
      bb.getBoundingSphere(this.sphere); const c = this.sphere; this.chunks.push({ x: c.center.x, y: c.center.y, z: c.center.z, r: c.radius, groups: Int32Array.from(g), maxCull: mc }); i = j;
    }
  }
  /**
   * Call once per frame before rendering. Pass the camera as well: without it nothing is frustum culled.
   * quality 0 low, 1 medium, 2 high scales LOD and shadow distances.
   */
  update(cameraPos: THREE.Vector3, quality: 0 | 1 | 2, camera?: THREE.Camera): void {
    const cx = cameraPos.x, cy = cameraPos.y, cz = cameraPos.z, Q = LOD_Q[quality], sd = this.hasShadow ? SHADOW_Q[quality] : 0, src = this.src, kinds = this.kinds;
    for (let k = 0; k < kinds.length; k++) { const q = kinds[k]!; for (let l = 0; l < q.lods.length; l++) q.lods[l]!.n = 0; if (q.near) q.near.n = 0; if (q.shadow) q.shadow.n = 0; } if (this.imp) this.imp.n = 0;
    if (camera) { this.m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.m4, camera.coordinateSystem, camera.reversedDepth); }
    const sp = this.sphere;
    for (let c = 0; c < this.chunks.length; c++) {
      const ch = this.chunks[c]!; const dx = ch.x - cx, dy = ch.y - cy, dz = ch.z - cz; const d = Math.sqrt(dx * dx + dy * dy + dz * dz); if (d - ch.r > ch.maxCull) continue;
      let vis = true; if (camera) { sp.center.set(ch.x, ch.y, ch.z); sp.radius = ch.r; vis = this.frustum.intersectsSphere(sp); }
      const shad = d - ch.r < sd; if (!vis && !shad) continue; const g = ch.groups;
      for (let gi = 0; gi < g.length; gi += 3) {
        const K = kinds[g[gi]!]!, a = g[gi + 1]!, b = g[gi + 2]!; const L0 = K.lods[0]!, L1 = K.lods[1] ?? null, far = K.imp;
        // Whole group beyond the last switch: no per-instance distance work.
        for (let i = a; i < b; i++) {
          const o = i * F, x = src[o]!, y = src[o + 1]!, z = src[o + 2]!, s = src[o + 3]!; const ex = x - cx, ey = y + K.size * .5 * s - cy, ez = z - cz; const D = Math.sqrt(ex * ex + ey * ey + ez * ez); const sc = s < 1 ? s : 1 + (s - 1) * .7;
          if (shad && K.shadow && D < sd + K.size * s) push(K.shadow, src, o, 1, -1);
          if (!vis) continue; if (camera && K.size > 3) { sp.center.set(x, y + K.def.height * .5 * s, z); sp.radius = K.size * s; if (!this.frustum.intersectsSphere(sp)) continue; }   // big things one by one, the rest as a whole group
          const cull = K.cull * sc; if (D > cull) continue;
          const t0 = K.d0 * Q * sc, t1 = K.d1 * Q * sc, edge = cull * (1 - BAND); const fe = D > edge ? (cull - D) / (cull - edge) : 1;
          // a tree right in front of the camera turns see-through as a whole, so that it never hides the road
          if (K.tree && D < 16) { const R = K.def.radius * s, h = Math.sqrt(ex * ex + ez * ez), v = smooth((h - R - 1.2) / 3), w = VEIL[quality]; if (v < 0.99) { const c = v > 0 ? w + (0.999 - w) * v : w * smooth((h - R * 0.7) / (R * 0.3 + 1)); if (c > 0.03) push(K.near && quality > 0 ? K.near : L0, src, o, 2 + c, -1); continue; } }
          // flags and signs beside the road too: nothing on a pole may stand in front of the picture
          if (K.thin && D < 11) { const h = Math.sqrt(ex * ex + ez * ez), v = smooth((h - 3.4) / 3.2); if (v < 0.99) { if (v > 0.03) push(L0, src, o, 2 + v * 0.999, -1); continue; } }
          const tn = K.near && quality > 0 ? NEAR_TREE * Q * sc : 0;
          if (D < tn) { const f = D > tn * (1 - BAND) ? (tn - D) / (tn * BAND) : 1; push(K.near!, src, o, f, -1); if (f < 1) push(L0, src, o, -f, -1); continue; }
          if (D < t0 || !L1) push(L0, src, o, !L1 ? fe : D > t0 * (1 - BAND) ? (t0 - D) / (t0 * BAND) : 1, -1);
          if (L1 && D >= t0 * (1 - BAND) && D < t1) push(L1, src, o, D < t0 ? -(t0 - D) / (t0 * BAND) : far && D > t1 * (1 - BAND) ? (t1 - D) / (t1 * BAND) : fe, -1);
          if (far && D >= t1 * (1 - BAND)) push(far, src, o, D < t1 ? -(t1 - D) / (t1 * BAND) : fe, K.impRow);
        }
      }
    }
    const st = this.stats; st.instances = st.triangles = st.drawCalls = st.shadowInstances = 0;
    for (let k = 0; k < kinds.length; k++) { const q = kinds[k]!; for (let l = 0; l < q.lods.length; l++) this.done(q.lods[l]!); if (q.near) this.done(q.near); if (q.shadow) { q.shadow.flush(); st.shadowInstances += q.shadow.n; } }
    if (this.imp) this.done(this.imp);
  }
  private done(b: Batch): void { b.flush(); if (!b.n) return; const st = this.stats; st.instances += b.n; for (let i = 0; i < b.geos.length; i++) { st.drawCalls++; st.triangles += b.n * b.geos[i]!.index!.count / 3; } }
  dispose(): void { for (const k of this.kinds) { for (const l of k.lods) l.dispose(); k.near?.dispose(); k.shadow?.dispose(); } this.imp?.dispose(); this.object.clear(); this.object.removeFromParent(); }
}
function push(b: Batch, src: Float32Array, o: number, fade: number, row: number): void {
  const d = b.data, p = b.n * F; if (p >= d.length) return;
  d[p] = src[o]!; d[p + 1] = src[o + 1]!; d[p + 2] = src[o + 2]!; d[p + 3] = src[o + 3]!; d[p + 4] = src[o + 4]!; d[p + 5] = row < 0 ? src[o + 5]! : row; d[p + 6] = src[o + 6]!; d[p + 7] = fade < 0 && fade > -1e-4 ? 1 : fade; b.n++;
}

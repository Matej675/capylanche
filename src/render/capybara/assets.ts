import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { capy as capyDef, type CapyId } from '../../shared/roster';
import { makeStrandTexture, type FurTextures } from './furMaterial';
import { IDENTITY, nickEar, warp } from './identity';
import type { RigDef } from './rig';

export const MAX_SHELLS = 12;

export interface CapyGeometry { skin: THREE.BufferGeometry; shell: THREE.InstancedBufferGeometry }
export interface OutfitPart { geometry: THREE.BufferGeometry; extras: Record<string, unknown> }

/** Everything the views share. Create once with loadCapybaras(). */
export class CapybaraAssets {
  readonly shape = new Map<string, CapyGeometry>();
  readonly binds = new Map<CapyId, Float32Array>();
  readonly parts = new Map<string, THREE.BufferGeometry>();
  constructor(readonly rig: RigDef, readonly body: [THREE.BufferGeometry, THREE.BufferGeometry], readonly outfit: Map<string, THREE.BufferGeometry>, readonly tex: FurTextures, readonly knit: Record<string, THREE.Texture>) {}

  /** Bind-pose joints of one capybara. */
  bind(id: CapyId): Float32Array {
    let b = this.binds.get(id);
    if (!b) {
      b = this.rig.pos.slice(); const idn = IDENTITY[id], g = capyDef(id).girth;
      for (let i = 0; i < b.length; i += 3) warp(idn, g, b, i);
      this.binds.set(id, b);
    }
    return b;
  }

  /** Body geometry bent into one capybara; uv, skin weights and indices stay shared on the GPU. */
  geometry(id: CapyId, lod: 0 | 1): CapyGeometry {
    const key = id + lod; let g = this.shape.get(key); if (g) return g;
    const src = this.body[lod], skin = bend(src, id, true);
    const shell = new THREE.InstancedBufferGeometry(); shell.instanceCount = MAX_SHELLS; for (const k in skin.attributes) shell.setAttribute(k, skin.attributes[k]);
    const flow = src.getAttribute('aFlow'), idx = src.index!, keep: number[] = [];
    for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2); if (Math.max(flow.getW(a), flow.getW(b), flow.getW(c)) > .055) keep.push(a, b, c); }
    shell.setIndex(this.shellIndex(lod, keep));
    const lay = new Float32Array(MAX_SHELLS); for (let i = 0; i < MAX_SHELLS; i++) lay[i] = i;
    shell.setAttribute('aShell', new THREE.InstancedBufferAttribute(lay, 1)); shell.boundingSphere = skin.boundingSphere;
    this.shape.set(key, g = { skin, shell }); return g;
  }

  /** Hat or scarf geometry bent like the head it sits on. */
  part(name: string, id: CapyId): THREE.BufferGeometry | null {
    const src = this.outfit.get(name); if (!src) return null;
    const key = name + id; let g = this.parts.get(key);
    if (!g) {
      this.parts.set(key, g = bend(src, id, false));
      // the thickest neck: a narrow scarf would slide a centimetre too low at the throat
      if (id === 'bruno' && /^scarf_(short|long)/.test(name)) { const p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + .012 * Math.max(0, Math.min(1, (p.getZ(i) + .02) / .12))); p.needsUpdate = true; }
    }
    return g;
  }

  /** Faux fur and pompoms: the same geometry drawn once per shell layer. */
  fluff(name: string, id: CapyId): THREE.InstancedBufferGeometry | null {
    const key = name + id + '*', have = this.parts.get(key); if (have) return have as THREE.InstancedBufferGeometry;
    const src = this.part(name, id); if (!src) return null;
    const g = new THREE.InstancedBufferGeometry(); g.instanceCount = MAX_SHELLS; for (const k in src.attributes) g.setAttribute(k, src.attributes[k]); g.setIndex(src.index); g.boundingSphere = src.boundingSphere;
    const lay = new Float32Array(MAX_SHELLS); for (let i = 0; i < MAX_SHELLS; i++) lay[i] = i; g.setAttribute('aShell', new THREE.InstancedBufferAttribute(lay, 1)); this.parts.set(key, g); return g;
  }

  private readonly shellIdx: (THREE.BufferAttribute | undefined)[] = [];
  private shellIndex(lod: number, keep: number[]): THREE.BufferAttribute { return this.shellIdx[lod] ??= new THREE.BufferAttribute(new Uint16Array(keep), 1); }

  dispose(): void {
    for (const g of this.shape.values()) { g.skin.dispose(); g.shell.dispose(); }
    for (const g of this.parts.values()) g.dispose();
    for (const t of Object.values(this.tex)) t.dispose(); for (const t of Object.values(this.knit)) t.dispose();
    this.shape.clear(); this.parts.clear();
  }
}

/** Copy of a geometry with positions warped and normals turned by the local stretch of the warp. */
function bend(src: THREE.BufferGeometry, id: CapyId, isBody: boolean): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry(); for (const k in src.attributes) if (k !== 'position' && k !== 'normal') out.setAttribute(k, src.attributes[k]);
  out.setIndex(src.index); const idn = IDENTITY[id], girth = capyDef(id).girth;
  const p = src.getAttribute('position'), n = src.getAttribute('normal'), P = new Float32Array(p.count * 3), N = new Int16Array(p.count * 4);
  const q = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], e = .004, m = new THREE.Matrix3(), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    for (let k = 0; k < 4; k++) { q[k * 3] = x + (k === 1 ? e : 0); q[k * 3 + 1] = y + (k === 2 ? e : 0); q[k * 3 + 2] = z + (k === 3 ? e : 0); warp(idn, girth, q, k * 3); }
    P[i * 3] = q[0]; P[i * 3 + 1] = q[1]; P[i * 3 + 2] = q[2];
    m.set((q[3] - q[0]) / e, (q[6] - q[0]) / e, (q[9] - q[0]) / e, (q[4] - q[1]) / e, (q[7] - q[1]) / e, (q[10] - q[1]) / e, (q[5] - q[2]) / e, (q[8] - q[2]) / e, (q[11] - q[2]) / e).invert().transpose();
    v.set(n.getX(i), n.getY(i), n.getZ(i)).applyMatrix3(m).normalize();
    N[i * 4] = v.x * 32767; N[i * 4 + 1] = v.y * 32767; N[i * 4 + 2] = v.z * 32767;
    if (isBody && idn.nick) nickEar(P, i * 3, idn.nick);
  }
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  const nb = new THREE.InterleavedBuffer(N, 4); out.setAttribute('normal', new THREE.InterleavedBufferAttribute(nb, 3, 0, true));
  out.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .65, .1), 1.6);
  return out;
}

async function texture(loader: THREE.TextureLoader, url: string, srgb: boolean, repeat = false): Promise<THREE.Texture> {
  const t = await loader.loadAsync(url).catch(() => { console.warn('capybara texture missing: ' + url); return new THREE.Texture(); }); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** The paws rest on the knees in the bind pose, so the automatic weights glued shins and paws together a little:
 *  whoever stood up had his shins pulled towards his hands. A point now belongs to an arm or to a leg, never to both. */
function unglue(g: THREE.BufferGeometry, names: string[]): void {
  const idx = g.getAttribute('skinIndex'), w = g.getAttribute('skinWeight'), out = new Float32Array(w.count * 4);
  const kind = names.map(n => /^(arm|fore|hand|fing)/.test(n) ? 1 : /^(thigh|shin|foot|toe)/.test(n) ? 2 : 0);
  for (let i = 0; i < w.count; i++) {
    const sum = [0, 0, 0]; for (let k = 0; k < 4; k++) sum[kind[idx.getComponent(i, k)]] += w.getComponent(i, k);
    const drop = sum[1] > 0 && sum[2] > 0 ? (sum[1] > sum[2] ? 2 : 1) : -1; let t = 0;
    for (let k = 0; k < 4; k++) { const v = kind[idx.getComponent(i, k)] === drop ? 0 : w.getComponent(i, k); out[i * 4 + k] = v; t += v; }
    for (let k = 0; k < 4; k++) out[i * 4 + k] /= t || 1;
  }
  g.setAttribute('skinWeight', new THREE.BufferAttribute(out, 4));
}

const RENAME: Record<string, string> = { _flow: 'aFlow', _misc: 'aMisc', _part: 'aPart' };

/** Loads the shared model and textures once. `base` is import.meta.env.BASE_URL (or './'). */
export async function loadCapybaras(base: string, onProgress?: (f: number) => void): Promise<CapybaraAssets> {
  const gl = new GLTFLoader(), tl = new THREE.TextureLoader(); let done = 0; const total = 10;
  const step = <T>(p: Promise<T>): Promise<T> => p.then(v => { onProgress?.(++done / total); return v; });
  const T = base + 'textures/capybara/', M = base + 'models/capybara/';
  const [body, outfit, fur, normal, region, marks, skin, knitN, knitC, details] = await Promise.all([
    step(gl.loadAsync(M + 'capybara.glb')), step(gl.loadAsync(M + 'outfit.glb').catch(() => null)),
    step(texture(tl, T + 'fur.webp', false)), step(texture(tl, T + 'normal.webp', false)), step(texture(tl, T + 'region.webp', false)), step(texture(tl, T + 'marks.webp', false)), step(texture(tl, T + 'skin.webp', false)),
    step(texture(tl, T + 'knit_n.webp', false, true)), step(texture(tl, T + 'knit.webp', false, true)), step(texture(tl, T + 'details.webp', false, true)),
  ]);
  const meshes = (root: THREE.Object3D) => { const m = new Map<string, THREE.BufferGeometry>(); root.traverse(o => { const s = o as THREE.SkinnedMesh; if (!s.isMesh) return; for (const k in RENAME) { const a = s.geometry.getAttribute(k); if (a) { s.geometry.setAttribute(RENAME[k], a); s.geometry.deleteAttribute(k); } } m.set(s.name, s.geometry); }); return m; };
  const bm = meshes(body.scene); let sk: THREE.Skeleton | null = null; body.scene.traverse(o => { const s = o as THREE.SkinnedMesh; if (s.isSkinnedMesh) sk ??= s.skeleton; });
  const S = sk as unknown as THREE.Skeleton, n = S.bones.length, def: RigDef = { names: S.bones.map(b => b.name), parent: new Int16Array(n), pos: new Float32Array(n * 3) };
  for (let i = 0; i < n; i++) {
    const inv = S.boneInverses[i].elements; def.pos[i * 3] = -inv[12]; def.pos[i * 3 + 1] = -inv[13]; def.pos[i * 3 + 2] = -inv[14];
    // scarf nodes are simulated in root space, so they hang off the root directly
    def.parent[i] = def.names[i].startsWith('tail') ? -1 : S.bones.indexOf(S.bones[i].parent as THREE.Bone);
  }
  for (const k of ['body0', 'body1']) unglue(bm.get(k)!, def.names);
  return new CapybaraAssets(def, [bm.get('body0')!, bm.get('body1')!], outfit ? meshes(outfit.scene) : new Map(), { fur, normal, region, marks, skin, strand: makeStrandTexture() }, { knitN, knitC, details });
}

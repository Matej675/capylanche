import * as THREE from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

export const simplifierReady: Promise<void> = MeshoptSimplifier.ready;

/** A lighter version for far away. It shares the vertex data, only the triangle list is new. Normals and material layers weigh in, so windows and roofs keep their edges. */
export function lighter(src: THREE.BufferGeometry, share: number): THREE.BufferGeometry {
  const pos = src.getAttribute('position'), n = pos.count, nor = src.getAttribute('normal'), dat = src.getAttribute('aData'), A = 6;
  const P = new Float32Array(n * 3), Q = new Float32Array(n * A), idx = new Uint32Array(src.index!.array);
  for (let i = 0; i < n; i++) {
    P[i * 3] = pos.getX(i); P[i * 3 + 1] = pos.getY(i); P[i * 3 + 2] = pos.getZ(i);
    Q[i * A] = nor.getX(i); Q[i * A + 1] = nor.getY(i); Q[i * A + 2] = nor.getZ(i);
    if (dat) { Q[i * A + 3] = dat.getX(i); Q[i * A + 4] = dat.itemSize > 1 ? dat.getY(i) : 0; Q[i * A + 5] = dat.itemSize > 2 ? dat.getZ(i) : 0; }
  }
  const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, P, 3, Q, A, [0.35, 0.35, 0.35, 4, 1, 1], null, Math.floor(idx.length * share / 3) * 3, 0.03, ['Prune', 'Permissive']);
  const g = new THREE.BufferGeometry(); g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(out) : new Uint32Array(out), 1)); for (const k in src.attributes) g.setAttribute(k, src.attributes[k]!); g.boundingBox = src.boundingBox; g.boundingSphere = src.boundingSphere;
  return g;
}

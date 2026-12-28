// Snow the wind has piled up around the stones near the run. Without it they look as if they had been put on top of the snow.
import * as THREE from 'three';
import { propMaterial } from '../props/PropLibrary';

/** A stone: its place, how wide it stands in the snow (m), where it is along the run, and the height of the ground around it. */
export interface Stone { x: number; z: number; r: number; s: number; ground: (x: number, z: number) => number }

const SEG = 36, RINGS = [0.55, 0.84, 1.00, 1.18, 1.38, 1.62], RISE = [1, 0.93, 0.66, 0.31, 0.09, 0.02], PIECE = 420, LEE = { x: 0.80, z: 0.60 };

export function snowDrifts(stones: readonly Stone[]): THREE.Mesh[] {
  const out: THREE.Mesh[] = [], groups = new Map<number, Stone[]>(); for (const q of stones) { const k = Math.floor(q.s / PIECE); (groups.get(k) ?? groups.set(k, []).get(k)!).push(q); }
  for (const list of groups.values()) {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], thin: number[] = [];
    for (const q of list) {
      const o = pos.length / 3, seed = q.x * 1.7 + q.z * 2.3;
      RINGS.forEach((ring, k) => { for (let i = 0; i < SEG; i++) {
        // longer and higher on the side away from the wind, never quite round
        const a = i / SEG * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), lee = c * LEE.x + n * LEE.z, wob = Math.sin(a * 3 + seed) * 0.10 + Math.sin(a * 5 + seed * 1.9) * 0.06;
        const far = q.r * ring * (1 + (k > 1 ? 0.30 * Math.max(0, lee) + wob : wob * 0.5)), x = q.x + c * far, z = q.z + n * far, h = Math.min(0.8, 0.40 * q.r) * (0.80 + 0.42 * lee + wob * 1.5);
        pos.push(x, q.ground(x, z) + RISE[k]! * h + 0.025, z); thin.push(k < 3 ? 1 : k === 3 ? 0.86 : k === 4 ? 0.45 : 0); uv.push(x * 0.42, z * 0.42); } });
      for (let k = 0; k + 1 < RINGS.length; k++) for (let i = 0; i < SEG; i++) { const j = (i + 1) % SEG, a = o + k * SEG + i, b = o + k * SEG + j, c = a + SEG, d = b + SEG; idx.push(a, b, c, b, d, c); }
    }
    const N = pos.length / 3, g = new THREE.BufferGeometry(), col = new Float32Array(N * 4), dat = new Float32Array(N * 4); for (let i = 0; i < N; i++) { col[i * 4] = 0.680; col[i * 4 + 1] = 0.674; col[i * 4 + 2] = 0.666; col[i * 4 + 3] = thin[i]!; dat[i * 4 + 3] = 64; }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setAttribute('aData', new THREE.BufferAttribute(dat, 4)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, propMaterial({ key: 'solid', inst: false })); m.name = 'drifts'; m.matrixAutoUpdate = false; m.receiveShadow = true; out.push(m);
  }
  return out;
}

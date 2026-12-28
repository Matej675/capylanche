// Blocks of ice (or logs) along both sides of every jump. They show its shape: a wedge that rises towards the lip, seen from far away.
// They stand hardly higher than the snow, so running over them does nothing.
import * as THREE from 'three';
import { Rng } from '../../sim/math';
import { rampHeight, type Track } from '../../sim/track';
import { propMaterial } from '../props/PropLibrary';

const FIRN = 0, TIMBER = 6;   // the blocks are sawn from old hard snow: matt, rough, pale blue. Clear ice looked like the tiles of a swimming pool

export function kickerBlocks(track: Track): THREE.Mesh[] {
  const out: THREE.Mesh[] = [], rng = new Rng(track.def.seed + 17);
  for (const r of track.routes) for (const q of r.ramps) {
    if (r.side && r.side.look !== 'lake') continue;                 // the tunnels and bridges have wood or walls beside their jumps
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], dat: number[] = [], idx: number[] = [], wood = q.kind === 'wood', step = wood ? 2.4 : 1.05, big = q.height > 3 ? 1.5 : 1, whole = { ...q, d0: undefined, d1: undefined };
    for (const side of [-1, 1]) {
      const edge = side < 0 ? q.d0 : q.d1;
      for (let s = q.s0 + (q.s1 - q.s0) * 0.10; s < q.s1 - step * 0.5; s += step) {
        const last = s + step * 1.5 >= q.s1, e = last ? q.s1 + 0.09 : s + step - (wood ? 0.03 : 0.07), m = (s + e) / 2, hw = r.at(r.hw, m); let d = edge === undefined || Math.abs(edge) > hw ? side * (hw - 0.05) : edge + side * 0.22; if (Math.abs(d) > hw + 0.3) d = side * (hw + 0.3);
        const w = (wood ? 0.17 : 0.31 + rng.range(-0.02, 0.03)) * big, up = (wood ? 0.13 : 0.19 + rng.range(-0.03, 0.04)) * big, turn = rng.range(-0.02, 0.02), shade = rng.range(0.95, 1.35);
        const top = (t: number): number => r.at(r.y, t) + track.profile(r, t, d, false) + rampHeight(whole, Math.min(t, q.s1), 0, hw) + up;
        const hA = top(s), hB = top(e), deep = Math.min(0.45 + rampHeight(whole, Math.min(e, q.s1), 0, hw), q.height > 5 ? 0.45 : 99) + up;   // on the high falls the foot would show below the lip
        // eight corners, their edges cut off, every face with its own shading
        const c = (t: number, x: number, y: number): THREE.Vector3 => { const fx = r.at(r.fx, t), fz = r.at(r.fz, t), dd = d + x + turn * (t - m); const j = wood ? 0 : 0.035, k = Math.round(t * 50) * 7 + Math.round(x * 50) * 13 + Math.round(side * 3), z = (n: number): number => (Math.sin(k * 12.9 + n * 78.2) * 43758.5 % 1) * j; return new THREE.Vector3(r.at(r.x, t) - fz * (dd + z(1)) + fx * z(2), y + z(3) * 0.8, r.at(r.z, t) + fx * (dd + z(1)) + fz * z(2)); };
        const B = wood ? 0.05 : 0.06, face = (a: THREE.Vector3, b: THREE.Vector3, g: THREE.Vector3, h: THREE.Vector3, want: THREE.Vector3, uw: number, vw: number, k: number): void => {
          const n = b.clone().sub(a).cross(h.clone().sub(a)).normalize(), f = n.dot(want) < 0; if (f) n.negate(); const o = pos.length / 3, u0 = rng.next(), v0 = rng.next(), S = wood ? 1.1 : 2.2;
          for (const [p, u, v] of [[a, 0, 0], [b, uw, 0], [g, uw, vw], [h, 0, vw]] as const) { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(u0 + u / S, v0 + v / S); const t = Math.sqrt(shade * k / 2); const cap = n.y > 0.6 ? 1 : 0, low = v > 0 && !cap && !wood ? 0.66 : 1; col.push(wood ? t * 0.8 : t * (0.40 + 0.52 * cap) * low, wood ? t * 0.68 : t * (0.66 + 0.30 * cap) * low, wood ? t * 0.58 : t * (0.88 + 0.12 * cap) * low, n.y > 0.6 ? 1 : 0); dat.push(wood ? TIMBER : FIRN, 0, 0, 0); }
          if (f) idx.push(o, o + 2, o + 1, o, o + 3, o + 2); else idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
        };
        const L = e - s, rt = c(m, 1, 0).sub(c(m, 0, 0)), fw = c(e, 0, 0).sub(c(s, 0, 0)).normalize(), Y = new THREE.Vector3(0, 1, 0);
        face(c(s + B, -w + B, hA), c(s + B, w - B, hA), c(e - B, w - B, hB), c(e - B, -w + B, hB), Y, 2 * w, L, 1.1);
        for (const x of [-1, 1]) { const N = rt.clone().multiplyScalar(x);
          face(c(s + B, x * w, hA - B), c(e - B, x * w, hB - B), c(e - B, x * w, hB - deep), c(s + B, x * w, hA - deep), N, L, deep, 0.95);
          face(c(s + B, x * (w - B), hA), c(e - B, x * (w - B), hB), c(e - B, x * w, hB - B), c(s + B, x * w, hA - B), N.clone().add(Y), L, B, 1.25); }
        for (const [t, h, k] of [[s, hA, -1], [e, hB, 1]] as const) { const N = fw.clone().multiplyScalar(k), i = t - k * B;
          face(c(t, -w + B, h - B), c(t, w - B, h - B), c(t, w - B, h - deep), c(t, -w + B, h - deep), N, 2 * w, deep, 0.9);
          face(c(i, -w + B, h), c(i, w - B, h), c(t, w - B, h - B), c(t, -w + B, h - B), N.clone().add(Y), 2 * w, B, 1.25);
          for (const x of [-1, 1]) face(c(i, x * w, h - B), c(t, x * (w - B), h - B), c(t, x * (w - B), h - deep), c(i, x * w, h - deep), N.clone().addScaledVector(rt, x), B, deep, 1.1); }
      }
    }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setAttribute('aData', new THREE.Float32BufferAttribute(dat, 4)); g.setIndex(idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, propMaterial({ key: 'solid', inst: false })); m.name = 'kicker'; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = true; out.push(m);
  }
  return out;
}

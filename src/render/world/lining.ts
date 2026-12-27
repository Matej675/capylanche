// The wooden lining of the mine: boards from one timber frame to the next. They are laid along the route, so they follow every bend,
// and frames and boards are one mesh with the light of the lamps baked in.
import * as THREE from 'three';
import { Rng } from '../../sim/math';
import type { Route } from '../../sim/track';
import { propMaterial, type PropLibrary } from '../props/PropLibrary';

/** Metres between two frames. */
export const FRAME_STEP = 5;
const TIMBER = 6, TILE = 1.1, BAYS = 7;

/** Meshes with the attributes of the prop materials; the light (`aLit`) is baked by the caller. */
export function mineLining(r: Route, a: number, b: number, lib: PropLibrary, seed: number): THREE.Mesh[] {
  const rng = new Rng(seed), out: THREE.Mesh[] = [], frame = lib.parts('mine_frame', 0)[0].geo, stops: number[] = []; for (let s = a + 4; s < b - 2.5; s += FRAME_STEP) stops.push(s);
  let pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], dat: number[] = [], idx: number[] = [];
  const at = (s: number, d: number, h: number): [number, number, number] => { const fx = r.at(r.fx, s), fz = r.at(r.fz, s); return [r.at(r.x, s) - fz * d, r.at(r.y, s) + h, r.at(r.z, s) + fx * d]; };
  /** One face of a board, `u` across and along the grain. p(s, k): k = 0 and 1 are its two long edges. n = its normal as (towards +d, up). */
  const face = (s0: number, s1: number, n: [number, number], p: (t: number, k: number) => [number, number], wide: number, u0: number, v0: number, tint: number[], shade: (t: number, k: number) => number): void => {
    const N = 3, base = pos.length / 3;
    for (let i = 0; i <= N; i++) for (let k = 0; k < 2; k++) {
      const t = i / N, s = s0 + (s1 - s0) * t, [d, h] = p(t, k), fx = r.at(r.fx, s), fz = r.at(r.fz, s), q = shade(t, k); pos.push(...at(s, d, h)); nor.push(-fz * n[0], n[1], fx * n[0]); uv.push(u0 + k * wide / TILE, v0 + (s - s0) / TILE);
      col.push(Math.sqrt(tint[0] * q / 2), Math.sqrt(tint[1] * q / 2), Math.sqrt(tint[2] * q / 2), 0); dat.push(TIMBER, 0, 0, 16);
    }
    // which way round: compare with the normal once
    const A = new THREE.Vector3(...pos.slice(base * 3, base * 3 + 3) as [number, number, number]), B = new THREE.Vector3(...pos.slice(base * 3 + 3, base * 3 + 6) as [number, number, number]).sub(A), C = new THREE.Vector3(...pos.slice(base * 3 + 6, base * 3 + 9) as [number, number, number]).sub(A);
    const same = B.cross(C).dot(new THREE.Vector3(nor[base * 3], nor[base * 3 + 1], nor[base * 3 + 2])) > 0;
    for (let i = 0; i < N; i++) { const q = base + i * 2; if (same) idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); else idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  };
  const wood = (): number[] => { const k = rng.range(0.62, 1.18), grey = rng.range(0, 0.35); return [0.62 * k * (1 - grey * 0.35), 0.485 * k * (1 - grey * 0.1), 0.36 * k * (1 + grey * 0.35)]; };
  const flush = (): void => {
    if (!idx.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setAttribute('aData', new THREE.Float32BufferAttribute(dat, 4)); g.setIndex(idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, propMaterial({ key: 'solid', inst: false, lit: true })); m.name = 'mineLining'; m.matrixAutoUpdate = false; m.receiveShadow = true; out.push(m); pos = []; nor = []; uv = []; col = []; dat = []; idx = [];
  };
  stops.forEach((s0, n) => {
    const scale = Math.max(1, (r.at(r.hw, s0) * 2 + 0.6) / 7), yaw = r.at(r.yaw, s0), S = Math.sin(yaw), C = Math.cos(yaw), o = at(s0, 0, 0), base = pos.length / 3;
    { const P = frame.getAttribute('position'), Q = frame.getAttribute('normal'), U = frame.getAttribute('uv'), K = frame.getAttribute('color'), D = frame.getAttribute('aData'), I = frame.index!;
      const flip = n % 2 ? -1 : 1;   // every second frame turned round, so that two neighbours never look alike
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i) * scale * flip, z = P.getZ(i) * scale * flip, nx = Q.getX(i) * flip, nz = Q.getZ(i) * flip; pos.push(o[0] + C * x + S * z, o[1] + P.getY(i) * scale, o[2] + C * z - S * x); nor.push(C * nx + S * nz, Q.getY(i), C * nz - S * nx); uv.push(U.getX(i), U.getY(i));
        col.push(K.getX(i), K.getY(i), K.getZ(i), 0); dat.push(D.getX(i), D.getY(i), D.getZ(i), D.getW(i));
      }
      for (let i = 0; i < I.count; i++) idx.push(base + I.getX(i)); }
    const s1 = stops[n + 1]; if (s1 !== undefined) {
      const T = 0.055, wall = 4.03 * scale, corner = (t: number): number => 0.62 + 0.38 * Math.min(1, Math.min(t, 1 - t) * 5);
      const board = (side: number, h0: number, h1: number, e0 = s0, e1 = s1): void => {
        const d = side * (wall - rng.range(0, 0.05)), tint = wood(), u0 = rng.next(), v0 = rng.next() * 9, da = rng.range(-0.025, 0.025), db = rng.range(-0.025, 0.025), y = (t: number, k: number): number => (k ? h1 : h0) + da + (db - da) * t, low = 0.55 + 0.45 * Math.min(1, h0 / 0.9), dark = (t: number): number => corner(t) * low;
        face(e0, e1, [-side, 0], (t, k) => [d, y(t, k)], h1 - h0, u0, v0, tint, dark);
        if (h1 < 2.4) face(e0, e1, [0, 1], (t, k) => [d + side * T * k, y(t, 1)], T, u0, v0, tint, t => dark(t) * 1.15); else face(e0, e1, [0, -1], (t, k) => [d + side * T * k, y(t, 0)], T, u0, v0, tint, t => dark(t) * 0.6);
      };
      for (const side of [-1, 1]) {
        let h = 0.05; while (h < 3.1) { const w = rng.range(0.40, 0.62); if (!(h > 1.2 && rng.chance(0.07))) board(side, h, h + w); h += w + rng.range(0.012, 0.05); }
        for (h += 0.25; h < 4.9 * scale; h += rng.range(0.5, 0.8)) if (rng.chance(0.75)) board(side, h, h + rng.range(0.24, 0.36));
      }
      const top = 5.60 * scale, nB = 9, W = 7.9 * scale / nB;
      for (let i = 0; i < nB; i++) {
        if (rng.chance(0.10)) continue; const d0 = -3.95 * scale + i * W, w = W * rng.range(0.90, 0.985), h = top + rng.range(-0.01, 0.05), tint = wood(), u0 = rng.next(), v0 = rng.next() * 9, tilt = rng.range(-0.02, 0.02);
        face(s0, s1, [0, -1], (t, k) => [d0 + w * k, h + tilt * t], w, u0, v0, tint, t => corner(t) * 0.92);
        face(s0, s1, [i * 2 < nB ? 1 : -1, 0], (t, k) => [i * 2 < nB ? d0 + w : d0, h + tilt * t + T * k], T, u0, v0, tint, t => corner(t) * 0.6);
      }
    }
    if (n % BAYS === BAYS - 1) flush();
  });
  flush(); return out;
}

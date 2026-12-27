// Turns the track and the terrain function into chunked meshes.
import * as THREE from 'three';
import { clamp, clamp01, noise2, smoothstep } from '../../sim/math';
import { STEP, type Route, type Track } from '../../sim/track';
import type { SurfaceId } from '../../tuning';
import type { Terrain } from './terrain';

const OUTER = 15;               // how far the fine road mesh reaches beyond the road edge

function weights(surf: SurfaceId): [number, number, number, number] {
  switch (surf) { case 'ice': return [1, 0, 0, 0.2]; case 'rock': return [0, 0.8, 0, 0.4]; case 'powder': return [0, 0, 1, 0]; default: return [0, 0, 0, 1]; }
}

/** The road and its shoulders, following the line exactly. One mesh per ~64 m. */
export function roadMeshes(track: Track, terrain: Terrain, r: Route, material: THREE.Material, from = 0, to = r.length, outer = OUTER): THREE.Mesh[] {
  const out: THREE.Mesh[] = [], CH = 32;
  // rows: every sample, plus doubled rows at ramp lips and gap edges for crisp corners
  const rows: number[] = []; const cuts: number[] = [];
  for (const q of r.ramps) if (q.s1 > from && q.s1 < to) cuts.push(q.s1);
  for (const g of r.gaps) { cuts.push(g.s0, g.s1); }
  for (let s = Math.ceil(from / STEP) * STEP; s <= to + 0.01; s += STEP) if (!cuts.some(c => Math.abs(c - s) < 0.5)) rows.push(s);
  for (const c of cuts) if (c > from && c < to) rows.push(c - 0.02, c + 0.02);
  rows.sort((a, b) => a - b);
  // columns: dense at the edges, u in -1..1 = road, beyond = shoulder metres
  const road = [-1, -0.86, -0.66, -0.44, -0.22, 0, 0.22, 0.44, 0.66, 0.86, 1], sh = [0.7, 1.5, 2.6, 4, 6, 9, outer];
  const cols = sh.length * 2 + road.length, half = sh.length;
  const p = { s: 0, d: 0 };
  const hide = r !== track.main;
  const rowY: Float32Array[] = [], rowP: Float32Array[] = [], rowW: Float32Array[] = [], rowR: Float32Array[] = [];
  for (const s of rows) {
    const i = r.idx(s), hw = r.at(r.hw, s), cx = r.at(r.x, s), cz = r.at(r.z, s), fx = r.at(r.fx, s), fz = r.at(r.fz, s), k = r.at(r.k, s);
    const P = new Float32Array(cols * 3), W = new Float32Array(cols * 4), R = new Float32Array(cols * 3), Y = new Float32Array(cols);
    // do not let the mesh fold over itself inside tight bends
    const inner = Math.abs(k) > 1e-4 ? 0.82 / Math.abs(k) : 1e9;
    for (let c = 0; c < cols; c++) {
      let d: number;
      if (c < half) d = -hw - sh[half - 1 - c]; else if (c >= half + road.length) d = hw + sh[c - half - road.length]; else d = road[c - half] * hw;
      if (d * k > 0 && Math.abs(d) > inner) d = Math.sign(d) * inner;
      const x = cx - fz * d, z = cz + fx * d, x0 = Math.abs(d) - hw;
      let y: number;
      if (x0 <= 0.01) {
        p.s = s; p.d = d;
        const o = track.partner(r, s); y = r.at(r.y, s) + track.profile(r, s, d);
        if (o) { const g = track.ground(r, x, z, p); if (g !== -Infinity) y = g; }
      } else { y = terrain.height(x, z); const q = track.partner(r, s); if (!q && x0 < 5) { const e = r.at(r.y, s) + track.profile(r, s, d) + terrain.land(r, s, d > 0, x0, x, z); y = e; } }
      if (x0 >= outer - 0.1) y -= 1.6;                         // tuck the rim under the terrain
      if (hide && x0 > 3) y -= 0.5 + (x0 - 3) * 0.15;
      P[c * 3] = x; P[c * 3 + 1] = y; P[c * 3 + 2] = z; Y[c] = y;
      const surf = r.surf[i], w = weights(surf);
      let sw = track.surface(r, s, clamp(d, -hw, hw)); if (sw === 'rail' || sw === 'wood' || sw === 'water') sw = 'snow';
      const v = sw !== surf ? weights(sw) : w;
      const fade = 1 - smoothstep(0, 2.2, x0), e = d < 0 ? r.left[i] : r.right[i];
      let ice = v[0] * fade, rock = v[1] * fade, pow = v[2] * fade + (1 - fade) * 0.6;
      if (e === 'ice') ice = Math.max(ice, smoothstep(0.4, 1.6, x0) * 0.9 * (1 - smoothstep(9, 15, x0)));
      if (e === 'rock') { rock = Math.max(rock, smoothstep(0.6, 2, x0) * 0.6 * (1 - smoothstep(8, 15, x0))); pow *= 0.5; }
      W[c * 4] = ice; W[c * 4 + 1] = rock; W[c * 4 + 2] = pow; W[c * 4 + 3] = v[3] * fade;
      R[c * 3] = s; R[c * 3 + 1] = d; R[c * 3 + 2] = d / hw;
    }
    rowP.push(P); rowW.push(W); rowR.push(R); rowY.push(Y);
  }
  const nrm = rowNormals(rowP, cols);
  for (let a = 0; a < rows.length - 1; a += CH) {
    const b = Math.min(rows.length - 1, a + CH), n = b - a + 1;
    const pos = new Float32Array(n * cols * 3), nor = new Float32Array(n * cols * 3), w = new Float32Array(n * cols * 4), rd = new Float32Array(n * cols * 3); const idx: number[] = [];
    for (let i = 0; i < n; i++) { pos.set(rowP[a + i], i * cols * 3); nor.set(nrm[a + i], i * cols * 3); w.set(rowW[a + i], i * cols * 4); rd.set(rowR[a + i], i * cols * 3); }
    for (let i = 0; i < n - 1; i++) {
      const s = (rows[a + i] + rows[a + i + 1]) / 2;
      for (let c = 0; c < cols - 1; c++) {
        const d = (rowR[a + i][c * 3 + 1] + rowR[a + i][c * 3 + 4]) / 2;
        let hole = false; for (const g of r.gaps) if (g.kind !== 'lake' && s > g.s0 && s < g.s1 && d > (g.d0 ?? -999) && d < (g.d1 ?? 999)) hole = true;
        if (hole) continue;
        const q = i * cols + c; idx.push(q, q + 1, q + cols, q + 1, q + cols + 1, q + cols);
      }
    }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aW', new THREE.BufferAttribute(w, 4)); g.setAttribute('aRoad', new THREE.BufferAttribute(rd, 3)); g.setIndex(idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material); m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = `road:${r.id}:${Math.round(rows[a])}`; out.push(m);
  }
  return out;
}

function rowNormals(rows: Float32Array[], cols: number): Float32Array[] {
  const out: Float32Array[] = [];
  for (let i = 0; i < rows.length; i++) {
    const N = new Float32Array(cols * 3);
    // stay on this side of a lip: skip neighbours that are practically at the same place
    let a = i - 1, b = i + 1;
    const same = (p: number, q: number): boolean => Math.abs(rows[p][0] - rows[q][0]) + Math.abs(rows[p][2] - rows[q][2]) < 0.2;
    if (a < 0 || same(a, i)) a = i; if (b >= rows.length || same(b, i)) b = i; if (a === b) { a = Math.max(0, i - 1); b = Math.min(rows.length - 1, i + 1); }
    for (let c = 0; c < cols; c++) {
      const l = Math.max(0, c - 1), r = Math.min(cols - 1, c + 1), A = rows[a], B = rows[b], C = rows[i];
      const ux = B[c * 3] - A[c * 3], uy = B[c * 3 + 1] - A[c * 3 + 1], uz = B[c * 3 + 2] - A[c * 3 + 2], vx = C[r * 3] - C[l * 3], vy = C[r * 3 + 1] - C[l * 3 + 1], vz = C[r * 3 + 2] - C[l * 3 + 2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const q = Math.hypot(nx, ny, nz) || 1; N[c * 3] = nx / q; N[c * 3 + 1] = ny / q; N[c * 3 + 2] = nz / q;
    }
    out.push(N);
  }
  return out;
}

/** Everything beside the road: fine squares close to it, coarse ones far away, with skirts against cracks. */
export function terrainMeshes(terrain: Terrain, material: THREE.Material, holes: (x: number, z: number) => boolean): THREE.Mesh[] {
  const out: THREE.Mesh[] = [], SIZE = 192, M = 760;
  const x0 = Math.floor((terrain.minX - M) / SIZE), x1 = Math.ceil((terrain.maxX + M) / SIZE), z0 = Math.floor((terrain.minZ - M) / SIZE), z1 = Math.ceil((terrain.maxZ + M) / SIZE);
  for (let gx = x0; gx < x1; gx++) for (let gz = z0; gz < z1; gz++) {
    const cx = (gx + 0.5) * SIZE, cz = (gz + 0.5) * SIZE;
    terrain.height(cx, cz); const far = terrain.near.out;
    const cells = far < 140 ? 36 : far < 330 ? 18 : 8, st = SIZE / cells, n = cells + 3;
    const H = new Float32Array(n * n), O = new Float32Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = gx * SIZE + (i - 1) * st, z = gz * SIZE + (j - 1) * st; H[i * n + j] = terrain.height(x, z); O[i * n + j] = terrain.near.out; }
    const v = cells + 1, skirt = v * 4, count = v * v + skirt, pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), w = new Float32Array(count * 4); const idx: number[] = [];
    let ymin = 1e9;
    for (let i = 0; i < v; i++) for (let j = 0; j < v; j++) {
      const a = (i + 1) * n + j + 1, k = i * v + j, x = gx * SIZE + i * st, z = gz * SIZE + j * st; let y = H[a];
      const nx = H[a - n] - H[a + n], nz = H[a - 1] - H[a + 1], q = Math.hypot(nx, 2 * st, nz);
      nor[k * 3] = nx / q; nor[k * 3 + 1] = 2 * st / q; nor[k * 3 + 2] = nz / q;
      // the road mesh owns the ground near the road
      const o = O[a]; if (o < OUTER - 1) y -= smoothstep(OUTER - 1, OUTER - 7, o) * 3.4 + 0.12;
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z; w[k * 4 + 2] = 0.5 + 0.3 * noise2(x * 0.03, z * 0.03, 77); ymin = Math.min(ymin, y);
    }
    for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
      const k = i * v + j, x = gx * SIZE + (i + 0.5) * st, z = gz * SIZE + (j + 0.5) * st;
      if (far < 200 && holes(x, z)) continue;
      // cut along the shorter height difference for smoother ridges
      const h00 = pos[k * 3 + 1], h11 = pos[(k + v + 1) * 3 + 1], h01 = pos[(k + 1) * 3 + 1], h10 = pos[(k + v) * 3 + 1];
      if (Math.abs(h00 - h11) < Math.abs(h01 - h10)) idx.push(k, k + 1, k + v + 1, k, k + v + 1, k + v); else idx.push(k, k + 1, k + v, k + 1, k + v + 1, k + v);
    }
    // skirts
    const drop = st * 0.8 + 1; let s = v * v;
    const edge = (f: (i: number) => number, flip: boolean): void => { for (let i = 0; i < v; i++) { const k = f(i); pos.set([pos[k * 3], pos[k * 3 + 1] - drop, pos[k * 3 + 2]], s * 3); nor.set([nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]], s * 3); w.set([0, 0, w[k * 4 + 2], 0], s * 4); if (i > 0) { const a = f(i - 1), b = k, c = s - 1, d = s; void flip; idx.push(a, b, c, b, d, c, a, c, b, b, c, d); } s++; } };
    edge(i => i, true); edge(i => cells * v + i, false); edge(i => i * v, false); edge(i => i * v + cells, true);
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aW', new THREE.BufferAttribute(w, 4)); g.setIndex(idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material); m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = `terrain:${gx}:${gz}`; m.renderOrder = 2; out.push(m);
  }
  return out;
}
void clamp01;

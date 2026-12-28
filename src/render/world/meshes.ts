// Turns the track and the terrain function into chunked meshes.
import * as THREE from 'three';
import { lerp, clamp, clamp01, noise2, smoothstep } from '../../sim/math';
import { STEP, type Route, type Track } from '../../sim/track';
import type { SurfaceId } from '../../tuning';
import { covered, type Terrain } from './terrain';

const SHADE_MAT = new THREE.MeshBasicMaterial();
const OUTER = 15;               // how far the fine road mesh reaches beyond the road edge

function weights(surf: SurfaceId): [number, number, number, number] {
  switch (surf) { case 'ice': return [1, 0, 0, 0.2]; case 'rock': return [0, 0.8, 0, 0.4]; case 'powder': return [0, 0, 1, 0]; default: return [0, 0, 0, 1]; }
}

/** The road and its shoulders, following the line exactly. One mesh per ~64 m. */
export function roadMeshes(track: Track, terrain: Terrain, r: Route, material: THREE.Material, from = 0, to = r.length, outer = OUTER, cut?: (x: number, y: number, z: number) => boolean): THREE.Mesh[] {
  const out: THREE.Mesh[] = [], CH = 84;
  // rows: every sample, plus doubled rows at ramp lips and gap edges for crisp corners
  const rows: number[] = []; const cuts: number[] = [];
  for (const q of r.ramps) if (q.s1 > from && q.s1 < to) cuts.push(q.s1);
  for (const g of r.gaps) { cuts.push(g.s0, g.s1); }
  for (let s = Math.ceil(from / STEP) * STEP; s <= to + 0.01; s += STEP) if (!cuts.some(c => Math.abs(c - s) < 0.5)) rows.push(s);
  for (const c of cuts) if (c > from && c < to) rows.push(c - 0.02, c + 0.02);
  rows.sort((a, b) => a - b);
  // columns: dense at the edges, u in -1..1 = road, beyond = shoulder metres
  const road = [-1, -0.86, -0.66, -0.44, -0.22, 0, 0.22, 0.44, 0.66, 0.86, 1], tunnel = outer < 3, sh = tunnel ? [0.7, 1.6, 3, 5] : [0.7, 1.5, 2.6, 4, 6, 9, outer];   // in tunnels the floor runs on under the walls
  const cols = sh.length * 2 + road.length, half = sh.length;
  const p = { s: 0, d: 0 }, q2 = { s: 0, d: 0 };
  const hide = r !== track.main; terrain.whole = true;
  const rowY: Float32Array[] = [], under: Uint8Array[] = [], rowP: Float32Array[] = [], rowW: Float32Array[] = [], rowR: Float32Array[] = [], rowB: Float32Array[] = [];
  for (const s of rows) {
    const i = r.idx(s), hw = r.at(r.hw, s), cx = r.at(r.x, s), cz = r.at(r.z, s), fx = r.at(r.fx, s), fz = r.at(r.fz, s), k = r.at(r.k, s);
    const P = new Float32Array(cols * 3), W = new Float32Array(cols * 4), R = new Float32Array(cols * 3), Y = new Float32Array(cols), U = new Uint8Array(cols), B = new Float32Array(cols);
    // the blue lines of a side road fade in where it leaves the main road and out where it comes back
    if (hide) B.fill(1 - smoothstep(2, 20, s - rows[0]) * smoothstep(2, 20, rows[rows.length - 1] - s));
    // do not let the mesh fold over itself inside tight bends
    const inner = Math.abs(k) > 1e-4 ? 0.82 / Math.abs(k) : 1e9;
    const rd = road.map(u => u * hw), rail = r.side?.rail, bed = rail ? smoothstep(rail[0] - 5, rail[0] + 1, s) * smoothstep(rail[1] + 5, rail[1] - 1, s) : 0;
    if (bed > 0) { rd[3] = -1.7; rd[4] = -1.12; rd[6] = 1.12; rd[7] = 1.7; }     // the track bed: coal-dark gravel, a hand lower than the packed snow beside it
    for (const g of r.gaps) if (g.kind !== 'lake' && s > g.s0 && s < g.s1) for (const e of [g.d0, g.d1]) if (e !== undefined && Math.abs(e) < hw) { let b = 1; for (let q = 1; q < rd.length - 1; q++) if (Math.abs(rd[q] - e) < Math.abs(rd[b] - e)) b = q; rd[b] = e; }
    for (let c = 0; c < cols; c++) {
      let d: number;
      if (c < half) d = -hw - sh[half - 1 - c]; else if (c >= half + road.length) d = hw + sh[c - half - road.length]; else d = rd[c - half];
      if (d * k > 0 && Math.abs(d) > inner) d = Math.sign(d) * inner;
      const x = cx - fz * d, z = cz + fx * d, x0 = Math.abs(d) - hw;
      let y: number;
      if (x0 <= 0.01) {
        p.s = s; p.d = d;
        const o = track.partner(r, s); y = r.at(r.y, s) + track.profile(r, s, d);
        if (o) { const g = track.ground(r, x, z, p); if (g !== -Infinity) y = g; }
        if (bed > 0 && Math.abs(d) < 1.2) y += (r.at(r.y, s) + track.profile(r, s, 0) - 0.035 - y) * bed;
      } else if (tunnel) y = r.at(r.y, s) + track.profile(r, s, Math.sign(d) * hw) + 0.12 * Math.min(x0, 1.6);
      else { y = terrain.height(x, z); const q = track.partner(r, s); if (!q && x0 < 5) { const e = r.at(r.y, s) + track.profile(r, s, d) + terrain.land(r, s, d > 0, x0, x, z); y = e; }
        // where another road runs through this shoulder, that road's own mesh is the one to see
        if (terrain.near.route !== r && terrain.near.out < 3) y -= 0.7 * (1 - smoothstep(-0.5, 3, terrain.near.out)); }
      if (!tunnel && x0 >= outer - 0.1) y -= 1.6;                         // tuck the rim under the terrain
      if (hide && !tunnel && x0 > 3) y -= 0.5 + (x0 - 3) * 0.15;
      P[c * 3] = x; P[c * 3 + 1] = y; P[c * 3 + 2] = z; Y[c] = y;
      const surf = r.surf[i], w = weights(surf);
      let sw = track.surface(r, s, clamp(d, -hw, hw)); if (sw === 'rail' || sw === 'wood' || sw === 'water') sw = 'snow';
      const v = sw !== surf ? weights(sw) : w;
      if (r.side?.look === 'mine' && tunnel) { const e = smoothstep(0.50, 0.92, Math.abs(d) / hw + 0.22 * noise2(s * 0.11, d > 0 ? 3 : 8, 22) + 0.10 * noise2(s * 0.6, d * 0.7, 23)); const gravel = bed * (Math.abs(d) < 1.2 ? 0.92 : 0.22) * (0.8 + 0.2 * noise2(s * 0.35, d * 0.8, 24)); v[1] = Math.max(0.10 + 0.90 * e, gravel); v[2] = 0.25 * (1 - e); }   // packed snow, dirt along the walls
      if (tunnel && r.side?.look === 'cave') { const e = smoothstep(0.52, 0.86, Math.abs(d) / hw + 0.16 * noise2(s * 0.09, d > 0 ? 3 : 8, 21)); v[0] *= 1 - 0.95 * e; v[2] = Math.max(v[2], 0.8 * e); }
      const fade = tunnel ? 1 : 1 - smoothstep(0, 2.2, x0), e = d < 0 ? r.left[i] : r.right[i];
      let ice = v[0] * fade, rock = v[1] * fade, pow = v[2] * fade + (1 - fade) * 0.6;
      if (e === 'ice') ice = Math.max(ice, smoothstep(0.4, 1.6, x0) * 0.9 * (1 - smoothstep(9, 15, x0)));
      if (e === 'rock') { rock = Math.max(rock, smoothstep(0.6, 2, x0) * 0.6 * (1 - smoothstep(8, 15, x0))); pow *= 0.5; }
      // side roads grow out of the main road's snow instead of starting at a hard line
      if (hide && track.partner(r, s)) { q2.s = track.partnerS(r, track.main, s); track.project(track.main, x, z, q2); const o = Math.abs(q2.d) - track.main.at(track.main.hw, q2.s), k = smoothstep(-0.5, 6, o); ice *= k; rock *= k; B[c] = Math.max(B[c], 1 - smoothstep(1, 7, o)); if (o < 0) { P[c * 3 + 1] -= 0.25; if (o < -0.8 && y - track.ground(track.main, x, z, q2) < 1.2) U[c] = 1; }
        // beside both roads the shoulders lie on top of each other: this one takes the look of the main road's
        if (o > 0 && x0 > 0) { const M = track.main, mi = M.idx(q2.s), me = q2.d < 0 ? M.left[mi] : M.right[mi], t = smoothstep(0, 1.2, x0), f = 1 - smoothstep(0, 2.2, o), v = weights(M.surf[mi]);
          ice += t * (Math.max(v[0] * f, me === 'ice' ? smoothstep(0.4, 1.6, o) * 0.9 * (1 - smoothstep(9, 15, o)) : 0) - ice); rock += t * (Math.max(v[1] * f, me === 'rock' ? smoothstep(0.6, 2, o) * 0.6 * (1 - smoothstep(8, 15, o)) : 0) - rock); } }
      W[c * 4] = ice; W[c * 4 + 1] = rock; W[c * 4 + 2] = pow; W[c * 4 + 3] = v[3] * fade;
      R[c * 3] = s; R[c * 3 + 1] = d; R[c * 3 + 2] = d / hw;
    }
    rowP.push(P); rowW.push(W); rowR.push(R); rowB.push(B); rowY.push(Y); under.push(U);
  }
  terrain.whole = false; const nrm = rowNormals(rowP, cols);
  for (let a = 0; a < rows.length - 1; a += CH) {
    const b = Math.min(rows.length - 1, a + CH), n = b - a + 1;
    const pos = new Float32Array(n * cols * 3), nor = new Float32Array(n * cols * 3), w = new Float32Array(n * cols * 4), rd = new Float32Array(n * cols * 3), bare = new Float32Array(n * cols); const idx: number[] = [];
    for (let i = 0; i < n; i++) { pos.set(rowP[a + i], i * cols * 3); nor.set(nrm[a + i], i * cols * 3); w.set(rowW[a + i], i * cols * 4); rd.set(rowR[a + i], i * cols * 3); bare.set(rowB[a + i], i * cols); }
    for (let i = 0; i < n - 1; i++) {
      const s = (rows[a + i] + rows[a + i + 1]) / 2;
      for (let c = 0; c < cols - 1; c++) {
        const d = (rowR[a + i][c * 3 + 1] + rowR[a + i][c * 3 + 4]) / 2;
        let hole = false; for (const g of r.gaps) if (g.kind !== 'lake' && s > g.s0 && s < g.s1 && d > (g.d0 ?? -999) && d < (g.d1 ?? 999) && (g.d0 === undefined || Math.abs(d) < r.at(r.hw, s) + 1.4)) hole = true;
        if (cut && !hole && Math.abs(d) > r.at(r.hw, s) + 1) for (const [e, f] of [[0, 0], [0, 1], [1, 0], [1, 1]]) { const o = (c + f) * 3, W = rowP[a + i + e]; if (cut(W[o], W[o + 1], W[o + 2])) hole = true; }
        if (hole || (under[a + i][c] && under[a + i][c + 1] && under[a + i + 1][c] && under[a + i + 1][c + 1])) continue;   // the main road covers it completely: nothing may poke through
        const q = i * cols + c; idx.push(q, q + 1, q + cols, q + 1, q + cols + 1, q + cols);
      }
    }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aW', new THREE.BufferAttribute(w, 4)); g.setAttribute('aRoad', new THREE.BufferAttribute(rd, 3)); g.setAttribute('aBare', new THREE.BufferAttribute(bare, 1)); g.setIndex(idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material); m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = `road:${r.id}:${Math.round(rows[a])}`; out.push(m);
    // its shadow comes from a coarser copy: every second row, fewer columns on the road itself, a little lower so it never darkens its own snow
    if (!tunnel && idx.length > 600) {
      const cs: number[] = []; for (let c = 0; c < cols; c++) if (c < half || c >= half + road.length || (c - half) % 5 === 0) cs.push(c);
      const ri: number[] = []; for (let i = 0; i < n; i++) if (i === 0 || i === n - 1 || i % 2 === 0 || cuts.some(q => Math.abs(q - rows[a + i]) < 0.1)) ri.push(i);
      const sp = new Float32Array(ri.length * cs.length * 3), si: number[] = []; ri.forEach((i, y) => cs.forEach((c, x) => { const o = (y * cs.length + x) * 3, q = (i * cols + c) * 3; sp[o] = pos[q]; sp[o + 1] = pos[q + 1] - 0.12; sp[o + 2] = pos[q + 2]; }));
      for (let y = 0; y < ri.length - 1; y++) { const at = (rows[a + ri[y]] + rows[a + ri[y + 1]]) / 2; if (r.gaps.some(q => q.kind !== 'lake' && at > q.s0 && at < q.s1)) continue; for (let x = 0; x < cs.length - 1; x++) { const q = y * cs.length + x, w2 = q + cs.length; si.push(q, q + 1, w2, q + 1, w2 + 1, w2); } }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setIndex(si); sg.computeBoundingSphere();
      const sm = new THREE.Mesh(sg, SHADE_MAT); sm.matrixAutoUpdate = false; sm.name = `roadShade:${r.id}`; sm.userData.shade = true; m.userData.coarse = true; out.push(sm);
    }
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
export interface LandBlock { near: THREE.Mesh | null; far: THREE.Mesh | null; x0: number; z0: number; x1: number; z1: number }
interface Buf { pos: number[]; nor: number[]; w: number[]; idx: number[] }
/** The land beside the road in blocks with two levels of detail; quiet land far from any road only has one. */
export function terrainMeshes(terrain: Terrain, material: THREE.Material, holes: (x: number, z: number) => boolean): LandBlock[] {
  const SIZE = 192, M = 760, out: LandBlock[] = [], near = new Map<string, Buf>(), low = new Map<string, Buf>(), quiet = new Map<string, Buf>();
  const x0 = Math.floor((terrain.minX - M) / SIZE), x1 = Math.ceil((terrain.maxX + M) / SIZE), z0 = Math.floor((terrain.minZ - M) / SIZE), z1 = Math.ceil((terrain.maxZ + M) / SIZE);
  const tile = (gx: number, gz: number, cells: number, away: number, into: Map<string, Buf>, group: number, sink: number, open: readonly boolean[] = [true, true, true, true]): void => {
    const st = SIZE / cells, n = cells + 3;
    const H = new Float32Array(n * n), O = new Float32Array(n * n), C = new Float32Array(n * n), T = new Float32Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = gx * SIZE + (i - 1) * st, z = gz * SIZE + (j - 1) * st; H[i * n + j] = terrain.height(x, z); O[i * n + j] = terrain.near.out; T[i * n + j] = terrain.roofed; if (away < 200 || sink > 4) C[i * n + j] = terrain.crevasse(st * 1.5, Math.min(13, 1.5 + st * 1.5)) ? 12 : 0; }
    const v = cells + 1, key = `${Math.floor(gx / group)}:${Math.floor(gz / group)}`; let f = into.get(key); if (!f) { f = { pos: [], nor: [], w: [], idx: [] }; into.set(key, f); }
    const { pos, nor, w, idx } = f, b = pos.length / 3; let skirtAt = b + v * v;
    for (let i = 0; i < v; i++) for (let j = 0; j < v; j++) {
      const a = (i + 1) * n + j + 1, x = gx * SIZE + i * st, z = gz * SIZE + j * st; let y = H[a];
      const nx = H[a - n] - H[a + n], nz = H[a - 1] - H[a + 1], q = Math.hypot(nx, 2 * st, nz); nor.push(nx / q, 2 * st / q, nz / q);
      // the road mesh owns the ground near the road
      const o = O[a], edge = OUTER - 1 + (sink > 4 ? st * 0.5 : 0); if (o < edge) y -= smoothstep(edge, edge - 6, o) * sink + 0.12; y -= C[a];
      const ice = terrain.bay(x, z); pos.push(x, y, z); w.push(ice, 0, (0.5 + 0.3 * noise2(x * 0.03, z * 0.03, 77)) * (1 - 0.8 * ice), 0);
    }
    const Y = (k: number): number => pos[(b + k) * 3 + 1];
    for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
      const k = i * v + j, x = gx * SIZE + (i + 0.5) * st, z = gz * SIZE + (j + 0.5) * st;
      if (away < 200 && holes(x, z)) continue;
      // cut along the shorter height difference for smoother ridges
      if (Math.abs(Y(k) - Y(k + v + 1)) < Math.abs(Y(k + 1) - Y(k + v))) idx.push(b + k, b + k + 1, b + k + v + 1, b + k, b + k + v + 1, b + k + v); else idx.push(b + k, b + k + 1, b + k + v, b + k + 1, b + k + v + 1, b + k + v);
    }
    // skirts, seen from both sides. Above a tunnel they are short, or they would hang down into it
    const drop = st * 0.8 + 1;
    const edge = (at: (i: number) => number): void => { for (let i = 0; i < v; i++) { const c = at(i), k = b + c, over = T[(Math.floor(c / v) + 1) * n + c % v + 1] > 0; pos.push(pos[k * 3], pos[k * 3 + 1] - (over ? 0.6 : drop), pos[k * 3 + 2]); nor.push(nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]); w.push(w[k * 4], 0, w[k * 4 + 2], 0); if (i > 0) { const a = b + at(i - 1), s = skirtAt; idx.push(a, k, s - 1, k, s, s - 1, a, s - 1, k, k, s - 1, s); } skirtAt++; } };
    if (open[0]) edge(i => i); if (open[1]) edge(i => cells * v + i); if (open[2]) edge(i => i * v); if (open[3]) edge(i => i * v + cells);
  };
  // a hill with a tunnel in it needs fine squares: coarse ones would cut into the tunnel
  const deep: [number, number][] = []; for (const r of terrain.track.routes) { const c = covered(r); if (c && (r.side?.look === 'cave' || r.side?.look === 'mine')) for (let s = c[0]; s < c[1]; s += 12) deep.push([r.at(r.x, s), r.at(r.z, s)]); }
  const outs = new Map<string, number>(), awayOf = (gx: number, gz: number): number => { const k = `${gx}:${gz}`; let o = outs.get(k); if (o === undefined) { terrain.height((gx + 0.5) * SIZE, (gz + 0.5) * SIZE); o = terrain.near.out; for (const q of deep) if (q[0] > gx * SIZE - 14 && q[0] < (gx + 1) * SIZE + 14 && q[1] > gz * SIZE - 14 && q[1] < (gz + 1) * SIZE + 14) { o = Math.min(o, 100); break; } outs.set(k, o); } return o; };
  for (let gx = x0; gx < x1; gx++) for (let gz = z0; gz < z1; gz++) {
    const away = awayOf(gx, gz), rim = (x: number, z: number): boolean => x < x0 || x >= x1 || z < z0 || z >= z1 || awayOf(x, z) < 130;      // two quiet tiles fit together without a skirt
    if (away < 130) { tile(gx, gz, 36, away, near, 2, 3.4); tile(gx, gz, 12, 1e9, low, 2, 6); } else tile(gx, gz, 16, away, quiet, 4, 3.4, [rim(gx - 1, gz), rim(gx + 1, gz), rim(gx, gz - 1), rim(gx, gz + 1)]);
  }
  const mesh = (f: Buf | undefined, name: string): THREE.Mesh | null => {
    if (!f || !f.idx.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(f.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(f.nor, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(f.w, 4)); g.setIndex(f.idx); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material); m.receiveShadow = true; m.matrixAutoUpdate = false; m.name = name; m.renderOrder = 2; return m;
  };
  const block = (k: string, group: number, a: Buf | undefined, b: Buf | undefined): void => { const [x, z] = k.split(':').map(Number), w = group * SIZE; out.push({ near: mesh(a, `terrain:${k}`), far: mesh(b, `terrainFar:${k}`), x0: x * w, z0: z * w, x1: (x + 1) * w, z1: (z + 1) * w }); };
  for (const [k, f] of near) block(k, 2, f, low.get(k)); for (const [k, f] of quiet) block(k, 4, undefined, f);
  return out;
}
void clamp01;

/** Cross-section of the snow lip around a crevasse: metres away from the hole, height. */
const LIP = [[1.5, -0.04], [0.95, 0.10], [0.45, 0.21], [0.05, 0.24], [-0.28, 0.14], [-0.36, -0.06], [-0.2, -0.34]] as const;

/** Ice walls of canyons and crevasses, plus the dark bottom of crevasses. */
export function gapMeshes(r: Route, track: Track, material: THREE.Material, terrain: Terrain): THREE.Mesh[] {
  // one piece for each place, so that only the one in the picture is drawn
  return [...r.gaps.map(g => gapMesh(r, track, material, terrain, [g], [])), ...r.ramps.map(q => gapMesh(r, track, material, terrain, [], [q]))].flat();
}
function gapMesh(r: Route, track: Track, material: THREE.Material, terrain: Terrain, gaps: Route['gaps'], ramps: Route['ramps']): THREE.Mesh[] {
  const pos: number[] = [], nor: number[] = [], w: number[] = [], rd: number[] = [], idx: number[] = [];
  const P = (s: number, d: number): [number, number, number] => { const cx = r.at(r.x, s), cz = r.at(r.z, s), fx = r.at(r.fx, s), fz = r.at(r.fz, s); return [cx - fz * d, r.at(r.y, s) + track.profile(r, s, d), cz + fx * d]; };
  // the same surface as the road with its banks
  const top = (s: number, d: number): [number, number, number] => {
    const v = P(s, d), x0 = Math.abs(d) - r.at(r.hw, s); if (x0 <= 0) return v;
    if (x0 < 5) v[1] += terrain.land(r, s, d > 0, x0, v[0], v[2]); else { terrain.whole = true; v[1] = terrain.height(v[0], v[2]); terrain.whole = false; }
    return v;
  };
  // a strip of ground just under the edge closes the seam between road, land and wall
  const brim = (s: number, dir: number, a: number, b: number, n: number, hw: number): void => {
    const k = pos.length / 3; for (let j = 0; j < 3; j++) for (let i = 0; i <= n; i++) { const d = a + (b - a) * i / n, [x, y, z] = top(s + dir * j * 1.6, d), ice = 1 - smoothstep(hw + 8, hw + 15, Math.abs(d)); pos.push(x, y - 0.06 - (j === 2 ? 0.5 : 0) - 5 * smoothstep(hw + 16, hw + 30, Math.abs(d)), z); nor.push(0, 1, 0); w.push(ice * 0.9, 0, 0.6, 0); rd.push(s, d, d / hw); }
    for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) { const q = k + j * (n + 1) + i; idx.push(q, q + 1, q + n + 1, q + 1, q + n + 2, q + n + 1); }
  };
  // the big canyon: ribs and bulges of old ice in the middle, bare rock towards both ends, always a little in front of the land behind it
  const cliff = (rim: [number, number, number][], nx: number, nz: number, depth: number, d0: number, d1: number, hw: number): void => {
    const R = 14, b = pos.length / 3, n = rim.length, G: number[] = [];
    for (let j = 0; j <= R; j++) for (let i = 0; i < n; i++) {
      const [x, y, z] = rim[i], t = j / R, dn = depth * Math.pow(t, 1.35), d = lerp(d0, d1, i / (n - 1)), a = Math.abs(d), rib = 1 - Math.abs(noise2(d * 0.17, 3 + dn * 0.012, 31)), knob = noise2(d * 0.42, dn * 0.10, 32), ledge = noise2(d * 0.06, dn * 0.21, 33);
      const out = (rib * rib * 2.4 + knob * 0.7 + Math.max(0, ledge) * 1.5) * smoothstep(0, 0.16, t) + 7.5 * Math.pow(t, 0.8) - 17 * Math.pow(smoothstep(hw + 17, hw + 38, a), 1.4) + 0.1;
      const e = a - hw - 8 + noise2(d * 0.3, dn * 0.16, 34) * 4 + noise2(d * 0.9, dn * 0.5, 35) * 1.5, ice = 1 - smoothstep(-1.2, 1.2, e);
      G.push(x + nx * out, y - dn + 0.02, z + nz * out); w.push(ice, 1 - ice, 0, 0); rd.push(0, d, 50);
    }
    for (let j = 0; j <= R; j++) for (let i = 0; i < n; i++) {
      const q = (jj: number, ii: number): number => (Math.min(R, Math.max(0, jj)) * n + Math.min(n - 1, Math.max(0, ii))) * 3, l = q(j, i - 1), r1 = q(j, i + 1), u = q(j - 1, i), v = q(j + 1, i);
      const ax = G[r1] - G[l], ay = G[r1 + 1] - G[l + 1], az = G[r1 + 2] - G[l + 2], bx = G[v] - G[u], by = G[v + 1] - G[u + 1], bz = G[v + 2] - G[u + 2]; let cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx; const k = (cx * nx + cz * nz < 0 ? -1 : 1) / (Math.hypot(cx, cy, cz) || 1); cx *= k; cy *= k; cz *= k; nor.push(cx, cy, cz);
    }
    for (const v of G) pos.push(v);
    for (let j = 0; j < R; j++) for (let i = 0; i < n - 1; i++) { const a = b + j * n + i; idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
  };
  const sheet = (rim: [number, number, number][], nx: number, nz: number, depth: number, lean: number, pit = 0): void => {
    const R = 9, b = pos.length / 3, n = rim.length;
    for (let j = 0; j <= R; j++) for (let i = 0; i < n; i++) { const [x, y, z] = rim[i], t = j / R, dn = depth * Math.pow(t, 1.25), q = (noise2(x * 0.23 + z * 0.17, y * 0.11 - dn * 0.16, 31) * 1.5 + noise2(x * 0.7 + z * 0.5, dn * 0.35, 32) * 0.5) * smoothstep(0, 0.2, t) * Math.min(1.6, depth * 0.1) + lean * t - 0.1; pos.push(x - nx * q, y - dn + 0.02, z - nz * q); nor.push(nx, 0.15, nz); w.push(1, 0, 0, 0); rd.push(-pit * t, 0, 0); }
    for (let j = 0; j < R; j++) for (let i = 0; i < n - 1; i++) { const a = b + j * n + i; idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
  };
  // wind-packed snow hangs over the edge of the road, broken off unevenly. dir = towards the gap
  const lip = (s0: number, dir: number, hw: number, deep = 1): void => {
    const M = 7, n = Math.round(hw * 2 / 0.3), b = pos.length / 3, fx = r.at(r.fx, s0) * dir, fz = r.at(r.fz, s0) * dir;
    for (let i = 0; i <= n; i++) {
      const d = -hw + 2 * hw * i / n, k = smoothstep(0, 1.2, hw - Math.abs(d)), q = 0.22 + (0.95 * noise2(d * 0.42, s0, 81) + 0.5 * noise2(d * 1.4, s0, 82) * noise2(d * 0.3, s0, 84) + (Math.floor(noise2(d * 0.75, s0, 83) * 3) - 1) * 0.16) * k, back = 0.7 + 1.5 * noise2(d * 0.6, s0, 85), H = 0.07 + 0.17 * noise2(d * 0.8, s0, 86) * k;
      const rows: [number, number][] = [[-back, -0.04], [-back * 0.55, H * 0.62], [0, H], [q * 0.75, H * 0.75 - 0.03], [q, -0.10], [q * 0.86, (-0.34 - 0.3 * q) * deep], [q * 0.2, (-0.85 - 0.5 * q) * deep]];
      for (let j = 0; j < M; j++) { const [o, h] = rows[j], [x, y0, z] = P(s0, d), y = o < 0 ? P(s0 + dir * o, d)[1] : y0; pos.push(x + fx * o, y + h, z + fz * o); nor.push(j > 3 ? fx : fx * 0.1, j > 3 ? 0.1 : 1, j > 3 ? fz : fz * 0.1); w.push(j > 4 ? 0.7 : 0, 0, j > 4 ? 0.2 : 1, 0); rd.push(-0.005, 0, 0); }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < M - 1; j++) { const v = b + i * M + j; idx.push(v, v + M, v + 1, v + 1, v + M, v + M + 1); }
  };
  // beside the road the same wind has built a cornice: heavy, uneven, broken off here and there down to the bare edge
  const cornice = (s0: number, dir: number, d0: number, d1: number): void => {
    const ks: number[] = [], M = 6, n = Math.round(Math.abs(d1 - d0) / 0.45), b = pos.length / 3, fx = r.at(r.fx, s0) * dir, fz = r.at(r.fz, s0) * dir;
    for (let i = 0; i <= n; i++) {
      const d = lerp(d0, d1, i / n), steep = Math.abs(top(s0, d + 0.6)[1] - top(s0, d - 0.6)[1]) / 1.2, k = smoothstep(0, 5, Math.min(Math.abs(d - d0), Math.abs(d1 - d))) * (1 - smoothstep(0.3, 0.85, steep)), torn = smoothstep(-0.10, 0.10, noise2(d * 0.17, s0, 91) + 0.35 * noise2(d * 0.8, s0, 97)), q = 0.10 + (0.62 + 0.75 * noise2(d * 0.24, s0, 92) + 0.45 * noise2(d * 0.9, s0, 93)) * (0.12 + 0.88 * torn) * k, H = (0.16 + 0.26 * noise2(d * 0.35, s0, 94)) * k, deep = 0.25 + (0.15 + 1.35 * torn + 0.7 * noise2(d * 0.7, s0, 95) + 0.35 * noise2(d * 1.7, s0, 98)) * (0.05 + 0.95 * k), back = 2.2 + 1.2 * noise2(d * 0.3, s0, 96);
      ks.push(k); const rows: [number, number][] = [[-back, -0.08], [-back * 0.5, H * 0.7], [q * 0.35, H], [q, H * 0.35 - 0.08], [q * 0.92, -0.32 * deep], [q * 0.30 - 0.1, -1.05 * deep]];
      for (let j = 0; j < M; j++) { const [o, h] = rows[j], [x, , z] = top(s0, d), y = top(s0 + dir * Math.min(0, o), d)[1]; pos.push(x + fx * o, y + h, z + fz * o); const e = j < 3 ? 0.12 : j === 3 ? 0.75 : 1; nor.push(fx * e, j < 3 ? 1 : j === 3 ? 0.7 : 0.05, fz * e); w.push(j === 5 ? 0.75 : j === 4 ? 0.18 : 0, 0, 1, 0); rd.push(-0.005, 0, 0); }
    }
    for (let i = 0; i < n; i++) if (Math.max(ks[i], ks[i + 1]) > 0.03) for (let j = 0; j < M - 1; j++) { const v = b + i * M + j; idx.push(v, v + M, v + 1, v + 1, v + M, v + M + 1); }
  };
  for (const g of gaps) {
    if (g.kind !== 'canyon' && g.kind !== 'crevasse') continue;
    const full = g.d0 === undefined, hw = r.at(r.hw, g.s0), a = Math.max(-hw - (full ? 36 : 1.5), g.d0 ?? -99), b = Math.min(hw + (full ? 36 : 1.5), g.d1 ?? 99), n = full ? 84 : 9, depth = full ? 42 : 9;
    const row = (s: number): [number, number, number][] => Array.from({ length: n + 1 }, (_, i) => P(s, a + (b - a) * i / n)), fx = r.at(r.fx, g.s0), fz = r.at(r.fz, g.s0);
    if (full) { const rim = (s: number): [number, number, number][] => Array.from({ length: n + 1 }, (_, i) => top(s, a + (b - a) * i / n)); cliff(rim(g.s0), fx, fz, depth, a, b, hw); cliff(rim(g.s1), -fx, -fz, depth, a, b, hw); brim(g.s0, -1, a, b, n, hw); brim(g.s1, 1, a, b, n, hw); lip(g.s1, -1, hw, 2.6); cornice(g.s1, -1, a, -hw); cornice(g.s1, -1, hw, b); continue; }
    sheet(row(g.s0), fx, fz, depth, -0.6, 9); sheet(row(g.s1), -fx, -fz, depth, -0.6, 9);
    const side = (d: number): [number, number, number][] => Array.from({ length: 5 }, (_, i) => P(g.s0 + (g.s1 - g.s0) * i / 4, d));
    for (const [d, sg] of [[a, 1], [b, -1]] as const) sheet(side(d), -fz * sg, fx * sg, depth, -0.6, 9);
    // a dark floor, and a rounded lip of wind-blown snow all around so the hole is seen from far away
    { const k = pos.length / 3, A = row(g.s0), B = row(g.s1); for (const q of [A, B]) for (const [x, y, z] of q) { pos.push(x, y - depth + 0.4, z); nor.push(0, 1, 0); w.push(1, 0, 0, 0); rd.push(-9, 0, 0); } for (let i = 0; i < n; i++) idx.push(k + i, k + i + 1, k + n + 1 + i, k + i + 1, k + n + 2 + i, k + n + 1 + i); }
    let loop = [...row(g.s0), ...side(b).slice(1), ...row(g.s1).reverse().slice(1), ...side(a).reverse().slice(1, -1)];
    for (let q = 0; q < 2; q++) loop = loop.flatMap((v, i) => { const o = loop[(i + 1) % loop.length], m = (t: number): [number, number, number] => [v[0] + (o[0] - v[0]) * t, v[1] + (o[1] - v[1]) * t, v[2] + (o[2] - v[2]) * t]; return [m(0.25), m(0.75)]; });
    const N = loop.length, k = pos.length / 3, M = 6, cx = loop.reduce((q, v) => q + v[0], 0) / N, cz = loop.reduce((q, v) => q + v[2], 0) / N;
    for (let i = 0; i <= N; i++) {
      const [x, y, z] = loop[i % N], p = loop[(i + N - 1) % N], q = loop[(i + 1) % N]; let ox = q[2] - p[2], oz = p[0] - q[0]; const l = Math.hypot(ox, oz) || 1; ox /= l; oz /= l; if ((x - cx) * ox + (z - cz) * oz < 0) { ox = -ox; oz = -oz; }
      // wind-blown on the outside, broken off in blocks on the inside
      const r0 = 0.55 + 1.0 * noise2(x * 0.42, z * 0.42, 55) + 0.35 * noise2(x * 1.3, z * 1.3, 57), bite = (noise2(x * 0.9, z * 0.9, 58) - 0.45) * 0.9 + (Math.floor(noise2(x * 0.7, z * 0.7, 59) * 4) - 1.5) * 0.12, hk = 0.45 + 0.95 * noise2(x * 0.6, z * 0.6, 60);
      for (let j = 0; j <= M; j++) { const [o, h] = LIP[j], c = o * r0 - (j > 2 ? Math.max(-0.12, bite) * (j === 3 ? 0.5 : 1) : 0); pos.push(x + ox * c, y + h * hk, z + oz * c); nor.push(ox * (j > 3 ? -1 : 0.2), j > 3 ? 0.1 : 1, oz * (j > 3 ? -1 : 0.2)); w.push(j > 3 ? 0.9 : 0, 0, j > 3 ? 0 : j < 1 ? 0.4 : 1, 0); rd.push(-0.005, 0, 0); }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const v = k + i * (M + 1) + j; idx.push(v, v + M + 1, v + 1, v + 1, v + M + 1, v + M + 2); }
  }
  // the frozen falls: a curtain of thick ribs hangs over the back of a giant ice ramp and ends in a frozen splash
  for (const q of ramps) if (q.kind === 'ice' && q.height > 7) {
    const hw = r.at(r.hw, q.s1), n = 150, R = 26, F = 5, W = hw + 3.6, fx = r.at(r.fx, q.s1), fz = r.at(r.fz, q.s1), k0 = pos.length / 3;
    // the last F rows run out over the ground: heaps of frozen spray and fallen ice with snow on them
    for (let j = 0; j <= R; j++) for (let i = 0; i <= n; i++) {
      const d = -W + 2 * W * i / n, over = smoothstep(hw - 0.5, W, Math.abs(d)), [x, y1, z] = P(q.s1 - 0.03, clamp(d, -hw, hw)), foot = P(q.s1 + 2.5, clamp(d, -hw, hw))[1] - 0.4, X = x - (Math.abs(d) > hw ? fz * (d - Math.sign(d) * hw) : 0), Z = z + (Math.abs(d) > hw ? fx * (d - Math.sign(d) * hw) : 0);
      const t = Math.min(1, j / (R - F)), H = y1 - over * 1.6 - foot, dn = H * t, wob = d + 0.35 * noise2(d * 0.6, dn * 0.35, 41);
      // thick columns, thinner runs of ice on them, ledges where the water froze in steps
      const A = Math.pow(1 - Math.abs(noise2(wob * 0.22, 2 + dn * 0.02, 42)), 2), B = Math.pow(1 - Math.abs(noise2(wob * 0.8, 5 + dn * 0.05, 43)), 2), step = Math.pow(Math.max(0, noise2(d * 0.16, dn * 0.42, 44)), 2) * 1.9;
      const heap = 0.55 + 0.45 * noise2(d * 0.33, 7, 45) + 0.35 * noise2(d * 1.1, 3, 46), f = Math.max(0, (j - (R - F)) / F);
      const out = (A * 2.5 + B * 0.6 + step) * smoothstep(0, 0.12, t) * (0.65 + 0.6 * t) + 1.1 * Math.pow(t, 6) * (0.7 + 0.6 * A) + 0.06 - over * 0.8 + f * (1.4 + 2.2 * heap);
      const snow = Math.max(smoothstep(0.86, 1, t) * 0.55, f > 0 ? 0.72 + 0.28 * f : 0), pile = Math.max(0.2, heap) * 2.3 * (1 - smoothstep(0, 1, f)) * smoothstep(0.80, 1, t) + (f > 0 && f < 1 ? 0.22 * noise2(d * 1.9, f * 3, 47) : 0);
      pos.push(X + fx * out, y1 - over * 1.6 - dn + 0.03 + pile, Z + fz * out); nor.push(fx, f > 0 ? 1.2 : 0.15, fz); w.push(1 - Math.min(1, snow), 0, Math.min(1, snow), 0); rd.push(0, d, 60 + 20 * clamp(A * 0.72 + B * 0.22 + step * 0.3 + f, 0, 1));   // the third number: how far it stands out of the wall
    }
    for (let j = 0; j < R; j++) for (let i = 0; i < n; i++) { const a = k0 + j * (n + 1) + i; idx.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); }
  }
  if (!idx.length) return [];
  // every triangle looks to the side it was meant for, otherwise it would not be drawn
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    if ((uy * vz - uz * vy) * nor[a] + (uz * vx - ux * vz) * nor[a + 1] + (ux * vy - uy * vx) * nor[a + 2] < 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 4)); g.setAttribute('aRoad', new THREE.Float32BufferAttribute(rd, 3)); g.setIndex(idx); g.computeVertexNormals();
  const N = g.getAttribute('normal') as THREE.BufferAttribute; for (let i = 0; i < N.count; i++) if (N.getX(i) * nor[i * 3] + N.getZ(i) * nor[i * 3 + 2] < 0) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i));
  const m = new THREE.Mesh(g, material); m.name = 'road:gaps'; m.receiveShadow = true; m.matrixAutoUpdate = false; return [m];
}

/** One rib of a tunnel: pairs of (metres to the side, metres above the floor), from left wall over the ceiling to the right wall. */
const RIB = 22;
export function tunnelRib(r: Route, s: number, a: number, b: number, cave: boolean): Float32Array {
  const out = new Float32Array((RIB + 1) * 2), hw = r.at(r.hw, s), mouth = Math.min(s - a, b - s);
  const swell = cave ? 1 + 0.35 * noise2(s * 0.031, 3.3, 5) + 0.15 * Math.sin(s * 0.05) : 1 + 0.10 * Math.abs(noise2(s * 0.06, 1.7, 6)), W = hw + (cave ? 1.5 + 1.8 * Math.max(0, swell - 1) * 3 : 1.35), H = (cave ? 6.6 : 7.7) * ((cave ? 0.85 : 0.94) + (cave ? 0.15 : 0.06) * smoothstep(0, 14, mouth)) * swell;
  for (let i = 0; i <= RIB; i++) {
    const t = i / RIB * Math.PI, c = Math.cos(t), sn = Math.sin(t), p = cave ? 0.72 : 0.42; let d = -Math.sign(c) * Math.pow(Math.abs(c), p) * W, h = Math.pow(sn, cave ? 0.8 : 0.45) * H - 0.5;
    const q = noise2(d * 0.35 + s * 0.02, s * 0.21 + h * 0.3, 9) * (cave ? 0.75 : 0.45) + noise2(d * 0.9, s * 0.6 + h, 10) * (cave ? 0.3 : 0.28); const k = smoothstep(0, 1.2, h + 0.4);
    d += (-c) * q * k; h += sn * q * k;
    if (h > 0.2 && Math.abs(d) < hw + 0.5 && h < 3) d = Math.sign(d || 1) * (hw + 0.5);
    out[i * 2] = d; out[i * 2 + 1] = h;
  }
  return out;
}
/** Height of the ceiling above the floor, d metres to the side. */
export function ceilingAt(r: Route, s: number, d: number, a: number, b: number, cave: boolean): number {
  const q = tunnelRib(r, s, a, b, cave); let best = 0;
  for (let i = 0; i < RIB; i++) { const x0 = q[i * 2], x1 = q[i * 2 + 2], lo = Math.min(x0, x1), hi = Math.max(x0, x1); if (d < lo || d > hi || hi - lo < 1e-4) continue; const t = (d - x0) / (x1 - x0); best = Math.max(best, q[i * 2 + 1] + (q[i * 2 + 3] - q[i * 2 + 1]) * t); }
  return best;
}
/** tight: 0 = light carries far, larger = a small pool with darkness around it */
export interface Glow { p: THREE.Vector3; r: number; g: number; b: number; tight?: number }
/** Light pools of the lamps, baked into the walls and the floor of a tunnel. */
export function bakeGlows(g: THREE.BufferGeometry, glows: Glow[]): void {
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), out = new Float32Array(pos.count * 3), bs = g.boundingSphere ?? (g.computeBoundingSphere(), g.boundingSphere!); const near = glows.filter(q => q.p.distanceTo(bs.center) < bs.radius + 24);
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    for (const q of near) { const dx = q.p.x - x, dy = q.p.y - y, dz = q.p.z - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > 576) continue; const d = Math.sqrt(d2) || 1, f = Math.abs(nor.getX(i) * dx + nor.getY(i) * dy + nor.getZ(i) * dz) / d, k = (0.3 + 0.7 * f) / (1 + d2 / 7) * smoothstep(24, 12, d) / (1 + d2 * (q.tight ?? 0)); out[i * 3] += q.r * k; out[i * 3 + 1] += q.g * k; out[i * 3 + 2] += q.b * k; } }
  g.setAttribute('aLit', new THREE.BufferAttribute(out, 3));
}

/** The inside of a tunnel: an uneven arch swept along the route. */
export function tunnelMesh(r: Route, a: number, b: number, material: THREE.Material, kind: 'cave' | 'mine'): THREE.Mesh {
  const cave = kind === 'cave', N = RIB, pos: number[] = [], w: number[] = [], arc: number[] = [], idx: number[] = []; let rows = 0;
  for (let s = a - 1; s <= b + 1.01; s += 2, rows++) {
    const cx = r.at(r.x, s), cz = r.at(r.z, s), fx = r.at(r.fx, s), fz = r.at(r.fz, s), y = r.at(r.y, s), rib = tunnelRib(r, s, a, b, cave); let u = 40;
    for (let i = 0; i <= N; i++) { const d = rib[i * 2], h = rib[i * 2 + 1]; if (i) u += Math.hypot(d - rib[i * 2 - 2], h - rib[i * 2 - 1]); arc.push(u, s); pos.push(cx - fz * d, y + h, cz + fx * d); const foot = smoothstep(2.3, 0.7, h + 0.8 * noise2(s * 0.13, d * 0.2, 71)); w.push(cave ? 0.96 * (1 - foot) : 0, cave ? 0 : 1, cave ? 0.2 + 0.8 * foot : 0, smoothstep(2.9, cave ? 0.7 : 0.2, h)); }
  }
  const n = N + 1; for (let j = 0; j < rows - 1; j++) for (let i = 0; i < N; i++) { const q = j * n + i; idx.push(q, q + n, q + 1, q + 1, q + n, q + n + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 4)); g.setAttribute('aArc', new THREE.Float32BufferAttribute(arc, 2)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, material); m.name = 'road:tunnel'; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = true; return m;
}

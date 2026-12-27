// Height of the whole landscape as one function of (x, z). The roads come first; everything else grows out of them,
// so the ground always meets the road edge exactly.
import { clamp, clamp01, fbm, lerp, noise2, ridged, smooth, smoothstep } from '../../sim/math';
import { STEP, edgeRise, type EdgeKind, type Route, type Track } from '../../sim/track';

/** How the land continues beside the road: slope next to it, height where it levels off, slope far away, roughness. */
interface Side { a: number; cap: number; far: number; rough: number }
const S = (a: number, cap: number, far: number, rough: number): Side => ({ a, cap, far, rough });
/** [left, right] per section */
const LAND: Record<string, [Side, Side]> = {
  summit: [S(-0.5, -26, -0.42, 1.2), S(-0.5, -26, -0.45, 1.2)],
  forest: [S(0.3, 9, 0.1, 1.4), S(0.12, 5, -0.02, 1.4)],
  glacier: [S(1.3, 13, 0.1, 1.0), S(1.1, 11, 0.06, 1.0)],
  lake: [S(0.1, 2.5, 0.08, 0.5), S(0.35, 9, 0.12, 1.2)],
  split: [S(1.5, 20, 0.08, 1.5), S(1.0, 16, 0.1, 1.5)],
  waterfall: [S(1.6, 27, 0.12, 1.2), S(1.6, 24, 0.05, 1.2)],
  avalanche: [S(0.32, 14, 0.16, 1.2), S(0.32, 12, 0.14, 1.2)],
  village: [S(0.03, 1.2, 0.1, 0.4), S(0.03, 1.2, 0.09, 0.4)],
  // other tracks
  ridge: [S(-0.6, -30, -0.5, 1.2), S(-0.6, -30, -0.5, 1.2)],
  canyon: [S(1.8, 26, 0.1, 1.5), S(1.8, 26, 0.1, 1.5)],
  valley: [S(0.3, 12, 0.14, 1.2), S(0.3, 12, 0.14, 1.2)],
  lava: [S(0.9, 12, 0.06, 1.8), S(0.7, 10, 0.02, 1.8)],
  crystal: [S(1.4, 15, 0.08, 1.2), S(1.3, 14, 0.08, 1.2)],
};

const SEG = 48;                    // samples per piece
interface Piece { r: Route; i0: number; i1: number; x0: number; x1: number; z0: number; z1: number; kind: 0 | 1 | 2 }   // 0 road, 1 tunnel, 2 gorge
/** Part of a side route that is not an open road: tunnel, bridge deck or cable. */
export function covered(r: Route): [number, number] | null {
  switch (r.side?.look) { case 'cave': case 'mine': return [r.sepS + (r.side.look === 'mine' ? 26 : 18), r.joinS - 22]; case 'bridge': return [118, 262]; case 'cable': return [0, r.length]; default: return null; }
}

export interface Near { route: Route; s: number; d: number; out: number }

export class Terrain {
  private readonly pieces: Piece[] = [];
  private readonly grid = new Map<number, number[]>();
  private readonly side: Record<'a' | 'cap' | 'far' | 'rough', [Float32Array, Float32Array]>;
  readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number;
  readonly near: Near = { route: null as unknown as Route, s: 0, d: 0, out: 1e9 };

  constructor(readonly track: Track, readonly seed: number) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const r of track.routes) {
      const c = covered(r), parts: [number, number, 0 | 1 | 2][] = [];
      if (!c) parts.push([0, r.n - 1, 0]);
      else if (r.side!.look !== 'cable') { const a = Math.round(c[0] / STEP), b = Math.round(c[1] / STEP); parts.push([0, a, 0], [a, b, r.side!.look === 'bridge' ? 2 : 1], [b, r.n - 1, 0]); }
      for (const [pa, pb, kind] of parts) for (let i = pa; i < pb; i += SEG) {
        const p: Piece = { r, i0: i, i1: Math.min(pb, i + SEG), x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, kind };
        for (let j = p.i0; j <= p.i1; j++) { p.x0 = Math.min(p.x0, r.x[j]); p.x1 = Math.max(p.x1, r.x[j]); p.z0 = Math.min(p.z0, r.z[j]); p.z1 = Math.max(p.z1, r.z[j]); }
        const k = this.pieces.push(p) - 1, R = REACH;
        for (let gx = Math.floor((p.x0 - R) / CELL); gx <= Math.floor((p.x1 + R) / CELL); gx++) for (let gz = Math.floor((p.z0 - R) / CELL); gz <= Math.floor((p.z1 + R) / CELL); gz++) { const key = gx * 4096 + gz + 2048; const l = this.grid.get(key); if (l) l.push(k); else this.grid.set(key, [k]); }
        x0 = Math.min(x0, p.x0); x1 = Math.max(x1, p.x1); z0 = Math.min(z0, p.z0); z1 = Math.max(z1, p.z1);
      }
    }
    this.minX = x0; this.maxX = x1; this.minZ = z0; this.maxZ = z1;
    const m = track.main, n = m.n, mk = (): [Float32Array, Float32Array] => [new Float32Array(n), new Float32Array(n)];
    this.side = { a: mk(), cap: mk(), far: mk(), rough: mk() };
    for (let i = 0; i < n; i++) { const l = LAND[track.sectionAt(i * STEP).id] ?? LAND.valley; for (const e of [0, 1] as const) { this.side.a[e][i] = l[e].a; this.side.cap[e][i] = l[e].cap; this.side.far[e][i] = l[e].far; this.side.rough[e][i] = l[e].rough; } }
    for (const k of ['a', 'cap', 'far', 'rough'] as const) for (const e of [0, 1] as const) {
      const src = this.side[k][e], out = new Float32Array(n), R = 22; let acc = 0; for (let i = -R; i <= R; i++) acc += src[clamp(i, 0, n - 1)];
      for (let i = 0; i < n; i++) { out[i] = acc / (2 * R + 1); acc += src[Math.min(n - 1, i + R + 1)] - src[Math.max(0, i - R)]; }
      this.side[k][e] = out;
    }
  }

  /** Roads that lie in the open. Tunnels, the cable and the bridge do not shape the land. */
  open(r: Route): boolean { const l = r.side?.look; return !l || l === 'lake' || l === 'icewall' || l === 'trail'; }

  /** Height profile of the land x metres outside a road edge (without the road's own edge shape). */
  land(r: Route, s: number, right: boolean, x: number, wx: number, wz: number): number {
    if (x <= 0) return 0;
    const i = r === this.track.main ? r.idx(s) : this.track.main.idx(r.at(r.mainS, s)), e = right ? 1 : 0;
    let a = this.side.a[e][i], cap = this.side.cap[e][i]; const far = this.side.far[e][i], rough = this.side.rough[e][i];
    const kind: EdgeKind = right ? r.right[r.idx(s)] : r.left[r.idx(s)];
    if (kind === 'drop') { a = Math.min(a, -1.5); cap = Math.min(cap, -40); }
    if (r.side?.look === 'lake') { a = 0.06; cap = 2; }
    // broken up so that no wall looks like an extrusion
    const n1 = noise2(wx * 0.021, wz * 0.021, this.seed + 3), n2 = noise2(wx * 0.07, wz * 0.07, this.seed + 5);
    cap *= 1 + 0.35 * n1; a *= 1 + 0.3 * n2;
    const x2 = Math.max(0, x - 1.5);
    let h = cap === 0 ? 0 : cap * (1 - Math.exp(-x2 * Math.abs(a) / Math.max(0.5, Math.abs(cap))));
    h += far * Math.max(0, x2 - 6);
    const w = smooth(clamp01((x - 2) / 18));
    h += rough * (fbm(wx * 0.045, wz * 0.045, 3, this.seed + 9) * 3.2 + noise2(wx * 0.012, wz * 0.012, this.seed + 11) * 5 * clamp01(x / 60)) * w;
    // terraces and buttresses on steep land
    if (Math.abs(a) > 0.8) h += (ridged(wx * 0.03, wz * 0.03, 3, this.seed + 21) - 0.45) * 7 * smoothstep(3, 16, x) * Math.min(1, Math.abs(a) - 0.6);
    return h;
  }

  /** Final ground height. Also fills `near` with the closest road. */
  height(x: number, z: number): number {
    const list = this.grid.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL) + 2048);
    const near = this.near; near.out = 1e9;
    let sum = 0, wsum = 0, base = 0, bw = 0, roof = -1e9, roofK = 0, pit = 0, pitK = 0, mainOut = 1e9;
    if (list) for (let q = 0; q < list.length; q++) {
      const p = this.pieces[list[q]], r = p.r;
      const ex = x < p.x0 ? p.x0 - x : x > p.x1 ? x - p.x1 : 0, ez = z < p.z0 ? p.z0 - z : z > p.z1 ? z - p.z1 : 0;
      if (ex * ex + ez * ez > REACH * REACH) continue;
      let best = 1e18, bi = p.i0;
      for (let j = p.i0; j <= p.i1; j += 4) { const dx = x - r.x[j], dz = z - r.z[j], d2 = dx * dx + dz * dz; if (d2 < best) { best = d2; bi = j; } }
      for (let j = Math.max(p.i0, bi - 3); j <= Math.min(p.i1, bi + 3); j++) { const dx = x - r.x[j], dz = z - r.z[j], d2 = dx * dx + dz * dz; if (d2 < best) { best = d2; bi = j; } }
      const fx = r.fx[bi], fz = r.fz[bi], dx = x - r.x[bi], dz = z - r.z[bi];
      const along = clamp(dx * fx + dz * fz, -STEP, STEP), s = clamp(bi * STEP + along, 0, r.length), lat = -dx * fz + dz * fx;
      const dist = Math.sqrt(best), dd = Math.abs(along) < STEP * 0.99 ? Math.abs(lat) : Math.sqrt(Math.max(lat * lat, best));
      const hw = r.hw[bi], out = dd - hw, right = lat > 0;
      const y0 = r.at(r.y, s);
      if (p.kind) {
        const [ca, cb] = covered(r)!, end = Math.min(s - ca, cb - s);
        if (p.kind === 1) { const k = smoothstep(0, 4, end) * (1 - smoothstep(hw + 5, hw + 26, dd)); if (k > roofK) { roofK = k; roof = y0 + 9.5 + noise2(x * 0.08, z * 0.08, 7) * 1.4; } }
        else { const k = smoothstep(-2, 9, end) * (1 - smoothstep(26, 74, dd)); if (k > pitK) { pitK = k; pit = y0 - 27 + noise2(x * 0.05, z * 0.05, 8) * 5 + dd * 0.12; } }
        continue;
      }
      if (r === this.track.main && out < mainOut) mainOut = out;
      let h = y0 + this.track.profile(r, s, clamp(right ? dd : -dd, -hw - 5.5, hw + 5.5));
      if (out > 0) h += this.land(r, s, right, out, x, z);
      const u = Math.max(0, out) / 1.1, f = 1 / (1 + u * u), w = f * f;
      sum += h * w; wsum += w;
      const w2 = 1 / Math.pow(best + 400, 1.6); base += y0 * w2; bw += w2;
      if (out < near.out) { near.out = out; near.route = r; near.s = s; near.d = right ? dd : -dd; }
      void dist;
    }
    if (wsum === 0) return this.wild(x, z, bw ? base / bw : -40, 1e3);
    let h = sum / wsum;
    const o = near.out;
    if (roofK > 0 && h < roof) h = lerp(h, roof, roofK * smoothstep(1, 7, mainOut));
    if (pitK > 0) h = lerp(h, pit, pitK * smoothstep(5, 24, mainOut));
    // canyons across the road
    if (near.route === this.track.main) for (const g of this.track.main.gaps) if (g.kind === 'canyon' && near.s > g.s0 - 1 && near.s < g.s1 + 1) h -= 46 * smoothstep(g.s0 - 1, g.s0 + 6, near.s) * (1 - smoothstep(g.s1 - 6, g.s1 + 1, near.s)) * (1 - smoothstep(60, 150, Math.abs(near.d)));
    if (o > 14) h += (ridged(x * 0.019, z * 0.019, 4, this.seed + 71) - 0.42) * 17 * smoothstep(14, 75, o) * (1 - roofK);
    if (o > 40) { const t = smoothstep(40, 170, o); h = lerp(h, this.wild(x, z, base / bw, o), t); }
    return h;
  }

  /** Mountain country far from any road. */
  private wild(x: number, z: number, base: number, out: number): number {
    const cx = clamp(x, this.minX, this.maxX) - x, cz = clamp(z, this.minZ, this.maxZ) - z, off = Math.hypot(cx, cz);
    const b = lerp(base, base * 0.5 - 60, smoothstep(150, 900, off));
    return b + (ridged(x * 0.0032, z * 0.0032, 5, this.seed + 40) - 0.42) * 170 * smoothstep(30, 420, out) + fbm(x * 0.012, z * 0.012, 4, this.seed + 41) * 22;
  }

  /** Is this point on (or right next to) any road, tunnels included? margin in metres outside the edge */
  onRoad(x: number, z: number, margin: number): boolean { this.height(x, z); return this.near.out < margin; }
}
const REACH = 260, CELL = 64;

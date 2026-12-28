// Height of the whole landscape as one function of (x, z). The roads come first; everything else grows out of them,
// so the ground always meets the road edge exactly.
import { alpine, clamp, clamp01, fbm, lerp, noise2, ridged, smooth, smoothstep } from '../../sim/math';
import { STEP, edgeRise, type EdgeKind, type Route, type Track } from '../../sim/track';

/** How the land continues beside the road: slope next to it, height where it levels off, slope far away, roughness. */
interface Side { a: number; cap: number; far: number; rough: number; step: number }
const S = (a: number, cap: number, far: number, rough: number, step = 0): Side => ({ a, cap, far, rough, step });     // step: 0..1, broken into ledges of rock
/** [left, right] per section */
const LAND: Record<string, [Side, Side]> = {
  summit: [S(-0.5, -26, -0.42, 1.2), S(-0.5, -26, -0.45, 1.2)],
  forest: [S(0.3, 9, 0.1, 1.4), S(0.12, 5, -0.02, 1.4)],
  glacier: [S(1.3, 13, 0.1, 1.0), S(1.1, 11, 0.06, 1.0)],
  lake: [S(0.1, 2.5, 0.08, 0.5), S(0.35, 9, 0.12, 1.2)],
  split: [S(1.5, 20, 0.08, 1.5, 0.75), S(1.15, 17, 0.1, 1.5, 1)],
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
interface Piece { r: Route; i0: number; i1: number; x0: number; x1: number; z0: number; z1: number; kind: 0 | 1 | 2; /** the road goes on in another piece before / after this one */ before: boolean; after: boolean }   // 0 road, 1 tunnel, 2 gorge
/** Part of a side route that is not an open road: tunnel, bridge deck or cable. */
export function covered(r: Route): [number, number] | null {
  switch (r.side?.look) { case 'cave': case 'mine': return [r.sepS + (r.side.look === 'mine' ? 26 : 18), r.joinS - 22]; case 'bridge': return [118, 262]; case 'cable': return [0, r.length]; default: return null; }
}

export interface Near { route: Route; s: number; d: number; out: number }

export class Terrain {
  private readonly pieces: Piece[] = [];
  private readonly grid = new Map<number, number[]>();
  private readonly side: Record<'a' | 'cap' | 'far' | 'rough' | 'step', [Float32Array, Float32Array]>;
  readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number;
  /** after height(): 0..1, is there a tunnel below that place? */
  roofed = 0;
  readonly near: Near = { route: null as unknown as Route, s: 0, d: 0, out: 1e9 };

  /** shelves in the hillside for the things that stand there */
  private readonly pads: { x: number; z: number; y: number; r: number; o: number; bay: boolean }[] = [];

  constructor(readonly track: Track, readonly seed: number) {
    for (const q of track.def.marks ?? []) if (q.pad) { const m = track.main, p = track.pointOn(m, q.s, q.d, 0); this.pads.push({ x: p.x, z: p.z, y: m.at(m.y, q.s) + q.pad[1], r: q.pad[0], o: Math.abs(q.d) - m.at(m.hw, q.s), bay: !!q.bay }); }
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const r of track.routes) {
      const c = covered(r), parts: [number, number, 0 | 1 | 2][] = [];
      if (!c) parts.push([0, r.n - 1, 0]);
      else if (r.side!.look !== 'cable') { const a = Math.round(c[0] / STEP), b = Math.round(c[1] / STEP); parts.push([0, a, 0], [a, b, r.side!.look === 'bridge' ? 2 : 1], [b, r.n - 1, 0]); }
      for (const [pa, pb, kind] of parts) for (let i = pa; i < pb; i += SEG) {
        const p: Piece = { r, i0: i, i1: Math.min(pb, i + SEG), x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, kind, before: i > pa, after: i + SEG < pb };
        for (let j = p.i0; j <= p.i1; j++) { p.x0 = Math.min(p.x0, r.x[j]); p.x1 = Math.max(p.x1, r.x[j]); p.z0 = Math.min(p.z0, r.z[j]); p.z1 = Math.max(p.z1, r.z[j]); }
        const k = this.pieces.push(p) - 1, R = REACH;
        for (let gx = Math.floor((p.x0 - R) / CELL); gx <= Math.floor((p.x1 + R) / CELL); gx++) for (let gz = Math.floor((p.z0 - R) / CELL); gz <= Math.floor((p.z1 + R) / CELL); gz++) { const key = gx * 4096 + gz + 2048; const l = this.grid.get(key); if (l) l.push(k); else this.grid.set(key, [k]); }
        x0 = Math.min(x0, p.x0); x1 = Math.max(x1, p.x1); z0 = Math.min(z0, p.z0); z1 = Math.max(z1, p.z1);
      }
    }
    this.minX = x0; this.maxX = x1; this.minZ = z0; this.maxZ = z1;
    const G = this.GC; this.gw = Math.ceil((x1 - x0 + 2600) / G) + 1; this.gh = Math.ceil((z1 - z0 + 2600) / G) + 1; this.gBase = new Float32Array(this.gw * this.gh); this.gOut = new Float32Array(this.gw * this.gh);
    const mr = track.main, sm: [number, number, number][] = []; for (let s = 0; s < mr.length; s += 18) sm.push([mr.at(mr.x, s), mr.at(mr.y, s), mr.at(mr.z, s)]);
    for (let i = 0; i < this.gw; i++) for (let j = 0; j < this.gh; j++) { const x = x0 - 1300 + i * G, z = z0 - 1300 + j * G; let b = 0, w = 0, d = 1e18; for (const [px, py, pz] of sm) { const q = (x - px) ** 2 + (z - pz) ** 2, k = 1 / (q + 4900) ** 1.35; b += py * k; w += k; if (q < d) d = q; } this.gBase[i * this.gh + j] = b / w; this.gOut[i * this.gh + j] = Math.max(0, Math.sqrt(d) - 11); }
    const m = track.main, n = m.n, mk = (): [Float32Array, Float32Array] => [new Float32Array(n), new Float32Array(n)];
    this.side = { a: mk(), cap: mk(), far: mk(), rough: mk(), step: mk() };
    for (let i = 0; i < n; i++) { const l = LAND[track.sectionAt(i * STEP).id] ?? LAND.valley; for (const e of [0, 1] as const) { this.side.a[e][i] = l[e].a; this.side.cap[e][i] = l[e].cap; this.side.far[e][i] = l[e].far; this.side.rough[e][i] = l[e].rough; this.side.step[e][i] = l[e].step; } }
    for (const k of ['a', 'cap', 'far', 'rough', 'step'] as const) for (const e of [0, 1] as const) {
      const src = this.side[k][e], out = new Float32Array(n), R = 22; let acc = 0; for (let i = -R; i <= R; i++) acc += src[clamp(i, 0, n - 1)];
      for (let i = 0; i < n; i++) { out[i] = acc / (2 * R + 1); acc += src[Math.min(n - 1, i + R + 1)] - src[Math.max(0, i - R)]; }
      this.side[k][e] = out;
    }
  }

  /** Roads that lie in the open. Tunnels, the cable and the bridge do not shape the land. */
  open(r: Route): boolean { const l = r.side?.look; return !l || l === 'lake' || l === 'icewall' || l === 'trail'; }

  /** Height profile of the land x metres outside a road edge (without the road's own edge shape). */
  /** true = as if the canyons were filled up: the height of their edges */
  whole = false;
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
    // ledges: bands of steep rock with snow lying on the steps between them, instead of one smooth mound
    const step = this.side.step[e][i];
    if (step > 0.02 && x > 2.5) {
      const H = 3.6 + 1.3 * n1, q = h / H + 0.55 * n2 + 0.35 * noise2(wx * 0.17, wz * 0.17, this.seed + 31), f = Math.floor(q), up = f + smoothstep(0.34, 0.70, q - f);
      h += (up - q) * H * step * smoothstep(2.5, 6, x) * (1 - smoothstep(30, 60, x));
    }
    return h;
  }

  /** Final ground height. Also fills `near` with the closest road. */
  height(x: number, z: number): number {
    const list = this.grid.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL) + 2048);
    const near = this.near; near.out = 1e9;
    let sum = 0, wsum = 0, roof = -1e9, roofK = 0, pit = 0, pitK = 0, mainOut = 1e9;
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
      // past the end of this piece the next one knows better: counting both would lift the land under a half-pipe
      const ahead = dx * fx + dz * fz; if (bi === p.i1 ? p.after && ahead > 0 : bi === p.i0 && p.before && ahead < 0) continue;
      const hw = r.hw[bi], out = dd - hw, right = lat > 0;
      const y0 = r.at(r.y, s);
      if (p.kind) {
        const [ca, cb] = covered(r)!, end = Math.min(s - ca, cb - s);
        // in front of the mouth the hill ends quickly, else it stands beside the road like a cut block
        if (p.kind === 1) { const past = Math.max(0, bi === p.i0 ? -(dx * fx + dz * fz) : bi === p.i1 ? dx * fx + dz * fz : 0), k = smoothstep(0, 4, end) * (1 - smoothstep(hw + 5, hw + 26, dd)) * (1 - smoothstep(1.5, 8, past)); if (k > roofK) { roofK = k; roof = y0 + 9.5 + noise2(x * 0.08, z * 0.08, 7) * 1.4; } }
        else { const k = smoothstep(-2, 9, end) * (1 - smoothstep(26, 74, dd)); if (k > pitK) { pitK = k; pit = y0 - 27 + noise2(x * 0.05, z * 0.05, 8) * 5 + dd * 0.12; } }
        continue;
      }
      if (r === this.track.main && out < mainOut) mainOut = out;
      let h = y0 + this.track.profile(r, s, clamp(right ? dd : -dd, -hw - 5.5, hw + 5.5), out > -2);   // under the road itself the land knows nothing of the jumps
      if (out > 0) h += this.land(r, s, right, out, x, z);
      const u = Math.max(0, out) / 1.1, f = 1 / (1 + u * u), w = f * f;
      sum += h * w; wsum += w;
      if (out < near.out) { near.out = out; near.route = r; near.s = s; near.d = right ? dd : -dd; }
      void dist;
    }
    this.roofed = roofK; if (wsum === 0) return roofK > 0 ? Math.max(this.wild(x, z), lerp(this.wild(x, z), roof, roofK)) : this.wild(x, z);
    let h = sum / wsum;
    const o = near.out;
    if (roofK > 0 && h < roof) h = lerp(h, roof, roofK * smoothstep(1, 7, mainOut));
    if (pitK > 0) h = lerp(h, pit, pitK * smoothstep(5, 24, mainOut));
    // canyons across the road
    if (!this.whole && near.route === this.track.main) for (const g of this.track.main.gaps) if (g.kind === 'canyon' && near.s > g.s0 - 1 && near.s < g.s1 + 1) h -= 46 * smoothstep(g.s0 - 1, g.s0 + 6, near.s) * (1 - smoothstep(g.s1 - 6, g.s1 + 1, near.s)) * (1 - smoothstep(46, 84, Math.abs(near.d)));
    if (o > 14) h += (ridged(x * 0.019, z * 0.019, 4, this.seed + 71) - 0.42) * 17 * smoothstep(14, 75, o) * (1 - roofK);
    if (o > 40) { const t = smoothstep(40, REACH - 12, o); h = lerp(h, this.wild(x, z), t); }
    for (const q of this.pads) { const d2 = (x - q.x) ** 2 + (z - q.z) ** 2;
      if (q.bay) { if (d2 < (q.r * 1.75) ** 2) h = lerp(h, q.y, (1 - smoothstep(q.r, q.r * 1.75, Math.sqrt(d2) + noise2(x * 0.07, z * 0.07, 13) * 4)) * smoothstep(3.5, 12, o)); continue; }
      if (d2 < (q.r * 2.1) ** 2) h = lerp(h, q.y + 0.10 * (o - q.o) + noise2(x * 0.16, z * 0.16, 12) * 0.5, (1 - smoothstep(q.r, q.r * 2.1, Math.sqrt(d2))) * smoothstep(3.5, 7.5, o)); }
    return h;
  }

  /** 0..1: bare ice of a frozen bay beside the road */
  bay(x: number, z: number): number { let k = 0; for (const q of this.pads) if (q.bay) { const a = Math.hypot(x - q.x, z - q.z), n = noise2(x * 0.09, z * 0.09, 14); k = Math.max(k, (1 - smoothstep(q.r * 0.86, q.r * 1.06, a + n * 6)) * smoothstep(7, 13, a + n * 7)); } return k; }
  /** after height(): is that place in or close to a crevasse of the road? The land has to open there as well. */
  crevasse(margin: number, reach: number): boolean {
    const q = this.near, m = this.track.main; if (q.route !== m || q.out > reach) return false;
    for (const g of m.gaps) if (g.kind === 'crevasse' && q.s > g.s0 - margin && q.s < g.s1 + margin) return true; return false;
  }

  // Smooth guide for the country between and beyond the roads: average height and distance to the nearest road.
  private readonly GC = 48; private readonly gw: number; private readonly gh: number; private readonly gBase: Float32Array; private readonly gOut: Float32Array;
  private guide(x: number, z: number, f: Float32Array): number {
    const u = clamp((x - this.minX + 1300) / this.GC, 0, this.gw - 1.001), v = clamp((z - this.minZ + 1300) / this.GC, 0, this.gh - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = i * this.gh + j;
    return lerp(lerp(f[k], f[k + 1], b), lerp(f[k + this.gh], f[k + this.gh + 1], b), a);
  }

  /** Mountain country far from any road. */
  private wild(x: number, z: number): number {
    const base = this.guide(x, z, this.gBase), out = this.guide(x, z, this.gOut);
    const cx = clamp(x, this.minX, this.maxX) - x, cz = clamp(z, this.minZ, this.maxZ) - z, off = Math.hypot(cx, cz);
    const b = lerp(base, base * 0.5 - 60, smoothstep(150, 900, off));
    const wx = x + noise2(x * 0.0046, z * 0.0046, this.seed + 42) * 55, wz = z + noise2(x * 0.0046, z * 0.0046, this.seed + 43) * 55;
    return b + (alpine(wx * 0.0026, wz * 0.0026, 5, this.seed + 40) - 0.52) * 250 * smoothstep(30, 420, out) + fbm(x * 0.012, z * 0.012, 2, this.seed + 41) * 12;
  }

  /** Is this point on (or right next to) any road, tunnels included? margin in metres outside the edge */
  onRoad(x: number, z: number, margin: number): boolean { this.height(x, z); return this.near.out < margin; }
}
const REACH = 260, CELL = 64;

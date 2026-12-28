// Track description and builder.
//
// A track is one main route plus side routes. A route is a line down the mountain sampled every STEP metres
// (measured horizontally), with widths, banking, surfaces and edges. The ground height next to the line is a
// function of (s = metres along the route, d = metres to the RIGHT of the line). The same function feeds the
// physics and the 3D meshes, so what you see is what you drive on.
import { clamp, clamp01, lerp, smooth, smoothstep } from './math';
import type { SurfaceId } from '../tuning';

export const STEP = 2;

export type EdgeKind = 'bank' | 'rock' | 'drop' | 'ice' | 'fence' | 'street' | 'tunnel' | 'shed' | 'none';

export interface Segment {
  len: number;
  /** Total heading change in degrees, + = right. */
  turn?: number;
  /** Height change per metre forward, negative = downhill. */
  grade: number;
  /** Half width of the road. */
  hw?: number;
  surf?: SurfaceId;
  left?: EdgeKind;
  right?: EdgeKind;
  /** 0 = flat road, 1 = full half-pipe. */
  pipe?: number;
  /** Extra banking multiplier (1 = automatic). */
  bank?: number;
  section?: string;
}

export interface Ramp {
  /** Start and lip of the ramp in metres along the route. */
  s0: number; s1: number;
  height: number;
  /** Lateral range, default whole width. */
  d0?: number; d1?: number;
  kind: 'snow' | 'wood' | 'ice';
  /** false = a gentle bump without a trick prompt. */
  trick?: boolean;
}

/** No ground here: a canyon, a missing bridge piece, a crevasse, a lake hole. */
export interface Gap {
  id: string;
  s0: number; s1: number;
  d0?: number; d1?: number;
  /** Closed gaps are normal ground until an event opens them. */
  open: boolean;
  kind: 'canyon' | 'crevasse' | 'bridge' | 'lake' | 'mine';
}

/** A patch with a different surface. */
export interface Patch { s0: number; s1: number; d0: number; d1: number; surf: SurfaceId; }

/** Solid round obstacle. */
export interface Obstacle { s: number; d: number; r: number; kind: 'rock' | 'tree' | 'ice' | 'post' | 'cart' | 'house' | 'wedge' | 'groomer' | 'hay'; h?: number; }

export interface CrateRow { s: number; ds: number[]; }

/** Point for authoring a side route. Either relative to the main route or relative to the straight chord. */
export type SidePoint =
  | { main: number; d: number; dy?: number }
  /** u = 0..1 along the straight line between the last main-point before and the first after, off = metres to the right of it, y = metres above the straight height line */
  | { u: number; off: number; y?: number };

export interface SideDef {
  id: string;
  name: string;
  /** How a sled gets on it. 'fork' = by steering onto it, 'cable' = by flying onto it from a ramp. */
  entry: 'fork' | 'cable';
  points: SidePoint[];
  hw: number;
  surf: SurfaceId;
  edge: EdgeKind;
  /** Section look for the renderer. */
  look: 'cave' | 'mine' | 'bridge' | 'lake' | 'cable' | 'icewall' | 'trail';
  ramps?: Ramp[];
  gaps?: Gap[];
  patches?: Patch[];
  obstacles?: Obstacle[];
  crates?: CrateRow[];
  /** Range (route metres) where the sled is locked to a rail. */
  rail?: [number, number];
  /** Closed until something explodes near its entrance. */
  closed?: boolean;
  /** Corner rounding radius in metres (default 34). */
  round?: number;
  widths?: { s0: number; s1: number; hw: number }[];
  /** Speed multiplier for a chute that is faster than the open road. */
  flow?: number;
  /** 0..1, how brave a rival must be to try it. */
  difficulty: number;
}

export interface EventDef {
  id: string;
  kind: 'slab' | 'icewall' | 'bridge' | 'lake' | 'avalanche' | 'weather' | 'geyser' | 'icicles' | 'groomer';
  route: string;
  s: number;
  d?: number;
  r?: number;
  /** When it triggers: leader passes main metre `at`. */
  at?: number;
  /** Things that drive: where they stop. */
  to?: number;
}

export interface TrackDef {
  id: 'peak' | 'aurora' | 'smoking';
  name: string;
  blurb: string;
  seed: number;
  startHeading: number;
  startHeight: number;
  start: number;
  finish: number;
  /** Wooden avalanche galleries over the main road: narrower, with posts on both sides. */
  sheds?: { s0: number; s1: number; hw: number; prop?: string }[];
  /** things beside or over the main road to remember a place by (only for the eye); fans = spectators standing in front of it */
  marks?: { prop: string; s: number; d: number; turn?: number; scale?: number; dy?: number; fans?: number; over?: boolean; lamps?: number; pad?: [radius: number, height: number]; /** the pad is a frozen bay: level, with bare ice */ bay?: boolean }[];
  /** Tight spots: the road pinches to this half width. */
  narrows?: { s0: number; s1: number; hw: number }[];
  /** Crests (amp > 0: first flat, then steep) and dips (amp < 0) between s0 and s1. */
  rolls?: { s0: number; s1: number; amp: number }[];
  main: Segment[];
  ramps: Ramp[];
  gaps: Gap[];
  patches: Patch[];
  obstacles: Obstacle[];
  crates: CrateRow[];
  sides: SideDef[];
  events: EventDef[];
  /** Where the avalanche starts (main metre) and where it stops. */
  avalanche: [number, number] | null;
}

export interface Section { id: string; s0: number; s1: number; }

export class Route {
  readonly index: number;
  readonly id: string;
  readonly name: string;
  readonly n: number;
  readonly length: number;
  // centre line
  readonly x: Float32Array; readonly y: Float32Array; readonly z: Float32Array;
  // horizontal unit forward
  readonly fx: Float32Array; readonly fz: Float32Array;
  readonly yaw: Float32Array;
  /** Signed curvature, + = right turn (1/m). */
  readonly k: Float32Array;
  readonly grade: Float32Array;
  readonly hw: Float32Array;
  readonly bank: Float32Array;
  readonly pipe: Float32Array;
  /** Hard limit to the left/right (positive metres). */
  readonly wallL: Float32Array; readonly wallR: Float32Array;
  readonly surf: SurfaceId[];
  readonly left: EdgeKind[]; readonly right: EdgeKind[];
  /** Racing line (lateral offset). */
  readonly line: Float32Array;
  /** Main-route metre that corresponds to this sample (identity for the main route). */
  readonly mainS: Float32Array;
  ramps: Ramp[] = [];
  gaps: Gap[] = [];
  patches: Patch[] = [];
  obstacles: Obstacle[] = [];
  crates: CrateRow[] = [];
  side: SideDef | null = null;
  /** Fork: main metres where it splits off and joins again. Also how long both share the ground. */
  forkS0 = 0; forkS1 = 0; mergeS0 = 0; mergeS1 = 0;
  /** Side-route metres at which it has fully separated / starts to merge. */
  sepS = 0; joinS = 0;
  closed = false;

  constructor(index: number, id: string, name: string, n: number) {
    this.index = index; this.id = id; this.name = name; this.n = n; this.length = (n - 1) * STEP;
    const f = (): Float32Array => new Float32Array(n);
    this.x = f(); this.y = f(); this.z = f(); this.fx = f(); this.fz = f(); this.yaw = f(); this.k = f(); this.grade = f();
    this.hw = f(); this.bank = f(); this.pipe = f(); this.wallL = f(); this.wallR = f(); this.line = f(); this.mainS = f();
    this.surf = new Array<SurfaceId>(n).fill('snow');
    this.left = new Array<EdgeKind>(n).fill('bank'); this.right = new Array<EdgeKind>(n).fill('bank');
  }
  idx(s: number): number { return clamp(Math.round(s / STEP), 0, this.n - 1); }
  at(a: Float32Array, s: number): number {
    const u = clamp(s / STEP, 0, this.n - 1.0001), i = Math.floor(u), t = u - i;
    return a[i] + (a[i + 1] - a[i]) * t;
  }
}

/** Result of projecting a point onto a route. Reused objects, never allocated per step. */
export interface Proj { s: number; d: number; }

// ------------------------------------------------------------------------------------------------- builder

function gaussBlur(a: Float32Array, radius: number): Float32Array {
  const n = a.length, out = new Float32Array(n), r = Math.max(1, Math.round(radius));
  const w: number[] = []; let sum = 0;
  for (let i = -r; i <= r; i++) { const v = Math.exp(-4 * (i / r) * (i / r)); w.push(v); sum += v; }
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let j = -r; j <= r; j++) v += a[clamp(i + j, 0, n - 1)] * w[j + r];
    out[i] = v / sum;
  }
  return out;
}

function finishFrame(r: Route): void {
  const n = r.n;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    const dx = r.x[b] - r.x[a], dz = r.z[b] - r.z[a], l = Math.hypot(dx, dz) || 1;
    r.fx[i] = dx / l; r.fz[i] = dz / l;
    r.yaw[i] = Math.atan2(dx, dz);
    r.grade[i] = (r.y[b] - r.y[a]) / l;
  }
  // unwrap
  for (let i = 1; i < n; i++) { while (r.yaw[i] - r.yaw[i - 1] > Math.PI) r.yaw[i] -= 2 * Math.PI; while (r.yaw[i] - r.yaw[i - 1] < -Math.PI) r.yaw[i] += 2 * Math.PI; }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2);
    r.k[i] = -(r.yaw[b] - r.yaw[a]) / ((b - a) * STEP);
  }
  const k = gaussBlur(r.k, 5); r.k.set(k);
}

function buildMain(def: TrackDef): { route: Route; sections: Section[] } {
  let total = 0; for (const g of def.main) total += g.len;
  const n = Math.floor(total / STEP) + 1;
  const r = new Route(0, 'main', def.name, n);
  const kRaw = new Float32Array(n), gRaw = new Float32Array(n), hwRaw = new Float32Array(n), pipeRaw = new Float32Array(n), bankMul = new Float32Array(n);
  const sections: Section[] = [];
  let s = 0, hw = 9, surf: SurfaceId = 'snow', left: EdgeKind = 'bank', right: EdgeKind = 'bank';
  for (const g of def.main) {
    hw = g.hw ?? hw; surf = g.surf ?? surf; left = g.left ?? left; right = g.right ?? right;
    if (g.section) { if (sections.length) sections[sections.length - 1].s1 = s; sections.push({ id: g.section, s0: s, s1: total }); }
    const turn = (g.turn ?? 0) * Math.PI / 180;
    // trapezoid curvature with soft shoulders: integral of shape = 1
    const e = 0.32, norm = 1 / (1 - e);
    for (let i = Math.ceil(s / STEP); i < n && i * STEP < s + g.len; i++) {
      const u = (i * STEP - s) / g.len;
      const shape = norm * smooth(Math.min(u, 1 - u) / e);
      kRaw[i] = turn / g.len * shape; gRaw[i] = g.grade; hwRaw[i] = hw; pipeRaw[i] = g.pipe ?? 0; bankMul[i] = g.bank ?? 1;
      r.surf[i] = surf; r.left[i] = left; r.right[i] = right;
    }
    s += g.len;
  }
  hwRaw[n - 1] = hw; gRaw[n - 1] = gRaw[n - 2]; r.surf[n - 1] = surf; r.left[n - 1] = left; r.right[n - 1] = right; bankMul[n - 1] = 1;
  for (const q of def.sheds ?? []) for (let i = 0; i < n; i++) { const at = i * STEP; if (at > q.s0 - 26 && at < q.s1 + 26) hwRaw[i] = q.hw; if (at > q.s0 - 3 && at < q.s1 + 3) r.left[i] = r.right[i] = 'shed'; if (at > q.s0 - 22 && at < q.s1 + 22) bankMul[i] = 0; }
  for (const q of def.narrows ?? []) for (let i = Math.ceil(q.s0 / STEP); i < n && i * STEP <= q.s1; i++) hwRaw[i] = q.hw;
  // crests and dips: the road runs flatter, then drops away (or the other way round). Heights at both ends stay the same
  const roll = new Float32Array(n); for (const q of def.rolls ?? []) for (let i = Math.ceil(q.s0 / STEP); i < n && i * STEP < q.s1; i++) roll[i] += q.amp * Math.sin(2 * Math.PI * (i * STEP - q.s0) / (q.s1 - q.s0));
  const k = gaussBlur(kRaw, 5), gr = gaussBlur(gRaw, 11), rl = gaussBlur(roll, 3);
  for (let i = 0; i < n; i++) gr[i] += rl[i];
  const w = gaussBlur(hwRaw, 12), p = gaussBlur(pipeRaw, 14), bm = gaussBlur(bankMul, 10);
  let x = 0, y = def.startHeight, z = 0, yaw = def.startHeading;
  for (let i = 0; i < n; i++) {
    r.x[i] = x; r.y[i] = y; r.z[i] = z; r.hw[i] = w[i]; r.pipe[i] = p[i]; r.mainS[i] = i * STEP;
    const ym = yaw - k[i] * STEP * 0.5;
    x += Math.sin(ym) * STEP; z += Math.cos(ym) * STEP; y += gr[i] * STEP; yaw -= k[i] * STEP;
  }
  finishFrame(r);
  for (let i = 0; i < n; i++) r.bank[i] = clamp(r.k[i] * 900 / 25 * 0.42, -0.34, 0.34) * bm[i];
  r.bank.set(gaussBlur(r.bank, 8));
  for (let i = 0; i < n; i++) { r.wallL[i] = r.hw[i] + edgeRoom(r.left[i]); r.wallR[i] = r.hw[i] + edgeRoom(r.right[i]); }
  r.wallL.set(gaussBlur(r.wallL, 4)); r.wallR.set(gaussBlur(r.wallR, 4));
  r.ramps = def.ramps; r.gaps = def.gaps; r.patches = def.patches; r.obstacles = def.obstacles; r.crates = def.crates;
  return { route: r, sections };
}

/** Room between the road edge and the hard limit. */
export function edgeRoom(e: EdgeKind): number {
  switch (e) { case 'bank': return 3.6; case 'rock': return 1.6; case 'ice': return 1.6; case 'drop': return 40; case 'fence': return 0.8; case 'street': return 1.2; case 'tunnel': return 0.4; case 'shed': return 0.9; default: return 2; }
}

function buildSide(def: SideDef, index: number, main: Route, track: Track): Route {
  // resolve points to world space
  const pts: { x: number; y: number; z: number; m: number }[] = [];
  const mainPts = def.points.map(p => 'main' in p ? track.pointOn(main, p.main, p.d, p.dy ?? 0) : null);
  for (let i = 0; i < def.points.length; i++) {
    const p = def.points[i], mp = mainPts[i];
    if (mp && 'main' in p) { pts.push({ ...mp, m: p.main }); continue; }
    if (!('u' in p)) continue;
    let a = i - 1; while (!mainPts[a]) a--;
    let b = i + 1; while (!mainPts[b]) b++;
    const A = mainPts[a]!, B = mainPts[b]!;
    const dx = B.x - A.x, dz = B.z - A.z, l = Math.hypot(dx, dz);
    const rx = -dz / l, rz = dx / l;
    const ma = (def.points[a] as { main: number }).main, mb = (def.points[b] as { main: number }).main;
    pts.push({ x: lerp(A.x, B.x, p.u) + rx * p.off, y: lerp(A.y, B.y, p.u) + (p.y ?? 0), z: lerp(A.z, B.z, p.u) + rz * p.off, m: lerp(ma, mb, p.u) });
  }
  // dense centripetal Catmull-Rom, then resample by horizontal length
  const P = [{ ...pts[0], x: 2 * pts[0].x - pts[1].x, y: 2 * pts[0].y - pts[1].y, z: 2 * pts[0].z - pts[1].z }, ...pts,
    { ...pts[pts.length - 1], x: 2 * pts[pts.length - 1].x - pts[pts.length - 2].x, y: 2 * pts[pts.length - 1].y - pts[pts.length - 2].y, z: 2 * pts[pts.length - 1].z - pts[pts.length - 2].z }];
  const dense: { x: number; y: number; z: number; m: number; l: number }[] = [];
  let len = 0;
  for (let i = 1; i < P.length - 2; i++) {
    const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2];
    const kn = (a: typeof p0, b: typeof p0): number => Math.max(0.5, Math.sqrt(Math.hypot(b.x - a.x, b.z - a.z)));
    const t0 = 0, t1 = t0 + kn(p0, p1), t2 = t1 + kn(p1, p2), t3 = t2 + kn(p2, p3);
    const seg = Math.max(8, Math.ceil(Math.hypot(p2.x - p1.x, p2.z - p1.z) / 0.5));
    for (let j = 0; j < seg; j++) {
      const t = t1 + (t2 - t1) * j / seg;
      const f = (c: 'x' | 'y' | 'z'): number => {
        const A1 = (t1 - t) / (t1 - t0) * p0[c] + (t - t0) / (t1 - t0) * p1[c], A2 = (t2 - t) / (t2 - t1) * p1[c] + (t - t1) / (t2 - t1) * p2[c], A3 = (t3 - t) / (t3 - t2) * p2[c] + (t - t2) / (t3 - t2) * p3[c];
        const B1 = (t2 - t) / (t2 - t0) * A1 + (t - t0) / (t2 - t0) * A2, B2 = (t3 - t) / (t3 - t1) * A2 + (t - t1) / (t3 - t1) * A3;
        return (t2 - t) / (t2 - t1) * B1 + (t - t1) / (t2 - t1) * B2;
      };
      const q = { x: f('x'), y: f('y'), z: f('z'), m: lerp(p1.m, p2.m, j / seg), l: 0 };
      if (dense.length) { const o = dense[dense.length - 1]; len += Math.hypot(q.x - o.x, q.z - o.z); }
      q.l = len; dense.push(q);
    }
  }
  const last = P[P.length - 2], o = dense[dense.length - 1];
  len += Math.hypot(last.x - o.x, last.z - o.z); dense.push({ x: last.x, y: last.y, z: last.z, m: last.m, l: len });
  // round the corners: blur the line (ends stay put), then measure it again
  if (def.entry === 'fork') {
    const m = Math.ceil(len) + 1, ax = new Float32Array(m), ay = new Float32Array(m), az = new Float32Array(m), am = new Float32Array(m);
    for (let i = 0, j = 0; i < m; i++) {
      const l = i / (m - 1) * len; while (j < dense.length - 2 && dense[j + 1].l < l) j++;
      const a = dense[j], b = dense[j + 1], t = clamp01((l - a.l) / Math.max(1e-6, b.l - a.l));
      ax[i] = lerp(a.x, b.x, t); ay[i] = lerp(a.y, b.y, t); az[i] = lerp(a.z, b.z, t); am[i] = lerp(a.m, b.m, t);
    }
    const R = def.round ?? 34;
    const bl = (a: Float32Array): Float32Array => {
      const out = new Float32Array(m);
      for (let i = 0; i < m; i++) {
        const rr = Math.min(R, i, m - 1 - i); let v = 0, w = 0;
        for (let j = -rr; j <= rr; j++) { const q = Math.exp(-3 * (j / (rr + 1)) ** 2); v += a[i + j] * q; w += q; }
        out[i] = v / w;
      }
      return out;
    };
    const bx = bl(ax), by = bl(ay), bz = bl(az);
    dense.length = 0; len = 0;
    for (let i = 0; i < m; i++) { if (i) len += Math.hypot(bx[i] - bx[i - 1], bz[i] - bz[i - 1]); dense.push({ x: bx[i], y: by[i], z: bz[i], m: am[i], l: len }); }
  }
  const n = Math.floor(len / STEP) + 1;
  const r = new Route(index, def.id, def.name, n);
  for (let i = 0, j = 0; i < n; i++) {
    const l = i * STEP; while (j < dense.length - 2 && dense[j + 1].l < l) j++;
    const a = dense[j], b = dense[j + 1], t = clamp01((l - a.l) / Math.max(1e-6, b.l - a.l));
    r.x[i] = lerp(a.x, b.x, t); r.y[i] = lerp(a.y, b.y, t); r.z[i] = lerp(a.z, b.z, t); r.mainS[i] = lerp(a.m, b.m, t);
  }
  r.side = def; r.closed = !!def.closed;
  finishFrame(r);
  // mapping to main metres: linear in between keeps the race positions fair
  const m0 = r.mainS[0], m1 = r.mainS[n - 1];
  for (let i = 0; i < n; i++) r.mainS[i] = lerp(m0, m1, i / (n - 1));
  const hw = new Float32Array(n).fill(def.hw);
  for (const w of def.widths ?? []) for (let i = 0; i < n; i++) if (i * STEP >= w.s0 && i * STEP <= w.s1) hw[i] = w.hw;
  r.hw.set(gaussBlur(hw, 6));
  for (let i = 0; i < n; i++) {
    r.surf[i] = def.surf; r.left[i] = r.right[i] = def.edge;
    r.bank[i] = def.look === 'cable' || def.look === 'bridge' || def.look === 'lake' ? 0 : clamp(r.k[i] * 900 / 25 * 0.42, -0.3, 0.3);
    r.wallL[i] = r.wallR[i] = r.hw[i] + edgeRoom(def.edge);
  }
  r.bank.set(gaussBlur(r.bank, 6));
  // rails and timber frames stand level, so the floor between them does too
  if (def.rail) for (let i = 0; i < n; i++) { const s = i * STEP; r.bank[i] *= 1 - smoothstep(def.rail[0] - 14, def.rail[0], s) * smoothstep(def.rail[1] + 14, def.rail[1], s); }
  r.ramps = def.ramps ?? []; r.gaps = def.gaps ?? []; r.patches = def.patches ?? []; r.obstacles = def.obstacles ?? []; r.crates = def.crates ?? [];
  return r;
}

export class Track {
  readonly def: TrackDef;
  readonly routes: Route[] = [];
  readonly main: Route;
  readonly sections: Section[];
  readonly start: number;
  readonly finish: number;
  private readonly tmp: Proj = { s: 0, d: 0 };

  constructor(def: TrackDef) {
    // deep copy so that events in one race never leak into the next
    this.def = def = JSON.parse(JSON.stringify(def)) as TrackDef;
    this.start = def.start; this.finish = def.finish;
    const m = buildMain(def);
    this.main = m.route; this.sections = m.sections; this.routes.push(m.route);
    def.sides.forEach((s, i) => { const r = buildSide(s, i + 1, this.main, this); this.routes.push(r); this.connect(r); });
    for (const r of this.routes) if (r !== this.main) this.softenJoin(r);
    for (const r of this.routes) this.racingLine(r);
  }

  route(id: string): Route { const r = this.routes.find(q => q.id === id); if (!r) throw new Error('no route ' + id); return r; }

  /** World point at main metre s, d to the right, dy above the ground (plain profile, no events). */
  pointOn(r: Route, s: number, d: number, dy: number): { x: number; y: number; z: number } {
    const x = r.at(r.x, s), z = r.at(r.z, s), fx = r.at(r.fx, s), fz = r.at(r.fz, s);
    return { x: x - fz * d, z: z + fx * d, y: r.at(r.y, s) + this.profile(r, s, d, false) + dy };
  }

  /** Works out where a side route leaves and rejoins, and opens the walls of both there. */
  private connect(r: Route): void {
    const main = this.main, p = this.tmp;
    const cable = r.side!.entry === 'cable';
    r.forkS0 = r.mainS[0]; r.mergeS1 = r.mainS[r.n - 1];
    // side metre where the two roads no longer overlap
    let sep = 0, join = r.length;
    const over = (i: number, hint: number): number => { p.s = hint; this.project(main, r.x[i], r.z[i], p, 60); return Math.abs(p.d) - main.at(main.hw, p.s) - r.hw[i]; };
    let hint = r.forkS0;
    for (let i = 0; i < r.n; i++) { const g = over(i, hint); hint = p.s; if (g > 1.0) { sep = i * STEP; r.forkS1 = p.s; break; } }
    hint = r.mergeS1;
    for (let i = r.n - 1; i >= 0; i--) { const g = over(i, hint); hint = p.s; if (g > 1.0) { join = i * STEP; r.mergeS0 = p.s; break; } }
    if (cable) { sep = 0; join = r.length; r.forkS1 = r.forkS0 + 60; r.mergeS0 = r.mergeS1; }
    r.sepS = sep; r.joinS = join;
    if (cable || r.closed) return;
    this.openWalls(r);
  }

  /** Removes the walls between a side route and the main road where they share the ground. */
  openWalls(r: Route): void {
    const main = this.main, p = this.tmp;
    let hint = r.forkS0;
    for (let i = 0; i < r.n; i++) {
      const s = i * STEP;
      if (s > r.sepS + 14 && s < r.joinS - 14) { if (s < r.joinS - 40) hint = r.mergeS0; continue; }
      p.s = hint; this.project(main, r.x[i], r.z[i], p, 80); hint = p.s;
      const reach = Math.abs(p.d) + r.hw[i] + 0.6;
      const a = main.idx(p.s);
      for (let j = Math.max(0, a - 2); j <= Math.min(main.n - 1, a + 2); j++) {
        if (p.d > 0) main.wallR[j] = Math.max(main.wallR[j], reach); else main.wallL[j] = Math.max(main.wallL[j], reach);
      }
      // the side route is open towards the main road
      const toMain = Math.abs(p.d) + main.hw[a] + 0.6;
      if (p.d > 0) r.wallL[i] = Math.max(r.wallL[i], toMain); else r.wallR[i] = Math.max(r.wallR[i], toMain);
    }
  }

  /** Makes the side route height equal to the main road where both overlap, so there is no step. */
  private softenJoin(r: Route): void {
    if (r.side!.entry === 'cable') return;
    const main = this.main, p = this.tmp;
    let hint = r.forkS0;
    for (let i = 0; i < r.n; i++) {
      const s = i * STEP;
      const near = Math.min(s - r.sepS, r.joinS - s);
      const w = s <= r.sepS ? 1 - smooth(clamp01((s - r.sepS * 0.55) / (r.sepS * 0.45 + 1))) : s >= r.joinS ? smooth(clamp01((s - r.joinS) / ((r.length - r.joinS) * 0.45 + 1))) : 0;
      if (near > 0) { hint = s > r.length / 2 ? r.mergeS0 : hint; continue; }
      p.s = hint; this.project(main, r.x[i], r.z[i], p, 80); hint = p.s;
      const h = main.at(main.y, p.s) + this.profile(main, p.s, clamp(p.d, -main.at(main.hw, p.s) , main.at(main.hw, p.s)), false);
      r.y[i] = lerp(r.y[i], h, w);
      r.bank[i] *= 1 - w;
    }
    r.y.set(gaussBlur(r.y, 3));
    finishFrame(r);
  }

  // --------------------------------------------------------------------------------------------- queries

  /** Projects (x, z) onto the route near p.s and writes s and d into p. range = how far to search (m). */
  project(r: Route, x: number, z: number, p: Proj, range = 0): void {
    let i = clamp(Math.round(p.s / STEP), 0, r.n - 1);
    if (range > 0) {
      const w = Math.ceil(range / STEP); let best = 1e18, bi = i;
      for (let j = Math.max(0, i - w); j <= Math.min(r.n - 1, i + w); j++) {
        const dx = x - r.x[j], dz = z - r.z[j], q = dx * dx + dz * dz;
        if (q < best) { best = q; bi = j; }
      }
      i = bi;
    }
    // walk to the closest sample
    for (let g = 0; g < 60; g++) {
      const t = (x - r.x[i]) * r.fx[i] + (z - r.z[i]) * r.fz[i];
      if (t > STEP * 0.5 && i < r.n - 1) i++;
      else if (t < -STEP * 0.5 && i > 0) i--;
      else break;
    }
    // refine between samples with an interpolated frame
    let s = i * STEP;
    for (let g = 0; g < 2; g++) {
      const fx = r.at(r.fx, s), fz = r.at(r.fz, s), cx = r.at(r.x, s), cz = r.at(r.z, s);
      const l2 = fx * fx + fz * fz;
      s = clamp(s + ((x - cx) * fx + (z - cz) * fz) / l2, 0, r.length);
    }
    const fx = r.at(r.fx, s), fz = r.at(r.fz, s), cx = r.at(r.x, s), cz = r.at(r.z, s), l = Math.hypot(fx, fz);
    p.s = s; p.d = ((x - cx) * -fz + (z - cz) * fx) / l;
  }

  /** Height of the road surface relative to the centre line. */
  profile(r: Route, s: number, d: number, withRamps = true): number {
    const hw = r.at(r.hw, s), bank = r.at(r.bank, s), pipe = r.at(r.pipe, s);
    const i = r.idx(s), a = Math.abs(d), x = a - hw;
    let h = -bank * clamp(d, -hw - 3, hw + 3);
    if (pipe > 0.01) {
      // smooth bowl: gentle in the middle, about 55 degrees at the rim
      const u = a / hw; h += pipe * hw * 0.42 * Math.pow(Math.min(u, 1.35), 2.6);
    }
    const e = d < 0 ? r.left[i] : r.right[i];
    if (x > 0) h += edgeRise(e, x) * (1 - pipe * 0.6);
    if (withRamps) for (const q of r.ramps) if (s > q.s0 && s <= q.s1) h += rampHeight(q, s, d, hw);
    return h;
  }

  /** True if there is a hole at this place. */
  gapAt(r: Route, s: number, d: number): Gap | null {
    for (const g of r.gaps) if (g.open && s > g.s0 && s < g.s1 && d > (g.d0 ?? -99) && d < (g.d1 ?? 99)) return g;
    return null;
  }

  /** Ground height for a sled on route r at (x,z) with projection p. Blends both roads at forks. Returns -Infinity over gaps and drops. */
  ground(r: Route, x: number, z: number, p: Proj): number {
    if (this.gapAt(r, p.s, p.d)) return -Infinity;
    const i = r.idx(p.s);
    const e = p.d < 0 ? r.left[i] : r.right[i];
    if (e === 'drop' && Math.abs(p.d) > r.at(r.hw, p.s) + 2.2) return -Infinity;
    const h = r.at(r.y, p.s) + this.profile(r, p.s, p.d);
    const o = this.partner(r, p.s);
    if (!o) return h;
    const q = this.tmp; q.s = this.partnerS(r, o, p.s); this.project(o, x, z, q, 30);
    if (q.s <= 0.01 || q.s >= o.length - 0.01) return h;
    const h2 = o.at(o.y, q.s) + this.profile(o, q.s, q.d);
    const w1 = roadWeight(Math.abs(p.d) - r.at(r.hw, p.s)), w2 = roadWeight(Math.abs(q.d) - o.at(o.hw, q.s)) * this.partnerFade(r, o, p.s, q.s);
    return (h * w1 + h2 * w2) / (w1 + w2);
  }

  /** At the very beginning/end of a side route its influence fades in, so there is no edge across the main road. */
  private partnerFade(r: Route, o: Route, s: number, os: number): number {
    const side = r === this.main ? o : r, ss = r === this.main ? os : s;
    void s;
    return r === this.main ? clamp01(Math.min(ss, side.length - ss) / 14) : 1;
  }

  /** The other road that shares the ground with route r at metre s, if any. */
  partner(r: Route, s: number): Route | null {
    if (r !== this.main) {
      if (r.side!.entry === 'cable' || r.closed) return null;
      return s < r.sepS + 16 || s > r.joinS - 16 ? this.main : null;
    }
    for (let i = 1; i < this.routes.length; i++) {
      const o = this.routes[i];
      if (o.side!.entry === 'cable' || o.closed) continue;
      if ((s > o.forkS0 && s < o.forkS1 + 24) || (s > o.mergeS0 - 24 && s < o.mergeS1)) return o;
    }
    return null;
  }
  partnerS(r: Route, o: Route, s: number): number {
    if (r === this.main) {
      if (s < (o.forkS1 + o.mergeS0) / 2) return (s - o.forkS0) / Math.max(1, o.forkS1 - o.forkS0) * o.sepS;
      return o.joinS + (s - o.mergeS0) / Math.max(1, o.mergeS1 - o.mergeS0) * (o.length - o.joinS);
    }
    if (s < (r.sepS + r.joinS) / 2) return r.forkS0 + s / Math.max(1, r.sepS) * (r.forkS1 - r.forkS0);
    return r.mergeS0 + (s - r.joinS) / Math.max(1, r.length - r.joinS) * (r.mergeS1 - r.mergeS0);
  }

  surface(r: Route, s: number, d: number): SurfaceId {
    const i = r.idx(s);
    if (r.side?.rail && s > r.side.rail[0] && s < r.side.rail[1]) return 'rail';
    for (const q of r.ramps) if (s > q.s0 && s <= q.s1 && d > (q.d0 ?? -99) && d < (q.d1 ?? 99)) return q.kind === 'wood' ? 'wood' : q.kind === 'ice' ? 'ice' : r.surf[i];
    for (const q of r.patches) if (s > q.s0 && s < q.s1 && d > q.d0 && d < q.d1) return q.surf;
    if (Math.abs(d) > r.at(r.hw, s) + 0.3 && r.at(r.pipe, s) < 0.3) {
      const e = d < 0 ? r.left[i] : r.right[i];
      return e === 'street' || e === 'tunnel' ? r.surf[i] : e === 'rock' ? 'rock' : e === 'ice' ? 'ice' : 'powder';
    }
    return r.surf[i];
  }

  sectionAt(s: number): Section { for (const q of this.sections) if (s >= q.s0 && s < q.s1) return q; return this.sections[this.sections.length - 1]; }

  // --------------------------------------------------------------------------------------------- racing line

  /** The line of a good driver: as little bending as the road allows, clear of obstacles. */
  private racingLine(r: Route): void {
    const n = r.n, off = r.line;
    const lo = new Float32Array(n), hi = new Float32Array(n);
    for (let i = 0; i < n; i++) { const m = Math.max(0.3, r.hw[i] - 2.4); lo[i] = -m; hi[i] = m; if (r.pipe[i] > 0.4) { lo[i] *= 0.55; hi[i] *= 0.55; } }
    for (const g of r.gaps) {
      if (g.d0 === undefined && g.d1 === undefined) continue;     // full-width gap: jump it
      if (!g.open) continue;
      for (let i = r.idx(g.s0 - 16); i <= r.idx(g.s1 + 4); i++) { const c = ((g.d0 ?? -99) + (g.d1 ?? 99)) / 2; if (c < 0) lo[i] = Math.max(lo[i], (g.d1 ?? 0) + 1.6); else hi[i] = Math.min(hi[i], (g.d0 ?? 0) - 1.6); }
    }
    for (const o of r.obstacles) {
      if (Math.abs(o.d) > r.at(r.hw, o.s) + 1.5) continue;
      for (let i = r.idx(o.s - 14); i <= r.idx(o.s + 5); i++) if (o.d >= 0) hi[i] = Math.min(hi[i], o.d - o.r - 1.6); else lo[i] = Math.max(lo[i], o.d + o.r + 1.6);
    }
    for (let i = 0; i < n; i++) if (lo[i] > hi[i]) { const c = (lo[i] + hi[i]) / 2; lo[i] = hi[i] = c; }
    const px = new Float32Array(n), pz = new Float32Array(n);
    const set = (i: number): void => { px[i] = r.x[i] - r.fz[i] * off[i]; pz[i] = r.z[i] + r.fx[i] * off[i]; };
    for (let i = 0; i < n; i++) { off[i] = clamp(0, lo[i], hi[i]); set(i); }
    // first pull it taut (shortest way), then relax the bending: wide in, touch the inside, wide out
    for (const [span, bend, runs] of [[16, 0, 60], [16, 0.98, 400], [8, 1, 500], [4, 1, 300], [2, 1, 60]]) for (let it = 0; it < runs; it++) for (let i = span; i < n - span; i++) {
      let mx = (px[i - span] + px[i + span]) / 2, mz = (pz[i - span] + pz[i + span]) / 2;
      if (bend && i >= 2 * span && i < n - 2 * span) {
        mx = lerp(mx, (4 * (px[i - span] + px[i + span]) - px[i - 2 * span] - px[i + 2 * span]) / 6, bend);
        mz = lerp(mz, (4 * (pz[i - span] + pz[i + span]) - pz[i - 2 * span] - pz[i + 2 * span]) / 6, bend);
      }
      const t = ((mx - r.x[i]) * -r.fz[i] + (mz - r.z[i]) * r.fx[i]);
      off[i] = clamp(lerp(off[i], t, bend ? 1.5 : 0.6), lo[i], hi[i]); set(i);
    }
    off.set(gaussBlur(off, 5));
  }
}

/** How much a road "owns" a point x metres outside its edge. */
function roadWeight(x: number): number { if (x <= 0) return 1; const q = x / 1.1; const v = 1 / (1 + q * q); return v * v; }

/** Shape of the ground outside the road edge, x = metres beyond the edge. */
export function edgeRise(e: EdgeKind, x: number): number {
  switch (e) {
    case 'bank': return 0.55 * smoothstep(0, 2.2, x) + 1.5 * smoothstep(1.6, 5.0, x);
    case 'rock': return 0.3 * smoothstep(0, 1, x) + 2.2 * smoothstep(1.2, 2.6, x);
    case 'ice': return 0.35 * smoothstep(0, 1, x) + 2.4 * smoothstep(1.0, 2.6, x);
    case 'shed': return 0.2 * smoothstep(0, 1.2, x);
    case 'fence': return 0.25 * smoothstep(0, 1.5, x);
    case 'street': return 0.15 * smoothstep(0, 0.4, x);
    case 'drop': return 0.22 * smoothstep(0, 0.8, x) * (1 - smoothstep(1.2, 2.2, x));
    default: return 0;
  }
}

export function rampHeight(q: Ramp, s: number, d: number, hw: number): number {
  const t = (s - q.s0) / (q.s1 - q.s0);
  // concave: gets steeper towards the lip
  let h = q.height * (0.35 * t + 0.65 * t * t);
  if (q.d0 !== undefined || q.d1 !== undefined) {
    const a = q.d0 ?? -hw - 5, b = q.d1 ?? hw + 5;
    h *= smoothstep(a - 0.9, a + 0.15, d) * (1 - smoothstep(b - 0.15, b + 0.9, d));
  }
  return h;
}

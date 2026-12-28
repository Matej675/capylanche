// The effects system of CAPYLANCHE. Everything that puffs, burns, sparks or leaves marks goes through this class.
// Seven draw calls at most: particles, runner tracks, ground marks, solid chunks, exhaust flames, snowfall, wind streaks.
// Nothing is allocated while a race runs, and no light or material is ever added at runtime.
import { SnowWall } from './SnowWall';
import * as THREE from 'three';
import type { SurfaceId } from '../../tuning';
import type { FxAssets } from './assets';
import { Particles } from './Particles';
import { PRE } from './presets';
import { Tracks } from './Tracks';
import { Decals, MARK } from './Decals';
import { Pools } from './Pools';
import { Jets } from './Jets';
import { Chunks, CHUNK } from './Chunks';
import { Weather } from './Weather';
import { clamp01, mixN, reseed, rnd, rr, rs, smooth01, type FxLight } from './common';

export { loadFx, type FxAssets } from './assets';

/** What the effects need to know about a sled, every frame. */
export interface SledFx {
  x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number;
  /** ground normal */
  nx: number; ny: number; nz: number;
  speed01: number; surface: SurfaceId; grounded: boolean;
  /** -1 left, 0 none, 1 right */
  driftDir: number;
  /** walls of a tunnel: direction to the right across the road, metres to the wall on the right and on the left (99 = open) */
  wallX: number; wallZ: number; roomR: number; roomL: number;
  /** 0 = charging, 1 blue, 2 orange, 3 purple */
  driftLevel: number;
  /** remaining boost 0..1, rocket boosters 0..1 */
  boost01: number; boosters01: number;
  /** feet dug in to slow down 0..1 */
  brake01: number;
  grind: boolean;
  /** 0..1 */
  singed: number; buried: number;
  isPlayer: boolean; sledId: string;
  /** contact points of the runners in the world */
  runnerL: THREE.Vector3; runnerR: THREE.Vector3;
}
export interface EffectsOptions {
  quality: 0 | 1 | 2;
  /** height of the ground below or near (x, y, z), -Infinity when there is none */
  groundHeight: (x: number, z: number, y: number) => number;
  /** pooled point lights for explosions. Fixed for the life of the system. Default: 0 / 1 / 2 by quality */
  lights?: number;
}

type RGB = readonly [number, number, number];
/** charge colours: faint white, blue, orange, purple */
const DRIFT: readonly RGB[] = [[1.0, 1.5, 2.0], [0.35, 1.9, 9.0], [9.5, 2.9, 0.25], [5.2, 0.75, 9.5]];
/** The thrown snow takes on the colour of the charge: glowing sparks alone are lost on a white slope. */
const DRIFT_SNOW: readonly RGB[] = [[1, 1, 1], [0.88, 0.98, 1.13], [1.10, 0.99, 0.90], [1.0, 0.92, 1.12]];   // the snow stays white with a breath of colour; the sparks and the glow carry the rest
const BOOST_COL: readonly RGB[] = [[8.0, 3.6, 0.8], [0.6, 2.4, 9.0], [9.5, 3.0, 0.35], [5.4, 0.9, 9.5]];
const PARTY: readonly RGB[] = [[1.0, 0.18, 0.16], [1.0, 0.72, 0.10], [0.16, 0.62, 1.0], [0.25, 0.85, 0.35], [0.95, 0.30, 0.75], [1.0, 0.95, 0.85]];
const TRACK_HALF: Record<string, number> = { classic: 0.115, bob: 0.13, ring: 0.34, skeleton: 0.085, log: 0.19, tub: 0.15 };

const E_COLUMN = 1, E_TRAIL = 2, E_GEYSER = 3, E_SHELL = 4, E_CLOUD = 5;
interface Emitter { kind: number; t: number; life: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; r: number; g: number; b: number; pa: number; pb: number; pc: number }
const SLEDS = 8, SF = 13;

export class Effects {
  readonly light: FxLight = { sunDir: new THREE.Vector3(0.5, 0.35, 0.6).normalize(), sun: new THREE.Color(1, 0.82, 0.62), ambient: new THREE.Color(0.24, 0.33, 0.5), time: { value: 0 } };
  readonly group = new THREE.Group();
  /** Strongest flash of the moment, for materials that want to react without a real light: position, colour x strength. */
  readonly flash = { pos: new THREE.Vector3(), color: new THREE.Color(0, 0, 0), strength: 0 };
  get hero(): THREE.Vector3 { return this.particles.hero; }
  get lane(): THREE.Vector4 { return this.particles.lane; }
  readonly particles: Particles; readonly tracks: Tracks; readonly decals: Decals; readonly jets: Jets; readonly pools: Pools; readonly chunks: Chunks; readonly boulders: Chunks; readonly wall: SnowWall; readonly weather: Weather;
  readonly q: 0 | 1 | 2;
  /** emission multiplier of the quality level */
  private readonly rate: number;
  private readonly big: number;
  private now = 0;
  private readonly ground: (x: number, z: number, y: number) => number;
  private readonly em: Emitter[] = [];
  // per sled: 0-2 previous position, 3-5 velocity, 6 flag seen, 7 boost colour, 8 level flash, 9 yaw, 10 distance, 11 time last seen, 12 time last on the ground
  private readonly sl = new Float64Array(SLEDS * SF);
  private readonly rk = new Float64Array(16 * 5);  // id, x, y, z, time
  private readonly lights: { l: THREE.PointLight; t: number; life: number; power: number; vx: number; vz: number }[] = [];
  private readonly cam = new THREE.Vector3();
  private readonly av = new Float64Array(4);        // avalanche: centre and time
  private readonly tmpC = new THREE.Color();

  constructor(assets: FxAssets, scene: THREE.Scene, opts: EffectsOptions) {
    const q = this.q = opts.quality; this.ground = opts.groundHeight; this.rate = [0.36, 0.62, 1][q]; this.big = [1.22, 1.1, 1][q];
    this.particles = new Particles(assets, this.light, [600, 1200, 2500][q]);
    this.tracks = new Tracks(this.light, SLEDS * 2, [110, 190, 300][q], [5, 9, 14][q]);
    this.decals = new Decals(assets, this.light, [6, 10, 14][q], 10, opts.groundHeight);
    this.jets = new Jets(this.light, 32); this.pools = new Pools(this.light, 24); this.chunks = new Chunks(this.light, [40, 80, 150][q]); this.boulders = new Chunks(this.light, [12, 22, 36][q], this.particles.hero); this.wall = new SnowWall(assets, this.light, q, this.particles.hero, this.particles.lane); this.weather = new Weather(this.light, [260, 620, 1300][q], [18, 30, 44][q]);
    this.group.name = 'fx'; this.group.matrixAutoUpdate = false;
    this.group.add(this.tracks.mesh, this.decals.mesh, this.pools.mesh, this.chunks.mesh, this.boulders.mesh, this.wall.mesh, this.particles.mesh, this.jets.mesh, this.weather.snow, this.weather.lines);
    const n = opts.lights ?? q;
    for (let i = 0; i < n; i++) { const l = new THREE.PointLight(0xff9a4a, 0, 42, 2); l.name = `fx-light-${i}`; l.castShadow = false; l.position.set(0, -1e4, 0); this.group.add(l); this.lights.push({ l, t: 9, life: 1, power: 0, vx: 0, vz: 0 }); }
    for (let i = 0; i < 40; i++) this.em.push({ kind: 0, t: 0, life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1, r: 1, g: 1, b: 1, pa: 0, pb: 0, pc: 0 });
    reseed(12345); scene.add(this.group); this.clear();
  }

  /** sunColor / ambientColor = brightness of a white surface in the sun / in the shade (light colour x intensity / PI). */
  setLight(sunDir: THREE.Vector3, sunColor: THREE.Color, ambientColor: THREE.Color): void { this.light.sunDir.copy(sunDir).normalize(); this.light.sun.copy(sunColor); this.light.ambient.copy(ambientColor); }
  /** Wind that carries smoke and powder, m/s. snowfall() sets it too. */
  setWind(x: number, z: number): void { this.particles.windX = x; this.particles.windZ = z; }

  /** Compiles every shader and uploads every texture and buffer. Call behind the loading screen, with the scene's fog and lights in place. */
  warmup(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void {
    const root = this.group.parent; const vis = this.group.children.map(c => c.visible); for (const c of this.group.children) c.visible = true;
    for (const t of [this.particles, this.jets, this.chunks]) void t;
    const scene = root as THREE.Scene | null; if (scene) renderer.compile(this.group, camera, scene as THREE.Scene);
    for (const m of [this.particles.mesh, this.decals.mesh]) for (const u of Object.values((m.material as THREE.ShaderMaterial).uniforms)) if ((u.value as THREE.Texture | null)?.isTexture) renderer.initTexture(u.value as THREE.Texture);
    this.group.children.forEach((c, i) => { c.visible = vis[i]; });
  }

  // ------------------------------------------------------------------ helpers
  /** Number of particles for this frame from an average rate: random rounding, so nothing has to be remembered. */
  private count(perSecond: number, dt: number): number { const n = perSecond * dt * this.rate; const f = Math.floor(n); return Math.min(24, f + (rnd() < n - f ? 1 : 0)); }
  private many(n: number): number { return Math.max(1, Math.round(n * this.rate)); }
  private planeFrom(x: number, y: number, z: number): number {
    const g = this.ground, h = g(x, z, y); if (!Number.isFinite(h)) { this.particles.plane(0, 0, -1e6); return -1e6; }
    let a = (g(x + 1.2, z, y) - g(x - 1.2, z, y)) / 2.4, b = (g(x, z + 1.2, y) - g(x, z - 1.2, y)) / 2.4; if (!(Math.abs(a) < 1.5)) a = 0; if (!(Math.abs(b) < 1.5)) b = 0;
    this.particles.plane(a, b, h - a * x - b * z); return h;
  }
  /** Spot of light on the ground, fitted to the slope with five samples. */
  private pool(x: number, y: number, z: number, half: number, dx: number, dz: number, long: number, r: number, g: number, b: number, seed: number, by?: SledFx): void {
    // next to a wall the spot shrinks to the room there is, otherwise the wall would cut it off in a hard line
    if (by && by.roomR < 90) { const o = (x - by.x) * by.wallX + (z - by.z) * by.wallZ, reach = Math.hypot(half * (dz * by.wallX - dx * by.wallZ), long * (dx * by.wallX + dz * by.wallZ)), k = Math.min(1, Math.max(0.12, Math.min(by.roomR - o, by.roomL + o) / Math.max(reach, 0.1))); half *= k; long *= k; }
    const at = (u: number, v: number): number => { const h = this.ground(x + dx * u + dz * v, z + dz * u - dx * v, y + 0.5); return Number.isFinite(h) && Math.abs(h - y) < long + 1 ? h : y; };
    const l = long * 0.7, w = half * 0.7, f = at(l, 0), k = at(-l, 0), p = at(0, w), q = at(0, -w), sl = (f - k) / (2 * l), sw = (p - q) / (2 * w);
    this.pools.add(x, (f + k + p + q + at(0, 0) * 2) / 6 + 0.04, z, half, dx, dz, long, dx * sl + dz * sw, dz * sl - dx * sw, r, g, b, seed);
  }
  /** Velocity of the sled at this place: bursts travel along with it for a moment, otherwise the player never sees them. */
  private carry(x: number, y: number, z: number, k: number, out: { x: number; z: number; y: number }): void {
    out.x = out.y = out.z = 0; let best = 16;
    for (let i = 0; i < SLEDS; i++) { const o = i * SF, s = this.sl; if (this.now - s[o + 11] > 0.3) continue; const d = (s[o] - x) ** 2 + (s[o + 1] - y) ** 2 + (s[o + 2] - z) ** 2; if (d < best) { best = d; out.x = s[o + 3] * k; out.y = s[o + 4] * k; out.z = s[o + 5] * k; } }
  }
  private readonly c0 = { x: 0, y: 0, z: 0 };
  private emitter(kind: number, life: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, r = 1, g = 1, b = 1): void {
    let e = this.em.find(q => q.kind === 0) ?? null; if (!e) { e = this.em[0]; for (const q of this.em) if (q.life - q.t < e.life - e.t) e = q; }
    e.kind = kind; e.t = 0; e.life = life; e.x = x; e.y = y; e.z = z; e.vx = vx; e.vy = vy; e.vz = vz; e.size = size; e.r = r; e.g = g; e.b = b; e.pa = this.particles.pa; e.pb = this.particles.pb; e.pc = this.particles.pc;
  }
  private lightUp(x: number, y: number, z: number, r: number, g: number, b: number, power: number, life: number): void {
    this.flash.pos.set(x, y, z); this.flash.color.setRGB(r, g, b); this.flash.strength = Math.max(this.flash.strength, power);
    if (!this.lights.length) return; let k = this.lights[0]; for (const q of this.lights) if (q.life - q.t < k.life - k.t) k = q;
    k.l.position.set(x, y, z); k.l.color.setRGB(r, g, b); k.t = 0; k.life = life; k.power = power;
  }
  /** Ring of particles thrown outwards over the ground. */
  private ring(p: Parameters<Particles['spawn']>[0], n: number, x: number, y: number, z: number, r: number, v0: number, v1: number, up0: number, up1: number, cx = 0, cy = 0, cz = 0): void {
    const P = this.particles; n = this.many(n); const a0 = rnd() * 6.28;
    for (let i = 0; i < n; i++) { const a = a0 + (i + rnd() * 0.8) / n * 6.2832, c = Math.cos(a), s = Math.sin(a), v = rr(v0, v1), sl = P.pa * c + P.pb * s; P.spawn(p, x + c * r, y + 0.1 + sl * r, z + s * r, c * v + cx, sl * v + rr(up0, up1) + cy, s * v + cz); }
  }
  /** Ball of particles thrown in all directions, more upwards than down. */
  private ball(p: Parameters<Particles['spawn']>[0], n: number, x: number, y: number, z: number, r: number, v0: number, v1: number, up: number, cx = 0, cy = 0, cz = 0): void {
    const P = this.particles; n = this.many(n);
    for (let i = 0; i < n; i++) { const a = rnd() * 6.2832, u = rs(1), q = Math.sqrt(1 - u * u), dx = q * Math.cos(a), dz = q * Math.sin(a), v = rr(v0, v1), k = r * Math.cbrt(rnd()); P.spawn(p, x + dx * k, y + u * k, z + dz * k, dx * v + cx, u * v + up + cy, dz * v + cz); }
  }
  private debris(kind: number, n: number, x: number, y: number, z: number, spread: number, v0: number, v1: number, up0: number, up1: number, s0: number, s1: number, life: number, col: RGB, glow = 0, cx = 0, cz = 0, shape: RGB = [1, 1, 1]): void {
    const P = this.particles; n = Math.max(1, Math.round(n * [0.45, 0.7, 1][this.q]));
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.2832, v = rr(v0, v1), s = mixN(s0, s1, rnd() ** 1.8), t = rr(0.8, 1.15), e = kind === CHUNK.ice ? rr(1.2, 2.6) : 1;
      this.chunks.add(kind, x + rs(spread), y + rnd() * spread * 0.6, z + rs(spread), Math.cos(a) * v + cx, rr(up0, up1), Math.sin(a) * v + cz, s * shape[0] * rr(0.7, 1.1), s * e * shape[1], s * shape[2] * rr(0.7, 1.1), life * rr(0.7, 1.2), col[0] * t, col[1] * t, col[2] * t, glow, P.pa, P.pb, P.pc);
    }
  }

  // ------------------------------------------------------------------ sleds
  /** Call every frame for each sled near the camera. */
  sled(i: number, s: SledFx, dt: number): void {
    if (i < 0 || i >= SLEDS || dt <= 0) return;
    const o = i * SF, m = this.sl, P = this.particles, sp = Math.hypot(s.vx, s.vy, s.vz);
    const dist = Math.hypot(s.x - this.cam.x, s.y - this.cam.y, s.z - this.cam.z);
    const fresh = this.now - m[o + 11] > 0.25;
    m[o] = s.x; m[o + 1] = s.y; m[o + 2] = s.z; m[o + 3] = s.vx; m[o + 4] = s.vy; m[o + 5] = s.vz; m[o + 9] = s.yaw; m[o + 10] = dist; m[o + 11] = this.now; m[o + 8] = Math.max(0, m[o + 8] - dt);
    if (s.grounded || fresh) m[o + 12] = this.now; P.sled(i, s.x, s.y + 0.6, s.z);
    if (fresh) { this.tracks.lift(i * 2); this.tracks.lift(i * 2 + 1); }
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), lx = fz, lz = -fx;           // forward and left
    const lod = clamp01(1.25 - dist / 85) * (s.isPlayer ? 1 : 0.72), go = clamp01((sp - 3) / 14), drifting = s.driftDir !== 0 && s.grounded;
    P.planeAt(s.x, s.y, s.z, s.nx, s.ny, s.nz); P.tint();
    // the spray flies along with the sled: where the ground rises ahead (a ramp), its slope counts, otherwise the ramp would cut the clouds off
    if (s.grounded && dist < 45 && sp > 4) {
      const t = 0.3, h = this.ground(s.x + s.vx * t, s.z + s.vz * t, s.y + 1.5), run = Math.hypot(s.vx, s.vz) || 1, dx = s.vx / run, dz = s.vz / run, rise = (h - s.y) / (run * t), more = rise - (P.pa * dx + P.pb * dz);
      if (more > 0.01 && rise < 0.9) { const a = P.pa + dx * more, b = P.pb + dz * more; P.plane(a, b, s.y - a * s.x - b * s.z); }
    }
    // sideways slip: snow is ploughed towards the side the sled slides to
    const slip = s.vx * lx + s.vz * lz, side = drifting ? s.driftDir : Math.abs(slip) > 1.2 ? Math.sign(slip) : 0;
    const surf = s.surface, snowy = surf === 'snow' || surf === 'powder';

    // --- grooves
    if (dist < 150) for (let k = 0; k < 2; k++) {
      const r = k ? s.runnerR : s.runnerL, id = i * 2 + k;
      if (s.grounded && !s.grind && (snowy || surf === 'ice') && sp > 0.5) {
        const pl = drifting ? 1 : clamp01(Math.abs(slip) / 6), w = (TRACK_HALF[s.sledId] ?? 0.12) * (1 + pl * 1.9) * (surf === 'powder' ? 1.35 : 1);
        const il = 1 / (sp || 1), sx = s.vz * il, sz = -s.vx * il, sn = Math.hypot(sx, sz) || 1;
        this.tracks.add(id, r.x, r.y, r.z, sx / sn, sz / sn, w, pl, surf === 'ice' ? 0.35 : surf === 'powder' ? 1 : 0.85, this.now, drifting ? 0.6 : 1.1);
      } else this.tracks.lift(id);
    }
    if (lod <= 0) return;

    // --- spray of the runners
    const ds = DRIFT_SNOW[drifting ? Math.max(0, Math.min(3, s.driftLevel)) : 0], lit = drifting && s.driftLevel > 0;
    if (s.grounded && !s.grind && go > 0) for (let k = 0; k < 2; k++) {
      const r = k ? s.runnerR : s.runnerL, sd = k ? -1 : 1, outer = side !== 0 && sd === side;
      const px = (): number => r.x - s.vx * dt * rnd(), wild = drifting ? (outer ? 1 : 0.35) : 0.25 + 0.5 * clamp01(Math.abs(slip) / 6) * (outer ? 1.4 : 0.6);
      const dirx = lx * sd, dirz = lz * sd, c = lod * go;
      const pc0 = P.pc;
      const emit = (p: Parameters<Particles['spawn']>[0], rate: number, keep: number, out0: number, out1: number, up0: number, up1: number): void => {
        const n = this.count(rate, dt); for (let j = 0; j < n; j++) {
          const u = rnd() * dt, v = rr(out0, out1) * (0.55 + 0.45 * s.speed01), kp = keep * rr(0.82, 1.1);
          // where will this puff be in a third of a second? If the ground is higher there (side of a ramp, a bank), its fade starts from that height
          if (p.soft && dist < 30) { const x = r.x + (s.vx * kp + dirx * v) * 0.33, z = r.z + (s.vz * kp + dirz * v) * 0.33, h = this.ground(x, z, r.y + 1.5), c1 = h - P.pa * x - P.pb * z; P.pc = c1 > pc0 && c1 < pc0 + 3 ? c1 : pc0; }
          P.spawn(p, r.x - s.vx * u + rs(0.07), r.y - s.vy * u + 0.06, r.z - s.vz * u + rs(0.07), s.vx * kp + dirx * v + rs(0.7), s.vy * kp + rr(up0, up1) * (0.5 + 0.5 * s.speed01), s.vz * kp + dirz * v + rs(0.7));
        }
        P.pc = pc0;
      }; void px;
      if (surf === 'powder') {
        P.tint(ds[0], ds[1], ds[2], 1, 1.15 * this.big, 1.1); emit(PRE.plume, (34 + 50 * wild) * c, 0.62, 1.5, 4.5 + 3 * wild, 1.8, 4 + 2.4 * wild); emit(PRE.grains, (30 + 50 * wild) * c, 0.6, 2, 6, 2.5, 6 + wild * 2);
        P.tint(1, 1, 1, 1, this.big); emit(PRE.mist, 14 * c, 0.4, 0.5, 2, 0.6, 1.8);
      } else if (surf === 'snow') {
        P.tint(ds[0], ds[1], ds[2], 0.55 + 0.45 * wild, (0.55 + (lit ? 0.22 : 0.34) * wild) * this.big);
        if (drifting && outer) { emit(PRE.plume, 40 * c, 0.56, 3.0, 7.0, 1.7, 4.4); emit(PRE.grains, 92 * c, 0.62, 3, 8, 2.8, 7.2); emit(PRE.lump, 14 * c, 0.6, 2, 6, 2, 5); }
        else { emit(PRE.spray, (92 + 70 * wild) * c, 0.62, 0.2, 1.5 + 2.6 * wild, 0.5, 1.7 + 2.2 * wild); emit(PRE.grains, (20 + 26 * wild) * c, 0.6, 1, 4, 1.4, 3.8 + 2 * wild); }
        P.tint(1, 1, 1, 1, this.big); emit(PRE.mist, (drifting ? 10 : 13) * c, 0.42, 0.3, drifting ? 2 : 1.1, 0.4, 1.3);
      } else if (surf === 'ice') {
        // hard ice gives no clouds: glassy splinters, a fine glittering dust that streaks backwards, and only a breath of haze
        P.tint(ds[0], ds[1], ds[2], 1, 0.85); emit(PRE.iceChip, (36 + 120 * wild) * c, 0.66, 0.8, 4 + 4 * wild, 1, 3.8); P.tint(ds[0], ds[1], 1.06 * ds[2], 0.8, 0.5); emit(PRE.iceDust, (54 + 110 * wild) * c, 0.72, 0.4, 2.6 + 3 * wild, 0.5, 2.2 + wild);
        P.tint(0.86 * ds[0], 0.97 * ds[1], 1.1 * ds[2], 0.6, 0.7); emit(PRE.mist, (3 + 7 * wild) * c, 0.5, 0.3, 1.6, 0.2, 0.7);
      } else if (surf === 'rock') {
        P.tint(); emit(PRE.grit, 44 * c, 0.55, 1, 4, 1, 4); emit(PRE.dust, 16 * c, 0.4, 0.5, 2, 0.4, 1.5); emit(PRE.spark, 70 * c, 0.6, 1, 5, 0.8, 4.5);
      } else if (surf === 'wood') {
        P.tint(1, 1, 1, 0.5, 0.45); emit(PRE.powder, 9 * c, 0.5, 0.6, 2, 0.4, 1.4); if (drifting) { P.tint(); emit(PRE.grit, 12 * c, 0.6, 1, 3, 1, 3); }
      } else if (surf === 'water') {
        P.tint(1, 1, 1, 1, this.big); emit(PRE.water, 44 * c, 0.6, 2, 5, 2, 5); emit(PRE.drops, 40 * c, 0.6, 2, 6, 2.5, 6);
      }
      P.tint();
    }

    // --- just off the ground: loose snow trickles off the runners and blows away behind the sled, then nothing more is left on them
    const loose = s.grounded ? 0 : 1 - smooth01((this.now - m[o + 12] - 0.12) / 0.42);
    if (loose > 0 && !s.grounded && !s.grind && go > 0 && surf !== 'water') for (let k = 0; k < 2; k++) {
      const r = k ? s.runnerR : s.runnerL, put = (p: Parameters<Particles['spawn']>[0], rate: number, keep: number, up: number): void => { const n = this.count(rate * lod * go * loose, dt); for (let j = 0; j < n; j++) { const u = rnd() * dt, w = rnd() * 1.3; P.spawn(p, r.x - s.vx * u - fx * w, r.y - s.vy * u + 0.03, r.z - s.vz * u - fz * w, s.vx * keep + rs(0.9), s.vy * keep + rs(up), s.vz * keep + rs(0.9)); } };
      const pc = P.pc; P.pc = -1e6; if (surf === 'ice') { P.tint(0.95, 1, 1.05, 0.9, 0.7); put(PRE.iceDust, 70, 0.74, 0.7); P.tint(); put(PRE.iceChip, 16, 0.8, 0.8); P.pc = pc; continue; }
      P.tint(1, 1, 1, 0.9, 0.75); put(PRE.spray, 46, 0.72, 0.6); P.tint(); put(PRE.grains, 34, 0.78, 0.8); P.tint(1, 1, 1, 0.8, 0.7); put(PRE.mist, 9, 0.6, 0.3); P.pc = pc;
      P.tint();
    }

    // --- braking: both feet plough a wave of snow ahead of the sled
    if (s.brake01 > 0.05 && s.grounded && !s.grind && go > 0) {
      const b = s.brake01 * lod * go;
      for (let k = -1; k <= 1; k += 2) {
        const x = s.x + fx * 0.75 + lx * 0.42 * k, z = s.z + fz * 0.75 + lz * 0.42 * k, y = s.y + 0.08;
        const push = (p: Parameters<Particles['spawn']>[0], rate: number, a: number, up: number): void => { const n = this.count(rate * b, dt); for (let j = 0; j < n; j++) { const v = rr(0.4, 1) * a; P.spawn(p, x + rs(0.1), y, z + rs(0.1), s.vx * rr(0.92, 1.12) + lx * k * v + rs(0.8), s.vy + rr(0.35, 1) * up, s.vz * rr(0.92, 1.12) + lz * k * v + rs(0.8)); } };
        if (surf === 'ice') { P.tint(); push(PRE.iceChip, 95, 3.4, 3.6); P.tint(0.95, 1, 1.05, 0.9, 0.7); push(PRE.iceDust, 170, 3.2, 2.8); }
        else { P.tint(1, 1, 1, 0.95, 1.0 * this.big); push(PRE.plume, 26, 3.2, 3.0); push(PRE.grains, 64, 4.4, 4.4); push(PRE.lump, 9, 3, 3.2); }
      }
      P.tint();
    }

    // --- grinding on a rail
    if (s.grind || surf === 'rail') for (let k = 0; k < 2; k++) {
      const r = k ? s.runnerR : s.runnerL, n = this.count(95 * lod * go, dt);
      for (let j = 0; j < n; j++) P.spawn(PRE.spark, r.x, r.y + 0.03, r.z, s.vx * rr(0.45, 0.8) + rs(3.5), s.vy * 0.6 + rr(0.2, 5), s.vz * rr(0.45, 0.8) + rs(3.5));
      if (rnd() < dt * 30) { P.tint(5, 2.6, 0.9, 1, 0.55); P.spawn(PRE.aura, r.x, r.y + 0.05, r.z, s.vx, s.vy, s.vz); P.tint(); }
    }

    // --- drift charge at the runners
    if (drifting) {
      const lv = Math.max(0, Math.min(3, s.driftLevel)), c = DRIFT[lv], pw = [0.35, 0.8, 1.05, 1.35][lv], fl = m[o + 8] > 0 ? 1.6 : 1;
      { const g = (lv ? 0.13 + 0.05 * lv : 0.04) * fl; this.pool(s.x - fx * 0.5, s.y, s.z - fz * 0.5, 1.15 + 0.25 * lv, fx, fz, 1.7 + 0.35 * lv, c[0] * g, c[1] * g, c[2] * g, i, s); }
      for (let k = 0; k < 2; k++) {
        const r = k ? s.runnerR : s.runnerL, sd = k ? -1 : 1, x = r.x - fx * 0.15, z = r.z - fz * 0.15;
        let n = this.count(34 * pw, dt);
        for (let j = 0; j < n; j++) { P.tint(c[0] * 0.30, c[1] * 0.30, c[2] * 0.30, fl, (0.62 + 0.36 * lv) * pw ** 0.3 * rr(0.8, 1.15)); P.spawn(PRE.aura, x, r.y + 0.12, z, s.vx, s.vy, s.vz); }
        if (lv > 0) { n = this.count((16 + 12 * lv) * lod, dt); for (let j = 0; j < n; j++) { P.tint(c[0] * 0.75 + 0.6, c[1] * 0.75 + 0.6, c[2] * 0.75 + 0.6, fl, 0.55 + 0.24 * lv); P.spawn(PRE.arc, x + rs(0.12), r.y + 0.16 + rnd() * 0.12 * lv, z + rs(0.12), s.vx, s.vy, s.vz); } }
        n = this.count((lv ? 46 + 34 * lv : 16) * lod, dt);
        for (let j = 0; j < n; j++) { const b = rnd() < 0.25 ? 1.6 : 0; P.tint(c[0] * 0.9 + b, c[1] * 0.9 + b, c[2] * 0.9 + b, 1, 0.8 + 0.28 * lv); const v = rr(1.5, 4.5 + lv); P.spawn(PRE.iceSpark, x, r.y + 0.05, z, s.vx * rr(0.62, 0.9) + (lx * sd * 0.7 + lx * side * 0.7) * v + rs(1), s.vy * 0.8 + rr(0.6, 3.2 + lv), s.vz * rr(0.62, 0.9) + (lz * sd * 0.7 + lz * side * 0.7) * v + rs(1)); }
      }
      P.tint();
    }

    // --- boost flames
    if ((s.boosters01 > 0 || s.boost01 > 0) && s.buried < 0.3) {
      const rocket = s.boosters01 > 0, k = rocket ? Math.min(1, s.boosters01 * 6) : Math.min(1, s.boost01 * 3.2), c = rocket ? BOOST_COL[0] : BOOST_COL[Math.max(0, Math.min(3, m[o + 7]))];
      const il = 1 / (sp || 1), bx = -s.vx * il * 0.5 - fx * 0.5, by = -s.vy * il * 0.9 + (s.grounded ? 0.13 : 0), bz = -s.vz * il * 0.5 - fz * 0.5, bl = 1 / (Math.hypot(bx, by, bz) || 1);
      { const gy = s.grounded ? s.y : this.ground(s.x, s.z, s.y), up = s.y - gy; if (up < 3) { const g = (rocket ? 0.17 : 0.15) * k * (1 - up / 3); this.pool(s.x - fx * 1.7, gy, s.z - fz * 1.7, 1.75 + up * 0.5, fx, fz, 2.9 + up * 0.5, c[0] * g, c[1] * g, c[2] * g, i + 0.5, s); } }
      for (let q = -1; q <= 1; q += 2) {
        const w = rocket ? 0.52 : 0.30, back = rocket ? 0.95 : 0.85, x = s.x - fx * back + lx * w * q, y = s.y + (rocket ? 0.52 : 0.30), z = s.z - fz * back + lz * w * q, f = rr(0.86, 1.12) * k;
        this.jets.add(x, y, z, bx * bl, by * bl, bz * bl, (rocket ? 3.1 : 2.7) * f, rocket ? 0.40 : 0.36, c[0] * 0.75 * k, c[1] * 0.75 * k, c[2] * 0.75 * k, rocket, i + q * 0.37);
        let n = this.count(70 * lod * k, dt);
        for (let j = 0; j < n; j++) { const t = rr(0.2, rocket ? 1.9 : 1.5), kp = rr(0.72, 0.9); if (rocket) P.tint(1, 1, 1, 1, 1.0); else P.tint(c[0] * 0.8, c[1] * 0.8, c[2] * 0.8, 1, 0.75); P.spawn(rocket ? PRE.flame : PRE.flameTint, x + bx * bl * t, y + by * bl * t, z + bz * bl * t, s.vx * kp + rs(0.6), s.vy * kp + rs(0.6), s.vz * kp + rs(0.6)); }
        P.tint(c[0] * 0.24 * k, c[1] * 0.24 * k, c[2] * 0.24 * k, 1, rocket ? 1.6 : 1.35); if (rnd() < dt * 40) P.spawn(PRE.aura, x, y, z, s.vx, s.vy, s.vz);
        P.tint(); if (rocket) { n = this.count(26 * lod, dt); for (let j = 0; j < n; j++) P.spawn(PRE.smokeTrail, x + bx * bl * 1.9, y + by * bl * 1.9, z + bz * bl * 1.9, s.vx * 0.25 + rs(1), s.vy * 0.25 + rr(0, 1), s.vz * 0.25 + rs(1)); }
        n = this.count((rocket ? 40 : 22) * lod * k, dt); for (let j = 0; j < n; j++) { P.tint(c[0] / 11, c[1] / 5.2, c[2] / 1.6); P.spawn(PRE.spark, x, y, z, s.vx * 0.5 + rs(2), s.vy * 0.5 + rs(1.6), s.vz * 0.5 + rs(2)); }
      }
      P.tint();
    }

    // --- after a hit: thin smoke from the fur
    if (s.singed > 0.02) { const n = this.count(17 * s.singed * lod, dt); P.tint(1, 1, 1, 0.5 + 0.5 * s.singed); for (let j = 0; j < n; j++) P.spawn(PRE.smokeThin, s.x + rs(0.2), s.y + rr(0.7, 1.15), s.z + rs(0.2), s.vx * 0.72 + rs(0.4), s.vy * 0.72 + rr(0.4, 1.4), s.vz * 0.72 + rs(0.4)); P.tint(); }
    // --- inside the avalanche
    if (s.isPlayer) P.veil.value = s.buried;
    if (s.buried > 0.02) { const n = this.count(20 * s.buried * lod, dt); P.tint(1, 1, 1, 0.8, 0.9); for (let j = 0; j < n; j++) { const e = rnd() < 0.5 ? -rr(0.9, 2.2) : rr(0.9, 2.2); P.spawn(PRE.burst, s.x + lx * e + fx * rs(1.4), s.y + rr(0, 1.0), s.z + lz * e + fz * rs(1.4), s.vx * 0.9 + rs(3), s.vy * 0.9 + rr(0, 4), s.vz * 0.9 + rs(3)); } P.tint(); }
  }

  /** level 0 = item boost (warm gold), 1..3 drift colours */
  boostBurst(i: number, level: number): void {
    const o = i * SF, m = this.sl; if (i < 0 || i >= SLEDS) return; level = Math.max(0, Math.min(3, level)); m[o + 7] = level; if (this.now - m[o + 11] > 0.5) return;
    const c = BOOST_COL[level], P = this.particles, fx = Math.sin(m[o + 9]), fz = Math.cos(m[o + 9]), x = m[o] - fx * 1.0, y = m[o + 1] + 0.4, z = m[o + 2] - fz * 1.0, vx = m[o + 3], vy = m[o + 4], vz = m[o + 5], k = 0.8 + level * 0.16;
    P.tint(c[0] * 0.55, c[1] * 0.55, c[2] * 0.55, 1, 1.5 * k); P.spawn(PRE.glow, x, y, z, vx, vy, vz);
    P.tint(c[0] * 0.8, c[1] * 0.8, c[2] * 0.8, 1, 1.3 * k); let n = this.many(12); for (let j = 0; j < n; j++) P.spawn(PRE.flameTint, x + rs(0.4), y + rs(0.2), z + rs(0.4), vx * rr(0.6, 0.85) + rs(3), vy * 0.8 + rs(2), vz * rr(0.6, 0.85) + rs(3));
    P.tint(c[0] + 1, c[1] + 1, c[2] + 1, 1, 1.5); n = this.many(22 + 8 * level); for (let j = 0; j < n; j++) { const a = rnd() * 6.28, v = rr(2, 7); P.spawn(PRE.iceSpark, x, y, z, vx * 0.75 + fz * Math.cos(a) * v, vy * 0.75 + Math.sin(a) * v, vz * 0.75 - fx * Math.cos(a) * v); }
    P.tint(); P.planeAt(x, m[o + 1], z, 0, 1, 0); this.ring(PRE.powder, 9, x, m[o + 1], z, 0.3, 2, 5, 0.6, 2.4, vx * 0.6, vy * 0.6, vz * 0.6);
  }
  driftLevelUp(i: number, level: number): void {
    const o = i * SF, m = this.sl; if (i < 0 || i >= SLEDS || this.now - m[o + 11] > 0.5) return; level = Math.max(1, Math.min(3, level)); m[o + 8] = 0.16;
    const c = DRIFT[level], P = this.particles, fx = Math.sin(m[o + 9]), fz = Math.cos(m[o + 9]), y = m[o + 1] + 0.18, vx = m[o + 3], vy = m[o + 4], vz = m[o + 5];
    P.planeAt(m[o], m[o + 1], m[o + 2], 0, 1, 0);
    for (let q = -1; q <= 1; q += 2) {
      const x = m[o] - fx * 0.5 + fz * 0.42 * q, z = m[o + 2] - fz * 0.5 - fx * 0.42 * q;
      P.tint(c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, 1, 0.9 + level * 0.16); P.spawn(PRE.glow, x, y, z, vx, vy, vz);
      P.tint(c[0] + 0.8, c[1] + 0.8, c[2] + 0.8, 1, 1.2 + level * 0.2); const n = this.many(10 + 7 * level); for (let j = 0; j < n; j++) { const a = rnd() * 6.28, v = rr(2, 5.5); P.spawn(PRE.iceSpark, x, y, z, vx * 0.88 + Math.cos(a) * v, vy * 0.9 + rr(1, 5.5), vz * 0.88 + Math.sin(a) * v); }
    }
    P.tint();
  }

  // ------------------------------------------------------------------ explosions
  /** size = blast radius of the simulation (7 rocket, 9 grenade) */
  explosion(x: number, y: number, z: number, size: number, onGround: boolean, ice = false): void {
    const P = this.particles, k = size / (onGround ? 6.9 : 8), c = this.c0; this.carry(x, y, z, 0.3, c); const gy = this.planeFrom(x, y, z), has = gy > -1e5; if (has && onGround) y = Math.max(y, gy + 0.6);
    // white-hot flash
    P.tint(16, 12, 7.5, 1, size * 0.62); P.spawn(PRE.glow, x, y + 0.5 * k, z, 0, 0, 0); P.tint(10, 7, 4, 1, size * 0.8); P.spawn(PRE.flare, x, y + 0.5 * k, z, 0, 0, 0);
    P.tint(6, 3.2, 1.2, 0.8, size * 1.15); P.spawn(PRE.streak, x, y + 0.6 * k, z, 0, 0, 0);
    P.tint(4.2, 2.1, 0.75, 1, size * 0.44); P.spawn(PRE.core, x, y + 1.3 * k, z, c.x, 2.4, c.z);
    this.lightUp(x, y + 1.6 * k, z, 1, 0.56, 0.22, 620 * k * k, 0.75);
    // rolling fire: one big ball in the middle, smaller ones thrown out around it
    P.tint(1, 1, 1, 1, k * 0.98, 1, 1.4); P.spawn(PRE.fireball, x, y + 1.3 * k, z, c.x, 1.4, c.z);
    const n = this.q === 0 ? 4 : this.q === 1 ? 5 : 7; const a0 = rnd() * 6.28;
    // big slow ones that merge with it, small fast ones that tear off, and dark smoke in between: no separate balls
    for (let i = 0; i < n; i++) {
      const fast = i % 3 === 2, a = a0 + i / n * 6.2832 + rs(0.45), e = rr(0.05, 0.95), v = (fast ? rr(14, 21) : rr(5, 11)) * k, ca = Math.cos(a) * (1 - e * 0.35), sa = Math.sin(a) * (1 - e * 0.35), w = fast ? rr(0.42, 0.62) : rr(0.85, 1.28);
      P.tint(1, 1, 1, 1, k * w, fast ? rr(0.38, 0.55) : rr(0.8, 1.15), rr(1.1, 1.6)); P.spawn(PRE.fireRoll, x + ca * 0.8 * k, y + (0.5 + e * 1.1) * k, z + sa * 0.8 * k, c.x + ca * v, e * v * 0.75 + 1, c.z + sa * v);
      if (fast) for (let q = 1; q < 5; q++) { P.tint(0.34, 0.32, 0.32, 0.8, k * (1.5 - q * 0.16), rr(0.8, 1.1)); P.spawn(PRE.smokeTrail, x + ca * k * (0.4 + q * 0.42), y + (0.6 + e * (0.6 + q * 0.42)) * k, z + sa * k * (0.4 + q * 0.42), c.x + ca * v * 0.17 * q, e * v * 0.17 * q + 1, c.z + sa * v * 0.17 * q); }
    }
    // the first instant: long white-hot rays, dark smoke already pushed out between the flames
    P.tint(2.4, 2.2, 1.9, 1, 2.6 * k); this.ball(PRE.bigSpark, 30, x, y + 0.9 * k, z, 1.2 * k, 26 * k, 48 * k, 7, c.x, 0, c.z);
    P.tint(1, 1, 1, 0.95, k * 0.95, 0.7); this.ball(PRE.smokeCol, 7, x, y + 2.0 * k, z, 1.6 * k, 1.5 * k, 4 * k, 2.8, c.x, 0, c.z);
    P.tint(1, 1, 1, 1, k);
    this.ball(PRE.bigSpark, 46, x, y + 0.6 * k, z, 0.5, 8 * k, 24 * k, 6, c.x, 0, c.z); this.ball(PRE.ember, 16, x, y + 1.6 * k, z, 1.6 * k, 1, 5, 2.5, c.x, 0, c.z);
    this.debris(CHUNK.stone, 14, x, y + 0.3, z, 0.7 * k, 4 * k, 12 * k, 6, 15, 0.06, 0.24, 2.2, [0.075, 0.066, 0.06], 0.45, c.x, c.z);
    this.emitter(E_COLUMN, 1.0, x, y + 0.7 * k, z, c.x * 0.5, 0, c.z * 0.5, k);
    // burning pieces that pull smoke arcs through the air
    const m = [2, 4, 6][this.q], b0 = rnd() * 6.28; for (let i = 0; i < m; i++) { const a = b0 + i / m * 6.2832 + rs(0.4), v = rr(6, 11) * k; this.emitter(E_TRAIL, rr(0.7, 1.15), x, y + 0.6, z, Math.cos(a) * v, rr(9, 15) * Math.sqrt(k), Math.sin(a) * v, k * rr(0.7, 1.1)); }
    if (onGround && has) {
      // fire that rolls out flat over the snow: it ties the ball to the ground
      for (let i = 0, f = this.q ? 6 : 4; i < f; i++) { const a = a0 + 0.4 + i / f * 6.2832 + rs(0.35), ca = Math.cos(a), sa = Math.sin(a), v = (i % 2 ? rr(6, 10) : rr(12, 18)) * k; P.tint(1, 1, 1, 1, k * (i % 2 ? rr(0.7, 0.95) : rr(0.42, 0.6)), rr(1, 1.25), 1.3); P.spawn(PRE.fireRoll, x + ca * k, gy + 0.55 * k + (P.pa * ca + P.pb * sa) * k, z + sa * k, ca * v + c.x, (P.pa * ca + P.pb * sa) * v, sa * v + c.z); }
      P.tint(0.86, 0.80, 0.76, 0.75, 0.95 * k); this.ring(PRE.burst, 15, x, gy, z, 1.6 * k, 13 * k, 19 * k, 0.4, 1.8, c.x, 0, c.z);
      P.tint(1, 1, 1, 1, 1.25 * k); this.ring(PRE.dust, 14, x, gy, z, 1.2 * k, 5 * k, 10 * k, 1, 4, c.x, 0, c.z);
      P.tint(0.46, 0.42, 0.40, 1, 0.95 * k); this.ring(PRE.burst, 9, x, gy, z, 0.5 * k, 3, 7 * k, 5, 11, c.x, 0, c.z); P.tint(1, 1, 1, 1, 1.5 * k); this.ring(PRE.grains, 18, x, gy, z, 0.8 * k, 5 * k, 11 * k, 7, 14, c.x, 0, c.z);
      P.tint(); this.debris(CHUNK.snow, 12, x, gy + 0.3, z, 0.9 * k, 4 * k, 10 * k, 6, 13, 0.08, 0.26, 2.0, [0.86, 0.9, 0.97], 0, c.x, c.z);
      // snow keeps a crater, hard ice only a thin film of soot and a star of cracks
      if (ice) { this.decals.add(MARK.soot, x + c.x * 0.12, gy, z + c.z * 0.12, 4.4 * k, 60, 0.72, 1, 1, 1, this.now); this.decals.add(MARK.crack, x + c.x * 0.12, gy, z + c.z * 0.12, 3.6 * k, 60, 0.9, 1, 1, 1, this.now); P.tint(1, 1, 1, 0.9, 1.1); this.ring(PRE.iceChip, 30, x, gy, z, 0.8 * k, 5 * k, 14 * k, 5, 12, c.x, 0, c.z); P.tint(); }
      else this.decals.add(MARK.crater, x + c.x * 0.12, gy, z + c.z * 0.12, 5.0 * k, 60, 1, 1, 1, 1, this.now);
      this.decals.add(MARK.ring, x, gy, z, 9.5 * k, 0.62, 1.1, 0.95, 0.97, 1, this.now); this.decals.add(MARK.glow, x, gy, z, 12 * k, 1.1, ice ? 0.45 : 1, 6.4, 2.7, 0.75, this.now);
    }
    P.tint();
  }

  /** Rocket motor in flight. id = rocket uid, dir = flight direction (unit). */
  rocketTrail(id: number, x: number, y: number, z: number, dx: number, dy: number, dz: number, dt: number): void {
    const r = this.rk, P = this.particles; let o = -1, old = 0; for (let k = 0; k < 80; k += 5) { if (r[k] === id) { o = k; break; } if (r[k + 4] < r[old + 4]) old = k; }
    if (o < 0 || this.now - r[o + 4] > 0.5) { if (o < 0) o = old; r[o] = id; r[o + 1] = x; r[o + 2] = y; r[o + 3] = z; }
    const ax = r[o + 1], ay = r[o + 2], az = r[o + 3], d = Math.hypot(x - ax, y - ay, z - az), v = dt > 0 ? Math.min(d / dt, 130) : 0; r[o + 4] = this.now;
    const step = [1.7, 1.15, 0.8][this.q]; let n = Math.min(12, Math.floor(d / step));
    if (n > 0) { this.planeFrom(x, y, z); for (let k = 1; k <= n; k++) { const t = k * step / d, bx = ax + (x - ax) * t - dx * 0.9, by = ay + (y - ay) * t - dy * 0.9, bz = az + (z - az) * t - dz * 0.9; const g = rr(1.15, 1.5); P.tint(g, g * 0.99, g * 0.97, 0.8, this.big); P.spawn(PRE.smokeTrail, bx + rs(0.08), by + rs(0.08), bz + rs(0.08), dx * v * 0.10 + rs(1.4), dy * v * 0.1 + rs(1.4), dz * v * 0.10 + rs(1.4)); } const t = n * step / d; r[o + 1] = ax + (x - ax) * t; r[o + 2] = ay + (y - ay) * t; r[o + 3] = az + (z - az) * t; }
    P.tint(1, 1, 1, 1, 0.8, 1, 1.2); n = this.count(60, dt); for (let k = 0; k < n; k++) { const t = rr(0.5, 1.6); P.spawn(PRE.flame, x - dx * t, y - dy * t, z - dz * t, dx * v * 0.75, dy * v * 0.75, dz * v * 0.75); }
    P.tint(); n = this.count(50, dt); for (let k = 0; k < n; k++) P.spawn(PRE.spark, x - dx * 0.6, y - dy * 0.6, z - dz * 0.6, dx * v * 0.35 + rs(3), dy * v * 0.35 + rs(3), dz * v * 0.35 + rs(3));
    P.tint(2.6, 1.25, 0.4, 1, 1.5); P.spawn(PRE.aura, x - dx * 0.6, y - dy * 0.6, z - dz * 0.6, dx * v, dy * v, dz * v); P.tint();
    this.jets.add(x - dx * 0.45, y - dy * 0.45, z - dz * 0.45, -dx, -dy, -dz, 2.6 * rr(0.88, 1.12), 0.30, 6.5, 3.0, 0.7, true, (id % 97) * 0.31);
    { const h = this.ground(x, z, y), up = y - h; if (up > -1 && up < 4) { const g = 1 - Math.max(0, up) / 4, fl = Math.hypot(dx, dz) || 1; this.pool(x - dx, h, z - dz, 1.5 + up * 0.5, dx / fl, dz / fl, 2.4 + up * 0.4, 1.3 * g, 0.6 * g, 0.16 * g, id % 97); } }
  }
  private readonly fuse = new Map<number, [number, number, number, number]>();
  grenadeFuse(id: number, x: number, y: number, z: number, dt: number): void {
    const P = this.particles; P.plane(0, 0, -1e6); let n = this.count(46, dt); for (let k = 0; k < n; k++) P.spawn(PRE.spark, x, y + 0.14, z, rs(2.4), rr(0.5, 3.4), rs(2.4));
    // a thread of smoke: laid along its whole way, so that it never falls apart into single puffs
    let f = this.fuse.get(id); if (!f || this.now - f[3] > 0.5) { if (this.fuse.size > 24) this.fuse.clear(); this.fuse.set(id, f = [x, y, z, 0]); } const d = Math.hypot(x - f[0], y - f[1], z - f[2]), step = [0.7, 0.45, 0.3][this.q]; f[3] = this.now;
    n = d > 0.25 ? Math.min(16, Math.ceil(d / step)) : this.count(16, dt); for (let k = 0; k < n; k++) { const t = d > 0.25 ? (k + rnd()) / n : 1; P.tint(1.9, 1.9, 1.95, 0.75, rr(0.7, 1.1)); P.spawn(PRE.smokeThin, f[0] + (x - f[0]) * t, f[1] + (y - f[1]) * t + 0.15, f[2] + (z - f[2]) * t, rs(0.3), rr(0.3, 0.9), rs(0.3)); } P.tint(); f[0] = x; f[1] = y; f[2] = z; if (rnd() < dt * 30) { P.tint(3.2, 1.5, 0.5, 1, 0.34); P.spawn(PRE.aura, x, y + 0.14, z, 0, 0, 0); P.tint(); }
  }
  muzzle(x: number, y: number, z: number, dx: number, dy: number, dz: number): void {
    const P = this.particles, c = this.c0; this.carry(x, y, z, 0.9, c); this.planeFrom(x, y, z);
    P.spawn(PRE.muzzle, x + dx * 0.9, y + dy * 0.9, z + dz * 0.9, c.x, c.y, c.z); P.tint(6, 3.4, 1.3, 1, 1.7); P.spawn(PRE.glow, x + dx * 0.6, y, z + dz * 0.6, c.x, c.y, c.z); P.tint();
    // back-blast of the launcher
    // one long torn tongue on each side of the rider: thin and quick at its root, wide and slow at its end, the puffs always overlap
    { const n = this.many(26) + 6; for (let k = 0; k < n; k++) { const u = (k + rnd()) / n, a = k % 2 ? 1 : -1, v = 2 + 15 * u, g = rr(1.45, 1.75); P.tint(g, g, g, 0.30 - 0.14 * u, 0.42 + 0.85 * u, 0.42 + 0.2 * rnd()); P.spawn(PRE.smokeTrail, x - dx * (1.2 + 1.4 * u) + dz * a * (0.45 + 0.3 * u), y - 0.4 - 0.2 * u, z - dz * (1.2 + 1.4 * u) - dx * a * (0.45 + 0.3 * u), c.x * 0.55 - dx * v + dz * a * (1 + 4 * u) + rs(0.7), c.y * 0.6 + rs(0.6), c.z * 0.55 - dz * v - dx * a * (1 + 4 * u) + rs(0.7)); } }
    // and a thin wisp from the mouth of the tube: many small puffs on one line, never four balls
    { const n = this.many(14) + 4; for (let k = 0; k < n; k++) { const u = (k + rnd()) / n, g = rr(1.4, 1.6), w = 0.62 + 0.55 * u; P.tint(g * 0.42, g * 0.42, g * 0.43, 1.1, 0.42 + 0.3 * u, 0.42 + 0.2 * rnd()); P.spawn(PRE.mist, x + dx * (0.8 + 1.6 * u), y + 0.15 + 0.15 * u, z + dz * (0.8 + 1.6 * u), c.x * w + dx * 5 * u + rs(0.4), c.y * w + 1.2 * u + rs(0.3), c.z * w + dz * 5 * u + rs(0.4)); } }
    P.tint();
    for (let k = this.many(16); k > 0; k--) P.spawn(PRE.spark, x - dx * 0.7, y, z - dz * 0.7, c.x * 0.8 - dx * rr(2, 12) + rs(3), rs(3), c.z * 0.8 - dz * rr(2, 12) + rs(3)); this.lightUp(x, y + 0.5, z, 1, 0.6, 0.25, 90, 0.16);
  }
  /** Light of a burning thing for this frame only (torches, launcher flame). */
  fireGlow(x: number, y: number, z: number, radius: number, strength: number, r = 1, g = 0.5, b = 0.18): void { const P = this.particles; P.tint(r * 3 * strength, g * 3 * strength, b * 3 * strength, 1, radius); P.spawn(PRE.aura, x, y, z, 0, 0, 0); P.tint(); }

  // ------------------------------------------------------------------ contacts
  landing(x: number, y: number, z: number, strength: number, surface: SurfaceId): void {
    const P = this.particles, c = this.c0, k = 0.45 + 0.75 * clamp01(strength); this.carry(x, y, z, 0.66, c); this.planeFrom(x, y, z); const b = surface === 'powder' ? 1.35 : 1;
    if (surface === 'snow' || surface === 'powder') {
      P.tint(1, 1, 1, 0.8, 0.40 * k * b * this.big); this.ring(PRE.burst, 14 * k * b, x, y, z, 0.6, 2.5 * k, 7 * k, 0.6, 2.4 * k, c.x, c.y, c.z); P.tint(1, 1, 1, 0.9, 0.78 * k * b * this.big); this.ring(PRE.plume, 26 * k * b, x, y, z, 0.5, 3 * k, 10 * k, 1.2, 4.6 * k, c.x, c.y, c.z); P.tint(1, 1, 1, 1, 0.95 * k); this.ring(PRE.grains, 18 * k, x, y, z, 0.6, 3 * k, 8 * k, 2, 6.5 * k, c.x, c.y, c.z); P.tint(); this.ring(PRE.lump, 8 * k, x, y, z, 0.6, 2, 6, 2, 5, c.x, c.y, c.z);
      if (strength > 0.5) this.decals.add(MARK.ring, x + c.x * 0.1, y, z + c.z * 0.1, 3.4 * k, 0.4, 0.8, 0.95, 0.97, 1, this.now);
    } else if (surface === 'ice') { P.tint(); this.ring(PRE.iceChip, 26 * k, x, y, z, 0.5, 2, 7 * k, 1.5, 5 * k, c.x, c.y, c.z); P.tint(1, 1, 1, 0.9, 0.7); this.ring(PRE.iceDust, 40 * k, x, y, z, 0.5, 3, 8 * k, 0.6, 3, c.x, c.y, c.z); this.decals.add(MARK.crack, x, y, z, 1.4 * k, 6, 0.8, 1, 1, 1, this.now); }
    else if (surface === 'water') this.splash(x, y, z);
    else { P.tint(); this.ring(PRE.spark, 22 * k, x, y, z, 0.5, 2, 7, 1, 5, c.x, c.y, c.z); this.ring(PRE.dust, 7 * k, x, y, z, 0.5, 2, 4, 0.4, 1.6, c.x, c.y, c.z); this.ring(PRE.grit, 9 * k, x, y, z, 0.5, 2, 6, 1, 4, c.x, c.y, c.z); }
    P.tint();
  }
  /** Two sleds knock into each other. strength 0..1 */
  bump(x: number, y: number, z: number, strength: number): void {
    const P = this.particles, c = this.c0, k = 0.5 + 0.7 * clamp01(strength); this.carry(x, y, z, 0.85, c); P.plane(0, 0, -1e6);
    P.tint(5 * k, 3.4 * k, 1.7 * k, 1, 0.75 * k); P.spawn(PRE.glow, x, y + 0.4, z, c.x, c.y, c.z); P.tint(3, 2.2, 1.3, 1, 0.9 * k); P.spawn(PRE.flare, x, y + 0.4, z, c.x, c.y, c.z);
    P.tint(1, 1, 1, 1, 1.3); this.ball(PRE.spark, 26 * k, x, y + 0.4, z, 0.1, 2, 8 * k, 1.5, c.x, c.y, c.z); P.tint(1, 1, 1, 0.9, 0.75 * k); this.ball(PRE.iceDust, 26 * k, x, y + 0.2, z, 0.3, 1.5, 5 * k, 1.8, c.x, c.y, c.z); P.tint(1, 1, 1, 1, 0.8 * k); this.ball(PRE.grains, 8 * k, x, y + 0.2, z, 0.3, 1.5, 5, 2, c.x, c.y, c.z); P.tint();
  }
  /** surf: 'rock' | 'ice' | 'wood' | 'bank' | 'snow' ... strength 0..1 */
  wallHit(x: number, y: number, z: number, strength: number, surf: string): void {
    const P = this.particles, c = this.c0, k = 0.4 + 0.8 * clamp01(strength); this.carry(x, y, z, 0.7, c); this.planeFrom(x, y, z); P.tint();
    if (surf.includes('ice') || surf === 'cave') { this.ball(PRE.iceChip, 20 * k, x, y + 0.5, z, 0.3, 2, 6 * k, 2.5, c.x, c.y, c.z); if (strength > 0.4) this.debris(CHUNK.ice, 5 * k, x, y + 0.4, z, 0.3, 1, 5, 2, 6, 0.04, 0.12, 1.2, [0.42, 0.68, 0.9], 0, c.x, c.z); }
    else if (surf.includes('rock') || surf.includes('cliff')) { this.ball(PRE.spark, 20 * k, x, y + 0.4, z, 0.2, 2, 7, 1.5, c.x, c.y, c.z); this.ball(PRE.grit, 10 * k, x, y + 0.4, z, 0.3, 2, 5, 2, c.x, c.y, c.z); P.tint(1, 1, 1, 1, 0.7); this.ball(PRE.dust, 4 * k, x, y + 0.4, z, 0.3, 1, 3, 1, c.x, c.y, c.z); }
    else if (surf.includes('wood') || surf.includes('fence') || surf.includes('tree')) { this.debris(CHUNK.wood, 7 * k, x, y + 0.5, z, 0.3, 1, 5, 2, 6, 0.05, 0.16, 1.4, [0.30, 0.17, 0.08], 0, c.x, c.z, [0.6, 2.2, 0.3]); }
    else if (surf === 'hay') { this.debris(CHUNK.wood, 22 * k, x, y + 0.5, z, 0.5, 1, 6, 2, 6, 0.02, 0.05, 1.6, [0.62, 0.42, 0.13], 0, c.x, c.z, [0.35, 5.0, 0.35]); P.tint(0.95, 0.74, 0.40, 0.75, 0.8 * k); this.ball(PRE.haze, 5, x, y + 0.6, z, 0.5, 1, 3, 1, c.x, c.y, c.z); }
    // ice gives chips and glittering dust; only real snow gives clouds
    if (surf.includes('ice') || surf === 'cave') { P.tint(1, 1, 1, 0.9, 0.7); this.ball(PRE.iceDust, 70 * k, x, y + 0.4, z, 0.5, 2, 8 * k, 2.4, c.x, c.y, c.z); }
    else { P.tint(1, 1, 1, 0.8, 0.8 * k); this.ball(PRE.plume, 24 * k, x, y + 0.4, z, 0.5, 1.5, 8 * k, 2.2, c.x * 0.8, c.y * 0.8, c.z * 0.8); P.tint(1, 1, 1, 0.7, 0.4 * k); this.ball(PRE.burst, 5 * k, x, y + 0.3, z, 0.6, 1, 6 * k, 1.2, c.x * 0.6, c.y * 0.6, c.z * 0.6); }
    P.tint(1, 1, 1, 1, 0.8 * k); this.ball(PRE.grains, 10 * k, x, y + 0.6, z, 0.4, 2, 6, 2.5, c.x, c.y, c.z); P.tint();
  }

  // ------------------------------------------------------------------ items and events
  crateBreak(x: number, y: number, z: number): void {
    const P = this.particles, c = this.c0; this.carry(x, y, z, 0.62, c); this.planeFrom(x, y, z);
    P.tint(1.6, 3.4, 5.0, 1, 1.5); P.spawn(PRE.glow, x, y, z, c.x, c.y, c.z); P.tint();
    this.debris(CHUNK.ice, 24, x, y - 0.3, z, 0.55, 2, 7, 1.5, 7, 0.04, 0.13, 0.9, [0.40, 0.70, 0.95], 0, c.x, c.z); this.ball(PRE.iceChip, 16, x, y, z, 0.5, 2, 7, 2, c.x, c.y, c.z); this.ball(PRE.twinkle, 14, x, y, z, 0.7, 1, 5, 1.5, c.x, c.y, c.z);
    P.tint(0.92, 0.98, 1.05, 0.7, 0.75); this.ball(PRE.haze, 4, x, y, z, 0.4, 0.5, 2, 0.4, c.x, c.y, c.z); P.tint(1, 1, 1, 0.9, 0.8); this.ball(PRE.grains, 10, x, y, z, 0.5, 2, 6, 1.5, c.x, c.y, c.z); P.tint();
  }
  splash(x: number, y: number, z: number): void {
    const P = this.particles, c = this.c0; this.carry(x, y, z, 0.6, c); this.planeFrom(x, y, z); P.tint(1, 1, 1, 1, 1.2); this.ring(PRE.water, 16, x, y, z, 0.6, 2, 5.5, 4, 9, c.x, 0, c.z); P.tint(1, 1, 1, 1, 1.4); this.ring(PRE.drops, 22, x, y, z, 0.5, 2, 7, 4, 10, c.x, 0, c.z);
    P.tint(); this.ring(PRE.steam, 8, x, y, z, 0.6, 1, 3, 1, 3, c.x * 0.8, 0, c.z * 0.8); this.decals.add(MARK.ring, x, y, z, 3.2, 0.45, 0.8, 0.8, 0.95, 1.05, this.now);
  }
  shieldBlock(x: number, y: number, z: number): void {
    const P = this.particles, c = this.c0; this.carry(x, y, z, 0.95, c); this.planeFrom(x, y, z); y += 0.7;
    P.tint(8, 5.4, 0.9, 1, 1.9); P.spawn(PRE.glow, x, y, z, c.x, c.y, c.z); P.tint(6.5, 4.0, 0.6, 1, 1.15); P.spawn(PRE.ringGlow, x, y, z, c.x, c.y, c.z); P.tint(5, 3.4, 0.7, 0.8, 0.8); P.spawn(PRE.ringGlow, x, y, z, c.x, c.y, c.z);
    P.tint(1.5, 1.05, 0.12, 1, 0.9); this.ball(PRE.drops, 16, x, y, z, 0.4, 3, 8, 2, c.x, c.y, c.z); P.tint(3.2, 1.6, 0.2, 1, 1.2); this.ball(PRE.twinkle, 16, x, y, z, 0.8, 2, 6, 1, c.x, c.y, c.z); P.tint();
  }
  yetiStomp(x: number, y: number, z: number): void {
    const P = this.particles, g = this.planeFrom(x, y, z), h = g > -1e5 ? g : y; P.tint(1, 1, 1, 0.95, 1.15 * this.big); this.ring(PRE.burst, 22, x, h, z, 0.9, 6, 12, 1, 4); P.tint(1, 1, 1, 1, 1.7); this.ring(PRE.grains, 18, x, h, z, 0.8, 4, 9, 4, 9); P.tint();
    this.debris(CHUNK.snow, 16, x, h + 0.2, z, 1, 3, 8, 4, 9, 0.08, 0.3, 1.6, [0.88, 0.92, 0.98]); this.decals.add(MARK.ring, x, h, z, 8, 0.6, 1.2, 0.95, 0.97, 1, this.now);
  }
  /** A big slab of snow hits the road. r = radius of the pile */
  snowSlab(x: number, y: number, z: number, r: number): void {
    const P = this.particles, g = this.planeFrom(x, y, z), h = g > -1e5 ? g : y, k = r / 3; P.tint(1, 1, 1, 1.5, 0.75 * k); this.ring(PRE.roll, 26, x, h + 0.4, z, r * 0.6, 4 * k, 9 * k, 1.5, 4.5); P.tint(1, 1, 1, 1, 0.8 * k); this.ball(PRE.plume, 34, x, h + 0.6, z, r * 0.7, 3, 11, 5);
    P.tint(1, 1, 1, 1, 1.5 * k); this.ring(PRE.burst, 20, x, h, z, r * 0.8, 6, 13, 1, 5); this.ring(PRE.grains, 26, x, h + 0.5, z, r * 0.7, 4, 11, 4, 11); P.tint();
    this.debris(CHUNK.snow, 34, x, h + 0.6, z, r * 0.7, 3, 10, 3, 10, 0.12, 0.55, 2.6, [0.88, 0.92, 0.98]); this.decals.add(MARK.ring, x, h, z, r * 3.6, 0.8, 1.3, 0.95, 0.97, 1, this.now);
  }
  /** The piste machine at work: snow rolling off the blade, powder behind the tiller, exhaust, the turning beacon. */
  groomer(x: number, y: number, z: number, yaw: number, work: number, dt: number): void {
    const P = this.particles, fx = Math.sin(yaw), fz = Math.cos(yaw), v = 5.5 * work, a = this.now * 5.2, on = Math.max(0, Math.cos(a)); this.planeFrom(x, y, z);
    if (work > 0.05) {
      P.tint(1, 1, 1, 0.5, 0.62 * this.big); for (let n = this.count(30 * work, dt); n > 0; n--) { const d = rs(2.4), e = 0.5 + 0.5 * Math.abs(d) / 2.4; P.spawn(n % 3 ? PRE.plume : PRE.burst, x + fx * 4.3 - fz * d, y + rr(0.15, 0.5), z + fz * 4.3 + fx * d, fx * rr(0.9, 1.5) * v - fz * d * e, rr(0.3, 1.5), fz * rr(0.9, 1.5) * v + fx * d * e); }
      P.tint(1, 1, 1, 0.5, 1.5 * this.big); for (let n = this.count(16 * work, dt); n > 0; n--) { const d = rs(2.3); P.spawn(PRE.mist, x - fx * 4.2 - fz * d, y + 0.25, z - fz * 4.2 + fx * d, rs(0.7), rr(0.3, 1.3), rs(0.7)); }
    }
    if (work > 0.05) {   // crumbs roll off the blade, the tracks throw snow up behind them
      P.tint(1, 1, 1, 1, 1.5); for (let n = this.count(46 * work, dt); n > 0; n--) { const d = rs(2.3); P.spawn(PRE.lump, x + fx * 4.2 - fz * d, y + rr(0.2, 0.7), z + fz * 4.2 + fx * d, fx * rr(1.1, 2) * v - fz * d * 0.7, rr(0.8, 2.6), fz * rr(1.1, 2) * v + fx * d * 0.7); }
      for (const k of [-1.52, 1.52]) { P.tint(1, 1, 1, 0.8, 1.2 * this.big); for (let n = this.count(26 * work, dt); n > 0; n--) P.spawn(n % 2 ? PRE.grains : PRE.spray, x - fx * 2.6 - fz * (k + rs(0.4)), y + rr(0.1, 0.8), z - fz * 2.6 + fx * (k + rs(0.4)), -fx * rr(1, 4) + rs(0.6), rr(1, 3), -fz * rr(1, 4) + rs(0.6)); }
    }
    P.tint(1.2, 1.2, 1.3, 0.5, 0.9); for (let n = this.count(20, dt); n > 0; n--) P.spawn(PRE.smokeThin, x - fx * 0.7 - fz * 0.85, y + 2.95, z - fz * 0.7 + fx * 0.85, -fx * 0.6 + rs(0.3), rr(1.6, 2.6), -fz * 0.6 + rs(0.3));
    P.tint(); const bx = x + fx * 0.35 + fz * 0.55, bz = z + fz * 0.35 - fx * 0.55; this.fireGlow(bx, y + 3.2, bz, 1.0 + 1.6 * on, 0.35 + 1.3 * on * on, 1, 0.55, 0.06);
    for (const k of [-0.82, 0.82]) this.fireGlow(x + fx * 2.2 - fz * k, y + 3.08, z + fz * 2.2 + fx * k, 1.3, 0.5, 1, 0.9, 0.66);
  }
  iceWallBreak(x: number, y: number, z: number): void {
    const P = this.particles, g = this.planeFrom(x, y, z), h = g > -1e5 ? g : y; P.tint(2.4, 4.6, 6.5, 1, 5); P.spawn(PRE.glow, x, h + 2.5, z, 0, 0, 0); P.tint();
    this.debris(CHUNK.ice, 60, x, h + 0.6, z, 2.6, 3, 12, 3, 13, 0.07, 0.40, 3.0, [0.30, 0.60, 0.88]); this.debris(CHUNK.snow, 18, x, h + 1, z, 2.5, 3, 9, 3, 9, 0.12, 0.4, 2.4, [0.88, 0.92, 0.98]);
    P.tint(1, 1, 1, 1.0, 2.2); this.ball(PRE.iceChip, 40, x, h + 2, z, 2.2, 3, 12, 3); P.tint(1, 1, 1, 1, 1.8); this.ball(PRE.twinkle, 26, x, h + 2, z, 3, 1, 7, 2);
    P.tint(0.92, 0.98, 1.05, 1.5, 0.7); this.ball(PRE.roll, 18, x, h + 1.6, z, 2.4, 2, 8, 2); P.tint(1, 1, 1, 1, 1.5); this.ring(PRE.burst, 16, x, h, z, 1.6, 6, 13, 1, 4); P.tint(); this.decals.add(MARK.ring, x, h, z, 11, 0.8, 1.1, 0.9, 0.97, 1.05, this.now);
  }
  bridgeBreak(x: number, y: number, z: number): void {
    const P = this.particles; P.plane(0, 0, -1e6); this.debris(CHUNK.wood, 46, x, y, z, 4.5, 1, 7, 2, 10, 0.12, 0.42, 2.8, [0.27, 0.155, 0.075], 0, 0, 0, [0.42, 2.8, 0.16]); this.debris(CHUNK.snow, 18, x, y + 0.2, z, 4, 1, 5, 1, 6, 0.08, 0.3, 2.2, [0.88, 0.92, 0.98]);
    P.tint(1, 1, 1, 0.9, 1.4); this.ball(PRE.burst, 16, x, y, z, 3.6, 1, 6, 0.5); P.tint(1, 1, 1, 1, 2.2); this.ball(PRE.dust, 14, x, y, z, 3.4, 1, 5, 0.6); P.tint(0.32, 0.22, 0.15, 1, 1.2); this.ball(PRE.grit, 24, x, y, z, 3, 2, 8, 2); P.tint();
  }
  /** Growing cracks under a sled on the lake. level 1..7 */
  iceCrack(x: number, y: number, z: number, level: number): void {
    const P = this.particles, c = this.c0; this.carry(x, y, z, 0.5, c); const g = this.planeFrom(x, y, z), h = g > -1e5 ? g : y; this.decals.add(MARK.crack, x, h, z, 1.8 + level * 0.65, 60, 0.7 + level * 0.05, 1, 1, 1, this.now);
    this.ring(PRE.iceChip, 8 + level * 3, x, h, z, 0.5, 1, 4, 1.5, 4 + level * 0.4, c.x, c.y, c.z); if (level > 4) { P.tint(1, 1, 1, 0.9, 0.9); this.ring(PRE.water, 8, x, h, z, 0.6, 1, 3, 3, 6 + level * 0.3); this.ring(PRE.drops, 10, x, h, z, 0.6, 1, 4, 3, 7); } P.tint();
    if (level >= 7) { this.debris(CHUNK.ice, 34, x, h, z, 2.5, 1, 6, 3, 8, 0.10, 0.36, 2.2, [0.36, 0.64, 0.85], 0, 0, 0, [1.4, 0.35, 1.4]); P.tint(1, 1, 1, 1, 1.6); this.ring(PRE.water, 18, x, h, z, 1.4, 2, 6, 5, 11); P.tint(); }
  }
  icicleBreak(x: number, y: number, z: number): void {
    const P = this.particles; this.planeFrom(x, y, z); this.debris(CHUNK.ice, 13, x, y + 0.2, z, 0.3, 2, 6, 2, 7, 0.05, 0.2, 1.5, [0.38, 0.70, 0.96]); this.ring(PRE.iceChip, 18, x, y, z, 0.3, 2, 7, 1.5, 5); P.tint(0.95, 1, 1.05, 0.7, 0.5); this.ring(PRE.burst, 7, x, y, z, 0.3, 2, 5, 0.4, 1.6); P.tint(); this.ball(PRE.twinkle, 8, x, y + 0.4, z, 0.5, 1, 4, 1);
  }
  /** Eruption that lasts about 1.5 s. */
  geyser(x: number, y: number, z: number): void { const g = this.planeFrom(x, y, z); this.emitter(E_GEYSER, 1.45, x, g > -1e5 ? g : y, z, 0, 0, 0, 1); this.splash(x, y, z); }
  /** Shell that climbs and bursts, x y z = place of the burst. color linear 0..1 */
  firework(x: number, y: number, z: number, color: THREE.Color): void { this.particles.plane(0, 0, -1e6); this.emitter(E_SHELL, 0.7, x, y, z, 0, 0, 0, 1, color.r, color.g, color.b); }
  /** Paper from a cannon beside the picture. dx dz = direction on the ground; it starts already spread along the shot. */
  confetti(x: number, y: number, z: number, dx = 0, dz = 0): void {
    const P = this.particles; this.planeFrom(x, y, z); const n = this.many(90);
    for (let i = 0; i < n; i++) {
      const c = PARTY[(rnd() * PARTY.length) | 0], a = rnd() * 6.28, v = rnd() ** 0.5 * 3.2, f = rr(1, 9.5), up = rr(8, 16), t = rnd() * 0.45, vx = dx * f + Math.cos(a) * v, vz = dz * f + Math.sin(a) * v;
      P.tint(c[0], c[1], c[2], 1, rr(0.8, 1.3)); P.spawn(PRE.confetti, x + vx * t, y + 0.3 + up * t * 0.8, z + vz * t, vx, up * (1 - t), vz);
    }
    P.tint();
  }
  /** Soft rising steam. amount 0..1, radius of the water surface */
  steam(x: number, y: number, z: number, radius: number, amount: number, dt: number): void {
    const d = Math.hypot(x - this.cam.x, y - this.cam.y, z - this.cam.z); if (d > 120) return; const P = this.particles, k = Math.sqrt(radius); P.plane(0, 0, y - 0.05);
    const n = this.count((5 + 5 * radius) * amount * clamp01(1.3 - d / 110), dt); for (let i = 0; i < n; i++) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * radius * 0.8; P.tint(1, 1, 1, 0.75 + 0.4 * amount, (0.6 + 0.42 * k) * this.big, 0.8 + 0.25 * k); P.spawn(PRE.steam, x + Math.cos(a) * r, y + 0.1, z + Math.sin(a) * r, rs(0.35), rr(0.3, 0.9), rs(0.35)); } P.tint();
  }

  // ------------------------------------------------------------------ avalanche
  /** points = places along the front line (left to right), width = whole width in metres, strength 0..1. Every frame. */
  avalancheFront(points: readonly { x: number; y: number; z: number }[], width: number, strength: number, dt: number): void {
    const N = points.length; if (!N || dt <= 0 || strength <= 0.01) return; const P = this.particles, a = this.av; let cx = 0, cy = 0, cz = 0; for (const p of points) { cx += p.x; cy += p.y; cz += p.z; } cx /= N; cy /= N; cz /= N;
    let vx = 0, vy = 0, vz = 0; if (this.now - a[3] < 0.25 && this.now > a[3]) { const t = 1 / (this.now - a[3]); vx = (cx - a[0]) * t; vy = (cy - a[1]) * t; vz = (cz - a[2]) * t; } a[0] = cx; a[1] = cy; a[2] = cz; a[3] = this.now;
    const sp = Math.hypot(vx, vz); if (sp > 60 || sp < 0.5) return; const fx = vx / sp, fz = vz / sp, d = Math.hypot(cx - this.cam.x, cy - this.cam.y, cz - this.cam.z), k = strength, w = width / N, dens = Math.min(1.6, width / 26) * k;
    const at = (): number => (rnd() * N) | 0; let n = this.count(66 * dens, dt);
    // every puff knows the slope it rolls over, so it sinks into the snow softly instead of being cut off by it
    const pa = vy / Math.max(sp, 1) * fx, pb = vy / Math.max(sp, 1) * fz, lie = (p: { x: number; y: number; z: number }): void => P.plane(pa, pb, p.y - pa * p.x - pb * p.z - 0.3);
    // the foot: snow boiling over the ground, low and soft. The body of the wall (SnowWall) does the rest; single big balls in front of it would only look pasted on
    for (let i = 0; i < n * 1.1; i++) { const p = points[at()], q = rr(0.94, 1.03); lie(p); P.tint(q, q * 1.01, q * 1.03, 1, rr(0.7, 1.5) * k * this.big); P.spawn(PRE.roll, p.x + rs(w * 1.2) + fx * rr(-1, 7), p.y + rr(0.1, 1.6), p.z + rs(w * 1.2) + fz * rr(-1, 7), vx * rr(0.98, 1.22), vy + rr(0.2, 2.5), vz * rr(0.98, 1.22)); }
    // a thin veil of powder trails above the crest
    n = this.count(16 * dens, dt); for (let i = 0; i < n; i++) { const p = points[at()]; lie(p); P.tint(1.04, 1.04, 1.05, 0.5, rr(1.6, 3.4) * k * this.big); const b = rr(3, 14); P.spawn(PRE.cloud, p.x - fx * b + rs(w), p.y + rr(12, 26) * k, p.z - fz * b + rs(w), vx * 0.8, vy * 0.7 + rr(1.5, 6), vz * 0.8); }
    // fast powder tongues along the ground in front
    const near = clamp01(1.6 - d / 110); n = this.count(44 * dens * near, dt); for (let i = 0; i < n; i++) { const p = points[at()]; P.tint(1, 1, 1, 0.9, rr(1.3, 2.6) * this.big); P.planeAt(p.x, p.y, p.z, 0, 1, 0); P.pa = vy / Math.max(sp, 1) * fx; P.pb = vy / Math.max(sp, 1) * fz; P.pc = p.y - P.pa * p.x - P.pb * p.z; P.spawn(PRE.haze, p.x + rs(w * 0.6) + fx * 1.5, p.y + 0.3, p.z + rs(w * 0.6) + fz * 1.5, vx * rr(1.05, 1.4), vy * 1.1 + rr(0.3, 3), vz * rr(1.05, 1.4)); }
    n = this.count(34 * dens * near, dt); for (let i = 0; i < n; i++) { const p = points[at()]; P.tint(1, 1, 1, 1, 2.0); P.spawn(PRE.grains, p.x + rs(w * 0.6), p.y + 0.5 + rnd() * 2, p.z + rs(w * 0.6), vx * rr(1.05, 1.45), vy + rr(2, 8), vz * rr(1.05, 1.45)); }
    // blocks of the broken slab tumble ahead of the powder; the further away the bigger ones count, or they would only be dots
    if (near > 0) { const huge = 1 + 2.4 * clamp01((d - 35) / 60); n = this.count(84 * dens * near, dt); for (let i = 0; i < n; i++) { const p = points[at()], s = mixN(0.14, 1.05, rnd() ** 2.4) * huge; (s > 0.26 ? this.boulders : this.chunks).add(CHUNK.snow, p.x + rs(w * 0.6) + fx, p.y + 0.5, p.z + rs(w * 0.6) + fz, vx * rr(1.05, 1.35), vy + rr(2, 7), vz * rr(1.05, 1.35), s, s * rr(0.7, 1.1), s, rr(0.7, 1.4), 0.88, 0.92, 0.98, 0, P.pa, P.pb, P.pc); } }
    P.tint();
  }

  /** The arms of the avalanche: snow pouring down both sides of the valley, level with the racers and ahead of them.
   *  points = places on the slopes, fx fz slope = direction of the run there, v = speed. */
  avalancheArms(points: readonly { x: number; y: number; z: number; fx: number; fz: number; slope: number; side: number }[], v: number, amount: number, dt: number): void {
    if (dt <= 0 || amount <= 0.02) return; const P = this.particles, N = points.length, n = this.count(115 * amount, dt);
    for (let i = 0; i < n; i++) {
      const p = points[(rnd() * N) | 0], g = this.planeFrom(p.x + rs(5), p.y, p.z + rs(5)), u = rnd(), y = g > -1e5 ? g : p.y; if (g < -1e5) P.plane(p.slope * p.fx, p.slope * p.fz, p.y - p.slope * (p.fx * p.x + p.fz * p.z));
      // it runs along the valley and spills a little towards the road
      const inX = p.fz * p.side * 2.5, inZ = -p.fx * p.side * 2.5, q = v * rr(0.9, 1.25), k = amount * this.big;
      if (u < 0.55) { P.tint(1, 1, 1, 0.9, rr(0.6, 1.3) * k); P.spawn(PRE.roll, p.x + rs(5), y + rr(0.2, 1.8), p.z + rs(5), p.fx * q + inX, p.slope * q + rr(0.2, 2), p.fz * q + inZ); }
      else { const s = mixN(0.2, 0.75, rnd() ** 2); (s > 0.26 ? this.boulders : this.chunks).add(CHUNK.snow, p.x + rs(4), y + 0.6, p.z + rs(4), p.fx * q * 1.1 + inX, p.slope * q + rr(2, 7), p.fz * q * 1.1 + inZ, s, s * 0.9, s, rr(0.8, 1.5), 0.88, 0.92, 0.98, 0, P.pa, P.pb, P.pc); }
    }
    P.tint();
  }

  /** Powder blown past the camera on both sides while the avalanche is close. fx fz = driving direction, v = speed of the sled. */
  avalancheAir(fx: number, fz: number, v: number, slope: number, amount: number, dt: number, inside = 0): void {
    if (dt <= 0 || amount <= 0.02) return; const P = this.particles, c = this.cam, n = this.count(105 * amount + 90 * inside, dt);
    for (let i = 0; i < n; i++) {
      const side = rnd() < 0.5 ? -1 : 1, off = side * rr(6.2 - 3.4 * inside, 15 - 5 * inside), back = rr(1, 24), q = v * rr(1.25, 1.7), x = c.x - fz * off + fx * back, z = c.z + fx * off + fz * back, g = this.planeFrom(x, c.y, z); if (g < -1e5) continue;
      // the ground plane follows the slope of the run, the puff travels along it
      const f = fx * P.pa + fz * P.pb, e = (f + slope) * 0.5; P.plane(e * fx, e * fz, g - e * (fx * x + fz * z)); P.tint(1, 1, 1, 0.45 + 0.3 * amount, rr(0.8, 1.7) * this.big); P.spawn(PRE.gust, x, g + rr(0.6, 2.8), z, fx * q, e * q + rr(0.4, 2.2), fz * q);
    }
    // lumps of snow overtake you, tumbling down the slope on both sides of the view
    const m = this.count(15 * amount * amount + 30 * inside, dt);
    for (let i = 0; i < m; i++) {
      const side = rnd() < 0.5 ? -1 : 1, off = side * rr(3.4 - 1.2 * inside, 10 - 3 * inside), x = c.x - fz * off + fx * rr(-2, 4), z = c.z + fx * off + fz * rr(-2, 4), g = this.planeFrom(x, c.y, z); if (g < -1e5) continue;
      const q = v * rr(1.35, 1.75), s = mixN(0.10, 0.62, rnd() ** 2), big = s > 0.26, set = big ? this.boulders : this.chunks, out = big ? 0.9 : -1.2, y = g + rr(0.6, 2.6), up = slope * q + rr(1.5, 5.5);
      set.add(CHUNK.snow, x, y, z, fx * q - fz * side * out, up, fz * q + fx * side * out, s, s * rr(0.72, 1.0), s * rr(0.85, 1.1), rr(1.1, 1.9), 0.92, 0.95, 1, 0, P.pa, P.pb, P.pc);
      // each of the big ones tears a tail of powder behind it
      if (big) for (let k = this.many(6); k > 0; k--) { const e = rr(0.80, 0.99); P.tint(1, 1, 1, 0.75, s * rr(1.1, 2.0)); P.spawn(PRE.airPuff, x - fx * rr(0, 1.2) + rs(s), y + rs(s), z - fz * rr(0, 1.2) + rs(s), fx * q * e, up * e + rs(0.8), fz * q * e); }
    }
    P.tint();
  }

  /** amount 0..1. The wind also carries smoke. */
  snowfall(amount01: number, windX: number, windZ: number): void { this.weather.snowfall(clamp01(amount01), windX, windZ); this.particles.windX = windX * 0.45; this.particles.windZ = windZ * 0.45; }
  speedLines(amount01: number, boost: boolean, blur = 0): void { this.weather.speed(clamp01(amount01), boost); this.weather.blur = clamp01(blur); }

  // ------------------------------------------------------------------ frame
  /** After all sled(), trail and one-shot calls of the frame, before rendering. dt = 0 while paused. */
  update(dt: number, camera: THREE.PerspectiveCamera): void {
    dt = Math.min(dt, 0.1); this.now += dt; this.light.time.value = this.now % 1000; camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert(); this.cam.setFromMatrixPosition(camera.matrixWorld);
    if (dt > 0) { this.emitters(dt); const n = dt > 0.04 ? 2 : 1; for (let i = 0; i < n; i++) this.particles.step(dt / n); this.particles.reground(this.ground, 60); this.chunks.update(dt); this.boulders.update(dt); } this.wall.update(dt);
    this.particles.write(camera); this.tracks.flush(); this.decals.update(this.now); this.jets.flush(); this.pools.flush(); this.weather.update(dt, camera, this.light);
    this.flash.strength *= Math.exp(-dt * 7);
    for (const q of this.lights) { q.t += dt; const u = q.t / q.life; q.l.intensity = u >= 1 ? 0 : q.power * (1 - u) * (1 - u) * (0.86 + 0.14 * Math.sin(this.now * 71)); if (u >= 1) q.l.position.y = -1e4; }
  }

  private emitters(dt: number): void {
    const P = this.particles;
    for (const e of this.em) {
      if (e.kind === 0) continue; e.t += dt; const u = e.t / e.life, k = e.size; if (u >= 1) { if (e.kind === E_SHELL) this.burst(e); e.kind = 0; continue; } P.plane(e.pa, e.pb, e.pc);
      if (e.kind === E_COLUMN) {
        // smoke pushes up through the fire and keeps rising
        const n = this.count(17 * (1 - u * 0.75), dt); for (let i = 0; i < n; i++) { const a = rnd() * 6.28, r = rnd() * 1.3 * k, g = rr(0.75, 1.5); P.tint(g, g, g, 1, k * rr(0.7, 1.0) * this.big, 1 - u * 0.25); P.spawn(PRE.smokeCol, e.x + Math.cos(a) * r, e.y + rr(0.2, 1.8) * k, e.z + Math.sin(a) * r, e.vx + rs(1.2), rr(3.0, 6.4) * k * (1 - u * 0.35), e.vz + rs(1.2)); }
      } else if (e.kind === E_TRAIL) {
        e.vy -= 17 * dt; e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; if (e.y < e.pa * e.x + e.pb * e.z + e.pc) { e.kind = 0; continue; }
        // puffs by distance, not by time: a closed ribbon of smoke instead of beads on a string
        let n = Math.min(6, this.count(Math.hypot(e.vx, e.vy, e.vz) * 4.6, dt)); for (let i = 0; i < n; i++) { const b = dt * (i + rnd()) / n, s = 0.95 * k * (1 - u * 0.5), g = rr(0.28, 0.42); P.tint(g, g, g, 0.55, s, 0.75); P.spawn(PRE.smokeTrail, e.x - e.vx * b + rs(0.05), e.y - e.vy * b + rs(0.05), e.z - e.vz * b + rs(0.05), e.vx * 0.12, e.vy * 0.12, e.vz * 0.12); }
        n = this.count(44 * (1 - u), dt); P.tint(1, 1, 1, 1, 0.62 * k, 1, 1.1); for (let i = 0; i < n; i++) P.spawn(PRE.flame, e.x, e.y, e.z, e.vx * 0.6, e.vy * 0.6, e.vz * 0.6);
      } else if (e.kind === E_GEYSER) {
        const f = 1 - u * u * 0.6; let n = this.count(46 * f, dt); for (let i = 0; i < n; i++) { P.tint(1, 1, 1, 1, 1.5); P.spawn(PRE.water, e.x + rs(0.5), e.y + 0.2, e.z + rs(0.5), rs(1.5), rr(11, 18) * f, rs(1.5)); }
        n = this.count(44 * f, dt); for (let i = 0; i < n; i++) { P.tint(1, 1, 1, 1, 1.7, 1.6); P.spawn(PRE.drops, e.x + rs(0.5), e.y + 0.2, e.z + rs(0.5), rs(2.6), rr(9, 19) * f, rs(2.6)); }
        n = this.count(20, dt); for (let i = 0; i < n; i++) { P.tint(1, 1, 1, 1.7, 1.9); P.spawn(PRE.steam, e.x + rs(0.8), e.y + rr(0, 5) * f, e.z + rs(0.8), rs(0.8), rr(2, 6), rs(0.8)); }
      } else if (e.kind === E_SHELL) {
        const y = e.y - (1 - u) * (1 - u) * 26, v = 2 * 26 * (1 - u) / e.life, n = this.count(80, dt); P.tint(0.8, 0.9, 1.2, 1, 1.6); for (let i = 0; i < n; i++) P.spawn(PRE.spark, e.x + rs(0.1), y, e.z + rs(0.1), rs(1), v * 0.4 + rs(1), rs(1));
      } else if (e.kind === E_CLOUD) { /* reserved */ }
    }
    P.tint();
  }
  private burst(e: Emitter): void {
    const P = this.particles; P.plane(0, 0, -1e6); const c = this.tmpC.setRGB(e.r, e.g, e.b), m = Math.max(c.r, c.g, c.b, 0.05), r = c.r / m, g = c.g / m, b = c.b / m;
    P.tint(r * 7 + 3, g * 7 + 3, b * 7 + 3, 1, 5); P.spawn(PRE.glow, e.x, e.y, e.z, 0, 0, 0); P.tint(r * 9 + 0.5, g * 9 + 0.5, b * 9 + 0.5); const n = this.many(96), v0 = rr(12, 16);
    for (let i = 0; i < n; i++) { const u = 1 - 2 * (i + 0.5) / n, a = i * 2.39996 + rs(0.1), q = Math.sqrt(1 - u * u), v = v0 * rr(0.92, 1.06); if (i % 4 === 0) P.tint(9, 8, 5.5, 1, 0.9); else P.tint(r * 9 + 0.5, g * 9 + 0.5, b * 9 + 0.5); P.spawn(PRE.star, e.x, e.y, e.z, Math.cos(a) * q * v, u * v, Math.sin(a) * q * v); }
    P.tint(); this.ball(PRE.crackle, 18, e.x, e.y, e.z, 5, 1, 4, 0); P.tint(1.6, 1.5, 1.5, 0.4, 1.3, 0.7); this.ball(PRE.smokeTrail, 6, e.x, e.y, e.z, 2, 1, 3, 0); P.tint(); this.lightUp(e.x, e.y, e.z, r, g, b, 260, 0.5);
  }

  /** Numbers for the debug overlay. */
  get stats(): { particles: number; peak: number; chunks: number; calls: number } { let calls = 0; for (const c of this.group.children) if ((c as THREE.Mesh).isMesh && c.visible) calls++; return { particles: this.particles.n, peak: this.particles.peak, chunks: this.chunks.n, calls }; }
  /** Removes everything that is alive and all marks (new race, restart). */
  clear(): void {
    this.particles.clear(); this.tracks.clear(); this.decals.clear(); this.chunks.clear(); this.boulders.clear(); this.wall.clear(); this.weather.clear(); for (const e of this.em) e.kind = 0; this.sl.fill(0); this.rk.fill(0); this.fuse.clear(); this.av.fill(0); for (let i = 0; i < SLEDS; i++) this.sl[i * SF + 11] = -9; this.av[3] = -9; for (let i = 0; i < 80; i += 5) { this.rk[i] = -1; this.rk[i + 4] = -9; }
    for (const q of this.lights) { q.t = 9; q.l.intensity = 0; q.l.position.y = -1e4; } this.flash.strength = 0; this.now = 0; this.particles.peak = 0;
  }
  dispose(): void { this.particles.dispose(); this.tracks.dispose(); this.decals.dispose(); this.jets.dispose(); this.pools.dispose(); this.chunks.dispose(); this.boulders.dispose(); this.wall.dispose(); this.weather.dispose(); for (const q of this.lights) q.l.dispose(); this.group.removeFromParent(); }
}
void smooth01;

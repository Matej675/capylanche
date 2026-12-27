// Small math helpers and a seeded random generator. No dependencies, so the simulation also runs in Node.
export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (t: number): number => { const x = clamp01(t); return x * x * (3 - 2 * x); };
export const smoothstep = (a: number, b: number, x: number): number => smooth((x - a) / (b - a));
/** Frame-rate independent exponential approach. rate = 1/s. */
export const damp = (a: number, b: number, rate: number, dt: number): number => b + (a - b) * Math.exp(-rate * dt);
/** Wraps an angle to -PI..PI. */
export const wrapPi = (a: number): number => { let x = a % (Math.PI * 2); if (x > Math.PI) x -= Math.PI * 2; else if (x < -Math.PI) x += Math.PI * 2; return x; };
export const moveTo = (a: number, b: number, step: number): number => (a < b ? Math.min(b, a + step) : Math.max(b, a - step));

/** Mulberry32: tiny, fast, good enough, and the same everywhere. */
export class Rng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0; }
  next(): number {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number { return a + (b - a) * this.next(); }
  int(n: number): number { return Math.floor(this.next() * n); }
  chance(p: number): boolean { return this.next() < p; }
  sign(): number { return this.next() < 0.5 ? -1 : 1; }
  pick<T>(a: readonly T[]): T { return a[this.int(a.length)]; }
  /** Roughly normal, mean 0, deviation 1. */
  gauss(): number { return (this.next() + this.next() + this.next() + this.next() - 2) * 1.73; }
}

/** 2D value noise with smooth interpolation, -1..1, deterministic. */
function hash2(ix: number, iz: number, seed: number): number {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295 * 2 - 1;
}
export function noise2(x: number, z: number, seed = 1): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash2(ix, iz, seed), b = hash2(ix + 1, iz, seed), c = hash2(ix, iz + 1, seed), d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x: number, z: number, oct: number, seed = 1): number {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * noise2(x * f, z * f, seed + i * 17); a *= 0.5; f *= 2.03; }
  return s;
}
const G2 = Array.from({ length: 64 }, (_, i) => [Math.cos(i / 32 * Math.PI), Math.sin(i / 32 * Math.PI)] as const);
/** Alpine relief 0..1: sharp crests, straight flanks and side ribs. Small shapes fade where the land is already steep, like erosion does. */
export function alpine(x: number, z: number, oct: number, seed = 1): number {
  let s = 0, a = 0.62, f = 1, gx = 0, gz = 0;
  for (let i = 0; i < oct; i++) {
    const c = i & 1 ? 0.6 : 0.8, q = i & 1 ? 0.8 : -0.6, px = (x * c + z * q) * f, pz = (z * c - x * q) * f, ix = Math.floor(px), iz = Math.floor(pz), u = px - ix, v = pz - iz;   // every size is turned, so the grid never shows
    const g = (dx: number, dz: number): number => { const k = G2[((hash2(ix + dx, iz + dz, seed + i * 31) + 1) * 31.99) | 0]; return k[0] * (u - dx) + k[1] * (v - dz); };
    const w = u * u * u * (u * (u * 6 - 15) + 10), t = v * v * v * (v * (v * 6 - 15) + 10), wd = 30 * u * u * (u * (u - 2) + 1), td = 30 * v * v * (v * (v - 2) + 1);
    const A = g(0, 0), B = g(1, 0), C = g(0, 1), D = g(1, 1), n = A + (B - A) * w + (C - A) * t + (A - B - C + D) * w * t;
    const e = Math.sign(n) * -1.6; gx += e * a * (B - A + (A - B - C + D) * t) * wd; gz += e * a * (C - A + (A - B - C + D) * w) * td;
    s += a * Math.max(0, 1 - Math.abs(n) * 1.6) / (1 + 0.55 * (gx * gx + gz * gz)); a *= 0.46; f *= 2.13;
  }
  return s;
}
/** Ridged noise 0..1, good for rocky mountains. */
export function ridged(x: number, z: number, oct: number, seed = 1): number {
  let s = 0, a = 0.5, f = 1, w = 1;
  for (let i = 0; i < oct; i++) {
    let n = 1 - Math.abs(noise2(x * f, z * f, seed + i * 31));
    n = n * n * w; w = clamp01(n * 1.6);
    s += a * n; a *= 0.5; f *= 2.1;
  }
  return s;
}

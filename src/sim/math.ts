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

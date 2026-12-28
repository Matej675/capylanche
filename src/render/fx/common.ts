// Shared shader pieces and small helpers of the effects system.
import * as THREE from 'three';

/** Light of the scene, shared by every effect material (same objects everywhere). */
export interface FxLight { sunDir: THREE.Vector3; sun: THREE.Color; ambient: THREE.Color; time: { value: number } }

/** Uniforms that must stay shared although three clones uniforms when it builds a material. */
export function lightUniforms(l: FxLight): Record<string, THREE.IUniform> {
  return { uSunDir: { value: l.sunDir }, uSun: { value: l.sun }, uAmb: { value: l.ambient }, uTime: l.time };
}

/** Fog uniforms by reference, including whatever the renderer added to three's fog library. */
export function fogUniforms(): Record<string, THREE.IUniform> {
  const o: Record<string, THREE.IUniform> = {};
  for (const [k, v] of Object.entries(THREE.UniformsLib.fog as Record<string, THREE.IUniform>)) {
    const c = v.value as { clone?: () => unknown } | null;
    o[k] = { value: c && typeof c === 'object' && c.clone ? c.clone() : v.value };
  }
  return o;
}

/**
 * Fog for premultiplied colour. The fog chunk only knows how to mix an opaque colour, so ask it what black and white
 * turn into: that gives the fog colour and how much of the original light survives. Works with any linear fog.
 */
export const FOG_APPLY = /* glsl */`
#ifdef USE_FOG
  vec4 keep_ = gl_FragColor;
  gl_FragColor = vec4(0.0); {
#include <fog_fragment>
  } vec3 fog0_ = gl_FragColor.rgb;
  gl_FragColor = vec4(1.0); {
#include <fog_fragment>
  } vec3 fogT_ = gl_FragColor.rgb - fog0_;
  gl_FragColor = vec4(keep_.rgb * fogT_ + fog0_ * keep_.a, keep_.a);
#endif`;

export const HASH = /* glsl */`
float h11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }`;

// a tiny fast random generator: the effects must not touch the game's seeded one
let seed = 0x2f6e2b1;
export function rnd(): number { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; }
export const rr = (a: number, b: number): number => a + (b - a) * rnd();
export const rs = (a: number): number => (rnd() * 2 - 1) * a;
export function reseed(s: number): void { seed = (s | 0) || 1; }
export const clamp01 = (v: number): number => v < 0 ? 0 : v > 1 ? 1 : v;
export const smooth01 = (v: number): number => { v = clamp01(v); return v * v * (3 - 2 * v); };
export const mixN = (a: number, b: number, t: number): number => a + (b - a) * t;

// The avalanche may roar all around, but the next stretch of road can always be made out: powder in front of a place on the road ahead thins out around it.
// w = how much of it is taken away, 0 to 1; above 1 the opening also grows.
// The opening is a corridor that starts at the sled, with a wide soft edge: a round hole looked punched out.
export const LANE_VERT = 'uniform vec4 uLane; uniform vec3 uHero; varying vec3 vR; varying vec2 vRh;\nvoid lane(vec4 mv) { vec3 l = (viewMatrix * vec4(uLane.xyz, 1.0)).xyz, h = (viewMatrix * vec4(uHero, 1.0)).xyz; vec2 k = vec2(11.0, 4.6) * (1.0 + max(uLane.w - 1.0, 0.0) * vec2(0.8, 1.0)); vRh = h.z < -1.0 ? (h.xy * (l.z / h.z) + vec2(0.0, 2.0) - l.xy) / k : vec2(0.0); vR = vec3((mv.xy * (l.z / min(mv.z, -0.1)) - l.xy) / k, l.z < -5.0 ? min(uLane.w, 1.0) * smoothstep(-7.0, 4.0, mv.z - l.z) : 0.0); }\n';
export const LANE_FRAG = 'varying vec3 vR; varying vec2 vRh;\nfloat clearing() { float t = clamp(dot(vR.xy, vRh) / max(dot(vRh, vRh), 1e-4), 0.0, 1.0), s = smoothstep(0.15, 1.75, length(vR.xy - vRh * t)); return 1.0 - vR.z * (1.0 - s * s * s); }\n';

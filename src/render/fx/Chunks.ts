// Solid flying pieces: ice shards, stones, packed snow lumps and planks. One instanced mesh with simple bouncing physics.
import * as THREE from 'three';
import { FOG_APPLY, HASH, fogUniforms, lightUniforms, rnd, rr, rs, type FxLight } from './common';

export const CHUNK = { ice: 0, stone: 1, snow: 2, wood: 3 } as const;
const VERT = /* glsl */`
precision highp float;
attribute vec4 c0, c1, c2, c3;   // position + kind, quaternion, scale + seed, colour + glow
varying vec3 vP; varying vec3 vL; flat varying vec4 vC; flat varying vec2 vK;
#include <fog_pars_vertex>
vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vec3 p = position; float k = c0.w;
  // the same ball becomes a lump, a shard or a plank
  float s = c2.w; vec3 w = sin(p * 5.1 + s * 40.0) * 0.5 + sin(p.zxy * 3.3 + s * 71.0) * 0.5;
  if (k > 2.5) p = clamp(p * 1.9, -1.0, 1.0);
  else if (k > 1.5) p *= 1.0 + 0.16 * (w.x + w.y);
  else { p *= 1.0 + 0.30 * (w.x + w.z); if (k < 0.5) p = p * (1.0 - 0.45 * smoothstep(0.1, 1.0, p.y)) + vec3(w.y * 0.1, 0.0, 0.0); }
  vL = p; float nearK = smoothstep(1.4, 5.0, distance(c0.xyz, cameraPosition)); vec3 wp = c0.xyz + turn(c1, p * c2.xyz * nearK); vP = wp; vC = c3; vK = vec2(k, s);
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0); gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
precision highp float;
uniform vec3 uSunDir, uSun, uAmb; varying vec3 vP; varying vec3 vL; flat varying vec4 vC; flat varying vec2 vK;
#include <fog_pars_fragment>
${HASH}
void main() {
  vec3 n = normalize(cross(dFdx(vP), dFdy(vP))), v = normalize(cameraPosition - vP); if (dot(n, v) < 0.0) n = -n;
  if (vK.x > 1.5 && vK.x < 2.5) n = normalize(n + normalize(vL) * 0.9 + (vnoise(vL.xy * 7.0 + vK.y * 30.0) - 0.5) * 0.5);
  if (vK.x < 0.5) n = normalize(n * 0.75 + normalize(vL * vec3(1.0, 0.45, 1.0)) * 0.45 + (vec3(vnoise(vL.xy * 5.0 + vK.y * 30.0), vnoise(vL.yz * 5.0 + vK.y * 11.0), vnoise(vL.zx * 5.0 + vK.y * 57.0)) - 0.5) * 0.55);
  float d = max(dot(n, uSunDir), 0.0), sky = 0.55 + 0.45 * n.y; vec3 h = normalize(uSunDir + v);
  vec3 alb = vC.rgb; float sp = 0.0, tr = 0.0;
  if (vK.x < 0.5) { sp = pow(max(dot(n, h), 0.0), 60.0) * 5.0; float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0); tr = pow(max(dot(-v, uSunDir), 0.0), 3.0) * 0.6 + 0.12; float cr = smoothstep(0.05, 0.0, abs(vnoise(vL.xy * 2.6 + vK.y * 9.0) - 0.5)) + smoothstep(0.04, 0.0, abs(vnoise(vL.zy * 3.7 + vK.y * 23.0) - 0.5));
    alb = mix(alb * mix(0.42, 1.0, vnoise(vL.xz * 1.7 + vK.y * 41.0)), vec3(0.85, 0.95, 1.0), clamp(fr * 0.7 + cr * 0.45 + 0.35 * smoothstep(0.55, 0.9, n.y), 0.0, 1.0)); }
  else if (vK.x > 2.5) { float g = vnoise(vec2(vL.y * 2.0 + vK.y * 50.0, vL.x * 22.0)); alb *= 0.6 + 0.7 * g; }
  else if (vK.x > 1.5) { alb *= 0.92 + 0.2 * vnoise(vL.xy * 5.0 + vK.y * 77.0); sky += 0.35; tr = 0.42; }
  else alb *= 0.75 + 0.5 * vnoise(vL.xy * 5.0 + vK.y * 77.0);
  vec3 col = alb * (uSun * (d + tr) + uAmb * sky) + uSun * sp * 0.35;
  { float q = vnoise(vL.xy * 4.0 + vK.y * 20.0) * 0.6 + vnoise(vL.zy * 6.5 + vK.y * 31.0) * 0.4, side = 0.5 + 0.5 * dot(normalize(vL), vec3(sin(vK.y * 43.0), 0.3, cos(vK.y * 43.0))), crack = smoothstep(0.035, 0.0, abs(q - 0.5)) * smoothstep(0.35, 0.8, side), hot = smoothstep(0.62, 1.0, side * 0.75 + q * 0.5); col += vec3(6.0, 1.25, 0.10) * vC.a * (hot * hot * 0.9 + crack * 0.35 + 0.02); }   // charred stone, still red-hot on one side
  gl_FragColor = vec4(col, 1.0);
  ${FOG_APPLY}
}`;
// ---- boulders of the avalanche: big, seen close up, so they get a finely shaped surface instead of flat faces
const LUMPY = /* glsl */`
float h31(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
const BIG_VERT = /* glsl */`
precision highp float;
attribute vec4 c0, c1, c2, c3; uniform vec3 uHero;
varying vec3 vP; varying vec3 vL; varying vec3 vN; flat varying vec4 vC; varying float vH;
#include <fog_pars_vertex>
${LUMPY}
vec3 turn(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
float lump(vec3 p) { return 0.62 + 0.52 * n3(p * 1.35) + 0.24 * n3(p * 3.1 + 7.0) + 0.10 * n3(p * 7.5 + 3.0); }
void main() {
  vec3 o = normalize(position), s = vec3(c2.w * 91.0, c2.w * 57.0, c2.w * 23.0), t = normalize(cross(o, abs(o.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), b = cross(o, t);
  float h = lump(o + s); vec3 p = o * h, pt = normalize(o + t * 0.05), pb = normalize(o + b * 0.05); vec3 n = normalize(cross(pt * lump(pt + s) - p, pb * lump(pb + s) - p)); if (dot(n, o) < 0.0) n = -n;
  // nothing may roll through the line between the camera and the driver: there a boulder melts away
  vec3 cv = (viewMatrix * vec4(c0.xyz, 1.0)).xyz, hv = (viewMatrix * vec4(uHero, 1.0)).xyz; float big = max(c2.x, c2.z);
  float off = length(cv.xy * (hv.z / min(cv.z, -0.1)) - hv.xy) - big * hv.z / min(cv.z, -0.1), keep = mix(1.0, smoothstep(0.1, 1.1, off), step(hv.z, -1.0) * smoothstep(-1.5 - big, 0.0, cv.z - hv.z));
  float k = smoothstep(1.2 + big, 4.0 + big, -cv.z) * keep;
  vL = o + s; vH = h; vN = turn(c1, n); vec3 wp = c0.xyz + turn(c1, p * c2.xyz * k); vP = wp; vC = c3;
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0); gl_Position = projectionMatrix * mvPosition; if (k < 0.02) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  #include <fog_vertex>
}`;
const BIG_FRAG = /* glsl */`
precision highp float;
uniform vec3 uSunDir, uSun, uAmb; varying vec3 vP; varying vec3 vL; varying vec3 vN; flat varying vec4 vC; varying float vH;
#include <fog_pars_fragment>
${LUMPY}
void main() {
  vec3 v = normalize(cameraPosition - vP), n = normalize(vN); vec3 q = vL * 6.5; float a = n3(q), b = n3(q * 2.3 + 5.0), g = n3(q * 5.3 + 9.0), hh = a * 0.62 + b * 0.30 + g * 0.08;
  // crumbs and pits, from the height of the noise around this point
  vec3 dx = dFdx(vP), dy = dFdy(vP), r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1); vec3 gr = (dFdx(hh) * r1 + dFdy(hh) * r2) * sign(det) / (abs(det) + 1e-7); n = normalize(n - clamp(gr * 0.030, -0.45, 0.45));
  float rim = dot(normalize(vN), v); if (rim < 0.30 * b + 0.16 * g - 0.06) discard;     // loose snow at the edge instead of a clean outline
  float d = max(dot(n, uSunDir), 0.0), wrap = clamp(dot(n, uSunDir) * 0.6 + 0.4, 0.0, 1.0), pit = smoothstep(0.18, 0.62, hh) * smoothstep(0.78, 1.10, vH + 0.12), back = pow(max(dot(-v, uSunDir), 0.0), 3.0) * (1.0 - max(rim, 0.0));
  vec3 col = vC.rgb * (uSun * (d * 0.55 + wrap * 0.45 + back * 0.6) + uAmb * (0.72 + 0.42 * n.y) * vec3(0.93, 0.98, 1.06)) * mix(0.70, 1.05, pit);
  gl_FragColor = vec4(col, 1.0);
  ${FOG_APPLY}
}`;
const ST = 16;

export class Chunks {
  readonly mesh: THREE.Mesh; n = 0;
  private readonly st: Float64Array;      // x y z vx vy vz ax ay az w | age life sx sy sz ga gb gc glow
  private readonly SZ = 21;
  private readonly buf: Float32Array; private readonly ib: THREE.InstancedInterleavedBuffer; private readonly geo: THREE.InstancedBufferGeometry; private readonly mat: THREE.ShaderMaterial;
  /** hero = place of the driver: makes this a set of big boulders that never hide them. */
  constructor(light: FxLight, private readonly max: number, hero?: THREE.Vector3) {
    this.st = new Float64Array(max * this.SZ); this.buf = new Float32Array(max * ST);
    this.ib = new THREE.InstancedInterleavedBuffer(this.buf, ST, 1); this.ib.setUsage(THREE.DynamicDrawUsage);
    const g = this.geo = new THREE.InstancedBufferGeometry(), ico = new THREE.IcosahedronGeometry(1, hero ? 7 : 2); g.setAttribute('position', ico.getAttribute('position')); g.instanceCount = 0;
    ['c0', 'c1', 'c2', 'c3'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(this.ib, 4, i * 4)));
    this.mat = new THREE.ShaderMaterial({ vertexShader: hero ? BIG_VERT : VERT, fragmentShader: hero ? BIG_FRAG : FRAG, fog: true, toneMapped: false, uniforms: { ...fogUniforms(), ...lightUniforms(light), uHero: { value: hero ?? new THREE.Vector3() } } }); this.mat.name = hero ? 'fx-boulders' : 'fx-chunks';
    const m = this.mesh = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.name = this.mat.name;
  }
  /** pa,pb,pc = ground plane, colour linear, glow 0..1 = red-hot */
  add(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, sx: number, sy: number, sz: number, life: number, r: number, g: number, b: number, glow: number, pa: number, pb: number, pc: number): void {
    let i = this.n < this.max ? this.n++ : (rnd() * this.n) | 0; i *= this.SZ; const s = this.st;
    s[i] = x; s[i + 1] = y; s[i + 2] = z; s[i + 3] = vx; s[i + 4] = vy; s[i + 5] = vz;
    const a = rnd() * 6.2832, c = rs(1), q = Math.sqrt(1 - c * c); s[i + 6] = q * Math.cos(a); s[i + 7] = c; s[i + 8] = q * Math.sin(a); s[i + 9] = rr(4, 16) * (rnd() < 0.5 ? -1 : 1);
    s[i + 10] = 0; s[i + 11] = life; s[i + 12] = sx; s[i + 13] = sy; s[i + 14] = sz; s[i + 15] = pa; s[i + 16] = pb; s[i + 17] = pc; s[i + 18] = glow; s[i + 19] = rnd() * 6.28; s[i + 20] = kind + rnd() * 0.99;
    const o = (i / this.SZ) * ST, B = this.buf; B[o + 12] = r; B[o + 13] = g; B[o + 14] = b;
  }
  update(dt: number): void {
    const s = this.st, B = this.buf, Z = this.SZ;
    for (let k = this.n - 1; k >= 0; k--) {
      let i = k * Z; s[i + 10] += dt;
      if (s[i + 10] >= s[i + 11]) { const l = --this.n; if (l !== k) { s.copyWithin(i, l * Z, l * Z + Z); B.copyWithin(k * ST + 12, l * ST + 12, l * ST + 15); } continue; }
      s[i + 4] -= 20 * dt; s[i] += s[i + 3] * dt; s[i + 1] += s[i + 4] * dt; s[i + 2] += s[i + 5] * dt; s[i + 19] += s[i + 9] * dt;
      const r = Math.min(s[i + 12], s[i + 13], s[i + 14]) * 0.6, g = s[i + 15] * s[i] + s[i + 16] * s[i + 2] + s[i + 17] + r;
      if (s[i + 1] < g) { s[i + 1] = g; const sl = s[i + 15] * s[i + 3] + s[i + 16] * s[i + 5], rel = s[i + 4] - sl; if (rel < 0) s[i + 4] = sl - rel * 0.32; s[i + 3] *= 0.72; s[i + 5] *= 0.72; s[i + 9] *= 0.6; }
    }
    for (let k = 0; k < this.n; k++) {
      const i = k * Z, o = k * ST, t = s[i + 10] / s[i + 11], f = t > 0.8 ? Math.max(0.001, 1 - (t - 0.8) * 5) : 1, h = s[i + 19] * 0.5, sn = Math.sin(h);
      B[o] = s[i]; B[o + 1] = s[i + 1]; B[o + 2] = s[i + 2]; B[o + 3] = Math.floor(s[i + 20]); B[o + 4] = s[i + 6] * sn; B[o + 5] = s[i + 7] * sn; B[o + 6] = s[i + 8] * sn; B[o + 7] = Math.cos(h);
      B[o + 8] = s[i + 12] * f; B[o + 9] = s[i + 13] * f; B[o + 10] = s[i + 14] * f; B[o + 11] = s[i + 20] % 1; B[o + 15] = s[i + 18] * Math.max(0, 1 - s[i + 10] * 0.9);
    }
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.ib.clearUpdateRanges(); this.ib.addUpdateRange(0, this.n * ST); this.ib.needsUpdate = true; }
  }
  clear(): void { this.n = 0; this.geo.instanceCount = 0; this.mesh.visible = false; }
  dispose(): void { this.geo.dispose(); this.mat.dispose(); this.mesh.removeFromParent(); }
}

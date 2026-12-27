// The body of the avalanche: one continuous rolling wall of snow in the shape of a U. The bottom of the U is behind the player,
// its arms run down both sides of the valley. Lumps are pushed out of the surface by moving noise. Particles only dress its rim.
import * as THREE from 'three';
import { FOG_APPLY, fogUniforms, lightUniforms, type FxLight } from './common';

/** Number of places along the U. */
export const WALL_N = 31;
const NOISE = /* glsl */`
float h31(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
// round lumps with sharp creases between them
float lumps(vec3 p) { float a = 1.0 - abs(n3(p) * 2.0 - 1.0), b = 1.0 - abs(n3(p * 2.13 + 7.7) * 2.0 - 1.0); return 1.0 - (a * a * 0.62 + b * b * 0.38); }`;
const VERT = /* glsl */`
precision highp float;
uniform vec4 uP[${WALL_N}]; uniform vec4 uD[${WALL_N}]; uniform float uRoll;   // place + height, inward direction + metres along the line
varying vec3 vP; varying vec3 vN; varying vec4 vQ;   // lump 0..1, height 0..1, metres along, rim fade
#include <fog_pars_vertex>
${NOISE}
vec3 shape(float u, float a, out float lump, out vec3 up) {
  float f = clamp(u, 0.0, 1.0) * ${(WALL_N - 1).toFixed(1)}, i = min(floor(f), ${(WALL_N - 2).toFixed(1)}); f -= i; int k = int(i);
  vec4 p = mix(uP[k], uP[k + 1], f), d = mix(uD[k], uD[k + 1], f); vec2 dir = normalize(d.xz); float H = p.w, th = a * 3.1416;
  // a breaking wave: steep and slightly overhanging towards the racers, long and flat behind
  float c = cos(th), s = sin(th); float in_ = c > 0.0 ? c * 0.42 : c * 1.15; in_ += 0.30 * s * s;
  vec3 n = normalize(vec3(dir.x * (c + 0.25 * s), s * 0.9 + 0.12, dir.y * (c + 0.25 * s))); up = n;
  vec3 q = vec3(d.w * 0.13, a * 3.1 - uRoll * 0.55, uRoll * 0.16 + d.w * 0.02);
  lump = lumps(q) * 0.68 + lumps(q * 2.6 + 3.1) * 0.32;
  float big = 0.72 + 0.62 * n3(vec3(d.w * 0.045, uRoll * 0.22, 4.0));
  return p.xyz + (vec3(dir.x * in_, s, dir.y * in_) * big + n * (lump - 0.45) * 0.62) * H - vec3(0.0, 0.5 + 0.06 * H, 0.0);
}
void main() {
  vec3 up, t; float l, l1; vec3 p = shape(position.x, position.y, l, up), pu = shape(position.x + 0.0035, position.y, l1, t), pa = shape(position.x, position.y + 0.012, l1, t);
  vec3 n = normalize(cross(pa - p, pu - p)); if (dot(n, up) < 0.0) n = -n;
  int k = int(min(position.x * ${(WALL_N - 1).toFixed(1)}, ${(WALL_N - 2).toFixed(1)})); vP = p; vN = normalize(mix(n, up, 0.25)); vQ = vec4(l, sin(position.y * 3.1416), uD[k].w, 1.0);
  vec4 mvPosition = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
precision highp float;
uniform vec3 uSunDir, uSun, uAmb; uniform float uRoll, uFade; varying vec3 vP; varying vec3 vN; varying vec4 vQ;
#include <fog_pars_fragment>
${NOISE}
void main() {
  vec3 v = normalize(cameraPosition - vP), n = normalize(vN); if (dot(n, v) < 0.0) n = -n;
  vec3 q = vP * 0.62 - vec3(0.0, uRoll * 1.6, 0.0); float a = lumps(q), b = lumps(q * 2.7 + 5.0), g = a * 0.6 + b * 0.4;
  n = normalize(n + (vec3(n3(q * 1.7), n3(q * 1.7 + 9.0), n3(q * 1.7 + 17.0)) - 0.5) * 0.9);
  float d = clamp(dot(n, uSunDir) * 0.62 + 0.38, 0.0, 1.0), h = clamp(vQ.y, 0.0, 1.0);
  // creases and the foot are dark, the crest is bright
  float ao = mix(0.34, 1.0, smoothstep(0.12, 0.62, vQ.x)) * mix(0.62, 1.0, g) * mix(0.50, 1.0, smoothstep(0.0, 0.75, h));
  vec3 alb = mix(vec3(0.62, 0.69, 0.82), vec3(0.95, 0.97, 1.0), smoothstep(0.1, 0.8, h * 0.6 + g * 0.5));
  float thin = pow(1.0 - abs(dot(n, v)), 2.0) * max(dot(-v, uSunDir), 0.0);
  vec3 col = alb * (uSun * (d * d * 1.05 + thin * 0.8) + uAmb * (0.75 + 0.35 * n.y)) * ao;
  // powdery outline
  float rim = abs(dot(normalize(vN), v)); float al = smoothstep(0.05, 0.50, rim + (g - 0.5) * 0.45) * uFade; if (al < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 0.92 + 0.04) discard;
  gl_FragColor = vec4(col, 1.0);
  ${FOG_APPLY}
}`;

export class SnowWall {
  readonly mesh: THREE.Mesh; private readonly mat: THREE.ShaderMaterial; private readonly geo: THREE.BufferGeometry;
  /** Set these before every frame: place on the ground, height there, direction towards the racers. */
  readonly points = Array.from({ length: WALL_N }, () => ({ x: 0, y: 0, z: 0, h: 0, dx: 0, dz: 1 }));
  private readonly P = Array.from({ length: WALL_N }, () => new THREE.Vector4()); private readonly D = Array.from({ length: WALL_N }, () => new THREE.Vector4(0, 0, 1, 0));
  private fade = 0; private roll = 0; private want = false;
  constructor(light: FxLight, quality: 0 | 1 | 2) {
    const nu = [96, 150, 210][quality], na = [14, 20, 26][quality], pos: number[] = [], idx: number[] = [];
    for (let j = 0; j <= na; j++) for (let i = 0; i <= nu; i++) pos.push(i / nu, j / na, 0);
    for (let j = 0; j < na; j++) for (let i = 0; i < nu; i++) { const k = j * (nu + 1) + i, m = k + nu + 1; idx.push(k, k + 1, m, k + 1, m + 1, m); }
    const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, fog: true, toneMapped: false, side: THREE.DoubleSide, uniforms: { ...fogUniforms(), ...lightUniforms(light), uP: { value: this.P }, uD: { value: this.D }, uRoll: { value: 0 }, uFade: { value: 0 } } }); this.mat.name = 'fx-snowwall';
    const m = this.mesh = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.name = 'fx-snowwall';
  }
  /** Call after filling `points` for as long as the avalanche runs. grow 0..1 = how far it has risen. */
  show(grow: number): void {
    this.want = true; let along = 0;
    this.points.forEach((q, i) => { const o = this.points[i - 1]; if (o) along += Math.hypot(q.x - o.x, q.z - o.z); this.P[i].set(q.x, q.y, q.z, Math.max(0.01, q.h * grow)); this.D[i].set(q.dx, 0, q.dz, along); });
  }
  update(dt: number): void {
    this.fade = Math.max(0, Math.min(1, this.fade + (this.want ? dt * 1.6 : -dt * 0.7))); if (dt > 0) this.want = false; this.roll += dt * 2.6;
    // sinks back into the ground when it comes to rest
    if (!this.want && this.fade < 1) for (const p of this.P) p.w *= Math.exp(-0.25 * dt);
    this.mat.uniforms.uRoll.value = this.roll % 512; this.mat.uniforms.uFade.value = this.fade; this.mesh.visible = this.fade > 0.01;
  }
  clear(): void { this.fade = 0; this.want = false; this.mesh.visible = false; }
  dispose(): void { this.geo.dispose(); this.mat.dispose(); }
}

// The body of the avalanche: a rolling wall of snow. One piece lies across the valley behind the player, two arms run down both
// sides of the valley past the player; the pieces push into each other, so there is no corner. Billows are pushed out of the surface by moving noise. Particles only dress its rim.
// Drawn twice: a solid core first, then only the powdery outline, blended. That keeps every billow in front of the one behind it.
import * as THREE from 'three';
import { FOG_APPLY, fogUniforms, lightUniforms, type FxLight } from './common';

/** Places along one piece, and in all: left arm, front, right arm. */
export const WALL_PART = 11, WALL_N = WALL_PART * 3;
const NOISE = /* glsl */`
float h31(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
// round heads of cloud: distance to the nearest of some wandering centres, so every billow is a dome with a crease around it
vec3 h33(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
const mat3 TURN = mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);   // so that the cells never line up with the wall
float dome(vec3 p) { p = TURN * p; vec3 i = floor(p), f = fract(p); float d = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = vec3(x, y, z), r = g + 0.05 + 0.9 * h33(i + g) - f; float e = dot(r, r); float h = clamp(0.5 + 0.5 * (d - e) / 0.10, 0.0, 1.0); d = mix(d, e, h) - 0.10 * h * (1.0 - h); }
  return clamp(1.0 - d, 0.0, 1.0); }`;
const VERT = /* glsl */`
precision highp float;
uniform vec4 uP[${WALL_N}]; uniform vec4 uD[${WALL_N}]; uniform float uRoll;   // place + height, inward direction + metres along the line
varying vec3 vP; varying vec3 vN; varying vec3 vL; varying vec3 vQ;   // vL = place in the rolling snow itself; vQ = billow, height 0..1, end of the arms
#include <fog_pars_vertex>
${NOISE}
vec3 shape(float part, float u, float a, out float lump, out vec3 up, out vec3 loc) {
  float f = clamp(u, 0.0, 1.0) * ${(WALL_PART - 1).toFixed(1)}, i = min(floor(f), ${(WALL_PART - 2).toFixed(1)}); f -= i; int k1 = int(part) * ${WALL_PART}, k = k1 + int(i);
  // smooth curve through the guide places
  int k0 = max(k - 1, k1), k3 = min(k + 2, k1 + ${WALL_PART - 1}); float f2 = f * f, f3 = f2 * f; vec4 w = vec4(-f + 2.0 * f2 - f3, 2.0 - 5.0 * f2 + 3.0 * f3, f + 4.0 * f2 - 3.0 * f3, f3 - f2) * 0.5;
  vec4 p = uP[k0] * w.x + uP[k] * w.y + uP[k + 1] * w.z + uP[k3] * w.w, d = uD[k0] * w.x + uD[k] * w.y + uD[k + 1] * w.z + uD[k3] * w.w; vec2 dir = normalize(d.xz + 1e-5); float H = p.w, th = a * 3.1416;
  // a breaking wave: steep and slightly overhanging towards the racers, long and flat behind
  float c = cos(th), s = sin(th); float in_ = (c > 0.0 ? c * 0.34 : c * 1.15) + 0.36 * s * s;
  vec3 n = normalize(vec3(dir.x * (c + 0.25 * s), s * 0.9 + 0.12, dir.y * (c + 0.25 * s))); up = n;
  // coordinates that travel with the snow, in metres: the face rolls over forwards and down
  loc = vec3(d.w, s * H + uRoll * 3.4, in_ * H + uRoll * 0.9);
  // heads of cloud on heads of cloud: big, middle and small ones, each riding on the one below
  float A = clamp(H / 16.0, 0.0, 1.0); vec3 q = loc / mix(4.5, 8.5, A);
  float b0 = dome(q), b1 = dome((TURN * q) * 2.4 + 3.1); lump = b0 * 0.62 + b1 * 0.38;
  lump = lump * lump * (3.0 - 2.0 * lump) * 0.5 + lump * 0.5;
  float big = 0.80 + 0.42 * n3(vec3(d.w * 0.05, uRoll * 0.22, 4.0));
  return p.xyz + (vec3(dir.x * in_, s, dir.y * in_) * big + n * (lump - 0.5) * 0.55) * H - vec3(0.0, 0.5 + 0.06 * H, 0.0);
}
void main() {
  vec3 up, t, l3, o; float l, l1; vec3 p = shape(position.z, position.x, position.y, l, up, l3), pu = shape(position.z, position.x + 0.006, position.y, l1, t, o), pa = shape(position.z, position.x, position.y + 0.008, l1, t, o);
  vec3 n = cross(pa - p, pu - p); n = dot(n, n) > 1e-12 ? normalize(n) : up; if (dot(n, up) < 0.0) n = -n;
  vP = p; vN = normalize(mix(n, up, 0.2)); vL = l3; vQ = vec3(l, sin(position.y * 3.1416), position.z > 0.5 && position.z < 1.5 ? 1.0 : smoothstep(1.0, 0.85, position.x));
  vec4 mvPosition = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
precision highp float;
uniform vec3 uSunDir, uSun, uAmb; uniform float uFade; varying vec3 vP; varying vec3 vN; varying vec3 vL; varying vec3 vQ;
#include <fog_pars_fragment>
${NOISE}
void main() {
  vec3 v = normalize(cameraPosition - vP), n = normalize(vN); if (dot(n, v) < 0.0) n = -n;
  float rim = abs(dot(n, v));
  // small billows on the big ones: three more sizes, from the height of the noise around this point
  vec3 q = vL * 0.62; float g0 = dome(q), g1 = dome((TURN * q) * 2.6 + 5.0), g = g0 * 0.6 + g1 * 0.4;
  vec3 dx = dFdx(vP), dy = dFdy(vP); vec3 r1 = cross(dy, n), r2 = cross(n, dx); float det = dot(dx, r1), rough = 0.25 + n3(vL * 0.16 + 7.0), hh = (g0 * 0.75 + g1 * 0.24) * rough;
  vec3 gr = (dFdx(hh) * r1 + dFdy(hh) * r2) * sign(det); float ad = abs(det) + 1e-7; n = normalize(n - clamp(gr / ad, -1.6, 1.6) + 1e-5);
  float al = mix(1.0, smoothstep(0.02, 0.30, rim + (g - 0.55) * 0.5), smoothstep(0.55, 0.9, vQ.y)) * smoothstep(0.0, 0.10, vQ.y) * uFade * vQ.z;
#ifdef SOFT
  if (al > 0.62 || al < 0.01) discard;
#else
  if (al <= 0.62) discard;
#endif
  float d = clamp(dot(n, uSunDir) * 0.55 + 0.45, 0.0, 1.0), h = clamp(vQ.y, 0.0, 1.0);
  // creases and the foot are darker, the crest is bright
  float ao = mix(0.30, 1.0, smoothstep(0.30, 0.84, vQ.x)) * mix(0.84, 1.04, smoothstep(0.2, 0.85, g)) * mix(0.50, 1.0, smoothstep(0.0, 0.85, h));
  vec3 alb = mix(vec3(0.66, 0.74, 0.88), vec3(0.97, 0.98, 1.0), smoothstep(0.25, 0.9, ao));
  float thin = pow(1.0 - rim, 2.0) * max(dot(-v, uSunDir), 0.0);
  vec3 col = alb * (uSun * (d * d * 1.35 + thin * 0.9) + uAmb * (0.80 + 0.30 * n.y)) * ao;
  gl_FragColor = vec4(col, 1.0);
  ${FOG_APPLY}
#ifdef SOFT
  gl_FragColor *= al / 0.62;
#endif
}`;

export class SnowWall {
  readonly mesh = new THREE.Group(); private readonly mats: THREE.ShaderMaterial[] = []; private readonly geo: THREE.BufferGeometry;
  /** Set these before every frame: place on the ground, height there, direction towards the racers. */
  readonly points = Array.from({ length: WALL_N }, () => ({ x: 0, y: 0, z: 0, h: 0, dx: 0, dz: 1 }));
  private readonly P = Array.from({ length: WALL_N }, () => new THREE.Vector4()); private readonly D = Array.from({ length: WALL_N }, () => new THREE.Vector4(0, 0, 1, 0));
  private readonly roll_ = { value: 0 }; private readonly fade_ = { value: 0 }; private fade = 0; private roll = 0; private want = false;
  constructor(light: FxLight, quality: 0 | 1 | 2) {
    const nu = [44, 66, 96][quality], na = [20, 30, 44][quality], pos: number[] = [], idx: number[] = [];
    for (let part = 0; part < 3; part++) {
    const base = pos.length / 3;
    for (let j = 0; j <= na; j++) for (let i = 0; i <= nu; i++) { const t = j / na; pos.push(i / nu, t < 0.74 ? t / 0.74 * 0.56 : 0.56 + (t - 0.74) / 0.26 * 0.44, part); }   // most rows on the side that is seen
    for (let j = 0; j < na; j++) for (let i = 0; i < nu; i++) { const k = base + j * (nu + 1) + i, m = k + nu + 1; idx.push(k, k + 1, m, k + 1, m + 1, m); }
    }
    const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    for (const soft of [false, true]) {
      const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, defines: soft ? { SOFT: 1 } : {}, fog: true, toneMapped: false, side: THREE.DoubleSide, uniforms: { ...fogUniforms(), ...lightUniforms(light), uP: { value: this.P }, uD: { value: this.D }, uRoll: this.roll_, uFade: this.fade_ },
        ...(soft ? { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } : {}) }); m.name = soft ? 'fx-snowwall-rim' : 'fx-snowwall';
      const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.name = m.name; o.renderOrder = soft ? 1 : 0; this.mats.push(m); this.mesh.add(o);
    }
    this.mesh.matrixAutoUpdate = false; this.mesh.visible = false; this.mesh.name = 'fx-snowwall';
  }
  /** Call after filling `points` for as long as the avalanche runs. grow 0..1 = how far it has risen. */
  show(grow: number): void {
    this.want = true; let along = 0;
    this.points.forEach((q, i) => { const o = this.points[i - 1]; if (i % WALL_PART === 0) along = 100 * (i / WALL_PART); else along += Math.hypot(q.x - o.x, q.z - o.z); this.P[i].set(q.x, q.y, q.z, Math.max(0.01, q.h * grow)); this.D[i].set(q.dx, 0, q.dz, along); });
  }
  update(dt: number): void {
    const on = this.want; if (dt > 0) this.want = false; this.roll += dt * 2.2;
    this.fade = Math.max(0, Math.min(1, this.fade + (on ? dt * 1.6 : -dt * 0.7)));
    // sinks back into the ground when it comes to rest
    if (!on) for (const p of this.P) p.w *= Math.exp(-0.5 * dt);
    this.roll_.value = this.roll % 256; this.fade_.value = this.fade; this.mesh.visible = this.fade > 0.01;
  }
  clear(): void { this.fade = 0; this.want = false; this.mesh.visible = false; }
  dispose(): void { this.geo.dispose(); for (const m of this.mats) m.dispose(); }
}

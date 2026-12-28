// Pooled particles, simulated on the CPU in typed arrays and drawn with one instanced call.
// Premultiplied alpha lets glowing (additive) and covering (smoke, snow) particles live in the same sorted draw call.
// Smoke and snow flipbooks store the light arriving from three directions, so they are relit with the real sun.
import * as THREE from 'three';
import { FOG_APPLY, LANE_FRAG, LANE_VERT, clamp01, fogUniforms, lightUniforms, rnd, rr, type FxLight } from './common';
import { LAYER, type FxAssets } from './assets';

export const LIT = 0, FIRE = 1, GLOW = 2;

/** How one kind of particle looks and moves. Pairs are random ranges. */
export interface Preset {
  mode: 0 | 1 | 2;
  layer: number;
  /** sprite cell (SPRITES layer) and how many variants follow it */
  cell?: number; cells?: number;
  /** flipbook: first and last frame over the life. loop = frames per second instead */
  frames?: [number, number]; framePow?: number; loop?: number;
  life: [number, number];
  /** radius in metres at birth and at death, pow < 1 = grows early */
  size: [number, number]; grow?: number; sizeVar?: number;
  color: [number, number, number]; alpha: number;
  /** share of the life for fading in, and where fading out begins */
  fadeIn?: number; fadeOut?: number;
  /** 0..1: thin parts vanish first towards the end */
  erode?: number;
  drag?: number; gravity?: number; lift?: number;
  spin?: number; upright?: boolean;
  /** seconds of motion the quad is stretched along (streaks) */
  stretch?: number; minStretch?: number;
  /** 0 = covers, 1 = glows */
  add?: number;
  heat?: number;
  /** 0 none, 1 bounce, 2 die on the ground, 3 slide along it */
  ground?: 0 | 1 | 2 | 3; bounce?: number;
  /** how much curling air moves it, m/s2 */
  curl?: number;
  /** distance in metres over which it blends into the ground, 0 = off */
  soft?: number;
  /** higher survives when the pool is full */
  prio?: number;
  /** fade when closer to the camera than size * near */
  near?: number;
  /** cools: colour goes towards deep red with age */
  cool?: boolean;
}

const VERT = /* glsl */`
precision highp float;
attribute vec4 a0, a1, a2, a3, a4, a5;
uniform vec3 uSunDir; uniform float uVeil; uniform vec4 uSleds[8];
${LANE_VERT}varying vec2 vUv; varying vec4 vCol; varying vec3 vW, vU, vH; varying vec2 vG;
flat varying vec4 vF;   // layer, mode, grid, frame
flat varying vec4 vP;   // additive, heat, erode, back light
varying vec2 vO; flat varying vec4 vS; flat varying float vK, vN;
#include <fog_pars_vertex>
void main() {
  vec4 mv = viewMatrix * vec4(a0.xyz, 1.0);
  float size = a0.w, dist = -mv.z;
  float pack = a2.y, grid = pack >= 64.0 ? 8.0 : 4.0; pack = mod(pack, 64.0);
  float mode = floor(pack / 16.0), layer = mod(pack, 16.0);
  float near = clamp((dist - 0.45) / max(size * a4.w, 0.25) - 0.25, 0.0, 1.0);
  vec2 c = position.xy; float al = a1.a, thin = near * a5.w;
  // far away the puffs of one jet of snow all lie on the same few pixels and would add up to a solid lump
  if (mode < 0.5 && layer == ${LAYER.SNOW}.0) al *= 1.0 - 0.72 * smoothstep(35.0, 105.0, dist);
  // powder between the camera and the driver turns thin around them, so it never hides the sled (window drawn per pixel, see below)
  vec3 hv = (viewMatrix * vec4(uHero, 1.0)).xyz; float gap = mv.z - hv.z, front = mode < 1.5 && hv.z < -1.0 ? smoothstep(-0.9 - 0.5 * size, 0.1, gap) : 0.0;
  vec2 r, u; vec3 axis = mat3(viewMatrix) * a3.xyz; float len = length(a3.xyz);
  float hu = size;
  if (len > 0.0) {
    // streak: the quad follows its motion across the screen
    vec2 d = axis.xy - mv.xy / min(mv.z, -0.1) * axis.z; float dl = length(d);
    u = dl > 1e-4 ? d / dl : vec2(0.0, 1.0); r = vec2(u.y, -u.x); hu = max(size, dl * 0.5);
  } else { float s = sin(a2.x), k = cos(a2.x); r = vec2(k, s); u = vec2(-s, k); }
  mv.xy += r * c.x * size + u * c.y * hu;
  vec3 wp = transpose(mat3(viewMatrix)) * mv.xyz + cameraPosition;
  // height above the ground, which may bend right under the puff (road and bank, half-pipe): its own slope towards +x, -x, +z and -z
  vG.y = thin; vG.x = wp.y - a4.x; vO = wp.xz - a0.xz; vS = vec4(floor(a5.x) / 1024.0, fract(a5.x) * 4.0, floor(a5.y) / 1024.0, fract(a5.y) * 4.0) - 2.0; vK = a4.z > 0.0 ? 1.0 / max(a4.z, size * a5.z) : 0.0;
  vec3 sv = mat3(viewMatrix) * uSunDir; vec3 l = vec3(dot(sv.xy, r), dot(sv.xy, u), sv.z);
  vW = max(vec3(dot(l, vec3(0.7071, 0.4082, 0.5774)), dot(l, vec3(-0.7071, 0.4082, 0.5774)), dot(l, vec3(0.0, -0.8165, 0.5774))), 0.0); vW *= vW;
  vec3 uv3 = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0), k = normalize(vec3(dot(uv3.xy, r), dot(uv3.xy, u), uv3.z + 0.35)); vU = max(vec3(dot(k, vec3(0.7071, 0.4082, 0.5774)), dot(k, vec3(-0.7071, 0.4082, 0.5774)), dot(k, vec3(0.0, -0.8165, 0.5774))), 0.0); vU *= vU;   // light of the sky, from above
  // light shining through thin parts, strongest when looking towards the sun
  float tow = max(dot(normalize(mv.xyz), sv), 0.0); float back = 0.20 + 0.42 * tow * tow * tow * tow;
  lane(mv); if (mode > 1.5) vR.z = 0.0;
  vH = vec3((mv.xy * (hv.z / min(mv.z, -0.1)) - hv.xy - vec2(0.0, 0.28)) / vec2(1.45, 1.5), front * (1.0 - 0.20 * uVeil));
  vUv = c * 0.5 + 0.5; vCol = vec4(a1.rgb, al); vF = vec4(layer, mode, grid, a2.z); vP = vec4(a3.w, a4.y, a2.w, back);
  vec4 mvPosition = mv; gl_Position = projectionMatrix * mv;
  // draw big soft puffs as if they were a little closer: hides hard cuts against the ground and sleds
  // but never in front of a driver they are really behind: that would paint them over the body and cut them off at its edge
  if (mode < 1.5 && a4.z > 0.0) {
    float lift = min(size * 0.95 + 0.1, dist * 0.35), cz = viewMatrix[0].z * a0.x + viewMatrix[1].z * a0.y + viewMatrix[2].z * a0.z + viewMatrix[3].z;
    for (int i = 0; i < 8; i++) if (uSleds[i].w > 0.5) { vec3 h = (viewMatrix * vec4(uSleds[i].xyz, 1.0)).xyz; float g = h.z - cz; if (h.z < -0.5 && g > 0.15) { float off = length(mv.xy * (h.z / min(mv.z, -0.1)) - h.xy); lift = mix(max(min(lift, g - 1.0), 0.0), lift, smoothstep(1.3 + size, 2.2 + size * 1.5, off)); } }
    vec4 q = projectionMatrix * vec4(mv.xy, mv.z + lift, 1.0); gl_Position.z = q.z / q.w * gl_Position.w; }
  // wide mist (avalanche, blown powder) close to the camera has no outline, only thicker and thinner parts
  vN = mode < 0.5 && a4.z > 1.5 ? smoothstep(0.10, 0.36, size / max(dist, 0.3)) : 0.0;
  if (al * thin < 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  #include <fog_vertex>
}`;

const FRAG = /* glsl */`
precision highp float; precision highp sampler2DArray;
uniform sampler2DArray tAtlas, tMotion; uniform vec3 uSun, uAmb;
${LANE_FRAG}varying vec2 vUv; varying vec4 vCol; varying vec3 vW, vU, vH; varying vec2 vG;
flat varying vec4 vF; flat varying vec4 vP; varying vec2 vO; flat varying vec4 vS; flat varying float vK, vN;
#include <fog_pars_fragment>
vec4 cell(vec2 uv, float f) { vec2 q = vec2(mod(f, vF.z), floor(f / vF.z)); vec2 e = vec2(1.5 * vF.z / 1024.0); uv = clamp(uv, e, 1.0 - e);
  return texture(tAtlas, vec3((q.x + uv.x) / vF.z, (q.y + 1.0 - uv.y) / vF.z, vF.x)); }
vec2 motion(vec2 uv, float f) { vec2 q = vec2(mod(f, 4.0), floor(f / 4.0)); vec2 m = texture(tMotion, vec3((q.x + clamp(uv.x, .02, .98)) / 4.0, (q.y + 1.0 - clamp(uv.y, .02, .98)) / 4.0, vF.x)).rg;
  return (m - 0.50196) * 0.5 * vec2(1.0, -1.0); }
void main() {
  float g = vK > 0.0 ? smoothstep(0.0, 1.0, (vG.x - vO.x * (vO.x > 0.0 ? vS.x : vS.y) - vO.y * (vO.y > 0.0 ? vS.z : vS.w)) * vK) * vG.y : vG.y; g *= 1.0 - vH.z * 0.92 * (1.0 - smoothstep(0.42, 1.25, length(vH.xy))); g *= clearing(); if (g <= 0.002) discard;
  vec4 t; float f0 = floor(vF.w), k = vF.w - f0;
  if (vF.z > 5.0) t = cell(vUv, f0);
  else {
    float f1 = min(f0 + 1.0, 15.0);
    t = mix(cell(vUv - motion(vUv, f0) * k, f0), cell(vUv + motion(vUv, f1) * (1.0 - k), f1), k);
  }
  // clouds that fill their picture would show its square edge: thin them out in a round, slightly uneven border
  if (vF.y < 1.5 && vF.z < 5.0) { vec2 q = vUv * 2.0 - 1.0; t.a *= 1.0 - smoothstep(0.80, 1.06, length(q) + (t.g - 0.4) * 0.16); }
  if (vN > 0.0) { float r = length(vUv * 2.0 - 1.0) + (t.g - 0.4) * 0.35; t.a *= mix(1.0, 1.0 - smoothstep(0.12, 0.95, r), vN); }
  float a = clamp((t.a - vP.z * (1.0 - 0.8 * vN)) / max(1.0 - vP.z, 0.05), 0.0, 1.0);
  // a cloud that thins out loses its edges first and its core last, like real mist (Beer's law); plain fading would look like glass
  vec3 col; float cover = vF.y < 0.5 ? vCol.a * (1.0 - pow(1.0 - min(a, 0.994), g * g)) : a * vCol.a * g;
  if (vF.y < 0.5) {
    float thin = 1.0 - t.a; float sun = dot(t.rgb, vW) + vP.w * thin * (0.35 + 0.65 * thin);
    sun = max(sun, 0.10) + (vF.x == ${LAYER.SNOW}.0 ? 0.26 + 0.16 * vP.w : vF.x == ${LAYER.BILLOW}.0 ? 0.24 : 0.07) * (0.55 + 0.45 * t.a);   // light bouncing about inside: spray is never darker than the snow it came from
    float sky = dot(t.rgb, vU), amb = 0.36 + 0.80 * sky; sun += 0.22 * sky * sky;
    col = vCol.rgb * (uSun * sun + uAmb * amb) * cover;
  } else if (vF.y < 1.5) {
    // fire: R = heat on a log scale, G = light on the soot. Ramp fitted to the simulated blackbody colours.
    float e = (exp2(t.r * 7.0) - 1.0) * 0.16 * vP.y;
    float lg = log2(max(e, 1e-3));
    vec3 fire = e * vec3(1.0, clamp(0.40 + 0.085 * lg, 0.16, 0.86), clamp(0.115 * pow(max(e, 1e-4), 0.42), 0.0, 0.6));
    fire = fire / (1.0 + max(fire.r - 5.0, 0.0) * 0.07);
    col = (vCol.rgb * (uSun * (t.g * 0.9 + vP.w * thinf(t.a)) + uAmb * (0.35 + 0.65 * t.b)) * a + fire * t.a) * vCol.a * g;
  } else { col = vCol.rgb * t.rgb * cover; }
  gl_FragColor = vec4(col, cover * (1.0 - vP.x));
  ${FOG_APPLY}
}`.replace('void main() {', 'float thinf(float a) { float t = 1.0 - a; return t * t; }\nvoid main() {');

const STRIDE = 24, BUCKETS = 1024;
/** Two slopes between -2 and 2 in one number. */
const pack2 = (a: number, b: number): number => Math.floor((Math.max(-1.99, Math.min(1.99, a)) + 2) * 1024) + (Math.max(-1.99, Math.min(1.99, b)) + 2) / 4;

export class Particles {
  readonly mesh: THREE.Mesh;
  readonly max: number;
  n = 0;
  peak = 0;
  // state per particle, dense: 0..n-1 are alive
  private readonly x: Float64Array; private readonly y: Float64Array; private readonly z: Float64Array;
  private readonly vx: Float32Array; private readonly vy: Float32Array; private readonly vz: Float32Array;
  private readonly age: Float32Array; private readonly life: Float32Array;
  private readonly s0: Float32Array; private readonly s1: Float32Array;
  private readonly cr: Float32Array; private readonly cg: Float32Array; private readonly cb: Float32Array; private readonly al: Float32Array;
  private readonly rot: Float32Array; private readonly spin: Float32Array; private readonly fr: Float32Array;
  // ground plane y = ga * x + gb * z + gc
  private readonly ha: Float32Array; private readonly hb: Float32Array;   // slope towards -x and -z; ga, gb = towards +x and +z
  private readonly ga: Float32Array; private readonly gb: Float32Array; private readonly gc: Float64Array;
  private readonly heat: Float32Array; private readonly phase: Float32Array;
  private readonly kind: Preset[];
  private readonly buf: Float32Array; private readonly ib: THREE.InstancedInterleavedBuffer;
  private readonly geo: THREE.InstancedBufferGeometry; private readonly mat: THREE.ShaderMaterial;
  private readonly head = new Int32Array(BUCKETS); private readonly next: Int32Array;
  private readonly fields: (Float32Array | Float64Array)[];
  // ground plane used by the next spawns
  pa = 0; pb = 0; pc = -1e6;
  // multipliers for the next spawns, reset with tint()
  private tr = 1; private tg = 1; private tb = 1; private ta = 1; private ts = 1; private tl = 1; private th = 1;
  windX = 0; windZ = 0;
  /** Middle of the watched driver, far below the ground when there is none. */
  readonly hero = new THREE.Vector3(0, -1e5, 0);
  /** A place on the road ahead that powder must not hide, w = how clear 0..1. */
  readonly lane = new THREE.Vector4(0, -1e5, 0, 0);
  /** Middle of every driver near the camera, w = 1 if seen in this frame. */
  private readonly sleds = Array.from({ length: 8 }, () => new THREE.Vector4());
  private readonly seen = new Uint8Array(8);
  sled(i: number, x: number, y: number, z: number): void { this.sleds[i].set(x, y, z, 1); this.seen[i] = 2; }
  /** 1 = the driver is inside the avalanche: clouds between camera and driver get thinner still, so a shape stays visible. */
  readonly veil = { value: 0 };

  constructor(assets: FxAssets, light: FxLight, max: number) {
    this.max = max;
    const f = (): Float32Array => new Float32Array(max), d = (): Float64Array => new Float64Array(max);
    this.x = d(); this.y = d(); this.z = d(); this.vx = f(); this.vy = f(); this.vz = f(); this.age = f(); this.life = f(); this.s0 = f(); this.s1 = f();
    this.cr = f(); this.cg = f(); this.cb = f(); this.al = f(); this.rot = f(); this.spin = f(); this.fr = f(); this.ga = f(); this.gb = f(); this.ha = f(); this.hb = f(); this.gc = d(); this.heat = f(); this.phase = f();
    this.fields = [this.x, this.y, this.z, this.vx, this.vy, this.vz, this.age, this.life, this.s0, this.s1, this.cr, this.cg, this.cb, this.al, this.rot, this.spin, this.fr, this.ga, this.gb, this.ha, this.hb, this.gc, this.heat, this.phase];
    this.kind = new Array<Preset>(max); this.next = new Int32Array(max);
    this.buf = new Float32Array(max * STRIDE);
    this.ib = new THREE.InstancedInterleavedBuffer(this.buf, STRIDE, 1); this.ib.setUsage(THREE.DynamicDrawUsage);
    const g = this.geo = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    for (let i = 0; i < 6; i++) g.setAttribute(`a${i}`, new THREE.InterleavedBufferAttribute(this.ib, 4, i * 4));
    g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog: true, premultipliedAlpha: true, side: THREE.DoubleSide, toneMapped: false,
      uniforms: { ...fogUniforms(), ...lightUniforms(light), tAtlas: { value: assets.atlas }, tMotion: { value: assets.motion }, uHero: { value: this.hero }, uVeil: this.veil, uLane: { value: this.lane }, uSleds: { value: this.sleds } },
    });
    this.mat.name = 'fx-particles'; this.mat.forceSinglePass = true;
    const m = this.mesh = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.renderOrder = 30; m.matrixAutoUpdate = false; m.name = 'fx-particles';
  }

  plane(a: number, b: number, c: number): void { this.pa = a; this.pb = b; this.pc = c; }
  /** Ground plane through a point with a normal. */
  planeAt(x: number, y: number, z: number, nx: number, ny: number, nz: number): void {
    if (ny < 0.2) ny = 0.2; this.pa = -nx / ny; this.pb = -nz / ny; this.pc = y - this.pa * x - this.pb * z;
  }
  tint(r = 1, g = 1, b = 1, alpha = 1, size = 1, life = 1, heat = 1): void { this.tr = r; this.tg = g; this.tb = b; this.ta = alpha; this.ts = size; this.tl = life; this.th = heat; }

  spawn(p: Preset, x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    let i = this.n;
    if (i >= this.max) {
      // full: replace the one that is closest to its end among a few, unless it is more important
      let best = -1, score = -1; const pr = p.prio ?? 1;
      for (let k = 0; k < 6; k++) { const j = (rnd() * this.n) | 0, q = this.kind[j].prio ?? 1; if (q > pr) continue; const s = this.age[j] / this.life[j] + (pr - q); if (s > score) { score = s; best = j; } }
      if (best < 0) return; i = best;
    } else this.n++;
    this.kind[i] = p; const v = p.sizeVar ?? 0.25, k = this.ts * (1 + (rnd() * 2 - 1) * v);
    this.x[i] = x; this.y[i] = y; this.z[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.age[i] = 0; this.life[i] = Math.max(0.02, rr(p.life[0], p.life[1]) * this.tl); this.s0[i] = p.size[0] * k; this.s1[i] = p.size[1] * k;
    this.cr[i] = p.color[0] * this.tr; this.cg[i] = p.color[1] * this.tg; this.cb[i] = p.color[2] * this.tb; this.al[i] = p.alpha * this.ta;
    this.rot[i] = p.upright ? 0 : rnd() * 6.2832; this.spin[i] = (rnd() * 2 - 1) * (p.spin ?? 0);
    this.fr[i] = p.cell !== undefined ? p.cell + ((rnd() * (p.cells ?? 1)) | 0) : p.loop ? rnd() * 15 : 0;
    this.ga[i] = this.ha[i] = this.pa; this.gb[i] = this.hb[i] = this.pb; this.gc[i] = this.pc; this.heat[i] = (p.heat ?? 1) * this.th; this.phase[i] = rnd() * 6.2832;
  }

  private kill(i: number): void {
    const l = --this.n; if (i === l) return;
    for (const f of this.fields) f[i] = f[l];
    this.kind[i] = this.kind[l];
  }

  step(dt: number): void {
    const { x, y, z, vx, vy, vz, age, life } = this;
    for (let i = this.n - 1; i >= 0; i--) {
      age[i] += dt; if (age[i] >= life[i]) { this.kill(i); continue; }
      const p = this.kind[i];
      const k = p.drag ? Math.exp(-p.drag * dt) : 1;
      let ax = 0, ay = (p.lift ?? 0) - (p.gravity ?? 0), az = 0;
      if (p.curl) {
        // cheap swirling air: a few sines of the position instead of a noise field
        const h = this.phase[i], t = age[i], c = p.curl;
        ax = Math.sin(y[i] * 0.9 + h + t * 2.1) * c + Math.sin(z[i] * 0.55 - t * 1.3) * c * 0.6; az = Math.cos(y[i] * 0.8 - h + t * 1.7) * c + Math.cos(x[i] * 0.6 + t * 1.1) * c * 0.6; ay += Math.sin(x[i] * 0.7 + z[i] * 0.5 + h) * c * 0.45;
      }
      const wx = this.windX, wz = this.windZ;
      vx[i] = (vx[i] - wx) * k + wx + ax * dt; vy[i] = vy[i] * k + ay * dt; vz[i] = (vz[i] - wz) * k + wz + az * dt;
      x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt; this.rot[i] += this.spin[i] * dt;
      if (p.ground) {
        const g = this.ga[i] * x[i] + this.gb[i] * z[i] + this.gc[i];
        if (y[i] < g) {
          if (p.ground === 2) { this.kill(i); continue; }
          y[i] = g;
          // speed relative to the slope decides the bounce
          const sl = this.ga[i] * vx[i] + this.gb[i] * vz[i], rel = vy[i] - sl;
          if (rel < 0) { vy[i] = sl - rel * (p.ground === 1 ? p.bounce ?? 0.4 : 0); const fr = p.ground === 1 ? 0.75 : 0.97; vx[i] *= fr; vz[i] *= fr; }
        }
      }
    }
    if (this.n > this.peak) this.peak = this.n;
  }

  private cursor = 0;
  /** Where the camera stood in the last frame and which way it looked (x z, x z). */
  private readonly eye = [0, 0, 0, 1];
  /** Big soft clouds travel far: a few at a time look up the real ground below them again, so they never cut into a slope that bends. */
  reground(height: (x: number, z: number, y: number) => number, budget: number): void {
    // only those that can be seen, so that every one of them has its turn a few times in its life
    const n = this.n, E = this.eye; for (let k = Math.min(n, budget * 8), left = budget; k > 0 && left > 0; k--) {
      const i = this.cursor = (this.cursor + 1) % n; if ((this.kind[i].soft ?? 0) < 1.5) continue;
      const x = this.x[i], z = this.z[i], ex = x - E[0], ez = z - E[1]; if (ex * E[2] + ez * E[3] < -4 || ex * ex + ez * ez > 8100) continue; left--;
      const y = this.y[i] + 4, h = height(x, z, y); if (h < -1e5) continue;
      // the lie of the ground around it as well: in the half-pipe and on banks it is not the one under the sled
      const w = Math.max(1, this.s1[i] * 0.6), to = (v: Float32Array, dx: number, dz: number, sign: number): void => { const q = height(x + dx, z + dz, y + w), a = (q - h) / w * sign; if (q > -1e5 && Math.abs(a) < 1.9) v[i] += (a - v[i]) * 0.7; };
      to(this.ga, w, 0, 1); to(this.ha, -w, 0, -1); to(this.gb, 0, w, 1); to(this.hb, 0, -w, -1);
      this.gc[i] = h - this.ga[i] * x - this.gb[i] * z;
    }
  }

  /** Sorts far to near and writes the instance buffer. */
  write(cam: THREE.PerspectiveCamera): void { { const m = cam.matrixWorld.elements, E = this.eye; E[0] = m[12]; E[1] = m[14]; E[2] = -m[8]; E[3] = -m[10]; } for (let i = 0; i < 8; i++) { if (this.seen[i] > 0) this.seen[i]--; else this.sleds[i].w = 0; }
    const e = cam.matrixWorldInverse.elements, zx = e[2], zy = e[6], zz = e[10], zw = e[14], head = this.head, next = this.next, n = this.n;
    head.fill(-1);
    const lg = BUCKETS / Math.log2(1 + 900);
    for (let i = 0; i < n; i++) {
      const d = -(zx * this.x[i] + zy * this.y[i] + zz * this.z[i] + zw);
      let b = d <= 0 ? 0 : (Math.log2(1 + d) * lg) | 0; if (b >= BUCKETS) b = BUCKETS - 1;
      if (d < -this.s1[i]) { next[i] = -2; continue; }      // behind the camera
      next[i] = head[b]; head[b] = i;
    }
    const o = this.buf; let w = 0;
    for (let b = BUCKETS - 1; b >= 0; b--) for (let i = head[b]; i >= 0; i = next[i]) {
      const p = this.kind[i], t = this.age[i] / this.life[i];
      const fi = p.fadeIn ?? 0.05, fo = p.fadeOut ?? 0.4;
      let a = fi > 0 ? clamp01(t / fi) : 1; if (t > fo) { const q = (t - fo) / (1 - fo); a *= 1 - q * q * (3 - 2 * q); }
      const gp = p.grow ?? 0.5, size = this.s0[i] + (this.s1[i] - this.s0[i]) * (gp === 0.5 ? Math.sqrt(t) : gp === 1 ? t : Math.pow(t, gp));
      let cr = this.cr[i], cg = this.cg[i], cb = this.cb[i];
      if (p.cool) { const q = 1 - t; cr *= 0.15 + 0.85 * q; cg *= q * q; cb *= q * q * q; }
      let fr = this.fr[i];
      if (p.loop) fr = (fr + this.age[i] * p.loop) % 15; else if (p.frames) fr = Math.min(15, p.frames[0] + (p.frames[1] - p.frames[0]) * Math.pow(t, p.framePow ?? 1));
      const sf = p.soft ?? 0;
      o[w] = this.x[i]; o[w + 1] = this.y[i]; o[w + 2] = this.z[i]; o[w + 3] = size;
      o[w + 4] = cr; o[w + 5] = cg; o[w + 6] = cb; o[w + 7] = this.al[i];
      o[w + 8] = this.rot[i]; o[w + 9] = p.layer + p.mode * 16 + (p.cell !== undefined ? 64 : 0); o[w + 10] = fr; o[w + 11] = (p.erode ?? 0) * t;
      if (p.stretch) {
        const s = p.stretch, sp = Math.hypot(this.vx[i], this.vy[i], this.vz[i]) || 1, m = Math.min(Math.max(s, (p.minStretch ?? 0) * size / sp), 0.75 / sp);
        o[w + 12] = this.vx[i] * m; o[w + 13] = this.vy[i] * m; o[w + 14] = this.vz[i] * m;
      } else { o[w + 12] = 0; o[w + 13] = 0; o[w + 14] = 0; }
      o[w + 15] = p.add ?? 0;
      o[w + 16] = this.ga[i] * this.x[i] + this.gb[i] * this.z[i] + this.gc[i]; o[w + 17] = this.heat[i]; o[w + 18] = sf; o[w + 19] = p.near ?? 1.1;
      o[w + 20] = pack2(this.ga[i], this.ha[i]); o[w + 21] = pack2(this.gb[i], this.hb[i]); o[w + 22] = p.mode === 0 ? 0.3 : 0; o[w + 23] = a;
      w += STRIDE;
    }
    this.geo.instanceCount = w / STRIDE; this.mesh.visible = w > 0;
    if (w > 0) { this.ib.clearUpdateRanges(); this.ib.addUpdateRange(0, w); this.ib.needsUpdate = true; }
  }

  clear(): void { this.n = 0; this.geo.instanceCount = 0; this.mesh.visible = false; this.kind.fill(undefined as unknown as Preset); }
  dispose(): void { this.geo.dispose(); this.mat.dispose(); this.mesh.removeFromParent(); }
}
export { LAYER };

// Pressed runner grooves behind every sled. One instanced mesh for all sleds, each runner owns a ring of segments.
import * as THREE from 'three';
import { FOG_APPLY, HASH, fogUniforms, lightUniforms, type FxLight } from './common';

const VERT = /* glsl */`
precision highp float;
attribute vec4 p0, p1, sd, inf;   // points with half width, side vectors (xz of both ends), born / kind / start distance / strength at both ends (packed)
uniform float uTime, uLife;
varying vec2 vUv; varying float vLen; varying float vFade; varying float vFar; flat varying vec2 vK; varying vec3 vSide;
#include <fog_pars_vertex>
void main() {
  float e = position.y; vec4 p = mix(p0, p1, e); vec2 s = mix(sd.xy, sd.zw, e);
  vec3 dir = p1.xyz - p0.xyz; float len = length(dir);
  vec3 side = vec3(s.x, 0.0, s.y); side.y = 0.0;
  vec3 wp = p.xyz + side * position.x * p.w;
  float age = uTime - inf.x;
  float s0 = floor(inf.w * 0.5), str = mix(s0 / 255.0, inf.w - s0 * 2.0, e);
  vFade = min(str * clamp(1.0 - age / uLife, 0.0, 1.0) * 1.8, 1.0);
  vUv = vec2(position.x, e); vLen = inf.z + e * len; vK = vec2(inf.y, p.w); vSide = vec3(side.x, 0.0, side.z);
  vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
  float d = length(mvPosition.xyz); vFade *= 1.0 - smoothstep(70.0, 150.0, d); vFar = smoothstep(8.0, 42.0, d);
  // pulled towards the camera a little, so the snow surface never swallows it
  mvPosition.xyz *= 1.0 - min(0.05 + d * 0.004, 0.5) / max(d, 0.6);
  gl_Position = projectionMatrix * mvPosition; if (vFade < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
precision highp float;
uniform vec3 uSunDir, uSun, uAmb;
varying vec2 vUv; varying float vLen; varying float vFade; varying float vFar; flat varying vec2 vK; varying vec3 vSide;
#include <fog_pars_fragment>
${HASH}
void main() {
  // cross section: flat pressed floor, steep walls, soft raised edges. slope = d(height)/d(side)
  float x = vUv.x, n = vnoise(vec2(vLen * 2.3, x * 3.0 + vK.y * 40.0)) - 0.5, n2 = vnoise(vec2(vLen * 9.0, x * 7.0)) - 0.5;
  float wob = x + n * mix(0.10, 0.30, vK.x), ax = abs(wob);
  float wall = smoothstep(0.30, 0.48, ax) * (1.0 - smoothstep(0.52, 0.68, ax)), berm = smoothstep(0.62, 0.74, ax) * (1.0 - smoothstep(0.78, 1.0, ax));
  float slope = sign(wob) * (wall * 1.15 - berm * 0.75) + n2 * mix(0.25, 0.8, vK.x) * (1.0 - smoothstep(0.7, 1.0, ax));
  float floorS = 1.0 - smoothstep(0.34, 0.5, ax);
  vec3 side = normalize(vSide + vec3(1e-5, 0.0, 0.0)); vec3 nrm = normalize(vec3(0.0, 1.0, 0.0) - side * slope);
  float flatL = max(uSunDir.y, 0.0), dl = max(dot(nrm, uSunDir), 0.0) - flatL;
  float edge = 1.0 - smoothstep(0.82, 1.0, abs(x));
  // the runner floor is packed and lies in the shadow of its own wall when the sun is low
  float shade_ = floorS * 0.52 * (1.0 - flatL) * (0.86 + 0.28 * n);
  // both walls lie deeper than the snow around them, so they are never brighter than it; only crumbs on the rim catch a little light, and only close by
  float dark = clamp(-dl * 0.95 + shade_ + wall * 0.16, 0.0, 0.62), lit = clamp(dl, 0.0, 0.5) * smoothstep(-0.15, 0.45, n2 + n * 0.6) * (1.0 - vFar);
  float a = vFade * edge; dark *= a; lit *= a;
  vec3 shade = uAmb * vec3(0.62, 0.74, 0.92) + uSun * 0.10;
  gl_FragColor = vec4(shade * dark + uSun * lit * 0.13, dark);
  ${FOG_APPLY}
}`;
const ST = 16, RAMP = 4;

export class Tracks {
  readonly mesh: THREE.Mesh;
  private readonly buf: Float32Array; private readonly ib: THREE.InstancedInterleavedBuffer; private readonly geo: THREE.InstancedBufferGeometry; private readonly mat: THREE.ShaderMaterial;
  private readonly head: Int32Array; private readonly open: Uint8Array; private readonly dist: Float32Array;
  private readonly last: Float64Array;       // x y z sx sz w per runner
  private readonly was: Float32Array; private readonly ramp: Uint8Array;   // strength at the last point; a groove begins and ends shallow
  private dirtyLo = 1e9; private dirtyHi = -1;

  constructor(light: FxLight, private readonly runners: number, private readonly seg: number, life: number) {
    const n = runners * seg; this.buf = new Float32Array(n * ST); this.head = new Int32Array(runners); this.open = new Uint8Array(runners); this.dist = new Float32Array(runners); this.last = new Float64Array(runners * 6); this.was = new Float32Array(runners); this.ramp = new Uint8Array(runners);
    this.ib = new THREE.InstancedInterleavedBuffer(this.buf, ST, 1); this.ib.setUsage(THREE.DynamicDrawUsage);
    const g = this.geo = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    ['p0', 'p1', 'sd', 'inf'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(this.ib, 4, i * 4)));
    g.instanceCount = n;
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, premultipliedAlpha: true, depthWrite: false, fog: true, side: THREE.DoubleSide, toneMapped: false, uniforms: { ...fogUniforms(), ...lightUniforms(light), uLife: { value: life } } });
    this.mat.name = 'fx-tracks'; this.mat.forceSinglePass = true;
    const m = this.mesh = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.renderOrder = 4; m.matrixAutoUpdate = false; m.name = 'fx-tracks';
  }

  /** half = half width in metres, plough 0..1 = torn up by drifting */
  add(r: number, x: number, y: number, z: number, sx: number, sz: number, half: number, plough: number, strength: number, now: number, spacing: number): void {
    const L = this.last, l = r * 6;
    if (!this.open[r]) { this.open[r] = 1; L[l] = x; L[l + 1] = y; L[l + 2] = z; L[l + 3] = sx; L[l + 4] = sz; L[l + 5] = half; this.was[r] = 0; this.ramp[r] = 0; this.start(r); }
    const dx = x - L[l], dy = y - L[l + 1], dz = z - L[l + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d > 6) { this.open[r] = 0; return; }        // teleported
    const i = r * this.seg + this.head[r], o = i * ST, b = this.buf, deep = Math.min(1, strength) * Math.min(1, (this.ramp[r] + 1) / RAMP);
    b[o] = L[l]; b[o + 1] = L[l + 1]; b[o + 2] = L[l + 2]; b[o + 3] = L[l + 5]; b[o + 4] = x; b[o + 5] = y; b[o + 6] = z; b[o + 7] = half;
    b[o + 8] = L[l + 3]; b[o + 9] = L[l + 4]; b[o + 10] = sx; b[o + 11] = sz; b[o + 12] = now; b[o + 13] = plough; b[o + 14] = this.dist[r]; b[o + 15] = Math.floor(this.was[r] * 255) * 2 + deep;
    this.touch(i);
    if (d >= spacing) { this.dist[r] = (this.dist[r] + d) % 512; L[l] = x; L[l + 1] = y; L[l + 2] = z; L[l + 3] = sx; L[l + 4] = sz; L[l + 5] = half; this.was[r] = deep; if (this.ramp[r] < RAMP) this.ramp[r]++; this.start(r); }
  }
  private start(r: number): void { this.head[r] = (this.head[r] + 1) % this.seg; const i = r * this.seg + this.head[r]; this.buf[i * ST + 15] = 0; this.touch(i); }
  private touch(i: number): void { if (i < this.dirtyLo) this.dirtyLo = i; if (i > this.dirtyHi) this.dirtyHi = i; }
  /** In the air or on rails: the groove stops here. */
  lift(r: number): void {
    if (!this.open[r]) return; this.open[r] = 0;
    for (let k = 0; k < RAMP; k++) { const i = r * this.seg + (this.head[r] - k + this.seg) % this.seg, o = i * ST + 15, w = this.buf[o]; if (w <= 0) continue; const s0 = Math.floor(w * 0.5) / 255, s1 = w - Math.floor(w * 0.5) * 2; this.buf[o] = Math.floor(Math.min(s0, (k + 1) / RAMP) * 255) * 2 + Math.min(s1, k / RAMP); this.touch(i); }
    this.start(r);
  }
  flush(): void {
    if (this.dirtyHi < 0) return;
    if (this.ib.updateRanges.length > 12) { this.ib.clearUpdateRanges(); this.dirtyLo = 0; this.dirtyHi = this.runners * this.seg - 1; }   // not drawn for a while
    this.ib.addUpdateRange(this.dirtyLo * ST, (this.dirtyHi - this.dirtyLo + 1) * ST); this.ib.needsUpdate = true; this.dirtyLo = 1e9; this.dirtyHi = -1;
  }
  clear(): void { this.buf.fill(0); this.open.fill(0); this.dirtyLo = 0; this.dirtyHi = this.runners * this.seg - 1; }
  dispose(): void { this.geo.dispose(); this.mat.dispose(); this.mesh.removeFromParent(); }
}

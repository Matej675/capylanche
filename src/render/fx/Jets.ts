// Exhaust flames: quads that turn around their axis towards the camera, with a flame drawn in the shader.
import * as THREE from 'three';
import { FOG_APPLY, HASH, fogUniforms, type FxLight } from './common';

const VERT = /* glsl */`
precision highp float;
attribute vec4 j0, j1, j2;   // origin + half width, direction * length + seed, colour + kind
varying vec2 vUv; flat varying vec4 vC; flat varying float vS; varying float vSee;
#include <fog_pars_vertex>
void main() {
  vec3 o = (viewMatrix * vec4(j0.xyz, 1.0)).xyz, d = mat3(viewMatrix) * j1.xyz; float len = length(d); vec3 a = d / max(len, 1e-4);
  vec3 see = normalize(o); vec3 r = cross(a, see); float s = length(r); r = s > 1e-3 ? r / s : vec3(1.0, 0.0, 0.0);
  // seen from behind the flame would shrink to nothing: keep some length on screen
  vec3 up = normalize(mix(cross(see, r) * -sign(dot(cross(see, r), a) + 1e-5) * -1.0, a, clamp(s * 1.6, 0.0, 1.0)));
  float l = len * mix(0.55, 1.0, clamp(s * 1.4, 0.0, 1.0));
  vec3 p = o + r * position.x * j0.w + up * (position.y * 1.12 - 0.12) * l;
  vUv = vec2(position.x, position.y); vC = j2; vS = j1.w; vSee = s;
  vec4 mvPosition = vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
  // depth of a point a little nearer: otherwise the snow cuts the flame off in a straight line. Not when seen from the front, there the rider hides the flame
  { float near = mix(4.6, 0.3, smoothstep(-0.1, 0.35, dot(a, see))); vec4 q = projectionMatrix * vec4(p * (1.0 - min(0.7, near / max(length(p), 0.1)) * smoothstep(0.0, 0.55, position.y)), 1.0); gl_Position.z = q.z / q.w * gl_Position.w; }
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
precision highp float;
uniform float uTime; varying vec2 vUv; flat varying vec4 vC; flat varying float vS; varying float vSee;
#include <fog_pars_fragment>
${HASH}
void main() {
  float y = vUv.y, t = uTime * 9.0 + vS * 17.0;
  // the gas sways from side to side, more the further it gets, and eddies eat into it
  float sway = (vnoise(vec2(vS * 7.0, y * 2.1 - t * 0.8)) - 0.5) * 0.9 * y;
  float x = vUv.x + sway;
  float n = vnoise(vec2(x * 2.6 + vS * 9.0, y * 3.4 - t)) * 0.5 + vnoise(vec2(x * 5.6 - vS * 5.0, y * 7.5 - t * 1.6)) * 0.32 + vnoise(vec2(x * 12.0 + vS, y * 15.0 - t * 2.3)) * 0.18;
  // body: opens quickly behind the nozzle, then breaks up into licking tongues
  float w = 0.46 + 0.36 * smoothstep(0.0, 0.35, y);
  float hot = (1.0 - abs(x) / w) * (1.0 - 0.35 * y) + (n - 0.5) * (0.5 + 1.9 * y) - 0.62 * y * y;
  float body = smoothstep(0.0, 0.62, hot) * smoothstep(0.0, 0.035, y) * (1.0 - smoothstep(0.8, 1.0, y));
  float core = smoothstep(0.55, 1.05, hot) * (1.0 - smoothstep(0.16, 0.66, y)) * smoothstep(0.0, 0.05, y);
  float edge = 1.0 - smoothstep(0.8, 1.0, abs(vUv.x));
  vec3 col = vC.rgb * (body * (0.35 + 0.95 * body * n)) * 1.15 + mix(vC.rgb, vec3(length(vC.rgb)), 0.72) * core;
  if (vC.a > 0.5) { // rocket motor: blue-white root and shock diamonds
    float dia = pow(max(cos(y * 26.0 - 0.6), 0.0), 3.0) * (1.0 - smoothstep(0.0, 0.62, y)) * (1.0 - smoothstep(0.0, 0.34, abs(vUv.x)));
    col += vec3(7.0, 4.6, 2.4) * dia + vec3(0.7, 1.6, 5.0) * (1.0 - smoothstep(0.03, 0.22, y)) * body * 0.8;
  }
  col *= edge;
  gl_FragColor = vec4(col, 0.0);
  ${FOG_APPLY}
}`;
const ST = 12;

export class Jets {
  readonly mesh: THREE.Mesh;
  private n = 0;
  private readonly buf: Float32Array; private readonly ib: THREE.InstancedInterleavedBuffer; private readonly geo: THREE.InstancedBufferGeometry; private readonly mat: THREE.ShaderMaterial;
  constructor(light: FxLight, private readonly max: number) {
    this.buf = new Float32Array(max * ST); this.ib = new THREE.InstancedInterleavedBuffer(this.buf, ST, 1); this.ib.setUsage(THREE.DynamicDrawUsage);
    const g = this.geo = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    ['j0', 'j1', 'j2'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(this.ib, 4, i * 4))); g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, premultipliedAlpha: true, depthWrite: false, fog: true, side: THREE.DoubleSide, toneMapped: false, uniforms: { ...fogUniforms(), uTime: light.time } });
    this.mat.name = 'fx-jets'; this.mat.forceSinglePass = true;
    const m = this.mesh = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.renderOrder = 31; m.matrixAutoUpdate = false; m.visible = false; m.name = 'fx-jets';
  }
  /** Valid for one frame. dir must be a unit vector. */
  add(x: number, y: number, z: number, dx: number, dy: number, dz: number, len: number, half: number, r: number, g: number, b: number, rocket: boolean, seed: number): void {
    if (this.n >= this.max) return; const o = this.n++ * ST, q = this.buf;
    q[o] = x; q[o + 1] = y; q[o + 2] = z; q[o + 3] = half; q[o + 4] = dx * len; q[o + 5] = dy * len; q[o + 6] = dz * len; q[o + 7] = seed; q[o + 8] = r; q[o + 9] = g; q[o + 10] = b; q[o + 11] = rocket ? 1 : 0;
  }
  flush(): void {
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.ib.clearUpdateRanges(); this.ib.addUpdateRange(0, this.n * ST); this.ib.needsUpdate = true; } this.n = 0;
  }
  dispose(): void { this.geo.dispose(); this.mat.dispose(); this.mesh.removeFromParent(); }
}

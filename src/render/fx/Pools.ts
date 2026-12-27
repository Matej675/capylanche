// Coloured light that flames, drift sparks and rockets throw on the snow below them: soft flat spots, laid on the slope, new every frame.
import * as THREE from 'three';
import { FOG_APPLY, HASH, fogUniforms, type FxLight } from './common';

const VERT = /* glsl */`
precision highp float;
attribute vec4 q0, q1, q2;   // centre + half width, direction * half length (x, z) + slope (x, z), colour + seed
varying vec2 vUv; flat varying vec4 vC;
#include <fog_pars_vertex>
void main() {
  float len = max(length(q1.xy), 1e-3); vec2 d = q1.xy / len, s = vec2(d.y, -d.x), o = d * position.y * len + s * position.x * q0.w;
  vUv = position.xy; vC = q2; vec4 mvPosition = viewMatrix * vec4(q0.x + o.x, q0.y + dot(o, q1.zw), q0.z + o.y, 1.0);
  // only its depth moves towards the camera: a bump in the snow must never cut the spot off in a hard line
  float e = length(mvPosition.xyz); gl_Position = projectionMatrix * mvPosition; vec4 n = projectionMatrix * vec4(mvPosition.xyz * (1.0 - min(0.9 + e * 0.01, e * 0.4) / max(e, 0.5)), 1.0); gl_Position.z = n.z / n.w * gl_Position.w;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
precision highp float;
uniform float uTime; varying vec2 vUv; flat varying vec4 vC;
#include <fog_pars_fragment>
${HASH}
void main() {
  float r = length(vUv); if (r > 1.0) discard; float f = 1.0 - r * r;
  gl_FragColor = vec4(vC.rgb * f * f * (0.82 + 0.36 * vnoise(vec2(uTime * 23.0, vC.a * 31.0))), 0.0);
  ${FOG_APPLY}
}`;
const ST = 12;

export class Pools {
  readonly mesh: THREE.Mesh;
  private n = 0;
  private readonly buf: Float32Array; private readonly ib: THREE.InstancedInterleavedBuffer; private readonly geo: THREE.InstancedBufferGeometry; private readonly mat: THREE.ShaderMaterial;
  constructor(light: FxLight, private readonly max: number) {
    this.buf = new Float32Array(max * ST); this.ib = new THREE.InstancedInterleavedBuffer(this.buf, ST, 1); this.ib.setUsage(THREE.DynamicDrawUsage);
    const g = this.geo = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    ['q0', 'q1', 'q2'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(this.ib, 4, i * 4))); g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, premultipliedAlpha: true, depthWrite: false, fog: true, side: THREE.DoubleSide, toneMapped: false, uniforms: { ...fogUniforms(), uTime: light.time } });
    this.mat.name = 'fx-pools'; this.mat.forceSinglePass = true;
    const m = this.mesh = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.renderOrder = 6; m.matrixAutoUpdate = false; m.visible = false; m.name = 'fx-pools';
  }
  /** Valid for one frame. dx, dz = unit direction the spot is drawn out along; a, b = slope of the ground in x and z. */
  add(x: number, y: number, z: number, half: number, dx: number, dz: number, long: number, a: number, b: number, r: number, g: number, bl: number, seed: number): void {
    if (this.n >= this.max) return; const o = this.n++ * ST, q = this.buf;
    q[o] = x; q[o + 1] = y; q[o + 2] = z; q[o + 3] = half; q[o + 4] = dx * long; q[o + 5] = dz * long; q[o + 6] = a; q[o + 7] = b; q[o + 8] = r; q[o + 9] = g; q[o + 10] = bl; q[o + 11] = seed;
  }
  flush(): void {
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.ib.clearUpdateRanges(); this.ib.addUpdateRange(0, this.n * ST); this.ib.needsUpdate = true; } this.n = 0;
  }
  dispose(): void { this.geo.dispose(); this.mat.dispose(); this.mesh.removeFromParent(); }
}

// Falling snow in a box that travels with the camera (all on the GPU) and wind streaks at the screen edges.
import * as THREE from 'three';
import { FOG_APPLY, fogUniforms, lightUniforms, reseed, rnd, type FxLight } from './common';

const SNOW_V = /* glsl */`
precision highp float;
attribute vec4 s0;      // random place in the box, size class
uniform vec3 uBox, uDrift, uSunDir; uniform vec4 uCamVel; uniform float uTime, uAmount, uBlur, uPx;
varying vec2 vUv; varying float vA; varying float vB; varying float vSharp;
#include <fog_pars_vertex>
void main() {
  float k = s0.w; vec3 sw = vec3(sin(uTime * (0.9 + k) + s0.x * 40.0), 0.0, cos(uTime * (0.7 + s0.y) + s0.z * 40.0)) * 0.35;
  vec3 dr = uDrift * (0.75 + 0.5 * fract(k * 7.3));
  vec3 q = fract(s0.xyz + (dr + sw - cameraPosition) / uBox) - 0.5; vec3 rel = q * uBox; rel.y += 1.0;
  vec3 v = mat3(viewMatrix) * rel; float d = -v.z;
  // motion blur: the flake as seen by the moving camera during the exposure
  vec3 st = mat3(viewMatrix) * (uCamVel.xyz) * -uCamVel.w;
  float size = mix(0.011, 0.034, k * k); 
  // a flake drawn out into a streak must be at least two or three pixels wide, or it breaks up into a row of dots (even more so in the half-size speed blur)
  float fat = max(size, d * mix(0.9, 2.5, smoothstep(0.05, 0.5, length(st))) / (uPx * projectionMatrix[1][1]) * 2.0), thinner = size / fat; size = fat;
  vec2 a = st.xy - v.xy / min(v.z, -0.3) * st.z; float l = length(a); vec2 u = l > 1e-4 ? a / l : vec2(0.0, 1.0); l = min(l, 1.6);
  float blur = 1.0 + 2.2 * (1.0 - smoothstep(0.8, 3.2, d)); size *= blur;
  v.xy += vec2(u.y, -u.x) * position.x * size + u * position.y * (size + l * 0.5);
  vec3 e = abs(q) * 2.0; float edge = 1.0 - smoothstep(0.72, 1.0, max(e.x, max(e.y, e.z)));
  vA = edge * smoothstep(2.4, 6.0, d) / (0.55 + 0.45 * blur) / (1.0 + l * 0.9 / (size * 5.0)); vA *= mix(1.0, thinner, 0.75);
  float tow = max(dot(normalize(v), mat3(viewMatrix) * uSunDir), 0.0); vB = 0.7 + 1.6 * tow * tow * tow;
  vUv = position.xy; vSharp = blur;
  vec4 mvPosition = vec4(v, 1.0); gl_Position = projectionMatrix * mvPosition;
  // where the speed blur smears the picture a thin flake would only leave a scratchy patch
  vA *= 1.0 - uBlur * smoothstep(0.30, 0.70, length(gl_Position.xy / max(gl_Position.w, 0.01)));
  if (vA < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  #include <fog_vertex>
}`;
const SNOW_F = /* glsl */`
precision highp float; uniform vec3 uSun, uAmb; varying vec2 vUv; varying float vA; varying float vB; varying float vSharp;
#include <fog_pars_fragment>
void main() {
  float r = dot(vUv, vUv); float a = (1.0 - smoothstep(0.15, 1.0, r)) * vA * 0.95; if (a < 0.004) discard;
  gl_FragColor = vec4((uSun * 0.62 * vB + uAmb * 0.95) * a, a);
  ${FOG_APPLY}
}`;
const LINE_V = /* glsl */`
precision highp float; attribute vec4 s0; uniform float uTime, uAspect, uPx; uniform vec4 uP; varying vec2 vUv; varying float vA;
void main() {
  // streaks run past the camera on the surface of a wide tunnel, so the middle of the screen stays clear
  float sp = 0.9 + 0.8 * s0.y, t = fract(s0.x + uTime * sp * (0.9 + 0.9 * uP.y)), cyc = floor(s0.x + uTime * sp * (0.9 + 0.9 * uP.y));
  float an = (s0.z + fract(cyc * 0.618)) * 6.28318, r = mix(1.9, 3.4, s0.w); vec2 dir = vec2(cos(an) * uAspect, sin(an) * 0.92 + 0.08);
  float len = mix(1.6, 3.6, s0.y) * (1.0 + uP.y * 0.7), z = mix(-15.0, 1.5, t); vec3 p = vec3(dir * r, min(z - (position.y * 0.5 + 0.5) * len, -0.5));   // an end behind the camera would turn the streak into a patch
 
  vec2 n = normalize(vec2(-dir.y, dir.x)); float wide = mix(0.0045, 0.009, s0.w) * (1.0 + uP.y * 0.6) * max(1.0, -p.z * 0.30), least = 3.4 * -p.z / (uPx * projectionMatrix[1][1]);
  // the speed blur works at half size: a line thinner than that would break up into dots, so it gets wider and paler instead
  p.xy += n * position.x * max(wide, least);
  vUv = position.xy; vA = uP.x * smoothstep(0.0, 0.25, t) * smoothstep(0.4, 2.0, -p.z) * min(1.0, wide / least);
  gl_Position = projectionMatrix * vec4(p, 1.0);
  // only towards the left and right edges: never scratches over the sled or the road in front of it
  vec2 e = gl_Position.xy / max(gl_Position.w, 0.01); vA *= smoothstep(0.42, 1.0, length(vec2(e.x, e.y * 0.45)));
}`;
const LINE_F = /* glsl */`
precision highp float; uniform vec3 uTint; varying vec2 vUv; varying float vA;
void main() { vec2 q = max(1.0 - vUv * vUv, 0.0); float a = q.x * q.x * q.y * q.y * vA; gl_FragColor = vec4(uTint * a, a * 0.55); }`;

function quads(n: number, seed: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(n * 4); reseed(seed); for (let i = 0; i < a.length; i++) a[i] = rnd();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('s0', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = 0; return g;
}

export class Weather {
  readonly snow: THREE.Mesh; readonly lines: THREE.Mesh;
  private readonly sm: THREE.ShaderMaterial; private readonly lm: THREE.ShaderMaterial;
  private readonly drift = new THREE.Vector3(); private readonly vel = new THREE.Vector4(0, 0, 0, 0.02); private readonly last = new THREE.Vector3(); private have = false;
  private readonly box = new THREE.Vector3(34, 20, 34);
  private wx = 0; private wz = 0; private la = 0; private lb = 0; private want = 0; private wantB = 0;
  constructor(light: FxLight, private readonly flakes: number, private readonly streaks: number) {
    const o = { transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false } as const;
    this.sm = new THREE.ShaderMaterial({ ...o, fog: true, vertexShader: SNOW_V, fragmentShader: SNOW_F, uniforms: { ...fogUniforms(), ...lightUniforms(light), uBox: { value: this.box }, uDrift: { value: this.drift }, uCamVel: { value: this.vel }, uAmount: { value: 0 }, uBlur: { value: 0 }, uPx: { value: 800 } } });
    this.lm = new THREE.ShaderMaterial({ ...o, vertexShader: LINE_V, fragmentShader: LINE_F, depthTest: false, uniforms: { uTime: light.time, uPx: { value: 800 }, uAspect: { value: 1.6 }, uP: { value: new THREE.Vector4() }, uTint: { value: new THREE.Vector3(1, 1, 1) } } });
    this.sm.name = 'fx-snowfall'; this.lm.name = 'fx-lines'; this.sm.forceSinglePass = this.lm.forceSinglePass = true;
    this.snow = new THREE.Mesh(quads(flakes, 77), this.sm); this.lines = new THREE.Mesh(quads(streaks, 99), this.lm);
    this.lines.onBeforeRender = this.snow.onBeforeRender = r => { this.sm.uniforms.uPx.value = this.lm.uniforms.uPx.value = r.getRenderTarget()?.height ?? r.domElement.height; };
    this.snow.renderOrder = 32; this.lines.renderOrder = 40; this.snow.name = 'fx-snowfall'; this.lines.name = 'fx-lines';
    for (const m of [this.snow, this.lines]) { m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; }
  }
  snowfall(amount: number, wx: number, wz: number): void { this.wx = wx; this.wz = wz; const n = Math.round(this.flakes * Math.min(1, Math.max(0, amount || 0))); (this.snow.geometry as THREE.InstancedBufferGeometry).instanceCount = n; this.snow.visible = n > 0; }
  speed(amount: number, boost: boolean): void { this.want = amount; this.wantB = boost ? 1 : 0; }
  update(dt: number, cam: THREE.PerspectiveCamera, light: FxLight): void {
    const b = this.box, d = this.drift; d.x = d.x + this.wx * dt; d.y -= 1.9 * dt; d.z = d.z + this.wz * dt;
    const p = cam.matrixWorld.elements;
    if (dt > 1e-5) {
      let vx = (p[12] - this.last.x) / dt, vy = (p[13] - this.last.y) / dt, vz = (p[14] - this.last.z) / dt; const s = Math.hypot(vx, vy, vz);
      if (!this.have || s > 120) vx = vy = vz = 0;
      const k = this.have ? Math.min(1, dt * 12) : 1; this.vel.x += (vx - this.wx - this.vel.x) * k; this.vel.y += (vy + 1.9 - this.vel.y) * k; this.vel.z += (vz - this.wz - this.vel.z) * k; this.have = true;
    }
    this.last.set(p[12], p[13], p[14]); void b;
    this.la += (this.want - this.la) * Math.min(1, dt * 6); this.lb += (this.wantB - this.lb) * Math.min(1, dt * 7);
    const a = this.la, u = this.lm.uniforms; this.lines.visible = a > 0.02; (this.lines.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.round(this.streaks * Math.min(1, 0.35 + a * 0.65));
    (u.uP.value as THREE.Vector4).set(a * (0.34 + 0.3 * this.lb), this.lb, 0, 0); u.uAspect.value = cam.aspect;
    (u.uTint.value as THREE.Vector3).set(light.ambient.r * 0.9 + light.sun.r * 0.55, light.ambient.g * 0.9 + light.sun.g * 0.55, light.ambient.b * 0.9 + light.sun.b * 0.55);
  }
  /** How strong the speed blur of the picture is, 0..1. */
  set blur(v: number) { this.sm.uniforms.uBlur.value = v; }
  clear(): void { this.want = this.la = this.lb = 0; this.lines.visible = false; this.have = false; }
  dispose(): void { for (const m of [this.snow, this.lines]) { m.geometry.dispose(); m.removeFromParent(); } this.sm.dispose(); this.lm.dispose(); }
}

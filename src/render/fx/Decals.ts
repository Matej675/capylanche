// Marks on the ground: scorched craters that stay, glowing light pools and dust rings that run outwards.
// Each decal is a small grid laid over the terrain, so it follows bumps and slopes. One draw call for all.
import * as THREE from 'three';
import { FOG_APPLY, HASH, fogUniforms, lightUniforms, rnd, type FxLight } from './common';
import type { FxAssets } from './assets';

export const MARK = { crater: 0, glow: 1, ring: 2, soot: 3, crack: 4 } as const;

const VERT = /* glsl */`
precision highp float;
attribute vec4 d0, d1;    // uv, born, life  /  kind, seed, strength, radius
attribute vec3 col;
uniform float uTime;
varying vec2 vUv; varying vec2 vT; flat varying vec4 vD; flat varying vec3 vC; varying float vGap;
#include <fog_pars_vertex>
void main() {
  vUv = d0.xy; float age = uTime - d0.z; vT = vec2(age, clamp(age / d0.w, 0.0, 1.0)); vD = d1; vC = col; vGap = step(-1e5, position.y);
  vec4 mvPosition = viewMatrix * vec4(position, 1.0); float d = length(mvPosition.xyz);
  mvPosition.xyz *= 1.0 - min(0.06 + d * 0.004, 0.6) / max(d, 0.7);
  gl_Position = projectionMatrix * mvPosition; if (age > d0.w || d0.w <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
precision highp float;
uniform sampler2D tDecal; uniform vec3 uSunDir, uSun, uAmb; uniform float uTime;
varying vec2 vUv; varying vec2 vT; flat varying vec4 vD; flat varying vec3 vC; varying float vGap;
#include <fog_pars_fragment>
${HASH}
void main() {
  if (vGap < 0.99) discard;
  vec2 p = vUv * 2.0 - 1.0; float r = length(p); if (r > 1.0) discard;
  float t = vT.y; vec3 add = vec3(0.0); vec3 cov = vec3(0.0); float a = 0.0;
  if (vD.x < 0.5 || (vD.x > 2.5 && vD.x < 3.5)) {
    // crater: normal and soot from a picture, turned by a random angle
    float s = sin(vD.y), c = cos(vD.y); vec2 q = mat2(c, s, -s, c) * p; vec4 m = texture2D(tDecal, q * 0.5 + 0.5);
    float fade = (1.0 - smoothstep(0.75, 1.0, t)) * vD.z;
    vec2 n = (vec2(m.b, m.a) * 2.0 - 1.0) * (vD.x < 0.5 ? 1.0 : 0.25); n = mat2(c, -s, s, c) * n;
    vec3 nrm = normalize(vec3(n.x, 1.0, -n.y)); float dl = max(dot(nrm, uSunDir), 0.0) - max(uSunDir.y, 0.0);
    float hole = 1.0 - smoothstep(0.22, 0.55, m.g); if (vD.x > 1.0) hole = 0.0;
    float dark = clamp(-dl * 0.8 + hole * 0.35, 0.0, 0.7), soot = min(m.r * 1.05, 0.94);
    vec3 sootC = vec3(0.020, 0.017, 0.016) * (uSun * (0.35 + max(dl, 0.0)) + uAmb);
    // blend: shadowed snow first, soot on top
    a = 1.0 - (1.0 - dark) * (1.0 - soot); cov = uAmb * vec3(0.55, 0.68, 0.9) * dark * (1.0 - soot) + sootC * soot; add = uSun * clamp(dl, 0.0, 0.6) * 0.42 * (1.0 - soot);
    // embers in the middle right after the blast
    float em = vnoise(q * 17.0 + 3.0) * vnoise(q * 41.0); add += vec3(4.0, 0.9, 0.12) * smoothstep(0.30, 0.52, em) * soot * exp(-vT.x * 1.3) * (1.0 - smoothstep(0.2, 0.62, r)) * 1.6;
    a *= fade; cov *= fade; add *= fade;
  } else if (vD.x < 1.5) {
    // light pool: warm light on the snow
    float f = 1.0 - r; add = vC * f * f * (0.6 + 0.4 * f) * vD.z * pow(1.0 - t, 1.7) * (0.85 + 0.15 * sin(uTime * 61.0 + vD.y));
  } else if (vD.x < 2.5) {
    // dust ring running outwards
    float e = 1.0 - pow(1.0 - t, 2.4), ang = atan(p.y, p.x), n = vnoise(vec2(ang * 5.0 + vD.y, t * 3.0)) * 0.6 + vnoise(vec2(ang * 17.0, vD.y + t * 4.0)) * 0.4;
    float R0 = e * 0.9, w = mix(0.05, 0.20, t), q = (r - R0 + (n - 0.5) * 0.10) / w; float ring = exp(-q * q) * (q > 0.0 ? exp(-q * 2.5) : 1.0) * (1.0 - t) * (0.5 + n);
    a = clamp(ring * vD.z, 0.0, 0.85); cov = vC * (uSun * 0.55 + uAmb * 0.9) * a;
  } else {
    // cracks in the ice: dark blue veins with bright edges, growing outwards
    float ang = atan(p.y, p.x) + vD.y, v = 9.0;
    for (int i = 0; i < 3; i++) { float k = 5.0 + float(i) * 4.0, c = ang / 6.28318 * k + (vnoise(vec2(r * 6.0 + float(i) * 9.0, vD.y)) - 0.5) * 1.3; float d = abs(fract(c) - 0.5) / k * r * 6.28318; v = min(v, d + float(i) * 0.004 + step(1.0 - float(i) * 0.22, r) * 0.1); }
    float g = 1.0 - smoothstep(0.0, 0.05, abs(r - 0.34 - 0.06 * vnoise(vec2(ang * 3.0, 1.0))) + 0.02); v = min(v, mix(9.0, 0.004, g));
    float grow = smoothstep(r - 0.08, r + 0.02, min(vT.x * 5.0, 1.0)), fade = (1.0 - smoothstep(0.8, 1.0, t)) * (1.0 - smoothstep(0.75, 1.0, r)) * grow * vD.z;
    float ln = (1.0 - smoothstep(0.006, 0.016, v)) * fade, hl = (smoothstep(0.008, 0.018, v) - smoothstep(0.018, 0.04, v)) * fade;
    a = ln * 0.85; cov = vec3(0.012, 0.05, 0.09) * (uSun + uAmb) * a; add = (uSun * 0.35 + uAmb * 0.55) * hl * 0.5;
  }
  gl_FragColor = vec4(cov + add, a);
  ${FOG_APPLY}
}`;
const G = 10, V = (G + 1) * (G + 1), ST = 12;

export class Decals {
  readonly mesh: THREE.Mesh;
  private readonly buf: Float32Array; private readonly ib: THREE.InterleavedBuffer; private readonly geo: THREE.BufferGeometry; private readonly mat: THREE.ShaderMaterial;
  private stay = 0; private brief = 0; private until = 0; private dirty = false;

  /** marks = craters that stay (oldest is replaced), flashes = short lived glows and rings */
  constructor(assets: FxAssets, light: FxLight, private readonly marks: number, private readonly flashes: number, private readonly ground: (x: number, z: number, y: number) => number) {
    const n = marks + flashes; this.buf = new Float32Array(n * V * ST); this.ib = new THREE.InterleavedBuffer(this.buf, ST); this.ib.setUsage(THREE.DynamicDrawUsage);
    const g = this.geo = new THREE.BufferGeometry(), idx: number[] = [];
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(this.ib, 3, 0)); g.setAttribute('d0', new THREE.InterleavedBufferAttribute(this.ib, 4, 3)); g.setAttribute('d1', new THREE.InterleavedBufferAttribute(this.ib, 4, 7));
    // colour is packed into the free slot of the vertex, see write()
    const col = new THREE.BufferAttribute(new Float32Array(n * V * 3), 3); col.setUsage(THREE.DynamicDrawUsage); g.setAttribute('col', col);
    for (let d = 0; d < n; d++) for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const a = d * V + j * (G + 1) + i, b = a + 1, c = a + G + 1; idx.push(a, c, b, b, c, c + 1); }
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, premultipliedAlpha: true, depthWrite: false, fog: true, side: THREE.DoubleSide, toneMapped: false, uniforms: { ...fogUniforms(), ...lightUniforms(light), tDecal: { value: assets.decal } } });
    this.mat.name = 'fx-decals'; this.mat.forceSinglePass = true;
    const m = this.mesh = new THREE.Mesh(g, this.mat); m.frustumCulled = false; m.renderOrder = 5; m.matrixAutoUpdate = false; m.visible = false; m.name = 'fx-decals';
  }

  add(kind: number, x: number, y: number, z: number, radius: number, life: number, strength: number, r: number, g: number, b: number, now: number): void {
    const stays = kind === MARK.crater || kind === MARK.soot || kind === MARK.crack;
    const slot = stays ? this.stay++ % this.marks : this.marks + this.brief++ % this.flashes, seed = rnd() * 6.2832, col = this.geo.getAttribute('col') as THREE.BufferAttribute, c = col.array as Float32Array;
    let ref = this.ground(x, z, y); if (!Number.isFinite(ref)) ref = y;
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) {
      const v = slot * V + j * (G + 1) + i, o = v * ST, u = i / G, w = j / G, px = x + (u * 2 - 1) * radius, pz = z - (w * 2 - 1) * radius;
      let h = this.ground(px, pz, ref + 0.5); if (!Number.isFinite(h) || Math.abs(h - ref) > radius * 1.3 + 1) h = -1e6;
      this.buf[o] = px; this.buf[o + 1] = h; this.buf[o + 2] = pz; this.buf[o + 3] = u; this.buf[o + 4] = w; this.buf[o + 5] = now; this.buf[o + 6] = life; this.buf[o + 7] = kind; this.buf[o + 8] = seed; this.buf[o + 9] = strength; this.buf[o + 10] = radius;
      c[v * 3] = r; c[v * 3 + 1] = g; c[v * 3 + 2] = b;
    }
    this.ib.addUpdateRange(slot * V * ST, V * ST); this.ib.needsUpdate = true; col.addUpdateRange(slot * V * 3, V * 3); col.needsUpdate = true;
    this.until = Math.max(this.until, now + life); this.mesh.visible = true; this.dirty = true;
  }
  update(now: number): void {
    if (this.dirty && now > this.until) { this.mesh.visible = false; this.dirty = false; }
  }
  /** After the upload the ranges can be forgotten. */
  uploaded(): void { this.ib.clearUpdateRanges(); (this.geo.getAttribute('col') as THREE.BufferAttribute).clearUpdateRanges(); }
  clear(): void { this.buf.fill(0); this.ib.clearUpdateRanges(); this.ib.needsUpdate = true; this.mesh.visible = false; this.dirty = false; this.until = 0; this.stay = this.brief = 0; }
  dispose(): void { this.geo.dispose(); this.mat.dispose(); this.mesh.removeFromParent(); }
}

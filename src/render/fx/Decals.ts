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
  // pools of light are wide and only light: they float higher, so that a curved wall of ice never cuts into them
  mvPosition.xyz *= 1.0 - min(0.06 + d * 0.004 + (d1.x > 0.5 && d1.x < 1.5 ? d1.w * 0.07 : d1.w * 0.012), 1.3) / max(d, 1.6);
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
    float s = sin(vD.y), c = cos(vD.y); vec2 q = mat2(c, s, -s, c) * p; vec4 m = texture2D(tDecal, vec2(0.5 + 0.5 * q.x, 0.5 - 0.5 * q.y));
    float fade = (1.0 - smoothstep(0.75, 1.0, t)) * vD.z;
    vec2 n = (vec2(m.b, m.a) * 2.0 - 1.0) * (vD.x < 0.5 ? 1.0 : 0.25); n = mat2(c, -s, s, c) * n;
    vec3 nrm = normalize(vec3(n.x, 1.0, -n.y)); float dl = max(dot(nrm, uSunDir), 0.0) - max(uSunDir.y, 0.0);
    float hole = 1.0 - smoothstep(0.22, 0.55, m.g); if (vD.x > 1.0) hole = 0.0;
    float dark = clamp(-dl * 0.8 + hole * 0.35, 0.0, 0.7), soot = min(m.r * 1.05, 0.94);
    vec3 sootC = vec3(0.020, 0.017, 0.016) * (uSun * (0.35 + max(dl, 0.0)) + uAmb);
    // blend: shadowed snow first, soot on top
    a = 1.0 - (1.0 - dark) * (1.0 - soot); cov = uAmb * vec3(0.55, 0.68, 0.9) * dark * (1.0 - soot) + sootC * soot; add = uSun * clamp(dl, 0.0, 0.6) * 0.42 * (1.0 - soot);
    // small embers in the soot right after the blast, each with its own size and life, over a breath of heat
    { float near = 1.0 - smoothstep(0.12, 0.62, r), em = 0.0;
      for (int i = 0; i < 2; i++) { vec2 g = q * vD.w / (i == 0 ? 0.21 : 0.11) + float(i) * 7.3 + vD.y, id = floor(g); float k = h21(id), z = mix(0.07, 0.24, h21(id + 3.7)); vec2 o = fract(g) - 0.5 - (vec2(h21(id + 7.1), h21(id + 19.3)) - 0.5) * 0.5; o *= vec2(1.0 + k, 1.6 - k);
        em += step(0.66, k) * (1.0 - smoothstep(z * 0.35, z, length(o))) * exp(-vT.x * mix(0.8, 2.6, h21(id + 11.9))) * (0.75 + 0.25 * sin(uTime * (9.0 + 14.0 * k) + k * 40.0)); }
      add += (vec3(6.5, 1.5, 0.2) * em + vec3(0.26, 0.045, 0.005) * vnoise(q * 9.0) * exp(-vT.x * 2.2) * near) * soot * near; }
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
    // shattered ice: straight cracks with sharp kinks run out from the hit, splinters break off between them, crushed ice in the middle
    float ang = atan(p.y, p.x), px = 0.7 * (fwidth(p.x) + fwidth(p.y)), ln = 0.0, fine = 0.0; const float K = 9.0;
    for (int i = -1; i <= 1; i++) {
      float id = mod(floor(ang / 6.28318 * K) + float(i) + K, K), h = h11(id * 7.13 + vD.y), h2 = h11(id * 3.71 + vD.y * 5.0 + 2.0), da = ang - (id + 0.5 + (h - 0.5) * 0.75) / K * 6.28318; da -= 6.28318 * floor(da / 6.28318 + 0.5);
      float al = r * cos(da), ac = r * sin(da); if (al < 0.0) continue;
      float e = al * 6.0, f = al * 17.0, k0 = floor(e), k1 = floor(f), kink = (mix(h11(k0 + id * 31.0), h11(k0 + 1.0 + id * 31.0), fract(e)) - 0.5) * 0.13 * min(1.0, al * 4.0) + (mix(h11(k1 + id * 17.0), h11(k1 + 1.0 + id * 17.0), fract(f)) - 0.5) * 0.035 * min(1.0, al * 6.0);
      float len = mix(0.5, 0.97, h2), w = 0.0075 * (1.0 - al / len) + 0.0008, d = abs(ac - kink);
      if (al < len) ln = max(ln, (1.0 - smoothstep(w, w + px, d)) * min(1.0, (w + px * 0.35) / px));
      // one branch on each crack
      float rb = mix(0.2, 0.45, h), sg = h2 > 0.5 ? 1.0 : -1.0, db = abs(ac - kink - sg * (al - rb) * mix(0.45, 0.9, h)); if (al > rb && al < rb + 0.32) { float wb = 0.0035 * (1.0 - (al - rb) / 0.32) + 0.0006; ln = max(ln, (1.0 - smoothstep(wb, wb + px, db)) * 0.8 * min(1.0, (wb + px * 0.35) / px)); }
      // splinter edges: straight pieces between neighbouring cracks
      for (int j = 0; j < 2; j++) { float R0 = (j == 0 ? 0.20 : 0.42) * mix(0.8, 1.25, h11(id * 11.0 + float(j) * 5.0 + vD.y)); if (h11(id * 5.0 + float(j) * 9.0 + vD.y) > 0.35 && abs(da) < 0.42) ln = max(ln, (1.0 - smoothstep(0.003, 0.003 + px, abs(al + da * R0 * (h - 0.5) * 1.2 - R0))) * 0.6 * min(1.0, 0.008 / px)); }
    }
    float grow = smoothstep(r - 0.08, r + 0.02, min(vT.x * 5.0, 1.0)), fade = (1.0 - smoothstep(0.8, 1.0, t)) * grow * vD.z;
    fine = (1.0 - smoothstep(0.03, 0.26, r + (vnoise(p * 14.0 + vD.y) - 0.5) * 0.22)) * (0.35 + 0.65 * vnoise(p * 60.0)) + (1.0 - smoothstep(0.1, 0.7, r)) * 0.10;
    a = clamp(ln * 0.9 + fine * 0.55, 0.0, 0.92) * fade; cov = (uSun * 0.62 + uAmb * 1.1) * vec3(0.88, 0.97, 1.0) * a;
  }
  gl_FragColor = vec4(cov + add, a);
  ${FOG_APPLY}
}`;
const G = 10, V = (G + 1) * (G + 1), ST = 12, TMP = new Float32Array(V);

export class Decals {
  readonly mesh: THREE.Mesh;
  private readonly buf: Float32Array; private readonly ib: THREE.InterleavedBuffer; private readonly geo: THREE.BufferGeometry; private readonly mat: THREE.ShaderMaterial;
  private stay = 0; private brief = 0; private until = 0; private dirty = false;

  /** marks = craters that stay (oldest is replaced), flashes = short lived glows and rings */
  constructor(assets: FxAssets, light: FxLight, private readonly marks: number, private readonly flashes: number, private readonly ground: (x: number, z: number, y: number) => number) {
    const n = marks + flashes; this.buf = new Float32Array(n * V * ST); this.ib = new THREE.InterleavedBuffer(this.buf, ST); this.ib.setUsage(THREE.DynamicDrawUsage);
    const g = this.geo = new THREE.BufferGeometry(), idx: number[] = [];
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(this.ib, 3, 0)); g.setAttribute('d0', new THREE.InterleavedBufferAttribute(this.ib, 4, 3)); g.setAttribute('d1', new THREE.InterleavedBufferAttribute(this.ib, 4, 7));
    const col = new THREE.BufferAttribute(new Float32Array(n * V * 3), 3); col.setUsage(THREE.DynamicDrawUsage); g.setAttribute('col', col);
    // light first, soot on top of it: a black crater does not light up
    for (let e = 0; e < n; e++) for (let j = 0, d = (e + marks) % n; j < G; j++) for (let i = 0; i < G; i++) { const a = d * V + j * (G + 1) + i, b = a + 1, c = a + G + 1; idx.push(a, c, b, b, c, c + 1); }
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
    // the drawn road runs in straight pieces, in a hollow above the exact height: lie on those pieces, not below them
    const H = (i: number, j: number): number => this.buf[(slot * V + j * (G + 1) + i) * ST + 1]; for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) TMP[j * (G + 1) + i] = H(i, j) < -1e5 ? H(i, j) : Math.max(H(i, j), i && i < G ? (H(i - 1, j) + H(i + 1, j)) / 2 : -1e6, j && j < G ? (H(i, j - 1) + H(i, j + 1)) / 2 : -1e6);
    for (let v = 0; v < V; v++) this.buf[(slot * V + v) * ST + 1] = TMP[v];
    this.ib.addUpdateRange(slot * V * ST, V * ST); this.ib.needsUpdate = true; col.addUpdateRange(slot * V * 3, V * 3); col.needsUpdate = true;
    this.until = Math.max(this.until, now + life); this.mesh.visible = true; this.dirty = true;
  }
  update(now: number): void {
    if (this.dirty && now > this.until) { this.mesh.visible = false; this.dirty = false; }
  }
  clear(): void { this.buf.fill(0); this.ib.clearUpdateRanges(); this.ib.needsUpdate = true; this.mesh.visible = false; this.dirty = false; this.until = 0; this.stay = this.brief = 0; }
  dispose(): void { this.geo.dispose(); this.mat.dispose(); this.mesh.removeFromParent(); }
}

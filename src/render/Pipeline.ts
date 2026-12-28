// Renderer + post-processing in as few full-screen passes as possible (tablet GPUs are fill-rate bound):
//   scene -> HDR target with MSAA -> bloom (4 small levels) -> speed blur at half size, only when fast -> one final pass:
//   bloom, exposure, filmic curve, colour grade, vignette, dithering.
// The internal resolution is dynamic: the target is allocated once and only part of it is used, so changing the
// resolution costs nothing.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { defaultLook, type Look } from './look';
import { installFog } from './fog';

export type Quality = 'low' | 'medium' | 'high';
export interface QualitySettings { maxPixels: number; minScale: number; samples: number; bloomLevels: number; radialSamples: number; mirror: number; shadowSize: number; level: 0 | 1 | 2 }
export const QUALITY: Record<Quality, QualitySettings> = {
  low: { maxPixels: 1000 * 626, minScale: 0.7, samples: 0, bloomLevels: 3, radialSamples: 0, mirror: 0, shadowSize: 1024, level: 0 },
  medium: { maxPixels: 1300 * 813, minScale: 0.68, samples: 2, bloomLevels: 4, radialSamples: 6, mirror: 11, shadowSize: 1536, level: 1 },
  high: { maxPixels: 1680 * 1051, minScale: 0.62, samples: 4, bloomLevels: 5, radialSamples: 8, mirror: 14, shadowSize: 2048, level: 2 },
};

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const DOWN = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform vec2 uScale; uniform float uThreshold; uniform bool uFirst;
vec3 s(vec2 o) { vec2 u = min(vUv * uScale + o * uTexel, uScale - uTexel * 0.5); return min(texture2D(tSrc, u).rgb, vec3(24.0)); }
void main() {
  // 13-tap: stable under motion, no flicker from tiny sparkles
  vec3 a = s(vec2(-2.,-2.)), b = s(vec2(0.,-2.)), c = s(vec2(2.,-2.)), d = s(vec2(-2.,0.)), e = s(vec2(0.)), f = s(vec2(2.,0.)), g = s(vec2(-2.,2.)), h = s(vec2(0.,2.)), i = s(vec2(2.,2.));
  vec3 j = s(vec2(-1.,-1.)), k = s(vec2(1.,-1.)), l = s(vec2(-1.,1.)), m = s(vec2(1.,1.));
  vec3 q = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  if (uFirst) { float y = max(q.r, max(q.g, q.b)); float soft = clamp(y - uThreshold + 0.4, 0.0, 0.8); soft = soft * soft / 1.6; q *= max(soft, y - uThreshold) / max(y, 1e-4); q /= 1.0 + max(q.r, max(q.g, q.b)) * 0.08; }
  gl_FragColor = vec4(q, 1.0);
}`;
const UP = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uWeight;
void main() {
  vec2 o = uTexel; vec3 q = texture2D(tSrc, vUv).rgb * 4.0;
  q += (texture2D(tSrc, vUv + vec2(o.x, 0.)).rgb + texture2D(tSrc, vUv - vec2(o.x, 0.)).rgb + texture2D(tSrc, vUv + vec2(0., o.y)).rgb + texture2D(tSrc, vUv - vec2(0., o.y)).rgb) * 2.0;
  q += texture2D(tSrc, vUv + o).rgb + texture2D(tSrc, vUv - o).rgb + texture2D(tSrc, vUv + vec2(o.x, -o.y)).rgb + texture2D(tSrc, vUv + vec2(-o.x, o.y)).rgb;
  gl_FragColor = vec4(q / 16.0 * uWeight, 1.0);
}`;
// Speed blur towards the vanishing point, at half size and in two passes: a short blur fills the gaps between the samples of the long one, so a
// snowflake becomes one streak and not a row of copies.
const SPEED = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel, uScale, uCenter; uniform float uRadial, uAspect, uSpan;
void main() {
  vec2 p = vUv - uCenter; float r2 = dot(p * vec2(uAspect, 1.0), p * vec2(uAspect, 1.0)), m = smoothstep(0.06, 0.55, r2) * uRadial; vec3 a = vec3(0.0); float w = 0.0;
  for (int i = 0; i < RADIAL; i++) { float t = float(i) / float(RADIAL) * uSpan; vec3 c = texture2D(tSrc, clamp((vUv - p * m * 0.17 * t) * uScale, uTexel, uScale - uTexel)).rgb; float k = 1.0 / (1.0 + 0.6 * max(c.r, max(c.g, c.b))); a += c * k; w += k; }
  gl_FragColor = vec4(a / w, 1.0);
}`;
const FINAL = /* glsl */`
precision highp float; varying vec2 vUv;
uniform sampler2D tColor, tBloom, tSpeed; uniform vec2 uScale, uTexel; uniform float uTime, uAspect;
uniform float uExposure, uBloom, uVignette, uSat, uContrast, uWarmth, uRadial, uFlash, uFade, uChroma, uSharp;
uniform vec3 uShadows, uHighlights; uniform vec2 uCenter;
vec3 tex(vec2 u) { return texture2D(tColor, clamp(u * uScale, uTexel, uScale - uTexel)).rgb; }
// AgX by Troy Sobotka, polynomial fit by Benjamin Wrensch
vec3 agxC(vec3 x) { vec3 x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
vec3 film(vec3 c) {
  const mat3 A = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  const mat3 B = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  c = A * max(c, vec3(0.0)); c = clamp((log2(max(c, vec3(1e-10))) + 12.47393) / 16.5, 0.0, 1.0); c = agxC(c);
  // punchy look: a kart racer, not a documentary
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = pow(max(c, vec3(0.0)), vec3(1.32)); l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = l + 1.32 * (c - l);
  c = B * c; return max(c, vec3(0.0));
}
#if MIRROR > 0
// Reflections on smooth ice: follow the mirrored line of sight through the depth buffer until it meets something.
uniform sampler2D tDepth; uniform mat4 uProj, uProjInv; uniform vec3 uGround; uniform vec2 uNearFar; uniform float uFlat;
float eye(vec2 u) { float d = texture2D(tDepth, clamp(u * uScale, uTexel, uScale - uTexel)).r; return uNearFar.x * uNearFar.y / (uNearFar.y - (uNearFar.y - uNearFar.x) * d); }
vec2 onScreen(vec3 q) { vec4 c = uProj * vec4(q, 1.0); return c.xy / c.w * 0.5 + 0.5; }
vec3 place(vec2 u) { vec4 c = uProjInv * vec4(u * 2.0 - 1.0, 0.0, 1.0); vec3 V = normalize(c.xyz / c.w); return V * (eye(u) / -V.z); }
vec3 mirror(vec2 uv, vec3 col, float m) {
  vec4 c = uProjInv * vec4(uv * 2.0 - 1.0, 0.0, 1.0); vec3 V = normalize(c.xyz / c.w); float z = eye(uv); vec3 P = V * (z / -V.z), R = reflect(V, uGround);
  // the mirror is a flat one: where the ice really bends (the walls of a half-pipe) it fades out instead of cutting wedges
  vec2 o = uTexel / uScale * 3.0; vec3 X = place(uv + vec2(o.x, 0.0)) - P, Y = place(uv + vec2(0.0, o.y)) - P; m *= smoothstep(0.94, 0.985, abs(dot(normalize(cross(X, Y)), uGround))); m *= mix(1.0 - smoothstep(9.0, 17.0, z), 1.0, uFlat); if (m < 0.02) return col;
  float a = 0.0, b = 0.10 + 0.018 * z; bool hit = false; vec2 u = uv; int back = 3;
  for (int i = 0; i < MIRROR + 2; i++) {
    vec3 q = P + R * b; u = onScreen(q);
    // a long step that left the picture: go half of it back, there may have been something just inside the edge
    if (q.z > -0.15 || u.x < 0.0 || u.x > 1.0 || u.y > 1.0 || u.y < 0.0) { if (back-- == 0) break; b = (a + b) * 0.5; continue; }
    float dz = -q.z - eye(u); if (dz > 0.0 && dz < 0.7 + b * 0.55) { hit = true; break; }
    a = b; b *= 1.5;
  }
  if (!hit) return col;
  for (int i = 0; i < 6; i++) { float k = (a + b) * 0.5; vec3 q = P + R * k; u = onScreen(q); if (-q.z > eye(u)) b = k; else a = k; }
  // a line of sight that only slips past behind something thin (a wire, a pole's edge) is no reflection
  vec3 e = P + R * b; u = onScreen(e); float miss = smoothstep(0.05 + 0.012 * b, 0.10 + 0.03 * b, -e.z - eye(u)); if (miss > 0.99) return col;
  // the ice is not a perfect mirror: its own pattern bends the picture, and it blurs with height
  float l = dot(col, vec3(0.3333)); u.x += (l - 0.4) * 0.006; float s = 0.0015 + 0.012 * clamp(b * 0.12, 0.0, 1.0);
  vec4 h = texture2D(tColor, u * uScale) * 0.4 + texture2D(tColor, clamp(u + vec2(s * 0.3, s), 0.0, 1.0) * uScale) * 0.3 + texture2D(tColor, clamp(u - vec2(s * 0.3, s), 0.0, 1.0) * uScale) * 0.3;
  float f = 0.46 + 0.50 * pow(1.0 - clamp(dot(-V, uGround), 0.0, 1.0), 3.0), rim = smoothstep(0.0, 0.08, u.x) * smoothstep(0.0, 0.08, 1.0 - u.x) * smoothstep(0.0, 0.06, 1.0 - u.y);
  // things far above the ice melt into its own colour, so the picture never ends in a hard line where the screen has nothing more to show
  m *= mix(1.0 - smoothstep(1.4, 2.8, b), 1.0 - smoothstep(5.0, 17.0, b), uFlat);
  return mix(col, min(h.rgb, vec3(2.5)), m * f * rim * (1.0 - miss) * smoothstep(0.4, 0.9, h.a));
}
#endif
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime) * 43758.5453); }
void main() {
  vec2 p = vUv - uCenter; float r2 = dot(p * vec2(uAspect, 1.0), p * vec2(uAspect, 1.0));
  vec3 col = tex(vUv);
  #if MIRROR > 0
  vec3 ice = vec3(0.0); { float m = 1.0 - texture2D(tColor, vUv * uScale).a; if (m > 0.03) ice = mirror(vUv, col, smoothstep(0.0, 0.7, m)) - col; }
  #endif
  #if RADIAL > 0
  if (uRadial > 0.004) {
    float m = smoothstep(0.06, 0.55, r2) * uRadial; col = mix(col, texture2D(tSpeed, vUv).rgb, smoothstep(0.004, 0.030, m * sqrt(r2)));
  }
  #endif
  #ifdef SHARPEN
  { vec3 n = tex(vUv + vec2(0., uTexel.y / uScale.y)) + tex(vUv - vec2(0., uTexel.y / uScale.y)) + tex(vUv + vec2(uTexel.x / uScale.x, 0.)) + tex(vUv - vec2(uTexel.x / uScale.x, 0.));
    vec3 d = col - n * 0.25; float lum = dot(col, vec3(0.3333)) + 0.05; col = max(col + clamp(d / lum, -0.35, 0.35) * lum * uSharp, vec3(0.0)); }
  #endif
  #if MIRROR > 0
  col = max(col + ice, vec3(0.0));
  #endif
  col += texture2D(tBloom, vUv).rgb * uBloom;
  col *= uExposure * vec3(1.0 + 0.10 * uWarmth, 1.0, 1.0 - 0.12 * uWarmth);
  col = film(col);
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = max(vec3(0.0), l + (col - l) * uSat);
  col = mix(col * uShadows, col * uHighlights, smoothstep(0.05, 0.75, l));
  col = max(vec3(0.0), (col - 0.42) * uContrast + 0.42);
  float v = smoothstep(0.12, 0.95, r2); col *= 1.0 - uVignette * v;
  col = mix(col, col * vec3(1.0, 0.35, 0.25) + vec3(0.12, 0.0, 0.0), uChroma * 0.6 * smoothstep(0.28, 0.95, r2));
  col = mix(col, vec3(0.93, 0.96, 1.0), uFlash); col *= 1.0 - uFade;
  // AgX output is already display-referred
  col += (hash(gl_FragCoord.xy + 0.5) - 0.5) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`;

export class Pipeline {
  readonly renderer: THREE.WebGLRenderer;
  quality: Quality = 'high';
  q: QualitySettings = QUALITY.high;
  /** share of the allocated target in use, 0.6..1 */
  scale = 1;
  readonly stats = { calls: 0, triangles: 0, textures: 0, geometries: 0, programs: 0 };
  /** which way is up for the ice around the player: the mirror plane */
  readonly ground = new THREE.Vector3(0, 1, 0);
  /** 1 = the ice is flat all around, 0 = half-pipe: only what stands right on the ice is mirrored */
  flat = 1;
  private hdr: THREE.WebGLRenderTarget | null = null;
  private mips: THREE.WebGLRenderTarget[] = [];
  private half: THREE.WebGLRenderTarget | null = null; private speed: FullScreenQuad; private readonly down: FullScreenQuad; private readonly up: FullScreenQuad; private final: FullScreenQuad;
  private w = 1; private h = 1; private cssW = 1; private cssH = 1; private dpr = 1;
  private readonly look0 = defaultLook();
  private readonly center = new THREE.Vector2(0.5, 0.46);

  constructor(readonly canvas: HTMLCanvasElement, preserve = false) {
    installFog();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: preserve });
    const r = this.renderer;
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    r.debug.checkShaderErrors = import.meta.env?.DEV ?? false;
    const mat = (f: string, u: Record<string, THREE.IUniform>, blending: THREE.Blending = THREE.NoBlending): THREE.ShaderMaterial => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false, blending, toneMapped: false });
    this.down = new FullScreenQuad(mat(DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uScale: { value: new THREE.Vector2(1, 1) }, uThreshold: { value: 1 }, uFirst: { value: false } }));
    this.up = new FullScreenQuad(mat(UP, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uWeight: { value: 1 } }, THREE.AdditiveBlending));
    this.final = new FullScreenQuad(this.finalMaterial()); this.speed = new FullScreenQuad(this.speedMaterial());
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); });
  }

  private speedMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: SPEED, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false, defines: { RADIAL: Math.max(1, this.q.radialSamples) },
      uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uScale: { value: new THREE.Vector2(1, 1) }, uCenter: { value: this.center }, uRadial: { value: 0 }, uAspect: { value: 1.6 }, uSpan: { value: 1 } } });
  }

  private finalMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FINAL, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
      defines: { RADIAL: this.q.radialSamples, MIRROR: this.q.mirror, ...(this.q.level > 0 ? { SHARPEN: '' } : {}) },
      uniforms: {
        tColor: { value: null }, tBloom: { value: null }, tSpeed: { value: null }, uScale: { value: new THREE.Vector2(1, 1) }, uTexel: { value: new THREE.Vector2() }, uTime: { value: 0 }, uAspect: { value: 1.6 },
        uExposure: { value: 1 }, uBloom: { value: 0.5 }, uVignette: { value: 0.3 }, uSat: { value: 1 }, uContrast: { value: 1 }, uWarmth: { value: 0 }, uRadial: { value: 0 }, uFlash: { value: 0 }, uFade: { value: 0 }, uChroma: { value: 0 }, uSharp: { value: 0.28 },
        tDepth: { value: null }, uProj: { value: new THREE.Matrix4() }, uProjInv: { value: new THREE.Matrix4() }, uGround: { value: new THREE.Vector3(0, 1, 0) }, uFlat: { value: 1 }, uNearFar: { value: new THREE.Vector2(0.1, 5000) },
        uShadows: { value: new THREE.Vector3(1, 1, 1) }, uHighlights: { value: new THREE.Vector3(1, 1, 1) }, uCenter: { value: this.center },
      },
    });
  }

  setQuality(q: Quality): void {
    if (q === this.quality && this.hdr) return;
    this.quality = q; this.q = QUALITY[q]; this.scale = 1;
    (this.final.material as THREE.Material).dispose(); this.final.material = this.finalMaterial(); (this.speed.material as THREE.Material).dispose(); this.speed.material = this.speedMaterial();
    this.resize(this.cssW, this.cssH, this.dpr, true);
  }

  resize(cssW: number, cssH: number, dpr: number, force = false): void {
    if (!force && cssW === this.cssW && cssH === this.cssH && dpr === this.dpr && this.hdr) return;
    this.cssW = Math.max(1, cssW); this.cssH = Math.max(1, cssH); this.dpr = dpr;
    // never render at full native resolution: cap by pixel count
    const full = this.cssW * this.cssH * dpr * dpr, k = Math.min(1, Math.sqrt(this.q.maxPixels / full)) * dpr;
    this.w = Math.max(2, Math.round(this.cssW * k / 2) * 2); this.h = Math.max(2, Math.round(this.cssH * k / 2) * 2);
    this.renderer.setPixelRatio(1); this.renderer.setSize(this.w, this.h, false);
    this.canvas.style.width = '100%'; this.canvas.style.height = '100%';
    this.hdr?.depthTexture?.dispose(); this.hdr?.dispose(); for (const m of this.mips) m.dispose(); this.mips = []; this.half?.dispose(); this.half = null;
    this.hdr = new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, samples: this.q.samples, depthBuffer: true, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...(this.q.mirror ? { depthTexture: new THREE.DepthTexture(this.w, this.h, THREE.UnsignedIntType) } : {}) });
    let mw = this.w >> 1, mh = this.h >> 1;
    if (this.q.radialSamples) this.half = new THREE.WebGLRenderTarget(mw, mh, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    for (let i = 0; i < this.q.bloomLevels; i++) { this.mips.push(new THREE.WebGLRenderTarget(Math.max(2, mw), Math.max(2, mh), { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })); mw >>= 1; mh >>= 1; }
  }
  get aspect(): number { return this.w / this.h; }
  get resolution(): string { return `${Math.round(this.w * this.scale)}x${Math.round(this.h * this.scale)}`; }

  /** Dynamic resolution: call with the smoothed frame time in ms and the target in ms. */
  adapt(ms: number, target: number): void {
    if (ms > target * 1.12) this.scale = Math.max(this.q.minScale, this.scale - 0.04);
    else if (ms < target * 1.02) this.scale = Math.min(1, this.scale + 0.01);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, look?: Partial<Look>, time = 0): void {
    const r = this.renderer, hdr = this.hdr; if (!hdr) return;
    const L = look ? Object.assign(this.look0, defaultLook0, look) : Object.assign(this.look0, defaultLook0);
    if (Math.abs(camera.aspect - this.aspect) > 1e-4) { camera.aspect = this.aspect; camera.updateProjectionMatrix(); }
    r.info.reset();
    const vw = Math.max(2, Math.round(this.w * this.scale)), vh = Math.max(2, Math.round(this.h * this.scale));
    hdr.viewport.set(0, 0, vw, vh); hdr.scissor.set(0, 0, vw, vh); hdr.scissorTest = this.scale < 1;
    r.setRenderTarget(hdr); r.clear(true, true, false); r.render(scene, camera);
    this.stats.calls = r.info.render.calls; this.stats.triangles = r.info.render.triangles; this.stats.textures = r.info.memory.textures; this.stats.geometries = r.info.memory.geometries; this.stats.programs = r.info.programs?.length ?? 0;
    const sx = vw / this.w, sy = vh / this.h;
    // speed blur; the biggest bloom picture is still free and holds the first pass
    if (this.half && L.radial > 0.004) {
      const q = (this.speed.material as THREE.ShaderMaterial).uniforms, t = this.mips[0]; q.uRadial.value = L.radial; q.uAspect.value = this.aspect;
      q.tSrc.value = hdr.texture; q.uTexel.value.set(1 / this.w, 1 / this.h); q.uScale.value.set(sx, sy); q.uSpan.value = 1 / this.q.radialSamples; r.setRenderTarget(t); this.speed.render(r);
      q.tSrc.value = t.texture; q.uTexel.value.set(1 / t.width, 1 / t.height); q.uScale.value.set(1, 1); q.uSpan.value = 1; r.setRenderTarget(this.half); this.speed.render(r);
    }
    // bloom
    const d = (this.down.material as THREE.ShaderMaterial).uniforms, u = (this.up.material as THREE.ShaderMaterial).uniforms;
    let src: THREE.WebGLRenderTarget = hdr;
    for (let i = 0; i < this.mips.length; i++) {
      d.tSrc.value = src.texture; d.uTexel.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i === 0; d.uThreshold.value = L.bloomThreshold;
      if (i === 0) d.uScale.value.set(sx, sy); else d.uScale.value.set(1, 1);
      r.setRenderTarget(this.mips[i]); this.down.render(r); src = this.mips[i];
    }
    const auto = r.autoClear; r.autoClear = false;
    for (let i = this.mips.length - 1; i > 0; i--) { u.tSrc.value = this.mips[i].texture; u.uTexel.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); u.uWeight.value = 0.85; r.setRenderTarget(this.mips[i - 1]); this.up.render(r); }
    r.autoClear = auto;
    const f = (this.final.material as THREE.ShaderMaterial).uniforms;
    f.tColor.value = hdr.texture; f.tBloom.value = this.mips[0].texture; f.tSpeed.value = this.half?.texture ?? null; f.uScale.value.set(sx, sy); f.uTexel.value.set(1 / this.w, 1 / this.h); f.uTime.value = time % 10; f.uAspect.value = this.aspect;
    f.uExposure.value = L.exposure; f.uBloom.value = L.bloom * 0.35; f.uVignette.value = L.vignette; f.uSat.value = L.saturation; f.uContrast.value = L.contrast; f.uWarmth.value = L.warmth; f.uRadial.value = L.radial; f.uFlash.value = L.flash; f.uFade.value = L.fade; f.uChroma.value = L.chroma;
    f.uShadows.value.fromArray(L.shadows); f.uHighlights.value.fromArray(L.highlights);
    if (hdr.depthTexture) { f.uFlat.value = this.flat; f.tDepth.value = hdr.depthTexture; f.uProj.value.copy(camera.projectionMatrix); f.uProjInv.value.copy(camera.projectionMatrixInverse); f.uGround.value.copy(this.ground).transformDirection(camera.matrixWorldInverse); f.uNearFar.value.set(camera.near, camera.far); }
    r.setRenderTarget(null); this.final.render(r);
  }
}
const defaultLook0 = defaultLook();

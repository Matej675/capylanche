// A heap of churned snow around a sled that is stuck in the avalanche: the sled disappears in it, the driver looks out. The lumps run
// backwards through the heap with the speed of the sled, so it reads as snow being ploughed and not as a white ring that is dragged along.
import * as THREE from 'three';

const RINGS = 22, SIDES = 64;
let shape: THREE.BufferGeometry | null = null;
function geometry(): THREE.BufferGeometry {
  if (shape) return shape;
  const p: number[] = [], ix: number[] = [];
  for (let r = 0; r <= RINGS; r++) for (let a = 0; a < SIDES; a++) { const q = a / SIDES * Math.PI * 2 + (r % 2) * Math.PI / SIDES, k = r / RINGS; p.push(Math.sin(q) * k, 0, Math.cos(q) * k); }
  for (let r = 0; r < RINGS; r++) for (let a = 0; a < SIDES; a++) { const b = (a + 1) % SIDES, i = r * SIDES; if (r % 2) ix.push(i + a, i + a + SIDES, i + b, i + b, i + a + SIDES, i + b + SIDES); else ix.push(i + a, i + a + SIDES, i + b + SIDES, i + a, i + b + SIDES, i + b); }
  shape = new THREE.BufferGeometry(); shape.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); shape.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); shape.setIndex(ix); return shape;
}

export class Heap {
  readonly mesh: THREE.Mesh;
  private readonly go = { value: 0 }; private readonly k = { value: 0 }; private readonly mat: THREE.MeshStandardMaterial;
  constructor() {
    this.mat = new THREE.MeshStandardMaterial({ color: '#eef3fb', roughness: 1, alphaToCoverage: true });
    // the edge crumbles into the snow of the road. The picture's alpha stays above 1: below 1 it would mean "mirror" to the final pass
    this.mat.blending = THREE.CustomBlending; this.mat.blendSrc = THREE.OneFactor; this.mat.blendDst = THREE.ZeroFactor; this.mat.blendSrcAlpha = THREE.OneFactor; this.mat.blendDstAlpha = THREE.OneFactor;
    this.mat.onBeforeCompile = s => {
      s.uniforms.uGo = this.go; s.uniforms.uK = this.k;
      // fine crumbs on top, far below the size of a triangle
      s.fragmentShader = `varying vec2 vQ; varying float vHi; float fN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
        float crumb(vec2 q) { return fN(q * 9.0) * 0.5 + smoothstep(0.35, 0.75, fN(q * 19.0)) * 0.35 + fN(q * 41.0) * 0.15; }
      ` + s.fragmentShader.replace('#include <normal_fragment_maps>', `{ float c0 = crumb(vQ), far = 1.0 - smoothstep(9.0, 26.0, vViewPosition.z); vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), rx = cross(dy, normal), ry = cross(normal, dx); float det = dot(dx, rx); vec2 dq = vec2(crumb(vQ + dFdx(vQ)) - c0, crumb(vQ + dFdy(vQ)) - c0) * 0.020 * far; normal = normalize(abs(det) * normal - sign(det) * (dq.x * rx + dq.y * ry)); diffuseColor.rgb *= 0.92 + 0.12 * c0; diffuseColor.a = smoothstep(0.03, 0.075, vHi + (c0 - 0.5) * 0.16); }`);
      s.vertexShader = `uniform float uGo, uK; varying vec2 vQ; varying float vHi;
        float hN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
        // round lumps of different size, packed against each other
        float lump(vec2 p) { vec2 i = floor(p), f = fract(p); float m = 0.0; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 g = vec2(x, y); vec3 h = fract(sin(vec3(dot(i + g, vec2(127.1, 311.7)), dot(i + g, vec2(269.5, 183.3)), dot(i + g, vec2(419.2, 371.9)))) * 43758.5453); vec2 d = g + 0.14 + 0.72 * h.xy - f; float R = 0.42 + 0.42 * h.z; m = max(m, sqrt(max(0.0, R * R - dot(d, d)))); } return m; }
        // q in metres from the seat; higher in front, where the snow piles up, and open behind the back of the driver
        float heap(vec2 q) { float r = length(q / vec2(1.75, 2.35)); vec2 w = q + vec2(0.0, uGo); float n = lump(w * 1.9) * 0.35 + lump(w * 3.9 + 7.0) * 0.25; r += (hN(w * 2.6 + 11.0) - 0.5) * 0.34 * smoothstep(0.3, 0.8, r);
          float ring = exp(-pow((r - 0.42) / 0.30, 2.0)); return uK * ((0.36 + 0.14 * q.y / (1.0 + abs(q.y))) * ring * 0.5 + n * 0.72 * smoothstep(1.02, 0.55, r) + 0.34 * exp(-0.8 * q.x * q.x - 3.2 * (q.y + 0.68) * (q.y + 0.68))) - 0.22 * smoothstep(0.70, 1.0, r) - 0.25 * (1.0 - uK); }
      ` + s.vertexShader.replace('#include <beginnormal_vertex>', `vec2 q_ = position.xz * vec2(1.75, 2.35); float h_ = heap(q_); vec3 objectNormal = normalize(vec3(h_ - heap(q_ + vec2(0.09, 0.0)), 0.09, h_ - heap(q_ + vec2(0.0, 0.09)))); objectNormal = normalize(mix(vec3(0.0, 1.0, 0.0), objectNormal, smoothstep(0.0, 0.16, h_)));`)
        .replace('#include <begin_vertex>', 'vec3 transformed = vec3(q_.x, h_, q_.y); vHi = h_; vQ = q_ + vec2(0.0, uGo) + h_ * vec2(1.1, 0.8);');
    };
    this.mat.customProgramCacheKey = () => 'heap';
    this.mesh = new THREE.Mesh(geometry(), this.mat); this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.name = 'heap';
  }
  update(dt: number, buried: number, speed: number): void {
    this.k.value += (Math.min(1, buried * 1.2) - this.k.value) * Math.min(1, dt * 9); this.go.value = (this.go.value + dt * Math.min(speed, 9) * 0.8) % 400; this.mesh.visible = this.k.value > 0.03;
  }
  dispose(): void { this.mesh.removeFromParent(); this.mat.dispose(); }
}

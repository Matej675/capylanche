// A heap of churned snow around a sled that is stuck in the avalanche: the sled disappears in it, the driver looks out. The lumps run
// backwards through the heap with the speed of the sled, so it reads as snow being ploughed and not as a white ring that is dragged along.
import * as THREE from 'three';

const RINGS = 18, SIDES = 52;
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
    this.mat = new THREE.MeshStandardMaterial({ color: '#eef3fb', roughness: 1 });
    this.mat.onBeforeCompile = s => {
      s.uniforms.uGo = this.go; s.uniforms.uK = this.k;
      // fine crumbs on top, far below the size of a triangle
      s.fragmentShader = `varying vec2 vQ; float fN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
        float crumb(vec2 q) { return fN(q * 9.0) * 0.5 + smoothstep(0.35, 0.75, fN(q * 19.0)) * 0.35 + fN(q * 41.0) * 0.15; }
      ` + s.fragmentShader.replace('#include <normal_fragment_maps>', `{ float c0 = crumb(vQ), far = 1.0 - smoothstep(9.0, 26.0, vViewPosition.z); vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition), rx = cross(dy, normal), ry = cross(normal, dx); float det = dot(dx, rx); vec2 dq = vec2(crumb(vQ + dFdx(vQ)) - c0, crumb(vQ + dFdy(vQ)) - c0) * 0.042 * far; normal = normalize(abs(det) * normal - sign(det) * (dq.x * rx + dq.y * ry)); diffuseColor.rgb *= 0.86 + 0.22 * c0; }`);
      s.vertexShader = `uniform float uGo, uK; varying vec2 vQ;
        float hN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1, 0), vec2(127.1, 311.7)), dot(i + vec2(0, 1), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
        // q in metres from the seat; higher in front, where the snow piles up, and open behind the back of the driver
        float heap(vec2 q) { float r = length(q / vec2(1.75, 2.35)); vec2 w = q + vec2(0.0, uGo); float n = hN(w * 1.7) * 0.42 + abs(hN(w * 3.4 + 7.0) - 0.5) * 0.85 + smoothstep(0.45, 0.8, hN(w * 5.5 + 3.0)) * 0.34; r += (hN(w * 2.6 + 11.0) - 0.5) * 0.34 * smoothstep(0.3, 0.8, r);
          float ring = exp(-pow((r - 0.42) / 0.30, 2.0)); return uK * ((0.36 + 0.14 * q.y / (1.0 + abs(q.y))) * ring + 0.34 * n * smoothstep(1.0, 0.45, r)) - 0.22 * smoothstep(0.70, 1.0, r) - 0.25 * (1.0 - uK); }
      ` + s.vertexShader.replace('#include <beginnormal_vertex>', `vec2 q_ = position.xz * vec2(1.75, 2.35); float h_ = heap(q_); vec3 objectNormal = normalize(vec3(h_ - heap(q_ + vec2(0.09, 0.0)), 0.09, h_ - heap(q_ + vec2(0.0, 0.09))));`)
        .replace('#include <begin_vertex>', 'vec3 transformed = vec3(q_.x, h_, q_.y); vQ = q_ + vec2(0.0, uGo);');
    };
    this.mat.customProgramCacheKey = () => 'heap';
    this.mesh = new THREE.Mesh(geometry(), this.mat); this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.name = 'heap';
  }
  update(dt: number, buried: number, speed: number): void {
    this.k.value += (Math.min(1, buried * 1.2) - this.k.value) * Math.min(1, dt * 9); this.go.value = (this.go.value + dt * Math.min(speed, 9) * 0.8) % 400; this.mesh.visible = this.k.value > 0.03;
  }
  dispose(): void { this.mesh.removeFromParent(); this.mat.dispose(); }
}

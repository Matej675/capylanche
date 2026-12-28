// Soft dark patches where sleds touch the snow. They keep sleds on the ground where the sun does not reach. One draw call.
import * as THREE from 'three';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export class Contact {
  private readonly mesh: THREE.InstancedMesh; private readonly k: THREE.InstancedBufferAttribute; private readonly h: THREE.InstancedBufferAttribute;
  /** height = the snow at a place, near a given height */
  constructor(private readonly scene: THREE.Object3D, n: number, private readonly height: (x: number, z: number, y: number) => number) {
    const g = new THREE.PlaneGeometry(2, 2, 6, 6); g.rotateX(-Math.PI / 2); this.k = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); this.k.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aK', this.k); this.h = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.h.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aH', this.h);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false,
      // bent along both axes through the height of the snow at its four ends: a flat patch would dive into a banked road
      vertexShader: 'attribute float aK; attribute vec4 aH; varying float vK; varying vec2 vP; void main() { vK = aK; vP = position.xz; vec3 p = position; vec2 a = (aH.xz + aH.yw) * 0.5, b = (aH.xz - aH.yw) * 0.5; p.y += dot(a, p.xz * p.xz) + dot(b, p.xz) + 0.03 * dot(p.xz, p.xz); gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0); }',
// a wide soft patch, plus a thin dark line under each runner while the sled is down
      fragmentShader: `varying float vK; varying vec2 vP; void main() { vec2 q = abs(vP); float r = length(vec2(q.x, max(q.y - 0.25, 0.0) / 0.75)), down = smoothstep(0.62, 0.80, vK), a = mix(1.0 - smoothstep(0.30, 0.95, r), 1.0 - smoothstep(0.10, 1.0, r), down) * vK;   // in the air its edge is firmer, so the eye finds the place to land
        float line = (1.0 - smoothstep(0.03, 0.14, abs(q.x - 0.44))) * (1.0 - smoothstep(0.50, 0.80, q.y)) * smoothstep(0.60, 0.76, vK);
        gl_FragColor = vec4(0.05, 0.10, 0.24, max(a, line * 0.62)); }`,
    }); m.name = 'contact';
    this.mesh = new THREE.InstancedMesh(g, m, n); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.name = 'contact'; scene.add(this.mesh);
  }
  /** pos = the sled, ground = height of the snow below it, n = its normal while the sled is down. hidden when far away */
  set(i: number, x: number, y: number, z: number, yaw: number, ground: number, nx: number, ny: number, nz: number, shown: boolean): void {
    const up = Math.max(0, y - ground), k = !shown || !Number.isFinite(ground) ? 0 : Math.max(up < 9 ? 0.45 : 0, 1 - up / 5); this.k.setX(i, k * 0.80); if (k <= 0) { this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); return; }
    const w = 1 + Math.min(up, 6) * 0.25, W = 0.92 * w, L = 1.5 * w, sx = Math.cos(yaw), cx = Math.sin(yaw), end = (dx: number, dz: number): number => {
      // on the snow the sled's own normal is exact and free
      const flat = -(nx * dx + nz * dz) / Math.max(0.3, ny); if (up < 0.05) return flat; const q = this.height(x + dx, z + dz, ground + 1) - ground; return Number.isFinite(q) && Math.abs(q) < 0.4 + 1.2 * L ? q : flat;
    };
    this.h.setXYZW(i, end(sx * W, -cx * W), end(-sx * W, cx * W), end(cx * L, sx * L), end(-cx * L, -sx * L));
    this.mesh.setMatrixAt(i, _m.compose(_p.set(x, ground + 0.04, z), _q.setFromAxisAngle(UP, yaw), _s.set(W, 1, L)));
  }
  flush(): void { this.mesh.instanceMatrix.needsUpdate = true; this.k.needsUpdate = this.h.needsUpdate = true; }
  dispose(): void { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}

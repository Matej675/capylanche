// Soft dark patches where sleds touch the snow. They keep sleds on the ground where the sun does not reach. One draw call.
import * as THREE from 'three';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _y = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export class Contact {
  private readonly mesh: THREE.InstancedMesh; private readonly k: THREE.InstancedBufferAttribute;
  constructor(private readonly scene: THREE.Object3D, n: number) {
    const g = new THREE.PlaneGeometry(2, 2); g.rotateX(-Math.PI / 2); this.k = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); this.k.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aK', this.k);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false,
      vertexShader: 'attribute float aK; varying float vK; varying vec2 vP; void main() { vK = aK; vP = position.xz; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float vK; varying vec2 vP; void main() { vec2 q = abs(vP); float r = length(vec2(q.x, max(q.y - 0.25, 0.0) / 0.75)); float a = 1.0 - smoothstep(0.12, 1.0, r); gl_FragColor = vec4(0.035, 0.075, 0.17, a * a * vK); }',
    }); m.name = 'contact';
    this.mesh = new THREE.InstancedMesh(g, m, n); this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.name = 'contact'; scene.add(this.mesh);
  }
  /** pos = the sled, ground = height of the snow below it, n = normal of the snow. hidden when far away */
  set(i: number, x: number, y: number, z: number, yaw: number, ground: number, nx: number, ny: number, nz: number, shown: boolean): void {
    const h = y - ground, k = !shown || !Number.isFinite(ground) ? 0 : Math.max(0, 1 - Math.max(0, h) / 3.2), w = 1 + Math.max(0, h) * 0.25;
    _q.setFromUnitVectors(UP, _n.set(nx, ny, nz).normalize()).multiply(_y.setFromAxisAngle(UP, yaw)); _m.compose(_p.set(x, ground + 0.04, z), _q, k > 0 ? _s.set(0.92 * w, 1, 1.5 * w) : _s.setScalar(0)); this.mesh.setMatrixAt(i, _m); this.k.setX(i, k * k * 0.62);
  }
  flush(): void { this.mesh.instanceMatrix.needsUpdate = true; this.k.needsUpdate = true; }
  dispose(): void { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}

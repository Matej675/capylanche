import * as THREE from 'three';
import type { Rig, BoneName } from './rig';
import { C, type Chan } from './poses';

const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3(), vD = new THREE.Vector3(), vS = new THREE.Vector3(), vT = new THREE.Vector3(), vE = new THREE.Vector3(), vP = new THREE.Vector3(), vN = new THREE.Vector3();
const qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), qC = new THREE.Quaternion(), M = new THREE.Matrix4();

/** Orthonormal frame: X along x, Z along the part of n perpendicular to it. */
function basis(out: THREE.Quaternion, x: THREE.Vector3, n: THREE.Vector3): THREE.Quaternion {
  vA.copy(x).normalize(); vB.copy(n).addScaledVector(vA, -n.dot(vA)); if (vB.lengthSq() < 1e-8) vB.set(-vA.y, vA.x, .01); vB.normalize(); vC.crossVectors(vB, vA);
  return out.setFromRotationMatrix(M.makeBasis(vA, vC, vB));
}

/** One arm or leg: two-bone IK plus an oriented end piece. Works in the unscaled root space of the capybara. */
export class Limb {
  private readonly u0 = new THREE.Vector3(); private readonly f0 = new THREE.Vector3(); private readonly e0 = new THREE.Vector3();
  private readonly qUp = new THREE.Quaternion(); private readonly qLo = new THREE.Quaternion(); private readonly qEnd = new THREE.Quaternion();
  private L1 = 1; private L2 = 1; private readonly palm = new THREE.Vector3();
  readonly endQ = new THREE.Quaternion(); readonly endP = new THREE.Vector3();
  /** How far the target was out of reach, metres (before stretching). */
  over = 0;
  /** The same for an arm that keeps its elbow well bent. */
  tight = 0;
  private readonly up: THREE.Bone; private readonly lo: THREE.Bone; private readonly end: THREE.Bone; private readonly tip: THREE.Bone;

  constructor(private readonly rig: Rig, private readonly isArm: boolean, private readonly side: 1 | -1) {
    const s = side > 0 ? 'L' : 'R', n = isArm ? ['arm', 'fore', 'hand', 'fing'] : ['thigh', 'shin', 'foot', 'toe'];
    [this.up, this.lo, this.end, this.tip] = n.map(k => rig.b[(k + s) as BoneName]) as [THREE.Bone, THREE.Bone, THREE.Bone, THREE.Bone];
  }

  private off(b: THREE.Bone, out: THREE.Vector3): THREE.Vector3 { const i = this.rig.bones.indexOf(b) * 3, r = this.rig.rest; return out.set(r[i], r[i + 1], r[i + 2]); }

  /** Call after the bind pose changed. */
  init(): void {
    this.off(this.lo, this.u0); this.off(this.end, this.f0); this.off(this.tip, this.e0); this.L1 = this.u0.length(); this.L2 = this.f0.length();
    vN.crossVectors(this.u0, this.f0);
    basis(this.qUp, this.u0, vN).invert(); basis(this.qLo, this.f0, vN).invert();
    if (this.isArm) { vD.set(0, 1, 0); basis(this.qEnd, this.e0, vD).invert(); vD.copy(this.e0).normalize(); vD.y -= 0; this.palm.copy(vD).multiplyScalar(.052); this.palm.y -= .034; }
    else { vD.copy(this.f0).multiplyScalar(-1); basis(this.qEnd, this.e0, vD).invert(); this.palm.set(0, 0, 0); }
  }

  /** parentP/parentQ: frame of the bone that carries the limb root (clavicle or pelvis). c+o: target channels. `offset` 3 = arm layout, 0 = leg layout. */
  solve(parentP: THREE.Vector3, parentQ: THREE.Quaternion, c: Chan, o: number, maxStretch: number): void {
    this.off(this.up, vS).applyQuaternion(parentQ).add(parentP);
    vT.set(c[o], c[o + 1], c[o + 2]); vP.set(c[o + 3], c[o + 4], c[o + 5]);
    if (this.isArm) { vE.set(c[o + 6], c[o + 7], c[o + 8]); vD.set(c[o + 9], c[o + 10], c[o + 11]); basis(this.endQ, vE, vD).multiply(this.qEnd); vE.copy(this.palm).applyQuaternion(this.endQ); vT.sub(vE); }
    this.solveTo(parentQ, maxStretch);
    if (!this.isArm) { vE.set(c[o + 6], c[o + 7], c[o + 8]); vD.copy(vN).multiplyScalar(-1); basis(this.endQ, vE, vD).multiply(this.qEnd); }
    // the wrist and ankle only turn so far relative to the limb; beyond that the paw follows the limb
    this.end.quaternion.copy(qC.copy(qB).invert().multiply(this.endQ)); const w = Math.min(1, Math.abs(this.end.quaternion.w)), ang = 2 * Math.acos(w), lim = this.isArm ? 1.45 : 1.25;
    if (ang > lim) { qC.identity(); this.end.quaternion.slerp(qC, 1 - lim / ang); this.endQ.copy(qB).multiply(this.end.quaternion); }
    this.tip.rotation.set(c[o + (this.isArm ? 12 : 9)] * (this.isArm ? 1.15 : .7), 0, 0);
  }

  /** vS shoulder, vT wrist target, vP pole. Leaves the lower segment direction in vN and its rotation in qB. */
  private solveTo(parentQ: THREE.Quaternion, maxStretch: number): void {
    vE.subVectors(vT, vS); let d = vE.length(); if (d < 1e-4) { vE.set(0, 0, 1); d = 1e-4; } else vE.multiplyScalar(1 / d);
    const reach = (this.L1 + this.L2) * .992; this.over = Math.max(0, d - reach); this.tight = Math.max(0, d - reach * .80);
    const k = Math.min(maxStretch, Math.max(1, d / reach)), a = this.L1 * k, b = this.L2 * k, D = Math.max(Math.abs(a - b) * 1.02, Math.min(d, (a + b) * .995));
    const ca = clampUnit((a * a + D * D - b * b) / (2 * a * D)), sa = Math.sqrt(1 - ca * ca);
    vP.addScaledVector(vE, -vP.dot(vE)); if (vP.lengthSq() < 1e-6) vP.set(0, -1, 0).addScaledVector(vE, vE.y); vP.normalize();
    vD.copy(vE).multiplyScalar(ca).addScaledVector(vP, sa);                     // upper direction
    this.endP.copy(vS).addScaledVector(vE, D);
    const nx = vD.x * a, ny = vD.y * a, nz = vD.z * a;
    vN.set(vS.x + vE.x * D - vS.x - nx, vE.y * D - ny, vE.z * D - nz).normalize(); // lower direction
    vP.crossVectors(vD, vN); if (vP.lengthSq() < 1e-7) vP.crossVectors(vE, vS.set(0, 1, .01));
    basis(qA, vD, vP).multiply(this.qUp); basis(qB, vN, vP).multiply(this.qLo);
    this.up.quaternion.copy(qC.copy(parentQ).invert().multiply(qA)); this.lo.quaternion.copy(qC.copy(qA).invert().multiply(qB));
    this.lo.position.copy(this.u0).multiplyScalar(k); this.end.position.copy(this.f0).multiplyScalar(k);
  }
}
const clampUnit = (x: number): number => (x < -1 ? -1 : x > 1 ? 1 : x);

/** Damped spring, exact enough for any frame time. */
export class Spring {
  x = 0; v = 0;
  constructor(readonly freq: number, readonly damp: number) {}
  step(target: number, dt: number, push = 0): number {
    const w = this.freq * 6.2832, n = dt > .012 ? Math.min(5, Math.ceil(dt / .010)) : 1, h = dt / n;
    for (let i = 0; i < n; i++) { this.v += (w * w * (target - this.x) - 2 * this.damp * w * this.v + push) * h; this.x += this.v * h; }
    if (!Number.isFinite(this.x)) { this.x = 0; this.v = 0; }
    return this.x;
  }
  reset(x = 0): void { this.x = x; this.v = 0; }
}
export { C };

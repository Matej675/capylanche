// Temporary body, replaced by the modelled yeti.
import * as THREE from 'three';
export interface YetiPose { phase: 'horn' | 'chase' | 'swat' | 'leave'; t: number; speed: number }
export async function loadYeti(_base: string): Promise<void> { /* model arrives here */ }
export class YetiView {
  readonly root = new THREE.Group(); private step = 0;
  constructor(_level: 0 | 1 | 2) { const m = new THREE.Mesh(new THREE.CapsuleGeometry(1.4, 2.2, 8, 20), new THREE.MeshStandardMaterial({ color: 0xe8f1f8, roughness: 0.9 })); m.position.y = 2.5; m.castShadow = true; this.root.add(m); }
  /** Returns true on the frame a foot hits the ground. */
  update(dt: number, p: YetiPose): boolean { const a = this.step; this.step += dt * 2.6 * (0.5 + p.speed); return Math.floor(a) !== Math.floor(this.step); }
  dispose(): void { this.root.removeFromParent(); }
}

// Time Trial: records the player's run and plays the best one back as a pale blue rider.
import * as THREE from 'three';
import { CAPYS, type CapyId, type SledId } from '../shared/roster';
import { clamp01, wrapPi } from '../sim/math';
import type { Sled } from '../sim/sled';
import { CapybaraView } from '../render/capybara/CapybaraView';
import { defaultPose } from '../render/capybara/types';
import { SledView } from '../render/sled/SledView';
import type { RacerAssets } from './assets';

const HZ = 10, HEAD = 4, N = 6;   // header: version, hz, capy index, sled index; then x y z yaw progress steer
const SLED_IDS: SledId[] = ['classic', 'bob', 'ring', 'skeleton', 'log', 'tub'];

export class GhostRecorder {
  private readonly data: number[] = []; private next = 0;
  add(t: number, s: Sled): void { if (!this.data.length) this.data.push(1, HZ, CAPYS.findIndex(c => c.id === s.capyId), SLED_IDS.indexOf(s.sledId)); if (t < this.next) return; this.next += 1 / HZ; this.data.push(s.x, s.y, s.z, s.yaw, s.progress, s.steer); }
  finish(_time: number): Float32Array | null { return this.data.length > HEAD + N * 20 ? new Float32Array(this.data) : null; }
}

export class GhostPlayer {
  private readonly root = new THREE.Group(); private readonly sled: SledView; private readonly capy: CapybaraView; private readonly pose = defaultPose(); private readonly n: number;
  private readonly mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.95, 1.7), transparent: true, opacity: 0.3, depthWrite: false, fog: true });
  constructor(private readonly d: Float32Array, a: RacerAssets, scene: THREE.Scene) {
    this.n = Math.floor((d.length - HEAD) / N); const capy: CapyId = CAPYS[d[2]]?.id ?? 'miso', sled = SLED_IDS[d[3]] ?? 'classic';
    this.sled = new SledView(a.sleds, sled, { lod: 1 }); this.sled.setDriver(capy); this.capy = new CapybaraView(a.capys, capy, { hat: 'none', scarf: 'none', color: 'glacier' }, { lod: 1, shells: 0 }); this.capy.setHands(this.sled.handL, this.sled.handR); this.sled.seat.add(this.capy.root); this.root.add(this.sled.root);
    this.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = this.mat; m.castShadow = m.receiveShadow = false; } }); scene.add(this.root);
  }
  /** Returns the time difference: negative = the player is ahead. */
  update(dt: number, time: number, t: number, progress: number): number {
    const d = this.d, f = Math.min(this.n - 1.001, Math.max(0, t * HZ)), i = Math.floor(f), u = f - i, a = HEAD + i * N, b = a + N, L = (k: number): number => d[a + k] + (d[b + k] - d[a + k]) * u;
    this.root.position.set(L(0), L(1), L(2)); this.root.rotation.y = d[a + 3] + wrapPi(d[b + 3] - d[a + 3]) * u; const slope = Math.atan2(d[a + 1] - d[b + 1], Math.hypot(d[b] - d[a], d[b + 2] - d[a + 2]) || 1); this.root.rotation.order = 'YXZ'; this.root.rotation.x = slope * 0.9;
    this.root.visible = t * HZ < this.n; this.pose.speed = 1; this.pose.steer = this.pose.lean = L(5); this.pose.tuck = 0.3; this.sled.update(dt, { speed: 1, steer: L(5), drift: 0, air: 0, bounce: 0, boosters: 0, time }); this.capy.update(dt, this.pose); this.mat.opacity = 0.22 + 0.06 * Math.sin(time * 3);
    // when was the ghost where the player is now?
    let lo = 0, hi = this.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (d[HEAD + m * N + 4] < progress) lo = m; else hi = m; } const p0 = d[HEAD + lo * N + 4], p1 = d[HEAD + hi * N + 4]; return t - (lo + clamp01((progress - p0) / Math.max(0.01, p1 - p0))) / HZ;
  }
  dispose(): void { this.capy.dispose(); this.sled.dispose(); this.mat.dispose(); this.root.removeFromParent(); }
}

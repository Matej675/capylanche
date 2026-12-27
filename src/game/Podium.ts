// The village square after the race: three on the podium, the rest in the hot spring or clapping, fireworks above.
import * as THREE from 'three';
import { SLEDS } from '../shared/roster';
import { clamp01, smooth } from '../sim/math';
import type { Effects } from '../render/fx/Effects';
import type { World } from '../render/world/World';
import { CapybaraView } from '../render/capybara/CapybaraView';
import { defaultPose, type DriverPose } from '../render/capybara/types';
import { SledView } from '../render/sled/SledView';
import type { Assets } from './assets';
import type { ChaseCamera } from './ChaseCamera';
import type { RaceSummary } from './types';

export class Podium {
  readonly focus = new THREE.Vector3(); private readonly root = new THREE.Group(); private readonly people: { v: CapybaraView; p: DriverPose; place: number; t: number; o: THREE.Group; y: number }[] = []; private readonly sleds: SledView[] = []; private t = 0; private party = 0;
  constructor(world: World, assets: Assets, sum: RaceSummary, private readonly camera: ChaseCamera, private readonly fx: Effects, level: 0 | 1 | 2, private readonly fireworks: (dt: number) => void) {
    const t = world.track, m = t.main, s = t.finish + 30, p = t.pointOn(m, Math.min(s, m.length - 12), 0, 0), yaw = m.at(m.yaw, s); let low = 1e9;
    for (const [a, b] of [[-3, -1.5], [3, -1.5], [-3, 1.5], [3, 1.5]]) { const x = p.x + Math.cos(yaw) * a + Math.sin(yaw) * b, z = p.z - Math.sin(yaw) * a + Math.cos(yaw) * b, q = { s, d: 0 }; t.project(m, x, z, q); low = Math.min(low, t.ground(m, x, z, q)); }
    this.root.position.set(p.x, low - 0.04, p.z); this.root.rotation.y = yaw; world.scene.add(this.root); const props = assets.props; const pod = props.make('podium'); this.root.add(pod);
    const stands = (props.extra('podium').stands as number[][] | undefined) ?? [[0, 1.05, 0], [-1.75, 0.75, 0], [1.75, 0.5, 0]];
    sum.results.forEach((r, i) => {
      const o = new THREE.Group(), top = i < 3, v = new CapybaraView(assets.capys, r.capy, r.outfit, { lod: top ? 0 : 1, shells: top ? [4, 8, 11][level] : 0 }), pose = defaultPose(); pose.mode = 'stand'; pose.cheer = [0, 1, 2][i % 3]; o.add(v.root); this.root.add(o);
      if (top) { o.position.set(stands[i][0], stands[i][1], stands[i][2]); o.scale.setScalar([1.14, 0.96, 0.92][i]); }
      else { const k = i - 3, side = k % 2 ? 1 : -1, row = Math.floor(k / 2); o.position.set(side * (3.5 + row * 1.2), 0, -0.9 - row * 0.8); o.rotation.y = -side * (0.5 + row * 0.12); }
      this.people.push({ v, p: pose, place: i + 1, t: i * 0.31, o, y: o.position.y });
      if (top) { const sl = new SledView(assets.sleds, r.sled, { lod: 1 }); sl.root.position.set([0, -4.9, 4.9][i], 0, [2.15, 1.35, 1.35][i]); sl.root.rotation.y = [0.5, 0.75, -0.75][i]; if (i > 0) { this.root.add(sl.root); this.sleds.push(sl); } void SLEDS; }
    });
    this.root.updateMatrixWorld(true); this.focus.copy(this.root.position);
  }
  update(dt: number, time: number): void {
    this.t += dt; const T = this.t, r = this.root, yaw = r.rotation.y;
    for (const q of this.people) {
      q.t += dt; const hop = q.place === 1 ? Math.abs(Math.sin(q.t * 4.2)) ** 1.5 * 0.16 * clamp01(T - 0.5) : 0; q.o.position.y = q.y + hop; q.p.bounce = q.place === 1 ? Math.max(0, 0.6 - hop * 6) * 0.6 : 0;
      q.p.celebrate = q.place <= 3 ? 1 : 0.35 + 0.35 * Math.sin(q.t * 1.5); q.p.wave = q.place > 3 ? Math.max(0, Math.sin(q.t * 0.7)) : 0; q.p.lookYaw = q.place > 3 ? 0 : Math.sin(q.t * 0.5) * 0.3; q.p.lookPitch = q.place > 3 ? 0.2 : 0.1; q.v.update(dt, q.p);
    }
    for (const s of this.sleds) s.update(dt, { speed: 0, steer: 0, drift: 0, air: 0, bounce: 0, boosters: 0, time });
    this.fireworks(dt); this.party -= dt; if (this.party <= 0) { this.party = 1.6; for (const a of [-6.6, 6.6]) this.fx.confetti(r.position.x + Math.cos(yaw) * a + Math.sin(yaw) * 1.5, r.position.y + 0.8, r.position.z - Math.sin(yaw) * a + Math.cos(yaw) * 1.5, -Math.sign(a) * Math.cos(yaw), Math.sign(a) * Math.sin(yaw)); }
    // starts wide, drifts in on the winner, then circles slowly
    const k = smooth(clamp01(T / 3)), a = yaw + 0.42 - k * 0.42 + Math.sin(T * 0.16) * 0.2, d = 12 - k * 4.0, c = this.camera.cam; c.up.set(0, 1, 0); c.position.set(r.position.x + Math.sin(a) * d, r.position.y + 2.5 - k * 0.95, r.position.z + Math.cos(a) * d); c.lookAt(r.position.x, r.position.y + 1.62, r.position.z); if (Math.abs(c.fov - 42) > 0.1) { c.fov = 42; c.updateProjectionMatrix(); }
    this.camera.fwd.set(-Math.sin(a), 0, -Math.cos(a));
  }
  dispose(): void { for (const q of this.people) q.v.dispose(); for (const s of this.sleds) s.dispose(); this.root.removeFromParent(); }
}

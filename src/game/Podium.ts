// The village square after the race: three on the podium, the rest in the hot spring or clapping, fireworks above.
import * as THREE from 'three';
import { SLEDS } from '../shared/roster';
import { clamp01, smooth } from '../sim/math';
import type { Effects } from '../render/fx/Effects';
import type { World } from '../render/world/World';
import { CapybaraView } from '../render/capybara/CapybaraView';
import { defaultPose, type DriverPose } from '../render/capybara/types';
import { SledView } from '../render/sled/SledView';
import { makeItem } from '../render/items/ItemModels';
import type { Assets } from './assets';
import type { ChaseCamera } from './ChaseCamera';
import type { RaceSummary } from './types';

/** The winner's cup: gold, with two handles and a yuzu on the lid. Origin in the middle of the bowl. */
function trophy(): THREE.Group {
  const G = new THREE.Group(), gold = new THREE.MeshStandardMaterial({ color: 0xffb52e, metalness: 1, roughness: 0.24, envMapIntensity: 1.5 }), wood = new THREE.MeshStandardMaterial({ color: 0x4a2a16, roughness: 0.6 }), fruit = new THREE.MeshStandardMaterial({ color: 0xffd21f, roughness: 0.5 }), leaf = new THREE.MeshStandardMaterial({ color: 0x3c8f2c, roughness: 0.7 });
  const bowl = [[0.012, -0.17], [0.03, -0.165], [0.034, -0.13], [0.052, -0.115], [0.034, -0.10], [0.05, -0.075], [0.105, -0.03], [0.145, 0.04], [0.158, 0.13], [0.172, 0.142], [0.172, 0.158], [0.150, 0.158], [0.138, 0.13], [0.0, 0.12]].map(([x, y]) => new THREE.Vector2(x, y));
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; G.add(o); return o; };
  add(new THREE.LatheGeometry(bowl, 40), gold); add(new THREE.CylinderGeometry(0.085, 0.10, 0.07, 32), wood, 0, -0.205); add(new THREE.CylinderGeometry(0.087, 0.087, 0.014, 32), gold, 0, -0.168);
  for (const s of [-1, 1]) { const h = add(new THREE.TorusGeometry(0.066, 0.0135, 12, 28, Math.PI * 1.15), gold, s * 0.145, 0.055); h.rotation.set(0, s > 0 ? 0 : Math.PI, -Math.PI / 2 - 0.2, 'YXZ'); }
  add(new THREE.SphereGeometry(0.108, 28, 20), fruit, 0, 0.175).scale.y = 0.86; const l = add(new THREE.SphereGeometry(0.05, 14, 8), leaf, 0.045, 0.268, 0); l.scale.set(1, 0.16, 0.5); l.rotation.z = 0.35;
  return G;
}

/** Soft dark spot under a standing capybara, so that nobody seems to float. */
export function shade(): THREE.MeshBasicMaterial {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, 'rgba(38,22,30,.85)'); r.addColorStop(0.45, 'rgba(38,22,40,.5)'); r.addColorStop(1, 'rgba(38,22,40,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, toneMapped: false });
}

export class Podium {
  private readonly spot = new THREE.PlaneGeometry(1.15, 0.95).rotateX(-Math.PI / 2); private readonly spotMat = shade();
  readonly focus = new THREE.Vector3(); private readonly root = new THREE.Group(); private readonly people: { v: CapybaraView; p: DriverPose; place: number; t: number; o: THREE.Group; y: number }[] = []; private readonly sleds: SledView[] = []; private readonly cup = trophy(); private readonly hl = new THREE.Vector3(); private readonly hr = new THREE.Vector3(); private t = 0; private party = 0;
  constructor(world: World, assets: Assets, sum: RaceSummary, private readonly camera: ChaseCamera, private readonly fx: Effects, level: 0 | 1 | 2, private readonly fireworks: (dt: number) => void) {
    const t = world.track, m = t.main, s = t.finish + 30, p = t.pointOn(m, Math.min(s, m.length - 12), 0, 0), yaw = m.at(m.yaw, s); let low = 1e9;
    for (const [a, b] of [[-3, -1.5], [3, -1.5], [-3, 1.5], [3, 1.5]]) { const x = p.x + Math.cos(yaw) * a + Math.sin(yaw) * b, z = p.z - Math.sin(yaw) * a + Math.cos(yaw) * b, q = { s, d: 0 }; t.project(m, x, z, q); low = Math.min(low, t.ground(m, x, z, q)); }
    this.root.position.set(p.x, low - 0.04, p.z); this.root.rotation.y = yaw; world.scene.add(this.root); const props = assets.props; const pod = props.make('podium'); this.root.add(pod);
    const stands = (props.extra('podium').stands as number[][] | undefined) ?? [[0, 1.05, 0], [-1.75, 0.75, 0], [1.75, 0.5, 0]];
    sum.results.forEach((r, i) => {
      const o = new THREE.Group(), top = i < 3, v = new CapybaraView(assets.capys, r.capy, r.outfit, { lod: top ? 0 : 1, shells: top ? [4, 8, 11][level] : 0 }), pose = defaultPose(); pose.mode = 'stand'; pose.cheer = [3, 1, 2, 2, 0, 1, 2, 0][i]; o.add(v.root); this.root.add(o);
      // everybody has something of their own to do: the fourth drinks mate, the fifth waves to the crowd, the sixth blows the horn, the seventh claps, the last hangs its head
      if (i === 3) v.rightPaw.add(makeItem('mate', 1)); if (i === 5) v.rightPaw.add(makeItem('horn', 1));
      if (top) { o.position.set(stands[i][0], stands[i][1] + 0.1, stands[i][2]); o.scale.setScalar([1.14, 0.96, 0.92][i]); }
      else { const k = i - 3, side = k % 2 ? 1 : -1, row = Math.floor(k / 2); o.position.set(side * (3.5 + row * 1.2), 0, -0.9 - row * 0.8); o.rotation.y = -side * (0.5 + row * 0.12); { const x = p.x + Math.cos(yaw) * o.position.x + Math.sin(yaw) * o.position.z, z = p.z - Math.sin(yaw) * o.position.x + Math.cos(yaw) * o.position.z, q = { s, d: 0 }; t.project(m, x, z, q); o.position.y = t.ground(m, x, z, q) - this.root.position.y - 0.015; } }
      const sh = new THREE.Mesh(this.spot, this.spotMat); sh.position.set(o.position.x, o.position.y + (top ? 0.01 : 0.035), o.position.z + 0.06); sh.scale.setScalar(o.scale.x); sh.renderOrder = 2; this.root.add(sh);
      this.people.push({ v, p: pose, place: i + 1, t: i * 0.31, o, y: o.position.y });
      if (top) { const sl = new SledView(assets.sleds, r.sled, { lod: 1 }); sl.root.position.set([0, -4.9, 4.9][i], 0, [2.15, 1.35, 1.35][i]); sl.root.rotation.y = [0.5, 0.75, -0.75][i]; if (i > 0) { this.root.add(sl.root); this.sleds.push(sl); } void SLEDS; }
    });
    this.cup.scale.setScalar(1.12); this.people[0]?.o.add(this.cup); this.root.updateMatrixWorld(true); this.focus.copy(this.root.position);
  }
  update(dt: number, time: number): void {
    this.t += dt; const T = this.t, r = this.root, yaw = r.rotation.y;
    for (const q of this.people) {
      q.t += dt; const hop = q.place === 1 ? Math.abs(Math.sin(q.t * 4.2)) ** 1.5 * 0.05 * clamp01(T - 0.5) : 0; q.o.position.y = q.y + hop; q.p.bounce = q.place === 1 ? Math.max(0, 0.6 - hop * 18) * 0.6 : 0;
      q.p.celebrate = q.place <= 3 ? 1 : 0.35 + 0.35 * Math.sin(q.t * 1.5); q.p.wave = q.place > 3 ? Math.max(0, Math.sin(q.t * 0.9 + q.place * 1.9)) : q.place === 3 ? clamp01(1.1 + 1.7 * Math.sin(q.t * 0.8 - 0.6)) : 0;
      // heads half turned: the eyes of a capybara sit on the sides, straight from the front they are hardly seen
      q.p.lookYaw = q.place > 3 ? 0.34 * Math.sin(q.t * 0.6 + q.place * 2.3) : [0.42 * Math.max(-1, Math.min(1, 1.8 * Math.sin(q.t * 0.55 + 0.9))), -0.46, 0.46][q.place - 1] + Math.sin(q.t * 0.5) * 0.1; q.p.lookPitch = q.place > 3 ? 0.2 : 0.1;
      if (q.place === 4) { const k = (q.t + 1.2) % 5; q.p.sipT = k < 3.4 ? k / 3.4 : -1; q.p.celebrate = 0; q.p.wave *= q.p.sipT < 0 ? 1 : 0; }
      if (q.place === 3) q.p.celebrate = 1 - q.p.wave;   // cheering takes both paws
      if (q.place === 5) { q.p.celebrate = 0; q.p.wave = clamp01(0.75 + 1.6 * Math.sin(q.t * 0.7 + 1)); }
      if (q.place === 6) { const k = (q.t + 0.5) % 3.6; q.p.hornT = k < 2.6 ? k / 2.6 : -1; q.p.celebrate = 0; q.p.wave = 0; }
      if (q.place === 7) { q.p.celebrate = 0.85; q.p.wave = 0; }
      q.p.sad = q.place === 8 ? 0.8 : 0; if (q.place === 8) { q.p.celebrate = 0; q.p.wave = 0; }
      // the winner holds the cup from below with both paws and lifts it a little. It sits where the paws really are, whatever build the winner has
      if (q.place === 1) { const up = 0.5 + 0.5 * Math.sin(q.t * 3.6), w = 0.05 * Math.sin(q.t * 1.8), y = 0.60 + 0.08 * up; this.hl.set(w + 0.112, y, 0.55); this.hr.set(w - 0.112, y, 0.55); q.v.setHands(this.hl, this.hr); }
      q.v.update(dt, q.p);
      if (q.place === 1) { const c = this.cup; q.o.updateMatrixWorld(true); q.o.worldToLocal(q.v.wrist(true, this.hl)); q.o.worldToLocal(q.v.wrist(false, this.hr)); c.position.set((this.hl.x + this.hr.x) / 2, (this.hl.y + this.hr.y) / 2 + 0.03, (this.hl.z + this.hr.z) / 2 - 0.004); c.rotation.set(-0.06, 0.2 * Math.sin(q.t * 0.9), Math.atan2(this.hl.y - this.hr.y, this.hl.x - this.hr.x)); }
    }
    for (const s of this.sleds) s.update(dt, { speed: 0, steer: 0, drift: 0, air: 0, bounce: 0, boosters: 0, time, freeL: 1, freeR: 1 });
    this.fireworks(dt); this.party -= dt; if (this.party <= 0) { this.party = 1.6; for (const a of [-6.6, 6.6]) this.fx.confetti(r.position.x + Math.cos(yaw) * a + Math.sin(yaw) * 1.5, r.position.y + 0.8, r.position.z - Math.sin(yaw) * a + Math.cos(yaw) * 1.5, -Math.sign(a) * Math.cos(yaw), Math.sign(a) * Math.sin(yaw)); }
    // starts wide, drifts in on the winner, then circles slowly
    const k = smooth(clamp01(T / 3)), a = yaw + 0.42 - k * 0.42 + Math.sin(T * 0.16) * 0.2, d = 12 - k * 4.7, c = this.camera.cam; c.up.set(0, 1, 0); c.position.set(r.position.x + Math.sin(a) * d, r.position.y + 3.1 - k * 0.55, r.position.z + Math.cos(a) * d); c.lookAt(r.position.x - Math.cos(a) * 0.12, r.position.y + 1.36, r.position.z + Math.sin(a) * 0.12); if (Math.abs(c.fov - 45) > 0.1) { c.fov = 45; c.updateProjectionMatrix(); }
    this.camera.fwd.set(-Math.sin(a), 0, -Math.cos(a));
  }
  dispose(): void { this.spot.dispose(); this.spotMat.map?.dispose(); this.spotMat.dispose(); this.cup.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); for (const q of this.people) q.v.dispose(); for (const s of this.sleds) s.dispose(); this.root.removeFromParent(); }
}

// One racer on screen: sled, capybara, whatever they are holding, and the pose that sells it.
import { BodyFade } from '../render/nearFade';
import * as THREE from 'three';
import { RESCUE, SPEED } from '../tuning';
import { SLEDS, type ItemId, type Outfit } from '../shared/roster';
import { rampHeight } from '../sim/track';
import { clamp, clamp01, smoothstep, wrapPi } from '../sim/math';
import type { Sled } from '../sim/sled';
import type { Race } from '../sim/race';
import { CapybaraView } from '../render/capybara/CapybaraView';
import { defaultPose, type DriverPose } from '../render/capybara/types';
import { SledView } from '../render/sled/SledView';
import type { SledPose } from '../render/sled/types';
import type { SledFx } from '../render/fx/Effects';
import { Heap } from '../render/fx/Heap';
import { makeItem, type ItemModelId } from '../render/items/ItemModels';
import type { RacerAssets } from './assets';

const UP = new THREE.Vector3(0, 1, 0), _f = new THREE.Vector3(), _r = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _e = new THREE.Euler();
const HELD: Partial<Record<ItemId, { model: ItemModelId; at: 'shoulder' | 'paw' }>> = {
  rpg: { model: 'rpg', at: 'shoulder' }, harpoon: { model: 'harpoon', at: 'shoulder' }, grenade: { model: 'grenade', at: 'paw' }, mate: { model: 'mate', at: 'paw' }, yeti: { model: 'horn', at: 'paw' },
};

/** 0 → 1 over `len` seconds after `start()`, -1 when idle. */
class Act { t = -1; constructor(readonly len: number) {} start(): void { this.t = 0; } step(dt: number): number { if (this.t < 0) return -1; this.t += dt / this.len; if (this.t >= 1) this.t = -1; return this.t; } }

export class RacerView {
  readonly root = new THREE.Group();
  readonly sled: SledView;
  readonly capy: CapybaraView;
  readonly pose: DriverPose = defaultPose();
  readonly fx: SledFx;
  /** Interpolated position and direction of this frame. */
  readonly pos = new THREE.Vector3(); yaw = 0;
  private readonly sp: SledPose = { speed: 0, steer: 0, drift: 0, air: 0, bounce: 0, boosters: 0, time: 0 };
  private readonly up = new THREE.Vector3(0, 1, 0);
  private roll = 0; private pitch = 0; private bounce = 0; private boosters = 0; private brake = 0; private drift = 0; private airK = 0; private kerb = 0; private aim = 0; private tuck = 0; private duck = 0; private look = 0; private angry = 0; private idleT = 1.5 + Math.random() * 2; private idleK = 0; private idleKind = 0; private idleSide = 1; private idleLen = 1; private shift = 0; private frost = 0;
  private readonly throwA = new Act(0.55); private readonly sipA = new Act(1.25); private readonly hornA = new Act(1.5); private readonly waveA = new Act(1.7);
  private heldId = ''; private held: THREE.Object3D | null = null; private useT = 0; private back = false; private swing = 0;
  private readonly heap = new Heap();
  private readonly shield: THREE.Object3D; private shieldK = 0;
  private readonly mark: THREE.Sprite;
  warned = false; ended = 0; flip = 0;
  near = true;
  /** See-through when it would block the view. */
  readonly body: BodyFade; clear = 1;

  constructor(assets: RacerAssets, readonly s: Sled, outfit: Outfit, private readonly markMat: THREE.SpriteMaterial, lod: 0 | 1, shells: number) {
    this.sled = new SledView(assets.sleds, s.sledId, { lod }); this.sled.setDriver(s.capyId);
    this.capy = new CapybaraView(assets.capys, s.capyId, outfit, { lod, shells });
    this.capy.setHands(this.sled.handL, this.sled.handR);
    this.sled.seat.add(this.capy.root); this.root.add(this.sled.root); this.body = new BodyFade(this.root, this.capy.materials);
    this.pose.inside = s.sledId === 'tub'; this.pose.posture = SLEDS.find(q => q.id === s.sledId)!.posture;
    this.shield = makeItem('yuzu'); this.shield.visible = false; this.root.add(this.shield);
    this.root.add(this.heap.mesh);
    this.mark = new THREE.Sprite(this.markMat); this.mark.visible = false; this.root.add(this.mark);
    this.fx = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, nx: 0, ny: 1, nz: 0, speed01: 0, surface: 'snow', grounded: true, driftDir: 0, wallX: 0, wallZ: 0, roomR: 99, roomL: 99, driftLevel: 0, boost01: 0, boosters01: 0, brake01: 0, grind: false, singed: 0, buried: 0, isPlayer: s.isPlayer, sledId: s.sledId, runnerL: new THREE.Vector3(), runnerR: new THREE.Vector3() };
  }

  /** Detail by distance; the player always gets everything. */
  private shade = -1;
  /** Cheaper shadows with distance. d = metres to the camera. */
  setShadow(d: number): void { const k = d < 16 ? 2 : d < 75 ? 1 : 0; if (k === this.shade) return; this.shade = k; this.capy.setShadow(k); this.sled.root.traverse(o => { if ((o as THREE.Mesh).isMesh && o.name === 'body') o.castShadow = k > 0; }); }
  setDetail(near: boolean, shells: number): void { if (near === this.near) return; this.near = near; this.sled.setLod(near ? 0 : 1); this.capy.setQuality(near ? shells : 0, near ? 0 : 1); }

  // ---- reactions to simulation events
  landed(impact: number): void { this.bounce = Math.max(this.bounce, clamp(impact / 14, 0.15, 1)); }
  used(item: ItemId, back = false): void {
    this.useT = 0.45; this.back = back; if (this.held && this.heldId === item && HELD[item]?.at === 'shoulder') this.barrel(1);
    if (item === 'grenade' || item === 'yuzu' && this.s.shieldT <= 0) this.throwA.start();
    else if (item === 'mate') this.sipA.start(); else if (item === 'yeti') this.hornA.start();
  }
  wave(): void { this.waveA.start(); }

  update(dt: number, time: number, alpha: number, race: Race): void {
    const s = this.s, p = this.pose, k = (r: number): number => 1 - Math.exp(-r * dt);
    const x = s.px + (s.x - s.px) * alpha, y = s.py + (s.y - s.py) * alpha, z = s.pz + (s.z - s.pz) * alpha;
    this.pos.set(x, y, z); this.yaw = s.pyaw + wrapPi(s.yaw - s.pyaw) * alpha;
    const speed = s.speed / SPEED.base, vyaw = s.speed > 3 ? Math.atan2(s.vx, s.vz) : this.yaw;
    // ---- attitude: along the slope on the ground, along the flight path in the air
    _n.set(s.nx, s.ny, s.nz);
    if (!s.grounded) { const hv = Math.max(8, Math.hypot(s.vx, s.vz)), a = clamp(s.vy / hv, -0.7, 0.55) * 0.8; _n.set(-Math.sin(vyaw) * a, 1, -Math.cos(vyaw) * a).normalize(); }
    // on the hook of the rescue it hangs level, whatever it was doing before
    if (s.rescueT > 0 && s.rescueT < RESCUE.time * 0.7) { this.flip = 0; this.up.set(0, 1, 0); }
    this.up.lerp(_n, k(s.grounded ? 16 : 5)).normalize();
    this.drift += (s.driftDir * (0.62 + 0.38 * clamp01(s.driftCharge / 2)) - this.drift) * k(11);
    this.airK += ((s.grounded ? 0 : 1) - this.airK) * k(s.grounded ? 14 : 8);
    this.roll += ((s.busy ? 0 : -s.steer * 0.07 * Math.min(1, speed) - this.drift * 0.13 - (s.onRail ? s.tilt * 0.55 + Math.sin(time * 17) * 0.05 * clamp01((Math.abs(s.tilt) - 0.45) * 2) : 0)) - this.roll) * k(10);
    if (s.wobbleT > 0) this.roll += Math.sin(time * 26) * s.wobbleT * 0.12 * s.wobbleSide;
    _f.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); _f.addScaledVector(this.up, -_f.dot(this.up)).normalize(); _r.crossVectors(this.up, _f);
    this.root.quaternion.setFromRotationMatrix(_m.makeBasis(_r, this.up, _f)); this.root.position.copy(this.pos);
    // over the row of blocks beside a jump the runners climb, they do not cut through it
    let over = 0; if (s.grounded) for (const q of s.route.ramps) if (s.p.s > q.s0 + 1 && s.p.s < q.s1) for (const e of [q.d0, q.d1]) { if (e === undefined) continue; const x = Math.abs(s.p.d - e - (e === q.d0 ? -0.22 : 0.22)); if (x < 0.95) over = Math.max(0, rampHeight({ ...q, d0: undefined, d1: undefined }, s.p.s, 0, 9) + (q.kind === 'wood' ? 0.14 : 0.2) - rampHeight(q, s.p.s, s.p.d, 9)) * (1 - smoothstep(0.45, 0.95, x)); }
    this.kerb += (over - this.kerb) * k(over > this.kerb ? 30 : 12); this.root.position.addScaledVector(this.up, this.kerb);
    // ---- hits: a spin on the spot, or a proper somersault
    const spin = s.hit === 'spin' ? s.spinAngle : 0;
    if (s.hit === 'tumble') this.flip += dt * 9.5; else if (this.flip) { const r = Math.ceil(this.flip / (Math.PI * 2)) * Math.PI * 2; this.flip = r - this.flip < 0.05 ? 0 : Math.min(r, this.flip + dt * 11); if (this.flip === r) this.flip = 0; }
    const trick = s.trick >= 0 ? clamp01(s.trickT) : 0, ease = trick * trick * (3 - 2 * trick), turn = Math.PI * 2 * ease;
    this.brake += ((s.ctl.brake && s.grounded && !s.busy && !s.onRail && s.speed > 8 ? 1 : 0) - this.brake) * k(10);
    let tx = -this.pitch + this.brake * 0.035, ty = spin, tz = this.roll;
    if (s.trick >= 0) { const t = s.trick % 6; if (t === 0 || t === 3) ty -= turn * s.trickDir; else if (t === 1) tz += turn * s.trickDir; else if (t === 4) tx -= turn; }
    tx += this.flip; if (this.flip) tz += Math.sin(this.flip * 0.5) * 0.5;
    // in the avalanche: up to the chest in snow and thrown about like a cork
    const bury = s.buried; if (bury > 0) { tz += bury * (Math.sin(time * 5.1) * 0.27 + Math.sin(time * 8.3 + 1) * 0.08); tx += bury * (Math.sin(time * 3.9 + 0.7) * 0.20 - 0.06); ty += bury * Math.sin(time * 2.9) * 0.22; }
    this.heap.update(dt, bury, speed); this.sled.sunk = bury > 0.5;
    this.sled.root.quaternion.setFromEuler(_e.set(tx, ty, tz, 'YXZ'));
    // somersaults turn around the middle, not around the runners
    const c = 0.55 * (1 - Math.cos(tx)) + 0.5 * (1 - Math.cos(tz)); this.sled.root.position.set(bury * Math.sin(time * 6) * 0.12, c * 0.9 - bury * (0.40 - 0.10 * Math.sin(time * 4.3)) * (1 - Math.abs(Math.sin(tx / 2))), 0);   // still head over heels: not sunk in, or only the runners would look out
    // ---- sled
    this.bounce *= Math.exp(-7 * dt);
    this.boosters += ((s.boosterT > 0 ? 1 : 0) - this.boosters) * k(9);
    const q = this.sp; q.speed = speed; q.steer = s.steer; q.drift = this.drift; q.air = this.airK; q.bounce = this.bounce; q.boosters = this.boosters < 0.01 ? 0 : this.boosters; q.time = time; q.freeL = this.capy.free[0]; q.freeR = this.capy.free[1]; this.sled.update(dt, q);
    // ---- driver
    const it = s.itemRoulette > 0 || s.busy || this.flip ? null : s.item, held = it && HELD[it] || null;   // stowed away while tumbling
    if (this.useT > 0) this.useT -= dt;
    this.hold(held && (this.useT <= 0 || held.at === 'shoulder') ? held : this.sipA.t >= 0 ? HELD.mate! : this.hornA.t >= 0 ? HELD.yeti! : this.useT > 0 && this.heldId && HELD[this.heldId as ItemId]?.at === 'shoulder' ? HELD[this.heldId as ItemId]! : null);
    this.aim += ((this.held && (this.heldId === 'rpg' || this.heldId === 'harpoon') ? 1 : 0) - this.aim) * k(12);
    if (this.held && this.heldId && HELD[this.heldId as ItemId]?.at === 'shoulder') this.barrel(k(14)); else { this.swing = 0; }
    this.tuck += ((s.boostT > 0 && !s.busy ? 1 : 0) - this.tuck) * k(9); this.duck += ((this.warned ? 1 : 0) - this.duck) * k(10);
    // look at whoever drives alongside, otherwise into the turn
    let want = -(s.steer * 0.45 + this.drift * 0.5), glare = 0; const foe = race.rivalryOf(s.index);
    if (!s.busy) for (const o of race.sleds) {
      if (o === s) continue; const dx = o.x - s.x, dz = o.z - s.z, l = dx * dx + dz * dz; if (l > 60) continue;
      const a = wrapPi(Math.atan2(dx, dz) - this.yaw); if (Math.abs(a) > 2.1) continue; want = a * 0.8; glare = o.index === foe ? 1 : 0; if (glare) break;
    }
    // going straight nobody sits like a statue: a glance over the shoulder, a look at the view, a shift of weight, a little hop on the seat
    const quiet = s.grounded && !s.busy && !s.finished && speed > 0.25 && Math.abs(s.steer) < 0.3 && Math.abs(this.drift) < 0.1 && !this.warned && s.boostT <= 0 && !this.held;
    this.idleT -= dt; if (this.idleT < -this.idleLen || (this.idleT < 0 && !quiet)) this.idleT = quiet ? 1.4 + Math.random() * 2.6 : Math.max(this.idleT, 0.5);
    else if (this.idleT < 0 && this.idleK === 0) { this.idleKind = Math.floor(Math.random() * 4); this.idleSide = Math.random() < 0.5 ? -1 : 1; this.idleLen = [0.95, 1.7, 1.3, 0.5][this.idleKind]; }
    this.idleK = this.idleT < 0 ? Math.max(0.001, smoothstep(0, 0.22, -this.idleT / this.idleLen) * smoothstep(1, 0.75, -this.idleT / this.idleLen)) : 0;
    const act = this.idleKind, on = this.idleK, side = this.idleSide; let up = 0; if (on > 0) { if (act === 0) want += (side * 1.35 - want) * on; else if (act === 1) { want += (side * 0.75 - want) * on; up = 0.16 * on; } else if (act === 3 && this.idleT + dt >= 0) this.bounce += 0.9; }
    this.shift += ((act === 2 ? side * 0.62 * on : act === 1 ? -side * 0.22 * on : 0) - this.shift) * k(7);
    this.look += (clamp(want, -1.35, 1.35) - this.look) * k(6); this.angry += (glare - this.angry) * k(5);
    p.speed = speed; p.steer = s.steer; p.lean = clamp(s.steer * 0.55 + this.drift * 0.6 + this.shift, -1, 1); p.drift = this.drift; p.air = this.airK; p.bounce = this.bounce * 2.2; p.trick = s.trick; p.trickT = trick; p.tuck = this.tuck; p.aim = this.aim; p.aimYaw = this.swing;
    p.throwT = this.throwA.step(dt); p.sipT = this.sipA.step(dt); p.hornT = this.hornA.step(dt); const w = this.waveA.step(dt); p.wave = w < 0 ? 0 : Math.sin(Math.PI * w) ** 0.4;
    p.hit = s.hit ? 1 : this.flip ? 0.7 : s.stallT > 0 ? 0.4 : 0; p.singed = s.singed; p.lookYaw = this.look; p.lookPitch = this.airK * -0.15 + up; p.duck = this.duck; p.brake = this.brake; p.angry = this.angry;
    if (s.finished) { this.ended = Math.min(1, this.ended + dt * 1.2); p.celebrate = s.place <= 3 ? this.ended : 0; p.sad = s.place > 5 ? this.ended * 0.7 : 0; }
    this.frost = Math.max(this.frost - dt / 4.5, s.buried); this.capy.setSnow(clamp01(this.frost * 1.4) * 0.92); this.capy.update(dt, p);
    // ---- glowing yuzu circling the sled
    this.shieldK += ((s.shieldT > 0 ? 1 : 0) - this.shieldK) * k(8); this.shield.visible = this.shieldK > 0.02;
    if (this.shield.visible) { const a = time * 3.1 + s.index; this.shield.position.set(Math.sin(a) * 1.35, 0.85 + Math.sin(time * 4.3) * 0.14, Math.cos(a) * 1.45); this.shield.rotation.set(a, a * 1.3, 0); this.shield.scale.setScalar(this.shieldK * (s.shieldT < 2.5 ? 1 + 0.16 * Math.sin(time * 18) : 1)); }
    // ---- small angry sign above whoever has a score to settle
    const show = foe >= 0 && race.sleds[foe].isPlayer && !s.finished; this.mark.visible = show && this.near && this.clear > 0.6;
    if (this.mark.visible) { this.capy.headTop.getWorldPosition(this.mark.position); this.root.worldToLocal(this.mark.position); this.mark.position.y += 0.42 + Math.sin(time * 5) * 0.03; const g = 0.42 + 0.05 * Math.sin(time * 9); this.mark.scale.set(g, g, 1); }
    // ---- for the effects
    const f = this.fx; f.x = x; f.y = y; f.z = z; f.vx = s.vx; f.vy = s.vy; f.vz = s.vz; f.yaw = this.yaw; f.nx = this.up.x; f.ny = this.up.y; f.nz = this.up.z; f.speed01 = speed; f.surface = s.surface; f.grounded = s.grounded && !this.flip; f.driftDir = s.driftDir; f.driftLevel = s.driftLevel;
    f.boost01 = s.boostT > 0 ? clamp01(s.boostT / Math.max(0.3, s.boostMax)) : 0; f.boosters01 = clamp01(s.boosterT / 0.4); f.grind = s.onRail; f.brake01 = this.brake; f.singed = s.singed; f.buried = s.buried;
    if (s.route.side?.edge === 'tunnel') { const r = s.route, w = r.at(r.hw, s.p.s) + 0.7; f.wallX = -r.at(r.fz, s.p.s); f.wallZ = r.at(r.fx, s.p.s); f.roomR = w - s.p.d; f.roomL = w + s.p.d; } else f.roomR = f.roomL = 99;
    this.root.updateWorldMatrix(true, true); this.sled.runners[0].getWorldPosition(f.runnerL); this.sled.runners[1].getWorldPosition(f.runnerR);
  }

  private hold(h: { model: ItemModelId; at: 'shoulder' | 'paw' } | null): void {
    const id = h ? (Object.keys(HELD) as ItemId[]).find(i => HELD[i] === h)! : ''; if (id === this.heldId) return;
    this.held?.removeFromParent(); this.held = null; this.heldId = id; this.swing = 0;
    if (h) { this.held = makeItem(h.model, this.s.isPlayer ? 0 : 1); (h.at === 'shoulder' ? this.capy.shoulderMount : this.capy.rightPaw).add(this.held); if (h.at === 'paw' && h.model === 'grenade') this.held.scale.setScalar(1); const g = this.held.getObjectByName(h.model === 'harpoon' ? 'grip2' : 'grip'); if (g && h.at === 'shoulder') { this.pose.aimY = g.position.y; this.pose.aimZ = g.position.z; } }
  }
  /** The tube on the shoulder points where the shot goes: along the way the sled travels rather than its nose, as far as the shoulders allow in a drift, and to the rear for a shot backwards. */
  private barrel(k: number): void {
    const s = this.s, slip = s.speed > 4 ? 0.5 * Math.tanh(wrapPi(Math.atan2(s.vx, s.vz) - this.yaw) / 0.5) : 0, want = this.back && this.useT > 0 ? Math.PI : slip - clamp(this.look * 0.35, -0.35, 0.35) * this.aim;
    this.swing += wrapPi(want - this.swing) * k; if (this.held) this.held.rotation.y = this.swing;
  }
  /** The tube is empty after the shot. */
  emptyTube(): void { const o = this.held?.getObjectByName('loaded'); if (o) o.visible = false; }
  /** World position of the launcher's mouth, for flashes. */
  muzzle(out: THREE.Vector3): THREE.Vector3 { const o = this.held?.getObjectByName('muzzle'); if (o) return o.getWorldPosition(out); return out.copy(this.pos).addScaledVector(UP, 1.2); }

  dispose(): void { this.heap.dispose(); this.body.dispose(); this.held?.removeFromParent(); this.capy.dispose(); this.sled.dispose(); this.root.removeFromParent(); }
}

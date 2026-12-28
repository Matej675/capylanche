// The camera behind the sled: springy, widens with speed, leans into drifts, shakes when things blow up.
import * as THREE from 'three';
import { CAMERA, SPEED } from '../tuning';
import { clamp, clamp01, wrapPi } from '../sim/math';
import type { Sled } from '../sim/sled';

export class ChaseCamera {
  readonly cam = new THREE.PerspectiveCamera(66, 1.6, 0.12, 5200);
  readonly fwd = new THREE.Vector3(0, 0, 1);
  shakeOn = true;
  /** extra metres behind the sled, e.g. to get the yeti into the picture */
  pull = 0;
  /** seconds left of a look back over the sled (hard cut in and out) */
  rear = 0;
  /** what the look back shows behind the sled: a place on the ground */
  readonly behind = new THREE.Vector3();
  /** seconds left of the side view of the yeti's blow, and where the yeti is */
  aside = 0; readonly beast = new THREE.Vector3(); private side = NaN; private bend = 0; private held = 0;
  /** Trees and rocks near the yeti's blow: the side view goes where none of them is in the way. */
  blockers: { x: number; z: number; r: number }[] = [];
  /** Moves a place back between the walls of a tunnel. */
  cage: ((q: { x: number; z: number }) => void) | null = null; private readonly spot = { x: 0, z: 0 };
  private yaw = 0; private y = 0; private vy = 0; private dist = 6.2; private fov = 66; private roll = 0; private slide = 0; private trauma = 0; private dip = 0; private dipV = 0; private slope = 0; private fresh = true; private t = 0; private kick = 0;
  private readonly target = new THREE.Vector3();

  snap(): void { this.fresh = true; }
  shake(a: number): void { if (this.shakeOn) this.trauma = Math.min(1, Math.max(this.trauma, a)); }
  /** 0..1: a rival sits right in front of the driver and would be hidden behind them: look over the driver's head. */
  peek = 0; private lift = 0;
  /** Landing: the camera sinks for a moment. */
  thump(v: number): void { this.dipV -= v; }
  boost(level: number): void { this.kick = Math.max(this.kick, 0.4 + level * 0.25); }

  /** pos/yaw = interpolated sled. ceiling = highest allowed camera height above the sled (tunnels). */
  update(dt: number, s: Sled, pos: THREE.Vector3, sledYaw: number, ground: (x: number, z: number, y: number) => number, ceiling: number): void {
    const k = (r: number): number => this.fresh ? 1 : 1 - Math.exp(-r * dt);
    this.t += dt;
    const sp = s.speed / SPEED.base, move = s.speed > 4 ? Math.atan2(s.vx, s.vz) : sledYaw;
    // mostly look where the sled is going, a little where its nose points: drifts stay readable
    const want0 = move + wrapPi(sledYaw - move) * (s.driftDir ? 0.3 : s.busy ? 0 : 0.5);
    // and a little into the coming bend, so the road stays in the picture instead of the bank
    let b = 0;
    if (s.grounded && !s.busy && !s.onRail && s.speed > 8) { const r = s.route, a = Math.min(r.length - 1, s.p.s + 9 + s.speed * 0.5); b = clamp(wrapPi(Math.atan2(r.at(r.fx, a), r.at(r.fz, a)) - move) * CAMERA.bend, -CAMERA.bendMax, CAMERA.bendMax); }
    this.bend += (b - this.bend) * k(s.grounded ? 3.6 : 1.4);
    // tossed about in the avalanche: the camera keeps to the road and shows where it goes on
    this.held += ((s.buried > 0.05 ? 1 : 0) - this.held) * k(s.buried > 0.05 ? 7 : 1.6);
    let want = want0 + this.bend; if (this.held > 0.01) { const r = s.route, a = Math.min(r.length - 1, s.p.s + 15); want += wrapPi(Math.atan2(r.at(r.fx, a), r.at(r.fz, a)) - want) * this.held; }
    this.yaw = this.fresh ? want : this.yaw + wrapPi(want - this.yaw) * k(s.busy ? 2.5 : CAMERA.follow);
    this.kick *= Math.exp(-2.2 * dt);
    const boost = clamp01(s.boostT / 0.4), wide = clamp01((sp - 0.35) / 1.15);
    this.dist += (CAMERA.dist + wide * CAMERA.distSpeed + boost * CAMERA.distBoost + (s.hit ? 1.6 : 0) + this.pull - this.dist) * k(this.pull > 0.5 ? 2.2 : 4);
    this.fov += (CAMERA.fov + wide * CAMERA.fovSpeed + boost * CAMERA.fovBoost + this.kick * 6 - this.fov) * k(6);
    this.slide += (s.driftDir * -0.75 - this.slide) * k(3.5);
    this.roll += ((s.busy ? 0 : s.steer * 0.022 + s.driftDir * 0.035) - this.roll) * k(5);
    if (s.buried > 0.05 && this.shakeOn) { this.roll += s.buried * Math.sin(this.t * 3.1) * 0.55 * dt; this.trauma = Math.max(this.trauma, 0.34 * s.buried); }
    const slope = s.grounded ? clamp(s.vy / Math.max(10, s.speed), -0.65, 0.35) : clamp(s.vy / Math.max(14, s.speed), -0.55, 0.25);
    this.slope += (slope - this.slope) * k(s.grounded ? 5 : 2.6);
    // height follows on a critically damped spring so bumps are felt, not seen
    if (this.fresh) { this.y = pos.y; this.vy = 0; } else { const w = 17; this.vy += (w * w * (pos.y - this.y) - 2 * w * (this.vy - s.vy * 0.86)) * dt; this.y += this.vy * dt; if (Math.abs(this.y - pos.y) > 2.2) this.y = pos.y + Math.sign(this.y - pos.y) * 2.2; }
    this.dipV += (-90 * this.dip - 13 * this.dipV) * dt; this.dip += this.dipV * dt; this.dip = clamp(this.dip, -0.55, 0.3);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -fz, rz = fx;
    this.lift += (this.peek * CAMERA.peek - this.lift) * k(this.peek > 0 ? 2.4 : 1.2);
    const up = Math.min(CAMERA.height + wide * 0.2 + this.pull * 0.32 + this.lift, ceiling), d = this.dist;
    let cx = pos.x - fx * d + rx * this.slide, cz = pos.z - fz * d + rz * this.slide, cy = this.y + up - this.slope * d * 0.86 + this.dip;
    if (this.cage) { const q = this.spot; q.x = cx; q.z = cz; this.cage(q); cx = q.x; cz = q.z; }
    const g = ground(cx, cz, cy); if (cy < g + 0.95) cy = Math.min(g + 0.95, Math.max(cy, this.y + ceiling + 0.4));
    this.fwd.set(fx, this.slope, fz).normalize();
    // the sled sits in the lower third, the road ahead fills the middle
    this.target.set(pos.x + fx * 7 + rx * this.slide * 0.35, this.y + 1.15 + this.slope * 7 + this.dip * 0.4, pos.z + fz * 7 + rz * this.slide * 0.35);
    const c = this.cam; c.up.set(0, 1, 0);
    if (this.trauma > 0) { const q = this.trauma * this.trauma, n = (i: number): number => Math.sin(this.t * (31 + i * 7.3) + i * 2.1) * Math.sin(this.t * (19 + i * 3.1) + i); cx += n(1) * q * 0.4; cy += n(2) * q * 0.4; cz += n(3) * q * 0.4; this.target.y += n(4) * q * 0.5; this.roll += n(5) * q * 0.02; this.trauma = Math.max(0, this.trauma - dt * 1.7); }
    if (this.aside > 0) { this.aside -= dt; this.asideView(pos, Math.sin(move), Math.cos(move), ground); if (this.aside <= 0) { this.fresh = true; this.side = NaN; } return; }
    if (this.rear > 0) {
      this.rear -= dt; let bx0 = pos.x - this.behind.x, bz0 = pos.z - this.behind.z; const bl = Math.hypot(bx0, bz0); if (bl > 8 && bl < 220) { bx0 /= bl; bz0 /= bl; } else { bx0 = fx; bz0 = fz; }
      this.rearView(pos, bx0, bz0, ground); if (this.rear <= 0) this.fresh = true; else return;
    }
    c.position.set(cx, cy, cz); c.lookAt(this.target); c.rotateZ(this.roll);
    if (Math.abs(c.fov - this.fov) > 0.01) { c.fov = this.fov; c.updateProjectionMatrix(); }
    this.fresh = false;
  }
  /** From the front and the far side: the sled, and the yeti with its raised paw beside it. */
  private asideView(pos: THREE.Vector3, fx: number, fz: number, ground: (x: number, z: number, y: number) => number): void {
    const c = this.cam, b = this.beast, mx = (pos.x + b.x) / 2, mz = (pos.z + b.z) / 2, my = Math.max(pos.y, b.y); let ax = pos.x - b.x, az = pos.z - b.z; const q = ax * fx + az * fz; ax -= q * fx; az -= q * fz; const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
    // one place for the whole cut: the first one with a free view, else the one with most room
    if (Number.isNaN(this.side)) { let best = -1; this.side = 3.6; for (const k of [3.6, 2, 0.4, -1.2, -3]) { let room = 9; for (const q of this.blockers) for (let i = 0; i <= 5; i++) { const t = i / 5 * 0.85, px = mx + (fx * 7.4 + ax * k) * (1 - t), pz = mz + (fz * 7.4 + az * k) * (1 - t); room = Math.min(room, Math.hypot(q.x - px, q.z - pz) - q.r); } if (room > best + 0.3) { best = room; this.side = k; } if (room > 0.8) break; } }
    const x = mx + fx * 7.4 + ax * this.side, z = mz + fz * 7.4 + az * this.side, y = Math.max(my + 1.5 + this.slope * 7.4, ground(x, z, my + 1) + 0.8);
    c.up.set(0, 1, 0); c.position.set(x, y, z); this.target.set(mx, my + 2.0, mz); c.lookAt(this.target); if (this.trauma > 0) c.rotateZ(Math.sin(this.t * 47) * this.trauma * this.trauma * 0.04); this.fwd.subVectors(this.target, c.position).normalize();
    if (Math.abs(c.fov - 54) > 0.01) { c.fov = 54; c.updateProjectionMatrix(); }
  }
  /** In front of the sled, looking back up the mountain: the driver in the lower third, behind it the whole wall of snow, from its foot to its crest, and sky above. */
  private rearView(pos: THREE.Vector3, fx: number, fz: number, ground: (x: number, z: number, y: number) => number): void {
    const c = this.cam, u = this.rear, fov = 42, dd = 8.2 + u, sd = 1.5 - u * 0.5, rx = -fz, rz = fx, bx = pos.x + fx * dd + rx * sd, bz = pos.z + fz * dd + rz * sd;
    const far = Math.hypot(this.behind.x - bx, this.behind.z - bz), aim = Math.atan2(this.behind.y + 9 - pos.y, Math.max(far, 20)), by = Math.max(pos.y + 0.9 - dd * Math.tan(aim - fov * 0.0174533 * 0.26), ground(bx, bz, pos.y + 1) + 0.6);
    c.up.set(0, 1, 0); c.position.set(bx, by, bz); this.target.set(this.behind.x + rx * 5, this.behind.y + 9, this.behind.z + rz * 5); c.lookAt(this.target); this.fwd.subVectors(this.target, c.position).normalize();
    if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
  }
}

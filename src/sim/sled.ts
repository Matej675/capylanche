// One sled and its driver: the arcade controller. Player and rivals use exactly the same code.
import { AIR, BOOST, DRIFT, HIT, ITEM, RAIL, RESCUE, SLED_STATS, SLIP, SPEED, STEER, SURFACE, WALL, type SurfaceId } from '../tuning';
import type { CapyId, ItemId, SledId } from '../shared/roster';
import { clamp, clamp01, damp, lerp, smooth, wrapPi } from './math';
import type { Proj, Route, Track } from './track';
import type { EmitFn } from './events';

export interface Controls {
  steer: number;          // -1 left .. 1 right
  drift: boolean;         // held
  brake: boolean;         // held
  driftPress: boolean;    // edge, consumed by the sled
  item: 0 | 1 | -1;       // edge: 1 forward, -1 backward, consumed by the race
}

export type HitKind = 'spin' | 'tumble';

const tmpP: Proj = { s: 0, d: 0 };

export class Sled {
  readonly ctl: Controls = { steer: 0, drift: false, brake: false, driftPress: false, item: 0 };
  readonly stats: (typeof SLED_STATS)[string];

  // --- motion
  x = 0; y = 0; z = 0; vx = 0; vy = 0; vz = 0;
  yaw = 0;
  /** previous step, for smooth rendering between physics steps */
  px = 0; py = 0; pz = 0; pyaw = 0;
  /** ground normal, smoothed */
  nx = 0; ny = 1; nz = 0;
  speed = 0;
  route: Route;
  readonly p: Proj = { s: 0, d: 0 };
  grounded = true;
  airTime = 0;
  surface: SurfaceId = 'snow';
  steer = 0;              // smoothed stick

  // --- drift
  driftDir = 0;           // -1 left, 1 right
  driftCharge = 0;
  driftLevel = 0;
  private driftRate = 0;
  private arm = 0;        // time left to choose a drift direction
  hop = false;
  private exitT = 0;

  // --- boosts
  boostT = 0;
  boostMax = 1;
  boostPower = 1;
  private restT = 0; private restPower = 1;
  boosterT = 0;           // rocket boosters strapped on
  slipT = 0;              // slipstream charge 0..1
  slipOn = false;

  // --- air
  trick = -1;
  trickT = 0;
  private trickArmed = 0;
  /** Which way the sled spins: the stick decides, otherwise a coin toss. */
  trickDir = 1;
  private trickSeed = 0; private lastTrick = 5;

  // --- trouble
  hit: HitKind | null = null;
  hitT = 0;
  hitLen = 1;
  protectT = 0;
  wobbleT = 0;
  wobbleSide = 1;
  rescueT = 0;
  stallT = 0;             // failed start
  /** The steering help is on (easy). */
  helped = false;
  slowT = 0; slowMul = 1; // harpooned
  singed = 0;
  bumpCd = 0;
  spinAngle = 0;          // extra visual yaw while spinning or tumbling
  wallT = 0;              // time since last wall contact, for sounds
  // --- rail
  onRail = false;
  /** How far the sled has tipped over on a rail, -1 left .. 1 right. */
  tilt = 0; private tipT = 0; private railOff = 0;
  // --- items
  item: ItemId | null = null;
  itemRoulette = 0;       // >0 while the roulette spins
  itemUses = 0;
  shieldT = 0;
  // --- race
  progress = 0;
  place = 1;
  finished = false;
  finishTime = 0;
  /** Sum of time spent nearly standing still, for tests. */
  stuckT = 0;
  maxStuck = 0;
  /** Furthest point so far and the time since it last moved on: turning in circles is being stuck too. */
  private bestS = 0; idleT = 0; maxIdle = 0;
  pace = 1;               // target speed multiplier from difficulty and catch-up
  buried = 0;             // in the avalanche 0..1
  /** Routes used, for statistics. */
  readonly routesTaken = new Set<string>();

  constructor(readonly index: number, readonly capyId: CapyId, readonly sledId: SledId, readonly isPlayer: boolean, private readonly track: Track, private readonly emit: EmitFn) {
    this.stats = SLED_STATS[sledId];
    this.route = track.main;
  }

  place0(s: number, d: number): void {
    const t = this.track, q = t.pointOn(t.main, s, d, 0); this.homeS = t.sections.find(x => x.id === 'village')?.s0 ?? Infinity;
    this.route = t.main; this.p.s = s; this.p.d = d;
    this.x = this.px = q.x; this.z = this.pz = q.z;
    t.project(t.main, this.x, this.z, this.p);
    this.y = this.py = t.ground(t.main, this.x, this.z, this.p);
    this.yaw = this.pyaw = t.main.at(t.main.yaw, s);
    this.vx = this.vy = this.vz = 0; this.speed = 0; this.grounded = true; this.onRail = false;
    this.progress = s;
    this.updateNormal(1);
  }

  get kmh(): number { return this.speed * SPEED.displayFactor; }
  get busy(): boolean { return this.hit !== null || this.rescueT > 0; }
  get boosting(): boolean { return this.boostT > 0; }

  boost(b: { time: number; power: number; kick: number }, source: string, level = 0): void {
    if (this.busy) return;
    // the strongest boost counts; a weaker one that lasts longer takes over when it ends
    if (this.boostT <= 0 || b.power >= this.boostPower) {
      if (this.boostT > b.time) { this.restT = this.boostT; this.restPower = this.boostPower; }
      this.boostPower = b.power; this.boostT = b.time;
    } else if (b.time > this.boostT && b.time > this.restT) { this.restT = b.time; this.restPower = b.power; }
    this.boostMax = Math.max(this.boostT, 0.01);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    this.vx += fx * b.kick; this.vz += fz * b.kick;
    this.emit({ type: 'boost', id: this.index, source, level, x: this.x, y: this.y, z: this.z });
  }

  /** A landed trick pays by the time in the air. */
  private trickBoost(air: number): void {
    const { small: a, big: b, bigAir } = BOOST.trick, k = clamp01((air - AIR.minTrickAir) / (bigAir - AIR.minTrickAir));
    this.boost({ time: lerp(a.time, b.time, k), power: lerp(a.power, b.power, k), kick: lerp(a.kick, b.kick, k) }, 'trick', k > 0.62 ? 3 : k > 0.28 ? 2 : 1);
  }

  /** The avalanche breaks over the sled: it tumbles along slowly for a moment. */
  swallow(time: number, share: number): void {
    this.endDrift(false); this.boostT = 0; this.restT = 0; this.boostPower = 1; this.boosterT = 0; this.slipT = 0; this.trick = -1; this.slowT = time; this.slowMul = share; this.wobble(time * 0.8, 1);
    this.vx *= 0.6; this.vz *= 0.6;
  }

  /** Slapstick only: spin on the spot or fly through the air. */
  takeHit(kind: HitKind, fromX: number, fromZ: number, by: number): boolean {
    if (this.protectT > 0 || this.rescueT > 0 || this.finished || this.buried > 0.05) return false;   // deep in the avalanche nothing else can happen to you
    if (this.shieldT > 0) { this.shieldT = 0; this.protectT = 0.6; this.emit({ type: 'shieldBlock', id: this.index, by, x: this.x, y: this.y, z: this.z }); return false; }
    this.endDrift(false); this.trick = -1; this.boostT = 0; this.restT = 0; this.boosterT = 0; this.onRail = false; this.slipT = 0;
    this.hit = kind; this.hitT = 0;
    this.hitLen = kind === 'spin' ? HIT.spinTime : HIT.tumbleTime;
    const keep = kind === 'spin' ? HIT.spinKeep : HIT.tumbleKeep;
    // keep moving along the track whatever happens
    const r = this.route, fx = r.at(r.fx, this.p.s), fz = r.at(r.fz, this.p.s);
    const v = Math.max(9, this.speed * keep);
    this.vx = fx * v; this.vz = fz * v;
    if (kind === 'tumble') {
      const dx = this.x - fromX, dz = this.z - fromZ, l = Math.hypot(dx, dz) || 1;
      this.vx += dx / l * 2.5; this.vz += dz / l * 2.5;
      this.vy = HIT.tumbleUp; this.grounded = false; this.airTime = 0; this.hop = false; this.singed = 1;
    }
    this.wobbleSide = this.x * 7 % 2 > 0 ? 1 : -1;
    this.protectT = this.hitLen + HIT.protect;
    this.emit({ type: 'hit', id: this.index, by, kind, x: this.x, y: this.y, z: this.z });
    return true;
  }

  wobble(t: number, slow: number): void {
    this.wobbleT = Math.max(this.wobbleT, t); this.vx *= slow; this.vz *= slow;
    this.emit({ type: 'wobble', id: this.index });
  }

  startRescue(reason: 'fall' | 'stuck'): void {
    if (this.rescueT > 0) return;
    this.endDrift(false); this.trick = -1; this.boostT = 0; this.restT = 0; this.boosterT = 0; this.hit = null; this.onRail = false;
    this.rescueT = RESCUE.time;
    // back onto the road, after the hole
    let r = this.route, s = this.p.s;
    const hole = r.gaps.find(g => g.open && g.kind === 'bridge' && s > g.s0 - 6 && s < g.s1 + 10);
    if (hole) { // missed the bridge: back to the road around the gorge
      const main = this.track.main, side = r; s = lerp(side.forkS1, side.mergeS0, 0.36); this.route = r = main;
    }
    for (const g of r.gaps) if (g.open && s > g.s0 - 6 && s < g.s1 + 4) s = g.s1 + 7;
    if (r !== this.track.main && s > r.length - 6) s = r.length - 6;
    let d = clamp(r.at(r.line, s), -r.at(r.hw, s) + 2, r.at(r.hw, s) - 2);
    for (let i = 0; i < 6 && this.track.gapAt(r, s, d); i++) { d *= -0.5; if (i > 2) s += 5; }
    const q = this.track.pointOn(r, s, d, 0);
    this.emit({ type: 'rescue', id: this.index, reason, x: q.x, y: q.y, z: q.z, fx: this.x, fy: this.y, fz: this.z });
    this.rescueX = q.x; this.rescueZ = q.z; this.rescueY = q.y; this.p.s = s; this.p.d = d;
    this.fallY = this.y;
  }
  rescueX = 0; rescueY = 0; rescueZ = 0; private fallY = 0;

  private endDrift(reward: boolean): void {
    if (!this.driftDir) return;
    const lvl = this.driftLevel;
    this.lastDrift = this.driftDir; this.sinceDrift = 0; this.driftDir = 0; this.driftCharge = 0; this.driftLevel = 0;
    if (reward) {
      const vyaw = Math.atan2(this.vx, this.vz), a = wrapPi(this.yaw - vyaw) * DRIFT.exitPull, sp = Math.hypot(this.vx, this.vz);
      this.vx = Math.sin(vyaw + a) * sp; this.vz = Math.cos(vyaw + a) * sp;
      this.exitT = 0.22;
      if (lvl > 0) this.boost(BOOST.drift[lvl - 1], 'drift', lvl);
    }
    this.emit({ type: 'driftEnd', id: this.index, level: reward ? lvl : 0 });
  }

  private lastDrift = 0; private sinceDrift = 9; private wag = false;
  /** No bend here or just ahead. */
  private straight(): boolean { const r = this.route, s = this.p.s; for (const e of [-14, 0, 14, 30]) if (Math.abs(r.at(r.k, clamp(s + e, 0, r.length - 1))) > 0.005) return false; return true; }
  private startDrift(dir: number): void {
    this.wag = dir === -this.lastDrift && this.sinceDrift < DRIFT.zigzagTime;
    this.driftDir = dir; this.driftCharge = 0; this.driftLevel = 0; this.driftRate = DRIFT.rateMid * 0.8; this.arm = 0;
    this.emit({ type: 'driftStart', id: this.index, dir });
  }

  private lipAhead(): boolean {
    if (!this.grounded) return false;
    const s = this.p.s, reach = Math.max(6, this.speed * AIR.lipWindow);
    for (const q of this.route.ramps) if (q.trick !== false && s < q.s1 + 0.5 && s > q.s1 - reach && s > q.s0 && this.p.d > (q.d0 ?? -99) - 0.3 && this.p.d < (q.d1 ?? 99) + 0.3) return true;
    for (const g of this.route.gaps) if (g.open && s < g.s0 && s > g.s0 - reach && this.p.d > (g.d0 ?? -99) && this.p.d < (g.d1 ?? 99)) return true;
    return false;
  }

  step(dt: number, frozen: boolean): void {
    this.px = this.x; this.py = this.y; this.pz = this.z; this.pyaw = this.yaw;
    const c = this.ctl;
    this.steer = damp(this.steer, clamp(c.steer, -1, 1), STEER.response, dt);
    if (frozen) { c.driftPress = false; return; }
    this.tickTimers(dt);
    if (this.rescueT > 0) { this.stepRescue(dt); c.driftPress = false; return; }

    if (this.hit) this.stepHit(dt);
    const canSteer = !this.hit;
    const steer = canSteer ? this.steer * (this.wobbleT > 0 ? 0.55 : 1) : 0;

    if (this.railOff > 0) this.railOff -= dt;
    if (this.onRail) this.stepRail(dt);
    else {
      this.driftInput(dt, canSteer);
      if (this.grounded) this.stepGround(dt, steer); else this.stepAirYaw(dt, steer);
      this.x += this.vx * dt; this.z += this.vz * dt;
      this.locate();
      this.vertical(dt);
      this.walls(dt);
      this.obstacles();
      this.catchRail(dt);
    }
    if (this.rescueT > 0) return;
    this.updateNormal(1 - Math.exp(-14 * dt));
    this.speed = Math.hypot(this.vx, this.vz);
    this.progress = this.route.at(this.route.mainS, this.p.s);
    this.surface = this.track.surface(this.route, this.p.s, this.p.d); if (this.surface === 'rail' && !this.onRail) this.surface = this.route.side?.surf ?? 'rock';   // beside the rail there are sleepers and gravel
    if (this.speed < 4 && !this.busy && !this.finished) { this.stuckT += dt; if (this.stuckT > 1.8) { this.stuckT = 0; this.startRescue('stuck'); } } else this.stuckT = 0;
    if (this.stuckT > this.maxStuck) this.maxStuck = this.stuckT;
    if (this.finished || this.progress > this.bestS + 3 || this.progress < this.bestS - 400) { this.bestS = this.progress; this.idleT = 0; }
    else if (!this.busy) { this.idleT += dt; if (this.idleT > this.maxIdle) this.maxIdle = this.idleT; if (this.idleT > RESCUE.lost) { this.idleT = 0; this.startRescue('stuck'); } }
    c.driftPress = false;
  }

  private tickTimers(dt: number): void {
    if (this.restT > 0) this.restT -= dt;
    if (this.boostT > 0) { this.boostT -= dt; if (this.boostT <= 0) { if (this.restT > 0) { this.boostT = this.restT; this.boostPower = this.restPower; this.restT = 0; } else { this.boostT = 0; this.boostPower = 1; } } }
    if (this.boosterT > 0) this.boosterT = Math.max(0, this.boosterT - dt);
    if (this.protectT > 0) this.protectT -= dt;
    if (this.wobbleT > 0) this.wobbleT -= dt;
    if (this.stallT > 0) this.stallT -= dt;
    if (this.slowT > 0) this.slowT -= dt;
    if (this.bumpCd > 0) this.bumpCd -= dt;
    if (this.shieldT > 0) this.shieldT -= dt;
    if (this.arm > 0) this.arm -= dt;
    if (this.exitT > 0) this.exitT -= dt;
    if (this.trickArmed > 0) this.trickArmed -= dt;
    if (this.singed > 0) this.singed = Math.max(0, this.singed - dt * 0.14);
    this.wallT += dt;
    if (this.trick >= 0) { this.trickT += dt / AIR.trickTime; if (this.trickT >= 1 && this.grounded) this.trick = -1; }
  }

  private stepHit(dt: number): void {
    this.hitT += dt;
    const u = this.hitT / this.hitLen;
    if (this.hit === 'spin') {
      this.spinAngle = this.wobbleSide * smooth(clamp01(u)) * Math.PI * 4;
      if (u >= 1) { this.hit = null; this.spinAngle = 0; }
    } else {
      this.spinAngle = 0;
      if (u >= 1 && this.grounded) this.hit = null;
      if (this.hitT > 2.3) this.hit = null;
    }
  }

  private driftInput(dt: number, can: boolean): void {
    const c = this.ctl;
    if (!can) return;
    if (c.driftPress) {
      if (this.grounded) {
        if (this.lipAhead()) this.trickArmed = AIR.lipWindow + 0.15;
        else if (!this.driftDir && this.speed > 5) {
          this.vy = Math.max(this.vy, 0) * 0.3 + DRIFT.hopSpeed + Math.min(0, this.groundVy); this.grounded = false; this.airTime = 0; this.hop = true;
          this.arm = 1; this.emit({ type: 'hop', id: this.index });
        }
      } else if (!this.hop && this.trick < 0) {
        // about to touch down with the stick pushed: that is meant for a drift, not for a trick there is no time for
        const v = this.vy - this.groundVy, left = (v + Math.sqrt(Math.max(0, v * v + 2 * AIR.gravity * Math.max(0, this.above)))) / AIR.gravity;
        if (left > AIR.trickRoom || Math.abs(c.steer) < DRIFT.stickNeeded) this.startTrick(); else this.arm = 1;
      }
    }
    if (!c.drift) { this.arm = Math.min(this.arm, 0); if (this.driftDir && (this.grounded || this.airTime > 0.25)) this.endDrift(true); }
    if (this.driftDir && this.speed < DRIFT.minSpeed) this.endDrift(false);
    if (this.arm > 0 && c.drift && !this.driftDir && (this.grounded || this.hop) && Math.abs(this.ctl.steer) >= DRIFT.stickNeeded && this.speed > DRIFT.minSpeed) this.startDrift(Math.sign(this.ctl.steer));
  }

  private startTrick(): void {
    // a surprise every time, never the same one twice in a row; taken from the ride itself so that a race can be repeated exactly
    const n = this.trickSeed = Math.imul(this.trickSeed ^ Math.floor(this.p.s * 97 + this.speed * 31 + this.index * 1013), 0x9e3779b1) >>> 0, k = (n >>> 8) % 5;
    this.trick = this.lastTrick = (this.lastTrick + 1 + k) % 6; this.trickT = 0; this.trickDir = Math.abs(this.ctl.steer) > 0.2 ? Math.sign(this.ctl.steer) : n & 64 ? 1 : -1;
    this.emit({ type: 'trick', id: this.index, trick: this.trick, x: this.x, y: this.y, z: this.z });
  }

  private groundVy = 0; private above = 0; private homeS = Infinity;

  private stepGround(dt: number, steer: number): void {
    const c = this.ctl, st = this.stats, surf = SURFACE[this.surface];
    const handling = st.handling * (this.boosterT > 0 ? ITEM.boostersYaw : 1);
    let sp = Math.hypot(this.vx, this.vz);
    // --- target speed: gravity does the work, the slope sets how fast
    const r = this.route, slope = -r.at(r.grade, this.p.s);
    const slopeMul = clamp(1 + (slope - SPEED.slopeRef) * SPEED.slopeGain, SPEED.slopeMin, SPEED.slopeMax);
    const boosted = this.boostT > 0 && !c.brake;     // the brake always wins
    let surfMul = surf.speed;
    if (boosted) surfMul = Math.max(surfMul, lerp(surfMul, 1, 0.75));
    let target = SPEED.base * st.top * surfMul * slopeMul * this.pace * (this.route.side?.flow ?? 1 + (SPEED.finale - 1) * clamp01((this.p.s - this.homeS) / SPEED.finaleRamp));
    if (boosted) target *= this.boostPower;
    this.sinceDrift += dt;
    if (this.slipOn) target *= SLIP.pull;
    if (this.slowT > 0) target *= this.slowMul;
    if (this.driftDir) target *= DRIFT.speedKeep; else target *= 1 - Math.abs(steer) * STEER.turnDrag;
    if (this.hit) target *= 0.5;
    if (this.stallT > 0) target *= 0.25;
    if (this.wobbleT > 0) target *= 0.9;

    if (this.driftDir) {
      // the path bends at a chosen rate, the body hangs out behind it
      const inn = clamp(this.ctl.steer * this.driftDir, -1, 1);
      const want = (inn > 0 ? lerp(DRIFT.rateMid, DRIFT.rateIn, inn) : lerp(DRIFT.rateMid, DRIFT.rateOut, -inn)) * handling / st.driftWide * lerp(1, surf.grip, 0.3);
      this.driftRate = damp(this.driftRate, want, DRIFT.response, dt);
      let vyaw = Math.atan2(this.vx, this.vz) - this.driftDir * this.driftRate * dt * clamp(26 / Math.max(14, sp), 0.82, 1.25);
      { const o = this.uphill(vyaw); if (o) vyaw += o * (1 - Math.exp(-STEER.downhill * dt)); }
      const slip = DRIFT.slip + DRIFT.slipIn * Math.max(0, inn);
      this.yaw = vyaw + wrapPi(damp(wrapPi(this.yaw - vyaw), -this.driftDir * slip, 9, dt));
      sp = this.approach(sp, target, dt, st.accel, boosted, c.brake);
      this.vx = Math.sin(vyaw) * sp; this.vz = Math.cos(vyaw) * sp;
      const before = this.driftLevel;
      this.driftCharge += dt * (inn > 0 ? lerp(1, DRIFT.chargeIn, inn) : lerp(1, DRIFT.chargeOut, -inn)) * surf.drift * this.stats.charge * (this.wag && this.straight() ? DRIFT.zigzag : 1);
      this.driftLevel = this.driftCharge >= DRIFT.chargeTimes[2] ? 3 : this.driftCharge >= DRIFT.chargeTimes[1] ? 2 : this.driftCharge >= DRIFT.chargeTimes[0] ? 1 : 0;
      if (this.driftLevel > before) this.emit({ type: 'driftLevel', id: this.index, level: this.driftLevel });
      return;
    }
    // --- normal steering: the nose turns at once, the path follows with a slide
    const slow = clamp01(1 - (sp - STEER.slowSpeed) / (SPEED.base - STEER.slowSpeed));
    const rate = lerp(STEER.yawRate, STEER.yawRateSlow, slow) * handling;
    if (this.exitT > 0) this.yaw += wrapPi(Math.atan2(this.vx, this.vz) - this.yaw) * (1 - Math.exp(-7 * dt));
    this.yaw -= steer * rate * dt;
    { const o = this.uphill(this.yaw); if (o) this.yaw += o * (1 - Math.exp(-STEER.downhill * dt)); }
    if (this.hit) { // glide along the road while spinning
      const ry = r.at(r.yaw, this.p.s); this.yaw += wrapPi(ry - this.yaw) * (1 - Math.exp(-3 * dt));
    }
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    let f = this.vx * fx + this.vz * fz, side = this.vx * -fz + this.vz * fx;
    const grip = STEER.grip * surf.grip * (this.boosterT > 0 ? 0.75 : 1);
    const side2 = side * Math.exp(-grip * dt);
    // sliding does not eat speed: what leaves the side goes forward
    if (f > 0) f = lerp(f, Math.sqrt(Math.max(0, f * f + side * side - side2 * side2)), 0.92);
    side = side2;
    f = this.approach(f, target, dt, st.accel, boosted, c.brake);
    this.vx = fx * f - fz * side; this.vz = fz * f + fx * side;
    // sideways pull on banked ground and in the half-pipe
    const pull = AIR.gravity * 0.55 * this.ny * dt;
    const pipe = r.at(r.pipe, this.p.s);
    if (pipe > 0.05) { this.vx += this.nx * pull * pipe; this.vz += this.nz * pull * pipe; }
    // a banked bend carries the sled round: only the part across the road, so nobody gains speed from it
    else { const rx = -r.at(r.fz, this.p.s), rz = r.at(r.fx, this.p.s), a = (this.nx * rx + this.nz * rz) * pull * STEER.bank; this.vx += rx * a; this.vz += rz * a; }
  }

  /** How far a heading has to come back to point down the hill again. 0 while it does. */
  private uphill(yaw: number): number {
    const r = this.route, o = wrapPi(Math.atan2(r.at(r.fx, this.p.s), r.at(r.fz, this.p.s)) - yaw);
    return o > STEER.uphill ? o - STEER.uphill : o < -STEER.uphill ? o + STEER.uphill : 0;
  }

  private approach(v: number, target: number, dt: number, accel: number, boosted: boolean, brake: boolean): number {
    if (brake && !boosted) return Math.max(Math.min(v, SPEED.brakeMin), v - SPEED.brake * dt);
    if (v < target) {
      const a = boosted ? BOOST.accel : lerp(SPEED.accelLow, SPEED.accel, clamp01(v / (SPEED.base * 0.7))) * accel;
      return Math.min(target, v + a * dt);
    }
    return target + (v - target) * Math.exp(-SPEED.overDrag * dt * (this.surface === 'powder' && !boosted ? 2.4 : 1));
  }

  private stepAirYaw(dt: number, steer: number): void {
    const a = steer * STEER.airYaw * dt;
    this.yaw -= a;
    const c = Math.cos(a * 0.7), s = Math.sin(a * 0.7);
    // rotate the flight path a little with the nose: + steer = right
    const vx = this.vx * c - this.vz * s, vz = this.vz * c + this.vx * s;
    this.vx = vx; this.vz = vz;
    if (this.boostT > 0) { const sp = Math.hypot(vx, vz), t = SPEED.base * this.boostPower; if (sp < t) { const k = (sp + BOOST.accel * 0.35 * dt) / Math.max(1, sp); this.vx *= k; this.vz *= k; } }
    if (this.driftDir) { const vy = Math.atan2(this.vx, this.vz); this.yaw = vy + wrapPi(damp(wrapPi(this.yaw - vy), -this.driftDir * DRIFT.slip, 6, dt)); }
  }

  /** Finds our place on the track and changes roads at forks. */
  private locate(): void {
    const t = this.track, p = this.p;
    t.project(this.route, this.x, this.z, p);
    const r = this.route, q = tmpP;
    if (r === t.main) {
      for (let i = 1; i < t.routes.length; i++) {
        const o = t.routes[i];
        if (o.closed || o.side!.entry === 'cable') continue;
        const fork = p.s > o.forkS0 && p.s < o.forkS1 + 24, merge = p.s > o.mergeS0 - 24 && p.s < o.mergeS1 - 4;
        if (!fork && !merge) continue;
        const outM = Math.abs(p.d) - r.at(r.hw, p.s);
        if (outM < -0.4) continue;
        q.s = t.partnerS(r, o, p.s); t.project(o, this.x, this.z, q, 30);
        if (q.s < 2 || q.s > o.length - 6) continue;
        if (Math.abs(q.d) - o.at(o.hw, q.s) < outM - 0.2) { this.route = o; p.s = q.s; p.d = q.d; if (fork) { this.routesTaken.add(o.id); this.emit({ type: 'route', id: this.index, route: o.id }); } break; }
      }
    } else if (r.side!.entry === 'fork' && (p.s < r.sepS + 16 || p.s > r.joinS - 16)) {
      q.s = t.partnerS(r, t.main, p.s); t.project(t.main, this.x, this.z, q, 40);
      const outS = Math.abs(p.d) - r.at(r.hw, p.s), outM = Math.abs(q.d) - t.main.at(t.main.hw, q.s);
      if (outM < outS - 0.2 || (p.s > r.joinS && outM < -0.8) || p.s > r.length - 4 || p.s < 0.5) { this.route = t.main; p.s = q.s; p.d = q.d; }
    } else if (p.s > r.length - 3) this.toMain();
  }

  private toMain(): void {
    const t = this.track, s = this.route.at(this.route.mainS, this.p.s);
    this.route = t.main; this.p.s = s; t.project(t.main, this.x, this.z, this.p, 40); this.onRail = false;
  }

  private vertical(dt: number): void {
    const t = this.track, g = t.ground(this.route, this.x, this.z, this.p);
    if (this.grounded) {
      if (g === -Infinity) { this.leaveGround(); }
      else {
        const vg = (g - this.y) / dt;
        // the ground may fall away a little faster than gravity before we let go; a ramp lip is far beyond that
        if (vg >= this.groundVy - AIR.gravity * 2.4 * dt - 0.6 || g > this.y - 0.02) { this.y = g; this.groundVy = clamp(vg, -40, 40); this.vy = this.groundVy; return; }
        this.leaveGround();
      }
    }
    this.airTime += dt;
    if (this.leftGround && this.airTime > 0.09) { this.leftGround = false; this.emit({ type: 'jump', id: this.index, x: this.x, y: this.y, z: this.z, speed: this.vy }); }
    this.vy -= AIR.gravity * dt;
    this.y += this.vy * dt; this.above = g === -Infinity ? 99 : this.y - g;
    if (g !== -Infinity && this.y <= g) {
      if (g - this.y > 1.6 && this.airTime > 0.3) { this.startRescue('fall'); return; }   // hit the far wall of a gap
      this.land(g);
      return;
    }
    const base = this.route.at(this.route.y, this.p.s);
    if (this.y < base - RESCUE.fallDepth) this.startRescue('fall');
  }

  private leaveGround(): void {
    this.grounded = false; this.airTime = 0; this.hop = false; this.vy = this.groundVy;
    this.leftGround = true;
    if (this.trickArmed > 0) { this.trickArmed = 0; this.startTrick(); }
  }
  private leftGround = false;

  private land(g: number): void {
    const wasHop = this.hop, air = this.airTime;
    const slopeV = this.vx * this.gx + this.vz * this.gz;
    const impact = Math.max(0, slopeV - this.vy);
    this.y = g; this.grounded = true; this.hop = false; this.leftGround = false; this.groundVy = clamp(slopeV, -30, 30); this.vy = this.groundVy;
    if (this.hit === 'tumble') { if (this.hitT < this.hitLen * 0.6 && impact > 3) { this.vy = impact * 0.32; this.grounded = false; this.y += 0.05; } this.emit({ type: 'land', id: this.index, impact, air, x: this.x, y: g, z: this.z }); return; }
    if (this.hit) return;
    if (!wasHop && air > 0.14) this.emit({ type: 'land', id: this.index, impact, air, x: this.x, y: g, z: this.z });
    const vyaw = Math.atan2(this.vx, this.vz), off = Math.abs(wrapPi(this.yaw - vyaw));
    const c = this.ctl;
    if (this.trick >= 0) {
      if (this.trickT < AIR.trickDone) this.wobble(AIR.wobbleTime * 0.7, AIR.trickFail);
      else if (air >= AIR.minTrickAir) this.trickBoost(air);
      this.trick = -1;
    }
    if (!wasHop && !this.driftDir && off > AIR.wobbleAngle && air > 0.4) this.wobble(AIR.wobbleTime, AIR.wobbleSlow);
    if (c.drift && !this.driftDir) {
      if (Math.abs(c.steer) >= DRIFT.stickNeeded && this.speed > DRIFT.minSpeed) this.startDrift(Math.sign(c.steer));
      else this.arm = DRIFT.graceTime;
    } else if (!c.drift) this.arm = 0;
  }

  private walls(dt: number): void {
    if (this.rescueT > 0) return;
    const r = this.route, p = this.p, right = p.d > 0;
    const lim = (right ? r.at(r.wallR, p.s) : r.at(r.wallL, p.s)) - 0.6;
    const over = Math.abs(p.d) - lim;
    if (over <= 0) return;
    const fx = r.at(r.fx, p.s), fz = r.at(r.fz, p.s), sg = right ? 1 : -1;
    const rx = -fz * sg, rz = fx * sg;     // outward
    const push = Math.min(over, Math.max(0.05, 16 * dt, over - 0.3));
    this.x -= rx * push; this.z -= rz * push; p.d -= sg * push;
    const vn = this.vx * rx + this.vz * rz;
    if (vn <= 0) return;
    const sp = Math.hypot(this.vx, this.vz), ang = Math.asin(clamp(vn / Math.max(0.1, sp), 0, 1));
    this.vx -= rx * vn * (1 + WALL.bounce); this.vz -= rz * vn * (1 + WALL.bounce);
    let v = Math.hypot(this.vx, this.vz);
    const want = ang < WALL.glance ? Math.max(v - WALL.scrape * dt * (1 + vn), sp - WALL.scrape * dt * 3) : Math.max(WALL.minKeep, sp * WALL.headOnKeep);
    if (sp > WALL.minKeep) { const k = Math.max(Math.min(want, sp), Math.min(sp, WALL.minKeep)) / Math.max(0.1, v); this.vx *= k; this.vz *= k; v *= k; }
    // turn the nose along the wall
    const along = Math.atan2(fx, fz);
    if (Math.abs(wrapPi(this.yaw - along)) < 1.6) this.yaw += wrapPi(along - this.yaw) * (1 - Math.exp(-WALL.turn * dt * (1 + ang * 4)));
    if (vn > 2.2 && this.wallT > 0.35) {
      this.emit({ type: 'wall', id: this.index, strength: vn, x: this.x + rx * 0.6, y: this.y + 0.4, z: this.z + rz * 0.6, surf: right ? r.right[r.idx(p.s)] : r.left[r.idx(p.s)] });
      if (ang > WALL.glance) { if (this.driftDir && this.driftDir === sg) this.endDrift(false); if (vn > 9 && !this.hit) this.wobble(0.45, 1); }
    }
    this.wallT = 0;
  }

  private obstacles(): void {
    if (this.rescueT > 0) return;
    const r = this.route, p = this.p;
    for (const o of r.obstacles) {
      const ds = o.s - p.s; if (ds > 6 || ds < -6) continue;
      const dd = o.d - p.d; if (Math.abs(dd) > 6) continue;
      const rr = o.r + 0.75, q = ds * ds + dd * dd;
      if (q >= rr * rr || this.y > r.at(r.y, o.s) + (o.h ?? 2.6)) continue;
      const l = Math.sqrt(q) || 0.01, fx = r.at(r.fx, p.s), fz = r.at(r.fz, p.s);
      // outward normal in world space, leaning sideways so nobody gets stuck in front of it
      let ns = -ds / l, nd = -dd / l; if (Math.abs(nd) < 0.35) nd = (nd >= 0 ? 1 : -1) * 0.35;
      const nl = Math.hypot(ns, nd); ns /= nl; nd /= nl;
      const nx = fx * ns - fz * nd, nz = fz * ns + fx * nd, pen = rr - l;
      this.x += nx * pen; this.z += nz * pen;
      const vn = this.vx * nx + this.vz * nz;
      if (vn < 0) {
        const sp = Math.hypot(this.vx, this.vz);
        this.vx -= nx * vn * 1.35; this.vz -= nz * vn * 1.35;
        const v = Math.hypot(this.vx, this.vz), want = Math.max(10, sp * lerp(0.94, o.kind === 'hay' ? 0.74 : 0.55, clamp01(-vn / Math.max(1, sp)))); const k = Math.min(1.5, want / Math.max(1, v)); this.vx *= k; this.vz *= k;
        // always slide off to the free side and on down the hill: nobody ends up standing in front of a rock
        { let tx = -nz, tz = nx; if (tx * fx + tz * fz < 0) { tx = -tx; tz = -tz; } const vt = this.vx * tx + this.vz * tz, need = 10 - vt; if (need > 0) { this.vx += tx * need; this.vz += tz * need; } }
        if (-vn > 2) this.exitT = Math.max(this.exitT, 0.28);   // the nose follows the way out
        if (-vn > 6 && o.kind !== 'hay') { this.endDrift(false); if (!this.hit) this.wobble(0.5, 1); }
        if (-vn > 2 && this.wallT > 0.3) this.emit({ type: 'wall', id: this.index, strength: -vn, x: this.x - nx * 0.6, y: this.y + 0.5, z: this.z - nz * 0.6, surf: o.kind });
        this.wallT = 0;
      }
    }
  }

  // ------------------------------------------------------------------------------------------- rails

  private catchRail(dt: number): void {
    if (this.hit || this.rescueT > 0) return;
    const t = this.track, r = this.route, p = this.p;
    // the row of snow blocks beside a ramp: nobody rides along on top of it, the sled slips down to the nearer side
    if (this.grounded) for (const q of r.ramps) if (p.s > q.s0 + 1 && p.s < q.s1) for (const e of [q.d0, q.d1]) if (e !== undefined && Math.abs(p.d - e) < 0.8) {
      const a = 16 * Math.sign(p.d - e || 1) * (1 - Math.abs(p.d - e) / 1.1) * dt; this.vx -= r.at(r.fz, p.s) * a; this.vz += r.at(r.fx, p.s) * a;
    }
    if (r !== t.main) {
      const g = r.side!.rail;
      if (g && r.side!.entry === 'fork' && p.s > g[0] && p.s < g[1] - 4 && this.railOff <= 0 && this.y < r.at(r.y, p.s) + 0.6) this.enterRail();
      return;
    }
    for (let i = 1; i < t.routes.length; i++) {
      const o = t.routes[i];
      if (o.side!.entry !== 'cable' || p.s < o.forkS0 - 20 || p.s > o.forkS0 + 50) continue;
      // the ramp is grooved: whoever rides up on it is led to the cable instead of missing it by a hand's width
      if (p.s < o.forkS0) {
        const q = r.ramps.find(k => k.d0 !== undefined && Math.abs(k.s1 - o.forkS0) < 12);
        if (q && this.grounded && p.s > q.s0 + 2 && p.d > q.d0! - 0.2 && p.d < q.d1! + 0.2) this.guide(r, p.s, p.d, o.x[0], o.z[0], dt);
      }
      if (this.grounded || p.s < o.forkS0 - 4) continue;
      tmpP.s = p.s - o.forkS0; t.project(o, this.x, this.z, tmpP, 30);
      const h = o.at(o.y, tmpP.s);
      if (tmpP.s > 0 && Math.abs(tmpP.d) < 3.6 && this.y > h - 2.8) this.slideTo(o, tmpP.s, -tmpP.d * 4, dt);
      if (tmpP.s > 0.5 && Math.abs(tmpP.d) < 2.7 && this.y < h + 0.7 && this.y > h - 2.6 && this.vy < 6) {
        this.route = o; p.s = tmpP.s; p.d = tmpP.d; this.routesTaken.add(o.id); this.emit({ type: 'route', id: this.index, route: o.id }); this.enterRail(); return;
      }
    }
  }

  /** Turns the sideways speed towards a point ahead, without touching the forward speed. */
  private guide(r: Route, s: number, d: number, x: number, z: number, dt: number): void {
    const dx = x - r.at(r.x, s), dz = z - r.at(r.z, s), fx = r.at(r.fx, s), fz = r.at(r.fz, s), ahead = Math.max(3, dx * fx + dz * fz), off = -dx * fz + dz * fx;
    this.slideTo(r, s, (off - d) * Math.max(8, this.vx * fx + this.vz * fz) / ahead, dt);
  }
  private slideTo(r: Route, s: number, side: number, dt: number): void {
    const fx = r.at(r.fx, s), fz = r.at(r.fz, s), now = -this.vx * fz + this.vz * fx, add = (side - now) * Math.min(1, 9 * dt);
    this.vx += -fz * add; this.vz += fx * add;
  }

  private enterRail(): void {
    this.endDrift(false); if (this.trick >= 0) { this.trick = -1; }
    this.onRail = true; this.tilt = this.tipT = 0; this.grounded = true; this.hop = false; this.railY = this.y - this.route.at(this.route.y, this.p.s);
    this.emit({ type: 'railStart', id: this.index, x: this.x, y: this.y, z: this.z });
  }
  private railY = 0;

  private stepRail(dt: number): void {
    const r = this.route, p = this.p, cable = r.side!.entry === 'cable';
    const st = this.stats;
    let sp = Math.hypot(this.vx, this.vz);
    // balance: the sway of the cable and the bends of the rail tip the sled over, a tilt grows by itself, steering against it holds it up.
    // With the steering help on it only sways: it gets slow, but it does not fall off by itself.
    if (this.grounded) {
      const push = cable ? Math.sin(p.s / RAIL.swayLen * 6.283) * RAIL.sway : -clamp(r.at(r.k, p.s) * 34, -1, 1) * RAIL.bend, was = Math.abs(this.tilt);
      this.tilt = clamp(this.tilt + ((this.helped ? -0.55 : RAIL.fall) * this.tilt + push + this.steer * RAIL.steer) * dt, -1.05, 1.05);
      if (was < 0.6 && Math.abs(this.tilt) >= 0.6) this.emit({ type: 'wobble', id: this.index });
      this.tipT = Math.abs(this.tilt) >= 1 ? this.tipT + dt : 0;
      if (this.tipT > RAIL.tip && !r.gaps.some(g => p.s > g.s0 - 34 && p.s < g.s1 + 4)) { this.slipOff(cable); return; }
    } else { this.tilt = damp(this.tilt, 0, 3, dt); this.tipT = 0; }
    const err = clamp01((Math.abs(this.tilt) - 0.2) / 0.8);
    const mul = lerp(RAIL.leanGood, RAIL.leanBad, err);
    let target = SPEED.base * st.top * SURFACE.rail.speed * mul * this.pace * (r.side!.flow ?? 1);
    if (this.boostT > 0) target *= this.boostPower;
    sp = this.approach(sp, target, dt, st.accel, this.boostT > 0 && !this.ctl.brake, this.ctl.brake);
    p.s += sp * dt; p.d = damp(p.d, 0, RAIL.centre, dt);
    const end = r.side!.rail ? r.side!.rail[1] : r.length - 2;
    const fx = r.at(r.fx, p.s), fz = r.at(r.fz, p.s), fl = Math.hypot(fx, fz);
    this.x = r.at(r.x, p.s) - fz * p.d; this.z = r.at(r.z, p.s) + fx * p.d;
    this.vx = fx / fl * sp; this.vz = fz / fl * sp;
    this.yaw = this.yaw + wrapPi(r.at(r.yaw, p.s) - this.yaw) * (1 - Math.exp(-14 * dt));
    const gap = this.track.gapAt(r, p.s, p.d);
    const ry = r.at(r.y, p.s) + this.track.profile(r, p.s, 0) ;
    if (this.grounded && (gap || ry - this.y < -0.6)) { this.grounded = false; this.airTime = 0; this.vy = this.groundVy; this.emit({ type: 'jump', id: this.index, x: this.x, y: this.y, z: this.z, speed: this.vy }); if (this.trickArmed > 0) this.startTrick(); }
    if (this.grounded) {
      this.railY = damp(this.railY, 0, 12, dt); const y = ry + this.railY;
      this.groundVy = damp(this.groundVy, (y - this.y) / dt, 20, dt); this.y = y; this.vy = this.groundVy;
      if (this.ctl.driftPress && this.lipAhead()) this.trickArmed = AIR.lipWindow + 0.2;
    } else {
      this.airTime += dt; this.vy -= AIR.gravity * dt; this.y += this.vy * dt;
      if (this.ctl.driftPress && this.trick < 0) this.startTrick();
      if (!gap && this.y <= ry) {
        if (ry - this.y > 1.8) { this.startRescue('fall'); return; }
        this.emit({ type: 'land', id: this.index, impact: 6, air: this.airTime, x: this.x, y: ry, z: this.z });
        this.railY = this.y - ry; this.grounded = true; this.groundVy = 0;
        if (this.trick >= 0) { if (this.airTime >= AIR.minTrickAir) this.trickBoost(this.airTime); this.trick = -1; }
      } else if (this.y < r.at(r.y, p.s) - RESCUE.fallDepth) { this.startRescue('fall'); return; }
    }
    if (p.s >= end - 0.5 || p.s >= r.length - 2) {
      this.onRail = false; this.emit({ type: 'railEnd', id: this.index });
      if (cable) { this.grounded = false; this.airTime = 0; this.hop = false; this.vy = Math.max(this.groundVy, 1); this.toMain(); }
    }
  }

  /** Tipped over on the rail: from the cable down to the road below, in the mine down beside the rails. */
  private slipOff(cable: boolean): void {
    const side = Math.sign(this.tilt); this.onRail = false; this.tipT = 0; this.railOff = RAIL.again; this.emit({ type: 'railEnd', id: this.index }); this.emit({ type: 'wobble', id: this.index });
    const keep = cable ? RAIL.keep : RAIL.keepMine; this.vx *= keep; this.vz *= keep; this.wobbleT = Math.max(this.wobbleT, 0.5);
    let push = side * 2.6, r = this.route;
    if (cable) { this.grounded = false; this.airTime = 0; this.hop = false; this.vy = 1.5; this.toMain(); r = this.route; push = clamp(-this.p.d * 0.9, -5, 5); }   // it always comes down on the road
    this.vx += -r.at(r.fz, this.p.s) * push; this.vz += r.at(r.fx, this.p.s) * push; this.tilt = 0;
  }

  // ------------------------------------------------------------------------------------------- rescue

  private stepRescue(dt: number): void {
    const before = this.rescueT;
    this.rescueT -= dt;
    const u = 1 - this.rescueT / RESCUE.time;       // 0..1
    const r = this.route, sYaw = r.at(r.yaw, this.p.s);
    if (u < 0.3) { this.vy -= AIR.gravity * dt; this.vx *= 0.985; this.vz *= 0.985; this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt; }
    else {
      if (1 - before / RESCUE.time < 0.3) { this.px = this.x = this.rescueX; this.pz = this.z = this.rescueZ; this.py = this.y = this.rescueY + 7; this.pyaw = this.yaw = sYaw; this.emit({ type: 'rescueHook', id: this.index }); }
      const v = smooth((u - 0.3) / 0.7);
      const y0 = this.y; this.x = this.rescueX; this.z = this.rescueZ; this.y = this.rescueY + 7 * (1 - v) + 0.1; this.vy = (this.y - y0) / dt; this.yaw = sYaw; this.vx = this.vz = 0;
    }
    if (this.rescueT <= 0) {
      this.rescueT = 0; this.y = this.rescueY + 0.1; this.grounded = false; this.hop = true; this.vy = 0; this.airTime = 0; this.protectT = 1.6;
      this.vx = Math.sin(sYaw) * RESCUE.speedAfter; this.vz = Math.cos(sYaw) * RESCUE.speedAfter;
      this.track.project(r, this.x, this.z, this.p);
      this.emit({ type: 'rescueEnd', id: this.index });
    }
    this.speed = Math.hypot(this.vx, this.vz);
  }

  // ------------------------------------------------------------------------------------------- ground slope

  private gx = 0; private gz = 0;      // ground gradient in world space
  private updateNormal(k: number): void {
    const t = this.track, r = this.route, e = 0.8;
    let gx = 0, gz = 0;
    if (this.onRail) { const g = r.at(r.grade, this.p.s); gx = g * r.at(r.fx, this.p.s); gz = g * r.at(r.fz, this.p.s); }
    else {
      const s = this.p.s, d = this.p.d, fx = r.at(r.fx, s), fz = r.at(r.fz, s), y = r.at(r.y, s);
      const h0 = y + t.profile(r, s, d);
      // look backwards in s, so that the lip of a ramp keeps its slope until the very end
      const s1 = Math.max(0, s - e), h1 = r.at(r.y, s1) + t.profile(r, s1, d);
      const h2 = y + t.profile(r, s, d + e), h3 = y + t.profile(r, s, d - e);
      let gs = (h0 - h1) / Math.max(0.01, s - s1); if (Math.abs(gs) > 1.6) gs = r.at(r.grade, s);
      const gd = clamp((h2 - h3) / (2 * e), -1.6, 1.6);
      gx = fx * gs - fz * gd; gz = fz * gs + fx * gd;
    }
    this.gx = gx; this.gz = gz;
    if (!this.grounded) {
      // nose follows the flight path
      const sp = Math.max(6, Math.hypot(this.vx, this.vz)), pitch = clamp(this.vy / sp, -0.75, 0.6) * 0.8;
      gx = this.vx / sp * pitch; gz = this.vz / sp * pitch; k *= 0.35;
    }
    const l = Math.hypot(gx, 1, gz);
    this.nx += (-gx / l - this.nx) * k; this.ny += (1 / l - this.ny) * k; this.nz += (-gz / l - this.nz) * k;
    const m = Math.hypot(this.nx, this.ny, this.nz); this.nx /= m; this.ny /= m; this.nz /= m;
  }
}

// A rival: looks at the track like a player does and moves the same virtual joystick and buttons.
import { CHASE, AI_STYLES, AIR, CATCH_UP_DISTANCE, DRIFT, ITEM, RIVALS, START, STEER, type Difficulty } from '../tuning';
import { capy } from '../shared/roster';
import { Rng, clamp, clamp01, lerp, wrapPi } from './math';
import type { Race } from './race';
import type { Proj, Route } from './track';
import type { Sled } from './sled';

const q0: Proj = { s: 0, d: 0 };

export class Rival {
  private readonly rng: Rng;
  private readonly cfg; private readonly style;
  private offset = 0; private offsetT = 0;
  private plan: string | null = null;            // side route this driver wants next
  private decided = new Set<string>();
  private driftWant = false; private driftHold = 0; private overT = 0; private cornerRoll = -1; private cornerSkip = false;
  private itemT = 3;
  private errT = 0; private errSteer = 0; private mistakeT: number;
  private startAt: number;
  private slamT = 0; private slamDir = 0;
  private noise = 0;
  private readonly rock = { o: null as null | { s: number; d: number; r: number }, side: 0 }; private latV = 0; private latA = 0;
  private trickS = -99;
  private boostSaved = false;

  private readonly shuffle: number;
  constructor(readonly race: Race, readonly sled: Sled, difficulty: Difficulty, seed: number, private readonly forced: string[] | null = null) {
    this.rng = new Rng(seed * 977 + sled.index * 131 + 7);
    this.cfg = RIVALS[difficulty]; this.style = AI_STYLES[capy(sled.capyId).style];
    this.mistakeT = this.nextMistake(); this.shuffle = seed % 7;
    const good = this.rng.chance(this.cfg.boostSkill);
    this.startAt = good ? this.rng.range(START.perfect[0], START.good[1]) : this.rng.chance(0.15) ? START.tooEarly + 0.2 : -1;
  }
  private nextMistake(): number { const perMin = this.cfg.mistakes * this.style.mistakes; return perMin <= 0 ? 1e9 : -Math.log(1 - this.rng.next() * 0.999) * 60 / perMin + 4; }

  /** Point on the desired path `ahead` metres in front, following the chosen route through forks. */
  private aim(r: Route, s: number, ahead: number, out: { x: number; z: number; r: Route; s: number; d: number }): void {
    const t = this.race.track;
    let tr = r, ts = s + ahead;
    if (r === t.main && this.plan) {
      const o = t.route(this.plan);
      if (o.side!.entry === 'fork' && ts > o.forkS0) { tr = o; ts = Math.max(0, ts - o.forkS0) * (o.sepS / Math.max(1, o.forkS1 - o.forkS0)); if (ts > o.sepS) ts = Math.min(ts, o.length - 1); }
    } else if (r !== t.main && ts > r.length - 2) { ts = r.at(r.mainS, r.length - 1) + (ts - r.length + 2); tr = t.main; }
    ts = clamp(ts, 0, tr.length);
    const hw = tr.at(tr.hw, ts);
    let d = tr.at(tr.line, ts) + (tr === t.main ? this.offset : this.offset * 0.35);
    if (tr === t.main && this.plan) {
      const o = t.route(this.plan);
      if (ts <= o.forkS0 + 2) { // line up with the entrance early
        const p0 = o.side!.points[0] as { d: number }; const w = clamp01(1 - (o.forkS0 - ts) / 70); d = lerp(d, p0.d, w);
        if (o.side!.entry === 'cable') { const rp = t.main.ramps.find(q => q.d0 !== undefined && Math.abs(q.s1 - o.forkS0) < 12); if (rp) d = lerp(d, (rp.d0! + rp.d1!) / 2, clamp01(1 - (rp.s0 - ts) / 60)); }
      } else if (o.side!.entry === 'cable') { const p0 = o.side!.points[0] as { d: number }; d = p0.d; }
    }
    d = this.avoid(tr, ts, d);
    d = clamp(d, -hw + 1.2, hw - 1.2);
    const fx = tr.at(tr.fx, ts), fz = tr.at(tr.fz, ts);
    out.x = tr.at(tr.x, ts) - fz * d; out.z = tr.at(tr.z, ts) + fx * d; out.r = tr; out.s = ts; out.d = d;
  }

  private avoid(r: Route, s: number, d: number): number {
    const hw = r.at(r.hw, s);
    const dodge = (od: number, rad: number): void => { if (Math.abs(d - od) < rad) { const a = od - rad, b = od + rad; const okA = a > -hw + 0.8, okB = b < hw - 0.8; d = okA && (!okB || Math.abs(d - a) < Math.abs(d - b)) ? a : okB ? b : d; } };
    for (const o of r.obstacles) if (o.s - s > -7 && o.s - s < 16) {
      if (o === this.rock.o) { const e = o.d + this.rock.side * (o.r + 1.9); if ((d - e) * this.rock.side < 0) d = e; } else dodge(o.d, o.r + 1.7);
    }
    for (const g of r.gaps) if (g.open && (g.d0 !== undefined || g.d1 !== undefined) && g.s0 - s < 14 && g.s1 - s > -6) {
      const a = g.d0 ?? -hw, b = g.d1 ?? hw; if (d > a - 1.4 && d < b + 1.4) d = Math.abs(d - (a - 1.6)) < Math.abs(d - (b + 1.6)) && a - 1.6 > -hw + 0.6 || b + 1.6 > hw ? a - 1.6 : b + 1.6;
    }
    for (const p of this.race.items.springs) if (p.route === r && p.s - s > -4 && p.s - s < 12) dodge(p.d, ITEM.hotspring.radius + 1.1);
    for (const m of this.race.mountain.slabs) if (m.state === 'falling' && m.route === r && Math.abs(m.def.s - s) < 14) dodge(m.def.d ?? 0, m.r + 1.4);
    return d;
  }

  private readonly pt = { x: 0, z: 0, r: null as unknown as Route, s: 0, d: 0 };

  think(dt: number): void {
    const race = this.race, me = this.sled, c = me.ctl, t = race.track, r = me.route, s = me.p.s, cfg = this.cfg, st = this.style;
    if (race.time < 0) { // countdown
      c.steer = 0; c.drift = false;
      if (this.startAt > 0 && -race.time <= this.startAt) { c.driftPress = true; this.startAt = -1; }
      return;
    }
    c.driftPress = false; c.brake = false;
    if (me.finished) { this.coast(); return; }
    const v = Math.max(8, me.speed);
    this.routes(dt);
    // slow wandering off the ideal line
    this.offsetT -= dt;
    if (this.offsetT <= 0) { this.offsetT = this.rng.range(1.5, 4); this.offset = this.rng.gauss() * (1.1 + 2.2 * cfg.steerNoise) + st.line * 6; this.crateAim(); }
    // mistakes
    this.mistakeT -= dt * (1 - 0.8 * this.hunt);
    if (this.mistakeT <= 0) { this.mistakeT = this.nextMistake(); this.errT = this.rng.range(0.3, 0.75); this.errSteer = this.rng.range(-0.7, 0.7); }
    if (this.errT > 0) this.errT -= dt;

    const ahead = 5 + v * (me.driftDir ? 0.42 : 0.5);
    this.aim(r, s, ahead, this.pt);
    const vyaw = v > 6 ? Math.atan2(me.vx, me.vz) : me.yaw;
    const dx = this.pt.x - me.x, dz = this.pt.z - me.z, l = Math.hypot(dx, dz) || 1;
    const err = wrapPi(vyaw - Math.atan2(dx, dz));                 // + = target is to the right
    const wantRate = clamp(2 * Math.sin(clamp(err, -1.3, 1.3)) * v / l, -2, 2);
    let steer: number;
    if (me.onRail) {
      steer = -me.tilt * 1.5 + this.noise * 0.9;   // steers against the tilt, as well as its hands allow
      const jump = r.gaps.find(g => g.open && g.s0 > s && g.s0 - s < v * AIR.lipWindow); if (jump && this.trickS !== jump.s0 && this.rng.chance(cfg.boostSkill)) { c.driftPress = true; } if (jump) this.trickS = jump.s0;
      c.drift = false; c.steer = clamp(steer, -1, 1); this.useItem(dt); return;
    }
    if (me.driftDir) {
      const inn = wantRate * me.driftDir;
      const m = inn > DRIFT.rateMid ? (inn - DRIFT.rateMid) / (DRIFT.rateIn - DRIFT.rateMid) : (inn - DRIFT.rateMid) / (DRIFT.rateMid - DRIFT.rateOut);
      steer = clamp(m * 1.3, -1, 1) * me.driftDir;
      this.driftHold += dt;
      this.overT = inn < DRIFT.rateOut * 0.75 ? this.overT + dt : 0;
      const enough = me.driftLevel >= 3 || (me.driftLevel >= 1 && this.overT > 0.05) || this.overT > 0.28;
      if (enough) this.driftWant = false;
    } else {
      const rate = STEER.yawRate * me.stats.handling;
      steer = clamp(wantRate / rate * 1.15, -1, 1);
      this.startDrift(v, vyaw, wantRate);
    }
    // small hand noise
    this.noise += (this.rng.gauss() * cfg.steerNoise - this.noise) * Math.min(1, dt * 3);
    steer += this.noise * 0.12;
    if (this.errT > 0) steer = lerp(steer, this.errSteer, 0.7);
    steer = this.neighbours(dt, steer);
    steer = this.rocks(dt, steer, v);
    if (this.driftWant && !me.driftDir && !me.grounded) steer = this.cornerRoll > 0 ? Math.max(steer, 0.6) : Math.min(steer, -0.6);
    c.steer = clamp(steer, -1, 1); c.drift = this.driftWant;
    this.tricks(v);
    this.useItem(dt);
  }

  /** Looks where the slide is really heading: a rock in the way is passed on one side, and that side is kept. */
  private rocks(dt: number, steer: number, v: number): number {
    const me = this.sled, r = me.route, s = me.p.s, fx = r.at(r.fx, s), fz = r.at(r.fz, s), vd = me.vz * fx - me.vx * fz, R = this.rock;
    this.latA += (clamp((vd - this.latV) / dt, -30, 30) - this.latA) * Math.min(1, dt * 7); this.latV = vd;
    const plan = this.plan && r === this.race.track.main ? this.race.track.route(this.plan) : null;       // rocks behind the entrance of the chosen shortcut do not matter
    if (R.o && (s > R.o.s + 1.5 || R.o.s - s > 60)) R.o = null;
    let o = null as typeof R.o, best = v * 1.5; for (const q of r.obstacles) { const a = q.s - s; if (a > 0 && a < best && Math.abs(q.d - me.p.d) < 12 && !(plan && q.s > plan.forkS0 + 4)) { best = a; o = q; } }
    if (!o) return steer;
    const t = best / v, hw = r.at(r.hw, o.s), at = me.p.d + vd * t + 0.5 * this.latA * Math.min(t, 0.5) * t, rad = o.r + 1.5;
    if (R.o !== o) {
      const line = plan && plan.forkS0 - o.s < 70 ? (plan.side!.points[0] as { d: number }).d : r.at(r.line, o.s) + this.offset, room = (k: number): number => hw - 0.6 - (o.d + k * rad) * k, cost = (k: number): number => (room(k) < 0 ? 50 : 0) + Math.max(0, k * (o.d + k * rad - at)) + 0.35 * Math.max(0, k * (o.d + k * rad - line));
      R.o = o; R.side = cost(1) < cost(-1) ? 1 : -1;
    }
    const miss = R.side * (at - o.d) - rad; if (miss > 0.8) return steer;
    return lerp(steer, R.side, clamp01((0.8 - miss) / 2.2) * clamp01((1.6 - t) / 0.5));
  }

  private startDrift(v: number, _vyaw: number, rate: number): void {
    const me = this.sled, r = me.route, s = me.p.s;
    if (!me.grounded || this.driftWant) { if (me.grounded && !me.hop && this.driftWant && !me.driftDir) { this.driftHold += 1 / 120; if (this.driftHold > 0.6) this.driftWant = false; } return; }
    if (v < DRIFT.minSpeed + 3 || me.boosterT > 0) return;
    // average bend over the next second and a bit
    let k = 0, n = 0; const len = v * 1.35;
    for (let a = 2; a < len; a += 6) { k += r.at(r.k, s + a); n++; } k /= n;
    const dir = Math.sign(k), need = Math.abs(k) * v;
    if (need < 0.36 || rate * dir < 0.12) { if (need < 0.15) { this.cornerRoll = 0; this.cornerSkip = false; } return; }
    if (this.cornerRoll !== dir) { this.cornerRoll = dir; this.cornerSkip = !this.rng.chance(clamp01(this.cfg.driftSkill * this.style.drift)); }
    if (this.cornerSkip) return;
    if (r.at(r.pipe, s) > 0.5 && this.rng.chance(0.5)) { this.cornerSkip = true; return; }
    // is there an obstacle or a jump right away?
    for (const q of r.ramps) if (q.s1 > s && q.s1 - s < v * 0.7) return;
    this.driftWant = true; this.driftHold = 0; this.overT = 0; me.ctl.driftPress = true;
  }

  private tricks(v: number): void {
    const me = this.sled, r = me.route, s = me.p.s;
    if (!me.grounded || this.driftWant) return;
    for (const q of r.ramps) if (q.trick !== false && q.s1 > s && q.s1 - s < v * 0.16 && this.trickS !== q.s1 && me.p.d > (q.d0 ?? -99) && me.p.d < (q.d1 ?? 99)) {
      this.trickS = q.s1; if (this.rng.chance(this.cfg.boostSkill)) me.ctl.driftPress = true;
    }
  }

  private routes(_dt: number): void {
    const race = this.race, t = race.track, me = this.sled;
    if (me.route !== t.main) { if (this.plan === me.route.id && me.p.s > me.route.sepS + 20) this.plan = null; return; }
    const s = me.p.s;
    if (this.plan) {
      const o = t.route(this.plan), fork = o.side!.entry === 'fork', len = Math.max(1, o.forkS1 - o.forkS0);
      let miss = s > o.forkS1 + (fork ? 8 : 30) || (o.closed && s > o.forkS0 - 30);
      if (fork && !miss && s > o.forkS0 + len * 0.6) { // drove past the entrance: forget it, there is rock between the two roads now
        const q = (s - o.forkS0) * o.sepS / len; miss = Math.abs((me.z - o.at(o.z, q)) * o.at(o.fx, q) - (me.x - o.at(o.x, q)) * o.at(o.fz, q)) > o.at(o.hw, q) + 4;
      }
      if (miss) this.plan = null;
      return;
    }
    for (let i = 1; i < t.routes.length; i++) {
      const o = t.routes[i], a = o.forkS0 - s;
      if (a < 0 || a > 95 || this.decided.has(o.id)) continue;
      this.decided.add(o.id);
      if (o.closed) { this.decided.delete(o.id); continue; }
      if (this.forced) { if (this.forced.includes(o.id)) { this.plan = o.id; return; } continue; }
      let p = this.cfg.routeSkill * this.style.routes * (1.1 - o.side!.difficulty * 0.75);
      if (o.id === 'bridge') { const has = me.item === 'mate' || me.item === 'boosters' || me.boostT > 0.8; p = race.mountain.bridgeDown ? 0 : has ? p * 1.6 : p * 0.12; }
      if (o.id === 'lake') p = race.mountain.lakeBroken ? p * 0.25 : p * 1.1;
      if (this.rng.chance(clamp01(p))) { this.plan = o.id; return; }
    }
  }

  /** Steers towards an item box if the hands are empty. */
  private crateAim(): void {
    const me = this.sled; if (me.item || me.itemRoulette > 0) return;
    let best = 1e9, bd = 0;
    for (const c of this.race.crates) if (c.route === me.route && c.respawn <= 0.3) { const a = c.s - me.p.s; if (a > 15 && a < 90) { const w = a * 0.3 + Math.abs(c.d - me.p.d); if (w < best) { best = w; bd = c.d; } } }
    if (best < 1e9) { this.offset = clamp(bd - me.route.at(me.route.line, me.p.s + 40), -7, 7); this.offsetT = 1.2; }
  }

  private neighbours(dt: number, steer: number): number {
    const me = this.sled, race = this.race, r = me.route, fx = r.at(r.fx, me.p.s), fz = r.at(r.fz, me.p.s);
    if (this.slamT > 0) { this.slamT -= dt; if (!me.driftDir) return clamp(steer * 0.5 + this.slamDir * 0.85, -1, 1); return steer; }
    for (const o of race.sleds) {
      if (o === me || o.route !== r || o.busy) continue;
      const dx = o.x - me.x, dz = o.z - me.z, al = dx * fx + dz * fz, la = dx * -fz + dz * fx;
      if (al > -2.5 && al < 2.5 && Math.abs(la) < 3.4) {
        const mad = race.rivalryOf(me.index) === o.index ? 2.2 : 1;
        if (o.protectT <= 0 && this.rng.chance(clamp01(this.cfg.aggression * this.style.aggression * mad * dt * 0.55 * (o.isPlayer ? 1 : 1 - this.hunt))) && Math.abs(me.p.d + Math.sign(la) * 3) < r.at(r.hw, me.p.s)) { this.slamT = 0.35; this.slamDir = Math.sign(la); }
        else if (Math.abs(la) < 1.9) steer -= Math.sign(la) * 0.16;
      } else if (al > 2 && al < 11 && Math.abs(la) < 1.3 && me.speed > o.speed + 2.5) steer += (la > 0 ? -1 : 1) * 0.35;   // overtake
    }
    return steer;
  }

  private useItem(dt: number): void {
    const me = this.sled, race = this.race;
    if (!me.item || me.itemRoulette > 0) { this.itemT = this.rng.range(this.cfg.itemDelay[0], this.cfg.itemDelay[1]) / this.style.items; return; }
    this.itemT -= dt;
    if (me.busy || race.time < 2) return;
    const go = (dir: 1 | -1): void => { me.ctl.item = dir; this.itemT = 1.5; };
    const k = Math.abs(me.route.at(me.route.k, me.p.s + 12)), straight = k < 0.007;
    const enemy = race.rivalryOf(me.index);
    const late = this.itemT < -7;
    // while the player is alone in front, the pursuers keep their weapons for the player, unless he can see the fight
    const truce = race.alone > CHASE.after, foe = (a: Sled | null): Sled | null => truce && a && !a.isPlayer && a.progress < (race.player?.progress ?? 0) - 4 ? null : a;
    switch (me.item) {
      case 'mate': case 'boosters': {
        if (this.plan === 'bridge' || me.route.id === 'bridge') { const g = me.route.gaps[0]; if (me.route.id === 'bridge' && g && g.s0 - me.p.s < me.speed * 0.9 && g.s0 > me.p.s) go(1); return; }
        if (this.itemT <= 0 && (straight || late) && me.grounded && !me.driftDir) go(1);
        break;
      }
      case 'yuzu':
        if (me.shieldT <= 0) { if (this.itemT <= 1.5) go(1); }
        else if (me.shieldT < 1.2 || (this.itemT <= 0 && me.shieldT < 9)) { const a = race.items.target(me, 26, 0.16); if (a) go(1); else if (me.shieldT < 1.2) go(race.items.target(me, 20, 0.25, -1) ? -1 : 1); }
        break;
      case 'rpg': {
        if (this.itemT > 0) break;
        const a = foe(race.items.target(me, ITEM.rpg.homingRange * 0.85, 0.2));
        if (a && (a.index === enemy || !a.busy) && a.protectT <= 0) go(1);
        else if (late) { const b = race.items.target(me, 40, 0.2, -1); go(b ? -1 : 1); }
        break;
      }
      case 'harpoon': { if (this.itemT > 0) break; const a = foe(race.items.target(me, ITEM.harpoon.range * 0.85, 0.3)); if (a && a.protectT <= 0 && !a.busy) go(1); else if (late) go(1); break; }
      case 'grenade': {
        if (this.itemT > 0) break;
        const a = foe(race.items.target(me, 62, 0.18)), b = race.items.target(me, 22, 0.35, -1);
        if (a && Math.hypot(a.x - me.x, a.z - me.z) > 22) go(1); else if (b) go(-1); else if (late) go(1);
        break;
      }
      case 'hotspring': { if (this.itemT > 0) break; const b = race.items.target(me, 45, 0.4, -1); if (b || late) go(-1); break; }
      case 'yeti': if (this.itemT <= 1) go(1); break;
    }
  }

  /** After the finish: roll out calmly and stop at a personal parking spot. */
  private coast(): void {
    const me = this.sled, c = me.ctl, t = this.race.track; c.drift = false; c.driftPress = false; c.item = 0;
    const stop = t.finish + 104 - me.place * 5.2, d = ((me.place % 4) - 1.5) * 4.2;
    this.aimPoint(me.p.s + 12, d);
    c.brake = me.p.s > stop - me.speed * me.speed / 46;
  }
  private aimPoint(s: number, d: number): void {
    const me = this.sled, r = me.route, p = this.race.track.pointOn(r, Math.min(s, r.length - 1), d, 0);
    me.ctl.steer = clamp(wrapPi(me.yaw - Math.atan2(p.x - me.x, p.z - me.z)) * 2, -1, 1);
  }

  /** 0..1: on the heels of a player who has been alone in front for a while. Such a rival drives with more care and leaves the others in peace. */
  private hunt = 0;
  /** Subtle help when far behind the player, subtle patience when far ahead. */
  pace(player: Sled | null): number {
    const base = this.cfg.pace * this.style.pace; let p = base;
    if (player && !player.finished && this.race.time > 3) {
      // every rival likes its own place around the player, so there is always somebody to chase and somebody behind.
      // The places drift slowly, otherwise the order would never change
      // the nearest free place counts: the first rival takes the first one and so on, so a gap in front of the player always closes
      const slots = this.cfg.company; let k = 0, front = this.sled.progress - player.progress;
      for (const o of this.race.sleds) { if (o === player || o.finished) continue; front = Math.max(front, o.progress - player.progress); if (o !== this.sled && o.progress > this.sled.progress) k++; }
      const way = player.progress / this.race.track.def.finish, late = clamp01((way - 0.68) / 0.24);
      // the second half is raced more and more for real: who drives well gets away, who does not is left behind
      const real = 1 - this.cfg.fade * clamp01((way - this.cfg.from) / 0.3);
      const lead = this.sled.progress - player.progress, duel = CHASE.place - k * CHASE.second + CHASE.swing * Math.sin(this.race.time * 6.2832 / CHASE.period + this.shuffle);
      // you lead, or the leader is within reach: the best of them fight for the place beside you instead of running away. Otherwise everybody goes for a place of his own
      const own = front < CHASE.reach && k < 3 ? duel : k < slots.length ? slots[k] - this.cfg.settle * late : clamp(lead, -this.cfg.free, slots[slots.length - 1]);
      const slot = own + (front < CHASE.reach ? 3 : 9) * Math.sin(this.race.time * 0.13 + this.sled.index * 1.7 + this.shuffle);
      // gentle while the player can see it, a little firmer once a rival is out of sight. Waiting for the player may be a bit stronger than catching up
      const off = player.progress + slot - this.sled.progress, gap = clamp(off / CATCH_UP_DISTANCE, -1, 1) * (1 + (off > 0 ? 0.2 : this.cfg.wait) * clamp01((Math.abs(off) - CATCH_UP_DISTANCE) / 70));
      // the pursuers of a leader try a little harder while they are out of the picture; once beside you they have no help at all
      if (k < 2 && lead < duel && lead < 0) p *= 1 + CHASE.help * clamp01((duel - lead) / CHASE.over);
      // nobody is left alone in front for long: after a while the best pursuer finds his second wind, until his bells can be heard
      this.hunt = k < 2 ? clamp01((this.race.alone - CHASE.after) / 5) : 0; p *= 1 + CHASE.late * this.hunt * clamp01((-lead - CHASE.near) / 12);
      p = Math.min(p * (gap > 0 ? 1 + this.cfg.catchUp * real * gap : 1 + this.cfg.holdBack * real * gap), base * (1 + CHASE.max));
    }
    return p;
  }
}
void q0;

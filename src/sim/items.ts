// Items: rockets, grenades, harpoons, puddles, shields and the yeti. State only, the renderer draws what is in the lists.
import { BOOST, ITEM, ITEM_ODDS } from '../tuning';
import type { ItemId } from '../shared/roster';
import { ITEMS } from '../shared/roster';
import { clamp, lerp, smooth, wrapPi } from './math';
import type { Proj, Route } from './track';
import type { Race } from './race';
import type { Sled } from './sled';

export interface Rocket { uid: number; x: number; y: number; z: number; px: number; py: number; pz: number; yaw: number; pitch: number; speed: number; life: number; owner: number; target: number; route: Route; p: Proj; warned: number }
export interface Grenade { uid: number; x: number; y: number; z: number; px: number; py: number; pz: number; vx: number; vy: number; vz: number; fuse: number; owner: number; route: Route; p: Proj; beep: number; spin: number }
export interface Spring { uid: number; route: Route; s: number; d: number; x: number; y: number; z: number; nx: number; ny: number; nz: number; age: number; owner: number; used: number }
export interface ThrownYuzu { uid: number; x: number; y: number; z: number; px: number; py: number; pz: number; yaw: number; life: number; owner: number; route: Route; p: Proj }
export interface Harpoon { uid: number; owner: number; target: number; phase: 'fly' | 'pull' | 'return'; x: number; y: number; z: number; px: number; py: number; pz: number; t: number }
export interface Yeti { target: number; owner: number; phase: 'horn' | 'chase' | 'swat' | 'leave'; t: number; gap: number; side: number; x: number; y: number; z: number; px: number; py: number; pz: number; yaw: number; escaped: boolean }

let uid = 1;

export class Items {
  rockets: Rocket[] = [];
  grenades: Grenade[] = [];
  springs: Spring[] = [];
  yuzus: ThrownYuzu[] = [];
  harpoons: Harpoon[] = [];
  yeti: Yeti | null = null;
  constructor(private readonly race: Race) {}

  /** Better catch-up items for those further back, mostly defensive ones for the leader. */
  roll(sled: Sled): ItemId {
    const n = this.race.sleds.length, u = n > 1 ? (sled.place - 1) / (n - 1) : 0.4;
    const stops = [0, 2 / 7, 5 / 7, 1];
    let i = 0; while (i < 2 && u > stops[i + 1]) i++;
    const t = clamp((u - stops[i]) / (stops[i + 1] - stops[i]), 0, 1);
    let sum = 0; const w: number[] = [];
    // far behind the leader even in a good position? then slightly better items
    for (const it of ITEMS) {
      const o = ITEM_ODDS[it.id]; let v = lerp(o[i], o[i + 1], t);
      if (it.id === 'yeti' && (this.yeti || this.race.yetiUsed >= 2 || this.race.leader === sled || this.race.leader.progress > this.race.track.finish - 500)) v = 0;
      if (n < 2 && it.id !== 'mate' && it.id !== 'boosters') v = 0;
      w.push(v); sum += v;
    }
    let r = this.race.rng.next() * sum;
    for (let k = 0; k < w.length; k++) { r -= w[k]; if (r <= 0) return ITEMS[k].id; }
    return 'mate';
  }

  /** The racer an aimed item would go for. dir 1 = ahead, -1 = behind. */
  target(from: Sled, range: number, cone: number, dir = 1): Sled | null {
    let best: Sled | null = null, bs = 1e9;
    const yaw = Math.atan2(from.vx, from.vz);
    for (const o of this.race.sleds) {
      if (o === from || o.finished || o.rescueT > 0) continue;
      const dx = o.x - from.x, dz = o.z - from.z, l = Math.hypot(dx, dz);
      if (l > range || l < 2 || Math.abs(o.y - from.y) > 14) continue;
      const a = Math.abs(wrapPi(Math.atan2(dx * dir, dz * dir) - yaw));
      if (a > cone) continue;
      let score = l + a * 40;
      if (from.isPlayer === false && this.race.rivalryOf(from.index) === o.index) score -= 22;
      if (score < bs) { bs = score; best = o; }
    }
    return best;
  }

  use(sled: Sled, back: boolean): void {
    const race = this.race, it = sled.item;
    if (!it || sled.itemRoulette > 0 || sled.busy) return;
    const fx = Math.sin(sled.yaw), fz = Math.cos(sled.yaw), dir = back ? -1 : 1;
    const emitUse = (): void => race.emit({ type: 'itemUse', id: sled.index, item: it, back, x: sled.x, y: sled.y, z: sled.z });
    const mk = (up: number, ahead: number): { x: number; y: number; z: number; px: number; py: number; pz: number } => { const x = sled.x + fx * ahead * dir, y = sled.y + up, z = sled.z + fz * ahead * dir; return { x, y, z, px: x, py: y, pz: z }; };
    switch (it) {
      case 'mate': sled.item = null; emitUse(); sled.boost(BOOST.mate, 'mate'); break;
      case 'boosters': sled.item = null; emitUse(); sled.boosterT = BOOST.boosters.time; sled.boost(BOOST.boosters, 'boosters'); break;
      case 'rpg': {
        sled.item = null; emitUse();
        const vyaw = Math.atan2(sled.vx, sled.vz), t = this.target(sled, ITEM.rpg.homingRange, ITEM.rpg.homingCone, dir);
        const q = mk(1.15, 1.6);
        this.rockets.push({ uid: uid++, ...q, yaw: back ? vyaw + Math.PI : vyaw, pitch: 0, speed: ITEM.rpg.speed + (back ? -20 : sled.speed * 0.35), life: ITEM.rpg.life, owner: sled.index, target: t ? t.index : -1, route: sled.route, p: { ...sled.p }, warned: -1 });
        break;
      }
      case 'grenade': {
        sled.item = null; emitUse();
        const sp = back ? sled.speed * 0.35 : sled.speed + ITEM.grenade.throwSpeed, q = mk(1.2, back ? 1.5 : 1);
        const ry = Math.atan2(sled.vx, sled.vz);
        this.grenades.push({ uid: uid++, ...q, vx: Math.sin(ry) * sp, vy: (back ? 2.5 : ITEM.grenade.up) + sled.vy * 0.6, vz: Math.cos(ry) * sp, fuse: ITEM.grenade.fuse, owner: sled.index, route: sled.route, p: { ...sled.p }, beep: 0, spin: 0 });
        break;
      }
      case 'harpoon': {
        const t = this.target(sled, ITEM.harpoon.range, ITEM.harpoon.cone);
        sled.item = null; emitUse();
        this.harpoons.push({ uid: uid++, owner: sled.index, target: t ? t.index : -1, phase: 'fly', ...mk(1.1, 1.4), t: 0 });
        break;
      }
      case 'hotspring': {
        if (!sled.grounded || sled.onRail) return;            // keep it until there is ground to put it on
        sled.item = null; emitUse();
        const r = sled.route, ahead = back || dir < 0 ? -3.4 : -3.4, s = clamp(sled.p.s + ahead, 0, r.length), d = sled.p.d;
        const q = race.track.pointOn(r, s, d, 0);
        this.springs.push({ uid: uid++, route: r, s, d, x: q.x, y: q.y, z: q.z, nx: sled.nx, ny: sled.ny, nz: sled.nz, age: 0, owner: sled.index, used: 0 });
        if (this.springs.length > ITEM.hotspring.max) this.springs.shift();
        break;
      }
      case 'yuzu':
        if (sled.shieldT <= 0 && sled.itemUses === 0) { sled.shieldT = ITEM.yuzu.life; sled.itemUses = 1; emitUse(); break; }
        // second tap: throw it
        sled.item = null; sled.itemUses = 0; sled.shieldT = 0; race.emit({ type: 'itemUse', id: sled.index, item: 'yuzu', back: dir < 0, x: sled.x, y: sled.y, z: sled.z });
        this.yuzus.push({ uid: uid++, ...mk(0.6, 1.8), yaw: Math.atan2(sled.vx, sled.vz) + (back ? Math.PI : 0), life: ITEM.yuzu.throwLife, owner: sled.index, route: sled.route, p: { ...sled.p } });
        break;
      case 'yeti': {
        const l = race.leader; sled.item = null; emitUse(); race.yetiUsed++;
        if (l === sled || this.yeti) { sled.boost(BOOST.mate, 'mate'); break; }
        this.yeti = { target: l.index, owner: sled.index, phase: 'horn', t: 0, gap: ITEM.yeti.gap, side: race.rng.sign(), x: l.x, y: l.y - 50, z: l.z, px: l.x, py: l.y - 50, pz: l.z, yaw: 0, escaped: false };
        break;
      }
    }
  }

  step(dt: number): void {
    this.stepRockets(dt); this.stepGrenades(dt); this.stepSprings(dt); this.stepYuzus(dt); this.stepHarpoons(dt); this.stepYeti(dt);
    for (const s of this.race.sleds) if (s.item === 'yuzu' && s.itemUses > 0 && s.shieldT <= 0) { s.item = null; s.itemUses = 0; }
  }

  /** Moves a projectile's place on the track, following forks. */
  private follow(o: { x: number; z: number; route: Route; p: Proj }): number {
    const t = this.race.track; t.project(o.route, o.x, o.z, o.p);
    if (o.route !== t.main && o.p.s > o.route.length - 3) { o.p.s = o.route.at(o.route.mainS, o.p.s); o.route = t.main; t.project(o.route, o.x, o.z, o.p, 40); }
    return t.ground(o.route, o.x, o.z, o.p);
  }

  explode(x: number, y: number, z: number, blast: number, inner: number, shove: number, by: number, ground: boolean): void {
    const race = this.race;
    race.emit({ type: 'explosion', x, y, z, size: blast, by, ground });
    for (const s of race.sleds) {
      if (s.finished) continue;
      const dx = s.x - x, dy = s.y - y, dz = s.z - z, l = Math.hypot(dx, dy, dz);
      if (l > blast) continue;
      if (l < inner) { if (s.takeHit('tumble', x, z, by)) race.blame(s.index, by); }
      else if (!s.busy) {
        const h = Math.hypot(dx, dz) || 1, k = shove * (1 - (l - inner) / (blast - inner) * 0.5) / s.stats.weight;
        s.vx += dx / h * k; s.vz += dz / h * k; s.wobble(0.5, 0.97); race.blame(s.index, by);
      }
    }
    race.mountain.explosion(x, y, z);
  }

  private stepRockets(dt: number): void {
    const race = this.race, R = ITEM.rpg;
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const o = this.rockets[i]; o.px = o.x; o.py = o.y; o.pz = o.z;
      o.life -= dt;
      const age = R.life - o.life;
      // light homing on the target, otherwise gently along the road
      let want = o.route.at(o.route.yaw, o.p.s); const back = Math.cos(wrapPi(want - o.yaw)) < 0; if (back) want += Math.PI;
      let rate = 0.9;
      const t = o.target >= 0 ? race.sleds[o.target] : null;
      if (t && !t.finished) { const lead = Math.min(0.35, Math.hypot(t.x - o.x, t.z - o.z) / 100); const a = Math.atan2(t.x + t.vx * lead - o.x, t.z + t.vz * lead - o.z); if (Math.abs(wrapPi(a - o.yaw)) < 0.9) { want = a; rate = R.homing; } else o.target = -1; }
      o.yaw += clamp(wrapPi(want - o.yaw), -rate * dt, rate * dt);
      const v = o.speed * Math.min(1, 0.55 + age * 2.2);
      o.x += Math.sin(o.yaw) * v * dt; o.z += Math.cos(o.yaw) * v * dt;
      const g = this.follow(o), base = g === -Infinity ? o.route.at(o.route.y, o.p.s) : g;
      let ty = base + 1.05; if (t && Math.hypot(t.x - o.x, t.z - o.z) < 25) ty = t.y + 0.7;
      const ny = o.y + clamp(ty - o.y, -38 * dt, 38 * dt); o.pitch = Math.atan2(ny - o.y, v * dt); o.y = Math.max(ny, base + 0.3);
      // warn whoever it is coming for
      const prey = t ?? this.nearestAhead(o);
      if (prey && prey.index !== o.owner && Math.hypot(prey.x - o.x, prey.z - o.z) < R.warnDist && o.warned !== prey.index) { o.warned = prey.index; race.emit({ type: 'rocketWarn', id: prey.index, on: true }); }
      let boom = o.life <= 0, direct = false;
      for (const s of race.sleds) {
        if (s.index === o.owner && age < 0.4) continue;
        if (s.rescueT > 0 || s.finished) continue;
        if (Math.hypot(s.x - o.x, s.z - o.z) < R.direct && Math.abs(s.y + 0.6 - o.y) < 2.2) { boom = true; direct = true; break; }
      }
      const wall = o.p.d > 0 ? o.route.at(o.route.wallR, o.p.s) : o.route.at(o.route.wallL, o.p.s);
      if (Math.abs(o.p.d) > Math.min(wall, 26) + 0.4) boom = true;
      for (const q of o.route.obstacles) if (Math.abs(q.s - o.p.s) < q.r + 0.6 && Math.abs(q.d - o.p.d) < q.r + 0.5) boom = true;
      if (o.route === race.track.main && race.mountain.rocketHitsWall(o.p.s, o.p.d)) boom = true;
      if (boom) {
        this.rockets.splice(i, 1);
        if (o.warned >= 0) race.emit({ type: 'rocketWarn', id: o.warned, on: false });
        this.explode(o.x, o.y, o.z, R.blast, direct ? 3.4 : 2.2, R.shove, o.owner, g !== -Infinity && o.y - base < 2.5);
      }
    }
  }
  private nearestAhead(o: Rocket): Sled | null {
    let b: Sled | null = null, bl = 1e9; const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw);
    for (const s of this.race.sleds) { const dx = s.x - o.x, dz = s.z - o.z, f = dx * fx + dz * fz, l = Math.abs(dx * -fz + dz * fx); if (f > 0 && l < 4 && f < bl) { bl = f; b = s; } }
    return b;
  }

  private stepGrenades(dt: number): void {
    const race = this.race, G = ITEM.grenade;
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const o = this.grenades[i]; o.px = o.x; o.py = o.y; o.pz = o.z;
      o.fuse -= dt; o.beep -= dt; o.spin += dt * Math.hypot(o.vx, o.vz) * 0.6;
      o.vy -= 22 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
      const g = this.follow(o), r = o.route;
      const wall = o.p.d > 0 ? r.at(r.wallR, o.p.s) : r.at(r.wallL, o.p.s);
      if (Math.abs(o.p.d) > Math.min(wall, 30)) {
        const sg = Math.sign(o.p.d), rx = -r.at(r.fz, o.p.s) * sg, rz = r.at(r.fx, o.p.s) * sg, vn = o.vx * rx + o.vz * rz;
        if (vn > 0) { o.vx -= rx * vn * 1.6; o.vz -= rz * vn * 1.6; }
      }
      if (g !== -Infinity && o.y < g + 0.16) {
        const grade = r.at(r.grade, o.p.s), sp = Math.hypot(o.vx, o.vz), along = grade * sp;
        const impact = along - o.vy;
        o.y = g + 0.16;
        if (impact > 1.2) { o.vy = along + impact * G.bounce; race.emit({ type: 'grenadeBounce', x: o.x, y: o.y, z: o.z, speed: impact }); } else o.vy = along;
        o.vx *= 0.93; o.vz *= 0.93;
      }
      if (o.beep <= 0) { o.beep = lerp(0.09, 0.42, clamp(o.fuse / G.fuse, 0, 1)); race.emit({ type: 'grenadeBeep', x: o.x, y: o.y, z: o.z, left: o.fuse }); }
      if (o.fuse <= 0) { this.grenades.splice(i, 1); this.explode(o.x, o.y + 0.3, o.z, G.blast, G.inner, G.shove, o.owner, g !== -Infinity && o.y - g < 2.5); }
    }
  }

  private stepSprings(dt: number): void {
    const race = this.race, H = ITEM.hotspring;
    for (let i = this.springs.length - 1; i >= 0; i--) {
      const o = this.springs[i]; o.age += dt; if (o.used > 0) o.used -= dt;
      if (o.age > H.life) { this.springs.splice(i, 1); continue; }
      for (const s of race.sleds) {
        if (!s.grounded || s.route !== o.route || (s.index === o.owner && o.age < 1.2)) continue;
        const ds = s.p.s - o.s, dd = s.p.d - o.d;
        if (ds * ds + dd * dd < H.radius * H.radius) {
          if (s.takeHit('spin', o.x, o.z, o.owner)) { race.blame(s.index, o.owner); race.emit({ type: 'splash', id: s.index, x: o.x, y: o.y, z: o.z }); o.used = 0.6; }
        }
      }
    }
  }

  private stepYuzus(dt: number): void {
    const race = this.race;
    for (let i = this.yuzus.length - 1; i >= 0; i--) {
      const o = this.yuzus[i]; o.px = o.x; o.py = o.y; o.pz = o.z; o.life -= dt;
      const want = o.route.at(o.route.yaw, o.p.s) + (Math.cos(wrapPi(o.route.at(o.route.yaw, o.p.s) - o.yaw)) < 0 ? Math.PI : 0);
      o.yaw += clamp(wrapPi(want - o.yaw), -1.1 * dt, 1.1 * dt);
      o.x += Math.sin(o.yaw) * ITEM.yuzu.throwSpeed * dt; o.z += Math.cos(o.yaw) * ITEM.yuzu.throwSpeed * dt;
      const g = this.follow(o); if (g !== -Infinity) o.y = g + 0.45;
      let gone = o.life <= 0;
      const wall = o.p.d > 0 ? o.route.at(o.route.wallR, o.p.s) : o.route.at(o.route.wallL, o.p.s);
      if (Math.abs(o.p.d) > Math.min(wall, 26)) gone = true;
      for (const s of race.sleds) if (s.index !== o.owner && Math.hypot(s.x - o.x, s.z - o.z) < 1.7 && Math.abs(s.y - o.y) < 2) { if (s.takeHit('spin', o.x, o.z, o.owner)) race.blame(s.index, o.owner); race.emit({ type: 'splash', id: s.index, x: o.x, y: o.y, z: o.z }); gone = true; break; }
      if (gone) this.yuzus.splice(i, 1);
    }
  }

  private stepHarpoons(dt: number): void {
    const race = this.race, H = ITEM.harpoon;
    for (let i = this.harpoons.length - 1; i >= 0; i--) {
      const o = this.harpoons[i], own = race.sleds[o.owner]; o.px = o.x; o.py = o.y; o.pz = o.z; o.t += dt;
      const t = o.target >= 0 ? race.sleds[o.target] : null;
      if (own.busy || own.finished) { this.harpoons.splice(i, 1); continue; }
      if (o.phase === 'fly') {
        const tx = t ? t.x : own.x + Math.sin(own.yaw) * 90, ty = t ? t.y + 0.7 : own.y - 6, tz = t ? t.z : own.z + Math.cos(own.yaw) * 90;
        const dx = tx - o.x, dy = ty - o.y, dz = tz - o.z, l = Math.hypot(dx, dy, dz), st = (H.speed + own.speed) * dt;
        if (l < st + 0.8 && t) {
          if (t.protectT > 0 || t.busy) { o.phase = 'return'; race.emit({ type: 'harpoonMiss', id: own.index }); continue; }
          if (t.shieldT > 0) { t.takeHit('spin', own.x, own.z, own.index); o.phase = 'return'; continue; }
          o.phase = 'pull'; o.t = 0; race.blame(t.index, own.index); race.emit({ type: 'harpoonHit', id: own.index, target: t.index });
        } else { o.x += dx / l * Math.min(st, l); o.y += dy / l * Math.min(st, l); o.z += dz / l * Math.min(st, l); if (o.t > 0.95) { o.phase = 'return'; race.emit({ type: 'harpoonMiss', id: own.index }); } }
      } else if (o.phase === 'pull' && t) {
        o.x = t.x; o.y = t.y + 0.6; o.z = t.z;
        t.slowT = 0.1; t.slowMul = H.slow;
        const l = Math.hypot(t.x - own.x, t.z - own.z);
        own.boostPower = Math.max(own.boostPower, H.pull); own.boostT = Math.max(own.boostT, 0.12);
        // steer the owner a little towards the target line, so you do not have to aim
        if (own.grounded && !own.onRail && l > 6) { const a = Math.atan2(t.x - own.x, t.z - own.z), e = wrapPi(a - own.yaw); if (Math.abs(e) < 0.8) own.yaw += e * Math.min(1, 1.2 * dt); }
        if (l < H.slingDist || t.busy || t.finished || o.t > H.time || own.progress > t.progress + 1) {
          if (l < H.slingDist * 2.2) { own.boost(BOOST.harpoon, 'harpoon'); t.wobble(0.5, 0.9); race.emit({ type: 'sling', id: own.index, target: t.index }); }
          this.harpoons.splice(i, 1);
        }
      } else {
        const dx = own.x - o.x, dy = own.y + 1 - o.y, dz = own.z - o.z, l = Math.hypot(dx, dy, dz), st = 130 * dt;
        if (l < 2.5 || o.t > 2.5) this.harpoons.splice(i, 1); else { o.x += dx / l * st; o.y += dy / l * st; o.z += dz / l * st; }
      }
    }
  }

  /** A drift boost at the right moment shakes the yeti off. */
  yetiEscape(s: Sled): void {
    const y = this.yeti;
    if (y && y.phase === 'chase' && y.target === s.index && y.gap < 15) { y.phase = 'leave'; y.t = 0; y.escaped = true; this.race.emit({ type: 'yetiSwat', target: s.index, hit: false, x: y.x, y: y.y, z: y.z }); }
  }

  private stepYeti(dt: number): void {
    const y = this.yeti; if (!y) return;
    const race = this.race, Y = ITEM.yeti, t = race.sleds[y.target], r = t.route;
    y.t += dt; y.px = y.x; y.py = y.y; y.pz = y.z;
    if (y.phase === 'horn') { if (y.t > Y.delay) { y.phase = 'chase'; y.t = 0; race.emit({ type: 'yetiAppear', target: y.target, x: t.x, y: t.y, z: t.z }); } }
    else if (y.phase === 'chase') {
      if (t.finished || t.rescueT > 0 || t.hit) { y.phase = 'leave'; y.t = 0; race.emit({ type: 'yetiLeave' }); return; }
      y.gap = lerp(Y.gap, Y.catchDist - 0.4, Math.pow(clamp(y.t / Y.chase, 0, 1), 0.9));
      if (y.gap <= Y.catchDist && !t.onRail) {
        y.phase = 'swat'; y.t = 0; const hit = t.takeHit('tumble', y.x, y.z, y.owner);
        race.emit({ type: 'yetiSwat', target: t.index, hit, x: y.x, y: y.y, z: y.z });
      }
    } else if (y.phase === 'swat') { if (y.t > 0.9) { y.phase = 'leave'; y.t = 0; race.emit({ type: 'yetiLeave' }); } }
    else if (y.t > 2.2) { this.yeti = null; return; }
    if (y.phase === 'swat' || y.phase === 'leave') { y.gap += (y.phase === 'leave' ? 24 : 12) * dt; }
    const s = Math.max(0, t.p.s - y.gap), side = y.side * (y.phase === 'leave' ? 2 + y.t * 7 : (y.phase === 'swat' ? 3.1 : lerp(6.4, 3.1, smooth(clamp(1 - y.gap / 7, 0, 1)))));
    const d = clamp(lerp(t.p.d, 0, clamp(y.gap / 60, 0, 1)) + side, -r.at(r.hw, s) - 14, r.at(r.hw, s) + 14);
    const q = race.track.pointOn(r, s, d, 0);
    y.x = q.x; y.z = q.z; y.yaw = r.at(r.yaw, s);
    const leap = y.phase === 'chase' && y.t < 0.8 ? Math.sin(y.t / 0.8 * Math.PI) * 5 : 0;
    y.y = q.y + leap;
    if (y.phase === 'chase' && y.t < dt * 1.5) { y.px = y.x; y.py = y.y; y.pz = y.z; }
  }
}

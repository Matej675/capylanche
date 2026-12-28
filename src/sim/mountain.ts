// The mountain that changes: ice wall, weak bridge, falling snow slabs, cracking lake, icicles, geysers, avalanche.
import { AVALANCHE, GROOMER } from '../tuning';
import { clamp } from './math';
import type { EventDef, Gap, Obstacle, Route } from './track';
import type { Race } from './race';

export interface Slab { def: EventDef; state: 'wait' | 'falling' | 'down'; t: number; x: number; y: number; z: number; r: number; route: Route }
export interface Icicle { route: Route; s: number; d: number; x: number; y: number; z: number; state: 'hang' | 'shake' | 'fall' | 'broken'; t: number }
export interface Geyser { route: Route; s: number; d: number; r: number; x: number; y: number; z: number; t: number; period: number; active: number }

/** The piste machine: crawls down the road from side to side while everyone races past. Solid. */
export interface Groomer { def: EventDef; route: Route; s: number; d: number; yaw: number; x: number; y: number; z: number; speed: number; t: number; o: Obstacle[] }

export class Mountain {
  groomers: Groomer[] = [];
  slabs: Slab[] = [];
  icicles: Icicle[] = [];
  geysers: Geyser[] = [];
  /** 0 = whole, rises with every sled that crosses. */
  lakeLevel = 0;
  lakeBroken = false;
  bridgeDown = false;
  wallOpen = false;
  avalanche = { active: false, front: 0, speed: 0, stopped: false, t: 0, rest: 0 };
  /** 0 clear .. 1 heavy snowfall */
  weather = 0;
  private lakeSeen = new Set<number>();

  constructor(private readonly race: Race) {
    const t = race.track;
    for (const e of t.def.events) {
      const r = t.route(e.route);
      const q = t.pointOn(r, e.s, e.d ?? 0, 0);
      if (e.kind === 'slab') this.slabs.push({ def: e, state: 'wait', t: 0, ...q, r: e.r ?? 3, route: r });
      if (e.kind === 'groomer') { const o: Obstacle[] = [-1.5, 1.5].map(k => ({ s: e.s + k, d: e.d ?? 0, r: 1.75, kind: 'groomer', h: 3 })); r.obstacles.push(...o); this.groomers.push({ def: e, route: r, s: e.s, d: e.d ?? 0, yaw: r.at(r.yaw, e.s), ...q, speed: 0, t: 0, o }); }
      if (e.kind === 'icicles') this.icicles.push({ route: r, s: e.s, d: e.d ?? 0, ...q, state: 'hang', t: 0 });
      if (e.kind === 'geyser') this.geysers.push({ route: r, s: e.s, d: e.d ?? 0, r: e.r ?? 2.4, ...q, t: race.rng.range(0, 4), period: 4.2, active: 0 });
    }
  }

  private find(id: string): Route | null { return this.race.track.routes.find(r => r.id === id) ?? null; }
  private gap(route: Route, id: string): Gap | null { return route.gaps.find(g => g.id === id) ?? null; }

  rocketHitsWall(s: number, d: number): boolean {
    const w = this.find('icewall'); if (!w || !w.closed) return false;
    const m = this.race.track.main;
    return s > w.forkS0 + 6 && s < w.forkS1 + 12 && d > m.at(m.hw, s) - 0.4;
  }

  explosion(x: number, y: number, z: number): void {
    const t = this.race.track;
    const w = this.find('icewall');
    if (w && w.closed) {
      const i = w.idx(w.sepS * 0.8), dist = Math.hypot(x - w.x[i], z - w.z[i]);
      if (dist < 24) this.openWall(w);
    }
    const b = this.find('bridge'), g = b && this.gap(b, 'bridgegap');
    if (b && g && !this.bridgeDown) {
      const i = b.idx((g.s0 + g.s1) / 2);
      if (Math.hypot(x - b.x[i], z - b.z[i]) < 40) {
        this.bridgeDown = true; g.s0 -= 16; g.s1 += 12;
        this.race.emit({ type: 'event', event: 'bridge', id: 'bridge', x: b.x[i], y: b.y[i], z: b.z[i] });
      }
    }
    for (const s of this.slabs) if (s.state === 'wait' && Math.hypot(x - s.x, z - s.z) < 45) { s.state = 'falling'; s.t = 0; }
    const l = this.find('lake');
    if (l) { const q = { s: l.length / 2, d: 0 }; t.project(l, x, z, q, 400); if (Math.abs(q.d) < l.at(l.hw, q.s) && Math.abs(y - l.at(l.y, q.s)) < 4 && q.s > l.sepS - 20 && q.s < l.joinS + 20) this.crackLake(2, x, y, z); }
  }

  private openWall(w: Route): void {
    w.closed = false; this.wallOpen = true; this.race.track.openWalls(w);
    const i = w.idx(w.sepS * 0.8);
    this.race.emit({ type: 'event', event: 'icewall', id: 'icewall', x: w.x[i], y: w.y[i], z: w.z[i] });
  }

  private crackLake(n: number, x: number, y: number, z: number): void {
    if (this.lakeBroken) return;
    this.lakeLevel += n; this.race.emit({ type: 'iceCrack', level: Math.min(7, this.lakeLevel), x, y, z });
    if (this.lakeLevel >= 7) {
      this.lakeBroken = true; const l = this.find('lake')!;
      for (const g of l.gaps) if (g.kind === 'lake') g.open = true;
      this.race.emit({ type: 'event', event: 'lake', id: 'lake', x, y, z });
    }
  }

  step(dt: number): void {
    const race = this.race, lead = race.leader;
    this.weather = clamp((lead.progress / race.track.finish - 0.12) * 1.25, 0, 1);
    for (const s of this.slabs) {
      if (s.state === 'wait' && lead.progress > (s.def.at ?? s.def.s - 130) && lead.progress < s.def.s + 60) { s.state = 'falling'; s.t = 0; race.emit({ type: 'event', event: 'slabStart', id: s.def.id, x: s.x, y: s.y, z: s.z }); }
      if (s.state === 'falling') {
        s.t += dt;
        if (s.t >= 1.25) {
          s.state = 'down';
          s.route.obstacles.push({ s: s.def.s, d: s.def.d ?? 0, r: s.r * 0.72, kind: 'ice', h: 2.4 });
          s.route.patches.unshift({ s0: s.def.s - s.r * 2.2, s1: s.def.s + s.r * 2.2, d0: (s.def.d ?? 0) - s.r * 1.25, d1: (s.def.d ?? 0) + s.r * 1.25, surf: 'powder' });
          race.emit({ type: 'event', event: 'slab', id: s.def.id, x: s.x, y: s.y, z: s.z });
          for (const q of race.sleds) if (Math.hypot(q.x - s.x, q.z - s.z) < s.r + 0.6 && q.y < s.y + 3) q.takeHit('spin', s.x, s.z, -1);
        }
      }
    }
    for (const g of this.groomers) this.drive(g, lead.progress, dt);
    for (const c of this.icicles) {
      if (c.state === 'hang') { for (const q of race.sleds) if (q.route === c.route && c.s - q.p.s > 4 && c.s - q.p.s < 30) { c.state = 'shake'; c.t = 0; break; } }
      else {
        c.t += dt;
        if (c.state === 'shake' && c.t > 0.75) { c.state = 'fall'; c.t = 0; }
        else if (c.state === 'fall' && c.t > 0.42) {
          c.state = 'broken'; c.t = 0; race.emit({ type: 'event', event: 'icicle', id: 'icicle', x: c.x, y: c.y, z: c.z });
          for (const q of race.sleds) if (q.route === c.route && Math.abs(q.p.s - c.s) < 1.5 && Math.abs(q.p.d - c.d) < 1.2) q.takeHit('spin', c.x, c.z, -1);
        } else if (c.state === 'broken' && c.t > 7) { c.state = 'hang'; c.t = 0; }
      }
    }
    for (const g of this.geysers) {
      g.t += dt; const u = g.t % g.period; const on = u > g.period - 1.5;
      if (on && g.active <= 0) race.emit({ type: 'event', event: 'geyser', id: 'geyser', x: g.x, y: g.y, z: g.z });
      g.active = on ? 1 : 0;
      if (on) for (const q of race.sleds) if (q.grounded && q.route === g.route && !q.busy && Math.hypot(q.p.s - g.s, q.p.d - g.d) < g.r) { q.vy = 14.5; q.grounded = false; q.airTime = 0; q.hop = false; race.emit({ type: 'jump', id: q.index, x: q.x, y: q.y, z: q.z, speed: 14 }); }
    }
    // each sled weakens the lake once
    const l = this.find('lake');
    if (l) for (const q of race.sleds) if (q.route === l && q.grounded && q.p.s > l.length * 0.45 && !this.lakeSeen.has(q.index)) { this.lakeSeen.add(q.index); this.crackLake(1, q.x, q.y, q.z); }
    this.stepAvalanche(dt);
  }

  private drive(g: Groomer, lead: number, dt: number): void {
    const r = g.route, going = lead > (g.def.at ?? 0) && g.s < (g.def.to ?? 0);
    g.speed += ((going ? GROOMER.speed : 0) - g.speed) * Math.min(1, dt * 0.8);
    if (g.speed < 0.02) return;
    // from one side of the road to the other and back, always with room to pass
    const room = Math.min(GROOMER.swing, r.at(r.hw, g.s) - GROOMER.pass), w = GROOMER.speed / GROOMER.wave, d0 = g.d;
    g.t += dt * g.speed / GROOMER.speed; g.s += g.speed * dt; g.d += (Math.cos(g.t * w) * room - g.d) * Math.min(1, dt * 1.2);
    const q = this.race.track.pointOn(r, g.s, g.d, 0); g.x = q.x; g.y = q.y; g.z = q.z; g.yaw = r.at(r.yaw, g.s) - Math.atan2((g.d - d0) / dt, Math.max(2, g.speed));
    g.o[0]!.s = g.s - 1.5; g.o[1]!.s = g.s + 1.5; g.o[0]!.d = g.o[1]!.d = g.d;
  }

  private stepAvalanche(dt: number): void {
    const race = this.race, def = race.track.def.avalanche, a = this.avalanche;
    if (!def || race.sleds.length < 1) return;
    const [s0, s1] = def;
    if (!a.active) {
      const player = race.player;
      // it breaks loose while the player flies over the frozen waterfall: there is time to look back then
      if (player ? player.progress > s0 + 70 || player.progress > s0 + 4 && !player.grounded && !player.busy : race.leader.progress > s0 + 260) {
        a.active = true; a.front = Math.max(s0 - 60, (player ?? race.leader).progress - AVALANCHE.startBehind); a.speed = AVALANCHE.speed; a.t = 0; race.emit({ type: 'avalancheStart' });
      }
      return;
    }
    a.t += dt;
    if (a.stopped) return;
    // chase the last racer who is still in front of the snow
    let last = 1e9;
    for (const q of race.sleds) if (!q.finished && q.progress > a.front - 12 && q.progress < last) last = q.progress;
    // ... but never let it drop out of the player's sight: whoever trails far behind gets caught by the powder
    const me = race.player; if (me && !me.finished) last = Math.max(last < 1e8 ? last : 0, me.progress - AVALANCHE.sight);
    const gap = last < 1e8 ? last - a.front : 60;
    let v = clamp(AVALANCHE.speed + (gap - AVALANCHE.wantGap) * AVALANCHE.catchUp, 20, AVALANCHE.speedMax + clamp(gap - 90, 0, 60) * 0.3);
    // on the player's heels: always close enough to be seen and heard, a fall lets it catch up
    if (me && !me.finished) {
      const far = me.progress - a.front - AVALANCHE.heels;
      v = clamp(AVALANCHE.pace + far * (far > 0 ? AVALANCHE.gain : AVALANCHE.ease), AVALANCHE.paceMin, AVALANCHE.paceMax);
      // it has just broken over the player: after a moment in the white-out it falls back, then comes again
      if (a.rest <= 0 && far < -AVALANCHE.heels - 1 && far > -AVALANCHE.heels - 40) a.rest = AVALANCHE.caughtRest;
      if (a.rest > 0) { a.rest -= dt; const gap = far + AVALANCHE.heels; v = a.rest > AVALANCHE.caughtRest - AVALANCHE.caughtWhite ? Math.min(v, me.speed + 4) : clamp(me.speed - 16 + clamp(gap, 0, 24) * 0.6, -14, v); if (gap < 14 && a.rest < 0.2) a.rest = 0.2; }
    }
    v *= clamp((s1 - a.front) / 60, 0, 1);
    a.speed += (v - a.speed) * Math.min(1, (a.rest > 0 ? 6 : 2) * dt); a.front += a.speed * dt;
    if (a.front > s1 - 2 || a.speed < 0.6 && a.rest <= 0) { a.stopped = true; }
    for (const q of race.sleds) {
      const inside = !q.finished && q.progress < a.front && q.progress > a.front - 90 && q.progress > s0 && q.route === race.track.main;
      if (inside && !q.busy) {
        if (q.buried <= 0 && q.protectT <= 0) {
          race.emit({ type: 'avalancheHit', id: q.index }); q.swallow(AVALANCHE.caughtTime * (q === me ? 1 : 0.6), AVALANCHE.caughtSlow);
        }
        // whoever has just been hit is left alone: the snow rushes past, one misfortune at a time
        if (q.buried > 0 || q.protectT <= 0) q.buried = Math.min(1, q.buried + dt * 3);
        // carried along: never stopped, but no faster than the snow
        const r = q.route, fx = r.at(r.fx, q.p.s), fz = r.at(r.fz, q.p.s), f = q.vx * fx + q.vz * fz, want = Math.max(AVALANCHE.pushSpeed, a.speed);
        if (q.boostT <= 0 && q.slowT <= 0) { const k = Math.min(1, 2.5 * dt); q.vx += fx * (want - f) * k; q.vz += fz * (want - f) * k; }
        // and swept back towards the middle of the road
        const hw = r.at(r.hw, q.p.s), out = Math.abs(q.p.d) - hw * 0.55; if (out > 0) { const push = -Math.sign(q.p.d) * Math.min(6, out * 1.6), side = q.vx * -fz + q.vz * fx, k = Math.min(1, 3 * dt); q.vx += -fz * (push - side) * k; q.vz += fx * (push - side) * k; }
      } else q.buried = Math.max(0, q.buried - dt * 1.5);
    }
  }
}

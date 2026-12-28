// The whole race: countdown, 8 sleds, contacts, item boxes, positions, finish. Fixed 120 Hz steps, fully deterministic for a seed.
import { CHASE, ASSIST, BOOST, BUMP, ITEM, PLACE_LEAD, SIM, SLIP, START, type Difficulty } from '../tuning';
import type { CapyId, ItemId, SledId } from '../shared/roster';
import { ITEMS } from '../shared/roster';
import type { SimEvent } from './events';
import { Items } from './items';
import { Rng, clamp, wrapPi } from './math';
import { Mountain } from './mountain';
import { Rival } from './ai';
import { Sled } from './sled';
import { Track, type Route, type TrackDef } from './track';

export interface Entrant { capy: CapyId; sled: SledId; player?: boolean; }
export interface RaceOptions {
  track: TrackDef;
  entrants: Entrant[];         // in grid order, first = front row
  difficulty: Difficulty;
  seed: number;
  assist?: boolean;
  items?: boolean;
  /** Tests: forces everybody to take these side routes. */
  forceRoutes?: string[] | null;
  /** Autopilot for the player (debug, attract mode, after the finish). */
  autopilot?: boolean;
  /** pace of the autopilot when it plays the player, to test how weaker drivers fare */
  playerPace?: number;
  countdown?: number;
}
export interface Crate { index: number; route: Route; s: number; d: number; x: number; y: number; z: number; respawn: number; }

export class Race {
  readonly track: Track;
  readonly sleds: Sled[] = [];
  readonly rivals: (Rival | null)[] = [];
  readonly items: Items;
  readonly mountain: Mountain;
  readonly crates: Crate[] = [];
  readonly rng: Rng;
  readonly dt = 1 / SIM.hz;
  /** Seconds the player has been in front with nobody close behind. */
  alone = 0;
  readonly player: Sled | null;
  events: SimEvent[] = [];
  /** Seconds since GO, negative during the countdown. */
  time: number;
  leader: Sled;
  order: Sled[] = [];
  finishedCount = 0;
  over = false;
  assist: boolean;
  yetiUsed = 0;
  tick = 0;
  private lastCount = 99;
  private final = false;
  private section = '';
  private rivalry = new Map<number, { who: number; t: number }>();
  /** When the player lets go of the phone after finishing (or in demos), an autopilot takes over. */
  private autopilot: Rival | null = null; private readonly playerPace: number;
  /** Seconds during which the sled steers itself, e.g. while the camera looks back at the avalanche. */
  handsOff = 0;

  constructor(readonly opt: RaceOptions) {
    this.track = new Track(opt.track);
    this.rng = new Rng(opt.seed);
    this.time = -(opt.countdown ?? 3.6);
    this.assist = !!opt.assist; this.playerPace = opt.playerPace ?? 1;
    const emit = this.emit;
    opt.entrants.forEach((e, i) => {
      const sl = new Sled(i, e.capy, e.sled, !!e.player, this.track, emit);
      const row = Math.floor(i / 2), col = i % 2;
      sl.place0(this.track.start - row * 4.6 - col * 1.6, (col ? 2.5 : -2.5) + (row % 2 ? 1.2 : -1.2));
      sl.place = i + 1; this.sleds.push(sl);
      this.rivals.push(e.player && !opt.autopilot ? null : new Rival(this, sl, opt.difficulty, opt.seed + 1, opt.forceRoutes ?? null));
    });
    this.player = this.sleds.find(s => s.isPlayer) ?? null;
    this.leader = this.sleds[0]; this.order = [...this.sleds];
    this.items = new Items(this);
    if (opt.items !== false) for (const r of this.track.routes) for (const c of r.crates) for (const d of c.ds) { const q = this.track.pointOn(r, c.s, d, 0); this.crates.push({ index: this.crates.length, route: r, s: c.s, d, ...q, respawn: 0 }); }
    this.mountain = new Mountain(this);
  }

  readonly emit = (e: SimEvent): void => { this.events.push(e); if (e.type === 'driftEnd' && e.level > 0) this.items?.yetiEscape(this.sleds[e.id]); };

  /** Whoever hit this racer last (for about 25 seconds). */
  rivalryOf(i: number): number { const r = this.rivalry.get(i); return r && this.time - r.t < 25 ? r.who : -1; }
  blame(victim: number, by: number): void { if (by >= 0 && by !== victim) this.rivalry.set(victim, { who: by, t: this.time }); }

  giveItem(sl: Sled, item: ItemId): void { sl.item = item; sl.itemRoulette = 0; sl.itemUses = 0; }

  step(): void {
    const dt = this.dt; this.tick++;
    const before = this.time; this.time += dt;
    if (this.time < 0) {
      const n = Math.ceil(-this.time); if (n !== this.lastCount && n <= 3) { this.lastCount = n; this.emit({ type: 'countdown', n }); }
      for (const s of this.sleds) this.rivals[s.index]?.think(dt);
      for (const s of this.sleds) { this.startPress(s); s.step(dt, true); }
      return;
    }
    if (before < 0) this.go();
    const p = this.player;
    const raw = p && !this.rivals[p.index] && !p.finished ? p.ctl.steer : NaN;
    for (const s of this.sleds) {
      const r = this.rivals[s.index];
      if (r) { r.think(dt); s.pace = s.isPlayer ? this.playerPace : r.pace(p); }
      else if (s.finished) { (this.autopilot ??= new Rival(this, s, 'normal', 5)).think(dt); s.pace = 0.9; }
      else if (this.handsOff > 0) {   // looking back: whoever steers keeps the sled, it only holds the road by itself while the stick rests
        this.handsOff -= dt; const c = s.ctl, mine = { ...c }; (this.autopilot ??= new Rival(this, s, 'normal', 5)).think(dt); s.pace = 1; const own = c.steer; Object.assign(c, mine); if (Math.abs(mine.steer) < 0.25) c.steer = own;
      }
      else if (this.assist) this.help(s);
    }
    for (const s of this.sleds) if (s.ctl.item !== 0) { const back = s.ctl.item < 0; s.ctl.item = 0; if (!s.finished) this.items.use(s, back); }
    for (const s of this.sleds) s.step(dt, false);
    if (raw === raw) p!.ctl.steer = raw;   // the help never piles up on the thumb: the same at every frame rate
    this.contacts(); this.slipstream(dt); this.pickups(dt);
    this.items.step(dt); this.mountain.step(dt);
    if (this.tick % 4 === 0) this.standings();
    if (p && !p.finished) { let gap = 1e9; for (const s of this.sleds) if (s !== p && !s.finished) gap = Math.min(gap, p.progress - s.progress); this.alone = gap > CHASE.near ? this.alone + dt : Math.max(0, this.alone - dt * 3); }
    this.checkFinish();
    if (this.tick % 12 === 0) this.checkSection();
  }

  private pressed = new Map<number, number>();
  private startPress(s: Sled): void { if (s.ctl.driftPress && !this.pressed.has(s.index)) this.pressed.set(s.index, -this.time); }

  private go(): void {
    this.emit({ type: 'go' });
    for (const s of this.sleds) {
      const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw); s.vx = fx * 7; s.vz = fz * 7;
      const t = this.pressed.get(s.index);
      if (t === undefined) continue;
      if (t <= START.perfect[1]) { s.boost(BOOST.startPerfect, 'start', 3); this.emit({ type: 'startBoost', id: s.index, quality: 'perfect' }); }
      else if (t <= START.good[1]) { s.boost(BOOST.startGood, 'start', 1); this.emit({ type: 'startBoost', id: s.index, quality: 'good' }); }
      else if (t > START.tooEarly) { s.stallT = START.stall; this.emit({ type: 'startBoost', id: s.index, quality: 'early' }); }
    }
  }

  /** Gentle steering help: nudges towards the road when the player is about to leave it. */
  private help(s: Sled): void {
    s.helped = true; if (s.onRail || s.busy || !s.grounded) return;
    const r = s.route, a = s.p.s + s.speed * ASSIST.lookahead, hw = r.at(r.hw, a);
    const vy = Math.atan2(s.vx, s.vz), ry = r.at(r.yaw, a);
    const e = wrapPi(vy - ry);                      // + = road turns right of us
    const dAhead = s.p.d - Math.sin(e) * s.speed * ASSIST.lookahead * 0.5;
    const out = clamp((Math.abs(dAhead) - hw * 0.55) / (hw * 0.45), 0, 1) * Math.sign(dAhead);
    if (s.driftDir) { s.ctl.steer = clamp(s.ctl.steer - out * ASSIST.wall * 0.8, -1, 1); return; }
    s.ctl.steer = clamp(s.ctl.steer + clamp(e * 1.1, -1, 1) * ASSIST.centre - out * ASSIST.wall, -1, 1);
  }

  private contacts(): void {
    const a = this.sleds;
    for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
      const p = a[i], q = a[j];
      if (p.rescueT > 0 || q.rescueT > 0) continue;
      const dx = q.x - p.x, dz = q.z - p.z; if (dx > 4 || dx < -4 || dz > 4 || dz < -4 || Math.abs(q.y - p.y) > 1.3) continue;
      const yaw = p.route.at(p.route.yaw, p.p.s), fx = Math.sin(yaw), fz = Math.cos(yaw);
      const al = dx * fx + dz * fz, la = dx * -fz + dz * fx;       // q relative to p: ahead, right
      const [pwid, plen] = BUMP.size[p.sledId], [qwid, qlen] = BUMP.size[q.sledId];
      // how far each one reaches sideways and forwards at the angle it stands to the road right now
      const ps = Math.abs(Math.sin(p.yaw - yaw)), qs = Math.abs(Math.sin(q.yaw - yaw)), pc = Math.sqrt(1 - ps * ps), qc = Math.sqrt(1 - qs * qs);
      const pw = pwid * pc + plen * ps * 0.8 + qwid * qc + qlen * qs * 0.8 + BUMP.gap - Math.abs(la), pl = plen * pc + pwid * ps + qlen * qc + qwid * qs - Math.abs(al);
      if (pl <= 0 || pw <= 0) continue;
      const wa = p.stats.weight, wb = q.stats.weight, sum = wa + wb;
      if (pw < pl) {
        const sg = la >= 0 ? 1 : -1, rx = -fz * sg, rz = fx * sg;
        p.x -= rx * pw * wb / sum; p.z -= rz * pw * wb / sum; q.x += rx * pw * wa / sum; q.z += rz * pw * wa / sum;
        const rel = (p.vx - q.vx) * rx + (p.vz - q.vz) * rz;       // closing speed
        if (rel > 0) { const imp = rel * (1 + BUMP.bounce); p.vx -= rx * imp * wb / sum; p.vz -= rz * imp * wb / sum; q.vx += rx * imp * wa / sum; q.vz += rz * imp * wa / sum; }
        if (p.bumpCd <= 0 && q.bumpCd <= 0) {
          const sp = p.steer * sg, sq = -q.steer * sg; let slam = 0;
          if (sp > BUMP.slamSteer && sp >= sq) slam = 1; else if (sq > BUMP.slamSteer) slam = -1;
          if (slam) {
            const x = slam > 0 ? p : q, y = slam > 0 ? q : p, k = BUMP.slamPush * Math.sqrt(x.stats.weight / y.stats.weight), dir = slam > 0 ? 1 : -1;
            if (y.protectT <= 0) { y.vx += rx * dir * k; y.vz += rz * dir * k; if (x.stats.weight >= y.stats.weight * 0.95 && !y.busy) y.wobble(BUMP.wobble, 0.97); this.blame(y.index, x.index); }
            x.vx -= rx * dir * k * 0.25; x.vz -= rz * dir * k * 0.25;
          }
          if (slam || rel > 1) { p.bumpCd = q.bumpCd = BUMP.cooldown; this.emit({ type: 'bump', a: p.index, b: q.index, slam, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 + 0.5, z: (p.z + q.z) / 2 }); }
        }
      } else {
        const sg = al >= 0 ? 1 : -1, f = p, b = q;
        f.x -= fx * sg * pl * 0.5 * wb / sum; f.z -= fz * sg * pl * 0.5 * wb / sum; b.x += fx * sg * pl * 0.5 * wa / sum; b.z += fz * sg * pl * 0.5 * wa / sum;
        const rel = ((p.vx - q.vx) * fx + (p.vz - q.vz) * fz) * sg;
        if (rel > 0) { const imp = rel * 0.8; p.vx -= fx * sg * imp * wb / sum; p.vz -= fz * sg * imp * wb / sum; q.vx += fx * sg * imp * wa / sum; q.vz += fz * sg * imp * wa / sum; }
        // slide off sideways so nobody stays stuck behind a slower sled
        const s2 = (la >= 0 ? 1 : -1) * 0.9 * this.dt * 6; p.vx += fz * s2; p.vz -= fx * s2; q.vx -= fz * s2; q.vz += fx * s2;
        if (rel > 2.5 && p.bumpCd <= 0) { p.bumpCd = q.bumpCd = BUMP.cooldown; this.emit({ type: 'bump', a: p.index, b: q.index, slam: 0, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 + 0.4, z: (p.z + q.z) / 2 }); }
      }
    }
  }

  private slipstream(dt: number): void {
    for (const a of this.sleds) {
      let on = false;
      if (a.speed > 20 && a.grounded && !a.busy) for (const b of this.sleds) {
        if (b === a || b.route !== a.route || b.speed < 14) continue;
        const ds = b.p.s - a.p.s; if (ds < SLIP.minDist || ds > SLIP.maxDist) continue;
        if (Math.abs(b.p.d - a.p.d) < SLIP.halfWidth) { on = true; break; }
      }
      a.slipOn = on && a.slipT > 0.12;
      if (on) { a.slipT += dt / SLIP.charge; if (a.slipT >= 1) { a.slipT = -1.4; a.boost(BOOST.slipstream, 'slipstream'); this.emit({ type: 'slipstream', id: a.index }); } }
      else a.slipT = a.slipT < 0 ? Math.min(0, a.slipT + dt) : Math.max(0, a.slipT - dt * 2.5);
    }
  }

  private pickups(dt: number): void {
    for (const c of this.crates) {
      if (c.respawn > 0) { c.respawn -= dt; continue; }
      for (const s of this.sleds) {
        if (s.route !== c.route || s.finished || s.rescueT > 0) continue;
        const ds = s.p.s - c.s; if (ds > 2.5 || ds < -2.5) continue;
        if (Math.abs(s.p.d - c.d) < ITEM.crateRadius && ds * ds < 2.6 && s.y - c.y < 3) {
          c.respawn = ITEM.crateRespawn; this.emit({ type: 'crate', id: s.index, index: c.index, x: c.x, y: c.y + 1, z: c.z });
          if (!s.item && s.itemRoulette <= 0) s.itemRoulette = ITEM.rouletteTime;
          break;
        }
      }
    }
    for (const s of this.sleds) if (s.itemRoulette > 0) { s.itemRoulette -= dt; if (s.itemRoulette <= 0) { s.itemRoulette = 0; s.item = this.items.roll(s); s.itemUses = 0; this.emit({ type: 'itemReady', id: s.index, item: s.item }); } }
  }

  private standings(): void {
    const o = this.order;
    // side by side the place does not flicker: whoever is behind has to be a good metre in front to take it (on the last metres every centimetre counts)
    for (let i = 1; i < o.length; i++) for (let j = i; j > 0; j--) {
      const a = o[j - 1], b = o[j], by = a.finished || b.finished ? (a.finished && b.finished ? a.finishTime - b.finishTime : b.finished ? 1 : -1) : b.progress - a.progress - (this.time > 2 && a.progress < this.track.def.finish - 40 ? PLACE_LEAD : 0);
      if (by > 0) { o[j - 1] = b; o[j] = a; } else break;
    }
    for (let i = 0; i < o.length; i++) {
      const s = o[i], old = s.place; s.place = i + 1;
      if (this.time > 2 && old > i + 1 && !s.finished && i + 1 < o.length) { const p = o[i + 1]; if (Math.abs(p.progress - s.progress) < 9 && !p.finished) this.emit({ type: 'overtake', id: s.index, other: p.index, place: i + 1 }); }
    }
    this.leader = o.find(s => !s.finished) ?? o[0];
  }

  private checkFinish(): void {
    for (const s of this.sleds) if (!s.finished && s.route === this.track.main && s.p.s >= this.track.finish) {
      const over = (s.p.s - this.track.finish) / Math.max(5, s.speed);
      s.finished = true; s.finishTime = this.time - over; this.finishedCount++; s.item = null; s.itemRoulette = 0; s.shieldT = 0; s.buried = 0; s.boosterT = 0;
      this.standings(); this.emit({ type: 'finish', id: s.index, place: s.place, time: s.finishTime });
    }
    if (!this.over && this.finishedCount >= this.sleds.length) { this.over = true; this.emit({ type: 'raceEnd' }); }
  }

  private checkSection(): void {
    const s = this.player ?? this.leader, q = this.track.sectionAt(s.progress);
    if (q.id !== this.section) { this.section = q.id; this.emit({ type: 'section', section: q.id }); }
    if (!this.final && s.progress > this.track.finish - 1050) { this.final = true; this.emit({ type: 'final' }); }
  }

  /** After the player finished: simulate the rest quickly so that everybody has a time. */
  fastForward(maxSeconds = 90): void { const n = maxSeconds * SIM.hz; for (let i = 0; i < n && !this.over; i++) { this.step(); this.events.length = 0; } }
}
export { ITEMS };

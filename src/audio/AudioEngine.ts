// The whole sound system, on plain Web Audio.
//
//   one-shots ─ channel pool ─┐
//   loops, sleds ─────────────┼─ world ─┬───────────── sfx volume ─┐
//                             │         └─ reverb ─────┘           ├─ master ─ limiter ─ soft clip ─ out
//   menu sounds ──────────────┼─ ui ────── sfx volume ─────────────┤
//   capybara voices ──────────┴─ voice ─── voice volume ───────────┤
//   music stems ─ stem gains ─ pause filter ─ duck ─ music volume ─┘
//
// Rules: never throws, never logs, silent no-op without an AudioContext, and no allocations in per-frame calls.
import { CAPYS, type CapyId, type SledId } from '../shared/roster';
import { BANKS, MUSIC, type BankId } from './bank.gen';
import {
  LOOPS, SFX,
  type LoopName, type MusicId, type SfxDef, type SfxName, type Space, type StemName, type StingerName, type Surface, type TrackMusic, type VoiceMood,
} from './sounds';

export type { LoopName, MusicId, SfxName, Space, StingerName, Surface, TrackMusic, VoiceMood } from './sounds';
export { SFX, LOOPS, VOICE_MOODS } from './sounds';

/** Overlap at both ends of every loop file, seconds (tools/audio/make_sfx.py). */
const LOOP_PAD = 0.05;

export interface PlayOpts { volume?: number; rate?: number; pan?: number; delay?: number }
export interface PlayAtOpts { volume?: number; rate?: number; refDistance?: number; vx?: number; vy?: number; vz?: number; delay?: number }

export interface LoopHandle {
  /** Makes the loop positional. Velocity (optional) bends the pitch as it flies past. */
  set(x: number, y: number, z: number, vx?: number, vy?: number, vz?: number): void;
  volume: number;
  rate: number;
  /** Low-pass cutoff in Hz, 20000 = open. */
  filter: number;
  stop(fade?: number): void;
  readonly stopped: boolean;
}

export interface SledState {
  x: number; y: number; z: number;
  /** 0 = standing still, 1 = normal top speed, above 1 while boosting. */
  speed01: number;
  surface: Surface;
  grounded: boolean;
  /** -1..1, sign = side. */
  drift: number;
  /** 0..3. The level-up chime plays by itself when this rises. */
  driftLevel: number;
  /** 0..3 without steps: how far the drift is charged (only known for the player) */
  driftCharge?: number;
  /** 0..1, feet dug into the snow */
  brake?: number;
  /** 0..1, dragging along a wall */
  scrape?: number;
  /** 0..1 */
  boost: number;
  /** On the lift cable. */
  grind: boolean;
  /** 0..1, rocket boosters burning. */
  boosters: number;
  vx?: number; vy?: number; vz?: number;
}

const SPEED_OF_SOUND = 343;
const POS_CHANNELS = 22;
const FLAT_CHANNELS = 14;
/** Rivals beyond the nearest few keep silent: nobody can tell eight sleds apart. */
const MAX_RIVAL_SLEDS = 4;
const HZ_OPEN = 20000;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const finite = (v: number | undefined, or: number) => (v !== undefined && Number.isFinite(v) ? v : or);

type AnyCtx = AudioContext;
type AnyWin = Window & typeof globalThis & { webkitAudioContext?: typeof AudioContext };

/** One reusable voice. Only the buffer source is new for every sound, as Web Audio demands. */
class Channel {
  src: AudioBufferSourceNode | null = null;
  gain: GainNode;
  lp: BiquadFilterNode;
  pan: PannerNode | null = null;
  stereo: StereoPannerNode | null = null;
  out: AudioNode;
  name: string = '';
  score = 0;
  until = 0;
  dest: AudioNode | null = null;
  private readonly ended = (e: Event) => { if (e.target === this.src) { this.src = null; this.name = ''; } };

  constructor(ctx: AnyCtx, positional: boolean) {
    this.gain = ctx.createGain();
    this.lp = ctx.createBiquadFilter();
    this.lp.type = 'lowpass'; this.lp.frequency.value = HZ_OPEN; this.lp.Q.value = 0.3;
    this.gain.connect(this.lp);
    if (positional) {
      this.pan = makePanner(ctx);
      this.out = this.pan;
    } else {
      this.stereo = ctx.createStereoPanner();
      this.out = this.stereo;
    }
    this.lp.connect(this.out);
  }

  route(dest: AudioNode) {
    if (this.dest === dest) return;
    if (this.dest) this.out.disconnect(this.dest);
    this.out.connect(dest); this.dest = dest;
  }

  start(ctx: AnyCtx, buf: AudioBuffer, gain: number, rate: number, delay: number) {
    let t = ctx.currentTime + delay;
    const g = this.gain.gain;
    g.cancelScheduledValues(0);
    if (this.src) {
      // Stolen: a very short fade avoids a click.
      const now = ctx.currentTime;
      g.setTargetAtTime(0, now, 0.003);
      try { this.src.stop(now + 0.014); } catch { /* already stopped */ }
      t = Math.max(t, now + 0.015);
    }
    g.setValueAtTime(gain, t);
    const s = ctx.createBufferSource();
    s.buffer = buf; s.playbackRate.value = rate;
    s.connect(this.gain);
    s.onended = this.ended;
    s.start(t);
    this.src = s;
    this.until = t + buf.duration / rate;
  }

  halt() { try { this.src?.stop(); } catch { /* fine */ } this.src = null; this.name = ''; }
}

function makePanner(ctx: AnyCtx): PannerNode {
  const p = ctx.createPanner();
  p.panningModel = 'equalpower'; p.distanceModel = 'inverse';
  p.refDistance = 10; p.rolloffFactor = 1; p.maxDistance = 5000;
  return p;
}
function placeNode(p: PannerNode, x: number, y: number, z: number) {
  if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; }
  else p.setPosition(x, y, z);
}

/** The second take of a loop runs a little slower than the first: a few seconds of sound then need minutes to come round to the same mix. */
const TWIN = { rate: 0.87, a: 0.8, b: 0.6 };
/** A looping source with its own gain, pitch and filter, started and stopped by need. */
class Layer {
  private src: AudioBufferSourceNode | null = null; private two: AudioBufferSourceNode | null = null; private ga: GainNode | null = null; private gb: GainNode | null = null;
  private g: GainNode;
  private lp: BiquadFilterNode;
  private vol = 0; private rt = 1; private hz = HZ_OPEN;
  private quietSince = 0;

  constructor(private e: AudioEngine, private ctx: AnyCtx, public name: LoopName | null, dest: AudioNode, twin = false) {
    this.g = ctx.createGain(); this.g.gain.value = 0;
    if (twin) { this.ga = ctx.createGain(); this.gb = ctx.createGain(); this.ga.gain.value = TWIN.a; this.gb.gain.value = TWIN.b; this.ga.connect(this.g); this.gb.connect(this.g); }
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = HZ_OPEN; this.lp.Q.value = 0.4;
    this.g.connect(this.lp); this.lp.connect(dest);
  }

  get level() { return this.vol; }

  /** Switch to another loop. Only call when silent. */
  use(name: LoopName) { if (this.name !== name) { this.kill(); this.name = name; } }

  set(vol: number, rate = 1, hz = HZ_OPEN, tau = 0.04) {
    const now = this.ctx.currentTime;
    if (!(vol > 0.003)) vol = 0;
    if (vol === 0 && !this.src) { this.vol = 0; return; }
    if (vol > 0 && !this.src) {
      const buf = this.name ? this.e._loopBuffer(this.name) : null;
      if (!buf) return;
      // The files carry 50 ms of overlap on both sides, so the codec's edges never reach the loop point.
      const len = Math.max(0.1, buf.duration - 2 * LOOP_PAD), at = Math.random();
      const run = (r: number, to: AudioNode, from: number): AudioBufferSourceNode => {
        const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = r; s.loopStart = LOOP_PAD; s.loopEnd = LOOP_PAD + len; s.connect(to); s.start(now, LOOP_PAD + (from % 1) * len); return s;
      };
      // A random start keeps eight sleds on the same snow from sounding like one.
      const s = run(rate, this.ga ?? this.g, at); if (this.gb) this.two = run(rate * TWIN.rate, this.gb, at + 0.43);
      this.src = s; this.rt = rate; this.vol = 0; this.g.gain.cancelScheduledValues(0); this.g.gain.setValueAtTime(0, now);
      this.hz = hz; this.lp.frequency.cancelScheduledValues(0); this.lp.frequency.setValueAtTime(hz, now);
    }
    const gain = vol * LOOPS[this.name!].gain;
    if (Math.abs(vol - this.vol) > 0.008 || (vol === 0 && this.vol !== 0)) { this.vol = vol; this.g.gain.setTargetAtTime(gain, now, tau); }
    if (vol > 0) {
      this.quietSince = 0;
      if (Math.abs(rate - this.rt) > 0.006) { this.rt = rate; this.src!.playbackRate.setTargetAtTime(rate, now, tau); this.two?.playbackRate.setTargetAtTime(rate * TWIN.rate, now, tau); }
      if (Math.abs(hz - this.hz) > this.hz * 0.03) { this.hz = hz; this.lp.frequency.setTargetAtTime(clamp(hz, 60, HZ_OPEN), now, tau); }
    } else if (this.quietSince === 0) this.quietSince = now;
    else if (now - this.quietSince > 0.6) this.kill();
  }

  kill() {
    if (!this.src) return;
    const now = this.ctx.currentTime;
    this.g.gain.setTargetAtTime(0, now, 0.02);
    try { this.src.stop(now + 0.12); this.two?.stop(now + 0.12); } catch { /* fine */ }
    this.src = this.two = null; this.vol = 0; this.quietSince = 0;
  }

  dispose() {
    this.kill();
    const g = this.g, lp = this.lp, { ga, gb } = this;
    setTimeout(() => { try { ga?.disconnect(); gb?.disconnect(); g.disconnect(); lp.disconnect(); } catch { /* fine */ } }, 250);
  }
}

/** Handle for free loops: rockets, steam, the avalanche, ambience. */
class LoopVoice implements LoopHandle {
  stopped = false;
  private layer: Layer | null = null;
  private pan: PannerNode | null = null;
  private _v = 1; private _r = 1; private _f = HZ_OPEN;
  private dop = 1; private air = HZ_OPEN; private near = 1;
  private x = 0; private y = 0; private z = 0; private placed = false;

  constructor(private e: AudioEngine, private name: LoopName) { this.apply(0.05); }

  private apply(tau = 0.04) {
    if (this.stopped) return;
    const ctx = this.e._ctx, dest = this.e._bed;
    if (!ctx || !dest) return;
    if (!this.layer) {
      if (this.placed) {
        const def = LOOPS[this.name];
        this.pan = makePanner(ctx); this.pan.refDistance = def.ref; this.pan.rolloffFactor = def.roll;
        this.pan.connect(dest);
      }
      this.layer = new Layer(this.e, ctx, this.name, this.pan ?? dest);
    }
    if (this.pan) placeNode(this.pan, this.x, this.y, this.z);
    this.layer.set(this._v * this.near, this._r * this.dop, Math.min(this._f, this.air), tau);
  }

  set(x: number, y: number, z: number, vx = 0, vy = 0, vz = 0) {
    if (this.stopped) return;
    if (!this.placed) {
      this.placed = true;
      // It began as a centred loop: rebuild it with a panner.
      if (this.layer) { this.layer.dispose(); this.layer = null; }
    }
    this.x = finite(x, 0); this.y = finite(y, 0); this.z = finite(z, 0);
    const dist = this.e._distance(this.x, this.y, this.z);
    this.near = dist > LOOPS[this.name].far ? 0 : 1;
    this.air = this.e._airHz(dist);
    this.dop = this.e._doppler(this.x, this.y, this.z, vx, vy, vz);
    this.apply();
  }
  get volume() { return this._v; }
  set volume(v: number) { this._v = clamp(finite(v, 0), 0, 4); this.apply(); }
  get rate() { return this._r; }
  set rate(v: number) { this._r = clamp(finite(v, 1), 0.1, 4); this.apply(); }
  get filter() { return this._f; }
  set filter(v: number) { this._f = clamp(finite(v, HZ_OPEN), 60, HZ_OPEN); this.apply(); }

  stop(fade = 0.2) {
    if (this.stopped) return;
    this.stopped = true;
    this.e._dropLoop(this);
    const layer = this.layer, pan = this.pan;
    this.layer = null; this.pan = null;
    if (!layer) return;
    layer.set(0, this._r, this._f, Math.max(0.01, fade / 4));
    setTimeout(() => { layer.dispose(); setTimeout(() => { try { pan?.disconnect(); } catch { /* fine */ } }, 260); }, fade * 1000 + 30);
  }
}

const SURFACE_TONE: Record<Surface, { v: number; r0: number; r1: number; hz0: number; hz1: number }> = {
  // r0/r1 = pitch at rest and at top speed, hz0/hz1 = brightness at rest and at top speed
  snow: { v: 1, r0: 0.72, r1: 1.12, hz0: 900, hz1: 11000 },
  powder: { v: 1, r0: 0.75, r1: 1.05, hz0: 700, hz1: 7500 },
  ice: { v: 1, r0: 0.78, r1: 1.22, hz0: 1800, hz1: 16000 },
  rock: { v: 1, r0: 0.7, r1: 1.15, hz0: 1500, hz1: 12000 },
  wood: { v: 1, r0: 0.6, r1: 1.3, hz0: 1500, hz1: 10000 },
  rail: { v: 1, r0: 0.7, r1: 1.2, hz0: 1800, hz1: 14000 },
};
const SLED_LOOP: Record<SledId, LoopName> = {
  classic: 'sledClassic', bob: 'sledBob', ring: 'sledRing', skeleton: 'sledSkeleton', log: 'sledLog', tub: 'sledTub',
};
/** Heavier sleds sound lower on every surface. */
const SLED_PITCH: Record<SledId, number> = { classic: 1, bob: 0.95, ring: 1.08, skeleton: 1.12, log: 0.84, tub: 0.9 };

/** All sounds of one sled. Create one per racer and call update() every frame. */
export class SledSound {
  /** Distance rank, filled in by the engine. */
  _dist = 0; _audible = true;
  private ready = false; private dead = false;
  private out: GainNode | null = null;
  private lp: BiquadFilterNode | null = null;
  private pan: PannerNode | null = null;
  private a!: Layer; private b!: Layer; private body!: Layer; private skid!: Layer; private stopper!: Layer; private charge!: Layer;
  private jet!: Layer; private rockets!: Layer; private wind: Layer | null = null;
  private cur: Surface | 'grind' | null = null;
  private onA = true; private mix = 1; private last = 0; private lvl = 0; private rub = 0;

  constructor(private e: AudioEngine, readonly isPlayer: boolean, private sledId: SledId) {}

  private build(ctx: AnyCtx, dest: AudioNode) {
    this.out = ctx.createGain();
    if (!this.isPlayer) {
      this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = 0.3; this.lp.frequency.value = 9000;
      this.pan = makePanner(ctx); this.pan.refDistance = 6; this.pan.rolloffFactor = 1.3;
      this.out.connect(this.lp); this.lp.connect(this.pan); this.pan.connect(dest);
      this.out.gain.value = 0.75;
    } else { this.out.connect(dest); this.out.gain.value = 1; }
    const o = this.out;
    const mk = (n: LoopName | null, twin = false) => new Layer(this.e, ctx, n, o, twin && this.isPlayer);   // only what you hear all the time
    this.a = mk(null, true); this.b = mk(null, true);
    this.body = mk(SLED_LOOP[this.sledId] ?? 'sledClassic', true);
    this.skid = mk('drift', true); this.stopper = mk('brake'); this.charge = mk('charge'); this.jet = mk('boost'); this.rockets = mk('boosters');
    if (this.isPlayer) this.wind = mk('wind', true);
    this.ready = true;
    this.last = ctx.currentTime;
  }

  update(s: SledState) {
    if (this.dead) return;
    const ctx = this.e._ctx, dest = this.e._bed;
    if (!ctx || !dest || ctx.state !== 'running') return;
    if (!this.ready) this.build(ctx, dest);
    const now = ctx.currentTime, dt = clamp(now - this.last, 0, 0.1);
    this.last = now;
    const v = clamp(finite(s.speed01, 0), 0, 2);
    const v1 = Math.min(v, 1.35);

    let dop = 1, on = 1;
    if (!this.isPlayer) {
      this._dist = this.e._distance(s.x, s.y, s.z);
      on = this._audible && this._dist < 70 ? 1 : 0;
      if (on) {
        dop = this.e._doppler(s.x, s.y, s.z, s.vx ?? 0, s.vy ?? 0, s.vz ?? 0);
        placeNode(this.pan!, s.x, s.y, s.z);
        this.lp!.frequency.value = this.e._airHz(this._dist);
      }
    }
    const pitch = (SLED_PITCH[this.sledId] ?? 1) * dop;

    // --- surface, crossfaded between two slots
    const want: Surface | 'grind' = s.grind ? 'grind' : s.surface;
    if (want !== this.cur) {
      this.cur = want; this.onA = !this.onA;
      (this.onA ? this.a : this.b).use(want);
      this.mix = 0;
    }
    this.mix = Math.min(1, this.mix + dt / 0.14);
    const tone = SURFACE_TONE[want === 'grind' ? 'rail' : want] ?? SURFACE_TONE.snow;
    const k = Math.min(1, v1 / 1.1);
    const roll = on * (s.grounded || s.grind ? 1 : 0) * tone.v * Math.min(1, v * 5) * (0.22 + 0.78 * Math.pow(k, 1.15));
    const rate = pitch * (tone.r0 + (tone.r1 - tone.r0) * v1);
    const hz = tone.hz0 * Math.pow(tone.hz1 / tone.hz0, k);
    const tau = s.grounded ? 0.03 : 0.025;
    const cur = this.onA ? this.a : this.b, old = this.onA ? this.b : this.a;
    cur.set(roll * Math.sin(this.mix * Math.PI / 2), rate, hz, tau);
    old.set(this.mix < 1 ? roll * Math.cos(this.mix * Math.PI / 2) : 0, rate, hz, tau);
    this.body.set(on * Math.min(1, v * 3) * (s.grounded ? 0.35 + 0.65 * k : 0.22), dop * (0.75 + 0.35 * v1), 1200 + 8000 * k);

    // --- drift: the skid gets sharper and the charge climbs with every level
    const dr = Math.abs(finite(s.drift, 0));
    const lv = s.driftLevel | 0;
    this.skid.set(on * (s.grounded ? Math.min(1, dr * 1.3) * (0.45 + 0.55 * k) : 0), pitch * (0.88 + 0.1 * lv + 0.12 * k), 3000 + 9000 * k);
    // feet in the snow, or a runner dragging along a wall: the same rasp, lower and duller at the wall
    const br = s.grounded ? clamp(finite(s.brake ?? 0, 0), 0, 1) * Math.min(1, v * 3) * (0.5 + 0.5 * k) : 0; this.rub += (clamp(finite(s.scrape ?? 0, 0), 0, 1) - this.rub) * Math.min(1, dt * 14);
    const rub = this.rub * 0.85, wall = rub > br ? 1 : 0;
    this.stopper.set(on * Math.max(br, rub), pitch * (0.72 + 0.42 * v1) * (1 - 0.24 * wall), (1800 + 5200 * k) * (1 - 0.35 * wall), 0.05);
    // the player hears the charge climb from the first moment of a drift, not only when a level is reached
    const ch = clamp(finite(s.driftCharge ?? lv, lv), 0, 3);
    this.charge.set(on * (dr > 0.05 && ch > 0.12 ? (ch < 1 ? 0.10 + 0.40 * ch : 0.35 + 0.2 * ch) : 0), 0.78 + ch * 0.21, HZ_OPEN, 0.06);
    if (lv > this.lvl && lv >= 1 && dr > 0.02) {
      const n: SfxName = lv >= 3 ? 'driftLevel3' : lv === 2 ? 'driftLevel2' : 'driftLevel1';
      if (this.isPlayer) this.e.play(n); else if (on && this._dist < 25) this.e._playAtRaw(n, s.x, s.y, s.z, 0.35);
    }
    this.lvl = lv;

    this.jet.set(on * clamp(finite(s.boost, 0), 0, 1), dop * (0.9 + 0.2 * v1), HZ_OPEN, 0.05);
    this.rockets.set(on * clamp(finite(s.boosters, 0), 0, 1), dop * (0.95 + 0.08 * v1), HZ_OPEN, 0.05);

    if (this.wind) {
      const w = Math.pow(Math.min(1, v / 1.5), 1.7) * (s.grounded ? 0.85 : 1.15);
      this.wind.set(w, 0.8 + 0.42 * v1, 700 + 7500 * Math.min(1, v / 1.4) ** 1.6, 0.09);
    }
  }

  /** The player picked another sled, or the view was reused. */
  setSled(id: SledId) { this.sledId = id; if (this.ready) this.body.use(SLED_LOOP[id] ?? 'sledClassic'); }

  silence() {
    if (!this.ready) return;
    this.a.kill(); this.b.kill(); this.body.kill(); this.skid.kill(); this.stopper.kill(); this.charge.kill(); this.jet.kill(); this.rockets.kill(); this.wind?.kill();
  }

  dispose() {
    if (this.dead) return;
    this.dead = true; this.e._dropSled(this);
    if (!this.ready) return;
    for (const l of [this.a, this.b, this.body, this.skid, this.stopper, this.charge, this.jet, this.rockets, this.wind]) l?.dispose();
    const { out, lp, pan } = this;
    setTimeout(() => { try { out?.disconnect(); lp?.disconnect(); pan?.disconnect(); } catch { /* fine */ } }, 300);
  }
}

export interface MusicOpts { fade?: number; volume?: number; /** Restart even if this track already plays. */ restart?: boolean }

interface Playing {
  id: MusicId; out: GainNode; srcs: AudioBufferSourceNode[]; stems: Partial<Record<StemName, GainNode>>;
  startAt: number; pos: number; rate: number;
}

/** Music with stems that all run in lockstep; only their volumes change. */
export class MusicPlayer {
  private cur: Playing | null = null;
  private wanted: MusicId | null = null;
  private wantOpts: MusicOpts = {};
  private first = false; private final = false; private aval = 0; private ice = 0; private village = 0;
  private sting: AudioBufferSourceNode | null = null;
  private stingGain: GainNode | null = null;

  constructor(private e: AudioEngine) {}

  get playing(): MusicId | null { return this.wanted; }

  play(track: MusicId, opts: MusicOpts = {}) {
    if (this.wanted === track && !opts.restart) return;
    this.wanted = track; this.wantOpts = opts;
    if (track === 'peak' || track === 'aurora' || track === 'smoking') { this.first = this.final = false; this.aval = this.ice = this.village = 0; }
    this.kick();
  }

  /** Starts the wanted track once its files are there. */
  _kick() { this.kick(); }
  private kick() {
    const ctx = this.e._ctx, dest = this.e._musicIn, id = this.wanted;
    if (!ctx || !dest || !id || (this.cur?.id === id && !this.wantOpts.restart)) return;
    const stems = this.e._stems(id);
    if (!stems) { void this.e._loadMusic(id).then(ok => { if (ok && this.wanted === id && this.cur?.id !== id) this.kick(); }); return; }
    const fade = finite(this.wantOpts.fade, this.cur ? 0.6 : 0.02);
    this.fadeOut(fade);
    this.wantOpts = { ...this.wantOpts, restart: false };
    const out = ctx.createGain();
    const t = ctx.currentTime + 0.03;
    out.gain.setValueAtTime(0, ctx.currentTime);
    out.gain.linearRampToValueAtTime(finite(this.wantOpts.volume, 1), t + Math.max(0.01, fade));
    out.connect(dest);
    const p: Playing = { id, out, srcs: [], stems: {}, startAt: t, pos: 0, rate: 1 };
    for (const name of Object.keys(stems) as StemName[]) {
      const s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = stems[name]!; s.loop = true;
      // Same loop point for every stem, whatever padding the decoder left.
      s.loopStart = 0; s.loopEnd = Math.min(s.buffer.duration, MUSIC[id]?.seconds || s.buffer.duration);
      g.gain.value = this.level(name);
      s.connect(g); g.connect(out);
      s.start(t);
      p.srcs.push(s); p.stems[name] = g;
    }
    this.cur = p;
  }

  private level(n: StemName): number {
    const deep = Math.max(0, this.ice - 0.5) * 2;   // inside a cave drums and tune step back behind the ice layer
    switch (n) {
      case 'base': return 1 - 0.5 * deep;
      case 'ice': return this.ice * (1 - 0.6 * this.aval);
      case 'village': return this.village * (1 - 0.6 * this.aval);
      case 'lead': return this.final ? 1 : (1 - 0.25 * this.aval) * (1 - 0.45 * deep);
      case 'intense': return this.final ? 1 : this.first ? 0.72 * (1 - 0.6 * deep) : 0;
      case 'avalanche': return this.aval;
      default: return 1;
    }
  }

  private fadeOut(fade: number) {
    const ctx = this.e._ctx, p = this.cur;
    this.cur = null;
    if (!ctx || !p) return;
    const now = ctx.currentTime;
    p.out.gain.cancelScheduledValues(0);
    p.out.gain.setTargetAtTime(0, now, Math.max(0.005, fade / 4));
    for (const s of p.srcs) { try { s.stop(now + fade + 0.05); } catch { /* fine */ } }
    p.srcs[0]?.addEventListener('ended', () => { try { p.out.disconnect(); } catch { /* fine */ } });
  }

  stop(fade = 0.8) { this.wanted = null; this.fadeOut(fade); }

  /** Position inside the loop in seconds of music, for beat-synced visuals. */
  get beat(): number {
    const p = this.cur, ctx = this.e._ctx;
    if (!p || !ctx) return 0;
    const m = MUSIC[p.id];
    return ((p.pos + Math.max(0, ctx.currentTime - p.startAt) * p.rate) * (m?.bpm ?? 120)) / 60;
  }

  /** `ice` 0.5 = out on the glacier, 1 = inside an ice cave; `village` 0..1 = among the houses. */
  setState(s: { first: boolean; final: boolean; avalanche: number; ice?: number; village?: number }) {
    const av = clamp(finite(s.avalanche, 0), 0, 1);
    const q = Math.round(av * 20) / 20, ice = Math.round(clamp(finite(s.ice ?? 0, 0), 0, 1) * 10) / 10, village = Math.round(clamp(finite(s.village ?? 0, 0), 0, 1) * 10) / 10;
    if (s.first === this.first && s.final === this.final && q === this.aval && ice === this.ice && village === this.village) return;
    const finalOn = s.final !== this.final;
    const barFade = s.first !== this.first || finalOn;
    this.first = s.first; this.final = s.final; this.aval = q; this.ice = ice; this.village = village;
    const ctx = this.e._ctx, p = this.cur;
    if (!ctx || !p) return;
    const m = MUSIC[p.id], now = ctx.currentTime;
    // New layers reach full level on the next bar line, so they sound arranged, not switched on.
    let tEnd = now + 0.8;
    if (barFade && m?.bpm) {
      const bar = (60 / m.bpm) * m.beats, pos = p.pos + Math.max(0, now - p.startAt) * p.rate;
      let left = (bar - (pos % bar)) / p.rate;
      if (left < 0.35) left += bar / p.rate;
      tEnd = now + left;
    }
    for (const n of Object.keys(p.stems) as StemName[]) {
      const g = p.stems[n]!.gain, v = this.level(n);
      g.cancelScheduledValues(0);
      g.setValueAtTime(g.value, now);
      if (n === 'avalanche') g.setTargetAtTime(v, now, 0.25);
      else if (n === 'ice' || n === 'village') g.setTargetAtTime(v, now, 0.4);
      else g.linearRampToValueAtTime(v, tEnd);
    }
    if (finalOn && m?.stems.intense) {
      // One semitone up: a touch faster and brighter, still in tune with itself.
      const to = s.final ? Math.pow(2, 1 / 12) : 1, len = 1.2;
      const pos = p.pos + Math.max(0, now - p.startAt) * p.rate;
      for (const src of p.srcs) {
        const r = src.playbackRate;
        r.cancelScheduledValues(0); r.setValueAtTime(p.rate, now); r.linearRampToValueAtTime(to, now + len);
      }
      p.pos = pos + (len * (p.rate + to)) / 2 - len * to; p.startAt = now; p.rate = to;
    }
  }

  /** Short pieces. A race track ends for win/finish/record; a menu or results loop only steps back and returns. */
  stinger(name: StingerName) {
    const ctx = this.e._ctx, dest = this.e._musicIn, buf = this.e._buffer('st_' + name);
    const calm = this.wanted === 'menu' || this.wanted === 'podium' || this.wanted === 'results';
    if (name !== 'countdown' && !calm) this.stop(0.35);
    if (!ctx || !dest || !buf) return;
    const now = ctx.currentTime;
    if (name !== 'countdown' && calm && this.cur) {
      const g = this.cur.out.gain, v = finite(this.wantOpts.volume, 1);
      g.cancelScheduledValues(0); g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(0.0001, now + 0.12);
      g.setValueAtTime(0.0001, now + buf.duration * 0.8); g.linearRampToValueAtTime(v, now + buf.duration + 1.2);
    }
    if (this.sting && this.stingGain) {
      this.stingGain.gain.setTargetAtTime(0, now, 0.05);
      try { this.sting.stop(now + 0.3); } catch { /* fine */ }
    }
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buf; s.connect(g); g.connect(dest); s.start(now + (name === 'countdown' ? 0 : 0.08));
    s.onended = () => { try { g.disconnect(); } catch { /* fine */ } };
    this.sting = s; this.stingGain = g;
  }
}

export class AudioEngine {
  readonly music: MusicPlayer;
  /** Internal, shared with the classes above. */
  _ctx: AnyCtx | null = null;
  _world: GainNode | null = null;
  /** Everything that sounds without a break: sleds, wind, the avalanche. Steps back for a moment when something important is heard. */
  _bed: GainNode | null = null;
  _musicIn: AudioNode | null = null;

  private uiBus: GainNode | null = null;
  private voiceBus: GainNode | null = null;
  private worldMute: GainNode | null = null;
  private sfxVol: GainNode | null = null;
  private uiVol: GainNode | null = null;
  private voiceVol: GainNode | null = null;
  private musicVol: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private pauseLp: BiquadFilterNode | null = null;
  private pauseGain: GainNode | null = null;
  private send: GainNode | null = null;
  private conv: ConvolverNode | null = null;
  private convOut: GainNode | null = null;

  private vol = { music: 0.8, sfx: 0.9, voice: 0.9 };
  private bufs = new Map<string, AudioBuffer[]>();
  private raw = new Map<string, Promise<ArrayBuffer | null>>();
  private banks = new Map<BankId, Promise<boolean>>();
  private musicBufs = new Map<MusicId, Partial<Record<StemName, AudioBuffer>>>();
  private musicJobs = new Map<MusicId, Promise<boolean>>();
  /** Race music has two sets of tunes over the same band; races take turns. Which one is wanted, and which one lies decoded. */
  private tune: 'lead' | 'lead2' = 'lead2'; private tuneOf = new Map<MusicId, 'lead' | 'lead2'>();

  private posCh: Channel[] = [];
  private flatCh: Channel[] = [];
  private lastVar = new Map<string, number>();
  private lastAt = new Map<string, { t: number; score: number }>();
  private voiceAt = new Map<CapyId, number>();
  private sleds: SledSound[] = [];
  private loops = new Set<LoopVoice>();
  private rankTick = 0;

  private lx = 0; private ly = 0; private lz = 0;
  private lvx = 0; private lvy = 0; private lvz = 0;
  private space: Space = 'open';
  private paused = false;
  private duckUntil = 0; private duckAmt = 0;

  constructor(private base: string = import.meta.env?.BASE_URL ?? './') { this.music = new MusicPlayer(this); }

  // ---------------------------------------------------------------- start-up

  /** Call from the first tap. Safe to call again at any time. */
  async unlock(): Promise<void> {
    try {
      if (!this._ctx) this.build();
      const c = this._ctx;
      if (c && c.state !== 'running') await Promise.race([c.resume(), new Promise(r => setTimeout(r, 800))]);
      this.music._kick();
    } catch { /* stays silent */ }
  }

  get available(): boolean { return this._ctx?.state === 'running'; }

  private build() {
    if (typeof window === 'undefined') return;
    const AC = window.AudioContext ?? (window as AnyWin).webkitAudioContext;
    if (!AC) return;
    let c: AudioContext;
    try { c = new AC({ latencyHint: 'interactive', sampleRate: 48000 }); } catch { c = new AC(); }

    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -7; limiter.knee.value = 5; limiter.ratio.value = 14; limiter.attack.value = 0.002; limiter.release.value = 0.16;
    // Browsers add make-up gain to the compressor; take it out again.
    const trim = c.createGain(); trim.gain.value = 0.66;
    const clip = c.createWaveShaper(); clip.curve = softClip();
    limiter.connect(trim); trim.connect(clip); clip.connect(c.destination);
    const master = c.createGain(); master.connect(limiter);

    const g = (to: AudioNode, v = 1) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n; };
    // the noises of the race have a limiter of their own: an explosion presses the wind and the snow down, but it does not make the music pump
    const loud = c.createDynamicsCompressor(); loud.threshold.value = -12; loud.knee.value = 6; loud.ratio.value = 6; loud.attack.value = 0.003; loud.release.value = 0.18;
    const even = g(master, 0.57); loud.connect(even);
    this.sfxVol = c.createGain(); this.sfxVol.connect(loud); this.uiVol = g(master); this.voiceVol = g(master); this.musicVol = g(master);
    this.worldMute = g(this.sfxVol);
    this._world = g(this.worldMute); this._bed = g(this._world);
    this.uiBus = g(this.uiVol);
    this.voiceBus = g(this.voiceVol);

    this.duckGain = g(this.musicVol);
    this.pauseGain = g(this.duckGain);
    this.pauseLp = c.createBiquadFilter(); this.pauseLp.type = 'lowpass'; this.pauseLp.frequency.value = HZ_OPEN; this.pauseLp.Q.value = 0.3;
    this.pauseLp.connect(this.pauseGain);
    this._musicIn = this.pauseLp;

    this.send = g(master, 0); this.send.disconnect();
    this._world.connect(this.send); this.voiceVol.connect(this.send);     // voices echo in the caves as well
    this.conv = c.createConvolver();
    this.convOut = g(this.worldMute);
    this.send.connect(this.conv); this.conv.connect(this.convOut);

    this._ctx = c;
    for (let i = 0; i < POS_CHANNELS; i++) this.posCh.push(new Channel(c, true));
    for (let i = 0; i < FLAT_CHANNELS; i++) this.flatCh.push(new Channel(c, false));
    this.applyVolumes(0.01);
    this.setSpaceNow(this.space);

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void c.suspend().catch(() => {}); else void c.resume().catch(() => {});
    });
    // Some browsers stop audio after a call or another app; the next touch brings it back.
    window.addEventListener('pointerdown', () => { if (c.state !== 'running' && !document.hidden) void c.resume().catch(() => {}); }, { passive: true });
  }

  // ---------------------------------------------------------------- loading

  private url(f: string) { return `${this.base}audio/${f}`; }

  private fetchFile(f: string, onBytes?: (n: number) => void): Promise<ArrayBuffer | null> {
    let p = this.raw.get(f);
    if (!p) {
      p = (async () => {
        try {
          const r = await fetch(this.url(f));
          if (!r.ok) return null;
          if (!r.body || !onBytes) return await r.arrayBuffer();
          const rd = r.body.getReader(), parts: Uint8Array[] = [];
          let n = 0;
          for (;;) {
            const { done, value } = await rd.read();
            if (done) break;
            parts.push(value); n += value.length; onBytes(n);
          }
          const out = new Uint8Array(n);
          let o = 0;
          for (const q of parts) { out.set(q, o); o += q.length; }
          return out.buffer;
        } catch { return null; }
      })();
      this.raw.set(f, p);
      void p.then(b => { if (!b) this.raw.delete(f); });
    }
    return p;
  }

  private async decode(data: ArrayBuffer, rate = 0): Promise<AudioBuffer | null> {
    try {
      const OAC = typeof window === 'undefined' ? undefined : window.OfflineAudioContext;
      const c: BaseAudioContext | null = OAC ? new OAC(1, 1, rate || this._ctx?.sampleRate || 48000) : this._ctx;
      return c ? await c.decodeAudioData(data) : null;
    } catch { return null; }
  }

  private loadBank(id: BankId, onProgress?: (p: number) => void): Promise<boolean> {
    let p = this.banks.get(id);
    if (!p) {
      p = (async () => {
        const bank = BANKS[id];
        const data = await this.fetchFile(bank.file, n => onProgress?.(0.7 * Math.min(1, n / bank.bytes)));
        if (!data) return false;
        let next = 0, done = 0;
        const total = bank.clips.length;
        const work = async () => {
          while (next < total) {
            const [name, i, off, len] = bank.clips[next++];
            const buf = await this.decode(data.slice(off, off + len));
            if (buf) {
              let arr = this.bufs.get(name);
              if (!arr) this.bufs.set(name, (arr = []));
              arr[i] = buf;
            }
            onProgress?.(0.7 + (0.3 * ++done) / total);
          }
        };
        await Promise.all([work(), work(), work(), work()]);
        this.raw.delete(bank.file);
        this.setSpaceNow(this.space);
        return true;
      })();
      this.banks.set(id, p);
      void p.then(ok => { if (!ok) this.banks.delete(id); });
    } else void p.then(() => onProgress?.(1));
    return p;
  }

  /** Files stay cached compressed; only one race track is kept decoded, because an hour of PCM would eat the tablet's memory. */
  _loadMusic(id: MusicId, onProgress?: (p: number) => void): Promise<boolean> {
    const have = this.musicBufs.get(id), tune = MUSIC[id]?.stems.lead2 ? this.tune : 'lead';
    if (have && (!have.lead || this.tuneOf.get(id) === tune)) { onProgress?.(1); return Promise.resolve(true); }
    let job = this.musicJobs.get(id);
    if (!job) {
      job = (async () => {
        const m = MUSIC[id];
        if (!m) return false;
        // Only the tune of this race is decoded; the layers that are there already stay.
        const names = have ? [tune] : (Object.keys(m.stems) as StemName[]).filter(n => (n !== 'lead' && n !== 'lead2') || n === tune);
        const got = names.map(() => 0);
        let total = 0;
        for (const n of names) total += m.stems[n]!.bytes;
        const out: Partial<Record<StemName, AudioBuffer>> = {};
        const datas = await Promise.all(names.map((n, i) => this.fetchFile(m.stems[n]!.file, b => {
          got[i] = b; let sum = 0; for (const x of got) sum += x;
          onProgress?.(0.75 * Math.min(1, sum / total));
        })));
        if (m.stems.intense) this.dropMusic(id);
        for (let i = 0; i < names.length; i++) {
          const data = datas[i];
          if (!data) continue;
          // Quiet background layers are decoded at a lower rate: a third less memory, no audible loss.
          const buf = await this.decode(data.slice(0), names[i] === 'avalanche' || names[i] === 'ice' || names[i] === 'village' ? 32000 : 0);
          if (buf) out[names[i] === 'lead2' ? 'lead' : names[i]] = buf;
          onProgress?.(0.75 + (0.25 * (i + 1)) / names.length);
        }
        if (!Object.keys(out).length) return false;
        this.musicBufs.set(id, { ...have, ...out }); this.tuneOf.set(id, tune);
        return true;
      })();
      this.musicJobs.set(id, job);
      void job.then(() => this.musicJobs.delete(id));
    }
    return job;
  }

  private dropMusic(keep: MusicId) {
    for (const id of [...this.musicBufs.keys()]) if (id !== keep && MUSIC[id]?.stems.intense && this.music.playing !== id) this.musicBufs.delete(id);
  }

  /** 'menu' = menu sounds, voices and menu music. 'race' = everything heard on the mountain. A track id = its music. */
  async load(group: 'menu' | 'race' | TrackMusic, onProgress?: (p: number) => void): Promise<void> {
    try {
      if (typeof window === 'undefined') { onProgress?.(1); return; }
      if (group === 'menu') {
        let a = 0, b = 0;
        const rep = () => onProgress?.(0.5 * a + 0.5 * b);
        await Promise.all([this.loadBank('ui', p => { a = p; rep(); }), this._loadMusic('menu', p => { b = p; rep(); })]);
      } else if (group === 'race') {
        let a = 0, b = 0, c = 0;
        const rep = () => onProgress?.(0.1 * a + 0.75 * b + 0.15 * c);
        await Promise.all([
          this.loadBank('ui', p => { a = p; rep(); }), this.loadBank('race', p => { b = p; rep(); }),
          this._loadMusic('podium', p => { c = p; rep(); }), this._loadMusic('results'),
        ]);
      } else { this.tune = this.tune === 'lead' ? 'lead2' : 'lead'; await this._loadMusic(group, onProgress); }
      onProgress?.(1);
      this.music._kick();
    } catch { /* stays silent */ }
  }

  _buffer(name: string): AudioBuffer | null { return this.pick(name); }
  _loopBuffer(name: LoopName): AudioBuffer | null { return this.bufs.get('lp_' + name)?.[0] ?? null; }
  _stems(id: MusicId) { return this.musicBufs.get(id) ?? null; }

  /** Random variation, never the same one twice in a row. */
  private pick(name: string): AudioBuffer | null {
    const a = this.bufs.get(name);
    if (!a || !a.length) return null;
    if (a.length === 1) return a[0] ?? null;
    const last = this.lastVar.get(name) ?? -1;
    let i = (Math.random() * (last < 0 ? a.length : a.length - 1)) | 0;
    if (last >= 0 && i >= last) i++;
    if (!a[i]) i = 0;
    this.lastVar.set(name, i);
    return a[i] ?? null;
  }

  // ---------------------------------------------------------------- volume, listener, space

  setVolumes(v: { music: number; sfx: number; voice: number }): void {
    this.vol.music = clamp(finite(v.music, 0.8), 0, 1); this.vol.sfx = clamp(finite(v.sfx, 0.9), 0, 1); this.vol.voice = clamp(finite(v.voice, 0.9), 0, 1);
    this.applyVolumes(0.03);
  }
  private applyVolumes(tau: number) {
    const c = this._ctx;
    if (!c) return;
    // Squared-ish curve: the slider feels even to the ear.
    const f = (x: number) => Math.pow(x, 1.7);
    const set = (n: GainNode | null, x: number) => n?.gain.setTargetAtTime(x, c.currentTime, tau);
    set(this.musicVol, f(this.vol.music) * 0.85); set(this.sfxVol, f(this.vol.sfx)); set(this.uiVol, f(this.vol.sfx)); set(this.voiceVol, f(this.vol.voice));
  }

  /** Position, forward direction and velocity of the ears (normally the camera, or the player's sled). Once per frame. */
  setListener(px: number, py: number, pz: number, fx: number, fy: number, fz: number, vx = 0, vy = 0, vz = 0): void {
    if (!(Number.isFinite(px + py + pz + fx + fy + fz + vx + vy + vz))) return;
    this.lx = px; this.ly = py; this.lz = pz; this.lvx = vx; this.lvy = vy; this.lvz = vz;
    const c = this._ctx;
    if (!c) return;
    const L = c.listener;
    // Keep the ears level: an up vector parallel to the view direction would make panning jump.
    if (Math.abs(fx) + Math.abs(fz) < 1e-3) fz = 1;
    if (L.positionX) {
      L.positionX.value = px; L.positionY.value = py; L.positionZ.value = pz;
      L.forwardX.value = fx; L.forwardY.value = fy; L.forwardZ.value = fz;
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else { L.setPosition(px, py, pz); L.setOrientation(fx, fy, fz, 0, 1, 0); }
    if (++this.rankTick >= 8) { this.rankTick = 0; this.rankSleds(); }
  }

  private rankSleds() {
    const s = this.sleds;
    for (let i = 0; i < s.length; i++) {
      if (s[i].isPlayer) continue;
      let closer = 0;
      for (let j = 0; j < s.length; j++) if (j !== i && !s[j].isPlayer && s[j]._dist < s[i]._dist - (s[i]._audible ? 2 : 0)) closer++;
      s[i]._audible = closer < MAX_RIVAL_SLEDS;
    }
  }

  _distance(x: number, y: number, z: number): number {
    const dx = x - this.lx, dy = y - this.ly, dz = z - this.lz;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  /** Air and snow swallow high frequencies with distance. */
  _airHz(dist: number): number {
    const k = this.space === 'cave' || this.space === 'mine' ? 60 : this.space === 'forest' ? 70 : 110;
    return clamp(19000 / (1 + (dist / k) * (dist / k) * 2 + dist / 90), 500, 19000);
  }
  _doppler(x: number, y: number, z: number, vx: number, vy: number, vz: number): number {
    const dx = this.lx - x, dy = this.ly - y, dz = this.lz - z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 0.5) return 1;
    // Half strength up close, where direction flips quickly.
    const near = Math.min(1, d / 6) / d;
    const vs = clamp((vx * dx + vy * dy + vz * dz) * near, -160, 160);
    const vl = clamp((this.lvx * dx + this.lvy * dy + this.lvz * dz) * near, -160, 160);
    return clamp((SPEED_OF_SOUND - vl) / (SPEED_OF_SOUND - vs), 0.6, 1.7);
  }

  setSpace(s: Space): void { if (s !== this.space) this.setSpaceNow(s); }
  private setSpaceNow(s: Space) {
    this.space = s;
    const c = this._ctx;
    if (!c || !this.conv || !this.send) return;
    const buf = this.bufs.get('ir_' + s)?.[0];
    if (!buf) return;
    const wet = { open: 0.22, forest: 0.2, cave: 0.55, mine: 0.42 }[s];
    const g = this.send.gain, now = c.currentTime;
    if (this.conv.buffer === buf) { g.setTargetAtTime(wet, now, 0.1); return; }
    // Dip the reverb, swap the room, bring it back.
    g.setTargetAtTime(0, now, 0.03);
    setTimeout(() => {
      if (this.space !== s || !this.conv) return;
      try { this.conv.buffer = buf; } catch { return; }
      g.setTargetAtTime(wet, c.currentTime, 0.08);
    }, 130);
  }

  // ---------------------------------------------------------------- one-shots

  private grab(pool: Channel[], name: string, def: SfxDef, score: number, now: number): Channel | null {
    let free: Channel | null = null, same = 0, least: Channel | null = null, worst: Channel | null = null;
    for (let i = 0; i < pool.length; i++) {
      const ch = pool[i];
      if (!ch.src || ch.until < now) { if (!free) free = ch; continue; }
      if (ch.name === name) { same++; if (!least || ch.score < least.score - 0.01 || (ch.score < least.score + 0.01 && ch.until < least.until)) least = ch; }
      if (!worst || ch.score < worst.score) worst = ch;
    }
    // too many copies: the least important one makes room, and a far rival never cuts off a sound of the player
    if (same >= def.max) return least && least.score <= score + 0.01 ? least : null;
    if (free) return free;
    return worst && worst.score <= score ? worst : null;
  }

  /** The same sound again within a few hundredths of a second is dropped, unless the new one is clearly closer (a rival's landing never swallows the player's). */
  private tooSoon(name: string, gap: number, now: number, score: number): boolean {
    const last = this.lastAt.get(name);
    if (last && now - last.t < gap && now >= last.t && score < last.score + 0.4) return true;
    if (last) { last.t = now; last.score = score; } else this.lastAt.set(name, { t: now, score });
    return false;
  }

  private busOf(def: SfxDef): GainNode | null { return def.bus === 'ui' ? this.uiBus : def.bus === 'voice' ? this.voiceBus : this._world; }

  /** Menu sounds and anything that belongs to the player: no position. */
  play(name: SfxName, opts?: PlayOpts): void {
    const c = this._ctx, def = SFX[name] as SfxDef | undefined;
    if (!c || !def || c.state !== 'running') return;
    const now = c.currentTime;
    const vol = clamp(finite(opts?.volume, 1), 0, 4);
    if (this.tooSoon(name, def.gap, now, def.pri + vol)) return;
    const buf = this.pick(name), dest = this.busOf(def);
    if (!buf || !dest) return;
    const ch = this.grab(this.flatCh, name, def, def.pri + vol, now);
    if (!ch) return;
    ch.route(dest); ch.name = name; ch.score = def.pri + vol;
    ch.stereo!.pan.value = clamp(finite(opts?.pan, 0), -1, 1);
    ch.lp.frequency.value = HZ_OPEN;
    ch.start(c, buf, def.gain * vol, clamp(finite(opts?.rate, 1), 0.2, 4) * (1 + (Math.random() * 2 - 1) * def.jitter), Math.max(0, finite(opts?.delay, 0)));
    if (def.duck) this.duck(def.duck[0] * Math.min(1, vol), def.duck[1]);
  }

  playAt(name: SfxName, x: number, y: number, z: number, opts?: PlayAtOpts): void {
    const c = this._ctx;
    if (!c || c.state !== 'running') return;
    if (!Number.isFinite(x + y + z)) return;
    const vol = clamp(finite(opts?.volume, 1), 0, 4), delay = Math.max(0, finite(opts?.delay, 0));
    const rate = clamp(finite(opts?.rate, 1), 0.2, 4) * (opts?.vx !== undefined ? this._doppler(x, y, z, opts.vx, opts.vy ?? 0, opts.vz ?? 0) : 1);
    if (name === 'explosion') {
      // Far blasts are a different recording, arrive late, and the mountains answer.
      const dist = this._distance(x, y, z);
      if (dist > 130) this._playAtRaw('explosionFar', x, y, z, vol, rate, opts?.refDistance, delay + Math.min(1.2, dist / SPEED_OF_SOUND));
      else {
        this._playAtRaw('explosion', x, y, z, vol, rate, opts?.refDistance, delay);
        if (this.space === 'open' || this.space === 'forest') this._playAtRaw('explosionEcho', x, y, z, vol, 1, undefined, delay + 0.42 + Math.random() * 0.2);
      }
      return;
    }
    this._playAtRaw(name, x, y, z, vol, rate, opts?.refDistance, delay);
  }

  _playAtRaw(name: SfxName, x: number, y: number, z: number, vol: number, rate = 1, ref?: number, delay = 0): void {
    const c = this._ctx, def = SFX[name] as SfxDef | undefined;
    if (!c || !def) return;
    const dist = this._distance(x, y, z);
    if (dist > def.far) return;
    const now = c.currentTime;
    const r = finite(ref, def.ref), near = r / Math.max(r, dist);
    const score = def.pri * (0.35 + 0.65 * near) + vol * near;
    if (this.tooSoon(name, def.gap, now, score)) return;
    const buf = this.pick(name), dest = this.busOf(def);
    if (!buf || !dest) return;
    const ch = this.grab(this.posCh, name, def, score, now);
    if (!ch) return;
    ch.route(dest); ch.name = name; ch.score = score;
    ch.pan!.refDistance = r;
    placeNode(ch.pan!, x, y, z);
    ch.lp.frequency.value = this._airHz(dist);
    ch.start(c, buf, def.gain * vol, rate * (1 + (Math.random() * 2 - 1) * def.jitter), delay);
    if (def.duck) this.duck(def.duck[0] * Math.min(1, vol) * near, def.duck[1]);
  }

  // ---------------------------------------------------------------- loops, sleds, voices

  loop(name: LoopName): LoopHandle {
    const v = new LoopVoice(this, name);
    this.loops.add(v);
    return v;
  }
  _dropLoop(v: LoopVoice) { this.loops.delete(v); }

  sled(isPlayer: boolean, sledId: SledId): SledSound {
    const s = new SledSound(this, isPlayer, sledId);
    this.sleds.push(s);
    return s;
  }
  _dropSled(s: SledSound) { const i = this.sleds.indexOf(s); if (i >= 0) this.sleds.splice(i, 1); }

  /** Ends every loop and sled at once: leaving a race. */
  stopWorld(fade = 0.3) {
    for (const v of [...this.loops]) v.stop(fade);
    for (const s of [...this.sleds]) s.dispose();
  }

  /** End of the page: silence and free everything. The engine cannot be used afterwards. */
  dispose(): void {
    this.music.stop(0); this.stopWorld(0);
    const c = this._ctx; this._ctx = null; this.bufs.clear(); this.musicBufs.clear();
    if (c && 'close' in c) void c.close().catch(() => {});
  }

  /** A short capybara noise. Rate limited, so it may be called freely. Without a position it is the player or a menu. */
  voice(capyId: CapyId, mood: VoiceMood, x?: number, y?: number, z?: number): void {
    const c = this._ctx;
    if (!c || c.state !== 'running' || !this.voiceBus) return;
    const now = c.currentTime;
    const wait = mood === 'hit' || mood === 'surprised' ? 0.7 : 2.2;
    if (now - (this.voiceAt.get(capyId) ?? -99) < wait) return;
    const placed = x !== undefined && y !== undefined && z !== undefined;
    const dist = placed ? this._distance(x, y, z) : 0;
    if (dist > 90) return;
    const pool = placed ? this.posCh : this.flatCh;
    let busy = 0;
    for (let i = 0; i < pool.length; i++) if (pool[i].src && pool[i].until > now && pool[i].name === 'voice') busy++;
    if (busy >= 3) return;
    // everybody has three sounds of their own; whenever there is time for character they are the first choice
    const own = mood === 'own' || ((mood === 'smug' || mood === 'happy' || mood === 'cheer') && Math.random() < 0.7) || (mood === 'trick' && Math.random() < 0.4) ? this.pick('vs_' + capyId) : null, buf = own ?? this.pick('vo_' + (mood === 'own' ? 'happy' : mood));
    if (!buf) return;
    this.voiceAt.set(capyId, now);
    const ch = this.grab(pool, 'voice', VOICE_DEF, 6 - dist / 30, now);
    if (!ch) return;
    let rate = 1;
    if (!own) for (let i = 0; i < CAPYS.length; i++) if (CAPYS[i].id === capyId) rate = CAPYS[i].voice;
    ch.route(this.voiceBus); ch.name = 'voice'; ch.score = 6 - dist / 30;
    if (placed) { ch.pan!.refDistance = 9; placeNode(ch.pan!, x, y, z); ch.lp.frequency.value = this._airHz(dist); }
    else { ch.stereo!.pan.value = 0; ch.lp.frequency.value = HZ_OPEN; }
    ch.start(c, buf, placed ? 0.85 : 0.75, rate * (0.96 + Math.random() * 0.08), 0);
  }

  // ---------------------------------------------------------------- mixing

  /** Lowers the music by `amount` (0..1) for `seconds`, then lets it back in. The steady sounds of the race step back a little less. */
  duck(amount: number, seconds: number): void {
    const c = this._ctx;
    if (!c || !this.duckGain) return;
    amount = clamp(finite(amount, 0), 0, 0.95); seconds = clamp(finite(seconds, 0), 0, 10);
    if (amount < 0.12) return;
    const now = c.currentTime;
    // A small duck must not cut a bigger one short.
    if (now < this.duckUntil && amount < this.duckAmt * 0.9) return;
    this.duckAmt = amount; this.duckUntil = now + seconds;
    const g = this.duckGain.gain;
    g.cancelScheduledValues(0); g.setValueAtTime(g.value, now);
    g.setTargetAtTime(1 - amount, now, 0.03);
    g.setTargetAtTime(1, now + seconds, 0.28);
    if (this._bed) { const b = this._bed.gain; b.cancelScheduledValues(0); b.setValueAtTime(b.value, now); b.setTargetAtTime(1 - amount * 0.7, now, 0.025); b.setTargetAtTime(1, now + seconds * 0.8, 0.22); }
  }

  /** Pause menu: the mountain goes quiet and the music sinks into the background. Menu sounds keep working. */
  suspend(): void {
    this.paused = true;
    const c = this._ctx;
    if (!c) return;
    const now = c.currentTime;
    this.worldMute!.gain.setTargetAtTime(0, now, 0.05);
    this.pauseLp!.frequency.setTargetAtTime(650, now, 0.08);
    this.pauseGain!.gain.setTargetAtTime(0.55, now, 0.08);
  }
  resume(): void {
    this.paused = false;
    const c = this._ctx;
    if (!c) return;
    const now = c.currentTime;
    this.worldMute!.gain.setTargetAtTime(1, now, 0.06);
    this.pauseLp!.frequency.setTargetAtTime(HZ_OPEN, now, 0.1);
    this.pauseGain!.gain.setTargetAtTime(1, now, 0.08);
  }
  get isPaused(): boolean { return this.paused; }

  /** For the debug overlay. */
  stats(): { state: string; oneShots: number; loops: number; clips: number } {
    const now = this._ctx?.currentTime ?? 0;
    let n = 0;
    for (const ch of this.posCh) if (ch.src && ch.until > now) n++;
    for (const ch of this.flatCh) if (ch.src && ch.until > now) n++;
    return { state: this._ctx?.state ?? 'none', oneShots: n, loops: this.loops.size, clips: this.bufs.size };
  }
}

const VOICE_DEF: SfxDef = { bus: 'voice', gain: 1, pri: 6, max: 3, gap: 0, ref: 9, far: 90, jitter: 0 };

/** Straight line up to 0.8, then bends smoothly and never passes 0.98. */
function softClip(): Float32Array<ArrayBuffer> {
  const n = 2048, a = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1, s = Math.abs(x);
    a[i] = Math.sign(x) * (s < 0.8 ? s : 0.8 + 0.18 * Math.tanh((s - 0.8) / 0.18));
  }
  return a;
}

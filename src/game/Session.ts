// One race from the camera sweep to the podium. Owns the simulation and everything on screen that belongs to it.
import * as THREE from 'three';
import { AVALANCHE, DRIFT, GROOMER, HIT, SIM, SPEED } from '../tuning';
import { CAPYS, SLEDS, color, type ItemId, type SledId } from '../shared/roster';
import { Race, type Entrant } from '../sim/race';
import { Rng, clamp, clamp01, lerp, smooth, smoothstep, wrapPi } from '../sim/math';
import { CapybaraView } from '../render/capybara/CapybaraView';
import type { Sled } from '../sim/sled';
import type { SimEvent } from '../sim/events';
import type { Look } from '../render/look';
import type { World } from '../render/world/World';
import { QUALITY } from '../render/Pipeline';
import { Effects } from '../render/fx/Effects';
import { WALL_PART } from '../render/fx/SnowWall';
import type { AudioEngine, LoopHandle, LoopName, SledSound, Space } from '../audio/AudioEngine';
import type { HostLink } from '../net/HostLink';
import type { Assets } from './assets';
import type { HudState, RaceConfig, RaceSummary, UiApi } from './types';
import { RacerView } from './Racer';
import { springAt } from '../render/world/dressing';
import { Contact } from './Contact';
import { Hoist } from './Hoist';
import { Crowd } from './Crowd';
import { ChaseCamera } from './ChaseCamera';
import { Projectiles } from './Projectiles';
import { Podium, shade } from './Podium';
import { GhostPlayer, GhostRecorder } from './ghost';
import { YetiView } from '../render/yeti/YetiView';
import { Lesson } from './Lesson';

export interface SessionDeps { ui: UiApi; link: HostLink; audio: AudioEngine; assets: Assets; world: World; level: 0 | 1 | 2; shake: boolean; assist: boolean; autopilot?: boolean; seed?: number; noIntro?: boolean }

const BUMP_SOUND: Record<SledId, 'bumpWood' | 'bumpMetal' | 'bumpRubber' | 'bumpHeavy'> = { classic: 'bumpWood', bob: 'bumpMetal', ring: 'bumpRubber', skeleton: 'bumpMetal', log: 'bumpHeavy', tub: 'bumpHeavy' };
const SHELLS = [4, 8, 11];
const _v = new THREE.Vector3(), _c = new THREE.Color();

function markMaterial(): THREE.SpriteMaterial {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!; g.translate(64, 64); g.lineCap = 'round'; g.lineJoin = 'round';
  // the classic "vein" mark: four bent strokes
  for (const [w, col] of [[26, '#fff6e6'], [15, '#e02b22']] as const) { g.strokeStyle = col; g.lineWidth = w; for (let i = 0; i < 4; i++) { g.save(); g.rotate(i * Math.PI / 2); g.beginPath(); g.moveTo(12, 42); g.quadraticCurveTo(13, 13, 42, 12); g.stroke(); g.restore(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false });
}

type Phase = 'intro' | 'race' | 'finish' | 'podium' | 'done';

const _slope = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
/** Drift charge as 0..3: whole numbers are the blue, orange and purple level. */
const chargeSteps = (c: number): number => { const [a, b, d] = DRIFT.chargeTimes; return c < a ? c / a : c < b ? 1 + (c - a) / (b - a) : Math.min(3, 2 + (c - b) / (d - b)); };

export class Session {
  /** how the ground around the player lies: mirror plane for the ice */
  readonly slope = new THREE.Vector3(0, 1, 0); flat = 1;
  private readonly shade = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.0).rotateX(-Math.PI / 2), shade());
  readonly race: Race; readonly views: RacerView[] = []; readonly camera = new ChaseCamera();
  readonly fx: Effects; readonly look: Partial<Look>; readonly hud: HudState;
  phase: Phase = 'intro'; paused = false; time = 0;
  /** Debug: which racer the camera follows. */
  watch: number;
  private readonly items: Projectiles; private readonly yeti: YetiView; private yetiKind = '';
  private readonly sounds: SledSound[] = []; private readonly loops = new Map<LoopName, LoopHandle>();
  private readonly mark = markMaterial();
  private finalCued = false; private lookT = 0; private acc = 0; private alpha = 0; private phaseT = 0; private slow = 1; private stop = 0; private flash = 0; private under = 0; private opening = 0; private chroma = 0; private fade = 0; private goT = 9; private banner = ''; private bannerT = 0; private radial = 0;
  private summary: RaceSummary | null = null; private podium: Podium | null = null;
  private readonly stats = { tricks: 0, driftBoosts: 0, hitsGiven: 0, hitsTaken: 0, routes: new Set<string>(), topKmh: 0 };
  private near = 0; private readonly rec: GhostRecorder | null = null; private readonly ghost: GhostPlayer | null = null; private readonly lesson: Lesson | null = null;
  private readonly arms = Array.from({ length: 14 }, () => ({ x: 0, y: 0, z: 0, fx: 0, fz: 1, slope: 0, side: 1 }));
  /** the light darkens while the avalanche is close */
  private gloom = 0;
  private pool = { x: 0, y: 0, z: 0, yaw: 0 };
  private crowd: { v: CapybaraView; pose: import('../render/capybara/types').DriverPose; o: THREE.Object3D; t: number }[] = [];
  private sentItem: ItemId | null | undefined; private sentReady = false; private fireworkT = 0; private readonly front: { x: number; y: number; z: number }[] = Array.from({ length: 13 }, () => ({ x: 0, y: 0, z: 0 }));
  private readonly focus = new THREE.Vector3(); private roulTick = 0; private warnBeep = 0; private lastPlace = 0; private lastHit = -9; private avOn = false;

  constructor(readonly cfg: RaceConfig, private readonly d: SessionDeps) {
    const solo = cfg.mode === 'trial' || cfg.mode === 'tutorial', seed = d.seed ?? cfg.seed ?? (Math.random() * 1e9) | 0, rng = new Rng(seed + 77);
    const rivals = CAPYS.filter(c => c.id !== cfg.player.capy); for (let i = rivals.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [rivals[i], rivals[j]] = [rivals[j], rivals[i]]; }
    const others = SLEDS.map(q => q.id).filter(id => id !== cfg.player.sled);      // nobody else rides the player's sled: easier to tell apart
    const field = rivals.slice(0, SIM.racers - 1), used = new Map(others.map(id => [id, field.filter(c => c.sled === id).length]));
    // whoever has to give up the player's sled takes the one that is rarest in this field
    const spare = (i: number): SledId => { let best = others[(i + seed) % others.length]; for (let k = 0; k < others.length; k++) { const id = others[(i + seed + k) % others.length]; if (used.get(id)! < used.get(best)!) best = id; } used.set(best, used.get(best)! + 1); return best; };
    const entrants: Entrant[] = solo ? [] : field.map((c, i) => ({ capy: c.id, sled: c.sled === cfg.player.sled ? spare(i) : c.sled }));
    entrants.splice(solo ? 0 : 5, 0, { capy: cfg.player.capy, sled: cfg.player.sled, player: true });      // third row, like every good party game
    this.camera.cage = q => this.cage(q);
    this.race = new Race({ track: d.world.def, entrants, difficulty: cfg.difficulty, seed, assist: d.assist || cfg.mode === 'tutorial', items: cfg.mode !== 'trial', autopilot: d.autopilot });
    const me = this.race.player!; this.watch = me.index;
    const w = d.world, scene = w.scene;
    for (const s of this.race.sleds) {
      const def = CAPYS.find(c => c.id === s.capyId)!, v = new RacerView(d.assets, s, s.isPlayer ? cfg.player.outfit : def.outfit, this.mark, s.isPlayer ? 0 : 1, s.isPlayer ? SHELLS[d.level] : 0); v.near = s.isPlayer;
      this.views.push(v); scene.add(v.root); this.sounds.push(d.audio.sled(s.isPlayer, s.sledId));
    }
    this.fx = new Effects(d.assets.fx, scene, { quality: d.level, groundHeight: (x, z, y) => this.ground(x, z, y) });
    const th = w.theme; this.fx.setLight(w.sun.dir, _c.set(th.sunColor).multiplyScalar(th.sunPower * 0.3), new THREE.Color(0.42, 0.55, 0.78));
    this.contact = new Contact(scene, this.race.sleds.length, (x, z, y) => this.ground(x, z, y)); this.hoist = new Hoist(scene, d.audio); this.items = new Projectiles(this.race, scene, this.fx, d.audio); this.yeti = new YetiView(d.level); scene.add(this.yeti.root, this.shade); this.shade.visible = false; this.shade.renderOrder = 2; this.yeti.root.visible = false;
    this.camera.shakeOn = d.shake; this.look = { ...th.look };
    this.hud = { visible: false, place: me.place, total: this.race.sleds.length, item: null, roulette: 0, itemArmed: false, time: 0, kmh: 0, boosting: false, driftLevel: 0, driftCharge: 0, avalanche: -1, racers: this.race.sleds.map(s => ({ capy: s.capyId, color: color((s.isPlayer ? cfg.player.outfit : CAPYS.find(c => c.id === s.capyId)!.outfit).color).ui, u: 0, isPlayer: s.isPlayer, place: s.place })), warn: 0, warnSide: 0, warnKind: 'rocket', countdown: -1, finalStretch: false, finished: false, ghostDelta: NaN, banner: '' };
    if (cfg.mode === 'trial') { this.rec = new GhostRecorder(); if (cfg.ghost) this.ghost = new GhostPlayer(cfg.ghost, d.assets, scene); }
    if (cfg.mode === 'tutorial') this.lesson = new Lesson(this.race, d.ui);
    this.spectators(); if (d.noIntro || cfg.mode === 'tutorial') this.setPhase('race');
  }

  /** Ground height near (x,z) for effects and the camera: the watched racer's road first, the land beyond. */
  private readonly q = { s: 0, d: 0 };
  private ground(x: number, z: number, y: number): number {
    const t = this.race.track; let best = -Infinity, bd = 1e9;
    for (const v of this.race.sleds) {
      const dx = v.x - x, dz = v.z - z, dd = dx * dx + dz * dz; if (dd > 900 || dd > bd) continue;
      this.q.s = v.p.s; t.project(v.route, x, z, this.q, 30); const h = t.ground(v.route, x, z, this.q); if (h > -1e8 && Math.abs(h - y) < 12) { best = h; bd = dd; }
    }
    return best > -1e8 ? best : this.d.world.terrain.height(x, z);
  }

  /** Is the road ice at this place? Asked for places near a racer. */
  private icy(x: number, z: number): boolean {
    let b: Sled | null = null, bd = 3600; for (const v of this.race.sleds) { const dd = (v.x - x) ** 2 + (v.z - z) ** 2; if (dd < bd) { bd = dd; b = v; } }
    if (!b) return false; this.q.s = b.p.s; this.race.track.project(b.route, x, z, this.q, 60); return this.race.track.surface(b.route, this.q.s, this.q.d) === 'ice';
  }

  private many: Crowd | null = null;
  private readonly contact: Contact; private readonly hoist: Hoist;
  /** Capybaras along the finish straight and in the village spring. */
  private spectators(): void {
    this.many = new Crowd(this.d.world, this.d.assets, [0.45, 0.75, 1][this.d.level], this.d.level);
    const w = this.d.world, t = w.track, m = t.main, n = [2, 4, 6][this.d.level], pool = this.pool = springAt(t);
    for (let i = 0; i < n; i++) {
      const s = t.finish - 9 + i * 3.4 + (i % 3) * 0.6, side = i % 2 ? 1 : -1, dd = side * (m.at(m.hw, s) + 2.4 + (i % 3) * 0.7), p = t.pointOn(m, s, dd, 0), c = CAPYS[(i * 3) % 8], o = CAPYS[(i * 5 + 2) % 8].outfit;
      const v = new CapybaraView(this.d.assets.capys, c.id, o, { lod: 1, shells: 0 }), g = new THREE.Group(); g.position.set(p.x, w.terrain.height(p.x, p.z), p.z); g.rotation.y = m.at(m.yaw, s) + side * Math.PI / 2 + 0.35 * side; g.add(v.root); w.scene.add(g); g.visible = false;
      this.crowd.push({ v, pose: { ...this.views[0].pose, mode: i % 3 ? 'stand' : 'crowd' }, o: g, t: i * 0.37 }); v.setShadow(1);
    }
    for (let i = 0; i < [2, 3, 4][this.d.level]; i++) {
      const a = pool.yaw + 2.6 + i * 1.15, c = CAPYS[(i * 3 + 1) % 8], v = new CapybaraView(this.d.assets.capys, c.id, { ...c.outfit, hat: 'yuzu', scarf: 'none' }, { lod: 1, shells: 0 }), g = new THREE.Group();
      g.position.set(pool.x + Math.sin(a) * 2.1, pool.y + 0.42 * 1.15 - 0.62, pool.z + Math.cos(a) * 2.1); g.rotation.y = pool.yaw + Math.PI + 0.5 * (i - 1.5); g.add(v.root); w.scene.add(g); g.visible = false; this.crowd.push({ v, pose: { ...this.views[0].pose, mode: 'hotspring' }, o: g, t: i * 0.9 }); v.setShadow(0);
    }
  }

  // ------------------------------------------------------------------ frame
  /** dt = real seconds since the last frame. */
  update(dt: number): void {
    dt = Math.min(dt, 0.1); const race = this.race, me = race.player!, link = this.d.link;
    if (this.paused) dt = 0;
    this.time += dt; this.phaseT += dt;
    // ---- input
    if (!this.d.autopilot && !me.finished) { const c = me.ctl; c.steer = clamp(link.input.x + this.keys.x, -1, 1); c.drift = link.input.driftHeld || this.keys.drift; c.brake = link.input.brakeHeld || this.keys.brake; }
    // ---- simulation
    if (this.phase === 'intro') { this.intro(dt); }
    else if (this.phase !== 'podium' && this.phase !== 'done') {
      if (this.stop > 0) { this.stop -= dt; }
      const rate = (this.stop > 0 ? 0.06 : 1) * this.slow; this.acc += dt * rate; let n = 0;
      while (this.acc >= race.dt && n++ < 16) { race.step(); this.acc -= race.dt; if (race.events.length) this.drain(); }
      if (n >= 16) this.acc = 0; this.alpha = clamp01(this.acc / race.dt);
      this.lesson?.update(dt);
      if (this.phase === 'finish') this.finishing(dt);
    }
    const vdt = dt * (this.stop > 0 ? 0.15 : this.slow);
    if (this.podium) { this.podium.update(dt, this.time); if (this.many) { this.many.visible = true; this.many.update(dt, this.camera.cam); } } else this.draw(vdt, dt);
    this.world(vdt, dt); this.listen(dt); this.report(dt);
  }
  readonly keys = { x: 0, drift: false, brake: false };

  press(b: string): void {
    const me = this.race.player!; if (this.paused) return;
    if (this.phase === 'intro') { if (b === 'drift' || b === 'item' || b === 'confirm') this.skip(); return; }
    if (this.phase === 'podium') { if (b === 'drift' || b === 'confirm') this.skip(); return; }
    if (b === 'pause') { this.d.ui.onPauseRequest(); return; }
    if (this.d.autopilot && b !== 'item' && b !== 'itemBack') return;
    if (b === 'drift') me.ctl.driftPress = true;
    else if (b === 'item') me.ctl.item = 1; else if (b === 'itemBack') me.ctl.item = -1;
  }

  skip(): void {
    if (this.phase === 'intro') { this.fade = 1; this.setPhase('race'); }
    else if (this.phase === 'finish') this.toPodium();
    else if (this.phase === 'podium') { this.setPhase('done'); this.d.ui.onRaceEnd(this.summary!); }
  }

  private setPhase(p: Phase): void {
    this.phase = p; this.phaseT = 0; if (this.many) this.many.reach = p === 'finish' || p === 'podium' ? 44 : 26;
    if (p === 'race') { this.camera.snap(); this.d.audio.music.play(this.cfg.track, { restart: true }); this.hud.visible = true; }
  }

  // ------------------------------------------------------------------ intro: three short shots down the mountain
  private intro(dt: number): void {
    void dt; const t = this.race.track, m = t.main, T = this.phaseT, shots = [
      { s: t.finish - 74, a: [15, 26], b: [7, 13], look: 66, ly: 3, len: 2.3 },
      { s: (t.sections.find(q => q.id === 'ravine') ?? t.sections[Math.floor(t.sections.length / 2)]).s0 + 40, a: [-22, 24], b: [-8, 13], look: 60, ly: 0, len: 2.3 },
      { s: t.start - 2, a: [7, 5.6], b: [2.6, 1.9], look: -9, ly: 1.1, len: 2.8 }] as const;
    let u = T, i = 0; while (i < shots.length && u > shots[i].len) { u -= shots[i].len; i++; }
    if (i >= shots.length) { this.fade = 0.0; this.setPhase('race'); return; }
    const q = shots[i], e = smooth(clamp01(u / q.len)), k = e * 0.75 + u / q.len * 0.25, last = i === shots.length - 1, cam = this.camera.cam;
    const s = last ? lerp(t.start + 13, t.start + 4.5, k) : q.s - lerp(30, 0, k), d = lerp(q.a[0], q.b[0], k), h = lerp(q.a[1], q.b[1], k), p = t.pointOn(m, s, d, 0), g = Math.max(p.y, this.d.world.terrain.height(p.x, p.z));
    const l = last ? t.pointOn(m, t.start - 7, 0, q.ly) : t.pointOn(m, s + q.look, 0, q.ly);
    cam.up.set(0, 1, 0); cam.position.set(p.x, Math.max(g + 1.6, p.y + h), p.z); cam.lookAt(l.x, l.y, l.z); if (cam.fov !== 50) { cam.fov = 50; cam.updateProjectionMatrix(); }
    this.camera.fwd.set(l.x - p.x, 0, l.z - p.z).normalize(); this.focus.set(l.x, l.y, l.z);
    const edge = Math.min(u, q.len - u); this.fade = Math.max(0, 1 - edge / 0.16);
  }

  // ------------------------------------------------------------------ drawing
  private get samples(): number { return QUALITY[(['low', 'medium', 'high'] as const)[this.d.level]].samples; }
  /** How solid a racer near the camera is drawn. Whoever covers the middle of the picture turns see-through early, at the side only when almost touching the lens. */
  private clearness(v: RacerView, cd: number): number {
    if (v.s.index === this.watch || this.podium) return 1;
    const c = this.camera.cam, x = v.s.x - c.position.x, y = v.s.y + 0.8 - c.position.y, z = v.s.z - c.position.z, e = c.matrixWorld.elements, ahead = -(x * e[8] + y * e[9] + z * e[10]), side = Math.abs(x * e[0] + y * e[1] + z * e[2]);
    // whoever sits exactly between the lens and the player goes as well, however long his sled is: in the mine nobody can move aside
    const me = this.views[this.watch].pos, X = me.x - c.position.x, Y = me.y + 0.8 - c.position.y, Z = me.z - c.position.z, A = -(X * e[8] + Y * e[9] + Z * e[10]), t = ahead / Math.max(0.5, A), slack = v.clear < 0.5 ? 0.25 : 0;
    if (A - ahead > 1.1 - slack && ahead > 0 && Math.abs(x * e[0] + y * e[1] + z * e[2] - t * (X * e[0] + Y * e[1] + Z * e[2])) < 0.55 + slack && Math.abs(x * e[4] + y * e[5] + z * e[6] - t * (X * e[4] + Y * e[5] + Z * e[6])) < 0.75 + slack) return 0;
    const reach = 2.7 + 1.6 * (1 - smoothstep(0.3, 0.85, side / Math.max(0.3, ahead)));
    // no lasting half-way state: one racer seen through another only looks broken. The margin keeps it from flickering at the limit.
    return ahead < 2.2 || cd < reach + (v.clear < 0.5 ? 0.25 : 0) ? 0 : 1;
  }
  private draw(vdt: number, dt: number): void {
    const race = this.race, me = race.sleds[this.watch], shells = SHELLS[this.d.level];
    for (const v of this.views) {
      const s = v.s; if (!s.isPlayer) v.setDetail(Math.hypot(s.x - this.camera.cam.position.x, s.z - this.camera.cam.position.z) < (this.d.level ? 17 : 10), Math.round(shells * 0.6));
      // nobody may sit between the camera and the player
      const cd = Math.hypot(s.x - this.camera.cam.position.x, s.y + 0.8 - this.camera.cam.position.y, s.z - this.camera.cam.position.z); v.clear = v.body.set(cd < 9 ? this.clearness(v, cd) : 1, this.samples, dt); v.root.visible = cd < 420 && v.clear > 0.02 || s.index === this.watch; v.setShadow(cd);
      v.update(vdt, this.time, this.alpha, race);
      if (s.rescueT > 0) this.hoist.carry(s.index, v.root, v.pos, v.yaw, s.rescueT);
      this.fx.sled(s.index, v.fx, vdt);
      this.contact.set(s.index, v.pos.x, v.pos.y, v.pos.z, v.yaw, s.grounded ? v.pos.y : this.ground(v.pos.x, v.pos.z, v.pos.y), s.nx, s.ny, s.nz, v.root.visible && cd < 120 && !s.onRail);
    }
    this.contact.flush(); this.hoist.update(vdt, i => race.sleds[i].rescueT > 0);
    // a mirror only where the whole road is ice: small patches in the snow just shine
    { const R = me.route, S = me.p.s + 8, want = R.surf[R.idx(S)] === 'ice' ? 1 - Math.min(1, 2.5 * R.at(R.pipe, S)) : 0; this.flat += (want - this.flat) * (dt > 0 ? 1 - Math.exp(-5 * dt) : 1); }
    if (me.grounded && !me.onRail) this.slope.lerp(_slope.set(me.nx, me.ny, me.nz), Math.min(1, dt * 9)).normalize();
    if (this.phase !== 'intro') {
      const v = this.views[this.watch]; this.focus.copy(v.pos);
      if (this.phase === 'finish') this.finishCam(dt); else { this.camera.peek = this.ahead(me); this.camera.update(this.stop > 0 ? dt * 0.25 : dt, me, v.pos, v.yaw, (x, z, y) => this.ground(x, z, y), 2.75 + 2 * (1 - this.d.world.inside)); }
    }
    this.items.update(vdt, this.time, this.alpha, this.views, this.camera.cam.position);
    this.drawYeti(vdt); if (this.ghost && race.time > 0) this.hud.ghostDelta = this.ghost.update(vdt, this.time, race.time, me.progress);
    if (this.rec && race.time > 0 && !me.finished) this.rec.add(race.time, me);
    if (this.many) { this.many.visible = !!this.podium || this.many.near(me.progress); this.many.update(dt, this.camera.cam); }
    const far = me.p.s < this.race.track.finish - 170 || me.route !== this.race.track.main; for (const c of this.crowd) { c.o.visible = !far; if (!far) { c.t += dt; c.pose.celebrate = 0.55 + 0.45 * Math.sin(c.t * 1.7); c.pose.lookYaw = Math.sin(c.t * 0.6) * 0.5; c.v.update(dt, c.pose); } }
    if (!far) this.fx.steam(this.pool.x, this.pool.y + 0.55, this.pool.z, 3.6, 1, vdt);
  }

  private drawYeti(dt: number): void {
    const y = this.race.items.yeti; this.camera.pull = y && y.target === this.watch && (y.phase === 'swat' || (y.phase === 'chase' && y.gap < 16)) ? 3.6 : 0;
    if (!y || y.phase === 'horn') { this.yeti.root.visible = this.shade.visible = false; this.yetiKind = ''; return; }
    const r = this.yeti.root, a = this.alpha; r.visible = true; r.position.set(lerp(y.px, y.x, a), lerp(y.py, y.y, a), lerp(y.pz, y.z, a)); this.shade.visible = true; this.shade.position.copy(r.position).addScaledVector(this.slope, 0.09); this.shade.quaternion.setFromUnitVectors(_up, this.slope); r.rotation.y = y.yaw; r.scale.x = y.side > 0 ? -1 : 1;   // it swings the arm that is nearer to the sled
    if (this.camera.aside > 0) this.camera.beast.copy(r.position);
    const step = this.yeti.update(dt, { phase: y.phase, t: y.t, speed: clamp01(this.race.sleds[y.target].speed / 30) });
    if (step) { this.fx.yetiStomp(r.position.x, r.position.y, r.position.z); this.d.audio.playAt('yetiStep', r.position.x, r.position.y, r.position.z); if (r.position.distanceTo(this.focus) < 30) this.camera.shake(0.28); }
    if (this.yetiKind !== y.phase) this.yetiKind = y.phase;
  }

  /** Keeps the camera inside a tunnel, and out of the cliffs beside the open road, when the sled scrapes along the wall. */
  private cage(q: { x: number; z: number }): void {
    const me = this.race.sleds[this.watch], r = me.route, tunnel = r.side?.edge === 'tunnel'; if (me.rescueT > 0) return;
    const T = this.race.track, p = this.cagePlace; p.s = me.p.s - 6; T.project(r, q.x, q.z, p, 12);
    if (!tunnel) {
      const right = p.d > 0, i = r.idx(p.s), e = (right ? r.right : r.left)[i], room = r.hw[i] + (e === 'rock' || e === 'ice' ? 0.7 : e === 'bank' ? 3.2 : 99), x = Math.abs(p.d) - room + 1.2; if (x <= 0) return;
      const fx = r.at(r.fx, p.s), fz = r.at(r.fz, p.s), k = (x - 1.2 * (1 - Math.exp(-x / 1.2))) / (Math.hypot(fx, fz) || 1) * (right ? 1 : -1); q.x += fz * k; q.z -= fx * k; return;
    }
    const right = p.d > 0, over = Math.abs(p.d) - ((right ? r.at(r.wallR, p.s) : r.at(r.wallL, p.s)) - 1.0); if (over <= 0) return;
    const fx = r.at(r.fx, p.s), fz = r.at(r.fz, p.s), k = over / (Math.hypot(fx, fz) || 1) * (right ? 1 : -1); q.x += fz * k; q.z -= fx * k;
  }
  private readonly cagePlace = { s: 0, d: 0 };
  /** Is a rival hidden behind the player's own back? 0..1 */
  private ahead(me: Sled): number {
    if (me.busy || !me.grounded) return 0; const n = 1 / Math.max(4, me.speed), fx = me.vx * n, fz = me.vz * n; let v = 0;
    for (const q of this.race.sleds) { if (q === me) continue; const x = q.x - me.x, z = q.z - me.z, a = x * fx + z * fz; if (a < 2.2 || a > 13) continue; v = Math.max(v, clamp01((1.7 - Math.abs(x * fz - z * fx)) / 0.7) * clamp01((13 - a) / 4)); }
    return v;
  }
  /** Groups of spectators along the way: they cheer when the player comes past. */
  private groups: { s: number; x: number; y: number; z: number; n: number; done: boolean }[] | null = null;
  private cheers(me: { p: { s: number }; route: unknown }): void {
    if (!this.groups) { this.groups = []; for (const f of [...this.d.world.dressing.fans].sort((a, b) => a.s - b.s)) { const g = this.groups.at(-1); if (g && f.s - g.s < 9 && Math.hypot(f.x - g.x, f.z - g.z) < 14) g.n++; else this.groups.push({ s: f.s, x: f.x, y: f.y + 1, z: f.z, n: 1, done: false }); } }
    if (me.route !== this.race.track.main) return;
    for (const g of this.groups) { const d = g.s - me.p.s; if (d > 40) g.done = false; else if (!g.done && d < 22) { g.done = true; if (d > -6) this.d.audio.playAt('crowdBurst', g.x, g.y, g.z, { volume: 0.22 + 0.07 * Math.min(6, g.n), rate: 1.12 - 0.02 * g.n, refDistance: 9 }); } }
  }

  /** The body of the avalanche: across the valley behind the player, and along both sides past the player. */
  private snowWall(front: number, grow: number, near: number, gap: number): void {
    const home = this.race.track.sections.find(q => q.id === 'village')?.s0 ?? 1e9;   // the wave runs out in front of the first houses
    const T = this.race.track, m = T.main, W = this.fx.wall.points, land = this.d.world.terrain, here = front + gap, from = Math.max(front - 8, here - 44), to = Math.max(here, front) + 48 + 60 * near, half = m.at(m.hw, front) + 26, tall = this.camera.rear > 0 ? 0.78 : 1;
    const put = (i: number, s: number, d: number, h: number, fwd: number, inn: number): void => {
      const q = W[i], S = clamp(s, 2, m.length - 4), p = T.pointOn(m, S, d, 0), fx = m.at(m.fx, S), fz = m.at(m.fz, S), side = d < 0 ? -1 : 1;
      const at = (s1: number, d1: number): number => { const a = T.pointOn(m, clamp(s1, 2, m.length - 4), d1, 0); return Math.abs(d1) < m.at(m.hw, clamp(s1, 2, m.length - 4)) ? a.y : Math.min(p.y + 9, land.height(a.x, a.z)); };
      q.x = p.x; q.z = p.z; q.y = at(S, d); q.h = h;
      // the lie of the land behind and in front of this place, so that no cloud is cut off by the slope
      q.back = (q.y - (inn ? at(S, d + side * 9) : at(S - 9, d))) / 9; q.front = ((inn ? at(S, d - side * 9) : at(S + 9, d)) - q.y) / 9;
      q.dx = fx * fwd + fz * inn * side; q.dz = fz * fwd - fx * inn * side;   // towards the racers (right of the road is -fz, fx)
    };
    for (let i = 0; i < WALL_PART; i++) {
      const t = i / (WALL_PART - 1), c = t * 2 - 1; put(WALL_PART + i, front + 5 * c * c, c * half, lerp(20, 13, c * c) * tall, 1, 0);
      const s = Math.min(lerp(from, to, t), home + 8), h = Math.max(0.5, lerp(17, 3.5, clamp01((t - 0.34) / 0.66) ** 1.15) * (0.72 + 0.28 * near) * (1 - smoothstep(home - 75, home - 5, lerp(from, to, t)))), d = m.at(m.hw, clamp(s, 2, m.length - 4)) + 11 + 3 * t; put(i, s, -d, h, 0.25, 1); put(2 * WALL_PART + i, s, d, h, 0.25, 1);
    }
    this.fx.wall.show(grow);
  }

  private world(vdt: number, dt: number): void {
    const race = this.race, me = race.sleds[this.watch], cam = this.camera.cam, a = race.mountain.avalanche, m = race.track.main, w = this.d.world;
    if (a.active && !a.stopped && vdt > 0) {
      { const q = this.front[6]; this.camera.behind.set(q.x, q.y, q.z); } const hw = m.at(m.hw, a.front) + 9; for (let i = 0; i < 13; i++) { const d = (i / 12 * 2 - 1) * hw, p = race.track.pointOn(m, a.front + 6 * (1 - (d / hw) ** 2), d, 0), f = this.front[i]; f.x = p.x; f.y = p.y; f.z = p.z; }
      this.fx.avalancheFront(this.front, hw * 2, clamp01(0.35 + a.t / 1.2), vdt); const gap = me.progress - a.front, close = gap > -10 ? clamp01(1.2 - gap / 62) : 0, near = gap > -10 ? Math.max(close, 0.5 * clamp01(a.t / 1.5)) : 0;   // whoever outruns the wall still has its arms on both sides
      if (near > 0) this.camera.shake(0.18 * close + 0.05 + 0.05 * near);
      if (near > 0 && this.camera.rear <= 0) { const sp = Math.max(14, me.speed); this.fx.avalancheAir(this.camera.fwd.x, this.camera.fwd.z, sp, me.vy / sp, near * (1 - 0.65 * this.opening), vdt, me.buried * (1 - 0.8 * this.opening)); }
      if (near > 0) {
        const L = this.arms, lead = 26 + 34 * near, home = race.track.sections.find(q => q.id === 'village')?.s0 ?? m.length; for (let i = 0; i < L.length; i++) { const f = L[i], side = i % 2 ? 1 : -1, s = Math.min(home - 12, Math.max(a.front, me.progress - 22) + (i >> 1) / (L.length / 2 - 1) * lead), p = race.track.pointOn(m, s, side * (m.at(m.hw, s) + 9 + (i % 3) * 4), 0); f.x = p.x; f.y = p.y; f.z = p.z; f.fx = m.at(m.fx, s); f.fz = m.at(m.fz, s); f.slope = m.at(m.grade, s); f.side = side; }
        this.fx.avalancheArms(L, Math.max(22, me.speed), near, vdt);
      }
      this.snowWall(a.front, this.camera.rear > 0 ? clamp01(0.62 + a.t * 0.5) : clamp01(a.t / 1.1), near, gap);
      this.gloom += (near - this.gloom) * Math.min(1, 2 * vdt);
    }
    else if (vdt > 0) this.gloom *= Math.exp(-0.8 * vdt);
    const sp = me.speed / SPEED.base, boost = clamp01(me.boostT / 0.3), racing = this.phase === 'race' && !me.busy;
    this.fx.snowfall(race.mountain.weather * (1 - w.inside), 2.2, 1.2); this.fx.speedLines(racing ? clamp01((sp - 1.12) * 1.8) * 0.7 + (me.slipT > 0 ? me.slipT * 0.6 : 0) + (!me.grounded && me.airTime > 0.2 ? 0.5 * clamp01((me.airTime - 0.2) * 3) : 0) : 0, boost > 0.1, this.radial * 5);
    if (vdt > 0) for (const g of race.mountain.groomers) if (Math.hypot(g.x - cam.position.x, g.z - cam.position.z) < 210) this.fx.groomer(g.x, g.y, g.z, g.yaw, g.speed / GROOMER.speed, vdt);
    { const v = this.views[this.watch].pos; this.fx.hero.set(v.x, this.phase === 'intro' || this.podium ? -1e5 : v.y + 0.75, v.z); }
    { const R = me.route, s = Math.min(R.length - 2, me.p.s + 30), g = race.track.ground(R, R.at(R.x, s), R.at(R.z, s), { s, d: 0 }); if (g > -1e5) this.fx.lane.set(R.at(R.x, s), g + 1.4, R.at(R.z, s), lerp(lerp(1.25, 0.78, me.buried), 1.9, this.opening) * clamp01(this.gloom * 2.2)); }
    this.fx.update(vdt, cam);
    w.update(vdt, this.time, cam, this.focus, this.camera.fwd, race, this.phase === 'intro' || this.podium ? race.track.main : me.route, this.phase === 'intro' ? race.track.start : me.p.s);
    if (this.podium) { const l = w.lamp, f = this.podium.focus; l.color.set(0xffc58a); l.intensity = 46; l.position.set(f.x + (cam.position.x - f.x) * 0.62, f.y + 3.0, f.z + (cam.position.z - f.z) * 0.62); }
    // ---- picture mood
    this.flash *= Math.exp(-5 * dt); this.chroma *= Math.exp(-3 * dt); if (this.phase !== 'intro') this.fade = Math.max(0, this.fade - dt * 2.4);
    this.radial += ((racing ? clamp01((sp - 1.25) * 1.3) * 0.25 + boost * 0.17 : 0) - this.radial) * (1 - Math.exp(-6 * dt));
    // one look back when the avalanche breaks loose; if the player is tumbling or in the air just then, it waits a moment
    if (this.lookT > 0) { this.lookT -= dt; const g = me.progress - race.mountain.avalanche.front; if (this.phase !== 'race' || me.finished) this.lookT = 0; else if (!me.busy && g > 15 && g < 160) { this.lookT = 0; this.camera.rear = AVALANCHE.lookBack; race.handsOff = AVALANCHE.lookBack + 0.12; } }
    // swallowed by the avalanche: first it is dark and blue under the snow, then light breaks through
    // ... and the road ahead opens before the sled is fast again
    this.opening += ((this.under > 0.75 || this.opening > 0.3 && me.buried > 0.02 ? 1 : 0) - this.opening) * (1 - Math.exp(-(this.under > 0.75 ? 4.5 : 0.7) * dt));
    const was = this.under; this.under = me.buried > 0.05 ? this.under + dt : 0; if (was < 0.62 && this.under >= 0.62) this.flash = Math.max(this.flash, 0.42);
    const dark = this.under > 0 ? smoothstep(0, 0.14, this.under) * (1 - smoothstep(0.56, 0.86, this.under)) : 0;
    const L = this.look, base = w.theme.look; L.radial = this.radial; L.flash = this.flash + (me.buried > 0 ? me.buried * 0.10 : 0); L.chroma = this.chroma; L.fade = this.fade; L.exposure = (base.exposure ?? 1) * (1 + w.inside * 0.12) * (1 - 0.17 * this.gloom) * (1 - 0.56 * dark) * (0.88 + 0.12 * smoothstep(380, 620, me.progress)); L.warmth = (base.warmth ?? 0) - 3.4 * dark; L.saturation = (base.saturation ?? 1.1) * (1 - race.mountain.weather * 0.08);
  }

  // ------------------------------------------------------------------ sound
  private listen(dt: number): void {
    const A = this.d.audio, cam = this.camera.cam.position, f = this.camera.fwd, race = this.race, me = race.sleds[this.watch], w = this.d.world;
    A.setListener(cam.x, cam.y, cam.z, f.x, f.y, f.z, me.vx, me.vy, me.vz);
    if (this.phase === 'intro' || this.podium) for (const s of this.sounds) s.silence();
    else race.sleds.forEach((s, i) => { const v = this.views[i]; this.sounds[i].update({ x: v.pos.x, y: v.pos.y, z: v.pos.z, speed01: s.speed / SPEED.base * (s.busy ? 0.4 : 1), surface: s.surface === 'water' ? 'ice' : s.surface, grounded: s.grounded, drift: s.driftDir, driftLevel: s.driftLevel, driftCharge: s.isPlayer && s.driftDir ? chargeSteps(s.driftCharge) : undefined, brake: v.fx.brake01, scrape: s.wallT < 0.12 && !s.busy ? clamp01((s.speed - 4) / 24) : 0, boost: clamp01(s.boostT / 0.35), grind: s.onRail, boosters: clamp01(s.boosterT / 0.3), vx: s.vx, vy: s.vy, vz: s.vz }); });
    const sec = race.track.sectionAt(me.progress).id, inside = w.inside > 0.4, space: Space = inside ? w.insideKind : sec === 'forest' ? 'forest' : 'open';
    // wood all around: the hollow tree and the avalanche gallery echo
    const wooden = me.route === race.track.main && (race.track.def.sheds ?? []).some(q => me.p.s > q.s0 && me.p.s < q.s1); A.setSpace(wooden ? 'mine' : space);
    const amb = (n: LoopName, v: number, at?: { x: number; y: number; z: number }): void => { let l = this.loops.get(n); if (!l) { if (v < 0.02) return; l = A.loop(n); this.loops.set(n, l); l.volume = 0; } l.volume += (v - l.volume) * Math.min(1, dt * 3); if (at) l.set(at.x, at.y, at.z); if (v < 0.02 && l.volume < 0.02) { l.stop(0.2); this.loops.delete(n); } };
    const p = me.progress, t = race.track, end = clamp01(1 - (t.finish - p) / 260); if (this.paused) return;
    amb('startWind', race.time < 14 ? 0.8 * clamp01(1 - race.time / 14) : 0); amb('forest', space === 'forest' ? 0.7 : 0); amb('cave', inside && w.insideKind === 'cave' ? 0.9 : 0); amb('mine', inside && w.insideKind === 'mine' ? 0.9 : 0); amb('village', end * 0.7);
    this.cheers(me); const fp = t.pointOn(t.main, t.finish + 4, 0, 2); amb('crowd', clamp01(end * 1.6) * (me.finished ? 1 : 0.7), fp);
    if (!this.finalCued && p > t.finish - 345 && this.phase === 'race') { this.finalCued = true; A.play('finalCue'); }
    { const g = race.mountain.groomers[0]; if (g) { const d = Math.hypot(g.x - me.x, g.z - me.z); amb('groomer', d < 190 ? 0.55 + 0.45 * g.speed / GROOMER.speed : 0, g); } }
    const a = race.mountain.avalanche; if (a.active) { const q = t.pointOn(t.main, Math.min(a.front, t.main.length - 1), 0, 2); amb('avalanche', a.stopped ? 0 : clamp01(a.t), q); }
    const av = a.active && !a.stopped ? clamp01(1 - (p - a.front) / 160) : 0; A.music.setState({ first: me.place === 1, final: this.hud.finalStretch, avalanche: av, ice: inside && w.insideKind === 'cave' ? 1 : sec === 'glacier' || sec === 'lake' ? 0.5 : 0, village: clamp01((p - (t.finish - 370)) / 70) });
  }

  // ------------------------------------------------------------------ HUD and phone
  private report(dt: number): void {
    const h = this.hud, race = this.race, me = race.player!, total = race.track.finish - race.track.start, link = this.d.link;
    h.visible = this.phase === 'race' || (this.phase === 'finish' && this.phaseT < 0.8); h.place = me.place; h.item = me.itemRoulette > 0 ? null : me.item; h.roulette = me.itemRoulette > 0 ? clamp(1 - me.itemRoulette / 1.05, 0.01, 1) : 0; h.itemArmed = me.shieldT > 0;
    h.time = me.finished ? me.finishTime : Math.max(0, race.time); h.kmh = me.kmh * (me.busy ? 0.6 : 1); h.boosting = me.boostT > 0; h.driftLevel = me.driftLevel; h.driftCharge = me.driftDir ? me.driftCharge : 0;
    for (let i = 0; i < race.sleds.length; i++) { const s = race.sleds[i], r = h.racers[i]; r.u = clamp01((s.progress - race.track.start) / total); r.place = s.place; }
    { const a = race.mountain.avalanche; h.avalanche = a.active && !a.stopped ? clamp01((a.front - race.track.start) / total) : -1; }
    this.goT += dt; h.countdown = race.time < 0 && race.time > -3.02 ? Math.ceil(-race.time) : this.goT < 0.9 ? 0 : -1;
    h.finished = me.finished; if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) this.banner = ''; } h.banner = this.banner;
    // danger from behind
    let warn = 0, side = 0; h.warnKind = 'rocket';
    if (me.buried < 0.05) for (const r of race.items.rockets) if (r.target === me.index && r.owner !== me.index) { const dx = r.x - me.x, dz = r.z - me.z, l = Math.hypot(dx, dz), v = clamp01(1.15 - l / 75); if (v > warn) { warn = v; side = -Math.sin(wrapPi(Math.atan2(dx, dz) - this.views[me.index].yaw + Math.PI)); } }
    const y = race.items.yeti; if (y && y.target === me.index && (y.phase === 'horn' || y.phase === 'chase')) { warn = Math.max(warn, y.phase === 'horn' ? 0.45 : clamp01(1.1 - y.gap / 34)); h.warnKind = 'yeti'; side = y.side * 0.4; }
    { const a = race.mountain.avalanche, gap = me.progress - a.front; if (warn < 0.01 && a.active && !a.stopped && a.rest <= 0 && !me.finished && gap > 0 && this.camera.rear <= 0) { warn = clamp01((25 - gap) / 17); h.warnKind = 'powder'; } }
    h.warn = warn; h.warnSide = side; for (const v of this.views) v.warned = race.items.rockets.some(r => r.target === v.s.index && (r.x - v.s.x) ** 2 + (r.z - v.s.z) ** 2 < 1600);
    // every danger has its own sound: a nervous horn for the rocket, heavy steps for the yeti, the surge of the snow for the avalanche
    if (warn > 0 && !this.paused) {
      const k = h.warnKind; this.warnBeep -= dt * (k === 'rocket' ? 1.5 + warn * 6.5 : k === 'yeti' ? 1.3 + warn * 2.2 : 0.7);
      if (this.warnBeep <= 0) { this.warnBeep = 1; if (k === 'rocket') this.d.audio.play('rocketWarning', { volume: 0.6 + warn * 0.4, pan: clamp(side * 0.85, -0.8, 0.8) }); else if (k === 'yeti') this.d.audio.play('yetiStep', { volume: 0.7 + warn * 0.5, rate: 0.74, pan: clamp(side, -0.5, 0.5) }); else this.d.audio.play('avalancheHit', { volume: 0.18 + warn * 0.3, rate: 0.62 }); }
    } else this.warnBeep = 0;
    if (h.roulette > 0 && !this.paused) { this.roulTick -= dt * lerp(17, 7, h.roulette); if (this.roulTick <= 0) { this.roulTick = 1; this.d.audio.play('rouletteTick', { rate: 0.95 + h.roulette * 0.25 }); } }
    if (!me.busy && this.phase === 'race') this.stats.topKmh = Math.max(this.stats.topKmh, me.kmh);
    if (this.phase === 'race') { const ready = !!h.item; if (h.item !== this.sentItem || ready !== this.sentReady) { this.sentItem = h.item; this.sentReady = ready; link.setState({ item: h.item, itemReady: ready }); } }
    if (this.phase !== 'podium' && this.phase !== 'done') this.d.ui.hud(h);
  }

  private say(text: string): void { this.banner = text; this.bannerT = 2.6; }

  // ------------------------------------------------------------------ what just happened
  private drain(): void { const ev = this.race.events; for (let i = 0; i < ev.length; i++) this.on(ev[i]); ev.length = 0; }
  private hitStop(t: number): void { this.stop = Math.max(this.stop, t); }

  private on(e: SimEvent): void {
    const A = this.d.audio, fx = this.fx, link = this.d.link, race = this.race, me = race.player!, S = race.sleds, mine = (i: number): boolean => i === me.index, cam = this.camera, v = (i: number): RacerView => this.views[i];
    const near = (x: number, z: number, r: number): number => clamp01(1 - Math.hypot(x - this.focus.x, z - this.focus.z) / r);
    const say = (s: Sled, mood: Parameters<AudioEngine['voice']>[1]): void => { if (s.isPlayer) A.voice(s.capyId, mood); else A.voice(s.capyId, mood, s.x, s.y + 1, s.z); };
    switch (e.type) {
      case 'countdown': A.play('count'); if (e.n === 3) A.music.stinger('countdown'); link.haptic(25); break;
      case 'go': A.play('go'); this.goT = 0; link.haptic(90); break;
      case 'startBoost': if (e.quality !== 'early') { const s = S[e.id]; A.playAt('startBoost', s.x, s.y, s.z); fx.boostBurst(e.id, e.quality === 'perfect' ? 3 : 1); if (mine(e.id)) { this.camera.boost(2); link.pulse('boost'); } } else say(S[e.id], 'grunt'); break;
      case 'hop': if (near(S[e.id].x, S[e.id].z, 40) > 0) A.playAt('hop', S[e.id].x, S[e.id].y, S[e.id].z); break;
      case 'driftStart': { const s = S[e.id]; A.playAt('driftStart', s.x, s.y, s.z); break; }
      case 'driftLevel': fx.driftLevelUp(e.id, e.level); if (mine(e.id)) { link.haptic([18 + e.level * 12]); link.pulse(`drift${e.level}` as 'drift1'); } break;
      case 'driftEnd': if (e.level > 0) { const s = S[e.id]; if (mine(e.id)) { this.stats.driftBoosts++; link.haptic([20, 20, 30 + e.level * 15]); link.pulse('boost'); } if (e.level === 3) say(s, 'happy'); } break;
      case 'boost': {
        const s = S[e.id]; if (e.source !== 'start') { fx.boostBurst(e.id, e.level); A.playAt(e.source === 'slipstream' ? 'slipstream' : e.source === 'harpoon' ? 'sling' : e.source === 'boosters' ? 'boosterIgnite' : e.level >= 3 || e.source === 'mate' ? 'boostBig' : e.level === 2 ? 'boostMedium' : 'boostSmall', s.x, s.y, s.z); }
        if (mine(e.id)) { cam.boost(e.source === 'boosters' ? 3 : e.level); if (e.source === 'mate' || e.source === 'boosters' || e.source === 'slipstream') link.haptic([30, 25, 60]); } break;
      }
      case 'jump': A.playAt('jump', e.x, e.y, e.z); if (mine(e.id) && e.speed > 20) say(me, 'surprised'); break;
      case 'land': {
        v(e.id).landed(e.impact); const k = clamp01(e.impact / 16); if (e.air < 0.18) break; fx.landing(e.x, e.y, e.z, 0.35 + k * 0.65, S[e.id].surface); A.playAt(k > 0.5 ? 'landHard' : 'landSoft', e.x, e.y, e.z, { volume: 0.5 + k * 0.5 });
        if (mine(e.id)) { cam.thump(1.2 + k * 4); if (k > 0.5) { cam.shake(0.25 + k * 0.2); say(me, 'grunt'); } link.haptic(20 + Math.round(k * 50)); link.pulse('land'); } break;
      }
      case 'trick': { const s = S[e.id]; A.playAt('trick', e.x, e.y, e.z); say(s, 'trick'); if (mine(e.id)) { this.stats.tricks++; link.haptic(25); } break; }
      case 'wobble': { const s = S[e.id]; A.playAt('wobble', s.x, s.y, s.z); break; }
      case 'wall': {   // strength is the speed into the wall: 2 m/s is a brush, 18 a real crash
        const k = clamp01((e.strength - 2) / 16); fx.wallHit(e.x, e.y, e.z, k, e.surf); A.playAt(e.surf === 'hay' ? 'landHard' : k > 0.3 ? 'wallHit' : 'wallScrape', e.x, e.y, e.z, { volume: 0.45 + k * 0.55 });
        if (mine(e.id)) { if (k > 0.15) cam.shake(k * 0.5); link.haptic(14 + Math.round(k * 60)); } break;
      }
      case 'bump': {
        const a = S[e.a], b = S[e.b], heavy = a.stats.weight > b.stats.weight ? a : b; fx.bump(e.x, e.y, e.z, e.slam ? 1 : 0.5); A.playAt(BUMP_SOUND[heavy.sledId], e.x, e.y, e.z, { volume: e.slam ? 1 : 0.6 });
        if (mine(e.a) || mine(e.b)) { cam.shake(e.slam ? 0.4 : 0.2); link.haptic(e.slam ? 60 : 25); } if (e.slam) say(e.slam > 0 ? b : a, 'grunt'); break;
      }
      case 'hit': {
        const s = S[e.id]; A.playAt('tumble', e.x, e.y, e.z); say(s, 'hit');
        if (mine(e.id)) { this.stats.hitsTaken++; this.hitStop(HIT.hitStop * (e.kind === 'tumble' ? 1.6 : 1)); cam.shake(e.kind === 'tumble' ? 0.95 : 0.6); this.chroma = 0.7; link.haptic([90, 40, 120]); link.pulse('hit'); this.lastHit = this.time; }
        else if (mine(e.by)) { this.stats.hitsGiven++; link.haptic(35); say(me, 'smug'); if (near(e.x, e.z, 60) > 0) this.hitStop(HIT.hitStop * 0.6); }
        break;
      }
      case 'shieldBlock': fx.shieldBlock(e.x, e.y, e.z); A.playAt('shieldBlock', e.x, e.y, e.z); if (mine(e.id)) { link.haptic([30, 20, 30]); cam.shake(0.25); } break;
      case 'rescue': { const s = S[e.id]; A.playAt('rescueWhistle', s.x, s.y, s.z); if (e.reason === 'fall') fx.landing(e.fx, e.fy, e.fz, 1, 'powder'); say(s, 'surprised'); if (mine(e.id)) { this.fade = 0.55; link.haptic([50, 50, 50]); } break; }
      case 'rescueHook': if (mine(e.id)) this.camera.snap(); break;
      case 'rescueEnd': { const s = S[e.id]; A.playAt('rescueDrop', s.x, s.y, s.z); fx.landing(s.x, s.y, s.z, 0.7, 'snow'); break; }
      case 'route': if (mine(e.id)) { this.stats.routes.add(e.route); } break;
      case 'railStart': fx.bump(e.x, e.y, e.z, 0.7); if (mine(e.id)) link.haptic(40); break;
      case 'slipstream': if (mine(e.id)) link.pulse('boost'); break;
      case 'overtake': { const s = S[e.id]; if (mine(e.id)) { A.play('placeUp'); if (Math.random() < 0.5) say(s, 'smug'); } else if (mine(e.other)) { A.play('placeDown'); v(e.id).wave(); say(s, 'smug'); } else if (Math.random() < 0.3) v(e.id).wave(); break; }
      case 'crate': fx.crateBreak(e.x, e.y, e.z); A.playAt('cratePickup', e.x, e.y, e.z); if (mine(e.id)) link.haptic(25); break;
      case 'itemReady': if (mine(e.id)) { A.play('itemReady'); link.haptic([20, 30, 20]); link.pulse('ready'); } break;
      case 'itemUse': this.use(e, v(e.id)); if (mine(e.id)) link.haptic(e.item === 'rpg' ? 90 : 30); break;
      case 'explosion': {
        fx.explosion(e.x, e.y, e.z, e.size, e.ground, this.icy(e.x, e.z)); A.playAt('explosion', e.x, e.y, e.z); const k = near(e.x, e.z, 70); 
        if (k > 0) { cam.shake(0.25 + k * 0.75); if (k > 0.75) { this.hitStop(HIT.hitStop); this.flash = Math.max(this.flash, 0.22 * k); } link.haptic(Math.round(30 + k * 120)); } break;
      }
      case 'grenadeBounce': A.playAt('grenadeBounce', e.x, e.y, e.z, { volume: clamp01(e.speed / 9) }); break;
      case 'grenadeBeep': A.playAt('grenadeBeep', e.x, e.y, e.z, { rate: e.left < 0.6 ? 1.35 : 1 }); break;
      case 'harpoonHit': { const t = S[e.target]; A.playAt('harpoonHit', t.x, t.y, t.z); if (mine(e.target)) { link.haptic([40, 20, 40]); cam.shake(0.3); } say(t, 'surprised'); break; }
      case 'harpoonMiss': { const s = S[e.id]; A.playAt('harpoonMiss', s.x, s.y, s.z); break; }
      case 'sling': { const s = S[e.id]; A.playAt('harpoonSnap', s.x, s.y, s.z); say(s, 'happy'); break; }
      case 'splash': fx.splash(e.x, e.y, e.z); A.playAt('splash', e.x, e.y, e.z); break;
      case 'yetiAppear': A.playAt('yetiRoar', e.x, e.y, e.z); if (near(e.x, e.z, 50) > 0) cam.shake(0.5); if (mine(e.target)) link.haptic([120, 60, 120]); break;
      case 'yetiSwat': A.playAt('yetiSwat', e.x, e.y, e.z); fx.yetiStomp(e.x, e.y, e.z); if (mine(e.target)) { cam.shake(e.hit ? 1 : 0.4); if (e.hit && this.phase === 'race') { cam.beast.set(e.x, e.y, e.z); cam.aside = 0.95; cam.blockers = this.d.world.dressing.items.filter(q => /^(pine|rock|cliff|ice_)/.test(q.name) && Math.hypot(q.x - e.x, q.z - e.z) < 18).map(q => ({ x: q.x, z: q.z, r: /pine/.test(q.name) ? 2.3 * q.scale : 1.3 * q.scale })); } } break;
      case 'event': this.event(e); break;
      case 'iceCrack': fx.iceCrack(e.x, e.y, e.z, e.level); A.playAt(e.level > 2 ? 'iceCrackBig' : 'iceCrackSmall', e.x, e.y, e.z); if (near(e.x, e.z, 25) > 0) { cam.shake(0.2); link.haptic(30); } break;
      case 'avalancheStart': { const p = race.track.pointOn(race.track.main, Math.max(0, race.mountain.avalanche.front), 0, 3); A.playAt('avalancheStart', p.x, p.y, p.z); this.say('Avalanche!'); this.avOn = true; cam.shake(0.8); this.lookT = 1.6; link.haptic([200, 80, 200]); break; }
      case 'avalancheHit': { const s = S[e.id]; A.playAt('avalancheHit', s.x, s.y, s.z); fx.landing(s.x, s.y, s.z, 1, 'powder'); if (mine(e.id)) { cam.shake(0.7); link.haptic([80, 40, 80]); } break; }
      case 'final': this.hud.finalStretch = true; break;
      case 'finish': this.finished(e.id); break;
      default: break;
    }
  }

  private use(e: Extract<SimEvent, { type: 'itemUse' }>, v: RacerView): void {
    const A = this.d.audio, fx = this.fx, at = (n: Parameters<AudioEngine['playAt']>[0]): void => A.playAt(n, e.x, e.y + 1, e.z), s = v.s, dir = e.back ? -1 : 1, aim = s.speed > 4 ? Math.atan2(s.vx, s.vz) : s.yaw, dx = Math.sin(aim) * dir, dz = Math.cos(aim) * dir;   // shots go where the sled travels, not where its nose points in a drift
    v.used(e.item, e.back);
    switch (e.item) {
      case 'rpg': at('rpgLaunch'); v.muzzle(_v); fx.muzzle(_v.x, _v.y, _v.z, dx, 0, dz); v.emptyTube(); if (s.isPlayer) this.camera.shake(0.45); break;
      case 'harpoon': at('harpoonFire'); v.emptyTube(); break;
      case 'grenade': at('grenadeThrow'); break;
      case 'mate': at('mateSlurp'); if (s.isPlayer) A.play('mateSigh', { delay: 0.9 }); break;
      case 'hotspring': at('springPlop'); fx.splash(e.x - Math.sin(s.yaw) * 2, e.y, e.z - Math.cos(s.yaw) * 2); break;
      case 'yuzu': at(s.shieldT > 0 ? 'shieldOn' : 'shieldThrow'); break;
      case 'yeti': at('yetiHorn'); break;
      default: break;
    }
  }

  private event(e: Extract<SimEvent, { type: 'event' }>): void {
    const A = this.d.audio, fx = this.fx, { x, y, z } = e, k = clamp01(1 - Math.hypot(x - this.focus.x, z - this.focus.z) / 90), shake = (v: number): void => { if (k > 0) { this.camera.shake(v * k); this.d.link.haptic(Math.round(40 + 80 * k)); } };
    switch (e.event) {
      case 'slabStart': { const q = this.d.world.structures.rim(e.id); if (q) { fx.snowSlab(q.x, q.y, q.z, 2.2); A.playAt('iceCrackBig', q.x, q.y, q.z); } break; }
      case 'slab': fx.snowSlab(x, y, z, 5); A.playAt('snowSlab', x, y, z); shake(0.8); break;
      case 'icicle': fx.icicleBreak(x, y, z); A.playAt('icicleFall', x, y, z); break;
      case 'geyser': fx.geyser(x, y, z); A.playAt('splash', x, y, z, { rate: 0.7 }); break;
      case 'wall': case 'icewall': case 'wallOpen': fx.iceWallBreak(x, y + 2, z); { const w = this.d.world.structures.farWall; if (w) fx.iceWallBreak(w.x, w.y, w.z); } A.playAt('iceShatter', x, y, z); shake(0.7); break;
      case 'bridge': case 'bridgeDown': fx.bridgeBreak(x, y, z); A.playAt('bridgeCollapse', x, y, z); shake(0.7); break;
      case 'lake': case 'lakeBreak': fx.iceCrack(x, y, z, 4); A.playAt('iceShatter', x, y, z); shake(0.5); break;
      default: break;
    }
  }

  // ------------------------------------------------------------------ finish and podium
  private finished(id: number): void {
    const s = this.race.sleds[id], A = this.d.audio, t = this.race.track, p = t.pointOn(t.main, t.finish + 2, 0, 1); A.playAt('crowdBurst', p.x, p.y, p.z);
    for (const q of [-1, 1]) { const c = t.pointOn(t.main, t.finish + 1, q * 6, 3.5); this.fx.confetti(c.x, c.y, c.z); }
    if (!s.isPlayer) return;
    if (this.lesson) { this.lesson.finish(); return; }
    A.music.stinger(s.place === 1 || this.cfg.mode === 'trial' ? 'win' : 'finish'); A.voice(s.capyId, s.place <= 3 ? 'cheer' : 'sleepy'); this.d.link.haptic([60, 40, 60, 40, 160]); this.setPhase('finish');
  }
  private finishing(dt: number): void {
    // slow motion across the line, then back up to speed
    const T = this.phaseT; this.slow = T < 0.9 ? 0.22 : lerp(0.22, 1, clamp01((T - 0.9) / 0.6)); this.fireworks(dt);
    if (T > (this.cfg.mode === 'trial' ? 3.2 : 4.4)) this.toPodium(); else if (T > 3.9 && this.cfg.mode !== 'trial') this.fade = clamp01((T - 3.9) / 0.45);
  }
  private readonly fin = new THREE.Vector3(); private finSet = false;
  private finishCam(dt: number): void {
    const v = this.views[this.watch], t = this.race.track, m = t.main, cam = this.camera.cam;
    if (!this.finSet) { this.finSet = true; const s = v.s.p.s + 13, p = t.pointOn(m, s, clamp(v.s.p.d + 3.4, -m.at(m.hw, s) + 1, m.at(m.hw, s) - 1), 1.15); this.fin.set(p.x, p.y, p.z); }
    // rides backwards in front of the racer, low, looking up at the arch: racer in front, arch, lights and fireworks behind
    const k = clamp01(this.phaseT / 4), ahead = 6.4 + k * 2.2, arch = t.pointOn(m, t.finish, 0, 0); let fx = v.pos.x - arch.x + Math.sin(v.yaw) * 9, fz = v.pos.z - arch.z + Math.cos(v.yaw) * 9; { const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l; }
    _v.set(v.pos.x + fx * ahead - fz * 1.9, v.pos.y + 1.15 + k * 0.5, v.pos.z + fz * ahead + fx * 1.9); this.fin.lerp(_v, this.phaseT < 0.05 ? 1 : 1 - Math.exp(-9 * dt));
    this.fin.y = Math.max(this.fin.y, this.ground(this.fin.x, this.fin.z, this.fin.y) + 0.8); cam.position.copy(this.fin); cam.up.set(0, 1, 0); cam.lookAt(v.pos.x + fz * 0.5, v.pos.y + 1.75, v.pos.z - fx * 0.5); if (Math.abs(cam.fov - 54) > 0.1) { cam.fov = 54; cam.updateProjectionMatrix(); }
    this.camera.fwd.set(-fx, 0, -fz);
  }
  private fireworks(dt: number): void {
    this.fireworkT -= dt; if (this.fireworkT > 0) return; this.fireworkT = 0.35 + Math.random() * 0.8; const t = this.race.track, s = t.finish - 45 - Math.random() * 70, d = (Math.random() * 2 - 1) * 40, p = t.pointOn(t.main, s, d, 6 + Math.random() * 12);   // above the street: that is where the pictures of the finish and the podium look
    _c.set(['#ff4a3d', '#ffc23a', '#4fb8ff', '#5fe07a', '#d56bff'][Math.floor(Math.random() * 5)]); this.fx.firework(p.x, p.y, p.z, _c); this.d.audio.playAt('fireworkLaunch', p.x, p.y, p.z); this.d.audio.playAt('fireworkBurst', p.x, p.y + 26, p.z, { delay: 0.7 });
  }

  private toPodium(): void {
    const race = this.race, cfg = this.cfg, me = race.player!; this.slow = 1; race.fastForward();
    const results = race.order.map((s, i) => ({ place: i + 1, capy: s.capyId, outfit: s.isPlayer ? cfg.player.outfit : CAPYS.find(c => c.id === s.capyId)!.outfit, sled: s.sledId, time: s.finished ? s.finishTime : race.time + (race.track.finish - s.progress) / 28, isPlayer: s.isPlayer }));
    this.summary = { config: cfg, results, playerPlace: me.place, playerTime: me.finishTime, stats: { ...this.stats, routes: [...this.stats.routes] }, ghost: this.rec?.finish(me.finishTime) ?? null };
    this.items.group.visible = false; this.yeti.root.visible = this.shade.visible = false; for (const s of this.sounds) s.silence();
    if (cfg.mode === 'trial') { this.setPhase('done'); this.d.ui.onRaceEnd(this.summary); return; }
    this.setPhase('podium'); this.fade = 1; this.fx.clear(); for (const v of this.views) v.root.visible = false; for (const c of this.crowd) c.o.visible = true;
    this.podium = new Podium(this.d.world, this.d.assets, this.summary, this.camera, this.fx, this.d.level, dt => this.fireworks(dt)); this.focus.copy(this.podium.focus); this.d.audio.music.play('podium'); this.d.ui.onPodium(this.summary);
  }

  /** The podium scene ends by itself when nobody presses anything. */
  get podiumDone(): boolean { return this.phase === 'podium' && this.phaseT > 11; }

  setPaused(on: boolean): void { this.paused = on; }
  get scene(): THREE.Scene { return this.d.world.scene; }
  /** Makes everything visible that appears later, so its shaders can be compiled in advance. */
  showAll(list: THREE.Object3D[]): void { const show = (o: THREE.Object3D): void => { if (!o.visible) { o.visible = true; list.push(o); } }; for (const v of this.views) v.root.traverse(show); this.items.group.traverse(show); show(this.yeti.root); for (const c of this.crowd) show(c.o); }

  /** Debug helpers. */
  give(item: ItemId): void { this.race.giveItem(this.race.player!, item); }
  teleport(s: number): void { const me = this.race.player!; if (this.race.time < 0) this.race.time = 0; for (const q of this.race.sleds) if (q !== me && q.progress < s - 90) q.place0(Math.max(20, s - 30 - q.index * 7), (q.index % 3 - 1) * 3); me.place0(s, 0); me.speed = 26; me.vx = Math.sin(me.yaw) * 26; me.vz = Math.cos(me.yaw) * 26; this.camera.snap(); }

  dispose(): void {
    for (const v of this.views) v.dispose(); for (const c of this.crowd) { c.v.dispose(); c.o.removeFromParent(); } this.many?.dispose(); this.contact.dispose(); this.hoist.dispose(); this.podium?.dispose(); this.ghost?.dispose(); this.items.dispose(); this.yeti.dispose(); this.fx.dispose();
    for (const s of this.sounds) s.dispose(); for (const l of this.loops.values()) l.stop(0.1); this.loops.clear(); this.mark.map?.dispose(); this.mark.dispose();
    this.shade.removeFromParent(); this.shade.geometry.dispose(); this.shade.material.map?.dispose(); this.shade.material.dispose(); this.d.world.reset();
  }
}


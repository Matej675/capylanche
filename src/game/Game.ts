// Main loop: owns the canvas, the current race and the menu scene behind the UI.
import type * as THREE from 'three';
import { Pipeline, QUALITY, type Quality } from '../render/Pipeline';
import { propUniforms } from '../render/props/propMaterials';
import { World } from '../render/world/World';
import type { AudioEngine } from '../audio/AudioEngine';
import type { HostLink } from '../net/HostLink';
import type { Stage } from '../stage/types';
import { getSettings, onSettings } from '../ui/save';
import { trackDef } from '../sim/tracks';
import { loadYeti } from '../render/yeti/YetiView';
import { getAssets } from './assets';
import { Session } from './Session';
import type { GameApi, RaceConfig, UiApi } from './types';

const LEVEL: Record<Quality, 0 | 1 | 2> = { low: 0, medium: 1, high: 2 };
const nextFrame = (): Promise<void> => new Promise(r => { let done = false; const go = (): void => { if (!done) { done = true; r(); } }; requestAnimationFrame(go); setTimeout(go, 120); });
const BASE = import.meta.env.BASE_URL, STORE = 'capylanche-auto';

export interface DebugHooks { frame(ms: number, cpu: number): void; seed?: number; autopilot: boolean; noIntro: boolean; fixedLevel?: Quality }

export class Game implements GameApi {
  readonly pipe: Pipeline; ui!: UiApi; session: Session | null = null; stage: Stage | null = null; debug: DebugHooks | null = null;
  /** For tests: only step when told to. */
  manual = false; fps = 60; frameMs = 16;
  private world: World | null = null; private worldKey = ''; private last = 0; private acc = 0; private time = 0; private poor = 0; private skipN = 0; private auto: Quality; private pending: Quality | null = null; private broken = false;

  constructor(readonly canvas: HTMLCanvasElement, private readonly audio: AudioEngine, private readonly link: HostLink, preserve = false) {
    this.pipe = new Pipeline(canvas, preserve); this.auto = this.guess(); this.applyQuality(); addEventListener('resize', this.fit); this.fit(); onSettings(() => this.applyQuality());
    canvas.addEventListener('webglcontextlost', () => { this.broken = true; }); canvas.addEventListener('webglcontextrestored', () => { location.reload(); });
  }
  get racing(): boolean { return !!this.session; }

  // ---------------------------------------------------------------- quality
  private guess(): Quality { try { const s = localStorage.getItem(STORE); if (s === 'low' || s === 'medium' || s === 'high') return s; } catch { /* private mode */ } const mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8, cores = navigator.hardwareConcurrency || 8; return mem >= 6 && cores >= 8 ? 'high' : mem >= 4 && cores >= 6 ? 'medium' : 'low'; }
  get quality(): Quality { const q = getSettings().quality; return this.debug?.fixedLevel ?? (q === 'auto' ? this.auto : q); }
  applyQuality(): void { if (this.session) { this.pending = this.quality; return; } this.pending = null; this.pipe.setQuality(this.quality); propUniforms.uCover.value = QUALITY[this.pipe.quality].samples > 1 ? 1 : 0; }
  private readonly fit = (): void => { this.pipe.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2.5)); };
  private get target(): number { return getSettings().fps120 ? 1000 / 118 : 1000 / 60; }

  // ---------------------------------------------------------------- GameApi
  async startRace(cfg: RaceConfig, onProgress: (p: number) => void): Promise<void> {
    this.quitRace(); this.applyQuality(); const level = LEVEL[this.pipe.quality], key = `${cfg.track}:${level}`;
    const [assets] = await Promise.all([getAssets(p => onProgress(p * 0.55)), loadYeti(BASE)]); await nextFrame();
    if (this.worldKey !== key) { this.world?.dispose(); this.world = null; this.world = await World.load(trackDef(cfg.track), assets.props, { base: BASE, level, renderer: this.pipe.renderer }); this.worldKey = key; }
    onProgress(0.75); await nextFrame(); const set = getSettings(), world = this.world!;
    const s = new Session(cfg, { ui: this.ui, link: this.link, audio: this.audio, assets, world, level, shake: set.shake, assist: set.assist === 'on' || (set.assist === 'auto' && cfg.difficulty === 'easy'), autopilot: this.debug?.autopilot, seed: this.debug?.seed, noIntro: this.debug?.noIntro });
    onProgress(0.82); await nextFrame();
    // compile every shader and upload every texture now, so nothing stutters on the mountain
    s.setPaused(true); s.update(0); await this.warm(s, onProgress); s.setPaused(false); this.session = s; onProgress(1);
  }
  private async warm(s: Session, onProgress: (p: number) => void): Promise<void> {
    const r = this.pipe.renderer, hidden: THREE.Object3D[] = []; s.fx.warmup(r, s.camera.cam); s.showAll(hidden);
    try { await Promise.race([r.compileAsync(this.world!.scene, s.camera.cam), new Promise(q => setTimeout(q, 20000))]); } catch { /* compiled on first use instead */ }
    onProgress(0.94); this.pipe.render(this.world!.scene, s.camera.cam, s.look, 0); for (const o of hidden) o.visible = false; await nextFrame(); s.update(0); this.pipe.render(this.world!.scene, s.camera.cam, s.look, 0);
  }
  pause(on: boolean): void { this.session?.setPaused(on); }
  quitRace(): void { const s = this.session; this.session = null; s?.dispose(); if (this.pending) this.applyQuality(); }
  skip(): void { this.session?.skip(); }
  press(b: string): void { this.session?.press(b); }

  // ---------------------------------------------------------------- loop
  start(): void { this.last = performance.now(); if (!this.manual) requestAnimationFrame(this.frame); }
  private readonly frame = (now: number): void => {
    requestAnimationFrame(this.frame); if (this.manual) return;
    const raw = now - this.last;
    // 60 fps option on a 120 Hz screen: every second frame
    if (!getSettings().fps120 && raw < 10.5) return;
    this.last = now; const t0 = performance.now(); this.tick(Math.min(raw, 100) / 1000); const cpu = performance.now() - t0;
    this.frameMs += (raw - this.frameMs) * 0.06; this.fps = 1000 / this.frameMs; this.debug?.frame(raw, cpu); this.adapt(raw);
  };
  private adapt(raw: number): void {
    if (raw > 200 || !this.session || this.session.paused) { this.acc = 0; return; } this.acc += raw; if (++this.skipN % 12) return; const ms = this.acc / 12; this.acc = 0; this.pipe.adapt(ms, this.target);
    // still too slow at the lowest resolution: use a simpler picture from the next race on
    if (this.pipe.scale <= this.pipe.q.minScale + 0.001 && ms > 1000 / 60 * 1.3) this.poor++; else this.poor = Math.max(0, this.poor - 1);
    if (this.poor > 30 && getSettings().quality === 'auto' && this.auto !== 'low') { this.auto = this.auto === 'high' ? 'medium' : 'low'; this.poor = 0; try { localStorage.setItem(STORE, this.auto); } catch { /* fine */ } this.pending = this.auto; }
  }
  /** One frame. Also called directly by the tests. */
  tick(dt: number): void {
    this.time += dt; this.link.tick(performance.now()); const s = this.session;
    if (s) { s.update(dt); if (this.session !== s) return; if (!this.broken) { this.pipe.ground.copy(s.slope); this.pipe.flat = s.flat; this.pipe.render(s.scene, s.camera.cam, s.look, this.time); } if (s.podiumDone) s.skip(); }
    else if (this.stage && !this.broken) { this.pipe.ground.set(0, 1, 0); this.pipe.flat = 1; this.stage.update(dt, this.time); this.pipe.render(this.stage.scene, this.stage.camera, this.stage.look, this.time); }
  }
}

// The tablet's menus and HUD. Owns the whole flow around a race:
// title -> pairing -> (first run: practice) -> mode -> capybara -> sled -> track -> loading -> race -> podium -> results.
//
//   const ui = new Ui({ root, link, audio, game, stage });
//   ui.start();
//
// Ui takes over link.onPress and link.onState. Presses that belong to the race arrive at `ui.onRacePress`;
// if the game assigns link.onPress itself, it should call `ui.press(b)` first and stop when that returns true.
// It runs its own requestAnimationFrame loop, so nothing has to be called per frame except `ui.hud(state)` while racing.
import './css/base.css';
import './css/screens.css';
import './css/hud.css';
import './css/skin.css';
import type { AudioEngine, SfxName } from '../audio/AudioEngine';
import type { HostLink, LinkState } from '../net/HostLink';
import type { Button } from '../shared/protocol';
import type { GameApi, HudState, Mode, RaceConfig, RaceSummary, TrackId, UiApi } from '../game/types';
import type { StageHost } from '../stage/types';
import { Stages } from '../stage/Stages';
import { TRACKS } from '../sim/tracks';
import { color, type CapyId } from '../shared/roster';
import { h, inkOn } from './dom';
import { CORD_SLICE, cordImage } from './kit';
import { StickRepeat, type Dir } from './nav';
import { bookRace, getSettings, loadGhost, onSettings, save, store, type RaceOutcome } from './save';
import type { Screen } from './Screen';
import { Hud } from './Hud';
import { TutorialCard } from './Tutorial';
import { Confetti } from './confetti';
import { BootScreen, TitleScreen } from './screens/Title';
import { PairScreen } from './screens/Pair';
import { ModeScreen, OfferScreen } from './screens/Mode';
import { CapyScreen } from './screens/Capy';
import { SledScreen } from './screens/Sled';
import { TrackScreen } from './screens/Track';
import { LoadingScreen } from './screens/Loading';
import { PodiumScreen, ResultsScreen } from './screens/Results';
import { PauseScreen, ReconnectScreen } from './screens/Pause';
import { SettingsScreen } from './screens/Settings';
import { CreditsScreen } from './screens/Credits';

export interface UiDeps { root: HTMLElement; link: HostLink; audio: AudioEngine; game: GameApi; stage: StageHost }
export interface GrandPrix { round: number; points: Map<CapyId, number>; last: Map<CapyId, number>; seed: number }

export const GP_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

export class Ui implements UiApi {
  readonly root: HTMLElement;
  readonly link: HostLink;
  readonly audio: AudioEngine;
  readonly game: GameApi;
  readonly stages: Stages;
  readonly confetti: Confetti;
  readonly hudView: Hud;
  gp: GrandPrix | null = null;
  lastConfig: RaceConfig | null = null;
  /** Presses during a race that the menus do not use. */
  onRacePress: (b: Button) => void = () => {};

  private screen: Screen | null = null;
  /** Pause, settings or the reconnect picture, on top of a running race. */
  private overlay: Screen | null = null;
  private readonly layer = h('div', 'layer');
  private readonly over = h('div', 'layer over');
  private readonly ring = h('div', 'cord');
  private readonly wipe = h('div', 'wipe');
  private readonly stick = new StickRepeat();
  private readonly tutorial: TutorialCard;
  private ringBox = { x: 0, y: 0, w: 0, h: 0, r: 0, on: false };
  private last = 0;
  private phase: 'menu' | 'loading' | 'race' | 'podium' = 'menu';
  private locked = 0;
  private ready = false;
  private wake: { release(): Promise<void> } | null = null;
  private resuming = 0;

  constructor(d: UiDeps) {
    this.root = d.root; this.link = d.link; this.audio = d.audio; this.game = d.game;
    this.stages = new Stages(d.stage);
    this.stages.onLive = live => this.root.classList.toggle('noscene', !live && this.phase === 'menu');
    this.root.classList.add('capy-ui');
    this.hudView = new Hud(this);
    this.tutorial = new TutorialCard(this);
    this.confetti = new Confetti();
    this.root.append(h('div', 'backdrop'), this.hudView.el, this.tutorial.el, this.confetti.el, this.layer, this.over, this.ring, this.wipe);
    this.applyAccent();
    onSettings(s => {
      this.audio.setVolumes({ music: s.music, sfx: s.effects, voice: s.voices });
      this.link.setState({ layout: { stick: s.stick, buttons: s.buttons, vibration: s.vibration } });
    });
    this.link.onPress = b => { if (!this.press(b)) this.onRacePress(b); };
    this.link.onState = s => this.linkState(s);
    addEventListener('keydown', this.onKey);
    addEventListener('keyup', this.onKeyUp);
    this.root.addEventListener('click', this.onClick);
    this.root.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { if (this.phase === 'race' && !this.overlay) this.openPause(); } else if (this.wake) void this.keepAwake();
    });
  }

  /** Shows the boot picture, then the title as soon as its scene is there. */
  start(): void {
    requestAnimationFrame(this.frame);
    const boot = new BootScreen(this);
    this.go(boot);
    this.stages.onProgress = p => boot.progress(p);
    const fonts = document.fonts ? Promise.all([document.fonts.load('40px Capy'), document.fonts.load('800 24px Round')]) : Promise.resolve();
    const limit = new Promise(r => setTimeout(r, 25000));
    void Promise.race([Promise.allSettled([fonts, this.stages.prepare('title')]), limit]).then(() => { boot.progress(1); setTimeout(() => this.go(new TitleScreen(this)), 250); });
  }

  // ---------------------------------------------------------------- flow

  get current(): Screen | null { return this.overlay ?? this.screen; }

  go(s: Screen): void {
    const old = this.screen;
    if (old) { old.leave(); this.retire(old.el); }
    this.closeOverlay();
    this.screen = s;
    if (s.stage) this.stages.show(s.stage); else if (this.phase === 'menu') this.stages.show(null);
    this.layer.append(s.el);
    s.enter();
    this.afterShow(s);
    if (this.phase === 'menu') this.link.setState({ screen: 'menu', item: null, itemReady: false });
  }

  openOverlay(s: Screen): void {
    if (this.overlay) { this.overlay.leave(); this.retire(this.overlay.el); }
    this.overlay = s;
    this.over.append(s.el);
    s.enter();
    this.afterShow(s);
    this.link.setState({ screen: 'menu', item: null, itemReady: false });
  }

  closeOverlay(): void {
    const o = this.overlay;
    if (!o) return;
    this.overlay = null;
    o.leave();
    this.retire(o.el);
    this.stick.reset();
    if (this.screen) this.afterShow(this.screen, false);
  }

  private afterShow(s: Screen, entrance = true): void {
    this.stick.reset();
    // Entrances run on the compositor; presses are accepted almost at once so quick players are never slowed down.
    this.locked = performance.now() + 140;
    if (entrance) { s.el.classList.add('in'); }
    this.ringBox.on = false;
  }

  private retire(el: HTMLElement): void {
    el.classList.remove('in');
    el.classList.add('out');
    setTimeout(() => el.remove(), 230);
  }

  /** Snow sweeps over the screen, `mid` runs while everything is covered. */
  snowWipe(mid: () => void): void {
    this.wipe.classList.remove('go');
    void this.wipe.offsetWidth;
    this.wipe.classList.add('go');
    this.audio.play('uiSwipe');
    setTimeout(mid, 330);
  }

  toMode(): void { this.phase = 'menu'; this.gp = null; this.music('menu'); this.go(new ModeScreen(this)); }
  toCapy(): void { this.go(new CapyScreen(this)); }
  toSled(): void { this.go(new SledScreen(this)); }
  toTrack(): void { this.go(new TrackScreen(this)); }
  toSettings(back: () => void, overlay = false): void { const s = new SettingsScreen(this, back, overlay); if (overlay) this.openOverlay(s); else this.go(s); }
  toCredits(): void { this.go(new CreditsScreen(this)); }
  toPairing(): void { this.go(new PairScreen(this)); }

  /** After the phone is there. */
  afterPairing(): void { if (save().tutorial) this.toMode(); else this.go(new OfferScreen(this)); }

  chooseMode(m: Mode): void {
    store(d => { d.mode = m === 'tutorial' ? 'quick' : m; });
    this.gp = m === 'gp' ? { round: 0, points: new Map(), last: new Map(), seed: (Math.random() * 1e9) | 0 } : null;
    this.toCapy();
  }

  async startTutorial(): Promise<void> {
    store(d => { d.tutorial = true; });
    await this.startRace({ mode: 'tutorial', track: 'peak', difficulty: 'easy', player: structuredClone(save().choice) });
  }

  raceFromMenu(): void {
    const s = save();
    const mode: Mode = this.gp ? 'gp' : s.mode === 'trial' ? 'trial' : 'quick';
    const track: TrackId = this.gp ? TRACKS[this.gp.round].id as TrackId : s.track;
    void this.startRace({
      mode, track, difficulty: s.difficulty, player: structuredClone(s.choice), round: this.gp?.round, seed: this.gp?.seed,
      ghost: mode === 'trial' ? loadGhost(track) : null,
    });
  }

  async startRace(cfg: RaceConfig): Promise<void> {
    if (this.phase === 'loading') return;
    this.lastConfig = cfg;
    this.phase = 'loading';
    this.root.classList.remove('noscene');
    const load = new LoadingScreen(this, cfg);
    this.audio.play('uiReady');
    const t0 = performance.now();
    this.snowWipe(() => this.go(load));
    await wait(420);
    if (this.game.racing) this.game.quitRace();
    this.stages.clear();
    this.link.setState({ screen: 'wait' });
    try {
      await Promise.all([
        this.game.startRace(cfg, p => load.progress(p)),
        this.audio.load('race').catch(() => {}),
        this.audio.load(cfg.track).catch(() => {}),      // so that the music is there on GO
      ]);
    } catch (e) {
      console.error(e);
      this.phase = 'menu';
      this.toMode();
      this.toast('That race would not load. Please try again.');
      return;
    }
    load.progress(1);
    await wait(Math.max(260, 1500 - (performance.now() - t0)));
    this.snowWipe(() => {
      load.leave(); load.el.remove();
      if (this.screen !== load) return;      // the race was left again in the meantime
      this.screen = null;
      this.phase = 'race';
      this.root.classList.add('racing');
      this.hudView.reset(cfg);
      this.link.releaseAll();
      this.link.setState({ screen: 'race' });
      if (this.link.state === 'lost' || (this.link.state !== 'connected' && !this.keyboard)) this.linkState(this.link.state);
    });
  }

  /** Leaves the race for a menu. */
  leaveRace(next: () => void): void {
    this.snowWipe(() => {
      this.game.quitRace();
      this.audio.stopWorld();
      this.audio.resume();
      this.root.classList.remove('racing');
      this.phase = 'menu';
      this.hudView.hide();
      this.tutorial.show('');
      this.closeOverlay();
      this.music('menu');
      next();
    });
  }

  /** From the results: the race still renders in the background until now. */
  leaveRaceTo(next: () => void): void {
    this.phase = 'menu';
    if (this.game.racing) this.game.quitRace();
    this.audio.stopWorld();
    next();
  }

  restartRace(): void {
    const c = this.lastConfig;
    if (!c) return;
    this.closeOverlay();
    this.hudView.hide();
    this.audio.stopWorld();
    this.audio.resume();
    if (c.mode === 'trial') c.ghost = loadGhost(c.track);
    void this.startRace(c);
  }

  // ---------------------------------------------------------------- called by the game

  hud(state: HudState): void { if (this.phase === 'race') this.hudView.update(state); }

  onPauseRequest(): void {
    if (this.phase !== 'race' || this.overlay) return;
    if (this.link.state === 'lost') this.openReconnect(); else this.openPause();
  }

  onTutorial(step: '' | 'steer' | 'drift' | 'item' | 'jump' | 'done'): void {
    this.tutorial.show(step);
    if (step === 'done') setTimeout(() => { if (this.phase === 'race' && this.lastConfig?.mode === 'tutorial') this.leaveRace(() => this.toMode()); }, 2600);
  }

  onPodium(summary: RaceSummary): void {
    if (summary.config.mode === 'tutorial') return;
    this.phase = 'podium';
    this.closeOverlay();
    this.hudView.hide(true);
    this.link.setState({ screen: 'menu', item: null, itemReady: false });
    this.go(new PodiumScreen(this, summary));
  }

  onRaceEnd(summary: RaceSummary): void {
    if (summary.config.mode === 'tutorial') { if (this.phase !== 'menu') this.leaveRace(() => this.toMode()); return; }
    this.phase = 'podium';
    this.hudView.hide();
    this.root.classList.remove('racing');
    const out: RaceOutcome = bookRace(summary);
    if (this.gp && summary.config.mode === 'gp') {
      this.gp.last = new Map(this.gp.points);
      for (const r of summary.results) this.gp.points.set(r.capy, (this.gp.points.get(r.capy) ?? 0) + (GP_POINTS[r.place - 1] ?? 0));
    }
    this.audio.music.play('results');
    this.link.setState({ screen: 'menu', item: null, itemReady: false });
    this.go(new ResultsScreen(this, summary, out));
  }

  // ---------------------------------------------------------------- pause and lost phone

  private openPause(): void {
    this.game.pause(true);
    this.audio.suspend();
    this.audio.play('uiPause');
    this.hudView.veil(true);
    this.openOverlay(new PauseScreen(this));
  }

  private openReconnect(): void {
    this.game.pause(true);
    this.audio.suspend();
    this.hudView.veil(true);
    this.openOverlay(new ReconnectScreen(this));
  }

  /** 3-2-1 and on with the race. */
  resumeRace(): void {
    if (this.resuming) return;
    this.closeOverlay();
    this.hudView.veil(false);
    this.link.setState({ screen: 'race' });
    let n = 3;
    const step = (): void => {
      if (this.overlay || this.phase !== 'race') { this.resuming = 0; return; }        // paused again meanwhile
      if (n > 0) { this.hudView.count(n--); this.audio.play('count'); this.resuming = setTimeout(step, 620) as unknown as number; return; }
      this.resuming = 0;
      this.hudView.count(-1);
      this.audio.resume();
      this.audio.play('uiResume');
      this.link.releaseAll();
      this.game.pause(false);
    };
    this.resuming = setTimeout(step, 120) as unknown as number;
  }

  /** The phone link changed. */
  linkState(s: LinkState): void {
    (this.screen as { link?(s: LinkState): void } | null)?.link?.(s);
    (this.overlay as { link?(s: LinkState): void } | null)?.link?.(s);
    if (s === 'connected') { this.applyAccent(); this.audio.play('uiPaired'); return; }
    if (s !== 'lost' || !this.ready) return;
    if (this.phase === 'race') { if (!(this.overlay instanceof ReconnectScreen)) { this.cancelResume(); this.openReconnect(); } }
    else if (this.phase === 'menu' && !(this.screen instanceof PairScreen) && !(this.screen instanceof TitleScreen) && !this.keyboard) this.openOverlay(new ReconnectScreen(this));
  }
  private cancelResume(): void { clearTimeout(this.resuming); this.resuming = 0; this.hudView.count(-1); }

  get inRace(): boolean { return this.phase === 'race'; }

  // ---------------------------------------------------------------- input

  /** A phone button. Returns true if a menu used it. */
  press(b: Button): boolean {
    const s = this.current;
    if (this.phase === 'race' && !this.overlay) {
      if (b === 'pause') { this.onPauseRequest(); return true; }
      return false;
    }
    if (!s || performance.now() < this.locked) return true;
    if (b === 'drift' || b === 'confirm') this.confirm();
    else if (b === 'item' || b === 'back') this.back();
    else if (b === 'pause' && this.overlay) this.back();
    return true;
  }

  private confirm(): void {
    const s = this.current;
    if (!s) return;
    const el = s.nav.item?.el;
    if (s.confirm()) { this.link.haptic(16); if (el) { el.classList.add('press'); setTimeout(() => el.classList.remove('press'), 150); } }
  }
  private back(): void { this.current?.back(); }

  private move(d: Dir): void {
    const s = this.current;
    if (!s) return;
    if (s.nav.move(d)) { this.audio.play('uiMove', { pan: d === 'left' ? -0.15 : d === 'right' ? 0.15 : 0 }); this.link.haptic(9); }
  }

  /** True once a key was used: tests play without a phone. */
  keyboard = false;
  private readonly onKey = (e: KeyboardEvent): void => {
    const dirs: Record<string, Dir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
    if (this.phase === 'race' && !this.overlay) { if (e.key === 'Escape') { this.keyboard = true; this.onPauseRequest(); } return; }
    const d = dirs[e.key];
    if (d) { this.keyboard = true; this.stick.key = d; e.preventDefault(); }
    if (e.repeat) return;
    if (e.key === 'Enter') { this.keyboard = true; this.confirm(); e.preventDefault(); }
    if (e.key === 'Escape') { this.keyboard = true; this.back(); }
  };
  private readonly onKeyUp = (e: KeyboardEvent): void => { if (e.key.startsWith('Arrow')) this.stick.key = null; };

  /** Tapping a menu item on the tablet works too, but is never needed. */
  private readonly onClick = (e: MouseEvent): void => {
    const s = this.current;
    if (!s) return;
    const t = e.target as Node;
    for (const r of s.nav.rows) for (const it of r.items) if (it.el.contains(t)) {
      const was = s.nav.item;
      s.nav.to(it);
      if (was !== it) it.focus?.();
      this.confirm();
      return;
    }
    if (s instanceof TitleScreen) s.confirm();
  };

  // ---------------------------------------------------------------- odds and ends

  /** First tap: sound, fullscreen, screen stays on. Needs a real touch, so it is called from the event itself. */
  unlock(): void {
    this.ready = true;
    void this.audio.unlock();
    void this.audio.load('menu').then(() => this.music('menu')).catch(() => {});
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen({ navigationUI: 'hide' }).then(() => (screen.orientation as unknown as { lock?(o: string): Promise<void> }).lock?.('landscape')).catch(() => {});
    }
    void this.keepAwake();
    void this.stages.prepare('wardrobe');
  }
  private async keepAwake(): Promise<void> {
    try { this.wake = await (navigator as unknown as { wakeLock?: { request(t: string): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen') ?? null; } catch { /* not allowed right now */ }
  }

  music(id: 'menu' | 'podium' | 'results'): void { this.audio.music.play(id); }

  applyAccent(): void {
    const c = color(save().choice.outfit.color), st = this.root.style;
    st.setProperty('--accent', c.ui);
    st.setProperty('--accent-ink', inkOn(c.ui));
    st.setProperty('--c', c.main);
    st.setProperty('--c2', c.light);
    st.setProperty('--cord', `url(${cordImage(c.ui, c.light)}) ${CORD_SLICE}`);
    this.link.setState({ accent: c.ui });
  }

  toast(text: string): void {
    const t = h('div', 'toast', text);
    this.root.append(t);
    setTimeout(() => t.remove(), 3600);
  }

  get vibrates(): boolean { return this.link.phone?.vibrate ?? true; }
  sfx(n: SfxName): void { this.audio.play(n); }

  // ---------------------------------------------------------------- every frame

  private readonly frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0.016);
    this.last = now;
    this.link.tick(performance.now());
    const s = this.current;
    if (this.phase === 'race' && !this.overlay) { this.showRing(null, dt); return; }
    if (!s) { this.showRing(null, dt); return; }
    const d = this.stick.step(dt, this.link);
    if (d && performance.now() >= this.locked) this.move(d);
    s.update(dt, now / 1000);
    this.showRing(s.nav.item?.el ?? null, dt);
  };

  /** The wool cord glides to the highlighted element. */
  private showRing(el: HTMLElement | null, dt: number): void {
    const b = this.ringBox;
    if (!el || !el.isConnected) { if (b.on || this.ring.classList.contains('on')) { this.ring.classList.remove('on'); b.on = false; } return; }
    const r = el.getBoundingClientRect(), k = b.on ? 1 - Math.exp(-dt * 26) : 1;
    if (!r.width) return;
    b.x += (r.left - b.x) * k; b.y += (r.top - b.y) * k; b.w += (r.width - b.w) * k; b.h += (r.height - b.h) * k;
    const st = this.ring.style;
    st.transform = `translate(${b.x.toFixed(1)}px,${b.y.toFixed(1)}px)`;
    st.width = `${b.w.toFixed(1)}px`; st.height = `${b.h.toFixed(1)}px`;
    if (!b.on) { b.on = true; this.ring.classList.add('on'); }
    const kind = el.dataset.ring ?? '';
    if (this.ring.dataset.kind !== kind) this.ring.dataset.kind = kind;
  }

  get trackCount(): number { return TRACKS.length; }
  get settings() { return getSettings(); }
}

export const wait = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));
export { getSettings, onSettings } from './save';

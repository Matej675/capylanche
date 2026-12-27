// Shows any menu screen with a pretend game: dev/ui.html?s=capy  (never shipped)
//   s       boot title pair pair2 offer mode capy sled track trial loading hud count go warn yeti final banner tut-steer tut-drift tut-item
//           tut-jump tut-done podium results results-unlock results-trial gp gpfinal pause settings settings-race reconnect credits reset   or `flow` for the real start
//   place   1..8       live=1 keeps rendering the 3D scene (default: a few frames, then it stops)      scene=0 no 3D       t seconds of scene time
//   capy, hat, scarf, color, sled   overrides
import { AudioEngine } from '../src/audio/AudioEngine';
import { HostLink } from '../src/net/HostLink';
import { Pipeline } from '../src/render/Pipeline';
import type { Stage } from '../src/stage/types';
import type { GameApi, HudState, RaceConfig, RaceSummary } from '../src/game/types';
import { CAPYS, color, type ItemId } from '../src/shared/roster';
import { Ui } from '../src/ui/Ui';
import { host } from '../src/stage/Diorama';
import type { Game } from '../src/game/Game';
import { save, store } from '../src/ui/save';
import { BootScreen, TitleScreen } from '../src/ui/screens/Title';
import { PairScreen } from '../src/ui/screens/Pair';
import { OfferScreen } from '../src/ui/screens/Mode';
import { LoadingScreen } from '../src/ui/screens/Loading';
import { GpFinalScreen } from '../src/ui/screens/Results';

const q = new URLSearchParams(location.search), S = q.get('s') ?? 'flow', place = Number(q.get('place') ?? 2);
const w = window as unknown as { READY: boolean; ui: Ui; stage: Stage | null; pipeline: Pipeline; step(sec: number): void };
w.READY = false;

if (S !== 'flow') { localStorage.clear(); store(d => { d.tutorial = true; d.stats.races = q.get('fresh') ? 1 : 4; d.stats.routes = ['cave', 'mine']; d.stats.wins = q.get('fresh') ? 0 : 1; if (!q.get('fresh')) d.records = { 'peak|race|easy': { time: 142.37, capy: 'miso', sled: 'classic' }, 'peak|trial': { time: 139.02, capy: 'miso', sled: 'bob' } }; }); }
store(d => {
  const c = d.choice as unknown as Record<string, unknown>, o = d.choice.outfit as unknown as Record<string, unknown>;
  for (const k of ['capy', 'sled']) if (q.get(k)) c[k] = q.get(k);
  for (const k of ['hat', 'scarf', 'color']) if (q.get(k)) o[k] = q.get(k);
});

// ---------------------------------------------------------------- pretend game
const hud: HudState = { visible: true, place, total: 8, item: (q.get('item') as ItemId) ?? 'rpg', roulette: 0, itemArmed: false, time: 73.4, kmh: 94, boosting: false, driftLevel: 0, driftCharge: 0, avalanche: -1, chasers: [], racers: [], warn: 0, warnSide: 0, warnKind: 'rocket', countdown: -1, finalStretch: false, finalText: false, finished: false, ghostDelta: NaN, banner: '' };
let timer = 0;
const game: GameApi = {
  racing: false,
  async startRace(cfg, onProgress) {
    for (let i = 0; i <= 10; i++) { onProgress(i / 10); await new Promise(r => setTimeout(r, 90)); }
    this.racing = true;
    hud.racers = racers(cfg);
    let t = 0;
    clearInterval(timer);
    timer = window.setInterval(() => {
      t += 0.05; hud.time = t; hud.countdown = t < 3 ? 3 - Math.floor(t) : t < 3.8 ? 0 : -1; hud.kmh = 80 + Math.sin(t) * 20;
      hud.roulette = t > 5 && t < 6.2 ? (t - 5) / 1.2 : 0; hud.item = t > 6.2 && t < 9 ? 'grenade' : null;
      for (const r of hud.racers) r.u = Math.min(1, r.u + 0.002);
      ui.hud(hud);
      if (t > 14) { clearInterval(timer); ui.onPodium(summary(cfg)); }
    }, 50);
  },
  pause() {}, quitRace() { this.racing = false; clearInterval(timer); }, skip() { ui.onRaceEnd(summary(ui.lastConfig!)); },
};
function racers(cfg: RaceConfig): HudState['racers'] {
  const ids = [cfg.player.capy, ...CAPYS.map(c => c.id).filter(i => i !== cfg.player.capy)], order = [0.44, 0.47, 0.455, 0.40, 0.385, 0.36, 0.33, 0.29];
  return ids.map((id, i) => ({ capy: id, color: color(i ? CAPYS.find(c => c.id === id)!.outfit.color : save().choice.outfit.color).ui, u: order[i], isPlayer: i === 0, place: i === 0 ? place : i + 1 }));
}
function summary(cfg: RaceConfig): RaceSummary {
  const ids = CAPYS.map(c => c.id).filter(i => i !== cfg.player.capy), results: RaceSummary['results'] = [];
  for (let p = 1; p <= 8; p++) { const me = p === place, id = me ? cfg.player.capy : ids.shift()!, d = CAPYS.find(c => c.id === id)!; results.push({ place: p, capy: id, outfit: me ? cfg.player.outfit : d.outfit, sled: me ? cfg.player.sled : d.sled, time: 136.2 + p * 1.93 + (p * p * 7 % 5) / 7, isPlayer: me }); }
  if (cfg.mode === 'trial') results.length = 0;
  return { config: cfg, results, playerPlace: place, playerTime: cfg.mode === 'trial' ? 137.55 : results[place - 1].time, stats: { tricks: 4, driftBoosts: 9, hitsGiven: 2, hitsTaken: 1, routes: S.includes('unlock') ? ['lake'] : ['cave'], topKmh: 143 }, ghost: null };
}

// ---------------------------------------------------------------- picture behind the menus
const pipeline = new Pipeline(document.getElementById('view') as HTMLCanvasElement, true);
host.game = { pipe: w.pipeline } as unknown as Game;
let stage: Stage | null = null, clock = Number(q.get('t') ?? 2), frames = 0;
const draw = (): void => { if (!stage) return; pipeline.resize(innerWidth, innerHeight, 1); pipeline.render(stage.scene, stage.camera, stage.look, clock); };
const advance = (sec: number): void => { for (let i = 0; i < sec * 30; i++) { clock += 1 / 30; stage?.update(1 / 30, clock); } };
w.step = sec => { advance(sec); draw(); };
const live = q.get('live') === '1', noscene = q.get('scene') === '0';
const loop = (): void => { if (stage && !noscene && (live || frames < 2)) { if (live) advance(1 / 30); else if (!frames) advance(2.5); draw(); frames++; } requestAnimationFrame(loop); };
requestAnimationFrame(loop);

// ---------------------------------------------------------------- go
const link = new HostLink(), audio = new AudioEngine();
link.code = 'K7PM';
if (S === 'flow') link.start(); else link.state = S === 'pair' || S === 'title' ? 'waiting' : S === 'reconnect' ? 'lost' : 'connected';
const ui = new Ui({ root: document.getElementById('ui') as HTMLElement, link, audio, game, stage: { set(s) { stage = w.stage = s; frames = 0; } } });
w.ui = ui; w.pipeline = pipeline;
const cfg = (mode: RaceConfig['mode']): RaceConfig => ({ mode, track: 'peak', difficulty: 'easy', player: structuredClone(save().choice) });
const race = (o: Partial<HudState> = {}, mode: RaceConfig['mode'] = 'quick'): void => {
  const u = ui as unknown as { phase: string; screen: null }; u.phase = 'race'; ui.lastConfig = cfg(mode); ui.root.classList.add('racing');
  ui.hudView.reset(ui.lastConfig); hud.racers = racers(ui.lastConfig); Object.assign(hud, o); ui.hud(hud);
  document.body.style.background = 'url(../.shots/hudbg.jpg) center/cover #9fb8cf';
};
const loopStart = (): void => { requestAnimationFrame((ui as unknown as { frame: FrameRequestCallback }).frame); };
const flows: Record<string, () => void> = {
  flow: () => ui.start(),
  boot: () => { const b = new BootScreen(ui); ui.go(b); b.progress(0.6); },
  title: () => ui.go(new TitleScreen(ui)), pair: () => ui.go(new PairScreen(ui)), pair2: () => { link.state = 'waiting'; ui.go(new PairScreen(ui)); setTimeout(() => { link.state = 'connected'; ui.linkState('connected'); }, 400); },
  offer: () => ui.go(new OfferScreen(ui)), mode: () => ui.toMode(), capy: () => ui.toCapy(), sled: () => ui.toSled(), track: () => ui.toTrack(),
  trial: () => { store(d => { d.mode = 'trial'; }); ui.toTrack(); },
  loading: () => { const l = new LoadingScreen(ui, cfg('quick')); ui.go(l); l.progress(0.55); },
  hud: () => race(), count: () => race({ countdown: 3 }), go: () => race({ countdown: 0 }), warn: () => race({ warn: 0.7, warnSide: -0.4 }), yeti: () => race({ warn: 0.9, warnSide: 0.3, warnKind: 'yeti', place: 1 }),
  spin: () => race({ roulette: 0.4 }), shield: () => race({ item: 'yuzu', itemArmed: true }), boost: () => race({ boosting: true, kmh: 146 }), ghost: () => race({ ghostDelta: -0.8 }, 'trial'),
  final: () => race({ finalStretch: true }), banner: () => race({ banner: 'Frozen lake' }),
  podium: () => { race(); ui.onPodium(summary(cfg('quick'))); }, results: () => { race(); ui.onRaceEnd(summary(cfg('quick'))); }, 'results-unlock': () => { race(); ui.onRaceEnd(summary(cfg('quick'))); }, 'results-trial': () => { race(); ui.onRaceEnd(summary(cfg('trial'))); },
  gp: () => { race({}, 'gp'); ui.gp = { round: 0, points: new Map(), last: new Map(), seed: 1 }; ui.onRaceEnd(summary({ ...cfg('gp'), round: 0 })); },
  gpfinal: () => ui.go(new GpFinalScreen(ui, new Map(CAPYS.map((c, i) => [c.id, 27 - i * 3])))),
  pause: () => { race(); ui.onPauseRequest(); }, settings: () => ui.toSettings(() => ui.toMode()), 'settings-race': () => { race(); ui.onPauseRequest(); ui.toSettings(() => {}, true); },
  reconnect: () => { race(); ui.onPauseRequest(); }, credits: () => ui.toCredits(),
};
for (const s of ['steer', 'drift', 'item', 'jump', 'done'] as const) flows[`tut-${s}`] = () => { race({}, 'tutorial'); ui.onTutorial(s); };
await Promise.all([document.fonts.load('40px Capy'), document.fonts.load('800 24px Round')]);
if (S !== 'flow') loopStart();
flows[S]?.();
// ready once pictures are in and the 3D scene has drawn
const t0 = performance.now();
const check = (): void => { const need = !noscene && ui.stages && document.querySelector('.noscene') === null ? !stage || frames >= 2 : true; if (need && performance.now() - t0 > 900) w.READY = true; else setTimeout(check, 100); };
check();

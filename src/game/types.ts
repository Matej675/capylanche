// Contract between the game (race session), the menus and the HUD.
import type { CapyId, ItemId, Outfit, SledId } from '../shared/roster';
import type { Difficulty } from '../tuning';

export type TrackId = 'peak' | 'aurora' | 'smoking';
export type Mode = 'quick' | 'gp' | 'trial' | 'tutorial';

export interface PlayerChoice { capy: CapyId; outfit: Outfit; sled: SledId }

export interface RaceConfig {
  mode: Mode;
  track: TrackId;
  difficulty: Difficulty;
  player: PlayerChoice;
  /** Grand Prix: round 0.. and rival line-up is kept between rounds. */
  round?: number;
  seed?: number;
  /** Time Trial: best run to race against. */
  ghost?: Float32Array | null;
}

export interface HudRacer { capy: CapyId; color: string; u: number; isPlayer: boolean; place: number }

/** Filled by the race every frame. The HUD only reads. */
export interface HudState {
  visible: boolean;
  place: number; total: number;
  item: ItemId | null;
  /** 0 = no roulette, otherwise 0..1 progress. */
  roulette: number;
  /** Yuzu shield is active and a second tap throws it. */
  itemArmed: boolean;
  time: number;
  kmh: number;
  boosting: boolean;
  /** 0..3 */
  driftLevel: number; driftCharge: number;
  racers: HudRacer[];            // u = 0 summit .. 1 village
  /** rivals right behind: x = -1 left .. 1 right on the screen, near = 0 far .. 1 on your heels (0 = not shown) */
  chasers: { capy: CapyId; color: string; x: number; near: number }[];
  /** where the avalanche is on the same line, -1 = none */
  avalanche: number;
  /** >0 while a rocket (or the yeti) is coming from behind, 1 = very close. side -1..1 */
  warn: number; warnSide: number; warnKind: 'rocket' | 'yeti' | 'powder';
  /** 3,2,1 during the countdown, 0 = GO flash, -1 = nothing. */
  countdown: number;
  finalStretch: boolean;
  /** the banner, shown when the village comes into view */
  finalText: boolean;
  finished: boolean;
  /** Time Trial: difference to the ghost in seconds, NaN when there is none. */
  ghostDelta: number;
  /** Section name flash, '' = none. */
  banner: string;
}

export interface RaceResult {
  place: number; capy: CapyId; outfit: Outfit; sled: SledId; time: number; isPlayer: boolean;
}
export interface RaceSummary {
  config: RaceConfig;
  results: RaceResult[];         // sorted by place
  playerPlace: number; playerTime: number;
  /** For unlocks and statistics. */
  stats: { tricks: number; driftBoosts: number; hitsGiven: number; hitsTaken: number; routes: string[]; topKmh: number };
  /** Time Trial recording: x,y,z,yaw,... packed by the game, opaque to the menus. */
  ghost: Float32Array | null;
}

/** What the menus can ask the game to do. Implemented in src/game. */
export interface GameApi {
  /** Loads (behind the loading screen the menus show) and starts. Resolves when the first frame is ready. onProgress 0..1. */
  startRace(cfg: RaceConfig, onProgress: (p: number) => void): Promise<void>;
  pause(on: boolean): void;
  /** Leaves the race and frees it. */
  quitRace(): void;
  /** Skip the camera sweep / podium. */
  skip(): void;
  racing: boolean;
}

/** What the game tells the menus. Implemented by the UI. */
export interface UiApi {
  hud(state: HudState): void;
  /** Player asked for a pause (phone button) or the phone was lost. */
  onPauseRequest(): void;
  /** Podium is over: show the results. */
  onRaceEnd(summary: RaceSummary): void;
  /** Podium scene started: hide the HUD, show big placement text. */
  onPodium(summary: RaceSummary): void;
  /** Tutorial step to illustrate, '' = hide. */
  onTutorial(step: '' | 'steer' | 'drift' | 'item' | 'jump' | 'done'): void;
}

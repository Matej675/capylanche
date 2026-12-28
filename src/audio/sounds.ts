// Every sound the game can ask for, with how it is played. The recordings themselves live in public/audio/*.pak
// (built by tools/audio, indexed by bank.gen.ts). Loudness is balanced here, not in the game code.

export type Bus = 'sfx' | 'ui' | 'voice';

export interface SfxDef {
  bus: Bus;
  /** Linear gain on top of the already normalised file. */
  gain: number;
  /** 0..10. When all voices are busy the least important one is replaced. */
  pri: number;
  /** Most copies of this sound at once. */
  max: number;
  /** Shortest time between two starts, in seconds. */
  gap: number;
  /** Distance in metres at which it plays at full volume. */
  ref: number;
  /** Beyond this distance it is not started at all. */
  far: number;
  /** Random playback rate spread, 0.05 = +-5%. */
  jitter: number;
  /** Lowers the music for a moment: [amount 0..1, seconds]. Scaled by how close the sound is. */
  duck?: [number, number];
}

const d = (gain: number, pri: number, o: Partial<SfxDef> = {}): SfxDef =>
  ({ bus: 'sfx', gain, pri, max: 3, gap: 0.04, ref: 9, far: 140, jitter: 0.05, ...o });
const ui = (gain: number, o: Partial<SfxDef> = {}): SfxDef =>
  ({ bus: 'ui', gain, pri: 8, max: 3, gap: 0.03, ref: 10, far: 1e9, jitter: 0.02, ...o });

export const SFX = {
  // --- sled handling
  driftStart: d(0.6, 4, { gap: 0.1 }),
  driftLevel1: d(0.58, 6, { max: 2, jitter: 0.02 }),
  driftLevel2: d(0.68, 6, { max: 2, jitter: 0.02, duck: [0.12, 0.2] }),
  driftLevel3: d(0.78, 7, { max: 2, jitter: 0.02, duck: [0.24, 0.26] }),
  boostSmall: d(0.62, 6, { max: 3 }),
  boostMedium: d(0.72, 6, { max: 3 }),
  boostBig: d(0.85, 7, { max: 3 }),
  startBoost: d(0.9, 8, { max: 2, jitter: 0.02 }),
  slipstream: d(0.6, 5, { max: 2 }),
  sling: d(0.75, 6, { max: 2 }),
  hop: d(0.45, 3, { gap: 0.08 }),
  jump: d(0.62, 5),
  trick: d(0.62, 5),
  landSoft: d(0.6, 4),
  landHard: d(0.85, 6),
  wobble: d(0.6, 5, { max: 2, gap: 0.3 }),
  nearMiss: d(0.55, 3, { gap: 0.4 }),
  // --- contact
  bumpWood: d(0.75, 6, { gap: 0.08 }),
  bumpMetal: d(0.62, 6, { gap: 0.08 }),
  bumpRubber: d(0.7, 6, { gap: 0.08 }),
  bumpHeavy: d(0.9, 7, { gap: 0.08 }),
  wallHit: d(0.75, 6, { gap: 0.12 }),
  wallScrape: d(0.55, 4, { gap: 0.18, max: 2 }),
  tumble: d(0.75, 6, { max: 2, gap: 0.2 }),
  // --- crates and items
  cratePickup: d(0.72, 7),
  rouletteTick: ui(0.4, { gap: 0.02, max: 4 }),
  itemReady: ui(0.62),
  rpgLaunch: d(0.95, 9, { ref: 14, far: 260, duck: [0.25, 0.35] }),
  rocketWarning: ui(0.6, { pri: 9, max: 2, jitter: 0 }),
  explosion: d(1.0, 10, { max: 4, ref: 20, far: 700, jitter: 0.06, duck: [0.55, 0.9] }),
  explosionFar: d(0.6, 6, { max: 3, ref: 90, far: 900, jitter: 0.08 }),
  explosionEcho: d(0.5, 3, { max: 2, gap: 0.5, ref: 60, far: 900, jitter: 0.05 }),
  grenadeThrow: d(0.6, 5),
  grenadeBounce: d(0.55, 4),
  grenadeBeep: d(0.55, 6, { max: 4, jitter: 0 }),
  boosterIgnite: d(0.95, 8, { max: 2, ref: 12, duck: [0.25, 0.4] }),
  boosterEnd: d(0.5, 4, { max: 2 }),
  harpoonFire: d(0.8, 7, { max: 2 }),
  harpoonHit: d(0.8, 7, { max: 2 }),
  harpoonSnap: d(0.75, 6, { max: 2 }),
  harpoonMiss: d(0.45, 4, { max: 2 }),
  springPlop: d(0.75, 6),
  splash: d(0.75, 6),
  shieldOn: d(0.65, 6, { max: 2 }),
  shieldBlock: d(0.85, 8, { max: 2 }),
  shieldThrow: d(0.65, 6, { max: 2 }),
  mateSlurp: d(0.8, 7, { max: 2 }),
  mateSigh: d(0.6, 5, { bus: 'voice', max: 2 }),
  yetiHorn: d(0.95, 10, { max: 1, gap: 1, ref: 60, far: 1200, jitter: 0, duck: [0.5, 1.8] }),
  yetiRoar: d(1.0, 10, { max: 1, gap: 0.8, ref: 30, far: 700, duck: [0.45, 1.2] }),
  yetiStep: d(0.8, 6, { gap: 0.15, ref: 18, far: 220 }),
  yetiSwat: d(0.95, 9, { max: 2, ref: 18, far: 300, duck: [0.35, 0.5] }),
  // --- mountain events
  iceCrackSmall: d(0.6, 5, { gap: 0.1, ref: 14 }),
  iceCrackBig: d(0.9, 8, { gap: 0.2, ref: 25, far: 350, duck: [0.25, 0.6] }),
  iceShatter: d(0.95, 8, { max: 2, ref: 25, far: 400, duck: [0.3, 0.6] }),
  bridgeCollapse: d(0.95, 8, { max: 1, gap: 1, ref: 28, far: 400, duck: [0.35, 1] }),
  snowSlab: d(0.95, 8, { max: 2, ref: 28, far: 400, duck: [0.3, 0.8] }),
  icicleFall: d(0.6, 5, { ref: 12 }),
  avalancheStart: d(1.0, 10, { max: 1, gap: 2, ref: 120, far: 2000, jitter: 0, duck: [0.6, 2.2] }),
  avalancheHit: d(0.95, 9, { max: 1, gap: 0.5, ref: 20 }),
  // --- village and race
  crowdBurst: d(0.7, 6, { max: 2, gap: 0.6, ref: 35, far: 300 }),
  villageBell: d(0.6, 4, { max: 2, gap: 0.4, ref: 60, far: 700, jitter: 0 }),
  fireworkLaunch: d(0.45, 4, { max: 3, ref: 45, far: 600, jitter: 0.1 }),
  fireworkBurst: d(0.75, 5, { max: 4, ref: 60, far: 900, jitter: 0.12 }),
  rescueWhistle: d(0.6, 6, { max: 1, gap: 0.6, jitter: 0.01 }),
  rescueDrop: d(0.6, 5, { max: 2 }),
  count: ui(0.85, { pri: 10, jitter: 0 }),
  go: ui(0.95, { pri: 10, jitter: 0, max: 1, gap: 0.5 }),
  placeUp: ui(0.5, { max: 2, gap: 0.12, jitter: 0.01 }),
  placeDown: ui(0.45, { max: 2, gap: 0.12, jitter: 0.01 }),
  finalCue: ui(0.8, { pri: 9, max: 1, gap: 2, jitter: 0, duck: [0.4, 1.2] }),
  // --- menus
  uiMove: ui(0.45, { max: 4, jitter: 0.04 }),
  uiConfirm: ui(0.65),
  uiBack: ui(0.55),
  uiError: ui(0.55, { gap: 0.15 }),
  uiReady: ui(0.8, { max: 1, gap: 0.2 }),
  uiUnlock: ui(0.8, { max: 1, gap: 0.5, jitter: 0, duck: [0.45, 1.6] }),
  uiPaired: ui(0.8, { max: 1, gap: 0.5, jitter: 0 }),
  uiPoof: ui(0.5, { jitter: 0.06 }),
  uiSwipe: ui(0.4, { jitter: 0.06 }),
  uiPause: ui(0.55, { max: 1 }),
  uiResume: ui(0.55, { max: 1 }),
  uiTick: ui(0.35, { gap: 0.02, max: 4 }),
  uiScore: ui(0.4, { gap: 0.02, max: 4, jitter: 0 }),
} satisfies Record<string, SfxDef>;

export type SfxName = keyof typeof SFX;

export type VoiceMood = 'happy' | 'hit' | 'surprised' | 'smug' | 'grunt' | 'trick' | 'sleepy' | 'cheer' | 'own';
export const VOICE_MOODS: VoiceMood[] = ['happy', 'hit', 'surprised', 'smug', 'grunt', 'trick', 'sleepy', 'cheer'];

export interface LoopDef { bus: Bus; gain: number; ref: number; roll: number; far: number }
const l = (gain: number, ref = 12, far = 160, roll = 1.1): LoopDef => ({ bus: 'sfx', gain, ref, roll, far });

export const LOOPS = {
  // surfaces, crossfaded by SledSound
  snow: l(0.55, 7, 60), powder: l(0.6, 7, 60), ice: l(0.55, 7, 60),
  rock: l(0.6, 8, 70), wood: l(0.65, 8, 70), rail: l(0.55, 9, 80), grind: l(0.5, 9, 80),
  // each sled has its own voice on top of the surface
  sledClassic: l(0.4, 6, 40), sledBob: l(0.45, 6, 40), sledRing: l(0.4, 6, 40),
  sledSkeleton: l(0.32, 6, 40), sledLog: l(0.5, 6, 40), sledTub: l(0.5, 6, 40),
  wind: l(0.6), drift: l(0.6, 8, 70), brake: l(0.7, 8, 70), charge: l(0.3, 7, 40), boost: l(0.55, 9, 80), boosters: l(0.8, 14, 160),
  // items
  rocketFly: l(0.9, 14, 260), harpoonReel: l(0.5, 9, 90), steam: l(0.4, 7, 60), shieldHum: l(0.28, 6, 40),
  rescueWinch: l(0.45, 10, 80),
  // world
  avalanche: l(0.88, 45, 900, 0.9), crowd: l(0.6, 30, 260), startWind: l(0.5), cave: l(0.55), mine: l(0.5), forest: l(0.4), village: l(0.45),
  hotSpring: l(0.45, 9, 90), groomer: l(0.85, 16, 190, 1.2),
} satisfies Record<string, LoopDef>;

export type LoopName = keyof typeof LOOPS;

export type TrackMusic = 'peak' | 'aurora' | 'smoking';
export type MusicId = 'menu' | 'podium' | 'results' | TrackMusic;
export type StingerName = 'countdown' | 'win' | 'finish' | 'record';
export type StemName = 'full' | 'base' | 'lead' | 'lead2' | 'intense' | 'avalanche' | 'ice' | 'village';
export type Surface = 'snow' | 'powder' | 'ice' | 'rock' | 'wood' | 'rail';
export type Space = 'open' | 'forest' | 'cave' | 'mine';

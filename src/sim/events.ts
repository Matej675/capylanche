// Everything the simulation tells the outside world (effects, sound, HUD, phone). Plain data, drained every frame.
import type { ItemId } from '../shared/roster';

export type SimEvent =
  | { type: 'countdown'; n: number }
  | { type: 'go' }
  | { type: 'startBoost'; id: number; quality: 'perfect' | 'good' | 'early' }
  | { type: 'hop'; id: number }
  | { type: 'driftStart'; id: number; dir: number }
  | { type: 'driftLevel'; id: number; level: number }
  | { type: 'driftEnd'; id: number; level: number }
  | { type: 'boost'; id: number; source: string; level: number; x: number; y: number; z: number }
  | { type: 'jump'; id: number; x: number; y: number; z: number; speed: number }
  | { type: 'land'; id: number; impact: number; air: number; x: number; y: number; z: number }
  | { type: 'trick'; id: number; trick: number; x: number; y: number; z: number }
  | { type: 'wobble'; id: number }
  | { type: 'wall'; id: number; strength: number; x: number; y: number; z: number; surf: string }
  | { type: 'bump'; a: number; b: number; slam: number; x: number; y: number; z: number }
  | { type: 'hit'; id: number; by: number; kind: 'spin' | 'tumble'; x: number; y: number; z: number }
  | { type: 'shieldBlock'; id: number; by: number; x: number; y: number; z: number }
  | { type: 'rescue'; id: number; reason: 'fall' | 'stuck'; x: number; y: number; z: number; fx: number; fy: number; fz: number }
  | { type: 'rescueHook'; id: number }
  | { type: 'rescueEnd'; id: number }
  | { type: 'route'; id: number; route: string }
  | { type: 'railStart'; id: number; x: number; y: number; z: number }
  | { type: 'railEnd'; id: number }
  | { type: 'slipstream'; id: number }
  | { type: 'overtake'; id: number; other: number; place: number }
  | { type: 'crate'; id: number; index: number; x: number; y: number; z: number }
  | { type: 'itemReady'; id: number; item: ItemId }
  | { type: 'itemUse'; id: number; item: ItemId; back: boolean; x: number; y: number; z: number }
  | { type: 'explosion'; x: number; y: number; z: number; size: number; by: number; ground: boolean }
  | { type: 'grenadeBounce'; x: number; y: number; z: number; speed: number }
  | { type: 'grenadeBeep'; x: number; y: number; z: number; left: number }
  | { type: 'rocketWarn'; id: number; on: boolean }
  | { type: 'harpoonHit'; id: number; target: number }
  | { type: 'harpoonMiss'; id: number }
  | { type: 'sling'; id: number; target: number }
  | { type: 'splash'; id: number; x: number; y: number; z: number }
  | { type: 'yetiAppear'; target: number; x: number; y: number; z: number }
  | { type: 'yetiSwat'; target: number; hit: boolean; x: number; y: number; z: number }
  | { type: 'yetiLeave' }
  | { type: 'event'; event: string; id: string; x: number; y: number; z: number }
  | { type: 'iceCrack'; level: number; x: number; y: number; z: number }
  | { type: 'section'; section: string }
  | { type: 'avalancheStart' }
  | { type: 'avalancheHit'; id: number }
  | { type: 'final' }
  | { type: 'finish'; id: number; place: number; time: number }
  | { type: 'raceEnd' };

export type EmitFn = (e: SimEvent) => void;

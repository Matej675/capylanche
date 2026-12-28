// How every kind of particle looks and moves. Colours are linear. Lit ones are multiplied with the scene light,
// glowing ones are written straight into the HDR image (above 1 = bloom).
import { FIRE, GLOW, LIT, type Preset } from './Particles';
import { CELL, LAYER } from './assets';

const P = (p: Preset): Preset => p;
const S = LAYER.SPRITES;

export const PRE = {
  // --- snow
  powder: P({ mode: LIT, layer: LAYER.SNOW, frames: [1, 13], life: [0.42, 0.8], size: [0.26, 1.15], color: [0.93, 0.95, 1.0], alpha: 0.62, fadeIn: 0.06, fadeOut: 0.25, erode: 0.45, drag: 2.1, gravity: 4.5, spin: 1.3, soft: 0.35, near: 1.9, sizeVar: 0.35 }),
  // fine snow thrown up by the runners: many small wisps drawn out along their flight, so they read as one plume and never as single balls
  spray: P({ mode: LIT, layer: LAYER.SNOW, frames: [3, 15], life: [0.28, 0.62], size: [0.10, 0.52], color: [0.93, 0.95, 1.0], alpha: 0.30, fadeIn: 0.08, fadeOut: 0.2, erode: 0.7, drag: 1.7, gravity: 4.8, stretch: 0.055, soft: 0.3, near: 2.2, sizeVar: 0.5 }),
  plume: P({ mode: LIT, layer: LAYER.SNOW, frames: [0, 14], life: [0.5, 0.95], size: [0.35, 1.7], color: [0.93, 0.95, 1.0], alpha: 0.78, fadeIn: 0.05, fadeOut: 0.3, erode: 0.5, drag: 1.7, gravity: 6.5, spin: 1.5, soft: 0.7, near: 1.9, sizeVar: 0.35, prio: 2 }),
  mist: P({ mode: LIT, layer: LAYER.SMOKE, frames: [3, 15], life: [0.7, 1.3], size: [0.5, 2.3], color: [0.93, 0.95, 1.0], alpha: 0.26, fadeIn: 0.2, fadeOut: 0.3, erode: 0.35, drag: 1.6, gravity: 0.4, spin: 0.7, soft: 1.0, near: 1.8, prio: 0 }),
  grains: P({ mode: LIT, layer: S, cell: CELL.grains, cells: 4, life: [0.32, 0.72], size: [0.16, 0.62], color: [1.0, 1.02, 1.06], alpha: 0.95, fadeIn: 0.02, fadeOut: 0.45, drag: 0.9, gravity: 13, spin: 2, stretch: 0.022, soft: 0.08, near: 1.4, ground: 2, sizeVar: 0.4 }),
  lump: P({ mode: LIT, layer: S, cell: CELL.clump, cells: 3, life: [0.4, 0.9], size: [0.07, 0.06], color: [0.96, 0.97, 1.0], alpha: 1, fadeIn: 0, fadeOut: 0.8, drag: 0.4, gravity: 16, spin: 9, ground: 1, bounce: 0.25, sizeVar: 0.6 }),
  // snow boiling along the ground in front of the wall: low, soft and thin, it only hides the line where the wall meets the slope
  roll: P({ mode: LIT, layer: LAYER.SMOKE, frames: [1, 14], life: [0.8, 1.6], size: [1.4, 4.6], color: [0.97, 0.985, 1.02], alpha: 0.40, fadeIn: 0.16, fadeOut: 0.35, erode: 0.7, drag: 0.5, gravity: 1.2, spin: 0.7, soft: 2.4, near: 1.4, curl: 1.6, prio: 2 }),
  // powder blown past the camera near the avalanche: wide fade into the ground
  airPuff: P({ mode: LIT, layer: LAYER.SNOW, frames: [2, 15], life: [0.6, 1.1], size: [0.6, 2.0], color: [0.93, 0.95, 1.0], alpha: 0.6, fadeIn: 0.12, fadeOut: 0.6, erode: 0.95, drag: 0.6, gravity: 2.0, spin: 1.2, soft: 2.0, near: 1.9, sizeVar: 0.35 }),
  gust: P({ mode: LIT, layer: LAYER.SMOKE, frames: [2, 14], life: [0.6, 1.2], size: [0.8, 2.6], color: [0.96, 0.98, 1.02], alpha: 0.34, fadeIn: 0.2, fadeOut: 0.35, erode: 0.7, drag: 0.4, gravity: 0.6, stretch: 0.11, soft: 2.2, near: 1.9, sizeVar: 0.35 }),
  haze: P({ mode: LIT, layer: LAYER.SMOKE, frames: [2, 14], life: [0.6, 1.2], size: [1.0, 3.0], color: [0.93, 0.95, 1.0], alpha: 0.42, fadeIn: 0.18, fadeOut: 0.35, erode: 0.4, drag: 0.4, gravity: 0.4, spin: 0.5, soft: 2.8, near: 1.7, sizeVar: 0.35 }),
  cloud: P({ mode: LIT, layer: LAYER.SMOKE, frames: [2, 15], life: [2.0, 3.4], size: [3.0, 9.0], color: [0.94, 0.96, 1.0], alpha: 0.5, fadeIn: 0.15, fadeOut: 0.55, erode: 0.75, drag: 0.5, gravity: -0.5, spin: 0.25, soft: 4.0, near: 1.25, curl: 1.5, prio: 2 }),
  burst: P({ mode: LIT, layer: LAYER.SNOW, frames: [0, 15], life: [0.7, 1.4], size: [0.5, 2.4], color: [0.93, 0.95, 1.0], alpha: 0.72, fadeIn: 0.03, fadeOut: 0.5, erode: 0.75, drag: 2.6, gravity: 2.2, spin: 1, soft: 1.6, near: 1.5, prio: 2 }),
  // --- hard bits
  iceDust: P({ mode: LIT, layer: S, cell: CELL.grains, cells: 4, life: [0.22, 0.5], size: [0.10, 0.42], color: [0.92, 1.04, 1.16], alpha: 0.9, fadeIn: 0.02, fadeOut: 0.4, drag: 1.0, gravity: 12, spin: 1, stretch: 0.05, soft: 0.08, near: 1.4, ground: 2, sizeVar: 0.5 }),
  iceChip: P({ mode: LIT, layer: S, cell: CELL.chips, cells: 4, life: [0.35, 0.8], size: [0.13, 0.10], color: [0.75, 1.0, 1.28], alpha: 0.95, fadeIn: 0, fadeOut: 0.6, drag: 0.6, gravity: 17, spin: 16, ground: 1, bounce: 0.35, sizeVar: 0.5 }),
  grit: P({ mode: LIT, layer: S, cell: CELL.grit, cells: 4, life: [0.3, 0.75], size: [0.10, 0.10], color: [0.20, 0.175, 0.16], alpha: 1, fadeIn: 0, fadeOut: 0.7, drag: 0.7, gravity: 17, spin: 14, ground: 1, bounce: 0.3, sizeVar: 0.6 }),
  dust: P({ mode: LIT, layer: LAYER.SMOKE, frames: [1, 14], life: [0.5, 1.0], size: [0.3, 1.3], color: [0.42, 0.38, 0.35], alpha: 0.42, fadeIn: 0.06, fadeOut: 0.3, erode: 0.4, drag: 2.0, gravity: 1, spin: 1, soft: 0.4, near: 1.8 }),
  drops: P({ mode: LIT, layer: S, cell: CELL.drops, cells: 2, life: [0.35, 0.8], size: [0.2, 0.55], color: [0.85, 1.05, 1.2], alpha: 0.9, fadeIn: 0, fadeOut: 0.5, drag: 0.5, gravity: 18, spin: 1, stretch: 0.025, ground: 2, near: 1.3 }),
  water: P({ mode: LIT, layer: LAYER.SNOW, frames: [0, 14], life: [0.3, 0.6], size: [0.25, 1.0], color: [0.80, 0.95, 1.05], alpha: 0.6, fadeIn: 0.03, fadeOut: 0.3, erode: 0.7, drag: 1.4, gravity: 13, spin: 1, stretch: 0.04, soft: 0.35, near: 1.6 }),
  // --- sparks
  spark: P({ mode: GLOW, layer: S, cell: CELL.spark, life: [0.18, 0.5], size: [0.022, 0.012], color: [11, 5.2, 1.6], alpha: 1, add: 1, fadeIn: 0, fadeOut: 0.6, drag: 0.7, gravity: 15, stretch: 0.03, minStretch: 5, ground: 1, bounce: 0.5, cool: true, near: 6 }),
  bigSpark: P({ mode: GLOW, layer: S, cell: CELL.spark, life: [0.5, 1.5], size: [0.055, 0.02], color: [14, 6.0, 1.5], alpha: 1, add: 1, fadeIn: 0, fadeOut: 0.55, drag: 0.55, gravity: 11, stretch: 0.045, minStretch: 5, ground: 1, bounce: 0.45, cool: true, prio: 2, near: 4 }),
  ember: P({ mode: GLOW, layer: S, cell: CELL.glow, life: [0.9, 2.6], size: [0.055, 0.03], color: [9, 2.6, 0.5], alpha: 1, add: 1, fadeIn: 0, fadeOut: 0.5, drag: 1.2, gravity: -0.9, curl: 5, cool: true }),
  iceSpark: P({ mode: GLOW, layer: S, cell: CELL.spark, life: [0.14, 0.36], size: [0.026, 0.014], color: [1, 1, 1], alpha: 1, add: 1, fadeIn: 0, fadeOut: 0.5, drag: 1.4, gravity: 9, stretch: 0.034, minStretch: 5, ground: 1, bounce: 0.4, near: 6, prio: 2 }),
  arc: P({ mode: GLOW, layer: S, cell: CELL.arc, cells: 4, life: [0.05, 0.10], size: [0.42, 0.52], color: [1, 1, 1], alpha: 1, add: 1, fadeIn: 0, fadeOut: 0.6, spin: 4, prio: 2 }),
  aura: P({ mode: GLOW, layer: S, cell: CELL.glow, life: [0.07, 0.10], size: [0.55, 0.6], color: [1, 1, 1], alpha: 1, add: 1, fadeIn: 0.2, fadeOut: 0.3, prio: 2, near: 0.9, soft: 0.55 }),
  glow: P({ mode: GLOW, layer: S, cell: CELL.glow, life: [0.1, 0.14], size: [1, 1.3], color: [1, 1, 1], alpha: 1, add: 1, fadeIn: 0, fadeOut: 0.1, prio: 4, sizeVar: 0, near: 0.5, soft: 0.5 }),
  // light inside a fireball: for its first third of a second it melts the single flames into one
  core: P({ mode: GLOW, layer: S, cell: CELL.glow, life: [0.30, 0.38], size: [0.8, 1.15], color: [1, 1, 1], alpha: 1, add: 1, fadeIn: 0, fadeOut: 0.12, prio: 5, sizeVar: 0, near: 0.5, soft: 0.5 }),
  flare: P({ mode: GLOW, layer: S, cell: CELL.flare, life: [0.10, 0.16], size: [1, 1.2], color: [1, 1, 1], alpha: 1, add: 1, fadeIn: 0, fadeOut: 0.1, prio: 4, sizeVar: 0, near: 0.4 }),
  streak: P({ mode: GLOW, layer: S, cell: CELL.streak, life: [0.12, 0.18], size: [1, 1.4], color: [1, 1, 1], alpha: 1, add: 1, fadeIn: 0, fadeOut: 0.1, prio: 4, sizeVar: 0, upright: true, near: 0.4 }),
  ringGlow: P({ mode: GLOW, layer: S, cell: CELL.ring, life: [0.24, 0.3], size: [0.3, 2.2], color: [1, 1, 1], alpha: 1, add: 1, fadeIn: 0, fadeOut: 0.05, prio: 3, sizeVar: 0, near: 0.6 }),
  muzzle: P({ mode: GLOW, layer: S, cell: CELL.muzzle, cells: 2, life: [0.05, 0.08], size: [0.8, 1.1], color: [12, 7, 2.6], alpha: 1, add: 1, fadeIn: 0, fadeOut: 0.3, prio: 3 }),
  twinkle: P({ mode: GLOW, layer: S, cell: CELL.flare, life: [0.25, 0.7], size: [0.16, 0.05], color: [2.2, 3.4, 4.4], alpha: 1, add: 1, fadeIn: 0.1, fadeOut: 0.3, drag: 2, gravity: 3, spin: 3 }),
  // --- fire and smoke
  fireball: P({ mode: FIRE, layer: LAYER.FIRE_A, frames: [0.6, 14.5], framePow: 1.0, life: [1.1, 1.45], size: [3.3, 4.9], grow: 0.24, color: [0.30, 0.27, 0.25], alpha: 1, fadeIn: 0, fadeOut: 0.6, erode: 0.35, drag: 2, lift: 2.2, spin: 0.25, soft: 1.8, near: 1.6, prio: 5, sizeVar: 0.08 }),
  fireRoll: P({ mode: FIRE, layer: LAYER.FIRE_B, frames: [0.3, 14.5], framePow: 1.12, life: [0.85, 1.5], size: [1.6, 3.4], grow: 0.28, color: [0.30, 0.27, 0.25], alpha: 1, fadeIn: 0, fadeOut: 0.55, erode: 0.35, drag: 5.4, lift: 3.4, spin: 0.7, soft: 1.5, near: 1.7, prio: 4 }),
  flame: P({ mode: FIRE, layer: LAYER.FLAME, loop: 26, life: [0.14, 0.28], size: [0.42, 0.16], grow: 1, color: [0, 0, 0], alpha: 1, add: 1, heat: 1.3, fadeIn: 0.08, fadeOut: 0.25, spin: 3, near: 1.5, prio: 2 }),
  flameTint: P({ mode: GLOW, layer: LAYER.FLAME, loop: 26, life: [0.12, 0.24], size: [0.40, 0.14], grow: 1, color: [1, 1, 1], alpha: 1, add: 1, fadeIn: 0.08, fadeOut: 0.2, spin: 3, near: 1.5, prio: 2 }),
  smokeCol: P({ mode: LIT, layer: LAYER.SMOKE, frames: [0, 14], framePow: 0.8, life: [2.8, 4.8], size: [1.3, 4.4], grow: 0.55, color: [0.165, 0.152, 0.145], alpha: 0.94, fadeIn: 0.05, fadeOut: 0.35, erode: 0.35, drag: 0.75, lift: 1.5, spin: 0.35, soft: 2.2, near: 1.9, curl: 1.3, prio: 3 }),
  smokeTrail: P({ mode: LIT, layer: LAYER.SMOKE, frames: [5, 14], life: [1.15, 1.8], size: [0.24, 1.5], grow: 0.5, color: [0.62, 0.60, 0.59], alpha: 0.85, fadeIn: 0.03, fadeOut: 0.65, erode: 0.16, drag: 2.0, lift: 0.8, spin: 1.1, near: 1.6, curl: 2.6, prio: 2, soft: 0.3 }),
  smokeThin: P({ mode: LIT, layer: LAYER.SMOKE, frames: [2, 15], life: [0.7, 1.3], size: [0.12, 0.62], color: [0.15, 0.14, 0.135], alpha: 0.5, fadeIn: 0.1, fadeOut: 0.25, erode: 0.4, drag: 1.6, lift: 1.6, spin: 1.2, near: 2.2, curl: 2, soft: 0.15 }),
  steam: P({ mode: LIT, layer: LAYER.SMOKE, frames: [3, 15], life: [1.2, 2.4], size: [0.35, 1.5], color: [0.95, 0.97, 1.0], alpha: 0.30, fadeIn: 0.25, fadeOut: 0.3, erode: 0.35, drag: 0.8, lift: 1.1, spin: 0.6, near: 1.8, curl: 1.4, soft: 1.5, prio: 0 }),
  // --- party
  confetti: P({ mode: LIT, layer: S, cell: CELL.confetti, cells: 2, life: [2.6, 4.4], size: [0.085, 0.085], color: [1, 1, 1], alpha: 1, fadeIn: 0, fadeOut: 0.85, drag: 1.7, gravity: 4.2, spin: 9, curl: 9, ground: 3, near: 34 }),
  star: P({ mode: GLOW, layer: S, cell: CELL.spark, life: [1.0, 1.9], size: [0.13, 0.05], color: [1, 1, 1], alpha: 1, add: 1, fadeIn: 0, fadeOut: 0.35, drag: 1.25, gravity: 3.4, stretch: 0.10, minStretch: 2.2, prio: 3 }),
  crackle: P({ mode: GLOW, layer: S, cell: CELL.flare, life: [0.10, 0.22], size: [0.5, 0.2], color: [9, 8, 6], alpha: 1, add: 1, fadeIn: 0, fadeOut: 0.3, prio: 2 }),
} as const;

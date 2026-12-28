import type { Posture } from '../sled/types';

/** Everything the game tells a capybara view each frame. All values are already smoothed by the game unless noted. */
export interface DriverPose {
  mode: 'sled' | 'stand' | 'hotspring' | 'crowd';
  posture: Posture;
  /** feet dug in to slow down 0..1; `inside` = no room beside the sled for the feet */
  brake?: number; inside?: boolean;
  /** 1 = normal top speed, about 1.5 with a boost. Drives scarf flutter, ear and fur wind. */
  speed: number;
  /** -1 left .. 1 right. */
  steer: number;
  /** Body lean into the turn, -1 left .. 1 right. */
  lean: number;
  /** Drift direction and strength, -1..1. Leans deep, one paw reaches towards the snow. */
  drift: number;
  /** 0 on the ground, 1 fully airborne: body lifts off the seat, paws hold tight, scarf rises. */
  air: number;
  /** Vertical speed impulse in g, for squash on landing and stretch at take-off. */
  bounce: number;
  /** Trick index 0..5 or -1. Each is a different silly, stylish pose. */
  trick: number;
  /** 0..1 progress of the trick. */
  trickT: number;
  /** 0..1 crouched into the wind while boosting. */
  tuck: number;
  /** Aiming with the RPG or harpoon on the shoulder, 0..1. */
  aim: number;
  /** Where the tube points, relative to the sled (+ is left), and where its front grip is: below and ahead of the shoulder. */
  aimYaw: number; aimY: number; aimZ: number;
  /** Throwing animation progress 0..1, or -1. */
  throwT: number;
  /** Drinking mate progress 0..1, or -1. */
  sipT: number;
  /** Blowing the yeti horn progress 0..1, or -1. */
  hornT: number;
  /** Being hit: flailing/dizzy amount 0..1. The face stays calm. */
  hit: number;
  /** Smoky singed fur 0..1. */
  singed: number;
  /** Head look direction relative to the body: + is left (yaw), + is up (pitch). */
  lookYaw: number;
  lookPitch: number;
  /** 0..1 ducking from a rocket. */
  duck: number;
  /** 0..1 smug wave with one paw. */
  wave: number;
  /** 0..1 glare: brows down, still calm. */
  angry: number;
  /** 0..1 podium/finish cheering. */
  celebrate: number;
  /** Which cheer: 0 both paws pump, 1 one paw waves, 2 clapping, 3 paws stay on what setHands says (the cup). */
  cheer: number;
  /** 0..1 mildly disappointed. */
  sad: number;
}

export const defaultPose = (): DriverPose => ({
  mode: 'sled', posture: 'sit', speed: 0, steer: 0, lean: 0, drift: 0, air: 0, bounce: 0, trick: -1, trickT: 0, tuck: 0,
  aim: 0, aimYaw: 0, aimY: -.15, aimZ: .33, throwT: -1, sipT: -1, hornT: -1, hit: 0, singed: 0, lookYaw: 0, lookPitch: 0, duck: 0, wave: 0, angry: 0, celebrate: 0, cheer: 0, sad: 0,
});

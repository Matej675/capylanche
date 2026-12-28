export type Posture = 'sit' | 'low' | 'crouch';

/** What the game tells a sled view each frame. The game moves/rotates the sled root itself. */
export interface SledPose {
  speed: number;      // 1 = normal top speed
  steer: number;      // -1..1, for steering runners/ropes
  drift: number;      // -1..1
  air: number;        // 0..1
  bounce: number;     // landing squash impulse, 0..1
  boosters: number;   // 0..1 rocket boosters strapped on (scale/pop-in handled by the view)
  time: number;
  freeL?: number;     // 0..1: this paw has let go of its rein, which drops onto the seat
  freeR?: number;
}

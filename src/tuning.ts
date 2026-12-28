// EVERY GAMEPLAY NUMBER LIVES HERE. Change a value, rebuild, done.
// Units: metres, seconds, radians, m/s. The speed shown on screen is m/s x SPEED.displayFactor.

export const SIM = {
  hz: 120,                 // fixed physics steps per second
  racers: 8,
};

export const SPEED = {
  base: 30,                // normal cruising speed on packed snow at average slope (shown as ~90 km/h)
  displayFactor: 3.05,     // m/s -> number on the speedometer
  slopeRef: 0.15,          // slope (metres down per metre forward) at which base speed is reached
  slopeGain: 0.85,         // how strongly a steeper slope raises the target speed
  slopeMin: 0.78,          // slowest slope multiplier (uphill or flat)
  slopeMax: 1.24,          // fastest slope multiplier
  finale: 1.17,            // the last street is hard-packed and swept: everybody is this much faster there, although it is nearly flat
  finaleRamp: 70,          // metres over which that sets in
  accel: 13,               // push towards target speed when slower
  accelLow: 26,            // extra push when nearly standing still, so a hit never feels like being stuck
  overDrag: 0.75,          // 1/s, how quickly extra speed (after a boost) bleeds off
  brake: 26,               // braking
  brakeMin: 7,             // braking never stops you completely
};

export const STEER = {
  uphill: 1.2,             // rad off the road direction from which the slope pulls the nose back down: nobody ever rides up the hill
  downhill: 6,             // how firmly (per second)
  yawRate: 0.88,           // full-stick turn rate at normal speed
  yawRateSlow: 2.0,        // full-stick turn rate when slow
  slowSpeed: 9,            // below this the slow rate applies fully
  response: 22,            // 1/s, how fast the sled answers the stick (higher = more direct): 45 ms, felt as at once
  grip: 6.2,               // 1/s, how fast the sliding sled bites into the new direction. Lower = more slidy
  turnDrag: 0.075,         // speed lost in hard turns without drifting (share of base speed)
  airYaw: 0.75,            // turn rate in the air
  bank: 0.6,               // how much a banked bend pulls the sled round (1 = like a marble in a gutter)
};

export const DRIFT = {
  minSpeed: 13,            // slower than this and the drift ends
  stickNeeded: 0.3,        // how far the stick must be pushed to choose a direction
  hopSpeed: 3.1,           // small hop when DRIFT is pressed
  graceTime: 0.24,         // after the hop, time left to choose a direction
  rateOut: 0.28,           // turn rate when steering out of the drift (wide)
  rateMid: 0.78,           // turn rate with the stick in the middle
  rateIn: 1.52,            // turn rate when steering into the drift (tight)
  response: 9.5,           // 1/s, how quickly the drift radius follows the stick
  slip: 0.52,              // how far the tail hangs out
  slipIn: 0.2,             // extra tail when steering in
  chargeTimes: [0.72, 1.55, 2.5],   // seconds of drifting for blue, orange, purple
  chargeIn: 1.18,          // charging is faster when steering in...
  chargeOut: 0.8,          // ...and slower when steering out
  zigzagTime: 1.3,         // a drift to the other side this soon after the last one...
  zigzag: 0.5,             // ...charges only half as fast where the road is straight: wagging down a straight must not pay
  speedKeep: 0.985,        // target speed multiplier while drifting
  exitPull: 0.35,          // how much the sled shoots towards where its nose points on release
};

/** time = seconds, power = target speed multiplier, kick = instant speed added */
export const BOOST = {
  drift: [
    { time: 0.55, power: 1.28, kick: 3.0 },
    { time: 1.05, power: 1.36, kick: 4.5 },
    { time: 1.75, power: 1.45, kick: 6.0 },
  ],
  /** The longer the flight, the bigger the reward: "small" after a hop over a crest, "big" after "bigAir" seconds in the air. */
  trick: { small: { time: 0.55, power: 1.30, kick: 3.0 }, big: { time: 1.35, power: 1.42, kick: 5.5 }, bigAir: 1.9 },
  startPerfect: { time: 1.5, power: 1.45, kick: 9 },
  startGood: { time: 0.8, power: 1.3, kick: 5 },
  slipstream: { time: 1.0, power: 1.32, kick: 3.0 },
  mate: { time: 1.35, power: 1.48, kick: 7 },
  boosters: { time: 3.0, power: 1.72, kick: 8 },
  harpoon: { time: 0.9, power: 1.42, kick: 5 },
  accel: 46,               // how hard a boost pulls towards its speed
};

export const START = {
  // DRIFT pressed this many seconds before GO
  perfect: [0.02, 0.32],
  good: [0.32, 0.7],
  tooEarly: 1.3,           // earlier than this = a small stumble
  stall: 0.55,
};

/** speed = target speed multiplier, grip = grip multiplier, drag = extra slow-down when far above target */
export const SURFACE = {
  snow: { speed: 1.0, grip: 1.0, drift: 1.0 },
  powder: { speed: 0.72, grip: 0.8, drift: 0.9 },
  ice: { speed: 1.09, grip: 0.42, drift: 1.04 },
  rock: { speed: 0.6, grip: 1.1, drift: 0.8 },
  wood: { speed: 1.0, grip: 1.1, drift: 1.0 },
  rail: { speed: 1.1, grip: 1, drift: 1 },
  water: { speed: 0.55, grip: 0.7, drift: 0.8 },
};
export type SurfaceId = keyof typeof SURFACE;

export const AIR = {
  gravity: 25,             // stronger than real, so jumps feel crisp
  stick: 0.22,             // height above ground that still counts as contact on bumps
  minTrickAir: 0.32,       // seconds of air needed before a trick counts
  trickDone: 0.45,        // share of the trick that must be finished before landing, otherwise a wobble instead of a boost
  trickRoom: 0.32,         // pressing DRIFT later than this before touchdown, with the stick pushed, prepares a drift instead of a trick
  trickTime: 0.62,         // length of a trick animation
  lipWindow: 0.28,         // seconds before the lip in which DRIFT already counts as a trick
  wobbleAngle: 0.55,       // landing sideways beyond this angle wobbles
  wobbleTime: 0.65,
  wobbleSlow: 0.86,
  trickFail: 0.88,         // speed kept when the sled touches down in the middle of a trick
};

export const SLIP = {
  minDist: 2.5, maxDist: 15, halfWidth: 1.9,
  charge: 1.0,             // seconds behind a rival to earn the boost
  pull: 1.045,             // small speed help while in the slipstream
};

export const PLACE_LEAD = 2; // metres by which somebody has to be in front before the places change

export const BUMP = {
  /** Half width and half length of every sled with its driver, metres (measured on the models). A sled that stands across the road takes more room. */
  size: { classic: [0.58, 1.17], bob: [0.53, 1.18], ring: [0.66, 1.0], skeleton: [0.53, 1.13], log: [0.69, 1.19], tub: [0.68, 1.2] } as Record<string, readonly [number, number]>,
  gap: 0.05,               // air left between two sleds, metres
  bounce: 0.55,
  slamSteer: 0.45,         // steering into the neighbour this much makes it a slam
  slamPush: 5.2,           // sideways speed given to the neighbour by a slam
  wobble: 0.4,
  cooldown: 0.5,
};

export const WALL = {
  bounce: 0.25,
  glance: 0.45,            // radians: flatter than this only scrapes
  scrape: 5,               // m/s^2 lost while scraping
  headOnKeep: 0.55,        // share of speed kept in a frontal hit
  minKeep: 11,             // never slower than this after a wall
  turn: 5,                 // 1/s: the nose is turned along the wall
};

export const RESCUE = {
  fallDepth: 9,            // metres below the track that count as fallen
  time: 1.55,              // rescue length, must stay below 2
  lost: 7,                 // seconds without getting any further before somebody is put back on the road
  speedAfter: 17,
};

export const HIT = {
  protect: 2.0,            // seconds of protection after a hit
  spinTime: 1.05,
  spinKeep: 0.42,          // speed kept in a spin
  tumbleTime: 1.35,        // minimum time of an explosion tumble
  tumbleUp: 10.5,          // launch speed upwards
  tumbleKeep: 0.45,
  recover: 0.35,           // seconds until full control after landing
  hitStop: 0.07,           // freeze frames for the camera and effects only
};

export const ITEM = {
  rouletteTime: 1.05,
  crateRespawn: 1.1,
  crateRadius: 1.7,
  rpg: { speed: 68, homing: 1.5, homingRange: 85, homingCone: 0.42, life: 2.6, direct: 1.9, blast: 7.0, shove: 8, warnDist: 60 },
  grenade: { throwSpeed: 22, up: 8, dropSpeed: 7, fuse: 2.0, bounce: 0.45, blast: 9.0, inner: 6.0, shove: 9 },
  boostersYaw: 0.62,       // steering multiplier with rockets on (heavy)
  harpoon: { range: 75, speed: 95, pull: 1.55, time: 2.2, slow: 0.8, slingDist: 4.5, cone: 0.6 },
  hotspring: { radius: 1.9, life: 28, max: 14 },
  yuzu: { life: 14, throwSpeed: 52, throwLife: 2.0 },
  yeti: { delay: 1.1, chase: 7.5, gap: 26, catchDist: 1.6, escapeDist: 40 },
};
/** Chance weights by position. First entry = leader, last = last place. Values in between are blended. */
export const ITEM_ODDS: Record<string, [number, number, number, number]> = {
  //            1st  3rd  6th  8th
  mate:       [  30,  28,  20,  12 ],
  hotspring:  [  32,  14,   4,   0 ],
  yuzu:       [  30,  18,   9,   5 ],
  grenade:    [   8,  16,  15,  11 ],
  rpg:        [   0,  15,  19,  17 ],
  harpoon:    [   0,   9,  17,  17 ],
  boosters:   [   0,   0,  15,  29 ],
  yeti:       [   0,   0,   1,   9 ],
};

/** Small differences, so every sled can win. charge = how fast a drift charges: what a sled lacks in top speed it earns in the bends. */
export const SLED_STATS: Record<string, { top: number; accel: number; handling: number; weight: number; driftWide: number; charge: number }> = {
  classic:  { top: 1.010, accel: 1.00, handling: 1.00, weight: 1.00, driftWide: 1.0,  charge: 1.00 },
  bob:      { top: 1.025, accel: 0.84, handling: 0.95, weight: 1.10, driftWide: 1.0,  charge: 0.86 },
  ring:     { top: 0.997, accel: 1.30, handling: 1.02, weight: 0.74, driftWide: 1.06, charge: 1.16 },
  skeleton: { top: 1.004, accel: 1.05, handling: 1.09, weight: 0.80, driftWide: 0.93, charge: 1.08 },
  log:      { top: 1.012, accel: 0.96, handling: 0.93, weight: 1.36, driftWide: 1.02, charge: 0.98 },
  tub:      { top: 1.018, accel: 0.90, handling: 0.96, weight: 1.20, driftWide: 1.12, charge: 0.92 },
};

export type Difficulty = 'easy' | 'normal' | 'hard';
export const RIVALS: Record<Difficulty, {
  pace: number;            // target speed multiplier
  steerNoise: number;      // how untidy the racing line is
  driftSkill: number;      // 0..1 chance to drift a corner properly and to hold it long enough
  boostSkill: number;      // 0..1 tricks and start boosts
  itemDelay: [number, number]; // seconds before an item is used
  aggression: number;      // 0..1 slams and aiming
  mistakes: number;        // average mistakes per minute
  routeSkill: number;      // 0..1 willingness to take side routes
  catchUp: number;         // biggest speed help when far behind the player
  holdBack: number;        // biggest speed reduction when far ahead of the player
  wait: number;            // how much firmer that gets when far out of the player's sight
  company: number[];       // metres ahead (+) or behind (-) of the player where the first rivals like to be; the others race freely
  free: number;            // the free ones are only helped or slowed when further than this (m) from the player
  settle: number;          // metres by which these places move back over the last third: a present for the player, large on easy, small on hard
  from: number; fade: number;  // from this share of the way on, the waiting fades by this share (over 30 % of the way): the end is raced for real
}> = {
  easy:   { pace: 0.95, steerNoise: 1.0, driftSkill: 0.45, boostSkill: 0.3, itemDelay: [2.5, 7], aggression: 0.25, mistakes: 2.2, routeSkill: 0.25, catchUp: 0.05, holdBack: 0.12, wait: 0.9, company: [24, 16, 10, 5, 0, -6, -12], settle: 40, from: 0.5, fade: 0.3, free: 55 },
  normal: { pace: 1.0, steerNoise: 0.6, driftSkill: 0.75, boostSkill: 0.6, itemDelay: [1.5, 5], aggression: 0.55, mistakes: 1.1, routeSkill: 0.5, catchUp: 0.05, holdBack: 0.12, wait: 0.9, company: [28, 20, 13, 8, 3, -3, -9], settle: 34, from: 0.55, fade: 0.5, free: 55 },
  hard:   { pace: 1.01, steerNoise: 0.3, driftSkill: 0.97, boostSkill: 0.9, itemDelay: [0.7, 3], aggression: 0.85, mistakes: 0.4, routeSkill: 0.8, catchUp: 0.05, holdBack: 0.09, wait: 0.25, company: [36, 26, 18, 11, 5, 0, -6], settle: 10, from: 0.5, fade: 0.5, free: 55 },
};
/** Distance (m) from the wanted place at which this help is at its maximum. */
export const CATCH_UP_DISTANCE = 50;

/** The two best rivals while the player leads: extra speed share (at most), over how many metres it builds up, and the place they fight for.
 *  That place swings: they come up beside the player, sometimes slip past, and drop back behind again.
 *  late: when the player has been alone in front for `after` seconds, the best pursuer gets this much more, only beyond `near` metres, where it cannot be seen.
 *  max: all help for a rival together never goes above this share of his own speed. */
export const CHASE = { help: 0.05, over: 16, place: 4, swing: 8, period: 26, second: 8, reach: 15, late: 0.10, after: 6, near: 10, max: 0.12 };

/** Personal driving styles (pace evens out what the habits cost, so every character can win), multiplied with the difficulty values. */
export const AI_STYLES: Record<string, { aggression: number; drift: number; routes: number; mistakes: number; line: number; items: number; pace: number }> = {
  balanced:  { aggression: 1.0, drift: 1.0, routes: 1.0, mistakes: 1.0, line: 0.0, items: 1.0, pace: 1.000 },
  bully:     { aggression: 2.0, drift: 0.85, routes: 0.5, mistakes: 1.0, line: 0.1, items: 0.9, pace: 1.015 },
  precise:   { aggression: 0.5, drift: 1.05, routes: 0.9, mistakes: 0.4, line: -0.05, items: 1.0, pace: 0.998 },
  drifter:   { aggression: 0.8, drift: 1.3, routes: 0.8, mistakes: 1.2, line: 0.15, items: 1.0, pace: 1.000 },
  daredevil: { aggression: 0.9, drift: 1.0, routes: 2.2, mistakes: 1.5, line: -0.15, items: 1.2, pace: 0.991 },
  steady:    { aggression: 0.6, drift: 0.8, routes: 0.3, mistakes: 0.3, line: 0.05, items: 0.8, pace: 1.030 },
  sniper:    { aggression: 1.3, drift: 1.0, routes: 0.8, mistakes: 0.8, line: 0.0, items: 1.6, pace: 1.004 },
  chaotic:   { aggression: 1.4, drift: 1.1, routes: 1.5, mistakes: 1.8, line: 0.25, items: 1.8, pace: 0.994 },
};

/** Gentle steering help (on by default at Easy). */
export const ASSIST = { centre: 0.33, wall: 0.8, lookahead: 0.75 };

export const AVALANCHE = {
  speed: 27.5,             // m/s along the track
  speedMax: 33,            // when far behind the pack
  startBehind: 56,         // metres behind the player when it breaks loose, at the top of the frozen waterfall
  catchUp: 0.12,           // extra speed per metre when further than wanted behind the last racer
  wantGap: 36,
  sight: 20,               // races without a player: distance kept to the last racer
  pace: 32,                // its own speed (m/s) with a player in the race: a clean run just stays ahead of it
  heels: 26,               // metres behind the player at which it runs at exactly that speed. Smaller = more pressure
  gain: 0.42,              // extra speed per metre when it is further behind than that
  ease: 0.16,              // less speed per metre when it is closer: the last metres are won slowly
  paceMin: 28.5, paceMax: 46,
  caughtTime: 2.1,         // swallowed: seconds of tumbling along ...
  caughtSlow: 0.45,        // ... at this share of the normal speed. Costs about two seconds
  caughtWhite: 1.45,       // seconds in the thick of it before the wave starts to fall back
  caughtRest: 3.95,        // seconds the wave needs to gather itself again after breaking over the player
  lookBack: 1.1,           // seconds the camera looks back when it breaks loose (you are in the air then; the sled only steers itself while the stick rests)
  pushSpeed: 24,           // speed of a sled swallowed by the snow (you are carried along, never stopped)
};

/** The piste machine that crawls down the road. */
export const GROOMER = {
  speed: 5.5,              // m/s
  swing: 6,                // metres it wanders to each side of the middle
  pass: 5,                 // metres always left free beside it
  wave: 11,                // metres travelled per radian of its zigzag. Bigger = lazier
};

/** Riding a cable or a mine rail: the sled slowly tips over, steering against it holds it up. */
export const RAIL = {
  centre: 9,
  leanGood: 1.08, leanBad: 0.70,  // speed upright, and speed just before it tips over
  fall: 0.62,              // how fast a tilt grows by itself, per second
  sway: 0.50, swayLen: 150, // push of the swaying cable, and metres per sway
  bend: 0.62,              // push outwards in the tightest bends of the rail
  steer: 1.75,             // what full steering does against it
  tip: 0.32,               // seconds fully tilted before it slides off
  keep: 0.62, keepMine: 0.4, // share of the speed that is left then: down on the snow, between the sleepers in the mine
  again: 2.6,              // seconds before the runners can catch the rail again
};

export const CAMERA = {
  peek: 0.55,              // metres higher while a rival is hidden right behind the driver
  bend: 0.34, bendMax: 0.24, // share of the coming bend the camera already looks into, and its limit (rad)
  dist: 4.75,              // metres behind the sled when slow
  distSpeed: 0.7,          // extra metres at full speed
  distBoost: 0.1,          // extra metres while boosting
  height: 2.2,             // metres above the sled
  fov: 61, fovSpeed: 10, fovBoost: 5,   // viewing angle in degrees, and how much speed and boosts widen it
  follow: 7.5,             // 1/s, how fast the view turns with the sled. Lower = lazier, calmer
};

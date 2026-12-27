import type { DriverPose } from './types';

/**
 * A pose is a flat list of channels, so blending poses is one loop. All positions are in the unscaled space of the capybara
 * (origin = seat point, or the ground between the feet when standing).
 */
export const C = {
  /** Pelvis offset, pelvis rotation (YXZ, + pitch = forward, + yaw = left, + roll = to its right). */
  P: 0, PR: 3,
  /** Total bend of the spine: pitch, yaw, roll. */
  S: 6,
  /** Head orientation relative to the root (it stays level by itself): pitch, yaw, roll; and how much it follows the neck instead. */
  H: 9, HF: 12,
  /** Hand: palm position, elbow direction, finger direction, back-of-hand direction, finger curl, 1 = position relative to the pelvis frame already resolved. */
  HL: 13, HR: 26,
  /** Foot: ankle position, knee direction, toe direction, toe curl. */
  FL: 39, FR: 49,
  LID: 59, BROW: 60, SMILE: 61, JAW: 62, PUFF: 63, EARS: 64, N: 66,
} as const;
export type Chan = Float32Array;
export const chan = (): Chan => new Float32Array(C.N);
export const HAND = 13, FOOT = 10;

export const lerpInto = (o: Chan, a: Chan, w: number, from = 0, to: number = C.N): void => { if (w <= 0) return; if (w > 1) w = 1; for (let i = from; i < to; i++) o[i] += (a[i] - o[i]) * w; };
export const ss = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const clamp = (x: number, a = -1, b = 1): number => (x < a ? a : x > b ? b : x);

export const set3 = (c: Chan, i: number, x: number, y: number, z: number): void => { c[i] = x; c[i + 1] = y; c[i + 2] = z; };
/** side: +1 left, -1 right. x values are given for the left side. */
export const hand = (c: Chan, side: number, px: number, py: number, pz: number, ex: number, ey: number, ez: number, fx: number, fy: number, fz: number, ux: number, uy: number, uz: number, curl: number): void => {
  const o = side > 0 ? C.HL : C.HR; set3(c, o, px * side, py, pz); set3(c, o + 3, ex * side, ey, ez); set3(c, o + 6, fx * side, fy, fz); set3(c, o + 9, ux * side, uy, uz); c[o + 12] = curl;
};
export const foot = (c: Chan, side: number, px: number, py: number, pz: number, kx: number, ky: number, kz: number, tx: number, ty: number, tz: number, curl: number): void => {
  const o = side > 0 ? C.FL : C.FR; set3(c, o, px * side, py, pz); set3(c, o + 3, kx * side, ky, kz); set3(c, o + 6, tx * side, ty, tz); c[o + 9] = curl;
};

/** Moves limb targets that were written relative to the pelvis into the root space of the pose's own pelvis. */
export function fromPelvis(c: Chan, o: number, n: number, py: number, pz: number): void {
  const x = c[C.PR], y = c[C.PR + 1], z = c[C.PR + 2], cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
  for (let k = 0; k < n; k++) {
    const i = o + k * 3, a = c[i], b = c[i + 1], d = c[i + 2];
    const x1 = a * cz - b * sz, y1 = a * sz + b * cz; const y2 = y1 * cx - d * sx, z2 = y1 * sx + d * cx; const x3 = x1 * cy + z2 * sy, z3 = -x1 * sy + z2 * cy;
    if (k === 0) set3(c, i, x3 + c[C.P], y2 + c[C.P + 1] + py, z3 + c[C.P + 2] + pz); else set3(c, i, x3, y2, z3);
  }
}
const PY = .22, PZ = -.05;       // pelvis joint in the bind pose
export const pelvisHand = (c: Chan, s: number): void => fromPelvis(c, s > 0 ? C.HL : C.HR, 4, PY, PZ);
export const pelvisFoot = (c: Chan, s: number): void => fromPelvis(c, s > 0 ? C.FL : C.FR, 3, PY, PZ);

/** How the calm face looks by default. */
function face(c: Chan): void { c[C.LID] = 0; c[C.BROW] = 0; c[C.SMILE] = 0; c[C.JAW] = 0; c[C.PUFF] = 0; c[C.EARS] = 0; }

/** Paws on a rope or bar at the default place; replaced by real grips when the sled gives them. */
export function grip(c: Chan, side: number, x = .17, y = .42, z = .52): void { hand(c, side, x, y, z, .85, -.45, -.10, -.10, -.42, .90, .10, .90, .42, 1); }

export function sled(c: Chan, posture: DriverPose['posture']): void {
  c.fill(0); face(c);
  if (posture === 'low') {
    set3(c, C.P, 0, -.01, -.06); set3(c, C.PR, -.30, 0, 0); set3(c, C.S, .26, 0, 0); set3(c, C.H, .02, 0, 0);
    for (const s of [1, -1]) { grip(c, s, .20, .40, .46); foot(c, s, .19, .10, .665, .35, 1, 0, .10, .85, .50, 0); }
  } else if (posture === 'crouch') {
    set3(c, C.P, 0, .02, -.08); set3(c, C.PR, .20, 0, 0); set3(c, C.S, .52, 0, 0); set3(c, C.H, .02, 0, 0);
    for (const s of [1, -1]) { grip(c, s, .22, .30, .60); foot(c, s, .27, .07, .40, .75, 1, .35, .25, .35, .90, 0); }
  } else {
    set3(c, C.P, 0, 0, 0); set3(c, C.PR, -.05, 0, 0); set3(c, C.S, .10, 0, 0); set3(c, C.H, .03, 0, 0);
    for (const s of [1, -1]) { grip(c, s); elbows(c, s, .1); foot(c, s, .345, .075, .50, .95, .75, 0, .42, .62, .66, 0); }
  }
}

/** Elbows held out like a rider: they show beside the body from behind. */
export function elbows(c: Chan, side: number, up: number): void { const o = side > 0 ? C.HL : C.HR; set3(c, o + 3, 1 * side, up + .12, -.35); }

/** Paws resting on the thighs. */
export function relaxedHands(c: Chan): void { for (const s of [1, -1]) hand(c, s, .255, .335, .315, 1, -.3, -.25, -.12, -.55, .80, .12, .85, .48, .35); }

export function stand(c: Chan): void {
  c.fill(0); face(c); set3(c, C.P, 0, .395, -.03); set3(c, C.PR, .02, 0, 0); set3(c, C.S, -.06, 0, 0); set3(c, C.H, .04, 0, 0);
  for (const s of [1, -1]) {
    // paws folded on the belly, like a head waiter
    hand(c, s, .085, .885, .385, 1, -.55, -.20, -.93, -.22, .28, .10, .35, .93, .45);
    foot(c, s, .185, .085, -.03, .30, .05, 1, .16, -.10, 1, 0);
  }
}

export function hotspring(c: Chan, t: number): void {
  c.fill(0); face(c); set3(c, C.P, 0, .015 * Math.sin(t * .9), -.02); set3(c, C.PR, -.16, 0, 0); set3(c, C.S, .06, 0, .02 * Math.sin(t * .5)); set3(c, C.H, -.12 + .02 * Math.sin(t * .9), 0, 0);
  for (const s of [1, -1]) { hand(c, s, .13, .50 + .015 * Math.sin(t * .9 + s), .37, 1, -.5, -.2, -.88, -.15, .40, .1, .75, .62, .3); foot(c, s, .25, .12, .60, .5, 1, 0, .10, .75, .6, 0); }
  c[C.LID] = .72; c[C.SMILE] = .45;
}

/** Spectator: stands and bounces, sometimes with the paws up. ph = personal phase. */
export function crowd(c: Chan, t: number, ph: number): void {
  stand(c); const k = t * (4.6 + ph) + ph * 40, hop = Math.max(0, Math.sin(k)), up = ss(.15, .55, Math.sin(t * .55 + ph * 25));
  c[C.P + 1] += .07 * hop - .02; c[C.PR + 2] = .05 * Math.sin(k * .5); c[C.H] = -.08;
  for (const s of [1, -1]) {
    const o = s > 0 ? C.HL : C.HR; c[o + 1] += .07 * hop - .02;
    T.set(c); hand(T, s, .52, 1.42 + .10 * Math.sin(k + s) + .05 * hop, .10, 1, -.4, -.2, .15, 1, .05, 0, .05, -1, .1); lerpInto(c, T, up, o, o + HAND);
    c[(s > 0 ? C.FL : C.FR) + 1] += .05 * hop;
  }
  c[C.SMILE] = .5;
}
const T = chan();

/** Six tricks at full strength; `t` 0..1 adds some life. `gl`, `gr` are the current grip points. */
export function trick(c: Chan, i: number, t: number, base: Chan): void {
  c.set(base); const w = Math.sin(t * Math.PI * 2), k = ((i % 6) + 6) % 6;
  if (k === 0) {                                          // superman: stretched out flat behind the handles
    set3(c, C.P, 0, .52 + .03 * w, -.42); set3(c, C.PR, 1.34, 0, .05 * w); set3(c, C.S, -.14, 0, 0); set3(c, C.H, -.04, 0, 0);
    for (const s of [1, -1]) { foot(c, s, .13, -.50, -.06 + s * .05 * w, .15, -.2, 1, .05, -1, .10, -.2); pelvisFoot(c, s); }
    c[C.EARS] = -.8;
  } else if (k === 1) {                                   // arms crossed, sitting on thin air, unimpressed
    set3(c, C.P, 0, .30 + .03 * w, -.02); set3(c, C.PR, -.24, 0, 0); set3(c, C.S, .10, 0, 0); set3(c, C.H, -.16, 0, .05);
    hand(c, 1, -.135, .315, .335, 1, -.35, .15, -.95, .05, .20, 0, .30, .95, .3); hand(c, -1, -.125, .375, .345, 1, -.35, .15, -.95, .10, .15, 0, .25, .95, .3); pelvisHand(c, 1); pelvisHand(c, -1);
    foot(c, 1, -.06, -.05, .60, .5, 1, .1, -.15, .85, .5, 0); foot(c, -1, -.02, -.13, .54, .5, 1, .1, -.1, .85, .5, 0); pelvisFoot(c, 1); pelvisFoot(c, -1);
    c[C.LID] = .55;
  } else if (k === 2) {                                   // handstand: upside-down face looks back at the camera, perfectly calm
    set3(c, C.P, 0, 1.02, .34); set3(c, C.PR, 2.92 + .05 * w, 0, .06 * w); set3(c, C.S, .06, 0, 0); set3(c, C.H, 0, 0, 0); c[C.HF] = 1;
    foot(c, 1, .20 + .10 * w, -.42, .20 - .22 * w, .3, 0, 1, .15, -1, .35, 0); foot(c, -1, .20 + .10 * w, -.42, .10 + .22 * w, .3, 0, 1, .15, -1, .35, 0); pelvisFoot(c, 1); pelvisFoot(c, -1);
    c[C.LID] = .15;
  } else if (k === 3) {                                   // star
    set3(c, C.P, 0, .50 + .05 * Math.sin(t * Math.PI), 0); set3(c, C.PR, -.12, 0, .16 * w); set3(c, C.S, -.12, 0, 0); set3(c, C.H, -.10, 0, .10 * w);
    for (const s of [1, -1]) { hand(c, s, .74, .72, .06, .2, -.6, -.6, .86, .50, .05, .1, .2, -1, -.1); pelvisHand(c, s); foot(c, s, .60, -.25, .14, .5, .6, .6, .75, -.30, .55, -.2); pelvisFoot(c, s); }
    c[C.SMILE] = .3; c[C.EARS] = .4;
  } else if (k === 4) {                                   // side-saddle with one paw raised to the lips: tea time
    set3(c, C.P, .04, .20 + .02 * w, .02); set3(c, C.PR, -.10, -1.15, 0); set3(c, C.S, .02, .30, 0); set3(c, C.H, -.08, -.95, 0);
    hand(c, 1, .30, .06, -.12, .9, .2, -.8, .5, -.75, -.1, .3, .5, -.6, .1); hand(c, -1, .10, .60, .53, .9, -.65, .1, -.40, .45, .75, .85, .2, .3, .9); pelvisHand(c, 1); pelvisHand(c, -1);
    foot(c, 1, .10, -.10, .60, .45, 1, .1, .05, .55, .8, 0); foot(c, -1, -.05, .06, .56, .5, 1, .1, -.1, .55, .8, 0); pelvisFoot(c, 1); pelvisFoot(c, -1);
    c[C.LID] = .45; c[C.PUFF] = .15;
  } else {                                                // backwards lounging, paws behind the head, legs crossed
    set3(c, C.P, 0, .22 + .02 * w, .20); set3(c, C.PR, -.52, Math.PI, 0); set3(c, C.S, .12, 0, 0); set3(c, C.H, -.12, Math.PI, .06 * w);
    for (const s of [1, -1]) { hand(c, s, .16, .80, -.20, 1, .55, -.05, -.90, .1, -.3, .1, .2, -1, .4); pelvisHand(c, s); }
    foot(c, 1, -.05, .13, .58, .5, 1, 0, -.1, .8, .6, 0); foot(c, -1, .04, .02, .60, .5, 1, 0, -.1, .8, .6, 0); pelvisFoot(c, 1); pelvisFoot(c, -1);
    c[C.LID] = .35; c[C.SMILE] = .5;
  }
}

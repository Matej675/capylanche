import type { CapyId } from '../../shared/roster';

/** Shape and marking differences. The base sculpt is bent by smooth position functions, applied alike to the body, the joints and the hats, so everything keeps fitting. */
export interface Identity {
  /** Longer (+) or shorter (-) snout, metres at the nose. */
  snout: number;
  /** Extra snout depth and width, fraction. */
  snoutDeep: number;
  snoutWide: number;
  /** Puffier cheeks, metres. */
  cheek: number;
  /** Heavier jowls hanging down, metres. */
  jowl: number;
  /** Heavier brow, metres. */
  brow: number;
  /** Convex nose bridge ("Roman nose"), metres. */
  bridge: number;
  ear: number;
  /** Ears splay outwards, radians. */
  earOut: number;
  head: number;
  eye: number;
  /** Belly bulge, metres. */
  belly: number;
  /** Fur length factor and shagginess of the tips. */
  furLen: number;
  /** Marks, 0..1: grey age, bandit mask, freckles. */
  grey: number;
  mask: number;
  freckles: number;
  /** Notch in the left ear. */
  nick: number;
  /** Blond tuft on the crown. */
  tuft: number;
  /** Extra darkness of the ears. */
  darkEars: number;
  /** Coat: pale blaze down the face, pale paws, big pale patches, pale spots over the eyes. */
  coat: [blaze: number, socks: number, patches: number, brows: number];
  /** Strength of the dark line along the back (0 none, 1 normal); above 1 it becomes a narrow stripe. Below 0: a silver mantle. */
  saddle: number;
  /** Resting mouth: + smile, - frown. */
  mouth: number;
  /** Seconds between blinks, on average. */
  blink: number;
}

const base: Identity = {
  snout: 0, snoutDeep: 0, snoutWide: 0, cheek: 0, jowl: 0, brow: 0, bridge: 0, ear: 1, earOut: 0, head: 1, eye: 1, belly: 0, furLen: 1,
  grey: 0, mask: 0, freckles: 0, nick: 0, tuft: 0, darkEars: 0, coat: [0, 0, 0, 0], saddle: 1, mouth: 0, blink: 4.2,
};

export const IDENTITY: Record<CapyId, Identity> = {
  miso: { ...base, mouth: .15 },
  bruno: { ...base, snout: .016, snoutDeep: .14, snoutWide: .20, cheek: .018, jowl: .046, brow: .020, bridge: .014, ear: .80, earOut: .26, head: .95, eye: .88, belly: .046, furLen: 1.14, nick: 1, saddle: .7, mouth: -.25, blink: 5.5 },
  pipa: { ...base, snout: -.062, snoutDeep: -.05, snoutWide: -.08, cheek: .020, ear: 1.30, earOut: .12, head: 1.13, eye: 1.26, belly: .012, furLen: .92, freckles: 1, coat: [1, .7, 0, 0], saddle: .5, mouth: .45, blink: 2.8 },
  yuki: { ...base, snout: -.012, snoutWide: -.05, cheek: .012, ear: 1.05, head: 1.0, eye: 1.08, furLen: 1.24, darkEars: 1, saddle: .25, mouth: .05, blink: 4.8 },
  tango: { ...base, snout: .044, snoutDeep: -.10, snoutWide: -.12, cheek: -.010, bridge: .008, ear: 1.10, earOut: -.12, eye: 1.02, belly: -.016, furLen: .86, coat: [0, 1, 0, 0], saddle: 1.8, mouth: .35, blink: 3.6 },
  olga: { ...base, snout: .010, snoutDeep: .08, snoutWide: .09, cheek: .030, jowl: .050, brow: .014, ear: .92, earOut: .42, head: 1.03, eye: .94, belly: .040, furLen: 1.2, grey: 1, saddle: -1, mouth: .10, blink: 6.5 },
  pepper: { ...base, snout: .028, snoutDeep: -.08, snoutWide: -.14, cheek: -.012, brow: .010, ear: 1.20, earOut: -.20, eye: 1.06, belly: -.018, furLen: .88, mask: 1, coat: [0, .8, 0, 1], saddle: .6, mouth: -.12, blink: 7.5 },
  sunny: { ...base, snout: -.030, snoutDeep: .09, snoutWide: .14, cheek: .028, ear: 1.10, earOut: .24, head: 1.05, eye: 1.12, belly: .020, furLen: 1.12, tuft: 1, coat: [0, 0, 1, 0], saddle: .15, mouth: .60, blink: 3.2 },
};

/** Head pivot of the sculpt (tools/blender/capy_sculpt.py HEAD). */
const HY = 1.0, HZ = 0.01;
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const g = (d: number, s: number) => Math.exp(-(d * d) / (2 * s * s));

/** Bends one bind-pose point in place. o[i..i+2] = position. */
export function warp(id: Identity, girth: number, o: Float32Array | number[], i: number): void {
  let x = o[i], y = o[i + 1], z = o[i + 2];
  const hy = y - HY, hz = z - HZ, side = Math.sign(x);
  // is this point part of the head? the neck plane rises towards the back
  const inHead = ss(-.09, .03, (y - .905) + .38 * (z + .015)) * ss(.62, .72, y);
  if (inHead > 0) {
    const f = ss(.12, .44, hz), ax = Math.abs(x);
    let dx = 0, dy = 0, dz = 0;
    dz += id.snout * ss(.10, .46, hz);
    dx += x * id.snoutWide * f;
    dy += (hy + .02) * id.snoutDeep * f;
    const ck = g(hy + .07, .075) * g(hz - .13, .10) * ss(.03, .13, ax);
    dx += side * id.cheek * ck; dy -= id.cheek * .25 * ck;
    const jw = g(hy + .15, .07) * g(hz - .08, .11);
    dy -= id.jowl * jw; dx += side * id.jowl * .35 * jw * ss(.02, .12, ax);
    const bw = g(hy - .165, .032) * g(hz - .115, .05) * g(ax - .135, .035);
    dx += side * id.brow * .7 * bw; dy += id.brow * .5 * bw;
    dy += id.bridge * ss(.02, .10, hy) * g(hz - .26, .09) * ss(.13, .05, ax);
    x += dx * inHead; y += dy * inHead; z += dz * inHead;
  }
  // barrel: wider and deeper body, limbs move out with it
  const w = (1 - inHead) * (.55 + .45 * ss(.90, .45, y));
  x += x * (girth - 1) * w;
  z += (girth - 1) * w * Math.max(-.36, Math.min(.36, z + .03));
  const b = id.belly * g(y - .34, .15) * g(x, .22) * ss(.10, .26, z) * ss(.52, .40, z);
  z += b * 1.4;
  o[i] = x; o[i + 1] = y; o[i + 2] = z;
}

/** Bruno's notch in the rim of the left ear. */
export function nickEar(o: Float32Array, i: number, amount: number): void {
  const x = o[i] - .176, y = o[i + 1] - 1.262, z = o[i + 2] + .108, d = Math.sqrt(x * x + y * y * .4 + z * z * 2.2);
  if (o[i] < .1 || o[i + 1] < 1.2) return;
  const k = Math.max(0, 1 - d / .026) * amount; if (k <= 0) return;
  o[i + 1] -= .040 * k; o[i] -= .012 * k;
}

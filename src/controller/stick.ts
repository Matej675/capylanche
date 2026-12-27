// Joystick maths: thumb position -> output. The base is fixed, so everything is measured from its centre.
export const DEAD = 0.08;
export const FULL = 0.90;
/** >1 = calmer around the centre, still reaching 1. */
export const CURVE = 1.35;
/** Knob travel as a fraction of the base diameter. */
export const TRAVEL = 0.30;

/** 0..1 push -> 0..1 output: dead zone, gentle curve, full output at 90% travel. */
export function response(push: number): number {
  const u = Math.max(0, Math.min(1, (push - DEAD) / (FULL - DEAD)));
  return u ** CURVE;
}

export interface StickOut { x: number; y: number; knobX: number; knobY: number }

/**
 * dx, dy: thumb offset from the centre in pixels; travel: pixels to full push.
 * Racing uses the sideways offset alone, so a thumb that wanders up or down keeps its full steering.
 */
export function readStick(dx: number, dy: number, travel: number, twoAxes: boolean): StickOut {
  const len = Math.hypot(dx, dy);
  if (twoAxes) {
    const k = len > travel ? travel / len : 1;
    const out = len ? response(len / travel) / len : 0;
    return { x: dx * out, y: dy * out, knobX: dx * k, knobY: dy * k };
  }
  const x = Math.sign(dx) * response(Math.abs(dx) / travel);
  // The knob leans a little up or down with the thumb, but shows clearly that only sideways counts.
  const softY = Math.max(-0.35, Math.min(0.35, (dy / travel) * 0.35)) * travel;
  const maxX = Math.sqrt(travel * travel - softY * softY);
  return { x, y: 0, knobX: Math.max(-maxX, Math.min(maxX, dx)), knobY: softY };
}

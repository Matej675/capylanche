// Where everything sits on the phone, in CSS pixels. Pure function, so it can be checked for every phone size.
export interface Circle { x: number; y: number; d: number }
export interface Safe { top: number; right: number; bottom: number; left: number }
export interface PadLayout { stick: Circle; big: Circle; item: Circle; brake: Circle; pause: Circle }

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** Diameters are of the drawn part itself; snow on top sticks out about 8% more. */
export function computeLayout(w: number, h: number, safe: Safe, size: { stick: number; buttons: number }): PadLayout {
  const top = safe.top, height = h - safe.top - safe.bottom;
  const unit = clamp(height, 290, 440);

  // Keep clear of the screen edges: that is where phones listen for their own back swipe.
  const edge = clamp(w * 0.036, 24, 40);

  const sd = Math.min(clamp(unit * 0.52, 156, 218) * size.stick, height * 0.80, w * 0.33);
  const stick = { d: sd, x: safe.left + edge + sd / 2, y: top + height - sd / 2 - Math.max(12, (height - sd) * 0.24) };

  let bd = Math.max(110, clamp(unit * 0.42, 126, 180) * size.buttons);
  const gap = clamp(height * 0.05, 14, 22);
  const pad = 10;
  // ITEM + gap + DRIFT must fit in the height (snow on ITEM included).
  const need = (d: number): number => pad + d * 0.66 * 1.08 + gap + d + pad;
  if (need(bd) > height) bd *= (height - pad * 2 - gap) / (need(bd) - pad * 2 - gap);
  const id = bd * 0.66, kd = Math.max(64, bd * 0.58), spare = Math.max(0, height - need(bd));

  const big = { d: bd, x: w - safe.right - edge - bd / 2, y: top + height - pad - bd / 2 - spare * 0.55 };
  const item = { d: id, x: big.x - bd * 0.08, y: big.y - bd / 2 - gap - id / 2 };
  const brake = { d: kd, x: big.x - bd / 2 - gap * 0.9 - kd / 2, y: top + height - kd / 2 - Math.max(12, spare * 0.22) };
  const pd = clamp(unit * 0.115, 38, 46);
  const pause = { d: pd, x: safe.left + Math.max(edge * 0.75, 18) + pd / 2, y: top + Math.max(12, height * 0.035) + pd / 2 };
  return { stick, big, item, brake, pause };
}

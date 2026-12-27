// Moving the highlight with the phone's joystick (or the arrow keys in tests).
import type { HostLink } from '../net/HostLink';

export type Dir = 'left' | 'right' | 'up' | 'down';

export interface Item {
  el: HTMLElement;
  /** Highlight arrived here (moving, not when the screen opens). */
  focus?(): void;
  confirm?(): void;
  /** Return true if left/right was used by the item itself (sliders). */
  side?(d: -1 | 1): boolean;
}

export interface Row {
  items: Item[];
  /** Where the highlight lands when it enters this row from above or below. Default: last position. */
  home?(): number;
  at?: number;
  /** left/right wraps around */
  loop?: boolean;
}

export class Nav {
  rows: Row[] = [];
  row = 0;
  col = 0;
  constructor(rows: Row[] = [], row = 0, col = 0) { this.rows = rows; this.row = row; this.col = col; }

  get item(): Item | null { return this.rows[this.row]?.items[this.col] ?? null; }

  /** True if something happened. */
  move(d: Dir): boolean {
    const r = this.rows[this.row];
    if (!r) return false;
    if (d === 'left' || d === 'right') {
      const s = d === 'left' ? -1 : 1;
      if (this.item?.side?.(s)) return true;
      const n = r.items.length, c = r.loop ? (this.col + s + n) % n : this.col + s;
      if (c < 0 || c >= n || c === this.col) return false;
      this.col = r.at = c;
    } else {
      const s = d === 'up' ? -1 : 1, from = this.item?.el.getBoundingClientRect();
      let i = this.row + s;
      while (this.rows[i] && !this.rows[i].items.length) i += s;
      const t = this.rows[i];
      if (!t) return false;
      this.row = i;
      const c = t.home?.() ?? t.at ?? this.nearest(t, from);
      this.col = Math.max(0, Math.min(t.items.length - 1, c));
    }
    this.item?.focus?.();
    return true;
  }

  private nearest(r: Row, from?: DOMRect): number {
    if (!from) return 0;
    const x = from.left + from.width / 2;
    let best = 0, bd = Infinity;
    r.items.forEach((it, i) => { const b = it.el.getBoundingClientRect(), d = Math.abs(b.left + b.width / 2 - x); if (d < bd) { bd = d; best = i; } });
    return best;
  }

  to(item: Item): void {
    this.rows.forEach((r, i) => { const c = r.items.indexOf(item); if (c >= 0) { this.row = i; this.col = r.at = c; } });
  }
}

const FIRST = 0.36, REPEAT = 0.13, ON = 0.55, OFF = 0.34;

/** Turns the joystick into single steps with an initial delay and then a steady repeat. */
export class StickRepeat {
  private dir: Dir | null = null;
  private wait = 0;
  private armed = true;
  key: Dir | null = null;

  /** Ignore the stick until it was let go (after a screen change with the thumb still pushed over). */
  reset(): void { this.armed = false; this.dir = null; }

  step(dt: number, link: HostLink): Dir | null {
    const { x, y } = link.input, ax = Math.abs(x), ay = Math.abs(y), m = Math.max(ax, ay);
    let d: Dir | null = this.key;
    if (!d && m > (this.dir ? OFF : ON)) {
      // keep the axis while pushed, so a slightly diagonal thumb does not zigzag
      const horizontal = this.dir ? (this.dir === 'left' || this.dir === 'right' ? ax > ay * 0.7 : ax > ay * 1.4) : ax > ay;
      d = horizontal ? (x < 0 ? 'left' : 'right') : (y < 0 ? 'up' : 'down');
    }
    if (!d) { this.dir = null; this.armed = true; return null; }
    if (!this.armed) return null;
    if (d !== this.dir) { this.dir = d; this.wait = FIRST; return d; }
    this.wait -= dt;
    if (this.wait <= 0) { this.wait += REPEAT; return d; }
    return null;
  }
}

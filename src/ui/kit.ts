// The building blocks every screen is made of: signs, panels, buttons, hint line, wool-cord highlight.
import { h, pic, raw, type Child } from './dom';
import { ICON, capyHead, type IconName } from './icons';
import { capy, type CapyId, type Outfit } from '../shared/roster';

export const icon = (name: IconName, cls = ''): HTMLElement => raw(`ico ${cls}`, ICON[name]);

/** Snow lying on a top edge. */
export const snow = (cls = ''): HTMLElement => h('i', `snow ${cls}`);

export function sign(title: string, cls = ''): HTMLElement {
  return h('div', `sign ${cls}`, h('i', 'rope l'), h('i', 'rope r'), h('h1', '', title), snow());
}
export const panel = (cls: string, ...kids: Child[]): HTMLElement => h('div', `panel ${cls}`, ...kids);

export function button(label: string, o: { icon?: IconName; cls?: string } = {}): HTMLButtonElement {
  const b = h('button', `btn ${o.cls ?? ''}`, o.icon && icon(o.icon), label && h('span', 'lbl', label));
  b.type = 'button';
  b.tabIndex = -1;
  return b;
}

/** The two phone buttons, drawn like on the phone. */
export function hints(...list: ['ok' | 'back' | 'move' | 'side', string][]): HTMLElement {
  const glyph = { ok: icon('check', 'key ok'), back: icon('back', 'key back'), move: raw('ico key stick', '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="10" fill="currentColor"/><path d="M24 2l6 7H18zM24 46l6-7H18zM2 24l7-6v12zM46 24l-7-6v12z" fill="currentColor"/></svg>'), side: raw('ico key stick', '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="10" fill="currentColor"/><path d="M2 24l8-7v14zM46 24l-8-7v14z" fill="currentColor"/></svg>') };
  return h('div', 'hints', ...list.map(([k, t]) => h('span', 'hint', glyph[k].cloneNode(true), t)));
}

export const portrait = (id: CapyId, cls = ''): HTMLElement => pic(`icons/capys/${id}.webp`, `portrait ${cls}`, capyHead(capy(id)));
/** Face of a racer. With an outfit it wears exactly that hat in that colour. */
export const head = (id: CapyId, cls = '', o?: Outfit): HTMLElement => pic(o ? `icons/mine/${id}_${o.hat}_${o.hat === 'none' || o.hat === 'yuzu' ? 'cherry' : o.color}.webp` : `icons/heads/${id}.webp`, `head ${cls}`, capyHead(capy(id)));

// ---------------------------------------------------------------- wool cord

/** A twisted wool cord around a rounded box as a 9-slice picture, in the scarf colour. */
export function cordImage(main: string, light: string): string {
  const R = 40, T = 17, P = 16, E = P * 4, S = (R + T) * 2 + E;       // corner radius, thickness, twist length, edge, size
  const c = document.createElement('canvas'), g = c.getContext('2d') as CanvasRenderingContext2D;
  c.width = c.height = S;
  const mid = T / 2 + 2, r = R, a = S - mid * 2 - r * 2, arc = Math.PI / 2 * r, per = 4 * (a + arc);
  const at = (d: number): [number, number, number] => {
    d = ((d % per) + per) % per;
    let q = Math.floor(d / (a + arc));
    let u = d - q * (a + arc), x: number, y: number, t: number;
    if (u < a) { x = mid + r + u; y = mid; t = 0; } else { u = (u - a) / r; x = mid + r + a + Math.sin(u) * r; y = mid + r - Math.cos(u) * r; t = u; }
    for (; q > 0; q--) { const nx = S - y, ny = x; x = nx; y = ny; t += Math.PI / 2; }
    return [x, y, t];
  };
  const n = Math.round(per / P * 2), step = per / n;
  const shade = (hex: string, k: number): string => {
    const v = parseInt(hex.slice(1), 16), f = (x: number): number => Math.round(Math.max(0, Math.min(255, k < 0 ? x * (1 + k) : x + (255 - x) * k)));
    return `rgb(${f(v >> 16)},${f((v >> 8) & 255)},${f(v & 255)})`;
  };
  g.lineCap = 'round';
  // dark core first, so the gaps between strands are deep
  g.strokeStyle = shade(main, -0.62); g.lineWidth = T - 1; g.beginPath();
  for (let d = 0; d <= per + 1; d += 2) { const [x, y] = at(d); if (d) g.lineTo(x, y); else g.moveTo(x, y); }
  g.stroke();
  for (let i = 0; i < n; i++) {
    const [x, y, t] = at((i + 0.5) * step), second = i % 4 === 3;
    const col = second ? light : main;
    g.save(); g.translate(x, y); g.rotate(t - 0.62);
    const gr = g.createLinearGradient(0, -T / 2, 0, T / 2);
    // light always from the top left of the screen
    const lit = Math.cos(t - 0.62 - 0.5);
    gr.addColorStop(0, shade(col, lit > 0 ? 0.38 : -0.35)); gr.addColorStop(0.45, col); gr.addColorStop(1, shade(col, lit > 0 ? -0.45 : 0.2));
    g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, T * 0.60, T * 0.235, 0, 0, 7); g.fill();
    g.strokeStyle = shade(col, 0.5); g.globalAlpha = 0.35; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-T * 0.42, -1); g.quadraticCurveTo(0, -2.6, T * 0.42, -1); g.stroke();
    g.restore();
  }
  return c.toDataURL();
}
export const CORD_SLICE = 57;

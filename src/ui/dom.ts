// Small DOM helpers, so the screens read like markup.
export type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  for (const k of kids) if (k) el.append(k);
  return el;
}

/** An element with trusted markup inside (our own icons). */
export function raw(cls: string, markup: string, tag: 'div' | 'span' = 'span'): HTMLElement {
  const el = document.createElement(tag);
  el.className = cls;
  el.innerHTML = markup;
  return el;
}

export const url = (path: string): string => import.meta.env.BASE_URL + path;

/** A picture that is replaced by `fallback` markup if the file is missing. */
export function pic(path: string, cls: string, fallback = ''): HTMLElement {
  const box = h('span', `pic ${cls}`), im = new Image();
  im.decoding = 'async';
  im.draggable = false;
  im.alt = '';
  im.onload = () => box.classList.add('ok');
  im.onerror = () => { im.remove(); box.classList.add('ok'); if (fallback) box.innerHTML = fallback; else box.classList.add('none'); };
  im.src = url(path);
  box.append(im);
  return box;
}

/** Writes text only when it changed. */
export function setText(el: HTMLElement, s: string): void {
  if ((el as HTMLElement & { _t?: string })._t !== s) { (el as HTMLElement & { _t?: string })._t = s; el.textContent = s; }
}

export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

export function formatTime(t: number, digits = 2): string {
  if (!isFinite(t) || t < 0) t = 0;
  const f = 10 ** digits, n = Math.floor(t * f + 1e-6), m = Math.floor(n / (60 * f)), s = n - m * 60 * f;
  return `${m}:${String(Math.floor(s / f)).padStart(2, '0')}.${String(s % f).padStart(digits, '0')}`;
}

export const ordinal = (n: number): string => (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');

/** Restarts a CSS animation class. */
export function replay(el: Element, cls: string): void {
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
}

/** Dark or light text on top of a colour. */
export function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#3a2010' : '#fff8ea';
}

// The rendered wood-and-ice parts. Each part is drawn once into a canvas at exactly the size it is shown,
// with its inlay and wool cord coloured in the player's scarf colour. While playing nothing is redrawn, only moved.
const BASE = import.meta.env.BASE_URL;
export const url = (path: string): string => BASE + path;

/** Picture size relative to the part's own diameter (room for snow and shadow), from tools/blender/controller_parts.py. */
export const FRAME = { btn: 1.28, stick: 1.22, knob: 1.30 };

const images = new Map<string, Promise<HTMLImageElement | null>>();

export function load(path: string): Promise<HTMLImageElement | null> {
  let p = images.get(path);
  if (!p) {
    p = new Promise(resolve => {
      const im = new Image();
      im.decoding = 'async';
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = url(path);
    });
    images.set(path, p);
  }
  return p;
}

const scratch = document.createElement('canvas');

/** The inlay sits on pale ice, so light scarf colours are deepened until the symbol stands out. */
function deep(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim()); if (!m) return hex;
  const n = parseInt(m[1], 16), c = [n >> 16 & 255, n >> 8 & 255, n & 255], lum = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255, k = Math.min(0.86, 0.4 / Math.max(lum, 0.01));
  return `rgb(${c.map(v => Math.round(v * k)).join(',')})`;
}

/** Draws `controller/<name>.webp`; if it has a tint sheet, colours the inlay. */
export async function paint(canvas: HTMLCanvasElement, name: string, cssSize: number, accent: string, tinted: boolean): Promise<void> {
  const job = `${name}|${Math.round(cssSize)}|${accent}`;
  if (canvas.dataset.job === job) return;
  canvas.dataset.job = job;
  const [base, sheet] = await Promise.all([load(`controller/${name}.webp`), tinted ? load(`controller/${name}_tint.webp`) : null]);
  if (canvas.dataset.job !== job || !base) return;      // a newer paint is on its way
  const px = Math.max(1, Math.min(base.width, Math.round(cssSize * Math.min(devicePixelRatio || 1, 3))));
  if (canvas.width !== px) { canvas.width = px; canvas.height = px; }
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingQuality = 'high';
  g.globalCompositeOperation = 'copy';
  g.drawImage(base, 0, 0, px, px);
  g.globalCompositeOperation = 'source-over';
  if (!sheet) return;
  const half = sheet.width / 2;
  scratch.width = scratch.height = px;
  const s = scratch.getContext('2d') as CanvasRenderingContext2D;
  s.imageSmoothingQuality = 'high';
  s.drawImage(sheet, 0, 0, half, half, 0, 0, px, px);
  s.globalCompositeOperation = 'multiply';
  s.fillStyle = deep(accent);
  s.fillRect(0, 0, px, px);
  // Multiply also fills the transparent area: cut it back to the inlay.
  s.globalCompositeOperation = 'destination-in';
  s.drawImage(sheet, 0, 0, half, half, 0, 0, px, px);
  g.drawImage(scratch, 0, 0);
  g.drawImage(sheet, half, 0, half, half, 0, 0, px, px);
}

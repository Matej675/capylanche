// Paper and snow confetti on one canvas. Only runs while something is in the air.
import { h } from './dom';

interface Bit { x: number; y: number; vx: number; vy: number; w: number; h: number; a: number; va: number; f: number; vf: number; c: string; life: number }

export class Confetti {
  readonly el = h('canvas', 'confetti');
  private bits: Bit[] = [];
  private last = 0;
  private running = false;

  /** x, y as a share of the screen. */
  burst(x: number, y: number, colors: string[], n = 90, power = 1): void {
    const w = innerWidth, H = innerHeight, u = Math.min(w / 1400, H / 876);
    if (this.el.width !== w || this.el.height !== H) { this.el.width = w; this.el.height = H; }
    for (let i = 0; i < n; i++) {
      const out = x < 0 ? 0.62 : x > 1 ? -0.62 : 0, a = -Math.PI / 2 + out + (Math.random() - 0.5) * (out ? 1.1 : 2.6), v = (out ? 1.35 : 1) * (380 + Math.random() * 620) * u * power;
      this.bits.push({ x: x * w, y: y * H, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: (9 + Math.random() * 11) * u, h: (6 + Math.random() * 8) * u, a: Math.random() * 6, va: (Math.random() - 0.5) * 9, f: Math.random() * 6, vf: 5 + Math.random() * 8, c: colors[i % colors.length], life: 2.6 + Math.random() * 1.4 });
    }
    if (!this.running) { this.running = true; this.last = performance.now(); requestAnimationFrame(this.step); }
  }

  private readonly step = (now: number): void => {
    const g = this.el.getContext('2d') as CanvasRenderingContext2D, dt = Math.min(0.04, (now - this.last) / 1000), u = Math.min(innerWidth / 1400, innerHeight / 876);
    this.last = now;
    g.clearRect(0, 0, this.el.width, this.el.height);
    this.bits = this.bits.filter(b => b.life > 0 && b.y < this.el.height + 40);
    for (const b of this.bits) {
      b.life -= dt; b.vy += 900 * u * dt; const drag = Math.exp(-1.7 * dt); b.vx *= drag; b.vy *= drag;
      b.x += b.vx * dt + Math.sin(b.f) * 22 * u * dt; b.y += b.vy * dt; b.a += b.va * dt; b.f += b.vf * dt;
      const s = Math.cos(b.f);
      g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.scale(1, s); g.globalAlpha = Math.min(1, b.life * 2);
      g.fillStyle = b.c; g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      if (s < 0) { g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); }
      g.restore();
    }
    if (this.bits.length) requestAnimationFrame(this.step); else { this.running = false; g.clearRect(0, 0, this.el.width, this.el.height); }
  };
}

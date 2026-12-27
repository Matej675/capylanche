// Puffs of powder snow when a button is pressed. One canvas, runs only while there is snow in the air.
interface Flake { x: number; y: number; vx: number; vy: number; r: number; t: number; life: number }

export class Puffs {
  private readonly g: CanvasRenderingContext2D;
  private readonly sprite: HTMLCanvasElement;
  private flakes: Flake[] = [];
  private running = false;
  private last = 0;
  private dpr = 1;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d') as CanvasRenderingContext2D;
    const s = this.sprite = document.createElement('canvas');
    s.width = s.height = 32;
    const c = s.getContext('2d') as CanvasRenderingContext2D;
    const grad = c.createRadialGradient(16, 16, 1, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(240,248,255,.75)');
    grad.addColorStop(1, 'rgba(220,238,255,0)');
    c.fillStyle = grad;
    c.fillRect(0, 0, 32, 32);
  }

  resize(w: number, h: number): void {
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
  }

  /** Powder thrown out from the rim of a round button, mostly from the snowy top edge. */
  burst(x: number, y: number, radius: number, strength = 1): void {
    const n = Math.round((10 + radius * 0.16) * strength);
    for (let i = 0; i < n; i++) {
      const top = Math.random() < 0.62;
      const a = top ? -Math.PI / 2 + (Math.random() - 0.5) * 1.9 : Math.random() * Math.PI * 2;
      const speed = (50 + Math.random() * 120) * (0.6 + radius / 160);
      this.flakes.push({
        x: x + Math.cos(a) * radius * 0.96, y: y + Math.sin(a) * radius * 0.96,
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed * 0.8 - 30,
        r: (2 + Math.random() ** 2 * 8) * (0.7 + radius / 220), t: 0, life: 0.35 + Math.random() * 0.35,
      });
    }
    if (this.flakes.length > 160) this.flakes.splice(0, this.flakes.length - 160);
    if (!this.running) { this.running = true; this.last = 0; requestAnimationFrame(this.frame); }
  }

  private readonly frame = (now: number): void => {
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0.008;
    this.last = now;
    const { g, dpr } = this;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.flakes = this.flakes.filter(f => (f.t += dt) < f.life);
    const drag = Math.exp(-4.2 * dt);
    for (const f of this.flakes) {
      f.vx *= drag;
      f.vy = f.vy * drag + 260 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      const k = f.t / f.life;
      const r = f.r * (1 + k * 1.3);
      g.globalAlpha = (1 - k) ** 1.4 * 0.95;
      g.drawImage(this.sprite, f.x - r, f.y - r, r * 2, r * 2);
    }
    g.globalAlpha = 1;
    this.running = this.flakes.length > 0;
    if (this.running) requestAnimationFrame(this.frame);
  };
}

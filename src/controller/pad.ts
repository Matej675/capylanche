// The controls: fixed joystick on the left, three buttons and a tiny pause on the right thumb's side.
//
// Touch Events are the source of truth: every event lists all fingers that are really down, so a finger the browser
// "forgot" to end can never leave a button stuck. On Chrome the joystick also listens to pointerrawupdate, which
// arrives before touchmove (those wait for the next frame).
import { BUTTONS, type Button, type PhoneState, type PulseKind } from '../shared/protocol';
import { ITEMS, type ItemId } from '../shared/roster';
import type { PhoneLink } from '../net/PhoneLink';
import { FRAME, paint, url } from './art';
import { onGesture, safeInsets, vibrate } from './device';
import { fallbackIcon } from './itemIcons';
import { computeLayout, type Circle, type PadLayout } from './layout';
import { Puffs } from './puff';
import { readStick, TRAVEL } from './stick';

type PartName = 'big' | 'item' | 'brake' | 'pause';
interface Held { part: PartName | 'stick' | null; role: string; x0: number; y0: number; y: number; done: boolean; over: 'item' | 'brake' | null }
interface Part { el: HTMLElement; faces: Map<string, [HTMLCanvasElement, HTMLCanvasElement]>; role: string; circle: Circle }

/** How far outside its drawn edge a button still answers, in px. The nearest button wins. */
const REACH: Record<PartName, number> = { big: 40, item: 24, brake: 20, pause: 14 };
/** The joystick can be grabbed anywhere within this many base radii. */
const STICK_REACH = 1.95;
/** A still finger on the item throws it forward after this long, in ms. Quick taps throw on lifting, slides go backward. */
const ITEM_REST = 160;
const PULSE_COLORS: Record<PulseKind, string> = { drift1: '#4db8ff', drift2: '#ff9a2e', drift3: '#c05cff', boost: '#fff3cf', hit: '#ff4b3a', land: '#ffffff', ready: '#ffffff' };

const div = (cls: string, parent: HTMLElement): HTMLElement => { const d = document.createElement('div'); d.className = cls; parent.append(d); return d; };
const CHEVRON = '<svg viewBox="0 0 24 24"><path d="M8 4l8 8-8 8" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export class Pad {
  layout!: PadLayout;
  private state: PhoneState;
  private readonly parts = {} as Record<PartName, Part>;
  private readonly stickEl: HTMLElement;
  private readonly baseCanvas: HTMLCanvasElement;
  private readonly knob: HTMLElement;
  private readonly knobCanvas: HTMLCanvasElement;
  private readonly rim: HTMLElement;
  private readonly arrows: HTMLElement[];
  private readonly slot: HTMLElement;
  private readonly pictures = new Map<ItemId, HTMLImageElement>();
  private readonly puffs: Puffs;

  private readonly held = new Map<number, Held>();
  private stickId: number | null = null;
  private stickPointer = -1;
  private lastPointer = { id: -1, x: 0, y: 0 };
  private knobPos = { x: 0, y: 0, vx: 0, vy: 0 };
  private springing = false;
  private lastMoveSent = 0;
  private rimHold = false;

  constructor(private readonly root: HTMLElement, fx: HTMLCanvasElement, private readonly link: PhoneLink, initial: PhoneState) {
    this.state = initial;
    this.puffs = new Puffs(fx);

    this.stickEl = div('stick', root);
    this.baseCanvas = document.createElement('canvas');
    this.stickEl.append(this.baseCanvas);
    this.rim = div('rim', this.stickEl);
    for (const d of ['up', 'down']) div(`carved ${d}`, this.stickEl).innerHTML = CHEVRON;   // left and right are carved into the wood, these two join them in the menus
    this.arrows = ['right', 'down', 'left', 'up'].map(d => { const a = div(`arrow ${d}`, this.stickEl); a.innerHTML = CHEVRON; return a; });
    this.knob = div('knob', this.stickEl);
    this.knobCanvas = document.createElement('canvas');
    this.knob.append(this.knobCanvas);

    const make = (name: PartName, roles: string[]): void => {
      const el = div(`part ${name}`, root);
      div('halo', el);
      const faces = new Map<string, [HTMLCanvasElement, HTMLCanvasElement]>();
      for (const r of roles) {
        const face = div('face', el);
        face.dataset.role = r;
        const up = document.createElement('canvas'), down = document.createElement('canvas');
        up.className = 'up';
        down.className = 'down';
        face.append(up, down);
        faces.set(r, [up, down]);
      }
      this.parts[name] = { el, faces, role: '', circle: { x: 0, y: 0, d: 0 } };
    };
    make('big', ['drift', 'confirm']);
    make('item', ['item', 'back']);
    make('brake', ['brake']);
    make('pause', ['pause', 'play']);
    const itemFace = this.parts.item.el.querySelector('[data-role=item]') as HTMLElement;
    this.slot = div('slot', itemFace);
    div('swipe', itemFace).innerHTML = CHEVRON;

    this.listen();
    this.relayout();
    this.apply(initial, true);
  }

  // ---------------------------------------------------------------- state from the tablet

  apply(s: PhoneState, force = false): void {
    const old = this.state;
    this.state = s;
    const race = s.screen === 'race' || s.screen === 'wait';
    if (force || s.screen !== old.screen) {
      this.root.dataset.screen = s.screen;
      this.setRole('big', race ? 'drift' : 'confirm');
      this.setRole('item', race ? 'item' : 'back');
      this.setRole('brake', 'brake');
      this.setRole('pause', s.screen === 'paused' ? 'play' : 'pause');
      // Fingers that are already down belong to the old screen: they do nothing until they are lifted.
      this.dropHeld();
      if (this.stickId !== null) this.moveStick(this.lastStick.x, this.lastStick.y); else this.output(0, 0);
      this.setRim(null);
    }
    if (force || s.layout.stick !== old.layout.stick || s.layout.buttons !== old.layout.buttons) this.relayout();
    if (force || s.accent !== old.accent) { document.documentElement.style.setProperty('--accent', s.accent); this.repaint(); }
    if (force || s.item !== old.item || s.itemReady !== old.itemReady) this.showItem(s.item, s.itemReady, force || !old.itemReady || s.item !== old.item);
  }

  pulse(k: PulseKind): void {
    if (k === 'ready') { this.popItem(); return; }
    if (k === 'drift1' || k === 'drift2' || k === 'drift3') { this.setRim(PULSE_COLORS[k], true); return; }
    this.setRim(PULSE_COLORS[k]);
    if (k === 'hit') this.root.animate([{ transform: 'none' }, { transform: 'translate(-7px,3px)' }, { transform: 'translate(6px,-3px)' }, { transform: 'translate(-3px,1px)' }, { transform: 'none' }], 260);
    if (k === 'hit' || k === 'land') for (const p of ['big', 'item'] as const) { const c = this.parts[p].circle; this.puffs.burst(c.x, c.y, c.d / 2, 0.5); }
    if (k === 'land' || k === 'hit') this.puffs.burst(this.layout.stick.x, this.layout.stick.y, this.layout.stick.d / 2, 0.6);
  }

  /** Lets go of everything (tab hidden, link lost, phone turned upright). */
  releaseAll(): void {
    this.held.clear();
    this.stickId = null;
    this.stickPointer = -1;
    for (const p of Object.values(this.parts)) p.el.classList.remove('pressed');
    this.link.input.driftHeld = this.link.input.brakeHeld = false;
    this.output(0, 0);
    this.spring();
  }

  // ---------------------------------------------------------------- drawing

  relayout(): void {
    const w = innerWidth, h = innerHeight;
    if (!w || !h) return;
    const L = this.layout = computeLayout(w, h, safeInsets(), this.state.layout);
    const place = (el: HTMLElement, c: Circle): void => {
      el.style.width = el.style.height = `${c.d}px`;
      el.style.transform = `translate3d(${Math.round(c.x - c.d / 2)}px,${Math.round(c.y - c.d / 2)}px,0)`;
    };
    place(this.stickEl, L.stick);
    for (const n of ['big', 'item', 'brake', 'pause'] as const) { this.parts[n].circle = L[n]; place(this.parts[n].el, L[n]); }
    this.puffs.resize(w, h);
    this.repaint();
    this.drawKnob();
  }

  private get travel(): number { return this.layout.stick.d * TRAVEL; }

  private repaint(): void {
    if (!this.layout) return;
    const { accent } = this.state, L = this.layout;
    void paint(this.baseCanvas, 'stick_base', L.stick.d * FRAME.stick, accent, false);
    void paint(this.knobCanvas, 'stick_knob', L.stick.d * 0.44 * FRAME.knob, accent, true);
    for (const n of ['big', 'item', 'brake', 'pause'] as const) {
      for (const [role, [up, down]] of this.parts[n].faces) {
        void paint(up, `btn_${role}`, L[n].d * FRAME.btn, accent, true);
        void paint(down, `btn_${role}_down`, L[n].d * FRAME.btn, accent, true);
      }
    }
  }

  private setRole(n: PartName, role: string): void {
    const p = this.parts[n];
    if (p.role === role) return;
    p.role = role;
    for (const f of p.el.querySelectorAll<HTMLElement>('.face')) f.classList.toggle('on', f.dataset.role === role);
  }

  private setRim(color: string | null, hold = false): void {
    this.rimHold = hold && color !== null;
    for (const a of this.rim.getAnimations()) a.cancel();
    if (!color) { this.rim.style.opacity = '0'; return; }
    this.rim.style.setProperty('--rim', color);
    this.rim.style.opacity = hold ? '1' : '0';
    this.rim.animate(hold ? [{ opacity: 1, transform: 'scale(1.09)' }, { opacity: 1, transform: 'scale(1)' }] : [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.12)' }], { duration: hold ? 180 : 420, easing: 'ease-out' });
  }

  private showItem(id: ItemId | null, ready: boolean, pop: boolean): void {
    this.parts.item.el.classList.toggle('empty', id === null);
    this.parts.item.el.classList.toggle('rolling', id !== null && !ready);
    if (id === null) { this.slot.replaceChildren(); return; }
    let im = this.pictures.get(id);
    if (!im) this.pictures.set(id, im = this.picture(id));
    if (this.slot.firstChild !== im) this.slot.replaceChildren(im);
    if (ready && pop) this.popItem();
  }

  private picture(id: ItemId): HTMLImageElement {
    const im = new Image();
    im.alt = '';
    im.onerror = () => { im.onerror = null; im.src = fallbackIcon(id); };
    im.src = url(`icons/items/${id}.webp`);
    return im;
  }

  /** Fetch item pictures early, so the first one appears at once. */
  preload(): void {
    for (const { id } of ITEMS) if (!this.pictures.has(id)) this.pictures.set(id, this.picture(id));
  }

  private popItem(): void {
    this.slot.animate([{ transform: 'scale(.55)' }, { transform: 'scale(1.16)', offset: 0.55 }, { transform: 'scale(1)' }], { duration: 300, easing: 'ease-out' });
    (this.parts.item.el.querySelector('.halo') as HTMLElement).animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.18)' }], { duration: 600, easing: 'ease-out' });
  }

  private drawKnob(): void {
    const { x, y } = this.knobPos;
    this.knob.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    const t = this.travel;
    const lit = [x / t, y / t, -x / t, -y / t];
    for (let i = 0; i < 4; i++) this.arrows[i].style.opacity = Math.max(0, Math.min(1, (lit[i] - 0.12) * 1.5)).toFixed(2);
  }

  /** The knob swings back to the middle on a stiff spring (looks only; the output is handled in letGo). */
  private spring(): void {
    if (this.springing) return;
    this.springing = true;
    let last = 0;
    const step = (now: number): void => {
      if (this.stickId !== null) { this.springing = false; return; }
      const dt = last ? Math.min(0.03, (now - last) / 1000) : 0.016;
      last = now;
      const k = this.knobPos;
      for (let i = 0; i < 4; i++) {                       // small steps keep the stiff spring stable
        const h = dt / 4;
        k.vx += (-900 * k.x - 38 * k.vx) * h;
        k.vy += (-900 * k.y - 38 * k.vy) * h;
        k.x += k.vx * h;
        k.y += k.vy * h;
      }
      if (Math.abs(k.x) + Math.abs(k.y) < 0.3 && Math.abs(k.vx) + Math.abs(k.vy) < 8) { this.knobPos = { x: 0, y: 0, vx: 0, vy: 0 }; this.springing = false; this.drawKnob(); return; }
      this.drawKnob();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------------------------------------------------------------- touch

  private listen(): void {
    const r = this.root;
    const opt = { passive: false } as const;
    const sync = (e: TouchEvent): void => {
      const down = new Set(Array.from(e.touches, t => t.identifier));
      for (const id of [...this.held.keys()]) if (id >= 0 && !down.has(id)) this.up(id, true);
    };
    r.addEventListener('touchstart', e => {
      e.preventDefault();
      sync(e);
      for (const t of Array.from(e.changedTouches)) this.down(t.identifier, t.clientX, t.clientY);
    }, opt);
    r.addEventListener('touchmove', e => {
      e.preventDefault();
      for (const t of Array.from(e.changedTouches)) this.move(t.identifier, t.clientX, t.clientY);
    }, opt);
    r.addEventListener('touchend', e => {
      e.preventDefault();
      for (const t of Array.from(e.changedTouches)) this.up(t.identifier, false);
      sync(e);
      // Fullscreen changes the size of everything, so never ask for it in the middle of a race.
      onGesture(this.state.screen !== 'race');
    }, opt);
    r.addEventListener('touchcancel', e => { for (const t of Array.from(e.changedTouches)) this.up(t.identifier, true); sync(e); });

    r.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') { this.down(-1, e.clientX, e.clientY); r.setPointerCapture(e.pointerId); }
      else this.lastPointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    r.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') this.move(-1, e.clientX, e.clientY); });
    r.addEventListener('pointerup', e => { if (e.pointerType === 'mouse') this.up(-1, false); });
    if ('onpointerrawupdate' in window) {
      r.addEventListener('pointerrawupdate', e => {
        const p = e as PointerEvent;
        if (p.pointerId === this.stickPointer && p.pointerType !== 'mouse') this.moveStick(p.clientX, p.clientY);
      });
    }
  }

  /** What is under this point? Buttons first (nearest edge wins), then the large joystick zone. */
  private hit(x: number, y: number): PartName | 'stick' | null {
    let best: PartName | null = null, dist = Infinity;
    const race = this.state.screen === 'race';
    for (const n of ['big', 'item', 'brake', 'pause'] as const) {
      if (n === 'brake' && !race) continue;
      if (n === 'pause' && this.state.screen === 'menu') continue;
      const c = this.parts[n].circle;
      const d = Math.hypot(x - c.x, y - c.y) - c.d / 2;
      if (d < REACH[n] && d < dist) { best = n; dist = d; }
    }
    if (best) return best;
    const s = this.layout.stick;
    return x < innerWidth * 0.47 && Math.hypot(x - s.x, y - s.y) < s.d / 2 * STICK_REACH ? 'stick' : null;
  }

  private down(id: number, x: number, y: number): void {
    const part = this.hit(x, y);
    const h: Held = { part, role: part && part !== 'stick' ? this.parts[part].role : '', x0: x, y0: y, y, done: false, over: null };
    // A second finger on something already held does nothing.
    for (const o of this.held.values()) if (part && o.part === part) h.part = null;
    this.held.set(id, h);
    if (!h.part) return;

    if (h.part === 'stick') {
      this.stickId = id;
      const p = this.lastPointer;
      this.stickPointer = id >= 0 && Math.abs(p.x - x) < 2 && Math.abs(p.y - y) < 2 ? p.id : -1;
      this.moveStick(x, y);
      return;
    }
    const p = this.parts[h.part];
    p.el.classList.add('pressed');
    this.puffs.burst(p.circle.x, p.circle.y, p.circle.d / 2);
    if (h.role === 'drift') this.link.input.driftHeld = true;
    if (h.role === 'brake') this.link.input.brakeHeld = true;
    // Everything fires on touch, except the item: there we wait to see whether it becomes a swipe.
    if (h.role !== 'item') this.fire(h.role === 'play' ? 'pause' : h.role as Button);
    else setTimeout(() => this.rest(id, h), ITEM_REST);
    this.tick(h.part === 'big' ? 14 : 10);
  }

  private move(id: number, x: number, y: number): void {
    const h = this.held.get(id);
    if (!h) return;
    if (h.part === 'stick') { this.moveStick(x, y); return; }
    if (h.role === 'drift') { this.roll(h, x, y); return; }
    if (h.role !== 'item' || h.done) return;
    h.y = y;
    const dx = x - h.x0, dy = y - h.y0;
    if (dy > Math.max(20, this.parts.item.circle.d * 0.24) && dy > Math.abs(dx) * 0.8) {
      h.done = true;
      this.fire('itemBack');
      this.throwItem(1);
      this.tick(18);
    }
  }

  /** The thumb that holds DRIFT may roll onto ITEM or BRAKE: the drift goes on and the other button works as well. */
  private roll(h: Held, x: number, y: number): void {
    const on = (n: 'item' | 'brake', more: number): boolean => { const c = this.parts[n].circle; return Math.hypot(x - c.x, y - c.y) < c.d / 2 + more; };
    // easy to stay on, a clear step to get on: a thumb that only wobbles on DRIFT never sets anything off
    const now = h.over && on(h.over, 10) ? h.over : on('item', -4) ? 'item' : on('brake', -4) ? 'brake' : null;
    if (now === h.over) return;
    if (now && [...this.held.values()].some(o => o !== h && o.part === now)) return;
    this.leave(h);
    if (!now) return;
    h.over = now;
    const p = this.parts[now];
    p.el.classList.add('pressed');
    this.puffs.burst(p.circle.x, p.circle.y, p.circle.d / 2);
    this.fire(now);
    if (now === 'item') this.throwItem(-1); else { this.link.input.brakeHeld = true; this.link.flush(); }
    this.tick(10);
  }

  private leave(h: Held): void {
    if (!h.over) return;
    this.parts[h.over].el.classList.remove('pressed');
    if (h.over === 'brake') { this.link.input.brakeHeld = false; this.link.flush(); }
    h.over = null;
  }

  /** A finger that rests on the item without sliding down means "forward": no need to wait until it is lifted. */
  private rest(id: number, h: Held): void {
    if (h.done || this.held.get(id) !== h) return;
    if (h.y - h.y0 > 4) return; // already sliding: the end of the swipe decides
    h.done = true; this.fire('item'); this.throwItem(-1);
  }

  private up(id: number, cancelled: boolean): void {
    const h = this.held.get(id);
    if (!h) return;
    this.held.delete(id);
    if (!h.part) return;
    if (h.part === 'stick') { this.letGo(); return; }
    this.parts[h.part].el.classList.remove('pressed');
    this.leave(h);
    if (h.role === 'drift') { this.link.input.driftHeld = false; if (this.rimHold) this.setRim(null); this.link.flush(); }
    if (h.role === 'brake') { this.link.input.brakeHeld = false; this.link.flush(); }
    if (h.role === 'item' && !h.done && !cancelled) { this.fire('item'); this.throwItem(-1); }
  }

  private fire(b: Button): void { if (BUTTONS.includes(b)) this.link.press(b); }

  /** The picture hops the way the item goes: up = forward, down = backward. */
  private throwItem(dir: 1 | -1): void {
    if (this.state.item && this.state.itemReady) this.slot.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${dir * 55}%) scale(.8)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'ease-out' });
  }

  private tick(ms: number): void { if (this.state.layout.vibration) vibrate(ms); }

  private dropHeld(): void {
    for (const h of this.held.values()) if (h.part && h.part !== 'stick') { this.leave(h); this.parts[h.part].el.classList.remove('pressed'); h.part = null; h.role = ''; }
    this.link.input.driftHeld = this.link.input.brakeHeld = false;
  }

  private lastStick = { x: 0, y: 0 };

  private moveStick(x: number, y: number): void {
    // Finger noise is well under a pixel: ignore it, but follow every real movement at once.
    if (Math.abs(x - this.lastStick.x) < 0.4 && Math.abs(y - this.lastStick.y) < 0.4 && this.knobPos.vx === 0) return;
    this.lastStick = { x, y };
    const s = this.layout.stick;
    const two = this.state.screen !== 'race' && this.state.screen !== 'wait';
    const o = readStick(x - s.x, y - s.y, this.travel, two);
    this.knobPos = { x: o.knobX, y: o.knobY, vx: 0, vy: 0 };
    this.drawKnob();
    this.output(o.x, o.y);
  }

  private output(x: number, y: number): void {
    const i = this.link.input;
    if (i.x === x && i.y === y) return;
    i.x = x;
    i.y = y;
    // A fast touch panel reports up to 240 times a second; the 60 Hz stream picks up whatever is skipped here.
    const now = performance.now();
    if (now - this.lastMoveSent >= 4) { this.lastMoveSent = now; this.link.flush(); }
  }

  /** Released: the steering runs back to the centre within about 60 ms, quick but without a jerk. */
  private letGo(): void {
    this.stickId = null;
    this.stickPointer = -1;
    this.lastStick = { x: -1, y: -1 };
    this.spring();
    if (this.state.screen !== 'race') { this.output(0, 0); this.link.flush(); return; }
    let x = this.link.input.x;
    const step = (): void => {
      if (this.stickId !== null) return;
      x = Math.abs(x) < 0.06 ? 0 : x * 0.42;
      this.output(x, 0);
      if (x !== 0) setTimeout(step, 14);
    };
    step();
  }
}

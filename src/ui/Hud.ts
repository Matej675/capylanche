// What you see while racing: place, item, line down the mountain, time, speed, warnings. Nothing else.
// Everything is written only when it changes and moved with transforms, so a frame costs almost nothing.
import type { HudState, RaceConfig } from '../game/types';
import { ITEMS, type CapyId, type ItemId, type Outfit } from '../shared/roster';
import { formatTime, h, ordinal, raw, replay, setText, url } from './dom';
import { head, icon } from './kit';
import { ICON } from './icons';
import type { Ui } from './Ui';

/** One fixed-width box per character: a running clock never shifts its neighbours. */
class Digits {
  readonly el: HTMLElement;
  private readonly cells: HTMLElement[] = [];
  private text = '';
  constructor(cls: string) { this.el = h('div', `digits ${cls}`); }
  set(t: string): void {
    if (t === this.text) return;
    while (this.cells.length < t.length) { const c = h('i', ''); this.cells.push(c); this.el.append(c); }
    for (let i = 0; i < this.cells.length; i++) {
      const c = t[i] ?? '';
      if (c === (this.text[i] ?? '')) continue;
      this.cells[i].textContent = c;
      this.cells[i].className = c === ':' || c === '.' ? 'thin' : '';
    }
    this.text = t;
  }
}

export class Hud {
  readonly el = h('div', 'hud');
  private readonly num = h('b', '', '1');
  private readonly suf = h('sup', '', 'st');
  private readonly place = h('div', 'place', this.num, this.suf);
  private readonly reel = h('div', 'reel');
  private readonly itemBox = h('div', 'item', h('i', 'frame'), h('div', 'win', this.reel), h('i', 'armed'));
  private readonly time = new Digits('time');
  private readonly delta = h('div', 'delta');
  private readonly speed = new Digits('kmh');
  private readonly speedBox = h('div', 'speed', this.speed.el, h('small', '', 'km/h'));
  private readonly map = h('div', 'map', raw('ico top', ICON.summit), h('div', 'cable'), raw('ico low', ICON.village));
  private readonly lane = h('div', 'lane');
  private readonly heads = new Map<CapyId, { el: HTMLElement; u: number; z: number }>(); private readonly spot = new Map<CapyId, number>(); private readonly col = new Map<CapyId, number>();
  private readonly slide = h('div', 'slide', h('i'));
  private readonly chase = [0, 1].map(() => ({ el: h('div', 'chaser', h('i')), capy: '', on: false }));
  private readonly warn = h('div', 'warn', icon('rocket', 'r'), icon('yeti', 'y'), icon('slide', 's'), h('i', 'arrow'));
  private readonly edge = h('div', 'edge');
  private readonly big = h('div', 'big');
  private readonly banner = h('div', 'banner', h('span', ''));
  private readonly final = h('div', 'final', h('span', '', 'Final stretch!'));
  private on = false;
  private s = { place: 0, item: null as ItemId | null, spin: false, armed: false, count: -1, final: false, banner: '', boost: false, warn: false, kind: '', av: -1, none: false };
  private readonly pics = new Map<ItemId, HTMLElement>();

  constructor(private readonly ui: Ui) {
    this.map.append(this.lane);
    for (const i of ITEMS) {
      const im = new Image();
      im.src = url(`icons/items/${i.id}.webp`);
      im.decoding = 'async'; im.alt = '';
      const box = h('span', 'pick', im);
      this.pics.set(i.id, box);
      this.reel.append(box);
    }
    this.el.append(this.edge, this.itemBox, this.place, h('div', 'clock', this.time.el, this.delta), this.speedBox, this.map, this.warn, ...this.chase.map(c => c.el), this.banner, this.final, this.big);
  }

  /** New race. */
  private outfit?: Outfit;
  reset(cfg: RaceConfig): void {
    this.outfit = cfg.player.outfit;
    this.lane.replaceChildren(this.slide);
    this.heads.clear();
    this.s = { place: 0, item: null, spin: false, armed: false, count: -1, final: false, banner: '', boost: false, warn: false, kind: '', av: -1, none: false };
    this.el.className = `hud ${cfg.mode}`; this.el.style.transition = '';
    this.itemBox.className = 'item';
    for (const p of this.pics.values()) p.classList.remove('on');
    this.big.className = 'big';
    this.final.classList.remove('on');
    this.banner.classList.remove('on');
    this.warn.classList.remove('on');
    this.delta.textContent = '';
    this.on = false;
  }
  /** now = without the short fade, for hard picture cuts */
  hide(now = false): void { this.on = false; this.el.style.transition = now ? 'none' : ''; this.el.classList.remove('on'); }
  veil(v: boolean): void { this.el.classList.toggle('veiled', v); }

  /** 3, 2, 1, 0 = GO, -1 = nothing. */
  count(n: number): void {
    if (n < 0) { this.big.className = 'big'; return; }
    this.big.textContent = n === 0 ? 'GO!' : String(n);
    this.big.className = 'big';
    void this.big.offsetWidth;
    this.big.className = `big on ${n === 0 ? 'go' : ''}`;
  }

  update(h0: HudState): void {
    const s = this.s;
    if (h0.visible !== this.on) { this.on = h0.visible; this.el.classList.toggle('on', this.on); }
    if (h0.countdown !== s.count) { s.count = h0.countdown; this.count(s.count); }
    if (!this.on) return;

    if (h0.place !== s.place && h0.place > 0) {
      const up = h0.place < s.place;
      if (s.place) { this.ui.audio.play(up ? 'placeUp' : 'placeDown'); replay(this.place, up ? 'up' : 'down'); this.place.classList.remove(up ? 'down' : 'up'); }
      s.place = h0.place;
      setText(this.num, String(h0.place));
      setText(this.suf, ordinal(h0.place));
      this.place.dataset.p = String(Math.min(4, h0.place));
    }

    // item: the pictures run past while the roulette spins, then the one you got pops in
    const spin = h0.roulette > 0;
    if (spin !== s.spin) { s.spin = spin; this.itemBox.classList.toggle('spin', spin); if (spin) this.show(null); else if (h0.item) this.pop(h0.item); }
    if (h0.item !== s.item) { s.item = h0.item; if (!spin) { if (h0.item) this.pop(h0.item); else { this.show(null); replay(this.itemBox, 'used'); } } }
    { const none = !spin && !h0.item; if (none !== s.none) { s.none = none; this.itemBox.classList.toggle('none', none); } }
    if (h0.itemArmed !== s.armed) { s.armed = h0.itemArmed; this.itemBox.classList.toggle('shield', s.armed); }

    this.time.set(formatTime(h0.time, 1));
    this.speed.set(String(Math.round(h0.kmh)).padStart(3, ' '));
    if (h0.boosting !== s.boost) { s.boost = h0.boosting; this.speedBox.classList.toggle('boost', s.boost); }
    if (isFinite(h0.ghostDelta)) { const d = h0.ghostDelta; setText(this.delta, `${d <= 0 ? '−' : '+'}${Math.abs(d).toFixed(1)}`); this.delta.classList.toggle('good', d <= 0); }

    h0.chasers.forEach((c, i) => {
      const e = this.chase[i], on = c.near > 0;
      if (on !== e.on) { e.on = on; e.el.classList.toggle('on', on); }
      if (!on) return;
      if (e.capy !== c.capy) { e.capy = c.capy; e.el.replaceChildren(h('i'), head(c.capy)); e.el.style.setProperty('--k', c.color); }
      e.el.style.transform = `translateX(${(c.x * 23).toFixed(1)}vw) scale(${(0.62 + c.near * 0.5).toFixed(2)})`;
    });
    const av = h0.avalanche < 0 ? -1 : Math.round(h0.avalanche * 500);
    if (av !== s.av) { s.av = av; this.slide.classList.toggle('on', av >= 0); if (av >= 0) this.slide.style.height = `${av / 5}%`; }
    // every head stands at its true place on the course; heads that would cover each other move sideways, not along the line
    this.columns(h0.racers);
    for (const r of h0.racers) {
      let e = this.heads.get(r.capy);
      if (!e) {
        const el = h('div', `racer ${r.isPlayer ? 'me' : ''}`, head(r.capy, '', r.isPlayer ? this.outfit : undefined));
        el.style.setProperty('--k', r.color);
        el.style.setProperty('--col', String(this.col.get(r.capy) ?? 0)); this.lane.append(el);
        this.heads.set(r.capy, e = { el, u: -1, z: -1 });
      }
      // whole steps of 1/500 of the line are finer than a pixel
      const u = Math.round(Math.max(-0.02, Math.min(1.02, this.spot.get(r.capy) ?? r.u)) * 500);
      if (u !== e.u) { e.u = u; e.el.style.transform = `translateY(${u / 5}%)`; }
      const z = r.isPlayer ? 20 : 9 - r.place;
      if (z !== e.z) { e.z = z; e.el.style.zIndex = String(z); }
    }

    const w = h0.warn > 0.01;
    if (w !== s.warn || (w && h0.warnKind !== s.kind)) {
      s.warn = w; s.kind = h0.warnKind;
      this.warn.className = `warn ${w ? 'on' : ''} ${h0.warnKind}`;
      this.edge.classList.toggle('on', w); this.edge.classList.toggle('cold', h0.warnKind === 'powder');
    }
    if (w) {
      this.warn.style.transform = `translateX(${(h0.warnSide * 26).toFixed(1)}vw) scale(${(0.72 + h0.warn * 0.5).toFixed(2)})`;
      this.edge.style.opacity = (0.25 + h0.warn * 0.75).toFixed(2);
    }

    if (h0.finalText !== s.final) { s.final = h0.finalText; if (s.final) replay(this.final, 'on'); else this.final.classList.remove('on'); }
    if (h0.banner !== s.banner) { s.banner = h0.banner; if (s.banner) { (this.banner.firstChild as HTMLElement).textContent = s.banner; replay(this.banner, 'on'); } else this.banner.classList.remove('on'); }
  }

  /** Heads close together fan out over three columns; along the line a head moves by 4 % at most, and always away from you: who is ahead looks ahead. */
  private columns(racers: HudState['racers']): void {
    const mine = racers.find(r => r.isPlayer)?.u ?? 0, GAP = 0.052, MAX = 0.04; this.spot.clear();
    for (const dir of [1, -1]) {
      const last = [-9, -9, -9], list = racers.filter(r => !r.isPlayer && (dir > 0 ? r.u >= mine : r.u < mine)).sort((a, b) => (a.u - b.u) * dir);
      for (const r of list) {
        const old = this.col.get(r.capy) ?? 0; let c = old, need = Math.max(0, last[old] + GAP - r.u * dir) - 0.012;
        for (let k = 0; k < 3; k++) { const n = Math.max(0, last[k] + GAP - r.u * dir); if (n < need) { need = n; c = k; } }
        const u = r.u * dir + Math.min(MAX, Math.max(0, last[c] + GAP - r.u * dir)); last[c] = u; this.spot.set(r.capy, u * dir);
        if (c !== old || !this.col.has(r.capy)) { this.col.set(r.capy, c); this.heads.get(r.capy)?.el.style.setProperty('--col', String(c)); }
      }
    }
  }

  private show(id: ItemId | null): void { for (const [k, p] of this.pics) p.classList.toggle('on', k === id); }
  private pop(id: ItemId): void { this.show(id); replay(this.itemBox, 'got'); }
}

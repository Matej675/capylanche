import { CAPYS, COLORS, HATS, SCARVES, capy, type HatId, type Outfit } from '../../shared/roster';
import { h, pic, raw, replay, setText } from '../dom';
import { button, hints, icon, panel, portrait, sign, snow } from '../kit';
import { WEAR } from '../icons';
import { Nav, type Dir, type Item, type Row } from '../nav';
import { isHatOpen, save, store, unlocks, type UnlockId } from '../save';
import { Screen } from '../Screen';
import type { Ui } from '../Ui';

export class CapyScreen extends Screen {
  private readonly name = h('h2', '');
  private readonly blurb = h('p', 'motto');
  private readonly plate = h('div', 'nameplate', this.name, this.blurb);
  private readonly note = h('div', 'locknote');
  private readonly labels: Record<'hat' | 'scarf' | 'color', HTMLElement> = { hat: h('span', 'val'), scarf: h('span', 'val'), color: h('span', 'val') };
  private readonly chips: { hat: Item[]; scarf: Item[]; color: Item[] };
  private readonly tiles: Item[];
  private readonly ready: Item;

  constructor(ui: Ui) {
    super(ui, 'capy');
    this.stage = 'wardrobe';
    const c = save().choice;
    this.tiles = CAPYS.map(d => {
      const el = h('button', 'tile', portrait(d.id));
      return { el, focus: () => this.set({ capy: d.id }), confirm: () => this.done() };
    });
    const chip = (kind: 'hat' | 'scarf' | 'color', id: string, inside: HTMLElement, open = true): Item => {
      const el = h('button', `chip ${kind}`, inside, !open && icon('lock', 'locked'));
      el.dataset.ring = 'chip';
      if (!open) el.classList.add('off');
      return { el, focus: () => this.wear(kind, id, open), confirm: () => { if (open) this.done(); else { ui.sfx('uiError'); replay(this.note, 'nudge'); } } };
    };
    this.chips = {
      hat: HATS.map(x => chip('hat', x.id, pic(`icons/wear/${x.id}.webp`, 'wear', WEAR[x.id]), isHatOpen(x.id))),
      scarf: SCARVES.map(x => chip('scarf', x.id, pic(`icons/wear/${x.id === 'none' ? 'none' : 'scarf_' + x.id}.webp`, 'wear', WEAR[x.id]))),
      color: COLORS.map(x => { const i = raw('ball', ''); i.style.setProperty('--k', x.main); i.style.setProperty('--k2', x.light); return chip('color', x.id, i); }),
    };
    const random = button('Random', { icon: 'dice', cls: 'plain' });
    const go = button('Ready', { icon: 'check', cls: 'go big' });
    this.ready = { el: go, confirm: () => { ui.sfx('uiReady'); ui.stages.get('wardrobe')?.react('ready'); ui.audio.voice(save().choice.capy, 'own'); ui.toSled(); } };
    const dice: Item = { el: random, confirm: () => this.random() };

    const grid = h('div', 'grid', ...this.tiles.map(t => t.el));
    const row = (label: string, kind: 'hat' | 'scarf' | 'color'): HTMLElement => h('div', `wearrow ${kind}`, h('div', 'cap', h('b', '', label), this.labels[kind]), h('div', 'chips', ...this.chips[kind].map(x => x.el)));
    const board = panel('board', snow(), grid, row('Hat', 'hat'), row('Scarf', 'scarf'), row('Colour', 'color'));
    const title = sign('Who is racing?');
    const right = h('div', 'right', this.plate, this.note, h('div', 'row', random, go));
    this.el.append(title, board, right, hints(['move', 'Change'], ['ok', 'Ready'], ['back', 'Back']));
    this.stagger(title, board, right);

    const gridHome = (r: number) => (): number => { const i = CAPYS.findIndex(x => x.id === save().choice.capy); return i >> 2 === r ? i % 4 : i % 4; };
    const worn = (kind: 'hat' | 'scarf' | 'color') => (): number => { const o = save().choice.outfit, all: { id: string }[] = kind === 'hat' ? HATS : kind === 'scarf' ? SCARVES : COLORS; return Math.max(0, all.findIndex(x => x.id === o[kind])); };
    const rows: Row[] = [
      { items: this.tiles.slice(0, 4), home: gridHome(0) }, { items: this.tiles.slice(4), home: gridHome(1) },
      { items: this.chips.hat, home: worn('hat') }, { items: this.chips.scarf, home: worn('scarf') }, { items: this.chips.color, home: worn('color') },
      { items: [dice, this.ready], home: () => 1 },
    ];
    this.nav = new SideNav(rows, 5, 1);
    void c;
  }

  override enter(): void {
    const s = this.ui.stages.get('wardrobe');
    if (s) { s.choose(save().choice); s.view('capy'); } else void this.ui.stages.prepare('wardrobe').then(w => { w?.choose(save().choice); if (this.ui.current === this) w?.view('capy'); });
    this.paint();
  }

  private set(p: { capy?: typeof CAPYS[number]['id']; outfit?: Partial<Outfit> }): void {
    store(d => { if (p.capy) d.choice.capy = p.capy; Object.assign(d.choice.outfit, p.outfit); });
    const w = this.ui.stages.get('wardrobe');
    w?.choose(save().choice);
    w?.react('hop');
    if (p.capy) this.ui.audio.voice(p.capy, 'own');
    this.paint();
  }

  private wear(kind: 'hat' | 'scarf' | 'color', id: string, open: boolean): void {
    this.note.classList.remove('on');
    if (!open) {
      const u = unlocks()[id as UnlockId];
      this.note.replaceChildren(icon('lock'), h('span', '', h('b', '', u.name), h('small', '', `${u.how}${u.need > 1 ? ` (${u.have} of ${u.need})` : ''}`)));
      this.note.classList.add('on');
      return;
    }
    if (save().choice.outfit[kind] === id) return;
    store(d => { (d.choice.outfit as unknown as Record<string, string>)[kind] = id; });
    if (kind === 'color') this.ui.applyAccent();
    this.ui.sfx('uiPoof');
    const w = this.ui.stages.get('wardrobe');
    w?.choose(save().choice);
    w?.react(kind);
    this.paint();
  }

  private random(): void {
    const any = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
    const hat = any(HATS.filter(x => isHatOpen(x.id))).id as HatId;
    store(d => { d.choice.capy = any(CAPYS.filter(x => x.id !== d.choice.capy)).id; d.choice.outfit = { hat, scarf: any(SCARVES).id, color: any(COLORS).id }; });
    this.ui.applyAccent();
    this.ui.sfx('uiPoof');
    this.ui.audio.voice(save().choice.capy, 'surprised');
    const w = this.ui.stages.get('wardrobe');
    w?.choose(save().choice);
    w?.react('hat');
    this.paint();
  }

  /** Confirm on a portrait or a hat: that is the one, on to Ready. */
  private done(): void { this.ui.sfx('uiConfirm'); this.nav.to(this.ready); }

  private paint(): void {
    const { capy: id, outfit: o } = save().choice, d = capy(id);
    this.tiles.forEach((t, i) => t.el.classList.toggle('sel', CAPYS[i].id === id));
    this.chips.hat.forEach((t, i) => t.el.classList.toggle('sel', HATS[i].id === o.hat));
    this.chips.scarf.forEach((t, i) => t.el.classList.toggle('sel', SCARVES[i].id === o.scarf));
    this.chips.color.forEach((t, i) => t.el.classList.toggle('sel', COLORS[i].id === o.color));
    setText(this.labels.hat, HATS.find(x => x.id === o.hat)?.name ?? '');
    setText(this.labels.scarf, SCARVES.find(x => x.id === o.scarf)?.name ?? '');
    setText(this.labels.color, COLORS.find(x => x.id === o.color)?.name ?? '');
    if (this.name.textContent !== d.name) { setText(this.name, d.name); setText(this.blurb, d.blurb); replay(this.plate, 'swap'); }
  }

  override back(): void { this.ui.sfx('uiBack'); this.ui.toMode(); }
}

/** The board is left, Ready is right: pushing past the right edge of the board jumps to Ready, left from there goes back. */
class SideNav extends Nav {
  private from = 4;
  override move(d: Dir): boolean {
    const last = this.rows.length - 1;
    if (d === 'left' && this.row === last && this.col === 0) { this.row = this.from; this.col = this.rows[this.from].home?.() ?? 0; return true; }
    const was = this.row;
    if (super.move(d)) { if (this.row !== last) this.from = this.row; return true; }
    if (d === 'right' && was !== last) { this.from = was; this.row = last; this.col = 1; return true; }
    return false;
  }
}

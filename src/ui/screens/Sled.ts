import { SLEDS, sled } from '../../shared/roster';
import { h, pic, replay, setText } from '../dom';
import { button, hints, icon, panel, sign, snow } from '../kit';
import { ICON, type IconName } from '../icons';
import { Nav } from '../nav';
import { isSledOpen, save, store, unlocks } from '../save';
import { Screen } from '../Screen';
import type { Ui } from '../Ui';

const BARS: [keyof typeof SLEDS[number]['bars'], string, IconName][] = [['speed', 'Speed', 'speed'], ['accel', 'Acceleration', 'accel'], ['handling', 'Handling', 'handling'], ['weight', 'Weight', 'weight']];

export class SledScreen extends Screen {
  /** What is on the platform; may be a locked one, which is never saved. */
  private shown = save().choice.sled;
  private readonly name = h('h2', '');
  private readonly blurb = h('p', '');
  private readonly head = h('div', 'who', this.name, this.blurb);
  private readonly fills = BARS.map(() => h('i', 'fill'));
  private readonly tiles;
  private readonly go = button('Ready', { icon: 'check', cls: 'go big' });
  private readonly lock = h('div', 'lockbar');

  constructor(ui: Ui) {
    super(ui, 'sled');
    this.stage = 'wardrobe';
    this.tiles = SLEDS.map(s => ({
      el: h('button', 'tile', pic(`icons/sleds/${s.id}.webp`, 'art', ICON.sled), !isSledOpen(s.id) && icon('lock', 'locked')),
      focus: () => this.pick(s.id), confirm: () => this.ready(),
    }));
    const bars = h('div', 'bars', ...BARS.map(([, label, ic], i) => h('div', 'bar', icon(ic), h('span', 'cap', label), h('span', 'track', this.fills[i], h('u', ''), h('u', ''), h('u', ''), h('u', '')))));
    const title = sign('Pick your sled');
    const stats = panel('stats', snow(), this.head, bars);
    const strip = h('div', 'strip', ...this.tiles.map(t => t.el));
    this.el.append(title, stats, this.lock, strip, h('div', 'corner', this.go), hints(['side', 'Change sled'], ['ok', 'Ready'], ['back', 'Back']));
    this.stagger(title, stats, strip, this.go);
    this.nav = new Nav([{ items: this.tiles, loop: true }], 0, Math.max(0, SLEDS.findIndex(s => s.id === this.shown)));
    // Ready is always what Confirm does here, so tapping it only has to work, not to be reached.
    this.go.addEventListener('click', () => this.ready());
  }

  override enter(): void {
    const s = this.ui.stages.get('wardrobe');
    if (s) { s.choose(save().choice); s.view('sled'); } else void this.ui.stages.prepare('wardrobe').then(w => { w?.choose(save().choice); if (this.ui.current === this) w?.view('sled'); });
    this.paint();
  }

  private pick(id: typeof this.shown): void {
    this.shown = id;
    if (isSledOpen(id)) store(d => { d.choice.sled = id; });
    this.ui.stages.get('wardrobe')?.choose({ ...save().choice, sled: id });
    this.ui.sfx('uiSwipe');
    this.paint();
  }

  private paint(): void {
    const d = sled(this.shown), open = isSledOpen(d.id);
    this.tiles.forEach((t, i) => t.el.classList.toggle('sel', SLEDS[i].id === d.id));
    BARS.forEach(([k], i) => { this.fills[i].style.transform = `scaleX(${d.bars[k] / 5})`; });
    if (this.name.textContent !== d.name) { setText(this.name, d.name); setText(this.blurb, d.blurb); replay(this.head, 'swap'); }
    this.el.classList.toggle('islocked', !open);
    if (!open) { const u = unlocks().tub; this.lock.replaceChildren(icon('lock'), h('span', '', h('b', '', 'Not yours yet'), h('small', '', `${u.how}. ${u.have} of ${u.need} routes`))); }
  }

  private ready(): void {
    if (!isSledOpen(this.shown)) { this.ui.sfx('uiError'); replay(this.lock, 'nudge'); return; }
    this.ui.sfx('uiReady');
    this.ui.stages.get('wardrobe')?.react('ready');
    this.ui.audio.voice(save().choice.capy, 'cheer');
    this.go.classList.add('press');
    this.ui.toTrack();
  }
  override back(): void { this.ui.sfx('uiBack'); this.ui.toCapy(); }
}

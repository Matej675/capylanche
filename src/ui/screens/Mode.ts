import { h, pic } from '../dom';
import { button, hints, icon, panel, sign, snow } from '../kit';
import { ICON, type IconName } from '../icons';
import { Nav, type Item, type Row } from '../nav';
import { save, store } from '../save';
import { Screen } from '../Screen';
import type { Ui } from '../Ui';

export class ModeScreen extends Screen {
  constructor(ui: Ui) {
    super(ui, 'mode');
    const card = (id: 'quick' | 'gp' | 'trial', name: string, text: string, ic: IconName): Item => {
      const el = h('button', `card ${id}`, snow(), pic(`ui/art/mode_${id}.webp`, 'art', ICON[ic]), h('span', 'text', h('b', '', name), h('small', '', text)));
      el.dataset.ring = 'card';
      return { el, confirm: () => { ui.sfx('uiConfirm'); ui.chooseMode(id); } };
    };
    const big = [card('quick', 'Quick Race', 'Eight sleds, one mountain', 'flag')];
    if (ui.trackCount > 1) big.push(card('gp', 'Grand Prix', `${ui.trackCount} mountains, most points wins`, 'trophy'));
    big.push(card('trial', 'Time Trial', 'Just you and your best ghost', 'clock'));
    const small = (label: string, ic: IconName, act: () => void): Item => ({ el: button(label, { icon: ic, cls: 'plain' }), confirm: () => { ui.sfx('uiConfirm'); act(); } });
    const low = [small('How to play', 'book', () => void ui.startTutorial()), small('Settings', 'gear', () => ui.toSettings(() => ui.toMode())), small('Credits', 'heart', () => ui.toCredits())];
    const title = sign('Ready when you are');
    const cards = h('div', `cards n${big.length}`, ...big.map(b => b.el)), row = h('div', 'lowrow', ...low.map(b => b.el));
    this.el.append(title, cards, row, hints(['move', 'Choose'], ['ok', 'Select']));
    this.stagger(title, ...big.map(b => b.el), ...low.map(b => b.el));
    const rows: Row[] = [{ items: big }, { items: low }];
    this.nav = new Nav(rows, 0, Math.max(0, big.findIndex(b => b.el.classList.contains(save().mode))));
  }
  override enter(): void { this.ui.stages.get('title')?.view('menu'); }
}

/** First visit: a practice run, or straight in. */
export class OfferScreen extends Screen {
  constructor(ui: Ui) {
    super(ui, 'offer');
    const go = button('Show me', { icon: 'play', cls: 'go' }), no = button('Skip', { cls: 'plain' });
    const box = panel('dialog', snow(), h('h2', '', 'First time on the mountain?'), h('p', '', 'A 30-second practice run shows you steering, drifting and items.'), h('div', 'row', go, no));
    this.el.append(box);
    this.nav = new Nav([{ items: [
      { el: go, confirm: () => { ui.sfx('uiConfirm'); void ui.startTutorial(); } },
      { el: no, confirm: () => { ui.sfx('uiConfirm'); this.skip(); } },
    ] }]);
  }
  private skip(): void { store(d => { d.tutorial = true; }); this.ui.toMode(); }
  override enter(): void { this.ui.stages.get('title')?.view('menu'); }
  override back(): void { this.ui.sfx('uiBack'); this.skip(); }
}

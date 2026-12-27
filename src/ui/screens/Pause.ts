import type { LinkState } from '../../net/HostLink';
import { h } from '../dom';
import { button, hints, panel, sign, snow } from '../kit';
import type { IconName } from '../icons';
import { Nav, type Item } from '../nav';
import { Screen } from '../Screen';
import type { Ui } from '../Ui';
import { PairCard } from './Pair';

export class PauseScreen extends Screen {
  constructor(ui: Ui) {
    super(ui, 'pause');
    this.stage = null;
    const practice = ui.lastConfig?.mode === 'tutorial';
    const act = (label: string, ic: IconName, cls: string, f: () => void): Item => ({ el: button(label, { icon: ic, cls }), confirm: () => { ui.sfx('uiConfirm'); f(); } });
    const items = [
      act('Resume', 'play', 'go', () => ui.resumeRace()),
      act('Restart', 'restart', '', () => ui.restartRace()),
      act('Settings', 'gear', '', () => ui.toSettings(() => ui.openOverlay(new PauseScreen(ui)), true)),
      act(practice ? 'Skip practice' : 'Quit race', 'home', '', () => ui.leaveRace(() => ui.toMode())),
    ];
    const title = sign('Paused'), box = panel('menu', snow(), ...items.map(i => i.el));
    this.el.append(h('div', 'stackbox', title, box), hints(['ok', 'Select'], ['back', 'Resume']));
    this.stagger(title, box);
    this.nav = new Nav(items.map(i => ({ items: [i] })));
  }
  override back(): void { this.ui.sfx('uiBack'); this.ui.resumeRace(); }
}

/** The phone went away. Shows how to get it back and carries on by itself once it is there. */
export class ReconnectScreen extends Screen {
  private readonly card: PairCard;
  private done = false;
  constructor(ui: Ui) {
    super(ui, 'reconnect');
    this.stage = null;
    this.card = new PairCard(ui);
    const quit = button('Quit race', { icon: 'home' });
    this.el.append(panel('lostbox', snow(), h('div', 'qrbox', this.card.qr), h('div', 'info', h('h2', '', 'Phone lost'), h('p', '', 'Wake your phone or scan again. The race waits for you.'), h('div', 'codebox', h('span', '', 'Room code'), this.card.code), this.card.state)));
    // Only reachable by touch: there is no phone to steer with right now.
    if (ui.inRace) { this.el.append(h('div', 'corner', quit)); quit.addEventListener('click', () => ui.leaveRace(() => ui.toMode())); }
  }
  override enter(): void { this.card.set(this.ui.link.state); }
  link(s: LinkState): void {
    this.card.set(s);
    if (s !== 'connected' || this.done) return;
    this.done = true;
    setTimeout(() => {
      if (this.ui.link.state !== 'connected') { this.done = false; return; }
      if (this.ui.current !== this) return;
      if (this.ui.inRace) this.ui.resumeRace(); else this.ui.closeOverlay();
    }, 500);
  }
}

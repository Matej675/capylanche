import { h, url } from '../dom';
import { hints, panel, sign, snow } from '../kit';
import { Screen } from '../Screen';
import type { Ui } from '../Ui';
import { logo } from './Title';

interface CreditsFile { sections: { title: string; items: { what: string; who: string; licence: string; url?: string }[] }[] }

export class CreditsScreen extends Screen {
  private readonly roll = h('div', 'roll');
  private readonly box = h('div', 'window', this.roll);
  private y = 0;
  private hold = 1.2;
  constructor(ui: Ui) {
    super(ui, 'credits');
    const title = sign('Credits');
    this.el.append(title, panel('sheet', snow(), this.box), hints(['move', 'Scroll'], ['back', 'Back']));
    this.roll.append(logo(), h('p', 'lead', 'A small game about staying calm at 140 km/h.'));
    void fetch(url('credits.json')).then(r => r.json()).then((c: CreditsFile) => {
      for (const s of c.sections) this.roll.append(h('h3', '', s.title), ...s.items.map(i => h('div', 'credit', h('b', '', i.what), h('span', '', [i.who, i.licence].filter(Boolean).join(', ')))));
      this.roll.append(h('p', 'lead', 'Thank you. The water is still warm.'));
    }).catch(() => this.roll.append(h('p', '', 'The credits are in CREDITS.md next to the game.')));
  }
  override update(dt: number): void {
    const y = this.ui.link.input.y, max = Math.max(0, this.roll.scrollHeight - this.box.clientHeight);
    if (Math.abs(y) > 0.2) { this.y += y * 620 * dt; this.hold = 1.5; } else if ((this.hold -= dt) < 0) this.y += 46 * dt * Math.min(1.6, innerHeight / 876);
    this.y = Math.max(0, Math.min(max, this.y));
    this.roll.style.transform = `translateY(${-this.y.toFixed(1)}px)`;
  }
  override confirm(): boolean { this.back(); return true; }
  override back(): void { this.ui.sfx('uiBack'); this.ui.toMode(); }
}

import { h, pic } from '../dom';
import { Screen } from '../Screen';
import type { Ui } from '../Ui';

export const logo = (cls = ''): HTMLElement => { const l = pic('ui/logo.webp', `logo ${cls}`, '<b>CAPYLANCHE</b>'); l.setAttribute('role', 'img'); l.setAttribute('aria-label', 'Capylanche'); return l; };

/** Until the hot spring scene is ready. */
export class BootScreen extends Screen {
  private readonly bar = h('i', '');
  constructor(ui: Ui) {
    super(ui, 'boot');
    this.stage = null;
    this.el.append(logo(), h('div', 'bootbar', this.bar));
  }
  progress(p: number): void { this.bar.style.transform = `scaleX(${Math.max(0.04, Math.min(1, p))})`; }
}

export class TitleScreen extends Screen {
  private gone = false;
  constructor(ui: Ui) {
    super(ui, 'title');
    this.el.append(logo(), h('div', 'tap', h('span', '', 'Tap to start')));
  }
  override enter(): void { this.ui.stages.get('title')?.view('title'); }
  override confirm(): boolean {
    if (this.gone) return true;
    this.gone = true;
    this.ui.unlock();
    this.ui.audio.play('uiConfirm');
    this.el.classList.add('tapped');
    setTimeout(() => {
      if (this.ui.link.state === 'connected') this.ui.afterPairing(); else this.ui.toPairing();
    }, 320);
    return true;
  }
}

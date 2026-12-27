import type { RaceConfig } from '../../game/types';
import { trackDef } from '../../sim/tracks';
import { h, raw } from '../dom';
import { head } from '../kit';
import { ICON } from '../icons';
import { Screen } from '../Screen';
import type { Ui } from '../Ui';

const TIPS = [
  'Hold a drift until the sparks turn purple. Then let go. Then breathe.',
  'Capybaras can hold their breath for five minutes. An avalanche takes about one.',
  'If something explodes, stay seated. It is usually over quickly.',
  'Swipe down on the item button to send it backwards. Someone back there is waiting for it.',
  'Tap jump at the top of a ramp for a trick. Nobody has to know it was an accident.',
  'Heavier sleds win arguments.',
  'The yuzu stops one hit. It does not mind.',
  'Side routes are faster if you do not fall into them.',
  'Ride right behind a rival for a second. The wind will take care of the rest.',
  'Blue ice is quick. Turning on it is more of a suggestion.',
  'A calm capybara is a fast capybara. A wet capybara is just wet.',
  'The yeti only wants to say hello. To whoever is in first place.',
  'Press jump just before GO for a flying start.',
];
let next = Math.floor(Math.random() * TIPS.length);

/** Plain CSS picture, moved by the compositor only, because the graphics chip is busy preparing the race. */
export class LoadingScreen extends Screen {
  private readonly rider: HTMLElement;
  private readonly line = h('i', 'done');
  private p = 0;
  private shown = 0;
  constructor(ui: Ui, cfg: RaceConfig) {
    super(ui, 'loading');
    this.stage = null;
    this.rider = h('div', 'rider', head(cfg.player.capy, '', cfg.player.outfit));
    const tip = TIPS[next++ % TIPS.length];
    const scene = raw('hills', `<svg viewBox="0 0 1400 876" preserveAspectRatio="xMidYMax slice"><path d="M-50 640L180 330c18-24 46-24 64 0l120 150 110-190c20-34 60-34 80 0l150 240 120-150c16-20 44-20 60 0l130 170 120-130c16-18 40-18 56 0L1450 660v300H-50z" fill="#2d5478"/><path d="M212 312c12 0 24 6 32 18l58 72-40-10-34 44-30-38-52 22 34-90c8-12 20-18 32-18zM514 266c16 0 31 8 40 24l76 122-50-20-40 60-38-46-56 26 28-142c9-16 24-24 40-24z" fill="#a9cfe4"/><path d="M-50 700c200-90 420-120 640-60s420 80 860-40v300H-50z" fill="#79a9c9"/><path d="M-50 560C240 610 520 760 800 786s460 0 650-20v200H-50z" fill="#eaf4fa"/><path d="M-50 640c300 40 560 160 850 180s450-6 650-26v120H-50z" fill="#c9e0ee"/></svg>`, 'div');
    const flakes = h('div', 'flakes');
    for (let i = 0; i < 26; i++) {
      const f = h('i', '');
      f.style.cssText = `left:${(i * 37.7) % 100}%;--s:${0.5 + ((i * 7) % 10) / 9};animation-duration:${5 + ((i * 13) % 7)}s;animation-delay:${-((i * 29) % 70) / 10}s`;
      flakes.append(f);
    }
    this.el.append(scene, flakes,
      h('div', 'where', h('small', '', cfg.mode === 'tutorial' ? 'Practice run' : cfg.mode === 'trial' ? 'Time Trial' : cfg.mode === 'gp' ? `Grand Prix, race ${(cfg.round ?? 0) + 1}` : 'Quick Race'), h('h1', '', trackDef(cfg.track).name)),
      h('div', 'slope', h('div', 'line', this.line), raw('ico end', ICON.village), this.rider),
      h('div', 'tip', h('p', '', tip)));
  }
  progress(p: number): void { this.p = Math.max(this.p, Math.min(1, p)); }
  override update(dt: number): void {
    this.shown += (this.p - this.shown) * (1 - Math.exp(-dt * 7));
    this.line.style.transform = `scaleX(${this.shown.toFixed(4)})`;
    this.rider.style.transform = `translateX(${(this.shown * 100).toFixed(2)}%)`;
  }
  override confirm(): boolean { return false; }
}

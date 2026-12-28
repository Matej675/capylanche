import type { LinkState } from '../../net/HostLink';
import { h, raw } from '../dom';
import { icon, panel, sign, snow } from '../kit';
import { ICON } from '../icons';
import { Screen } from '../Screen';
import type { Ui } from '../Ui';

/** QR code, room code and the state of the link. Also used by the reconnect picture. */
export class PairCard {
  readonly qr = h('div', 'qr');
  readonly code = h('div', 'code');
  readonly state = h('div', 'linkstate');
  private shown = '';
  constructor(private readonly ui: Ui) { this.refresh(); }

  refresh(): void {
    const { link } = this.ui;
    if (this.shown !== link.url && link.code) {
      this.shown = link.url;
      this.qr.innerHTML = link.qrSvg();
      this.code.replaceChildren(...[...link.code].map(c => h('b', '', c)));
    }
  }

  set(s: LinkState): void {
    this.refresh();
    const text: Record<LinkState, string> = {
      starting: 'Getting the room ready', waiting: 'Waiting for your phone', lost: 'Looking for your phone',
      connected: 'Phone connected!', offline: this.ui.link.error || 'No connection. Trying again',
    };
    this.state.className = `linkstate ${s}`;
    this.state.replaceChildren(s === 'connected' ? icon('check') : s === 'offline' ? icon('warn') : raw('ico spin', ICON.flake), h('span', '', text[s]));
  }
}

const STEP_SCAN = `<svg viewBox="0 0 120 84"><rect x="8" y="6" width="40" height="72" rx="8" fill="#2a1a10"/><rect x="12" y="12" width="32" height="60" rx="4" fill="#bfe6f5"/><path d="M18 26v-6h6M38 26v-6h-6M18 52v6h6M38 52v6h-6" stroke="#2a1a10" stroke-width="3" fill="none"/><path d="M22 32h5v5h-5zM30 32h5v5h-5zM22 40h5v5h-5zM30 41h3v3h-3zM33 45h3v3h-3z" fill="#2a1a10"/><path d="M52 40l22-16v34z" fill="#ffd98a" opacity=".55"/><rect x="74" y="20" width="40" height="42" rx="5" fill="#fff"/><path d="M80 26h10v10H80zM98 26h10v10H98zM80 46h10v10H80zM94 40h5v5h-5zM102 42h6v5h-6zM96 50h6v6h-6zM105 51h4v5h-4z" fill="#14213a"/></svg>`;
const STEP_TURN = `<svg viewBox="0 0 120 84"><rect x="6" y="18" width="26" height="48" rx="6" fill="none" stroke="#2a1a10" stroke-width="4" stroke-dasharray="6 5"/><path d="M38 24c8-9 18-11 27-6M66 18l-3-9M66 18l-10 3" stroke="#ffd98a" stroke-width="5" fill="none" stroke-linecap="round"/><rect x="42" y="32" width="72" height="42" rx="8" fill="#2a1a10"/><rect x="47" y="37" width="62" height="32" rx="4" fill="#bfe6f5"/><circle cx="60" cy="54" r="9" fill="#a8683a"/><circle cx="60" cy="54" r="4.500" fill="#fff"/><circle cx="97" cy="58" r="8" fill="#a8683a"/><circle cx="94" cy="44" r="5" fill="#a8683a"/></svg>`;
const STEP_PLAY = `<svg viewBox="0 0 120 84"><rect x="12" y="6" width="96" height="54" rx="7" fill="#2a1a10"/><rect x="17" y="11" width="86" height="44" rx="3" fill="#8fc7e2"/><path d="M17 55l28-30 14 13 11-9 33 26z" fill="#fff"/><path d="M52 52c0-8 5-12 11-12s11 4 11 12z" fill="#8a5a34"/><circle cx="56" cy="41" r="3" fill="#4d3322"/><circle cx="70" cy="41" r="3" fill="#4d3322"/><rect x="38" y="64" width="44" height="17" rx="5" fill="#2a1a10"/><circle cx="47" cy="72.500" r="4.500" fill="#ffd98a"/><circle cx="73" cy="72.500" r="4.500" fill="#ffd98a"/></svg>`;

export class PairScreen extends Screen {
  private readonly card: PairCard;
  private done = false;
  constructor(ui: Ui) {
    super(ui, 'pair');
    this.card = new PairCard(ui);
    const step = (n: number, art: string, t: string): HTMLElement => h('li', 'step', h('b', 'num', String(n)), raw('art', art), h('span', '', t));
    const steps = h('ol', 'steps', step(1, STEP_SCAN, 'Scan the code with your phone camera'), step(2, STEP_TURN, 'Open the link and turn the phone sideways'), step(3, STEP_PLAY, 'Your phone steers, this screen shows the race'));
    const left = panel('qrbox', snow(), this.card.qr), codes = panel('codebox', h('span', '', 'Room code'), this.card.code), state = panel('statebox', this.card.state);
    const title = sign('Grab your phone');
    this.el.append(title, left, steps, codes, state);
    this.stagger(title, left, codes, steps, state);
  }
  override enter(): void { this.ui.stages.get('title')?.view('pair'); this.link(this.ui.link.state); }
  link(s: LinkState): void {
    this.card.set(s);
    if (s !== 'connected' || this.done) return;
    this.done = true;
    this.el.classList.add('paired');
    this.ui.stages.get('title')?.nod();
    this.ui.audio.voice('miso', 'happy');
    this.ui.link.haptic([30, 40, 60]);
    this.ui.confetti.burst(0.28, 0.6, ['#ffc45e', '#fff3dc', '#4fc0e6', '#e0404a', '#38a273']);
    setTimeout(() => this.ui.afterPairing(), 1500);
  }
  override update(): void { if (this.ui.keyboard && !this.done) { this.done = true; this.ui.afterPairing(); } }
}

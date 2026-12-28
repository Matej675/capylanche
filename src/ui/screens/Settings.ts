import { h, raw } from '../dom';
import { button, hints, icon, panel, sign, snow } from '../kit';
import type { IconName } from '../icons';
import { Nav, type Item } from '../nav';
import { getSettings, resetProgress, setSettings, type Settings } from '../save';
import { Screen } from '../Screen';
import type { Ui } from '../Ui';

type Key = keyof Settings;

export class SettingsScreen extends Screen {
  private readonly lines: { item: Item; draw(): void }[] = [];
  constructor(ui: Ui, private readonly leaveTo: () => void, overlay: boolean) {
    super(ui, 'settings');
    this.stage = overlay ? null : 'title';
    const L = this.lines;
    const slider = (label: string, ic: IconName, key: Key, min: number, max: number, step: number, sound: () => void): void => {
      const fill = h('i', 'fill'), knob = h('i', 'knob'), num = h('span', 'num'), el = h('div', 'set', icon(ic), h('span', 'cap', label), h('span', 'slider', h('span', 'rail', fill), h('span', 'run', knob)), num);
      const get = (): number => getSettings()[key] as number;
      const draw = (): void => { const v = get(), t = (v - min) / (max - min); fill.style.transform = `scaleX(${t})`; knob.parentElement!.style.transform = `translateX(${t * 100}%)`; num.textContent = `${Math.round(v * 100)}`; };
      L.push({ draw, item: { el, side: d => { const v = Math.max(min, Math.min(max, Math.round((get() + d * step) / step) * step)); if (v !== get()) { setSettings({ [key]: v }); draw(); sound(); } return true; } } });
    };
    const choice = (label: string, ic: IconName, key: Key, opts: [unknown, string][]): void => {
      const tabs = opts.map(([, t]) => h('span', 'opt', t)), el = h('div', 'set', icon(ic), h('span', 'cap', label), h('span', 'opts', ...tabs));
      const at = (): number => Math.max(0, opts.findIndex(([v]) => v === getSettings()[key]));
      const draw = (): void => tabs.forEach((t, i) => t.classList.toggle('on', i === at()));
      const put = (i: number): void => { setSettings({ [key]: opts[i][0] }); draw(); ui.sfx('uiTick'); };
      tabs.forEach((t, i) => t.addEventListener('click', e => { e.stopPropagation(); this.nav.to(L.find(l => l.item.el === el)!.item); put(i); }));
      L.push({ draw, item: { el, side: d => { const i = at() + d; if (i >= 0 && i < opts.length) put(i); return true; }, confirm: () => put((at() + 1) % opts.length) } });
    };
    slider('Music', 'note', 'music', 0, 1, 0.1, () => ui.sfx('uiTick'));
    slider('Effects', 'speaker', 'effects', 0, 1, 0.1, () => ui.sfx('landSoft'));
    slider('Voices', 'voice', 'voices', 0, 1, 0.1, () => ui.audio.voice('miso', 'happy'));
    choice('Graphics', 'quality', 'quality', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]);
    choice('120 Hz', 'hz', 'fps120', [[false, 'Off'], [true, 'On']]);
    choice('Camera shake', 'shake', 'shake', [[true, 'On'], [false, 'Off']]);
    choice('Steering help', 'assist', 'assist', [['auto', 'On Easy'], ['on', 'Always'], ['off', 'Never']]);
    choice(ui.vibrates ? 'Vibration' : 'Phone clicks', 'vibrate', 'vibration', [[true, 'On'], [false, 'Off']]);   // iPhones cannot vibrate from a web page, they knock softly instead
    slider('Joystick size', 'stick', 'stick', 0.8, 1.25, 0.05, () => ui.sfx('uiTick'));
    slider('Button size', 'buttons', 'buttons', 0.8, 1.25, 0.05, () => ui.sfx('uiTick'));
    const n = L.length, half = Math.ceil(n / 2);
    const left = h('div', 'colm', ...L.slice(0, half).map(l => l.item.el)), right = h('div', 'colm', ...L.slice(half).map(l => l.item.el));
    const done = button('Done', { icon: 'check', cls: 'go' }), reset = button('Reset progress', { icon: 'trash', cls: 'plain' });
    const title = sign('Settings'), box = panel('sheet', snow(), left, right), foot = h('div', 'foot', ...(overlay ? [] : [reset]), done);
    this.el.append(title, box, foot, hints(['side', 'Change'], ['back', 'Back']));
    this.stagger(title, box, foot);
    const tail: Item[] = [{ el: done, confirm: () => this.back() }];
    if (!overlay) tail.unshift({ el: reset, confirm: () => { ui.sfx('uiConfirm'); ui.go(new ResetScreen(ui, this.leaveTo)); } });
    this.nav = new Nav([...L.map(l => ({ items: [l.item] })), { items: tail, home: () => tail.length - 1 }]);
    for (const l of L) l.draw();
  }
  override back(): void { this.ui.sfx('uiBack'); this.leaveTo(); }
}

class ResetScreen extends Screen {
  constructor(ui: Ui, private readonly leaveTo: () => void) {
    super(ui, 'offer');
    const no = button('Keep everything', { icon: 'heart', cls: 'go' }), yes = button('Reset', { icon: 'trash', cls: 'plain' });
    this.el.append(panel('dialog', snow(), h('h2', '', 'Start all over?'), h('p', '', 'Records, unlocks and your best ghosts will be gone. Your settings stay.'), h('div', 'row', no, yes)));
    this.nav = new Nav([{ items: [
      { el: no, confirm: () => this.back() },
      { el: yes, confirm: () => { ui.sfx('uiPoof'); resetProgress(); ui.applyAccent(); ui.toast('Fresh snow. Everything is reset.'); this.ui.toSettings(this.leaveTo); } },
    ] }]);
  }
  override back(): void { this.ui.sfx('uiBack'); this.ui.toSettings(this.leaveTo); }
}
void raw;

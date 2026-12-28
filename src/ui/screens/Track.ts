import { TRACKS } from '../../sim/tracks';
import type { TrackId } from '../../game/types';
import type { Difficulty } from '../../tuning';
import { formatTime, h, pic, raw, replay, setText } from '../dom';
import { button, hints, icon, sign, snow } from '../kit';
import { Nav, type Item, type Row } from '../nav';
import { record, save, store } from '../save';
import { Screen } from '../Screen';
import type { Ui } from '../Ui';

/** Drawn stand-in for a missing preview picture. */
const HILLS = `<svg viewBox="0 0 640 300" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="hs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a6d9c"/><stop offset="1" stop-color="#f3c79a"/></linearGradient></defs><rect width="640" height="300" fill="url(#hs)"/><path d="M0 230L120 90l70 70 90-120 120 150 70-60 170 130v40H0z" fill="#7fa9c8"/><path d="M280 40l-48 64 26-8 22 22 24-26 30 12z" fill="#fff"/><path d="M0 260c120-60 220-40 330 0s210 20 310-20v60H0z" fill="#eef6fb"/></svg>`;
const peaks = (n: number): string => `<svg viewBox="0 0 84 48">${[0, 1, 2].map(i => `<path d="M${2 + i * 26} 44L${14 + i * 26} ${22 - i * 7}c1.500-2.500 4-2.500 5.500 0L${32 + i * 26} 44z" fill="${i < n ? 'currentColor' : 'rgba(255,240,214,.22)'}"/>`).join('')}</svg>`;
const LEVELS: { id: Difficulty; name: string; text: string }[] = [
  { id: 'easy', name: 'Easy', text: 'Relaxed rivals, gentle steering help' },
  { id: 'normal', name: 'Normal', text: 'They drift, they bump, they aim' },
  { id: 'hard', name: 'Hard', text: 'Calm faces, no mercy' },
];

export class TrackScreen extends Screen {
  private readonly best = h('span', '');
  private readonly bestBox = h('div', 'best', icon('trophy'), h('div', '', h('small', '', 'Best time'), this.best));
  private readonly levels: Item[];
  private readonly tracks: Item[];

  constructor(ui: Ui) {
    super(ui, 'track');
    this.stage = 'wardrobe';
    const gp = !!ui.gp, trial = !gp && save().mode === 'trial', list = TRACKS, one = list.length === 1;
    if (!list.some(t => t.id === save().track)) store(d => { d.track = list[0].id as TrackId; });
    this.tracks = list.map((t, i) => {
      const el = h('button', 'trackcard', pic(`ui/tracks/${t.id}.webp`, 'shot', HILLS), snow(), h('div', 'tname', gp && h('b', 'round', String(i + 1)), h('div', '', h('h2', '', t.name), h('p', '', t.blurb))));
      el.dataset.ring = 'card';
      return { el, focus: () => { store(d => { d.track = t.id as TrackId; }); this.paint(); }, confirm: () => { ui.sfx('uiConfirm'); this.nav.to(go); } };
    });
    this.levels = LEVELS.map((l, i) => ({
      el: h('button', `level ${l.id}`, raw('peaks', peaks(i + 1)), h('span', 'text', h('b', '', l.name), h('small', '', l.text))),
      focus: () => { store(d => { d.difficulty = l.id; }); this.paint(); },
      confirm: () => { ui.sfx('uiConfirm'); this.nav.to(go); },
    }));
    const race = button('Race!', { icon: 'flag', cls: 'go big' });
    const go: Item = { el: race, confirm: () => { this.nav = new Nav(); ui.raceFromMenu(); } };
    const cards = h('div', `tracks n${list.length} ${gp ? 'gp' : ''}`, ...this.tracks.map(t => t.el), !gp && this.bestBox);
    const levels = h('div', 'levels', ...this.levels.map(l => l.el));
    const title = sign(gp ? 'Grand Prix' : trial ? 'Time Trial' : one ? 'The mountain' : 'Which mountain?');
    this.el.append(title, cards, ...(trial ? [] : [levels]), h('div', 'corner', race), hints(['move', 'Choose'], ['ok', 'Race'], ['back', 'Back']));
    this.el.classList.toggle('trial', trial);
    this.stagger(title, cards, ...(trial ? [] : this.levels.map(l => l.el)), race);
    const rows: Row[] = [];
    if (!one && !gp) rows.push({ items: this.tracks, home: () => Math.max(0, list.findIndex(t => t.id === save().track)) });
    if (!trial) rows.push({ items: this.levels, home: () => LEVELS.findIndex(l => l.id === save().difficulty) });
    rows.push({ items: [go] });
    this.nav = new Nav(rows, rows.length - 1);
  }

  override enter(): void { this.paint(); const w = this.ui.stages.get('wardrobe'); if (w) w.view('track'); else void this.ui.stages.prepare('wardrobe').then(q => { if (this.ui.current === this) q?.view('track'); }); }

  private paint(): void {
    const s = save(), r = record(s.track, this.ui.gp ? 'gp' : s.mode, s.difficulty);
    this.tracks.forEach((t, i) => t.el.classList.toggle('sel', !this.ui.gp && TRACKS[i].id === s.track));
    this.levels.forEach((l, i) => l.el.classList.toggle('sel', LEVELS[i].id === s.difficulty));
    const text = r ? formatTime(r.time) : 'None yet';
    if (this.best.textContent !== text) { setText(this.best, text); replay(this.bestBox, 'swap'); }
  }
  override back(): void { this.ui.sfx('uiBack'); this.ui.toSled(); }
}

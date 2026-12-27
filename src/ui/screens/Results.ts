import { CAPYS, capy } from '../../shared/roster';
import type { RaceSummary, TrackId } from '../../game/types';
import { TRACKS, trackDef } from '../../sim/tracks';
import { formatTime, h, ordinal, pic } from '../dom';
import { button, head, hints, icon, panel, portrait, sign, snow } from '../kit';
import { ICON, WEAR } from '../icons';
import { Nav, type Item, type Row } from '../nav';
import { save, store, type RaceOutcome } from '../save';
import { Screen } from '../Screen';
import type { Ui } from '../Ui';

/** Big placement over the podium scene of the game. */
export class PodiumScreen extends Screen {
  constructor(ui: Ui, s: RaceSummary) {
    super(ui, `podium p${Math.min(4, s.playerPlace)}`);
    this.stage = null;
    const trial = s.config.mode === 'trial', name = capy(s.config.player.capy).name;
    const words = trial ? 'What a run' : ['Champion of the mountain', 'So close to the top', 'On the podium'][s.playerPlace - 1] ?? ['Calm to the end', 'Dignified as ever', 'The view was lovely', 'No hurry at all', 'Took the scenic route'][s.playerPlace - 4] ?? 'Calm to the end';
    this.el.append(
      trial ? h('div', 'bigplace time', h('b', '', formatTime(s.playerTime))) : h('div', 'bigplace', h('b', '', String(s.playerPlace)), h('sup', '', ordinal(s.playerPlace))),
      h('div', 'ribbon', h('span', '', `${name}: ${words}`)),
      hints(['ok', 'Continue']));
    if (s.playerPlace <= 3 || trial) setTimeout(() => { if (this.el.isConnected) { ui.confetti.burst(-0.02, 0.8, COLORS, 80, 1.3); ui.confetti.burst(1.02, 0.8, COLORS, 80, 1.3); } }, 350);
  }
  override confirm(): boolean { this.ui.sfx('uiConfirm'); this.ui.game.skip(); return true; }
}
const COLORS = ['#ffc45e', '#fff3dc', '#4fc0e6', '#e0404a', '#38a273', '#a857b8'];

export class ResultsScreen extends Screen {
  constructor(ui: Ui, s: RaceSummary, out: RaceOutcome) {
    super(ui, 'results');
    this.stage = null;          // the podium scene of the race stays behind it
    const c = s.config, trial = c.mode === 'trial', gp = c.mode === 'gp' && ui.gp, last = gp && gp.round >= ui.trackCount - 1;
    const me = c.player.capy;

    // --- table
    let table: HTMLElement;
    if (trial) table = this.trialCard(s, out);
    else {
      const rows = s.results.map(r => h('li', `res ${r.isPlayer ? 'me' : ''}`, h('b', `pl p${r.place}`, String(r.place)), head(r.capy, '', r.isPlayer ? r.outfit : undefined), h('span', 'nm', capy(r.capy).name),
        gp ? h('span', 'pts', `+${[10, 8, 6, 5, 4, 3, 2, 1][r.place - 1] ?? 0}`) : h('span', '', ''), h('span', 'gap', r.place > 1 ? `+${(r.time - s.results[0].time).toFixed(2)}` : ''), h('span', 'tm', formatTime(r.time))));
      table = panel('table', snow(), h('ol', '', ...rows));
      rows.forEach((r, i) => r.style.setProperty('--i', String(i + 2)));
    }

    // --- right side
    const side = h('div', 'side');
    if (gp) side.append(this.standings());
    else if (!trial) {
      side.append(panel('mine', snow(), head(me, 'portrait large', c.player.outfit), h('div', 'mytext', h('div', 'myplace', h('b', '', String(s.playerPlace)), h('sup', '', ordinal(s.playerPlace))), h('div', 'mytime', formatTime(s.playerTime)),
        out.newRecord ? h('div', 'record', icon('star'), 'New record') : h('div', 'mybest', `Best ${formatTime(out.previous?.time ?? s.playerTime)}`))));
    }
    for (const u of out.unlocked) {
      const art = u.id === 'tub' ? pic('icons/sleds/tub.webp', 'art', ICON.sled) : pic(`icons/wear/${u.id}.webp`, 'art', WEAR[u.id]);
      side.append(h('div', out.unlocked.length > 1 ? 'unlock many' : 'unlock', art, h('div', '', h('small', '', 'Unlocked'), h('b', '', u.name))));
    }

    // --- what next
    const act = (label: string, ic: Parameters<typeof icon>[0], cls: string, f: () => void): Item => ({ el: button(label, { icon: ic, cls }), confirm: () => { ui.sfx('uiConfirm'); this.nav = new Nav(); f(); } });
    const again = (): void => ui.leaveRaceTo(() => ui.restartRace());
    let items: Item[];
    if (gp) {
      items = last
        ? [act('Finish', 'trophy', 'go big', () => { const pts = gp.points; ui.leaveRaceTo(() => ui.go(new GpFinalScreen(ui, pts))); })]
        : [act('Next race', 'next', 'go big', () => { gp.round++; ui.leaveRaceTo(() => ui.raceFromMenu()); })];
      items.push(act('Menu', 'home', 'plain', () => ui.leaveRaceTo(() => ui.toMode())));
    } else {
      items = [act('Race again', 'restart', 'go big', again)];
      if (ui.trackCount > 1) items.push(act('Next track', 'next', '', () => { const i = TRACKS.findIndex(t => t.id === c.track); store(d => { d.track = TRACKS[(i + 1) % TRACKS.length].id as TrackId; }); ui.leaveRaceTo(() => ui.raceFromMenu()); }));
      items.push(act('Change', 'sled', '', () => ui.leaveRaceTo(() => ui.toCapy())), act('Menu', 'home', '', () => ui.leaveRaceTo(() => ui.toMode())));
    }
    const row = h('div', 'actions', ...items.map(i => i.el));
    const title = sign(gp ? `Race ${gp.round + 1} of ${ui.trackCount}` : trackDef(c.track).name);
    this.el.append(title, table, side, row, hints(['side', 'Choose'], ['ok', 'Select']));
    this.stagger(title, table, side, row);
    const rows: Row[] = [{ items }];
    this.nav = new Nav(rows);
    if (out.unlocked.length) setTimeout(() => { ui.sfx('uiUnlock'); ui.confetti.burst(0.75, 0.6, COLORS, 80); }, 900);
    else if (out.newRecord && out.previous) setTimeout(() => ui.audio.music.stinger('record'), 500);
    void save;
  }

  private trialCard(s: RaceSummary, out: RaceOutcome): HTMLElement {
    const d = out.previous ? s.playerTime - out.previous.time : NaN;
    return panel('trialcard', snow(), head(s.config.player.capy, 'portrait large', s.config.player.outfit), h('div', '', h('small', '', 'Your time'), h('div', 'huge', formatTime(s.playerTime)),
      out.newRecord ? h('div', 'record', icon('star'), out.previous ? `New record, ${formatTime(-d)} faster` : 'First record') : h('div', 'mybest', `Best ${formatTime(out.previous?.time ?? 0)}, ${formatTime(d)} behind`)));
  }

  private standings(): HTMLElement {
    const gp = this.ui.gp, me = this.ui.lastConfig?.player.capy;
    if (!gp) return h('div');
    const list = [...gp.points].sort((a, b) => b[1] - a[1]);
    return panel('points', snow(), h('h3', '', 'Points'), h('ol', '', ...list.map(([id, p], i) => h('li', id === me ? 'me' : '', h('b', '', String(i + 1)), head(id), h('span', 'nm', capy(id).name), h('span', 'pts', String(p))))));
  }
}

/** Final standings of a Grand Prix. */
export class GpFinalScreen extends Screen {
  constructor(ui: Ui, points: Map<string, number>) {
    super(ui, 'gpfinal');
    const me = save().choice.capy, list = [...points].sort((a, b) => b[1] - a[1]), place = list.findIndex(([id]) => id === me) + 1;
    const pod = [1, 0, 2].filter(i => list[i]).map(i => h('div', `step s${i + 1}`, portrait(CAPYS.find(c => c.id === list[i][0])?.id ?? 'miso'), h('b', '', capy(list[i][0] as typeof me).name), h('span', '', `${list[i][1]} points`), h('i', '', String(i + 1))));
    const done = button('Menu', { icon: 'home', cls: 'go big' }), more = button('Play again', { icon: 'restart' });
    const title = sign('Grand Prix'), stand = h('div', 'stand', ...pod), line = h('div', 'ribbon', h('span', '', place <= 3 ? `You finished ${place}${ordinal(place)}. Magnificent.` : `You finished ${place}${ordinal(place)}. Very relaxed.`));
    this.el.append(title, stand, line, h('div', 'actions', done, more), hints(['side', 'Choose'], ['ok', 'Select']));
    this.stagger(title, stand, line);
    this.nav = new Nav([{ items: [{ el: done, confirm: () => { ui.sfx('uiConfirm'); ui.toMode(); } }, { el: more, confirm: () => { ui.sfx('uiConfirm'); ui.chooseMode('gp'); } }] }]);
    if (place <= 3) setTimeout(() => { ui.audio.music.stinger('win'); ui.confetti.burst(0.5, 0.6, COLORS, 140, 1.3); }, 500);
  }
}

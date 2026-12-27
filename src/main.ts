import { AudioEngine } from './audio/AudioEngine';
import { Game } from './game/Game';
import { HostLink } from './net/HostLink';
import { host } from './stage/Diorama';
import { Ui } from './ui/Ui';

const query = new URLSearchParams(location.search), canvas = document.getElementById('view') as HTMLCanvasElement, root = document.getElementById('ui') as HTMLElement;

const link = new HostLink(), audio = new AudioEngine(), game = new Game(canvas, audio, link, query.has('shot'));
host.game = game;
const ui = new Ui({ root, link, audio, game, stage: { set: s => { game.stage = s; } } });
game.ui = ui; ui.onRacePress = b => game.press(b);

// the first touch anywhere unlocks sound (browsers insist)
const wake = (): void => { void audio.unlock(); };
for (const e of ['pointerdown', 'touchend', 'keydown']) addEventListener(e, wake, { capture: true, passive: true });

const begin = (): void => { link.start(); ui.start(); game.start(); };
if (query.get('debug') === '1') void import('./game/debug').then(m => { m.install(game, ui, link, audio, query); begin(); });
else begin();

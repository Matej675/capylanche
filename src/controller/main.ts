// The phone page: connect screen, code entry, link status, and the controls behind them.
import './style.css';
import { CODE_ALPHABET, CODE_LENGTH, DEFAULT_STATE, isCode, normaliseCode, type HostToPhone, type PhoneState } from '../shared/protocol';
import { PhoneLink } from '../net/PhoneLink';
import { load } from './art';
import { canVibrate, installGuards, onGesture, vibrate } from './device';
import { computeLayout } from './layout';
import { Pad } from './pad';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const LAST_CODE = 'capylanche-code';
const PLAYING = 'capylanche-playing';

const store = {
  get(s: Storage | null, k: string): string { try { return s?.getItem(k) ?? ''; } catch { return ''; } },
  set(s: Storage | null, k: string, v: string): void { try { s?.setItem(k, v); } catch { /* private mode */ } },
};
const area = (kind: 'localStorage' | 'sessionStorage'): Storage | null => { try { return window[kind]; } catch { return null; } };
const local = area('localStorage'), session = area('sessionStorage');

const card = $('card'), padEl = $('pad'), turn = $('turn');
const link = new PhoneLink(canVibrate);
const pad = new Pad(padEl, $<HTMLCanvasElement>('fx'), link, DEFAULT_STATE);

type View = 'start' | 'code' | 'connecting' | 'ok' | 'reconnecting' | 'failed' | 'replaced' | 'play';
let view: View | '' = '';
let tapped = false;
let typed = '';
let slowTimer = 0;

// ---------------------------------------------------------------- screens

const SPINNER = '<svg class="flake" viewBox="0 0 48 48" aria-hidden="true"><g stroke="currentColor" stroke-width="3.6" stroke-linecap="round" fill="none"><path id="arm" d="M24 24V5M24 12l-6-5M24 12l6-5"/><use href="#arm" transform="rotate(60 24 24)"/><use href="#arm" transform="rotate(120 24 24)"/><use href="#arm" transform="rotate(180 24 24)"/><use href="#arm" transform="rotate(240 24 24)"/><use href="#arm" transform="rotate(300 24 24)"/></g></svg>';
const TICK = '<svg class="tick" viewBox="0 0 64 64" aria-hidden="true"><path d="M12 34l14 14 27-32" fill="none" stroke="currentColor" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const LOGO = '<div class="logo" role="img" aria-label="Capylanche"></div>';
const button = (id: string, label: string, extra = ''): string => `<button id="${id}" class="wide ${extra}"><span>${label}</span></button>`;

function show(v: View): void {
  clearTimeout(slowTimer);
  const changed = v !== view;
  view = v;
  document.body.dataset.view = v;
  const active = v === 'play';
  card.hidden = active;
  if (!active) pad.releaseAll();
  if (changed || v === 'failed') render(v);
  orient();
}

function render(v: View): void {
  card.className = v;
  if (v === 'play') { card.innerHTML = ''; return; }
  if (v === 'code') { renderKeypad(); return; }
  const code = link.code || typed;
  const html: Record<Exclude<View, 'play' | 'code'>, string> = {
    start: `${LOGO}${button('go', 'Tap to connect')}<p class="small">Room <b>${code}</b></p>`,
    connecting: `${SPINNER}<h1>Connecting</h1><p id="hint">Looking for room <b>${code}</b></p>`,
    ok: `${TICK}<h1>Connected!</h1>`,
    reconnecting: `${SPINNER}<h1>Reconnecting</h1><p>Keep the game open on the tablet</p>${button('recode', 'Change code', 'minor')}`,
    replaced: `<h1>Another phone is steering</h1>${button('take', 'Use this phone')}`,
    failed: failure(code),
  };
  card.innerHTML = `<div class="stack">${html[v as keyof typeof html]}</div>`;
  if (v === 'connecting') slowTimer = window.setTimeout(() => { const h = document.getElementById('hint'); if (h) h.innerHTML = `Still looking for room <b>${code}</b>`; }, 3500);
}

function failure(code: string): string {
  const [title, text] = {
    'no-game': [`No game in room ${code}`, 'Open the game on the tablet and check that it shows the same code.'],
    'no-internet': ['No connection', 'Check that this phone is online. It keeps trying by itself.'],
    blocked: ['Found the tablet, but the way is blocked', 'Put phone and tablet on the same Wi-Fi. Guest networks often block this.'],
    unsupported: ['This browser can’t connect', 'Open the link in Chrome or Safari instead.'],
    '': ['Could not connect', 'Check that the game is open on the tablet.'],
  }[link.error];
  return `<h1>${title}</h1><p>${text}</p><div class="row">${button('retry', 'Try again')}${button('recode', 'Change code', 'minor')}</div>`;
}

function renderKeypad(): void {
  const keys = [...CODE_ALPHABET].map(c => `<button class="key" data-k="${c}">${c}</button>`).join('');
  card.innerHTML = `<div class="entry"><div class="left"><h1>Type the code</h1><p>You can see it on the tablet</p><div class="slots">${'<i></i>'.repeat(CODE_LENGTH)}</div></div><div class="keys">${keys}<button class="key del" data-k="del" aria-label="Delete"><svg viewBox="0 0 32 24"><path d="M11 3h17v18H11L3 12z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path d="M15 8.500l8 7M23 8.500l-8 7" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button></div></div>`;
  paintSlots();
}

function paintSlots(): void {
  document.querySelectorAll('.slots i').forEach((el, i) => { el.textContent = typed[i] ?? ''; el.classList.toggle('next', i === typed.length); });
}

function typeKey(k: string): void {
  if (k === 'del') typed = typed.slice(0, -1);
  else if (typed.length < CODE_LENGTH) typed += k;
  paintSlots();
  vibrate(8);
  if (isCode(typed)) connect(typed);
}

// Overlays use ordinary clicks, so the browser counts them as real gestures (needed for fullscreen, wake lock, vibration).
card.addEventListener('click', e => {
  const t = (e.target as HTMLElement).closest('button');
  onGesture(true);
  if (t?.dataset.k) { typeKey(t.dataset.k); return; }
  // The connect screen reacts to a tap anywhere.
  if (view === 'start') { vibrate(20); begin(); return; }
  if (t?.id === 'retry') { tapped = true; connect(link.code); }
  else if (t?.id === 'take') begin();
  else if (t?.id === 'again') connect(store.get(local, LAST_CODE));
  else if (t?.id === 'recode') { typed = ''; show('code'); }
});
addEventListener('keydown', e => {
  if (view !== 'code') return;
  if (e.key === 'Backspace') typeKey('del');
  else { const c = normaliseCode(e.key); if (c && e.key.length === 1) typeKey(c); }
});

// ---------------------------------------------------------------- flow

function connect(code: string): void {
  typed = code;
  store.set(local, LAST_CODE, code);
  if (location.hash.slice(1).toUpperCase() !== code) try { history.replaceState(history.state, '', `#${code}`); } catch { /* sandboxed */ }
  // Typing the code already was a tap.
  if (view === 'code') tapped = true;
  link.connect(code);
  if (tapped) begin(); else show('start');
}

/** The player tapped (or was already playing before a reload): become the controller. */
function begin(): void {
  tapped = true;
  store.set(session, PLAYING, '1');
  if (link.state === 'failed') show('failed'); else show('connecting');
  link.greet();
  pad.preload();
}

let greetedOnce = false;
link.onState = s => {
  if (!tapped || view === 'code') return;
  if (s === 'connected') {
    if (greetedOnce && view === 'reconnecting') { vibrate(20); show('play'); return; }
    greetedOnce = true;
    show('ok');
    vibrate([20, 60, 30]);
    setTimeout(() => { if (view === 'ok') show('play'); }, 850);
  } else if (s === 'connecting') show('connecting');
  else if (s === 'reconnecting') show('reconnecting');
  else if (s === 'failed') show('failed');
  else if (s === 'replaced') { store.set(session, PLAYING, ''); tapped = false; greetedOnce = false; show('replaced'); }
};

link.onMessage = (m: HostToPhone) => {
  if (m.t === 'state') { const { t: _t, ...state } = m; pad.apply(state as PhoneState); }
  else if (m.t === 'haptic') vibrate(m.p);
  else if (m.t === 'pulse') pad.pulse(m.k);
};

// ---------------------------------------------------------------- orientation and size

function orient(): void {
  const upright = innerHeight > innerWidth;
  const block = upright && view === 'play';
  if (block && turn.hidden) pad.releaseAll();
  turn.hidden = !block;
  document.body.classList.toggle('playing', view === 'play' && !upright);
}
let resizeFrame = 0;
const resized = (): void => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(() => { orient(); pad.relayout(); });
};
addEventListener('resize', resized);
visualViewport?.addEventListener('resize', resized);
// iOS reports the new safe area a moment after the rotation.
addEventListener('orientationchange', () => { resized(); setTimeout(resized, 350); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pad.releaseAll(); });
addEventListener('hashchange', () => { const c = normaliseCode(location.hash.slice(1)); if (isCode(c) && c !== link.code) connect(c); });

installGuards();
void document.fonts?.load('20px "Capy Display"');
void load('controller/stick_base.webp');

const fromUrl = normaliseCode(location.hash.slice(1));
if (isCode(fromUrl)) {
  tapped = store.get(session, PLAYING) === '1';
  connect(fromUrl);
} else {
  typed = '';
  show('code');
  const last = store.get(local, LAST_CODE);
  if (isCode(last)) document.querySelector('.entry .left')?.insertAdjacentHTML('beforeend', button('again', `Use ${last} again`, 'minor'));
}

// Only for the automated tests, which always run with their own pairing server.
if (new URLSearchParams(location.search).has('peer')) Object.assign(window, { __pad: pad, __link: link, __computeLayout: computeLayout });

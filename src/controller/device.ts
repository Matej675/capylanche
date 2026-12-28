// Everything the phone's browser has to be talked into: staying awake, fullscreen, landscape, no gestures of its own.
interface WakeSentinel { released: boolean; release(): Promise<void> }

const quiet = (p: Promise<unknown> | undefined | void): void => { if (p) p.catch(() => { /* not allowed right now */ }); };

export const canVibrate = typeof navigator.vibrate === 'function' && navigator.maxTouchPoints > 0;
/** Android browsers can go fullscreen and lock the orientation; iPhones cannot for normal pages. */
const canFullscreen = typeof document.documentElement.requestFullscreen === 'function' && !/iPhone|iPod/.test(navigator.userAgent);

let wake: WakeSentinel | null = null;
let wantAwake = false;
let guarded = false;

// iPhones cannot vibrate from a web page. They answer with a short soft knock instead: the longer the buzz would be, the deeper it sounds.
let sound: AudioContext | null = null, last = 0;
function knock(pattern: number | number[]): void {
  if (!sound || sound.state !== 'running' || performance.now() - last < 45) return;
  last = performance.now();
  const list = typeof pattern === 'number' ? [pattern] : pattern; let at = sound.currentTime;
  list.slice(0, 5).forEach((ms, i) => {
    if (i % 2 === 0) {
      const k = Math.min(1, ms / 90), o = sound!.createOscillator(), g = sound!.createGain(), end = at + 0.022 + 0.05 * k;
      o.frequency.setValueAtTime(420 - 230 * k, at); o.frequency.exponentialRampToValueAtTime(150 - 70 * k, end);
      g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.05 + 0.13 * k, at + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, end);
      o.connect(g).connect(sound!.destination); o.start(at); o.stop(end + 0.01);
    }
    at += ms / 1000;
  });
}

export function vibrate(pattern: number | number[]): void {
  if (!canVibrate) { knock(pattern); return; }
  // Chrome logs an error for every try before the first tap (for example right after a reload).
  if (navigator.userActivation?.hasBeenActive === false) return;
  try { navigator.vibrate(pattern); } catch { /* blocked until the first tap */ }
}

async function keepAwake(): Promise<void> {
  const api = (navigator as unknown as { wakeLock?: { request(k: 'screen'): Promise<WakeSentinel> } }).wakeLock;
  if (!api || !wantAwake || document.hidden || (wake && !wake.released)) return;
  try { wake = await api.request('screen'); } catch { /* battery saver, or needs a tap first: tried again on the next one */ }
}

/** Call from every tap (it must run inside a real user gesture). Cheap when there is nothing to do. */
export function onGesture(allowFullscreen: boolean): void {
  wantAwake = true;
  void keepAwake();
  if (!canVibrate && navigator.maxTouchPoints > 0) { try { sound ??= new AudioContext(); if (sound.state !== 'running') quiet(sound.resume()); } catch { /* no sound on this phone */ } }
  if (!guarded) {
    // An accidental back swipe then lands on this same page.
    guarded = true;
    try { history.pushState({ guard: true }, ''); } catch { /* sandboxed */ }
  }
  if (allowFullscreen && canFullscreen && !document.fullscreenElement && navigator.maxTouchPoints > 0) {
    let p: Promise<void> | undefined;
    try { p = document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { return; }
    quiet(p?.then(() => (screen.orientation as unknown as { lock?(o: string): Promise<void> }).lock?.('landscape')));
  }
}

export function installGuards(): void {
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void keepAwake(); });
  addEventListener('popstate', () => { if (guarded) try { history.pushState({ guard: true }, ''); } catch { /* ignore */ } });
  const stop = (e: Event): void => { if (e.cancelable) e.preventDefault(); };
  for (const t of ['contextmenu', 'selectstart', 'dragstart', 'gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(t, stop, { passive: false });
  // Pinch with one finger on the pad and one on an overlay.
  document.addEventListener('touchmove', e => { if (e.touches.length > 1) stop(e); }, { passive: false });
}

export function safeInsets(): { top: number; right: number; bottom: number; left: number } {
  const probe = document.getElementById('safe') as HTMLElement;
  const s = getComputedStyle(probe);
  return { top: parseFloat(s.paddingTop) || 0, right: parseFloat(s.paddingRight) || 0, bottom: parseFloat(s.paddingBottom) || 0, left: parseFloat(s.paddingLeft) || 0 };
}

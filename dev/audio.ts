// Sound board: every effect, loop, voice and piece of music, plus a sled that can be driven with sliders.
import { AudioEngine, LOOPS, SFX, VOICE_MOODS, type LoopHandle, type LoopName, type MusicId, type SfxName, type StingerName, type Surface } from '../src/audio/AudioEngine';
import { CAPYS, SLEDS } from '../src/shared/roster';

const a = new AudioEngine(), root = document.getElementById('b')!, info = document.getElementById('i')!;
Object.assign(window, { audio: a });
let ready = false;
const start = async () => { if (ready) return; ready = true; await a.unlock(); await a.load('menu'); await a.load('race', p => { info.textContent = `loading ${Math.round(p * 100)} %`; }); a.setListener(0, 2, 0, 0, 0, -1); };
addEventListener('pointerdown', () => void start(), { once: true });

const group = (t: string) => { const h = document.createElement('h2'); h.textContent = t; const d = document.createElement('div'); root.append(h, d); return d; };
const btn = (p: HTMLElement, t: string, f: (b: HTMLButtonElement) => void) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { void start().then(() => f(b)); }; p.append(b); return b; };
const slider = (p: HTMLElement, t: string, min: number, max: number, v: number, f: (v: number) => void) => {
  const l = document.createElement('label'), i = document.createElement('input'); i.type = 'range'; i.min = String(min); i.max = String(max); i.step = '0.01'; i.value = String(v);
  i.oninput = () => f(+i.value); l.append(t, i); p.append(l); f(v);
};

const vol = { music: 0.8, sfx: 0.9, voice: 0.9 }, V = group('Volume');
for (const k of ['music', 'sfx', 'voice'] as const) slider(V, k, 0, 1, vol[k], v => { vol[k] = v; a.setVolumes(vol); });
for (const s of ['open', 'forest', 'cave', 'mine'] as const) btn(V, `space ${s}`, () => a.setSpace(s));

const M = group('Music'), st = { first: false, final: false, avalanche: 0 };
for (const m of ['menu', 'peak', 'podium', 'results'] as MusicId[]) btn(M, m, () => a.music.play(m, { restart: true }));
btn(M, 'stop', () => a.music.stop());
btn(M, 'leading', b => { st.first = !st.first; b.classList.toggle('on', st.first); a.music.setState(st); });
btn(M, 'final stretch', b => { st.final = !st.final; b.classList.toggle('on', st.final); a.music.setState(st); });
slider(M, 'avalanche', 0, 1, 0, v => { st.avalanche = v; a.music.setState(st); });
for (const s of ['countdown', 'win', 'finish', 'record'] as StingerName[]) btn(M, `stinger ${s}`, () => a.music.stinger(s));

const D = group('Sled'), sled = { x: 0, y: 0, z: -4, speed01: 0.6, surface: 'snow' as Surface, grounded: true, drift: 0, driftLevel: 0 as 0 | 1 | 2 | 3, boost: 0, grind: false, boosters: 0 };
let snd: ReturnType<AudioEngine['sled']> | null = null;
btn(D, 'player sled on/off', b => { if (snd) { snd.dispose(); snd = null; } else snd = a.sled(true, 'classic'); b.classList.toggle('on', !!snd); });
for (const s of SLEDS) btn(D, s.id, () => snd?.setSled(s.id));
for (const s of ['snow', 'powder', 'ice', 'rock', 'wood', 'rail'] as Surface[]) btn(D, `on ${s}`, () => { sled.surface = s; });
slider(D, 'speed', 0, 1.2, 0.6, v => { sled.speed01 = v; }); slider(D, 'drift', -1, 1, 0, v => { sled.drift = v; }); slider(D, 'drift level', 0, 3, 0, v => { sled.driftLevel = Math.round(v) as 0 | 1 | 2 | 3; });
slider(D, 'boost', 0, 1, 0, v => { sled.boost = v; }); slider(D, 'boosters', 0, 1, 0, v => { sled.boosters = v; });
for (const k of ['grind', 'grounded'] as const) btn(D, k, b => { sled[k] = !sled[k]; b.classList.toggle('on', sled[k]); });

const S = group('Effects (click = here, shift-click = flying past from the left)');
let shift = false; addEventListener('keydown', e => { shift = e.shiftKey; }); addEventListener('keyup', e => { shift = e.shiftKey; });
for (const n of Object.keys(SFX) as SfxName[]) btn(S, n, () => shift ? a.playAt(n, -25, 0, -10, { vx: 30 }) : a.play(n));
const L = group('Loops'), on = new Map<LoopName, LoopHandle>();
for (const n of Object.keys(LOOPS) as LoopName[]) btn(L, n, b => { const h = on.get(n); if (h) { h.stop(0.3); on.delete(n); } else { const l = a.loop(n); l.set(0, 1, -4); on.set(n, l); } b.classList.toggle('on', on.has(n)); });
for (const c of CAPYS) { const P = group(`Voice: ${c.name}`); for (const m of VOICE_MOODS) btn(P, m, () => a.voice(c.id, m)); }

setInterval(() => { snd?.update(sled); }, 16);
setInterval(() => { if (ready) info.textContent = `${JSON.stringify(a.stats())}  music ${a.music.playing ?? '-'}  beat ${a.music.beat.toFixed(1)}`; }, 200);

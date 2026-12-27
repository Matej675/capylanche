// Hidden tools: open the game with ?debug=1. Frame-time graph, autopilot, any item, teleport, fixed seed, keyboard driving.
//   &seed=7  fixed random seed    &auto=1  autopilot    &race=1  straight into a race    &intro=0  no camera sweep
//   &sled=, &capy=, &diff=, &mode=, &q=low|medium|high
import { CAPYS, ITEMS, SLEDS, type CapyId, type ItemId, type SledId } from '../shared/roster';
import type { AudioEngine } from '../audio/AudioEngine';
import type { HostLink } from '../net/HostLink';
import type { Ui } from '../ui/Ui';
import type { Quality } from '../render/Pipeline';
import type { Difficulty } from '../tuning';
import type { Game } from './Game';
import type { Mode, RaceConfig } from './types';
import { save } from '../ui/save';

export function install(game: Game, ui: Ui, link: HostLink, audio: AudioEngine, q: URLSearchParams): void {
  const hooks = { autopilot: q.get('auto') === '1', noIntro: q.get('intro') === '0', seed: q.has('seed') ? Number(q.get('seed')) : undefined, fixedLevel: (q.get('q') as Quality | null) ?? undefined, frame };
  game.debug = hooks; game.applyQuality(); const times = new Float32Array(180); let at = 0, lastText = 0, worst = 0;
  const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:50;font:12px/1.35 ui-monospace,monospace;color:#dff;background:#000a;padding:6px 8px;border-radius:6px;pointer-events:auto;touch-action:manipulation';
  const cv = document.createElement('canvas'); cv.width = 180; cv.height = 44; const g = cv.getContext('2d')!, text = document.createElement('pre'); text.style.cssText = 'margin:2px 0 4px'; const row = document.createElement('div'); row.style.cssText = 'display:flex;flex-wrap:wrap;gap:3px;max-width:330px';
  const btn = (label: string, f: () => void): void => { const b = document.createElement('button'); b.textContent = label; b.style.cssText = 'font:11px monospace;padding:3px 5px;background:#134;color:#dff;border:1px solid #377;border-radius:4px'; b.addEventListener('click', e => { e.stopPropagation(); f(); }); row.append(b); };
  btn('auto', () => { hooks.autopilot = !hooks.autopilot; }); btn('next race: seed', () => { hooks.seed = hooks.seed === undefined ? 1 : undefined; });
  for (const i of ITEMS) btn(i.id, () => game.session?.give(i.id));
  const jump = (): void => { row.querySelectorAll('.s').forEach(b => b.remove()); const s = game.session; if (!s) return; for (const c of s.race.track.sections) { const b = document.createElement('button'); b.className = 's'; b.textContent = '→' + c.id; b.style.cssText = 'font:11px monospace;padding:3px 5px;background:#321;color:#fed;border:1px solid #875;border-radius:4px'; b.addEventListener('click', e => { e.stopPropagation(); s.teleport(Math.max(c.s0 + 5, s.race.track.start)); }); row.append(b); } };
  box.append(cv, text, row); if (!q.has('clean')) document.body.append(box);
  let known: unknown = null;
  function frame(ms: number, cpu: number): void {
    times[at++ % 180] = ms; worst = Math.max(worst, ms); if (known !== game.session) { known = game.session; jump(); }
    g.fillStyle = '#012'; g.fillRect(0, 0, 180, 44); g.fillStyle = '#284'; g.fillRect(0, 44 - 16.7, 180, 1); for (let i = 0; i < 180; i++) { const v = times[(at + i) % 180]; g.fillStyle = v < 17.5 ? '#5f9' : v < 25 ? '#fc5' : '#f55'; g.fillRect(i, 44 - Math.min(44, v), 1, Math.min(44, v)); }
    const now = performance.now(); if (now - lastText < 350) return; lastText = now; const p = game.pipe, s = game.session, me = s?.race.player;
    text.textContent = `${game.fps.toFixed(0)} fps ${game.frameMs.toFixed(1)} ms  worst ${worst.toFixed(0)}  cpu ${cpu.toFixed(1)}\n${p.resolution} ${p.quality} x${p.scale.toFixed(2)}\ncalls ${p.stats.calls}  tris ${(p.stats.triangles / 1000).toFixed(0)}k  tex ${p.stats.textures}  prog ${p.stats.programs}\nlink ${link.state} rtt ${link.rtt.toFixed(0)} in ${link.inputHz}\n` + (me ? `s ${me.p.s.toFixed(0)} ${me.route.id} d ${me.p.d.toFixed(1)} v ${me.speed.toFixed(1)} ${me.surface} P${me.place}` : ''); worst = 0;
  }
  // keyboard driving: tests and debugging only
  const down = new Set<string>(); const keys = (): void => { const s = game.session; if (!s) return; s.keys.x = (down.has('ArrowRight') ? 1 : 0) - (down.has('ArrowLeft') ? 1 : 0); s.keys.drift = down.has(' '); s.keys.brake = down.has('ArrowDown'); };
  addEventListener('keydown', e => { if (e.repeat) return; down.add(e.key); keys(); if (!game.session || ui.current) return; if (e.key === ' ') game.press('drift'); else if (e.key === 'e') game.press('item'); else if (e.key === 'q') game.press('itemBack'); else if (e.key === 'p') game.press('pause'); const n = Number(e.key); if (n >= 1 && n <= ITEMS.length) game.session.give(ITEMS[n - 1].id as ItemId); });
  addEventListener('keyup', e => { down.delete(e.key); keys(); });
  const quick = (over: Partial<RaceConfig> = {}): RaceConfig => { const c = structuredClone(save().choice); const cp = q.get('capy'), sl = q.get('sled'); if (CAPYS.some(k => k.id === cp)) c.capy = cp as CapyId; if (SLEDS.some(k => k.id === sl)) c.sled = sl as SledId; return { mode: (q.get('mode') as Mode | null) ?? 'quick', track: 'peak', difficulty: (q.get('diff') as Difficulty | null) ?? 'normal', player: c, ...over }; };
  Object.assign(window, { game, ui, link, audio, quick });
  if (q.get('race') === '1') { const t = setInterval(() => { if (!ui.current) return; clearInterval(t); void ui.startRace(quick()); }, 200); }
}

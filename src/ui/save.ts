// Everything the game remembers between visits. Damaged, old or blocked storage never breaks the game:
// every field is checked on its own and falls back to a sane value.
import { CAPYS, COLORS, HATS, SCARVES, SLEDS, type CapyId, type HatId, type SledId } from '../shared/roster';
import type { Difficulty } from '../tuning';
import type { Mode, PlayerChoice, RaceSummary, TrackId } from '../game/types';

const KEY = 'capylanche-save', GHOST = 'capylanche-ghost-', VERSION = 1;

export interface Settings {
  music: number; effects: number; voices: number;       // 0..1
  quality: 'auto' | 'low' | 'medium' | 'high';
  fps120: boolean;
  shake: boolean;
  /** auto = helps on Easy only */
  assist: 'auto' | 'on' | 'off';
  vibration: boolean;
  stick: number; buttons: number;                        // 0.8..1.25
}
export interface Rec { time: number; capy: CapyId; sled: SledId }
export interface Stats { races: number; wins: number; podiumsNormal: number; routes: string[]; tricks: number; driftBoosts: number; topKmh: number }
interface SaveData {
  v: number;
  choice: PlayerChoice;
  mode: Mode; track: TrackId; difficulty: Difficulty;
  settings: Settings;
  records: Record<string, Rec>;
  stats: Stats;
  /** Unlocks the player has already been told about. */
  seen: string[];
  tutorial: boolean;
}

export type UnlockId = 'ushanka' | 'yuzu' | 'tub';
export interface UnlockInfo { id: UnlockId; name: string; how: string; have: number; need: number; open: boolean }

const DIFFS: Difficulty[] = ['easy', 'normal', 'hard'];
const TRACK_IDS: TrackId[] = ['peak', 'aurora', 'smoking'];
export const DEFAULT_SETTINGS: Settings = { music: 0.8, effects: 0.9, voices: 0.9, quality: 'auto', fps120: false, shake: true, assist: 'auto', vibration: true, stick: 1, buttons: 1 };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {});
const num = (v: unknown, d: number, a: number, b: number): number => (typeof v === 'number' && isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
const pick = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? v as T : d);
const strings = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length < 40))].slice(0, 60) : []);

function readSettings(v: unknown): Settings {
  const s = obj(v), d = DEFAULT_SETTINGS;
  return {
    music: num(s.music, d.music, 0, 1), effects: num(s.effects, d.effects, 0, 1), voices: num(s.voices, d.voices, 0, 1),
    quality: pick(s.quality, ['auto', 'low', 'medium', 'high'], d.quality), fps120: bool(s.fps120, d.fps120), shake: bool(s.shake, d.shake),
    assist: pick(s.assist, ['auto', 'on', 'off'], d.assist), vibration: bool(s.vibration, d.vibration),
    stick: num(s.stick, 1, 0.8, 1.25), buttons: num(s.buttons, 1, 0.8, 1.25),
  };
}

function read(v: unknown): SaveData {
  const s = obj(v), c = obj(s.choice), o = obj(c.outfit), st = obj(s.stats), records: Record<string, Rec> = {};
  for (const [k, r0] of Object.entries(obj(s.records)).slice(0, 200)) {
    const r = obj(r0), time = num(r.time, 0, 0, 3600);
    if (time > 5) records[k] = { time, capy: pick(r.capy, CAPYS.map(x => x.id), 'miso'), sled: pick(r.sled, SLEDS.map(x => x.id), 'classic') };
  }
  const n = (x: unknown): number => Math.floor(num(x, 0, 0, 1e7));
  return {
    v: VERSION,
    choice: {
      capy: pick(c.capy, CAPYS.map(x => x.id), 'miso'),
      outfit: { hat: pick(o.hat, HATS.map(x => x.id), 'bobble'), scarf: pick(o.scarf, SCARVES.map(x => x.id), 'long'), color: pick(o.color, COLORS.map(x => x.id), 'cherry') },
      sled: pick(c.sled, SLEDS.map(x => x.id), 'classic'),
    },
    mode: pick(s.mode, ['quick', 'gp', 'trial'], 'quick'), track: pick(s.track, TRACK_IDS, 'peak'), difficulty: pick(s.difficulty, DIFFS, 'easy'),
    settings: readSettings(s.settings), records,
    stats: { races: n(st.races), wins: n(st.wins), podiumsNormal: n(st.podiumsNormal), routes: strings(st.routes), tricks: n(st.tricks), driftBoosts: n(st.driftBoosts), topKmh: num(st.topKmh, 0, 0, 400) },
    seen: strings(s.seen), tutorial: bool(s.tutorial, false),
  };
}

let data: SaveData | null = null;
let timer = 0;
const listeners = new Set<(s: Settings) => void>();

export function save(): SaveData {
  if (!data) {
    let parsed: unknown = null;
    try { parsed = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { /* private mode or damaged */ }
    data = read(parsed);
    // a locked thing can be selected only if the save was edited or reset: put something else on
    if (!isHatOpen(data.choice.outfit.hat)) data.choice.outfit.hat = 'bobble';
    if (!isSledOpen(data.choice.sled)) data.choice.sled = 'classic';
    addEventListener('pagehide', flush);
  }
  return data;
}

function flush(): void {
  clearTimeout(timer);
  timer = 0;
  if (!data) return;
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* full or private: play on without saving */ }
}

/** Changes the save and writes it a moment later, so quick selections do not hammer the storage. */
export function store(change: (d: SaveData) => void): void {
  change(save());
  clearTimeout(timer);
  timer = setTimeout(flush, 250) as unknown as number;
}

export const getSettings = (): Settings => save().settings;
export function setSettings(patch: Partial<Settings>): void {
  store(d => { d.settings = readSettings({ ...d.settings, ...patch }); });
  for (const cb of listeners) cb(save().settings);
}
/** Calls back now and after every change. Returns the function that stops it. */
export function onSettings(cb: (s: Settings) => void): () => void {
  listeners.add(cb);
  cb(getSettings());
  return () => { listeners.delete(cb); };
}

// ---------------------------------------------------------------- unlocks

export function unlocks(): Record<UnlockId, UnlockInfo> {
  const s = save().stats, routes = Math.min(3, s.routes.length);
  return {
    ushanka: { id: 'ushanka', name: 'Ushanka', how: 'Finish 3 races', have: Math.min(3, s.races), need: 3, open: s.races >= 3 },
    yuzu: { id: 'yuzu', name: 'Balanced yuzu', how: 'Win a race', have: Math.min(1, s.wins), need: 1, open: s.wins >= 1 },
    tub: { id: 'tub', name: 'Hot tub', how: 'Take 3 different side routes, or finish in the top 3 on Normal', have: s.podiumsNormal ? 3 : routes, need: 3, open: s.podiumsNormal > 0 || routes >= 3 },
  };
}
export function isHatOpen(id: HatId): boolean { return id === 'ushanka' || id === 'yuzu' ? unlocks()[id].open : true; }
export function isSledOpen(id: SledId): boolean { return id === 'tub' ? unlocks().tub.open : true; }

// ---------------------------------------------------------------- records

export const recordKey = (track: TrackId, mode: Mode, difficulty: Difficulty): string => (mode === 'trial' ? `${track}|trial` : `${track}|race|${difficulty}`);
export const record = (track: TrackId, mode: Mode, difficulty: Difficulty): Rec | null => save().records[recordKey(track, mode, difficulty)] ?? null;

export interface RaceOutcome { newRecord: boolean; previous: Rec | null; unlocked: UnlockInfo[] }

/** Books a finished race: statistics, record, ghost, and what was unlocked by it. */
export function bookRace(r: RaceSummary): RaceOutcome {
  const { config: c } = r, k = recordKey(c.track, c.mode, c.difficulty), previous = save().records[k] ?? null;
  const before = unlocks(), counts = c.mode !== 'tutorial' && r.playerTime > 5;
  if (!counts) return { newRecord: false, previous, unlocked: [] };
  const newRecord = !previous || r.playerTime < previous.time - 1e-3;
  store(d => {
    const s = d.stats, versus = c.mode !== 'trial';
    s.races++;
    if (versus && r.playerPlace === 1) s.wins++;
    if (versus && r.playerPlace <= 3 && c.difficulty !== 'easy') s.podiumsNormal++;
    s.routes = [...new Set([...s.routes, ...r.stats.routes])].slice(0, 60);
    s.tricks += r.stats.tricks; s.driftBoosts += r.stats.driftBoosts; s.topKmh = Math.max(s.topKmh, r.stats.topKmh);
    if (newRecord) d.records[k] = { time: r.playerTime, capy: c.player.capy, sled: c.player.sled };
  });
  if (newRecord && c.mode === 'trial' && r.ghost) saveGhost(c.track, r.ghost);
  flush();
  const after = unlocks();
  return { newRecord, previous, unlocked: (Object.keys(after) as UnlockId[]).filter(id => after[id].open && !before[id].open).map(id => after[id]) };
}

// ---------------------------------------------------------------- ghost (binary, kept apart from the small save)

function saveGhost(track: TrackId, g: Float32Array): void {
  try {
    const b = new Uint8Array(g.buffer, g.byteOffset, g.byteLength);
    let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    localStorage.setItem(GHOST + track, btoa(s));
  } catch { /* storage full: the time still counts, only the ghost is missing */ }
}
export function loadGhost(track: TrackId): Float32Array | null {
  try {
    const t = localStorage.getItem(GHOST + track);
    if (!t) return null;
    const s = atob(t), b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b.length % 4 ? null : new Float32Array(b.buffer);
  } catch { return null; }
}

/** Forgets progress, records and choices; the settings stay. */
export function resetProgress(): void {
  const settings = save().settings;
  for (const t of TRACK_IDS) try { localStorage.removeItem(GHOST + t); } catch { /* ignore */ }
  data = read({ settings });
  flush();
}

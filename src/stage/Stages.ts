// Creates the menu scenes when they are first needed and frees them when a race starts.
import type { PlayerChoice } from '../game/types';
import type { Stage, StageHost } from './types';

export type StageName = 'title' | 'wardrobe';

export interface TitleStageApi extends Stage { view(v: 'title' | 'pair' | 'menu'): void; nod(): void }
export interface WardrobeStageApi extends Stage {
  choose(c: PlayerChoice): void;
  /** track = only the landscape: the panels cover the turntable */
  view(v: 'capy' | 'sled' | 'track'): void;
  /** Small happy reaction. */
  react(kind: 'hop' | 'hat' | 'scarf' | 'color' | 'ready'): void;
}
interface Kinds { title: TitleStageApi; wardrobe: WardrobeStageApi }

export class Stages {
  private readonly made: Partial<{ [K in StageName]: Promise<Kinds[K] | null> }> = {};
  private readonly live: Partial<Kinds> = {};
  private want: StageName | null = null;
  /** Bumped by clear(), so a scene that finishes loading after a race started is thrown away. */
  private era = 0;
  onProgress: (p: number) => void = () => {};
  /** Is a scene being shown right now? The menus paint a still picture while there is none. */
  onLive: (live: boolean) => void = () => {};

  constructor(private readonly host: StageHost) {}

  get<K extends StageName>(name: K): Kinds[K] | null { return (this.live[name] as Kinds[K] | undefined) ?? null; }

  /** Loads a scene without showing it. Never rejects: menus work without their backdrop. */
  prepare<K extends StageName>(name: K): Promise<Kinds[K] | null> {
    let p = this.made[name] as Promise<Kinds[K] | null> | undefined;
    if (!p) {
      const era = this.era;
      p = this.create(name).then(s => {
        if (era !== this.era) { s.dispose(); return null; }
        (this.live as Record<string, Stage>)[name] = s;
        if (this.want === name) this.put(s);
        return s;
      }).catch((e: unknown) => { console.warn('menu scene', name, e); if (era === this.era) delete this.made[name]; return null; });
      (this.made as Record<string, unknown>)[name] = p;
    }
    return p;
  }

  show(name: StageName | null): void {
    this.want = name;
    if (!name) { this.put(null); return; }
    const s = this.live[name];
    if (s) this.put(s); else { if (!this.shown) this.onLive(false); void this.prepare(name); }
  }

  private shown: Stage | null = null;
  private put(s: Stage | null): void {
    this.shown = s;
    this.host.set(s);
    this.onLive(!!s);
  }

  clear(): void {
    this.era++;
    this.want = null;
    this.put(null);
    for (const k of Object.keys(this.live) as StageName[]) { this.live[k]?.dispose(); delete this.live[k]; }
    for (const k of Object.keys(this.made) as StageName[]) delete this.made[k];
  }

  private async create<K extends StageName>(name: K): Promise<Kinds[K]> {
    if (name === 'title') return (await (await import('./TitleStage')).createTitleStage(this.onProgress)) as unknown as Kinds[K];
    return (await (await import('./WardrobeStage')).createWardrobeStage(this.onProgress)) as unknown as Kinds[K];
  }
}

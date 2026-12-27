import { h } from './dom';
import { Nav } from './nav';
import type { Ui } from './Ui';
import type { StageName } from '../stage/Stages';

/** One full-screen menu page. Elements with a style variable --i appear one after the other. */
export abstract class Screen {
  readonly el: HTMLElement;
  nav = new Nav();
  /** 3D scene behind it, null = keeps a plain backdrop. */
  stage: StageName | null = 'title';
  music = true;

  constructor(readonly ui: Ui, cls: string) { this.el = h('section', `screen ${cls}`); }

  enter(): void {}
  leave(): void {}
  back(): void {}
  /** Return true if the press was used. */
  confirm(): boolean { const it = this.nav.item; if (!it?.confirm) return false; it.confirm(); return true; }
  update(_dt: number, _t: number): void {}

  /** Numbers the entrances. */
  protected stagger(...els: (Element | null | undefined)[]): void { els.forEach((e, i) => (e as HTMLElement | null)?.style.setProperty('--i', String(i))); }
}

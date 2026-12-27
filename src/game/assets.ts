// Models, textures and effects shared by the race and the menu scenes. Loaded once, kept for the whole visit.
import { loadCapybaras, type CapybaraAssets } from '../render/capybara/CapybaraView';
import { loadFx, type FxAssets } from '../render/fx/Effects';
import { loadItems, type ItemAssets } from '../render/items/ItemModels';
import { loadProps, type PropLibrary } from '../render/props/PropLibrary';
import { loadSleds, type SledAssets } from '../render/sled/SledView';

export interface RacerAssets { capys: CapybaraAssets; sleds: SledAssets }
export interface Assets extends RacerAssets { items: ItemAssets; props: PropLibrary; fx: FxAssets }

const BASE = import.meta.env.BASE_URL;
let racers: Promise<RacerAssets> | null = null, props: Promise<PropLibrary> | null = null, rest: Promise<[ItemAssets, FxAssets]> | null = null;

const keep = <T>(p: Promise<T>, drop: () => void): Promise<T> => { p.catch(drop); return p; };

/** Capybaras and sleds: all the wardrobe needs. */
export function getRacers(): Promise<RacerAssets> {
  return racers ??= keep(Promise.all([loadCapybaras(BASE), loadSleds(BASE)]).then(([capys, sleds]) => ({ capys, sleds })), () => { racers = null; });
}
export function getProps(): Promise<PropLibrary> { return props ??= keep(loadProps(BASE), () => { props = null; }); }

export async function getAssets(onProgress: (p: number) => void = () => {}): Promise<Assets> {
  let done = 0; const step = <T>(p: Promise<T>): Promise<T> => p.then(v => { onProgress(++done / 3); return v; });
  rest ??= keep(Promise.all([loadItems(BASE), loadFx(BASE)]), () => { rest = null; });
  const [r, p, [items, fx]] = await Promise.all([step(getRacers()), step(getProps()), step(rest)]);
  return { ...r, props: p, items, fx };
}

// Everything the player can choose, plus the rivals. Pure data: used by the simulation, the tablet, the phone and the tools.

export type HatId = 'none' | 'bobble' | 'ushanka' | 'earmuffs' | 'headband' | 'goggles' | 'yuzu';
export type ScarfId = 'none' | 'short' | 'long' | 'chunky';
export type ColorId = 'cherry' | 'tangerine' | 'honey' | 'pine' | 'glacier' | 'royal' | 'plum' | 'cream';
export type CapyId = 'miso' | 'bruno' | 'pipa' | 'yuki' | 'tango' | 'olga' | 'pepper' | 'sunny';
export type SledId = 'classic' | 'bob' | 'ring' | 'skeleton' | 'log' | 'tub';

export interface Outfit { hat: HatId; scarf: ScarfId; color: ColorId }

export const HATS: { id: HatId; name: string }[] = [
  { id: 'none', name: 'No hat' },
  { id: 'bobble', name: 'Bobble hat' },
  { id: 'headband', name: 'Headband' },
  { id: 'earmuffs', name: 'Earmuffs' },
  { id: 'goggles', name: 'Ski goggles' },
  { id: 'ushanka', name: 'Ushanka' },
  { id: 'yuzu', name: 'Balanced yuzu' },
];

export const SCARVES: { id: ScarfId; name: string }[] = [
  { id: 'none', name: 'No scarf' },
  { id: 'short', name: 'Short scarf' },
  { id: 'long', name: 'Long scarf' },
  { id: 'chunky', name: 'Chunky knit' },
];

/** main = knitted wool colour, light = trim/second yarn, ui = accent on menus and on the phone. */
export const COLORS: { id: ColorId; name: string; main: string; light: string; ui: string }[] = [
  { id: 'cherry', name: 'Cherry', main: '#b3202c', light: '#f3e7dc', ui: '#e0404a' },
  { id: 'tangerine', name: 'Tangerine', main: '#d9601a', light: '#f8e6cf', ui: '#f07d2e' },
  { id: 'honey', name: 'Honey', main: '#dda01f', light: '#fbf0d6', ui: '#f2b632' },
  { id: 'pine', name: 'Pine', main: '#23694a', light: '#dfeadd', ui: '#38a273' },
  { id: 'glacier', name: 'Glacier', main: '#2f93b8', light: '#e8f6fa', ui: '#4fc0e6' },
  { id: 'royal', name: 'Royal', main: '#2a479f', light: '#dfe6f7', ui: '#4d74e0' },
  { id: 'plum', name: 'Plum', main: '#6d2f78', light: '#f0def2', ui: '#a857b8' },
  { id: 'cream', name: 'Cream', main: '#e6d9c0', light: '#a87c50', ui: '#e9dcc3' },
];

export interface CapyDef {
  id: CapyId;
  name: string;
  /** One short line shown under the name. */
  blurb: string;
  /** Visual size multiplier. Looks only, never stats. */
  scale: number;
  /** Body build: >1 = rounder barrel, <1 = slimmer. */
  girth: number;
  fur: { base: string; belly: string; snout: string; dark: string };
  /** 0 = eyes nearly shut, 1 = wide open. */
  eyeOpen: number;
  /** Voice playback rate. */
  voice: number;
  /** Signature look when this capybara is a rival. */
  outfit: Outfit;
  /** Favourite sled when a rival. */
  sled: SledId;
  /** Driving style when a rival, see AI_STYLES in tuning.ts. */
  style: 'balanced' | 'bully' | 'precise' | 'drifter' | 'daredevil' | 'steady' | 'sniper' | 'chaotic';
}

export const CAPYS: CapyDef[] = [
  { id: 'miso', name: 'Miso', blurb: 'Has never once been in a hurry.', scale: 1.0, girth: 1.0, fur: { base: '#8a5a34', belly: '#b98a5c', snout: '#4d3322', dark: '#38261b' }, eyeOpen: 0.45, voice: 1.0, outfit: { hat: 'yuzu', scarf: 'short', color: 'cherry' }, sled: 'classic', style: 'balanced' },
  { id: 'bruno', name: 'Bruno', blurb: 'Large. Knows it.', scale: 1.14, girth: 1.16, fur: { base: '#5a3a26', belly: '#7d5638', snout: '#2f2119', dark: '#241812' }, eyeOpen: 0.35, voice: 0.78, outfit: { hat: 'ushanka', scarf: 'chunky', color: 'pine' }, sled: 'log', style: 'bully' },
  { id: 'pipa', name: 'Pipa', blurb: 'Smallest sled dog that is not a dog.', scale: 0.86, girth: 0.96, fur: { base: '#b98548', belly: '#dcb57e', snout: '#6d4a2c', dark: '#50361f' }, eyeOpen: 0.7, voice: 1.32, outfit: { hat: 'bobble', scarf: 'long', color: 'honey' }, sled: 'ring', style: 'daredevil' },
  { id: 'yuki', name: 'Yuki', blurb: 'Pale as fresh powder. Twice as quiet.', scale: 0.98, girth: 0.98, fur: { base: '#cdb797', belly: '#e9dcc4', snout: '#8a705a', dark: '#6b5646' }, eyeOpen: 0.5, voice: 1.12, outfit: { hat: 'earmuffs', scarf: 'long', color: 'glacier' }, sled: 'skeleton', style: 'precise' },
  { id: 'tango', name: 'Tango', blurb: 'Sideways is a direction.', scale: 1.0, girth: 0.92, fur: { base: '#a04e25', belly: '#c97f4b', snout: '#552b19', dark: '#3d2013' }, eyeOpen: 0.55, voice: 1.06, outfit: { hat: 'headband', scarf: 'short', color: 'tangerine' }, sled: 'bob', style: 'drifter' },
  { id: 'olga', name: 'Olga', blurb: 'Won this race in 1974. Still hums about it.', scale: 1.06, girth: 1.12, fur: { base: '#7d6c60', belly: '#a5968a', snout: '#4a3f39', dark: '#352d29' }, eyeOpen: 0.25, voice: 0.88, outfit: { hat: 'bobble', scarf: 'chunky', color: 'plum' }, sled: 'tub', style: 'steady' },
  { id: 'pepper', name: 'Pepper', blurb: 'Aims first. Blinks later.', scale: 0.95, girth: 0.9, fur: { base: '#41342e', belly: '#64524a', snout: '#231c1a', dark: '#191413' }, eyeOpen: 0.5, voice: 1.18, outfit: { hat: 'goggles', scarf: 'long', color: 'royal' }, sled: 'skeleton', style: 'sniper' },
  { id: 'sunny', name: 'Sunny', blurb: 'No plan. Excellent results.', scale: 1.03, girth: 1.05, fur: { base: '#cf9440', belly: '#efc987', snout: '#7b4f28', dark: '#5b391d' }, eyeOpen: 0.65, voice: 0.96, outfit: { hat: 'headband', scarf: 'chunky', color: 'cream' }, sled: 'classic', style: 'chaotic' },
];

export interface SledDef {
  id: SledId;
  name: string;
  blurb: string;
  /** Stat bars, 1..5. The true multipliers come from tuning.ts and differ by about 5% at most. */
  bars: { speed: number; accel: number; handling: number; weight: number };
  posture: 'sit' | 'low' | 'crouch';
}

export const SLEDS: SledDef[] = [
  { id: 'classic', name: 'Classic wooden', blurb: 'Does everything well. Grandpa approved.', bars: { speed: 3, accel: 3, handling: 3, weight: 3 }, posture: 'sit' },
  { id: 'bob', name: 'Racing bob', blurb: 'Highest top speed. Takes a while to get there.', bars: { speed: 5, accel: 1, handling: 3, weight: 3 }, posture: 'low' },
  { id: 'ring', name: 'Rubber ring', blurb: 'Quick off the mark, light and bouncy.', bars: { speed: 2, accel: 5, handling: 4, weight: 1 }, posture: 'sit' },
  { id: 'skeleton', name: 'Steel skeleton', blurb: 'Razor-sharp turns. Easily shoved.', bars: { speed: 3, accel: 3, handling: 5, weight: 1 }, posture: 'crouch' },
  { id: 'log', name: 'Log sled', blurb: 'Wins every bump. Turns when it feels like it.', bars: { speed: 3, accel: 3, handling: 1, weight: 5 }, posture: 'sit' },
  { id: 'tub', name: 'Hot tub', blurb: 'Heavy, fast and very relaxing. Drifts wide.', bars: { speed: 4, accel: 2, handling: 2, weight: 4 }, posture: 'sit' },
];

export type ItemId = 'rpg' | 'grenade' | 'boosters' | 'harpoon' | 'hotspring' | 'yuzu' | 'mate' | 'yeti';

export const ITEMS: { id: ItemId; name: string }[] = [
  { id: 'rpg', name: 'RPG' },
  { id: 'grenade', name: 'Grenade' },
  { id: 'boosters', name: 'Rocket boosters' },
  { id: 'harpoon', name: 'Harpoon' },
  { id: 'hotspring', name: 'Hot spring' },
  { id: 'yuzu', name: 'Yuzu shield' },
  { id: 'mate', name: 'Mate' },
  { id: 'yeti', name: 'Yeti call' },
];

export const capy = (id: CapyId): CapyDef => CAPYS.find(c => c.id === id) ?? CAPYS[0];
export const sled = (id: SledId): SledDef => SLEDS.find(s => s.id === id) ?? SLEDS[0];
export const color = (id: ColorId) => COLORS.find(c => c.id === id) ?? COLORS[0];

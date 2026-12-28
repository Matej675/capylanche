// The icon set: one chunky rounded hand, drawn on a 48 grid. `currentColor` unless noted.
import type { CapyDef } from '../shared/roster';

const S = (body: string, box = '0 0 48 48'): string => `<svg viewBox="${box}" aria-hidden="true">${body}</svg>`;
const line = (d: string, w = 6): string => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const fill = (d: string, extra = ''): string => `<path d="${d}" fill="currentColor" ${extra}/>`;

const flake = Array.from({ length: 6 }, (_, i) => `<g transform="rotate(${i * 60} 24 24)">${line('M24 24V5M24 13l-5.500-5M24 13l5.500-5', 4)}</g>`).join('');

export const ICON = {
  check: S(line('M10 26l10 10 19-23', 8)),
  back: S(line('M20 11L8 23l12 12M9 23h19c7 0 12 4 12 11', 7)),
  next: S(line('M18 9l15 15-15 15', 8)),
  close: S(line('M12 12l24 24M36 12L12 36', 8)),
  play: S(fill('M14 8.500c0-3 3-4.500 5.500-3l21 14.500c2.300 1.600 2.300 5 0 6.600l-21 14.500c-2.500 1.500-5.500 0-5.500-3z', 'transform="translate(-2 1)"')),
  restart: S(line('M38 24a14 14 0 1 1-4.500-10.300M36 5v10H26', 6.5)),
  home: S(fill('M24 5L4 22.500c-1.500 1.400-.5 3.500 1.500 3.500H9v13c0 2 1.500 3.500 3.500 3.500H19V31c0-1.500 1-2.500 2.500-2.500h5c1.500 0 2.500 1 2.500 2.500v11.500h6.500c2 0 3.500-1.500 3.500-3.500V26h3.500c2 0 3-2.100 1.500-3.500z')),
  gear: S(`<path fill-rule="evenodd" fill="currentColor" d="M20.500 3.500h7l1.300 5.400 3.600 1.500 4.700-2.900 5 5-2.900 4.700 1.500 3.600 5.300 1.200v7l-5.300 1.300-1.500 3.600 2.900 4.700-5 5-4.700-2.900-3.600 1.500-1.300 5.300h-7l-1.300-5.300-3.600-1.500-4.700 2.900-5-5 2.900-4.700-1.500-3.600L2 29v-7l5.300-1.200 1.500-3.600-2.900-4.700 5-5 4.700 2.900 3.600-1.500zM24 17a8 8 0 1 0 0 16 8 8 0 0 0 0-16z" transform="translate(0 -1)"/>`),
  book: S(fill('M6 9c7-3 13-2 17 1.500V41c-4-3.500-10-4.500-17-2zM42 9c-7-3-13-2-17 1.500V41c4-3.500 10-4.500 17-2z')),
  heart: S(fill('M24 42C10 32 4 25 4 17.500 4 11 9 6.500 14.500 6.500c4 0 7.500 2 9.500 5.500 2-3.500 5.500-5.500 9.500-5.500C39 6.500 44 11 44 17.500 44 25 38 32 24 42z')),
  lock: S(`<path fill-rule="evenodd" fill="currentColor" d="M13 20v-5a11 11 0 0 1 22 0v5h1.500c2 0 3.500 1.500 3.500 3.500v16c0 2-1.500 3.500-3.500 3.500h-25C9.500 43 8 41.500 8 39.500v-16C8 21.500 9.500 20 11.500 20zm6 0h10v-5a5 5 0 0 0-10 0zm5 6.500a3.500 3.500 0 0 0-1.700 6.500V37h3.400v-4a3.500 3.500 0 0 0-1.700-6.500z"/>`),
  dice: S(`<path fill-rule="evenodd" fill="currentColor" d="M13 5h22c4.500 0 8 3.500 8 8v22c0 4.500-3.500 8-8 8H13c-4.500 0-8-3.500-8-8V13c0-4.500 3.500-8 8-8zm2.500 6.500a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm17 0a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM24 20a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm-8.500 8.500a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm17 0a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/>`),
  trophy: S(fill('M13 5h22v3.500h6.500c1.500 0 2.500 1 2.500 2.500 0 8-4 13-10.500 14-1.700 2.500-4 4.200-6.500 5V35h4c2 0 3.500 1.500 3.500 3.500V43h-21v-4.500c0-2 1.500-3.500 3.500-3.500h4v-5c-2.500-.8-4.800-2.500-6.500-5C8 24 4 19 4 11c0-1.500 1-2.500 2.500-2.500H13zm0 8.500H9c.4 2.800 1.700 5 4 6.200zm22 0v6.200c2.300-1.200 3.600-3.400 4-6.200z')),
  clock: S(`<path fill-rule="evenodd" fill="currentColor" d="M19 2.500h10v5h-2.200v1.700A17.500 17.500 0 1 1 21.200 9.200V7.500H19zM24 15a11.500 11.500 0 1 0 0 23 11.500 11.500 0 0 0 0-23z"/>${line('M24 20v7l4 3', 4)}`),
  flag: S(`${line('M10 6v37', 6)}<path fill-rule="evenodd" fill="currentColor" d="M15 7c9-4 15 4 26 0v20c-11 4-17-4-26 0zm6.500 5v5h6v5h6v-4.500h-6v-5z"/>`),
  mountain: S(fill('M2 41L18 12c1.400-2.500 4.600-2.500 6 0l5 9 3-5c1.300-2 4-2 5.200 0L47 41z') + '<path d="M21 13l-6 11 4-1.500 3 3 3-4 3 1.500z" fill="#fff" opacity=".85"/>'),
  user: S(fill('M24 5a9.500 9.500 0 1 0 0 19 9.500 9.500 0 0 0 0-19zM6 43c0-9 7-15 18-15s18 6 18 15z')),
  sled: S(`${line('M6 37h30c5 0 8-3 8-8', 5)}${line('M14 37v-9M31 37v-9', 5)}${line('M7 26h30', 7)}`),
  speed: S(`${line('M7 36a19 19 0 1 1 34 0', 6)}${line('M24 30l9-12', 6)}`),
  accel: S(fill('M28 2L9 27h12l-4 19 21-27H25z')),
  handling: S(`${line('M12 41V27c0-8 5-13 13-13h11', 7)}${line('M29 5l9 9-9 9', 7)}`),
  weight: S(`<path fill-rule="evenodd" fill="currentColor" d="M24 4a7.500 7.500 0 0 1 6.500 11.200H36c2 0 3.500 1.200 4 3l5 21c.6 2.300-1.200 4.800-3.700 4.800H6.700C4.200 44 2.400 41.500 3 39.200l5-21c.5-1.800 2-3 4-3h5.500A7.500 7.500 0 0 1 24 4zm0 5a2.700 2.700 0 1 0 0 5.400A2.700 2.700 0 0 0 24 9z"/>`),
  note: S(fill('M17 9.500L41 5v27.500a7 7 0 1 1-6-6.900V15l-12 2.300V37a7 7 0 1 1-6-6.900z')),
  speaker: S(`${fill('M4 18c0-1.700 1.300-3 3-3h7L25 6c1.300-1 3-.2 3 1.500v33c0 1.700-1.700 2.500-3 1.500l-11-9H7c-1.700 0-3-1.300-3-3z')}${line('M34 17c3 4 3 10 0 14M40 11c6 7 6 19 0 26', 4.5)}`),
  voice: S(`${fill('M6 12c0-3 2-5 5-5h26c3 0 5 2 5 5v17c0 3-2 5-5 5H24L13 43v-9h-2c-3 0-5-2-5-5z')}`),
  eye: S(`<path fill-rule="evenodd" fill="currentColor" d="M24 9c10 0 17.500 6.500 21.500 15C41.500 32.500 34 39 24 39S6.500 32.500 2.500 24C6.500 15.500 14 9 24 9zm0 6a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 5a4 4 0 1 1 0 8 4 4 0 0 1 0-8z"/>`),
  shake: S(`${line('M16 14h16v20H16z', 6)}${line('M8 12L4 18l4 6-4 6 4 6M40 12l4 6-4 6 4 6-4 6', 4)}`),
  assist: S(`${line('M8 43c0-12 32-8 32-20 0-7-6-9-16-9', 6)}${line('M31 5l-9 9 9 9', 6)}`),
  phone: S(`<path fill-rule="evenodd" fill="currentColor" d="M7 11h34c2.500 0 4.500 2 4.500 4.500v17c0 2.500-2 4.500-4.500 4.500H7c-2.500 0-4.500-2-4.500-4.500v-17C2.500 13 4.500 11 7 11zm7.500 7a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm20 0a6 6 0 1 0 0 12 6 6 0 0 0 0-12z"/>`),
  vibrate: S(`<rect x="15" y="6" width="18" height="36" rx="5" fill="currentColor"/>${line('M8 15v18M40 15v18M2.500 20v8M45.500 20v8', 4)}`),
  stick: S(`${line('M24 26V15', 6)}<circle cx="24" cy="11" r="8" fill="currentColor"/>${fill('M8 30c0-2 1.500-3.500 3.500-3.500h25c2 0 3.500 1.500 3.500 3.500v8c0 2-1.500 3.500-3.500 3.500h-25C9.500 41.500 8 40 8 38z')}`),
  buttons: S('<circle cx="31" cy="31" r="13" fill="currentColor"/><circle cx="13" cy="15" r="9" fill="currentColor"/>'),
  sparkle: S(fill('M24 3c2 12 7 18 19 21-12 3-17 9-19 21C22 33 17 27 5 24 17 21 22 15 24 3z')),
  quality: S(`${line('M6 8h36v24H6z', 6)}${line('M17 42h14M24 34v8', 6)}`),
  hz: S(line('M3 26h8l5-15 8 28 7-20 4 7h10', 5)),
  trash: S(`${fill('M10 15h28l-2.500 25c-.2 2-1.700 3-3.500 3H16c-1.800 0-3.300-1-3.500-3z')}${line('M7 11h34M19 6h10', 5)}`),
  warn: S(`<path fill-rule="evenodd" fill="currentColor" d="M20.500 6.500c1.600-2.700 5.400-2.700 7 0l17 29c1.600 2.800-.4 6-3.500 6H7c-3.100 0-5.100-3.200-3.500-6zM21 17l1 13h4l1-13zm3 15.500a2.700 2.700 0 1 0 0 5.400 2.700 2.700 0 0 0 0-5.400z"/>`),
  flake: S(flake),
  star: S(fill('M24 3l6.300 13.200 14.500 1.900-10.600 10 2.700 14.400L24 35.500l-12.900 7 2.700-14.400-10.600-10 14.500-1.900z')),
  ghost: S(`<path fill-rule="evenodd" fill="currentColor" d="M24 4c10 0 16 7 16 17v22l-6-4-5 4-5-4-5 4-5-4-6 4V21C8 11 14 4 24 4zm-6 13a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zm12 0a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z"/>`),
  pause: S('<rect x="9" y="7" width="11" height="34" rx="4" fill="currentColor"/><rect x="28" y="7" width="11" height="34" rx="4" fill="currentColor"/>'),
  rocket: S(`<path fill="currentColor" d="M43 5C31 4 22 9 16 18l-9 2-5 8 9 0 9 9 0 9 8-5 2-9C39 26 44 17 43 5z"/><circle cx="31" cy="17" r="4.500" fill="#2a1a12"/><path d="M9 32c-4 2-6 7-6 13 6 0 11-2 13-6z" fill="#ff9a3c"/>`),
  slide: S(`<path fill="currentColor" d="M3 41c0-6 3-9 6-10-1-6 3-10 8-10 1-6 6-10 12-9 6 1 9 5 9 10 5 1 8 5 7 10 2 2 3 5 3 9z"/><path fill="none" stroke="#2f6fa3" stroke-width="2.600" stroke-linecap="round" d="M12 34c1-4 5-6 9-4M24 27c1-5 6-7 10-4M28 37c2-4 7-5 11-2"/><circle cx="8" cy="19" r="3.400" fill="currentColor"/><circle cx="16" cy="10" r="2.600" fill="currentColor"/><circle cx="42" cy="13" r="3" fill="currentColor"/>`),
  yeti: S(`<path fill="currentColor" d="M24 1l2.500 6L32 3l0 6 .5 1.500 5.500-1.500-1.500 5.500 5 2-3 3.500 4.500 3.500-4.500 2.500 3 5-5 .5 1 5.500-5-1.500-1 5.500-4.500-3L24 46l-3.500-6.500L16 42l-1-5.500-5 1.500 1-5.500-5-.5 3-5L4.500 24 9 20.500 6 17l5-2-1.500-5.500 5.500 1.500.5-1.500L16 3l5.500 4z"/><path d="M12.500 22c0-6 5-9 11.500-9s11.500 3 11.500 9c0 9-5 15-11.500 15s-11.500-6-11.500-15z" fill="#4c84ab"/><circle cx="18.500" cy="22" r="3" fill="#fff"/><circle cx="29.500" cy="22" r="3" fill="#fff"/><circle cx="19.300" cy="22.500" r="1.500" fill="#10202f"/><circle cx="28.700" cy="22.500" r="1.500" fill="#10202f"/><path d="M13.500 16.500l9 3.700h3l9-3.700-.8 4-7.700 2h-4l-7.700-2z" fill="#10202f"/><path d="M16 27.500h16c0 5-3.500 7.500-8 7.500s-8-2.500-8-7.500z" fill="#10202f"/><path d="M17.800 32.500l1.700-5.500 2 6.500zM30.200 32.500L28.500 27l-2 6.500z" fill="#fff"/>`),
  summit: S(fill('M2 42L20 12c1.500-2.500 5-2.500 6.500 0L46 42z') + line('M23 12V3', 3) + '<path d="M24.500 2.500l10 3-10 4z" fill="var(--accent)"/><path d="M23 11l-7 12 5-2 3 4 4-4 4 1z" fill="#fff" opacity=".9"/>'),
  village: S(`<path fill="currentColor" d="M4 24L18 10c1.500-1.500 4-1.500 5.500 0L37 24v18H4z"/><path d="M1.500 25L18 8.500c1.600-1.500 4-1.500 5.500 0L40 25" fill="none" stroke="#fff" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round"/><path d="M16 42V32c0-3 9-3 9 0v10z" fill="#ffc45e"/>`),
} as const;

export type IconName = keyof typeof ICON;

/** Drawn head of a capybara in its own fur colours, for places where the rendered portrait is not there. */
export function capyHead(c: CapyDef): string {
  const f = c.fur, lid = 1 - c.eyeOpen;
  return `<svg viewBox="0 0 100 100" aria-hidden="true">
  <ellipse cx="25" cy="25" rx="10" ry="11" fill="${f.dark}"/><ellipse cx="75" cy="25" rx="10" ry="11" fill="${f.dark}"/>
  <ellipse cx="25" cy="27" rx="5.500" ry="6.500" fill="${f.belly}" opacity=".6"/><ellipse cx="75" cy="27" rx="5.500" ry="6.500" fill="${f.belly}" opacity=".6"/>
  <path d="M50 14c22 0 31 13 32 30 .8 13 3 19 3 28 0 13-15 20-35 20S15 85 15 72c0-9 2.200-15 3-28 1-17 10-30 32-30z" fill="${f.base}"/>
  <path d="M50 48c17 0 27 9 27 23 0 12-11 18-27 18s-27-6-27-18c0-14 10-23 27-23z" fill="${f.snout}"/>
  <ellipse cx="39" cy="62" rx="4.500" ry="5.500" fill="${f.dark}"/><ellipse cx="61" cy="62" rx="4.500" ry="5.500" fill="${f.dark}"/>
  <path d="M50 66v10M50 76c-4 5-10 5-14 3M50 76c4 5 10 5 14 3" stroke="${f.dark}" stroke-width="3" fill="none" stroke-linecap="round"/>
  <circle cx="29" cy="43" r="6" fill="#160d08"/><circle cx="71" cy="43" r="6" fill="#160d08"/><circle cx="31" cy="42" r="1.800" fill="#fff"/><circle cx="73" cy="42" r="1.800" fill="#fff"/>
  <rect x="20" y="35" width="18" height="${2 + 9 * lid}" rx="2" fill="${f.base}"/><rect x="62" y="35" width="18" height="${2 + 9 * lid}" rx="2" fill="${f.base}"/>
  <path d="M22 ${37 + 9 * lid}h14M64 ${37 + 9 * lid}h14" stroke="${f.dark}" stroke-width="2.600" stroke-linecap="round"/></svg>`;
}

/** Cosmetics as small pictures; --c is the wool colour, --c2 the second yarn. */
const W = 'fill="var(--c)"', L = 'fill="var(--c2)"';
export const WEAR: Record<string, string> = {
  none: S(line('M13 13l22 22M24 6a18 18 0 1 0 0 36 18 18 0 0 0 0-36z', 5)),
  bobble: S(`<path d="M8 33C8 18 14 11 24 11s16 7 16 22z" ${W}/><rect x="5" y="30" width="38" height="11" rx="5.500" ${L}/><circle cx="24" cy="9" r="7" ${L}/>`),
  headband: S(`<path d="M5 19c12-6 26-6 38 0v13c-12-6-26-6-38 0z" ${W}/><path d="M5 23.500c12-6 26-6 38 0v4c-12-6-26-6-38 0z" ${L}/>`),
  earmuffs: S(`<path d="M10 28C8 6 40 6 38 28" fill="none" stroke="var(--c2)" stroke-width="5"/><circle cx="10" cy="30" r="9" ${W}/><circle cx="38" cy="30" r="9" ${W}/>`),
  goggles: S(`<path d="M2 20h44v8H2z" ${L}/><rect x="7" y="12" width="34" height="24" rx="10" ${W}/><rect x="11.500" y="16" width="25" height="16" rx="7" fill="#ffb347"/><path d="M15 27l8-9h5l-9 10z" fill="#fff" opacity=".6"/>`),
  ushanka: S(`<path d="M10 24C10 12 16 7 24 7s14 5 14 17z" ${W}/><path d="M6 21c0-3 2-5 5-5h26c3 0 5 2 5 5v5H34v13c-5 3-8-1-8-5V26h-4v8c0 4-3 8-8 5V26H6z" ${L}/>`),
  yuzu: S('<circle cx="24" cy="28" r="15" fill="#ffc21f"/><path d="M24 14c0-5 3-8 8-9-1 5-3 8-8 9z" fill="#4f9a3a"/><circle cx="19" cy="23" r="3.500" fill="#fff" opacity=".55"/>'),
  short: S(`<path d="M7 14c8 7 26 7 34 0v11c-8 7-26 7-34 0z" ${W}/><path d="M28 26h10v14H28z" ${W}/><path d="M28 34h10v4H28z" ${L}/>`),
  long: S(`<path d="M7 7c8 7 26 7 34 0v10c-8 7-26 7-34 0z" ${W}/><path d="M27 18h11l3 26H29z" ${W}/><path d="M28 30h11.500l.6 5H28.600z" ${L}/><path d="M28.900 39h11.600l.5 5H29z" ${L}/>`),
  chunky: S(`<path d="M5 13c9 9 29 9 38 0 3 7 2 13-2 17-9 7-25 7-34 0-4-4-5-10-2-17z" ${W}/><path d="M11 20l4 12M19 23l2 13M29 23l-2 13M37 20l-4 12" stroke="var(--c2)" stroke-width="3" stroke-linecap="round" opacity=".8"/>`),
};

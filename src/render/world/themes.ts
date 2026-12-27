// Light, colours and mood per track.
import * as THREE from 'three';
import type { GroundLook } from './ground';
import type { Look } from '../look';

export interface Theme {
  sky: string; skyTint: [number, number, number];
  /** heading and height of the sun in degrees (heading like yaw: 0 = +Z, 90 = +X) */
  sunYaw: number; sunEl: number; sunColor: number; sunPower: number; ambient: number;
  fogColor: number; fogTop: number; fogSun: number; fogDensity: number; fogFalloff: number; fogBase: number;
  ground: GroundLook; look: Partial<Look>; night: number;
  far: { id: string; base: number };
  snowTint: [number, number, number];
  /** the evening light that slowly takes over on the last part of the descent */
  dusk?: { sunColor: number; skyTint: [number, number, number]; fogColor: number; fogTop: number; fogSun: number };
}
export const THEMES: Record<string, Theme> = {
  peak: {
    sky: 'peak', skyTint: [0.80, 0.92, 1.12], sunYaw: 58, sunEl: 24, sunColor: 0xffe8cc, sunPower: 4.6, ambient: 0.92,
    fogColor: 0xa9c0dc, fogTop: 0x86a9d6, fogSun: 0xffb877, fogDensity: 0.00052, fogFalloff: 0.0036, fogBase: 60,
    ground: { snow: 0xeff4fb, snowShade: 0xb9cbe6, rock: 0xb4aaa4, iceDeep: 0x0a4f86, iceLight: 0x7fd0ee, sparkle: 1.3, sss: 0.10 },
    look: { exposure: 1.5, bloom: 0.45, vignette: 0.16 }, night: 0.3, far: { id: 'peak', base: -260 }, snowTint: [0.82, 0.88, 0.95],
    dusk: { sunColor: 0xffb27a, skyTint: [1.12, 0.80, 0.92], fogColor: 0xc3a6c0, fogTop: 0x8a86c2, fogSun: 0xff8a45 },
  },
};
export const theme = (id: string): Theme => THEMES[id] ?? THEMES.peak;
export const sunVector = (t: Theme): THREE.Vector3 => { const y = t.sunYaw * Math.PI / 180, e = t.sunEl * Math.PI / 180; return new THREE.Vector3(Math.sin(y) * Math.cos(e), Math.sin(e), Math.cos(y) * Math.cos(e)); };

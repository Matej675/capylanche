// Colour and mood of a scene. One preset per track and for the menus.
export interface Look {
  exposure: number;
  bloom: number;              // strength
  bloomThreshold: number;
  vignette: number;
  saturation: number;
  contrast: number;
  /** -1 cool .. 1 warm */
  warmth: number;
  /** tints for dark and bright areas, 1 = neutral */
  shadows: [number, number, number];
  highlights: [number, number, number];
  /** 0..1 radial blur (speed) */
  radial: number;
  /** 0..1 white-out (avalanche, rescue fade) */
  flash: number;
  /** 0..1 darkness (transitions) */
  fade: number;
  /** red/dark edge pulse when hit 0..1 */
  chroma: number;
}
export const defaultLook = (): Look => ({
  exposure: 1, bloom: 0.55, bloomThreshold: 1.1, vignette: 0.32, saturation: 1.1, contrast: 1.04, warmth: 0,
  shadows: [0.97, 1.0, 1.06], highlights: [1.03, 1.0, 0.97], radial: 0, flash: 0, fade: 0, chroma: 0,
});

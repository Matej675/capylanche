// Loads the effect textures. All particles share ONE texture array (one layer = one flipbook or sprite sheet), so every
// smoke puff, flame, spark and snow grain can be drawn in a single call.
import * as THREE from 'three';

/** Layers of the array. All are 4x4 flipbooks of 256 px except SPRITES, which holds 8x8 small still pictures. */
export const LAYER = { FIRE_A: 0, FIRE_B: 1, SMOKE: 2, SNOW: 3, BILLOW: 4, SPRITES: 5, FLAME: 6 } as const;
const SIZE = 1024, COUNT = 7, MV = 256;

/** Cells of the sprite layer. */
export const CELL = {
  glow: 0, spark: 1, flare: 2, ring: 3, grains: 4, chips: 8, grit: 12, drops: 16, crown: 18, flake: 19, arc: 20,
  confetti: 24, muzzle: 26, streak: 28, clump: 30, line: 36,
} as const;

export interface FxAssets {
  atlas: THREE.DataArrayTexture;
  motion: THREE.DataArrayTexture;
  /** R soot, G height, BA normal of the crater and scorch marks. */
  decal: THREE.DataTexture;
  /** bytes on the GPU, mip maps included */
  bytes: number;
  dispose(): void;
}

async function pixels(url: string): Promise<ImageData> {
  const res = await fetch(url); if (!res.ok) throw new Error(`fx texture ${url}: ${res.status}`);
  const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(bmp, 0, 0); bmp.close();
  const d = g.getImageData(0, 0, c.width, c.height); c.width = c.height = 0;
  return d;
}

/** Colour and opacity come from two opaque pictures: browsers may damage colour below transparent pixels. */
function merge(rgb: ImageData, a: ImageData): Uint8Array<ArrayBuffer> {
  const s = new Uint32Array(rgb.data.buffer), t = new Uint32Array(a.data.buffer), o = new Uint32Array(s.length);
  for (let i = 0; i < s.length; i++) o[i] = (s[i] & 0xffffff) | ((t[i] & 0xff) << 24);
  return new Uint8Array(o.buffer);
}

function setup(t: THREE.Texture, mips: boolean): void {
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.generateMipmaps = mips; t.unpackAlignment = 4; t.needsUpdate = true;
}

/** base = folder that contains textures/fx, normally import.meta.env.BASE_URL */
export async function loadFx(base: string): Promise<FxAssets> {
  const dir = `${base}textures/fx/`;
  const [rgb, a, mv, dc, da] = await Promise.all(['fx_rgb.webp', 'fx_a.webp', 'fx_mv.webp', 'decal_rgb.webp', 'decal_a.webp'].map(f => pixels(dir + f)));
  if (rgb.width !== SIZE || rgb.height !== SIZE * COUNT) throw new Error('fx atlas has the wrong size');
  const atlas = new THREE.DataArrayTexture(merge(rgb, a), SIZE, SIZE, COUNT); setup(atlas, true);
  const motion = new THREE.DataArrayTexture(new Uint8Array(mv.data.buffer as ArrayBuffer), MV, MV, COUNT); setup(motion, false);
  const decal = new THREE.DataTexture(merge(dc, da), dc.width, dc.height); setup(decal, true); decal.anisotropy = 4;
  const bytes = Math.round((SIZE * SIZE * COUNT * 4 + dc.width * dc.height * 4) * 4 / 3 + MV * MV * COUNT * 4);
  return { atlas, motion, decal, bytes, dispose(): void { atlas.dispose(); motion.dispose(); decal.dispose(); } };
}

// One place that loads textures. Prefers GPU-compressed KTX2 files when the build made them, falls back to WebP.
import * as THREE from 'three';

let aniso = 4;
export const setAnisotropy = (a: number): void => { aniso = a; };
export async function loadTexture(url: string, srgb: boolean): Promise<THREE.Texture> {
  const t = await new THREE.TextureLoader().loadAsync(url);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}

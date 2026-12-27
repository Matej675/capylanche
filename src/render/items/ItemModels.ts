import { nearFade } from '../nearFade';
import * as THREE from 'three';
import { loadGltf } from './gltfCache';
import { createHotWater, tickHotWater } from './hotWater';
import { createCrateMaterial, tickCrates } from './iceCrate';

/** Everything that can be placed in the world. `rocket` and `hook` are the flying projectiles. */
export type ItemModelId = 'rpg' | 'rocket' | 'grenade' | 'boosters' | 'harpoon' | 'hook' | 'yuzu' | 'mate' | 'horn' | 'hotspring' | 'crate';

/** Where each model lives: file, mesh groups shown, groups that can be hidden (loaded projectile). */
const SOURCE: Record<Exclude<ItemModelId, 'crate'>, { file: string; groups: string[] }> = {
  rpg: { file: 'rpg', groups: ['body', 'loaded'] }, rocket: { file: 'rpg', groups: ['rocket'] },
  grenade: { file: 'grenade', groups: ['body'] }, boosters: { file: 'boosters', groups: ['body'] },
  harpoon: { file: 'harpoon', groups: ['body', 'loaded'] }, hook: { file: 'harpoon', groups: ['hook'] },
  yuzu: { file: 'yuzu', groups: ['body'] }, mate: { file: 'mate', groups: ['body'] }, horn: { file: 'horn', groups: ['body'] }, hotspring: { file: 'hotspring', groups: ['body'] },
};

export interface ItemAssets { dispose(): void }
interface Proto { root: THREE.Group; lod1: THREE.Group }
const protos = new Map<ItemModelId, Proto>();
let crate: { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial; tex: THREE.Texture } | null = null;
/** Red lamp on the grenade. Shared: all grenades blink together unless the game clones it. */
const led = new THREE.MeshStandardMaterial({ color: 0x3a0202, emissive: 0xff1408, emissiveIntensity: 0, roughness: 0.25 });
export const CRATE_SIZE = 1.3;

/** Loads all item models once. `base` is `import.meta.env.BASE_URL`. */
export async function loadItems(base: string, onProgress?: (done: number, total: number) => void): Promise<ItemAssets> {
  const files = [...new Set(Object.values(SOURCE).map(s => s.file))]; let done = 0; const total = files.length + 1;
  const tick = <T,>(v: T): T => { onProgress?.(++done, total); return v; };
  const spring = createHotWater(base, { radius: 1.38, depth: 0.55, deep: 0x02685f, shallow: 0x4fe0c0, foam: 0.6, scale: 1.7, ragged: 0.22 });
  const [crateG, ...gs] = await Promise.all([loadGltf(`${base}models/items/crate.glb`).then(tick), ...files.map(f => loadGltf(`${base}models/items/${f}.glb`).then(tick))]);
  const byFile = new Map(files.map((f, i) => [f, gs[i].scene]));
  const mats = new Set<THREE.Material>([led, spring]), geos = new Set<THREE.BufferGeometry>();
  for (const id of Object.keys(SOURCE) as (keyof typeof SOURCE)[]) {
    const { file, groups } = SOURCE[id], scene = byFile.get(file)!; scene.updateMatrixWorld(true);
    const root = new THREE.Group(), lod1 = new THREE.Group(); root.name = lod1.name = id;
    let mat: THREE.MeshStandardMaterial | null = null;
    scene.traverse(o => { if (!mat && (o as THREE.Mesh).isMesh && /_LOD0$/.test(o.name)) mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; });
    scene.traverse(o => {
      const src = o as THREE.Mesh;
      if (!src.isMesh) {
        // named points (muzzle, nozzle, grip...) for effects and hands
        if (o !== scene && !o.children.length && id !== 'rocket' && id !== 'hook') for (const g of [root, lod1]) { const e = new THREE.Object3D(); e.name = o.name; o.getWorldPosition(e.position); g.add(e); }
        return;
      }
      const k = /^(.*)_LOD([01])$/.exec(o.name), special = o.name === 'water' ? spring : o.name === 'led' ? led : null;
      if (!special && !(k && groups.includes(k[1]))) return;
      const m = new THREE.Mesh(src.geometry, special ?? mat ?? src.material); m.name = k ? k[1] : o.name; o.getWorldPosition(m.position); m.castShadow = o.name !== 'water'; m.receiveShadow = true;
      geos.add(src.geometry); mats.add(m.material as THREE.Material);
      if (special) { root.add(m); lod1.add(m.clone()); } else (k![2] === '0' ? root : lod1).add(m);
    });
    nearFade(root); nearFade(lod1); protos.set(id, { root, lod1 });
  }
  let geo: THREE.BufferGeometry | null = null; crateG.scene.traverse(o => { if (!geo && (o as THREE.Mesh).isMesh) geo = (o as THREE.Mesh).geometry; });
  const tex = await new THREE.TextureLoader().loadAsync(`${base}textures/sleds/ice_crate.png`); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 4; tex.colorSpace = THREE.NoColorSpace;
  crate = { geo: geo!, mat: createCrateMaterial(tex, CRATE_SIZE / 2), tex };
  return {
    dispose() {
      geos.forEach(g => g.dispose()); mats.forEach(m => { for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose(); m.dispose(); });
      crate?.geo.dispose(); crate?.mat.dispose(); crate?.tex.dispose(); crate = null; protos.clear();
    },
  };
}

/**
 * A new object sharing geometry and materials with all others of its kind. Children keep their names, so the game can do
 * `obj.getObjectByName('loaded')!.visible = false` after firing the rpg or harpoon, or read `muzzle`, `exhaust`, `nozzle`.
 */
export function makeItem(id: ItemModelId, lod: 0 | 1 = 0): THREE.Object3D {
  if (id === 'crate') return createCrateMesh(1);
  const p = protos.get(id); if (!p) throw new Error(`loadItems() has not finished (${id})`);
  return (lod ? p.lod1 : p.root).clone(true);
}

/** Many floating crates in one draw call. Set matrices with `setMatrixAt`; origin is the centre of the block. */
export function createCrateMesh(count: number): THREE.InstancedMesh {
  if (!crate) throw new Error('loadItems() has not finished (crate)');
  // instanced attributes live on the geometry, so each mesh gets a shallow copy that shares the vertex buffers
  const g = new THREE.BufferGeometry(); g.index = crate.geo.index; for (const [k, a] of Object.entries(crate.geo.attributes)) g.setAttribute(k, a);
  const ph = new Float32Array(count); for (let i = 0; i < count; i++) ph[i] = (i * 0.618034) % 1;
  g.setAttribute('aPhase', new THREE.InstancedBufferAttribute(ph, 1)); g.boundingSphere = crate.geo.boundingSphere; g.boundingBox = crate.geo.boundingBox;
  const m = new THREE.InstancedMesh(g, crate.mat, count); m.name = 'crates'; m.castShadow = true; m.receiveShadow = false;
  const I = new THREE.Matrix4(); for (let i = 0; i < count; i++) m.setMatrixAt(i, I);
  return m;
}

/** Call once per frame with the game time in seconds: water, crate glow, grenade lamp. */
export function updateItemMaterials(time: number): void {
  tickHotWater(time); tickCrates(time);
  led.emissiveIntensity = (time * 4) % 1 < 0.45 ? 7 : 0.15;
}
/** Lets the game drive the blink itself, e.g. faster just before the bang. 0 = off, 1 = lit. */
export function setGrenadeLamp(on: number): void { led.emissiveIntensity = 0.15 + on * 6.85; }

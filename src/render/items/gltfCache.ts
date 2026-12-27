import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

// The booster model is used by the sleds and by the item set: load every file once.
const cache = new Map<string, Promise<GLTF>>();
let shared: GLTFLoader | null = null;
export function setItemLoader(l: GLTFLoader): void { shared = l; }
export function loadGltf(url: string): Promise<GLTF> {
  let p = cache.get(url);
  if (!p) { p = (shared ??= new GLTFLoader()).loadAsync(url); cache.set(url, p); p.catch(() => cache.delete(url)); }
  return p;
}

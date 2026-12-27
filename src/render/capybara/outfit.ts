import * as THREE from 'three';
import type { CapyId, Outfit } from '../../shared/roster';
import type { CapybaraAssets } from './assets';
import type { FurUniforms } from './furMaterial';
import type { Rig } from './rig';
import type { DriverPose } from './types';

/** Hat and scarf (placeholder until the cosmetics land; the interface stays). */
export class OutfitView {
  hatHeight = 0; earScale = 1; earFold = 1; earTilt = 0;
  constructor(_a: CapybaraAssets, _r: Rig, _p: THREE.Object3D, _f: FurUniforms) {}
  setCapy(_id: CapyId, _lod: 0 | 1): void {}
  set(_o: Outfit): void {}
  setShells(_n: number): void {}
  setSnow(_k: number): void {}
  update(_dt: number, _t: number, _p: DriverPose, _acc: THREE.Vector3, _vel: THREE.Vector3, _scale: number, _inner: THREE.Object3D): void {}
  dispose(): void {}
}

// The 3D scenes behind the menus. The main loop renders the active one through the shared pipeline:
//
//   const host: StageHost = { set(s) { stage = s; } };
//   every frame: if (stage) { stage.update(dt, time); pipeline.render(stage.scene, stage.camera, stage.look, time); }
//
// The pipeline keeps camera.aspect up to date. A stage is owned by the UI: the host never disposes it.
import type * as THREE from 'three';
import type { Look } from '../render/look';

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update(dt: number, time: number): void;
  look?: Partial<Look>;
  dispose(): void;
}

export interface StageHost { set(stage: Stage | null): void }

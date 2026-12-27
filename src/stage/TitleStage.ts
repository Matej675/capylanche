import * as THREE from 'three';
import type { TitleStageApi } from './Stages';
export async function createTitleStage(onProgress: (p: number) => void): Promise<TitleStageApi> {
  onProgress(1);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, 1.6, 0.1, 500);
  scene.background = new THREE.Color(0.1, 0.18, 0.35);
  return { scene, camera, look: {}, update() {}, view() {}, nod() {}, dispose() {} };
}

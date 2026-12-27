import * as THREE from 'three';
import type { WardrobeStageApi } from './Stages';
export async function createWardrobeStage(onProgress: (p: number) => void): Promise<WardrobeStageApi> {
  onProgress(1);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, 1.6, 0.1, 500);
  scene.background = new THREE.Color(0.12, 0.2, 0.36);
  return { scene, camera, look: {}, update() {}, choose() {}, view() {}, react() {}, dispose() {} };
}

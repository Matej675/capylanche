// Everything you see of a mountain except racers and effects.
import * as THREE from 'three';
import { Track, type TrackDef } from '../../sim/track';
import { fogUniforms } from '../fog';
import { Sky, buildEnvironment, loadSky, type SkyAssets } from '../Sky';
import { Sun, installCascades } from '../shadows';
import { loadTexture } from '../textures';
import { farMountains, loadFar, type FarAssets } from './far';
import { groundMaterial, loadGroundTextures, type GroundMaterial, type GroundTextures } from './ground';
import { roadMeshes, terrainMeshes } from './meshes';
import { Terrain } from './terrain';
import { sunVector, theme, type Theme } from './themes';

let groundTx: Promise<GroundTextures> | null = null;
const fars = new Map<string, Promise<FarAssets>>();
const skies = new Map<string, Promise<SkyAssets>>(); const envs = new Map<string, THREE.Texture>();

export interface WorldOptions { base: string; level: 0 | 1 | 2; renderer: THREE.WebGLRenderer }

export class World {
  readonly scene = new THREE.Scene();
  readonly sun: Sun; readonly theme: Theme; readonly terrain: Terrain; readonly sky: Sky;
  private readonly mats: GroundMaterial[] = [];
  private constructor(readonly track: Track, readonly def: TrackDef, tx: GroundTextures, sky: SkyAssets, farA: FarAssets, readonly opt: WorldOptions) {
    const th = this.theme = theme(def.id), dir = sunVector(th), col = new THREE.Color(th.sunColor), s = this.scene;
    installCascades();
    this.sun = new Sun(); this.sun.set(dir, th.sunColor, th.sunPower); this.sun.addTo(s);
    this.sky = new Sky(sky, th.sunYaw * Math.PI / 180, col, new THREE.Color(...th.skyTint)); s.add(this.sky.mesh);
    let env = envs.get(th.sky); if (!env) { env = buildEnvironment(opt.renderer, sky.env); envs.set(th.sky, env); }
    s.environment = env; s.environmentIntensity = th.ambient; s.environmentRotation.set(0, this.sky.rotation, 0);
    s.fog = new THREE.FogExp2(th.fogColor, 0.00006);
    fogUniforms.uFogSun.value.copy(dir); fogUniforms.uFogSunColor.value.set(th.fogSun); fogUniforms.uFogTop.value.set(th.fogTop); fogUniforms.uFogParams.value.set(th.fogDensity, th.fogFalloff, th.fogBase, 0.94);
    this.terrain = new Terrain(track, def.seed);
    const lvl = opt.level, mk = (road: boolean, d: 0 | 1 | 2): GroundMaterial => { const m = groundMaterial(tx, th.ground, this.sun.dir, col, road, d); this.mats.push(m); return m; };
    const road = mk(true, lvl), land = mk(false, lvl);
    for (const r of track.routes) if (this.terrain.open(r)) for (const m of roadMeshes(track, this.terrain, r, road)) { m.castShadow = true; s.add(m); }
    for (const m of terrainMeshes(this.terrain, land, () => false)) { m.castShadow = true; s.add(m); }
    s.add(farMountains(this.terrain, farA, tx, th.far.base, th.ground.snow, th.ground.rock));
  }
  static async load(def: TrackDef, opt: WorldOptions): Promise<World> {
    const th = theme(def.id); groundTx ??= loadGroundTextures(opt.base, 8, loadTexture);
    let sk = skies.get(th.sky); if (!sk) { sk = loadSky(opt.base, th.sky, loadTexture); skies.set(th.sky, sk); }
    let fa = fars.get(th.far.id); if (!fa) { fa = loadFar(opt.base, th.far.id, loadTexture); fars.set(th.far.id, fa); }
    const [tx, sky, farA] = await Promise.all([groundTx, sk, fa]);
    return new World(new Track(def), def, tx, sky, farA, opt);
  }
  update(time: number, focus: THREE.Vector3, forward: THREE.Vector3): void {
    for (const m of this.mats) m.ground.uTime.value = time;
    this.sun.update(focus, forward);
  }
  dispose(): void { this.sun.dispose(); this.sky.dispose(); this.scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && (m.name.startsWith('road') || m.name.startsWith('terrain') || m.name === 'far')) m.geometry.dispose(); }); for (const m of this.mats) m.dispose(); }
}

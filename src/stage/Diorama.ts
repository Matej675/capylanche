// A small piece of mountain for the menus, built from the same snow, sky, light and props as the race.
import * as THREE from 'three';
import { fbm, smoothstep } from '../sim/math';
import type { Look } from '../render/look';
import { fogUniforms, installFog } from '../render/fog';
import { Sky, buildEnvironment, loadSky } from '../render/Sky';
import { Sun, installCascades } from '../render/shadows';
import { loadTexture } from '../render/textures';
import { farMountains, loadFar } from '../render/world/far';
import { groundMaterial, loadGroundTextures, type GroundMaterial } from '../render/world/ground';
import { theme } from '../render/world/themes';
import { Effects } from '../render/fx/Effects';
import { propUniforms, type PropField, type PropItem, type PropLibrary } from '../render/props/PropLibrary';
import { getAssets, type Assets } from '../game/assets';
import type { Game } from '../game/Game';

const BASE = import.meta.env.BASE_URL;
export interface DioramaOptions { sky: string; sunYaw: number; sunEl: number; sun: number; power: number; ambient: number; night: number; fog: number; fogSun: number; density: number; look: Partial<Look>; /** Turn of the mountain range in degrees, and where it stands. */ range?: [number, number, number, number]; height: (x: number, z: number) => number }
/** Set once by the main program: the renderer that bakes the sky light. */
export const host: { game: Game | null } = { game: null };

export class Diorama {
  readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(34, 1.6, 0.1, 9000); readonly fx: Effects; readonly sun = new Sun(8, 130); readonly focus = new THREE.Vector3(); private readonly fwd = new THREE.Vector3();
  private readonly mats: GroundMaterial[] = []; private readonly sky: Sky; private field: PropField | null = null; private readonly env: THREE.Texture; private snow = 0;
  private constructor(readonly assets: Assets, readonly opt: DioramaOptions, sky: Awaited<ReturnType<typeof loadSky>>, tx: Awaited<ReturnType<typeof loadGroundTextures>>, far: Awaited<ReturnType<typeof loadFar>>) {
    const s = this.scene, th = theme('peak'), y = opt.sunYaw * Math.PI / 180, e = opt.sunEl * Math.PI / 180, dir = new THREE.Vector3(Math.sin(y) * Math.cos(e), Math.sin(e), Math.cos(y) * Math.cos(e)), col = new THREE.Color(opt.sun), level = host.game ? ({ low: 0, medium: 1, high: 2 } as const)[host.game.pipe.quality] : 2;
    installFog(); installCascades(); this.sun.set(dir, opt.sun, opt.power); this.sun.addTo(s); this.sky = new Sky(sky, y, col, new THREE.Color(1, 1, 1)); s.add(this.sky.mesh);
    this.env = buildEnvironment(host.game!.pipe.renderer, sky.env); s.environment = this.env; s.environmentRotation.set(0, this.sky.rotation, 0); s.environmentIntensity = opt.ambient; s.fog = new THREE.FogExp2(opt.fog, 0.00006);
    const land = groundMaterial(tx, th.ground, dir, col, false, level); this.mats.push(land);
    // fine mesh in the middle, coarse further out
    const height = (x: number, z: number): number => { const r = Math.hypot(x, z), f = smoothstep(16, 90, r); return opt.height(x, z) + (fbm(x * 0.05, z * 0.05, 3, 4) * 0.5 + fbm(x * 0.013, z * 0.013, 4, 9) * 13 * f) * smoothstep(4, 14, r) - f * r * 0.1; };
    this.height = height; const N = 120, pos: number[] = [], nor: number[] = [], w: number[] = [], idx: number[] = [], at = (i: number): number => { const u = i / N * 2 - 1; return u * (30 + 270 * u * u * Math.abs(u)); };
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const x = at(i), z = at(j), q = 0.12, nx = height(x - q, z) - height(x + q, z), nz = height(x, z - q) - height(x, z + q), l = Math.hypot(nx, 2 * q, nz); pos.push(x, height(x, z), z); nor.push(nx / l, 2 * q / l, nz / l); w.push(0, 0, 0.6, 0); }
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j; idx.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 4)); g.setIndex(idx); const m = new THREE.Mesh(g, land); m.receiveShadow = m.castShadow = true; m.name = 'land'; s.add(m);
    const range = farMountains({ minX: 420, maxX: -420, minZ: 420, maxZ: -420, height: (x, z) => height(Math.max(-299, Math.min(299, x)), Math.max(-299, Math.min(299, z))) }, far, tx, -330, th.ground.snow, th.ground.rock); if (opt.range) (range.userData.turn as (a: number, x: number, y: number, z: number) => void)(opt.range[0] * Math.PI / 180, opt.range[1], opt.range[2], opt.range[3]); s.add(range); (window as unknown as { FAR: unknown }).FAR = range;
    this.fx = new Effects(assets.fx, s, { quality: level, groundHeight: (x, z) => height(x, z) }); this.fx.setLight(dir, new THREE.Color(opt.sun).multiplyScalar(opt.power * 0.3), new THREE.Color(0.35, 0.42, 0.6));
  }
  readonly height: (x: number, z: number) => number;
  static async load(opt: DioramaOptions, onProgress: (p: number) => void): Promise<Diorama> {
    const [a, sky, tx, far] = await Promise.all([getAssets(p => onProgress(p * 0.8)), loadSky(BASE, opt.sky, loadTexture), loadGroundTextures(BASE, 8, loadTexture), loadFar(BASE, 'peak', loadTexture)]); onProgress(0.9); return new Diorama(a, opt, sky, tx, far);
  }
  props(items: PropItem[], lib: PropLibrary = this.assets.props): void { this.field = lib.createField(items.filter(i => lib.has(i.name)), { chunk: 60, shadow: true, shadowFar: true }); this.scene.add(this.field.object); }
  snowing(v: number): void { this.snow = v; }
  /** focus = where the light and shadows are sharp */
  update(dt: number, time: number): void {
    const o = this.opt, f = fogUniforms, c = this.camera; this.mats[0].ground.uTime.value = time; c.getWorldDirection(this.fwd);
    f.uFogSun.value.copy(this.sun.dir); f.uFogSunColor.value.set(o.fogSun); f.uFogTop.value.set(o.fog); f.uFogParams.value.set(o.density, 0.004, -20, 0.94); (this.scene.fog as THREE.FogExp2).color.set(o.fog);
    propUniforms.uNight.value = o.night; propUniforms.uSnow.value = 0.55; this.assets.props.updateWind(time, 0.35); this.field?.update(c.position, 2, c); this.sun.update(this.focus, this.fwd); this.fx.snowfall(this.snow, 0.7, 0.3); this.fx.update(dt, c);
  }
  dispose(): void { this.field?.dispose(); this.fx.dispose(); this.sun.dispose(); this.sky.dispose(); this.env.dispose(); this.scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && (m.name === 'land' || m.name === 'far')) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); this.scene.clear(); }
}

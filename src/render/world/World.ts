// Everything you see of a mountain except racers and effects.
import * as THREE from 'three';
import type { Race } from '../../sim/race';
import { Track, type Route, type TrackDef } from '../../sim/track';
import { fogUniforms } from '../fog';
import { Sky, buildEnvironment, loadSky, type SkyAssets } from '../Sky';
import { Sun, installCascades } from '../shadows';
import { loadTexture } from '../textures';
import { propUniforms, type PropField, type PropLibrary } from '../props/PropLibrary';
import { farMountains, loadFar, type FarAssets } from './far';
import { dress, type Dressing } from './dressing';
import { groundMaterial, loadGroundTextures, type GroundMaterial, type GroundTextures } from './ground';
import { gapMeshes, roadMeshes, terrainMeshes, type LandBlock } from './meshes';
import { Structures, type InsideInfo } from './structures';
import { Terrain, covered } from './terrain';
import { sunVector, theme, type Theme } from './themes';

let groundTx: Promise<GroundTextures> | null = null;
const fars = new Map<string, Promise<FarAssets>>();
const skies = new Map<string, Promise<SkyAssets>>(); const envs = new Map<string, THREE.Texture>();

export interface WorldOptions { base: string; level: 0 | 1 | 2; renderer: THREE.WebGLRenderer }

const TIP = 0xff5a1f;
/** Piste poles: one instanced mesh for the whole mountain. */
function poleMesh(poles: Dressing['poles']): THREE.InstancedMesh {
  const g = new THREE.CylinderGeometry(0.045, 0.055, 1.9, 6, 6); g.translate(0, 0.85, 0); const c = new Float32Array(g.getAttribute('position').count * 3), p = g.getAttribute('position'), k = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); k.set(y > 1.45 ? 0xffffff : y > 1.1 ? 0x222222 : 0xffffff); c.set([k.r, k.g, k.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), poles.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1.25, 1.1, 1.25), v = new THREE.Vector3(), e = new THREE.Euler(), L = new THREE.Color(TIP), R = new THREE.Color(0xff5a1f);
  poles.forEach((o, i) => { e.set(Math.sin(i * 12.9) * 0.07, 0, Math.sin(i * 7.7) * 0.07); m.setMatrixAt(i, M.compose(v.set(o.x, o.y - 0.15, o.z), q.setFromEuler(e), s)); m.setColorAt(i, o.right ? R : L); }); m.castShadow = true; m.computeBoundingSphere(); m.name = 'poles'; return m;
}

export class World {
  readonly scene = new THREE.Scene();
  readonly sun: Sun; readonly theme: Theme; readonly terrain: Terrain; readonly sky: Sky; readonly structures: Structures; readonly field: PropField; readonly dressing: Dressing;
  /** follows the camera inside tunnels, dark everywhere else */
  readonly lamp = new THREE.PointLight(0x6fd0ff, 0, 34, 1.4);
  private readonly mats: GroundMaterial[] = []; private readonly poles: THREE.InstancedMesh[] = []; private readonly roads: THREE.Mesh[] = []; private readonly land: LandBlock[]; private readonly inInfo: InsideInfo = { kind: null, amount: 0 };
  /** 0 outside .. 1 in a tunnel, smoothed */
  inside = 0; insideKind: 'cave' | 'mine' = 'cave'; private weather = 0;
  /** 0 day .. 1 sunset, rises on the last third of the mountain */
  dusk = 0;
  private constructor(readonly track: Track, readonly def: TrackDef, tx: GroundTextures, sky: SkyAssets, farA: FarAssets, readonly props: PropLibrary, readonly opt: WorldOptions) {
    const th = this.theme = theme(def.id), dir = sunVector(th), col = new THREE.Color(th.sunColor), s = this.scene;
    installCascades();
    this.sun = new Sun(); this.sun.set(dir, th.sunColor, th.sunPower); this.sun.addTo(s);
    this.sky = new Sky(sky, th.sunYaw * Math.PI / 180, col, new THREE.Color(...th.skyTint)); s.add(this.sky.mesh);
    let env = envs.get(th.sky); if (!env) { env = buildEnvironment(opt.renderer, sky.env); envs.set(th.sky, env); }
    s.environment = env; s.environmentRotation.set(0, this.sky.rotation, 0);
    s.fog = new THREE.FogExp2(th.fogColor, 0.00006);
    // shortcuts that open later are modelled open; ice walls plug them until then
    for (const r of track.routes) if (r.closed) { r.closed = false; track.openWalls(r); }
    this.terrain = new Terrain(track, def.seed); s.add(this.lamp); this.applyMood();
    const lvl = opt.level, mk = (road: boolean, inside: THREE.Vector4 | null = null): GroundMaterial => { const m = groundMaterial(tx, th.ground, this.sun.dir, col, road, lvl, inside); this.mats.push(m); return m; };
    const road = mk(true), land = mk(false), cave = new THREE.Vector4(0.10, 0.42, 0.72, 0.34), mine = new THREE.Vector4(0.012, 0.008, 0.005, 0.2);
    const caveWall = mk(false, cave), mineWall = mk(false, mine), caveRoad = mk(true, cave), mineRoad = mk(true, mine); caveWall.side = mineWall.side = THREE.DoubleSide;
    const add = (l: THREE.Mesh[]): void => { for (const m of l) { m.castShadow = true; if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); s.add(m); this.roads.push(m); } };
    for (const r of track.routes) {
      const c = covered(r), look = r.side?.look;
      if (!c) add(roadMeshes(track, this.terrain, r, road));
      else if (look !== 'cable') { add(roadMeshes(track, this.terrain, r, road, 0, c[0])); add(roadMeshes(track, this.terrain, r, road, c[1], r.length)); if (look !== 'bridge') add(roadMeshes(track, this.terrain, r, look === 'cave' ? caveRoad : mineRoad, c[0], c[1], 1.6)); }
      add(gapMeshes(r, track, road));
    }
    this.structures = new Structures(track, this.terrain, props, { land, cave: caveWall, mine: mineWall }); s.add(this.structures.group);
    this.land = terrainMeshes(this.terrain, land, this.structures.holeAt); for (const b of this.land) for (const m of [b.near, b.far]) if (m) { m.castShadow = true; s.add(m); }
    s.add(farMountains(this.terrain, farA, tx, th.far.base, th.ground.snow, th.ground.rock));
    this.dressing = dress(track, this.terrain, props, [0.72, 0.9, 1][lvl]);
    this.field = props.createField([...this.dressing.items, ...this.structures.items], { chunk: 44, shadow: true }); s.add(this.field.object);
    for (let i = 0; i < this.dressing.poles.length; i += 40) this.poles.push(poleMesh(this.dressing.poles.slice(i, i + 40))); s.add(...this.poles);
    propUniforms.uSnowTint.value.setRGB(...th.snowTint);
  }
  static async load(def: TrackDef, props: PropLibrary, opt: WorldOptions): Promise<World> {
    const th = theme(def.id); groundTx ??= loadGroundTextures(opt.base, 8, loadTexture);
    let sk = skies.get(th.sky); if (!sk) { sk = loadSky(opt.base, th.sky, loadTexture); skies.set(th.sky, sk); }
    let fa = fars.get(th.far.id); if (!fa) { fa = loadFar(opt.base, th.far.id, loadTexture); fars.set(th.far.id, fa); }
    const [tx, sky, farA] = await Promise.all([groundTx, sk, fa]);
    return new World(new Track(def), def, tx, sky, farA, props, opt);
  }
  /** Fog, light and sky for the weather of the moment and for tunnels. */
  private applyMood(): void {
    const th = this.theme, D = th.dusk, k = D ? this.dusk : 0, w = this.weather * (1 - 0.62 * k), i = this.inside, f = fogUniforms, mix = (c: THREE.Color, a: number, b: number): THREE.Color => c.set(a).lerp(_to.set(b), k);
    f.uFogSun.value.copy(this.sun.dir); mix(f.uFogSunColor.value as THREE.Color, th.fogSun, D?.fogSun ?? 0).multiplyScalar((1 - 0.75 * w) * (1 + 0.5 * k)); mix(f.uFogTop.value as THREE.Color, th.fogTop, D?.fogTop ?? 0).lerp(_grey.set(0x9fb0c6), w * 0.7);
    f.uFogParams.value.set(th.fogDensity * (1 + w * 3.4), th.fogFalloff * (1 - 0.5 * w), th.fogBase, 0.94);
    mix((this.scene.fog as THREE.FogExp2).color, th.fogColor, D?.fogColor ?? 0).lerp(_grey.set(0xb4c2d4), w * 0.7);
    mix(this.sun.near.color, th.sunColor, D?.sunColor ?? 0); const t = this.sky.material.uniforms.uTint.value as THREE.Color, T = D?.skyTint ?? th.skyTint; t.setRGB(...th.skyTint).lerp(_to.setRGB(...T), k);
    this.sky.cloud = w * 0.75; this.sun.near.intensity = th.sunPower * (1 - 0.42 * w) * (1 + 0.12 * k); this.scene.environmentIntensity = th.ambient * (1 - 0.72 * i) * (1 + 0.1 * w) * (1 - 0.2 * k);
    propUniforms.uSnow.value = 0.5 + 0.18 * w; propUniforms.uNight.value = th.night + 0.35 * w + i * 0.6 + 0.6 * k;
  }
  /** Follows a new simulation of the same mountain. */
  reset(): void { this.structures.reset(); this.weather = this.inside = this.dusk = 0; this.sun.refresh(); }
  /** focus = the watched sled; route/s = where it is */
  update(dt: number, time: number, camera: THREE.PerspectiveCamera, focus: THREE.Vector3, forward: THREE.Vector3, race: Race | null = null, route: Route | null = null, s = 0): void {
    for (const m of this.mats) m.ground.uTime.value = time;
    const r = route && this.track.routes[route.index] || null, q = r ? this.structures.inside(r, s, this.inInfo) : this.inInfo; if (!r) { q.kind = null; q.amount = 0; }
    if (q.kind) this.insideKind = q.kind; const k = dt > 0 ? 1 - Math.exp(-6 * dt) : 1; this.inside += (q.amount - this.inside) * k;
    const w = race ? race.mountain.weather : 0; this.weather += (w - this.weather) * (dt > 0 ? 1 - Math.exp(-0.8 * dt) : 1); 
    if (r) { const at = r.at(r.mainS, s), u = Math.min(1, Math.max(0, (at / this.track.finish - 0.76) / 0.18)); this.dusk += (u * u * (3 - 2 * u) - this.dusk) * (dt > 0 ? 1 - Math.exp(-1.2 * dt) : 1); }
    this.applyMood();
    const cave = this.insideKind === 'cave'; this.lamp.color.set(cave ? 0x58c4ff : 0xffa04a); this.lamp.intensity = this.inside * (cave ? 60 : 75) * (cave ? 1 : 0.9 + 0.1 * Math.sin(time * 13) * Math.sin(time * 7.3)); this.lamp.position.copy(focus).addScaledVector(forward, 5); this.lamp.position.y += 3.4;
    // detail by distance
    const cp = camera.position; for (const b of this.land) if (b.near && b.far) { const dx = Math.max(b.x0 - cp.x, 0, cp.x - b.x1), dz = Math.max(b.z0 - cp.z, 0, cp.z - b.z1), n = dx * dx + dz * dz < 190 * 190; b.near.visible = n; b.far.visible = !n; }
    for (const m of this.roads) { const b = m.geometry.boundingSphere!; m.visible = Math.hypot(b.center.x - cp.x, b.center.z - cp.z) - b.radius < 760; }
    for (const p of this.poles) { const b = p.boundingSphere!; p.visible = Math.hypot(b.center.x - cp.x, b.center.z - cp.z) - b.radius < 330; }
    this.structures.update(dt, time, race); this.sun.update(focus, forward);
    this.props.updateWind(time, 0.45 + 0.4 * w); this.field.update(camera.position, this.opt.level, camera);
  }
  dispose(): void { this.field.dispose(); this.structures.dispose(); for (const p of this.poles) { p.geometry.dispose(); (p.material as THREE.Material).dispose(); p.dispose(); } this.sun.dispose(); this.sky.dispose(); this.scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && (m.name.startsWith('road') || m.name.startsWith('terrain'))) m.geometry.dispose(); if (m.name === 'far') { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); for (const m of this.mats) m.dispose(); this.scene.clear(); }
}
const _grey = new THREE.Color(), _to = new THREE.Color();

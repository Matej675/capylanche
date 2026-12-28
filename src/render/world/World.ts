// Everything you see of a mountain except racers and effects.
import * as THREE from 'three';
import { nearFade } from '../nearFade';
import type { Race } from '../../sim/race';
import { Track, type Route, type TrackDef } from '../../sim/track';
import { fogUniforms } from '../fog';
import { Sky, buildEnvironment, loadSky, type SkyAssets } from '../Sky';
import { Sun, installCascades, shadeOnly } from '../shadows';
import { loadTexture } from '../textures';
import { propUniforms, type PropField, type PropLibrary } from '../props/PropLibrary';
import { farMountains, loadFar, type FarAssets } from './far';
import { dress, type Dressing } from './dressing';
import { groundMaterial, loadGroundTextures, type GroundMaterial, type GroundTextures } from './ground';
import { gapMeshes, roadMeshes, terrainMeshes, type LandBlock, bakeGlows, ceilingAt } from './meshes';
import { Structures, type InsideInfo } from './structures';
import { rampPaint } from './rampPaint';
import { snowDrifts } from './drifts';
import { kickerBlocks } from './kicker';
import { nets } from './nets';
import { Terrain, covered } from './terrain';
import { sunVector, theme, type Theme } from './themes';

let groundTx: Promise<GroundTextures> | null = null;
const fars = new Map<string, Promise<FarAssets>>();
const skies = new Map<string, Promise<SkyAssets>>(); const envs = new Map<string, THREE.Texture>();

export interface WorldOptions { base: string; level: 0 | 1 | 2; renderer: THREE.WebGLRenderer }

const TIP = 0xff5a1f;
/** Piste poles: one instanced mesh for the whole mountain. */
function poleMesh(poles: Dressing['poles']): THREE.InstancedMesh {
  // one profile turned round: snow heaped at the foot, orange pole with a dark and a reflecting band, a cap of snow
  const V = (x: number, y: number): THREE.Vector2 => new THREE.Vector2(x, y), O = 0xf2551c, W = 0xf4f8ff, K = 0x20242c, B = 0xfff6dc;
  const prof: [number, number, number][] = [[0.52, -0.12, W], [0.36, 0.10, W], [0.20, 0.24, W], [0.075, 0.30, W], [0.062, 0.30, O], [0.060, 1.02, O], [0.061, 1.02, K], [0.060, 1.16, K], [0.064, 1.16, B], [0.064, 1.36, B], [0.059, 1.36, O], [0.057, 1.80, O], [0.088, 1.80, W], [0.082, 1.87, W], [0.0, 1.93, W]];
  const g = new THREE.LatheGeometry(prof.map(([x, y]) => V(x, y)), 6), n = g.getAttribute('position').count, c = new Float32Array(n * 3), k = new THREE.Color();
  for (let i = 0; i < n; i++) { k.set(prof[i % prof.length][2]); c.set([k.r, k.g, k.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), poles.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1.15, 1.1, 1.15), v = new THREE.Vector3(), e = new THREE.Euler();
  poles.forEach((o, i) => { e.set(Math.sin(i * 12.9) * 0.07, 0, Math.sin(i * 7.7) * 0.07); m.setMatrixAt(i, M.compose(v.set(o.x, o.y, o.z), q.setFromEuler(e), s)); }); m.computeBoundingSphere(); m.name = 'poles'; nearFade(m, 1.75);
  // the shadow comes from a plain post
  const post = shadeOnly(new THREE.InstancedMesh(POST, POST_MAT, poles.length), true, false); post.instanceMatrix = m.instanceMatrix; post.boundingSphere = m.boundingSphere; post.name = 'poles'; m.add(post); return m;
}
const POST = new THREE.CylinderGeometry(0.07, 0.07, 1.95, 4, 1, true).translate(0, 0.95, 0), POST_MAT = new THREE.MeshBasicMaterial();

export class World {
  readonly scene = new THREE.Scene();
  readonly sun: Sun; readonly theme: Theme; readonly terrain: Terrain; readonly sky: Sky; readonly structures: Structures; readonly field: PropField; readonly dressing: Dressing;
  /** follows the camera inside tunnels, dark everywhere else */
  readonly lamp = new THREE.PointLight(0x6fd0ff, 0, 34, 1.4);
  private readonly mats: GroundMaterial[] = []; private readonly poles: THREE.InstancedMesh[] = []; private readonly roads: THREE.Mesh[] = []; private readonly land: LandBlock[]; private readonly inInfo: InsideInfo = { kind: null, amount: 0 };
  /** 0 outside .. 1 in a tunnel, smoothed */
  inside = 0; insideKind: 'cave' | 'mine' = 'cave'; private weather = 0;
  private readonly paint: THREE.Mesh[]; private readonly kicks: THREE.Mesh[]; private readonly nets: THREE.Group;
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
    const road = mk(true), land = mk(false), cave = new THREE.Vector4(0.008, 0.075, 0.19, 0.15), caveF = new THREE.Vector4(0.03, 0.17, 0.34, 0.30), mine = new THREE.Vector4(0.006, 0.007, 0.011, 0.15);
    const caveWall = mk(false, cave), mineWall = mk(false, mine), caveRoad = mk(true, caveF), mineRoad = mk(true, mine); caveWall.side = mineWall.side = THREE.DoubleSide;
    const add = (l: THREE.Mesh[]): void => { for (const m of l) { if (m.userData.shade) shadeOnly(m, true, true); else if (!m.userData.coarse) m.castShadow = true; if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); s.add(m); this.roads.push(m); } };
    // the shoulder of the main road must not stick through the ceiling of a tunnel next to it
    const tunnels = track.routes.map(r => ({ r, c: covered(r) })).filter(t => t.c && (t.r.side?.look === 'cave' || t.r.side?.look === 'mine')), at = { s: 0, d: 0 };
    const cut = (x: number, y: number, z: number): boolean => { for (const { r, c } of tunnels) { const dx = x - r.at(r.x, (c![0] + c![1]) / 2), dz = z - r.at(r.z, (c![0] + c![1]) / 2); if (dx * dx + dz * dz > 260 * 260) continue; at.s = (c![0] + c![1]) / 2; track.project(r, x, z, at, 1e4); if (at.s < c![0] - 1 || at.s > c![1] + 1 || Math.abs(at.d) > r.at(r.hw, at.s) + 3.4) continue; const h = y - r.at(r.y, at.s); if (h > -0.5 && h < ceilingAt(r, at.s, at.d, c![0], c![1], r.side!.look === 'cave') + 0.4) return true; } return false; };
    for (const r of track.routes) {
      const c = covered(r), look = r.side?.look;
      if (!c) add(roadMeshes(track, this.terrain, r, road, 0, r.length, undefined, r === track.main ? cut : undefined));
      else if (look !== 'cable') { add(roadMeshes(track, this.terrain, r, road, 0, c[0])); add(roadMeshes(track, this.terrain, r, road, c[1], r.length)); if (look !== 'bridge') add(roadMeshes(track, this.terrain, r, look === 'cave' ? caveRoad : mineRoad, c[0], c[1], 1.6)); }
      add(gapMeshes(r, track, road, this.terrain));
    }
    this.structures = new Structures(track, this.terrain, props, { land, cave: caveWall, mine: mineWall }); s.add(this.structures.group); for (const m of this.roads) if (m.material === caveRoad || m.material === mineRoad) bakeGlows(m.geometry, this.structures.glows);
    this.land = terrainMeshes(this.terrain, land, this.structures.holeAt); for (const b of this.land) { for (const m of [b.near, b.far]) if (m) s.add(m); if (b.near) b.near.castShadow = true; if (b.far) { const q = shadeOnly(new THREE.Mesh(b.far.geometry, POST_MAT), false, true); q.position.y = -1.2; q.updateMatrixWorld(); q.matrixWorldAutoUpdate = false; q.name = 'terrainShade'; s.add(q); } }
    s.add(farMountains(this.terrain, farA, tx, th.far.base, th.ground.snow, th.ground.rock));
    this.paint = rampPaint(track); if (this.paint.length) s.add(...this.paint); this.kicks = kickerBlocks(track); if (this.kicks.length) s.add(...this.kicks);
    this.nets = nets(track, this.terrain); s.add(this.nets);
    this.dressing = dress(track, this.terrain, props, [0.72, 0.9, 1][lvl], this.structures.keep);
    { const heaps = snowDrifts(this.dressing.stones); if (heaps.length) { s.add(...heaps); this.kicks.push(...heaps); } }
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
    const th = this.theme, D = th.dusk, k = D ? this.dusk : 0, w = this.weather * (1 - 0.78 * k), i = this.inside, f = fogUniforms, mix = (c: THREE.Color, a: number, b: number): THREE.Color => c.set(a).lerp(_to.set(b), k);
    f.uFogSun.value.copy(this.sun.dir); mix(f.uFogSunColor.value as THREE.Color, th.fogSun, D?.fogSun ?? 0).multiplyScalar((1 - 0.75 * w) * (1 + 0.5 * k)); mix(f.uFogTop.value as THREE.Color, th.fogTop, D?.fogTop ?? 0).lerp(_grey.set(0x9fb0c6), w * 0.7);
    f.uFogParams.value.set(th.fogDensity * (1 + w * 3.4), th.fogFalloff * (1 - 0.5 * w), th.fogBase, 0.94);
    mix((this.scene.fog as THREE.FogExp2).color, th.fogColor, D?.fogColor ?? 0).lerp(_grey.set(0xb4c2d4), w * 0.7);
    mix(this.sun.near.color, th.sunColor, D?.sunColor ?? 0); const t = this.sky.material.uniforms.uTint.value as THREE.Color, T = D?.skyTint ?? th.skyTint; t.setRGB(...th.skyTint).lerp(_to.setRGB(...T), k);
    this.sky.cloud = w * 0.75; this.sun.near.intensity = th.sunPower * (1 - 0.42 * w) * (1 + 0.3 * k); this.scene.environmentIntensity = th.ambient * (1 - 0.72 * i) * (1 + 0.1 * w) * (1 - 0.2 * k);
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
    if (r) { const at = r.at(r.mainS, s), u = Math.min(1, Math.max(0, (at / this.track.finish - 0.565) / 0.27)); this.dusk += (u * u * (3 - 2 * u) - this.dusk) * (dt > 0 ? 1 - Math.exp(-1.2 * dt) : 1); }
    this.applyMood();
    const cave = this.insideKind === 'cave'; let warm = 0; if (this.inside > 0.01) for (const q of this.structures.glows) if (q.r > 1) warm = Math.max(warm, 1 - q.p.distanceTo(focus) / 13); this.lamp.color.set(cave ? 0x58c4ff : 0xffc68c); if (cave && warm > 0) this.lamp.color.lerp(WARM, warm * 0.85); this.lamp.intensity = this.inside * (cave ? 16 + 26 * Math.max(0, warm) : 5 + 11 * Math.max(0, warm)) * (cave ? 1 : 0.9 + 0.1 * Math.sin(time * 13) * Math.sin(time * 7.3)); this.lamp.position.copy(focus).addScaledVector(forward, cave ? 2.5 : -2.4); this.lamp.position.y += cave ? 3.4 : 2.9;
    // detail by distance
    const cp = camera.position; for (const b of this.land) if (b.near && b.far) { const dx = Math.max(b.x0 - cp.x, 0, cp.x - b.x1), dz = Math.max(b.z0 - cp.z, 0, cp.z - b.z1), n = dx * dx + dz * dz < 190 * 190; b.near.visible = n; b.far.visible = !n; }
    for (const m of this.roads) { const b = m.geometry.boundingSphere!; m.visible = Math.hypot(b.center.x - cp.x, b.center.z - cp.z) - b.radius < 760; }
    for (const l of [this.paint, this.kicks]) for (const m of l) { const b = m.geometry.boundingSphere!; m.visible = Math.hypot(b.center.x - cp.x, b.center.z - cp.z) - b.radius < 420; }
    for (const p of this.poles) { const b = p.boundingSphere!; p.visible = Math.hypot(b.center.x - cp.x, b.center.z - cp.z) - b.radius < 200; }
    this.structures.update(dt, time, race, camera.position); this.sun.update(focus, forward);
    this.props.updateWind(time, 0.45 + 0.4 * w); this.field.update(camera.position, this.opt.level, camera);
  }
  dispose(): void { for (const k of this.kicks) k.geometry.dispose(); this.nets.traverse(o => { const q = o as THREE.Mesh; if (!q.isMesh) return; q.geometry.dispose(); const mt = q.material as THREE.MeshStandardMaterial; mt.map?.dispose(); mt.dispose(); }); for (const q of this.paint) { const m = q.material as THREE.MeshStandardMaterial; m.map?.dispose(); m.dispose(); q.geometry.dispose(); } this.field.dispose(); this.structures.dispose(); for (const p of this.poles) { p.geometry.dispose(); (p.material as THREE.Material).dispose(); p.dispose(); } this.sun.dispose(); this.sky.dispose(); this.scene.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && (m.name.startsWith('road') || m.name.startsWith('terrain'))) m.geometry.dispose(); if (m.name === 'far') { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); for (const m of this.mats) m.dispose(); this.scene.clear(); }
}
const WARM = new THREE.Color(0xffb066), _grey = new THREE.Color(), _to = new THREE.Color();

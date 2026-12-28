import * as THREE from 'three';
import { CAPYS, SLEDS, type CapyId, type SledId } from '../../shared/roster';
import { loadGltf } from '../items/gltfCache';
import { createHotWater, tickHotWater, type HotWaterMaterial } from '../items/hotWater';
import type { SledPose } from './types';

type Lod = 0 | 1;
interface PartDef { geo: THREE.BufferGeometry; mat: THREE.Material; pos: THREE.Vector3 }
export interface SledModel {
  id: SledId;
  /** Named groups (`body`, `steer`, `float`), one entry per LOD. */
  parts: Record<string, [PartDef, PartDef]>;
  water: PartDef | null;
  ember: PartDef | null;
  points: Record<string, THREE.Vector3>;
}
export interface SledAssets {
  models: Record<SledId, SledModel>;
  booster: { lods: [THREE.BufferGeometry, THREE.BufferGeometry]; mat: THREE.Material; nozzle: THREE.Vector3 };
  dispose(): void;
}

/** How soft each sled is: stiffness, damping, how far a landing squashes it. */
const FEEL: Record<SledId, { k: number; c: number; squash: number; steer: number }> = {
  classic: { k: 420, c: 22, squash: 0.10, steer: 0.0 },
  bob: { k: 620, c: 34, squash: 0.06, steer: 0.24 },
  ring: { k: 190, c: 7.5, squash: 1.0, steer: 0.0 },
  skeleton: { k: 760, c: 30, squash: 0.07, steer: 0.0 },
  log: { k: 520, c: 40, squash: 0.045, steer: 0.0 },
  tub: { k: 460, c: 32, squash: 0.055, steer: 0.0 },
};

/**
 * Loads all six sleds plus the strap-on booster. `base` is `import.meta.env.BASE_URL`.
 * Call `setItemLoader` (items/gltfCache) first if the files need a loader with KTX2/meshopt support.
 */
export async function loadSleds(base: string, onProgress?: (done: number, total: number) => void): Promise<SledAssets> {
  const total = SLEDS.length + 1; let done = 0;
  const step = <T,>(v: T): T => { onProgress?.(++done, total); return v; };
  const water = createHotWater(base, { radius: 0.58, depth: 0.42, deep: 0x04564c, shallow: 0x3fd0b0, foam: 0.75, scale: 1.0 });
  const ember = createEmber();
  const [boost, ...gltfs] = await Promise.all([
    loadGltf(`${base}models/items/boosters.glb`).then(step),
    ...SLEDS.map(s => loadGltf(`${base}models/sleds/${s.id}.glb`).then(step)),
  ]);
  const models = {} as Record<SledId, SledModel>;
  SLEDS.forEach((s, i) => { models[s.id] = readSled(s.id, gltfs[i].scene, water, ember); });
  const b0 = findMesh(boost.scene, 'body_LOD0')!, b1 = findMesh(boost.scene, 'body_LOD1') ?? b0;
  const nozzle = boost.scene.getObjectByName('nozzle')?.position.clone() ?? new THREE.Vector3(0, 0, -0.5);
  const booster = { lods: [b0.geometry, b1.geometry] as [THREE.BufferGeometry, THREE.BufferGeometry], mat: b0.material as THREE.Material, nozzle };
  const assets: SledAssets = {
    models, booster,
    dispose() {
      const seen = new Set<{ dispose(): void }>();
      const drop = (p: PartDef | null) => { if (p) { seen.add(p.geo); collectMaterial(p.mat, seen); } };
      for (const m of Object.values(models)) { for (const l of Object.values(m.parts)) l.forEach(drop); drop(m.water); drop(m.ember); }
      booster.lods.forEach(g => seen.add(g)); collectMaterial(booster.mat, seen); seen.forEach(o => o.dispose());
    },
  };
  return assets;
}

function collectMaterial(m: THREE.Material, out: Set<{ dispose(): void }>): void {
  out.add(m); for (const v of Object.values(m)) if (v instanceof THREE.Texture) out.add(v);
}
function findMesh(root: THREE.Object3D, name: string): THREE.Mesh | null {
  let r: THREE.Mesh | null = null;
  root.traverse(o => { if (!r && (o as THREE.Mesh).isMesh && (o.name === name || o.parent?.name === name)) r = o as THREE.Mesh; });
  return r;
}

function readSled(id: SledId, scene: THREE.Object3D, water: HotWaterMaterial, ember: THREE.Material): SledModel {
  scene.updateMatrixWorld(true);
  const m: SledModel = { id, parts: {}, water: null, ember: null, points: {} };
  let mat: THREE.MeshStandardMaterial | null = null;
  scene.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) { if (o !== scene && o.children.length === 0) m.points[o.name] = o.getWorldPosition(new THREE.Vector3()); return; }
    const pos = mesh.getWorldPosition(new THREE.Vector3()), name = o.name;
    if (name === 'water') { m.water = { geo: mesh.geometry, mat: water, pos }; return; }
    if (name === 'ember') { m.ember = { geo: mesh.geometry, mat: ember, pos }; return; }
    const k = /^(.*)_LOD([01])$/.exec(name); if (!k) return;
    // the exporter writes one material per LOD mesh set; keep a single instance per sled
    if (!mat) { mat = mesh.material as THREE.MeshStandardMaterial; tuneMaterial(mat); }
    const slot = (m.parts[k[1]] ??= [] as unknown as [PartDef, PartDef]); slot[+k[2]] = { geo: mesh.geometry, mat, pos };
  });
  for (const p of Object.values(m.parts)) { p[1] ??= p[0]; p[0] ??= p[1]; }
  if (id === 'classic' && m.parts.steer) {
    m.parts.steer.forEach(p => { tighten(p, m.points.handL); addRopeMorph(p, m.points.handL, m.points.seat?.y ?? 0.45); });
    for (const n of ['handL', 'handR']) { m.points[n].z -= REIN; m.points[n].y += REIN * 0.3; }
  }
  if (id === 'ring') m.parts.body.forEach(p => addRingMorphs(p.geo));
  return m;
}

function tuneMaterial(m: THREE.MeshStandardMaterial): void {
  for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 4;
  m.aoMapIntensity = 1;
}

/** The reins are held close to the belly, so that the short arms stay bent and the elbows show beside the body. */
const REIN = 0.17;
function tighten(p: PartDef, hand: THREE.Vector3): void {
  p.geo = p.geo.clone(); const a = p.geo.getAttribute('position'), z0 = p.pos.z;
  for (let i = 0; i < a.count; i++) { const w = THREE.MathUtils.smoothstep(z0 - (a.getZ(i) + z0), 0, z0 - hand.z); a.setZ(i, a.getZ(i) - w * REIN); a.setY(i, a.getY(i) + w * REIN * 0.3); }
}

/** Morph 0: the rope is pulled back by one paw and let out by the other. Morphs 1 and 2: the left or right paw lets go, that end drops onto the seat in a loose bow. */
function addRopeMorph(p: PartDef, hand: THREE.Vector3, seat: number): void {
  const a = p.geo.getAttribute('position'), out = new Float32Array(a.count * 3), z0 = p.pos.z, falls = [new Float32Array(a.count * 3), new Float32Array(a.count * 3)];
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i), z = a.getZ(i) + z0, w = THREE.MathUtils.smoothstep(z0 - z, 0, z0 - hand.z), s = THREE.MathUtils.clamp(x / hand.x, -1, 1);
    out[i * 3 + 1] = Math.abs(s) * w * -0.01; out[i * 3 + 2] = s * w * -0.075;
    falls.forEach((f, j) => { const k = THREE.MathUtils.smoothstep(j ? -s : s, -0.7, 0.8), low = seat + 0.045 - (a.getY(i) + p.pos.y); f[i * 3] = Math.sin(w * 7 + j) * 0.05 * w * k; f[i * 3 + 1] = Math.min(0, low) * k * THREE.MathUtils.smoothstep(w, 0.05, 0.75); f[i * 3 + 2] = 0.15 * w * k; });
  }
  p.geo.morphAttributes.position = [out, ...falls].map(f => new THREE.BufferAttribute(f, 3)); p.geo.morphTargetsRelative = true;
}

/** Morph 0: pressed flat, bulging outwards. Morph 1: oval wobble. */
function addRingMorphs(g: THREE.BufferGeometry): void {
  const a = g.getAttribute('position'), sq = new Float32Array(a.count * 3), wb = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) {
    const x = a.getX(i), y = a.getY(i), z = a.getZ(i), r = Math.hypot(x, z) || 1, h = THREE.MathUtils.clamp(y / 0.54, 0, 1.3);
    const belly = Math.sin(Math.min(h, 1) * Math.PI), out = THREE.MathUtils.smoothstep(r, 0.3, 0.6);
    sq[i * 3] = (x / r) * belly * 0.075 * out; sq[i * 3 + 1] = -y * 0.26; sq[i * 3 + 2] = (z / r) * belly * 0.075 * out;
    wb[i * 3] = x * 0.07 * h; wb[i * 3 + 1] = (x * x - z * z) * 0.10 * h; wb[i * 3 + 2] = -z * 0.06 * h;
  }
  g.morphAttributes.position = [new THREE.BufferAttribute(sq, 3), new THREE.BufferAttribute(wb, 3)]; g.morphTargetsRelative = true;
}

/** How far the driver sits in front of the modelled seat, so that short arms reach the grips and no fur sticks through the back wall. */
const SIT: Record<SledId, number> = { classic: 0.02, bob: 0.13, ring: 0.02, skeleton: 0.17, log: 0.34, tub: 0.09 };
/** Share of a driver's extra width that the sled takes on. */
const ROOM: Record<SledId, number> = { classic: 0.35, bob: 0.55, ring: 0.35, skeleton: 0.35, log: 0.4, tub: 0.4 };

const emberTime = { value: 0 };
/** Glowing coals behind the stove door. Bright enough for the game's bloom to pick up. */
function createEmber(): THREE.Material {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: emberTime }, fog: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uTime;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){
        float c = n(vUv * vec2(7.0, 5.0) + vec2(0.0, uTime * 0.12)), l = n(vec2(vUv.x * 5.0, vUv.y * 3.0 - uTime * 2.2));
        float heat = smoothstep(1.05, 0.0, vUv.y) * (0.55 + 0.75 * c) * (0.75 + 0.5 * l) * (0.9 + 0.1 * sin(uTime * 9.0));
        vec3 col = mix(vec3(0.10, 0.008, 0.0), vec3(3.6, 0.85, 0.08), heat); col += vec3(2.4, 1.5, 0.4) * smoothstep(0.75, 1.15, heat);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

let lastTick = -1;
/** Shared animated materials (tub water, stove). Called by every view, does the work once per time value. */
function tickShared(time: number): void { if (time === lastTick) return; lastTick = time; emberTime.value = time % 1000; tickHotWater(time); }

export class SledView {
  readonly root = new THREE.Object3D();
  /** Deep in the snow of the avalanche only the driver looks out. */
  set sunk(on: boolean) { this.shell.visible = !on; }
  /** Parent the driver here. Moves with the suspension but is never scaled. */
  readonly seat = new THREE.Object3D();
  /** Grip points in seat space. Updated in place while steering, so keep the reference. */
  readonly handL = new THREE.Vector3();
  readonly handR = new THREE.Vector3();
  readonly runners: [THREE.Object3D, THREE.Object3D] = [new THREE.Object3D(), new THREE.Object3D()];
  readonly boosterNozzles: [THREE.Object3D, THREE.Object3D] = [new THREE.Object3D(), new THREE.Object3D()];
  /** Extra points for effects: hot tub `steam` and `chimney`. Empty objects at the origin for the other sleds. */
  readonly steam = new THREE.Object3D();
  readonly chimney = new THREE.Object3D();
  id: SledId;
  lod: Lod;

  private readonly assets: SledAssets;
  private readonly shell = new THREE.Object3D();
  private readonly body = new THREE.Mesh();
  private readonly extra: THREE.Mesh[] = [];
  private readonly water = new THREE.Mesh();
  private readonly ember = new THREE.Mesh();
  private readonly boosters: [THREE.Mesh, THREE.Mesh];
  private model!: SledModel;
  private bulk = 1; private wide = 1;
  private steerMesh: THREE.Mesh | null = null;
  private floatMesh: THREE.Mesh | null = null;
  private readonly hl0 = new THREE.Vector3();
  private readonly hr0 = new THREE.Vector3();
  private readonly seat0 = new THREE.Vector3();
  // springs: x = compression, w = sideways slosh, p = booster pop
  private x = 0; private xv = 0; private w = 0; private wv = 0; private f = 0; private fv = 0; private p = 0; private pv = 0; private steerS = 0;

  constructor(assets: SledAssets, id: SledId, opts: { lod: 0 | 1 } = { lod: 0 }) {
    this.assets = assets; this.id = id; this.lod = opts.lod;
    this.root.name = 'sled'; this.seat.name = 'seat';
    this.root.add(this.shell, this.seat, ...this.runners); this.shell.add(this.body, this.steam, this.chimney);
    const mk = (i: 0 | 1): THREE.Mesh => {
      const m = new THREE.Mesh(assets.booster.lods[0], assets.booster.mat); m.castShadow = true; m.visible = false; m.add(this.boosterNozzles[i]);
      this.boosterNozzles[i].position.copy(assets.booster.nozzle); this.shell.add(m); return m;
    };
    this.boosters = [mk(0), mk(1)];
    this.build();
  }

  /** Made to measure: a big capybara gets a wider sled and sits a little further forward. */
  setDriver(c: CapyId): void { const d = CAPYS.find(q => q.id === c)!, b = d.scale * d.girth; if (b === this.bulk) return; this.bulk = b; this.build(); }

  setSled(id: SledId): void { if (id === this.id) return; this.id = id; this.build(); }

  setLod(lod: 0 | 1): void {
    if (lod === this.lod) return; this.lod = lod;
    for (const m of [this.body, ...this.extra]) { const d = this.model.parts[m.name][lod]; m.geometry = d.geo; m.position.copy(d.pos); }
    for (const b of this.boosters) b.geometry = this.assets.booster.lods[lod];
  }

  private build(): void {
    const m = this.model = this.assets.models[this.id], L = this.lod;
    const setup = (mesh: THREE.Mesh, name: string): void => {
      const d = m.parts[name][L]; mesh.name = name; mesh.geometry = d.geo; mesh.material = d.mat; mesh.position.copy(d.pos); mesh.rotation.set(0, 0, 0); mesh.castShadow = mesh.receiveShadow = true; mesh.updateMorphTargets();
      if (!mesh.geometry.morphAttributes.position) { mesh.morphTargetInfluences = undefined; mesh.morphTargetDictionary = undefined; }
    };
    for (const e of this.extra) this.shell.remove(e);
    this.extra.length = 0; this.steerMesh = this.floatMesh = null;
    setup(this.body, 'body');
    for (const n of Object.keys(m.parts)) {
      if (n === 'body') continue;
      const e = new THREE.Mesh(); setup(e, n); this.shell.add(e); this.extra.push(e);
      if (n === 'steer') this.steerMesh = e; if (n === 'float') this.floatMesh = e;
    }
    for (const [mesh, d] of [[this.water, m.water], [this.ember, m.ember]] as const) {
      if (d) { mesh.geometry = d.geo; mesh.material = d.mat; mesh.position.copy(d.pos); mesh.rotation.set(0, 0, 0); mesh.receiveShadow = true; this.shell.add(mesh); } else this.shell.remove(mesh);
    }
    const P = m.points, zero = this.seat0.set(0, 0, 0);
    const w = this.wide = 1 + Math.max(0, this.bulk - 1) * ROOM[this.id]; this.seat0.copy(P.seat ?? zero); this.seat0.z += SIT[this.id] + Math.max(0, this.bulk - 1) * (this.id === 'tub' ? 0.19 : 0.22); if (this.id === 'bob') this.seat0.y += Math.max(0, this.bulk - 1) * 0.3; this.seat.position.copy(this.seat0);
    this.hl0.copy(P.handL).sub(this.seat0); this.hr0.copy(P.handR).sub(this.seat0); this.hl0.x *= w; this.hr0.x *= w; this.handL.copy(this.hl0); this.handR.copy(this.hr0);
    this.runners[0].position.copy(P.runnerL); this.runners[1].position.copy(P.runnerR); for (const r of this.runners) r.position.x *= w;
    this.boosters[0].position.copy(P.boosterL); this.boosters[1].position.copy(P.boosterR);
    if (P.steam) this.steam.position.copy(P.steam); else this.steam.position.set(0, 0, 0);
    if (P.chimney) this.chimney.position.copy(P.chimney); else this.chimney.position.set(0, 0, 0);
    this.x = this.xv = this.w = this.wv = this.f = this.fv = 0; this.shell.scale.set(w, 1, 1);
  }

  update(dt: number, pose: SledPose): void {
    const h = Math.min(dt, 0.05), F = FEEL[this.id]; tickShared(pose.time);
    // two half steps keep the stiff springs stable at low frame rates
    const n = Math.max(1, Math.ceil(h / 0.009)), s = h / n, side = pose.steer * 0.55 + pose.drift * 0.75;
    const load = Math.max(-0.35, pose.bounce) - pose.air * 0.35 + (this.id === 'ring' ? Math.sin(pose.time * 23) * 0.035 * pose.speed * (1 - pose.air) : 0);
    for (let i = 0; i < n; i++) {
      this.xv += (F.k * (load - this.x) - F.c * this.xv) * s; this.x += this.xv * s;
      this.wv += (70 * (side - this.w) - 4.2 * this.wv) * s; this.w += this.wv * s;       // slow slosh, sideways
      this.fv += (55 * (pose.bounce * 0.8 - this.f) - 3.2 * this.fv) * s; this.f += this.fv * s; // slosh, fore and aft
      this.pv += (260 * (pose.boosters - this.p) - 17 * this.pv) * s; this.p += this.pv * s;
    }
    this.steerS += (pose.steer - this.steerS) * Math.min(1, h * 16);
    const x = THREE.MathUtils.clamp(this.x, -0.5, 1.1); let drop = 0;
    if (this.id === 'ring') {
      const inf = this.body.morphTargetInfluences!; inf[0] = x; inf[1] = THREE.MathUtils.clamp(this.xv * 0.05 + this.wv * 0.05, -0.8, 0.8);
      drop = this.seat0.y * 0.26 * x; this.shell.rotation.z = -this.w * 0.035;
    } else {
      const k = x * F.squash, wide = 1 + k * 0.35; this.shell.scale.set(wide * this.wide, 1 - k, this.id === 'tub' ? wide * this.wide : wide); drop = this.seat0.y * k; this.shell.rotation.z = 0;
    }
    this.seat.position.set(this.seat0.x, this.seat0.y - drop, this.seat0.z);
    if (this.steerMesh) {
      if (this.id === 'classic') {
        const f = this.steerMesh.morphTargetInfluences!; f[0] = -this.steerS; const kf = Math.min(1, h * 14); f[1] += ((pose.freeL ?? 0) - f[1]) * kf; f[2] += ((pose.freeR ?? 0) - f[2]) * kf; const d = this.steerS * 0.075;
        this.handL.z = this.hl0.z + d; this.handR.z = this.hr0.z - d; this.steerMesh.position.y = this.model.parts.steer[this.lod].pos.y + Math.sin(pose.time * 17) * 0.004 * pose.speed;
      } else { this.steerMesh.rotation.y = -this.steerS * F.steer; const d = this.steerS * 0.05; this.handL.z = this.hl0.z + d; this.handR.z = this.hr0.z - d; }
    }
    if (this.model.water) {
      this.water.rotation.z = this.w * 0.11; this.water.rotation.x = this.f * -0.09;
      if (this.floatMesh) {
        const fm = this.floatMesh; fm.rotation.set(this.f * -0.09, Math.sin(pose.time * 0.31) * 0.35 - this.w * 0.25, this.w * 0.11);
        fm.position.y = this.model.water.pos.y + Math.sin(pose.time * 2.1) * 0.006;
      }
    }
    const on = pose.boosters > 0.001 || this.p > 0.02;
    for (let i = 0; i < 2; i++) { const b = this.boosters[i]; b.visible = on; if (on) { b.scale.setScalar(Math.max(0.001, this.p)); b.rotation.z = (i ? 1 : -1) * (1 - Math.min(1, this.p)) * 1.2; } }
  }

  /** Geometry and materials belong to the assets, so this only detaches the objects. */
  dispose(): void { this.root.removeFromParent(); this.shell.clear(); this.root.clear(); this.extra.length = 0; }
}

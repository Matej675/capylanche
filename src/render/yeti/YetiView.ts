// The yeti: a skinned body, wet parts (eyes, teeth, claws) and curved fur locks, all moved by code. Built by tools/blender/yeti.py.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** `speed` is 0..1 (1 = the target rides at normal top speed). `t` = seconds since the phase began. */
export interface YetiPose { phase: 'horn' | 'chase' | 'swat' | 'leave'; t: number; speed: number }

const PARTS = ['skin', 'gloss', 'fur'] as const;
interface Assets { bones: { name: string; parent: string | null; pos: THREE.Vector3 }[]; geo: THREE.BufferGeometry[][]; mats: THREE.MeshStandardMaterial[]; sway: { value: THREE.Vector3 } }
let assets: Assets | null = null, loading: Promise<void> | null = null;

/** Colours are stored as square roots; the fur keeps the normals of the body below, so both sides of a lock are lit alike. */
function material(kind: (typeof PARTS)[number], sway: { value: THREE.Vector3 }, map: THREE.Texture | null): THREE.MeshStandardMaterial {
  const fur = kind === 'fur', m = new THREE.MeshStandardMaterial({ name: 'yeti_' + kind, vertexColors: true, color: fur ? 0xe9eaec : 0xffffff, roughness: fur ? 0.88 : kind === 'skin' ? 0.58 : 0.16, metalness: 0, map, alphaTest: fur ? 0.38 : 0, side: fur ? THREE.DoubleSide : THREE.FrontSide });
  m.onBeforeCompile = s => {
    if (fur) s.uniforms.uSway = sway;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vBindP;${fur ? 'uniform vec3 uSway; varying float vTip;' : ''}`)
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= vColor.rgb;')
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>\nvBindP = position;${fur ? 'vTip = uv.y; { float k = uv.y * uv.y; transformed += uSway * k * (.75 + .5 * sin(position.x * 9. + position.y * 7. + position.z * 11.)); }' : ''}`);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vBindP;${fur ? 'varying float vTip;' : ''}`);
    if (fur) {
      f = f.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'))
        // thick white fur lets light through at the tips and glows on its outline
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        { float nv = saturate(dot(geometryNormal, geometryViewDir)), rim = pow(1. - nv, 2.4) * vTip; vec3 lit = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
          reflectedLight.directDiffuse += lit * rim * .45 + reflectedLight.indirectDiffuse * .10 * vTip; reflectedLight.indirectSpecular *= .35; }`);
    } else if (kind === 'skin') {
      // leathery skin: fine creases from cheap 3D noise
      f = f.replace('void main() {', `
        float yHash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float yNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(yHash(i), yHash(i + vec3(1,0,0)), f.x), mix(yHash(i + vec3(0,1,0)), yHash(i + vec3(1,1,0)), f.x), f.y), mix(mix(yHash(i + vec3(0,0,1)), yHash(i + vec3(1,0,1)), f.x), mix(yHash(i + vec3(0,1,1)), yHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
        float yH(vec3 p) { p = mat3(.36, .48, -.8, -.8, .6, 0., .48, .64, .6) * p; float a = yNoise(p * vec3(48., 85., 48.)), b = yNoise(p * 150.); return (1. - abs(2. * a - 1.)) * .0017 + b * .0009; }
        void main() { float yh = 0.;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float d = length(vViewPosition), k = 1. - smoothstep(9., 22., d);
          if (k > 0.) { yh = yH(vBindP); vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
            vec3 g = sign(det) * (dFdx(yh) * r1 + dFdy(yh) * r2); normal = normalize(abs(det) * normal - k * g); } }`);
    }
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'yeti_' + kind; return m;
}

async function load(base: string): Promise<void> {
  const [g, tex] = await Promise.all([new GLTFLoader().loadAsync(`${base}models/yeti/yeti.glb`), new THREE.TextureLoader().loadAsync(`${base}models/yeti/fur.webp`)]);
  tex.flipY = false; tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
  const sk = new Map<string, THREE.SkinnedMesh>(); g.scene.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) sk.set(o.name, o as THREE.SkinnedMesh); });
  const bones = sk.get('skin_LOD0')!.skeleton.bones.map(b => ({ name: b.name, parent: (b.parent as THREE.Bone | null)?.isBone ? b.parent!.name : null, pos: b.position.clone() }));
  const geo = [0, 1].map(l => PARTS.map(p => { const q = sk.get(`${p}_LOD${l}`)!.geometry; const c = q.getAttribute('_col'); if (c) { q.setAttribute('color', c); q.deleteAttribute('_col'); } return q; }));
  const sway = { value: new THREE.Vector3() };
  assets = { bones, geo, sway, mats: PARTS.map(p => material(p, sway, p === 'fur' ? tex : null)) };
}
/** Loads the model once; later calls return the same promise. */
export function loadYeti(base: string): Promise<void> { return loading ??= load(base).catch(e => { loading = null; throw e; }); }

// ---------------------------------------------------------------- animation
const TAU = Math.PI * 2, cl = (x: number): number => Math.min(1, Math.max(0, x)), ss = (a: number, b: number, x: number): number => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Pose channels. Angles in radians; arms are given as directions of upper and lower arm in chest space (x = outwards). */
interface Rig { y: number; z: number; pitch: number; yaw: number; roll: number; chestP: number; chestY: number; chestR: number; headP: number; headY: number; headR: number; jaw: number; curlL: number; curlR: number; spreadL: number; spreadR: number; turn: number; stride: number; lift: number; aL: number[]; aR: number[] }
/** Upper arm x,y,z, lower arm x,y,z, palm normal x,y,z. */
const REST = [.45, -.88, .10, .12, -.95, .30, -1, 0, .1];
const rig = (): Rig => ({ y: 0, z: 0, pitch: 0, yaw: 0, roll: 0, chestP: 0, chestY: 0, chestR: 0, headP: 0, headY: 0, headR: 0, jaw: .05, curlL: .35, curlR: .35, spreadL: 0, spreadR: 0, turn: 0, stride: 1, lift: 1, aL: [...REST], aR: [...REST] });
const blend = (a: Rig, b: Rig, w: number): void => { for (const k in a) { const q = k as keyof Rig, v = a[q]; if (typeof v === 'number') (a[q] as number) = v + ((b[q] as number) - v) * w; else { const t = b[q] as number[]; for (let i = 0; i < v.length; i++) v[i] += (t[i] - v[i]) * w; } } };
const mixA = (o: number[], a: number[], b: number[], t: number): void => { for (let i = 0; i < 9; i++) o[i] = mix(a[i], b[i], t); };

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), e1 = new THREE.Euler();
/** Rotation taking the frame (dir a, side b) to (dir c, side d). */
function frame(o: THREE.Quaternion, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): THREE.Quaternion {
  const X = v4, Z = v5; const mk = (m: THREE.Matrix4, y: THREE.Vector3, s: THREE.Vector3): THREE.Matrix4 => { Z.crossVectors(y, s).normalize(); X.crossVectors(Z, y).normalize(); return m.makeBasis(X, y, Z); };
  mk(m1, a, b); mk(m2, c, d); return o.setFromRotationMatrix(m2.multiply(m1.transpose()));
}

interface Leg { hip: THREE.Bone; knee: THREE.Bone; foot: THREE.Bone; l1: number; l2: number; d1: THREE.Vector3; d2: THREE.Vector3; x: number; down: boolean }
interface Arm { up: THREE.Bone; fore: THREE.Bone; hand: THREE.Bone; fing: THREE.Bone; tip: THREE.Bone; thumb: THREE.Bone; d1: THREE.Vector3; d2: THREE.Vector3; side: THREE.Vector3; palm: THREE.Vector3; s: number }

export class YetiView {
  readonly root = new THREE.Group();
  private readonly inner = new THREE.Group();
  private readonly b: Record<string, THREE.Bone> = {};
  private readonly legs: Leg[] = []; private readonly arms: Arm[] = [];
  private readonly cur = rig(); private readonly tgt = rig();
  private readonly a: Assets; private readonly skeleton: THREE.Skeleton;
  private readonly sway = new THREE.Vector3(); private readonly swayV = new THREE.Vector3(); private readonly bind = new Map<THREE.Bone, THREE.Vector3>();
  private phase = 0; private time = 0; private fresh = true; private last: YetiPose['phase'] = 'horn'; private squash = 0; private squashV = 0; private landed = true; private swatHeld = 0;
  private readonly wq = new Map<THREE.Object3D, THREE.Quaternion>();

  constructor(level: 0 | 1 | 2) {
    if (!assets) throw new Error('loadYeti() has not finished'); this.a = assets; this.root.name = 'yeti'; this.root.add(this.inner);
    const list: THREE.Bone[] = [];
    for (const d of this.a.bones) { const b = new THREE.Bone(); b.name = d.name; b.position.copy(d.pos); this.b[d.name] = b; list.push(b); if (d.parent) this.b[d.parent].add(b); else this.inner.add(b); this.wq.set(b, new THREE.Quaternion()); }
    this.inner.updateMatrixWorld(true); this.skeleton = new THREE.Skeleton(list);
    for (const b of list) this.bind.set(b, b.getWorldPosition(new THREE.Vector3()));
    const lod = level === 0 ? 1 : 0;
    PARTS.forEach((p, i) => { const m = new THREE.SkinnedMesh(this.a.geo[lod][i], this.a.mats[i]); m.name = p; m.bind(this.skeleton, new THREE.Matrix4()); m.castShadow = p !== 'gloss'; m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2.6, 0), 4.5); this.inner.add(m); });
    if (p1(this.inner)) p1(this.inner)!.onBeforeRender = () => { this.a.sway.value.copy(this.sway); };
    const dir = (a: string, c: string): THREE.Vector3 => this.bind.get(this.b[c])!.clone().sub(this.bind.get(this.b[a])!);
    for (const [k, s] of [['L', 1], ['R', -1]] as const) {
      const d1 = dir('thigh' + k, 'shin' + k), d2 = dir('shin' + k, 'foot' + k); this.legs.push({ hip: this.b['thigh' + k], knee: this.b['shin' + k], foot: this.b['foot' + k], l1: d1.length(), l2: d2.length(), d1: d1.normalize(), d2: d2.normalize(), x: s * .56, down: true });
      const a1 = dir('upper' + k, 'fore' + k).normalize(), a2 = dir('fore' + k, 'hand' + k).normalize(), side = new THREE.Vector3(0, 0, 1).addScaledVector(a2, -a2.z).normalize(), palm = new THREE.Vector3().crossVectors(side, a2).normalize(); if (palm.x * s > 0) palm.negate();
      this.arms.push({ up: this.b['upper' + k], fore: this.b['fore' + k], hand: this.b['hand' + k], fing: this.b['fing' + k], tip: this.b['tip' + k], thumb: this.b['thumb' + k], d1: a1, d2: a2, side, palm, s });
    }
    this.update(0, { phase: 'horn', t: 0, speed: 0 }); this.last = 'horn';
  }

  /** Give a bone a rotation in the space of `inner`. Parents first. */
  private world(b: THREE.Bone, q: THREE.Quaternion): void { const w = this.wq.get(b)!; w.copy(q); const p = this.wq.get(b.parent!); if (p) b.quaternion.copy(p).invert().multiply(w); else b.quaternion.copy(w); }
  private turnBone(name: string, x: number, y: number, z: number, parent?: string): void { const b = this.b[name]; q1.setFromEuler(e1.set(x, y, z, 'YXZ')); if (parent) q1.premultiply(this.wq.get(this.b[parent])!); this.world(b, q1); }

  /** Fills the target pose and returns the step frequency (feet per second). */
  private target(p: YetiPose, o: Rig): number {
    const sp = cl(p.speed), t = p.t, w = this.phase * Math.PI, s1 = Math.sin(w), c1 = Math.cos(w), b2 = Math.cos(w * 2), T = this.time;
    // heavy gallop: leaning in, chest counter-twisting, long arms rowing through the air
    o.y = .02 + .15 * sp * (1 - b2) - .10; o.z = 0; o.pitch = .22 + .27 * sp; o.yaw = s1 * .10; o.roll = s1 * .07; o.chestP = .06 + .05 * b2; o.chestY = -s1 * .34; o.chestR = -s1 * .08;
    o.headP = -.28 - .22 * sp - .05 * b2; o.headY = s1 * .16; o.headR = Math.sin(w + .6) * .09; o.jaw = .16 + .12 * Math.max(0, b2) + .05 * Math.sin(T * 9); o.turn = 0; o.stride = .55 + .45 * sp; o.lift = 1; o.spreadL = o.spreadR = .3;
    for (const [a, s] of [[o.aL, -1], [o.aR, 1]] as const) { const k = s * s1, f = Math.max(0, k), r = Math.max(0, -k); a[0] = .62 + .12 * r; a[1] = -.62 + .12 * f; a[2] = .12 + 1.0 * k; a[3] = .15 - .35 * f + .2 * r; a[4] = -.75 + .85 * f; a[5] = .50 + .65 * f - .35 * r; a[6] = -.9; a[7] = -.35 * f; a[8] = -.25 * f - .3 * r; }
    o.curlL = .45 + .35 * s1; o.curlR = .45 - .35 * s1; let hz = 2.2 + 1.3 * sp;
    if (p.phase === 'horn') { Object.assign(o, { pitch: .1, chestY: 0, stride: 0, y: -.03 + .012 * Math.sin(T * 2), yaw: 0, roll: 0, headP: -.1, headY: 0, headR: 0, chestP: .1 + .02 * Math.sin(T * 2), chestR: 0, jaw: .06 }); mixA(o.aL, REST, REST, 0); mixA(o.aR, REST, REST, 0); o.curlL = o.curlR = .4; hz = 0; }
    else if (p.phase === 'chase' && t < 1.25) {
      // bursts out of the snow: arms spread, chest open, roaring
      const k = 1 - ss(.80, 1.25, t), u = cl(t / .8), out = [.86, .52 - .25 * ss(.6, .85, t), .10, .45, .85, .35, 0, -.15, 1];
      o.y = mix(o.y, 5.4 * u * (1 - u) - .9 * (1 - u) * (1 - u), k); o.pitch = mix(o.pitch, mix(-.20, .34, u), k); o.chestP = mix(o.chestP, -.22, k); o.chestY *= 1 - k; o.yaw *= 1 - k; o.headP = mix(o.headP, -.18, k); o.headR = mix(o.headR, .10 * Math.sin(T * 26), k); o.headY *= 1 - k; o.jaw = mix(o.jaw, .74 + .05 * Math.sin(T * 40), k);
      mixA(o.aL, o.aL, out, k); mixA(o.aR, o.aR, out, k); o.curlL = mix(o.curlL, .20, k); o.curlR = mix(o.curlR, .20, k); o.spreadL = o.spreadR = mix(.3, 1, k); if (t < .8) { hz = 0; o.stride = .5; o.lift = 0; }
    } else if (p.phase === 'swat') {
      // right arm (the sim counts the hit at t = 0, so the wind-up is short): far back and up, then flat across the front, fingers open
      const wind = ss(0, .17, t), hit = ss(.17, .36, t), end = ss(.58, .9, t), back = [.80, .42, -.75, .55, .75, -.55, .2, -.2, 1], mid = [.75, -.12, .95, .30, -.12, 1, -1, -.1, .25], over = [-.75, -.22, .72, -1, .10, .45, -.35, -.25, -1];
      const a = o.aR, h1 = ss(0, .55, hit), h2 = ss(.45, 1, hit); mixA(a, a, back, wind); mixA(a, a, mid, h1); mixA(a, a, over, h2 * (1 - end * .6)); o.curlR = mix(mix(o.curlR, .35, wind), .10, hit); o.spreadR = 1;
      const tw = -.75 * wind * (1 - hit) + 1.0 * hit * (1 - end); o.chestY = tw; o.yaw = tw * .45; o.chestR = .16 * wind * (1 - hit) - .20 * hit * (1 - end); o.pitch += .16 * hit * (1 - end) - .10 * wind * (1 - hit); o.headY = -tw * .9; o.headP = -.30; o.headR = 0; o.jaw = .15 + .50 * wind * (1 - end);
      mixA(o.aL, o.aL, [.95, -.15, -.35 - .3 * hit, .5, -.5, .5, -.6, -.7, 0], wind * (1 - end)); hz *= .85; o.y += .16 * hit * (1 - end);
    } else if (p.phase === 'leave') {
      // out of breath, turns away and waves the whole thing off without looking back
      const slow = ss(0, 1.0, t), turn = ss(.25, 1.45, t), wv = ss(.45, .75, t) * (1 - ss(1.75, 2.1, t)), f = .5 - .5 * Math.cos(cl((t - .55) / 1.2) * TAU * 2);
      o.turn = 2.5 * turn; o.pitch = mix(o.pitch, .20, slow); o.stride = mix(o.stride, .40, slow); o.chestY *= mix(1, .5, slow); o.headP = mix(o.headP, .06, slow); o.headY = mix(o.headY, .42 * Math.sin(T * 7) * (1 - .4 * wv), slow); o.headR = mix(o.headR, .10, slow); o.jaw = mix(o.jaw, .10 + .16 * Math.max(0, Math.sin(T * 11)), slow); o.y = mix(o.y, -.07 + .03 * b2, slow); o.chestP = mix(o.chestP, .20, slow);
      const slump = [.42, -.90, .10 + .25 * s1, .15, -.95, .25 + .15 * s1, -1, 0, .1]; mixA(o.aR, o.aR, slump, slow); mixA(o.aL, o.aL, slump, slow); o.curlL = o.curlR = .55;
      mixA(o.aL, o.aL, [.80, mix(.40, .10, f), .20, .30, mix(1.0, -.05, f), mix(.10, .95, f), 0, mix(0, -1, f), mix(1, .1, f)], wv); o.curlL = mix(o.curlL, .15, wv); hz = mix(hz, 1.9, slow);
    }
    return hz;
  }

  /** Returns true on the frame a foot hits the ground. */
  update(dt: number, p: YetiPose): boolean {
    dt = Math.min(dt, .1); this.time += dt; const c = this.cur, o = this.tgt, changed = p.phase !== this.last;
    if (changed && p.phase === 'chase' || changed && this.last === 'leave') { this.fresh = true; this.phase = .5; this.landed = !(p.phase === 'chase' && p.t < .75); this.squash = this.squashV = 0; }
    this.last = p.phase; const before = this.phase; this.phase += dt * this.target(p, o);
    blend(c, o, this.fresh ? 1 : 1 - Math.exp(-(p.phase === 'swat' ? 34 : 18) * dt)); const wasFresh = this.fresh; this.fresh = false;
    let step = Math.floor(before) !== Math.floor(this.phase) && p.phase !== 'horn';
    const air = p.phase === 'chase' && p.t < .8; if (air) step = false; else if (!this.landed) { this.landed = true; step = true; this.squashV = -3.2; }
    if (step) this.squashV -= .7; this.squashV += (-150 * this.squash - 15 * this.squashV) * dt; this.squash += this.squashV * dt;

    // body
    const I = this.inner, hips = this.b.hips; I.rotation.y = c.turn; hips.position.copy(this.bind.get(hips)!); hips.position.y += c.y + this.squash * .9; hips.position.z += c.z;
    this.turnBone('hips', c.pitch * .55, c.yaw, c.roll); this.turnBone('spine', c.pitch * .45 + c.chestP * .4 - this.squash * .5, c.chestY * .35, c.chestR * .4, 'hips'); this.turnBone('chest', c.chestP * .6 - this.squash * .4, c.chestY * .65, c.chestR * .6, 'spine');
    this.turnBone('neck', c.headP * .45 - this.squash * .5, c.headY * .4, c.headR * .4, 'chest'); this.turnBone('head', c.headP * .55, c.headY * .6, c.headR * .6, 'neck'); this.turnBone('jaw', c.jaw, 0, 0, 'head');

    // arms: directions in chest space
    const cq = this.wq.get(this.b.chest)!;
    this.arms.forEach((A, i) => {
      const a = i ? c.aR : c.aL, s = A.s, curl = i ? c.curlR : c.curlL, spread = i ? c.spreadR : c.spreadL;
      const D1 = v1.set(a[0] * s, a[1], a[2]).normalize(), D2 = v2.set(a[3] * s, a[4], a[5]).normalize(), P = v3.set(a[6] * s, a[7], a[8]);
      frame(q1, A.d1, A.palm, D1, P); this.world(A.up, q1.premultiply(cq)); frame(q1, A.d2, A.palm, D2, P); this.world(A.fore, q1.premultiply(cq));
      const fq = this.wq.get(A.fore)!; this.world(A.hand, q1.copy(fq).multiply(q2.setFromAxisAngle(A.side, s * (.22 - curl * .35)))); const hq = this.wq.get(A.hand)!;
      this.world(A.fing, q1.copy(hq).multiply(q2.setFromAxisAngle(A.side, -s * curl * 1.25))); this.world(A.tip, q1.copy(this.wq.get(A.fing)!).multiply(q2.setFromAxisAngle(A.side, -s * (curl * 1.3 + .08)))); this.world(A.thumb, q1.copy(hq).multiply(q2.setFromAxisAngle(A.palm, s * (spread * .35 - curl * .5))));
    });

    // legs: each ankle follows a flat path on the ground and a high swing, the knee is solved
    hips.updateMatrix(); const hq = this.wq.get(hips)!;
    this.legs.forEach((L, i) => {
      const u = (this.phase + i) / 2 % 1, st = .42, S = c.stride; let z: number, y: number, tilt: number;                 // foot i lands when phase + i is even
      if (u < st) { const k = u / st; z = mix(.75, -.75, k); y = .26 + .16 * ss(.72, 1, k); tilt = mix(-.18, 0, ss(0, .2, k)) + .75 * ss(.6, 1, k); }
      else { const k = (u - st) / (1 - st); z = mix(-.75, .75, ss(0, 1, k)); y = .42 * (1 - k) + .26 * k + .62 * Math.sin(k * Math.PI) * (1 - .3 * k); tilt = mix(.75, -.18, ss(.15, 1, k)) + .3 * Math.sin(k * Math.PI); }
      z = z * S; y = mix(.26, y, cl(S * 1.3)); tilt *= cl(S * 1.3);
      if (c.lift < .99) { const k = 1 - c.lift; z = mix(z, i ? -.45 : .35, k); y = mix(y, .30 + Math.max(0, c.y) + (i ? .25 : .55), k); tilt = mix(tilt, i ? .9 : .1, k); }
      const H = v1.copy(L.hip.position).applyQuaternion(hq).add(hips.position), F = v2.set(L.x, y, z).sub(H), d = Math.min(F.length(), (L.l1 + L.l2) * .995), dir = F.normalize();
      const ca = (L.l1 * L.l1 + d * d - L.l2 * L.l2) / (2 * L.l1 * d), an = Math.acos(Math.min(1, Math.max(-1, ca))), pole = v3.set(Math.sign(L.x) * .25, .15, 1).addScaledVector(dir, -v3.dot(dir)).normalize();
      const K = new THREE.Vector3().copy(dir).multiplyScalar(Math.cos(an)).addScaledVector(pole, Math.sin(an)), E = new THREE.Vector3().copy(dir).multiplyScalar(d).addScaledVector(K, -L.l1).normalize(), X = v3.set(1, 0, 0);
      frame(q1, L.d1, X, K, X); this.world(L.hip, q1); frame(q1, L.d2, X, E, X); this.world(L.knee, q1); this.world(L.foot, q1.setFromEuler(e1.set(tilt, Math.sign(L.x) * .14, 0, 'YXZ')));
    });

    // the coat lags behind the body and is blown back by the ride
    const wind = p.phase === 'horn' ? 0 : cl(p.speed) * .10, tx = -(c.chestY + c.yaw) * .08 + .014 * Math.sin(this.time * 11), ty = -this.squash * 1.6 + (air ? .06 : 0) + .012 * Math.sin(this.time * 17), tz = -wind + .02 * Math.sin(this.time * 14);
    if (wasFresh) this.sway.set(tx, ty, tz); else for (const [k, g] of [['x', tx], ['y', ty], ['z', tz]] as const) { this.swayV[k] += (130 * (g - this.sway[k]) - 11 * this.swayV[k]) * dt; this.sway[k] = Math.min(.25, Math.max(-.25, this.sway[k] + this.swayV[k] * dt)); }
    return step;
  }

  /** Geometry, materials and textures are shared by all yetis and stay loaded. */
  dispose(): void { this.root.removeFromParent(); this.skeleton.dispose(); }
}
const p1 = (g: THREE.Object3D): THREE.Object3D | undefined => g.getObjectByName('fur');

import * as THREE from 'three';
import { capy as capyDef, color as colorDef, type CapyId, type HatId, type Outfit, type ScarfId } from '../../shared/roster';
import type { CapybaraAssets } from './assets';
import { MAX_SHELLS } from './assets';
import { clothUniforms, makeChartTexture, makeClothMaterial, makeFluffMaterial, type ClothUniforms } from './clothMaterial';
import type { FurUniforms } from './furMaterial';
import { TAIL_N, type Rig } from './rig';
import { Spring } from './solver';
import type { DriverPose } from './types';

/** How a hat treats the coat and the ears under it. Heights are along the ring plane normal, metres. */
interface HatFit { top: number; ear: number; earFree: number; earTilt: number; plane: [number, number, number, number]; half: number; keep: number; cap: number; minY: number; ball: [number, number, number, number]; ball2x: number }
const RING: [number, number, number] = [0, .811, -.5851], RING_D = .9431;
const none: HatFit = { top: 0, ear: 1, earFree: 1, earTilt: 0, plane: [0, 1, 0, 99], half: .05, keep: 1, cap: 0, minY: .9, ball: [0, 0, 0, 0], ball2x: 0 };
const HAT_FIT: Record<HatId, HatFit> = {
  none,
  bobble: { ...none, top: .18, ear: 1.16, earFree: .15, plane: [...RING, RING_D - .034], keep: .06, cap: 1 },
  headband: { ...none, earFree: .8, plane: [...RING, RING_D - .014], half: .046, keep: .06 },
  earmuffs: { ...none, top: .03, ear: .50, earFree: 0, earTilt: .15, plane: [0, 0, 1, -.060], half: .022, keep: .05, minY: 1.17, ball: [.170, 1.180, -.072, .092], ball2x: 1 },
  goggles: { ...none, top: .05, earFree: .9, plane: [...RING, RING_D + .001], half: .030, keep: .06, ball: [0, 1.200, .080, .125] },
  ushanka: { ...none, top: .07, ear: .30, earFree: 0, earTilt: .3, plane: [...RING, RING_D - .034], keep: .06, cap: 1, ball: [.20, .985, -.055, .135], ball2x: 1 },
  yuzu: { ...none, top: .16, ball: [0, 1.215, -.020, .044] },
};
const SCARF: Record<ScarfId, { n: [number, number]; seg: number; drag: number; heavy: number }> = {
  none: { n: [0, 0], seg: .09, drag: 1, heavy: 1 }, short: { n: [5, 5], seg: .078, drag: 1, heavy: 1 }, long: { n: [8, 8], seg: .118, drag: 1.15, heavy: .9 }, chunky: { n: [6, 5], seg: .100, drag: .62, heavy: 1.5 },
};
/** Knot at the nape in the bind pose (tools/blender/capy_rig.py). */
const KNOT = new THREE.Vector3(.105, .845, -.262);
const v = new THREE.Vector3(), w = new THREE.Vector3(), g = new THREE.Vector3(), air = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3(), x = new THREE.Vector3(), an = new THREE.Vector3(), q = new THREE.Quaternion(), qi = new THREE.Quaternion(), qn = new THREE.Quaternion(), M = new THREE.Matrix4();
const ID = new THREE.Matrix4(); let chart: THREE.DataTexture | null = null;
const cl = (a: number, lo: number, hi: number): number => (a < lo ? lo : a > hi ? hi : a);

export class OutfitView {
  /** Extra height for things floating above the head. */
  hatHeight = 0; earScale = 1; earFree = 1; earTilt = 0;
  private readonly u: ClothUniforms = clothUniforms();
  readonly cloth: THREE.MeshStandardMaterial; readonly fluff: THREE.MeshStandardMaterial;
  private readonly hat: THREE.SkinnedMesh; private readonly hatFur: THREE.SkinnedMesh; private readonly scarf: THREE.SkinnedMesh;
  private id: CapyId = 'miso'; private lod: 0 | 1 = 0; private o: Outfit = { hat: 'none', scarf: 'none', color: 'cherry' }; private layers = 6;
  private readonly tx = new Spring(2.3, .20); private readonly tz = new Spring(2.5, .20); private readonly ty = new Spring(3.4, .22); private readonly fl = new Spring(1.7, .24); private readonly fr = new Spring(1.8, .24); private readonly fb = new Spring(1.5, .3);
  private readonly pos = new Float32Array(TAIL_N * 6); private readonly old = new Float32Array(TAIL_N * 6); private settle = true;
  private readonly topRest = new THREE.Vector3();
  /** From the joint to the foot of the pompom: it nods around the spot where it is sewn on, never sinks in or lifts off. */
  private readonly foot = new THREE.Vector3();

  /** Small woollen things only throw a shadow close to the camera. */
  set shadows(on: boolean) { this.hat.castShadow = this.hatFur.castShadow = this.scarf.castShadow = on; }
  constructor(private readonly assets: CapybaraAssets, private readonly rig: Rig, parent: THREE.Object3D, private readonly fur: FurUniforms) {
    chart ??= makeChartTexture(); this.cloth = makeClothMaterial(assets.knit, chart, this.u); this.fluff = makeFluffMaterial(assets.tex.strand, this.u); this.u.uWind = fur.uWind; this.u.uSnow = fur.uSnow; this.u.uSinge = fur.uSinge;
    const mk = (m: THREE.Material, cast: boolean) => { const s = new THREE.SkinnedMesh(EMPTY, m); s.bind(rig.skeleton, ID); s.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .8, 0), 1.9); s.castShadow = cast; s.receiveShadow = true; s.visible = false; parent.add(s); return s; };
    this.hat = mk(this.cloth, true); this.hatFur = mk(this.fluff, true); this.scarf = mk(this.cloth, true);
    this.hatFur.onBeforeRender = this.hatFur.onBeforeShadow = () => { (this.hatFur.geometry as THREE.InstancedBufferGeometry).instanceCount = this.layers; };
  }

  setCapy(id: CapyId, lod: 0 | 1): void { this.id = id; this.lod = lod; this.settle = true; this.apply(); }
  set(o: Outfit): void { if (o.scarf !== this.o.scarf) this.settle = true; this.o = { ...o }; this.apply(); }
  setShells(k: number): void { this.layers = Math.max(this.lod ? 4 : 6, Math.min(MAX_SHELLS, k + 1)); this.u.uShells.value = this.layers; }
  setSnow(k: number): void { this.fur.uSnow.value = k; }

  private apply(): void {
    const { hat, scarf, color } = this.o, c = colorDef(color), a = this.assets, f = HAT_FIT[hat]; this.u.uMain.value.set(c.main); this.u.uLight.value.set(c.light);
    const put = (m: THREE.SkinnedMesh, name: string, shell = false) => { const geo = shell ? a.fluff(name, this.id) : a.part(name, this.id); m.visible = !!geo; m.geometry = geo ?? EMPTY; };
    put(this.hat, `hat_${hat}${this.lod}`); put(this.hatFur, `hat_${hat}_fur${this.lod}`, true); put(this.scarf, `scarf_${scarf}${this.lod}`);
    this.hatHeight = f.top; this.earScale = f.ear; this.earFree = f.earFree; this.earTilt = f.earTilt;
    const F = this.fur; F.uHatPlane.value.set(...f.plane); F.uHat.value.set(f.half, f.keep, f.cap, scarf === 'none' ? 1 : .18); F.uHatBall.value.set(...f.ball); F.uHat2.value.set(f.minY, f.ball2x, 0, 0);
    const i = this.rig.bones.indexOf(this.rig.b.topper) * 3; this.topRest.set(this.rig.rest[i], this.rig.rest[i + 1], this.rig.rest[i + 2]);
    this.foot.set(0, 0, 0); this.rig.b.topper.scale.setScalar(hat === 'bobble' ? 1.3 : 1); if (hat === 'bobble') { const m = new THREE.Box3().setFromBufferAttribute(this.hatFur.geometry.attributes.position as THREE.BufferAttribute).getCenter(w), b = this.rig.def.pos; this.foot.set(m.x - b[i], m.y - b[i + 1], m.z - b[i + 2]).addScaledVector(v.set(...RING), -.046); }
  }

  /** chestP/chestQ/neckQ: this frame's frames in the unscaled root space. */
  update(dt: number, t: number, p: DriverPose, acc: THREE.Vector3, vel: THREE.Vector3, inner: THREE.Object3D, chestP: THREE.Vector3, chestQ: THREE.Quaternion, neckQ: THREE.Quaternion): void {
    const B = this.rig.b, sp = Math.min(1.6, p.speed), h = this.o.hat;
    if (h !== 'none') {
      const yuzu = h === 'yuzu', k = yuzu ? 1 : 1.6, wob = yuzu ? .045 : .012, ax = cl(acc.x * .012, -.4, .4), az = cl(acc.z * .012, -.4, .4), lx = p.lean * .10 + p.drift * .16;
      const rx = this.tx.step(-az * k - sp * (yuzu ? .03 : .12) + wob * Math.sin(t * (yuzu ? 2.3 : 9)) - p.bounce * .20 + p.hit * .3 * Math.sin(t * 9), dt), rz = this.tz.step(ax * k - lx * (yuzu ? .8 : .5) + wob * Math.sin(t * (yuzu ? 1.7 : 7.3) + 1) + p.hit * .3 * Math.sin(t * 7 + 2), dt), ry = cl(this.ty.step(cl(-acc.y * .0012 - p.bounce * .03, -.03, .03), dt), -.03, .010);   // it may be pressed down, but never lifts off the hat
      B.topper.rotation.set(rx, yuzu ? Math.sin(t * .7) * .18 : 0, rz); B.topper.position.set(this.topRest.x + (yuzu ? -rz * .02 : 0), this.topRest.y + (yuzu ? Math.max(0, ry) + p.air * .035 : ry), this.topRest.z + (yuzu ? rx * .02 : 0));
      if (!yuzu) { B.topper.rotation.set(cl(rx, -.75, .75), 0, cl(rz, -.75, .75)); w.copy(this.foot).multiplyScalar(1.3).applyEuler(B.topper.rotation); B.topper.position.add(this.foot).sub(w); }
      if (h === 'ushanka') { const out = .06 + .10 * p.air + .05 * sp * Math.sin(t * 15), fl = this.fl.step(out + cl(-acc.x * .02 - acc.y * .008, -.3, .5) + p.bounce * .3, dt), fr = this.fr.step(out * 1.05 + cl(acc.x * .02 - acc.y * .008, -.3, .5) + p.bounce * .3, dt), fb = this.fb.step(.22 * sp + .04 * sp * Math.sin(t * 17) - cl(acc.z * .01, -.2, .2), dt); B.flapL.rotation.set(fb, 0, Math.max(-.02, fl)); B.flapR.rotation.set(fb, 0, -Math.max(-.02, fr)); }
    }
    if (this.o.scarf !== 'none') this.tails(dt, t, p, acc, vel, inner, chestP, chestQ, neckQ, sp);
  }

  /** Two chains of points, simulated in the capybara's own frame: wind, gravity, the push of the ride, and the back they lie on. */
  private tails(dt: number, t: number, p: DriverPose, acc: THREE.Vector3, vel: THREE.Vector3, inner: THREE.Object3D, chestP: THREE.Vector3, chestQ: THREE.Quaternion, neckQ: THREE.Quaternion, sp: number): void {
    const S = SCARF[this.o.scarf], P = this.pos, O = this.old, bind = this.rig.def.pos, girth = capyDef(this.id).girth, rest = this.rig.rest, bi = (nm: 'chest' | 'neck') => this.rig.bones.indexOf(this.rig.b[nm]) * 3;
    qi.setFromRotationMatrix(M.extractRotation(inner.matrixWorld)).invert(); g.set(0, -9.8 * S.heavy, 0).applyQuaternion(qi);
    // air flowing past: straight back, or along the real motion when sliding sideways
    air.copy(vel).applyQuaternion(qi); if (air.lengthSq() < 9) air.set(0, 0, 1); else air.normalize(); air.multiplyScalar(-sp * sp * 26 * S.drag); air.y += sp * 3.2 * S.drag;
    qn.copy(chestQ).multiply(neckQ).slerp(chestQ, .5); const cI = bi('chest'), nI = bi('neck');
    const sub = this.settle ? 60 : dt > .021 ? 2 : 1, hh = this.settle ? 1 / 60 : dt / sub, hx = Math.max(hh, 1 / 240), kd = Math.pow(.05, hx);
    for (let s = 0; s < sub; s++) for (let c = 0; c < 2; c++) {
      const cnt = S.n[c], o = c * TAIL_N * 3; if (!cnt) continue;
      // root of the tail follows the knot, half chest half neck
      v.copy(KNOT); v.x += c ? -.045 : .02; v.y -= .006; v.z -= .012; v.x *= girth; v.z = v.z * girth;
      an.set(v.x - bind[cI], v.y - bind[cI + 1], v.z - bind[cI + 2]).applyQuaternion(chestQ).add(chestP);
      w.set(rest[nI], rest[nI + 1], rest[nI + 2]).applyQuaternion(chestQ).add(chestP); x.set(v.x - bind[nI], v.y - bind[nI + 1], v.z - bind[nI + 2]).applyQuaternion(q.copy(chestQ).multiply(neckQ)).add(w); an.lerp(x, .5);
      if (this.settle && s === 0) for (let i = 0; i < TAIL_N; i++) { P[o + i * 3] = O[o + i * 3] = an.x + (c ? -.02 : .02) * i; P[o + i * 3 + 1] = O[o + i * 3 + 1] = an.y - S.seg * i; P[o + i * 3 + 2] = O[o + i * 3 + 2] = an.z - .02 * i; }
      for (let i = 1; i < TAIL_N; i++) {
        const k = o + i * 3, u = i / (cnt - 1), ph = t * (11 + c * 1.7) - i * (.95 + c * .1), am = sp * (5 + 15 * u) * S.drag;
        const fx = g.x + air.x - acc.x * .8 + am * Math.sin(ph) + 3 * p.hit * Math.sin(t * 13 + i) * 6, fy = g.y + air.y - acc.y * .6 + am * .55 * Math.sin(ph * 1.31 + 1 + c), fz = g.z + air.z - acc.z * .8 + am * .3 * Math.sin(ph * .8);
        const vx = (P[k] - O[k]) * kd, vy = (P[k + 1] - O[k + 1]) * kd, vz = (P[k + 2] - O[k + 2]) * kd; O[k] = P[k]; O[k + 1] = P[k + 1]; O[k + 2] = P[k + 2];
        P[k] += vx + fx * hx * hx; P[k + 1] += vy + fy * hx * hx; P[k + 2] += vz + fz * hx * hx;
      }
      for (let it = 0; it < 4; it++) {
        P[o] = an.x; P[o + 1] = an.y; P[o + 2] = an.z;
        for (let i = 1; i < TAIL_N; i++) {
          const a = o + i * 3 - 3, b = a + 3; let dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2]; const L = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-5, f = (L - S.seg) / L, wa = i === 1 ? 0 : .5; dx *= f; dy *= f; dz *= f;
          P[a] += dx * wa; P[a + 1] += dy * wa; P[a + 2] += dz * wa; P[b] -= dx * (1 - wa); P[b + 1] -= dy * (1 - wa); P[b + 2] -= dz * (1 - wa);
        }
        if (it & 1) for (let i = 1; i < TAIL_N; i++) this.collide(o + i * 3, chestP, chestQ, girth, .030 + .012 * S.heavy);
      }
    }
    this.settle = false;
    // points -> bones: Y runs up the cloth, Z is the cloth normal, carried along without twisting
    for (let c = 0; c < 2; c++) {
      const o = c * TAIL_N * 3, bones = this.rig.tails[c]; n.set(c ? .10 : -.10, .15, .98).applyQuaternion(chestQ);
      for (let i = 0; i < TAIL_N; i++) {
        const k = o + i * 3, a = i ? k - 3 : k, b = i < TAIL_N - 1 ? k + 3 : k; d.set(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]).normalize();
        n.addScaledVector(d, -n.dot(d)); if (n.lengthSq() < 1e-6) n.set(.01, 0, 1); n.normalize(); x.crossVectors(d, n); bones[i].position.set(P[k], P[k + 1], P[k + 2]); bones[i].quaternion.setFromRotationMatrix(M.makeBasis(x, d, n));
        n.applyAxisAngle(d, sp * .16 * Math.sin(t * 9 - i * .8 + c * 2)); if (!Number.isFinite(P[k])) { this.settle = true; return; }
      }
    }
  }

  /** Keeps a point outside of the back: two ellipsoids that move with the chest. */
  private collide(k: number, chestP: THREE.Vector3, chestQ: THREE.Quaternion, girth: number, pad: number): void {
    const P = this.pos, b = this.rig.def.pos, c = this.rig.bones.indexOf(this.rig.b.chest) * 3; q.copy(chestQ).invert(); v.set(P[k], P[k + 1], P[k + 2]).sub(chestP).applyQuaternion(q); v.x += b[c]; v.y += b[c + 1]; v.z += b[c + 2]; let hit = false;
    for (let e = 0; e < 3; e++) {
      const cy = e === 0 ? .30 : e === 1 ? .62 : .86, cz = e === 0 ? -.05 : e === 1 ? -.03 : -.02, rx = (e === 0 ? .375 : e === 1 ? .325 : .215) * girth + pad, ry = (e === 0 ? .30 : e === 1 ? .27 : .17) + pad, rz = (e === 0 ? .345 : e === 1 ? .268 : .205) * girth + pad;
      const dx = v.x / rx, dy = (v.y - cy) / ry, dz = (v.z - cz) / rz, l = dx * dx + dy * dy + dz * dz; if (l < 1 && l > 1e-6) { const f = 1 / Math.sqrt(l); v.set(v.x * f, cy + (v.y - cy) * f, cz + (v.z - cz) * f); hit = true; }
    }
    if (!hit) return; v.x -= b[c]; v.y -= b[c + 1]; v.z -= b[c + 2]; v.applyQuaternion(chestQ).add(chestP); P[k] = v.x; P[k + 1] = v.y; P[k + 2] = v.z;
    // friction against the coat
    this.old[k] += (P[k] - this.old[k]) * .25; this.old[k + 1] += (P[k + 1] - this.old[k + 1]) * .25; this.old[k + 2] += (P[k + 2] - this.old[k + 2]) * .25;
  }

  get fluffLayers(): number { return this.layers; }

  dispose(): void { this.cloth.dispose(); this.fluff.dispose(); }
}
const EMPTY = new THREE.BufferGeometry(); EMPTY.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); EMPTY.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(12), 4)); EMPTY.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(12), 4));

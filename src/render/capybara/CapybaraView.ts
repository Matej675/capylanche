import * as THREE from 'three';
import { capy as capyDef, type CapyId, type Outfit } from '../../shared/roster';
import { MAX_SHELLS, type CapybaraAssets } from './assets';
import { furUniforms, makeFurMaterial, type FurUniforms } from './furMaterial';
import { IDENTITY, type Identity } from './identity';
import { OutfitView } from './outfit';
import { C, HAND, FOOT, chan, clamp, crowd, elbows, foot, fromPelvis, grip, hand, hotspring, lerpInto, pelvisHand, relaxedHands, set3, sled, ss, stand, trick, type Chan } from './poses';
import { Rig } from './rig';
import { Limb, Spring } from './solver';
import type { DriverPose } from './types';

export { loadCapybaras, CapybaraAssets } from './assets';

/** Hairs per unit of uv; the uv density is even over the whole body. */
const STRAND_TILE = 14;
const EYE_SIZE = 1.30;
const EYE_AXIS_L = new THREE.Vector3(.5026, 0, -.8645), EYE_AXIS_R = new THREE.Vector3(.5026, 0, .8645), DEG = Math.PI / 180;

// scratch, shared by all views: update() is never re-entrant
const e = new THREE.Euler(0, 0, 0, 'YXZ'), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
const L0 = chan(), L1 = chan();
const damp = (k: number, dt: number): number => 1 - Math.exp(-k * dt);

const PALE = new THREE.Color('#f3e9da');
export class CapybaraView {
  /** Origin = seat point (or the ground between the feet when standing). The game moves this. */
  readonly root = new THREE.Object3D();
  /** On the right shoulder, +Z = barrel direction, origin where the tube rests. */
  readonly shoulderMount = new THREE.Object3D();
  /** 0..1 per paw (left, right): how far it is away from its rein. */
  readonly free: [number, number] = [0, 0];
  /** In the right paw: +Y = up along a held cup or handle, +Z = away from the wrist. */
  readonly rightPaw = new THREE.Object3D();
  readonly headTop = new THREE.Object3D();

  private readonly inner = new THREE.Object3D();
  private readonly rig: Rig;
  private readonly skin: THREE.SkinnedMesh;
  private readonly shell: THREE.SkinnedMesh;
  private readonly fur: FurUniforms = furUniforms();
  private readonly mats: THREE.Material[];
  private readonly wear: OutfitView;
  private readonly armL: Limb; private readonly armR: Limb; private readonly legL: Limb; private readonly legR: Limb;
  private readonly cur = chan(); private readonly base = chan(); private readonly tgt = chan(); private fresh = true;
  private id: CapyId = 'miso'; private idn: Identity = IDENTITY.miso; private eyeOpen = .5; private scale = 1; private lod: 0 | 1; private shells: number;

  // grips given by the sled, unscaled
  private readonly gL = new THREE.Vector3(); private readonly gR = new THREE.Vector3(); private hasL = false; private hasR = false; private srcL: THREE.Vector3 | null = null; private srcR: THREE.Vector3 | null = null;
  // life
  private t: number; private readonly ph: number; private seed: number;
  private blinkAt = 1; private blinkT = -1; private blinkTwice = false; private flickAt = 2; private flickT = -1; private flickSide = 1; private lookAt = 3; private idleYaw = 0; private idlePitch = 0; private gazeYaw = 0; private gazePitch = 0;
  private reactKind: 'happy' | 'nod' | 'surprised' | '' = ''; private reactT = 0;
  // follow-through
  private readonly sPitch = new Spring(2.1, .38); private readonly sRoll = new Spring(1.9, .36); private readonly sBody = new Spring(2.4, .42);
  private readonly bX = new Spring(3.0, .26); private readonly bY = new Spring(3.4, .24); private readonly bZ = new Spring(3.0, .28); private readonly eL = new Spring(4.2, .30); private readonly eR = new Spring(4.6, .30);
  private readonly pos = new THREE.Vector3(); private readonly vel = new THREE.Vector3(); private readonly acc = new THREE.Vector3(); private seen = false;
  private reach = 0; private trickI = -1; private trickW = 0; private hitW = 0; private snowReach = 0;

  constructor(private readonly assets: CapybaraAssets, capyId: CapyId, outfit: Outfit, opts: { lod: 0 | 1; shells: number }) {
    this.lod = opts.lod; this.shells = opts.shells; this.seed = (Math.random() * 1e6) | 0; this.ph = this.rnd(); this.t = this.ph * 20;
    this.root.name = 'capybara'; this.root.add(this.inner);
    this.rig = new Rig(assets.rig, this.inner);
    const mSkin = makeFurMaterial(assets.tex, this.fur, false, STRAND_TILE), mShell = makeFurMaterial(assets.tex, this.fur, true, STRAND_TILE); this.mats = [mSkin, mShell];
    const g = assets.geometry(capyId, this.lod); this.skin = new THREE.SkinnedMesh(g.skin, mSkin); this.shell = new THREE.SkinnedMesh(g.shell, mShell);
    for (const m of [this.skin, this.shell]) { m.bind(this.rig.skeleton, new THREE.Matrix4()); m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .7, .1), 1.5); this.inner.add(m); }
    this.skin.castShadow = this.skin.receiveShadow = true; this.shell.receiveShadow = true; this.shell.renderOrder = 1;
    this.armL = new Limb(this.rig, true, 1); this.armR = new Limb(this.rig, true, -1); this.legL = new Limb(this.rig, false, 1); this.legR = new Limb(this.rig, false, -1);
    this.wear = new OutfitView(assets, this.rig, this.inner, this.fur);
    this.inner.add(this.shoulderMount); this.rig.b.handR.add(this.rightPaw); this.rig.b.head.add(this.headTop);
    this.rightPaw.rotation.z = -Math.PI / 2;
    this.setCapy(capyId); this.setOutfit(outfit); this.setQuality(opts.shells, opts.lod);
  }

  private rnd(): number { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0; return ((this.seed >>> 8) & 0xffff) / 65536; }

  /** Materials that belong to this capybara alone. */
  get materials(): readonly THREE.Material[] { return [...this.mats, this.wear.cloth, this.wear.fluff]; }

  setCapy(id: CapyId): void {
    const d = capyDef(id); this.id = id; this.idn = IDENTITY[id]; this.eyeOpen = d.eyeOpen; this.scale = d.scale; this.inner.scale.setScalar(d.scale);
    const f = this.fur; f.uBase.value.set(d.fur.base); f.uBelly.value.set(d.fur.belly); f.uSnout.value.set(d.fur.snout); f.uDark.value.set(d.fur.dark); f.uMarks.value.set(this.idn.grey, this.idn.mask, this.idn.freckles, this.idn.darkEars); f.uCoat.value.set(...this.idn.coat); f.uSaddle.value = this.idn.saddle; f.uPale.value.set(d.fur.belly).lerp(PALE, .62); f.uFurLen.value = this.idn.furLen; f.uTuft.value = this.idn.tuft;
    this.rig.setBind(this.assets.bind(id)); for (const l of [this.armL, this.armR, this.legL, this.legR]) l.init();
    this.rig.b.head.scale.setScalar(this.idn.head); for (const n of ['eyeL', 'eyeR', 'lidUL', 'lidUR', 'lidDL', 'lidDR'] as const) this.rig.b[n].scale.setScalar(this.idn.eye * EYE_SIZE);
    for (const n of ['handL', 'handR'] as const) this.rig.b[n].scale.set(1.12, 1.26, 1.06);
    this.setGeometry(); this.wear.setCapy(id, this.lod); this.placeHeadTop();
  }

  setOutfit(o: Outfit): void { this.wear.set(o); this.placeHeadTop(); }

  private placeHeadTop(): void { this.headTop.position.set(0, .28 + this.wear.hatHeight, -.02); }

  private setGeometry(): void { const g = this.assets.geometry(this.id, this.lod); this.skin.geometry = g.skin; this.shell.geometry = g.shell; }

  /** Shell count 0..12 and level of detail; can be changed at any time. */
  setQuality(shells: number, lod: 0 | 1): void {
    this.shells = Math.max(0, Math.min(MAX_SHELLS, Math.round(shells))); const swap = lod !== this.lod; this.lod = lod; if (swap) { this.setGeometry(); this.wear.setCapy(this.id, lod); }
    this.fur.uShells.value = Math.max(1, this.shells); this.shell.visible = this.shells > 0; this.wear.setShells(this.shells);
    // the shell geometry is shared, so the count is set right before drawing
    this.shell.onBeforeRender = () => { (this.shell.geometry as THREE.InstancedBufferGeometry).instanceCount = this.shells; };
  }

  /** The grips move while steering, and the paws go with them. */
  private reachGrips(): void { if (this.srcL) this.gL.copy(this.srcL).multiplyScalar(1 / this.scale); if (this.srcR) this.gR.copy(this.srcR).multiplyScalar(1 / this.scale); }

  /** Grip points in root space (metres, as placed on the sled); the vectors may change later. null = let go and relax. */
  setHands(left: THREE.Vector3 | null, right: THREE.Vector3 | null): void {
    this.srcL = left; this.srcR = right; this.hasL = !!left; this.hasR = !!right; this.reachGrips();
  }

  /** Where a wrist is now, in world space (after update). */
  wrist(left: boolean, out: THREE.Vector3): THREE.Vector3 { return (left ? this.rig.b.handL : this.rig.b.handR).getWorldPosition(out); }

  /** Snow on the coat 0..1. */
  setSnow(k: number): void { this.fur.uSnow.value = k; this.wear.setSnow(k); }

  react(kind: 'happy' | 'nod' | 'surprised'): void { this.reactKind = kind; this.reactT = 0; }

  update(dt: number, p: DriverPose): void {
    // standing: the soles, not the ankle joints, touch the ground
    this.inner.position.y = p.mode === 'stand' || p.mode === 'crowd' ? -0.022 * this.scale : 0;
    dt = Math.min(dt, .1); this.t += dt; const t = this.t, c = this.tgt, b = this.base;
    this.motion(dt, p);
    // ---- 1. base pose
    const onSled = p.mode === 'sled';
    if (onSled) {
      sled(b, p.posture);
      this.reachGrips(); this.handGrip(b, 1, this.hasL, this.gL); this.handGrip(b, -1, this.hasR, this.gR);
    } else if (p.mode === 'stand') { stand(b); if (this.hasL) this.handGrip(b, 1, true, this.gL); if (this.hasR) this.handGrip(b, -1, true, this.gR); } else if (p.mode === 'hotspring') hotspring(b, t); else crowd(b, t, this.ph);
    c.set(b);
    // ---- 2. riding
    if (onSled) this.ride(c, p);
    // ---- 3. trick (own weight so that it fades out by itself)
    const tw = p.trick >= 0 ? ss(0, .20, p.trickT) * (1 - ss(.74, .98, p.trickT)) : 0; if (p.trick >= 0) this.trickI = p.trick;
    this.trickW += (tw - this.trickW) * damp(22, dt); if (this.trickW > .002 && this.trickI >= 0) { trick(L0, this.trickI, p.trickT, b); if (this.trickI % 6 === 0) { this.handGrip(L0, 1, this.hasL, this.gL); this.handGrip(L0, -1, this.hasR, this.gR); } lerpInto(c, L0, this.trickW); }
    // ---- 4. actions and feelings
    this.actions(c, p);
    this.reaction(c, dt);
    // ---- 5. ease every channel; paws on a grip and fast actions follow quicker
    const cur = this.cur;
    if (this.fresh) { cur.set(c); this.fresh = false; } else {
      const kb = damp(p.trick >= 0 ? 16 : 11, dt), kh = damp(p.hit > .05 || p.throwT >= 0 ? 30 : 17, dt), kf = damp(14, dt);
      for (let i = 0; i < C.HL; i++) cur[i] += (c[i] - cur[i]) * kb;
      for (let i = C.HL; i < C.FL; i++) cur[i] += (c[i] - cur[i]) * kh;
      for (let i = C.FL; i < C.LID; i++) cur[i] += (c[i] - cur[i]) * kf;
      for (let i = C.LID; i < C.N; i++) cur[i] += (c[i] - cur[i]) * kf;
    }
    this.solve(dt, p);
    this.wear.update(dt, t, p, this.acc, this.vel, this.inner, CP, CQ, this.rig.b.neck.quaternion);
    // ---- 6. fur
    const f = this.fur; f.uSinge.value += (p.singed - f.uSinge.value) * damp(10, dt); f.uTime.value = t;
    const wind = Math.min(1.6, p.speed) * (onSled ? 1 : 0), w = f.uWind.value, gust = Math.sin(t * 13) * .5 + Math.sin(t * 21.7) * .5;
    v0.set(clamp(-this.acc.x * .010, -.4, .4) + .10 * wind * gust, clamp(-this.acc.y * .008, -.4, .4) + .06 * wind * Math.sin(t * 17), -.42 * wind - clamp(this.acc.z * .008, -.3, .3)); w.lerp(v0, damp(9, dt));
  }

  /** World motion of the seat -> acceleration in the capybara's own frame. */
  private motion(dt: number, p: DriverPose): void {
    const m = this.root.matrixWorld; v0.setFromMatrixPosition(m); if (dt < 1e-5) return;
    if (!this.seen) { this.pos.copy(v0); this.seen = true; }
    v1.subVectors(v0, this.pos).multiplyScalar(1 / dt); this.pos.copy(v0);
    if (v1.lengthSq() > 90 * 90) { v1.copy(this.vel); }                              // teleport
    v2.subVectors(v1, this.vel).multiplyScalar(1 / dt); this.vel.copy(v1); if (v2.lengthSq() > 160 * 160) v2.setLength(160);
    q0.setFromRotationMatrix(m).invert(); v2.applyQuaternion(q0); this.acc.lerp(v2, damp(18, dt));
  }

  private handGrip(c: Chan, s: 1 | -1, has: boolean, g: THREE.Vector3): void { if (has) { grip(c, s, g.x * s, g.y, g.z); elbows(c, s, .32); } else { relaxedHands(L1); lerpInto(c, L1, 1, s > 0 ? C.HL : C.HR, (s > 0 ? C.HL : C.HR) + HAND); } }

  private ride(c: Chan, p: DriverPose): void {
    const t = this.t, sp = Math.min(1.6, p.speed), lean = clamp(p.lean), dr = clamp(p.drift), ad = Math.abs(dr), st = clamp(p.steer);
    // road buzz grows with speed
    const bz = sp * (1 - p.air) * .5; c[C.P + 1] += bz * (.006 * Math.sin(t * 31 + this.ph) + .004 * Math.sin(t * 47)); c[C.PR + 2] += bz * .010 * Math.sin(t * 23);
    c[C.PR + 2] += lean * .13 + st * .04 + dr * .20; c[C.S + 2] += lean * .22 + st * .08 + dr * .30; c[C.P] -= lean * .025 + dr * .075; c[C.PR + 1] -= st * .05 + dr * .12; c[C.S + 1] -= st * .14 + dr * .24; c[C.S] += ad * .16 + Math.abs(lean) * .04;
    c[C.H + 1] -= st * .30 + lean * .10 + dr * .42; c[C.H + 2] += lean * .10 + dr * .16; c[C.H] += .06 * ad;
    // in the tub the feet stay under water, in front of the belly
    if (p.inside) for (const o of [C.FL, C.FR]) { c[o] *= .55; c[o + 2] -= .20; c[o + 3] *= .4; }
    // the inside knee opens and the outside foot braces
    for (const s of [1, -1]) { const o = s > 0 ? C.FL : C.FR, inside = -s * dr; c[o] += s * .05 * Math.max(0, inside); c[o + 1] += .03 * Math.max(0, inside); c[o + 2] += .03 * Math.max(0, -inside) - .05 * Math.max(0, inside); c[o + 3] += s * .6 * Math.max(0, inside); }
    // in a drift the inside paw trails through the snow beside the sled, elbow bent: a straight arm in the air looked like a signpost
    if (ad > .04) { const s = dr > 0 ? -1 : 1, o = s > 0 ? C.HL : C.HR; L1.set(c); hand(L1, s, .60, .17 + .020 * Math.sin(t * 7.3) + .010 * Math.sin(t * 19), -.02 + .025 * Math.sin(t * 5.1), .75, .35, -.55, .90, .30, .22, -.18, .50, -.85, -.12); lerpInto(c, L1, ss(.18, .70, ad) * (1 - p.air) * (1 - p.aim), o, o + HAND); }
    // a trick is pure bliss, a deep drift a matter of concentration: small changes, the face stays calm
    if (this.trickW > .01) { c[C.SMILE] += 1.0 * this.trickW; c[C.LID] += .42 * this.trickW; } c[C.BROW] += .30 * Math.abs(p.drift);
    // airborne: the seat lifts off, paws keep hold, feet dangle
    const a = p.air; if (a > 0) { c[C.P + 1] += .085 * a; c[C.P + 2] -= .02 * a; c[C.PR] += .10 * a; c[C.S] += .10 * a; c[C.H] -= .06 * a; for (const s of [1, -1]) { const o = s > 0 ? C.FL : C.FR; c[o + 1] += (.10 + .025 * Math.sin(t * 9 + s * 1.3)) * a; c[o] += s * .045 * a; c[o + 2] -= .035 * a; } c[C.EARS] += .5 * a; }
    // boosting: chest on the knees, chin low, ears flat
    const k = p.tuck; if (k > 0) { c[C.PR] += .16 * k; c[C.S] += .52 * k; c[C.P + 2] -= .05 * k; c[C.P + 1] -= .01 * k; c[C.H] += .03 * k; c[C.EARS] -= .9 * k; c[C.PUFF] += (.42 + .30 * Math.sin(t * 31) + .16 * Math.sin(t * 47.3)) * k; c[C.LID] += .30 * k; }
    // braking: leaning back, reins tight, heels dug into the snow where the sled leaves room for them
    const q = p.brake ?? 0; if (q > .002) {
      c[C.PR] -= .13 * q; c[C.S] -= .34 * q; c[C.P + 2] -= .045 * q; c[C.H] += .10 * q; c[C.EARS] += .35 * q; c[C.LID] += .22 * q; c[C.PR + 2] += .012 * q * Math.sin(t * 38);
      const room = p.posture === 'sit' && !p.inside ? 1 : .2; for (const s of [1, -1]) { const o = s > 0 ? C.FL : C.FR; c[o] += s * .13 * q * room; c[o + 1] -= .10 * q * room; c[o + 2] += (.07 + .012 * Math.sin(t * 33 + s)) * q * room; }
    }
    c[C.EARS] -= .30 * Math.max(0, sp - .4); c[C.LID] += .10 * Math.max(0, sp - .5);
  }

  private actions(c: Chan, p: DriverPose): void {
    const t = this.t;
    // aiming: right paw on the grip under the tube (solve() puts it there), left paw stays on the reins, chest and head turn with the barrel, one eye shut
    if (p.aim > .002) {
      const w = p.aim; L1.set(c); L1[C.S] = c[C.S] * .5 - .02; const y = clamp(p.aimYaw, -.8, .8); L1[C.S + 1] = .06 + y * .85; L1[C.H] = .05; L1[C.H + 1] = y * .75 - .05; L1[C.H + 2] = .10; hand(L1, -1, .345, .62, .32, .9, -.7, -.3, .10, .75, .60, .95, .10, -.2, .95);
      lerpInto(c, L1, w, C.S, C.HL); lerpInto(c, L1, w, C.HR, C.HR + HAND); c[C.BROW] += .35 * w;
    }
    if (p.throwT >= 0) {
      const k = p.throwT, on = ss(0, .10, k) * (1 - ss(.82, 1, k)), wind = 1 - ss(.30, .46, k), th = ss(.32, .50, k); L1.set(c);
      hand(L1, -1, .40 * wind + .20 * th, 1.02 * wind + (.98 - .42 * ss(.5, .75, k)) * th, -.26 * wind + (.56 + .04 * Math.sin(k * 6)) * th, .9, .2, -.4, .05, .85 * wind - .2 * th, -.5 * wind + .95 * th, .6, -.2 * wind + .6 * th, -.5, .7 - 1.0 * ss(.40, .48, k));
      L1[C.S + 1] += -.50 * wind + .38 * th; L1[C.S] += -.16 * wind + .24 * th; L1[C.H] -= .04; lerpInto(c, L1, on, C.S, C.H + 3); lerpInto(c, L1, on, C.HR, C.HR + HAND);
    }
    if (p.sipT >= 0) {
      const k = p.sipT, up = ss(.04, .26, k) * (1 - ss(.80, .98, k)), sip = ss(.24, .36, k) * (1 - ss(.72, .82, k)); L1.set(c); L1[C.H] = -.05 - .13 * sip; L1[C.S] -= .10; L1[C.H + 1] *= .3; this.atMouth(L1, .075, -.215, .105, false); lerpInto(c, L1, up, C.S, C.H + 3); lerpInto(c, L1, up, C.HR, C.HR + HAND);
      c[C.LID] += .75 * sip; c[C.PUFF] -= .35 * sip * (.6 + .4 * Math.sin(t * 9)); c[C.SMILE] += .5 * ss(.76, .9, k) * (1 - ss(.94, 1, k)); c[C.JAW] += .10 * sip;
    }
    if (p.hornT >= 0) {
      const k = p.hornT, up = ss(.03, .22, k) * (1 - ss(.84, 1, k)), blow = ss(.22, .34, k) * (1 - ss(.78, .88, k)); L1.set(c); L1[C.H] = -.22 - .12 * blow; L1[C.S] -= .22; L1[C.H + 1] *= .2; this.atMouth(L1, .06, -.17, .16, true); lerpInto(c, L1, up, C.S, C.H + 3); lerpInto(c, L1, up, C.HR, C.HR + HAND);
      c[C.PUFF] += blow * (1.0 + .12 * Math.sin(t * 40)); c[C.JAW] += .22 * blow; c[C.LID] += .35 * blow; c[C.EARS] -= .5 * blow;
    }
    if (p.wave > .002) {
      const w = ss(0, 1, p.wave), s = 1; L1.set(c); const o = C.HL; hand(L1, s, .50 + .11 * Math.sin(t * 9), 1.12 + .03 * Math.cos(t * 18), .14, .9, -.6, -.1, .25 + .55 * Math.sin(t * 9), 1, .12, 0, .1, -1, -.15); lerpInto(c, L1, w, o, o + HAND); c[C.SMILE] += .75 * w; c[C.LID] += .18 * w; c[C.H] -= .10 * w; c[C.H + 2] -= .08 * w;
    }
    if (p.celebrate > .002) {
      const w = ss(0, 1, p.celebrate), h = t * 7.2 + this.ph * 6, hop = Math.max(0, Math.sin(h)), yb = p.mode === 'sled' ? 0 : c[C.P + 1]; L1.set(c);
      // paws stay below the shoulders: raised higher, the loose skin would stretch into wings and hide the face
      const style = Math.abs(p.cheer) % 4;
      if (style < 3) for (const s of [1, -1]) {
        const beat = Math.sin(h + (s > 0 ? 0 : Math.PI));
        if (style === 0) hand(L1, s, .47 + .03 * beat, .74 + yb + .10 * beat, .34, .9, -.7, -.3, .45, .9, .35, .3 * s, .2, -.9, .8);
        else if (style === 1) { if (s > 0) hand(L1, s, .50 + .04 * Math.sin(h), (p.mode === 'stand' ? 1.02 : .80) + yb + .09 * Math.sin(h), .22, .9, -.7, -.2, .25 + .2 * Math.sin(h), 1, .15, .1, .1, -1, .8); else hand(L1, s, .14, .56 + yb, .44, 1, -.5, .1, -.8, .1, .4, 0, 1, .3, .5); }
        else hand(L1, s, .08 + .12 * (.5 + .5 * Math.sin(h * 1.6)), .60 + yb + .03 * Math.sin(h * .8), .50, .9, -.8, .1, -.1, .8, .6, -.9 * s, 0, 0, .15);
      }
      L1[C.P + 1] += .075 * hop; L1[C.PR + 2] += .07 * Math.sin(h * .5); L1[C.H] = (p.mode === 'stand' ? .10 : -.14) + .05 * Math.sin(h); L1[C.H + 2] = .06 * Math.sin(h * .5); if (p.mode === 'stand') for (const o of [C.FL, C.FR]) L1[o + 1] += .045 * hop;
      lerpInto(c, L1, w, 0, C.LID); c[C.SMILE] += 1.0 * w; c[C.JAW] += (.30 + .15 * Math.sin(h * .7)) * w; c[C.LID] += (p.mode === 'stand' ? -.25 + .95 * ss(.55, .8, Math.sin(h * .22 + this.ph * 5)) : .82 + .22 * Math.sin(h * .35 + this.ph)) * w; c[C.EARS] += .5 * w;
    }
    if (p.sad > .002) { const w = p.sad; c[C.S] += .20 * w; c[C.H] += .26 * w; c[C.H + 1] *= 1 - .5 * w; c[C.EARS] -= .55 * w; c[C.LID] += .22 * w; c[C.SMILE] -= .8 * w; c[C.P + 1] -= .01 * w; }
    if (p.duck > .002) { const w = p.duck; c[C.S] += .62 * w; c[C.PR] += .20 * w; c[C.P + 1] -= .02 * w; c[C.H] += .34 * w; c[C.EARS] -= 1.1 * w; c[C.LID] += .30 * w; }
    if (p.angry > .002) { c[C.BROW] += p.angry; c[C.LID] += .06 * p.angry; c[C.SMILE] -= .3 * p.angry; c[C.H] += .05 * p.angry; c[C.EARS] -= .35 * p.angry; }
    // hit: everything goes limp and flails, the face does not care
    this.hitW += (p.hit - this.hitW) * .5; const w = this.hitW;
    if (w > .004) {
      L1.set(c); const f = t * 11, n = (a: number, b: number) => Math.sin(f * a + b) * .6 + Math.sin(f * a * 1.7 + b * 2.1) * .4;
      L1[C.P + 1] += .10; L1[C.PR] = .30 * n(.55, 1); L1[C.PR + 2] = .34 * n(.62, 3); L1[C.S] = .34 * n(.80, .4); L1[C.S + 1] = .4 * n(.7, 5); L1[C.S + 2] = .36 * n(.9, 2); L1[C.H] = .32 * n(.8, 1.4); L1[C.H + 1] = .35 * n(.55, 2.2); L1[C.H + 2] = .42 * n(.75, 4); L1[C.HF] = .75;
      for (const s of [1, -1]) {
        const d = s * 1.7; hand(L1, s, .56 + .16 * n(.9, d), .62 + .34 * n(1.0, d + 1), .06 + .30 * n(.8, d + 2), .4, -.4, -.8, .7, .5 * n(1.3, d), .4, .2, .8, -.4, -.15); pelvisHand(L1, s);
        foot(L1, s, .30 + .10 * n(.9, d + 4), .02 + .17 * n(1.05, d + 3), .50 + .07 * n(.8, d), .5, 1, .2, .15, .6, .7, -.2); fromPelvis(L1, s > 0 ? C.FL : C.FR, 3, .22, -.05);
      }
      lerpInto(c, L1, w, 0, C.LID); c[C.LID] += .1 * w; c[C.BROW] *= 1 - w;
    }
  }

  /** Right paw in front of the mouth, wherever the head currently is. Offsets are head space from the lips; `far` = holding something long. */
  private atMouth(c: Chan, x: number, y: number, dz: number, far: boolean): void {
    e.set(c[C.H], c[C.H + 1], c[C.H + 2]); q0.setFromEuler(e); v0.set(-x, y, .46 + this.idn.snout + dz).multiplyScalar(this.idn.head).applyQuaternion(q0); const h = this.rig.b.head;
    v1.setFromMatrixPosition(h.matrixWorld); v1.applyMatrix4(q2inv(this.inner)); if (!Number.isFinite(v1.x) || this.fresh) v1.set(0, 1, 0);
    v0.add(v1); v0.y += .03; hand(c, -1, -v0.x, v0.y, v0.z, .75, -.85, -.05, far ? -.55 : -.42, .10, far ? .35 : .55, .75, far ? .4 : .05, far ? -.2 : .35, .85);
  }

  private reaction(c: Chan, dt: number): void {
    if (!this.reactKind) return; this.reactT += dt; const t = this.reactT, k = this.reactKind;
    if (k === 'happy') { const w = ss(0, .10, t) * (1 - ss(.75, 1.05, t)); c[C.P + 1] += .055 * w * Math.abs(Math.sin(t * 9.5)); c[C.H] -= .12 * w; c[C.H + 2] += .13 * w * Math.sin(t * 9.5); c[C.SMILE] += 1.1 * w; c[C.LID] += .30 * w; c[C.EARS] += .9 * w; for (const o of [C.HL, C.HR]) c[o + 1] += .03 * w * Math.abs(Math.sin(t * 9.5)); if (t > 1.1) this.reactKind = ''; }
    else if (k === 'nod') { const w = ss(0, .08, t) * (1 - ss(.7, .95, t)); c[C.H] += .24 * w * Math.max(0, Math.sin(t * 11 - .3)); c[C.S] += .05 * w; c[C.LID] += .35 * w; c[C.SMILE] += .4 * w; if (t > 1) this.reactKind = ''; }
    else { const w = ss(0, .05, t) * (1 - ss(.6, 1.1, t)); c[C.H] -= .16 * w; c[C.S] -= .12 * w; c[C.P + 1] += .035 * w * (1 - ss(.1, .3, t)); c[C.LID] -= .85 * w; c[C.EARS] += 1.4 * w; c[C.JAW] += .30 * w; if (t > 1.15) this.reactKind = ''; }
  }

  /** Blinks, ear flicks and slow glances at irregular times. */
  private life(dt: number, p: DriverPose): number {
    this.blinkAt -= dt; let bl = 0;
    if (this.blinkAt <= 0) { this.blinkT = 0; this.blinkTwice = !this.blinkTwice && this.rnd() < .22; this.blinkAt = this.blinkTwice ? .28 : this.idn.blink * (.35 + 1.3 * this.rnd()); }
    if (this.blinkT >= 0) { this.blinkT += dt; const b = this.blinkT; bl = ss(0, .07, b) * (1 - ss(.11, .30, b)); if (b > .31) this.blinkT = -1; }
    this.flickAt -= dt; if (this.flickAt <= 0) { this.flickT = 0; this.flickSide = this.rnd() < .5 ? 1 : -1; this.flickAt = 1.2 + 6 * this.rnd() * this.rnd(); }
    if (this.flickT >= 0) { this.flickT += dt; if (this.flickT > .32) this.flickT = -1; }
    this.lookAt -= dt; if (this.lookAt <= 0) { const far = this.rnd() < .55; this.idleYaw = far ? (this.rnd() - .5) * 1.1 : 0; this.idlePitch = far ? (this.rnd() - .45) * .22 : 0; this.lookAt = 1.6 + 4.5 * this.rnd(); }
    const calm = p.mode === 'sled' ? (1 - .85 * Math.min(1, p.speed)) * (1 - .8 * p.aim) : p.mode === 'hotspring' ? .45 : 1, k = damp(2.6, dt);
    this.gazeYaw += (this.idleYaw * calm - this.gazeYaw) * k; this.gazePitch += (this.idlePitch * calm - this.gazePitch) * k;
    return bl;
  }

  private solve(dt: number, p: DriverPose): void {
    const c = this.cur, r = this.rig, B = r.b, t = this.t, a = this.acc, blink = this.life(dt, p);
    // springs: the body lags behind every push
    const pitch = this.sPitch.step(clamp(a.z * .0065 - a.y * .006 - p.bounce * .10, -.28, .28), dt), roll = this.sRoll.step(clamp(a.x * .0075, -.24, .24), dt), sq = this.sBody.step(clamp(-a.y * .0011 - p.bounce * .035, -.07, .05), dt);
    const bx = this.bX.step(clamp(-a.x * .0011, -.045, .045), dt), by = this.bY.step(clamp(-a.y * .0012 - p.bounce * .040, -.05, .05), dt), bz = this.bZ.step(clamp(-a.z * .0010, -.04, .04), dt);
    const calmBreath = p.mode === 'hotspring' ? .75 : 1, br = Math.sin(t * (1.75 * calmBreath) + this.ph * 6), brK = p.mode === 'sled' ? 1 - .5 * Math.min(1, p.speed) : 1;
    // pelvis
    const pl = B.pelvis, o = r.rest; pl.position.set(o[0] + c[0], o[1] + c[1] + sq, o[2] + c[2]); e.set(c[3] + pitch * .25, c[4], c[5] + roll * .25); pl.quaternion.setFromEuler(e);
    B.belly.position.set(o[3] + bx, o[4] + by + .003 * br * brK, o[5] + bz + (.011 + .010 * br) * brK);
    const sx = c[6] + pitch * .55 + this.reach, sy = c[7], sz = c[8] + roll * .55;
    e.set(sx * .40, sy * .35, sz * .38); B.spine.quaternion.setFromEuler(e); e.set(sx * .42 - .012 * br * brK, sy * .45, sz * .40); B.chest.quaternion.setFromEuler(e); e.set(sx * .18, sy * .20, sz * .22); B.neck.quaternion.setFromEuler(e);
    // chest and neck frames in root space
    q0.copy(pl.quaternion); v0.copy(pl.position); v1.copy(B.spine.position).applyQuaternion(q0).add(v0); q0.multiply(B.spine.quaternion); v1.add(v2.copy(B.chest.position).applyQuaternion(q0)); q0.multiply(B.chest.quaternion);
    const chestP = CP.copy(v1), chestQ = CQ.copy(q0);
    // head: aims in root space and stays level, the neck only follows as far as it must
    const look = 1 - c[C.HF], ly = clamp(p.lookYaw * .9 + this.gazeYaw, -1.25 + 1.0 * Math.min(1, p.aim), 1.25), lp = clamp(p.lookPitch * .8 + this.gazePitch, -.6, .6);
    e.set(c[9] - lp - pitch * .8 + .010 * br, c[10] + ly * .72, c[11] + roll * .9 + ly * .03); q1.setFromEuler(e); q2.copy(chestQ).multiply(B.neck.quaternion);
    q2.invert().multiply(q1); if (look < 1) { e.set(c[9], ly * .5, c[11]); q0.setFromEuler(e); q2.slerp(q0, 1 - look); }
    const hw = Math.min(1, Math.abs(q2.w)), ha = 2 * Math.acos(hw); if (ha > 1.35) q2.slerp(Q_ID, 1 - 1.35 / ha); B.head.quaternion.copy(q2);
    // the launcher lies on the right shoulder; the paw goes to its grip wherever the barrel points
    const sm = this.shoulderMount; { const l = Math.min(1, Math.abs(p.drift) * 1.3); v1.set(-.405 + .035 * l, .118 + .11 * l, .02 * l); }   // leaning into a drift it still lies on the shoulder, not at the hip
    v1.applyQuaternion(chestQ).add(chestP); sm.position.copy(v1); e.set(clamp(-p.lookPitch * .5, -.3, .3), 0, 0); sm.quaternion.setFromEuler(e); sm.quaternion.slerp(chestQ, 1 - Math.max(.75, p.aim));
    if (p.aim > .002) { const w = p.aim * (1 - ss(.95, 1.4, Math.abs(p.aimYaw))); v2.set(Math.sin(p.aimYaw) * p.aimZ, p.aimY - .035, Math.cos(p.aimYaw) * p.aimZ).applyQuaternion(sm.quaternion).add(sm.position); c[C.HR] += (v2.x - c[C.HR]) * w; c[C.HR + 1] += (v2.y - c[C.HR + 1]) * w; c[C.HR + 2] += (v2.z - c[C.HR + 2]) * w; }
    // a rein falls when its paw is elsewhere
    this.free[0] = this.hasL ? ss(.07, .20, Math.hypot(c[C.HL] - this.gL.x, c[C.HL + 1] - this.gL.y, c[C.HL + 2] - this.gL.z)) : 0; this.free[1] = this.hasR ? ss(.07, .20, Math.hypot(c[C.HR] - this.gR.x, c[C.HR + 1] - this.gR.y, c[C.HR + 2] - this.gR.z)) : 0;
    // shoulders rise with raised paws, then the arms reach
    this.shoulder(B.clavL, 1, c[C.HL + 1], chestP); this.shoulder(B.clavR, -1, c[C.HR + 1], chestP);
    v1.copy(B.clavL.position).applyQuaternion(chestQ).add(chestP); q1.copy(chestQ).multiply(B.clavL.quaternion); this.armL.solve(v1, q1, c, C.HL, 1.25);
    v1.copy(B.clavR.position).applyQuaternion(chestQ).add(chestP); q1.copy(chestQ).multiply(B.clavR.quaternion); this.armR.solve(v1, q1, c, C.HR, 1.25);
    // out of reach: bend forward a little until the paws hold the grips
    const need = p.mode === 'sled' && this.trickW < .1 && p.hit < .1 ? Math.max(this.hasL ? this.armL.tight : 0, this.hasR && p.aim < .1 && p.sipT < 0 && p.hornT < 0 && p.throwT < 0 && Math.abs(p.drift) < .1 ? this.armR.tight : 0) : 0; this.reach = clamp(this.reach + clamp(need * 3 - (need < .001 ? .06 : 0), -.1, .3) * damp(10, dt), 0, .45);
    v1.copy(pl.position); this.legL.solve(v1, pl.quaternion, c, C.FL, 1.12); this.legR.solve(v1, pl.quaternion, c, C.FR, 1.12);
    // ---- face
    const sleepy = this.eyeOpen - c[C.LID] * .62 - .10 * c[C.BROW], open = clamp(sleepy * (1 - blink) + .0, 0, 1), wink = p.aim > .5 ? 0 : 1;
    this.lids(1, open * wink); this.lids(-1, open);
    const bw = c[C.BROW]; for (const s of ['L', 'R'] as const) { const sg = s === 'L' ? 1 : -1, br2 = B[('brow' + s) as 'browL'], ch = B[('cheek' + s) as 'cheekL'], ri = r.bones.indexOf(br2) * 3, ci = r.bones.indexOf(ch) * 3; br2.position.set(o[ri] - sg * .010 * bw, o[ri + 1] - .016 * bw + .008 * Math.max(0, -c[C.LID]), o[ri + 2] + .004 * bw); br2.rotation.set(.10 * bw, 0, -sg * .22 * bw); const sm = c[C.SMILE] * .8 + this.idn.mouth * .5, pf = c[C.PUFF]; ch.position.set(o[ci] + sg * (.030 * pf + .004 * sm), o[ci + 1] + .013 * sm + .004 * pf, o[ci + 2] - .010 * sm + .006 * pf); }
    B.jaw.rotation.set(.42 * c[C.JAW] + .006 * br, 0, 0); const sniff = Math.max(0, Math.sin(t * .37 + this.ph * 9) - .93) * 14, ni = r.bones.indexOf(B.nose) * 3; B.nose.position.set(o[ni], o[ni + 1] + .0025 * sniff * Math.sin(t * 24), o[ni + 2]);
    // ears: flick, fold back in the wind, bounce
    const fk = this.flickT >= 0 ? Math.sin(this.flickT / .32 * Math.PI) * Math.sin(this.flickT * 42) : 0, ear = c[C.EARS], flap = Math.min(1.5, p.speed) * .05 * Math.sin(t * 27);
    const el = this.eL.step(clamp(-a.y * .010 - p.bounce * .25, -.5, .5), dt), er = this.eR.step(clamp(-a.y * .010 - p.bounce * .25, -.5, .5), dt), k = this.wear.earScale * this.idn.ear, ek = this.wear.earFree;
    B.earL.rotation.set(-.55 * Math.max(0, -ear) * ek + (.15 * Math.max(0, ear)) * ek + ((this.flickSide > 0 ? .5 * fk : 0) + el * .6) * ek, 0, -this.idn.earOut * ek - .28 * Math.max(0, -ear) * ek + (flap + el) * ek - this.wear.earTilt, 'XYZ'); B.earL.scale.setScalar(k);
    B.earR.rotation.set(-.55 * Math.max(0, -ear) * ek + (.15 * Math.max(0, ear)) * ek + ((this.flickSide < 0 ? .5 * fk : 0) + er * .6) * ek, 0, this.idn.earOut * ek + .28 * Math.max(0, -ear) * ek - (flap + er) * ek + this.wear.earTilt, 'XYZ'); B.earR.scale.setScalar(k);
    // ---- attachment points
    this.rightPaw.position.set(.004, -.080, .050);
  }

  private shoulder(b: THREE.Bone, s: 1 | -1, y: number, chestP: THREE.Vector3): void { const k = ss(.05, .55, y - chestP.y); b.rotation.set(0, 0, s * .42 * k); b.position.y = this.rig.rest[this.rig.bones.indexOf(b) * 3 + 1] + .02 * k; }

  /** open 0..1 -> both lids turn about the line through the eye corners. */
  private lids(s: 1 | -1, open: number): void {
    const up = -15 + 27 * Math.pow(open, .8), lo = -14 - 24 * open, ax = s > 0 ? EYE_AXIS_L : EYE_AXIS_R, B = this.rig.b;
    (s > 0 ? B.lidUL : B.lidUR).quaternion.setFromAxisAngle(ax, (40 - up) * DEG); (s > 0 ? B.lidDL : B.lidDR).quaternion.setFromAxisAngle(ax, (-40 - lo) * DEG);
  }

  /** Numbers for budgets. */
  stats(): { triangles: number; draws: number } { let tri = 0, draws = 0; this.root.traverseVisible(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; draws++; const g = m.geometry as THREE.InstancedBufferGeometry; tri += (g.index ? g.index.count : g.attributes.position.count) / 3 * (m === this.shell ? this.shells : g.isInstancedBufferGeometry ? this.wear.fluffLayers : 1); }); return { triangles: Math.round(tri), draws }; }

  /** 0 = no shadow, 1 = body only, 2 = body, hat and scarf */
  setShadow(level: 0 | 1 | 2): void { this.skin.castShadow = level > 0; this.wear.shadows = level > 1; }
  dispose(): void { this.root.removeFromParent(); this.wear.dispose(); for (const m of this.mats) m.dispose(); this.rig.dispose(); }
}
const CP = new THREE.Vector3(), CQ = new THREE.Quaternion(), Q_ID = new THREE.Quaternion(), MI = new THREE.Matrix4();
const q2inv = (o: THREE.Object3D): THREE.Matrix4 => MI.copy(o.matrixWorld).invert();

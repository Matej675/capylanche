// The cheering crowd at the finish: many capybaras from one baked, simplified model, drawn as copies in a few calls.
// They bounce in the vertex shader, so a full grandstand costs no animation time.
import * as THREE from 'three';
import { shadeOnly } from '../render/shadows';
import { COLORS } from '../shared/roster';
import { Rng, smoothstep } from '../sim/math';
import { CapybaraView } from '../render/capybara/CapybaraView';
import { defaultPose, type DriverPose } from '../render/capybara/types';
import type { World } from '../render/world/World';
import type { Assets } from './assets';

interface Baked { body: THREE.BufferGeometry; neck: THREE.Vector3; top: THREE.Vector3 }
let baked: Baked[] | null = null;
const CAPSULE = new THREE.CapsuleGeometry(0.33, 0.62, 2, 7); CAPSULE.translate(0, 0.64, 0);
const FURRY = 4, FUR_NEAR = 12.5;   // spectators per pose with real fur, and within how many metres
// what capybaras really look like, from the most common coat to the rarest
const COATS = ['#8d5f38', '#7a4d2c', '#9d6f42', '#6a4429', '#8a6a4c', '#a87c4c', '#553a29', '#b98f5e', '#7d6655', '#c9a878'];
// four ways to cheer: both arms up, quietly pleased, waving, clapping
const POSES: Partial<DriverPose>[] = [{ celebrate: 1 }, { celebrate: 0.25 }, { wave: 1, lookPitch: 0.1 }, { mode: 'crowd' }];
const SHADE = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

/** Freezes a pose and merges close vertices: about a tenth of the triangles, enough for figures seen from ten metres and more. */
function bake(assets: Assets, pose: Partial<DriverPose>, CELL: number, fine = 0.8): Baked {
  const v = new CapybaraView(assets.capys, 'miso', { hat: 'none', scarf: 'none', color: 'cherry' }, { lod: 1, shells: 0 }), p: DriverPose = { ...defaultPose(), mode: 'stand', ...pose };
  for (let i = 0; i < 70; i++) { v.root.updateMatrixWorld(true); v.update(1 / 60, p); }
  v.root.updateMatrixWorld(true); let skin: THREE.SkinnedMesh | null = null; v.root.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && !skin && !Array.isArray(m.material) && m.material.name === 'capySkin') skin = m; });
  const mesh = skin as unknown as THREE.SkinnedMesh; mesh.skeleton.update();
  const at = mesh.geometry.getAttribute('position'), ix = mesh.geometry.index!, cells = new Map<string, number>(), sum: number[][] = [], map = new Int32Array(at.count), b = new THREE.Vector3(), w = new THREE.Vector3(), nn = mesh.geometry.getAttribute('normal'), n = new THREE.Vector3(), n0 = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    b.fromBufferAttribute(at, i); const head = b.y > 0.86 ? fine : 1, k = [b.x, b.y, b.z].map(q => Math.round(q / (CELL * head))).join();
    let c = cells.get(k); if (c === undefined) { c = sum.length; cells.set(k, c); sum.push([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]); }
    mesh.getVertexPosition(i, w).applyMatrix4(mesh.matrixWorld); const s = sum[c];
    // the soft shading comes from the full model: normals of the coarse one show every fold
    mesh.applyBoneTransform(i, n0.copy(b)); mesh.applyBoneTransform(i, n.fromBufferAttribute(nn, i).multiplyScalar(0.01).add(b)); n.sub(n0).transformDirection(mesh.matrixWorld); s[8] += n.x; s[9] += n.y; s[10] += n.z;
    // darker paws, lighter belly; the face is painted per pixel from the resting position
    const nose = b.y > 1.17 && b.z < 0 ? 0.6 : 1, belly = b.z > 0.12 && b.y < 0.75 && Math.abs(b.x) < 0.22 ? 1.28 : 1;
    s[0] += w.x; s[1] += w.y; s[2] += w.z; s[3] += nose * belly * (b.y < 0.06 ? 0.55 : 1); s[4]++; s[5] += b.x; s[6] += b.y; s[7] += b.z; map[i] = c;
  }
  const pos = new Float32Array(sum.length * 3), col = new Float32Array(sum.length * 3), rest = new Float32Array(sum.length * 3), idx: number[] = [], seen = new Set<string>();
  sum.forEach((s, i) => { pos.set([s[0] / s[4], s[1] / s[4], s[2] / s[4]], i * 3); const c = s[3] / s[4]; col.set([c, c, c], i * 3); rest.set([s[5] / s[4], s[6] / s[4], s[7] / s[4]], i * 3); });
  for (let i = 0; i < ix.count; i += 3) { const t = [map[ix.getX(i)], map[ix.getX(i + 1)], map[ix.getX(i + 2)]], k = [...t].sort((x, y) => x - y).join(); if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2] || seen.has(k)) continue; seen.add(k); idx.push(...t); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('rest', new THREE.BufferAttribute(rest, 3)); g.setIndex(idx);
  const nor = new Float32Array(sum.length * 3); sum.forEach((s, i) => { const l = Math.hypot(s[8], s[9], s[10]) || 1; nor.set([s[8] / l, s[9] / l, s[10] / l], i * 3); }); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  const top = v.headTop.getWorldPosition(new THREE.Vector3()), neck = v.root.getObjectByName('neck')!.getWorldPosition(new THREE.Vector3()); v.dispose();
  // how much a vertex turns with the head, and the axis it turns around
  const hd = new Float32Array(sum.length * 3); for (let i = 0; i < sum.length; i++) hd.set([smoothstep(0.80, 0.93, rest[i * 3 + 1]), neck.x, neck.z], i * 3); g.setAttribute('aHead', new THREE.BufferAttribute(hd, 3));
  return { body: g, neck, top };
}

export class Crowd {
  /** the metres of track along which spectators can be in sight */
  readonly spans: [number, number][] = [];
  private readonly group = new THREE.Group(); private readonly time = { value: 0 }; private readonly look = { value: new THREE.Vector3() }; private readonly meshes: THREE.InstancedMesh[] = []; private readonly mats: THREE.Material[] = []; private readonly own: THREE.BufferGeometry[] = [];
  private readonly sets: { body: THREE.InstancedMesh; plain: THREE.InstancedMesh; dot: THREE.InstancedMesh; wear: THREE.InstancedMesh; knit: THREE.InstancedMesh; coat: THREE.InstancedMesh | null; m: Float32Array; c: Float32Array; w: Float32Array }[] = [];
  /** Layers of short fur on the few spectators closest to the camera, and how many of them get it. */
  private readonly layers: number; private readonly close = Array.from({ length: FURRY }, () => ({ i: 0, d: 0 }));
  constructor(world: World, assets: Assets, share: number, level: 0 | 1 | 2 = 2) {
    this.layers = [0, 4, 6][level];
    baked ??= [[0.054, 0.5], [0.115, 0.8], [0.17, 0.8]].flatMap(([cell, fine]) => POSES.map(p => bake(assets, p, cell, fine)));
    const t = world.track, m = t.main, rng = new Rng(77), at: { x: number; y: number; z: number; yaw: number }[] = [], rows = (assets.props.extra('grandstand').rows as number[][] | undefined) ?? [[0.48, 1.5]];
    for (const it of world.dressing.items) if (it.name === 'grandstand') for (const [y, z] of rows) for (let k = 0; k < 6; k++) {
      if (rng.next() > 0.92 * share) continue; const x = (k - 2.5) * 1.04 + rng.range(-0.12, 0.12), s = Math.sin(it.yaw), c = Math.cos(it.yaw);
      at.push({ x: it.x + x * c + z * s, y: it.y + y + 0.03, z: it.z - x * s + z * c, yaw: it.yaw + rng.range(-0.35, 0.35) });
    }
    // small groups further up the mountain
    for (const q of world.dressing.fans) if (rng.next() < share) { at.push(q); this.spans.push([q.s - 200, q.s + 12]); }
    this.spans.push([t.finish - 420, Infinity]);
    // two loose rows along the fence on both sides of the last metres
    for (let s = t.finish - 64; s < t.finish + 4; s += 1.55) for (const side of [-1, 1]) {
      if (rng.next() > (0.35 + 0.5 * Math.max(0, 1 - (t.finish - s) / 60)) * share) continue;
      const p = t.pointOn(m, s, side * (m.at(m.hw, s) + rng.range(2.3, 3.8)), 0); at.push({ x: p.x, y: world.terrain.height(p.x, p.z), z: p.z, yaw: m.at(m.yaw, s) + side * Math.PI / 2 + side * 0.45 + rng.range(-0.3, 0.3) });
    }
    // the street: small groups in front of the houses, looking up the road
    const solid = world.dressing.items.filter(q => q.name !== 'fence' && q.name !== 'grandstand').map(q => ({ x: q.x, z: q.z, r: (assets.props.has(q.name) ? Math.min(6.5, assets.props.bounds(q.name).radius * (q.scale ?? 1) * 0.72) : 1) + 0.5 }));
    for (let s = t.finish - 338; s < t.finish - 68; s += rng.range(5.5, 10)) {
      const side = rng.sign(); let n = 2 + rng.int(3);
      for (let k = 0; k < 9 && n > 0; k++) {
        const q = s + (k % 5 - 2) * 1.15 + rng.range(-0.2, 0.2), p = t.pointOn(m, q, side * (m.at(m.hw, q) + rng.range(2.6, 4.0)), 0); if (solid.some(o => (o.x - p.x) ** 2 + (o.z - p.z) ** 2 < o.r * o.r)) continue;
        n--; if (rng.next() > share) continue; at.push({ x: p.x, y: world.terrain.height(p.x, p.z), z: p.z, yaw: m.at(m.yaw, q) + side * Math.PI / 2 + side * 0.6 + rng.range(-0.35, 0.35) });
      }
    }
    const mat = (rough: number, face: boolean, shells = 0): THREE.MeshStandardMaterial => {
      const q = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough }); this.mats.push(q);
      q.onBeforeCompile = s => { s.uniforms.uTime = this.time; s.uniforms.uLook = this.look; s.vertexShader = 'uniform float uTime; uniform vec3 uLook; attribute vec3 aHead; varying vec4 vWool;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        // the heads follow whoever comes past
        vec3 to_ = transpose(mat3(instanceMatrix)) * (uLook - instanceMatrix[3].xyz); float id_ = fract(sin(dot(instanceMatrix[3].xz, vec2(39.35, 11.14))) * 24634.63), tw_ = clamp(atan(to_.x, max(to_.z, -0.2 * abs(to_.x))) * 0.92 + 0.16 * sin(uTime * (0.7 + id_) + id_ * 40.0), -1.05, 1.05) * aHead.x;
        mat2 turn_ = mat2(cos(tw_), -sin(tw_), sin(tw_), cos(tw_)); objectNormal.xz = turn_ * objectNormal.xz; vWool = vec4(position, id_);`).replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifndef FURRED
        transformed.xz = turn_ * (transformed.xz - aHead.yz) + aHead.yz;
        #endif
        { vec3 o = instanceMatrix[3].xyz; float h = fract(sin(dot(o.xz, vec2(12.9898, 78.233))) * 43758.5453), a = uTime * (6.2 + 3.0 * h) + h * 40.0, hop = max(0.0, sin(a)) * smoothstep(-0.7, 0.5, sin(uTime * 0.7 + h * 23.0));
          transformed.y *= 1.0 - 0.05 * max(0.0, -sin(a)); float sw = sin(a * 0.5) * 0.07 * transformed.y; transformed.x += sw; transformed.y += hop * 0.17; }`);
        if (!face) { // knitted: ribs, and on two out of three a pattern in cream
          s.fragmentShader = 'varying vec4 vWool;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
          { float a_ = atan(vWool.x, vWool.z), k_ = floor(vWool.w * 2.999), y_ = vWool.y * 26.0, zig = abs(fract(a_ * 2.23) - 0.5) * 2.0, band = k_ < 0.5 ? 0.0 : k_ < 1.5 ? smoothstep(0.35, 0.5, abs(fract(y_ * 0.5) - 0.5) * 2.0 - 0.15) : smoothstep(0.25, 0.4, abs(fract(y_ * 0.42 + zig * 0.5) - 0.5) * 2.0 - 0.2);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.78, 0.70), band * 0.85);
            // stitches: columns of little v's, one row above the other
            float cx_ = fract(a_ * 9.0), row_ = fract(vWool.y * 46.0 + abs(cx_ - 0.5) * 1.3); diffuseColor.rgb *= 0.62 + 0.50 * smoothstep(0.0, 0.42, row_) * smoothstep(1.0, 0.72, row_) * (0.70 + 0.30 * smoothstep(0.0, 0.16, min(cx_, 1.0 - cx_))); }`); return; }
        s.vertexShader = '#define FURRED\nattribute vec3 rest; varying vec3 vRest;\n' + s.vertexShader.replace('#include <begin_vertex>', `vRest = rest;
        #include <begin_vertex>
        transformed.xz = turn_ * (transformed.xz - aHead.yz) + aHead.yz;
        ${shells ? `{ vShell = float(gl_InstanceID % ${shells} + 1) / ${shells}.0; float bare = smoothstep(0.84, 0.92, rest.y) * smoothstep(0.02, 0.18, rest.z), paw = 1.0 - smoothstep(0.05, 0.12, rest.y); transformed += (objectNormal * vShell + vec3(0.0, -0.35, 0.0) * vShell * vShell) * 0.021 * (1.0 - 0.78 * max(bare, paw)); }` : ''}`);
        if (shells) s.vertexShader = 'varying float vShell;\n' + s.vertexShader;
        s.fragmentShader = `varying vec3 vRest; ${shells ? 'varying float vShell;' : ''} float cHash(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.5); }
          float cNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(cHash(i), cHash(i + vec3(1, 0, 0)), f.x), mix(cHash(i + vec3(0, 1, 0)), cHash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(cHash(i + vec3(0, 0, 1)), cHash(i + vec3(1, 0, 1)), f.x), mix(cHash(i + vec3(0, 1, 1)), cHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }\n` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
          { vec3 q = vec3(abs(vRest.x), vRest.yz); float head = smoothstep(0.84, 0.92, q.y);
            ${shells ? `vec3 g_ = vRest * vec3(118.0, 104.0, 118.0), c_ = floor(g_); float st = cHash(c_ + 3.0), rr = length(fract(g_) - 0.5); if (st * (1.0 - rr * 0.75) < vShell * 0.72) discard; diffuseColor.rgb *= (0.62 + 0.50 * vShell) * (0.86 + 0.28 * cHash(c_ + 9.0));` : ''}
            diffuseColor.rgb *= 0.74 + 0.30 * cNoise(vRest * vec3(74.0, 30.0, 74.0)) + 0.24 * cNoise(vRest * vec3(19.0, 9.0, 19.0));                                              // fur
            diffuseColor.rgb *= mix(vec3(1.0), vec3(0.52, 0.47, 0.45), head * smoothstep(0.17, 0.37, q.z));                       // muzzle
            diffuseColor.rgb *= 1.0 - 0.72 * smoothstep(0.075, 0.045, length((q - vec3(0.0, 1.10, 0.425)) * vec3(0.8, 1.0, 0.9)));  // nose
            diffuseColor.rgb *= 1.0 - 0.42 * head * smoothstep(0.012, 0.004, abs(q.y - 0.965 - 0.05 * q.x)) * smoothstep(0.24, 0.32, q.z); // mouth
            float eye = length((q - vec3(0.150, 1.112, 0.140)) * vec3(1.0, 1.15, 0.9)); diffuseColor.rgb *= 1.0 + 0.38 * smoothstep(0.086, 0.060, eye) * head; float lid = q.y - 1.127 + 0.25 * (q.z - 0.14); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.008, 0.007), smoothstep(0.052, 0.045, eye) * smoothstep(0.004, -0.004, lid)); diffuseColor.rgb *= 1.0 - 0.55 * smoothstep(0.010, 0.002, abs(lid)) * smoothstep(0.052, 0.044, eye);   // half-closed, with a heavy lid
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95), smoothstep(0.0125, 0.0070, length((q - vec3(0.158, 1.114, 0.158)) * vec3(0.8, 1.0, 1.0))));
            float nostril = length((q - vec3(0.052, 1.128, 0.43)) * vec3(1.0, 1.5, 0.35)); diffuseColor.rgb *= 1.0 - 0.8 * smoothstep(0.034, 0.018, nostril); }`); };
      if (shells) q.customProgramCacheKey = () => 'crowdShell' + shells; else q.customProgramCacheKey = () => face ? 'crowdFur' : 'crowd'; return q;
    };
    const fur = mat(0.95, true), fuzz = this.layers ? mat(0.95, true, this.layers) : null, wool = mat(0.9, false), color = new THREE.Color(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const N = POSES.length; for (let k = 0; k < N; k++) {
      const b = baked[k], simple = baked[k + N], tiny = baked[k + 2 * N];
      const list = at.filter((_, i) => (i * 7 + (i >> 2)) % N === k); if (!list.length) continue;
      // scarf and hat as one woollen piece
      const wool3 = (fine: boolean): THREE.BufferGeometry => {
        const ring = new THREE.TorusGeometry(0.262, 0.07, fine ? 6 : 4, fine ? 14 : 8).toNonIndexed(), hat = new THREE.SphereGeometry(0.215, fine ? 10 : 6, fine ? 5 : 2, 0, 6.2832, 0, 1.5).toNonIndexed(), bob = new THREE.IcosahedronGeometry(0.075, fine ? 1 : 0); ring.rotateX(Math.PI / 2 + 0.22); ring.scale(1, 1.15, 1.02); ring.translate(b.neck.x, b.neck.y - 0.02, b.neck.z + 0.045); hat.scale(1.09, 1.08, 1.20); hat.rotateX(-0.16); hat.translate(b.top.x, b.top.y - 0.085, b.top.z - 0.045); bob.translate(b.top.x, b.top.y + 0.15, b.top.z - 0.03);
        const hd: number[] = []; const g = new THREE.BufferGeometry(), parts = [ring, hat, bob], n = parts.reduce((q, p) => q + p.getAttribute('position').count, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3).fill(1); let o = 0;
        for (const p of parts) { pos.set(p.getAttribute('position').array as Float32Array, o); nor.set(p.getAttribute('normal').array as Float32Array, o); for (let q = p.getAttribute('position').count; q > 0; q--) hd.push(p === ring ? 0.25 : 1, b.neck.x, b.neck.z); if (p === bob) col.fill(1.6, o, o + p.getAttribute('position').count * 3); o += p.getAttribute('position').count * 3; p.dispose(); }
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aHead', new THREE.Float32BufferAttribute(hd, 3)); this.own.push(g); return g;
      };
      const body = new THREE.InstancedMesh(b.body, fur, list.length), wear = new THREE.InstancedMesh(wool3(true), wool, list.length), knit = new THREE.InstancedMesh(wool3(false), wool, list.length), plain = new THREE.InstancedMesh(simple.body, fur, list.length), dot = new THREE.InstancedMesh(tiny.body, fur, list.length);
      list.forEach((q, i) => {
        const s = rng.range(0.82, 1.17), w = s * rng.range(0.92, 1.12); M.compose(P.set(q.x, q.y, q.z), Q.setFromAxisAngle(up, q.yaw), S.set(w, s, w)); body.setMatrixAt(i, M); wear.setMatrixAt(i, M);
        body.setColorAt(i, color.set(COATS[Math.floor(rng.next() ** 1.25 * COATS.length)]).multiplyScalar(rng.range(0.86, 1.12))); wear.setColorAt(i, color.set(COLORS[Math.floor(rng.next() * COLORS.length)].main));
      });
      for (const q of [plain, dot, knit]) q.setColorAt(0, color); const n0 = list.length; const coat = fuzz ? new THREE.InstancedMesh(b.body, fuzz, FURRY * this.layers) : null; if (coat) { coat.setColorAt(0, color); coat.frustumCulled = false; coat.receiveShadow = true; coat.name = 'crowd'; this.meshes.push(coat); this.group.add(coat); }
      this.sets.push({ body, plain, dot, wear, knit, coat, m: body.instanceMatrix.array.slice(0, n0 * 16) as Float32Array, c: body.instanceColor!.array.slice(0, n0 * 3) as Float32Array, w: wear.instanceColor!.array.slice(0, n0 * 3) as Float32Array });
      for (const q of [body, plain, dot, wear, knit]) { q.frustumCulled = false; q.receiveShadow = true; q.name = 'crowd'; this.meshes.push(q); this.group.add(q); }
      // the shadows come from plain capsules, they are only seen as soft blobs
      const shade = new THREE.InstancedMesh(CAPSULE, SHADE, list.length); shade.instanceMatrix = new THREE.InstancedBufferAttribute((body.instanceMatrix.array as Float32Array).slice(), 16); shadeOnly(shade, true, false); shade.computeBoundingSphere(); this.meshes.push(shade); this.group.add(shade);
    }
    this.group.visible = false; world.scene.add(this.group);
  }
  /** how far the middle model reaches: further in the finish and podium pictures, where nothing else needs the time */
  reach = 26;
  get count(): number { return this.sets.reduce((n, s) => n + s.m.length / 16, 0); }
  set visible(v: boolean) { this.group.visible = v; }
  /** Is anyone to be seen from this metre of the track? */
  near(s: number): boolean { return this.spans.some(q => s > q[0] && s < q[1]); }
  /** Only those in front of the camera are drawn, and only the nearest ones in full detail. */
  update(dt: number, cam: THREE.PerspectiveCamera): void {
    this.time.value += dt; if (!this.group.visible) return; const e = cam.matrixWorld.elements, cx = e[12], cz = e[14], l = Math.hypot(e[8], e[10]) || 1, fx = -e[8] / l, fz = -e[10] / l; this.look.value.set(cx + fx * 6, e[13] - 1, cz + fz * 6); const wide = Math.tan(cam.fov * Math.PI / 360) * cam.aspect * 1.12;
    // what counts is the size in the picture, so a long lens brings the finer models out
    const zoom = Math.min(1, Math.tan(cam.fov * Math.PI / 360) / 0.66), z2 = zoom * zoom, r1 = this.reach * this.reach;
    for (const s of this.sets) {
      let a = 0, b = 0, c = 0, f = 0, w = 0, v = 0; const n = s.m.length / 16;
      for (let i = 0; i < n; i++) {
        const dx = s.m[i * 16 + 12] - cx, dz = s.m[i * 16 + 14] - cz, z = dx * fx + dz * fz, x = Math.abs(dx * fz - dz * fx); if (z < -1.5 || z > 215 || x > Math.max(0, z) * wide + 3) continue;
        const d2 = (dx * dx + dz * dz) * z2, tier = d2 < 13 * 13 ? 0 : d2 < r1 ? 1 : 2, q = tier === 0 ? s.body : tier === 1 ? s.plain : s.dot, at = tier === 0 ? a++ : tier === 1 ? b++ : c++, close = d2 < 17 * 17, wool = close ? s.wear : s.knit, dressed = d2 < 105 * 105, wa = !dressed ? 0 : close ? w++ : v++;   // so far away nobody sees a scarf
        for (let k = 0; k < 16; k++) { const e2 = s.m[i * 16 + k]; q.instanceMatrix.array[at * 16 + k] = e2; if (dressed) wool.instanceMatrix.array[wa * 16 + k] = e2; }
        for (let k = 0; k < 3; k++) { q.instanceColor!.array[at * 3 + k] = s.c[i * 3 + k]; if (dressed) wool.instanceColor!.array[wa * 3 + k] = s.w[i * 3 + k]; }
        if (s.coat && d2 < FUR_NEAR * FUR_NEAR) { let g = Math.min(f, FURRY); if (f < FURRY) f++; else if (this.close[FURRY - 1].d <= d2) g = -1; else g = FURRY - 1; if (g >= 0) { while (g > 0 && this.close[g - 1].d > d2) { this.close[g].d = this.close[g - 1].d; this.close[g].i = this.close[g - 1].i; g--; } this.close[g].d = d2; this.close[g].i = i; } }
      }
      if (s.coat) for (let g = 0; g < f; g++) { const i = this.close[g].i; for (let j = 0; j < this.layers; j++) { const o = g * this.layers + j; for (let k = 0; k < 16; k++) s.coat.instanceMatrix.array[o * 16 + k] = s.m[i * 16 + k]; for (let k = 0; k < 3; k++) s.coat.instanceColor!.array[o * 3 + k] = s.c[i * 3 + k]; } }
      s.body.count = a; s.plain.count = b; s.dot.count = c; s.wear.count = w; s.knit.count = v; if (s.coat) { s.coat.count = f * this.layers; s.coat.visible = f > 0; if (f) { s.coat.instanceMatrix.needsUpdate = true; s.coat.instanceColor!.needsUpdate = true; } }
      for (const q of [s.body, s.plain, s.dot, s.wear, s.knit]) { q.visible = q.count > 0; q.instanceMatrix.needsUpdate = true; q.instanceColor!.needsUpdate = true; }
    }
  }
  dispose(): void { this.group.removeFromParent(); for (const m of this.meshes) m.dispose(); for (const m of this.mats) m.dispose(); for (const g of this.own) g.dispose(); }
}

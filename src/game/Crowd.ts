// The cheering crowd at the finish: many capybaras from one baked, simplified model, drawn as copies in a few calls.
// They bounce in the vertex shader, so a full grandstand costs no animation time.
import * as THREE from 'three';
import { CAPYS, COLORS } from '../shared/roster';
import { Rng } from '../sim/math';
import { CapybaraView } from '../render/capybara/CapybaraView';
import { defaultPose } from '../render/capybara/types';
import type { World } from '../render/world/World';
import type { Assets } from './assets';

interface Baked { body: THREE.BufferGeometry; neck: THREE.Vector3; top: THREE.Vector3 }
let baked: Baked[] | null = null;
const CAPSULE = new THREE.CapsuleGeometry(0.33, 0.62, 2, 7); CAPSULE.translate(0, 0.64, 0);
const SHADE = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });

/** Freezes a pose and merges close vertices: about a tenth of the triangles, enough for figures seen from ten metres and more. */
function bake(assets: Assets, celebrate: number): Baked {
  const v = new CapybaraView(assets.capys, 'miso', { hat: 'none', scarf: 'none', color: 'cherry' }, { lod: 1, shells: 0 }), p = { ...defaultPose(), mode: 'stand' as const, celebrate };
  for (let i = 0; i < 70; i++) { v.root.updateMatrixWorld(true); v.update(1 / 60, p); }
  v.root.updateMatrixWorld(true); let skin: THREE.SkinnedMesh | null = null; v.root.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && !skin && !Array.isArray(m.material) && m.material.name === 'capySkin') skin = m; });
  const mesh = skin as unknown as THREE.SkinnedMesh; mesh.skeleton.update();
  const at = mesh.geometry.getAttribute('position'), ix = mesh.geometry.index!, CELL = 0.08, cells = new Map<string, number>(), sum: number[][] = [], map = new Int32Array(at.count), b = new THREE.Vector3(), w = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    b.fromBufferAttribute(at, i); const head = b.y > 0.86 ? 0.8 : 1, k = [b.x, b.y, b.z].map(q => Math.round(q / (CELL * head))).join();
    let c = cells.get(k); if (c === undefined) { c = sum.length; cells.set(k, c); sum.push([0, 0, 0, 0, 0]); }
    mesh.getVertexPosition(i, w).applyMatrix4(mesh.matrixWorld); const s = sum[c];
    // darker nose, ears and paws, lighter belly
    const nose = b.y > 0.9 && b.z > 0.34 ? 0.45 : b.y > 1.17 && b.z < 0 ? 0.5 : 1, belly = b.z > 0.12 && b.y < 0.75 && Math.abs(b.x) < 0.22 ? 1.28 : 1;
    s[0] += w.x; s[1] += w.y; s[2] += w.z; s[3] += nose * belly * (b.y < 0.06 ? 0.55 : 1); s[4]++; map[i] = c;
  }
  const pos = new Float32Array(sum.length * 3), col = new Float32Array(sum.length * 3), idx: number[] = [], seen = new Set<string>();
  sum.forEach((s, i) => { pos.set([s[0] / s[4], s[1] / s[4], s[2] / s[4]], i * 3); const c = s[3] / s[4]; col.set([c, c, c], i * 3); });
  for (let i = 0; i < ix.count; i += 3) { const t = [map[ix.getX(i)], map[ix.getX(i + 1)], map[ix.getX(i + 2)]], k = [...t].sort((x, y) => x - y).join(); if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2] || seen.has(k)) continue; seen.add(k); idx.push(...t); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const top = v.headTop.getWorldPosition(new THREE.Vector3()), neck = v.root.getObjectByName('neck')!.getWorldPosition(new THREE.Vector3()); v.dispose();
  return { body: g, neck, top };
}

export class Crowd {
  private readonly group = new THREE.Group(); private readonly time = { value: 0 }; private readonly meshes: THREE.InstancedMesh[] = []; private readonly mats: THREE.Material[] = []; private readonly own: THREE.BufferGeometry[] = [];
  constructor(world: World, assets: Assets, share: number) {
    baked ??= [bake(assets, 1), bake(assets, 0.25)];
    const t = world.track, m = t.main, rng = new Rng(77), at: { x: number; y: number; z: number; yaw: number }[] = [], rows = (assets.props.extra('grandstand').rows as number[][] | undefined) ?? [[0.48, 1.5]];
    for (const it of world.dressing.items) if (it.name === 'grandstand') for (const [y, z] of rows) for (let k = 0; k < 6; k++) {
      if (rng.next() > 0.92 * share) continue; const x = (k - 2.5) * 1.04 + rng.range(-0.12, 0.12), s = Math.sin(it.yaw), c = Math.cos(it.yaw);
      at.push({ x: it.x + x * c + z * s, y: it.y + y + 0.03, z: it.z - x * s + z * c, yaw: it.yaw + rng.range(-0.35, 0.35) });
    }
    // two loose rows along the fence on both sides of the last metres
    for (let s = t.finish - 64; s < t.finish + 4; s += 1.55) for (const side of [-1, 1]) {
      if (rng.next() > (0.35 + 0.5 * Math.max(0, 1 - (t.finish - s) / 60)) * share) continue;
      const p = t.pointOn(m, s, side * (m.at(m.hw, s) + rng.range(1.9, 3.6)), 0); at.push({ x: p.x, y: world.terrain.height(p.x, p.z), z: p.z, yaw: m.at(m.yaw, s) + side * Math.PI / 2 + side * 0.45 + rng.range(-0.3, 0.3) });
    }
    const mat = (rough: number): THREE.MeshStandardMaterial => {
      const q = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough }); this.mats.push(q);
      q.onBeforeCompile = s => { s.uniforms.uTime = this.time; s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { vec3 o = instanceMatrix[3].xyz; float h = fract(sin(dot(o.xz, vec2(12.9898, 78.233))) * 43758.5453), a = uTime * (6.2 + 3.0 * h) + h * 40.0, hop = max(0.0, sin(a)) * smoothstep(-0.7, 0.5, sin(uTime * 0.7 + h * 23.0));
          transformed.y *= 1.0 - 0.05 * max(0.0, -sin(a)); float sw = sin(a * 0.5) * 0.07 * transformed.y; transformed.x += sw; transformed.y += hop * 0.17; }`); };
      q.customProgramCacheKey = () => 'crowd'; return q;
    };
    const fur = mat(0.95), wool = mat(0.9), color = new THREE.Color(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    baked.forEach((b, k) => {
      const list = at.filter((_, i) => i % 2 === k); if (!list.length) return;
      // scarf and hat as one woollen piece
      const ring = new THREE.TorusGeometry(0.235, 0.075, 6, 12).toNonIndexed(), hat = new THREE.SphereGeometry(0.215, 10, 5, 0, 6.2832, 0, 1.5).toNonIndexed(), bob = new THREE.IcosahedronGeometry(0.075, 1); ring.rotateX(Math.PI / 2 - 0.25); ring.translate(b.neck.x, b.neck.y + 0.09, b.neck.z + 0.03); hat.scale(1, 0.95, 1.08); hat.translate(b.top.x, b.top.y - 0.10, b.top.z - 0.02); bob.translate(b.top.x, b.top.y + 0.15, b.top.z - 0.03);
      const g = new THREE.BufferGeometry(), parts = [ring, hat, bob], n = parts.reduce((q, p) => q + p.getAttribute('position').count, 0), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3).fill(1); let o = 0;
      for (const p of parts) { pos.set(p.getAttribute('position').array as Float32Array, o); nor.set(p.getAttribute('normal').array as Float32Array, o); if (p === bob) col.fill(1.6, o, o + p.getAttribute('position').count * 3); o += p.getAttribute('position').count * 3; p.dispose(); }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); this.own.push(g);
      const body = new THREE.InstancedMesh(b.body, fur, list.length), wear = new THREE.InstancedMesh(g, wool, list.length);
      list.forEach((q, i) => {
        const s = rng.range(0.86, 1.12); M.compose(P.set(q.x, q.y, q.z), Q.setFromAxisAngle(up, q.yaw), S.setScalar(s)); body.setMatrixAt(i, M); wear.setMatrixAt(i, M);
        body.setColorAt(i, color.set(CAPYS[Math.floor(rng.next() * CAPYS.length)].fur.base)); wear.setColorAt(i, color.set(COLORS[Math.floor(rng.next() * COLORS.length)].main));
      });
      for (const q of [body, wear]) { q.computeBoundingSphere(); q.receiveShadow = true; q.name = 'crowd'; this.meshes.push(q); this.group.add(q); }
      // the shadows come from plain capsules, they are only seen as soft blobs
      const shade = new THREE.InstancedMesh(CAPSULE, SHADE, list.length); shade.instanceMatrix = body.instanceMatrix; shade.castShadow = true; shade.computeBoundingSphere(); this.meshes.push(shade); this.group.add(shade);
    });
    this.group.visible = false; world.scene.add(this.group);
  }
  get count(): number { return this.meshes.filter((_, i) => i % 3 === 0).reduce((n, m) => n + m.count, 0); }
  set visible(v: boolean) { this.group.visible = v; }
  update(dt: number): void { this.time.value += dt; }
  dispose(): void { this.group.removeFromParent(); for (const m of this.meshes) m.dispose(); for (const m of this.mats) m.dispose(); for (const g of this.own) g.dispose(); }
}

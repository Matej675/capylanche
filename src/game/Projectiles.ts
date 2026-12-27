// Things that fly, roll and steam: draws whatever is in the simulation's item lists. Pools, no allocation while racing.
import * as THREE from 'three';
import { ITEM } from '../tuning';
import type { Race } from '../sim/race';
import { createCrateMesh, makeItem, setGrenadeLamp, updateItemMaterials, type ItemModelId } from '../render/items/ItemModels';
import type { Effects } from '../render/fx/Effects';
import type { AudioEngine, LoopHandle } from '../audio/AudioEngine';
import type { RacerView } from './Racer';

class Pool {
  readonly all: THREE.Object3D[] = []; private n = 0;
  constructor(private readonly id: ItemModelId, private readonly parent: THREE.Object3D, first: number) { for (let i = 0; i < first; i++) this.add(); }
  private add(): THREE.Object3D { const o = makeItem(this.id); o.visible = false; this.parent.add(o); this.all.push(o); return o; }
  begin(): void { this.n = 0; }
  next(): THREE.Object3D { const o = this.all[this.n] ?? this.add(); this.n++; o.visible = true; return o; }
  end(): void { for (let i = this.n; i < this.all.length; i++) this.all[i].visible = false; }
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _u = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();

/** The harpoon's rope: a tube with RN pieces and RS sides that hangs through and whips a little. */
const RN = 18, RS = 7, _c = new THREE.Vector3(), _d = new THREE.Vector3(), _r = new THREE.Vector3(), _w = new THREE.Vector3();
function hemp(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d')!; g.fillStyle = '#c49a5e'; g.fillRect(0, 0, 64, 64);
  g.lineWidth = 9; g.strokeStyle = '#6d4c26'; for (let i = -64; i < 128; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke(); } g.lineWidth = 3; g.strokeStyle = '#efd09a'; for (let i = -52; i < 128; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
function hang(g: THREE.BufferGeometry, a: THREE.Vector3, b: THREE.Vector3, sag: number, whip: number, time: number): void {
  const p = g.getAttribute('position') as THREE.BufferAttribute, n = g.getAttribute('normal') as THREE.BufferAttribute, uv = g.getAttribute('uv') as THREE.BufferAttribute; _d.subVectors(b, a); const l = _d.length() || 1; _d.divideScalar(l); _r.set(-_d.z, 0, _d.x).normalize(); _w.crossVectors(_r, _d); let k = 0;
  for (let j = 0; j <= RN; j++) {
    const t = j / RN, q = 4 * t * (1 - t), wave = q * whip * Math.sin(t * 13 - time * 26); _c.lerpVectors(a, b, t); _c.y -= q * sag * l; _c.addScaledVector(_r, wave).addScaledVector(_w, wave * 0.6);
    for (let i = 0; i <= RS; i++, k++) { const f = i / RS * Math.PI * 2, x = Math.cos(f), y = Math.sin(f), nx = _r.x * x + _w.x * y, ny = _r.y * x + _w.y * y, nz = _r.z * x + _w.z * y; p.setXYZ(k, _c.x + nx * 0.045, _c.y + ny * 0.045, _c.z + nz * 0.045); n.setXYZ(k, nx, ny, nz); uv.setXY(k, i / RS, t * l * 3.2); }
  }
  p.needsUpdate = n.needsUpdate = uv.needsUpdate = true;
}

export class Projectiles {
  readonly group = new THREE.Group();
  private readonly rockets: Pool; private readonly grenades: Pool; private readonly springs: Pool; private readonly yuzus: Pool; private readonly hooks: Pool;
  private readonly crates: THREE.InstancedMesh; private readonly grow: Float32Array;
  private readonly ropes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = []; private readonly loops = new Map<number, LoopHandle>(); private readonly seen = new Set<number>();

  constructor(private readonly race: Race, scene: THREE.Scene, private readonly fx: Effects, private readonly audio: AudioEngine) {
    const g = this.group; scene.add(g);
    this.rockets = new Pool('rocket', g, 3); this.grenades = new Pool('grenade', g, 2); this.springs = new Pool('hotspring', g, 3); this.yuzus = new Pool('yuzu', g, 1); this.hooks = new Pool('hook', g, 2);
    this.crates = createCrateMesh(Math.max(1, race.crates.length)); this.crates.frustumCulled = false; this.crates.count = 0; g.add(this.crates); this.grow = new Float32Array(race.crates.length).fill(1);
    const rm = new THREE.MeshStandardMaterial({ map: hemp(), roughness: 0.9 });
    for (let i = 0; i < 2; i++) { const rope = new THREE.CylinderGeometry(1, 1, 1, RS, RN, true), m = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>(rope, rm); m.castShadow = true; m.visible = false; m.frustumCulled = false; g.add(m); this.ropes.push(m); }
  }

  update(dt: number, time: number, alpha: number, views: RacerView[], cam: THREE.Vector3): void {
    const it = this.race.items, L = (a: number, b: number): number => a + (b - a) * alpha; updateItemMaterials(time);
    // ---- crates: only those near the camera
    let n = 0; const cs = this.race.crates;
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i], on = c.respawn <= 0 ? 1 : 0; this.grow[i] += (on - this.grow[i]) * Math.min(1, dt * (on ? 7 : 60));
      const dx = c.x - cam.x, dz = c.z - cam.z; if (dx * dx + dz * dz > 210 * 210 || this.grow[i] < 0.02) continue;
      const g = this.grow[i]; _q.setFromEuler(_e.set(0.12 * Math.sin(time * 1.1 + i), time * 0.9 + i, 0.12 * Math.cos(time * 1.3 + i)));
      this.crates.setMatrixAt(n++, _m.compose(_v.set(c.x, c.y + 1.15 + Math.sin(time * 2.1 + i * 1.7) * 0.13, c.z), _q, _s.set(g, g, g)));
    }
    this.crates.count = n; this.crates.instanceMatrix.needsUpdate = true;
    this.seen.clear();
    this.rockets.begin();
    for (const r of it.rockets) {
      const o = this.rockets.next(), cp = Math.cos(r.pitch), dx = Math.sin(r.yaw) * cp, dy = Math.sin(r.pitch), dz = Math.cos(r.yaw) * cp; o.position.set(L(r.px, r.x), L(r.py, r.y), L(r.pz, r.z)); o.rotation.set(-r.pitch, r.yaw, time * 9, 'YXZ');
      if (dt > 0) this.fx.rocketTrail(r.uid, o.position.x, o.position.y, o.position.z, dx, dy, dz, dt); this.fx.fireGlow(o.position.x - dx * 0.7, o.position.y, o.position.z - dz * 0.7, 2.4, 0.5);
      let l = this.loops.get(r.uid); if (!l) { l = this.audio.loop('rocketFly'); this.loops.set(r.uid, l); } l.set(o.position.x, o.position.y, o.position.z, dx * r.speed, dy * r.speed, dz * r.speed); this.seen.add(r.uid);
    }
    this.rockets.end();
    this.grenades.begin(); let soon = 9;
    for (const g of it.grenades) { const o = this.grenades.next(); o.position.set(L(g.px, g.x), L(g.py, g.y) + 0.12, L(g.pz, g.z)); o.scale.setScalar(1.7); o.rotation.set(g.spin, g.uid, g.spin * 0.6); soon = Math.min(soon, g.fuse); if (dt > 0) this.fx.grenadeFuse(g.uid, o.position.x, o.position.y, o.position.z, dt); }
    this.grenades.end(); if (soon < 9) setGrenadeLamp((soon * (soon < 0.7 ? 11 : soon < 1.3 ? 6 : 3.4)) % 1 < 0.5 ? 1 : 0);
    this.springs.begin();
    for (const q of it.springs) { const o = this.springs.next(), a = Math.min(1, q.age * 4), k = a * Math.min(1, (ITEM.hotspring.life - q.age) * 1.5) * (1 + 0.12 * Math.sin(a * Math.PI)); o.position.set(q.x, q.y + 0.02, q.z); o.quaternion.setFromUnitVectors(_u, _n.set(q.nx, q.ny, q.nz)); o.scale.setScalar(Math.max(0.01, k)); if (dt > 0 && Math.hypot(q.x - cam.x, q.z - cam.z) < 130) this.fx.steam(q.x, q.y, q.z, 1.5, 0.8, dt); }
    this.springs.end();
    this.yuzus.begin();
    for (const y of it.yuzus) { const o = this.yuzus.next(); o.position.set(L(y.px, y.x), L(y.py, y.y), L(y.pz, y.z)); o.rotation.set(time * 9, time * 7, 0); o.scale.setScalar(1.25); this.fx.fireGlow(o.position.x, o.position.y, o.position.z, 1.6, 0.25, 1, 0.75, 0.15); }
    this.yuzus.end();
    this.hooks.begin(); let ri = 0;
    for (const h of it.harpoons) {
      const o = this.hooks.next(); o.position.set(L(h.px, h.x), L(h.py, h.y), L(h.pz, h.z)); views[h.owner].muzzle(_a); _b.copy(o.position).sub(_a); const l = _b.length(); if (l > 0.01) o.quaternion.setFromUnitVectors(_n.set(0, 0, 1), _b.multiplyScalar(1 / l));
      const rope = this.ropes[ri++] ?? null; if (rope) { rope.visible = true; hang(rope.geometry, _a, o.position, h.phase === 'pull' ? 0.025 : 0.09, h.phase === 'pull' ? 0.05 : 0.12, time); }
      let lp = this.loops.get(-h.uid - 1); if (!lp) { lp = this.audio.loop('harpoonReel'); this.loops.set(-h.uid - 1, lp); } lp.volume = h.phase === 'pull' ? 1 : 0.35; lp.set(o.position.x, o.position.y, o.position.z); this.seen.add(-h.uid - 1);
    }
    for (; ri < this.ropes.length; ri++) this.ropes[ri].visible = false;
    this.hooks.end();
    for (const [id, l] of this.loops) if (!this.seen.has(id)) { l.stop(0.12); this.loops.delete(id); }
  }

  dispose(): void { for (const l of this.loops.values()) l.stop(0); this.loops.clear(); for (const r of this.ropes) r.geometry.dispose(); this.ropes[0].material.map?.dispose(); this.ropes[0].material.dispose(); this.crates.geometry.dispose(); this.crates.dispose(); this.group.removeFromParent(); }
}

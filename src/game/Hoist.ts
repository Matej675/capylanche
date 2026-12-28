// The rescue: whoever falls off comes back on the hook of a cable from the sky, swinging gently, and is put down on the road.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AudioEngine } from '../audio/AudioEngine';
import { RESCUE } from '../tuning';
import '../render/nearFade';

const HOOK = 2.75, FALL = 0.3;          // height of the hook above the runners, part of the rescue that is still falling
const UP = new THREE.Vector3(0, 1, 0), _y = new THREE.Quaternion(), _s = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3();

function tinted(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
  const c = new THREE.Color(color), n = g.getAttribute('position').count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g;
}
function rod(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, color: number): THREE.BufferGeometry {
  const d = _v.set(bx - ax, by - ay, bz - az), l = d.length(), g = new THREE.CylinderGeometry(r, r, l, 6, 1); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())); g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); return tinted(g, color);
}
/** Origin = the tip of the hook. */
function buildCable(): THREE.BufferGeometry {
  const cheek = new THREE.CylinderGeometry(0.24, 0.24, 0.05, 20).rotateX(Math.PI / 2), hook = new THREE.TorusGeometry(0.13, 0.036, 8, 18, Math.PI * 1.55).rotateZ(-Math.PI * 1.02);
  const parts = [rod(0, 0.78, 0, 0, 60, 0, 0.032, 0x2b3038), tinted(hook.translate(0, 0.13, 0), 0xd9a21c), rod(0, 0.26, 0, 0, 0.5, 0, 0.045, 0xd9a21c)];
  for (const z of [-0.085, 0.085]) parts.push(tinted(cheek.clone().translate(0, 0.62, z), 0xc8281e), tinted(new THREE.CylinderGeometry(0.075, 0.075, 0.03, 12).rotateX(Math.PI / 2).translate(0, 0.62, z * 1.45), 0xf4efe2));
  parts.push(tinted(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 18).rotateX(Math.PI / 2).translate(0, 0.62, 0), 0x2b3038));
  return mergeGeometries(parts)!;
}
/** Four ropes from the hook to the sled. Origin = the tip of the hook as well. */
function buildSlings(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []; for (const x of [-0.37, 0.37]) for (const z of [-0.62, 0.62]) parts.push(rod(0, 0.02, 0, x, -HOOK + 0.24, z, 0.021, 0xcdb27a)); return mergeGeometries(parts)!;
}

interface Rig { root: THREE.Group; slings: THREE.Mesh; id: number; away: number; loop: ReturnType<AudioEngine['loop']> | null }
export class Hoist {
  private readonly rigs: Rig[] = []; private readonly geo = [buildCable(), buildSlings()]; private readonly mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  constructor(private readonly scene: THREE.Object3D, private readonly audio: AudioEngine) { this.mat.name = 'hoist'; this.mat.defines = { ...this.mat.defines, NEAR_FADE: '1.40' }; this.mat.alphaToCoverage = true; this.mat.blending = THREE.CustomBlending; this.mat.blendSrc = THREE.OneFactor; this.mat.blendDst = THREE.ZeroFactor; this.mat.blendSrcAlpha = this.mat.blendDstAlpha = THREE.OneFactor; for (let i = 0; i < 3; i++) this.make(); }
  private make(): Rig {
    const root = new THREE.Group(), cable = new THREE.Mesh(this.geo[0], this.mat), slings = new THREE.Mesh(this.geo[1], this.mat); root.add(cable, slings); root.visible = false; root.name = 'hoist'; cable.castShadow = slings.castShadow = true;
    this.scene.add(root); const r: Rig = { root, slings, id: -1, away: 0, loop: null }; this.rigs.push(r); return r;
  }
  /** Hangs a sled on its hook. @param root the sled as it is drawn; its place and direction are set here @param left seconds of the rescue that are left @returns true while it hangs */
  carry(id: number, root: THREE.Object3D, pos: THREE.Vector3, yaw: number, left: number): boolean {
    const u = 1 - left / RESCUE.time; if (u < FALL) return false;
    let r = this.rigs.find(q => q.id === id); if (!r) { r = this.rigs.find(q => q.id < 0) ?? this.make(); r.id = id; r.loop = this.audio.loop('rescueWinch'); }
    const t = (u - FALL) * RESCUE.time, calm = Math.exp(-1.5 * t), hy = pos.y + HOOK; r.away = 0; r.root.visible = true; r.slings.scale.setScalar(1); r.root.position.set(pos.x, hy, pos.z); r.root.quaternion.setFromAxisAngle(UP, yaw);
    _s.setFromEuler(_e.set(0.20 * calm * Math.cos(t * 5.2 + 0.4), 0.5 * calm * Math.sin(t * 3.1), 0.30 * calm * Math.sin(t * 5.2 + 0.9), 'YXZ')); r.slings.quaternion.copy(_s);
    root.quaternion.copy(_y.setFromAxisAngle(UP, yaw)).multiply(_s); root.position.set(0, -HOOK, 0).applyQuaternion(root.quaternion).add(r.root.position);
    r.loop?.set(pos.x, hy, pos.z); return true;
  }
  /** After the sled is down, the empty hook whips back up into the sky. */
  update(dt: number, busy: (id: number) => boolean): void {
    for (const r of this.rigs) {
      if (r.id < 0 || busy(r.id)) continue; if (r.away === 0) { r.loop?.stop(0.12); r.loop = null; }
      r.away += dt; r.root.position.y += (5 + 40 * r.away) * dt; const fold = Math.max(0.22, 1 - r.away * 9); r.slings.scale.set(fold, 0.35 + 0.65 * fold, fold);   // let go, the ropes fall together
      r.slings.rotation.set(Math.sin(r.away * 17) * 0.16, 0, Math.cos(r.away * 14) * 0.16); if (r.away > 0.9) { r.id = -1; r.away = 0; r.root.visible = false; }
    }
  }
  dispose(): void { for (const r of this.rigs) { r.loop?.stop(0); this.scene.remove(r.root); } for (const g of this.geo) g.dispose(); this.mat.dispose(); }
}

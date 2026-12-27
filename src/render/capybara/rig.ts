import * as THREE from 'three';

/** Joint tree. Bind rotations are identity: every bone's axes are the model axes (X left, Y up, Z forward). */
export interface RigDef { names: string[]; parent: Int16Array; pos: Float32Array }

export const TAIL_N = 8;

/** Order is fixed by tools/blender/capy_rig.py; looked up by name once per rig. */
export const BONES = [
  'pelvis', 'belly', 'spine', 'chest', 'neck', 'head', 'jaw', 'nose',
  'browL', 'cheekL', 'eyeL', 'lidUL', 'lidDL', 'earL', 'clavL', 'armL', 'foreL', 'handL', 'fingL', 'thighL', 'shinL', 'footL', 'toeL',
  'browR', 'cheekR', 'eyeR', 'lidUR', 'lidDR', 'earR', 'clavR', 'armR', 'foreR', 'handR', 'fingR', 'thighR', 'shinR', 'footR', 'toeR',
  'topper', 'flapL', 'flapR',
] as const;
export type BoneName = (typeof BONES)[number];

export class Rig {
  readonly bones: THREE.Bone[] = [];
  readonly skeleton: THREE.Skeleton;
  readonly b = {} as Record<BoneName, THREE.Bone>;
  readonly tails: THREE.Bone[][] = [[], []];
  /** Rest offsets from the parent, 3 per joint. */
  readonly rest: Float32Array;

  constructor(readonly def: RigDef, parent: THREE.Object3D) {
    const n = def.names.length; this.rest = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const b = new THREE.Bone(); b.name = def.names[i]; this.bones.push(b); }
    for (let i = 0; i < n; i++) {
      const p = def.parent[i], nm = def.names[i]; (p < 0 ? parent : this.bones[p]).add(this.bones[i]);
      if (nm.startsWith('tail')) this.tails[nm[4] === 'A' ? 0 : 1][+nm.slice(5)] = this.bones[i];
      else (this.b as Record<string, THREE.Bone>)[nm] = this.bones[i];
    }
    const inv: THREE.Matrix4[] = []; for (let i = 0; i < n; i++) inv.push(new THREE.Matrix4());
    this.skeleton = new THREE.Skeleton(this.bones, inv);
    this.setBind(def.pos);
  }

  /** New bind positions (another capybara). */
  setBind(pos: Float32Array): void {
    const { parent } = this.def;
    for (let i = 0; i < this.bones.length; i++) {
      const p = parent[i], o = i * 3;
      for (let k = 0; k < 3; k++) this.rest[o + k] = pos[o + k] - (p < 0 ? 0 : pos[p * 3 + k]);
      this.bones[i].position.set(this.rest[o], this.rest[o + 1], this.rest[o + 2]);
      this.skeleton.boneInverses[i].makeTranslation(-pos[o], -pos[o + 1], -pos[o + 2]);
    }
  }

  dispose(): void { this.skeleton.dispose(); }
}

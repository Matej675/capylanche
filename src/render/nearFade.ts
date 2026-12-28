// Things right in front of the camera turn see-through, so a rival next to the camera never blocks the view.
// With multisampling every pixel is covered by a part of its samples only: an even veil without sorting and without seeing the inside.
// Without multisampling (quality Low) racers dissolve in fine dots instead.
import * as THREE from 'three';

let ready = false;
/** Must run before the first material is compiled. Only materials that ask for it (NEAR_FADE) pay for it. */
function install(): void {
  if (ready) return; ready = true;
  THREE.ShaderChunk.clipping_planes_fragment += /* glsl */`
  #ifdef NEAR_FADE
  float nfA = 1.0;
  { float nfN = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    #ifdef NEAR_BODY
      // the whole racer has one strength, set for every frame; above 1.5 it means "no multisampling"
      if (opacity > 1.5) { if (opacity - 2.0 <= nfN + .02) discard; }
      else if (opacity < .999) nfA = opacity;
    #else
      nfA = smoothstep(2.1 * NEAR_FADE, 3.15 * NEAR_FADE, 1.0 / gl_FragCoord.w);
    #endif
    if (nfA <= .02) discard;
    #ifndef NEAR_BLEND
      nfA = (floor(nfA * 4.0) + step(nfN, fract(nfA * 4.0))) * .25; if (nfA < .1) discard;   // steps the samples can show, a trace of noise in between
    #endif
  }
  #endif
`;
  THREE.ShaderChunk.opaque_fragment = /* glsl */`
  #ifdef NEAR_FADE
    #ifdef NEAR_BLEND
      diffuseColor.a *= nfA;
    #else
      diffuseColor.a = nfA;
    #endif
  #endif
` + THREE.ShaderChunk.opaque_fragment;
}
install();

const std = (m: THREE.Material): m is THREE.MeshStandardMaterial => (m as THREE.MeshStandardMaterial).isMeshStandardMaterial;
function mark(q: THREE.MeshStandardMaterial, defines: Record<string, string>): void {
  q.defines = { ...q.defines, ...defines }; if (q.transparent) q.defines.NEAR_BLEND = ''; else q.alphaToCoverage = true; q.needsUpdate = true;
}

/** Fades by the distance of every single pixel. @param reach 1 = gone at 2.1 m, whole again at 3.15 m */
export function nearFade(root: THREE.Object3D, reach = 1): void {
  root.traverse(o => {
    const m = (o as THREE.Mesh).material; if (!m) return;
    for (const q of Array.isArray(m) ? m : [m]) if (std(q) && q.defines?.NEAR_FADE === undefined) mark(q, { NEAR_FADE: reach.toFixed(2) });
  });
}

/** A racer that fades as one piece. Materials used by several racers are copied, because each racer has a strength of its own. */
export class BodyFade {
  private readonly mats: THREE.MeshStandardMaterial[] = []; private readonly own: THREE.Material[] = []; private k = 1; private last = 1;
  constructor(root: THREE.Object3D, mine: readonly THREE.Material[]) {
    const copies = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    root.traverse(o => {
      const mesh = o as THREE.Mesh, m = mesh.material; if (!m || Array.isArray(m) || !std(m)) return;
      if (m.transparent) { if (m.defines?.NEAR_FADE === undefined) mark(m, { NEAR_FADE: '1.00' }); return; }
      let q = m; if (!mine.includes(m)) { q = copies.get(m) ?? m.clone(); if (!copies.has(m)) { copies.set(m, q); this.own.push(q); } mesh.material = q; }
      if (this.mats.includes(q)) return; this.mats.push(q); mark(q, { NEAR_FADE: '1.00', NEAR_BODY: '' });
      // while see-through, the picture's alpha stays above 1: below 1 it would mean "mirror" to the final pass
      q.blendSrc = THREE.OneFactor; q.blendDst = THREE.ZeroFactor; q.blendSrcAlpha = THREE.OneFactor; q.blendDstAlpha = THREE.OneFactor;
    });
  }
  /** @param want 0 to 1 @param samples of the picture @returns the strength now, 0 = do not draw */
  set(want: number, samples: number, dt: number): number {
    if (samples === 2 && want < 0.5 && want > 0) want = 0.5;
    this.k = dt <= 0 ? want : want > this.k ? Math.min(want, this.k + dt * 4) : Math.max(want, this.k - dt * 5);
    const v = this.k > 0.995 ? 1 : samples > 1 ? this.k : 2 + this.k; if (v === this.last) return this.k; this.last = v;
    for (const m of this.mats) { m.opacity = v; m.blending = v < 1 ? THREE.CustomBlending : THREE.NormalBlending; }
    return this.k;
  }
  dispose(): void { for (const m of this.own) m.dispose(); }
}

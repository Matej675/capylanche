// Things right in front of the camera dissolve in a fine dot pattern, so a rival next to the camera never blocks the view.
import * as THREE from 'three';

let ready = false;
/** Must run before the first material is compiled. Only materials that ask for it (NEAR_FADE) pay for it. */
function install(): void {
  if (ready) return; ready = true;
  THREE.ShaderChunk.clipping_planes_fragment += /* glsl */`
  #ifdef NEAR_FADE
  { float nfD = 1.0 / gl_FragCoord.w, nf = smoothstep(2.1 * NEAR_FADE, 3.15 * NEAR_FADE, nfD); if (nf < .999 && nf <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) + .02) discard; }
  #endif
`;
}
install();

/** @param reach 1 = gone at 2.1 m, whole again at 3.15 m */
export function nearFade(root: THREE.Object3D, reach = 1): void {
  root.traverse(o => {
    const m = (o as THREE.Mesh).material; if (!m) return;
    for (const q of Array.isArray(m) ? m : [m]) { if (!(q as THREE.MeshStandardMaterial).isMeshStandardMaterial || q.defines?.NEAR_FADE !== undefined) continue; q.defines = { ...q.defines, NEAR_FADE: reach.toFixed(2) }; q.needsUpdate = true; }
  });
}

// The big mountains around the track: a polar mesh over an eroded height map (tools/world/far.py) that starts under the edge
// of the detailed terrain and ends 9 km out. Sun shadow and occlusion are baked, so it costs one cheap draw call.
import * as THREE from 'three';
import { clamp, clamp01, lerp, smoothstep } from '../../sim/math';
import type { Terrain } from './terrain';
import type { GroundTextures } from './ground';

const SIZE = 20000;
export interface FarAssets { w: number; h: Float32Array; normal: THREE.Texture; shade: THREE.Texture }
const shared = new Map<string, Promise<FarAssets>>();
/** One copy for menus and races. */
export function loadFar(base: string, id: string, load: (url: string, srgb: boolean) => Promise<THREE.Texture>): Promise<FarAssets> {
  let p = shared.get(id); if (!p) { p = loadRange(base, id, load).catch((e: unknown) => { shared.delete(id); throw e; }); shared.set(id, p); } return p;
}
async function loadRange(base: string, id: string, load: (url: string, srgb: boolean) => Promise<THREE.Texture>): Promise<FarAssets> {
  const b = `${base}textures/world/far_${id}_`;
  const height = async (): Promise<{ w: number; h: Float32Array }> => {
    const bmp = await createImageBitmap(await (await fetch(`${b}h.png`)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(bmp, 0, 0); bmp.close();
    const d = g.getImageData(0, 0, c.width, c.height).data, h = new Float32Array(c.width * c.height); for (let i = 0; i < h.length; i++) h[i] = (d[i * 4] * 256 + d[i * 4 + 1]) / 65535 * 2600; const w = c.width; c.width = c.height = 0; return { w, h };
  };
  const [q, normal, shade] = await Promise.all([height(), load(`${b}n.webp`, false), load(`${b}s.webp`, false)]);
  shade.format = THREE.RGFormat;                                       // only sun and occlusion: half the memory
  for (const t of [normal, shade]) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.flipY = false; t.needsUpdate = true; }
  return { ...q, normal, shade };
}

/** The land the mountains must join: any height field with bounds. */
export type Inland = Pick<Terrain, 'minX' | 'maxX' | 'minZ' | 'maxZ' | 'height'>;
export function farMountains(t: Inland, a: FarAssets, tx: GroundTextures, base: number, snow: THREE.ColorRepresentation, rock: THREE.ColorRepresentation): THREE.Group {
  const M = 700, x0 = t.minX - M, x1 = t.maxX + M, z0 = t.minZ - M, z1 = t.maxZ + M, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
  const sample = (x: number, z: number): number => { const u = clamp((x - cx) / SIZE + 0.5, 0, 0.9999) * (a.w - 1), v = clamp((z - cz) / SIZE + 0.5, 0, 0.9999) * (a.w - 1), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * a.w + i; return lerp(lerp(a.h[k], a.h[k + 1], f), lerp(a.h[k + a.w], a.h[k + a.w + 1], f), g); };
  const A = 720, rows: number[] = [-60]; for (let r = 20, d = 26; r < 7600; r += d, d *= 1.031) rows.push(r);
  const n = rows.length, pos = new Float32Array((A + 1) * n * 3), blend = new Float32Array((A + 1) * n); const idx: number[] = [];
  for (let i = 0; i <= A; i++) {
    const ang = (i % A) / A * Math.PI * 2, dx = Math.cos(ang), dz = Math.sin(ang), r0 = Math.min(hx / Math.max(1e-6, Math.abs(dx)), hz / Math.max(1e-6, Math.abs(dz)));
    for (let j = 0; j < n; j++) {
      const off = Math.max(0, rows[j]), r = r0 + rows[j], x = cx + dx * r, z = cz + dz * r, k = i * n + j, f = smoothstep(0, 700, off);
      const near = f < 1 ? t.height(clamp(x, x0 + 20, x1 - 20), clamp(z, z0 + 20, z1 - 20)) : 0;
      pos[k * 3] = x; pos[k * 3 + 1] = lerp(near, base + sample(x, z), f) - (rows[j] < 0 ? 10 : 0); pos[k * 3 + 2] = z; blend[k] = clamp01(f * 1.6);
    }
  }
  for (let i = 0; i < A; i++) for (let j = 0; j < n - 1; j++) { const p = i * n + j, q = p + n; idx.push(p, q, p + 1, p + 1, q, q + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aBlend', new THREE.BufferAttribute(blend, 1)); g.setIndex(idx); g.computeVertexNormals();
  if ((g.getAttribute('normal') as THREE.BufferAttribute).getY(A) < 0) { for (let i = 0; i < idx.length; i += 3) { const q = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = q; } g.setIndex(idx); g.computeVertexNormals(); }
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  const u = { tFarN: { value: a.normal }, tFarS: { value: a.shade }, tRock: { value: tx.rockD }, tRockN: { value: tx.rockN }, tSnow: { value: tx.snow }, uC: { value: new THREE.Vector2(cx, cz) }, uTurn: { value: new THREE.Vector2(1, 0) }, cSnow: { value: new THREE.Color(snow) }, cRock: { value: new THREE.Color(rock) } };
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n attribute float aBlend; varying float vB; varying vec3 vWp; varying vec3 vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vB = aBlend; vWp = position; vWn = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n varying float vB; varying vec3 vWp; varying vec3 vWn; uniform sampler2D tFarN, tFarS, tRock, tRockN, tSnow; uniform vec2 uC, uTurn; uniform vec3 cSnow, cRock; vec3 gN; float gSun, gAo;')
      .replace('#include <color_fragment>', /* glsl */`
        vec2 fu = (vWp.xz - uC) / ${SIZE.toFixed(1)} + 0.5; vec3 fn = texture2D(tFarN, fu).xyz, fs = texture2D(tFarS, fu).xyz; vec3 V = vWn;
        vec3 mn = vec3(fn.x * 2.0 - 1.0, 0.0, fn.y * 2.0 - 1.0); mn.y = sqrt(max(0.04, 1.0 - dot(mn, mn)));
        float dist = length(vViewPosition), nearK = 1.0 - smoothstep(1500.0, 4200.0, dist), midK = 1.0 - smoothstep(4000.0, 9000.0, dist);
        vec3 b = abs(V); vec3 rk = (b.x > b.z ? texture2D(tRock, vWp.zy * vec2(0.011, 0.02)).rgb : texture2D(tRock, vWp.xy * vec2(0.011, 0.02)).rgb); vec3 sn = texture2D(tSnow, vWp.xz * 0.0091).xyz; 
        // buttresses, ledges and couloirs: the relief of a rock wall, drawn hundreds of metres large
        vec2 uL = (b.x > b.z ? vWp.zy : vWp.xy); vec3 r1 = texture2D(tRockN, uL * vec2(0.0036, 0.0021) + 0.3).xyz, r2 = texture2D(tRockN, uL * vec2(0.0105, 0.0070)).xyz, rl = r1 * 0.6 + r2 * 0.4;
        float cr_ = clamp((rl.z - 0.56) * 1.9 + 0.5, 0.0, 1.0), snowy = mix(smoothstep(0.62, 0.8, V.y), fn.z, vB); snowy = clamp(snowy + (0.42 - cr_) * 1.7 * midK * (1.0 - snowy * 0.55) + (sn.z + rk.g - 0.9) * 0.9 * nearK * (1.0 - abs(snowy * 2.0 - 1.0)), 0.0, 1.0);
        gN = normalize(mix(V, mn, vB) + vec3(sn.x - 0.5, 0.0, sn.y - 0.5) * 0.45 * nearK * mix(1.0, 0.4, snowy) + (b.x > b.z ? vec3(0.0, rl.y - 0.5, rl.x - 0.5) : vec3(rl.x - 0.5, rl.y - 0.5, 0.0)) * 2.4 * midK * mix(1.0, 0.35, snowy)); gSun = mix(1.0, fs.x, vB); gAo = mix(1.0, fs.y, vB);
        diffuseColor.rgb = mix(cRock * mix(vec3(0.30), rk, 0.5 + 0.5 * nearK) * mix(0.55, 0.20 + 0.62 * cr_, midK), cSnow * (0.86 + 0.14 * sn.z), snowy);`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(uTurn.x * gN.x + uTurn.y * gN.z, gN.y, uTurn.x * gN.z - uTurn.y * gN.x, 0.0)).xyz);')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.directDiffuse *= gSun; reflectedLight.directSpecular *= gSun; reflectedLight.indirectDiffuse *= gAo; reflectedLight.indirectSpecular *= gAo;');
  };
  mat.customProgramCacheKey = () => 'far';
  // eight slices around the horizon that share their points: only the ones in view are drawn
  const P = 8, all = g.index!.array, step = A / P * (n - 1) * 6, group = new THREE.Group(); g.computeBoundingSphere();
  for (let i = 0; i < P; i++) {
    const q = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'aBlend']) q.setAttribute(k, g.getAttribute(k)); q.setIndex(new THREE.BufferAttribute(all.slice(i * step, (i + 1) * step), 1));
    const box = new THREE.Box3(), v = new THREE.Vector3(); for (let j = i * step; j < (i + 1) * step; j += 3) box.expandByPoint(v.fromArray(pos, all[j] * 3)); q.boundingBox = box; q.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(q, mat); m.name = 'far'; m.matrixAutoUpdate = false; m.renderOrder = 3; group.add(m);
  }
  /** Menus turn the range (and its baked light) towards their own sun and move it further away. */
  group.userData.turn = (yaw: number, x: number, y: number, z: number): void => { u.uTurn.value.set(Math.cos(yaw), Math.sin(yaw)); group.rotation.y = yaw; group.position.set(x, y, z); group.updateMatrixWorld(true); for (const m of group.children) { m.matrixWorldAutoUpdate = false; m.matrixWorld.copy(group.matrixWorld); } };
  g.dispose(); return group;
}

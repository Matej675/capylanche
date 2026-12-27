// Sky dome from a compressed panorama, sharp sun with a soft halo, and image-based light from the matching small HDR.
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';

export interface SkyMeta { elevation: number; azimuth: number; horizon: [number, number, number]; zenith: [number, number, number]; clip: number; gamma: number }
export interface SkyAssets { map: THREE.Texture; env: THREE.Texture; meta: SkyMeta }
export async function loadSky(base: string, id: string, load: (url: string, srgb: boolean) => Promise<THREE.Texture>): Promise<SkyAssets> {
  const b = `${base}textures/world/`;
  const [map, env, meta] = await Promise.all([load(`${b}sky_${id}.webp`, false), new HDRLoader().loadAsync(`${b}env_${id}.hdr`), fetch(`${b}sky.json`).then(r => r.json() as Promise<Record<string, SkyMeta>>)]);
  map.wrapS = THREE.RepeatWrapping; map.wrapT = THREE.ClampToEdgeWrapping; map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
  env.mapping = THREE.EquirectangularReflectionMapping;
  return { map, env, meta: meta[id] };
}

export class Sky {
  readonly mesh: THREE.Mesh;
  /** rotation that puts the panorama's sun at the wanted heading */
  readonly rotation: number;
  readonly material: THREE.ShaderMaterial;
  constructor(readonly assets: SkyAssets, sunYaw: number, sunColor: THREE.Color, tint = new THREE.Color(1, 1, 1)) {
    // panorama direction of the sun: angle = (u - 0.5) * 2pi, dir = (cos, sin) in x, z
    const ang = (assets.meta.azimuth / 360 - 0.5) * Math.PI * 2, wx = Math.sin(sunYaw), wz = Math.cos(sunYaw);
    // rotating by t about Y maps (x, z) -> (x cos t + z sin t, z cos t - x sin t)
    this.rotation = ang - Math.atan2(wz, wx);
    const el = assets.meta.elevation * Math.PI / 180;
    this.material = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, toneMapped: false,
      uniforms: { tSky: { value: assets.map }, uRot: { value: this.rotation }, uSun: { value: new THREE.Vector3(wx * Math.cos(el), Math.sin(el), wz * Math.cos(el)) }, uSunCol: { value: sunColor }, uClip: { value: assets.meta.clip }, uGamma: { value: assets.meta.gamma }, uTint: { value: tint }, uCloud: { value: 0 }, uCloudCol: { value: new THREE.Color(0.62, 0.68, 0.78) }, uHaze: { value: new THREE.Color(...assets.meta.horizon) } },
      vertexShader: /* glsl */`varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; gl_Position.z = p.w * 0.99999; }`,
      fragmentShader: /* glsl */`
        varying vec3 vDir; uniform sampler2D tSky; uniform float uRot, uClip, uGamma, uCloud; uniform vec3 uSun, uSunCol, uTint, uCloudCol, uHaze;
        void main() {
          vec3 d = normalize(vDir); float c = cos(uRot), s = sin(uRot); vec2 q = vec2(d.x * c - d.z * s, d.z * c + d.x * s);
          float el = asin(clamp(d.y, -1.0, 1.0)) / 1.5707963; vec2 uv = vec2(atan(q.y, q.x) / 6.2831853 + 0.5, 1.0 - (1.0 - max(el, -0.06)) * 1024.0 / 1088.0);
          vec3 col = pow(textureLod(tSky, uv, 0.0).rgb, vec3(uGamma)) * uClip * uTint;
          float m = max(dot(d, uSun), 0.0); float veil = 1.0 - uCloud;
          col += uSunCol * (smoothstep(0.99975, 0.99992, m) * 60.0 * veil * veil + pow(m, 900.0) * 3.0 * veil + pow(m, 60.0) * 0.35 * veil + pow(m, 8.0) * 0.10);
          col = mix(col, mix(uHaze * 0.8, uCloudCol, smoothstep(-0.02, 0.5, d.y)) + uSunCol * pow(m, 6.0) * 0.12, uCloud * 0.86);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), this.material); this.mesh.frustumCulled = false; this.mesh.renderOrder = 50; this.mesh.name = 'sky';
  }
  /** 0 clear, 1 overcast */
  set cloud(v: number) { this.material.uniforms.uCloud.value = v; }
  /** Frees the panorama on the graphics chip as well; it is sent again when the sky is shown the next time. */
  dispose(): void { this.mesh.geometry.dispose(); this.material.dispose(); this.assets.map.dispose(); }
}

/** Prefiltered environment for reflections and ambient light. Keep and reuse: building it costs a few frames. */
export function buildEnvironment(renderer: THREE.WebGLRenderer, env: THREE.Texture): THREE.Texture {
  const p = new THREE.PMREMGenerator(renderer); const t = p.fromEquirectangular(env); p.dispose(); env.dispose(); return t.texture;
}

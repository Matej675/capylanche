import * as THREE from 'three';

/**
 * Steaming mineral water for the hot tub and the hot spring puddle. A lit MeshStandardMaterial (so fog, shadows, sun glints
 * and the environment map all work) with an analytic rippled normal, a parallax "bottom" seen through refraction, light
 * caustics and foam at the rim. Works on any flat, y-up disc centred on its own origin.
 */
export interface HotWaterOptions {
  /** Metres from the centre to the rim. */ radius: number;
  /** Apparent depth in metres. */ depth: number;
  deep: THREE.ColorRepresentation; shallow: THREE.ColorRepresentation;
  /** 0..1 foam and bubbles. */ foam: number;
  /** Ripple size, 1 = tub. */ scale: number;
  /** Irregular outline: 0 = perfect circle. */ ragged?: number;
}
export type HotWaterMaterial = THREE.MeshStandardMaterial & { userData: { water: Record<string, THREE.IUniform> } };

const uTime: THREE.IUniform<number> = { value: 0 };
export function tickHotWater(time: number): void { uTime.value = time % 3600; }

const textures = new Map<string, THREE.Texture>();
function waterTexture(base: string): THREE.Texture {
  let t = textures.get(base);
  if (!t) {
    t = new THREE.TextureLoader().load(`${base}textures/sleds/water.png`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4;
    textures.set(base, t);
  }
  return t;
}

export function createHotWater(base: string, o: HotWaterOptions): HotWaterMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0, transparent: true }) as HotWaterMaterial;
  const u: Record<string, THREE.IUniform> = {
    uWTime: uTime, uWTex: { value: waterTexture(base) }, uWDeep: { value: new THREE.Color(o.deep) }, uWShallow: { value: new THREE.Color(o.shallow) },
    uWParams: { value: new THREE.Vector4(o.radius, o.depth, o.foam, o.scale) }, uWRagged: { value: o.ragged ?? 0 },
  };
  m.userData.water = u;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWEye;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWPos = position; vWEye = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz - position;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec3 vWEye;
        uniform float uWTime, uWRagged; uniform sampler2D uWTex; uniform vec3 uWDeep, uWShallow; uniform vec4 uWParams;
        // texture: r = caustic web, g/b = slope of soft ripples, a = cloudy noise
        vec2 wSlope(vec2 p) {
          float t = uWTime; vec2 s = (texture2D(uWTex, p * 0.9 + vec2(t * 0.031, t * 0.022)).gb - 0.5) + (texture2D(uWTex, p.yx * 1.7 + vec2(-t * 0.043, t * 0.028)).gb - 0.5) * 0.7;
          return s;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 wP = vWPos.xz / uWParams.w; float wR = length(vWPos.xz) / uWParams.x;
        float wRim = wR + (texture2D(uWTex, vWPos.xz * 0.33).a - 0.5) * uWRagged;
        vec2 wS = wSlope(wP);
        // rings travelling out from the middle, where the bather sits
        float wRing = sin(length(wP) * 34.0 - uWTime * 5.0) * smoothstep(1.0, 0.25, wR) * 0.10; wS += normalize(wP + 1e-4) * wRing;
        vec3 wEye = normalize(vWEye); vec2 wBend = (-wEye.xz * 0.75 / max(wEye.y, 0.28) + wS * 1.6) * uWParams.y;
        vec2 wB = (vWPos.xz + wBend * 0.8) / uWParams.w; float wBR = length(vWPos.xz + wBend * 0.35) / uWParams.x;
        float wC = texture2D(uWTex, wB * 0.8 + vec2(uWTime * 0.02, 0.0)).r * texture2D(uWTex, wB * 1.1 - vec2(0.0, uWTime * 0.026)).r;
        float wN = texture2D(uWTex, wB * 0.45).a;
        float wShal = smoothstep(0.35, 1.02, wBR + (wN - 0.5) * 0.5);
        vec3 wCol = mix(uWDeep, uWShallow, wShal * 0.8) * (0.72 + 0.55 * wN) + uWShallow * wC * 1.5 * (0.5 + 0.5 * wShal);
        float wFn = texture2D(uWTex, wP * 1.3 + wS * 0.35 + uWTime * 0.012).a, wFc = texture2D(uWTex, wP * 2.6 - uWTime * 0.02).r;
        float wFoam = smoothstep(0.80, 1.0, wRim + (wFn - 0.5) * 0.35) * smoothstep(0.12, 0.42, wFc + wFn * 0.35);
        wFoam = max(wFoam, smoothstep(0.62, 0.78, wFn) * smoothstep(0.35, 0.6, wFc) * 0.8) * uWParams.z;
        diffuseColor.rgb = mix(wCol, vec3(0.88, 0.97, 0.95), clamp(wFoam, 0.0, 1.0) * 0.8);
        diffuseColor.a = mix(0.86, 1.0, wFoam) * (uWRagged > 0.0 ? smoothstep(1.0, 0.94, wRim) : 1.0);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.6, clamp(wFoam, 0.0, 1.0));')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize((viewMatrix * vec4(normalize(vec3(-wS.x * 1.1, 1.0, -wS.y * 1.1)), 0.0)).xyz) * (gl_FrontFacing ? 1.0 : -1.0);`)
      // sunlight scattering through the water: it glows a little instead of going black in shadow
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uWShallow * 0.10;');
  };
  m.customProgramCacheKey = () => 'hotwater1';
  return m;
}

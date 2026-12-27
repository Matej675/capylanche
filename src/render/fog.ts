// Height fog with a warm glow towards the sun. Patches three's fog chunks once, so every material that supports
// fog (ours and the workers') uses it. Values are global uniforms shared by all materials.
import * as THREE from 'three';

export const fogUniforms = {
  uFogSun: { value: new THREE.Vector3(0, 1, 0) },
  uFogSunColor: { value: new THREE.Color(1, 0.8, 0.6) },
  uFogTop: { value: new THREE.Color(0.6, 0.7, 0.85) },
  /** density at height 0, falloff per metre, base height, max opacity */
  uFogParams: { value: new THREE.Vector4(0.0011, 0.0035, 0, 0.97) },
};

// three deep-copies uniforms per material by calling clone(); returning the same object keeps them shared
for (const u of Object.values(fogUniforms)) { const v = u.value as unknown as { clone: () => unknown }; v.clone = () => v; }

let done = false;
export function installFog(): void {
  if (done) return; done = true;
  THREE.ShaderChunk.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying vec3 vFogWorld;
#endif`;
  THREE.ShaderChunk.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vFogWorld = transpose(mat3(viewMatrix)) * mvPosition.xyz + cameraPosition;
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  uniform float fogDensity;
  uniform vec3 uFogSun, uFogSunColor, uFogTop;
  uniform vec4 uFogParams;
  varying vec3 vFogWorld;
  vec4 capyFog(vec3 wp) {
    vec3 ray = wp - cameraPosition; float dist = length(ray); vec3 dir = ray / max(dist, 1e-3);
    // analytic integral of an exponential height fog along the ray
    float k = uFogParams.y, h0 = exp(-k * (cameraPosition.y - uFogParams.z));
    float t = k * dir.y * dist; float integ = abs(t) > 1e-3 ? (1.0 - exp(-t)) / t : 1.0 - 0.5 * t;
    float amount = uFogParams.x * dist * clamp(h0 * integ, 0.0, 6.0) + fogDensity * dist;
    float f = (1.0 - exp(-amount)) * uFogParams.w;
    float s = max(dot(dir, uFogSun), 0.0);
    vec3 col = mix(fogColor, uFogTop, smoothstep(-0.05, 0.45, dir.y));
    col += uFogSunColor * (pow(s, 5.0) * 0.32 + pow(s, 40.0) * 0.5);
    return vec4(col, clamp(f, 0.0, 1.0));
  }
#endif`;
  THREE.ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  { vec4 cf = capyFog(vFogWorld);
    #ifdef FOG_ADDITIVE
      gl_FragColor.rgb *= 1.0 - cf.a;
    #else
      gl_FragColor.rgb = mix(gl_FragColor.rgb, cf.rgb, cf.a);
    #endif
  }
#endif`;
  // shared uniforms: every built-in material gets the same objects
  const add = (u: Record<string, THREE.IUniform>): void => { Object.assign(u, fogUniforms); };
  add(THREE.UniformsLib.fog as unknown as Record<string, THREE.IUniform>);
  for (const k of ['basic', 'lambert', 'phong', 'standard', 'physical', 'points', 'sprite', 'toon', 'matcap', 'dashed'] as const) {
    const s = (THREE.ShaderLib as Record<string, { uniforms: Record<string, THREE.IUniform> }>)[k]; if (s) add(s.uniforms);
  }
}

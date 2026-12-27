import * as THREE from 'three';

/**
 * The floating item box: one lit material for every crate (InstancedMesh). It fakes a solid block of ice without
 * transmission: the view ray is refracted into the block and samples crack and bubble layers at several depths, a paw print
 * glows on an inner plane, and the frosted skin adds rough white edges. All parallax happens in the block's own space.
 */
const uTime: THREE.IUniform<number> = { value: 0 };
export function tickCrates(time: number): void { uTime.value = time % 3600; }

export function createCrateMaterial(tex: THREE.Texture, half: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0, envMapIntensity: 1.35 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uCTime = uTime; sh.uniforms.uCTex = { value: tex }; sh.uniforms.uCHalf = { value: half };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPhase; varying vec3 vCPos, vCEye, vCNor; varying float vCPhase;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        mat4 cM = modelViewMatrix;
        #ifdef USE_INSTANCING
          cM = modelViewMatrix * instanceMatrix;
        #endif
        vCPos = position; vCNor = normal; vCPhase = aPhase; vCEye = (inverse(cM) * vec4(0.0, 0.0, 0.0, 1.0)).xyz - position;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCPos, vCEye, vCNor; varying float vCPhase; uniform float uCTime, uCHalf; uniform sampler2D uCTex;
        // texture: r = cracks, g = bubbles, b = paw print (distance field), a = frost
        // project a point of the block onto the face the ray entered
        vec2 cFace(vec3 p, vec3 n) { vec3 a = abs(n); return a.y > a.x && a.y > a.z ? p.xz : (a.x > a.z ? p.zy * vec2(-sign(n.x), 1.0) : p.xy * vec2(sign(n.z), 1.0)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 cE = normalize(vCEye), cN = normalize(vCNor), cA = abs(cN), cF = cA.y > cA.x && cA.y > cA.z ? vec3(0, sign(cN.y), 0) : (cA.x > cA.z ? vec3(sign(cN.x), 0, 0) : vec3(0, 0, sign(cN.z)));
        float cFlat = smoothstep(0.86, 0.985, max(cA.x, max(cA.y, cA.z)));
        vec3 cR = refract(-cE, normalize(mix(cN, cF, 0.75)), 0.76); float cS = 1.0 / (2.0 * uCHalf);
        vec2 cU0 = cFace(vCPos, cF) * cS + 0.5; vec4 cT0 = texture2D(uCTex, cU0);
        float cIn = max(-dot(cR, cF), 0.25);
        #define CLAYER(d) texture2D(uCTex, cFace(vCPos + cR * (d) * uCHalf / cIn, cF) * cS + 0.5)
        vec4 cT1 = CLAYER(0.22), cT2 = texture2D(uCTex, (cFace(vCPos + cR * 0.62 * uCHalf / cIn, cF) * cS + 0.5).yx * 1.13 + 0.37), cT3 = texture2D(uCTex, (cFace(vCPos + cR * 1.25 * uCHalf / cIn, cF) * cS + 0.5) * 0.83 + 0.21);
        float cPulse = 0.82 + 0.18 * sin(uCTime * 2.6 + vCPhase * 6.283);
        float cP = CLAYER(0.42).b, cPaw = smoothstep(0.47, 0.53, cP), cHalo = smoothstep(0.02, 0.52, cP);
        float cFres = pow(1.0 - max(dot(cN, cE), 0.0), 3.0);
        // the deeper the ray, the bluer
        float cEdge = 1.0 - smoothstep(0.0, 0.16, min(min(cU0.x, 1.0 - cU0.x), min(cU0.y, 1.0 - cU0.y)));
        vec3 cDeep = mix(vec3(0.012, 0.13, 0.28), vec3(0.05, 0.36, 0.56), 0.5 + 0.5 * vCPos.y / uCHalf);
        vec3 cCol = cDeep + vec3(0.30, 0.62, 0.80) * (cT1.r * 0.85 + cT2.r * 0.45 + cT3.r * 0.25) + vec3(0.55, 0.80, 0.92) * (cT1.g * 0.65 + cT2.g * 0.4);
        cCol = mix(cCol, vec3(0.42, 0.72, 0.86), cEdge * 0.45);
        float cFrost = clamp(cT0.a * (0.25 + 1.2 * cEdge) + (1.0 - cFlat) * 0.75 + smoothstep(0.2, 0.9, cN.y) * cT0.a * 0.9, 0.0, 1.0);
        cCol = mix(cCol, vec3(0.80, 0.91, 0.98), cFrost * 0.85); cCol = mix(cCol, vec3(0.75, 0.90, 0.98), cT0.r * 0.35);
        diffuseColor.rgb = cCol;
        vec3 cGlow = vec3(1.0, 0.50, 0.10) * (cPaw * 1.9 + cHalo * cHalo * 0.42) * cPulse * (1.0 - cFrost * 0.75) * smoothstep(0.12, 0.45, cIn);
        cGlow += vec3(0.02, 0.10, 0.16) + vec3(0.10, 0.30, 0.42) * cFres * 0.6 + cDeep * 0.35 * (cT1.r + cT2.r);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.10, 0.62, cFrost);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // hairline cracks and frost tilt the surface a little
        { vec2 cE1 = vec2(1.5 / 512.0, 0.0); float h0 = cT0.r * 0.6 - cT0.a * 0.8;
          float hx = texture2D(uCTex, cU0 + cE1.xy).r * 0.6 - texture2D(uCTex, cU0 + cE1.xy).a * 0.8 - h0, hy = texture2D(uCTex, cU0 + cE1.yx).r * 0.6 - texture2D(uCTex, cU0 + cE1.yx).a * 0.8 - h0;
          vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); vec2 dux = dFdx(cU0), duy = dFdy(cU0); vec3 T = normalize(dpx * duy.y - dpy * dux.y + 1e-6), B = normalize(dpy * dux.x - dpx * duy.x + 1e-6);
          normal = normalize(normal - (T * hx + B * hy) * 0.9 * cFlat); }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += cGlow;');
  };
  m.customProgramCacheKey = () => 'icecrate1';
  return m;
}

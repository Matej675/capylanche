import * as THREE from 'three';

/** Material ids in aPart.x, see tools/blender/capy_outfit.py. */
export interface ClothUniforms { uMain: { value: THREE.Color }; uLight: { value: THREE.Color }; uSnow: { value: number }; uSinge: { value: number }; uWind: { value: THREE.Vector3 }; uShells: { value: number } }
export const clothUniforms = (): ClothUniforms => ({ uMain: { value: new THREE.Color() }, uLight: { value: new THREE.Color() }, uSnow: { value: 0 }, uSinge: { value: 0 }, uWind: { value: new THREE.Vector3() }, uShells: { value: 6 } });

/** Two-colour charts, one character per stitch: # = second yarn. Row 0 is the lowest (hats) or the free end (scarves). 24 stitches repeat around. */
const CHARTS: Record<number, string[]> = {
  // hat crown: nordic band, then little ticks
  1: [
    '........................', '#.#.#.#.#.#.#.#.#.#.#.#.', '........................', '...#.....#.....#.....#..', '..###...###...###...###.', '.#####.#####.#####.#####', '..###...###...###...###.', '...#.....#.....#.....#..', '........................', '#.#.#.#.#.#.#.#.#.#.#.#.', '........................',
    '........................', '#.....#.....#.....#.....', '........................', '........................', '...#.....#.....#.....#..',
  ],
  // headband, centred on row 16: snowflakes between zigzags
  2: [
    ...Array<string>(9).fill('........................'), '........................', '########################', '#...#...#...#...#...#...', '.#.#.#.#.#.#.#.#.#.#.#.#', '........................', '.....#...........#......', '...#.#.#.......#.#.#....', '....###.........###.....', '..#######.....#######...', '....###.........###.....', '...#.#.#.......#.#.#....', '.....#...........#......', '........................', '.#.#.#.#.#.#.#.#.#.#.#.#', '#...#...#...#...#...#...', '########################', '........................', ...Array<string>(6).fill('........................'),
  ],
  // short scarf: even stripes
  5: Array.from({ length: 32 }, (_, i) => (i % 8 < 5 ? '........................' : '########################')),
  // long scarf: broad stripes with a thin line
  7: Array.from({ length: 32 }, (_, i) => { const k = i % 16; return k < 9 ? '........................' : k < 12 ? '########################' : k === 12 ? '........................' : k === 13 ? '#.#.#.#.#.#.#.#.#.#.#.#.' : '........................'; }),
  // chunky: two bands near the end
  8: Array.from({ length: 32 }, (_, i) => (i >= 2 && i <= 3) || i === 6 ? '########################' : '........................'),
};
CHARTS[6] = CHARTS[5];

export function makeChartTexture(): THREE.DataTexture {
  const w = 24, h = 32, n = 9, d = new Uint8Array(w * h * n);
  for (const k in CHARTS) for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) d[(+k * h + r) * w + c] = CHARTS[k][r]?.[c] === '#' ? 255 : 0;
  const t = new THREE.DataTexture(d, w, h * n, THREE.RedFormat); t.magFilter = t.minFilter = THREE.NearestFilter; t.wrapS = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}

const FRAG_PARS = /* glsl */`
varying vec2 vUvF; varying vec4 vPart;
uniform sampler2D tKnit, tKnitN, tDetail, tChart; uniform vec3 uMain, uLight; uniform float uSnow, uSinge;
float clAO, clRough, clMetal, clFuzz, clBump; vec3 clN;
float chart(float id, vec2 st) { return texture2D(tChart, vec2((floor(st.x) + .5) / 24., (id * 32. + mod(floor(st.y), 32.) + .5) / 288.)).r; }
`;

const FRAG_COLOR = /* glsl */`
{
  float id = floor(vPart.x * 255. + .5), pat = floor(vPart.y * 255. + .5); vec2 st = vUvF * 8.; vec3 c = uMain;
  clAO = vPart.z; clRough = .92; clMetal = 0.; clFuzz = 1.; clBump = 0.; clN = vec3(0., 0., 1.);
  if (id < 1.5) {
    vec3 k = texture2D(tKnit, vUvF).rgb; clN = texture2D(tKnitN, vUvF).xyz * 2. - 1.;
    // a stitch is a V, so colour changes follow the V and not a square grid
    vec2 cell = vec2(st.x, st.y + .22 - max(abs(fract(st.x) - .5) - .125, 0.) * (pat > 4.5 ? 1.7 : 4.6) + .5);
    float p = 0.; if (pat > .5) { if (pat > 1.5 && pat < 2.5) cell.y += 16.; else if (pat > 5.5) cell.y = -cell.y; else if (pat < 1.5) cell.y = min(cell.y, 31.); if (pat > 2.5 && pat < 3.5) p = 1.; else if (pat > 4.5) { float e = clamp(fwidth(st.y) * .5, .06, 1.5); p = (chart(pat, cell - vec2(0., e)) + chart(pat, cell - vec2(0., e * .33)) + chart(pat, cell + vec2(0., e * .33)) + chart(pat, cell + vec2(0., e))) * .25; } else p = chart(pat, cell); }
    // far away the chart melts into its average instead of flickering
    float px = max(length(dFdx(st)), length(dFdy(st))); 
    if (pat > .5 && pat < 2.5) {
      // first into plain bands, much further away into the main colour with one bright band
      float y0 = pat < 1.5 ? st.y - 5.5 : st.y - 16.; float band = pat < 1.5 ? .85 * exp(-y0 * y0 / 5.) : .8 * exp(-y0 * y0 / 14.); p = mix(p, band, smoothstep(.55, 1.6, px));
    }
    c = mix(uMain, uLight, p); float near = 1. - smoothstep(.35, 1.1, px);
    c *= mix(.86, (.46 + .62 * k.b) * (.80 + .40 * k.g), near); clAO *= mix(.92, .35 + .65 * k.b, near); clN.xy *= mix(.15, 1., near);
    if (id > .5) { float r = cos(st.x * 1.5707963); clN.x += sin(st.x * 1.5707963) * .75; clAO *= .55 + .45 * smoothstep(-1., .4, r); c *= .62 + .38 * smoothstep(-1., .3, r); }
  } else if (id < 2.5) { c = uLight; }
  else if (id < 3.5) {
    float g = texture2D(tDetail, vUvF * .9).r; clBump = .0030; c = pat < .5 ? uMain * .80 : pat < 1.5 ? mix(uLight, vec3(.72, .60, .46), .35) : vec3(.045); c *= .62 + .72 * g; clRough = .88; clFuzz = pat < .5 ? .45 : .8;
    if (pat < .5) { }
  } else if (id < 4.5) {                                 // mirrored lens
    vec2 q = vUvF * 2. - 1.; float r = length(q); vec3 a = mix(vec3(1., .42, .06), vec3(.95, .12, .30), smoothstep(-.7, .7, q.y)); c = mix(a, vec3(.12, .30, .95), smoothstep(.30, 1.02, abs(q.x) + .35 * abs(q.y))); c *= 1.5; clRough = .10; clMetal = .45; clFuzz = 0.;
  } else if (id < 5.5) {                                 // woven strap
    float g = texture2D(tDetail, vUvF * vec2(2.2, 2.2)).g, m = abs(fract(st.y * .125 * 1.0) - .5); c = mix(uMain, uLight, step(.0, sin(st.x * .7853982)) * step(abs(vPart.z - .5), 2.) * .0 + smoothstep(.30, .34, abs(sin(st.x * .392699)) * .5)); c = mix(uMain * .85, c, .55); c *= .45 + .75 * g; clBump = .0022; clRough = .72; clFuzz = .35;
  } else if (id < 6.5) {                                 // yuzu peel
    float g = texture2D(tDetail, vUvF * vec2(1.5, 1.35)).b; float y = vUvF.y / 1.5; c = mix(vec3(.74, .33, .008), vec3(.84, .45, .015), g); c = mix(c, vec3(.42, .50, .06), smoothstep(.10, .02, y) * .75); c *= .80 + .25 * g; clBump = .0042; clRough = .40; clFuzz = .08;
  } else if (id < 7.5) {                                 // leaf and stem
    float m = abs(vUvF.y - .5); c = pat < .5 ? mix(vec3(.10, .26, .045), vec3(.045, .15, .03), smoothstep(.0, .5, m)) : vec3(.16, .17, .05); if (pat < .5) { c = mix(vec3(.30, .42, .13), c, smoothstep(.012, .045, m)); c *= .9 + .12 * sin((vUvF.x * 9. - m * 6.) * 6.28); } clRough = .34; clFuzz = .05;
  } else if (id < 8.5) { c = pat < .5 ? vec3(.022, .024, .028) : uMain * .9; clRough = pat < .5 ? .42 : .34; clFuzz = 0.; }
  else { float tw = .5 + .5 * sin((vUvF.x * 10. + vUvF.y * 9.) * 6.2831853); c = mix(uMain, uLight, pat < .5 ? smoothstep(.45, .55, tw) * .8 : .0) * (.62 + .45 * tw); clRough = .95; }
  c = mix(c, vec3(.030, .017, .010) + c * .10, uSinge * .72 * smoothstep(.2, .8, texture2D(tDetail, vUvF * .37).r + uSinge * .35) * (1. - clMetal));
  diffuseColor.rgb = c;
}
`;

const FRAG_NORMAL = /* glsl */`
{
  #ifdef CL_FLUFF
  #else
  if (clBump > 0.) {
    float id = floor(vPart.x * 255. + .5); vec2 uvb = id < 3.5 ? vUvF * .9 : id < 5.5 ? vUvF * 2.2 : vUvF * vec2(1.5, 1.35); vec3 ch = id < 3.5 ? vec3(1., 0., 0.) : id < 5.5 ? vec3(0., 1., 0.) : vec3(0., 0., 1.);
    vec2 dx = dFdx(uvb), dy = dFdy(uvb); float h0 = dot(texture2D(tDetail, uvb).rgb, ch), hx = dot(texture2D(tDetail, uvb + dx).rgb, ch) - h0, hy = dot(texture2D(tDetail, uvb + dy).rgb, ch) - h0;
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection;
    normal = normalize(abs(det) * normal - sign(det) * (hx * r1 + hy * r2) * clBump);
  } else if (clN.z < .9999) {
    vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vUvF), s1 = dFdy(vUvF); vec3 p1 = cross(q1, normal), p0 = cross(normal, q0), T = p1 * s0.x + p0 * s1.x, B = p1 * s0.y + p0 * s1.y; float d = max(dot(T, T), dot(B, B));
    float k = d == 0. ? 0. : faceDirection * inversesqrt(d); normal = normalize(T * k * clN.x + B * k * clN.y + normal * max(clN.z, .2));
  }
  #endif
  vec3 wn = inverseTransformDirection(normal, viewMatrix); float fr = uSnow * smoothstep(.35, 1., wn.y * .8 + texture2D(tDetail, vUvF * .6).r * .45) * (1. - .6 * clMetal);
  // snow sticks in small clumps, it must not tint the wool
  fr = smoothstep(.42, .62, fr) * smoothstep(.40, .62, texture2D(tDetail, vUvF * 1.7).r); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82, .88, .95), clamp(fr, 0., .9));
}
`;

const FRAG_LIGHT = /* glsl */`
{
  float nv = saturate(dot(geometryNormal, geometryViewDir)); reflectedLight.indirectDiffuse *= clAO; reflectedLight.directDiffuse *= mix(1., clAO, .5); reflectedLight.indirectSpecular *= mix(clAO, 1., clMetal);
  // halo of loose wool fibres
  reflectedLight.directDiffuse += (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * pow(1. - nv, 2.6) * .30 * clFuzz;
}
`;

export function makeClothMaterial(tex: Record<string, THREE.Texture>, chart: THREE.Texture, u: ClothUniforms): THREE.MeshStandardMaterial {
  // both sides: scarves, yuzu, goggles and straps are modelled with the faces inwards, one-sided they would show their far inner wall
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1, side: THREE.DoubleSide }); m.name = 'capyCloth';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, { tKnit: { value: tex.knitC }, tKnitN: { value: tex.knitN }, tDetail: { value: tex.details }, tChart: { value: chart } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aPart; varying vec2 vUvF; varying vec4 vPart;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvUvF = uv; vPart = aPart;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + FRAG_PARS).replace('#include <map_fragment>', FRAG_COLOR).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clMetal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + FRAG_NORMAL).replace('#include <aomap_fragment>', '#include <aomap_fragment>' + FRAG_LIGHT);
  };
  m.customProgramCacheKey = () => 'capyCloth'; return m;
}

/** Pompoms and faux fur: instanced shells including the base layer (instance 0). */
export function makeFluffMaterial(strand: THREE.Texture, u: ClothUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: .95, metalness: 0 }); m.name = 'capyFluff';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, { tStrand: { value: strand } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aPart; attribute vec4 aFlow; attribute float aShell; uniform float uShells; uniform vec3 uWind; varying vec2 vUvF; varying vec4 vPart; varying float vH;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvUvF = uv; vPart = aPart;')
      .replace('#include <displacementmap_vertex>', /* glsl */`#include <displacementmap_vertex>
        vH = aShell / max(uShells - 1., 1.); { vec3 fl = aFlow.xyz;
        #ifdef USE_SKINNING
          fl = (skinMatrix * vec4(fl, 0.)).xyz;
        #endif
        float L = aFlow.w * .06; transformed += normalize(objectNormal) * L * vH + fl * L * vH * vH * .7 + uWind * vH * vH * L * 1.2; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vUvF; varying vec4 vPart; varying float vH; uniform sampler2D tStrand; uniform vec3 uMain, uLight; uniform float uSnow, uSinge; float flAO;')
      .replace('#include <map_fragment>', /* glsl */`{ vec4 st = texture2D(tStrand, vUvF); if (st.r < vH * .92 + .015 && vH > .001) discard; float pat = floor(vPart.y * 255. + .5);
        vec3 c = pat < .5 ? mix(uMain, uLight, step(.52, st.b)) : mix(uLight, vec3(.80, .66, .50), .22 + .30 * st.b); c *= (pat < .5 ? .50 : .42) + (pat < .5 ? .62 : .70) * vH + .22 * (st.g - .5); flAO = vPart.z * mix(.35, 1.05, vH);
        c = mix(c, vec3(.012), uSinge * .85 * smoothstep(.1, .8, st.g + uSinge * .4)); c = mix(c, vec3(.82, .88, .95), uSnow * smoothstep(.55, 1., vH) * .7 * st.b); diffuseColor.rgb = c; }`)
      .replace('#include <aomap_fragment>', /* glsl */`#include <aomap_fragment>
        { float nv = saturate(dot(geometryNormal, geometryViewDir)); reflectedLight.indirectDiffuse *= flAO; reflectedLight.directDiffuse *= mix(1., flAO, .5); reflectedLight.indirectSpecular *= .3; reflectedLight.directDiffuse += (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * pow(1. - nv, 2.4) * .8; }`);
  };
  m.customProgramCacheKey = () => 'capyFluff'; return m;
}

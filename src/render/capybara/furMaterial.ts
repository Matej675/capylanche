import * as THREE from 'three';

/** Uniforms shared by the skin and the shell material of one capybara. */
export interface FurUniforms {
  uBase: { value: THREE.Color }; uBelly: { value: THREE.Color }; uSnout: { value: THREE.Color }; uDark: { value: THREE.Color }; uGrey: { value: THREE.Color };
  /** grey, mask, freckles, dark ears */
  uMarks: { value: THREE.Vector4 };
  /** blaze, pale paws, patches, spots over the eyes; and the line along the back */
  uCoat: { value: THREE.Vector4 }; uSaddle: { value: number }; uPale: { value: THREE.Color };
  uSinge: { value: number }; uSnow: { value: number };
  /** Fur displacement at the tips in root space, metres. */
  uWind: { value: THREE.Vector3 };
  uFurLen: { value: number };
  /** Covered fur: plane in bind space (n, d) and x = half band width, y = remaining length, z = 1 whole cap / 0 band only, w = scarf squash. */
  uHatPlane: { value: THREE.Vector4 }; uHat: { value: THREE.Vector4 };
  /** Everything above the plane is hidden by a hat and may be dropped. */
  /** x = lowest height the hat plane acts on, y = 1: the ball is mirrored left and right. */
  uHat2: { value: THREE.Vector4 }; uHatBall: { value: THREE.Vector4 };
  uShells: { value: number };
  uTime: { value: number };
  /** Blond tuft on the crown, 0..1. */
  uTuft: { value: number };
}

export interface FurTextures { fur: THREE.Texture; normal: THREE.Texture; region: THREE.Texture; marks: THREE.Texture; skin: THREE.Texture; strand: THREE.Texture }

export const furUniforms = (): FurUniforms => ({
  uBase: { value: new THREE.Color() }, uBelly: { value: new THREE.Color() }, uSnout: { value: new THREE.Color() }, uDark: { value: new THREE.Color() }, uGrey: { value: new THREE.Color('#b9b2aa') },
  uMarks: { value: new THREE.Vector4() }, uCoat: { value: new THREE.Vector4() }, uSaddle: { value: 1 }, uPale: { value: new THREE.Color() }, uSinge: { value: 0 }, uSnow: { value: 0 }, uWind: { value: new THREE.Vector3() }, uFurLen: { value: 1 },
  uHatPlane: { value: new THREE.Vector4(0, 1, 0, 99) }, uHat: { value: new THREE.Vector4(.05, 1, 0, 1) }, uHat2: { value: new THREE.Vector4(.9, 0, 0, 0) }, uHatBall: { value: new THREE.Vector4(0, 0, 0, 0) }, uShells: { value: 8 }, uTime: { value: 0 }, uTuft: { value: 0 },
});

/** Muscles seen from behind: x = how far out a haunch or shoulder blade stands, y = the crease around it. p = bind pose. */
const SHAPE = /* glsl */`
vec2 backShape(vec3 p) {
  float ax = abs(p.x), bk = smoothstep(.02, -.14, p.z);
  float a = distance(vec2(ax, p.y), vec2(.275, .150)) / .225, b = distance(vec2(ax * 1.15, p.y), vec2(.225, .640)) / .165;
  float puff = max(smoothstep(1., .15, a), smoothstep(1., .0, b) * .34);
  float cr = smoothstep(.34, .0, abs(a - 1.04)) * smoothstep(.02, .14, p.y) * smoothstep(.46, .30, p.y);
  return vec2(puff, cr) * bk;
}
`;

const VERT_PARS = SHAPE + /* glsl */`
attribute vec4 aFlow; attribute vec4 aMisc;
varying vec3 vMisc; varying vec3 vBind; varying float vLen;
uniform vec3 uWind; uniform float uFurLen, uShells, uSinge, uTime, uTuft; varying float vTuft; uniform vec4 uHatPlane, uHat, uHat2, uHatBall;
#ifdef FUR_SHELL
attribute float aShell; varying float vH;
#endif
`;

const VERT_MAIN = /* glsl */`
vMisc = aMisc.xyz; vBind = position;
float furLen = aFlow.w * .06 * uFurLen;
{
  vec3 tq = (position - vec3(0., 1.215, .005)) / vec3(.060, .05, .095); vTuft = uTuft * exp(-dot(tq, tq)); furLen += vTuft * .075;
  float hs = dot(uHatPlane.xyz, position) - uHatPlane.w;
  float cover = mix(1. - smoothstep(uHat.x - .012, uHat.x + .012, abs(hs)), smoothstep(-.016, .006, hs), uHat.z);
  cover *= step(1.0, position.y + .38 * position.z + .06) * step(uHat2.x, position.y);
  vec3 bp = position; if (uHat2.y > .5) bp.x = abs(bp.x); cover = max(cover, 1. - smoothstep(uHatBall.w - .02, uHatBall.w + .006, distance(bp, uHatBall.xyz)));
  furLen *= mix(1., uHat.y, cover);
  // the scarf ring presses the coat down
  float sc = position.y + .30 * position.z - .838; furLen *= mix(1., uHat.w, 1. - smoothstep(.05, .10, abs(sc)));
}
vLen = furLen;
// the coat is longer on the back: a shaggy outline from behind
furLen *= 1. + .95 * smoothstep(.04, -.12, position.z) * smoothstep(.92, .70, position.y);
{ vec2 bs = backShape(position); transformed += normalize(objectNormal) * (bs.x * .036 - bs.y * .010); }
#ifdef FUR_SHELL
  vH = (aShell + 1.) / uShells;
  vec3 fl = aFlow.xyz;
  #ifdef USE_SKINNING
    fl = (skinMatrix * vec4(fl, 0.)).xyz;
  #endif
  float bend = vH * vH;
  // coarse guard hair: rises first, then lies down along the coat; wind and inertia bend the tips
  transformed += normalize(objectNormal) * furLen * vH * (.80 - .22 * vH) + fl * furLen * bend * mix(.95, .55, vTuft) + uWind * bend * (furLen * 1.5);
#endif
`;

const FRAG_PARS = SHAPE + /* glsl */`
varying vec3 vMisc; varying vec3 vBind; varying float vLen, vTuft;
uniform sampler2D tFur, tRegion, tMarks, tSkin, tStrand;
uniform vec3 uBase, uBelly, uSnout, uDark, uGrey; uniform vec4 uMarks, uCoat; uniform vec3 uPale; uniform float uSaddle; uniform float uSinge, uSnow, uShells, uTime;
#ifdef FUR_SHELL
varying float vH;
#endif
float furAO, furRough, furEye, furBare, furRim; vec3 furEyeN;
`;

const FRAG_COLOR = /* glsl */`
{
  vec3 fur = texture2D(tFur, vUvF).rgb; vec3 reg = texture2D(tRegion, vUvF).rgb; vec3 mk = texture2D(tMarks, vUvF).rgb; vec2 sk = texture2D(tSkin, vUvF).rg;
  furEye = step(.75, vMisc.x); furBare = sk.g; furAO = fur.b;
  float lum = fur.r / .72, hue = fur.g;
  #ifdef FUR_SHELL
    vec4 st = texture2D(tStrand, vUvF * STRAND_TILE);
    float tip = st.r;
    if (tip < vH * .96 + .02 || vLen < .0012) discard;
    lum = mix(lum, 1., .35) * (.58 + .60 * vH) * (.84 + .32 * st.g); hue = mix(hue, st.b, .30);
    furAO *= mix(.55, 1.06, vH);
  #else
    furAO *= mix(1., .80, smoothstep(.004, .02, vLen));
  #endif
  // region borders break up along the hairs
  reg = clamp(reg + (hue - .5) * 1.5 * reg * (1. - reg), 0., 1.);
  vec3 c = mix(uBase, uBelly, reg.r); c = mix(c, uSnout, reg.g * .92);
  float ear = step(1.17, vBind.y) * step(vBind.z, -.02);
  float dk = clamp(reg.b * (1. + .35 * ear * uMarks.w), 0., 1.); c = mix(c, mix(uDark, uDark * .55, ear * uMarks.w), dk * .94);
  float gr = mk.r * uMarks.x; c = mix(c, uGrey, clamp(gr * (.62 + .75 * (hue - .3)), 0., .92) * (1. - .8 * reg.b));
  c = mix(c, uDark * .55, clamp(mk.g * uMarks.y * (1. + (hue - .5) * .5), 0., .96));
  c = mix(c, uDark * .8, mk.b * uMarks.z * .85);
  { // coat pattern in the bind pose, with edges that break up along the hairs
    float ax = abs(vBind.x), rag = (hue - .5) * .03, hd = smoothstep(.93, 1.0, vBind.y + .3 * vBind.z), pale = 0.;
    pale = max(pale, uCoat.x * hd * smoothstep(.01, .06, vBind.z) * smoothstep(.052, .026, ax + rag - .05 * smoothstep(1.12, 1.26, vBind.y)) * (1. - reg.g * .6));
    pale = max(pale, uCoat.y * reg.b * (1. - ear) * (1. - hd) * .92);
    pale = max(pale, uCoat.y * (1. - uCoat.x) * (1. - uCoat.w) * smoothstep(.945, .905, vBind.y + rag) * smoothstep(.80, .84, vBind.y) * smoothstep(.10, .20, vBind.z) * .9);
    pale = max(pale, uCoat.w * smoothstep(.040, .026, distance(vec3(ax, vBind.yz) * vec3(.8, 1., 1.), vec3(.092, 1.205, .165)) + rag * .5));
    vec3 q = vBind * vec3(6.2, 5.2, 5.6) + vec3(1.7, .4, 2.2); float n = sin(q.x + 1.6 * sin(q.y * .9)) + sin(q.y * 1.3 + 1.4 * sin(q.z)) + sin(q.z * 1.1 + 1.3 * sin(q.x * .8));
    pale = max(pale, uCoat.z * smoothstep(.62, .82, n * .5 + rag * 5.) * (1. - .7 * hd));
    c = mix(c, uPale, clamp(pale, 0., 1.) * (1. - sk.r));
  }
  c = mix(c, vec3(.86, .62, .27), clamp(vTuft * 1.5, 0., .85));
  // big shapes that read from far away and from behind: dark saddle along the spine, sun-bleached flanks, creases round shoulders and haunches, coarse clumps
  {
    float ax = abs(vBind.x), bk = smoothstep(.10, -.10, vBind.z) * smoothstep(1.02, .88, vBind.y) * (1. - furBare);
    float narrow = max(uSaddle - 1., 0.); float saddle = clamp(abs(uSaddle), 0., 1.) * exp(-ax * ax / (.0125 - .0095 * clamp(narrow, 0., 1.))) * bk * smoothstep(.10, .30, vBind.y);
    vec2 cq = vec2(vBind.x * 15. + sin(vBind.y * 11.) * .6, vBind.y * 5.5 + vBind.z * 6.); float cl = sin(cq.x * 1.7 + sin(cq.y * 1.9) * 1.6) * sin(cq.y * 2.3 + sin(cq.x * 1.3) * 1.4);
    vec2 bs = backShape(vBind); float puff = bs.x, crease = bs.y;
    c *= 1. + bk * (.16 * cl * cl - .30 * max(0., -cl) + .19 * cl);
    c = uSaddle < 0. ? mix(c, uGrey * .9, clamp(smoothstep(.34, .62, vBind.y) * bk * (.55 + .5 * hue), 0., .85)) : mix(c, c * mix(vec3(.54, .50, .49), vec3(.16, .15, .17), narrow), clamp(saddle * (.85 + narrow), 0., 1.));
    c = mix(c, c * vec3(1.42, 1.33, 1.14) + vec3(.012, .008, .003), clamp(bk * smoothstep(.09, .24, ax) * .60 + puff * .45, 0., 1.));
    c *= 1. - .48 * clamp(crease, 0., 1.);
  }
  // agouti: every hair is banded, some run red, some run grey-yellow
  c *= mix(vec3(1.07, .97, .84), vec3(.94, 1.02, 1.12), smoothstep(.15, .85, hue)) * (.92 + .20 * smoothstep(.62, .95, hue));
  c *= mix(lum, .60 + .3 * (lum - .75), furBare * .8);
  furRough = mix(.86, mix(.62, .30, sk.r), max(furBare * .7, sk.r));
  { // dark rims: bare skin round the eye and a dark edge on both lids, so that half closed eyes read as sleepy and not as buttons
    vec3 e = vec3(abs(vBind.x), vBind.yz) - vec3(.1344, 1.1100, .1278); float lid = step(.25, vMisc.x) * (1. - furEye), ph = abs(atan(dot(e, vec3(-.0864, .9950, -.0503)), dot(e, vec3(.8602, .1000, .5001))));
    c = mix(c, uDark * .16, lid * (.08 + .86 * smoothstep(1.00, .80, ph)));
    c = mix(c, uDark * .45, (1. - lid) * (1. - furEye) * .62 * smoothstep(.060, .036, length(e)));
  }
  if (furEye > .5) {
    float r = vMisc.y; vec3 iris = mix(vec3(.030, .012, .006), vec3(.070, .028, .011), smoothstep(.10, .42, r));
    c = mix(vec3(.004), iris, smoothstep(.17, .21, r)); c = mix(c, vec3(.012, .007, .005), smoothstep(.42, .56, r));
    furRough = .045; furAO = 1.;
  }
  #ifdef USE_NORMALMAP
  #endif
  // soot: uneven, darkest on the tips
  float s = uSinge * smoothstep(.95, .25, hue * .55 + .45 * fur.r - uSinge * .55 + .10) * (1. - furEye);
  c = mix(c, vec3(.022, .019, .018) + c * .16, clamp(s, 0., .86)); furRough = mix(furRough, .97, s);
  diffuseColor.rgb = mix(vec3(dot(c, vec3(.30, .55, .15))), c, .90);
}
`;

const FRAG_SNOW = /* glsl */`
{
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  float fr = uSnow * smoothstep(.15, .95, wn.y * .75 + texture2D(tFur, vUvF).g * .55 - .10) * (1. - furEye) * (1. - .7 * furBare);
  #ifdef FUR_SHELL
    fr *= smoothstep(.25, .9, vH);
  #else
    fr *= .5;
  #endif
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82, .88, .95), clamp(fr, 0., .92)); furRim = 1. - fr;
}
`;

/** After lighting: ambient occlusion, back-lit rim and the sheen of coarse hair; a steady catch-light in the eyes. */
const FRAG_LIGHT = /* glsl */`
{
  float nv = saturate(dot(geometryNormal, geometryViewDir));
  reflectedLight.indirectDiffuse *= furAO; reflectedLight.directDiffuse *= mix(1., furAO, .45); reflectedLight.indirectSpecular *= furAO * mix(.45, .38, furEye);
  float rim = pow(1. - nv, 2.6) * (1. - furEye) * (1. - .75 * furBare) * (1. - uSinge * .3);
  vec3 lit = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
  // the sky behind lights up the tips of the hair: the body stands out from the snow even with its shaded side towards us
  float tips = pow(1. - nv, 1.7) * (1. - furEye) * (1. - .8 * furBare) * saturate(.55 + .6 * geometryNormal.y);
  reflectedLight.directDiffuse += lit * rim * 1.15 + (tips * 1.25 + rim * .14) * reflectedLight.indirectDiffuse;
  // a cool edge of sky light on the outermost hairs, whatever the colour of the coat: keeps the shape readable in the shade
  vec3 amb = min(reflectedLight.indirectDiffuse / max(diffuseColor.rgb, vec3(.05)), vec3(1.6));
  reflectedLight.directDiffuse += amb * vec3(.66, .84, 1.) * pow(1. - nv, 3.0) * (1. - furEye) * (1. - .8 * furBare) * saturate(.35 + .75 * inverseTransformDirection(geometryNormal, viewMatrix).y) * .44;
  if (furEye > .5) {
    vec3 r = reflect(-geometryViewDir, geometryNormal);
    float k = smoothstep(.962, .985, dot(r, normalize(vec3(.38, .62, .69)))) + .30 * smoothstep(.975, .992, dot(r, normalize(vec3(-.45, .18, .88))));
    reflectedLight.directSpecular += vec3(1., .97, .92) * k * .9;
  }
}
`;

/** Hair scatters light around the terminator. */
const WRAP_FROM = 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );';
function wrapLights(): string {
  const src = THREE.ShaderChunk.lights_physical_pars_fragment, at = src.indexOf('void RE_Direct_Physical('), i = src.indexOf(WRAP_FROM, at);
  if (i < 0) return src;
  const SPEC = 'reflectedLight.directSpecular += irradiance * specularBRDF', rest = src.slice(i + WRAP_FROM.length).replace(SPEC, 'reflectedLight.directSpecular += furNL * directLight.color * min( specularBRDF, vec3( 4. ) )');
  return src.slice(0, i) + 'float furNL = saturate( dot( geometryNormal, directLight.direction ) ), dotNL = saturate( ( dot( geometryNormal, directLight.direction ) + FUR_WRAP ) / ( 1. + FUR_WRAP ) );' + rest;
}

export function makeFurMaterial(tex: FurTextures, u: FurUniforms, shell: boolean, strandTile: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0, normalMap: tex.normal });
  m.normalScale.set(shell ? .35 : 1, shell ? .35 : 1);
  m.name = shell ? 'capyShell' : 'capySkin';
  m.defines = { ...(m.defines ?? {}), FUR_WRAP: shell ? '.30' : '.22', STRAND_TILE: strandTile.toFixed(2) };
  if (shell) m.defines.FUR_SHELL = '';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, { tFur: { value: tex.fur }, tRegion: { value: tex.region }, tMarks: { value: tex.marks }, tSkin: { value: tex.skin }, tStrand: { value: tex.strand } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vUvF;' + VERT_PARS)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvUvF = uv;')
      .replace('#include <displacementmap_vertex>', '#include <displacementmap_vertex>' + VERT_MAIN);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vUvF;' + FRAG_PARS)
      .replace('#include <lights_physical_pars_fragment>', wrapLights())
      .replace('#include <map_fragment>', FRAG_COLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = furRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + FRAG_SNOW)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>' + FRAG_LIGHT);
  };
  m.customProgramCacheKey = () => 'capyFur' + (shell ? 'S' : 'B') + strandTile;
  return m;
}

/** Tileable field of hairs seen from above: R = height of the hair at this texel (tapered), G/B = random per hair. */
export function makeStrandTexture(size = 256, cells = 30): THREE.DataTexture {
  const d = new Uint8Array(size * size * 4), top = new Float32Array(size * size);
  let seed = 1234567; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const px = size / cells;
  for (let pass = 0; pass < 2; pass++) for (let cy = 0; cy < cells; cy++) for (let cx = 0; cx < cells; cx++) {
    // long guard hairs and a shorter undercoat between them
    const x0 = (cx + rnd()) * px, y0 = (cy + rnd()) * px, h = pass ? .30 + .45 * rnd() : .62 + .38 * rnd(), r = px * (pass ? .55 : .78) * (.8 + .4 * rnd()), a = rnd() * 255, b = rnd() * 255;
    for (let y = Math.floor(y0 - r); y <= y0 + r; y++) for (let x = Math.floor(x0 - r); x <= x0 + r; x++) {
      const q = Math.hypot(x + .5 - x0, y + .5 - y0) / r; if (q >= 1) continue;
      const v = h * Math.pow(1 - q, .75), i = ((y + size) % size) * size + ((x + size) % size);
      if (v > top[i]) { top[i] = v; d[i * 4] = Math.min(255, v * 270); d[i * 4 + 1] = a; d[i * 4 + 2] = b; }
    }
  }
  for (let i = 0; i < size * size; i++) d[i * 4 + 3] = 255;
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
